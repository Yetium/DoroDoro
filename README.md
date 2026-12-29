# DoroDoro

**DoroDoro** is a Chrome MV3 productivity companion with a crisp retro game-inspired UI.

## Features

- **Pomodoro Timer** — Background-driven focus sprints with short/long breaks, round indicators, desktop notifications, and live toolbar badge countdown.
- **Website Shields & Block Screen** — Timed website blocking (strict or early-stop by typing your unlock phrase), customizable block screen (image, GIF, MP4, colors, redirect, or auto-close tab), and preset durations. Disabling Shields also disables the Block Screen.
- **Tab Count & Groups** — Live toolbar tab count badge plus a popup breakdown of total tabs, current-window tabs, ungrouped tabs, and Chrome tab groups with color dots (click any group to jump to it).
- **YouTube Video Lock** — Lock a YouTube video while watching (blocks pause, seek, speed changes, PiP, right-click menu, and accidental navigation/reloads) with a live color-coded unlock phrase matcher.
- **Playback Speed Controller (`0.1× – 16×`)** — Custom keybind recorder for decrease/increase/reset keys, `Shift + MouseScroll`, remembered speed across videos, optional support for all HTML5 videos, 4 panel display modes, and 6-position placement.
- **Default Video Quality (YouTube)** — Automatically selects your preferred resolution (`Auto`, `4320p 8K`, `2160p 4K`, `1440p HD`, `1080p HD`, `720p`, `480p`, `360p`, `240p`, `144p`) with smart fallback.
- **Unified Settings & Module Toggles** — Enable/disable any feature individually and save changes across every tab with one sticky bottom **Save All Settings** button (`Ctrl+S` / `Cmd+S`).

## Install (Unpacked Extension)

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.

## Permissions

- `storage` / `unlimitedStorage` — Save preferences, active shields, Pomodoro state, and optional custom block-screen media (stored locally in IndexedDB).
- `declarativeNetRequest` + `<all_urls>` — Redirect user-entered blocked domains to the block screen.
- `alarms` — Schedule shield expiration and Pomodoro session transitions reliably in the background.
- `tabs` / `tabGroups` — Sweep newly blocked tabs, track tab counts/groups, and jump to groups.
- `notifications` — Optional desktop notifications when Pomodoro sessions finish.

## License

Bundled fonts (`Chakra Petch` and `JetBrains Mono`) are licensed under the SIL Open Font License 1.1.
