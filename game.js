(() => {
  'use strict';

  const GRID = 22;
  const BASE_TICK = 150;
  const MIN_TICK = 74;
  const BONUS_MS = 9000;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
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

  let state = 'ready';
  let snake = [];
  let prevSnake = [];
  let dir = { x: 1, y: 0 };
  let queue = [];
  let food = null;
  let bonus = null;
  let score = 0;
  let apples = 0;
  let tickMs = BASE_TICK;
  let acc = 0;
  let particles = [];
  let shake = 0;
  let beatBest = false;
  let overTimer = null;
  let turbo = 1;
  let autopilot = null;

  let W = 0;
  let H = 0;
  let dpr = 1;
  let lastTime = performance.now();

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
    if (!soundOn || !actx || turbo > 1) return;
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
    if (!soundOn || !actx || turbo > 1) return;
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

  /* ---------------- helpers ---------------- */

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rad = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function cellCenter(cell, x, y) {
    return { x: (x + 0.5) * cell, y: (y + 0.5) * cell };
  }

  function occupied(x, y) {
    return snake.some((s) => s.x === x && s.y === y);
  }

  function freeCells() {
    const out = [];
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (occupied(x, y)) continue;
        if (food && food.x === x && food.y === y) continue;
        if (bonus && bonus.x === x && bonus.y === y) continue;
        out.push({ x, y });
      }
    }
    return out;
  }

  function spawnFood() {
    const free = freeCells();
    food = free.length ? free[(Math.random() * free.length) | 0] : null;
  }

  function spawnBonus() {
    if (bonus) return;
    const free = freeCells();
    if (!free.length) return;
    const spot = free[(Math.random() * free.length) | 0];
    bonus = { x: spot.x, y: spot.y, ttl: BONUS_MS };
    tone(1050, 0.09, 'sine', 0.035);
  }

  function updateHud() {
    ui.score.textContent = String(score);
    ui.best.textContent = String(best);
    ui.speed.textContent = String(Math.min(10, 1 + Math.floor(apples / 3)));
  }

  function popScore() {
    ui.score.classList.remove('pop');
    void ui.score.offsetWidth;
    ui.score.classList.add('pop');
  }

  function updatePauseBtn() {
    ui.pauseBtn.textContent = state === 'playing' ? 'Pause' : state === 'paused' ? 'Resume' : 'Play';
  }

  function updateSoundBtn() {
    ui.soundBtn.textContent = soundOn ? 'Sound On' : 'Sound Off';
  }

  function showOverlay(title, text, btn) {
    ui.ovTitle.textContent = title;
    ui.ovText.innerHTML = text;
    ui.ovBtn.textContent = btn;
    ui.overlay.classList.add('show');
  }

  function hideOverlay() {
    ui.overlay.classList.remove('show');
  }

  /* ---------------- particles ---------------- */

  function burst(cx, cy, color, n) {
    while (particles.length > 500) particles.shift();
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 6;
      particles.push({
        x: cx + 0.5,
        y: cy + 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        dur: 0.45 + Math.random() * 0.45,
        size: 0.06 + Math.random() * 0.08,
        color,
      });
    }
  }

  function updateParticles(dt) {
    const s = dt / 1000;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= s / p.dur;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * s;
      p.y += p.vy * s;
      p.vy += 9 * s;
      p.vx *= 0.98;
    }
  }

  /* ---------------- game flow ---------------- */

  function setPreview() {
    snake = [{ x: 8, y: 11 }, { x: 7, y: 11 }, { x: 6, y: 11 }];
    prevSnake = snake.map((p) => ({ ...p }));
    dir = { x: 1, y: 0 };
    queue = [];
    score = 0;
    apples = 0;
    bonus = null;
    particles = [];
    food = null;
    spawnFood();
    updateHud();
  }

  function start() {
    clearTimeout(overTimer);
    initAudio();
    snake = [{ x: 8, y: 11 }, { x: 7, y: 11 }, { x: 6, y: 11 }];
    prevSnake = snake.map((p) => ({ ...p }));
    dir = { x: 1, y: 0 };
    queue = [];
    score = 0;
    apples = 0;
    tickMs = BASE_TICK;
    acc = 0;
    particles = [];
    shake = 0;
    bonus = null;
    food = null;
    beatBest = false;
    turbo = 1;
    autopilot = null;
    spawnFood();
    state = 'playing';
    hideOverlay();
    updateHud();
    updatePauseBtn();
    tone(540, 0.09, 'triangle', 0.04);
  }

  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    updatePauseBtn();
    showOverlay('Paused', 'Take a breath &mdash; your snake will wait.', 'Resume');
  }

  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    hideOverlay();
    updatePauseBtn();
    initAudio();
  }

  function die() {
    if (state !== 'playing') return;
    state = 'over';
    turbo = 1;
    autopilot = null;
    shake = 1;
    deathTone();
    burst(snake[0].x, snake[0].y, '#ff5d7a', 26);

    if (score > best) {
      best = score;
      beatBest = true;
      store.set('neon-snake-best', String(best));
    }
    updateHud();
    updatePauseBtn();

    clearTimeout(overTimer);
    overTimer = setTimeout(() => {
      const tail = beatBest ? 'New best score!' : `Best: ${best}`;
      showOverlay('Game Over', `You scored <b>${score}</b><br><span class="sub">${tail}</span>`, 'Play Again');
    }, 450);
  }

  function step() {
    // Apply the next valid queued turn.
    while (queue.length) {
      const next = queue.shift();
      if (next.x === dir.x && next.y === dir.y) continue;
      if (next.x === -dir.x && next.y === -dir.y) continue;
      dir = next;
      break;
    }

    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    if (head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID) {
      die();
      return;
    }

    const willGrow = food && head.x === food.x && head.y === food.y;
    const body = willGrow ? snake : snake.slice(0, -1);
    if (body.some((s) => s.x === head.x && s.y === head.y)) {
      die();
      return;
    }

    prevSnake = snake.map((p) => ({ ...p }));
    snake.unshift(head);

    if (willGrow) {
      apples++;
      score += 10;
      popScore();
      burst(head.x, head.y, '#ff5d7a', 16);
      tone(600 + Math.min(apples, 14) * 22, 0.07, 'square', 0.035);
      tickMs = Math.max(MIN_TICK, BASE_TICK - apples * 4);

      if (score > best) {
        best = score;
        beatBest = true;
        store.set('neon-snake-best', String(best));
      }

      spawnFood();
      if (apples % 5 === 0) spawnBonus();
      updateHud();
    } else {
      snake.pop();
    }

    if (bonus && head.x === bonus.x && head.y === bonus.y) {
      score += 50;
      bonus = null;
      popScore();
      burst(head.x, head.y, '#ffd166', 24);
      tone(880, 0.12, 'triangle', 0.05);

      if (score > best) {
        best = score;
        beatBest = true;
        store.set('neon-snake-best', String(best));
      }
      updateHud();
    }

    if (snake.length >= GRID * GRID) {
      win();
    }
  }

  function win() {
    if (state !== 'playing') return;
    state = 'won';
    autopilot = null;
    turbo = 1;
    acc = 0;
    shake = 0;

    if (score > best) {
      best = score;
      beatBest = true;
      store.set('neon-snake-best', String(best));
    }
    updateHud();
    updatePauseBtn();

    for (let i = 0; i < 10; i++) {
      burst(
        Math.floor(Math.random() * GRID),
        Math.floor(Math.random() * GRID),
        i % 2 ? '#ffd166' : '#5ef08a',
        18
      );
    }
    tone(880, 0.15, 'triangle', 0.05);

    clearTimeout(overTimer);
    overTimer = setTimeout(() => {
      showOverlay(
        'Board Complete',
        `All <b>${GRID * GRID}</b> cells filled!<br><span class="sub">Score ${score} &middot; Best ${best}</span>`,
        'Play Again'
      );
    }, 700);
  }

  function queueDir(x, y) {
    if (state === 'ready') start();
    if (state !== 'playing') return;

    const last = queue.length ? queue[queue.length - 1] : dir;
    if (x === last.x && y === last.y) return;
    if (x === -last.x && y === -last.y) return;
    if (queue.length < 3) queue.push({ x, y });
  }

  /* ---------------- rendering ---------------- */

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }

  function drawSnake(cell, alpha) {
    if (!snake.length) return;

    const pts = snake.map((s, i) => {
      const p = prevSnake[Math.min(i, prevSnake.length - 1)] || s;
      return {
        x: (p.x + (s.x - p.x) * alpha + 0.5) * cell,
        y: (p.y + (s.y - p.y) * alpha + 0.5) * cell,
      };
    });

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const grad = ctx.createLinearGradient(
      pts[0].x, pts[0].y,
      pts[pts.length - 1].x, pts[pts.length - 1].y
    );
    grad.addColorStop(0, '#8bf7ae');
    grad.addColorStop(0.55, '#3ddc84');
    grad.addColorStop(1, '#169152');

    ctx.shadowColor = 'rgba(74, 222, 128, 0.45)';
    ctx.shadowBlur = cell * 0.7;
    ctx.strokeStyle = grad;
    ctx.lineWidth = cell * 0.76;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = cell * 0.2;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    const head = pts[0];
    const hr = cell * 0.46;
    const hg = ctx.createRadialGradient(
      head.x - hr * 0.3, head.y - hr * 0.35, hr * 0.1,
      head.x, head.y, hr
    );
    hg.addColorStop(0, '#c6ffd8');
    hg.addColorStop(1, '#4ade80');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(head.x, head.y, hr, 0, Math.PI * 2);
    ctx.fill();

    const nx = -dir.y;
    const ny = dir.x;
    const ex = head.x + dir.x * hr * 0.28;
    const ey = head.y + dir.y * hr * 0.28;
    const off = hr * 0.42;

    for (const side of [1, -1]) {
      const x = ex + nx * off * side;
      const y = ey + ny * off * side;

      if (state === 'over') {
        const q = hr * 0.16;
        ctx.strokeStyle = '#0b1a12';
        ctx.lineWidth = Math.max(1.5, cell * 0.07);
        ctx.beginPath();
        ctx.moveTo(x - q, y - q);
        ctx.lineTo(x + q, y + q);
        ctx.moveTo(x + q, y - q);
        ctx.lineTo(x - q, y + q);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#f4fff9';
        ctx.beginPath();
        ctx.arc(x, y, hr * 0.27, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#0b1a12';
        ctx.beginPath();
        ctx.arc(
          x + dir.x * hr * 0.09,
          y + dir.y * hr * 0.09,
          hr * 0.12,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawFood(cell) {
    if (!food) return;

    const t = performance.now() / 1000;
    const pulse = 1 + Math.sin(t * 3.2) * 0.06;
    const { x: cx, y: cy } = cellCenter(cell, food.x, food.y);
    const r = cell * 0.29 * pulse;

    ctx.save();
    ctx.shadowColor = 'rgba(255, 93, 122, 0.75)';
    ctx.shadowBlur = cell * 0.9;

    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#ffd0d9');
    g.addColorStop(0.45, '#ff5d7a');
    g.addColorStop(1, '#c81e45');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.32, cy - r * 0.36, r * 0.22, r * 0.15, -0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.25, cy - r * 0.95, r * 0.38, r * 0.18, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBonus(cell) {
    if (!bonus) return;

    const t = performance.now() / 1000;
    const { x: cx, y: cy } = cellCenter(cell, bonus.x, bonus.y);
    const r = cell * 0.3 * (1 + Math.sin(t * 5) * 0.08);
    const remain = Math.max(0, Math.min(1, bonus.ttl / BONUS_MS));

    ctx.save();
    ctx.shadowColor = 'rgba(255, 209, 102, 0.85)';
    ctx.shadowBlur = cell * 1.05;

    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#fff6d6');
    g.addColorStop(0.5, '#ffd166');
    g.addColorStop(1, '#d99a12');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.85)';
    ctx.lineWidth = Math.max(2, cell * 0.08);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remain);
    ctx.stroke();

    const s = r * 0.55;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.beginPath();
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx, cy + s);
    ctx.moveTo(cx - s, cy);
    ctx.lineTo(cx + s, cy);
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles(cell) {
    if (!particles.length) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * cell, p.y * cell, Math.max(1, p.size * cell), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw(alpha) {
    if (!W || !H) return;
    const cell = W / GRID;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createRadialGradient(W * 0.5, H * 0.35, 0, W * 0.5, H * 0.5, W * 0.85);
    bg.addColorStop(0, '#0b1626');
    bg.addColorStop(1, '#060a12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(94, 240, 138, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < GRID; i++) {
      const p = Math.round(i * cell) + 0.5;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, H);
      ctx.moveTo(0, p);
      ctx.lineTo(W, p);
    }
    ctx.stroke();

    let ox = 0;
    let oy = 0;
    if (shake > 0.01) {
      const amp = shake * 9;
      ox = (Math.random() * 2 - 1) * amp;
      oy = (Math.random() * 2 - 1) * amp;
    }

    ctx.save();
    ctx.translate(ox, oy);

    ctx.strokeStyle = 'rgba(94, 240, 138, 0.16)';
    ctx.lineWidth = 2;
    rr(1, 1, W - 2, H - 2, 16);
    ctx.stroke();

    drawFood(cell);
    drawBonus(cell);
    drawSnake(cell, alpha);
    drawParticles(cell);

    ctx.restore();
  }

  /* ---------------- main loop ---------------- */

  function loop(now) {
    const dt = Math.min(now - lastTime, 120);
    lastTime = now;

    if (state === 'playing') {
      acc += dt * turbo;
      let guard = 0;
      while (acc >= tickMs && state === 'playing' && guard++ < 6000) {
        if (autopilot) autopilot();
        acc -= tickMs;
        step();
      }

      if (bonus) {
        bonus.ttl -= dt;
        if (bonus.ttl <= 0) bonus = null;
      }
    }

    shake = Math.max(0, shake - dt / 400);
    updateParticles(dt);

    const alpha = state === 'playing' || state === 'paused'
      ? Math.min(1, acc / tickMs)
      : 1;

    draw(alpha);
    requestAnimationFrame(loop);
  }

  /* ---------------- input ---------------- */

  window.addEventListener('keydown', (e) => {
    const key = e.key;

    if (key === ' ' || key.indexOf('Arrow') === 0) e.preventDefault();

    switch (key) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        queueDir(0, -1);
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        queueDir(0, 1);
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        queueDir(-1, 0);
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        queueDir(1, 0);
        break;
      case ' ':
      case 'p':
      case 'P':
        if (state === 'playing') pause();
        else if (state === 'paused') resume();
        else start();
        break;
      case 'Enter':
        if (state === 'paused') resume();
        else if (state === 'over' || state === 'ready') start();
        break;
    }
  });

  ui.ovBtn.addEventListener('click', () => {
    if (state === 'paused') resume();
    else start();
  });

  ui.pauseBtn.addEventListener('click', () => {
    if (state === 'playing') pause();
    else if (state === 'paused') resume();
    else start();
  });

  ui.soundBtn.addEventListener('click', () => {
    soundOn = !soundOn;
    store.set('neon-snake-sound', soundOn ? 'on' : 'off');
    updateSoundBtn();
    if (soundOn) {
      initAudio();
      tone(700, 0.08, 'triangle', 0.04);
    }
  });

  document.querySelectorAll('[data-dir]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const [x, y] = btn.dataset.dir.split(',').map(Number);
      queueDir(x, y);
    });
  });

  // Swipe controls for touch screens.
  let touchStart = null;

  stage.addEventListener('touchstart', (e) => {
    const touch = e.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });

  stage.addEventListener('touchend', (e) => {
    if (!touchStart) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;

    if (Math.hypot(dx, dy) < 24) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      queueDir(dx > 0 ? 1 : -1, 0);
    } else {
      queueDir(0, dy > 0 ? 1 : -1);
    }
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing' && turbo === 1) pause();
  });

  /* ---------------- boot ---------------- */

  function init() {
    setPreview();
    resize();
    updateHud();
    updateSoundBtn();
    updatePauseBtn();
    showOverlay(
      'Neon Snake',
      "Eat apples to grow. Don't hit the walls or yourself.",
      'Play'
    );
    requestAnimationFrame(loop);
  }

  // Read-only hook for debugging and automated checks.
  window.__neonSnake = () => ({
    state,
    score,
    best,
    apples,
    tickMs,
    turbo,
    snake: snake.map((p) => ({ ...p })),
    food: food ? { ...food } : null,
    bonus: bonus ? { ...bonus } : null,
    dir: { ...dir },
  });

  // Dev autopilot: follows a Hamiltonian cycle of the board, so it can
  // never trap itself, and runs in fast-forward until the board is full.
  function buildCycle() {
    const cycle = [];
    const seen = new Set();
    const add = (x, y) => {
      const key = x + ',' + y;
      if (x < 0 || y < 0 || x >= GRID || y >= GRID || seen.has(key)) return;
      seen.add(key);
      cycle.push({ x, y });
    };

    for (let y = 0; y < GRID; y++) add(0, y);
    for (let y = GRID - 1; y >= 0; y--) {
      const rightward = (GRID - 1 - y) % 2 === 0;
      if (rightward) {
        for (let x = 1; x < GRID; x++) add(x, y);
      } else {
        for (let x = GRID - 1; x >= 1; x--) add(x, y);
      }
    }
    return cycle;
  }

  window.__neonSnakeComplete = (speed = 400) => {
    const cycle = buildCycle();
    if (cycle.length !== GRID * GRID) {
      return { ok: false, cycle: cycle.length };
    }

    clearTimeout(overTimer);
    score = 0;
    apples = 0;
    tickMs = BASE_TICK;
    acc = 0;
    particles = [];
    shake = 0;
    bonus = null;
    beatBest = false;
    queue = [];

    snake = [
      { ...cycle[0] },
      { ...cycle[cycle.length - 1] },
      { ...cycle[cycle.length - 2] },
    ];
    prevSnake = snake.map((p) => ({ ...p }));
    dir = { x: cycle[1].x - cycle[0].x, y: cycle[1].y - cycle[0].y };
    food = null;
    spawnFood();

    const index = new Map(cycle.map((p, i) => [p.x + ',' + p.y, i]));
    autopilot = () => {
      const head = snake[0];
      const i = index.get(head.x + ',' + head.y);
      if (i === undefined) return;
      const next = cycle[(i + 1) % cycle.length];
      dir = { x: next.x - head.x, y: next.y - head.y };
    };

    state = 'playing';
    turbo = Math.max(1, Number(speed) || 400);
    hideOverlay();
    updateHud();
    updatePauseBtn();
    initAudio();

    return { ok: true, cycle: cycle.length, turbo };
  };

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(resize).observe(canvas);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);

  init();
})();
