---
id: LUDIC-T06
title: "Proven Tools: Multiplayer, Steam and Shipping"
category: method
license: CC-BY-4.0
stages: [3, 5, 8, 9]
summary: What to use for online multiplayer (server-run, peer-to-peer and rollback), Steam features, and wrapping a browser game as a desktop app, per platform, with licenses checked.
---

# Proven Tools: Multiplayer, Steam and Shipping (`LUDIC-T06`)

Part of the Proven Tools catalog. The rules and the defaults tables live in the hub, [`LUDIC-M20`](../methods/proven-tools.md).

## Contents

- Multiplayer networking
- Rollback for fighting and action games
- Steam features
- Shipping a browser game as a desktop app
- Catalog entries `TOOL-083` to `TOOL-100`

## Multiplayer Networking

**Ask first: does it need to be online?** Online play multiplies the work: lag, cheating, disconnects, servers to pay for and players to match up. Local multiplayer (two controllers, one screen) or asynchronous play (ghosts, shared levels, leaderboards) often gives most of the fun for a fraction of the cost. Steam's Remote Play Together can put a local multiplayer game online with no network code (check Valve's current terms). Settle this with the creator before choosing a library (`VOC-057`).

If it must be online, the library carries messages and keeps objects in step; who is in charge of what (authority), and how the game hides lag, are design decisions (`VOC-058`). Online play usually costs money while it runs: a server, or a relay service for players behind home routers. Ludic has not checked any provider's free tier. Say so when suggesting it.

- **Browser:** `TOOL-083` Colyseus (an authoritative server you run, with rooms and state syncing). `TOOL-084` PeerJS for peer-to-peer between two or a few players; `TOOL-085` geckos.io for fast UDP-style messages to your own server.
- **Godot:** the built-in high-level multiplayer API (ENet, WebSocket and WebRTC). [Docs](https://docs.godotengine.org/en/stable/tutorials/networking/high_level_multiplayer.html). Add `TOOL-087` netfox for prediction, lag compensation and rollback.
- **Unity:** `TOOL-088` Netcode for GameObjects. `TOOL-089` Mirror and `TOOL-090` FishNet are the open-source alternatives.
- **Unreal:** built-in replication (not marked experimental in Epic's documentation when checked). [Docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/networking-and-multiplayer-in-unreal-engine).
- **Native:** `TOOL-091` GameNetworkingSockets (Valve's), `TOOL-092` ENet (simple, reliable UDP), or `TOOL-093` yojimbo (client-server games with built-in security).

**Spellbook:** `VOC-057` cooperative, competitive and asynchronous play, `VOC-058` netcode, `VOC-059` fixed timestep.

## Rollback for Fighting and Action Games

Rollback sends only inputs, predicts the other player, and rewinds and replays when it guessed wrong. It needs a game that steps the same way from the same inputs on every machine: cross-platform determinism (see the hub's determinism check). Build that first and test it with Ludic's replays, before any network code.

- **Native:** `TOOL-094` GGPO, the reference rollback library.
- **Godot:** `TOOL-087` netfox includes rollback.
- **Browser:** `TOOL-086` netplayjs exists but is quiet. This is a gap: Ludic knows of no maintained browser rollback library.
- **Unity:** no maintained free rollback library turned up in a quick search. FishNet's client-side prediction (`TOOL-090`) covers movement, not full rollback.
- **Unreal:** no free default checked by Ludic. Unreal's experimental Mover plugin (`LUDIC-T01`) is built with rollback in mind.

## Steam Features

Achievements, leaderboards, cloud saves and Steam friends come from Valve's Steamworks SDK. Ludic has not checked the SDK's terms or Steam's current fees; read them on Valve's partner site. The SDK is closed source; the bindings below are open source and free.

- **Godot:** `TOOL-095` GodotSteam.
- **Unity:** `TOOL-096` Steamworks.NET, or `TOOL-097` Facepunch.Steamworks.
- **Unreal:** the built-in Steam online subsystem.
- **Native:** the Steamworks SDK directly. [Docs](https://partner.steamgames.com/doc/sdk).
- **Browser game wrapped in Electron:** `TOOL-100` steamworks.js, which is quiet.

## Shipping a Browser Game as a Desktop App

A browser game can be sold on Steam or itch.io as a download by wrapping it in a desktop shell.

- **Default:** `TOOL-098` Electron, the proven route; large downloads (it bundles a browser).
- **Smaller downloads:** `TOOL-099` Tauri, which uses the system's own web view. Graphics and audio behave slightly differently on each operating system, so test on all of them.
- Steam features in an Electron build need a native bridge: `TOOL-100` steamworks.js. Ludic found none for Tauri.

## Catalog

### TOOL-083: Colyseus
- **Use it for:** browser multiplayer with an authoritative Node.js server: rooms, matchmaking and automatic state syncing to clients. The browser default.
- **License:** MIT.
- **Alive:** release 0.18, August 2026, with commits in December 2026. Version 0.x: upgrades can change the API.
- **Watch out:** you run and pay for the server. Colyseus also offers paid hosting; Ludic did not check its prices.
- **Checked:** 2026-12-18, [repository](https://github.com/colyseus/colyseus).

### TOOL-084: PeerJS
- **Use it for:** peer-to-peer connections (WebRTC) between browsers, for two or a few players without a game server.
- **License:** MIT.
- **Alive:** release v1.5.5, June 2025, with commits in February 2026.
- **Watch out:** players still need a signalling server to find each other, and some home networks need a relay (TURN) server, which costs money to run.
- **Checked:** 2026-12-18, [repository](https://github.com/peers/peerjs).

### TOOL-085: geckos.io
- **Use it for:** fast, unordered messages (like UDP) between browsers and your Node.js server, for action games where late messages are useless.
- **License:** BSD-3-Clause.
- **Alive:** npm 3.1.0, 2026-03-27.
- **Checked:** 2026-12-18, [repository](https://github.com/geckosio/geckos.io).

### TOOL-086: netplayjs — quiet
- **Use it for:** studying rollback and lockstep networking for browser games.
- **License:** ISC.
- **Alive:** last npm release 0.4.1 in April 2023; last commit October 2024. Treat as a reference rather than a dependency.
- **Checked:** 2026-12-18, [repository](https://github.com/rameshvarun/netplayjs).

### TOOL-087: netfox (Godot)
- **Use it for:** responsive online play in Godot: client-side prediction, lag compensation, rollback and time sync, on top of Godot's own multiplayer.
- **License:** MIT.
- **Alive:** release v1.49.12, 2026-11-23.
- **Checked:** 2026-12-18, [repository](https://github.com/foxssake/netfox).

### TOOL-088: Netcode for GameObjects (Unity)
- **Use it for:** online multiplayer in Unity, from Unity. The Unity default for small co-op and competitive games.
- **License:** Unity Companion License (usable in Unity games; see the hub). Unity's relay and lobby services are separate and may cost money; Ludic did not check their prices.
- **Alive:** version 3.3.1, 2026-12-18.
- **Checked:** 2026-12-18, [docs](https://docs.unity3d.com/Packages/com.unity.netcode.gameobjects@3.3/manual/index.html), [repository](https://github.com/Unity-Technologies/com.unity.netcode.gameobjects).

### TOOL-089: Mirror (Unity) — open-source alternative
- **Use it for:** online multiplayer in Unity, server-authoritative, with many swappable transports. Long-standing and widely used.
- **License:** MIT.
- **Alive:** release v96.11.6, 2026-11-18.
- **Checked:** 2026-12-18, [repository](https://github.com/MirrorNetworking/Mirror).

### TOOL-090: FishNet (Unity) — open-source alternative
- **Use it for:** online multiplayer in Unity, with client-side prediction built in.
- **License:** Apache-2.0 for the free version in the repository. FishNet Pro is a separate paid product under its own license.
- **Alive:** release 4.7.5, 2026-12-08.
- **Checked:** 2026-12-18, [repository](https://github.com/FirstGearGames/FishNet).

### TOOL-091: GameNetworkingSockets
- **Use it for:** reliable and unreliable messages over UDP in native games, with encryption. Valve's open-source version of Steam's networking.
- **License:** BSD-3-Clause.
- **Alive:** release v1.6.1, 2026-10-03.
- **Checked:** 2026-12-18, [repository](https://github.com/ValveSoftware/GameNetworkingSockets).

### TOOL-092: ENet
- **Use it for:** simple, reliable UDP networking in native games. Small and long-proven; Godot's own multiplayer uses it.
- **License:** MIT.
- **Alive:** latest tag v1.3.18; commits in June 2026. Mature.
- **Checked:** 2026-12-18, [repository](https://github.com/lsalzman/enet).

### TOOL-093: yojimbo
- **Use it for:** client-server networking for native action games, with secure connection tokens and reliable messages.
- **License:** BSD-3-Clause.
- **Alive:** release v1.16.1, 2026-11-20.
- **Checked:** 2026-12-18, [repository](https://github.com/mas-bandwidth/yojimbo).

### TOOL-094: GGPO
- **Use it for:** rollback networking in native games (fighting games especially). The reference implementation.
- **License:** MIT.
- **Alive:** no tagged releases; last commit June 2024. Finished and quiet. Its README says it builds only on Windows so far; other platforms need porting work.
- **Checked:** 2026-12-18, [repository](https://github.com/pond3r/ggpo).

### TOOL-095: GodotSteam
- **Use it for:** Steam achievements, leaderboards, cloud saves, lobbies and Steam networking in Godot.
- **License:** MIT.
- **Alive:** moved from GitHub to Codeberg; the GitHub repository is archived. Codeberg had commits on 2026-11-10.
- **Checked:** 2026-12-18, [Codeberg repository](https://codeberg.org/godotsteam/godotsteam), [license](https://codeberg.org/godotsteam/godotsteam/src/branch/godot4/license.md).

### TOOL-096: Steamworks.NET (Unity)
- **Use it for:** the full Steamworks API from C# in Unity, close to Valve's own interface. The Unity Steam default.
- **License:** MIT.
- **Alive:** release 2025.165.0, 2026-10-29.
- **Checked:** 2026-12-18, [repository](https://github.com/rlabrecque/Steamworks.NET).

### TOOL-097: Facepunch.Steamworks — alternative
- **Use it for:** Steam features from C# with a friendlier interface than Steamworks.NET.
- **License:** MIT.
- **Alive:** release 2.5.2, April 2026, with commits in December 2026.
- **Checked:** 2026-12-18, [repository](https://github.com/Facepunch/Facepunch.Steamworks).

### TOOL-098: Electron
- **Use it for:** packaging a browser game as a Windows, macOS and Linux app for Steam or itch.io.
- **License:** MIT.
- **Alive:** release v45.8.2, 2026-12-18.
- **Checked:** 2026-12-18, [repository](https://github.com/electron/electron).

### TOOL-099: Tauri
- **Use it for:** packaging a browser game as a small desktop app that uses the operating system's web view.
- **License:** MIT and Apache-2.0 (the README says "MIT or MIT/Apache 2.0 where applicable"). Both are allowed. The Tauri logo is CC-BY-NC-ND, so don't use it in your game's branding.
- **Alive:** commits on 2026-12-18; frequent releases.
- **Checked:** 2026-12-18, [repository](https://github.com/tauri-apps/tauri).

### TOOL-100: steamworks.js — quiet
- **Use it for:** Steam achievements, cloud saves and other Steamworks features in a browser game wrapped with Electron (`TOOL-098`).
- **License:** MIT. The Steamworks SDK it wraps is Valve's, under Valve's terms.
- **Alive:** last npm release 0.4.0 in August 2024; last commit April 2026. Test it on your Electron version before relying on it.
- **Checked:** 2026-12-18, [repository](https://github.com/ceifa/steamworks.js).
