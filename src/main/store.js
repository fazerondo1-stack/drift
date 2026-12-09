const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  name: '',
  onboarded: false,
  overFullscreen: true,
  launchAtLogin: false,
  motion: 'full',
  clock24: true,
  accent: 'iris',
  pinned: false,
  hidden: false
};

let file = null;
let cache = null;

function filePath() {
  if (!file) file = path.join(app.getPath('userData'), 'drift.json');
  return file;
}

function read() {
  if (cache) return cache;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath(), 'utf8'));
    cache = { ...DEFAULTS, ...raw };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache;
}

function write() {
  try {
    fs.mkdirSync(path.dirname(filePath()), { recursive: true });
    fs.writeFileSync(filePath(), JSON.stringify(cache, null, 2), 'utf8');
  } catch (err) {
    console.error('[drift] settings write failed', err);
  }
  return cache;
}

function get() {
  return read();
}

function set(patch) {
  cache = { ...read(), ...patch };
  write();
  return cache;
}

module.exports = { get, set, DEFAULTS };
