/**
 * js/main.js
 * Vòng lặp game dựng lại: renderer + bloom + IBL, đấu trường, 1 nhân vật DPS điều khiển được,
 * hình nhân luyện công làm mục tiêu, combo đánh thường + chiêu E/Q theo từng hệ.
 * Điều khiển: WASD di chuyển · Space lướt · J/Chuột trái đánh thường · E/Q chiêu · 1-5 đổi hệ · C đổi camera
 * URL: ?elem=fire&cam=close&yaw=0.6&selftest
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

window.THREE = THREE;
// models.js / vfx.js là IIFE dùng THREE toàn cục → nạp sau khi gán window.THREE
await import('./config.js');
await import('./models.js');
await import('./vfx.js');

const Game = window.XianxiaGame;
const CFG = Game.Config;
const K = CFG.CONSTANTS;
const params = new URLSearchParams(location.search);

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
// IBL chỉ cho nhân vật & vũ khí: sàn đấu trường được dựng cho ánh sáng trực tiếp, env toàn cảnh làm nó cháy trắng
const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
Game.envMap = envMap; // vfx.js dùng cho vật liệu nước/băng phản chiếu
function applyEnv(obj, intensity = 0.6) {
  obj.traverse((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      if (m.isMeshStandardMaterial && !m.envMap) {
        m.envMap = envMap;
        m.envMapIntensity = m.userData.envIntensity ?? intensity;
        m.needsUpdate = true;
      }
    }
  });
}

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 400);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.38, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------- world
const arena = Game.Models.createArena(scene);
const vfx = new Game.VFX.VFXManager(scene, document.getElementById('floating-layer'));

function buildDummy() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.82 });
  const straw = new THREE.MeshStandardMaterial({ color: 0xc9a35a, roughness: 0.95 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.9, 16), wood);
  post.position.y = 0.95;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 8, 20), straw);
  body.position.y = 1.35;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), straw);
  head.position.y = 2.0;
  const arms = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 12), wood);
  arms.rotation.z = Math.PI / 2;
  arms.position.y = 1.55;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.14, 28), wood);
  base.position.y = 0.07;
  [post, body, head, arms, base].forEach((m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); });
  return g;
}
const dummy = { root: buildDummy(), lift: 0, hitFlash: 0 };
dummy.root.position.set(0, 0, 6);
scene.add(dummy.root);
const _dummyTarget = new THREE.Vector3();
const dummyTarget = () => _dummyTarget.set(dummy.root.position.x, dummy.root.position.y + 1.3, dummy.root.position.z);

// ---------------------------------------------------------------- player
const player = {
  rig: null,
  elem: CFG.DPS_ORDER.includes(params.get('elem')) ? params.get('elem') : 'fire',
  vel: new THREE.Vector3(),
  yaw: 0,
  lift: 0,
  dashT: 0,
  dashDir: new THREE.Vector3(),
  atkCd: 0,
  combo: 0,
  speedRatio: 0,
};

function setElement(id) {
  if (player.rig) player.rig.dispose();
  vfx.clearAll();
  player.elem = id;
  player.rig = Game.Models.createCharacterModel(CFG.DPS_CHARACTERS[id], false);
  player.rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  applyEnv(player.rig.root);
  scene.add(player.rig.root);
  player.combo = 0;
  updateHud();
}

const _tmpA = new THREE.Vector3();
function faceTarget() {
  const r = player.rig.root.position;
  player.yaw = Math.atan2(dummy.root.position.x - r.x, dummy.root.position.z - r.z);
}

function onDummyHit(color) {
  dummy.hitFlash = 1;
  vfx.spawnFloatingText(dummyTarget().clone().add(_tmpA.set(0, 0.8, 0)), String(80 + Math.floor(Math.random() * 60)), 'damage', color);
}

function basicAttack() {
  if (player.atkCd > 0 || !player.rig) return;
  const rig = player.rig;
  const e = CFG.ELEMENTS[player.elem];
  faceTarget();
  rig.root.rotation.y = player.yaw;
  rig.root.updateMatrixWorld(true);
  rig.setAnimation('attack', K.ATTACK_ANIM, player.combo);
  const tip = rig.getWeaponTipWorldPos(new THREE.Vector3());
  const hit = () => onDummyHit(e.colorInt);
  if (player.elem === 'water') rig.triggerFloatingSwordAttack(dummyTarget(), player.combo);
  if (typeof vfx.spawnDpsBasicAttack === 'function') {
    vfx.spawnDpsBasicAttack(player.elem, player.combo, tip, dummyTarget, hit, rig);
  } else {
    vfx.spawnSlashArc(rig.root.position, player.yaw, e.colorInt, e.secondaryInt, 1, player.combo);
    hit();
  }
  player.combo = (player.combo + 1) % 6;
  player.atkCd = K.ATTACK_COOLDOWN;
  updateHud();
}

function castSkill(key) {
  const rig = player.rig;
  if (!rig) return;
  faceTarget();
  rig.root.rotation.y = player.yaw;
  rig.root.updateMatrixWorld(true);
  const e = CFG.ELEMENTS[player.elem];
  const center = () => rig.getCenterWorldPos(new THREE.Vector3());
  const hit = () => onDummyHit(e.colorInt);
  const lift = { onCasterLift: (y) => { player.lift = y; }, onTargetLift: (y) => { dummy.lift = y; } };
  const cbs = Object.assign({}, lift, {
    onDragonHit: hit, onHandImpact: hit, onBind: hit, onExplode: hit, onTrapHit: hit, onSmallSwordHit: hit, onImpact: hit,
  });
  const tip = rig.getWeaponTipWorldPos(new THREE.Vector3());
  if (key === 'e') {
    rig.setAnimation('castE', 0.6);
    if (player.elem === 'fire') vfx.spawnFireCrescentWave(tip, dummyTarget, hit, 1);
    else if (player.elem === 'lightning') { vfx.spawnLightningZapE(tip, dummyTarget()); hit(); }
    else if (player.elem === 'wood') { vfx.spawnWoodVinesE(dummyTarget(), 2.4, 1); hit(); }
    else if (player.elem === 'water') vfx.spawnWaterWavesE(center, dummyTarget, hit, 1);
    else if (player.elem === 'ice') vfx.spawnIceShardsE(center(), dummyTarget, hit, 1);
  } else {
    rig.setAnimation('castQ', 1.4);
    if (player.elem === 'fire') vfx.spawnFireDragonsUltimate(center, dummyTarget, cbs);
    else if (player.elem === 'lightning') vfx.spawnLightningDragonUltimate(center, dummyTarget, cbs);
    else if (player.elem === 'wood') vfx.spawnWoodTreeQ(center, dummyTarget, 4, cbs);
    else if (player.elem === 'water') vfx.spawnWaterTsunamiQ(dummyTarget, 3, hit);
    else if (player.elem === 'ice') vfx.spawnIcePillarQ(dummyTarget, cbs);
  }
}

// ---------------------------------------------------------------- input
const keys = new Set();
window.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  keys.add(k);
  if (ev.repeat) return;
  if (k === 'j') basicAttack();
  else if (k === 'e' || k === 'q') castSkill(k);
  else if (k === ' ') startDash();
  else if (k === 'c') camState.close = !camState.close;
  else if (k >= '1' && k <= '5') setElement(CFG.DPS_ORDER[Number(k) - 1]);
});
window.addEventListener('keyup', (ev) => keys.delete(ev.key.toLowerCase()));
renderer.domElement.addEventListener('mousedown', (ev) => { if (ev.button === 0) basicAttack(); });
renderer.domElement.addEventListener('wheel', (ev) => {
  camState.dist = THREE.MathUtils.clamp(camState.dist + Math.sign(ev.deltaY) * 0.6, 2.2, 18);
}, { passive: true });

function startDash() {
  if (player.dashT > 0) return;
  const dir = moveInput(_tmpA);
  if (dir.lengthSq() < 1e-4) dir.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  player.dashDir.copy(dir).normalize();
  player.dashT = K.DASH_TIME;
}

const camState = {
  close: params.get('cam') === 'close',
  yaw: params.has('yaw') ? Number(params.get('yaw')) : Math.PI,
  dist: params.get('cam') === 'close' ? 3.6 : 9.5,
  pos: new THREE.Vector3(),
  look: new THREE.Vector3(),
  init: false,
};

// WASD tương đối với hướng camera
function moveInput(out) {
  const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
  const s = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
  const cy = camState.yaw + Math.PI; // hướng nhìn của camera trên mặt sân
  out.set(Math.sin(cy) * f - Math.cos(cy) * s, 0, Math.cos(cy) * f + Math.sin(cy) * s);
  return out.lengthSq() > 1 ? out.normalize() : out;
}

// ---------------------------------------------------------------- HUD
const hud = document.getElementById('hud');
let fpsAcc = 0, fpsFrames = 0, fps = 0;
function updateHud() {
  const e = CFG.ELEMENTS[player.elem];
  hud.innerHTML = `<b>${e.name}</b> <span>(${player.elem})</span><br>combo ${player.combo % 3 + 1}/3 · ${fps} FPS · fx ${vfx.effects.length}` +
    `<div class="keys">WASD · Space · J/Click · E · Q · 1-5 · C</div>`;
}

// ---------------------------------------------------------------- loop
let lastT = performance.now();
let elapsed = 0;

function step(dt) {
  elapsed += dt;
  const rig = player.rig;
  const root = rig.root;

  // di chuyển
  const dir = moveInput(_tmpA);
  const want = dir.multiplyScalar(K.MOVE_SPEED);
  if (player.dashT > 0) {
    player.dashT -= dt;
    want.copy(player.dashDir).multiplyScalar(K.DASH_SPEED);
  }
  const k = 1 - Math.exp(-12 * dt);
  player.vel.lerp(want, k);
  root.position.addScaledVector(player.vel, dt);
  const r = Math.hypot(root.position.x, root.position.z);
  const maxR = K.ARENA_RADIUS - 1;
  if (r > maxR) root.position.multiplyScalar(maxR / r);
  root.position.y = player.lift;

  const spd = Math.hypot(player.vel.x, player.vel.z);
  player.speedRatio = spd / K.MOVE_SPEED;
  if (spd > 0.4 && rig.animState === 'idle') player.yaw = Math.atan2(player.vel.x, player.vel.z);
  let dy = player.yaw - root.rotation.y;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  root.rotation.y += dy * (1 - Math.exp(-14 * dt));

  player.atkCd = Math.max(0, player.atkCd - dt);
  if (keys.has('j') && player.atkCd === 0) basicAttack();

  rig.update(dt, elapsed, {
    speedRatio: player.speedRatio,
    isDashing: player.dashT > 0,
    position: root.position,
    rotation: root.rotation,
  });

  // hình nhân
  dummy.root.position.y += (dummy.lift - dummy.root.position.y) * (1 - Math.exp(-10 * dt));
  dummy.hitFlash = Math.max(0, dummy.hitFlash - dt * 4);
  dummy.root.rotation.z = Math.sin(elapsed * 40) * 0.06 * dummy.hitFlash;

  arena.update(dt, elapsed);
  vfx.update(dt, camera);
}

const _midPos = new THREE.Vector3();
function updateCamera(dt) {
  const root = camState.focus === 'dummy' ? dummy.root
    : camState.focus === 'mid' ? { position: _midPos.lerpVectors(player.rig.root.position, dummy.root.position, 0.5) }
    : player.rig.root;
  const h = camState.close ? 1.45 : 3.6;
  const d = camState.close ? Math.min(camState.dist, 4.5) : camState.dist;
  const target = _tmpA.set(root.position.x, root.position.y + (camState.close ? 1.2 : 1.4), root.position.z);
  const want = new THREE.Vector3(target.x + Math.sin(camState.yaw) * d, target.y + h - 1.2, target.z + Math.cos(camState.yaw) * d);
  const k = camState.init ? 1 - Math.exp(-6 * dt) : 1;
  camState.pos.lerp(want, k);
  camState.look.lerp(target, k);
  camState.init = true;
  camera.position.copy(camState.pos);
  camera.lookAt(camState.look);
}

function frame() {
  const now = performance.now();
  const dt = Math.min((now - lastT) / 1000, 0.05);
  lastT = now;
  step(dt);
  updateCamera(dt);
  composer.render();
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc >= 0.5) { fps = Math.round(fpsFrames / fpsAcc); fpsAcc = 0; fpsFrames = 0; updateHud(); }
  requestAnimationFrame(frame);
}

setElement(player.elem);

// API cho Playwright / kiểm thử
window.__game = {
  THREE, scene, camera, renderer, applyEnv, composer, bloom, vfx, player, dummy,
  setElement, basicAttack, castSkill,
  setCam(yaw, dist, close, focus) { camState.yaw = yaw; if (dist) camState.dist = dist; camState.close = !!close; camState.focus = focus || null; camState.init = false; },
  // tua nhanh mô phỏng theo bước dt cố định (không render) — để chụp khung giữa đòn đánh
  advance(seconds, dt = 1 / 60) { for (let t = 0; t < seconds; t += dt) { step(dt); updateCamera(dt); } },
  // Chụp nhiều khung vào 1 tấm ghép (dev): shots = [{ elem, yaw, dist, close, act: 'j'|'e'|'q'|null, after: giây, crop: 0..1 }]
  capture(shots, cols = 5) {
    const W = 300, H = 380;
    const rows = Math.ceil(shots.length / cols);
    const tile = document.createElement('canvas');
    tile.width = W * Math.min(cols, shots.length); tile.height = H * rows;
    const tx = tile.getContext('2d');
    shots.forEach((s, i) => {
      if (s.elem && s.elem !== player.elem) setElement(s.elem);
      this.setCam(s.yaw ?? 0.55, s.dist ?? 3.6, s.close ?? true, s.focus);
      this.advance(0.6);
      if (s.combo !== undefined) player.combo = s.combo;
      if (s.act === 'j') { player.atkCd = 0; basicAttack(); } else if (s.act) castSkill(s.act);
      if (s.after) this.advance(s.after);
      composer.render();
      const c = renderer.domElement; const cw = c.width, ch = c.height;
      const crop = s.crop ?? 0.42; // phần chiều rộng lấy ở giữa
      const sw = cw * crop, sh = Math.min(ch, sw * H / W);
      tx.drawImage(c, (cw - sw) / 2, (ch - sh) / 2, sw, sh, (i % cols) * W, Math.floor(i / cols) * H, W, H);
    });
    let im = document.getElementById('__tile');
    if (!im) { im = document.createElement('img'); im.id = '__tile'; im.style.cssText = 'position:fixed;left:0;top:0;max-width:100vw;max-height:100vh;z-index:99'; document.body.appendChild(im); }
    im.src = tile.toDataURL('image/png');
    return shots.length;
  },
  hideCapture() { const im = document.getElementById('__tile'); if (im) im.remove(); },
};

if (params.has('selftest')) {
  const { runSelfTest } = await import('./selftest.js');
  runSelfTest(window.__game, Game);
}

requestAnimationFrame(frame);
