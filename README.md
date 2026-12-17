# Lotus Hub

<img src="app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="120" alt="Lotus Hub icon">

[English](README.md) · [العربية](README.ar.md) · [中文](README.zh-CN.md)

## What is Lotus Hub?

Lotus Hub is a native Android app that works as a remote for SillyTavern —
it opens your local servers in full screen, as if they were standalone apps:
SillyTavern and its forks, and any other local server.

## How does it work?

1. **Add a server:** name + address + optional username and password, then **Save**.
   Saving works even if the server is offline, and it never opens the server.
2. **Tap a card once to enter** the server.
3. **Long-press a card** for options: Edit, Delete, Cancel.
4. **Connect** probes reachability only (never opens, never saves) and shows
   the result with the HTTP code. **Enter** opens the server without saving.
5. If the server asks for a specific profile from SillyTavern, enter it
   directly; if not, you can switch from inside the server itself with
   simple steps.
6. **The hint:** a small line above the first card row teaches both gestures.
   It disappears forever after one long-press and one enter together,
   and returns only if app data is wiped.
7. Image and file upload works from inside the server (system chooser).
8. Select menus inside the server work through a built-in bridge that reads
   the real options from the live page.

## Build steps

CI builds the release APK on every push to `main` (see
`.github/workflows/build.yml`). A local build needs the Android SDK + Gradle:

```
gradle :app:assembleRelease
```

The signing key is private and is never inside this repository.

## Private stays private

Anything private of yours (keys, passwords, personal data) stays with you
in Drive, and is never placed in this public repository.

## Fork and modify

This repository is open: fork it and modify it as you like.

## Found a bug?

If you find any error while using the app, leave the error here
(open an Issue) so it can be fixed.

## Notes

- Status: v0.5.7 — keyboard white-strip fix on top of v0.5.6: window insets are forwarded to Gecko unconsumed (consuming them told Gecko the keyboard height was 0, so it panned the visual viewport and cut the page top), the manual view shrink is gone (adjustResize + Gecko interactive-widget=resizes-content, now forced by both scripts, shrink the layout viewport so the composer sits on the keyboard), Gecko cover/clear color and system bars are black so no unpainted surface can show white, and extension ids are bumped (bridge3/zoom3) so the forced scripts land after update. Popups work as an overlay on any site: tapped window.open/target=_blank (e.g. Neconyan Character Library) opens in a layer with a DONE bar over the current page, the opener stays alive underneath, and DONE/system Back/window.close returns to it exactly as left, while cross-origin auto popups stay blocked. Select/choice lists work everywhere: stale bundled bridge copies from older extension ids (which raced the live script and swallowed taps, so the provider select showed nothing) are uninstalled on startup, the attach flag is versioned, and one dark searchable dialog serves single, long, optgroup and multiple selects from both the DOM bridge and Gecko native prompts. Same package and signing key, higher versionCode: installs as an update over 0.5.6, saved servers and sessions kept. v0.5.6 was: clean-host auth (no credentials in URL, Keystore-encrypted passwords), forced dark window, full-bleed viewport zoom at 70–170%, explicit Desktop On/Off toggle, transparent auto-dimming zoom button with Back/Reload/Home.
- arm64-v8a only: GeckoView ships large native libraries per architecture.
- Clean-room code: the architecture is informed by Tavernium's own public
  description; no Tavernium code is copied here.
- Package: `com.aqil.lotusshell`.
- License: GPL-3.0 — see LICENSE.
- Copyright © 2026 Aqil Hani.
