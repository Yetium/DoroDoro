# Firefox Add-ons (AMO) Listing Copy — DoroDoro v4.2

Use **`releases/DoroDoro-v4.2-firefox.zip`** when uploading to [addons.mozilla.org](https://addons.mozilla.org/developers/).

---

## Name
```text
DoroDoro
```

## Summary (max 250 characters)
```text
Your all-in-one productivity companion: Pomodoro timer, website shields with custom block screen, live tab counter & groups, subtle YouTube video lock, playback speed controller, and default video quality.
```

## Description
```text
DoroDoro brings essential focus and YouTube quality-of-life tools together in one lightweight, local-first extension.

Key Features:
• Pomodoro Timer — Background-powered focus sprints with short/long breaks, round progress indicators, desktop notifications, and a live toolbar countdown badge.
• Website Shields & Block Screen — Block distracting sites for a set duration (strict mode or early-stop by typing your unlock phrase). Customize the block screen with a heading, message, background color, redirect URL, auto-close tab, or your own image, GIF, or MP4 stored locally in IndexedDB. Disabling Shields also disables the Block Screen.
• Tab Count & Groups — Live toolbar badge showing total tabs (or current window tabs) plus a popup breakdown of total tabs, ungrouped tabs, and tab groups with color indicators. Click any group to expand and jump straight to it.
• YouTube Video Lock — Subtle monochrome black-and-white lock button on the YouTube player that prevents pausing, seeking, changing speed, Picture-in-Picture, right-click menus, and accidental navigation or reloads until you type your unlock phrase.
• Playback Speed Controller (0.1× – 16×) — Minimal monochrome speed pill with custom keybind recording (decrease, increase, reset), Shift + MouseScroll support, remembered speed across videos, optional support for all HTML5 videos, 4 display modes, and 6 placement positions.
• Default YouTube Video Quality — Automatically picks your preferred resolution (Auto, 4320p 8K, 2160p 4K, 1440p HD, 1080p HD, 720p, 480p, 360p, 240p, 144p) with smart fallback when unavailable.
• Unified Settings — Turn any feature ON or OFF individually and save changes across every tab with a single sticky bottom Save button (Ctrl+S / Cmd+S).

Privacy:
DoroDoro collects and transmits zero user data. Everything is stored locally in your browser (storage.local / storage.sync / IndexedDB). No analytics, no tracking, no external servers, and no remote code.
```

## Categories
- **Primary:** `Productivity`
- **Secondary:** `Appearance` or `Tabs` (optional)

## Links
- **Homepage / Support Site:** `https://github.com/Yetium/DoroDoro`

## Tags (optional, max 20)
`pomodoro`, `website blocker`, `youtube`, `playback speed`, `video quality`, `tab counter`, `tab groups`, `focus`, `productivity`

## Version Release Notes (v4.2)
```text
Initial Firefox release of DoroDoro v4.2:
• Pomodoro timer with background alarms, notifications, and live badge countdown
• Website shields with customizable block screen (image/GIF/MP4/redirect/close)
• Tab counter & colored tab group breakdown (Firefox 139+ for groups)
• Subtle monochrome YouTube video lock and playback speed controller (custom keybinds + Shift+Scroll)
• Default YouTube video quality selector with smart fallback
• Unified settings page with per-feature ON/OFF toggles and global Save bar
```

## License
- **License:** Choose the license that matches your repo (bundled fonts `Chakra Petch` and `JetBrains Mono` are under the **SIL Open Font License 1.1**, see `OFL.txt`).

## Source Code Submission Question
- Select **No** — all files are plain, readable, unminified JavaScript/HTML/CSS with no build step or bundler.

## Notes to Reviewers (recommended to paste)
```text
No build step or minification is used; all code is plain JS/HTML/CSS.

Permissions explanation:
• storage / unlimitedStorage: Stores user settings, active block timers, Pomodoro state, and optional user-uploaded block-screen media (stored locally in IndexedDB).
• declarativeNetRequest + <all_urls>: Required to redirect arbitrary user-entered blocked domains to the extension's local blocked.html page, and for the optional "Enable on all videos" playback speed toggle (disabled by default).
• alarms: Schedules shield expiration and Pomodoro transitions in the background.
• tabs / tabGroups: Enforces redirects on cached/SPA navigations, displays tab counts/groups in the popup, and lets users click a group to focus it. All chrome.tabGroups calls are feature-detected.
• notifications: Sends optional desktop notifications when a Pomodoro focus/break session ends.

Content scripts:
• page-bridge.js runs in world: "MAIN" on YouTube only, solely to invoke the YouTube player's getAvailableQualityLevels / setPlaybackQualityRange / setPlaybackQuality APIs when requested via window.postMessage from our isolated content script (validated by source tag).
• No external requests are made and no user data is collected or transmitted (data_collection_permissions.required = ["none"]).
```
