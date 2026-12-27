// The home page header: real 3D props you can drag with a physics beam.
// Click a button to spawn one, press Z to undo.
import { icon, hint, $, $$ } from './ui.js';

export const PROPS = { crate: 'Crate', barrel: 'Barrel', melon: 'Melon', tire: 'Tire', cone: 'Cone', plank: 'Plank' };
const BLUE = 0x1173e6;

export async function field(host) {
  const T = await import('../vendor/scene.js');
  if (!host.isConnected) return () => {};
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, small = innerWidth < 760;
  // Without a working graphics card this would crawl, so show a still picture instead.
  let gl;
  try { gl = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }); } catch { host.classList.add('still'); return () => {}; }
  gl.setPixelRatio(Math.min(devicePixelRatio, 2));
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFSoftShadowMap;
  gl.toneMapping = T.NoToneMapping;
  const cv = gl.domElement;
  host.prepend(cv);
  host.insertAdjacentHTML('beforeend', `<div class="spawnbar" role="toolbar" aria-label="Spawn a prop">${Object.entries(PROPS).map(([k, n]) => `<button data-prop="${k}">${n}</button>`).join('')}<button class="undo" aria-label="Undo the last prop" title="Undo (Z)">${icon('undo')}</button></div>`);

  // ---- set: one seamless blue backdrop, lit like a studio
  const scene = new T.Scene();
  scene.background = new T.Color(BLUE);
  const pm = new T.PMREMGenerator(gl);
  scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const cam = new T.PerspectiveCamera(26, 1, 0.1, 100);
  const sun = new T.DirectionalLight(0xfff4e2, 2.5);
  sun.position.set(-5, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -6 });
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, new T.HemisphereLight(0xffffff, 0x1b6fd8, 0.5));
  const floor = new T.Mesh(new T.PlaneGeometry(80, 80), new T.ShadowMaterial({ color: 0x03235a, opacity: 0.42 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // ---- props
  const M = materials(T), G = shapes(T);
  const world = new T.World({ gravity: new T.Vec3(0, -9.8, 0), allowSleep: true });
  world.broadphase = new T.SAPBroadphase(world);
  world.solver.iterations = 14;
  world.defaultContactMaterial.friction = 0.5;
  world.defaultContactMaterial.restitution = 0.12;
  const wall = (x, y, z, rx, ry) => { const b = new T.Body({ mass: 0, shape: new T.GroundPlane() }); b.position.set(x, y, z); b.quaternion.setFromEuler(rx, ry, 0); world.addBody(b); return b; };
  wall(0, 0, 0, -Math.PI / 2, 0);
  wall(0, 0, -3.4, 0, 0);
  wall(0, 0, 2.6, Math.PI, 0);
  const left = wall(-6, 0, 0, 0, Math.PI / 2), right = wall(6, 0, 0, 0, -Math.PI / 2);
  const props = [];

  function spawn(kind, x, y, z, turn = 0) {
    const b = new T.Body({ mass: { crate: 6, barrel: 8, melon: 3, tire: 4, cone: 2, plank: 2 }[kind], sleepSpeedLimit: 0.25, sleepTimeLimit: 0.5, angularDamping: 0.12, linearDamping: 0.03 });
    if (kind === 'crate') b.addShape(new T.Box(new T.Vec3(0.5, 0.5, 0.5)));
    if (kind === 'barrel') b.addShape(new T.Cylinder(0.38, 0.38, 1.12, 18));
    if (kind === 'melon') b.addShape(new T.Sphere(0.33));
    if (kind === 'tire') { const c = new T.Cylinder(0.52, 0.52, 0.3, 20); b.addShape(c); }
    if (kind === 'cone') { b.addShape(new T.Box(new T.Vec3(0.34, 0.035, 0.34)), new T.Vec3(0, -0.42, 0)); b.addShape(new T.Cylinder(0.05, 0.25, 0.86, 12), new T.Vec3(0, 0.02, 0)); }
    if (kind === 'plank') b.addShape(new T.Box(new T.Vec3(1.1, 0.05, 0.15)));
    b.position.set(x, y, z);
    b.quaternion.setFromEuler(kind === 'tire' ? turn && 1.2 : 0, turn, 0);
    world.addBody(b);
    const g = new T.Group();
    for (const [geo, mat] of G[kind]) { const m = new T.Mesh(geo, M[mat]); m.castShadow = true; m.receiveShadow = true; g.add(m); }
    g.userData = { b, kind };
    scene.add(g);
    props.push(g);
    if (props.length > 30) remove(props.shift());
    wake();
    return g;
  }
  function remove(g) { if (held?.g === g) drop(); scene.remove(g); world.removeBody(g.userData.b); }
  function undo() {
    const g = props.pop();
    if (!g) return;
    remove(g);
    props.forEach((p) => p.userData.b.wakeUp());
    hint(`Undone ${PROPS[g.userData.kind]}`, 'undo', 1800);
    wake();
  }

  // ---- physics beam
  let held = null;
  const ray = new T.Raycaster(), ptr = new T.Vector2(), drag = new T.Plane(), hit = new T.Vector3();
  const anchor = new T.Body({ mass: 0, type: 2, collisionFilterGroup: 0, collisionFilterMask: 0 });
  world.addBody(anchor);
  const beams = [[0.055, 0x7fd0ff, 0.35], [0.018, 0xffffff, 1]].map(([r, color, opacity]) => {
    const m = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false }));
    m.userData.r = r; m.visible = false; m.renderOrder = 9;
    scene.add(m);
    return m;
  });
  const glow = new T.PointLight(0x9fdcff, 0, 5);
  scene.add(glow);
  const aim = (e) => { const r = cv.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); ray.setFromCamera(ptr, cam); };
  const pick = (e) => { aim(e); const h = ray.intersectObjects(props, true)[0]; return h && { g: h.object.parent, p: h.point }; };
  function drop() {
    if (held) { world.removeConstraint(held.c); held.g.userData.b.angularDamping = 0.12; }
    held = null; glow.intensity = 0; beams.forEach((b) => { b.visible = false; }); cv.style.cursor = '';
  }
  // Touching a prop drags it. Touching the background still scrolls the page.
  cv.addEventListener('touchstart', (e) => { if (pick(e.touches[0])) e.preventDefault(); }, { passive: false });
  cv.addEventListener('pointerdown', (e) => {
    const h = pick(e);
    if (!h) return;
    cv.setPointerCapture(e.pointerId);
    const b = h.g.userData.b, p = new T.Vec3(h.p.x, h.p.y, h.p.z);
    b.wakeUp();
    b.angularDamping = 0.7;
    drag.setFromNormalAndCoplanarPoint(new T.Vector3(0, 0, 1), h.p);
    anchor.position.copy(p);
    const local = b.pointToLocalFrame(p);
    held = { g: h.g, local, c: new T.PointToPointConstraint(b, local, anchor, new T.Vec3(), b.mass * 45) };
    world.addConstraint(held.c);
    cv.style.cursor = 'grabbing';
    wake();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!held) { if (e.pointerType === 'mouse') cv.style.cursor = pick(e) ? 'grab' : ''; return; }
    aim(e);
    if (ray.ray.intersectPlane(drag, hit)) anchor.position.set(hit.x, Math.max(0.15, hit.y), hit.z);
    held.g.userData.b.wakeUp();
    wake();
  });
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, drop);
  $$('[data-prop]', host).forEach((b) => b.addEventListener('click', () => spawn(b.dataset.prop, mid + (Math.random() - 0.5) * 2.6, 4.6, (Math.random() - 0.5) * 1.2, Math.random() * 3)));
  $('.undo', host).addEventListener('click', undo);
  const onKey = (e) => { if (e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey && !e.target.closest?.('input,textarea,select,dialog')) undo(); };
  addEventListener('keydown', onKey);

  // ---- loop, asleep whenever nothing moves
  let raf = 0, last = 0, alive = true, seen = true, mid = 0;
  function render() {
    for (const g of props) { g.position.copy(g.userData.b.position); g.quaternion.copy(g.userData.b.quaternion); }
    if (held) {
      const q = held.g.userData.b.pointToWorldFrame(held.local), a = new T.Vector3(mid * 0.4, -1.2, 6), z = new T.Vector3(q.x, q.y, q.z);
      const curve = new T.QuadraticBezierCurve3(a, new T.Vector3(anchor.position.x, anchor.position.y, anchor.position.z + 1.5), z);
      for (const b of beams) { b.geometry.dispose(); b.geometry = new T.TubeGeometry(curve, 24, b.userData.r, 8); b.visible = true; }
      glow.position.set(q.x, q.y, q.z + 0.4);
      glow.intensity = 9;
    }
    gl.render(scene, cam);
  }
  function frame(t) {
    raf = 0;
    if (!alive) return;
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    world.step(1 / 90, dt, 6);
    for (const g of [...props]) if (g.userData.b.position.y < -4) { props.splice(props.indexOf(g), 1); remove(g); }
    render();
    if (held || props.some((g) => g.userData.b.sleepState !== 2)) wake(); else last = 0;
  }
  function wake() { if (alive && seen && !raf) raf = requestAnimationFrame(frame); }
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w) return;
    gl.setSize(w, h, false);
    cam.aspect = w / h;
    const phone = w < 760;
    // Aim beside the text on wide screens and below it on phones.
    cam.position.set(0, phone ? 3.4 : 2.7, phone ? 15 : 13);
    cam.lookAt(0, phone ? 2.15 : 1.75, 0);
    cam.updateProjectionMatrix();
    const half = Math.tan((cam.fov / 2) * Math.PI / 180) * cam.position.z * cam.aspect;
    mid = phone ? 0 : half * 0.42;
    left.position.x = -half * (phone ? 0.98 : 0.95);
    right.position.x = half * (phone ? 0.98 : 0.95);
    render();
    props.forEach((p) => p.userData.b.wakeUp());
    wake();
  }
  resize();
  const set = small
    ? [['crate', -0.55, 0.5, 0, 0.12], ['crate', 0.6, 0.5, -0.1, -0.1], ['crate', 0.02, 1.52, 0, 0.3], ['barrel', 1.65, 0.56, 0.1, 0], ['melon', -1.5, 0.33, 0.7, 0.6], ['cone', -1.75, 0.46, -0.4, 0.2]]
    : [['crate', -1.1, 0.5, 0, 0.1], ['crate', 0, 0.5, -0.05, -0.06], ['crate', 1.1, 0.5, 0.05, 0.12], ['crate', -0.5, 1.52, 0, -0.14], ['crate', 0.6, 1.52, 0, 0.2], ['melon', 0.05, 2.36, 0, 0.8], ['barrel', 2.3, 0.56, 0.2, 0], ['barrel', 2.75, 0.56, -0.7, 1], ['tire', -2.15, 0.15, 0.9, 0], ['tire', -2.1, 0.46, 0.86, 0], ['cone', -2.5, 0.46, -0.7, 0.4], ['melon', 1.75, 0.33, 1.2, 2]];
  for (const [k, x, y, z, r] of set) spawn(k, mid + x, y, z, r);
  if (calm) for (let i = 0; i < 90; i++) world.step(1 / 60);
  render();
  host.classList.add('ready');
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = 0; if (seen) wake(); });
  io.observe(host);

  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener('keydown', onKey); pm.dispose(); gl.dispose(); gl.forceContextLoss(); };
}

// ---- surfaces, painted onto small canvases
function paint(T, w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
function materials(T) {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wood = (base, dark) => paint(T, 256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.strokeStyle = dark; g.globalAlpha = rnd(0.04, 0.2); g.lineWidth = rnd(0.5, 2.2); const y = rnd(0, h), k = rnd(-7, 7); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + k, w * 0.6, y - k, w, y + k * 0.4); g.stroke(); }
    for (let i = 0; i < 2; i++) { const x = rnd(30, w - 30), y = rnd(30, h - 30); for (let r = 11; r > 2; r -= 2.5) { g.globalAlpha = 0.25; g.beginPath(); g.ellipse(x, y, r * 1.7, r, 0, 0, 7); g.stroke(); } }
  }, true);
  const steel = paint(T, 512, 256, (g, w, h) => {
    g.fillStyle = '#f2b518'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { g.globalAlpha = rnd(0.05, 0.16); g.fillStyle = Math.random() > 0.5 ? '#8a5a08' : '#ffe08a'; g.fillRect(rnd(0, w), rnd(0, h), rnd(1, 40), rnd(1, 3)); }
    for (let i = 0; i < 26; i++) { g.globalAlpha = rnd(0.35, 0.8); g.fillStyle = '#6b3a1c'; g.beginPath(); g.ellipse(rnd(0, w), Math.random() > 0.5 ? rnd(0, 14) : rnd(h - 14, h), rnd(3, 16), rnd(2, 7), 0, 0, 7); g.fill(); }
  });
  const melon = paint(T, 512, 256, (g, w, h) => {
    g.fillStyle = '#5da03c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 10; i++) { const x = (i + 0.5) * (w / 10); g.fillStyle = '#1f4f1c'; g.globalAlpha = 0.95; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= h; y += 8) g.lineTo(x + 8 + Math.sin(y * 0.09 + i) * 5 + rnd(-3, 3), y); for (let y = h; y >= 0; y -= 8) g.lineTo(x - 8 + Math.sin(y * 0.09 + i) * 5 + rnd(-3, 3), y); g.fill(); }
  });
  const S = (o) => new T.MeshStandardMaterial({ roughness: 0.7, ...o });
  return {
    wood: S({ map: wood('#c08a4c', '#5b3313') }), frame: S({ map: wood('#94602f', '#3d210b'), roughness: 0.75 }),
    steel: S({ map: steel, roughness: 0.38, metalness: 0.15 }), lid: S({ color: 0xd59b0d, roughness: 0.42, metalness: 0.2 }), dark: S({ color: 0x24282c, roughness: 0.5 }),
    melon: new T.MeshPhysicalMaterial({ map: melon, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }), stem: S({ color: 0x6b5a2e }),
    rubber: S({ color: 0x1d1f21, roughness: 0.88 }), cone: S({ color: 0xff5a1f, roughness: 0.5 }), white: S({ color: 0xf6f6f2, roughness: 0.45 }),
  };
}
function shapes(T) {
  const merge = (l) => T.mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)));
  const slab = (w, h, d, x, y, z, r = 0.014) => new T.RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z);
  const boards = [], frame = [];
  for (let i = 0; i < 5; i++) {
    const o = (-0.36 + 0.18 * i);
    for (const s of [-1, 1]) boards.push(slab(0.168, 0.94, 0.05, o, 0, s * 0.44), slab(0.05, 0.94, 0.168, s * 0.44, 0, o), slab(0.168, 0.05, 0.94, o, s * 0.44, 0));
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    frame.push(slab(0.15, 1, 0.07, a * 0.425, 0, b * 0.468), slab(0.07, 1, 0.15, a * 0.468, 0, b * 0.425));
    frame.push(slab(1, 0.15, 0.07, 0, a * 0.425, b * 0.468), slab(0.07, 0.15, 1, b * 0.468, a * 0.425, 0));
    frame.push(slab(1, 0.07, 0.15, 0, a * 0.468, b * 0.425), slab(0.15, 0.07, 1, a * 0.425, b * 0.468, 0));
  }
  const V = (x, y) => new T.Vector2(x, y), R = 0.375, rib = [];
  for (const y of [-0.19, 0.19]) rib.push(V(R, y - 0.03), V(R + 0.018, y - 0.012), V(R + 0.018, y + 0.012), V(R, y + 0.03));
  const drum = new T.LatheGeometry([V(R, -0.53), ...rib, V(R, 0.53)], 48);
  const tread = [new T.TorusGeometry(0.385, 0.145, 20, 56).scale(1, 1, 1).rotateX(Math.PI / 2)];
  for (let i = 0; i < 32; i++) tread.push(new T.BoxGeometry(0.045, 0.2, 0.05).translate(0.512, 0, 0).rotateY((i / 32) * Math.PI * 2));
  const cone = (y0, y1) => { const r = (y) => 0.235 - (y + 0.39) * 0.232; return new T.LatheGeometry([V(r(y0), y0), V(r(y1), y1)], 40); };
  return {
    crate: [[merge(boards), 'wood'], [merge(frame), 'frame']],
    barrel: [[drum, 'steel'], [merge([-1, 1].flatMap((s) => [new T.TorusGeometry(R + 0.004, 0.018, 10, 48).rotateX(Math.PI / 2).translate(0, s * 0.54, 0), new T.CylinderGeometry(R, R, 0.02, 48).translate(0, s * 0.52, 0)])), 'lid'], [new T.CylinderGeometry(0.05, 0.05, 0.03, 20).translate(0.2, 0.54, 0), 'dark']],
    melon: [[new T.SphereGeometry(0.33, 40, 28), 'melon'], [new T.CylinderGeometry(0.012, 0.02, 0.07, 8).translate(0, 0.35, 0), 'stem']],
    tire: [[merge(tread), 'rubber']],
    cone: [[merge([slab(0.68, 0.06, 0.68, 0, -0.425, 0, 0.028), cone(-0.39, -0.12), cone(0.08, 0.2), cone(0.32, 0.45), new T.CylinderGeometry(0.04, 0.04, 0.01, 24).translate(0, 0.45, 0)]), 'cone'], [merge([cone(-0.12, 0.08), cone(0.2, 0.32)]), 'white']],
    plank: [[slab(2.2, 0.1, 0.3, 0, 0, 0, 0.02), 'wood']],
  };
}
