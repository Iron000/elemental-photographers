import * as THREE from 'three';
import { OrbitControls } from './lib/controls/OrbitControls.js';
import { EffectComposer } from './lib/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/postprocessing/OutputPass.js';

const NS = window.NS;
const stage = document.getElementById('stage3d');
const canvas = document.getElementById('c3d');
const tip = document.getElementById('tip3d');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// map pixel -> world
const W = (x, y) => new THREE.Vector3((x - 610) / 36, 0, (y - 330) / 36);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x070b2a, 0.008);
const camera = new THREE.PerspectiveCamera(42, 2, 0.1, 400);
const HOME = { pos: new THREE.Vector3(0, 30, 16), target: new THREE.Vector3(0, 0, 0.5) };
camera.position.copy(HOME.pos);

const controls = new OrbitControls(camera, canvas);
controls.target.copy(HOME.target);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 8;
controls.maxDistance = 48;
controls.maxPolarAngle = Math.PI * 0.44;
controls.autoRotate = false;
controls.autoRotateSpeed = 0.35;
controls.enablePan = true;
controls.screenSpacePanning = false;
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }; // 1 finger moves the map, 2 fingers tilt/turn + pinch zoom

// lights
scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x2a2040, 1.1));
const moon = new THREE.DirectionalLight(0xb9c8ff, 1.1);
moon.position.set(-14, 26, -10);
moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024);
Object.assign(moon.shadow.camera, { left: -24, right: 24, top: 16, bottom: -16, near: 1, far: 70 });
scene.add(moon);
const warm = new THREE.PointLight(0xffb35c, 10, 30, 1.6);
warm.position.set(4, 6, 4);
scene.add(warm);

// ---------- ground: the festival's own map, laid on a slab ----------
const IW = 1280, IH = 580;
const x0 = W(0, 0).x, x1 = W(IW, 0).x, z0 = W(0, 0).z, z1 = W(0, IH).z, r = 1.1;
const shape = new THREE.Shape();
{ const L = x0, Rr = x1, T = -z0, B = -z1; // shape y = -world z
  shape.moveTo(L + r, B); shape.lineTo(Rr - r, B); shape.quadraticCurveTo(Rr, B, Rr, B + r); shape.lineTo(Rr, T - r);
  shape.quadraticCurveTo(Rr, T, Rr - r, T); shape.lineTo(L + r, T); shape.quadraticCurveTo(L, T, L, T - r); shape.lineTo(L, B + r); shape.quadraticCurveTo(L, B, L + r, B); }
const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 3, curveSegments: 12 });
slabGeo.rotateX(-Math.PI / 2); slabGeo.translate(0, -1.85, 0);
const slab = new THREE.Mesh(slabGeo, [new THREE.MeshStandardMaterial({ color: 0x14183f }), new THREE.MeshStandardMaterial({ color: 0x3a2f78, roughness: 0.6, emissive: 0x241a66, emissiveIntensity: 0.8 })]);
scene.add(slab);
const tex = new THREE.TextureLoader().load('map.jpg');
tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : 1;
const topGeo = new THREE.ShapeGeometry(shape, 12); topGeo.rotateX(-Math.PI / 2);
{ const pos = topGeo.attributes.position, uv = topGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - x0) / (x1 - x0), 1 - (pos.getZ(i) - z0) / (z1 - z0)); uv.needsUpdate = true; }
const ground = new THREE.Mesh(topGeo, new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6, roughness: 1 }));
ground.position.y = 0.02; ground.receiveShadow = true; scene.add(ground);
const rimGlow = new THREE.Mesh(new THREE.ShapeGeometry(shape, 12), new THREE.MeshBasicMaterial({ color: 0x4f7dff, transparent: true, opacity: 0.12 }));
rimGlow.rotateX(-Math.PI / 2); rimGlow.scale.set(1.03, 1.06, 1); rimGlow.position.y = -2.3; scene.add(rimGlow);

const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(42);
const tmp = new THREE.Object3D();
const std = (c, e = 0, ei = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: ei, roughness: 0.8, flatShading: true, ...extra });
const put = (m, x, y, h = 0, ry = 0) => { m.position.copy(W(x, y)).setY(h); m.rotation.y = ry; m.castShadow = true; scene.add(m); return m; };

// buildings where the map draws them
const roofMat = std(0xa85a2a), wallMat = std(0xf0d6a2, 0x5a3a10, 0.15), goldMat = std(0xffcc44, 0x8a5a00, 0.35, { metalness: 0.6, roughness: 0.35 });
function pavilion(x, y, w, d, ry = 0, tiers = 1) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.55, d), wallMat); base.position.y = 0.28; base.castShadow = true; g.add(base);
  for (let k = 0; k < tiers; k++) {
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.72, 0.75 - k * 0.12, 4, 1), roofMat);
    roof.rotation.y = Math.PI / 4; roof.scale.set(w * (1 - k * 0.2), 1, d * (1 - k * 0.2)); roof.position.y = 0.9 + k * 0.42; roof.castShadow = true; g.add(roof);
  }
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.45, 6), goldMat); tip.position.y = 1.35 + (tiers - 1) * 0.42; g.add(tip);
  g.position.copy(W(x, y)); g.rotation.y = ry; scene.add(g); return g;
}
pavilion(945, 125, 4.2, 1.5, 0.08, 2);   // long hall, top right
pavilion(790, 95, 2.2, 1.2, 0.1);        // hall near toilets
pavilion(430, 165, 1.8, 1.5, 0.15, 2);   // temple, left
pavilion(530, 160, 1.7, 1.5, 0.05, 3);   // temple, centre
pavilion(655, 150, 1.8, 1.5, -0.05, 2);  // temple, right
pavilion(905, 185, 1.4, 1, 0.1);
pavilion(1060, 400, 2, 1.4, -0.55);      // entrance buildings
pavilion(950, 440, 2.2, 1.4, -0.5);
pavilion(860, 400, 1.4, 1.1, -0.4);
pavilion(1180, 470, 1.6, 1.1, -0.3);
pavilion(150, 330, 1.3, 1, 0.3);
// zone 1 plaza: white plinths with statues
[[805, 240], [880, 265], [790, 285]].forEach(([x, y]) => {
  const plinth = put(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.7), std(0xeeeeea)), x, y, 0.4);
  const rider = put(new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 6), std(0x5a2a1a)), x, y, 1.2);
});
// golden statue on the round terrace and the golden tree
put(new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.45, 0.22, 32), std(0xc9b28a)), 665, 395, 0.11);
put(new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.1, 8), goldMat), 665, 380, 0.75);
put(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.9, 6), goldMat), 740, 470, 0.45);
put(new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), goldMat), 740, 455, 1.1).scale.set(1.5, 0.55, 1.5);
// golden light tunnel near zone 14
for (let k = 0; k < 9; k++) {
  const t = k / 8, x = 395 + t * 150, y = 335 + t * 50;
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 6, 16, Math.PI), std(0xffd46b, 0xffb020, 0.6));
  arc.position.copy(W(x, y)); arc.rotation.y = -0.33 + Math.PI / 2; scene.add(arc);
}
// waterfall on the rocks, top left
const rock = put(new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), std(0x6a5040)), 185, 140, 0.5); rock.scale.set(1.5, 1, 1.1);
const fall = put(new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.2), new THREE.MeshStandardMaterial({ color: 0xbff0ff, emissive: 0x47b5ff, emissiveIntensity: 0.4, transparent: true, opacity: 0.8 })), 95, 150, 0.9, 0.4);
// neon lotus mountains (zones 11–13)
[[150, 470, 1.6, 0xff7ad9], [260, 440, 1.3, 0x7f9bff], [330, 490, 1.2, 0x9a7bff], [100, 520, 1, 0x47d1ff]].forEach(([x, y, h, c]) => {
  const m = put(new THREE.Mesh(new THREE.ConeGeometry(h * 0.9, h, 7), std(c, c, 0.25, { transparent: true, opacity: 0.85 })), x, y, h / 2);
});
const lotus = put(new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.6, 8, 1, true), std(0xff6fc8, 0xff6fc8, 0.4)), 345, 520, 0.3);
lotus.rotation.x = Math.PI;
// trees along the edges and in the gardens
const trees = [];
for (let k = 0; k < 400 && trees.length < 90; k++) {
  const edge = rnd() < 0.65;
  let x = rnd() * IW, y = rnd() * IH;
  if (edge) { const side = Math.floor(rnd() * 3); if (side === 0) y = 10 + rnd() * 35; else if (side === 1) x = 10 + rnd() * 40; else x = IW - 10 - rnd() * 50; }
  const v = W(x, y);
  if (NS.ZONES.some(([, , , zx, zy]) => Math.hypot(zx - x, zy - y) < 55)) continue;
  if (x > 820 && y > 340) continue; // entrance plaza stays clear
  trees.push(v);
}
const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.08, 0.45, 5), std(0x4a3222), trees.length);
const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.4, 0), std(0x2e7a4a), trees.length);
crown.castShadow = true;
const col = new THREE.Color();
trees.forEach((v, i) => {
  const s = 0.7 + rnd() * 0.7;
  tmp.position.set(v.x, 0.22 * s, v.z); tmp.scale.set(s, s, s); tmp.rotation.set(0, rnd() * 6, 0); tmp.updateMatrix(); trunk.setMatrixAt(i, tmp.matrix);
  tmp.position.y = 0.62 * s; tmp.scale.set(s, s * 1.2, s); tmp.updateMatrix(); crown.setMatrixAt(i, tmp.matrix);
  crown.setColorAt(i, col.setHSL(0.33 + rnd() * 0.1, 0.55, 0.25 + rnd() * 0.1));
});
scene.add(trunk, crown);

// ---------- zones ----------
function label(text, color, pos, size = 1, wide = false) {
  const c = document.createElement('canvas'); c.width = wide ? 256 : 128; c.height = 128;
  const x = c.getContext('2d');
  if (wide) {
    x.fillStyle = 'rgba(8,14,50,.85)'; x.strokeStyle = color; x.lineWidth = 6;
    x.beginPath(); x.roundRect(6, 30, 244, 68, 34); x.fill(); x.stroke();
    x.fillStyle = '#fff'; x.font = '600 40px Prompt, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 66);
  } else {
    x.fillStyle = 'rgba(8,14,50,.9)'; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.fill();
    x.strokeStyle = color; x.lineWidth = 9; x.stroke();
    x.fillStyle = '#fff'; x.font = '700 56px Prompt, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 64, 68);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
  s.position.copy(pos); s.scale.set(size * (wide ? 2 : 1), size, 1); s.renderOrder = 5;
  return s;
}
function emblem(el, color) {
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.4, metalness: 0.2, flatShading: true });
  const geos = {
    earth: () => new THREE.ConeGeometry(0.55, 0.9, 4),
    ice: () => new THREE.OctahedronGeometry(0.5, 0),
    water: () => new THREE.SphereGeometry(0.42, 20, 16),
    light: () => new THREE.IcosahedronGeometry(0.45, 0),
    wind: () => new THREE.TorusGeometry(0.38, 0.12, 10, 30),
    fire: () => new THREE.ConeGeometry(0.4, 1, 7),
    lightning: () => new THREE.TetrahedronGeometry(0.55, 0),
    bio: () => new THREE.DodecahedronGeometry(0.45, 0),
    mind: () => new THREE.TorusKnotGeometry(0.28, 0.09, 64, 8)
  };
  const mesh = new THREE.Mesh(geos[el](), m);
  if (el === 'water') mesh.scale.set(1, 1.25, 1);
  return mesh;
}
const zones = [];
NS.ZONES.forEach(([n, name, el, x, y], i) => {
  const color = new THREE.Color(NS.EL[el][1]);
  const g = new THREE.Group(); g.position.copy(W(x, y)); g.userData.n = n;
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.3, 28), new THREE.MeshStandardMaterial({ color: 0x1b2360, emissive: color, emissiveIntensity: 0.25, roughness: 0.5 }));
  ped.position.y = 0.17; ped.castShadow = true; ped.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.8, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.6, 5, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 2.8;
  const em = emblem(el, color); em.position.y = 1.15; em.scale.setScalar(0.8); em.castShadow = true;
  const glow = new THREE.PointLight(color, 1.2, 4, 2); glow.position.y = 1.4;
  const tag = label(String(n), NS.EL[el][1], new THREE.Vector3(0, 2.05, 0), 1.1);
  beam.visible = false;
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 3.4, 12), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 1.5; hit.userData.n = n;
  g.add(ped, ring, beam, em, glow, tag, hit);
  scene.add(g);
  zones.push({ n, g, ring, beam, em, tag, hit, glow, phase: i * 0.7, el, base: g.position.clone() });
});
// count badges (photos) drawn as small gold sprites
const badges = new Map();
function setBadge(z, count) {
  const old = badges.get(z.n); if (old) { z.g.remove(old); old.material.map.dispose(); old.material.dispose(); badges.delete(z.n); }
  if (!count) return;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#ffe98a'; x.beginPath(); x.roundRect(4, 4, 120, 56, 28); x.fill();
  x.fillStyle = '#0f1640'; x.font = '700 34px Prompt, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(count + ' รูป', 64, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.position.set(0, 2.85, 0); s.scale.set(1.1, 0.55, 1); s.renderOrder = 6; z.g.add(s); badges.set(z.n, s);
}

// fireflies and stars
const ffN = 90, ffPos = new Float32Array(ffN * 3), ffSeed = [];
for (let i = 0; i < ffN; i++) { ffPos.set([(rnd() - 0.5) * 38, 0.3 + rnd() * 3.5, (rnd() - 0.5) * 20], i * 3); ffSeed.push(rnd() * 6); }
const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
const ff = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: 0xfff0a0, size: 0.08, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(ff);
const stN = 900, stPos = new Float32Array(stN * 3);
for (let i = 0; i < stN; i++) { const r = 120 + rnd() * 60, th = rnd() * 6.28, ph = rnd() * 1.3; stPos.set([r * Math.cos(th) * Math.cos(ph), 10 + r * Math.sin(ph), r * Math.sin(th) * Math.cos(ph)], i * 3); }
const stGeo = new THREE.BufferGeometry(); stGeo.setAttribute('position', new THREE.BufferAttribute(stPos, 3));
scene.add(new THREE.Points(stGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.6, sizeAttenuation: true, fog: false })));
const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false }));
moonMesh.position.set(-60, 55, -110); scene.add(moonMesh);

// ===================== GRAND EXTRAS =====================
const TICK = [];
const islandW = (x1 - x0), islandD = (z1 - z0);
// sky dome with gradient
{
  const g = new THREE.SphereGeometry(200, 32, 16);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {},
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vP; void main(){ float h = vP.y; vec3 top = vec3(.012,.02,.09); vec3 mid = vec3(.06,.05,.22); vec3 hor = vec3(.32,.12,.35);
      vec3 c = mix(hor, mid, smoothstep(-.05,.25,h)); c = mix(c, top, smoothstep(.25,.8,h)); c = mix(vec3(.01,.01,.05), c, smoothstep(-.4,-.02,h)); gl_FragColor = vec4(c,1.); }` });
  scene.add(new THREE.Mesh(g, m));
}
// aurora ribbons
{
  const mk = (c1, c2, z, y, w, sp, ph) => {
    const g = new THREE.PlaneGeometry(w, 26, 120, 1);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { t: { value: 0 }, c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) }, ph: { value: ph } },
      vertexShader: `uniform float t; uniform float ph; varying vec2 vU; void main(){ vU = uv; vec3 p = position; p.z += sin(p.x*.06+t*.3+ph)*8.; p.y += sin(p.x*.04+t*.2+ph)*3.; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform float t; uniform vec3 c1; uniform vec3 c2; uniform float ph; varying vec2 vU;
        void main(){ float stripes = .5+.5*sin(vU.x*90.+t*.8+ph)*sin(vU.x*23.-t*.4);
          float a = smoothstep(0.,.25,vU.y)*smoothstep(1.,.35,vU.y)*(.35+.65*stripes)*smoothstep(0.,.15,vU.x)*smoothstep(1.,.85,vU.x);
          gl_FragColor = vec4(mix(c1,c2,vU.y), a*.32); }` });
    const mesh = new THREE.Mesh(g, m); mesh.position.set(0, y, z); scene.add(mesh);
    TICK.push(t => m.uniforms.t.value = t * sp);
  };
  mk(0x22ffd0, 0x7a5cff, -95, 38, 260, 1, 0);
  mk(0xff5fd0, 0x4f9dff, -110, 48, 300, 0.8, 2.1);
  mk(0x6affff, 0xb060ff, -80, 30, 200, 1.2, 4.2);
}
// floating island underside
{
  const g = new THREE.ConeGeometry(1, 1, 48, 8, true);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i); const n = 1 + (rnd() - 0.5) * 0.22 * (0.5 - y);
    pos.setX(i, pos.getX(i) * n); pos.setZ(i, pos.getZ(i) * n); if (y < 0.45) pos.setY(i, y + (rnd() - 0.5) * 0.05);
  }
  g.computeVertexNormals(); g.rotateX(Math.PI);
  const rockM = new THREE.MeshStandardMaterial({ color: 0x5a4a8a, roughness: 0.9, flatShading: true, emissive: 0x2a1660, emissiveIntensity: 0.9, side: THREE.DoubleSide, fog: false });
  const under = new THREE.Mesh(g, rockM);
  under.scale.set(islandW * 0.56, 12, islandD * 0.62); under.position.y = -2.1 - 6; scene.add(under);
  // glowing crystals on the underside
  const cg = new THREE.OctahedronGeometry(0.5, 0);
  const cols = [0x6ff2ff, 0xa07bff, 0xff7ad9, 0x8fdcf2];
  for (let k = 0; k < 46; k++) {
    const a = rnd() * Math.PI * 2, d = rnd(), y = -2.6 - d * 9;
    const rr = (1 - d) * 0.98;
    const c = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: cols[k % 4] }));
    c.position.set(Math.cos(a) * islandW * 0.53 * rr, y, Math.sin(a) * islandD * 0.6 * rr);
    c.scale.set(0.5 + rnd() * 0.6, 1 + rnd() * 1.6, 0.5 + rnd() * 0.6); c.rotation.set(rnd() - 0.5, rnd() * 3, rnd() - 0.5);
    scene.add(c);
  }
  // root tip glow
  const tipL = new THREE.PointLight(0x7a5cff, 25, 22, 1.6); tipL.position.set(0, -14, 0); scene.add(tipL);
}
// waterfalls spilling off the island edge
{
  const falls = [[x0 + 2.5, z1 + 0.1, 0], [x1 - 6, z1 + 0.1, 0], [x0 - 0.1, z0 + 5, Math.PI / 2], [x1 + 0.1, z0 + 6, -Math.PI / 2]];
  falls.forEach(([x, z, ry], i) => {
    const g = new THREE.PlaneGeometry(2.2, 14, 1, 1);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { t: { value: 0 } },
      vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float t; varying vec2 vU; float h(float n){return fract(sin(n)*43758.5453);} 
        void main(){ float col = floor(vU.x*24.); float s = fract(vU.y*3. + t*(.9+h(col)*.6) + h(col)*7.);
          float streak = smoothstep(.0,.5,s)*smoothstep(1.,.6,s);
          float edge = smoothstep(0.,.25,vU.x)*smoothstep(1.,.75,vU.x);
          float fade = smoothstep(0.,.55,vU.y);
          gl_FragColor = vec4(vec3(.55,.85,1.)*(.6+.6*streak), (.25+.55*streak)*edge*fade); }` });
    const p = new THREE.Mesh(g, m); p.position.set(x, -7, z); p.rotation.y = ry; scene.add(p);
    TICK.push(t => m.uniforms.t.value = t);
  });
}
// gold frame around the map, like the logo's gold border
{
  const pts = shape.getSpacedPoints(240).map(p => new THREE.Vector3(p.x, 0.12, -p.y));
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const frame = new THREE.Mesh(new THREE.TubeGeometry(curve, 400, 0.13, 10, true), new THREE.MeshStandardMaterial({ color: 0xffd36b, emissive: 0xc98a1a, emissiveIntensity: 0.55, metalness: 0.85, roughness: 0.25 }));
  scene.add(frame);
  // a light that runs around the frame
  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
  const spark2 = spark.clone(); scene.add(spark, spark2);
  TICK.push(t => { spark.position.copy(curve.getPointAt((t * 0.03) % 1)); spark2.position.copy(curve.getPointAt((t * 0.03 + 0.5) % 1)); });
}
// glowing walking route linking the zones 1 → 19
{
  const pts = NS.ZONES.map(([, , , x, y]) => W(x, y).setY(0.1));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 } },
    vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float t; varying vec2 vU; void main(){ float d = fract(vU.x*40. - t*.6); float pulse = smoothstep(0.,.15,d)*smoothstep(.5,.2,d);
      gl_FragColor = vec4(vec3(1.,.85,.45), .18 + .7*pulse); }` });
  scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 600, 0.045, 6, false), m));
  TICK.push(t => m.uniforms.t.value = t);
}
// element particles rising from each zone
{
  const per = 26, N = NS.ZONES.length * per;
  const p = new Float32Array(N * 3), c = new Float32Array(N * 3), sp = [];
  NS.ZONES.forEach(([n, , el, x, y], zi) => {
    const v = W(x, y), col = new THREE.Color(NS.EL[el][1]);
    for (let k = 0; k < per; k++) { const i = zi * per + k, a = rnd() * 6.28, r = 0.3 + rnd() * 0.6;
      p.set([v.x + Math.cos(a) * r, rnd() * 4, v.z + Math.sin(a) * r], i * 3); c.set([col.r, col.g, col.b], i * 3);
      sp.push({ x: v.x, z: v.z, a, r, s: 0.4 + rnd() * 0.8, dir: el === 'ice' || el === 'water' ? -1 : 1 }); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.13, vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(pts);
  TICK.push((t, dt) => { for (let i = 0; i < N; i++) { const q = sp[i]; let y = p[i * 3 + 1] + dt * q.s * 0.9;
      if (y > 4.2) y = 0.2; const a = q.a + t * 0.6 * q.s; p[i * 3] = q.x + Math.cos(a) * q.r * (1 + y * 0.15); p[i * 3 + 2] = q.z + Math.sin(a) * q.r * (1 + y * 0.15); p[i * 3 + 1] = y; }
    g.attributes.position.needsUpdate = true; });
}
// sky lanterns rising (khom loi)
{
  const N = 140;
  const g = new THREE.CylinderGeometry(0.16, 0.12, 0.32, 8);
  const m = new THREE.MeshBasicMaterial({ color: 0xffa94a });
  const inst = new THREE.InstancedMesh(g, m, N); const L = [];
  for (let i = 0; i < N; i++) L.push({ x: (rnd() - 0.5) * 70, z: -14 - rnd() * 40, y: rnd() * 40, s: 0.25 + rnd() * 0.45, ph: rnd() * 6, k: 0.45 + rnd() * 0.5 });
  const c = new THREE.Color();
  L.forEach((l, i) => inst.setColorAt(i, c.setHSL(0.07 + rnd() * 0.04, 1, 0.55 + rnd() * 0.15)));
  scene.add(inst);
  TICK.push((t, dt) => { L.forEach((l, i) => { l.y += dt * l.s; if (l.y > 45) l.y = -4;
      tmp.position.set(l.x + Math.sin(t * 0.3 + l.ph) * 0.8, l.y + 3, l.z + Math.cos(t * 0.25 + l.ph) * 0.6); tmp.rotation.set(0, 0, Math.sin(t + l.ph) * 0.08);
      const f = l.k * (0.85 + 0.15 * Math.sin(t * 7 + l.ph)); tmp.scale.set(f, f, f); tmp.updateMatrix(); inst.setMatrixAt(i, tmp.matrix); });
    inst.instanceMatrix.needsUpdate = true; });
}
// soft clouds drifting below the island
{
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(190,170,255,.55)'); gr.addColorStop(1, 'rgba(120,90,220,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  const cl = [];
  for (let k = 0; k < 34; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.3, fog: false }));
    s.position.set((rnd() - 0.5) * 90, -13 - rnd() * 8, (rnd() - 0.5) * 60); const sc = 10 + rnd() * 16; s.scale.set(sc, sc * 0.45, 1); scene.add(s); cl.push([s, 0.2 + rnd() * 0.4]); }
  TICK.push((t, dt) => cl.forEach(([s, v]) => { s.position.x += dt * v; if (s.position.x > 50) s.position.x = -50; }));
}
scene.fog.density = 0.004;
controls.maxPolarAngle = Math.PI * 0.49;
controls.maxDistance = 70;
let _last = 0;
const grandTick = t => { const dt = Math.min(0.05, t - _last); _last = t; TICK.forEach(f => f(t, dt)); };
// ===================== /GRAND EXTRAS =====================

// ---------- post ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.22, 0.3, 0.75);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < 600 ? 55 : 42;
  if (w < 600) HOME.pos.set(0, 40, 20);
  camera.updateProjectionMatrix();
}
const ro = new ResizeObserver(resize); ro.observe(stage); resize();

// ---------- interaction ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let hover = null, down = null, fly = null, focus = 0;
const hits = zones.map(z => z.hit);
function pick(e) {
  const r = canvas.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const h = ray.intersectObjects(hits, false)[0];
  return h ? zones.find(z => z.n === h.object.userData.n) : null;
}
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  const z = pick(e); hover = z && !NS.isDim(z.el) ? z : null;
  canvas.style.cursor = hover ? 'pointer' : 'grab';
  if (hover) {
    const r = stage.getBoundingClientRect(), [, name] = NS.ZONES[hover.n - 1];
    tip.textContent = `โซน ${hover.n} · ${name}`; tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px'; tip.hidden = false;
  } else tip.hidden = true;
});
canvas.addEventListener('pointerleave', () => { tip.hidden = true; hover = null; });
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; controls.autoRotate = false; });
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const z = pick(e); if (!z || NS.isDim(z.el)) return;
  goTo(z.n, true);
});
function goTo(n, open) {
  const z = zones.find(q => q.n === n); if (!z) return;
  focus = n; controls.autoRotate = false;
  const t = z.base.clone().setY(0.8);
  const dir = camera.position.clone().sub(controls.target).setY(0).normalize();
  const pos = t.clone().add(dir.multiplyScalar(8)).setY(6.5);
  fly = { t0: performance.now(), d: reduce ? 1 : 900, fp: camera.position.clone(), ft: controls.target.clone(), tp: pos, tt: t };
  if (open) setTimeout(() => NS.openZone(n), reduce ? 0 : 420);
}
document.getElementById('home3d').addEventListener('click', () => {
  focus = 0;
  fly = { t0: performance.now(), d: reduce ? 1 : 1100, fp: camera.position.clone(), ft: controls.target.clone(), tp: HOME.pos.clone(), tt: HOME.target.clone() };
  
});

// public hooks
window.NS3 = {
  update() {
    zones.forEach(z => {
      const dim = NS.isDim(z.el);
      z.g.visible = true;
      z.em.material.emissiveIntensity = dim ? 0.1 : 0.45;
      z.ring.visible = z.glow.visible = !dim;
      z.tag.material.opacity = dim ? 0.25 : 1;
      setBadge(z, dim ? 0 : NS.count(z.n));
    });
  },
  focus: n => goTo(n, false)
};
window.NS3.update();
window.NS3.view = (x, y, z) => { fly = { t0: performance.now(), d: 1200, fp: camera.position.clone(), ft: controls.target.clone(), tp: new THREE.Vector3(x, y, z), tt: new THREE.Vector3(0, -2, 0) }; };

// ---------- loop ----------
const ease = t => 1 - Math.pow(1 - t, 3);
const clock = new THREE.Clock();
let visible = true;
new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(stage);
// entrance: camera sweeps in
let started = false;
renderer.setAnimationLoop(() => {
  if (!visible || !stage.getClientRects().length) return;
  if (!started) {
    started = true;
    if (reduce) camera.position.copy(HOME.pos);
    else { camera.position.set(-46, 4, 52); fly = { t0: performance.now(), d: 3600, fp: camera.position.clone(), ft: HOME.target.clone(), tp: HOME.pos.clone(), tt: HOME.target.clone() }; }
  }
  const t = clock.getElapsedTime();
  if (fly) {
    const k = Math.min(1, Math.max(0, (performance.now() - fly.t0) / fly.d)), e = ease(k);
    camera.position.lerpVectors(fly.fp, fly.tp, e); controls.target.lerpVectors(fly.ft, fly.tt, e);
    if (k >= 1) fly = null;
  }
  if (!reduce) {
    zones.forEach(z => {
      const active = z === hover || z.n === focus;
      z.em.position.y = 1.15 + Math.sin(t * 1.6 + z.phase) * 0.15 + (active ? 0.35 : 0);
      z.em.rotation.y = t * 0.8 + z.phase; z.em.rotation.x = z.el === 'wind' ? Math.PI / 2 : 0;
      const p = (t * 0.6 + z.phase * 0.2) % 1;
      z.ring.scale.setScalar(1 + p * 0.5); z.ring.material.opacity = 0.5 * (1 - p);
      z.em.material.emissiveIntensity = NS.isDim(z.el) ? 0.1 : active ? 0.9 : 0.45;
      const s = active ? 1.15 : 1; z.g.scale.lerp(new THREE.Vector3(s, s, s), 0.12);
    });
    for (let i = 0; i < ffN; i++) { ffPos[i * 3 + 1] += Math.sin(t * 1.3 + ffSeed[i]) * 0.004; ffPos[i * 3] += Math.cos(t * 0.7 + ffSeed[i]) * 0.003; }
    ffGeo.attributes.position.needsUpdate = true;
    ff.material.opacity = 0.3 + Math.sin(t * 3) * 0.1;
    grandTick(t);
    
  }
  controls.update();
  { // keep the map on screen when panning
    const tg = controls.target, cx = Math.min(x1 - 1, Math.max(x0 + 1, tg.x)), cz = Math.min(z1 - 1, Math.max(z0 + 1, tg.z));
    if (cx !== tg.x || cz !== tg.z) { camera.position.x += cx - tg.x; camera.position.z += cz - tg.z; tg.x = cx; tg.z = cz; }
  }
  composer.render();
});
stage.classList.add('ready');
