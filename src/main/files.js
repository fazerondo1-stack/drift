const { execFile, spawn } = require('child_process');
const path = require('path');
const os = require('os');

const cache = new Map();
const MAX_CACHE = 40;

const POWERSHELL = 'powershell';
const BASE_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];

function cleanQuery(q) {
  return String(q || '')
    .slice(0, 60)
    .replace(/[`'"$;|&<>{}[\]\\]/g, ' ')
    .trim();
}

function run(args, timeout) {
  return new Promise((resolve) => {
    execFile(
      POWERSHELL,
      [...BASE_ARGS, args],
      { timeout, windowsHide: true, maxBuffer: 1024 * 1024 * 4 },
      (err, stdout) => resolve(err ? '' : String(stdout))
    );
  });
}

function search(query) {
  const q = cleanQuery(query);
  if (q.length < 2) return Promise.resolve([]);
  if (cache.has(q)) return Promise.resolve(cache.get(q));

  const safe = q.replace(/'/g, "''");
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$q = '${safe}'
$roots = @(
  (Join-Path $env:USERPROFILE 'Desktop'),
  (Join-Path $env:USERPROFILE 'Documents'),
  (Join-Path $env:USERPROFILE 'Downloads'),
  (Join-Path $env:USERPROFILE 'Pictures'),
  (Join-Path $env:USERPROFILE 'Videos'),
  (Join-Path $env:USERPROFILE 'Music'),
  (Join-Path $env:OneDrive '')
)
$hits = New-Object System.Collections.ArrayList
foreach ($r in $roots) {
  if ($r -and (Test-Path -LiteralPath $r)) {
    Get-ChildItem -LiteralPath $r -Recurse -Depth 3 -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -like "*$q*" } |
      Select-Object -First 8 |
      ForEach-Object { [void]$hits.Add([pscustomobject]@{ n = $_.Name; p = $_.FullName; e = $_.Extension; l = $_.Length; d = $_.LastWriteTimeUtc.ToString('o') }) }
  }
}
ConvertTo-Json -InputObject @($hits | Select-Object -First 18) -Compress -Depth 3
`;

  return run(script, 9000).then((out) => {
    let rows = [];
    try {
      const parsed = JSON.parse(out || '[]');
      rows = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      rows = [];
    }

    const lower = q.toLowerCase();
    const results = rows
      .filter((r) => r && r.p)
      .map((r) => ({
        name: r.n,
        path: r.p,
        ext: (r.e || '').replace('.', '').toLowerCase(),
        size: r.l || 0,
        modified: r.d,
        score:
          (path.basename(r.n, r.e).toLowerCase().startsWith(lower) ? 0 : 1) * 100 +
          Math.min(99, r.n.length)
      }))
      .sort((a, b) => a.score - b.score)
      .slice(0, 12)
      .map(({ score, ...r }) => r);

    if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(q, results);
    return results;
  });
}

function openPath(target) {
  const p = path.resolve(String(target));
  if (!p || !os.platform()) return { ok: false };
  return { ok: true, path: p };
}

function openExplorer() {
  spawn('explorer.exe', ['shell:MyComputerFolder'], { detached: true, stdio: 'ignore' }).unref();
}

function openDownloads() {
  spawn('explorer.exe', [path.join(os.homedir(), 'Downloads')], { detached: true, stdio: 'ignore' }).unref();
}

module.exports = { search, openPath, openExplorer, openDownloads };
