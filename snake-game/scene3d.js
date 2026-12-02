/**
 * Snake 3D - rendering layer.
 *
 * Builds one Three.js scene: a floating neon board, an instanced snake with
 * a proper head and eyes, glowing pickups, 3D sparks, and an orbit camera.
 * All game state comes in through render(); nothing here mutates the rules.
 */

import * as THREE from './vendor/three.module.min.js';
import { GRID, BONUS_MS } from './core.js';

const HALF = (GRID - 1) / 2;
const MAX_SEGMENTS = GRID * GRID;
const MAX_SPARKS = 900;

const BOARD_SIZE = GRID + 1.1;
const BOARD_HALF = BOARD_SIZE / 2;

const COLOR = {
  background: 0x05080f,
  head: 0x3fd472,
  headEmissive: 0x109a4c,
  bodyNear: 0x4ade80,
  bodyFar: 0x0a5d36,
  food: 0xff3355,
  bonus: 0xffc13d,
  rim: 0x1fa87a,
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function canvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeGridTexture() {
  return canvasTexture(1024, (ctx, size) => {
    ctx.fillStyle = '#071019';
    ctx.fillRect(0, 0, size, size);

    const cell = size / GRID;
    ctx.fillStyle = 'rgba(94, 240, 138, 0.07)';
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if ((x + y) % 2 === 0) ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }

    ctx.strokeStyle = 'rgba(110, 255, 168, 0.34)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= GRID; i++) {
      const p = Math.round(i * cell) + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
    ctx.lineWidth = 7;
    ctx.strokeRect(3, 3, size - 6, size - 6);
  });
}

function makeGlowTexture() {
  return canvasTexture(256, (ctx, size) => {
    const r = size / 2;
    const gradient = ctx.createRadialGradient(r, r, 0, r, r, r);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.22, 'rgba(255,255,255,0.6)');
    gradient.addColorStop(0.55, 'rgba(255,255,255,0.16)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
}

function cellX(x) {
  return x - HALF;
}

function cellZ(y) {
  return y - HALF;
}

export function createScene3D(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLOR.background);
  scene.fog = new THREE.FogExp2(COLOR.background, 0.011);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 220);

  const glowTexture = makeGlowTexture();
  glowTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  /* ---------------- lights ---------------- */

  scene.add(new THREE.HemisphereLight(0x9fe8ff, 0x081a12, 0.72));

  const fillLight = new THREE.DirectionalLight(0x8fe7ff, 0.5);
  fillLight.position.set(-8, 14, 22);
  scene.add(fillLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
  keyLight.position.set(11, 26, 10);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -18;
  keyLight.shadow.camera.right = 18;
  keyLight.shadow.camera.top = 18;
  keyLight.shadow.camera.bottom = -18;
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 70;
  keyLight.shadow.bias = -0.0008;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const coolRim = new THREE.PointLight(0x38bdf8, 120, 46, 2);
  coolRim.position.set(-15, 12, -13);
  scene.add(coolRim);

  const warmRim = new THREE.PointLight(0x5ef08a, 90, 46, 2);
  warmRim.position.set(15, 10, 14);
  scene.add(warmRim);

  /* ---------------- board ---------------- */

  const board = new THREE.Group();
  scene.add(board);

  const baseMaterial = new THREE.MeshStandardMaterial({
    color: 0x0c1a2b,
    roughness: 0.7,
    metalness: 0.45,
  });
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(BOARD_SIZE, 0.9, BOARD_SIZE),
    baseMaterial
  );
  base.position.y = -0.5;
  base.castShadow = true;
  base.receiveShadow = true;
  board.add(base);

  const gridTexture = makeGridTexture();
  gridTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(GRID, GRID),
    new THREE.MeshStandardMaterial({
      map: gridTexture,
      emissive: 0x2f9f75,
      emissiveMap: gridTexture,
      emissiveIntensity: 0.75,
      roughness: 0.88,
      metalness: 0.12,
    })
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = 0.002;
  surface.receiveShadow = true;
  board.add(surface);

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: 0x0d2a25,
    emissive: COLOR.rim,
    emissiveIntensity: 1.55,
    roughness: 0.35,
    metalness: 0.65,
  });
  const rimLong = new THREE.BoxGeometry(BOARD_SIZE, 0.16, 0.16);
  for (const [px, pz, rot] of [
    [0, BOARD_HALF, 0],
    [0, -BOARD_HALF, 0],
    [BOARD_HALF, 0, Math.PI / 2],
    [-BOARD_HALF, 0, Math.PI / 2],
  ]) {
    const rim = new THREE.Mesh(rimLong, rimMaterial);
    rim.position.set(px, 0.05, pz);
    rim.rotation.y = rot;
    board.add(rim);
  }

  const cornerMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b2233,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
    roughness: 0.3,
    metalness: 0.6,
  });
  const cornerGeometry = new THREE.BoxGeometry(0.3, 0.55, 0.3);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(cornerGeometry, cornerMaterial);
      post.position.set(sx * BOARD_HALF, 0.1, sz * BOARD_HALF);
      board.add(post);
    }
  }

  // Soft pool of light under the floating board.
  const underGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_SIZE * 2.4, BOARD_SIZE * 2.4),
    new THREE.MeshBasicMaterial({
      map: glowTexture,
      color: 0x1f8f6a,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  underGlow.rotation.x = -Math.PI / 2;
  underGlow.position.y = -1.35;
  scene.add(underGlow);

  /* ---------------- snake ---------------- */

  // One continuous tube rebuilt each frame from the body centreline. A single
  // mesh gives a smooth, unbroken snake instead of a string of beads.
  const TUBE_RADIAL = 12;
  const TUBE_RINGS = MAX_SEGMENTS * 2 + 2;
  const TUBE_VERTS = TUBE_RINGS * TUBE_RADIAL;

  const bodyGeometry = new THREE.BufferGeometry();
  const bodyPositions = new Float32Array(TUBE_VERTS * 3);
  const bodyNormals = new Float32Array(TUBE_VERTS * 3);
  const bodyColors = new Float32Array(TUBE_VERTS * 3);

  {
    const index = [];
    for (let ring = 0; ring < TUBE_RINGS - 1; ring++) {
      const a = ring * TUBE_RADIAL;
      const b = (ring + 1) * TUBE_RADIAL;
      for (let k = 0; k < TUBE_RADIAL; k++) {
        const k2 = (k + 1) % TUBE_RADIAL;
        index.push(a + k, b + k, b + k2);
        index.push(a + k, b + k2, a + k2);
      }
    }
    bodyGeometry.setIndex(index);
  }

  bodyGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(bodyPositions, 3).setUsage(THREE.DynamicDrawUsage)
  );
  bodyGeometry.setAttribute(
    'normal',
    new THREE.BufferAttribute(bodyNormals, 3).setUsage(THREE.DynamicDrawUsage)
  );
  bodyGeometry.setAttribute(
    'color',
    new THREE.BufferAttribute(bodyColors, 3).setUsage(THREE.DynamicDrawUsage)
  );

  const bodyMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.12,
    emissive: 0x0d7a46,
    emissiveIntensity: 0.6,
  });

  const bodyMesh = new THREE.Mesh(bodyGeometry, bodyMaterial);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = false;
  bodyMesh.frustumCulled = false;
  scene.add(bodyMesh);

  const head = new THREE.Group();
  scene.add(head);

  const headMaterial = new THREE.MeshStandardMaterial({
    color: 0x35c96e,
    emissive: 0x0f9d4e,
    emissiveIntensity: 0.55,
    roughness: 0.5,
    metalness: 0.05,
  });
  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 26, 20),
    headMaterial
  );
  headMesh.scale.set(1.02, 0.88, 1.22);
  headMesh.castShadow = true;
  headMesh.receiveShadow = false;
  head.add(headMesh);

  const eyeWhiteMaterial = new THREE.MeshStandardMaterial({
    color: 0xf4fff8,
    emissive: 0x8fffb8,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });
  const pupilMaterial = new THREE.MeshBasicMaterial({ color: 0x06140c });
  const eyeGeometry = new THREE.SphereGeometry(0.135, 14, 10);
  const pupilGeometry = new THREE.SphereGeometry(0.08, 12, 8);
  const eyes = [];

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeometry, eyeWhiteMaterial);
    eye.position.set(side * 0.24, 0.36, 0.26);
    head.add(eye);

    const pupil = new THREE.Mesh(pupilGeometry, pupilMaterial);
    pupil.position.set(side * 0.24, 0.45, 0.3);
    head.add(pupil);
    eyes.push({ pupil });
  }

  // Forked tongue that flicks out every couple of seconds.
  const tongue = new THREE.Group();
  const tongueMaterial = new THREE.MeshBasicMaterial({ color: 0xff4d6d });
  const tongueBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.03, 0.32),
    tongueMaterial
  );
  tongueBase.position.z = 0.16;
  tongue.add(tongueBase);
  for (const side of [-1, 1]) {
    const prong = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.03, 0.2),
      tongueMaterial
    );
    prong.position.set(side * 0.06, 0, 0.38);
    prong.rotation.y = side * 0.35;
    tongue.add(prong);
  }
  tongue.position.set(0, -0.06, 0.58);
  tongue.visible = false;
  head.add(tongue);

  const headGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x5ef08a,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  headGlow.scale.set(1.7, 1.7, 1);
  headGlow.position.y = 0.1;
  head.add(headGlow);

  const headLight = new THREE.PointLight(0x5ef08a, 2.4, 6, 2);
  headLight.position.set(0, 0.9, 0);
  head.add(headLight);

  /* ---------------- pickups ---------------- */

  function makePickup({ color, emissive, radius, glowScale, lightIntensity }) {
    const group = new THREE.Group();
    group.visible = false;

    const material = new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: 1.7,
      roughness: 0.24,
      metalness: 0.25,
    });
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 2), material);
    mesh.castShadow = true;
    mesh.position.y = 0.62;
    group.add(mesh);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: emissive,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glow.scale.set(glowScale, glowScale, 1);
    glow.position.y = 0.62;
    group.add(glow);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.54, 40),
      new THREE.MeshBasicMaterial({
        color: emissive,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.015;
    group.add(ring);

    const light = new THREE.PointLight(emissive, lightIntensity, 8, 2);
    light.position.y = 1;
    group.add(light);

    scene.add(group);
    return { group, mesh, material, glow, ring, light };
  }

  const food = makePickup({
    color: 0xff8fa3,
    emissive: 0xff2d55,
    radius: 0.34,
    glowScale: 2.8,
    lightIntensity: 22,
  });

  // Small leaf on top of the apple.
  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0x6ee7a0,
      emissive: 0x1f8f55,
      emissiveIntensity: 0.7,
      roughness: 0.5,
    })
  );
  leaf.scale.set(1.5, 0.35, 0.7);
  leaf.position.set(0.1, 0.42, 0.03);
  leaf.rotation.z = -0.5;
  food.mesh.add(leaf);

  const bonus = makePickup({
    color: 0xffe7a3,
    emissive: 0xffb703,
    radius: 0.42,
    glowScale: 3.2,
    lightIntensity: 26,
  });
  bonus.mesh.geometry = new THREE.OctahedronGeometry(0.42, 0);
  bonus.mesh.material.metalness = 0.65;

  const bonusHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.72, 0.035, 10, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  bonusHalo.position.y = 0.62;
  bonus.group.add(bonusHalo);

  const bonusTimer = new THREE.Mesh(
    new THREE.RingGeometry(0.66, 0.74, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  bonusTimer.rotation.x = -Math.PI / 2;
  bonusTimer.position.y = 0.02;
  bonus.group.add(bonusTimer);

  /* ---------------- sparks ---------------- */

  const sparkGeometry = new THREE.BufferGeometry();
  const sparkPositions = new Float32Array(MAX_SPARKS * 3);
  const sparkColors = new Float32Array(MAX_SPARKS * 3);
  sparkGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(sparkPositions, 3).setUsage(THREE.DynamicDrawUsage)
  );
  sparkGeometry.setAttribute(
    'color',
    new THREE.BufferAttribute(sparkColors, 3).setUsage(THREE.DynamicDrawUsage)
  );
  sparkGeometry.setDrawRange(0, 0);

  const sparkMaterial = new THREE.PointsMaterial({
    size: 0.3,
    map: glowTexture,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const sparkPoints = new THREE.Points(sparkGeometry, sparkMaterial);
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);

  const sparks = [];
  const tmpColor = new THREE.Color();

  function burst(gridX, gridY, color, count = 16, power = 1) {
    tmpColor.set(color);
    const room = MAX_SPARKS - sparks.length;
    const n = Math.min(count, room);
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (1.6 + Math.random() * 5.2) * power;
      sparks.push({
        x: cellX(gridX) + (Math.random() - 0.5) * 0.55,
        y: 0.55 + Math.random() * 0.3,
        z: cellZ(gridY) + (Math.random() - 0.5) * 0.55,
        vx: Math.cos(angle) * speed,
        vy: 2.2 + Math.random() * 4.4 * power,
        vz: Math.sin(angle) * speed,
        life: 1,
        decay: 1 / (0.55 + Math.random() * 0.55),
        r: tmpColor.r,
        g: tmpColor.g,
        b: tmpColor.b,
      });
    }
  }

  function updateSparks(dt) {
    const seconds = dt / 1000;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i];
      spark.life -= seconds * spark.decay;
      if (spark.life <= 0) {
        sparks[i] = sparks[sparks.length - 1];
        sparks.pop();
        continue;
      }
      spark.x += spark.vx * seconds;
      spark.y += spark.vy * seconds;
      spark.z += spark.vz * seconds;
      spark.vy -= 11 * seconds;
      spark.vx *= 0.985;
      spark.vz *= 0.985;
    }

    for (let i = 0; i < sparks.length; i++) {
      const spark = sparks[i];
      const fade = spark.life * spark.life;
      const p = i * 3;
      sparkPositions[p] = spark.x;
      sparkPositions[p + 1] = spark.y;
      sparkPositions[p + 2] = spark.z;
      sparkColors[p] = spark.r * fade;
      sparkColors[p + 1] = spark.g * fade;
      sparkColors[p + 2] = spark.b * fade;
    }

    sparkGeometry.setDrawRange(0, sparks.length);
    sparkGeometry.attributes.position.needsUpdate = true;
    sparkGeometry.attributes.color.needsUpdate = true;
  }

  /* ---------------- camera ---------------- */

  const cam = {
    theta: 0,
    phi: 0.84,
    radius: 33,
    follow: false,
    target: new THREE.Vector3(0, 0, 2.2),
    desired: new THREE.Vector3(0, 0, 2.2),
  };

  const HOME = { theta: 0, phi: 0.84, radius: 33 };
  const HOME_TARGET = new THREE.Vector3(0, 0, 2.2);
  let shake = 0;
  let dragging = false;
  let headYaw = 0;

  const pointers = new Map();

  function pointerList() {
    return [...pointers.values()];
  }

  function touchMetrics() {
    const touches = pointerList().filter((p) => p.type === 'touch');
    if (touches.length < 2) return null;
    const [a, b] = touches;
    return {
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      dist: Math.hypot(a.x - b.x, a.y - b.y),
    };
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      type: event.pointerType,
    });
    if (event.pointerType === 'mouse') {
      dragging = true;
      canvas.style.cursor = 'grabbing';
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* capture is optional */
      }
    }
  }

  function onPointerMove(event) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;

    const before = touchMetrics();
    pointer.x = event.clientX;
    pointer.y = event.clientY;

    if (pointer.type === 'mouse' && dragging) {
      cam.theta -= event.movementX * 0.006;
      cam.phi = clamp(cam.phi - event.movementY * 0.005, 0.2, 1.3);
      return;
    }

    if (pointer.type === 'touch') {
      const after = touchMetrics();
      if (before && after) {
        cam.theta -= (after.cx - before.cx) * 0.01;
        cam.phi = clamp(cam.phi - (after.cy - before.cy) * 0.008, 0.2, 1.3);
        if (before.dist > 0) {
          cam.radius = clamp(cam.radius * (before.dist / after.dist), 22, 74);
        }
      }
    }
  }

  function onPointerUp(event) {
    pointers.delete(event.pointerId);
    if (event.pointerType === 'mouse') {
      dragging = false;
      canvas.style.cursor = 'grab';
    }
  }

  function onWheel(event) {
    event.preventDefault();
    cam.radius = clamp(cam.radius * (1 + event.deltaY * 0.0012), 22, 74);
  }

  function onDoubleClick() {
    resetCamera();
  }

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', onDoubleClick);

  function updateCamera(dt, now, headWorld) {
    if (cam.follow && headWorld) {
      cam.desired.set(headWorld.x, 0, headWorld.z);
    } else {
      cam.desired.copy(HOME_TARGET);
    }
    cam.target.lerp(cam.desired, 1 - Math.exp(-dt * 3.5));

    const breathing = shake > 0.001 ? 0 : Math.sin(now * 0.0011) * 0.3;
    const spherical = new THREE.Spherical(cam.radius, cam.phi, cam.theta);
    camera.position.setFromSpherical(spherical).add(cam.target);
    camera.position.y += breathing;

    if (shake > 0.001) {
      const amp = shake * 0.9;
      camera.position.x += (Math.random() * 2 - 1) * amp;
      camera.position.y += (Math.random() * 2 - 1) * amp;
      camera.position.z += (Math.random() * 2 - 1) * amp;
      shake = Math.max(0, shake - dt / 500);
    }

    camera.lookAt(cam.target);
  }

  function resetCamera() {
    cam.theta = HOME.theta;
    cam.phi = HOME.phi;
    cam.radius = HOME.radius;
    cam.follow = false;
    cam.desired.copy(HOME_TARGET);
  }

  function setFollow(follow) {
    cam.follow = Boolean(follow);
    if (cam.follow) {
      cam.radius = Math.min(cam.radius, 31);
    } else {
      cam.radius = Math.max(cam.radius, HOME.radius);
      cam.desired.copy(HOME_TARGET);
    }
    return cam.follow;
  }

  /* ---------------- per-frame updates ---------------- */

  const nearColor = new THREE.Color(COLOR.bodyNear);
  const farColor = new THREE.Color(COLOR.bodyFar);
  const ringColor = new THREE.Color();
  const UP = new THREE.Vector3(0, 1, 0);
  const ringPoints = [];
  let lastLength = -1;

  function interpolate(cell, prev, alpha) {
    return {
      x: prev.x + (cell.x - prev.x) * alpha,
      y: prev.y + (cell.y - prev.y) * alpha,
    };
  }

  function updateSnake(snapshot, now) {
    const { snake, prevSnake, alpha, dir } = snapshot;
    const count = snake.length;
    if (!count) return null;

    // Centreline in world space, one node per body cell.
    ringPoints.length = 0;
    for (let i = 0; i < count; i++) {
      const cell = snake[i];
      const prev = prevSnake[Math.min(i, prevSnake.length - 1)] || cell;
      const point = interpolate(cell, prev, alpha);
      ringPoints.push({
        x: cellX(point.x),
        y: 0.46 + Math.sin(now * 0.004 - i * 0.34) * 0.045,
        z: cellZ(point.y),
      });
    }

    // Insert a rounded midpoint between every pair of cells so corners curve
    // instead of kinking at 90 degrees.
    const centre = [];
    for (let i = 0; i < ringPoints.length; i++) {
      centre.push(ringPoints[i]);
      if (i < ringPoints.length - 1) {
        const a = ringPoints[i];
        const b = ringPoints[i + 1];
        centre.push({
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          z: (a.z + b.z) / 2,
        });
      }
    }
    if (centre.length === 1) centre.push({ ...centre[0] });

    const rings = Math.min(centre.length, TUBE_RINGS);
    const tangent = new THREE.Vector3();
    const side = new THREE.Vector3();

    for (let j = 0; j < rings; j++) {
      const here = centre[j];
      const before = centre[Math.max(0, j - 1)];
      const after = centre[Math.min(rings - 1, j + 1)];
      tangent.set(after.x - before.x, 0, after.z - before.z);
      if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
      tangent.normalize();
      side.crossVectors(UP, tangent).normalize();

      const t = rings <= 1 ? 0 : j / (rings - 1);
      let radius = 0.4 * (1 - 0.5 * t);
      // Neck: pinch the tube where it meets the head so the head reads clearly.
      const neck = Math.min(1, j / 2.5);
      radius *= 0.7 + 0.3 * neck;
      if (j === rings - 1) radius *= 0.5;

      const vBase = j * TUBE_RADIAL;
      for (let k = 0; k < TUBE_RADIAL; k++) {
        const angle = (k / TUBE_RADIAL) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const nx = side.x * cos;
        const ny = sin;
        const nz = side.z * cos;

        const v = (vBase + k) * 3;
        bodyPositions[v] = here.x + nx * radius;
        bodyPositions[v + 1] = here.y + ny * radius;
        bodyPositions[v + 2] = here.z + nz * radius;
        bodyNormals[v] = nx;
        bodyNormals[v + 1] = ny;
        bodyNormals[v + 2] = nz;
      }
    }

    if (count !== lastLength) {
      for (let j = 0; j < rings; j++) {
        const t = rings <= 1 ? 0 : j / (rings - 1);
        ringColor.copy(nearColor).lerp(farColor, t * t * 0.8 + t * 0.2);
        for (let k = 0; k < TUBE_RADIAL; k++) {
          const v = (j * TUBE_RADIAL + k) * 3;
          bodyColors[v] = ringColor.r;
          bodyColors[v + 1] = ringColor.g;
          bodyColors[v + 2] = ringColor.b;
        }
      }
      bodyGeometry.attributes.color.needsUpdate = true;
      lastLength = count;
    }

    bodyGeometry.attributes.position.needsUpdate = true;
    bodyGeometry.attributes.normal.needsUpdate = true;
    bodyGeometry.setDrawRange(0, (rings - 1) * TUBE_RADIAL * 6);

    const headCell = snake[0];
    const headPrev = prevSnake[0] || headCell;
    const headPoint = interpolate(headCell, headPrev, alpha);
    const targetYaw = Math.atan2(dir.x, dir.y);
    let delta = targetYaw - headYaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    headYaw += delta * 0.35;

    const headBob = Math.sin(now * 0.004) * 0.05;
    head.position.set(
      cellX(headPoint.x) + dir.x * 0.3,
      0.62 + headBob,
      cellZ(headPoint.y) + dir.y * 0.3
    );
    head.rotation.y = headYaw;

    const dead = snapshot.state === 'over';
    headMaterial.color.setHex(dead ? 0xffc2cc : COLOR.head);
    headMaterial.emissive.setHex(dead ? 0xff3355 : COLOR.headEmissive);
    for (const eye of eyes) {
      eye.pupil.scale.y = dead ? 0.3 : 1;
    }

    const tongueCycle = (now % 2600) / 2600;
    const flick = tongueCycle < 0.14 ? Math.sin((tongueCycle / 0.14) * Math.PI) : 0;
    tongue.visible = !dead && flick > 0.04;
    tongue.scale.z = Math.max(0.001, flick);

    return { x: cellX(headPoint.x), z: cellZ(headPoint.y) };
  }

  function updateFood(snapshot, now) {
    if (!snapshot.food) {
      food.group.visible = false;
      return;
    }
    food.group.visible = true;
    food.group.position.set(cellX(snapshot.food.x), 0, cellZ(snapshot.food.y));
    const pulse = 1 + Math.sin(now * 0.005) * 0.08;
    food.mesh.rotation.y = now * 0.0012;
    food.mesh.position.y = 0.62 + Math.sin(now * 0.0035) * 0.09;
    food.mesh.scale.setScalar(pulse);
    food.glow.scale.setScalar(2.8 * pulse);
    food.ring.rotation.z = now * 0.0006;
    food.ring.scale.setScalar(1 + Math.sin(now * 0.004) * 0.05);
  }

  function updateBonus(snapshot, now) {
    if (!snapshot.bonus) {
      bonus.group.visible = false;
      return;
    }
    const { bonus: pickup } = snapshot;
    bonus.group.visible = true;
    bonus.group.position.set(cellX(pickup.x), 0, cellZ(pickup.y));

    const hover = 0.62 + Math.sin(now * 0.0045) * 0.12;
    bonus.mesh.position.y = hover;
    bonus.glow.position.y = hover;
    bonus.mesh.rotation.y = now * 0.0026;
    bonus.mesh.rotation.x = Math.sin(now * 0.0016) * 0.35;
    bonusHalo.position.y = hover;
    bonusHalo.rotation.x = Math.PI / 2 + Math.sin(now * 0.0018) * 0.5;
    bonusHalo.rotation.y = now * 0.003;

    const remain = clamp(pickup.ttl / BONUS_MS, 0, 1);
    bonusTimer.scale.setScalar(0.35 + remain * 0.65);
    bonus.glow.material.opacity = remain < 0.2 ? 0.45 + Math.sin(now * 0.03) * 0.3 : 0.9;
  }

  /* ---------------- public ---------------- */

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function render(snapshot, dt, now) {
    const headWorld = updateSnake(snapshot, now);
    updateFood(snapshot, now);
    updateBonus(snapshot, now);
    updateSparks(dt);
    updateCamera(dt, now, headWorld);
    renderer.render(scene, camera);
  }

  function celebrate() {
    for (let i = 0; i < 22; i++) {
      burst(
        Math.floor(Math.random() * GRID),
        Math.floor(Math.random() * GRID),
        i % 2 ? '#ffd166' : '#5ef08a',
        12,
        1.4
      );
    }
  }

  return {
    render,
    resize,
    burst,
    celebrate,
    shake(strength = 1) {
      shake = Math.max(shake, strength);
    },
    resetCamera,
    setFollow,
    isFollowing: () => cam.follow,
  };
}
