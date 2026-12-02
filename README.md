# Neon Snake 3D

A neon Snake game rendered in real 3D with Three.js. It runs entirely in the
browser with no build step and no external network calls.

**[Play it](snake-game/)** — open `snake-game/start.bat`, or run:

```bat
cd snake-game
py -m http.server 8000 --bind 127.0.0.1
```

Then visit <http://localhost:8000>.

## What's inside

| Path | Description |
| --- | --- |
| `snake-game/` | The 3D game (current version) |
| `snake-game/classic/` | The original flat 2D version, kept intact |

## Features

- Continuous 3D snake body with a rounded, tapered tube and an animated head
- Floating neon board, glowing apples and golden bonus, spark particles
- Mouse/touch orbit, wheel and pinch zoom, follow camera
- Keyboard, swipe and on-screen D-pad controls
- Hamiltonian autopilot that can fill all 484 cells

See [snake-game/README.md](snake-game/README.md) for controls and details.
