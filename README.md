# ADAM'S DELIVERY

A browser-native narrative open-world 3D game powered by Three.js and a local FastAPI + SQLite server.

## Running the Game

Option 1 (Windows):
Double-click `start_game.bat`

Option 2 (Terminal):
```powershell
.\.venv\Scripts\python.exe server.py
```
Then open `http://127.0.0.1:8000` in your browser.

## Controls

- `WASD` — Walk / Scooter Throttle & Steer
- `Shift` — Sprint
- `Space` — Jump / Scooter Brake
- `F` — Mount / Dismount Beat-up SwiftDrop Scooter
- `H` — Toggle Scooter Headlight
- `E` — Interact with Dispatch, Customers, Terminals, and Sectors
- `Tab` or `M` — Open Smartphone OS (Messages, Contacts, News, Pulse, Map, Camera, Notes, Alerts)
- `C` — Quick Camera Snapshot (logs Anomaly Evidence)
- `P` — View Driver Card / Profile
- `Q` — Activate Optimization Module *(dormant during Act I)*
- `N` — Toggle Procedural Audio Mute
- `O` — Cycle Graphics Performance Mode (Max Performance / Balanced / High)

## Project Layout

- `server.py` — FastAPI backend & static asset server
- `database.py` — SQLite persistence for Realm IDs, permanent `THE NULL` locks, `THE LOOP` New Game+ snapshots, and the 15-ending archive
- `static/` — Frontend game (Three.js 3D city, player/scooter controller, glitches, smartphone OS, dialogue, narrative engine, and ending evaluator)
- `tests/` — Pytest API tests and Playwright end-to-end browser verification
