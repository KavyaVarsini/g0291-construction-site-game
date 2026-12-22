# G0291: Construction Site

A complete 2D construction-site logistics and resource-management simulation game built with **HTML5 Canvas**, **Vanilla JavaScript**, **CSS3**, and the **Web Audio API** (zero external frameworks, engines, or asset dependencies).

---

## Game Overview

**Game ID:** G0291  
**Genre:** 2D Simulation  
**Core Mechanic:** Construction worker & material allocation under spatial obstacles, task dependencies, and deadlines.

Manage a busy construction site by assigning workers, distributing materials (`Bricks`, `Cement Bags`, `Steel Rods`, `Wooden Planks`), operating site equipment (`Traffic Gates`, `Cement Mixers`, `Tower Cranes`), unloading scheduled supply convoys, and completing interdependent construction phases before their deadlines expire.

---

## Project Structure

```text
g0291-construction-site/
├── index.html               # Game layout, menus, HUD, briefing tutorial & modals
├── style.css                # Construction-themed styling, animations, and responsive layout
├── manifest.json            # PWA Web App Manifest for mobile/desktop installation
├── sw.js                    # Service Worker for offline caching & playback
├── icons/                   # App icons (SVG, PNG 192/512, maskable & Apple touch icon)
├── package.json             # Node.js test runner script
├── README.md                # Project documentation
├── js/
│   ├── audio.js             # Web Audio API synthesized SFX & ambient site sound engine
│   ├── collision.js         # AABB / circle-rect collision detection & moving blockers
│   ├── resources.js         # Material inventory, allocations, wastage, deliveries & shortages
│   ├── workers.js           # Worker sprites, obstacle steering, single-task enforcement & reassignment
│   ├── tasks.js             # Construction activities, dependencies, deadlines & progress
│   ├── levels.js            # 6 playable level definitions & coordinates
│   ├── game.js              # Core simulation loop, hands-on tutorial beacons & 2D Canvas renderer
│   ├── ui.js                # HUD, side command panel, pre-game briefing & localStorage progression
│   └── main.js              # App bootstrap, input handling, PWA install/SW & animation loop
└── tests/
    ├── game-logic.test.js   # Automated Node.js unit & full-level solvability tests
    └── ui-dom.test.js       # Automated DOM, navigation, controls & UI regression tests
```

---

## Setup & Running Locally

### Option 1: Open via Local Static Server (Recommended)
Run any static HTTP server from the repository root (Python or Node):

```bash
# Using Python 3
python -m http.server 8080

# Or using Node.js (npx)
npx serve . -l 8080
```

Then open **http://localhost:8080** in a modern desktop or mobile browser (Chrome, Edge, Firefox). When served over HTTP/HTTPS, the Service Worker (`sw.js`) caches the game for **offline play** and allows installing as a **PWA** via the **Install App** menu button.

### Option 2: Direct File Open
Because all scripts use classic browser namespaces without requiring a bundler, you can also open `index.html` directly in your browser.

---

## Controls & Interaction

### Mouse Controls
- **Left Click Worker** (on canvas or Crew Roster): Select/deselect worker.
- **Left Click Task** (on canvas or Task List): Select task; if a worker is selected, assigns the worker to that task.
- **Right Click Worker** (on canvas): Quick-unassign worker.
- **Left Click Material Button / Allocate Materials**: Deducts materials from Site Inventory and stages them for the selected task.
- **Left Click Equipment**:
  - **Traffic Gates**: Temporarily halt haul-lane vehicles (`STOP`/`GO`) so workers can cross safely.
  - **Turbo Mixer / Tower Crane Boost**: Temporarily boosts construction speed by +35% on matching task types.
- **Left Click Arrived Delivery Truck**: Unloads incoming supply convoy immediately (+50 score bonus).
- **Left Click Sky Radar (`RADAR [M]`)**: Show/hide the live Site Radar minimap in the canvas sky strip.
- **Touch Controls (Mobile / Tablet):** Tap workers, tasks, equipment, or trucks; long-press a worker to quick-unassign; drag >24px cancels accidental taps.

### Keyboard Controls
- **`W A S D` / `Arrow Keys`**: Move the on-canvas Site Cursor.
- **`Space`**: Select or assign at the Site Cursor.
- **`E`**: Context interact (allocate materials to hovered/selected task, unload delivery truck, or toggle equipment).
- **`1`–`4`**: Quick-allocate Bricks (`1`), Cement (`2`), Steel (`3`), or Planks (`4`) to the selected task.
- **`F`**: Toggle `1×` / `2×` simulation fast-forward speed.
- **`M`**: Toggle the live Canvas Site Radar minimap.
- **`R`**: Instant restart of the current level.
- **`Esc`**: Pause or resume gameplay.

---

## UI & Quality-of-Life Features

- **Live Canvas Site Radar & Route Previews:** Animated dashed worker transit paths (gold when moving, red when blocked), inbound delivery convoy approach lanes (`≤ 12s` ETA preview), and a compact sky-bar Site Radar minimap.
- **Game Speed Toggle (`1× / 2×`):** Speed up build timers and delivery countdowns from the HUD (`⏩ 2×` button or `F` key).
- **Task Urgency Glow:** Sidebar task cards highlight in orange (`≤ 20s` remaining) and pulse red (`≤ 10s` remaining) as deadlines approach.
- **Level Stats, Medals & Menu Progress:** Level Selection displays S/A/B/C grade medals, best score, best time, and efficiency %, while the animated Main Menu tracks overall campaign completion (`X/6 Levels`).
- **Hazard Dark & Blueprint Blue Themes:** Switch menus and panels between **Hazard Dark** and **Blueprint Blue** from the Main Menu or Settings.
- **Separate Ambient Site Sound:** Toggle synthesized construction yard ambience and adjust its volume independently from sound effects in Settings.

---

## Six-Level Campaign

1. **Level 1 – Construction Basics (Easy)**
   - *Mechanics:* Pre-game Site Briefing + 5-step Hands-On Practice tutorial with live canvas beacons, 2 workers, generous materials, no countdown timer.
   - *Tasks:* Foundation Preparation → Brick Laying.
2. **Level 2 – Busy Construction Zone (Medium)**
   - *Mechanics:* Active 135s countdown timer, moving dump truck & forklift obstacles, interactive Haul Gate, tighter resources.
   - *Tasks:* Foundation Prep → Concrete Mixing → Wall Construction.
3. **Level 3 – Resource Management Challenge (Medium-Hard)**
   - *Mechanics:* 4 workers across 2 building wings, limited starting stock, scheduled delivery convoys (`Convoy Alpha` & `Convoy Bravo`), worker reassignment, task dependencies.
   - *Tasks:* West Foundation, Concrete Mixing, Steel Reinforcement, Wall Construction.
4. **Level 4 – Mega Construction Project (Hard)**
   - *Mechanics:* 5 workers, 6 interdependent tasks across Main Tower & East Annex, multiple moving vehicles, temporary dynamic trench hazard, 3 supply convoys, unexpected steel inspection shortage alert, strict deadlines, and efficiency scoring.
   - *Tasks:* Main Foundation, Annex Foundation, Concrete Core Pour, Steel Framework, Exterior Walls, Roof Installation.
5. **Level 5 – Night Shift Skyscraper (Expert)**
   - *Mechanics:* Night-shift floodlit theme, 6 workers (including Crane Tech Elena), 230s countdown timer, dual boost stations (`Night Concrete Plant` & `Skyline Crane Boost`), 2 haul gates, temporary `Crane Rigging Zone` hazard, 3 night supply convoys, and a moisture-damaged cement shortage alert.
   - *Tasks:* Deep Footings, Utility Conduits, Tower Concrete Core, High-Rise Steel Truss, Glass & Brick Facade, Skyline Roof & Helipad.
6. **Level 6 – Stormy Harbor Bridge (Master)**
   - *Mechanics:* Monsoon storm theme with animated rain (`-10%` speed on unboosted tasks), 6 workers, 245s countdown timer, dual boost stations (`Storm Concrete Plant` & `Harbor Crane Boost`), 2 haul gates, temporary `Flooded Drainage Trench` hazard, 3 harbor supply convoys, and a plank washout shortage alert.
   - *Tasks:* West Pier Caisson, East Pier Caisson, Cable Anchorage, Steel Span Girders, Approach Masonry Deck, Tower Cap & Canopy.

---

## Running Automated Tests

Requires **Node.js 18+** (uses the built-in `node:test` runner, zero external packages):

```bash
npm test
```

The test suite verifies:
- Single-task worker enforcement and clean reassignment
- Material deduction, insufficiency blocking, and wastage accounting
- Sequential task dependency unlocking and deadline failure triggers
- Static and moving-vehicle collision resolution
- Scheduled material deliveries and shortage events
- Level state reset on restart, `localStorage` campaign progression, best stats/efficiency, and UI theme persistence
- Pre-game tutorial auto-show state, Level 1 hands-on practice progression, and independent ambient audio settings
- `1× / 2×` game speed sub-stepping, task urgency thresholds, and route preview / minimap toggling
- PWA `manifest.json` and Service Worker (`sw.js`) precache asset integrity
- Complete simulated playthroughs proving all 6 levels are solvable within deadlines
