# Neon Snake 3D

A neon Snake game rendered in real 3D with Three.js. It runs entirely in the
browser and still needs no build step.

## Play

Double-click `start.bat`, or run this from the `snake-game` folder:

```bat
py -m http.server 8000 --bind 127.0.0.1
```

Then open <http://localhost:8000>.

The original flat version is preserved at <http://localhost:8000/classic/>.

## Controls

| Action | Input |
| --- | --- |
| Move | Arrow keys / WASD |
| Pause / resume | Space, P, or Escape |
| Start / restart | Enter or the on-screen button |
| Orbit the camera | Drag with the mouse |
| Zoom | Mouse wheel |
| Follow the snake | `F` or the Follow Cam button |
| Reset the view | `R` or double-click the board |

On phones and tablets, swipe on the board to steer, use the on-screen D-pad,
or drag with two fingers to orbit and pinch to zoom.

## Rules

- Eat red apples to grow and score 10 points.
- Every 5 apples a golden apple appears for 9 seconds, worth 50 points.
- Speed increases with every apple.
- Hitting a wall or your own body ends the run.
- Fill all 484 cells to complete the board.
- Your best score is saved in the browser.

## Dev hooks

`window.__neonSnake()` returns the live game state.
`window.__neonSnakeStep(ms, times)` advances the simulation and draws one frame,
which is handy when the tab is in the background.
`window.__neonSnakeComplete(speed)` runs the Hamiltonian autopilot, which is
guaranteed to fill the entire board.
