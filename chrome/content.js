(() => {
  const LOCK_KEY = 'vl-lock-v2';
  let lock = null; // { id, time, rate, phrase, url, prevDisablePiP }
  let pos = 'bottom-middle';
  let persistReload = true;
  let features = { ...FEATURES_DEFAULT };
  let lockOpts = { ...LOCK_DEFAULTS };
  let speedCfg = { ...SPEED_DEFAULTS };
  let qualityPref = QUALITY_DEFAULT;
  let playerObs = null;
  let mountObs = null;
  let flashTimer = null;
  let saveSpeedTimer = null;
  let lastSpeedVideoId = null;

  const $ = s => document.querySelector(s);
  const player = () => $('#movie_player') || $('#player');
  const video = () => player()?.querySelector('video');
  const videoId = () => (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null);
  const isAd = () => !!player()?.classList.contains('ad-showing');

  // Load crisp bundled fonts for YouTube overlay
  const fontDefs = [
    ['VLChakra', 'fonts/ChakraPetch-Medium.ttf', { weight: '500' }],
    ['VLChakra', 'fonts/ChakraPetch-Bold.ttf', { weight: '700' }],
    ['VLMono', 'fonts/JetBrainsMono.ttf', {}]
  ];
  for (const [family, path, desc] of fontDefs) {
    new FontFace(family, `url(${chrome.runtime.getURL(path)})`, desc)
      .load()
      .then(f => document.fonts.add(f))
      .catch(() => {});
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function pixelLockIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const rects = [
      ['vl-shackle vl-ajar', 4, 3, 2, 4],
      ['vl-shackle vl-ajar', 5, 1, 6, 2],
      ['vl-shackle vl-ajar', 10, 2, 2, 2],
      ['vl-shackle vl-shut', 4, 2, 2, 5],
      ['vl-shackle vl-shut', 5, 1, 6, 2],
      ['vl-shackle vl-shut', 10, 2, 2, 5],
      ['vl-body', 2, 7, 12, 8],
      ['vl-keyhole', 7, 10, 2, 2],
      ['vl-keyhole', 7.5, 12, 1, 2]
    ];
    for (const [cls, x, y, w, h] of rects) {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('class', cls);
      r.setAttribute('x', x);
      r.setAttribute('y', y);
      r.setAttribute('width', w);
      r.setAttribute('height', h);
      svg.append(r);
    }
    return svg;
  }

  function requestQuality() {
    const q = features.quality ? qualityPref : 'auto';
    window.postMessage({ source: 'vl-content', type: 'set-quality', quality: q }, '*');
  }

  function saveSessionLock() {
    try {
      if (lock && persistReload) {
        sessionStorage.setItem(LOCK_KEY, JSON.stringify({
          id: lock.id,
          time: lock.time,
          rate: lock.rate,
          phrase: lock.phrase,
          url: lock.url
        }));
      } else {
        sessionStorage.removeItem(LOCK_KEY);
      }
    } catch {}
  }

  function loadSessionLock() {
    if (!persistReload) return null;
    try {
      const raw = sessionStorage.getItem(LOCK_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (saved && saved.id && saved.id === videoId()) return saved;
    } catch {}
    return null;
  }

  chrome.storage.sync.get({
    pos: 'bottom-middle',
    persistReload: true,
    features: FEATURES_DEFAULT,
    lockOptions: LOCK_DEFAULTS,
    speed: SPEED_DEFAULTS,
    quality: QUALITY_DEFAULT
  }).then(x => {
    pos = x.pos;
    persistReload = x.persistReload !== false;
    features = { ...FEATURES_DEFAULT, ...(x.features || {}) };
    lockOpts = { ...LOCK_DEFAULTS, ...(x.lockOptions || {}) };
    speedCfg = { ...SPEED_DEFAULTS, ...(x.speed || {}) };
    qualityPref = x.quality || QUALITY_DEFAULT;
    if (!features.lock && lock) release();
    paint();
    applySavedSpeed();
    requestQuality();
    if (features.lock) tryRestoreLock();
  });

  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'sync') return;
    if (c.pos) pos = c.pos.newValue;
    if (c.persistReload) {
      persistReload = c.persistReload.newValue !== false;
      saveSessionLock();
    }
    if (c.features) {
      features = { ...FEATURES_DEFAULT, ...(c.features.newValue || {}) };
      if (!features.lock && lock) release();
      requestQuality();
    }
    if (c.lockOptions) {
      lockOpts = { ...LOCK_DEFAULTS, ...(c.lockOptions.newValue || {}) };
      if (lock) {
        applyPiPGuard(!!lockOpts.pip);
        if (lockOpts.playPause) {
          const v = video();
          if (v && !v.ended && !isAd() && v.paused) v.play().catch(() => {});
        }
      }
    }
    if (c.speed) {
      speedCfg = { ...SPEED_DEFAULTS, ...(c.speed.newValue || {}) };
      if (features.speed && speedCfg.enabled && speedCfg.remember && !(lock && lockOpts.speed) && video()) {
        applySavedSpeed();
      }
    }
    if (c.quality) {
      qualityPref = c.quality.newValue || QUALITY_DEFAULT;
      requestQuality();
    }
    paint();
  });

  function flashSpeedHud() {
    const hud = $('#vl-root .vl-speed');
    if (!hud) return;
    hud.classList.add('vl-speed-flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => hud.classList.remove('vl-speed-flash'), 900);
  }

  function setSpeed(next, silent = false) {
    if (lock && lockOpts.speed) {
      openBox();
      return;
    }
    const v = video();
    if (!v || !videoId() || isAd()) return;
    const s = clampSpeed(next);
    v.playbackRate = s;
    if (lock) lock.rate = s;
    if (speedCfg.remember) {
      speedCfg.savedSpeed = s;
      clearTimeout(saveSpeedTimer);
      saveSpeedTimer = setTimeout(() => {
        chrome.storage.sync.set({ speed: { ...speedCfg, savedSpeed: s } });
      }, 250);
    }
    paintSpeed(s);
    if (!silent) {
      flashSpeedHud();
    }
  }

  function applySavedSpeed() {
    if ((lock && lockOpts.speed) || !features.speed || !speedCfg.enabled || !speedCfg.remember) return;
    const v = video();
    const vid = videoId();
    if (!v || !vid || isAd()) return;
    const target = clampSpeed(speedCfg.savedSpeed);
    if (Math.abs(v.playbackRate - target) > 0.001) {
      v.playbackRate = target;
    }
    lastSpeedVideoId = vid;
    paintSpeed(target);
  }

  function paintSpeed(rateOverride) {
    const root = $('#vl-root');
    const hud = root?.querySelector('.vl-speed');
    if (!hud) return;
    const visible = features.speed && speedCfg.enabled && !!videoId();
    hud.hidden = !visible;
    if (!visible) return;

    const shiftClass =
      features.lock && speedCfg.pos === pos
        ? (pos.startsWith('bottom') ? ' vl-speed-shift-top' : ' vl-speed-shift-left')
        : '';

    hud.dataset.pos = speedCfg.pos;
    hud.className = `vl-speed mode-${speedCfg.display}${shiftClass}`;

    const rate = rateOverride != null ? rateOverride : (video()?.playbackRate || 1);
    const val = hud.querySelector('.vl-speed-val');
    const dec = hud.querySelector('.vl-speed-dec');
    const inc = hud.querySelector('.vl-speed-inc');
    if (val) {
      val.textContent = formatSpeed(rate);
      val.title = `Click to reset to 1× (${keyLabel(speedCfg.resetKey)})`;
    }
    if (dec) dec.title = `Decrease speed (${keyLabel(speedCfg.decKey)})`;
    if (inc) inc.title = `Increase speed (${keyLabel(speedCfg.incKey)})`;
  }

  function watchPlayerClass(p) {
    if (playerObs) playerObs.disconnect();
    playerObs = new MutationObserver(() => paint());
    playerObs.observe(p, { attributes: true, attributeFilter: ['class'] });
  }

  function renderPhraseGuide(root, typed, target) {
    const guide = root.querySelector('.vl-phrase');
    const fill = root.querySelector('.vl-bar-fill');
    const count = root.querySelector('.vl-count');
    const p = matchProgress(typed, target);

    guide.replaceChildren();
    guide.append(el('span', 'vl-ch-ok', p.targetNorm.slice(0, p.matched)));
    if (p.hasError && p.matched < p.targetNorm.length) {
      guide.append(el('span', 'vl-ch-err', p.targetNorm[p.matched]));
      guide.append(el('span', 'vl-ch-rem', p.targetNorm.slice(p.matched + 1)));
    } else {
      guide.append(el('span', 'vl-ch-rem', p.targetNorm.slice(p.matched)));
    }

    const pct = p.total ? Math.round((p.matched / p.total) * 100) : 0;
    fill.style.width = `${pct}%`;
    fill.classList.toggle('vl-err', p.hasError);
    count.textContent = `${p.matched} / ${p.total}`;
    return p;
  }

  function build() {
    const p = player();
    if (!p) return false;
    if ($('#vl-root')?.parentElement === p) {
      paint();
      return true;
    }
    $('#vl-root')?.remove();

    const root = el('div');
    root.id = 'vl-root';

    const shield = el('div', 'vl-shield');
    const btn = el('button', 'vl-toggle');
    btn.type = 'button';
    btn.append(pixelLockIcon());

    // Playback speed HUD
    const speedHud = el('div', 'vl-speed');
    const decBtn = el('button', 'vl-speed-btn vl-speed-dec', '«');
    decBtn.type = 'button';
    decBtn.onclick = () => setSpeed((video()?.playbackRate || 1) - (Number(speedCfg.step) || 0.05));

    const valBtn = el('button', 'vl-speed-val', '1×');
    valBtn.type = 'button';
    valBtn.onclick = () => setSpeed(1);

    const incBtn = el('button', 'vl-speed-btn vl-speed-inc', '»');
    incBtn.type = 'button';
    incBtn.onclick = () => setSpeed((video()?.playbackRate || 1) + (Number(speedCfg.step) || 0.05));

    speedHud.append(decBtn, valBtn, incBtn);

    // Unlock modal
    const box = el('div', 'vl-box');
    const card = el('div', 'vl-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', 'Unlock video');

    const badge = el('span', 'vl-badge', 'QUEST LOCKED');
    const title = el('h2', '', 'HOLD THE LINE');
    const hint = el('p', 'vl-hint', 'Type the sentence below to unlock:');
    const phrase = el('p', 'vl-phrase');

    const bar = el('div', 'vl-bar');
    const fill = el('div', 'vl-bar-fill');
    bar.append(fill);

    const meta = el('div', 'vl-meta');
    meta.append(el('span', '', 'UNLOCK PROGRESS'), el('span', 'vl-count', '0 / 0'));

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'vl-input';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = 'Start typing...';
    ['paste', 'drop'].forEach(t => input.addEventListener(t, e => e.preventDefault()));

    const msg = el('p', 'vl-msg');
    msg.setAttribute('role', 'status');

    const back = el('button', 'vl-btn', 'Keep watching');
    back.type = 'button';
    const stop = el('button', 'vl-btn vl-quiet', 'Unlock');
    stop.type = 'button';
    const row = el('div', 'vl-row');
    row.append(back, stop);

    card.append(badge, title, hint, phrase, bar, meta, input, msg, row);
    box.append(card);
    root.append(shield, speedHud, btn, box);

    ['click', 'dblclick', 'mousedown', 'mouseup', 'contextmenu'].forEach(t => {
      root.addEventListener(t, e => e.stopPropagation());
    });

    input.addEventListener('input', () => {
      if (!lock) return;
      const res = renderPhraseGuide(root, input.value, lock.phrase);
      msg.textContent = res.hasError ? 'Check the highlighted letter.' : '';
      if (res.exact) release();
    });

    btn.onclick = () => (lock ? openBox() : engage());
    shield.onclick = openBox;
    box.addEventListener('click', e => { if (e.target === box) closeBox(); });
    back.onclick = closeBox;
    stop.onclick = tryUnlock;

    p.append(root);
    watchPlayerClass(p);
    paint();
    return true;
  }

  function applyPiPGuard(locked) {
    const v = video();
    if (!v) return;
    if (locked) {
      if (lock && lock.prevDisablePiP === undefined) {
        lock.prevDisablePiP = !!v.disablePictureInPicture;
      }
      v.disablePictureInPicture = true;
      if (document.pictureInPictureElement === v) {
        document.exitPictureInPicture?.().catch(() => {});
      }
    } else if (lock && lock.prevDisablePiP !== undefined) {
      v.disablePictureInPicture = lock.prevDisablePiP;
    }
  }

  async function engage() {
    if (!features.lock) return;
    const v = video();
    const id = videoId();
    if (!v || !id || v.ended || isAd()) return;
    const { phrase } = await chrome.storage.sync.get({ phrase: DEFAULT });
    lock = {
      id,
      time: v.currentTime,
      rate: v.playbackRate,
      phrase: cleanPhrase(phrase),
      url: location.href,
      prevDisablePiP: !!v.disablePictureInPicture
    };
    if (lockOpts.pip) applyPiPGuard(true);
    saveSessionLock();
    if (lockOpts.playPause) v.play().catch(() => {});
    paint();
  }

  function tryRestoreLock() {
    if (lock) return;
    const saved = loadSessionLock();
    if (!saved) return;
    const v = video();
    lock = {
      id: saved.id,
      time: Number.isFinite(saved.time) ? saved.time : (v?.currentTime || 0),
      rate: Number.isFinite(saved.rate) ? saved.rate : (v?.playbackRate || 1),
      phrase: cleanPhrase(saved.phrase),
      url: saved.url || location.href,
      prevDisablePiP: v ? !!v.disablePictureInPicture : false
    };
    if (lockOpts.pip) applyPiPGuard(true);
    paint();
  }

  function release() {
    applyPiPGuard(false);
    lock = null;
    saveSessionLock();
    closeBox();
    paint();
  }

  function paint() {
    const root = $('#vl-root');
    if (!root) return;
    const vid = videoId();
    root.hidden = !vid;
    root.classList.toggle('vl-locked', !!lock);
    root.classList.toggle('vl-lock-play', !!lock && !!lockOpts.playPause);
    root.classList.toggle('vl-lock-seek', !!lock && !!lockOpts.seek);
    root.classList.toggle('vl-lock-speed', !!lock && !!lockOpts.speed);
    root.classList.toggle('vl-ad', isAd());
    const b = root.querySelector('.vl-toggle');
    b.hidden = !features.lock && !lock;
    b.dataset.pos = pos;
    b.title = lock ? 'Video locked. Click to unlock' : 'Lock video';
    b.setAttribute('aria-label', b.title);
    paintSpeed();
  }

  function openBox() {
    if (!lock) return;
    const root = $('#vl-root');
    if (!root) return;
    root.classList.add('vl-open');
    root.querySelector('.vl-msg').textContent = '';
    const input = root.querySelector('.vl-input');
    input.value = '';
    renderPhraseGuide(root, '', lock.phrase);
    input.focus();
  }

  function closeBox() {
    $('#vl-root')?.classList.remove('vl-open');
    $('.vl-input')?.blur();
  }

  function tryUnlock() {
    if (!lock) return;
    const root = $('#vl-root');
    const input = root?.querySelector('.vl-input');
    if (!root || !input) return;
    if (norm(input.value) === norm(lock.phrase)) {
      release();
      return;
    }
    root.querySelector('.vl-msg').textContent = 'Not quite yet. Match the highlighted sentence.';
    const card = root.querySelector('.vl-card');
    card.classList.remove('vl-shake');
    void card.offsetWidth;
    card.classList.add('vl-shake');
    input.focus();
  }

  // Keyboard handling at document_start so lock & speed run before YouTube
  const PLAY_KEYS = new Set([' ', 'k', 'mediaplaypause', 'mediapause', 'mediastop']);
  const SEEK_KEYS = new Set(['j', 'l', 'arrowleft', 'arrowright', 'home', 'end', ',', '.']);
  const SPEED_KEYS = new Set(['<', '>']);
  const PIP_KEYS = new Set(['i']);
  const NAV_KEYS = new Set(['mediatracknext', 'mediatrackprevious']);

  ['keydown', 'keyup', 'keypress'].forEach(type => {
    window.addEventListener(type, e => {
      const key = e.key.toLowerCase();
      const inEditable = !!e.target.closest?.('input, textarea, select, [contenteditable="true"]');

      // Playback speed hotkeys (only when enabled)
      if (type === 'keydown' && features.speed && speedCfg.enabled && !inEditable && !e.ctrlKey && !e.metaKey && !e.altKey && videoId() && !isAd()) {
        const isDec = speedCfg.decKey && e.code === speedCfg.decKey;
        const isInc = speedCfg.incKey && e.code === speedCfg.incKey;
        const isReset = speedCfg.resetKey && e.code === speedCfg.resetKey;
        if (isDec || isInc || isReset) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (lock && lockOpts.speed) {
            openBox();
            return;
          }
          const cur = video()?.playbackRate || 1;
          const step = Number(speedCfg.step) || 0.05;
          if (isDec) setSpeed(cur - step);
          else if (isInc) setSpeed(cur + step);
          else setSpeed(1);
          return;
        }
      }

      if (!lock) return;
      const root = $('#vl-root');
      const modalOpen = !!root?.classList.contains('vl-open');

      if (modalOpen) {
        if (type === 'keydown' && key === 'tab') {
          const focusables = [...root.querySelectorAll('.vl-input, .vl-btn')];
          if (focusables.length) {
            const idx = focusables.indexOf(document.activeElement);
            const next = e.shiftKey
              ? (idx <= 0 ? focusables.length - 1 : idx - 1)
              : (idx === -1 || idx >= focusables.length - 1 ? 0 : idx + 1);
            e.preventDefault();
            e.stopImmediatePropagation();
            focusables[next].focus();
            return;
          }
        }
        if (e.target.classList?.contains('vl-input')) {
          e.stopImmediatePropagation();
          if (type === 'keydown' && key === 'enter') tryUnlock();
          if (type === 'keydown' && key === 'escape') closeBox();
          return;
        }
        if (type === 'keydown' && key === 'escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          closeBox();
          return;
        }
        if (e.target.closest?.('.vl-btn')) {
          e.stopImmediatePropagation();
          return;
        }
      }

      if (inEditable) return;
      const skip =
        (lockOpts.playPause && PLAY_KEYS.has(key)) ||
        (lockOpts.seek && (SEEK_KEYS.has(key) || /^\d$/.test(key))) ||
        (lockOpts.speed && SPEED_KEYS.has(key)) ||
        (lockOpts.pip && PIP_KEYS.has(key)) ||
        (lockOpts.navigation && (NAV_KEYS.has(key) || (e.shiftKey && (key === 'n' || key === 'p'))));
      if (skip && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type === 'keydown') openBox();
      }
    }, true);
  });

  // Shift + MouseWheel to control playback speed on the YouTube player
  document.addEventListener('wheel', e => {
    if (!features.speed || !speedCfg.enabled || !speedCfg.wheelShift || !e.shiftKey) return;
    const p = player();
    if (!p || !videoId() || !p.contains(e.target) || isAd()) return;
    if (e.target.closest?.('.vl-box')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (lock && lockOpts.speed) {
      openBox();
      return;
    }
    const step = Number(speedCfg.step) || 0.05;
    const dir = e.deltaY < 0 ? 1 : -1;
    setSpeed((video()?.playbackRate || 1) + dir * step);
  }, { passive: false, capture: true });

  // Targeted control click guards for partial lock combinations
  ['mousedown', 'pointerdown', 'click'].forEach(type => {
    document.addEventListener(type, e => {
      if (!lock || isAd()) return;
      if (e.target.closest?.('#vl-root')) return;
      const p = player();
      if (!p || !p.contains(e.target)) return;

      if (lockOpts.playPause && !lockOpts.seek && e.target.closest?.('.ytp-play-button')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type === 'click') openBox();
        return;
      }
      if (lockOpts.seek && !lockOpts.playPause && e.target.closest?.('.ytp-progress-bar-container, .ytp-scrubber-container, .ytp-chapter-hover-container')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type === 'mousedown' || type === 'click') openBox();
      }
    }, true);
  });

  // Video guards
  const mine = e => lock && e.target === video() && !isAd() && videoId() === lock.id;

  document.addEventListener('pause', e => {
    if (mine(e) && lockOpts.playPause && !e.target.ended) e.target.play().catch(() => {});
  }, true);

  document.addEventListener('timeupdate', e => {
    if (!mine(e) || e.target.seeking) return;
    if (!lockOpts.seek || Math.abs(e.target.currentTime - lock.time) < 3) {
      lock.time = e.target.currentTime;
      saveSessionLock();
    } else {
      e.target.currentTime = lock.time;
    }
  }, true);

  document.addEventListener('seeking', e => {
    if (mine(e) && lockOpts.seek && Math.abs(e.target.currentTime - lock.time) > 1.5) {
      e.target.currentTime = lock.time;
    }
  }, true);

  document.addEventListener('seeked', e => {
    if (mine(e) && !lockOpts.seek) {
      lock.time = e.target.currentTime;
      saveSessionLock();
    }
  }, true);

  document.addEventListener('ratechange', e => {
    if (e.target !== video()) return;
    if (mine(e) && lockOpts.speed && e.target.playbackRate !== lock.rate) {
      e.target.playbackRate = lock.rate;
      return;
    }
    if (mine(e) && !lockOpts.speed) {
      lock.rate = e.target.playbackRate;
      saveSessionLock();
    }
    if ((!lock || !lockOpts.speed) && speedCfg.enabled) {
      paintSpeed(e.target.playbackRate);
    }
  }, true);

  document.addEventListener('loadeddata', e => {
    if (e.target !== video()) return;
    if (speedCfg.remember && videoId() && videoId() !== lastSpeedVideoId) {
      applySavedSpeed();
    }
    if (qualityPref !== 'auto') requestQuality();
  }, true);

  document.addEventListener('enterpictureinpicture', e => {
    if (mine(e) && lockOpts.pip) document.exitPictureInPicture?.().catch(() => {});
  }, true);

  document.addEventListener('ended', e => {
    if (mine(e)) release();
  }, true);

  document.addEventListener('contextmenu', e => {
    if (!lock || !lockOpts.contextMenu) return;
    const p = player();
    if (p && p.contains(e.target) && !e.target.closest?.('#vl-root')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openBox();
    }
  }, true);

  // Navigation guards
  document.addEventListener('click', e => {
    if (!lock || !lockOpts.navigation) return;
    const a = e.target.closest?.('a[href], .ytp-next-button, .ytp-prev-button');
    if (!a || e.ctrlKey || e.metaKey || a.closest('#vl-root, .ytp-ad-module')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openBox();
  }, true);

  window.addEventListener('popstate', e => {
    if (!lock || !lockOpts.navigation) return;
    if (location.href !== lock.url) {
      e.stopImmediatePropagation();
      try { history.pushState(null, '', lock.url); } catch {}
      openBox();
    }
  }, true);

  window.addEventListener('beforeunload', e => {
    if (lock) {
      saveSessionLock();
      if (lockOpts.reload) {
        e.preventDefault();
        e.returnValue = '';
      }
    }
  });

  function ensureMounted() {
    const mounted = build();
    if (mounted) {
      if (mountObs) { mountObs.disconnect(); mountObs = null; }
      if (lock && videoId() !== lock.id) release();
      else tryRestoreLock();
      applySavedSpeed();
      if (qualityPref !== 'auto') requestQuality();
      return;
    }
    if (!mountObs && document.documentElement) {
      mountObs = new MutationObserver(() => {
        if (build()) {
          mountObs.disconnect();
          mountObs = null;
          tryRestoreLock();
          applySavedSpeed();
          if (qualityPref !== 'auto') requestQuality();
        }
      });
      mountObs.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  document.addEventListener('DOMContentLoaded', ensureMounted);
  window.addEventListener('yt-navigate-finish', () => {
    lastSpeedVideoId = null;
    ensureMounted();
  });
  window.addEventListener('yt-page-data-updated', () => {
    if (lock && videoId() !== lock.id) release();
    paint();
    applySavedSpeed();
  });
  ensureMounted();
})();
