/* Drift — renderer */

window.addEventListener('error', (e) => {
  window.__lastError = `${e.message} @ ${String(e.filename).split('/').pop()}:${e.lineno}`;
  console.error('[drift] renderer error', window.__lastError);
});

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const api = window.drift;

const els = {
  island: $('#island'),
  surface: $('#surface'),
  idle: $('#idleLayer'),
  panel: $('#panelLayer'),
  spot: $('#spot'),
  miniTime: $('#miniTime'),
  miniMer: $('#miniMer'),
  clockMain: $('#clockMain'),
  clockMer: $('#clockMer'),
  clockBlock: $('#clockBlock'),
  dateLine: $('#dateLine'),
  greetHello: $('#greetHello'),
  greetName: $('#greetName'),
  railCpu: $('#railCpu'),
  railTemp: $('#railTemp'),
  railLed: $('#railLed'),
  railHost: $('#railHost'),
  railUptime: $('#railUptime'),
  pinBtn: $('#pinBtn'),
  closeBtn: $('#closeBtn'),
  backBtn: $('#backBtn'),
  tiles: $('#tiles'),
  strip: $('#strip'),
  sCpu: $('#sCpu'),
  sGpu: $('#sGpu'),
  sRam: $('#sRam'),
  sTemp: $('#sTemp'),
  sUp: $('#sUp'),
  fileQuery: $('#fileQuery'),
  searchStatus: $('#searchStatus'),
  results: $('#resultsList'),
  resultsEmpty: $('#resultsEmpty'),
  openExplorer: $('#openExplorer'),
  pCpu: $('#pCpu'), pGpu: $('#pGpu'), pRam: $('#pRam'), pTemp: $('#pTemp'), pDisk: $('#pDisk'), pNet: $('#pNet'),
  pCpuBar: $('#pCpuBar'), pGpuBar: $('#pGpuBar'), pRamBar: $('#pRamBar'), pTempBar: $('#pTempBar'), pDiskBar: $('#pDiskBar'), pNetBar: $('#pNetBar'),
  pCpuSub: $('#pCpuSub'), pGpuSub: $('#pGpuSub'), pRamSub: $('#pRamSub'), pTempSub: $('#pTempSub'), pDiskSub: $('#pDiskSub'), pNetSub: $('#pNetSub'),
  perfOs: $('#perfOs'),
  perfUptime: $('#perfUptime'),
  ring: $('#ringProgress'),
  focusTime: $('#focusTime'),
  focusState: $('#focusState'),
  focusBtn: $('#focusBtn'),
  focusNote: $('#focusNote'),
  presets: $('#presets'),
  onboard: $('#onboard'),
  nameInput: $('#nameInput'),
  nameGo: $('#nameGo'),
  nameField: $('#nameField'),
  motionSeg: $('#motionSeg'),
  quitBtn: $('#quitBtn'),
  setBuild: $('#setBuild'),
  verLine: $('#verLine'),
  burst: $('#burst'),
  views: $('#views')
};

const state = {
  settings: null,
  open: false,
  pinned: false,
  onboarding: false,
  hovering: false,
  interactive: false,
  view: 'home',
  stats: null,
  search: { q: '', rows: [], sel: -1, token: 0, timer: null },
  focus: { total: 1500, left: 1500, running: false, endsAt: 0, timer: null, done: false },
  capture: false
};

const RING_LEN = 2 * Math.PI * 55;

/* ------------------------------------------------------------------ boot */

(async function boot() {
  const params = new URLSearchParams(location.search);
  state.capture = params.get('capture') === '1';

  let info;
  try {
    info = await api.init();
  } catch {
    info = { settings: { name: 'friend', onboarded: true, motion: 'full', overFullscreen: true }, version: '1.0.0' };
  }

  state.settings = info.settings;
  els.setBuild.textContent = `Drift ${info.version}`;
  els.verLine.textContent = `v${info.version}`;

  applySettings();
  wireClock();
  wireUi();
  wireMotion();
  wireStats();
  wireSettingsUi();
  setFocusPreset(25);

  const captureView = params.get('view');
  if (state.capture && captureView === 'idle') {
    return;
  }
  if (state.capture && captureView === 'onboard') {
    state.settings.onboarded = false;
    startOnboarding();
    return;
  }
  if (state.capture && captureView) {
    state.settings.onboarded = true;
    state.settings.name = params.get('name') || 'Alex';
    els.greetName.textContent = state.settings.name;
    openIsland({ announce: false, pin: true });
    go(captureView, { instant: true });
    setTimeout(() => {
      applyStats(seedStats());
      if (captureView === 'files') seedResults();
    }, 200);
    return;
  }

  if (!state.settings.onboarded) {
    startOnboarding();
  } else {
    sayHello();
    setTimeout(() => {
      openIsland({ announce: false, pin: true });
      setTimeout(() => {
        if (!state.hovering) {
          setPinned(false);
          closeIsland();
        }
      }, 3400);
    }, 500);
  }

  api.startStats();
})();

/* ------------------------------------------------------------------ settings */

function applySettings() {
  const s = state.settings;
  document.documentElement.classList.toggle('calm', s.motion === 'reduced');
  setSwitch('overFullscreen', !!s.overFullscreen);
  setSwitch('launchAtLogin', !!s.launchAtLogin);
  $$('#motionSeg button').forEach((b) => b.classList.toggle('is-on', b.dataset.motion === s.motion));
  els.nameField.value = s.name || '';
  els.greetName.textContent = s.name || 'friend';
  els.railHost.textContent = 'WINDOWS 11';
}

function setSwitch(key, on) {
  const el = $(`.switch[data-key="${key}"]`);
  if (!el) return;
  el.classList.toggle('is-on', !!on);
  el.setAttribute('aria-checked', String(!!on));
}

function save(patch) {
  state.settings = { ...state.settings, ...patch };
  api.saveSettings(patch).catch(() => {});
}

function sayHello() {
  if (state.settings.name) {
    els.greetHello.textContent = 'WELCOME BACK';
    els.greetName.textContent = state.settings.name;
    els.greetName.classList.remove('reveal');
    void els.greetName.offsetWidth;
    els.greetName.classList.add('reveal');
  }
}

/* ------------------------------------------------------------------ clock */

function todayParts() {
  const d = new Date();
  return {
    hh: String(d.getHours()).padStart(2, '0'),
    mm: String(d.getMinutes()).padStart(2, '0'),
    mer: d.getHours() >= 12 ? 'PM' : 'AM',
    date: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
    full: d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  };
}

let lastMinute = '';

function renderClock(animate) {
  const t = todayParts();
  const time = `${t.hh}:${t.mm}`;

  if (els.miniTime.textContent !== time) els.miniTime.textContent = time;
  els.miniMer.textContent = t.mer;
  els.clockMer.textContent = t.mer;

  if (els.clockMain.textContent !== time) {
    els.clockMain.textContent = time;
    if (animate && lastMinute && lastMinute !== time) {
      els.clockMain.classList.remove('flip');
      void els.clockMain.offsetWidth;
      els.clockMain.classList.add('flip');
    }
    lastMinute = time;
  }

  if (els.dateLine.dataset.day !== t.date) {
    els.dateLine.dataset.day = t.date;
    els.dateLine.textContent = t.date;
  }
  els.dateLine.title = t.full;
}

function wireClock() {
  renderClock(false);
  setInterval(() => renderClock(true), 1000);
}

/* ------------------------------------------------------------------ island open / close */

let collapseTimer = null;

function isInside(x, y, pad = 4) {
  const r = els.island.getBoundingClientRect();
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}

function setInteractive(next) {
  if (next === state.interactive) return;
  state.interactive = next;
  api.setInteractive(next);
}

function openIsland({ announce = true, pin = false } = {}) {
  if (pin) setPinned(true);
  if (state.open) return;
  state.open = true;
  clearTimeout(collapseTimer);
  els.island.classList.remove('closing');
  els.island.classList.add('open', 'opening', 'morphing');

  if (state.view === 'home') entrance();
  else entrance();

  setTimeout(() => els.island.classList.remove('morphing'), 200);
  setTimeout(() => els.island.classList.remove('opening'), 900);
  if (announce && state.settings.name) sayHello();
}

function closeIsland() {
  if (!state.open || state.onboarding || state.capture) return;
  state.open = false;
  els.island.classList.remove('open', 'opening', 'opening');
  els.island.classList.add('closing');
  setTimeout(() => els.island.classList.remove('closing'), 460);
  if (state.view !== 'home') go('home', { instant: true });
  if (state.search.q) {
    state.search.q = '';
    els.fileQuery.value = '';
    renderResults([], '');
  }
  setPinned(false);
}

function setPinned(next) {
  state.pinned = !!next;
  els.pinBtn.classList.toggle('on', state.pinned);
  if (state.pinned) {
    clearTimeout(collapseTimer);
  }
}

function entrance() {
  const active = $('.view.is-active');
  if (!active) return;
  active.classList.remove('is-entering');
  void active.offsetWidth;
  active.classList.add('is-entering');
  clearTimeout(entrance._t);
  entrance._t = setTimeout(() => active.classList.remove('is-entering'), 1000);
}

/* ------------------------------------------------------------------ hover / pointer */

function wireMotion() {
  let raf = 0;
  let px = 0;
  let py = 0;

  window.addEventListener('mousemove', (e) => {
    px = e.clientX;
    py = e.clientY;

    const inside = isInside(px, py, 6);
    state.hovering = inside;
    setInteractive(inside);

    if (inside) {
      clearTimeout(collapseTimer);
      if (!state.open) openIsland();
      updateSpot(px, py);
      const tile = e.target.closest && e.target.closest('.tile');
      if (tile) {
        const r = tile.getBoundingClientRect();
        tile.style.setProperty('--tx', `${px - r.left}px`);
        tile.style.setProperty('--ty', `${py - r.top}px`);
      }
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          const r = els.island.getBoundingClientRect();
          els.island.style.setProperty('--mx', `${px - r.left}px`);
          els.island.style.setProperty('--my', `${py - r.top}px`);
        });
      }
    } else if (state.open && !state.pinned) {
      clearTimeout(collapseTimer);
      collapseTimer = setTimeout(() => {
        if (!state.hovering) closeIsland();
      }, 420);
    }
  });

  window.addEventListener('mouseleave', () => {
    state.hovering = false;
    if (state.open && !state.pinned) setTimeout(() => closeIsland(), 320);
  });

  window.addEventListener('blur', () => {
    if (state.onboarding) return;
    setPinned(false);
    closeIsland();
  });

  api.onBlur(() => {
    if (state.onboarding) return;
    setPinned(false);
    closeIsland();
  });

  api.onToggle(() => {
    entrance();
    if (state.open) {
      setPinned(false);
      closeIsland();
    } else {
      openIsland({ pin: true });
    }
  });

  api.onOpenView((view) => {
    openIsland({ pin: true });
    setTimeout(() => go(view), 140);
  });

  api.onCapture((view) => {
    if (!view || view === 'idle') return;
    state.capture = true;
    openIsland({ announce: false, pin: true });
    go(view || 'home', { instant: true });
    setTimeout(() => applyStats(seedStats()), 250);
  });

  // watchdog: forwarded events can be lost at the window edge
  setInterval(async () => {
    if (!state.open && !state.interactive) return;
    try {
      const { point, bounds } = await api.getCursor();
      const x = point.x - bounds.x;
      const y = point.y - bounds.y;
      const inside = isInside(x, y, 10);
      state.hovering = inside;
      setInteractive(inside);
      if (!inside && state.open && !state.pinned) closeIsland();
    } catch {}
  }, 480);
}

function updateSpot(x, y) {
  const r = els.island.getBoundingClientRect();
  els.spot.style.setProperty('--mx', `${x - r.left}px`);
  els.spot.style.setProperty('--my', `${y - r.top}px`);
}

/* ------------------------------------------------------------------ UI wiring */

function wireUi() {
  els.pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.pinned) {
      setPinned(false);
      closeIsland();
    } else {
      setPinned(true);
    }
  });

  els.closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setPinned(false);
    closeIsland();
  });

  if (els.backBtn) {
    els.backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('home');
    });
  }

  $$('.tile').forEach((tile) => {
    tile.addEventListener('click', () => go(tile.dataset.goto));
  });

  const brand = $('.brand');
  if (brand) brand.addEventListener('click', () => go('home'));

  const viewEls = $$('.view');
  viewEls.forEach((v) => {
    v.addEventListener('mouseenter', () => {
      if (!v.classList.contains('is-active')) return;
    });
  });

  els.fileQuery.addEventListener('input', onSearchInput);
  els.fileQuery.addEventListener('keydown', onSearchKey);
  els.openExplorer.addEventListener('click', () => api.openExplorer());

  els.focusBtn.addEventListener('click', toggleFocus);
  $$('#presets button').forEach((b) => {
    b.addEventListener('click', () => setFocusPreset(Number(b.dataset.min)));
  });

  els.quitBtn.addEventListener('click', () => api.quit());

  els.nameField.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') els.nameField.blur();
  });
  els.nameField.addEventListener('change', () => {
    const name = els.nameField.value.trim().slice(0, 18);
    save({ name });
    els.greetName.textContent = name || 'friend';
    els.greetName.classList.remove('reveal');
    void els.greetName.offsetWidth;
    els.greetName.classList.add('reveal');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.onboarding) return;
      if (state.view !== 'home') {
        go('home');
      } else if (state.search.q) {
        els.fileQuery.value = '';
        onSearchInput();
      } else {
        setPinned(false);
        closeIsland();
      }
      return;
    }

    if (state.view === 'files') {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveSelection(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveSelection(-1);
      } else if (e.key === 'Enter' && state.search.rows.length) {
        e.preventDefault();
        const row = state.search.rows[Math.max(0, state.search.sel)];
        if (row) {
          if (e.shiftKey) api.revealFile(row.path);
          else api.openFile(row.path);
          setPinned(false);
          closeIsland();
        }
      }
    }
  });

  // never let a click on the transparent stage leak through to a stale state
  document.addEventListener('mousedown', (e) => {
    if (!isInside(e.clientX, e.clientY, 2) && state.open && !state.pinned) closeIsland();
  });
}

function go(view, { instant = false } = {}) {
  if (!view || view === state.view) {
    if (view === 'home') entrance();
    return;
  }
  state.view = view;
  $$('.view').forEach((v) => {
    v.classList.toggle('is-active', v.dataset.view === view);
    v.classList.remove('is-entering');
  });
  const active = $(`.view[data-view="${view}"]`);
  if (!instant) {
    void active.offsetWidth;
    active.classList.add('is-entering');
    clearTimeout(go._t);
    go._t = setTimeout(() => active.classList.remove('is-entering'), 1000);
  }

  if (els.backBtn) els.backBtn.classList.toggle('hidden', view === 'home');
  document.body.dataset.view = view;

  if (view === 'files') {
    setTimeout(() => els.fileQuery.focus(), 200);
  }
  if (view === 'perf') {
    drawSparklines(state.stats);
  }
}

/* ------------------------------------------------------------------ stats */

const SPARKS = { cpu: 'rgba(141,149,255,0.95)', gpu: 'rgba(99,216,255,0.95)', ram: 'rgba(176,140,255,0.95)' };

function spark(canvas, values, color) {
  if (!canvas || !values) return;
  const w = canvas.clientWidth || 46;
  const h = canvas.clientHeight || 20;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!values.length) return;

  // A flat series should still read as a line, not a wall of colour.
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = Math.max(12, hi - lo);
  const mid = (lo + hi) / 2;
  const top = Math.min(100, mid + span / 2);
  const bottom = Math.max(0, mid - span / 2);
  const norm = (v) => (top === bottom ? 0.5 : (v - bottom) / (top - bottom));

  const pad = 2.5;
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pt = (v, i) => [i * step, h - pad - norm(v) * (h - pad * 2)];

  ctx.beginPath();
  values.forEach((v, i) => {
    const [x, y] = pt(v, i);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.35;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 5;
  ctx.stroke();
  ctx.shadowBlur = 0;

  const [lx, ly] = pt(values[values.length - 1], values.length - 1);
  ctx.beginPath();
  ctx.arc(lx - 1, ly, 1.4, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawSparklines(stats) {
  if (!stats) return;
  spark($('canvas[data-spark="cpu"]'), stats.history?.cpu, SPARKS.cpu);
  spark($('canvas[data-spark="gpu"]'), stats.history?.gpu, SPARKS.gpu);
  spark($('canvas[data-spark="ram"]'), stats.history?.ram, SPARKS.ram);
}

function fmtBytes(b) {
  if (!b) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / Math.pow(1024, i)).toFixed(i > 2 ? 1 : 0)} ${u[i]}`;
}

function fmtUptime(sec) {
  if (!sec) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

function setBar(el, pct) {
  if (el) el.style.width = `${Math.max(0, Math.min(100, pct || 0))}%`;
}

function applyStats(s) {
  if (!s) return;
  state.stats = s;

  els.sCpu.textContent = s.cpu.load;
  els.sGpu.textContent = s.gpu.load ?? '—';
  els.sRam.textContent = s.mem.percent;
  els.sTemp.textContent = s.cpu.temp ?? '—';
  els.sUp.textContent = fmtUptime(s.uptime);

  els.railCpu.textContent = s.cpu.load;
  els.railTemp.textContent = s.cpu.temp ?? '—';

  const heat = s.cpu.temp ?? 0;
  els.railLed.classList.toggle('hot', heat >= 80);
  els.railLed.classList.toggle('warn', heat >= 65 && heat < 80);

  els.pCpu.textContent = s.cpu.load;
  els.pGpu.textContent = s.gpu.load ?? '—';
  els.pRam.textContent = s.mem.percent;
  els.pTemp.textContent = s.cpu.temp ?? '—';
  els.pDisk.textContent = Math.round(s.disk.percent || 0);
  els.pNet.textContent = (s.net.in / 1048576).toFixed(1);

  setBar(els.pCpuBar, s.cpu.load);
  setBar(els.pGpuBar, s.gpu.load ?? 0);
  setBar(els.pRamBar, s.mem.percent);
  setBar(els.pTempBar, ((s.cpu.temp ?? 0) / 100) * 100);
  setBar(els.pDiskBar, s.disk.percent);
  setBar(els.pNetBar, Math.min(100, (s.net.in / 1048576) * 4));

  els.pCpuSub.textContent = `${s.cpu.cores} threads · ${s.cpu.speed ? s.cpu.speed + ' GHz' : '—'}`;
  els.pGpuSub.textContent = s.gpu.vramTotal ? `${s.gpu.name}` : s.gpu.name || '—';
  els.pRamSub.textContent = `${fmtBytes(s.mem.used)} of ${fmtBytes(s.mem.total)}`;
  els.pTempSub.textContent = s.cpu.temp == null ? 'sensor unavailable' : 'cpu package';
  els.pDiskSub.textContent = s.disk.total ? `${fmtBytes(s.disk.used)} of ${fmtBytes(s.disk.total)}` : '—';
  els.pNetSub.textContent = `↓ ${(s.net.in / 1048576).toFixed(2)} · ↑ ${(s.net.out / 1048576).toFixed(2)} MB/s`;

  els.perfOs.textContent = `${s.os.distro} ${s.os.release}`.trim();
  els.perfUptime.textContent = `up ${fmtUptime(s.uptime)} · ${s.os.hostname}`;

  els.railUptime.textContent = fmtUptime(s.uptime).toUpperCase();

  drawSparklines(s);
}

function seedStats() {
  const cpu = [12, 18, 14, 26, 22, 31, 24, 19, 28, 34, 27, 21, 25, 30, 23, 16, 22, 29, 35, 30];
  const gpu = [4, 6, 3, 8, 12, 7, 5, 9, 14, 11, 6, 4, 8, 10, 7, 5, 9, 12, 8, 6];
  const ram = [48, 48, 49, 49, 50, 50, 51, 51, 52, 52, 52, 53, 53, 54, 54, 55, 55, 55, 56, 56];
  return {
    ts: Date.now(),
    uptime: 2 * 86400 + 4 * 3600 + 12 * 60,
    cpu: { load: 27, speed: 4.2, cores: 16, physical: 8, brand: 'AMD Ryzen', temp: 54 },
    gpu: { name: 'NVIDIA GeForce RTX 4070', load: 11, temp: 46, vramUsed: 2147483648, vramTotal: 12884901888 },
    mem: { used: 9.8e9, total: 17.2e9, percent: 56 },
    disk: { used: 402e9, total: 954e9, percent: 42 },
    net: { in: 1.2e6, out: 0.3e6 },
    battery: { percent: 82, charging: true, has: true },
    os: { distro: 'Windows 11 Pro', release: '26200', hostname: 'DESKTOP-DRIFT' },
    history: { cpu, gpu, ram, net: [] }
  };
}

function wireStats() {
  api.onStats((s) => {
    if (!s) return;
    applyStats(s);
  });
}

/* ------------------------------------------------------------------ settings UI */

function wireSettingsUi() {
  $$('.switch').forEach((sw) => {
    sw.addEventListener('click', () => {
      const key = sw.dataset.key;
      const next = !sw.classList.contains('is-on');
      setSwitch(key, next);
      save({ [key]: next });
      if (key === 'launchAtLogin') api.saveSettings({ launchAtLogin: next }).catch(() => {});
    });
  });

  $$('#motionSeg button').forEach((b) => {
    b.addEventListener('click', () => {
      $$('#motionSeg button').forEach((x) => x.classList.toggle('is-on', x === b));
      const motion = b.dataset.motion;
      save({ motion });
      document.documentElement.classList.toggle('calm', motion === 'reduced');
    });
  });
}

api.onSettings((s) => {
  state.settings = { ...state.settings, ...s };
  applySettings();
});

/* ------------------------------------------------------------------ files */

const EXT_CLASS = {
  png: 'img', jpg: 'img', jpeg: 'img', gif: 'img', webp: 'img', bmp: 'img', svg: 'img', ico: 'img',
  pdf: 'pdf', doc: 'doc', docx: 'doc', txt: 'doc', md: 'doc', rtf: 'doc', ppt: 'doc', pptx: 'doc',
  mp4: 'vid', mov: 'vid', mkv: 'vid', avi: 'vid', webm: 'vid',
  mp3: 'aud', wav: 'aud', flac: 'aud', m4a: 'aud'
};

function onSearchInput() {
  const q = els.fileQuery.value.trim();
  clearTimeout(state.search.timer);
  state.search.q = q;

  if (q.length < 2) {
    state.search.rows = [];
    state.search.sel = -1;
    els.searchStatus.textContent = '';
    renderResults([], '');
    return;
  }

  els.searchStatus.textContent = 'scanning';
  state.search.timer = setTimeout(async () => {
    const token = ++state.search.token;
    let rows = [];
    try {
      rows = await api.searchFiles(q);
    } catch {
      rows = [];
    }
    if (token !== state.search.token) return;
    state.search.rows = rows;
    state.search.sel = rows.length ? 0 : -1;
    els.searchStatus.textContent = rows.length ? `${rows.length} found` : 'none';
    renderResults(rows, q);
  }, 170);
}

function seedResults() {
  const rows = [
    { name: 'Q4-roadmap.pdf', path: 'C:\\Users\\Alex\\Documents\\Work\\Q4-roadmap.pdf', ext: 'pdf', size: 2411724 },
    { name: 'drift-moodboard.png', path: 'C:\\Users\\Alex\\Pictures\\drift-moodboard.png', ext: 'png', size: 8912896 },
    { name: 'Drift-Setup-1.0.0.exe', path: 'C:\\Users\\Alex\\Downloads\\Drift-Setup-1.0.0.exe', ext: 'exe', size: 103473152 },
    { name: 'design-notes.md', path: 'C:\\Users\\Alex\\Documents\\design-notes.md', ext: 'md', size: 4210 },
    { name: 'product-demo.mp4', path: 'C:\\Users\\Alex\\Videos\\product-demo.mp4', ext: 'mp4', size: 184549376 }
  ];
  state.search.q = 'd';
  state.search.rows = rows;
  state.search.sel = 1;
  els.fileQuery.value = 'd';
  els.searchStatus.textContent = `${rows.length} found`;
  renderResults(rows, 'd');
}

function renderResults(rows, q) {
  els.results.innerHTML = '';
  els.resultsEmpty.classList.toggle('hidden', rows.length > 0);

  rows.forEach((row, i) => {
    const ext = row.ext || '';
    const el = document.createElement('div');
    el.className = 'result' + (i === state.search.sel ? ' is-sel' : '');
    el.dataset.i = String(i);

    const ico = document.createElement('span');
    ico.className = `res-ico ${EXT_CLASS[ext] || ''}`;
    ico.textContent = ext ? ext.slice(0, 3) : '·';

    const body = document.createElement('span');
    body.className = 'res-body';
    const name = document.createElement('span');
    name.className = 'res-name';
    name.appendChild(highlight(row.name, q));
    const path = document.createElement('span');
    path.className = 'res-path';
    path.textContent = row.path.replace(/\\/g, ' / ');
    body.append(name, path);

    const size = document.createElement('span');
    size.className = 'res-size';
    size.textContent = row.size ? fmtBytes(row.size) : '';

    el.append(ico, body, size);
    el.addEventListener('click', () => {
      api.openFile(row.path);
      setPinned(false);
      closeIsland();
    });
    el.addEventListener('mouseenter', () => {
      state.search.sel = i;
      $$('.result').forEach((r) => r.classList.toggle('is-sel', Number(r.dataset.i) === i));
    });

    els.results.appendChild(el);
  });
}

function highlight(name, q) {
  const frag = document.createDocumentFragment();
  if (!q) {
    frag.append(name);
    return frag;
  }
  const i = name.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) {
    frag.append(name);
    return frag;
  }
  frag.append(name.slice(0, i));
  const mark = document.createElement('mark');
  mark.textContent = name.slice(i, i + q.length);
  frag.append(mark);
  frag.append(name.slice(i + q.length));
  return frag;
}

function moveSelection(dir) {
  if (!state.search.rows.length) return;
  state.search.sel = (state.search.sel + dir + state.search.rows.length) % state.search.rows.length;
  const nodes = $$('.result');
  nodes.forEach((n, i) => n.classList.toggle('is-sel', i === state.search.sel));
  const active = nodes[state.search.sel];
  if (active) active.scrollIntoView({ block: 'nearest' });
  els.searchStatus.textContent = `${state.search.sel + 1}/${state.search.rows.length}`;
}

function onSearchKey(e) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    moveSelection(1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    moveSelection(-1);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const row = state.search.rows[state.search.sel];
    if (row) {
      if (e.shiftKey) api.revealFile(row.path);
      else api.openFile(row.path);
      setPinned(false);
      closeIsland();
    }
  }
}

/* ------------------------------------------------------------------ focus timer */

function fmtClock(sec) {
  const total = Math.max(0, Math.ceil(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function setFocusPreset(minutes) {
  stopFocusTimer();
  state.focus.total = minutes * 60;
  state.focus.left = minutes * 60;
  state.focus.running = false;
  state.focus.done = false;
  $$('#presets button').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.min) === minutes));
  els.focusBtn.textContent = 'Start focus';
  els.focusBtn.classList.remove('is-running');
  els.focusState.textContent = 'ready';
  els.focusNote.textContent = `${minutes} minute session. Notifications when it ends.`;
  renderFocus();
}

function toggleFocus() {
  if (state.focus.done) {
    state.focus.left = state.focus.total;
    state.focus.done = false;
    startFocusTimer();
    return;
  }
  if (state.focus.running) {
    stopFocusTimer();
    state.focus.running = false;
    els.focusBtn.textContent = 'Resume';
    els.focusBtn.classList.remove('is-running');
    els.focusState.textContent = 'paused';
    return;
  }
  startFocusTimer();
}

function startFocusTimer() {
  state.focus.running = true;
  state.focus.endsAt = Date.now() + state.focus.left * 1000;
  els.focusBtn.textContent = 'Pause';
  els.focusBtn.classList.add('is-running');
  els.focusState.textContent = 'in focus';
  clearInterval(state.focus.timer);
  state.focus.timer = setInterval(() => {
    state.focus.left = Math.max(0, (state.focus.endsAt - Date.now()) / 1000);
    renderFocus();
    if (state.focus.left <= 0) finishFocus();
  }, 200);
  renderFocus();
}

function stopFocusTimer() {
  clearInterval(state.focus.timer);
  state.focus.timer = null;
  state.focus.running = false;
}

function finishFocus() {
  stopFocusTimer();
  state.focus.done = true;
  state.focus.left = 0;
  els.focusBtn.textContent = 'Start again';
  els.focusBtn.classList.remove('is-running');
  els.focusState.textContent = 'complete';
  els.focusNote.textContent = 'Session complete. Stretch, drink water.';
  renderFocus();
  api.notify('Drift', 'Focus session complete. Take a breath.');
  burst();
}

function renderFocus() {
  const f = state.focus;
  els.focusTime.textContent = fmtClock(f.left);
  const progress = f.total ? Math.min(1, Math.max(0, 1 - f.left / f.total)) : 0;
  els.ring.style.strokeDashoffset = String(RING_LEN * (1 - progress));
  els.ring.style.stroke = f.left <= 60 && f.running ? 'rgba(255,184,107,0.9)' : '';
}

/* ------------------------------------------------------------------ onboarding */

function startOnboarding() {
  state.onboarding = true;
  state.settings.onboarded = true; // prevent double-run
  openIsland({ announce: false, pin: true });
  setPinned(true);
  els.onboard.classList.add('show');
  els.greetHello.textContent = 'WELCOME';
  els.greetName.textContent = 'you';
  setTimeout(() => {
    api.focusWindow();
    els.nameInput.focus();
  }, 620);

  const submit = async () => {
    if (!els.onboard.classList.contains('show')) return;
    const name = (els.nameInput.value || '').trim().slice(0, 18) || 'friend';
    state.settings.name = name;
    state.settings.onboarded = true;
    els.onboard.classList.remove('show');
    els.greetHello.textContent = 'WELCOME';
    els.greetName.textContent = name;
    els.greetName.classList.remove('reveal');
    void els.greetName.offsetWidth;
    els.greetName.classList.add('reveal');
    els.onboard.classList.add('done');
    api.saveSettings({ name, onboarded: true });
    state.onboarding = false;
    setPinned(true);
    burst();
    els.nameField.value = name;
    setTimeout(() => {
      setPinned(false);
      if (!state.hovering) closeIsland();
    }, 2600);
    setTimeout(() => els.onboard.classList.remove('done'), 1300);
  };

  els.nameGo.addEventListener('click', submit);
  els.nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
  });
  setTimeout(() => els.nameInput.focus(), 900);
}

/* ------------------------------------------------------------------ burst */

function burst() {
  const canvas = els.burst;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cx = w / 2;
  const cy = 150;
  const colors = ['255,255,255', '141,149,255', '99,216,255', '190,196,255'];
  const parts = Array.from({ length: 44 }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const speed = 3 + Math.random() * 7;
    return {
      x: cx + (Math.random() - 0.5) * 40,
      y: cy + (Math.random() - 0.5) * 10,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      r: 0.8 + Math.random() * 2.1,
      life: 1,
      decay: 0.008 + Math.random() * 0.012,
      color: colors[(Math.random() * colors.length) | 0]
    };
  });

  const start = performance.now();
  function frame(t) {
    const dt = Math.min(32, t - start);
    ctx.clearRect(0, 0, w, h);
    let alive = false;
    for (const p of parts) {
      p.vy += 0.16;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay * (dt / 16);
      if (p.life > 0) {
        alive = true;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = `rgba(${p.color},1)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (alive && dt < 2000) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, w, h);
  }
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ expose for capture */

window.__drift = {
  open: () => openIsland(),
  close: () => closeIsland(),
  go,
  burst,
  seed: () => applyStats(seedStats())
};
