const DEFAULT = 'I am choosing to stop watching and lose my focus';
const DEFAULT_BLOCK_PHRASE = 'I am choosing to stop focusing and visit a blocked site';

const LOCK_DEFAULTS = {
  playPause: true,
  seek: true,
  speed: true,
  pip: true,
  contextMenu: true,
  navigation: true,
  reload: true
};

const FEATURES_DEFAULT = {
  shields: true,
  pomodoro: true,
  tabs: true,
  lock: true,
  speed: true,
  quality: true,
  playlist: true
};

const SCREEN = {
  action: 'screen',
  redirect: '',
  title: 'BACK TO WORK',
  message: 'This site is shielded for now. Stay on your quest!',
  fit: 'contain',
  color: '#14121d',
  sound: false,
  loop: true,
  timer: true
};

const DEFAULT_STATS = {
  completedBlocks: 0,
  totalFocusMs: 0,
  pomodorosDone: 0
};

const POMO_DEFAULTS = {
  focusMin: 25,
  shortMin: 5,
  longMin: 15,
  roundsBeforeLong: 4,
  autoStartBreak: false,
  autoStartFocus: false,
  notify: true,
  linkShields: false
};

const POMO_STATE_DEFAULT = {
  mode: 'focus', // 'focus' | 'short' | 'long'
  running: false,
  endsAt: null,
  remainingMs: 25 * 60000,
  round: 1
};

const TABS_DEFAULTS = {
  showBadge: true,
  badgeSource: 'total' // 'total' | 'window'
};

const GROUP_COLORS = {
  grey: '#9aa0a6',
  blue: '#8ab4f8',
  red: '#f28b82',
  yellow: '#fdd663',
  green: '#81c995',
  pink: '#ff8bcb',
  purple: '#c58af9',
  cyan: '#78d9ec',
  orange: '#fcad70'
};

const SPEED_DEFAULTS = {
  enabled: true,
  decKey: 'BracketLeft',
  incKey: 'BracketRight',
  resetKey: 'Backslash',
  step: 0.05,
  wheelShift: true,
  remember: true,
  savedSpeed: 1,
  allSites: false,
  display: 'hover',
  pos: 'top-middle'
};

const KEY_SYMBOL_MAP = {
  NumpadSubtract: 'Numpad -',
  NumpadAdd: 'Numpad +',
  NumpadMultiply: 'Numpad *',
  NumpadDivide: 'Numpad /',
  NumpadEnter: 'Numpad Enter',
  NumpadDecimal: 'Numpad .',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Space: 'Space',
  Enter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Home: 'Home',
  End: 'End'
};

const QUALITY_LEVELS = [
  { id: 'auto', label: 'Auto', badge: '' },
  { id: 'highres', label: '4320p', badge: '8K' },
  { id: 'hd2160', label: '2160p', badge: '4K' },
  { id: 'hd1440', label: '1440p', badge: 'HD' },
  { id: 'hd1080', label: '1080p', badge: 'HD' },
  { id: 'hd720', label: '720p', badge: '' },
  { id: 'large', label: '480p', badge: '' },
  { id: 'medium', label: '360p', badge: '' },
  { id: 'small', label: '240p', badge: '' },
  { id: 'tiny', label: '144p', badge: '' }
];

const QUALITY_DEFAULT = 'auto';

const PLAYLIST_DEFAULTS = {
  showOnWatch: true,
  showOnPage: true,
  useSpeed: true,
  showAvg: false,
  showWatchedBars: true,
  showSpeedMatrix: true,
  barStyle: 'segmented', // 'segmented' | 'solid' | 'minimal'
  theme: 'auto'          // 'auto' | 'dark' | 'light'
};

function parseDurationText(raw) {
  const txt = String(raw || '').trim();
  if (!txt || !/^\d{1,3}(?::\d{1,2}){1,2}$/.test(txt)) return null;
  const parts = txt.split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  const [h, m, s] = parts;
  if (m >= 60 || s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

function formatDuration(sec, opts = {}) {
  const total = Math.max(0, Math.round(Number(sec) || 0));
  if (opts.compact) {
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return s > 0 && total < 600 ? `${m}m ${s}s` : `${m}m`;
    return `${s}s`;
  }
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  if (m > 0) {
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  return `${s}s`;
}

const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const cleanPhrase = (s, fallback = DEFAULT) => String(s || '').trim().replace(/\s+/g, ' ') || fallback;

function pomoDurationMs(mode, cfg) {
  const c = { ...POMO_DEFAULTS, ...(cfg || {}) };
  if (mode === 'short') return Math.max(1, Number(c.shortMin) || 5) * 60000;
  if (mode === 'long') return Math.max(1, Number(c.longMin) || 15) * 60000;
  return Math.max(1, Number(c.focusMin) || 25) * 60000;
}

function pomoModeLabel(mode) {
  if (mode === 'short') return 'SHORT BREAK';
  if (mode === 'long') return 'LONG BREAK';
  return 'FOCUS';
}

function formatMMSS(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function clampSpeed(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.min(16, Math.max(0.1, n)) * 100) / 100;
}

function formatSpeed(val) {
  const n = clampSpeed(val);
  return (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '')) + '×';
}

function keyLabel(code) {
  if (!code) return 'None';
  if (KEY_SYMBOL_MAP[code]) return KEY_SYMBOL_MAP[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Numpad ' + code.slice(6);
  return code;
}

function formatHours(hours) {
  const totalMin = Math.round(Number(hours) * 60);
  if (!Number.isFinite(totalMin) || totalMin <= 0) return '0m';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h && m) return `${h}h ${m}m`;
  return h ? `${h}h` : `${m}m`;
}

function formatLeft(ms) {
  if (ms <= 0) return '0m left';
  const totalMin = Math.ceil(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h && m) return `${h}h ${m}m left`;
  return h ? `${h}h left` : `${m}m left`;
}

function formatClock(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return [
    Math.floor(sec / 3600),
    Math.floor((sec % 3600) / 60),
    sec % 60
  ].map(n => String(n).padStart(2, '0')).join(':');
}

function formatFocusTotal(ms) {
  const min = Math.floor((ms || 0) / 60000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

function parseSiteLine(line) {
  const raw = String(line || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw.includes('://') ? raw : 'http://' + raw);
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (!host.includes('.') || /\s/.test(host) || host.startsWith('.') || host.endsWith('.')) return null;
    const hadPath = (u.pathname && u.pathname !== '/') || !!u.search || !!u.hash;
    return { host, hadPath, raw };
  } catch {
    return null;
  }
}

function matchProgress(typed, target) {
  const targetNorm = norm(target);
  const typedNorm = String(typed || '').replace(/^\s+/, '').replace(/\s+/g, ' ').toLowerCase();
  let matched = 0;
  while (matched < typedNorm.length && matched < targetNorm.length && typedNorm[matched] === targetNorm[matched]) {
    matched++;
  }
  const trailingOnly = matched === targetNorm.length && typedNorm.slice(matched).trim() === '';
  const hasError = typedNorm.length > matched && !trailingOnly;
  const exact = matched === targetNorm.length && trailingOnly && typedNorm.length >= targetNorm.length;
  return { matched, total: targetNorm.length, exact, hasError, typedNorm, targetNorm };
}

function contrastIsLight(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (r * 0.299 + g * 0.587 + b * 0.114) > 155;
}

function isBlockActive(b, now = Date.now()) {
  if (!b || !Array.isArray(b.sites) || !b.sites.length) return false;
  return b.indefinite === true || b.until > now;
}

async function activeBlocks() {
  const { blocks = [] } = await chrome.storage.local.get('blocks');
  const now = Date.now();
  return Array.isArray(blocks) ? blocks.filter(b => isBlockActive(b, now)) : [];
}

function isBlocked(url, blocks) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  const host = u.hostname.toLowerCase();
  return blocks.some(b => Array.isArray(b.sites) && b.sites.some(d => host === d || host.endsWith('.' + d)));
}

function parseSitesList(raw) {
  return [...new Set(
    String(raw || '')
      .split('\n')
      .map(parseSiteLine)
      .filter(Boolean)
      .map(p => p.host)
  )];
}

function isPomoBlocking(features, pomoCfg, pomoState, now = Date.now()) {
  const f = { ...FEATURES_DEFAULT, ...(features || {}) };
  const c = { ...POMO_DEFAULTS, ...(pomoCfg || {}) };
  return !!(f.pomodoro && c.linkShields && pomoState?.running && pomoState.mode === 'focus' && pomoState.endsAt > now);
}

function isHostInList(url, domains) {
  if (!Array.isArray(domains) || !domains.length) return false;
  let u;
  try { u = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  const host = u.hostname.toLowerCase();
  return domains.some(d => host === d || host.endsWith('.' + d));
}

function media(mode, fn) {
  return new Promise((res, rej) => {
    const open = indexedDB.open('videolock', 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains('media')) {
        open.result.createObjectStore('media');
      }
    };
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const close = () => { try { db.close(); } catch {} };
      let req;
      try {
        const tx = db.transaction('media', mode);
        req = fn(tx.objectStore('media'));
        tx.oncomplete = () => { close(); res(req ? req.result : undefined); };
        tx.onerror = tx.onabort = () => { close(); rej(tx.error || new Error('Storage error')); };
      } catch (err) {
        close();
        rej(err);
      }
    };
  });
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}
