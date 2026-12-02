/**
 * Snake 3D - pure game rules.
 *
 * No DOM, no canvas, no Three.js. Keeps the original game's timing and
 * scoring so the Hamiltonian autopilot still fills the whole board.
 */

export const GRID = 22;
export const BASE_TICK = 150;
export const MIN_TICK = 74;
export const BONUS_MS = 9000;

export const START_SNAKE = [
  { x: 8, y: 11 },
  { x: 7, y: 11 },
  { x: 6, y: 11 },
];

const copyCells = (cells) => cells.map(({ x, y }) => ({ x, y }));

/**
 * Hamiltonian cycle over the grid. Following it can never trap the snake,
 * which is what lets the dev autopilot fill every cell.
 */
export function buildCycle(grid = GRID) {
  const cycle = [];
  const seen = new Set();
  const add = (x, y) => {
    const key = `${x},${y}`;
    if (x < 0 || y < 0 || x >= grid || y >= grid || seen.has(key)) return;
    seen.add(key);
    cycle.push({ x, y });
  };

  for (let y = 0; y < grid; y++) add(0, y);
  for (let y = grid - 1; y >= 0; y--) {
    const rightward = (grid - 1 - y) % 2 === 0;
    if (rightward) {
      for (let x = 1; x < grid; x++) add(x, y);
    } else {
      for (let x = grid - 1; x >= 1; x--) add(x, y);
    }
  }
  return cycle;
}

export function createGame({ random = Math.random, emit = () => {} } = {}) {
  let state = 'ready';
  let snake = copyCells(START_SNAKE);
  let prevSnake = copyCells(START_SNAKE);
  let dir = { x: 1, y: 0 };
  let queue = [];
  let food = null;
  let bonus = null;
  let score = 0;
  let apples = 0;
  let tickMs = BASE_TICK;
  let acc = 0;
  let turbo = 1;
  let autopilot = null;

  const occupied = (x, y) => snake.some((cell) => cell.x === x && cell.y === y);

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
    food = free.length ? free[(random() * free.length) | 0] : null;
  }

  function spawnBonus() {
    if (bonus) return;
    const free = freeCells();
    if (!free.length) return;
    const spot = free[(random() * free.length) | 0];
    bonus = { x: spot.x, y: spot.y, ttl: BONUS_MS };
    emit({ type: 'bonus-spawn', x: spot.x, y: spot.y });
  }

  function resetBoard() {
    snake = copyCells(START_SNAKE);
    prevSnake = copyCells(START_SNAKE);
    dir = { x: 1, y: 0 };
    queue = [];
    food = null;
    bonus = null;
    score = 0;
    apples = 0;
    tickMs = BASE_TICK;
    acc = 0;
    turbo = 1;
    autopilot = null;
  }

  function start() {
    resetBoard();
    spawnFood();
    state = 'playing';
    emit({ type: 'start' });
  }

  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    emit({ type: 'pause' });
  }

  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    emit({ type: 'resume' });
  }

  function die(x, y) {
    if (state !== 'playing') return;
    state = 'over';
    turbo = 1;
    autopilot = null;
    emit({ type: 'die', x, y });
  }

  function win() {
    if (state !== 'playing') return;
    state = 'won';
    turbo = 1;
    autopilot = null;
    acc = 0;
    emit({ type: 'win' });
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
      die(head.x, head.y);
      return;
    }

    const willGrow = Boolean(food && head.x === food.x && head.y === food.y);
    const body = willGrow ? snake : snake.slice(0, -1);
    if (body.some((cell) => cell.x === head.x && cell.y === head.y)) {
      die(head.x, head.y);
      return;
    }

    prevSnake = copyCells(snake);
    snake.unshift(head);

    if (willGrow) {
      apples++;
      score += 10;
      tickMs = Math.max(MIN_TICK, BASE_TICK - apples * 4);
      emit({ type: 'eat', x: head.x, y: head.y, apples, score });
      spawnFood();
      if (apples % 5 === 0) spawnBonus();
    } else {
      snake.pop();
    }

    if (bonus && head.x === bonus.x && head.y === bonus.y) {
      score += 50;
      bonus = null;
      emit({ type: 'bonus', x: head.x, y: head.y, score });
    }

    if (snake.length >= GRID * GRID) win();
  }

  function turn(x, y) {
    if (state === 'ready') start();
    if (state !== 'playing') return false;

    const last = queue.length ? queue[queue.length - 1] : dir;
    if (x === last.x && y === last.y) return false;
    if (x === -last.x && y === -last.y) return false;
    if (queue.length >= 3) return false;

    queue.push({ x, y });
    return true;
  }

  function update(dt) {
    if (state !== 'playing') return;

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

  /** Fast-forward a guaranteed-complete run using the Hamiltonian cycle. */
  function completeBoard(speed = 400) {
    const cycle = buildCycle();
    if (cycle.length !== GRID * GRID) {
      return { ok: false, cycle: cycle.length };
    }

    score = 0;
    apples = 0;
    tickMs = BASE_TICK;
    acc = 0;
    bonus = null;
    queue = [];

    snake = [
      { ...cycle[0] },
      { ...cycle[cycle.length - 1] },
      { ...cycle[cycle.length - 2] },
    ];
    prevSnake = copyCells(snake);
    dir = { x: cycle[1].x - cycle[0].x, y: cycle[1].y - cycle[0].y };
    food = null;
    spawnFood();

    const index = new Map(cycle.map((cell, i) => [`${cell.x},${cell.y}`, i]));
    autopilot = () => {
      const head = snake[0];
      const i = index.get(`${head.x},${head.y}`);
      if (i === undefined) return;
      const next = cycle[(i + 1) % cycle.length];
      dir = { x: next.x - head.x, y: next.y - head.y };
    };

    state = 'playing';
    turbo = Math.max(1, Number(speed) || 400);
    emit({ type: 'start', auto: true });

    return { ok: true, cycle: cycle.length, turbo };
  }

  /** Reset to the attract screen without starting a run. */
  function prepare() {
    resetBoard();
    spawnFood();
    state = 'ready';
  }

  return {
    prepare,
    start,
    pause,
    resume,
    turn,
    update,
    completeBoard,

    get state() { return state; },
    get snake() { return snake; },
    get prevSnake() { return prevSnake; },
    get dir() { return dir; },
    get food() { return food; },
    get bonus() { return bonus; },
    get score() { return score; },
    get apples() { return apples; },
    get tickMs() { return tickMs; },
    get turbo() { return turbo; },
    get alpha() {
      return state === 'playing' || state === 'paused'
        ? Math.min(1, acc / tickMs)
        : 1;
    },
  };
}
