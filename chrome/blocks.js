const $ = id => document.getElementById(id);

function setNote(id, text, kind = '') {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = 'note' + (kind ? ' ' + kind : '');
}

function makeEl(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function renderPhraseGuide(container, typed, target) {
  const p = matchProgress(typed, target);
  container.replaceChildren();
  container.append(makeEl('span', 'ch-ok', p.targetNorm.slice(0, p.matched)));
  if (p.hasError && p.matched < p.targetNorm.length) {
    container.append(makeEl('span', 'ch-err', p.targetNorm[p.matched]));
    container.append(makeEl('span', 'ch-rem', p.targetNorm.slice(p.matched + 1)));
  } else {
    container.append(makeEl('span', 'ch-rem', p.targetNorm.slice(p.matched)));
  }
  return p;
}

function updateStats(stats) {
  const s = stats || DEFAULT_STATS;
  const f = $('statFocus');
  if (f) f.textContent = formatFocusTotal(s.totalFocusMs || 0);
}

function renderBlockCount(count) {
  const el = $('activeCount');
  if (el) el.textContent = count ? `${count} ACTIVE` : 'NONE';
  const statActive = $('statActive');
  if (statActive) statActive.textContent = String(count);
}

let openStopId = null;
let shieldMode = 'timed';

function syncShieldModeUI() {
  const isAlways = shieldMode === 'always';
  document.querySelectorAll('.chip[data-shield-mode]').forEach(chip => {
    chip.classList.toggle('active', chip.dataset.shieldMode === shieldMode);
  });
  const timed = $('timedControls');
  if (timed) timed.hidden = isAlways;
  const hint = $('alwaysHint');
  if (hint) hint.hidden = !isAlways;
  resetStart();
}

function openStopDrawer(card, b, triggerWrap) {
  if (openStopId === b.id) return;
  openStopId = b.id;

  const drawer = makeEl('div', 'stop-drawer');
  const hint = makeEl('p', '', b.indefinite
    ? 'Type your Block Websites unlock sentence to turn this shield off:'
    : 'Type the unlock sentence to drop this shield:');
  hint.style.fontSize = '12px';
  hint.style.color = 'var(--muted)';

  const guide = makeEl('div', 'phrase-guide');
  renderPhraseGuide(guide, '', b.phrase);

  const meter = makeEl('div', 'px-bar gold');
  const meterFill = makeEl('div', 'px-bar-fill');
  meterFill.style.width = '0%';
  meter.append(meterFill);

  const meta = makeEl('div', 'stop-meta');
  const status = makeEl('span', '', 'UNLOCK PROGRESS');
  const counter = makeEl('span', '', `0 / ${norm(b.phrase).length}`);
  meta.append(status, counter);

  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Start typing...';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Type: ' + b.phrase);
  input.onpaste = input.ondrop = e => e.preventDefault();

  const cancelBtn = makeEl('button', 'btn-secondary btn-sm', b.indefinite ? 'Keep ON' : 'Keep shield');
  cancelBtn.type = 'button';
  cancelBtn.style.marginTop = '8px';
  cancelBtn.onclick = () => {
    openStopId = null;
    renderBlocks();
  };

  input.onkeydown = e => {
    if (e.key === 'Escape') {
      openStopId = null;
      renderBlocks();
    }
  };

  input.oninput = async () => {
    const p = renderPhraseGuide(guide, input.value, b.phrase);
    const pctTyped = p.total ? Math.round((p.matched / p.total) * 100) : 0;
    meterFill.style.width = `${pctTyped}%`;
    meter.classList.toggle('strict', p.hasError);
    meter.classList.toggle('gold', !p.hasError);
    counter.textContent = `${p.matched} / ${p.total}`;
    status.textContent = p.hasError ? 'CHECK HIGHLIGHTED LETTER' : 'UNLOCK PROGRESS';
    if (!p.exact) return;

    const latest = await activeBlocks();
    await chrome.storage.local.set({ blocks: latest.filter(x => x.id !== b.id) });
    openStopId = null;
    setNote('blockNote', b.indefinite ? 'Shield turned off.' : 'Shield dropped.', 'ok');
    renderBlocks();
  };

  drawer.append(hint, guide, meter, meta, input, cancelBtn);
  if (triggerWrap) triggerWrap.replaceWith(drawer);
  else card.append(drawer);
  input.focus();
}

async function renderBlocks() {
  const blocks = await activeBlocks();
  renderBlockCount(blocks.length);

  // Don't blow away the active inline typing input while user is mid-sentence
  if (openStopId && blocks.some(b => b.id === openStopId)) {
    updateTimersOnly(blocks);
    return;
  }
  openStopId = null;

  const container = $('active');
  if (!container) return;

  if (!blocks.length) {
    container.replaceChildren(makeEl('div', 'empty-state', 'No active shields. Ready for a quest!'));
    return;
  }

  const now = Date.now();
  const cards = blocks.map(b => {
    const isAlways = b.indefinite === true;
    const card = makeEl('div', `block${isAlways || b.canStop ? '' : ' is-strict'}`);
    card.dataset.id = b.id;

    const top = makeEl('div', 'block-top');
    const tags = makeEl('div', 'site-tags');
    b.sites.forEach(s => tags.append(makeEl('span', 'site-tag', s)));

    if (isAlways) {
      const badge = makeEl('span', 'badge badge-mint', 'ALWAYS ON');
      const swLabel = makeEl('label', 'feature-toggle');
      swLabel.title = 'Click to turn off (requires unlock sentence)';
      const sw = document.createElement('input');
      sw.type = 'checkbox';
      sw.checked = true;
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', 'true');
      sw.setAttribute('aria-label', 'Turn off shield for ' + b.sites.join(', '));
      const state = makeEl('span', 'ft-state', 'ON');
      state.style.color = 'var(--mint)';
      sw.addEventListener('click', e => {
        e.preventDefault();
        sw.checked = true;
        openStopDrawer(card, b, null);
      });
      swLabel.append(sw, state);
      top.append(badge, swLabel);
      card.append(top, tags);
      return card;
    }

    const badge = makeEl('span', `badge ${b.canStop ? 'badge-open' : 'badge-strict'}`, b.canStop ? 'STOPPABLE' : 'SHIELDED');
    const time = makeEl('span', 'block-time', formatLeft(b.until - now));
    time.dataset.timeFor = b.id;
    time.dataset.started = String(Number.isFinite(b.startedAt) ? b.startedAt : b.until - 3600000);
    top.append(badge, time);

    const bar = makeEl('div', `px-bar${b.canStop ? '' : ' strict'}`);
    const fill = makeEl('div', 'px-bar-fill');
    const totalSpan = Math.max(1000, b.until - Number(time.dataset.started));
    const pct = Math.max(0, Math.min(100, ((b.until - now) / totalSpan) * 100));
    fill.style.width = `${pct.toFixed(1)}%`;
    fill.dataset.barFor = b.id;
    bar.append(fill);

    card.append(top, tags, bar);

    if (b.canStop) {
      const actions = makeEl('div', 'btn-row');
      actions.style.marginTop = '10px';
      const stopBtn = makeEl('button', 'btn-secondary btn-sm', 'Stop shield');
      stopBtn.type = 'button';
      stopBtn.onclick = () => openStopDrawer(card, b, actions);
      actions.append(stopBtn);
      card.append(actions);
    }

    return card;
  });

  container.replaceChildren(...cards);
}

function updateTimersOnly(blocks) {
  const now = Date.now();
  let expired = false;
  for (const b of blocks) {
    if (b.indefinite === true) continue;
    const timeEl = document.querySelector(`.block-time[data-time-for="${b.id}"]`);
    const fillEl = document.querySelector(`.px-bar-fill[data-bar-for="${b.id}"]`);
    if (b.until <= now) {
      expired = true;
      continue;
    }
    if (timeEl) {
      timeEl.textContent = formatLeft(b.until - now);
      const started = Number(timeEl.dataset.started);
      if (fillEl) {
        const span = Math.max(1000, b.until - started);
        const pct = Math.max(0, Math.min(100, ((b.until - now) / span) * 100));
        fillEl.style.width = `${pct.toFixed(1)}%`;
      }
    }
  }
  return expired;
}

setInterval(async () => {
  const blocks = await activeBlocks();
  if (openStopId && blocks.some(b => b.id === openStopId)) {
    updateTimersOnly(blocks);
    return;
  }
  const renderedCount = document.querySelectorAll('#active .block').length;
  if (renderedCount !== blocks.length) {
    renderBlocks();
  } else if (updateTimersOnly(blocks)) {
    renderBlocks();
  }
}, 1000);

// Preset duration chips
function syncChips() {
  const val = Number($('hours')?.value);
  document.querySelectorAll('.chip[data-hours]').forEach(chip => {
    chip.classList.toggle('active', Math.abs(Number(chip.dataset.hours) - val) < 0.001);
  });
}

document.querySelectorAll('.chip[data-shield-mode]').forEach(chip => {
  chip.onclick = () => {
    shieldMode = chip.dataset.shieldMode === 'always' ? 'always' : 'timed';
    chrome.storage.local.set({ shieldMode });
    syncShieldModeUI();
  };
});

document.querySelectorAll('.chip[data-hours]').forEach(chip => {
  chip.onclick = () => {
    $('hours').value = chip.dataset.hours;
    syncChips();
    resetStart();
  };
});

function resetStart() {
  const btn = $('start');
  if (!btn) return;
  delete btn.dataset.sure;
  btn.classList.remove('confirming');
  btn.textContent = shieldMode === 'always' ? 'Turn Shield On' : 'Start Shield';
}

function checkSiteWarnings() {
  const lines = ($('sites')?.value || '').split('\n').map(l => l.trim()).filter(Boolean);
  const parsed = lines.map(parseSiteLine);
  const stripped = parsed.filter(p => p && p.hadPath);
  if (stripped.length && !$('start')?.dataset.sure) {
    setNote('blockNote', `Paths will be ignored (blocks full domain: ${stripped[0].host}).`, 'warn');
  } else if (!$('start')?.dataset.sure && $('blockNote')?.classList.contains('warn')) {
    setNote('blockNote', '');
  }
}

$('start').onclick = async () => {
  const lines = $('sites').value.split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) {
    return setNote('blockNote', 'Add at least one website.', 'err');
  }
  const parsed = lines.map(parseSiteLine);
  const badIdx = parsed.findIndex(p => !p);
  if (badIdx !== -1) {
    return setNote('blockNote', `Check this address: ${lines[badIdx]}`, 'err');
  }

  const sites = [...new Set(parsed.map(p => p.host))];
  const strippedCount = parsed.filter(p => p.hadPath).length;
  const { blockPhrase } = await chrome.storage.sync.get({ blockPhrase: DEFAULT_BLOCK_PHRASE });
  const now = Date.now();

  if (shieldMode === 'always') {
    const block = {
      id: crypto.randomUUID(),
      sites,
      indefinite: true,
      canStop: true,
      phrase: cleanPhrase(blockPhrase, DEFAULT_BLOCK_PHRASE),
      startedAt: now,
      until: null
    };
    const current = await activeBlocks();
    await chrome.storage.local.set({ sites: $('sites').value, blocks: [...current, block] });
    resetStart();
    const msg = strippedCount
      ? 'Shield ON until turned off (full domain blocked).'
      : 'Shield ON! Toggle it off with your unlock sentence.';
    setNote('blockNote', msg, 'ok');
    renderBlocks();
    return;
  }

  const hours = Number($('hours').value);
  if (!(hours >= 0.1 && hours <= 24)) {
    return setNote('blockNote', 'Choose between 0.1 and 24 hours.', 'err');
  }

  const canStop = $('canStop').checked;

  if (!canStop && !$('start').dataset.sure) {
    $('start').dataset.sure = '1';
    $('start').classList.add('confirming');
    $('start').textContent = 'Confirm Lock';
    const extra = strippedCount ? ' (paths dropped to full domains)' : '';
    return setNote('blockNote', `No early stop for ${formatHours(hours)}${extra}. Click again to lock!`, 'warn');
  }

  const block = {
    id: crypto.randomUUID(),
    sites,
    indefinite: false,
    canStop,
    phrase: cleanPhrase(blockPhrase, DEFAULT_BLOCK_PHRASE),
    startedAt: now,
    until: now + hours * 3600000
  };
  const current = await activeBlocks();
  await chrome.storage.local.set({ sites: $('sites').value, blocks: [...current, block] });
  resetStart();
  const msg = strippedCount
    ? `Shield active for ${formatHours(hours)} (full domain blocked).`
    : `Shield active for ${formatHours(hours)}!`;
  setNote('blockNote', msg, 'ok');
  renderBlocks();
};

let sitesSaveTimer = null;

['sites', 'hours', 'canStop'].forEach(id => {
  const el = $(id);
  if (!el) return;
  el.addEventListener('input', () => {
    resetStart();
    if (id === 'hours') syncChips();
    if (id === 'sites') {
      checkSiteWarnings();
      clearTimeout(sitesSaveTimer);
      sitesSaveTimer = setTimeout(() => {
        chrome.storage.local.set({ sites: el.value });
      }, 350);
    }
  });
});

// Active-tab quick block helper (present in popup)
async function setupQuickBlock() {
  const box = $('quickBlock');
  const label = $('quickHost');
  const btn = $('quickAdd');
  if (!box || !label || !btn) return;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const parsed = tab?.url ? parseSiteLine(tab.url) : null;
    const blocks = await activeBlocks();
    if (!parsed || isBlocked(tab.url, blocks)) {
      box.hidden = true;
      return;
    }
    label.textContent = parsed.host;
    box.hidden = false;
    btn.onclick = () => {
      const existing = $('sites').value.split('\n').map(l => l.trim()).filter(Boolean);
      const already = existing.some(l => parseSiteLine(l)?.host === parsed.host);
      if (!already) {
        $('sites').value = [...existing, parsed.host].join('\n');
        chrome.storage.local.set({ sites: $('sites').value });
      }
      resetStart();
      setNote('blockNote', `Added ${parsed.host}. Pick duration and start!`, 'ok');
    };
  } catch {
    box.hidden = true;
  }
}

chrome.storage.onChanged.addListener((c, area) => {
  if (area !== 'local') return;
  if (c.blocks) {
    renderBlocks();
    setupQuickBlock();
  }
  if (c.shieldMode) {
    shieldMode = c.shieldMode.newValue === 'always' ? 'always' : 'timed';
    syncShieldModeUI();
  }
  if (c.stats) updateStats(c.stats.newValue);
});

chrome.storage.local.get({ sites: '', shieldMode: 'timed', stats: DEFAULT_STATS }).then(x => {
  if ($('sites')) $('sites').value = x.sites;
  shieldMode = x.shieldMode === 'always' ? 'always' : 'timed';
  updateStats(x.stats);
  syncChips();
  syncShieldModeUI();
  renderBlocks();
  setupQuickBlock();
});
