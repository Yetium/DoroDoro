// DoroDoro — YouTube Playlist Duration & Progress Tracker (Minimal)
// Local-only DOM + <video> telemetry with segmented bar and speed-adjusted time.
(() => {
  const EXPAND_KEY = 'dd-pl-expanded';
  const BAR_CLASS = 'dd-pl-root';

  let enabled = true;
  let cfg = { ...PLAYLIST_DEFAULTS };
  let speedCfg = { ...SPEED_DEFAULTS };
  let expanded = false;
  try { expanded = sessionStorage.getItem(EXPAND_KEY) === '1'; } catch {}

  let rootEl = null;
  let currentMode = null; // 'watch' | 'page' | null
  let currentHost = null;
  let listObs = null;
  let listObsTarget = null;
  let mountObs = null;
  let themeObs = null;
  let rafId = null;
  let lastTimeTick = 0;
  let videoElBound = null;

  // Ensure bundled fonts exist even on /playlist pages where content.js may not build player UI
  if (typeof document !== 'undefined' && document.fonts) {
    const fonts = [
      ['VLChakra', 'fonts/ChakraPetch-Medium.ttf', { weight: '500' }],
      ['VLChakra', 'fonts/ChakraPetch-Bold.ttf', { weight: '700' }],
      ['VLMono', 'fonts/JetBrainsMono.ttf', {}]
    ];
    for (const [family, path, desc] of fonts) {
      new FontFace(family, `url(${chrome.runtime.getURL(path)})`, desc)
        .load()
        .then(f => document.fonts.add(f))
        .catch(() => {});
    }
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function chevronIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M2.5 4.25L6 7.75L9.5 4.25');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    return svg;
  }

  function isVisible(node) {
    if (!node || !node.isConnected) return false;
    if (node.hidden || node.hasAttribute('hidden')) return false;
    const r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function findFirstVisible(root, selectors) {
    for (const sel of selectors) {
      const nodes = root.querySelectorAll(sel);
      for (const n of nodes) {
        if (isVisible(n)) return n;
      }
    }
    return null;
  }

  function detectTheme() {
    if (cfg.theme === 'dark' || cfg.theme === 'light') return cfg.theme;
    const html = document.documentElement;
    if (html.hasAttribute('dark')) return 'dark';
    const app = document.querySelector('ytd-app');
    if (app?.hasAttribute('dark')) return 'dark';
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      const bg = getComputedStyle(document.body || html).backgroundColor;
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = Number(m[1]) * 0.299 + Number(m[2]) * 0.587 + Number(m[3]) * 0.114;
        return lum < 140 ? 'dark' : 'light';
      }
    }
    return 'light';
  }

  function getRouteMode() {
    const p = location.pathname;
    const params = new URLSearchParams(location.search);
    if (p === '/watch' && params.get('list')) return 'watch';
    if (p === '/playlist') return 'page';
    return null;
  }

  function getWatchPanel() {
    const selectors = [
      'ytd-watch-flexy #secondary ytd-playlist-panel-renderer',
      '#secondary ytd-playlist-panel-renderer',
      'ytd-playlist-panel-renderer#playlist',
      'ytd-playlist-panel-renderer'
    ];
    for (const sel of selectors) {
      const list = document.querySelectorAll(sel);
      for (const node of list) {
        if (isVisible(node) && node.querySelector('ytd-playlist-panel-video-renderer, #items')) {
          return node;
        }
      }
    }
    return null;
  }

  function getPlaylistBrowse() {
    const candidates = document.querySelectorAll('ytd-browse[page-subtype="playlist"]');
    for (const b of candidates) {
      if (isVisible(b)) return b;
    }
    const allBrowse = document.querySelectorAll('ytd-browse');
    for (const b of allBrowse) {
      if (
        isVisible(b) &&
        b.querySelector(
          'ytd-playlist-header-renderer, ytd-playlist-video-list-renderer, yt-page-header-view-model, page-header-view-model, yt-flexible-actions-view-model, yt-lockup-view-model'
        )
      ) {
        return b;
      }
    }
    return null;
  }

  function getPlayerVideo() {
    const p = document.querySelector('#movie_player') || document.querySelector('#player');
    if (!p) return null;
    const v = p.querySelector('video');
    return { player: p, video: v, isAd: p.classList.contains('ad-showing') };
  }

  const DURATION_SELECTORS = [
    'ytd-thumbnail-overlay-time-status-renderer #text',
    'span.ytd-thumbnail-overlay-time-status-renderer',
    'ytm-thumbnail-overlay-time-status-renderer',
    'yt-thumbnail-badge-view-model badge-shape .yt-badge-shape__text',
    'yt-thumbnail-badge-view-model badge-shape .badge-shape-wiz__text',
    'yt-thumbnail-badge-view-model .ytBadgeShapeText',
    'yt-thumbnail-badge-view-model badge-shape',
    'yt-thumbnail-badge-view-model',
    'yt-thumbnail-overlay-badge-view-model badge-shape',
    'badge-shape .yt-badge-shape__text',
    'badge-shape .badge-shape-wiz__text',
    'badge-shape [class*="text" i]',
    '.ytBadgeShapeText',
    '.badge-shape-wiz__text',
    '.yt-badge-shape__text',
    'badge-shape'
  ];

  function cleanDurationText(raw) {
    return String(raw || '').replace(/[\u200b-\u200d\ufeff\u00a0]/g, ' ').trim();
  }

  function extractItemDuration(item) {
    for (const sel of DURATION_SELECTORS) {
      const nodes = item.querySelectorAll(sel);
      for (const n of nodes) {
        const parsed = parseDurationText(cleanDurationText(n.textContent));
        if (parsed !== null) return parsed;
      }
    }
    return null;
  }

  const PROGRESS_SELECTORS = [
    'ytd-thumbnail-overlay-resume-playback-renderer #progress',
    'yt-thumbnail-overlay-progress-bar-view-model .ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment',
    'yt-thumbnail-overlay-progress-bar-view-model [class*="WatchedProgressBar"]',
    'yt-thumbnail-overlay-progress-bar-view-model [style*="width"]',
    'yt-thumbnail-bottom-overlay-view-model [style*="width"]',
    '.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment',
    '#progress[style*="width"]'
  ];

  function extractItemProgress(item) {
    for (const sel of PROGRESS_SELECTORS) {
      const n = item.querySelector(sel);
      if (!n) continue;
      const w = n.style?.width || '';
      const m = w.match(/(\d+(?:\.\d+)?)\s*%/);
      if (m) {
        const pct = Number(m[1]);
        if (Number.isFinite(pct)) return Math.min(1, Math.max(0, pct / 100));
      }
    }
    return 0;
  }

  function parseCountNumber(raw) {
    const clean = String(raw || '').replace(/[^\d]/g, '');
    const n = Number(clean);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function extractWatchTotalHint(panel) {
    const msg = panel.querySelector('.index-message');
    if (!msg) return null;
    const m = String(msg.textContent || '').match(/\/\s*([\d,.\s]+)/);
    return m ? parseCountNumber(m[1]) : null;
  }

  function extractPageTotalHint(browse) {
    const containers = browse.querySelectorAll(
      'yt-page-header-renderer.page-header-sidebar, ytd-playlist-header-renderer .metadata-stats, yt-page-header-view-model, page-header-view-model, yt-content-metadata-view-model, #stats, ytd-playlist-byline-renderer, ytd-playlist-header-renderer'
    );
    for (const c of containers) {
      const txt = c.textContent || '';
      const m = txt.match(/([\d,]+)\s+videos?/i);
      if (m) return parseCountNumber(m[1]);
    }
    return null;
  }

  function isHeaderDescendant(node) {
    return !!node.closest('yt-page-header-view-model, page-header-view-model, ytd-playlist-header-renderer, #header');
  }

  function collectPageItems(browse) {
    // 1. Legacy/classic playlist items
    const legacy = [...browse.querySelectorAll('ytd-playlist-video-renderer, ytm-playlist-video-renderer')].filter(
      el => !isHeaderDescendant(el)
    );
    if (legacy.length) return legacy;

    // 2. Redesigned YouTube playlist items (yt-lockup-view-model)
    const listRoot =
      browse.querySelector(
        'ytd-playlist-video-list-renderer, ytd-two-column-browse-results-renderer #primary, #primary ytd-section-list-renderer, #primary'
      ) || browse;

    const findLockups = root =>
      [...root.querySelectorAll('yt-lockup-view-model')].filter(
        el => !isHeaderDescendant(el) && !!el.querySelector('a[href*="watch?"]')
      );

    let lockups = findLockups(listRoot);
    if (!lockups.length && listRoot !== browse) {
      lockups = findLockups(browse);
    }
    if (lockups.length) {
      return lockups.filter(el => !lockups.some(other => other !== el && other.contains(el)));
    }

    // 3. Last-resort fallback for other YouTube list renderers
    const findGeneric = root =>
      [...root.querySelectorAll('ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer, yt-list-item-view-model')].filter(
        el => !isHeaderDescendant(el) && !!el.querySelector('a[href*="watch?"]')
      );

    let generic = findGeneric(listRoot);
    if (!generic.length && listRoot !== browse) {
      generic = findGeneric(browse);
    }
    return generic.filter(el => !generic.some(other => other !== el && other.contains(el)));
  }

  function isSelectedItem(item) {
    return item.hasAttribute('selected') || item.getAttribute('selected') === 'true' || item.getAttribute('aria-selected') === 'true';
  }

  function collectWatchMetrics(panel) {
    const items = [...panel.querySelectorAll('ytd-playlist-panel-video-renderer, ytm-playlist-panel-video-renderer')];
    const totalHint = extractWatchTotalHint(panel);
    const pv = getPlayerVideo();
    const liveRate = pv?.video && Number.isFinite(pv.video.playbackRate) ? pv.video.playbackRate : 1;
    const liveDuration = pv?.video && !pv.isAd && Number.isFinite(pv.video.duration) && pv.video.duration > 0 ? pv.video.duration : null;
    const liveTime = pv?.video && !pv.isAd && Number.isFinite(pv.video.currentTime) && pv.video.currentTime >= 0 ? pv.video.currentTime : 0;

    let totalSec = 0;
    let watchedSec = 0;
    let curIndex = -1;
    let curDuration = 0;
    let curElapsed = 0;
    let countedVideos = 0;

    for (let i = 0; i < items.length; i++) {
      if (isSelectedItem(items[i])) {
        curIndex = i;
        break;
      }
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      let d = extractItemDuration(item);
      if (i === curIndex && liveDuration !== null && (d === null || Math.abs(liveDuration - d) <= 3)) {
        d = liveDuration;
      }
      if (d === null) continue;
      countedVideos++;
      totalSec += d;

      if (curIndex !== -1) {
        if (i < curIndex) {
          watchedSec += d;
        } else if (i === curIndex) {
          curDuration = d;
          curElapsed = Math.min(d, Math.max(0, liveTime));
          watchedSec += curElapsed;
        }
      } else if (cfg.showWatchedBars) {
        watchedSec += d * extractItemProgress(item);
      }
    }

    const remainSec = Math.max(0, totalSec - watchedSec);
    const pct = totalSec > 0 ? Math.min(100, Math.max(0, (watchedSec / totalSec) * 100)) : 0;
    const curStartPct = totalSec > 0 ? Math.min(100, Math.max(0, ((watchedSec - curElapsed) / totalSec) * 100)) : 0;
    const curSpanPct = totalSec > 0 && curDuration > 0 ? Math.min(100 - curStartPct, (curDuration / totalSec) * 100) : 0;
    const avgSec = countedVideos > 0 ? totalSec / countedVideos : 0;

    return {
      mode: 'watch',
      itemCount: items.length,
      countedVideos,
      totalHint,
      curIndex,
      totalSec,
      watchedSec,
      remainSec,
      pct,
      curStartPct,
      curSpanPct,
      avgSec,
      rate: liveRate
    };
  }

  function collectPageMetrics(browse) {
    const items = collectPageItems(browse);
    const totalHint = extractPageTotalHint(browse);
    const savedRate = speedCfg.remember ? clampSpeed(speedCfg.savedSpeed) : 1;

    let totalSec = 0;
    let watchedSec = 0;
    let countedVideos = 0;

    for (const item of items) {
      const d = extractItemDuration(item);
      if (d === null) continue;
      countedVideos++;
      totalSec += d;
      if (cfg.showWatchedBars) {
        const prog = extractItemProgress(item);
        if (prog > 0) watchedSec += d * prog;
      }
    }

    const remainSec = Math.max(0, totalSec - watchedSec);
    const pct = totalSec > 0 ? Math.min(100, Math.max(0, (watchedSec / totalSec) * 100)) : 0;
    const avgSec = countedVideos > 0 ? totalSec / countedVideos : 0;

    return {
      mode: 'page',
      itemCount: items.length,
      countedVideos,
      totalHint,
      curIndex: -1,
      totalSec,
      watchedSec,
      remainSec,
      pct,
      curStartPct: 0,
      curSpanPct: 0,
      avgSec,
      rate: savedRate
    };
  }

  function buildPaceList(activeRate) {
    const base = [1, 1.25, 1.5, 2];
    const r = clampSpeed(activeRate);
    if (!base.some(p => Math.abs(p - r) < 0.02)) base.push(r);
    return base.sort((a, b) => a - b);
  }

  function buildBarElement(mode) {
    const root = el('div', `${BAR_CLASS} ${mode === 'watch' ? 'dd-pl-watch' : 'dd-pl-page'}`);
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Playlist duration and progress');

    // Top row: count/partial left | pct + total (+ chevron on watch) right
    const top = el('div', 'dd-pl-top');
    const left = el('div', 'dd-pl-left');
    const count = el('span', 'dd-pl-count', '');
    const partial = el('span', 'dd-pl-partial', '');
    partial.hidden = true;
    left.append(count, partial);

    const right = el('div', 'dd-pl-right');
    const pct = el('span', 'dd-pl-pct', '0%');
    const total = el('span', 'dd-pl-total', '');
    right.append(pct, total);

    if (mode === 'watch') {
      const expBtn = el('button', 'dd-pl-expand');
      expBtn.type = 'button';
      expBtn.title = 'Toggle speed breakdown';
      expBtn.setAttribute('aria-label', 'Toggle speed breakdown');
      expBtn.setAttribute('aria-expanded', String(expanded));
      expBtn.append(chevronIcon());
      expBtn.addEventListener('click', e => {
        e.stopPropagation();
        expanded = !expanded;
        try { sessionStorage.setItem(EXPAND_KEY, expanded ? '1' : '0'); } catch {}
        root.classList.toggle('is-expanded', expanded);
        expBtn.setAttribute('aria-expanded', String(expanded));
      });
      right.append(expBtn);
    }

    top.append(left, right);

    // Progress track
    const track = el('div', 'dd-pl-track');
    track.append(el('div', 'dd-pl-cur'), el('div', 'dd-pl-fill'));

    // Minimal metrics row
    const stats = el('div', 'dd-pl-stats');
    const statGroup = el('div', 'dd-pl-stat-group');

    const watchedStat = el('span', 'dd-pl-stat dd-pl-watched');
    watchedStat.append(el('span', 'dd-pl-k', 'DONE'), el('span', 'dd-pl-v', '0s'));

    const leftStat = el('span', 'dd-pl-stat dd-pl-left-stat');
    leftStat.append(el('span', 'dd-pl-k', 'LEFT'), el('span', 'dd-pl-v', '0s'));

    const avgStat = el('span', 'dd-pl-stat dd-pl-avg');
    avgStat.append(el('span', 'dd-pl-k', 'AVG'), el('span', 'dd-pl-v', '0s'));

    statGroup.append(watchedStat, leftStat, avgStat);

    const speedPill = el('span', 'dd-pl-speed-pill');
    speedPill.hidden = true;

    stats.append(statGroup, speedPill);

    // Compact speed comparison row (no ETA)
    const matrix = el('div', 'dd-pl-matrix');

    root.append(top, track, stats, matrix);
    if (expanded && mode === 'watch') root.classList.add('is-expanded');

    return root;
  }

  function renderMetrics(m) {
    if (!rootEl) return;
    if (m.countedVideos === 0 || m.totalSec <= 0) {
      rootEl.hidden = true;
      return;
    }

    rootEl.hidden = false;
    rootEl.dataset.bar = cfg.barStyle || 'segmented';
    rootEl.dataset.theme = detectTheme();
    if (m.mode === 'watch') {
      rootEl.classList.toggle('is-expanded', expanded);
    }

    const activeRate = cfg.useSpeed ? clampSpeed(m.rate || 1) : 1;
    const effRemainSec = m.remainSec / activeRate;
    const isAdjusted = cfg.useSpeed && Math.abs(activeRate - 1) > 0.02;

    // Count text
    const countEl = rootEl.querySelector('.dd-pl-count');
    if (m.mode === 'watch' && m.curIndex !== -1) {
      const denom = m.totalHint && m.totalHint > m.itemCount ? `${m.itemCount}/${m.totalHint}` : `${m.itemCount}`;
      countEl.textContent = `${m.curIndex + 1} / ${denom}`;
    } else {
      countEl.textContent = `${m.countedVideos} ${m.countedVideos === 1 ? 'video' : 'videos'}`;
    }

    // Partial load hint
    const partialEl = rootEl.querySelector('.dd-pl-partial');
    if (m.totalHint && m.totalHint > m.itemCount + 1) {
      partialEl.hidden = false;
      partialEl.textContent = `${m.itemCount}/${m.totalHint} loaded`;
      partialEl.title = 'Scroll down to load remaining videos';
    } else {
      partialEl.hidden = true;
    }

    // Percentage & Total
    rootEl.querySelector('.dd-pl-pct').textContent = m.pct >= 99.95 ? '100%' : `${m.pct.toFixed(1)}%`;
    rootEl.querySelector('.dd-pl-total').textContent = formatDuration(m.totalSec);

    // Bar fills
    const fillEl = rootEl.querySelector('.dd-pl-fill');
    const curEl = rootEl.querySelector('.dd-pl-cur');
    fillEl.style.width = `${m.pct.toFixed(2)}%`;
    if (m.mode === 'watch' && m.curSpanPct > 0) {
      curEl.style.left = `${m.curStartPct.toFixed(2)}%`;
      curEl.style.width = `${m.curSpanPct.toFixed(2)}%`;
      curEl.hidden = false;
    } else {
      curEl.hidden = true;
    }

    // Bottom stats
    const showWatched = m.mode === 'watch' || (cfg.showWatchedBars && m.watchedSec > 0);
    const watchedEl = rootEl.querySelector('.dd-pl-watched');
    watchedEl.hidden = !showWatched;
    if (showWatched) {
      watchedEl.querySelector('.dd-pl-v').textContent = formatDuration(m.watchedSec);
    }

    rootEl.querySelector('.dd-pl-left-stat .dd-pl-v').textContent = formatDuration(m.remainSec);

    const avgEl = rootEl.querySelector('.dd-pl-avg');
    avgEl.hidden = !cfg.showAvg || m.avgSec <= 0;
    if (!avgEl.hidden) {
      avgEl.querySelector('.dd-pl-v').textContent = formatDuration(m.avgSec, { compact: true });
    }

    // Speed-adjusted remaining pill (only when speed != 1x)
    const speedPill = rootEl.querySelector('.dd-pl-speed-pill');
    if (isAdjusted && m.remainSec > 0) {
      speedPill.hidden = false;
      speedPill.replaceChildren(
        el('strong', '', formatDuration(effRemainSec)),
        document.createTextNode(` @ ${formatSpeed(activeRate)}`)
      );
    } else {
      speedPill.hidden = true;
    }

    // Compact speed comparison row (durations only — no ETA)
    const matrixEl = rootEl.querySelector('.dd-pl-matrix');
    const showMatrix = m.mode === 'watch' ? m.remainSec > 0 : cfg.showSpeedMatrix && m.totalSec > 0;
    matrixEl.hidden = !showMatrix;
    if (showMatrix) {
      const baseSec = m.mode === 'watch' ? m.remainSec : (m.remainSec > 0 ? m.remainSec : m.totalSec);
      const cards = buildPaceList(activeRate).map(rate => {
        const isCurrent = Math.abs(rate - activeRate) < 0.02;
        const card = el('div', `dd-pl-pace${isCurrent ? ' is-active' : ''}`);
        card.append(
          el('span', 'dd-pl-pace-rate', formatSpeed(rate)),
          el('span', 'dd-pl-pace-time', formatDuration(baseSec / rate, { compact: true }))
        );
        return card;
      });
      matrixEl.replaceChildren(...cards);
    }
  }

  function insertIntoWatchPanel(panel, bar) {
    const items = panel.querySelector('#container > #items, #container .playlist-items, #items');
    if (items && items.parentElement) {
      if (bar.nextElementSibling === items && bar.parentElement === items.parentElement) return;
      items.parentElement.insertBefore(bar, items);
      return;
    }
    const header = panel.querySelector('.header, #header-contents');
    if (header && header.parentElement) {
      header.after(bar);
      return;
    }
    panel.prepend(bar);
  }

  function insertIntoPlaylistPage(browse, bar) {
    bar.classList.remove('dd-pl-page-classic', 'dd-pl-page-fallback');

    // 1. Always prefer the VISIBLE sidebar header action bar (YouTube keeps a hidden duplicate inside #header!)
    const actionBar = findFirstVisible(browse, [
      'yt-page-header-renderer.page-header-sidebar yt-flexible-actions-view-model',
      'yt-page-header-view-model.ytPageHeaderViewModelDisplayAsSidebar yt-flexible-actions-view-model',
      'yt-page-header-view-model yt-flexible-actions-view-model',
      'page-header-view-model yt-flexible-actions-view-model',
      'ytd-playlist-header-renderer yt-flexible-actions-view-model',
      'ytd-playlist-header-renderer .metadata-action-bar'
    ]);
    if (actionBar && actionBar.parentElement) {
      if (actionBar.nextElementSibling !== bar) actionBar.after(bar);
      return;
    }

    // 2. Visible modern header containers
    const modernHeader = findFirstVisible(browse, [
      'yt-page-header-renderer.page-header-sidebar .ytPageHeaderViewModelHeadlineInfo:last-of-type',
      'yt-page-header-view-model.ytPageHeaderViewModelDisplayAsSidebar .ytPageHeaderViewModelContent',
      'yt-page-header-renderer.page-header-sidebar yt-page-header-view-model',
      'yt-page-header-view-model .yt-page-header-view-model__page-header-content',
      '.page-header-view-model-wiz__page-header-content',
      'yt-page-header-view-model',
      'page-header-view-model'
    ]);
    if (modernHeader) {
      if (bar.parentElement !== modernHeader) modernHeader.append(bar);
      return;
    }

    // 3. Visible classic playlist header (Watch Later, Liked Videos, older layout)
    const classicMeta = findFirstVisible(browse, [
      'ytd-playlist-header-renderer .metadata-wrapper',
      'ytd-playlist-header-renderer .immersive-header-content',
      'ytd-playlist-header-renderer'
    ]);
    if (classicMeta) {
      bar.classList.add('dd-pl-page-classic');
      if (bar.parentElement !== classicMeta) classicMeta.append(bar);
      return;
    }

    // 4. Fallback right above the video list
    const videoList = findFirstVisible(browse, [
      'ytd-playlist-video-list-renderer',
      '#primary ytd-item-section-renderer',
      '#primary yt-item-section-renderer'
    ]);
    if (videoList && videoList.parentElement) {
      bar.classList.add('dd-pl-page-fallback');
      if (bar.nextElementSibling !== videoList) videoList.parentElement.insertBefore(bar, videoList);
      return;
    }
    const primary = findFirstVisible(browse, ['#primary #contents', '#primary']);
    if (primary) {
      bar.classList.add('dd-pl-page-fallback');
      if (bar.parentElement !== primary) primary.prepend(bar);
      return;
    }
    if (bar.parentElement !== browse) browse.prepend(bar);
  }

  function detachListObserver() {
    if (listObs) {
      listObs.disconnect();
      listObs = null;
      listObsTarget = null;
    }
  }

  function observeListTarget(target) {
    if (listObsTarget === target) return;
    detachListObserver();
    if (!target) return;
    listObsTarget = target;
    listObs = new MutationObserver(mutations => {
      for (const mut of mutations) {
        if (rootEl && (rootEl === mut.target || rootEl.contains(mut.target))) continue;
        scheduleUpdate();
        return;
      }
    });
    listObs.observe(target, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['selected', 'style', 'hidden']
    });
  }

  function detachVideoEvents() {
    if (videoElBound) {
      ['timeupdate', 'ratechange', 'loadedmetadata', 'durationchange', 'play', 'pause', 'ended'].forEach(ev => {
        videoElBound.removeEventListener(ev, onVideoEvent);
      });
      videoElBound = null;
    }
  }

  function bindVideoEvents() {
    const pv = getPlayerVideo();
    const v = pv?.video || null;
    if (videoElBound === v) return;
    detachVideoEvents();
    videoElBound = v;
    if (v) {
      ['timeupdate', 'ratechange', 'loadedmetadata', 'durationchange', 'play', 'pause', 'ended'].forEach(ev => {
        v.addEventListener(ev, onVideoEvent, { passive: true });
      });
    }
  }

  function onVideoEvent(e) {
    if (currentMode !== 'watch') return;
    if (e.type === 'timeupdate') {
      const now = Date.now();
      if (now - lastTimeTick < 900) return;
      lastTimeTick = now;
    }
    scheduleUpdate();
  }

  function unmount() {
    if (rootEl) {
      rootEl.remove();
      rootEl = null;
    }
    currentMode = null;
    currentHost = null;
    detachListObserver();
    detachVideoEvents();
  }

  function update() {
    if (!enabled) {
      unmount();
      return;
    }

    const mode = getRouteMode();
    if (!mode || (mode === 'watch' && !cfg.showOnWatch) || (mode === 'page' && !cfg.showOnPage)) {
      unmount();
      return;
    }

    const host = mode === 'watch' ? getWatchPanel() : getPlaylistBrowse();
    if (!host) {
      unmount();
      ensureMountObserver();
      return;
    }

    if (!rootEl || currentMode !== mode || currentHost !== host) {
      unmount();
      currentMode = mode;
      currentHost = host;
      rootEl = buildBarElement(mode);
    }

    if (mode === 'watch') {
      insertIntoWatchPanel(host, rootEl);
      bindVideoEvents();
      observeListTarget(host);
      renderMetrics(collectWatchMetrics(host));
    } else {
      insertIntoPlaylistPage(host, rootEl);
      observeListTarget(host);
      renderMetrics(collectPageMetrics(host));
    }

    stopMountObserver();
  }

  function scheduleUpdate() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      update();
    });
  }

  function stopMountObserver() {
    if (mountObs) {
      mountObs.disconnect();
      mountObs = null;
    }
  }

  function ensureMountObserver() {
    if (mountObs || !enabled) return;
    const mode = getRouteMode();
    if (!mode) return;
    if ((mode === 'watch' && !cfg.showOnWatch) || (mode === 'page' && !cfg.showOnPage)) return;
    mountObs = new MutationObserver(() => {
      const target = mode === 'watch' ? getWatchPanel() : getPlaylistBrowse();
      if (target) {
        stopMountObserver();
        scheduleUpdate();
      }
    });
    if (document.documentElement) {
      mountObs.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  function startThemeObserver() {
    if (themeObs) return;
    themeObs = new MutationObserver(() => {
      if (rootEl) rootEl.dataset.theme = detectTheme();
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['dark'] });
  }

  chrome.storage.sync.get({
    features: FEATURES_DEFAULT,
    playlist: PLAYLIST_DEFAULTS,
    speed: SPEED_DEFAULTS
  }).then(x => {
    enabled = { ...FEATURES_DEFAULT, ...(x.features || {}) }.playlist !== false;
    cfg = { ...PLAYLIST_DEFAULTS, ...(x.playlist || {}) };
    speedCfg = { ...SPEED_DEFAULTS, ...(x.speed || {}) };
    startThemeObserver();
    scheduleUpdate();
    setTimeout(scheduleUpdate, 600);
    setTimeout(scheduleUpdate, 1800);
    setTimeout(scheduleUpdate, 3200);
  });

  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'sync') return;
    if (c.features) {
      enabled = { ...FEATURES_DEFAULT, ...(c.features.newValue || {}) }.playlist !== false;
    }
    if (c.playlist) {
      cfg = { ...PLAYLIST_DEFAULTS, ...(c.playlist.newValue || {}) };
    }
    if (c.speed) {
      speedCfg = { ...SPEED_DEFAULTS, ...(c.speed.newValue || {}) };
    }
    if (c.features || c.playlist || c.speed) {
      scheduleUpdate();
    }
  });

  const onNav = () => {
    stopMountObserver();
    detachVideoEvents();
    lastTimeTick = 0;
    scheduleUpdate();
    setTimeout(scheduleUpdate, 500);
    setTimeout(scheduleUpdate, 1400);
    setTimeout(scheduleUpdate, 2800);
  };

  window.addEventListener('yt-navigate-finish', onNav);
  window.addEventListener('yt-page-data-updated', scheduleUpdate);
  window.addEventListener('popstate', onNav);
  window.addEventListener('resize', scheduleUpdate, { passive: true });
  document.addEventListener('DOMContentLoaded', scheduleUpdate);
})();