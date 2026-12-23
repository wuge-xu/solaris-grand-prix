# solaris-grand-prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/wuge-xu/solaris-grand-prix/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/wuge-xu/solaris-grand-prix/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Solaris Grand Prix** is an original, completely offline 3D-perspective arcade kart racer built in zero-dependency vanilla HTML5 Canvas, JavaScript, and Web Audio for make.fun's [Make the best kart racer game](https://make.fun/bounty/best-kart-racer-game-20261222-1600) bounty.

## Highlights

- **3 Original Circuits**: *Aurelia Coast* (sunlit Mediterranean cliffs), *Cinder Mesa* (golden-hour sandstone canyon), and *Azure Viaduct* (twilight neon marina), each with elevation changes, banked curves, boost pads, and a real branching **shortcut**.
- **6 Distinct Original Racers**: *Vega*, *Kaito*, *Sola*, *Mirei*, *Orin*, and *Taro*, each with unique color liveries, stats, and competitive AI racing lines.
- **Tactile Arcade Driving**: Grid launch boost (`PERFECT START!`), 3-tier intentional drift mini-turbos with color-coded sparks, kart-to-kart collisions, wall-slide recovery, and exact single 360° spin-out hits.
- **Readable Comeback Items**: *Solar Surge*, *Gyro Disc*, *Seeker Bolt* (with lock-on warning reticle), *Gel Mine*, *Aegis Pulse*, and *Comet Rush*, weighted by race position.
- **100% Offline & Zero External Assets**: Works by double-clicking `game/index.html` directly (`file://`) or via any static HTTP server, with procedural Web Audio sound & music.

## Controls

- **Drive**: `W / S` or `↑ / ↓`
- **Steer**: `A / D` or `← / →` (or toggle **Mouse Steering** with `C` / HUD button)
- **Drift & Mini-Turbo**: Hold `Shift`, `Space`, or `Right-Click` while cornering; release to boost
- **Use Item**: `E`, `F`, `Enter`, `Left-Click`, or click the HUD item slot
- **Pause / Mute / Restart**: `P` or `Esc` / `M` / `R`

## Run it

Play locally with the built-in Node 22 static server:

```sh
node serve.ts
# Open http://127.0.0.1:8080/
```

Or open `game/index.html` directly in any desktop browser with no server and no internet connection.

Build the deterministic competition dossier locally (Node 22+):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

This project's original source code and assets are licensed under the [MIT License](LICENSE).
`vendor/makefun-game.ts` is the unmodified official make.fun competition kit library distributed with the bounty kit.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
