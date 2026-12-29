// Optional global HTML5 <video> speed controller (only active when speed.allSites is true).
(() => {
  let cfg = { ...SPEED_DEFAULTS };
  let speedModuleOn = true;
  let activeVideo = null;
  let hud = null;
  let toast = null;
  let flashTimer = null;
  let toastTimer = null;
  let bound = false;

  const fonts = [
    ['VLChakra', 'fonts/ChakraPetch-Bold.ttf', { weight: '700' }],
    ['VLMono', 'fonts/JetBrainsMono.ttf', {}]
  ];

  function loadFontsOnce() {
    if (loadFontsOnce.done) return;
    loadFontsOnce.done = true;
    for (const [family, path, desc] of fonts) {
      new FontFace(family, `url(${chrome.runtime.getURL(path)})`, desc)
        .load()
        .then(f => document.fonts.add(f))
        .catch(() => {});
    }
  }

  function showToast(text) {
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'vl-toast vl-toast-fixed';
      document.documentElement.append(toast);
    }
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast?.classList.remove('show'), 750);
  }

  function flashHud() {
    if (!hud) return;
    hud.classList.add('vl-speed-flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => hud?.classList.remove('vl-speed-flash'), 1100);
  }

  function pickVideo() {
    if (activeVideo && activeVideo.isConnected) return activeVideo;
    const videos = [...document.querySelectorAll('video')].filter(v => v.offsetWidth > 120 && v.offsetHeight > 80);
    return videos.find(v => !v.paused) || videos[0] || null;
  }

  function setSpeed(next, silent = false) {
    const v = pickVideo();
    if (!v) return;
    const s = clampSpeed(next);
    v.playbackRate = s;
    if (cfg.remember) {
      cfg.savedSpeed = s;
      chrome.storage.sync.set({ speed: { ...cfg, savedSpeed: s } });
    }
    updateHud(s);
    if (!silent) {
      flashHud();
      showToast(formatSpeed(s));
    }
  }

  function updateHud(rate) {
    if (!hud) return;
    hud.dataset.pos = cfg.pos;
    hud.className = `vl-speed vl-speed-fixed mode-${cfg.display}`;
    const val = hud.querySelector('.vl-speed-val');
    if (val) val.textContent = formatSpeed(rate);
  }

  function ensureHud() {
    const v = pickVideo();
    if (!v) {
      if (hud) hud.style.display = 'none';
      return;
    }
    activeVideo = v;
    if (!hud) {
      loadFontsOnce();
      hud = document.createElement('div');
      const dec = document.createElement('button');
      dec.type = 'button';
      dec.className = 'vl-speed-btn';
      dec.textContent = '«';
      dec.title = `Decrease speed (${keyLabel(cfg.decKey)})`;
      dec.onclick = e => {
        e.stopPropagation();
        setSpeed((pickVideo()?.playbackRate || 1) - (Number(cfg.step) || 0.05));
      };

      const val = document.createElement('button');
      val.type = 'button';
      val.className = 'vl-speed-val';
      val.title = `Click to reset to 1× (${keyLabel(cfg.resetKey)})`;
      val.onclick = e => {
        e.stopPropagation();
        setSpeed(1);
      };

      const inc = document.createElement('button');
      inc.type = 'button';
      inc.className = 'vl-speed-btn';
      inc.textContent = '»';
      inc.title = `Increase speed (${keyLabel(cfg.incKey)})`;
      inc.onclick = e => {
        e.stopPropagation();
        setSpeed((pickVideo()?.playbackRate || 1) + (Number(cfg.step) || 0.05));
      };

      hud.append(dec, val, inc);
      document.documentElement.append(hud);
    }
    hud.style.display = '';
    if (cfg.remember && Math.abs(v.playbackRate - cfg.savedSpeed) > 0.001) {
      v.playbackRate = clampSpeed(cfg.savedSpeed);
    }
    updateHud(v.playbackRate);
  }

  function onKey(e) {
    if (!speedModuleOn || !cfg.enabled || !cfg.allSites) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const v = pickVideo();
    if (!v) return;
    const step = Number(cfg.step) || 0.05;
    if (cfg.decKey && e.code === cfg.decKey) {
      e.preventDefault();
      setSpeed(v.playbackRate - step);
    } else if (cfg.incKey && e.code === cfg.incKey) {
      e.preventDefault();
      setSpeed(v.playbackRate + step);
    } else if (cfg.resetKey && e.code === cfg.resetKey) {
      e.preventDefault();
      setSpeed(1);
    }
  }

  function onWheel(e) {
    if (!speedModuleOn || !cfg.enabled || !cfg.allSites || !cfg.wheelShift || !e.shiftKey) return;
    const target = e.target.closest?.('video');
    if (!target) return;
    activeVideo = target;
    e.preventDefault();
    const step = Number(cfg.step) || 0.05;
    const dir = e.deltaY < 0 ? 1 : -1;
    setSpeed(target.playbackRate + dir * step);
  }

  function onPlay(e) {
    if (e.target?.tagName === 'VIDEO' && speedModuleOn && cfg.enabled && cfg.allSites) {
      activeVideo = e.target;
      ensureHud();
    }
  }

  function bind() {
    if (bound) return;
    bound = true;
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('wheel', onWheel, { passive: false, capture: true });
    document.addEventListener('play', onPlay, true);
    document.addEventListener('pointerover', e => {
      if (e.target?.tagName === 'VIDEO' && speedModuleOn && cfg.enabled && cfg.allSites) {
        activeVideo = e.target;
        ensureHud();
        flashHud();
      }
    }, true);
    ensureHud();
  }

  function unbind() {
    if (hud) { hud.remove(); hud = null; }
    if (toast) { toast.remove(); toast = null; }
  }

  chrome.storage.sync.get({ speed: SPEED_DEFAULTS, features: FEATURES_DEFAULT }).then(x => {
    cfg = { ...SPEED_DEFAULTS, ...(x.speed || {}) };
    speedModuleOn = { ...FEATURES_DEFAULT, ...(x.features || {}) }.speed !== false;
    if (speedModuleOn && cfg.enabled && cfg.allSites) bind();
  });

  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'sync' || (!c.speed && !c.features)) return;
    if (c.speed) cfg = { ...SPEED_DEFAULTS, ...(c.speed.newValue || {}) };
    if (c.features) speedModuleOn = { ...FEATURES_DEFAULT, ...(c.features.newValue || {}) }.speed !== false;
    if (speedModuleOn && cfg.enabled && cfg.allSites) {
      bind();
      ensureHud();
    } else {
      unbind();
    }
  });
})();
