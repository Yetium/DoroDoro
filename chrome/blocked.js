(async () => {
  const $ = id => document.getElementById(id);
  const preview = location.search === '?preview';
  const target = location.hash.slice(1);
  const blocks = await activeBlocks();
  const s = { ...SCREEN, ...(await chrome.storage.local.get('screen')).screen };
  const { features: rawFeat = FEATURES_DEFAULT } = await chrome.storage.sync.get({ features: FEATURES_DEFAULT });
  const shieldsOn = { ...FEATURES_DEFAULT, ...rawFeat }.shields !== false;

  if (!preview && shieldsOn && isBlocked(target, blocks)) {
    if (s.action === 'close') {
      const tab = await chrome.tabs.getCurrent();
      if (tab?.id != null) return chrome.tabs.remove(tab.id);
    }
    if (s.action === 'redirect' && /^https?:\/\//.test(s.redirect) && !isBlocked(s.redirect, blocks)) {
      return location.replace(s.redirect);
    }
  }

  // Apply custom background while keeping dialog readable
  document.body.style.backgroundColor = s.color;
  if (s.color.toLowerCase() !== '#14121d') {
    document.body.style.backgroundImage = 'none';
  }
  if (contrastIsLight(s.color)) {
    $('card').classList.add('light-theme');
  }

  $('title').textContent = s.title;
  $('message').textContent = s.message;

  let objectUrl = null;
  const cleanupUrl = () => {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  };
  window.addEventListener('pagehide', cleanupUrl);

  const file = await media('readonly', m => m.get('file')).catch(() => null);
  if (file) {
    const isVideo = file.type && file.type.startsWith('video');
    const node = document.createElement(isVideo ? 'video' : 'img');
    objectUrl = URL.createObjectURL(file);
    node.src = objectUrl;
    node.className = `custom-media fit-${s.fit === 'cover' ? 'cover' : 'contain'}`;
    if (!isVideo) node.alt = s.title || 'Blocked screen media';
    $('media').append(node);

    if (isVideo) {
      node.loop = !!s.loop;
      node.muted = !s.sound;
      node.playsInline = true;
      node.play().catch(() => {
        node.muted = true;
        node.play().catch(() => {});
        $('soundOn').hidden = false;
        $('soundOn').onclick = () => {
          node.muted = false;
          node.play().catch(() => {});
          $('soundOn').hidden = true;
        };
      });
    }
  } else {
    const stage = document.createElement('div');
    stage.className = 'slime-stage';
    const img = document.createElement('img');
    img.src = 'icon.png';
    img.className = 'slime';
    img.alt = 'Pixel slime guardian';
    const shadow = document.createElement('div');
    shadow.className = 'slime-shadow';
    stage.append(img, shadow);
    $('media').append(stage);
  }

  let timerId = null;
  const tick = async () => {
    const now = Date.now();
    const { features: curFeat = FEATURES_DEFAULT } = await chrome.storage.sync.get({ features: FEATURES_DEFAULT });
    const shieldsEnabled = { ...FEATURES_DEFAULT, ...curFeat }.shields !== false;
    const mine = shieldsEnabled ? (await activeBlocks()).filter(b => isBlocked(target, [b])) : [];
    if (!mine.length) {
      $('barWrap').hidden = true;
      if (preview) {
        $('statusBadge').textContent = 'PREVIEW MODE';
        $('statusBadge').className = 'badge badge-gold preview-pill';
        $('left').textContent = s.timer ? '00:59:42' : '';
        if (s.timer) {
          $('barWrap').hidden = false;
          $('barFill').style.width = '68%';
        }
      } else {
        $('statusBadge').textContent = shieldsEnabled ? 'SHIELD ENDED' : 'SHIELDS OFF';
        $('statusBadge').className = 'badge badge-open preview-pill';
        $('left').textContent = shieldsEnabled ? 'Shield ended!' : 'Shields are turned off.';
        $('go').hidden = !/^https?:/.test(target);
      }
      return;
    }

    const until = Math.max(...mine.map(b => b.until));
    const started = Math.min(...mine.map(b => (Number.isFinite(b.startedAt) ? b.startedAt : b.until - 3600000)));
    const remaining = Math.max(0, until - now);
    const span = Math.max(1000, until - started);
    const pct = Math.max(0, Math.min(100, (remaining / span) * 100));

    $('statusBadge').textContent = 'SITE SHIELDED';
    $('statusBadge').className = 'badge badge-strict preview-pill';
    $('left').textContent = s.timer ? formatClock(remaining) : '';
    $('barWrap').hidden = !s.timer;
    if (s.timer) $('barFill').style.width = `${pct.toFixed(1)}%`;

    timerId = setTimeout(tick, 1000);
  };

  window.addEventListener('pagehide', () => { if (timerId) clearTimeout(timerId); });
  $('go').onclick = () => location.replace(target);
  tick();
})();
