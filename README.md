# Drift

A dynamic island for Windows 11. A 186 × 40 pill sits at the top of the screen
showing the time. Hover, and it springs open into a 720 × 296 panel with files,
live hardware sensors, a focus timer and settings. Move away and it folds back.

**[Website](https://drift-c5b.pages.dev)** · **[Download for Windows 11](https://github.com/fazerondo1-stack/drift/releases/latest)**

![Drift performance panel](site/assets/shot-perf.png)

## What is in it

| Area | Details |
| --- | --- |
| Clock | 24-hour or 12-hour with a small meridiem label, full date on hover |
| Files | Depth-3 name search over Desktop, Documents, Downloads, Pictures, Videos, Music and OneDrive. Arrow keys, Enter to open, Shift + Enter to reveal in Explorer |
| Performance | CPU load, clock speed and temperature, GPU load, VRAM and name, memory, disk, network throughput, uptime, 24-sample sparklines |
| Focus | 25 / 45 / 5 minute ring, pause and resume, one Windows notification at the end |
| Settings | Show over fullscreen apps, launch at login, motion level, name, quit |
| First run | Asks your name once, says welcome, keeps it out of the way afterwards |
| Tray | Open panel, toggle over-fullscreen, start with Windows, quit |
| Shortcut | `Ctrl + Alt + D` opens the panel and pins it |

## Motion

The animation is the product, so it follows a few rules:

- **Spring, not linear.** Width, height and radius animate on different curves
  so the pill overshoots slightly and settles, instead of sliding between two
  rectangles.
- **Motion blur on state changes.** Views arrive from `blur(5px)` + `scale(0.988)`
  and sharpen over ~300 ms. The idle clock blurs out before the panel exists.
- **Staggered entry.** Tiles, stat strip and clock land 45–90 ms apart.
- **Pointer spotlight.** A radial highlight follows the cursor inside the island
  and inside each tile, driven by `requestAnimationFrame`.
- **Click-through by default.** The window is transparent and ignores mouse
  events until the renderer reports hover, using forwarded events plus a
  cursor watchdog for the moments Windows drops a forwarded move.
- **Reduced motion.** Settings → Motion → Calm removes blur, scale and spring
  overshoot while keeping the layout instant and usable.

## Development

```bash
npm install
npm start
```

Screenshot any state into a PNG without touching the display:

```bash
npx electron . --capture=%TEMP%\drift-home.png --view=home
npx electron . --capture=%TEMP%\drift-perf.png --view=perf
```

Views: `home`, `files`, `perf`, `focus`, `settings`, `onboard`, `idle`.
Add `--at=400` to capture mid-animation, `--debug` for renderer geometry.

Behaviour checks:

```bash
npx electron . --test=hover     # simulated hover open + collapse
npx electron . --test=onboard   # types a name, verifies the welcome state
```

## Build

```bash
npm run icon   # regenerates icon.ico, tray.png and site assets from assets/logo.svg
npm run dist   # NSIS installer -> release/Drift-Setup-1.0.0.exe
```

The installer is per-user, creates desktop and Start menu shortcuts, and is
unsigned until a code-signing certificate is configured.

## Landing page

`site/` is a static page with an animated island demo, real screenshots and the
installer link. `scripts/site-shots.mjs` composes the app captures onto a desktop
scene for the figures.

```bash
node scripts/site-shots.mjs
npx wrangler pages deploy site --project-name drift --branch main
```

The installer is 98.7 MB, above Cloudflare Pages' 25 MiB per-file limit, so it is
published as a GitHub release asset and the page links straight to it. No
bandwidth fees, no card, 2 GB per file.

## Structure

```
src/main/main.js        window, tray, shortcuts, IPC, fullscreen policy
src/main/store.js       settings JSON in %APPDATA%/drift
src/main/sysinfo.js     systeminformation + nvidia-smi + thermal zones
src/main/files.js       PowerShell file search
src/main/fullscreen.js  Win32 foreground watcher
src/renderer/           index.html, styles.css, app.js
scripts/               render-logo.mjs, site-shots.mjs
site/                  landing page, screenshots, 404
```

## Privacy

Drift has no network code. File search queries your own folders locally and
returns names, paths and sizes. Settings live in one JSON file under
`%APPDATA%\drift\drift.json`. Nothing is uploaded, and there is no account.

## Known limits

- Exclusive-fullscreen games can still cover a topmost window; borderless
  fullscreen works. The over-fullscreen switch hides the island instead.
- CPU temperature comes from NVML or the ACPI thermal zone. Some desktop boards
  do not expose it, in which case the field shows `—`.
- The installer is unsigned, so SmartScreen warns on first run.
