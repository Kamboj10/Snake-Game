/**
 * Snake 3D - UI shell.
 *
 * Wires the DOM, input, audio, and autopilot hooks to the rules core and the
 * Three.js scene.
 */

import { createGame, GRID } from './core.js';
import { createScene3D } from './scene3d.js';

(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const stage = document.getElementById('stage');

  const ui = {
    score: document.getElementById('score'),
    best: document.getElementById('best'),
    speed: document.getElementById('speed'),
    overlay: document.getElementById('overlay'),
    ovTitle: document.getElementById('ovTitle'),
    ovText: document.getElementById('ovText'),
    ovBtn: document.getElementById('ovBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    soundBtn: document.getElementById('soundBtn'),
    camBtn: document.getElementById('camBtn'),
  };

  const store = {
    get(key, fallback) {
      try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : value;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch {
        /* storage may be unavailable */
      }
    },
  };

  let best = Number(store.get('neon-snake-best', 0)) || 0;
  let soundOn = store.get('neon-snake-sound', 'on') !== 'off';
  let beatBest = false;
  let overTimer = null;

  const view = createScene3D(canvas);
  const game = createGame({ emit: onGameEvent });

  /* ---------------- audio ---------------- */

  let actx = null;

  function initAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch {
      /* audio unavailable */
    }
  }

  function tone(freq, dur, type = 'sine', vol = 0.045) {
    if (!soundOn || !actx || game.turbo > 1) return;
    const now = actx.currentTime;
    const osc = actx.createOscillator();
    const gain = actx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain).connect(actx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function deathTone() {
    if (!soundOn || !actx || game.turbo > 1) return;
    const now = actx.currentTime;
    const osc = actx.createOscillator();
    const gain = actx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.45);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    osc.connect(gain).connect(actx.destination);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  /* ---------------- hud ---------------- */

  function updateHud() {
    ui.score.textContent = String(game.score);
    ui.best.textContent = String(best);
    ui.speed.textContent = String(Math.min(10, 1 + Math.floor(game.apples / 3)));
  }

  function popScore() {
    ui.score.classList.remove('pop');
    void ui.score.offsetWidth;
    ui.score.classList.add('pop');
  }

  function syncBest() {
    if (game.score <= best) return;
    best = game.score;
    beatBest = true;
    store.set('neon-snake-best', String(best));
  }

  function updatePauseBtn() {
    ui.pauseBtn.textContent =
      game.state === 'playing' ? 'Pause' : game.state === 'paused' ? 'Resume' : 'Play';
  }

  function updateSoundBtn() {
    ui.soundBtn.textContent = soundOn ? 'Sound On' : 'Sound Off';
  }

  function updateCamBtn() {
    const following = view.isFollowing();
    ui.camBtn.textContent = following ? 'Follow Cam: On' : 'Follow Cam';
    ui.camBtn.classList.toggle('active', following);
  }

  function showOverlay(title, text, button) {
    ui.ovTitle.textContent = title;
    ui.ovText.innerHTML = text;
    ui.ovBtn.textContent = button;
    ui.overlay.classList.add('show');
  }

  function hideOverlay() {
    ui.overlay.classList.remove('show');
  }

  /* ---------------- game events ---------------- */

  const clampCell = (value) => Math.min(GRID - 1, Math.max(0, value));

  function onGameEvent(event) {
    switch (event.type) {
      case 'start':
        initAudio();
        beatBest = false;
        hideOverlay();
        updatePauseBtn();
        tone(540, 0.09, 'triangle', 0.04);
        break;

      case 'eat':
        popScore();
        if (game.turbo <= 8) {
          view.burst(event.x, event.y, '#ff5d7a', 12);
          tone(600 + Math.min(event.apples, 14) * 22, 0.07, 'square', 0.035);
        }
        break;

      case 'bonus-spawn':
        if (game.turbo <= 8) tone(1050, 0.09, 'sine', 0.035);
        break;

      case 'bonus':
        if (game.turbo <= 8) {
          view.burst(event.x, event.y, '#ffd166', 26, 1.15);
          tone(880, 0.12, 'triangle', 0.05);
        }
        break;

      case 'die':
        view.shake(1);
        view.burst(clampCell(event.x), clampCell(event.y), '#ff5d7a', 34, 1.35);
        deathTone();
        updatePauseBtn();
        clearTimeout(overTimer);
        overTimer = setTimeout(() => {
          if (game.state !== 'over') return;
          const tail = beatBest ? 'New best score!' : `Best: ${best}`;
          showOverlay(
            'Game Over',
            `You scored <b>${game.score}</b><br><span class="sub">${tail}</span>`,
            'Play Again'
          );
        }, 450);
        break;

      case 'win':
        view.celebrate();
        tone(880, 0.16, 'triangle', 0.05);
        updatePauseBtn();
        clearTimeout(overTimer);
        overTimer = setTimeout(() => {
          if (game.state !== 'won') return;
          showOverlay(
            'Board Complete',
            `All <b>${GRID * GRID}</b> cells filled!<br><span class="sub">Score ${game.score} &middot; Best ${best}</span>`,
            'Play Again'
          );
        }, 700);
        break;

      case 'pause':
      case 'resume':
        updatePauseBtn();
        break;

      default:
        break;
    }
  }

  /* ---------------- input ---------------- */

  function togglePause() {
    if (game.state === 'playing') game.pause();
    else if (game.state === 'paused') game.resume();
    else game.start();
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key;

    if (key === ' ' || key.indexOf('Arrow') === 0) event.preventDefault();

    switch (key) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        game.turn(0, -1);
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        game.turn(0, 1);
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        game.turn(-1, 0);
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        game.turn(1, 0);
        break;
      case ' ':
      case 'p':
      case 'P':
        togglePause();
        break;
      case 'Enter':
        if (game.state === 'paused') game.resume();
        else if (game.state === 'ready' || game.state === 'over' || game.state === 'won') {
          game.start();
        }
        break;
      case 'Escape':
        if (game.state === 'playing') game.pause();
        else if (game.state === 'paused') game.resume();
        break;
      case 'f':
      case 'F':
        view.setFollow(!view.isFollowing());
        updateCamBtn();
        break;
      case 'r':
      case 'R':
        view.resetCamera();
        updateCamBtn();
        break;
      default:
        break;
    }
  });

  ui.ovBtn.addEventListener('click', () => {
    if (game.state === 'paused') game.resume();
    else game.start();
  });

  ui.pauseBtn.addEventListener('click', togglePause);

  ui.soundBtn.addEventListener('click', () => {
    soundOn = !soundOn;
    store.set('neon-snake-sound', soundOn ? 'on' : 'off');
    updateSoundBtn();
    if (soundOn) {
      initAudio();
      tone(700, 0.08, 'triangle', 0.04);
    }
  });

  ui.camBtn.addEventListener('click', () => {
    view.setFollow(!view.isFollowing());
    updateCamBtn();
  });

  document.querySelectorAll('[data-dir]').forEach((button) => {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      const [x, y] = button.dataset.dir.split(',').map(Number);
      game.turn(x, y);
    });
  });

  // One-finger swipes steer; two-finger gestures orbit and pinch in the scene.
  let touchStart = null;

  stage.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length > 1) {
        touchStart = null;
        return;
      }
      const touch = event.changedTouches[0];
      touchStart = { x: touch.clientX, y: touch.clientY };
    },
    { passive: true }
  );

  stage.addEventListener(
    'touchend',
    (event) => {
      if (!touchStart || event.touches.length > 0) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - touchStart.x;
      const dy = touch.clientY - touchStart.y;
      touchStart = null;

      if (Math.hypot(dx, dy) < 24) return;

      if (Math.abs(dx) > Math.abs(dy)) {
        game.turn(dx > 0 ? 1 : -1, 0);
      } else {
        game.turn(0, dy > 0 ? 1 : -1);
      }
    },
    { passive: true }
  );

  stage.addEventListener('touchcancel', () => {
    touchStart = null;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state === 'playing' && game.turbo === 1) game.pause();
  });

  /* ---------------- main loop ---------------- */

  let lastTime = performance.now();
  let lastScore = -1;
  let lastApples = -1;

  function loop(now) {
    const dt = Math.min(now - lastTime, 120);
    lastTime = now;

    game.update(dt);

    if (game.score !== lastScore || game.apples !== lastApples) {
      lastScore = game.score;
      lastApples = game.apples;
      syncBest();
      updateHud();
    }

    view.render(game, dt, now);
    requestAnimationFrame(loop);
  }

  /* ---------------- boot ---------------- */

  function init() {
    game.prepare();
    view.resize();
    updateHud();
    updateSoundBtn();
    updatePauseBtn();
    updateCamBtn();
    showOverlay(
      'Neon Snake 3D',
      "Eat apples, chase the gold, and don't hit the walls." +
        '<br /><span class="sub">Drag to orbit &middot; scroll to zoom &middot; F to follow.</span>',
      'Play'
    );
    requestAnimationFrame(loop);
  }

  // Read-only hook for debugging and automated checks.
  window.__neonSnake = () => ({
    state: game.state,
    score: game.score,
    best,
    apples: game.apples,
    tickMs: game.tickMs,
    turbo: game.turbo,
    snake: game.snake.map((cell) => ({ ...cell })),
    food: game.food ? { ...game.food } : null,
    bonus: game.bonus ? { ...game.bonus } : null,
    dir: { ...game.dir },
  });

  // Dev helper: advance the simulation and draw one frame, even when the tab
  // is in the background and requestAnimationFrame is throttled.
  window.__neonSnakeStep = (ms = 16, times = 1) => {
    for (let i = 0; i < times && game.state === 'playing'; i++) game.update(ms);
    lastScore = -1;
    lastApples = -1;
    syncBest();
    updateHud();
    view.render(game, 0, performance.now());
    return window.__neonSnake();
  };

  // Dev autopilot: follows a Hamiltonian cycle, so it can never trap itself.
  window.__neonSnakeComplete = (speed = 400) => {
    const result = game.completeBoard(speed);
    if (!result.ok) return result;

    lastScore = -1;
    lastApples = -1;
    hideOverlay();
    updatePauseBtn();
    return result;
  };

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(view.resize).observe(stage);
  }
  window.addEventListener('resize', view.resize);
  window.addEventListener('orientationchange', view.resize);

  init();
})();
