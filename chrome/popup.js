$('gear').onclick = () => chrome.runtime.openOptionsPage();
$('openSpeedSettings').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('options.html#speed') });
$('openSettingsFromEmpty').onclick = () => chrome.runtime.openOptionsPage();

let popFeatures = { ...FEATURES_DEFAULT };
let activePopTab = 'pomodoro';

function selectPopTab(target) {
  activePopTab = target;
  document.querySelectorAll('[data-pop-tab]').forEach(b => {
    const on = b.dataset.popTab === target;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  ['pomodoro', 'shields', 'tabs', 'youtube'].forEach(t => {
    $(`tab-${t}`).hidden = t !== target;
  });
  $('tab-none').hidden = true;
  if (target === 'tabs') renderTabStats();
}

function applyPopFeatureVisibility() {
  const showYt = popFeatures.speed || popFeatures.quality || popFeatures.playlist !== false;
  const visibleMap = {
    pomodoro: popFeatures.pomodoro,
    shields: popFeatures.shields,
    tabs: popFeatures.tabs,
    youtube: showYt
  };

  $('popSpeedSection').hidden = !popFeatures.speed;
  $('popQualitySection').hidden = !popFeatures.quality;
  $('popPlaylistSection').hidden = !showYt;
  syncPopPlaylistToggle();

  let firstVisible = null;
  document.querySelectorAll('[data-pop-tab]').forEach(b => {
    const ok = !!visibleMap[b.dataset.popTab];
    b.hidden = !ok;
    if (ok && !firstVisible) firstVisible = b.dataset.popTab;
  });

  if (!firstVisible) {
    ['pomodoro', 'shields', 'tabs', 'youtube'].forEach(t => { $(`tab-${t}`).hidden = true; });
    $('tab-none').hidden = false;
    return;
  }
  if (!visibleMap[activePopTab]) {
    selectPopTab(firstVisible);
  } else {
    selectPopTab(activePopTab);
  }
}

document.querySelectorAll('[data-pop-tab]').forEach(btn => {
  btn.onclick = () => selectPopTab(btn.dataset.popTab);
});

// --- POMODORO ---
let pomoCfg = { ...POMO_DEFAULTS };
let pomoState = { ...POMO_STATE_DEFAULT };
let pomoTimerId = null;
let popSitesCount = 0;

function syncPomoLinkUI() {
  const on = !!pomoCfg.linkShields;
  const input = $('pomoLinkShields');
  const label = $('pomoLinkState');
  const sub = $('pomoLinkSub');
  if (input) input.checked = on;
  if (label) {
    label.textContent = on ? 'ON' : 'OFF';
    label.style.color = on ? 'var(--mint)' : 'var(--pink)';
  }
  if (sub) {
    const noun = popSitesCount === 1 ? 'site' : 'sites';
    if (!on) sub.textContent = `Uses Shields list (${popSitesCount} ${noun})`;
    else if (!popSitesCount) sub.textContent = 'Add sites in Shields tab';
    else if (pomoState.running && pomoState.mode === 'focus') sub.textContent = `Blocking ${popSitesCount} ${noun}`;
    else sub.textContent = `Ready (${popSitesCount} ${noun})`;
  }
}

$('pomoLinkShields').addEventListener('change', async () => {
  pomoCfg = { ...pomoCfg, linkShields: $('pomoLinkShields').checked };
  syncPomoLinkUI();
  await chrome.storage.sync.set({ pomoCfg });
});

function getPomoRemainingMs() {
  if (pomoState.running && pomoState.endsAt) {
    return Math.max(0, pomoState.endsAt - Date.now());
  }
  return Math.max(0, pomoState.remainingMs ?? pomoDurationMs(pomoState.mode, pomoCfg));
}

function renderPomo() {
  const rem = getPomoRemainingMs();
  const total = Math.max(1000, pomoDurationMs(pomoState.mode, pomoCfg));
  const pct = Math.max(0, Math.min(100, (rem / total) * 100));
  const isBreak = pomoState.mode !== 'focus';

  $('pomoClock').textContent = formatMMSS(rem);
  $('pomoClock').className = `pomo-clock${isBreak ? ' is-break' : ''}${pomoState.running ? ' is-running' : ''}`;

  const badge = $('pomoBadge');
  badge.textContent = pomoModeLabel(pomoState.mode);
  badge.className = `badge ${isBreak ? 'badge-open' : 'badge-mint'}`;

  $('pomoBar').className = `px-bar${isBreak ? ' gold' : ''}`;
  $('pomoBarFill').style.width = `${pct.toFixed(1)}%`;

  $('pomoToggle').textContent = pomoState.running ? 'Pause' : 'Start';
  $('pomoToggle').className = pomoState.running ? 'btn-danger' : '';

  document.querySelectorAll('[data-pomo-mode]').forEach(ch => {
    ch.classList.toggle('active', ch.dataset.pomoMode === pomoState.mode);
  });

  const roundsTotal = Math.max(1, Number(pomoCfg.roundsBeforeLong) || 4);
  const currentRound = Math.min(roundsTotal, Math.max(1, Number(pomoState.round) || 1));
  const dots = [];
  for (let i = 1; i <= roundsTotal; i++) {
    const d = document.createElement('span');
    d.className = 'round-dot';
    if (i < currentRound) d.classList.add('filled');
    else if (i === currentRound && pomoState.mode === 'focus') d.classList.add('current');
    d.title = `Round ${i} of ${roundsTotal}`;
    dots.push(d);
  }
  $('pomoRounds').replaceChildren(...dots);
  syncPomoLinkUI();

  clearInterval(pomoTimerId);
  if (pomoState.running) {
    pomoTimerId = setInterval(() => {
      const left = getPomoRemainingMs();
      $('pomoClock').textContent = formatMMSS(left);
      const t = Math.max(1000, pomoDurationMs(pomoState.mode, pomoCfg));
      $('pomoBarFill').style.width = `${Math.max(0, Math.min(100, (left / t) * 100)).toFixed(1)}%`;
      if (left <= 0) {
        clearInterval(pomoTimerId);
        chrome.runtime.sendMessage({ type: 'pomo-skip' });
      }
    }, 500);
  }
}

async function savePomoState(next) {
  pomoState = next;
  await chrome.storage.local.set({ pomoState });
  chrome.runtime.sendMessage({ type: 'pomo-sync' }).catch(() => {});
  renderPomo();
}

$('pomoToggle').onclick = () => {
  if (pomoState.running) {
    savePomoState({
      ...pomoState,
      running: false,
      remainingMs: getPomoRemainingMs(),
      endsAt: null
    });
  } else {
    const rem = getPomoRemainingMs() || pomoDurationMs(pomoState.mode, pomoCfg);
    savePomoState({
      ...pomoState,
      running: true,
      remainingMs: rem,
      endsAt: Date.now() + rem
    });
  }
};

$('pomoReset').onclick = () => {
  const dur = pomoDurationMs(pomoState.mode, pomoCfg);
  savePomoState({ ...pomoState, running: false, remainingMs: dur, endsAt: null });
};

$('pomoSkip').onclick = () => {
  chrome.runtime.sendMessage({ type: 'pomo-skip' }).catch(() => {});
};

document.querySelectorAll('[data-pomo-mode]').forEach(chip => {
  chip.onclick = () => {
    const mode = chip.dataset.pomoMode;
    const dur = pomoDurationMs(mode, pomoCfg);
    savePomoState({ ...pomoState, mode, running: false, remainingMs: dur, endsAt: null });
  };
});

// --- TAB COUNT & GROUPS ---
async function renderTabStats() {
  try {
    const allTabs = await chrome.tabs.query({});
    const winTabs = await chrome.tabs.query({ currentWindow: true });
    const ungrouped = allTabs.filter(t => t.groupId == null || t.groupId === -1);
    const groups = chrome.tabGroups ? await chrome.tabGroups.query({}) : [];

    $('tcTotal').textContent = String(allTabs.length);
    $('tcWindow').textContent = String(winTabs.length);
    $('tcUngrouped').textContent = String(ungrouped.length);
    $('tcGroups').textContent = String(groups.length);

    const list = $('groupList');
    if (!groups.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No tab groups open yet.';
      list.replaceChildren(empty);
      return;
    }

    const counts = new Map();
    const firstTabByGroup = new Map();
    for (const t of allTabs) {
      if (t.groupId != null && t.groupId !== -1) {
        counts.set(t.groupId, (counts.get(t.groupId) || 0) + 1);
        if (!firstTabByGroup.has(t.groupId)) firstTabByGroup.set(t.groupId, t);
      }
    }

    const rows = groups.map(g => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'group-row';
      btn.title = 'Click to jump to this tab group';

      const left = document.createElement('span');
      left.className = 'group-left';

      const dot = document.createElement('span');
      dot.className = 'group-dot';
      dot.style.background = GROUP_COLORS[g.color] || GROUP_COLORS.grey;

      const title = document.createElement('span');
      title.className = 'group-title';
      title.textContent = g.title || 'Untitled';

      left.append(dot, title);

      const count = document.createElement('span');
      count.className = 'group-count';
      count.textContent = String(counts.get(g.id) || 0);

      btn.append(left, count);
      btn.onclick = async () => {
        const first = firstTabByGroup.get(g.id);
        if (!first) return;
        try {
          if (chrome.tabGroups?.update) await chrome.tabGroups.update(g.id, { collapsed: false });
          await chrome.windows.update(first.windowId, { focused: true });
          await chrome.tabs.update(first.id, { active: true });
        } catch {}
      };
      return btn;
    });

    list.replaceChildren(...rows);
  } catch {
    $('groupList').replaceChildren();
  }
}

// --- YOUTUBE SPEED & QUALITY ---
let popSpeedCfg = { ...SPEED_DEFAULTS };
let popQuality = QUALITY_DEFAULT;

function renderPopSpeed() {
  const s = clampSpeed(popSpeedCfg.savedSpeed);
  $('popSpeedVal').textContent = formatSpeed(s);
  document.querySelectorAll('[data-pop-speed]').forEach(chip => {
    chip.classList.toggle('active', Math.abs(Number(chip.dataset.popSpeed) - s) < 0.001);
  });
}

async function savePopSpeed(next) {
  const s = clampSpeed(next);
  popSpeedCfg = { ...popSpeedCfg, savedSpeed: s };
  await chrome.storage.sync.set({ speed: popSpeedCfg });
  renderPopSpeed();
  setNote('popYtNote', `Speed set to ${formatSpeed(s)}`, 'ok');
}

$('popSpeedDec').onclick = () => savePopSpeed(clampSpeed(popSpeedCfg.savedSpeed) - (Number(popSpeedCfg.step) || 0.05));
$('popSpeedInc').onclick = () => savePopSpeed(clampSpeed(popSpeedCfg.savedSpeed) + (Number(popSpeedCfg.step) || 0.05));
$('popSpeedReset').onclick = () => savePopSpeed(1);
document.querySelectorAll('[data-pop-speed]').forEach(chip => {
  chip.onclick = () => savePopSpeed(Number(chip.dataset.popSpeed));
});

function renderPopQuality() {
  const grid = $('popQualityGrid');
  grid.replaceChildren(...QUALITY_LEVELS.map(q => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `quality-item${popQuality === q.id ? ' active' : ''}`;
    btn.append(document.createTextNode(q.label));
    if (q.badge) {
      const b = document.createElement('span');
      b.className = 'q-badge';
      b.textContent = q.badge;
      btn.append(b);
    }
    btn.onclick = async () => {
      popQuality = q.id;
      await chrome.storage.sync.set({ quality: popQuality });
      renderPopQuality();
      setNote('popYtNote', `Quality: ${q.label}`, 'ok');
    };
    return btn;
  }));
}

// --- YOUTUBE PLAYLIST BAR QUICK TOGGLE ---
function syncPopPlaylistToggle() {
  const on = popFeatures.playlist !== false;
  const input = $('popPlaylistToggle');
  const label = $('popPlaylistState');
  if (input) input.checked = on;
  if (label) {
    label.textContent = on ? 'ON' : 'OFF';
    label.style.color = on ? 'var(--mint)' : 'var(--pink)';
  }
}

$('popPlaylistToggle').addEventListener('change', async () => {
  const on = $('popPlaylistToggle').checked;
  popFeatures = { ...popFeatures, playlist: on };
  syncPopPlaylistToggle();
  await chrome.storage.sync.set({ features: popFeatures });
  setNote('popYtNote', on ? 'Playlist bar enabled' : 'Playlist bar hidden', on ? 'ok' : 'warn');
});

// --- INITIAL LOAD ---
Promise.all([
  chrome.storage.sync.get({
    features: FEATURES_DEFAULT,
    pomoCfg: POMO_DEFAULTS,
    speed: SPEED_DEFAULTS,
    quality: QUALITY_DEFAULT
  }),
  chrome.storage.local.get({
    pomoState: POMO_STATE_DEFAULT,
    stats: DEFAULT_STATS,
    sites: ''
  })
]).then(([syncData, localData]) => {
  popFeatures = { ...FEATURES_DEFAULT, ...(syncData.features || {}) };
  pomoCfg = { ...POMO_DEFAULTS, ...(syncData.pomoCfg || {}) };
  pomoState = { ...POMO_STATE_DEFAULT, ...(localData.pomoState || {}) };
  popSitesCount = parseSitesList(localData.sites).length;
  popSpeedCfg = { ...SPEED_DEFAULTS, ...(syncData.speed || {}) };
  popQuality = syncData.quality || QUALITY_DEFAULT;

  if ($('statPomos')) $('statPomos').textContent = String((localData.stats || DEFAULT_STATS).pomodorosDone || 0);

  renderPomo();
  renderPopSpeed();
  renderPopQuality();
  applyPopFeatureVisibility();
  renderTabStats();
});

chrome.storage.onChanged.addListener((c, area) => {
  if (area === 'sync') {
    if (c.features) {
      popFeatures = { ...FEATURES_DEFAULT, ...(c.features.newValue || {}) };
      applyPopFeatureVisibility();
    }
    if (c.pomoCfg) {
      pomoCfg = { ...POMO_DEFAULTS, ...(c.pomoCfg.newValue || {}) };
      renderPomo();
    }
    if (c.speed) {
      popSpeedCfg = { ...SPEED_DEFAULTS, ...(c.speed.newValue || {}) };
      renderPopSpeed();
    }
    if (c.quality) {
      popQuality = c.quality.newValue || QUALITY_DEFAULT;
      renderPopQuality();
    }
  }
  if (area === 'local') {
    if (c.pomoState) {
      pomoState = { ...POMO_STATE_DEFAULT, ...(c.pomoState.newValue || {}) };
      renderPomo();
    }
    if (c.sites) {
      popSitesCount = parseSitesList(c.sites.newValue).length;
      syncPomoLinkUI();
    }
    if (c.stats && $('statPomos')) {
      $('statPomos').textContent = String((c.stats.newValue || DEFAULT_STATS).pomodorosDone || 0);
    }
  }
});
