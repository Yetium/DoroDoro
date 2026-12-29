// Runs in YouTube's MAIN world so it can invoke player quality APIs directly.
(() => {
  const ORDER = ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  let desired = 'auto';
  let retryTimer = null;
  let lastAppliedKey = '';

  function getPlayer() {
    return document.getElementById('movie_player') || document.getElementById('player');
  }

  function pickQuality(target, available) {
    if (!available || !available.length) return target;
    if (target === 'auto') return 'auto';
    const filtered = available.filter(q => ORDER.includes(q));
    if (!filtered.length) return target;
    if (filtered.includes(target)) return target;

    const targetIdx = ORDER.indexOf(target);
    if (targetIdx === -1) return filtered[0];

    // Prefer the highest available quality below or equal to desired
    for (let i = targetIdx + 1; i < ORDER.length; i++) {
      if (filtered.includes(ORDER[i])) return ORDER[i];
    }
    // Otherwise fall back to the lowest available above desired
    for (let i = targetIdx - 1; i >= 0; i--) {
      if (filtered.includes(ORDER[i])) return ORDER[i];
    }
    return filtered[0];
  }

  function applyQuality(attempt = 0) {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (desired === 'auto') return;

    const p = getPlayer();
    const isWatch = location.pathname === '/watch';
    if (!isWatch) return;

    if (!p || typeof p.getAvailableQualityLevels !== 'function') {
      if (attempt < 10) {
        retryTimer = setTimeout(() => applyQuality(attempt + 1), 400);
      }
      return;
    }

    let levels = [];
    try { levels = p.getAvailableQualityLevels() || []; } catch {}

    if (!levels.length) {
      if (attempt < 12) {
        retryTimer = setTimeout(() => applyQuality(attempt + 1), 450);
      }
      return;
    }

    const chosen = pickQuality(desired, levels);
    try {
      if (typeof p.setPlaybackQualityRange === 'function') {
        p.setPlaybackQualityRange(chosen, chosen);
      }
      if (typeof p.setPlaybackQuality === 'function') {
        p.setPlaybackQuality(chosen);
      }
      const key = `${location.search}:${chosen}`;
      if (key !== lastAppliedKey) {
        lastAppliedKey = key;
        window.postMessage({ source: 'vl-bridge', type: 'quality-applied', quality: chosen, desired }, '*');
      }
    } catch {}
  }

  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== 'vl-content') return;
    if (e.data.type === 'set-quality') {
      desired = e.data.quality || 'auto';
      lastAppliedKey = '';
      applyQuality(0);
    }
  });

  window.addEventListener('yt-navigate-finish', () => {
    lastAppliedKey = '';
    if (desired !== 'auto') applyQuality(0);
  });
})();
