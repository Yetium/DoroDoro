if (typeof importScripts === 'function') importScripts('shared.js');

const blockedPage = url => chrome.runtime.getURL('blocked.html') + '#' + url;
const POMO_ALARM = 'doro-pomodoro';
const POMO_TICK_ALARM = 'doro-pomo-tick';
const BLOCK_PREFIX = 'doro-block:';

let queue = Promise.resolve();
const sync = () => (queue = queue.then(apply).catch(console.error));

async function apply() {
  const now = Date.now();
  const { blocks: raw = [], stats = DEFAULT_STATS, sites: rawSites = '', pomoState } =
    await chrome.storage.local.get(['blocks', 'stats', 'sites', 'pomoState']);
  const { features: rawFeat = FEATURES_DEFAULT, pomoCfg: rawPomoCfg = POMO_DEFAULTS } =
    await chrome.storage.sync.get({ features: FEATURES_DEFAULT, pomoCfg: POMO_DEFAULTS });
  const shieldsOn = { ...FEATURES_DEFAULT, ...rawFeat }.shields !== false;
  const all = Array.isArray(raw) ? raw : [];
  const active = all.filter(b => isBlockActive(b, now));
  const expired = all.filter(b => b && !b.indefinite && b.until <= now && Array.isArray(b.sites) && b.sites.length);

  if (active.length !== all.length) {
    const completedMs = expired.reduce((sum, b) => {
      const start = Number.isFinite(b.startedAt) ? b.startedAt : b.until;
      return sum + Math.max(0, b.until - start);
    }, 0);
    await chrome.storage.local.set({
      blocks: active,
      stats: {
        ...DEFAULT_STATS,
        ...stats,
        completedBlocks: (stats.completedBlocks || 0) + expired.length,
        totalFocusMs: (stats.totalFocusMs || 0) + completedMs
      }
    });
  }

  const manualSites = shieldsOn ? active.flatMap(b => b.sites.map(s => String(s).toLowerCase())) : [];
  const pomoActive = isPomoBlocking(rawFeat, rawPomoCfg, pomoState, now);
  const pomoSites = pomoActive ? parseSitesList(rawSites) : [];
  const sites = [...new Set([...manualSites, ...pomoSites])];
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: old.map(r => r.id),
    addRules: sites.length
      ? [{
          id: 1,
          priority: 1,
          condition: {
            regexFilter: '^https?://.*',
            requestDomains: sites,
            resourceTypes: ['main_frame']
          },
          action: {
            type: 'redirect',
            redirect: { regexSubstitution: blockedPage('\\0') }
          }
        }]
      : []
  });

  // Clear only block alarms (preserve Pomodoro alarm!)
  const alarms = await chrome.alarms.getAll();
  for (const a of alarms) {
    if (a.name.startsWith(BLOCK_PREFIX)) await chrome.alarms.clear(a.name);
  }
  for (const b of active) {
    if (!b.indefinite) {
      chrome.alarms.create(BLOCK_PREFIX + b.id, { when: Math.max(now + 1000, b.until) });
    }
  }

  if (sites.length) {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      if (t.id == null || !t.url) continue;
      if ((shieldsOn && isBlocked(t.url, active)) || isHostInList(t.url, pomoSites)) {
        chrome.tabs.update(t.id, { url: blockedPage(t.url) }).catch(() => {});
      }
    }
  }
}

async function checkTab(tabId, url) {
  if (!url || !/^https?:/.test(url)) return;
  const [{ features: rawFeat = FEATURES_DEFAULT, pomoCfg: rawPomoCfg = POMO_DEFAULTS }, { sites: rawSites = '', pomoState }] =
    await Promise.all([
      chrome.storage.sync.get({ features: FEATURES_DEFAULT, pomoCfg: POMO_DEFAULTS }),
      chrome.storage.local.get(['sites', 'pomoState'])
    ]);
  const shieldsOn = { ...FEATURES_DEFAULT, ...rawFeat }.shields !== false;
  if (shieldsOn) {
    const blocks = await activeBlocks();
    if (isBlocked(url, blocks)) {
      chrome.tabs.update(tabId, { url: blockedPage(url) }).catch(() => {});
      return;
    }
  }
  if (isPomoBlocking(rawFeat, rawPomoCfg, pomoState) && isHostInList(url, parseSitesList(rawSites))) {
    chrome.tabs.update(tabId, { url: blockedPage(url) }).catch(() => {});
  }
}

// --- BADGE: Pomodoro countdown takes priority when running, else Tab Count ---
async function updateBadge() {
  try {
    const syncData = await chrome.storage.sync.get({
      features: FEATURES_DEFAULT,
      tabs: TABS_DEFAULTS
    });
    const features = { ...FEATURES_DEFAULT, ...(syncData.features || {}) };
    const tabsCfg = { ...TABS_DEFAULTS, ...(syncData.tabs || {}) };
    const { pomoState } = await chrome.storage.local.get('pomoState');

    if (features.pomodoro && pomoState?.running && pomoState.endsAt > Date.now()) {
      const minLeft = Math.max(1, Math.ceil((pomoState.endsAt - Date.now()) / 60000));
      await chrome.action.setBadgeText({ text: `${minLeft}m` });
      await chrome.action.setBadgeBackgroundColor({
        color: pomoState.mode === 'focus' ? '#459666' : '#3f7bb8'
      });
      if (chrome.action.setBadgeTextColor) {
        await chrome.action.setBadgeTextColor({ color: '#ffffff' });
      }
      return;
    }

    if (features.tabs && tabsCfg.showBadge) {
      const query = tabsCfg.badgeSource === 'window' ? { currentWindow: true } : {};
      const list = await chrome.tabs.query(query);
      const count = list.length;
      await chrome.action.setBadgeText({ text: count > 999 ? '999+' : String(count) });
      await chrome.action.setBadgeBackgroundColor({ color: '#d9486b' });
      if (chrome.action.setBadgeTextColor) {
        await chrome.action.setBadgeTextColor({ color: '#ffffff' });
      }
      return;
    }

    await chrome.action.setBadgeText({ text: '' });
  } catch {}
}

// --- POMODORO ENGINE ---
async function syncPomoAlarms() {
  await chrome.alarms.clear(POMO_ALARM);
  await chrome.alarms.clear(POMO_TICK_ALARM);
  const { pomoState } = await chrome.storage.local.get('pomoState');
  const { features } = await chrome.storage.sync.get({ features: FEATURES_DEFAULT });
  const enabled = { ...FEATURES_DEFAULT, ...(features || {}) }.pomodoro;

  if (enabled && pomoState?.running && pomoState.endsAt) {
    if (pomoState.endsAt <= Date.now()) {
      await finishPomodoro();
      return;
    }
    chrome.alarms.create(POMO_ALARM, { when: pomoState.endsAt });
    chrome.alarms.create(POMO_TICK_ALARM, { periodInMinutes: 1 });
  }
  updateBadge();
}

async function finishPomodoro() {
  const { pomoState, stats = DEFAULT_STATS } = await chrome.storage.local.get(['pomoState', 'stats']);
  const { pomoCfg = POMO_DEFAULTS, features = FEATURES_DEFAULT } = await chrome.storage.sync.get(['pomoCfg', 'features']);
  const cfg = { ...POMO_DEFAULTS, ...pomoCfg };
  const feat = { ...FEATURES_DEFAULT, ...features };
  const state = { ...POMO_STATE_DEFAULT, ...(pomoState || {}) };
  if (!feat.pomodoro) {
    await chrome.alarms.clear(POMO_ALARM);
    await chrome.alarms.clear(POMO_TICK_ALARM);
    return updateBadge();
  }

  let nextMode = 'focus';
  let nextRound = state.round || 1;
  let nextStats = { ...DEFAULT_STATS, ...stats };
  let title = 'DoroDoro — Session Complete';
  let message = 'Time to switch gears!';
  let autoStart = false;

  if (state.mode === 'focus') {
    const focusMs = pomoDurationMs('focus', cfg);
    nextStats.pomodorosDone = (nextStats.pomodorosDone || 0) + 1;
    nextStats.totalFocusMs = (nextStats.totalFocusMs || 0) + focusMs;
    const targetRounds = Math.max(1, Number(cfg.roundsBeforeLong) || 4);
    if (nextRound >= targetRounds) {
      nextMode = 'long';
      nextRound = 1;
      message = `Great work! Take a ${cfg.longMin}m long break.`;
    } else {
      nextMode = 'short';
      nextRound = nextRound + 1;
      message = `Focus done! Take a ${cfg.shortMin}m short break.`;
    }
    title = 'DoroDoro — Focus Complete!';
    autoStart = !!cfg.autoStartBreak;
  } else {
    nextMode = 'focus';
    title = 'DoroDoro — Break Over!';
    message = `Ready for a ${cfg.focusMin}m focus sprint?`;
    autoStart = !!cfg.autoStartFocus;
  }

  const dur = pomoDurationMs(nextMode, cfg);
  const nextState = {
    mode: nextMode,
    round: nextRound,
    running: autoStart,
    endsAt: autoStart ? Date.now() + dur : null,
    remainingMs: dur
  };

  await chrome.storage.local.set({ pomoState: nextState, stats: nextStats });

  if (cfg.notify) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icon.png'),
      title,
      message
    });
  }

  await syncPomoAlarms();
  sync();
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'pomo-sync') {
    syncPomoAlarms().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'pomo-skip') {
    finishPomodoro().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'badge-sync') {
    updateBadge().then(() => sendResponse({ ok: true }));
    return true;
  }
});

// Events
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.url) checkTab(id, change.url);
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab?.url) checkTab(tabId, tab.url);
  } catch {}
});

['onCreated', 'onRemoved', 'onAttached', 'onDetached'].forEach(ev => {
  chrome.tabs[ev]?.addListener(() => updateBadge());
});
if (chrome.tabGroups) {
  ['onCreated', 'onUpdated', 'onRemoved'].forEach(ev => {
    chrome.tabGroups[ev]?.addListener(() => updateBadge());
  });
}

chrome.storage.onChanged.addListener((c, area) => {
  if (area === 'local' && (c.blocks || c.pomoState || c.sites)) sync();
  if (area === 'local' && c.pomoState) syncPomoAlarms();
  if (area === 'sync' && (c.features || c.tabs || c.pomoCfg)) {
    sync();
    syncPomoAlarms();
    updateBadge();
  }
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === POMO_ALARM) finishPomodoro();
  else if (alarm.name === POMO_TICK_ALARM) updateBadge();
  else sync();
});

chrome.runtime.onInstalled.addListener(() => {
  sync();
  syncPomoAlarms();
  updateBadge();
});

chrome.runtime.onStartup.addListener(() => {
  sync();
  syncPomoAlarms();
  updateBadge();
});
