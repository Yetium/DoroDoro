# DoroDoro

**DoroDoro** is a cross-browser MV3 productivity companion for **Chrome** and **Firefox**.

## Folder Structure

- [`chrome/`](chrome/) — Google Chrome / Chromium (Edge, Brave, Arc) build (MV3 service worker)
- [`firefox/`](firefox/) — Mozilla Firefox build (MV3 event page, Gecko 128+)

## Features

- **Pomodoro Timer** — Background-driven focus sprints with short/long breaks, round indicators, desktop notifications, and live toolbar badge countdown.
- **Website Shields & Block Screen** — Timed website blocking (strict or early-stop by typing your unlock phrase), customizable block screen (image, GIF, MP4, colors, redirect, or auto-close tab), and preset durations. Disabling Shields also disables the Block Screen.
- **Tab Count & Groups** — Live toolbar tab count badge plus a popup breakdown of total tabs, current-window tabs, ungrouped tabs, and tab groups with color dots (click any group to jump to it). Tab groups require Firefox 139+ on Firefox; older versions gracefully show `0`.
- **YouTube Video Lock** — Subtle monochrome black & white lock button and unlock modal (blocks pause, seek, speed changes, PiP, right-click menu, and accidental navigation/reloads) with live character-by-character unlock matching.
- **Playback Speed Controller (`0.1× – 16×`)** — Minimal monochrome speed pill, custom keybind recorder for decrease/increase/reset keys, `Shift + MouseScroll`, remembered speed across videos, optional support for all HTML5 videos, 4 panel display modes, and 6-position placement. No distracting center popup.
- **Default Video Quality (YouTube)** — Automatically selects your preferred resolution (`Auto`, `4320p 8K`, `2160p 4K`, `1440p HD`, `1080p HD`, `720p`, `480p`, `360p`, `240p`, `144p`) with smart fallback.
- **Unified Settings & Module Toggles** — Enable/disable any feature individually and save changes across every tab with one sticky bottom **Save All Settings** button (`Ctrl+S` / `Cmd+S`).

## Install

### Chrome / Edge / Brave
1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the **`chrome/`** folder.

### Firefox (128+)
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select **`firefox/manifest.json`**.

## Permissions

- `storage` / `unlimitedStorage` — Save preferences, active shields, Pomodoro state, and optional custom block-screen media (stored locally in IndexedDB).
- `declarativeNetRequest` + `<all_urls>` — Redirect user-entered blocked domains to the block screen.
- `alarms` — Schedule shield expiration and Pomodoro session transitions reliably in the background.
- `tabs` / `tabGroups` — Sweep newly blocked tabs, track tab counts/groups, and jump to groups.
- `notifications` — Optional desktop notifications when Pomodoro sessions finish.

## License

Bundled fonts (`Chakra Petch` and `JetBrains Mono`) are licensed under the SIL Open Font License 1.1.
