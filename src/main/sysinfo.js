const { execFile } = require('child_process');
const si = require('systeminformation');

const HISTORY = 48;

const state = {
  timer: null,
  slowTimer: null,
  listeners: new Set(),
  history: { cpu: [], gpu: [], ram: [], net: [] },
  statics: null,
  nvidia: false,
  nvidiaName: '',
  gpuLoad: null,
  gpuTemp: null,
  disk: { used: 0, total: 0, percent: 0 },
  temp: null,
  tempAt: 0,
  tempFailures: 0,
  battery: null,
  batteryAt: 0
};

function run(cmd, args, timeout = 4000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, windowsHide: true }, (err, stdout) => {
      resolve(err ? '' : String(stdout));
    });
  });
}

async function probeStatics() {
  if (state.statics) return state.statics;
  const [cpu, os, mem, graphics, fs] = await Promise.all([
    si.cpu().catch(() => ({})),
    si.osInfo().catch(() => ({})),
    si.mem().catch(() => ({})),
    si.graphics().catch(() => ({ controllers: [] })),
    si.fsSize().catch(() => [])
  ]);

  const gpu = (graphics.controllers || [])[0] || {};
  state.nvidia = (graphics.controllers || []).some((c) =>
    /nvidia/i.test(`${c.vendor || ''} ${c.model || ''}`)
  );

  if (state.nvidia) {
    const smi = await run('nvidia-smi', ['-L']);
    if (smi) {
      const line = smi.split('\n')[0] || 'NVIDIA GPU';
      state.nvidiaName = line.replace(/^GPU \d+:\s*/, '').replace(/\s*\(UUID.*$/, '').trim();
      state.nvidia = true;
    } else {
      state.nvidia = false;
    }
  }

  const disk = (fs || [])
    .filter((d) => d.size > 0)
    .sort((a, b) => b.size - a.size)[0] || {};

  state.disk = {
    used: disk.used || 0,
    total: disk.size || 0,
    percent: disk.size ? (disk.used / disk.size) * 100 : 0
  };

  state.statics = {
    cpu: {
      brand: cpu.brand || 'CPU',
      manufacturer: cpu.manufacturer || '',
      cores: cpu.cores || 0,
      physical: cpu.physicalCores || cpu.cores || 0,
      speed: cpu.speed || 0
    },
    os: {
      platform: os.platform || 'win32',
      distro: os.distro || 'Windows',
      release: os.release || '',
      hostname: os.hostname || 'this PC'
    },
    gpu: {
      name: (state.nvidia && state.nvidiaName) || gpu.model || gpu.vendor || 'GPU',
      vram: gpu.vram || 0,
      vendor: gpu.vendor || ''
    },
    memTotal: mem.total || 0
  };

  return state.statics;
}

function push(list, value) {
  list.push(Number.isFinite(value) ? Math.round(value) : 0);
  if (list.length > HISTORY) list.shift();
}

async function readNvidia() {
  const out = await run(
    'nvidia-smi',
    [
      '--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total',
      '--format=csv,noheader,nounits'
    ],
    3000
  );
  const line = out.split('\n').find((l) => l.trim());
  if (!line) return null;
  const [load, temp, used, total] = line.split(',').map((v) => parseFloat(v.trim()));
  return { load, temp, used, total };
}

async function readTemp() {
  const now = Date.now();
  if (now - state.tempAt < 6000) return state.temp;
  state.tempAt = now;
  if (state.tempFailures > 2) return state.temp;
  try {
    const t = await si.cpuTemperature();
    if (t && Number.isFinite(t.main) && t.main > 0) {
      state.temp = t.main;
      state.tempFailures = 0;
      return state.temp;
    }
  } catch {}

  const out = await run(
    'powershell',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'try { (Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | Measure-Object -Property CurrentTemperature -Average).Average } catch { }'
    ],
    5000
  );
  const tenths = parseFloat(String(out).trim());
  if (Number.isFinite(tenths) && tenths > 1000) {
    state.temp = Math.round((tenths / 10 - 273.15) * 10) / 10;
    state.tempFailures = 0;
  } else {
    state.tempFailures += 1;
  }
  return state.temp;
}

async function sample() {
  if (!state.listeners.size) return;
  const statics = await probeStatics();

  const [load, mem, net, graphics, battery] = await Promise.all([
    si.currentLoad().catch(() => null),
    si.mem().catch(() => null),
    si.networkStats().catch(() => []),
    si.graphics().catch(() => null),
    Date.now() - state.batteryAt > 12000 ? si.battery().catch(() => null) : Promise.resolve(null)
  ]);

  if (battery) {
    state.battery = {
      percent: battery.percent || 0,
      charging: !!battery.isCharging,
      has: !!battery.hasBattery
    };
    state.batteryAt = Date.now();
  }

  let gpuLoad = graphics?.controllers?.[0]?.utilizationGpu;
  let gpuTemp = graphics?.controllers?.[0]?.temperatureGpu;
  let vramUsed = 0;
  let vramTotal = statics.gpu.vram || 0;

  if (state.nvidia) {
    const nv = await readNvidia();
    if (nv) {
      if (Number.isFinite(nv.load)) gpuLoad = nv.load;
      if (Number.isFinite(nv.temp)) gpuTemp = nv.temp;
      if (Number.isFinite(nv.used)) vramUsed = nv.used;
      if (Number.isFinite(nv.total) && nv.total > 0) vramTotal = nv.total;
    }
  }

  const temp = await readTemp();

  const cpuLoad = load ? Math.round(load.currentLoad) : 0;
  const memPercent = mem ? (mem.active / mem.total) * 100 : 0;
  const netIn = net?.[0]?.rx_sec || 0;
  const netOut = net?.[0]?.tx_sec || 0;

  push(state.history.cpu, cpuLoad);
  push(state.history.gpu, gpuLoad);
  push(state.history.ram, memPercent);
  push(state.history.net, (netIn / 1048576) * 10);

  const payload = {
    ts: Date.now(),
    uptime: require('os').uptime(),
    cpu: {
      ...statics.cpu,
      load: cpuLoad,
      speed: load?.cpus?.[0]?.speed || statics.cpu.speed,
      temp: Number.isFinite(temp) ? Math.round(temp) : null
    },
    gpu: {
      ...statics.gpu,
      load: Number.isFinite(gpuLoad) ? Math.round(gpuLoad) : null,
      temp: Number.isFinite(gpuTemp) ? Math.round(gpuTemp) : null,
      vramUsed,
      vramTotal: vramTotal || 0
    },
    mem: {
      used: mem?.active || 0,
      total: mem?.total || statics.memTotal,
      percent: Math.round(memPercent)
    },
    disk: state.disk,
    net: { in: netIn, out: netOut },
    battery: state.battery,
    os: statics.os,
    history: {
      cpu: [...state.history.cpu],
      gpu: [...state.history.gpu],
      ram: [...state.history.ram],
      net: [...state.history.net]
    }
  };

  for (const fn of state.listeners) {
    try {
      fn(payload);
    } catch {}
  }
}

function start(listener) {
  if (listener) state.listeners.add(listener);
  if (state.timer) return;
  probeStatics().catch(() => {});
  sample().catch(() => {});
  state.timer = setInterval(() => sample().catch(() => {}), 1500);
}

function stop(listener) {
  if (listener) state.listeners.delete(listener);
  if (!state.listeners.size && state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
}

module.exports = { start, stop, sample };
