// Scroll, interaction, camera and sound. The objects live in world.js.
import * as THREE from 'three';
import { EffectComposer } from './EffectComposer.js';
import { RenderPass } from './RenderPass.js';
import { UnrealBloomPass } from './UnrealBloomPass.js';
import { OutputPass } from './OutputPass.js';
import { ShaderPass } from './ShaderPass.js';
import { createWorld } from './world.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (a) => new THREE.Vector3(...a);
const still = matchMedia('(prefers-reduced-motion: reduce)');

const canvas = $('#stage');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) { document.documentElement.classList.add('flat'); }
if (renderer) document.fonts.load('700 40px Archivo').catch(() => 0).then(start);

function start() {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const W = createWorld(renderer), { scene, pump, hall } = W;
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const comp = new EffectComposer(renderer, rt);
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.7, 0.92);
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, t: { value: 0 }, d: { value: 0 } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse;uniform float t,d;varying vec2 u;
    float r(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){vec2 c=u-.5;float q=dot(c,c);vec3 k=texture2D(tDiffuse,u).rgb;
    float l=dot(k,vec3(.3,.6,.1));k=mix(k,k*mix(vec3(.86,.98,1.14),vec3(1.05,1.,.93),l),.55*(1.-d));
    k*=1.-q*mix(1.15,.6,d);k+=(r(u+fract(t))-.5)*.014;gl_FragColor=vec4(k,1.);}`,
  });
  comp.addPass(new RenderPass(scene, cam));
  comp.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: grade.material.vertexShader, fragmentShader: 'uniform sampler2D tDiffuse;varying vec2 u;void main(){vec3 k=texture2D(tDiffuse,u).rgb;k=vec3(k.r==k.r?k.r:0.,k.g==k.g?k.g:0.,k.b==k.b?k.b:0.);gl_FragColor=vec4(clamp(k,0.,40.),1.);}' })); comp.addPass(bloom); comp.addPass(new OutputPass()); comp.addPass(grade);

  // ---- size and quality
  let w = 1, h = 1, phone = false, pr = 1, quality = 1;
  function size() {
    w = innerWidth; h = canvas.clientHeight || innerHeight; phone = w < 800;
    pr = Math.min(devicePixelRatio || 1, phone ? 1.6 : 1.5) * quality;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); comp.setPixelRatio(pr); comp.setSize(w, h);
    bloom.setSize(w * pr / 2, h * pr / 2); W.dustM.uniforms.px.value = pr * h / 700;
    hall.reflector.getRenderTarget().setSize(Math.round(w * pr / 2.2), Math.round(h * pr / 2.2));
    cam.aspect = w / h; measure();
  }

  // ---- story position: chapter + how far through it
  const chapters = $$('[data-ch]'); let tops = [];
  const measure = () => { tops = chapters.map((c) => c.getBoundingClientRect().top + scrollY); };
  function chapterAt() {
    const y = scrollY; let i = 0; while (i < tops.length - 1 && y >= tops[i + 1]) i++;
    if (i === tops.length - 1) return i; if (i === tops.length - 2 && y > tops[i + 1] - h) return i + 1;
    return i + Math.min(0.999, clamp((y - tops[i]) / chapters[i].offsetHeight));
  }

  // camera: p, position, target, lens, picture shift (right on wide screens)
  const K = [
    [0.0, [-5.1, 0.95, 8.3], [0.1, 1.5, 0], 31, 0.22],
    [0.45, [-4.8, 1.05, 7.9], [0.1, 1.47, 0], 31, 0.22],
    [1.0, [-3.3, 1.9, 4.6], [-0.7, 1.35, 0], 34, 0.2],
    [1.45, [-2.9, 2.0, 4.3], [-0.7, 1.4, 0], 34, 0.2],
    [2.0, [-1.35, 2.25, 2.5], [-0.95, 1.95, 0.2], 34, 0.2],
    [2.18, [-1.3, 2.25, 2.4], [-0.95, 1.95, 0.2], 34, 0.2],
    [2.36, [1.6, 2.7, 8.6], [0, 1.6, 0], 38, 0.16],
    [2.86, [1.2, 2.3, 8.0], [0, 1.6, 0], 38, 0.16],
    [3.1, [0.9, 1.9, 15.6], [0.35, 1.7, 0], 24, 0.0],
    [3.42, [0.7, 2.0, 15.0], [0.35, 1.7, 0], 24, 0.0],
    [3.72, [1.7, 2.7, 3.7], [0.75, 2.2, 0.5], 34, 0.18],
    [4.0, [2.7, 2.2, 5.9], [0.45, 1.6, 0.1], 36, 0.18],
    [4.4, [3.2, 1.9, 6.6], [0.2, 1.4, 0], 36, 0.18],
    [5.0, [4.9, 1.6, 10.2], [-0.1, 2.0, -1.5], 38, 0.16],
    [5.5, [3.7, 1.4, 9.7], [-0.1, 2.0, -1.5], 38, 0.16],
    [6.0, [12.5, 4.2, 9.6], [10, 0.5, 0.4], 32, 0.19],
    [6.93, [12.5, 4.2, 9.6], [10, 0.5, 0.4], 32, 0.19],
    [7.0, [-5.1, 0.95, 8.3], [0.1, 1.5, 0], 31, 0.22],
    [9.0, [-5.1, 0.95, 8.3], [0.1, 1.5, 0], 31, 0.22],
  ].map(([p, a, b, f, s]) => ({ p, a: V(a), b: V(b), f, s }));
  const cp = new THREE.Vector3(), ct = new THREE.Vector3(); let fov = 34, shift = 0;
  function shot(p) {
    let i = 0; while (i < K.length - 2 && p >= K[i + 1].p) i++;
    const A = K[i], B = K[i + 1], t = ss(A.p, B.p, p);
    // cut, not fly, back to the pump at the end
    if (A.p === 6.93) { const c = t < 0.5 ? A : B; cp.copy(c.a); ct.copy(c.b); fov = c.f; shift = c.s; cp.y += (t < 0.5 ? t : 1 - t) * 2.2; return 1 - Math.abs(t - 0.5) * 2; }
    cp.lerpVectors(A.a, B.a, t); ct.lerpVectors(A.b, B.b, t); fov = mix(A.f, B.f, t); shift = mix(A.s, B.s, t); return 0;
  }

  // ---- interaction state
  let fixed = 0, holding = false, holdDone = false, ring = 0, ringOn = false, speed = 1, dawn = 0, mt = 0, p = 0, target = 0, exp = 0;
  const mouse = new THREE.Vector2(9, 9), look = new THREE.Vector2(), drag = { on: false, x: 0, y: 0, yaw: 0, pitch: 0 };
  const ray = new THREE.Raycaster();
  addEventListener('pointermove', (e) => {
    mouse.set(e.clientX / w * 2 - 1, -(e.clientY / h) * 2 + 1);
    if (drag.on) { drag.yaw = clamp(drag.yaw - (e.clientX - drag.x) * 0.005, -1.5, 1.5); drag.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.003, -0.25, 0.6); drag.x = e.clientX; drag.y = e.clientY; }
  }, { passive: true });
  addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') mouse.set(e.clientX / w * 2 - 1, -(e.clientY / h) * 2 + 1); }, { passive: true });
  $('#story').addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && !e.target.closest('a,button,input,.card')) { drag.on = true; drag.x = e.clientX; drag.y = e.clientY; document.body.classList.add('drag'); } });
  addEventListener('pointerup', () => { drag.on = false; document.body.classList.remove('drag'); });

  $('#scan').addEventListener('click', () => { ringOn = true; const c = chapters[2]; scrollTo({ top: tops[2] + (c.offsetHeight) * 0.33, behavior: still.matches ? 'auto' : 'smooth' }); });
  const hold = $('#hold'), press = (v) => (e) => { if (e.type.startsWith('key') && e.key !== ' ' && e.key !== 'Enter') return; if (e.type !== 'pointerleave' && e.type !== 'blur') e.preventDefault(); holding = v; if (v && still.matches) fixed = 1; };
  hold.addEventListener('pointerdown', press(true)); hold.addEventListener('keydown', press(true));
  ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach((n) => hold.addEventListener(n, press(false)));
  hold.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- parts and cards under the pointer
  const name = $('#partname'), info = $('#partinfo'); let hot = null;
  function pick(p3) {
    let label = null;
    if (Math.abs(mouse.x) <= 1 && exp > 0.6 && p3 < 4.3) {
      ray.setFromCamera(mouse, cam);
      const hit = ray.intersectObjects(pump.parts.filter((q) => q.visible), true)[0];
      if (hit) { let o = hit.object; while (!o.userData.name) o = o.parent; label = o; }
    }
    const list = W.tickets.list; let card = null;
    if (!label && ring > 0.6) { ray.setFromCamera(mouse, cam); const hit = ray.intersectObjects(list)[0]; if (hit) card = hit.object; }
    list.forEach((c) => { c.userData.hov = mix(c.userData.hov, c === card ? 1 : 0, 0.18); });
    if (label !== hot) { hot = label; if (hot) info.innerHTML = `<strong>${hot.userData.name}</strong> ${hot.userData.text}`; }
    if (card) { name.textContent = `${card.userData.job}, ${card.userData.months} ${card.userData.months === 1 ? 'month' : 'months'} ago`; }
    if (label) name.textContent = label.userData.name;
    name.classList.toggle('on', !!(label || card));
    if (label || card) name.style.transform = `translate(${(mouse.x + 1) / 2 * w + 16}px,${(1 - mouse.y) / 2 * h - 44}px)`;
  }

  // ---- price, with a hard hat for every person
  const H = W.hats, counts = window.crew; // set by the calculator in index.html
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), E = new THREE.Euler(), L = new THREE.Matrix4();
  const local = [new THREE.Matrix4(), new THREE.Matrix4().compose(new THREE.Vector3(0, 0.0, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)), new THREE.Vector3(1, 1, 1)), new THREE.Matrix4().compose(new THREE.Vector3(0, 0.028, 0.13), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0, 0)), new THREE.Vector3(1, 1, 1))];
  let wide = 1;
  function drawHats(now, active) {
    const all = counts.tech + counts.admin, cols = Math.min(10, Math.max(4, Math.ceil(Math.sqrt(all * 1.5)))), rows = Math.ceil(all / cols);
    wide = mix(wide, Math.max(1, cols / 4.6, rows / 3.6), 0.07);
    [['admin', 20, 0], ['tech', 100, counts.admin]].forEach(([k, max, off]) => {
      const born = H.born[k];
      for (let i = 0; i < max; i++) {
        const on = i < counts[k] && active; if (on && born[i] == null) born[i] = now + Math.min(i, 24) * 0.03; if (!on) born[i] = null;
        const idx = i + off, c = idx % cols, r = Math.floor(idx / cols), age = on ? now - born[i] : -1;
        let y = -5; if (on) { const t = still.matches ? 9 : age; const f = 0.55; if (t < 0) y = -5; else if (t < f) y = 4.6 * (1 - (t / f) ** 2); else { const b = t - f; y = Math.abs(Math.sin(b * 7)) * 0.5 * Math.exp(-b * 3.6); } }
        const wob = on && age > 0.55 ? Math.sin(age * 16) * 0.22 * Math.exp(-(age - 0.55) * 3) : 0, seed = Math.sin(idx * 91.7) * 0.5;
        P.set((c - (cols - 1) / 2) * 1.08 + seed * 0.1, y + 0.02, ((rows - 1) / 2 - r) * 1.12 + Math.cos(idx * 47) * 0.08); Q.setFromEuler(E.set(wob, seed * 0.7, wob * 0.6)); M4.compose(P, Q, S);
        H[k].forEach((im, j) => { im.setMatrixAt(i, L.multiplyMatrices(M4, local[j])); });
      }
      H[k].forEach((im) => { im.instanceMatrix.needsUpdate = true; });
    });
  }

  // ---- sound, made on the fly
  let snd = null;
  $('#sound').addEventListener('click', () => {
    if (!snd) {
      const A = new (window.AudioContext || window.webkitAudioContext)(), out = A.createGain(); out.gain.value = 0; out.connect(A.destination);
      const hum = A.createGain(), lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; hum.connect(lp).connect(out);
      const osc = [29.6, 59.2, 118.6].map((f, i) => { const o = A.createOscillator(), g = A.createGain(); o.type = i ? 'triangle' : 'sawtooth'; o.frequency.value = f; g.gain.value = [0.35, 0.4, 0.14][i]; o.connect(g).connect(hum); o.start(); return [o, f]; });
      const nb = A.createBuffer(1, A.sampleRate * 2, A.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const noise = () => { const n = A.createBufferSource(); n.buffer = nb; n.loop = true; n.start(); return n; };
      const air = A.createGain(), al = A.createBiquadFilter(); al.type = 'lowpass'; al.frequency.value = 500; noise().connect(al).connect(air).connect(out);
      const rat = A.createGain(), rb = A.createBiquadFilter(), am = A.createGain(), lfo = A.createOscillator(), ld = A.createGain(); rb.type = 'bandpass'; rb.frequency.value = 2100; rb.Q.value = 3; am.gain.value = 0.5; lfo.type = 'sawtooth'; lfo.frequency.value = 17; ld.gain.value = 0.5; lfo.connect(ld).connect(am.gain); lfo.start(); noise().connect(rb).connect(am).connect(rat).connect(out);
      snd = { A, out, hum, air, rat, osc, on: false };
    }
    snd.on = !snd.on; snd.A.resume(); $('#sound').setAttribute('aria-pressed', snd.on); $('#sound span').textContent = snd.on ? 'Sound on' : 'Hear Pump 7';
  });

  // ---- labels pinned to the machine
  const pins = [[$('#scan'), new THREE.Vector3(-1.041, 1.976, 0.276), (q) => ss(1.75, 1.95, q) * (1 - ring * 2.5) * (1 - ss(2.18, 2.24, q))], [$('#hotpin'), new THREE.Vector3(), (q) => ss(0.75, 0.95, exp) * (1 - ss(0.04, 0.12, fixed)) * (1 - ss(3.5, 3.58, q) + ss(4.0, 4.06, q)) * (1 - ss(4.6, 4.8, q))]];
  const times = [[0, 167], [1, 169], [2, 178], [3, 200], [4, 262], [4.5, 285], [5, 360], [20, 360]];
  const h1 = $('h1'), clock = $('#clock'), state = $('#state'); let last = '';

  let forceT = null; const white = new THREE.Color(0xffffff); const bM = new THREE.Matrix4(), BQ = new THREE.Quaternion(); let belt = 0, prev = performance.now(), slow = 0, frames = 0, first = true, tnow = 0;
  const opaque = $('#after'), final = chapters[chapters.length - 1];

  function update(dt, now) {
    target = chapterAt(); p = still.matches || first ? target : mix(p, target, 1 - Math.exp(-dt * 5.5)); if (Math.abs(p - target) > 2.4) p = target;
    // fixing it: hold the button, or keep scrolling
    if (holding) fixed = Math.min(1, fixed + dt / 2.6); else if (fixed > 0 && fixed < 1) fixed = fixed > 0.82 ? Math.min(1, fixed + dt / 2) : Math.max(0, fixed - dt / 1.6);
    fixed = Math.max(fixed, ss(4.42, 4.72, p)); if (p < 2.9) fixed = 0;
    const isFixed = fixed > 0.985; if (isFixed !== holdDone) { holdDone = isFixed; chapters[4].classList.toggle('done', isFixed); hold.disabled = isFixed; $('#holdnote').textContent = isFixed ? 'Bearing in, line running. Keep scrolling.' : 'Or keep scrolling and Crew B will do it.'; }
    hold.style.setProperty('--f', fixed);
    mt = fixed > 0.985 ? (still.matches ? 99 : mt + dt) : 0; if (forceT != null && fixed > 0.985) mt = forceT; if (p > 4.8) mt = Math.max(mt, (p - 4.8) * 40);
    const quiet = fixed > 0.985 ? 1 - ss(0.5, 2.2, mt) : 0, timed = ss(1.8, 6.2, mt);
    const swap = ss(0.0, 0.34, fixed), close = ss(0.34, 0.86, fixed);
    exp = ss(2.91, 3.12, p) * (1 - close);
    const run = p < 2.9 ? 1 - ss(2.8, 2.9, p) : ss(0.5, 1.9, mt); speed = mix(speed, run, 1 - Math.exp(-dt * 2)); if (first) speed = run;
    dawn = Math.max(ss(4.78, 5.1, p), p > 3.9 ? timed : 0); const bad = 1 - ss(2.9, 3, p) * 0 - 1 * (fixed > 0.3 ? 1 : 0), alarm = fixed > 0.985 ? 0 : 1;
    ringOn = p > 2.22 && p < 2.9; const pat = ss(2.42, 2.52, p) * (1 - ss(2.88, 2.93, p)); chapters[2].classList.toggle('late', p > 2.43); ring = still.matches ? (ringOn ? 1 : 0) : mix(ring, ringOn ? 1 : 0, 1 - Math.exp(-dt * 3));

    // pump
    pump.parts.forEach((g) => { const o = g.userData; const lead = ss(o.order * 0.07, 0.72 + o.order * 0.07, exp); g.position.copy(o.base).addScaledVector(o.off, lead); });
    const { bOld, bNew, old, glow } = pump; const heat = ss(0.5, 1, exp) * (1 - swap);
    bOld.visible = swap < 0.99 && fixed < 0.5; bNew.visible = fixed > 0.02 || p > 4.75;
    bOld.position.y -= swap * swap * 2.6; bOld.position.z += swap * 0.8; bOld.rotation.z = swap * 1.4;
    if (fixed < 0.4) { bNew.position.y += (1 - swap) * 2.4; }
    const face = ss(0.3, 1, exp); old.g.rotation.y = -face * 0.95; bNew.children[0].rotation.y = -face * 0.95;
    old.race.emissiveIntensity = heat * (2.6 + Math.sin(now * 7) * 0.5); glow.material.opacity = heat * (0.75 + Math.sin(now * 7) * 0.1); glow.visible = heat > 0.01;
    const rot = dt * speed * 17; if (!still.matches) { pump.spin.forEach((s) => { s.rotation.x += rot * (s === pump.old.balls || s === pump.spin[6] ? 0.4 : 1); }); if (exp > 0.8) { old.balls.rotation.x += dt * 0.5; bNew.children[0].children[2].rotation.x += dt * 1.5; } }
    const shake = still.matches ? 0 : speed * (bad > 0 ? 1 : 0.06) * (1 - exp); pump.root.position.set(Math.sin(now * 61) * 0.0035 * shake, Math.sin(now * 83) * 0.003 * shake, 0);
    pump.needle.rotation.z = mix(1.9, -0.7, speed) + (still.matches ? 0 : Math.sin(now * 23) * 0.09 * shake + Math.sin(now * 3) * 0.02);
    pump.sight.material.emissiveIntensity = 0.4 + speed * 0.5;

    // line 2
    belt = (belt + (still.matches ? 0 : dt * speed * 1.5)) % 0.34; const N = hall.N;
    for (let i = 0; i < N; i++) { const x = (i - N / 2) * 0.34 + belt; P.set(x, 1.17, 0); bM.compose(P, BQ, S); hall.bottles.setMatrixAt(i, bM); P.y = 1.17 + 0.64; bM.compose(P, BQ, S.setScalar(x > 4.6 ? 1 : 0.0001)); hall.caps.setMatrixAt(i, bM); P.y = 1.17 + 0.2; S.setScalar(1); bM.compose(P, BQ, S); hall.labels.setMatrixAt(i, bM); }
    hall.bottles.instanceMatrix.needsUpdate = hall.caps.instanceMatrix.needsUpdate = hall.labels.instanceMatrix.needsUpdate = true;
    if (!still.matches) hall.rot.rotation.y -= dt * speed * 1.2;
    hall.pilot.material.emissive.setHex(speed > 0.5 && fixed > 0.5 ? 0xdfe8ff : 0xff5a10);

    // light: a black studio. Orange edge light means trouble; white light means running.
    const inHats = p > 5.55 && p < 6.965, dim = 1 - quiet * 0.95 - (fixed < 0.985 ? fixed * 0.45 : 0), warn = still.matches ? 0.85 : 0.8 + Math.sin(now * 4.6) * 0.2;
    scene.environmentIntensity = (mix(1.2, 1.5, dawn) + exp * 0.75) * dim; W.hemi.color.setHex(0xffffff); W.hemi.intensity = mix(0.3, 0.8, dawn) * dim;
    W.key.color.setHex(0xffffff); W.key.angle = 0.85; W.key.penumbra = 1; W.key.intensity = (mix(330, 560, dawn) + exp * 260) * dim; W.key.distance = 24;
    if (inHats) { W.key.position.set(8, 9, 5); W.key.target.position.set(10, 0, 0); } else { W.key.position.set(-2.6, 7.2, 3.6); W.key.target.position.set(0, 0.8, 0); }
    W.rim.color.setHex(0xff6a1f).lerp(white, dawn); W.rim.intensity = mix(alarm * 260 * warn, 230, dawn);
    W.sun.castShadow = false; W.sun.color.setHex(0xffffff); W.sun.position.set(-8, 12, 7); W.sun.intensity = dawn * 1.5;
    W.back.forEach((b) => { b.color.setHex(0xffffff); b.position.y = 4.2; b.position.z = -4.6; b.intensity = mix(3, 95, dawn) * dim; });
    W.becL.intensity = 0; W.beamM.uniforms.k.value = 0; W.shaftM.uniforms.k.value = 0; W.backM.uniforms.k.value = dawn; hall.reflector.material.uniforms.wet.value = 1;
    bloom.strength = mix(0.2, 0.1, dawn); grade.uniforms.t.value = still.matches ? 0 : now % 7; grade.uniforms.d.value = 1;

    shade();
    // 38 work orders, thrown out of the tag and into orbit
    W.tickets.g.visible = ring > 0.01;
    if (ring > 0.01) W.tickets.list.forEach((c) => { const u = c.userData, d = clamp(ring * 1.7 - u.i * 0.018), e = 1 - (1 - d) ** 3, a = u.a + (still.matches ? 0 : now * 0.12) + (1 - e) * 2.4, R = 2.75 + (u.i % 3) * 0.32 - u.hov * 0.35; P.set(Math.cos(a) * R, 0.75 + (u.i / 38) * 2.7 + Math.sin(now * 0.7 + u.i) * 0.04, Math.sin(a) * R * 0.92); c.position.set(mix(-0.95, P.x, e), mix(1.98, P.y, e), mix(0.3, P.z, e)); c.scale.setScalar(Math.max(0.001, e * (1 + u.hov * 0.5) * (1 - pat * 0.45))); if (!phone) { const sx = (S.copy(c.position).project(cam).x + 1) / 2; c.scale.multiplyScalar(Math.max(0.001, ss(0.4, 0.5, sx))); S.setScalar(1); } c.material.emissiveIntensity = 0.28 * (1 - pat * 0.97); c.material.color.setScalar(1 - pat * 0.9); c.lookAt(mix(P.x * 3, cam.position.x, 0.35 + u.hov * 0.65), P.y + (cam.position.y - P.y) * u.hov, mix(P.z * 3, cam.position.z, 0.35 + u.hov * 0.65)); });
    drawHats(now, p > 5.72 && p < 6.965); H.g.visible = inHats;

    // camera
    const cut = shot(p); if (p > 3.9 && p < 5) { const z = K.find((k) => k.p === 5), e = ss(2, 6.4, mt) * (still.matches ? 0 : 1); fov -= ss(0, 1, fixed) * 7 * (1 - e); cp.lerp(z.a, e); ct.lerp(z.b, e); fov = mix(fov, z.f, e); shift = mix(shift, z.s, e); } const m = still.matches ? 0 : 1;
    look.x = mix(look.x, Math.abs(mouse.x) <= 1 ? mouse.x : 0, 1 - Math.exp(-dt * 3)); look.y = mix(look.y, Math.abs(mouse.y) <= 1 ? mouse.y : 0, 1 - Math.exp(-dt * 3));
    if (!drag.on) { drag.yaw *= Math.exp(-dt * 1.6); drag.pitch *= Math.exp(-dt * 1.6); }
    const off = cp.clone().sub(ct); if (inHats) off.multiplyScalar(mix(1, wide, 0.9)); const portrait = clamp((1.25 - cam.aspect) / 0.8); off.multiplyScalar(1 + portrait * (p > 2.95 && p < 3.55 ? 0.1 : p > 2.2 && p < 2.95 ? 0.9 : 0.62)); if (portrait > 0.3 && p > 2.95 && p < 3.6) ct.x += mix(-2.4, 3.2, ss(3.06, 3.42, p)) * portrait * (1 - ss(3.44, 3.6, p));
    off.applyAxisAngle(THREE.Object3D.DEFAULT_UP, drag.yaw - look.x * 0.09 * m); off.y += drag.pitch * off.length() * 0.6 + look.y * 0.16 * m;
    cam.position.copy(ct).add(off); cam.position.y = Math.max(0.35, cam.position.y + (m ? Math.sin(now * 0.5) * 0.02 : 0)); cam.lookAt(ct); cam.fov = fov; cam.near = 0.1; cam.setViewOffset(w, h, phone ? 0 : -shift * w, phone ? h * (inHats ? 0.385 : 0.17) : 0, w, h); cam.updateMatrixWorld();
    canvas.style.opacity = cut ? 1 - cut * 0.95 : 1;

    W.tickets.trio.forEach((c, k) => { c.visible = pat > 0.01; if (!c.visible) return; const fr = P.set(0, 0, -1).applyQuaternion(cam.quaternion).clone(), rt2 = P.set(1, 0, 0).applyQuaternion(cam.quaternion).clone(), e = clamp(pat * 1.5 - k * 0.2), z = (phone ? 4.6 : 3.7); c.position.copy(cam.position).addScaledVector(fr, z).addScaledVector(rt2, (k - 1) * (phone ? 0.03 : 0.68)); c.position.y += -0.02 + (1 - ss(0, 1, e)) * -1.8 + (phone ? 0.38 - k * 0.3 : 0.05); c.renderOrder = 20 + k; c.quaternion.copy(cam.quaternion); c.scale.setScalar(phone ? 1.08 : 1); });
    const tr = speed * (fixed > 0.5 || still.matches ? 0 : 1) * (p < 1 ? 1 : 0); h1.style.fontVariationSettings = `"wdth" ${(110 + Math.sin(now * 46) * 1.1 * tr).toFixed(2)}`;
    { const d = cam.position.distanceTo(ct); scene.fog.near = d + mix(1.5, 5, dawn); scene.fog.far = d + mix(8.5, 24, dawn); scene.fog.color.setRGB(0.003 + dawn * 0.016, 0.003 + dawn * 0.0165, 0.004 + dawn * 0.018); scene.background.setRGB(0.0022, 0.0024, 0.003); }
    // pins
    pins[1][1].copy(pump.bOld.position).add(P.set(0.5, 0.3, 0)); if (fixed > 0) pins[1][1].y = 9;
    pins.forEach(([el, at, a]) => { const o = clamp(a(p)); el.style.opacity = o; el.style.visibility = o < 0.05 ? 'hidden' : 'visible'; P.copy(at).project(cam); if (el.lastElementChild) el.lastElementChild.style.translate = `${Math.min(0, w - 12 - (P.x + 1) / 2 * w - el.lastElementChild.offsetLeft - el.lastElementChild.offsetWidth)}px 0`; el.style.transform = `translate(${(P.x + 1) / 2 * w}px,${(1 - P.y) / 2 * h}px)`; });
    { const a = P.set(-1.141, 1.976, 0.276).project(cam).x, b = P.set(-0.941, 1.976, 0.276).project(cam).x; $('#scan').style.setProperty('--s', Math.round((b - a) / 2 * w) + 'px'); }
    pick(p); canvas.classList.toggle('hand', !!hot);

    // clock and line state
    let i = 0; while (p >= times[i + 1][0]) i++; const m0 = mix(times[i][1], times[i + 1][1], ss(times[i][0], times[i + 1][0], p)), mins = Math.floor(mix(m0, 360, timed)); const s = `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')} a.m.`, L2 = speed > 0.5 ? (fixed > 0.5 ? 'Line 2 running' : 'Line 2 running, Pump 7 noisy') : 'Line 2 stopped'; if (s + L2 !== last) { last = s + L2; document.title = fixed > 0.5 && dawn > 0.6 ? 'Less downtime. MicroMain CMMS and EAM' : `${s} Pump 7 is noisy. MicroMain`; clock.textContent = s; state.textContent = L2; state.dataset.ok = fixed > 0.5 && speed > 0.5; }
    if (snd) { const T = snd.A.currentTime, vis = scrollY < tops[6] || p > 6.8, on = snd.on && vis ? 1 : 0; snd.out.gain.setTargetAtTime(on * 0.32, T, 0.2); snd.hum.gain.setTargetAtTime(0.15 + speed * 0.75, T, 0.1); snd.air.gain.setTargetAtTime(0.05 + speed * 0.12, T, 0.1); snd.rat.gain.setTargetAtTime(fixed > 0.5 ? 0 : speed * 0.75, T, 0.05); snd.osc.forEach(([o, f]) => o.frequency.setTargetAtTime(f * (0.35 + speed * 0.65), T, 0.15)); }
    first = false;
  }

  const shades = [...document.querySelectorAll('#shade i')];
  const says = chapters.map((c) => c.querySelector('.say'));
  function shade() {
    const o = [0, 0, 0], small = w < 800;
    chapters.forEach((c, i) => { const top = tops[i] - scrollY, see = clamp((Math.min(top + c.offsetHeight, h) - Math.max(top, 0)) / h); if (says[i] && i < 7) says[i].style.opacity = (1 - clamp((h - top - c.offsetHeight) / h * 2.4 - 0.1)).toFixed(3); o[i === 6 || (small ? i === 5 : i === 7) ? 2 : i === 3 ? 1 : 0] += see; });
    shades.forEach((el, i) => { el.style.opacity = Math.min(1, o[i]).toFixed(3); });
  }
  function covered() { const a = opaque.getBoundingClientRect(); return a.top <= 0 && a.bottom >= h; }
  function frame(t) {
    requestAnimationFrame(frame); const raw = t - prev; prev = t; if (document.hidden || covered()) return;
    const dt = Math.min(raw / 1000, 0.05); tnow += dt; update(dt, tnow); comp.render(dt);
    if (raw < 2000 && ++frames > 20) { slow += raw; if (frames >= 70) { const avg = slow / 50; frames = 0; slow = 0; if (avg > 90) { quality = 0.5; hall.reflector.visible = false; bloom.enabled = false; size(); } else if (avg > 24 && quality > 0.5) { quality = Math.max(0.5, quality - 0.17); size(); } else if (avg > 40) { hall.reflector.visible = false; bloom.enabled = false; W.sun.shadow.autoUpdate = false; } } }
  }
  addEventListener('resize', size); new ResizeObserver(measure).observe(document.body);
  size(); update(0.016, 0); comp.render(0.016); document.documentElement.classList.add('ready');
  if (!window.__hold) requestAnimationFrame(frame);
  window.night = { at(q, time = 3, f, mm) { forceT = mm; p = target = q; first = true; const i = Math.min(Math.floor(q), tops.length - 1); scrollTo(0, tops[i] + (q - i) * chapters[i].offsetHeight); ring = q > 2.22 && q < 2.9 ? 1 : 0; wide = 1; for (let k = 0; k < 3; k++) { if (f != null) fixed = f; first = true; update(0.03, time + k * 2); } comp.render(0.016); } };
}
