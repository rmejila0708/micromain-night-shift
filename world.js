// The plant: every object here is modelled in code, lit in real time and driven by main.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from './RoundedBoxGeometry.js';
import { Reflector } from './Reflector.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PI = Math.PI;
const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; })();

const NOISE = `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return n3(p)*.5+n3(p*2.1)*.26+n3(p*4.3)*.14+n3(p*8.7)*.1;}`;

// Adds cast texture, grime and uneven gloss to a material, in object space.
function weather(mat, { bump = 0.0016, scale = 34, grime = 0.45, gloss = 0.25 } = {}) {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vOP=(instanceMatrix*vec4(position,1.)).xyz;
      #else
      vOP=position;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float g1=fbm(vOP*3.1+4.);float g2=fbm(vOP*vec3(9.,2.5,9.));
      float gr=smoothstep(.42,.75,g1*.6+g2*.5)*${grime.toFixed(3)};
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.28+vec3(.008,.006,.004),gr);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+(g2-.45)*${gloss.toFixed(3)}+gr*.35,.05,1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float hh=n3(vOP*${(scale * 4).toFixed(1)})*.6+n3(vOP*${(scale * 9).toFixed(1)})*.4;
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        float k=${bump.toFixed(4)}*smoothstep(14.,3.,length(vViewPosition));
        vec3 r1=cross(dy,normal),r2=cross(normal,dx);float det=dot(dx,r1);
        vec3 grd=sign(det)*(dFdx(hh)*r1+dFdy(hh)*r2)*k;
        normal=normalize(max(abs(det),1e-9)*normal-grd); }`);
  };
  mat.customProgramCacheKey = () => [bump, scale, grime, gloss].join();
  return mat;
}

const phys = (o) => new THREE.MeshPhysicalMaterial(o);
export const M = {
  blue: weather(phys({ color: 0x24272c, roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.22 })),
  blueDk: weather(phys({ color: 0x15171b, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 })),
  steel: weather(phys({ color: 0xc9ced4, metalness: 1, roughness: 0.24 }), { bump: 0.0006, grime: 0.12, gloss: 0.18 }),
  bright: phys({ color: 0xf2f5f8, metalness: 1, roughness: 0.08 }),
  brass: weather(phys({ color: 0xd9a441, metalness: 1, roughness: 0.25 }), { bump: 0.001, grime: 0.3 }),
  iron: weather(phys({ color: 0x191c21, metalness: 0.4, roughness: 0.55 }), { grime: 0.6 }),
  rubber: phys({ color: 0x0b0b0c, roughness: 0.82 }),
  orange: phys({ color: 0xff6a1f, roughness: 0.38, clearcoat: 0.5 }),
  insert: phys({ color: 0xff6a1f, roughness: 0.4, clearcoat: 0.5 }),
  red: weather(phys({ color: 0xff5a14, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.15 }), { grime: 0.25 }),
  yellow: weather(phys({ color: 0xf0a800, roughness: 0.5 }), { grime: 0.5 }),
  concrete: weather(new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.88 }), { bump: 0.012, scale: 10, grime: 0.5 }),
  tank: weather(phys({ color: 0xaeb4bb, metalness: 1, roughness: 0.27 }), { bump: 0.0005, grime: 0.07, gloss: 0.16 }),
};

// Lathe along the x axis with softly rounded corners, so edges catch light like real castings.
function lathe(pts, mat, seg = 72, b = 0.014) {
  const p = pts.map(([x, r]) => new THREE.Vector2(Math.max(r, 0.0001), x));
  const out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1].clone().sub(p[i]), c = p[i + 1].clone().sub(p[i]);
    const la = a.length(), lc = c.length(), k = Math.min(b, la * 0.2, lc * 0.2);
    a.normalize(); c.normalize();
    out.push(p[i].clone().addScaledVector(a, k * 2.2), p[i].clone().addScaledVector(a, k),
      p[i].clone().addScaledVector(a, k * 0.29).addScaledVector(c, k * 0.29),
      p[i].clone().addScaledVector(c, k), p[i].clone().addScaledVector(c, k * 2.2));
  }
  out.push(p[p.length - 1]);
  return mesh(new THREE.LatheGeometry(out, seg).rotateZ(-PI / 2), mat);
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const box = (w, h, d, mat, x, y, z, r = 0.02) => mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), mat, x, y, z);
const cylX = (r, l, mat, x = 0) => { const m = lathe([[-l / 2, 0], [-l / 2, r], [l / 2, r], [l / 2, 0]], mat, 48, 0.008); m.position.x = x; return m; };
const hexGeo = new THREE.CylinderGeometry(1, 1, 1, 6).rotateZ(PI / 2);

function bolts(n, ring, r, x, len = 0.05, mat = M.steel) {
  const g = new THREE.Group();
  const head = new THREE.InstancedMesh(hexGeo, mat, n), wash = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 20).rotateZ(PI / 2), M.bright, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * PI * 2;
    q.setFromAxisAngle(V(1, 0, 0), i * 1.3);
    m.compose(V(x, Math.cos(a) * ring, Math.sin(a) * ring), q, V(len, r, r)); head.setMatrixAt(i, m);
    m.compose(V(x - Math.sign(len) * Math.abs(len) * 0.45, Math.cos(a) * ring, Math.sin(a) * ring), q, V(0.012, r * 1.45, r * 1.45)); wash.setMatrixAt(i, m);
  }
  head.castShadow = true; g.add(head, wash);
  return g;
}
function flange(r, th, n, mat = M.blue) {
  const g = new THREE.Group();
  g.add(lathe([[-th / 2, 0], [-th / 2, r], [th / 2, r], [th / 2, 0]], mat, 64, 0.012), bolts(n, r * 0.8, r * 0.075, th / 2 + 0.03, 0.05), bolts(n, r * 0.8, r * 0.075, -th / 2 - 0.03, -0.05));
  return g;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const FONT = 'Archivo, Arial, sans-serif';

function tagTexture() {
  return canvasTex(512, 320, (c, w, h) => {
    c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#101418';
    const n = 21, s = 11, ox = 24, oy = 44;
    const finder = (x, y) => { c.fillRect(ox + x * s, oy + y * s, 7 * s, 7 * s); c.fillStyle = '#f4f1ea'; c.fillRect(ox + (x + 1) * s, oy + (y + 1) * s, 5 * s, 5 * s); c.fillStyle = '#101418'; c.fillRect(ox + (x + 2) * s, oy + (y + 2) * s, 3 * s, 3 * s); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) && rand() > 0.5) c.fillRect(ox + x * s, oy + y * s, s, s);
    finder(0, 0); finder(14, 0); finder(0, 14);
    c.font = `700 62px ${FONT}`; c.fillText('Pump 7', 280, 110);
    c.font = `500 30px ${FONT}`; c.fillText('Filler feed', 282, 160); c.fillText('Line 2', 282, 200);
    c.fillStyle = '#ff6a1f'; c.fillRect(280, 236, 200, 10);
  });
}

function ballBearing(bad) {
  const g = new THREE.Group();
  const race = bad ? phys({ color: 0x8a6a55, metalness: 1, roughness: 0.5, emissive: 0xff4a08, emissiveIntensity: 0 }) : M.bright;
  const ballM = bad ? race : M.bright;
  g.add(lathe([[-0.075, 0.2], [-0.075, 0.27], [0.075, 0.27], [0.075, 0.2], [0.03, 0.215], [-0.03, 0.215], [-0.075, 0.2]], race, 72, 0.008));
  g.add(lathe([[-0.075, 0.145], [-0.03, 0.13], [0.03, 0.13], [0.075, 0.145], [0.075, 0.09], [-0.075, 0.09], [-0.075, 0.145]], race, 72, 0.006));
  const balls = new THREE.Group();
  for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; balls.add(mesh(new THREE.SphereGeometry(0.038, 24, 16), ballM, 0, Math.cos(a) * 0.173, Math.sin(a) * 0.173)); }
  const cage = mesh(new THREE.TorusGeometry(0.173, 0.012, 8, 60).rotateY(PI / 2), M.brass, 0.03);
  const cage2 = cage.clone(); cage2.position.x = -0.03; balls.add(cage, cage2);
  g.add(balls);
  return { g, balls, race };
}

function volute() {
  const g = new THREE.Group();
  const nu = 120, nv = 36, pos = [], idx = [];
  for (let i = 0; i <= nu; i++) {
    const t = i / nu, th = -PI * 0.5 + t * PI * 2, r = 0.13 + 0.13 * t, R = 0.44 + r * 0.72;
    for (let j = 0; j <= nv; j++) {
      const a = j / nv * PI * 2, d = R + Math.cos(a) * r;
      pos.push(Math.sin(a) * r * 1.08, Math.sin(th) * -d, Math.cos(th) * d);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = mesh(geo, M.blue); m.material = M.blue.clone(); m.material.side = THREE.DoubleSide; weather(m.material); g.add(m);
  g.add(lathe([[-0.2, 0], [-0.2, 0.5], [-0.12, 0.56], [0.1, 0.56], [0.2, 0.44], [0.26, 0.3], [0.5, 0.24], [0.62, 0.24], [0.62, 0]], M.blue));
  const f = flange(0.4, 0.08, 8); f.position.x = 0.64; g.add(f);
  // discharge nozzle, tangential, pointing up
  const noz = lathe([[-0.35, 0.2], [0.1, 0.235], [0.55, 0.2], [0.62, 0.2]], M.blue); noz.rotation.z = PI / 2; noz.position.set(0, 0.5, 0.0); g.add(noz);
  const f2 = flange(0.36, 0.08, 8); f2.rotation.z = PI / 2; f2.position.set(0, 1.12, 0); g.add(f2);
  g.add(bolts(12, 0.5, 0.032, -0.22, -0.05));
  for (let i = 0; i < 6; i++) { const r = box(0.3, 0.03, 0.2, M.blue, 0.33, 0, 0, 0.01); const h = new THREE.Group(); r.position.set(0.33, 0.32, 0); r.rotation.set(0, 0, -0.35); h.add(r); h.rotation.x = i / 6 * PI * 2; g.add(h); }
  return g;
}

function buildPump() {
  const root = new THREE.Group(), parts = [];
  const AX = 1.22;
  const part = (name, text, off, order) => { const g = new THREE.Group(); g.position.y = AX; g.userData = { name, text, off: V(...off), base: V(0, AX, 0), order }; root.add(g); parts.push(g); return g; };

  // skid
  const skid = new THREE.Group(); root.add(skid);
  skid.add(box(5.0, 0.24, 1.7, M.concrete, 0.1, 0.12, 0, 0.03));
  skid.add(box(4.6, 0.05, 1.3, M.iron, 0.1, 0.44, 0, 0.012), box(4.6, 0.2, 0.09, M.iron, 0.1, 0.33, 0.62, 0.02), box(4.6, 0.2, 0.09, M.iron, 0.1, 0.33, -0.62, 0.02));
  [-1.9, 0.1, 2.1].forEach((x) => [-0.52, 0.52].forEach((z) => { const b = bolts(1, 0, 0.05, 0, 0.07); b.rotation.z = PI / 2; b.position.set(x, 0.5, z); skid.add(b); }));

  // motor
  const cowl = part('Fan cover', 'Keep it clear. Dust here is what cooks motors.', [-1.55, 0, 0], 0);
  cowl.add(lathe([[-1.7, 0.62], [-1.7, 0.66], [-2.12, 0.64], [-2.22, 0.54], [-2.22, 0.5]].reverse(), M.blue));
  for (let i = 1; i < 9; i++) cowl.add(mesh(new THREE.TorusGeometry(0.06 * i, 0.007, 8, 64).rotateY(PI / 2), M.steel, -2.215));
  for (let i = 0; i < 12; i++) { const s = cylX(0.007, 0.5, M.steel); s.rotation.z = PI / 2; const h = new THREE.Group(); s.position.y = 0.27; h.add(s); h.rotation.x = i / 12 * PI * 2; h.position.x = -2.215; cowl.add(h); }

  const fan = part('Cooling fan', 'Turns with the motor shaft and pushes air down the fins.', [-1.0, 0, 0], 0);
  const fanSpin = new THREE.Group(); fanSpin.position.x = -1.92; fan.add(fanSpin);
  fanSpin.add(cylX(0.13, 0.16, M.blueDk));
  for (let i = 0; i < 9; i++) { const b = box(0.13, 0.36, 0.025, M.blueDk, 0, 0.3, 0, 0.01); b.rotation.y = 0.65; const h = new THREE.Group(); h.add(b); h.rotation.x = i / 9 * PI * 2; fanSpin.add(h); }

  const motor = part('Motor', 'Its meter reads 1,000 run hours, so the grease job opened on its own.', [-0.5, 0, 0], 1);
  motor.add(lathe([[-1.7, 0], [-1.7, 0.6], [-1.6, 0.6], [-1.56, 0.52], [-0.44, 0.52], [-0.4, 0.6], [-0.28, 0.6], [-0.2, 0.42], [-0.12, 0.2], [-0.12, 0]], M.blue));
  const fins = new THREE.InstancedMesh(new RoundedBoxGeometry(1.1, 0.13, 0.022, 2, 0.008), M.blue, 44);
  const m4 = new THREE.Matrix4(); let k = 0;
  for (let i = 0; i < 44; i++) { const a = i / 44 * PI * 2; if (Math.cos(a) > 0.9 || Math.cos(a) < -0.86) { fins.setMatrixAt(k++, new THREE.Matrix4().makeScale(0, 0, 0)); continue; } m4.makeRotationX(a).multiply(new THREE.Matrix4().makeTranslation(-1.0, 0.565, 0)); fins.setMatrixAt(k++, m4); }
  fins.castShadow = fins.receiveShadow = true; motor.add(fins);
  motor.add(bolts(8, 0.54, 0.028, -0.26, 0.05), box(0.95, 0.12, 0.98, M.blue, -1.0, -0.69, 0, 0.03), box(0.8, 0.22, 0.5, M.blue, -1.0, -0.56, 0, 0.03));
  [-1.35, -0.65].forEach((x) => [-0.42, 0.42].forEach((z) => { const b = bolts(1, 0, 0.045, 0, 0.06); b.rotation.z = PI / 2; b.position.set(x, -0.6, z); motor.add(b); }));
  const plate = mesh(new THREE.PlaneGeometry(0.42, 0.26), phys({ metalness: 0.9, roughness: 0.35, map: canvasTex(420, 260, (c, w, h) => { c.fillStyle = '#b9bec4'; c.fillRect(0, 0, w, h); c.fillStyle = '#15181c'; c.font = `700 40px ${FONT}`; c.fillText('Motor', 24, 56); c.font = `500 26px ${FONT}`; ['Pump 7', '15 hp', '1,775 rpm', '60 Hz'].forEach((t, i) => c.fillText(t, 24, 104 + i * 38)); }) }), -1.0, 0.0, 0.7);
  plate.position.set(-1.0, -0.06, 0.645); motor.add(plate, box(0.46, 0.3, 0.05, M.steel, -1.0, -0.06, 0.615, 0.01));
  const eye = mesh(new THREE.TorusGeometry(0.075, 0.02, 14, 40), M.steel, -1.52, 0.68); motor.add(eye);

  const tbox = part('Terminal box', 'The tag lives here. One scan opens the record.', [-0.5, 0.8, 0], 1);
  tbox.add(box(0.52, 0.3, 0.46, M.blue, -0.95, 0.76, 0.02, 0.03), box(0.58, 0.05, 0.52, M.blue, -0.95, 0.93, 0.02, 0.02), box(0.4, 0.16, 0.36, M.blue, -0.95, 0.58, 0.02, 0.03));
  const tag = mesh(new THREE.PlaneGeometry(0.4, 0.25), phys({ map: tagTexture(), roughness: 0.35, clearcoat: 1 }), -0.95, 0.755, 0.256); tbox.add(tag);
  const conduit = new THREE.CatmullRomCurve3([V(-0.68, 0.8, 0.02), V(-0.45, 0.82, 0), V(-0.3, 1.1, -0.2), V(-0.35, 1.9, -0.6), V(-0.4, 4.6, -0.9)]);
  const cable = mesh(new THREE.TubeGeometry(conduit, 60, 0.035, 12), M.rubber); root.add(cable); cable.position.y = AX;
  tbox.add(cylX(0.06, 0.14, M.brass, -0.64).translateY(0.8));

  // coupling
  const jaw = (dir) => { const g = new THREE.Group(); g.add(lathe([[-0.07, 0.05], [-0.07, 0.2], [0.05, 0.2], [0.05, 0.05]], M.steel, 72, 0.01)); for (let i = 0; i < 3; i++) { const b = box(0.09, 0.11, 0.12, M.steel, dir * 0.09, 0.135, 0, 0.015); const h = new THREE.Group(); h.add(b); h.rotation.x = i / 3 * PI * 2 + (dir > 0 ? 0 : PI / 3); g.add(h); } return g; };
  const cA = part('Motor hub', 'One half of the coupling, keyed to the motor shaft.', [-0.28, 0, 0], 2); const sA = jaw(1); sA.position.x = 0.0; cA.add(sA, cylX(0.07, 0.34, M.bright, -0.06));
  const sp = part('Coupling insert', 'A cheap wear part. Two on the shelf.', [0.0, 0, 0], 2); const spider = new THREE.Group(); spider.position.x = 0.105; sp.add(spider);
  spider.add(lathe([[-0.035, 0.06], [-0.035, 0.11], [0.035, 0.11], [0.035, 0.06]], M.insert)); for (let i = 0; i < 6; i++) { const b = box(0.075, 0.12, 0.045, M.insert, 0, 0.14, 0, 0.018); const h = new THREE.Group(); h.add(b); h.rotation.x = (i + 0.5) / 6 * PI * 2; spider.add(h); }
  const cB = part('Pump hub', 'The other half. If these are out of line, bearings die young.', [0.28, 0, 0], 2); const sB = jaw(-1); sB.position.x = 0.21; cB.add(sB);

  // bearing frame
  const shaftP = part('Pump shaft', 'Carries the impeller. Straight, clean and back in service.', [0.42, 0, 0], 3);
  const shaft = new THREE.Group(); shaftP.add(shaft);
  shaft.add(lathe([[0.2, 0], [0.2, 0.07], [0.5, 0.07], [0.5, 0.09], [1.0, 0.09], [1.0, 0.065], [1.5, 0.065], [1.5, 0]], M.bright, 48, 0.008));
  const frame = part('Bearing housing', 'Holds the bearings and the oil. This is where the noise was.', [0.95, 0, 0], 3);
  frame.add(lathe([[0.36, 0.1], [0.36, 0.4], [0.44, 0.4], [0.46, 0.31], [0.96, 0.29], [1.0, 0.5], [1.08, 0.5], [1.08, 0.1]], M.blue), bolts(6, 0.35, 0.028, 0.34, -0.05), box(0.34, 0.7, 0.34, M.blue, 0.7, -0.45, 0, 0.04), box(0.6, 0.08, 0.9, M.blue, 0.7, -0.74, 0, 0.02));
  const cap = cylX(0.05, 0.14, M.brass); cap.rotation.z = PI / 2; cap.position.set(0.7, 0.36, 0); frame.add(cap);
  const sight = mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 32).rotateX(PI / 2), phys({ color: 0xffa21a, emissive: 0xff8a10, emissiveIntensity: 0.5, roughness: 0.1, clearcoat: 1 }), 0.72, -0.05, 0.31); frame.add(sight, mesh(new THREE.TorusGeometry(0.065, 0.014, 12, 40), M.bright, 0.72, -0.05, 0.315));

  const old = ballBearing(true), fresh = ballBearing(false);
  const bOld = part('Worn bearing', 'Pitted and running hot. The third one in two years.', [0.2, 1.05, 0.55], 4); old.g.position.x = 0.5; bOld.add(old.g);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,140,50,.9)'); g.addColorStop(0.3, 'rgba(255,90,20,.35)'); g.addColorStop(1, 'rgba(255,60,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  glow.scale.setScalar(1.5); glow.position.x = 0.5; bOld.add(glow);
  const bNew = part('New bearing', 'From stock. One left, so a purchase request went out.', [0.2, 1.05, 0.55], 4); fresh.g.position.x = 0.5; bNew.add(fresh.g);

  // wet end
  const back = part('Back plate', 'Seals the wet end from the bearings.', [1.4, 0, 0], 3); back.add(lathe([[1.08, 0.1], [1.08, 0.54], [1.16, 0.54], [1.16, 0.1]], M.blueDk), bolts(12, 0.47, 0.024, 1.18, 0.03));
  const impP = part('Impeller', 'Moves the water. No wear found.', [1.85, 0, 0], 3); const imp = new THREE.Group(); imp.position.x = 1.36; impP.add(imp);
  imp.add(lathe([[-0.1, 0.05], [-0.1, 0.44], [-0.07, 0.44], [-0.04, 0.16], [0.12, 0.09], [0.12, 0.0]], M.brass));
  for (let i = 0; i < 7; i++) { const sh = new THREE.Shape(); const pts = []; for (let j = 0; j <= 14; j++) { const t = j / 14, r = 0.1 + 0.34 * t, a = t * 1.25; pts.push([Math.cos(a) * r, Math.sin(a) * r]); } sh.moveTo(...pts[0]); pts.forEach((p) => sh.lineTo(...p)); pts.reverse().forEach(([x, y]) => { const l = Math.hypot(x, y), a = Math.atan2(y, x) + 0.022 / l; sh.lineTo(Math.cos(a) * l, Math.sin(a) * l); }); const v = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 8 }).rotateY(PI / 2), M.brass, -0.08); v.rotation.x = i / 7 * PI * 2; imp.add(v); }
  const vol = part('Pump casing', 'Feeds the bottle filler on Line 2.', [2.6, 0, 0], 3); const vv = volute(); vv.position.x = 1.42; vol.add(vv); vol.add(box(0.3, 0.14, 0.8, M.blue, 1.42, -0.72, 0, 0.03));

  // pipework
  const suction = part('Suction pipe', 'Water in.', [3.6, 0, 0], 3); suction.userData.pipe = true;
  const el = new THREE.CatmullRomCurve3([V(2.14, 0, 0), V(2.9, 0, 0), V(3.35, 0, 0), V(3.72, -0.15, 0), V(3.85, -0.55, 0), V(3.85, -1.25, 0)]);
  suction.add(mesh(new THREE.TubeGeometry(el, 60, 0.21, 32), M.tank)); const sf = flange(0.4, 0.07, 8, M.steel); sf.position.x = 2.16; suction.add(sf);
  const disch = part('Discharge pipe', 'Water out to the filler.', [2.6, 1.5, 0], 3); disch.userData.pipe = true;
  const dl = new THREE.CatmullRomCurve3([V(1.42, 1.18, 0), V(1.42, 2.1, 0), V(1.42, 2.75, 0), V(1.42, 3.05, -0.12), V(1.42, 3.2, -0.5), V(1.42, 3.2, -1.2), V(1.42, 3.2, -4), V(1.42, 3.2, -6.7), V(1.52, 3.2, -7.2), V(1.95, 3.2, -7.4), V(3.9, 3.2, -7.4), V(4.42, 3.15, -7.4), V(4.6, 2.9, -7.4), V(4.6, 2.5, -7.4)]);
  disch.add(mesh(new THREE.TubeGeometry(dl, 220, 0.19, 32), M.tank)); const df = flange(0.36, 0.07, 8, M.steel); df.rotation.z = PI / 2; df.position.set(1.42, 1.2, 0); disch.add(df);
  const vg = new THREE.Group(); vg.position.set(1.42, 1.95, 0); disch.add(vg);
  const v1 = lathe([[-0.3, 0.2], [-0.3, 0.3], [-0.23, 0.3], [-0.2, 0.24], [0.2, 0.24], [0.23, 0.3], [0.3, 0.3], [0.3, 0.2]], M.blueDk); v1.rotation.z = PI / 2; vg.add(v1);
  const bon = lathe([[0, 0.2], [0.3, 0.16], [0.34, 0.1], [0.55, 0.05], [0.8, 0.03], [0.8, 0]], M.blueDk); bon.rotation.y = -PI / 2; vg.add(bon);
  const wheel = new THREE.Group(); wheel.position.z = 0.66; wheel.add(mesh(new THREE.TorusGeometry(0.25, 0.026, 16, 60), M.red)); for (let i = 0; i < 5; i++) { const s = cylX(0.014, 0.24, M.red); s.position.x = 0.12; const h = new THREE.Group(); h.add(s); h.rotation.z = i / 5 * PI * 2; wheel.add(h); } wheel.add(mesh(new THREE.SphereGeometry(0.05, 20, 14), M.red)); vg.add(wheel);

  // pressure gauge
  const ga = new THREE.Group(); ga.position.set(1.42, 1.42, 0.34); disch.add(ga);
  const st = cylX(0.022, 0.2, M.brass); st.rotation.y = PI / 2; st.position.z = -0.1; ga.add(st);
  const dial = mesh(new THREE.CircleGeometry(0.15, 48), new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.12, map: canvasTex(256, 256, (c) => { c.fillStyle = '#f7f5ef'; c.fillRect(0, 0, 256, 256); c.translate(128, 128); for (let i = 0; i <= 20; i++) { const a = -PI * 1.25 + i / 20 * PI * 1.5; c.strokeStyle = i > 15 ? '#d3350d' : '#14181d'; c.lineWidth = i % 5 ? 3 : 7; c.beginPath(); c.moveTo(Math.cos(a) * 112, Math.sin(a) * 112); c.lineTo(Math.cos(a) * (i % 5 ? 98 : 88), Math.sin(a) * (i % 5 ? 98 : 88)); c.stroke(); } c.fillStyle = '#14181d'; c.font = `600 30px ${FONT}`; c.textAlign = 'center'; c.fillText('psi', 0, 70); }) }), 0, 0, 0.045); ga.add(dial);
  ga.add(mesh(new THREE.TorusGeometry(0.155, 0.022, 16, 60), M.bright, 0, 0, 0.045), mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.06, 48).rotateX(PI / 2), M.iron));
  const needle = new THREE.Group(); needle.position.z = 0.056; needle.add(mesh(new THREE.BoxGeometry(0.012, 0.13, 0.006), M.red, 0, 0.045)); ga.add(needle);

  const spin = [fanSpin, sA, spider, sB, shaft, imp, fresh.balls, old.balls];
  return { root, parts, spin, tag, bOld, bNew, old, glow, needle, cable, sight, AX };
}

function buildHall(scene) {
  const g = new THREE.Group(); scene.add(g);
  const floor = mesh(new THREE.PlaneGeometry(120, 90).rotateX(-PI / 2), weather(new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.9 }), { bump: 0.0, scale: 5, grime: 0.0, gloss: 0.0 }), 0, 0, -8); floor.castShadow = false; g.add(floor);
  // walkway lines
  [[2.6, 0.12], [3.95, 0.12]].forEach(([z, w]) => { const l = mesh(new THREE.PlaneGeometry(70, w).rotateX(-PI / 2), M.yellow, 0, 0.004, z); l.castShadow = false; g.add(l); });

  const reflector = new Reflector(new THREE.PlaneGeometry(120, 90), {
    textureWidth: 1024, textureHeight: 512, multisample: 0, clipBias: 0.002,
    shader: {
      name: 'WetFloor', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, wet: { value: 1 } },
      vertexShader: 'uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 vW;void main(){vUv=textureMatrix*vec4(position,1.);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `uniform sampler2D tDiffuse;uniform float wet;varying vec4 vUv;varying vec3 vW;${NOISE}
      void main(){vec2 uv=vUv.xy/vUv.w;vec3 vd=normalize(cameraPosition-vW);float f=pow(1.-clamp(vd.y,0.,1.),3.);
      float pud=.5;float dist=length(cameraPosition-vW);
      vec2 n=vec2(n3(vec3(vW.xz*9.,0.)),n3(vec3(vW.xz*9.,5.)))-.5;
      float bl=.016;vec3 c=vec3(0.);float a0=h3(vec3(gl_FragCoord.xy,1.))*6.28;
      for(int i=0;i<12;i++){float fi=float(i);float r=sqrt((fi+.5)/12.)*bl;float a=a0+fi*2.4;c+=min(texture2D(tDiffuse,uv+n*.0015+vec2(cos(a)*r*.6,sin(a)*r*1.5)).rgb,vec3(3.));}
      c/=12.;float k=.34*(.12+.95*f)*wet*smoothstep(60.,18.,dist);gl_FragColor=vec4(c*k,1.);}`,
    },
  });
  reflector.rotation.x = -PI / 2; reflector.position.set(0, 0.008, -8);
  reflector.material.transparent = true; reflector.material.blending = THREE.AdditiveBlending; reflector.material.depthWrite = false;
  g.add(reflector);

  // back wall and windows
  g.add(mesh(new THREE.BoxGeometry(110, 3.2, 0.6), M.concrete, 0, 1.6, -19), mesh(new THREE.BoxGeometry(110, 3, 0.6), M.concrete, 0, 13.2, -19));
  const sky = new THREE.ShaderMaterial({ fog: false, uniforms: { d: { value: 0 } }, vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `uniform float d;varying vec3 w;${NOISE} void main(){float h=clamp((w.y-2.5)/10.,0.,1.);
    vec3 n=mix(vec3(.012,.03,.075),vec3(.004,.009,.028),h);float s=exp(-pow((w.x+13.)*.085,2.));
    vec3 day=mix(vec3(2.5,1.,.4),vec3(.26,.46,1.05),smoothstep(0.,.95,h));day+=vec3(3.4,1.5,.5)*s*exp(-h*3.2);
    float cl=smoothstep(.45,.7,fbm(vec3(w.x*.09,w.y*.35,2.)));day=mix(day,day*vec3(1.35,.95,.85),cl*.5);
    gl_FragColor=vec4(mix(n,day,d)*(.86+.14*n3(vec3(w.xy*2.,0.))),1.);}` });
  const win = new THREE.Mesh(new THREE.PlaneGeometry(110, 9.4), sky); win.position.set(0, 7.4, -18.95); g.add(win);
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.iron, 200); let n = 0; const m = new THREE.Matrix4();
  const put = (x, y, z, sx, sy, sz) => { m.compose(V(x, y, z), new THREE.Quaternion(), V(sx, sy, sz)); bars.setMatrixAt(n++, m); };
  for (let x = -54; x <= 54; x += 6) { put(x, 7.4, -18.7, 0.7, 14.8, 0.7); for (let j = 1; j < 4; j++) put(x + j * 1.5, 7.4, -18.85, 0.09, 9, 0.12); }
  for (let y = 3.6; y < 12; y += 1.5) put(0, y, -18.85, 110, 0.08, 0.12);
  for (let x = -30; x <= 30; x += 10) { put(x, 11.6, -7, 0.3, 0.5, 25); }
  put(0, 11.2, -4, 90, 0.35, 0.3); put(0, 11.2, -12, 90, 0.35, 0.3);
  bars.count = n; bars.castShadow = true; g.add(bars);

  // stainless tanks
  [-13, -8.6, 8.8, 13.2].forEach((x, i) => { const t = lathe([[0.7, 0], [0.9, 1.2], [1.3, 1.75], [6.2, 1.75], [6.6, 1.35], [6.8, 0]], M.tank, 72, 0.05); t.rotation.z = PI / 2; t.position.set(x, 0, -13); g.add(t); for (let j = 0; j < 4; j++) { const a = j / 4 * PI * 2 + 0.6; g.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.5, 16), M.steel, x + Math.cos(a) * 1.25, 0.75, -13 + Math.sin(a) * 1.25)); } [2.2, 5.2].forEach((y) => { const b = mesh(new THREE.TorusGeometry(1.765, 0.035, 10, 80).rotateX(PI / 2), M.steel, x, y, -13); g.add(b); }); const dr = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x, 6.7, -13), V(x, 8, -13), V(x + (i < 2 ? 1 : -1), 8.6, -12.5), V(x + (i < 2 ? 5 : -5), 8.6, -12)]), 40, 0.12, 14), M.tank); g.add(dr); });

  // conveyor with bottles
  const line = new THREE.Group(); line.position.set(0, 0, -6.4); g.add(line);
  line.add(box(44, 0.1, 0.62, M.iron, 0, 1.12, 0, 0.02), box(44, 0.2, 0.05, M.steel, 0, 1.12, 0.36, 0.02), box(44, 0.2, 0.05, M.steel, 0, 1.12, -0.36, 0.02), box(44, 0.035, 0.035, M.steel, 0, 1.52, 0.3, 0.012), box(44, 0.035, 0.035, M.steel, 0, 1.52, -0.3, 0.012));
  for (let x = -21; x <= 21; x += 2.1) { line.add(box(0.09, 1.1, 0.09, M.steel, x, 0.55, 0.3, 0.02), box(0.09, 1.1, 0.09, M.steel, x, 0.55, -0.3, 0.02), box(0.06, 0.06, 0.6, M.steel, x, 0.3, 0, 0.02)); }
  const bp = [[0, 0], [0.11, 0], [0.125, 0.02], [0.125, 0.34], [0.11, 0.42], [0.05, 0.52], [0.045, 0.62], [0.05, 0.63], [0, 0.64]].map(([r, y]) => new THREE.Vector2(r, y));
  const glass = phys({ color: 0x59636e, roughness: 0.06, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.62, emissive: 0x11151a, emissiveIntensity: 0.3 });
  const N = 130, bottles = new THREE.InstancedMesh(new THREE.LatheGeometry(bp, 22), glass, N), caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.052, 0.052, 0.05, 16), M.orange, N), labels = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.127, 0.127, 0.16, 22, 1, true), phys({ color: 0xf6f1e6, roughness: 0.6 }), N);
  [bottles, caps, labels].forEach((b) => { b.frustumCulled = false; b.castShadow = b === bottles; line.add(b); });

  // rotary filler
  const fil = new THREE.Group(); fil.position.set(4.6, 0, -7.4); g.add(fil);
  const y = (pts, mat) => { const l = lathe(pts, mat, 72, 0.03); l.rotation.z = PI / 2; return l; };
  fil.add(y([[0, 0], [0, 1.5], [0.85, 1.5], [1.0, 1.35], [1.0, 0]], M.tank), y([[2.5, 0], [2.5, 1.35], [2.7, 1.45], [3.5, 1.45], [3.9, 1.1], [4.1, 0]], M.tank), y([[1, 0], [1, 0.4], [2.5, 0.4], [2.5, 0]], M.steel));
  const rot = new THREE.Group(); fil.add(rot);
  for (let i = 0; i < 18; i++) { const a = i / 18 * PI * 2, s = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.8, 14), M.bright, Math.cos(a) * 1.15, 2.15, Math.sin(a) * 1.15); rot.add(s, mesh(new THREE.CylinderGeometry(0.075, 0.03, 0.14, 14), M.blue, Math.cos(a) * 1.15, 1.72, Math.sin(a) * 1.15)); }
  const pilot = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 20), phys({ color: 0x331100, emissive: 0xff5a10, emissiveIntensity: 3 }), 0.8, 4.0, 0); fil.add(pilot);

  // overhead pipes
  [[4.9, 0.14, -9.6], [5.35, 0.1, -9.6], [5.8, 0.18, -9.8]].forEach(([yy, r, z]) => { const p = cylX(r, 70, M.tank); p.position.set(0, yy, z); g.add(p); for (let x = -30; x <= 30; x += 5) { const f = lathe([[-0.05, 0], [-0.05, r * 1.6], [0.05, r * 1.6], [0.05, 0]], M.steel, 32); f.position.set(x, yy, z); g.add(f); } });

  // black studio: only the machine, the bottling line and the filler stay
  g.children.forEach((o) => { o.visible = o === floor || o === reflector || o === line || o === fil; });
  return { g, reflector, sky, bottles, caps, labels, N, rot, pilot, line };
}

function lamp(scene, x, y, z, h) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  const sh = new THREE.LatheGeometry([[0.06, 0.34], [0.12, 0.3], [0.16, 0.18], [0.5, 0.0], [0.52, 0.0]].map((p) => new THREE.Vector2(...p)), 48);
  const m = mesh(sh, M.iron.clone()); m.material.side = THREE.DoubleSide; g.add(m, mesh(new THREE.CylinderGeometry(0.012, 0.012, 12, 6), M.rubber, 0, 6.3, 0));
  const bulbM = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.2, 3.6) }); const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), bulbM); b.position.y = 0.07; g.add(b);
  const cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, k: { value: 1 }, col: { value: new THREE.Color(1, 0.84, 0.66) } },
    vertexShader: 'varying vec3 p,vn,ve,w;void main(){p=position;vec4 m=modelViewMatrix*vec4(position,1.);ve=-m.xyz;vn=normalMatrix*normal;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*m;}',
    fragmentShader: `uniform float t,k;uniform vec3 col;varying vec3 p,vn,ve,w;${NOISE} void main(){float l=clamp(p.y/${h.toFixed(1)}+.5,0.,1.);float e=pow(abs(dot(normalize(vn),normalize(ve))),2.2);float s=.8+.3*fbm(w*2.2+vec3(t*.07,-t*.03,t*.05));gl_FragColor=vec4(col*pow(l,2.1)*e*s*.034*k,1.);}` });
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.42, h * 0.52, h, 64, 1, true), cm); c.position.y = -h / 2; g.add(c);
  return { g, cm, bulbM };
}

function hats(scene) {
  const g = new THREE.Group(); g.position.set(10, 0, 0.6); scene.add(g);
  const dome = new THREE.LatheGeometry([[0.44, 0], [0.45, 0.03], [0.36, 0.05], [0.355, 0.1], [0.34, 0.2], [0.29, 0.3], [0.2, 0.37], [0.1, 0.4], [0.0001, 0.405]].map((p) => new THREE.Vector2(...p)), 48);
  const mk = (color, n) => { const m = phys({ color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide }); const a = new THREE.InstancedMesh(dome, m, n), b = new THREE.InstancedMesh(new THREE.TorusGeometry(0.35, 0.03, 12, 40, PI * 0.94).scale(1, 1.16, 1), m, n), c = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.42, 0.028, 48, 1, false, -PI / 2, PI).scale(0.9, 1, 1.15), m, n); [a, b, c].forEach((i) => { i.castShadow = i.receiveShadow = true; i.frustumCulled = false; g.add(i); }); return [a, b, c]; };
  return { g, tech: mk(0x2b2f36, 100), admin: mk(0xff7a2a, 20), born: { tech: [], admin: [] } };
}

function tickets(scene) {
  const jobs = ['Greased bearings', 'Replaced seal', 'Cleaned strainer', 'Vibration check', 'Replaced bearing', 'Changed oil', 'Tightened base bolts', 'Replaced coupling insert'];
  const texs = jobs.map((j, i) => canvasTex(320, 420, (c, w, h) => {
    c.fillStyle = '#fbf8f1'; c.fillRect(0, 0, w, h); c.fillStyle = i === 4 ? '#ff7a2a' : '#24272c'; c.fillRect(0, 0, w, 74);
    c.fillStyle = i === 4 ? '#1a0b02' : '#fff'; c.font = `700 32px ${FONT}`; c.fillText('Work order', 22, 49); c.fillStyle = '#11161d'; c.font = `700 36px ${FONT}`;
    const ws = j.split(' '); let l = '', yy = 130; ws.forEach((q) => { if (c.measureText(l + q).width > 270) { c.fillText(l, 22, yy); yy += 42; l = ''; } l += q + ' '; }); c.fillText(l, 22, yy);
    c.fillStyle = '#c9c4b8'; for (let k = 0; k < 4; k++) c.fillRect(22, yy + 44 + k * 34, 276 - k * 38, 11);
  }));
  const g = new THREE.Group(); scene.add(g); const geo = new RoundedBoxGeometry(0.42, 0.55, 0.012, 2, 0.006), list = [];
  for (let i = 0; i < 38; i++) {
    const j = i === 16 || i === 27 ? 4 : [0, 1, 2, 3, 5, 6, 7][i % 7];
    const m = mesh(new THREE.PlaneGeometry(0.42, 0.55), new THREE.MeshStandardMaterial({ map: texs[j], side: THREE.DoubleSide, roughness: 0.7, emissive: 0xffffff, emissiveMap: texs[j], emissiveIntensity: 0.28 }));
    m.castShadow = false; m.userData = { i, job: jobs[j], months: 38 - i, a: i / 38 * PI * 2 * 2, hov: 0 }; g.add(m); list.push(m);
  }
  geo.dispose();
  // the pattern: the same bearing, three times
  const trio = ['22 months ago', '11 months ago', 'Tonight'].map((when, k) => {
    const t = canvasTex(480, 630, (c, w, h) => { c.fillStyle = '#fbf8f1'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff7a2a'; c.fillRect(0, 0, w, 112); c.fillStyle = '#190a01'; c.font = `700 46px ${FONT}`; c.fillText(when, 34, 74); c.fillStyle = '#0a1020'; c.font = `750 64px ${FONT}`; c.fillText(k < 2 ? 'Replaced' : 'Worn', 34, 220); c.fillText('bearing', 34, 288); c.fillStyle = '#d5d0c4'; c.fillRect(34, 340, 412, 3); c.fillStyle = '#4c566b'; c.font = `500 34px ${FONT}`; ['Pump 7, Line 2', 'Drive side', k < 2 ? 'Closed' : 'Open'].forEach((q, i) => c.fillText(q, 34, 404 + i * 58)); });
    const m = mesh(new THREE.PlaneGeometry(0.6, 0.7875), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, fog: false, transparent: true, depthTest: false, color: 0xb4b4b4 })); m.castShadow = false; m.renderOrder = 20; m.visible = false; scene.add(m); return m;
  });
  return { g, list, trio };
}

export function createWorld(renderer) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020409); scene.fog = new THREE.Fog(0x030304, 10, 17);
  // studio softboxes, only seen in reflections
  const env = new THREE.Scene(); env.background = new THREE.Color(0x05070b);
  const soft = (x, y, z, w, h, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
  soft(0, 9, 1, 9, 2.4, 0xfff3e6, 11); soft(-9, 3, 5, 1.2, 9, 0xdbe3ee, 8); soft(9, 2, 6, 0.8, 9, 0xffb486, 6); soft(0, 3, -10, 18, 4, 0x9aa5b8, 1.6); soft(3, 6, 9, 4, 0.8, 0xffffff, 5); soft(0, -6, 0, 20, 20, 0x0b0e14, 1);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.02).texture; pm.dispose();

  const hemi = new THREE.HemisphereLight(0x3c5e9e, 0x0a0806, 0.25); scene.add(hemi);
  const key = new THREE.SpotLight(0xfff0de, 190, 16, 0.62, 0.7, 2); key.position.set(-0.3, 6.6, 2.2); key.target.position.set(0, 0.8, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02; key.shadow.radius = 5; key.shadow.camera.near = 1; key.shadow.camera.far = 14; scene.add(key, key.target);
  const rim = new THREE.SpotLight(0x5b93ff, 160, 20, 0.7, 0.9, 2); rim.position.set(5, 4.6, -5); rim.target.position.set(0, 1, 0); scene.add(rim, rim.target);
  const sun = new THREE.DirectionalLight(0xffb87c, 0); sun.position.set(-15, 10.5, -19); sun.target.position.set(0, 0, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 14, bottom: -12, near: 2, far: 60 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 4; scene.add(sun, sun.target);
  const back = [[-7, -8], [7.5, -8]].map(([x, z]) => { const p = new THREE.PointLight(0xffb070, 60, 14, 2); p.position.set(x, 5, z); scene.add(p); return p; });

  const lamps = [lamp(scene, -0.2, 6.6, 1.2, 6.6), lamp(scene, -7, 6.2, -7.4, 6.2), lamp(scene, 7.5, 6.2, -7.4, 6.2), lamp(scene, 0.6, 6.2, -7.4, 6.2)];
  const pump = buildPump(); scene.add(pump.root);
  const hall = buildHall(scene);

  // warning beacon
  const bec = new THREE.Group(); bec.position.set(-2.75, 0, -1.2); scene.add(bec);
  bec.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.5, 16), M.steel, 0, 1.25), mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.1, 32), M.iron, 0, 2.52));
  const becM = phys({ color: 0xff5a10, transparent: true, opacity: 0.75, roughness: 0.1, clearcoat: 1, emissive: 0xff4a00, emissiveIntensity: 2 }); bec.add(mesh(new THREE.CapsuleGeometry(0.13, 0.14, 8, 32), becM, 0, 2.7));
  const becR = new THREE.Group(); becR.position.y = 2.7; bec.add(becR);
  const becL = new THREE.SpotLight(0xff5512, 220, 16, 0.5, 0.8, 1.7); becL.target.position.set(6, -0.8, 0); becR.add(becL, becL.target);
  const beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec3 vn,ve;varying float l;void main(){l=uv.y;vec4 m=modelViewMatrix*vec4(position,1.);ve=-m.xyz;vn=normalMatrix*normal;gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform float k;varying vec3 vn,ve;varying float l;void main(){float e=pow(abs(dot(normalize(vn),normalize(ve))),2.);gl_FragColor=vec4(vec3(1.,.27,.04)*e*pow(clamp(l,0.,1.),2.4)*.42*k,1.);}' });
  [0, PI].forEach((a) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 1.5, 6, 40, 1, true).translate(0, -3, 0).rotateZ(PI / 2), beamM); c.rotation.y = a; becR.add(c); });

  // sun shafts through the windows
  const shaftM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, t: { value: 0 } }, vertexShader: 'varying vec2 u;varying vec3 w;void main(){u=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}', fragmentShader: `uniform float k,t;varying vec2 u;varying vec3 w;${NOISE} void main(){float e=smoothstep(0.,.35,u.x)*smoothstep(1.,.65,u.x)*pow(clamp(u.y,0.,1.),1.3);gl_FragColor=vec4(vec3(1.,.55,.24)*e*(.4+.9*fbm(w*.5+t*.04))*k*.15,1.);}` });
  const sd = sun.position.clone().normalize();
  for (let x = -24; x <= 18; x += 3) { const len = 26, a = V(x, 9, -18.4), b = a.clone().addScaledVector(sd, -len), geo = new THREE.BufferGeometry(), w = 0.95; geo.setAttribute('position', new THREE.Float32BufferAttribute([a.x - w, a.y + 1, a.z, a.x + w, a.y + 1, a.z, b.x - w * 1.6, b.y, b.z, b.x + w * 1.6, b.y, b.z], 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2)); geo.setIndex([0, 2, 1, 1, 2, 3]); const m = new THREE.Mesh(geo, shaftM); m.frustumCulled = false; scene.add(m); }

  // dust in the light
  const dn = 700, dp = new Float32Array(dn * 3), ds = new Float32Array(dn); for (let i = 0; i < dn; i++) { dp.set([(rand() - 0.5) * 20, rand() * 7, (rand() - 0.6) * 14], i * 3); ds[i] = rand(); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('s', new THREE.BufferAttribute(ds, 1));
  const dustM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, d: { value: 0 }, px: { value: 1 } }, vertexShader: 'attribute float s;uniform float t,px;varying float a;void main(){vec3 p=position;p.y=mod(p.y+t*.05*(s+.3),7.);p.x+=sin(t*.2+s*40.)*.4;p.z+=cos(t*.17+s*30.)*.4;vec4 m=modelViewMatrix*vec4(p,1.);a=(.25+.75*s)*smoothstep(.8,2.5,-m.z)*exp(-length(p.xz)*.13);gl_PointSize=px*(5.+16.*s)/-m.z*2.;gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform float d;varying float a;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(mix(vec3(1.,.76,.5),vec3(1.,.6,.32),d)*smoothstep(.5,.0,r)*a*.4,1.);}' });
  const backM = new THREE.ShaderMaterial({ depthWrite: false, fog: false, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float k;varying vec2 u;void main(){vec2 p=(u-vec2(.52,.2))*vec2(2.1,1.5);float g=exp(-dot(p,p)*2.6);gl_FragColor=vec4(vec3(.0022,.0024,.003)+vec3(.15,.143,.136)*g*k,1.);}' });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(90, 34), backM); backdrop.position.set(2, 15, -17); backdrop.renderOrder = -5; scene.add(backdrop);
  const dust = new THREE.Points(dg, dustM); dust.frustumCulled = false; dust.visible = false; scene.add(dust);
  lamps.forEach((l) => { l.g.visible = false; }); bec.visible = false; pump.cable.visible = false;

  return { scene, pump, hall, lamps, key, rim, sun, hemi, back, bec, becR, becL, becM, beamM, shaftM, dustM, backM, hats: hats(scene), tickets: tickets(scene) };
}
