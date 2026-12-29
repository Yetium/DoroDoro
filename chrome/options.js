// --- TAB NAVIGATION ---
function activateTab(target) {
  document.querySelectorAll('.tabs [data-tab]').forEach(b => {
    const on = b.dataset.tab === target;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('[data-panel]').forEach(p => {
    p.hidden = p.dataset.panel !== target;
  });
}

document.querySelectorAll('.tabs [data-tab]').forEach(btn => {
  btn.onclick = () => {
    const target = btn.dataset.tab;
    activateTab(target);
    history.replaceState(null, '', '#' + target);
  };
});

const initialTab = location.hash.slice(1);
if (initialTab && document.querySelector(`[data-panel="${initialTab}"]`)) {
  activateTab(initialTab);
}

// --- DIRTY STATE & GLOBAL STATUS ---
let isDirty = false;
function setGlobalStatus(text, kind = '') {
  const wrap = $('globalStatus');
  wrap.className = 'save-bar-status' + (kind ? ' ' + kind : '');
  $('globalNote').textContent = text;
}
function markDirty() {
  if (isDirty) return;
  isDirty = true;
  $('dirtyBadge').hidden = false;
  setGlobalStatus('You have unsaved changes.', 'warn');
}
function clearDirty(msg = 'All settings saved!') {
  isDirty = false;
  $('dirtyBadge').hidden = true;
  setGlobalStatus(msg, 'ok');
}

// --- FEATURE TOGGLE SWITCHES ---
const featureInputs = () => [...document.querySelectorAll('[data-feature]')];

function syncFeatureUI() {
  for (const input of featureInputs()) {
    const name = input.dataset.feature;
    const on = input.checked;
    const label = input.parentElement?.querySelector('.ft-state');
    if (label) {
      label.textContent = on ? 'ON' : 'OFF';
      label.style.color = on ? 'var(--mint)' : 'var(--pink)';
    }
    const body = document.querySelector(`[data-body-for="${name}"]`);
    if (body) body.classList.toggle('panel-disabled-body', !on);

    const tabBtn = document.querySelector(`.tabs [data-tab="${name}"]`);
    if (tabBtn) {
      let dot = tabBtn.querySelector('.tab-off-dot');
      if (!on && !dot) {
        dot = document.createElement('span');
        dot.className = 'tab-off-dot';
        dot.title = 'Module disabled';
        tabBtn.append(dot);
      } else if (on && dot) {
        dot.remove();
      }
    }

    // Disabling Shields also disables Block Screen
    if (name === 'shields') {
      const screenBody = document.querySelector('[data-body-for="screen"]');
      if (screenBody) screenBody.classList.toggle('panel-disabled-body', !on);
      $('screenDisabledBanner').hidden = on;
      const sb = $('screenStateBadge');
      if (sb) {
        sb.textContent = on ? 'LINKED TO SHIELDS' : 'DISABLED';
        sb.className = `badge ${on ? 'badge-mint' : 'badge-strict'}`;
      }
      const screenTab = document.querySelector('.tabs [data-tab="screen"]');
      if (screenTab) {
        let dot = screenTab.querySelector('.tab-off-dot');
        if (!on && !dot) {
          dot = document.createElement('span');
          dot.className = 'tab-off-dot';
          dot.title = 'Disabled with Shields';
          screenTab.append(dot);
        } else if (on && dot) {
          dot.remove();
        }
      }
    }
  }
}

featureInputs().forEach(input => {
  input.addEventListener('change', () => {
    syncFeatureUI();
    markDirty();
  });
});

// --- 3x2 VISUAL POSITION PICKERS ---
function syncPosGroup(selectId) {
  const val = $(selectId).value;
  document.querySelectorAll(`.pos-screen[data-pos-group="${selectId}"] .pos-dot`).forEach(btn => {
    btn.classList.toggle('active', btn.dataset.pos === val);
  });
}

document.querySelectorAll('.pos-screen[data-pos-group]').forEach(group => {
  const selectId = group.dataset.posGroup;
  group.querySelectorAll('.pos-dot').forEach(btn => {
    btn.onclick = () => {
      $(selectId).value = btn.dataset.pos;
      syncPosGroup(selectId);
      markDirty();
    };
  });
});

// --- BLOCK SCREEN ---
const fields = ['action', 'redirect', 'title', 'message', 'fit', 'color', 'sound', 'loop', 'timer'];
const prop = id => ($(id).type === 'checkbox' ? 'checked' : 'value');
let thumbUrl = null;

function revokeThumb() {
  if (thumbUrl) {
    URL.revokeObjectURL(thumbUrl);
    thumbUrl = null;
  }
}
window.addEventListener('pagehide', revokeThumb);

function syncActionUI() {
  const action = $('action').value;
  $('redirectGroup').hidden = action !== 'redirect';
  $('screenGroup').hidden = action !== 'screen';
}

async function refreshMediaCard() {
  revokeThumb();
  const file = await media('readonly', m => m.get('file')).catch(() => null);
  const thumb = $('mediaThumb');
  if (!file) {
    thumb.hidden = true;
    thumb.removeAttribute('src');
    $('mediaName').textContent = 'Using pixel slime mascot';
    $('mediaMeta').textContent = 'Upload an image, GIF, or MP4 to replace it.';
    $('remove').disabled = true;
    return;
  }
  const label = file.name || (file.type?.startsWith('video') ? 'Saved video' : 'Saved image');
  $('mediaName').textContent = label;
  $('mediaMeta').textContent = `${file.type || 'media'} \u00b7 ${formatBytes(file.size || 0)}`;
  $('remove').disabled = false;

  if (file.type && file.type.startsWith('image')) {
    thumbUrl = URL.createObjectURL(file);
    thumb.src = thumbUrl;
    thumb.hidden = false;
  } else {
    thumb.hidden = true;
    thumb.removeAttribute('src');
  }
}

$('action').addEventListener('change', () => { syncActionUI(); markDirty(); });
document.querySelectorAll('.swatch').forEach(sw => {
  sw.onclick = () => {
    $('color').value = sw.dataset.color;
    markDirty();
  };
});
$('file').onchange = () => {
  const file = $('file').files[0];
  markDirty();
  if (file && file.size > 25 * 1024 * 1024) {
    setGlobalStatus(`Large file (${formatBytes(file.size)}). Click Save All Settings to store it.`, 'warn');
  }
};
$('remove').onclick = async () => {
  await media('readwrite', store => store.delete('file'));
  $('file').value = '';
  await refreshMediaCard();
  setGlobalStatus('Custom file removed. Back to the slime mascot!', 'ok');
};

// --- BLOCK WEBSITES UNLOCK PHRASE ---
function syncBlockPhraseCount() {
  $('blockPhraseCount').textContent = `${$('blockPhrase').value.length} / 200`;
}
$('blockPhrase').addEventListener('input', () => { syncBlockPhraseCount(); markDirty(); });
$('resetBlockPhrase').onclick = () => {
  $('blockPhrase').value = DEFAULT_BLOCK_PHRASE;
  syncBlockPhraseCount();
  markDirty();
};

// --- YOUTUBE LOCK ---
const lockOptInputs = () => [...document.querySelectorAll('[data-lock-opt]')];

function readLockOptions() {
  const opts = { ...LOCK_DEFAULTS };
  lockOptInputs().forEach(input => { opts[input.dataset.lockOpt] = input.checked; });
  return opts;
}

function syncLockOptsCount() {
  const inputs = lockOptInputs();
  const checked = inputs.filter(i => i.checked).length;
  const badge = $('lockOptsCount');
  if (badge) {
    badge.textContent = `${checked} / ${inputs.length}`;
    badge.className = `badge ${checked === 0 ? 'badge-strict' : checked === inputs.length ? 'badge-mint' : 'badge-gold'}`;
  }
  const btn = $('lockSelectAll');
  if (btn) {
    btn.textContent = checked === inputs.length ? 'Uncheck All' : 'Select All';
  }
}

function loadLockOptionsUI(cfg) {
  const opts = { ...LOCK_DEFAULTS, ...(cfg || {}) };
  lockOptInputs().forEach(input => {
    input.checked = opts[input.dataset.lockOpt] !== false;
  });
  syncLockOptsCount();
}

lockOptInputs().forEach(input => {
  input.addEventListener('change', () => {
    syncLockOptsCount();
    markDirty();
  });
});

$('lockSelectAll').onclick = () => {
  const inputs = lockOptInputs();
  const allOn = inputs.every(i => i.checked);
  inputs.forEach(i => { i.checked = !allOn; });
  syncLockOptsCount();
  markDirty();
};

function syncPhraseCount() {
  $('phraseCount').textContent = `${$('phrase').value.length} / 200`;
}
$('phrase').addEventListener('input', () => { syncPhraseCount(); markDirty(); });
$('resetPhrase').onclick = () => {
  $('phrase').value = DEFAULT;
  syncPhraseCount();
  markDirty();
};

// --- PLAYBACK SPEED & CUSTOM KEYBIND RECORDER ---
let speedState = { ...SPEED_DEFAULTS };
let recordingTarget = null;
const MOD_CODES = new Set(['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight']);

function renderKeybinds() {
  document.querySelectorAll('.keybind-btn[data-key-target]').forEach(btn => {
    const key = btn.dataset.keyTarget;
    const isRec = recordingTarget === key;
    const val = speedState[key] || '';
    btn.classList.toggle('recording', isRec);
    btn.classList.toggle('is-empty', !isRec && !val);
    btn.textContent = isRec ? 'Press any key...' : (val ? keyLabel(val) : 'Unbound');
  });
}

function stopRecording() {
  if (!recordingTarget) return;
  recordingTarget = null;
  renderKeybinds();
}

document.querySelectorAll('.keybind-btn[data-key-target]').forEach(btn => {
  btn.onclick = () => {
    const key = btn.dataset.keyTarget;
    recordingTarget = recordingTarget === key ? null : key;
    renderKeybinds();
  };
});

document.querySelectorAll('[data-key-clear]').forEach(btn => {
  btn.onclick = () => {
    const key = btn.dataset.keyClear;
    if (recordingTarget === key) recordingTarget = null;
    speedState[key] = '';
    renderKeybinds();
    markDirty();
  };
});

window.addEventListener('keydown', e => {
  if (!recordingTarget) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.code === 'Escape') {
    stopRecording();
    return;
  }
  if (MOD_CODES.has(e.code)) return;
  speedState[recordingTarget] = e.code;
  recordingTarget = null;
  renderKeybinds();
  markDirty();
}, true);

function syncStepChips() {
  const val = Number($('speedStep').value);
  document.querySelectorAll('.chip[data-step]').forEach(chip => {
    chip.classList.toggle('active', Math.abs(Number(chip.dataset.step) - val) < 0.001);
  });
}

function syncDisplayCards(mode) {
  speedState.display = mode;
  document.querySelectorAll('.display-card[data-display]').forEach(card => {
    card.classList.toggle('active', card.dataset.display === mode);
  });
}

function loadSpeedUI(cfg) {
  speedState = { ...SPEED_DEFAULTS, ...(cfg || {}) };
  recordingTarget = null;
  renderKeybinds();
  $('speedStep').value = String(speedState.step);
  $('wheelShift').checked = speedState.wheelShift !== false;
  $('speedRemember').checked = speedState.remember !== false;
  $('speedAllSites').checked = !!speedState.allSites;
  $('speedPos').value = speedState.pos || 'top-middle';
  syncStepChips();
  syncDisplayCards(speedState.display || 'hover');
  syncPosGroup('speedPos');
}

document.querySelectorAll('.chip[data-step]').forEach(chip => {
  chip.onclick = () => {
    $('speedStep').value = chip.dataset.step;
    syncStepChips();
    markDirty();
  };
});
$('speedStep').addEventListener('input', () => { syncStepChips(); markDirty(); });

document.querySelectorAll('.display-card[data-display]').forEach(card => {
  card.onclick = () => {
    syncDisplayCards(card.dataset.display);
    markDirty();
  };
});

$('resetSpeed').onclick = () => {
  loadSpeedUI(SPEED_DEFAULTS);
  markDirty();
  setGlobalStatus('Speed defaults restored. Click Save All Settings to apply.', 'warn');
};

// --- DEFAULT VIDEO QUALITY ---
let currentQuality = QUALITY_DEFAULT;

function renderQualityList() {
  const list = $('qualityList');
  list.replaceChildren(...QUALITY_LEVELS.map(q => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `quality-item${currentQuality === q.id ? ' active' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(currentQuality === q.id));
    btn.append(document.createTextNode(q.label));
    if (q.badge) {
      const b = document.createElement('span');
      b.className = 'q-badge';
      b.textContent = q.badge;
      btn.append(b);
    }
    btn.onclick = () => {
      currentQuality = q.id;
      renderQualityList();
      markDirty();
    };
    return btn;
  }));
}

// --- PLAYLIST PROGRESS BAR ---
let playlistState = { ...PLAYLIST_DEFAULTS };

function syncPlaylistStyleCards(style) {
  playlistState.barStyle = style;
  document.querySelectorAll('.pl-style-card[data-pl-style]').forEach(card => {
    card.classList.toggle('active', card.dataset.plStyle === style);
  });
}

function loadPlaylistUI(cfg) {
  playlistState = { ...PLAYLIST_DEFAULTS, ...(cfg || {}) };
  syncPlaylistStyleCards(playlistState.barStyle || 'segmented');
  $('plTheme').value = playlistState.theme || 'auto';
  $('plShowOnWatch').checked = playlistState.showOnWatch !== false;
  $('plShowOnPage').checked = playlistState.showOnPage !== false;
  $('plUseSpeed').checked = playlistState.useSpeed !== false;
  $('plShowAvg').checked = !!playlistState.showAvg;
  $('plShowWatchedBars').checked = playlistState.showWatchedBars !== false;
  $('plShowSpeedMatrix').checked = playlistState.showSpeedMatrix !== false;
}

document.querySelectorAll('.pl-style-card[data-pl-style]').forEach(card => {
  card.onclick = () => {
    syncPlaylistStyleCards(card.dataset.plStyle);
    markDirty();
  };
});

$('resetPlaylist').onclick = () => {
  loadPlaylistUI(PLAYLIST_DEFAULTS);
  markDirty();
  setGlobalStatus('Playlist defaults restored. Click Save All Settings to apply.', 'warn');
};

// Mark dirty on remaining setting controls
const dirtyIds = [
  'pomoFocusMin', 'pomoShortMin', 'pomoLongMin', 'pomoRounds',
  'pomoAutoBreak', 'pomoAutoFocus', 'pomoNotify', 'pomoLinkShields',
  'tabsShowBadge', 'tabsBadgeSource',
  'persistReload',
  'wheelShift', 'speedRemember', 'speedAllSites',
  'plTheme', 'plShowOnWatch', 'plShowOnPage', 'plUseSpeed',
  'plShowAvg', 'plShowWatchedBars', 'plShowSpeedMatrix',
  'redirect', 'title', 'message', 'fit', 'color', 'sound', 'loop', 'timer'
];
dirtyIds.forEach(id => {
  const el = $(id);
  if (!el) return;
  el.addEventListener('input', markDirty);
  el.addEventListener('change', markDirty);
});

// --- GLOBAL SAVE ALL ---
async function saveAllSettings() {
  // Validate Block Screen
  const screen = Object.fromEntries(fields.map(f => [f, $(f)[prop(f)]]));
  screen.redirect = String(screen.redirect || '').trim();
  if (screen.action === 'redirect' && !/^https?:\/\/.+/.test(screen.redirect)) {
    activateTab('screen');
    setGlobalStatus('Block Screen: enter a full redirect address starting with https://', 'err');
    return false;
  }

  // Validate Speed step
  const step = Number($('speedStep').value);
  if (!(step >= 0.01 && step <= 1)) {
    activateTab('speed');
    setGlobalStatus('Speed step must be between 0.01 and 1.', 'err');
    return false;
  }

  // Validate Pomodoro durations
  const focusMin = Math.round(Number($('pomoFocusMin').value));
  const shortMin = Math.round(Number($('pomoShortMin').value));
  const longMin = Math.round(Number($('pomoLongMin').value));
  const roundsBeforeLong = Math.round(Number($('pomoRounds').value));
  if (!(focusMin >= 1 && focusMin <= 120 && shortMin >= 1 && shortMin <= 60 && longMin >= 1 && longMin <= 60 && roundsBeforeLong >= 1 && roundsBeforeLong <= 12)) {
    activateTab('pomodoro');
    setGlobalStatus('Check Pomodoro durations (Focus 1–120m, Breaks 1–60m, Rounds 1–12).', 'err');
    return false;
  }

  // Validate YouTube Lock options
  const lockOptions = readLockOptions();
  if (!Object.values(lockOptions).some(Boolean)) {
    activateTab('lock');
    setGlobalStatus('YouTube Lock: select at least one thing to lock.', 'err');
    return false;
  }

  // Gather feature toggles
  const features = { ...FEATURES_DEFAULT };
  featureInputs().forEach(input => { features[input.dataset.feature] = input.checked; });

  const phrase = cleanPhrase($('phrase').value);
  const blockPhrase = cleanPhrase($('blockPhrase').value, DEFAULT_BLOCK_PHRASE);
  const speed = {
    ...speedState,
    enabled: features.speed,
    decKey: speedState.decKey || '',
    incKey: speedState.incKey || '',
    resetKey: speedState.resetKey || '',
    step: Math.round(step * 100) / 100,
    wheelShift: $('wheelShift').checked,
    remember: $('speedRemember').checked,
    allSites: $('speedAllSites').checked,
    display: speedState.display || 'hover',
    pos: $('speedPos').value
  };

  const pomoCfg = {
    focusMin,
    shortMin,
    longMin,
    roundsBeforeLong,
    autoStartBreak: $('pomoAutoBreak').checked,
    autoStartFocus: $('pomoAutoFocus').checked,
    notify: $('pomoNotify').checked,
    linkShields: $('pomoLinkShields').checked
  };

  const tabs = {
    showBadge: $('tabsShowBadge').checked,
    badgeSource: $('tabsBadgeSource').value
  };

  const playlist = {
    showOnWatch: $('plShowOnWatch').checked,
    showOnPage: $('plShowOnPage').checked,
    useSpeed: $('plUseSpeed').checked,
    showAvg: $('plShowAvg').checked,
    showWatchedBars: $('plShowWatchedBars').checked,
    showSpeedMatrix: $('plShowSpeedMatrix').checked,
    barStyle: playlistState.barStyle || 'segmented',
    theme: $('plTheme').value || 'auto'
  };

  try {
    const file = $('file').files[0];
    if (file) {
      await media('readwrite', store => store.put(file, 'file'));
      $('file').value = '';
    }
    await chrome.storage.local.set({ screen });
    await chrome.storage.sync.set({
      features,
      pomoCfg,
      tabs,
      phrase,
      blockPhrase,
      pos: $('pos').value,
      persistReload: $('persistReload').checked,
      lockOptions,
      speed,
      quality: currentQuality,
      playlist
    });
    playlistState = playlist;
    speedState = speed;
    $('phrase').value = phrase;
    syncPhraseCount();
    $('blockPhrase').value = blockPhrase;
    syncBlockPhraseCount();
    await refreshMediaCard();
    chrome.runtime.sendMessage({ type: 'badge-sync' }).catch(() => {});
  } catch {
    setGlobalStatus('Couldn’t save settings (try a smaller media file).', 'err');
    return false;
  }

  clearDirty('All settings saved!');
  return true;
}

$('saveAll').onclick = saveAllSettings;
$('preview').onclick = async () => {
  if (await saveAllSettings()) chrome.tabs.create({ url: 'blocked.html?preview' });
};

// Ctrl+S / Cmd+S saves all settings
window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveAllSettings();
  }
});

// --- INITIAL LOAD ---
(async () => {
  const [{ screen, stats = DEFAULT_STATS }, syncData] = await Promise.all([
    chrome.storage.local.get(['screen', 'stats']),
    chrome.storage.sync.get({
      features: FEATURES_DEFAULT,
      pomoCfg: POMO_DEFAULTS,
      tabs: TABS_DEFAULTS,
      phrase: DEFAULT,
      blockPhrase: DEFAULT_BLOCK_PHRASE,
      pos: 'bottom-middle',
      persistReload: true,
      lockOptions: LOCK_DEFAULTS,
      speed: SPEED_DEFAULTS,
      quality: QUALITY_DEFAULT,
      playlist: PLAYLIST_DEFAULTS
    })
  ]);

  if ($('statPomos')) $('statPomos').textContent = String((stats || DEFAULT_STATS).pomodorosDone || 0);

  const features = { ...FEATURES_DEFAULT, ...(syncData.features || {}) };
  featureInputs().forEach(input => { input.checked = features[input.dataset.feature] !== false; });
  syncFeatureUI();

  const pCfg = { ...POMO_DEFAULTS, ...(syncData.pomoCfg || {}) };
  $('pomoFocusMin').value = String(pCfg.focusMin);
  $('pomoShortMin').value = String(pCfg.shortMin);
  $('pomoLongMin').value = String(pCfg.longMin);
  $('pomoRounds').value = String(pCfg.roundsBeforeLong);
  $('pomoAutoBreak').checked = !!pCfg.autoStartBreak;
  $('pomoAutoFocus').checked = !!pCfg.autoStartFocus;
  $('pomoNotify').checked = pCfg.notify !== false;
  $('pomoLinkShields').checked = !!pCfg.linkShields;

  const tCfg = { ...TABS_DEFAULTS, ...(syncData.tabs || {}) };
  $('tabsShowBadge').checked = tCfg.showBadge !== false;
  $('tabsBadgeSource').value = tCfg.badgeSource || 'total';

  const s = { ...SCREEN, ...screen };
  fields.forEach(f => ($(f)[prop(f)] = s[f]));
  syncActionUI();

  $('phrase').value = syncData.phrase;
  $('blockPhrase').value = syncData.blockPhrase;
  syncBlockPhraseCount();
  $('pos').value = syncData.pos;
  $('persistReload').checked = syncData.persistReload !== false;
  loadLockOptionsUI(syncData.lockOptions);
  syncPosGroup('pos');
  syncPhraseCount();

  loadSpeedUI(syncData.speed);

  currentQuality = syncData.quality || QUALITY_DEFAULT;
  renderQualityList();

  loadPlaylistUI(syncData.playlist);

  await refreshMediaCard();
})();

chrome.storage.onChanged.addListener((c, area) => {
  if (area === 'local' && c.stats && $('statPomos')) {
    $('statPomos').textContent = String((c.stats.newValue || DEFAULT_STATS).pomodorosDone || 0);
  }
});
