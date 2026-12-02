# CHROME // SPRAWL

A turn-based Cyberpunk tactical roguelike RPG inspired by **Caves of Qud**, running as a **standalone cross-platform desktop application** (Linux, macOS, and Windows) with transformative cybernetics, a drag-and-drop surgical Chrome Rig with a live-edited cyber-body, grid-based pixel-sprite inventory, exploding-die PV/AV/DV combat, procedural looter progression, environmental chemistry, and a 7×5 Overworld Sprawl.

## Running as a Standalone Desktop Window (Linux, macOS & Windows)

```bash
cd chrome-sprawl
npm install
npm start
```

Or use the platform launcher scripts:
- **Linux**: `./launch.sh`
- **macOS**: double-click `launch.command` (or `./launch.sh`)
- **Windows**: double-click `launch.bat`

### Building Standalone Installers / Binaries

```bash
npm run build:linux   # Linux AppImage & tar.gz (dist/)
npm run build:mac     # macOS DMG & ZIP (dist/)
npm run build:win     # Windows NSIS Installer & Portable EXE (dist/)
```

### Automated Tests

```bash
npm test
```

## Core Systems & Quality of Life

- **Drag-and-Drop Chrome Workstation (`C`)**: Drag implants from your Chrome Grid directly onto your runner's animated pixel-art body or matching anatomical sockets (`Head`, `Face`, `Torso`, `Back`, `Arms`, `Legs`). Every installed implant physically alters the runner's anatomy (extra Spider-Rig mechanical arms, thicker muscle mass, split-forearm Mantis Blades, exposed Sandevistan cyber-spine, Jump-Jet legs, Holo-Shield, orbiting drones, Smart-Link optics, and more).
- **Grid-Based Pixel-Sprite Inventory (`I`)**: Bespoke 16×16 pixel-art sprites for every weapon, armor piece, consumable, and cybernetic — with miniature sprites for floor drops, drag-and-drop equipping/sorting/salvaging, rich floating hover tooltips, **Right-Click** quick actions, **Auto-Sort**, and **Bulk-Salvage Scrap**.
- **Native Desktop Integration**: Saves runs & preferences atomically to your OS user data directory (`~/.config/chrome-sprawl` on Linux, `~/Library/Application Support/chrome-sprawl` on macOS, `%APPDATA%\chrome-sprawl` on Windows), remembers window size/position, supports **Autosave**, **Fullscreen (`F11`)**, and a dedicated **QOL Settings (`⚙`)** menu.
- **Quickness (QN) Energy Scheduler & Qud PV vs. AV Combat**: Exploding penetration dice, multi-penetrations, armor shredding, and elemental combos (explosive barrels, cryo tanks, conductive water).
- **14 Game-Changing Cybernetics**: Sandevistan, Mantis Monoblades, Kiroshi Cyberdeck, Arasaka Spider-Rig (4 Arms), Optical Cloak, Micro-Drone Bay, Grapple Winch, Kinetic Jump-Jet Legs, Subdermal Shield & EMP Core, Smart-Link Optics, Adrenal Biomonitor, Thermoptic Plasma Vent, Portable Auto-Doc, and Chrono-Tether Precognition.

## Controls

- **Move / Bump-Attack / Bump-Interact**: `WASD`, `Arrow Keys`, `Numpad`, diagonals (`Q`/`Y`/`U`/`Z`/`X`), or **Click tile** (A* pathfinding / ranged attack).
- **`F` / `Tab`**: Fire ranged weapon & snap/cycle visible hostiles (`Enter`/`F`/Click fires).
- **`1`–`6`** (top number row): Trigger installed Cybernetic abilities.
- **`V`**: Quick-Heal (uses MaxDoc Injector or Auto-Doc Nanite Surge).
- **`E`**: Interact (Hack terminal, loot chest, climb/descend stairs, use Hub station).
- **`G`**: Grab floor loot (or click the underfoot loot banner; configurable Auto-Pickup in `⚙`).
- **`R`**: Rest & Patch out of combat • **`O`**: Auto-Explore • **`Space` / `.`**: Wait 1 turn.
- **`I`**: Grid Inventory | **`C`**: Chrome Rig | **`T`**: Tinker | **`P`**: Skills | **`M`**: World Map | **`J`**: Contracts | **`F11`**: Fullscreen | **`Ctrl/Cmd+S`**: Quick-Save.
