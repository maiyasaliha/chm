/* ---------- the screen saver: the padded cell, the glass cube, the one trapped inside ----------
   Comes on when the computer is left alone. Drag the cube to spin it; click off the cube, or press Esc, to wake. */
export const SS = (() => {
  const IDLE_MS = (() => { try { return localStorage.getItem('chm-seen-ss') ? 30000 : 20000; } catch(e){ return 30000; } })();
  let THREE, renderer, scene, camera, cube, glass, fig, lights = {}, panels = [], built = false, active = false, raf = 0;
  const ROOM = 18, HGT = 7.5, CS = 2.4, CY = .2 + CS * .87;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tmpQ, tmpM, gLocal, upright, dragging = false, vel = {x:0, y:0}, idleSpin = 0;
  const layer = document.getElementById('ss');

  function loadThree(){
    if (window.THREE) return Promise.resolve(window.THREE);
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/three.min.js'; s.onload = () => res(window.THREE); s.onerror = rej; document.head.appendChild(s); });
  }

  // texture + figure code shared with the cube exhibition (inserted by the build)
  function canvas(w, h){ const c = document.createElement('canvas'); c.width = w; c.height = h || w; return [c, c.getContext('2d')]; }
function cushions(bump){              // square tufted padding, like the cell walls
  const [c, g] = canvas(512), n = 4, s = 512 / n;
  g.fillStyle = bump ? '#000' : '#c9cec6'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++){
    const x = i * s, y = j * s, r = g.createRadialGradient(x + s * .45, y + s * .4, s * .05, x + s / 2, y + s / 2, s * .72);
    if (bump){ r.addColorStop(0, '#fff'); r.addColorStop(.55, '#d8d8d8'); r.addColorStop(1, '#2a2a2a'); }
    else { r.addColorStop(0, '#ffffff'); r.addColorStop(.6, '#f1f3ef'); r.addColorStop(1, '#cdd2ca'); }
    g.fillStyle = r; g.beginPath(); g.roundRect ? g.roundRect(x + 3, y + 3, s - 6, s - 6, 22) : g.rect(x + 3, y + 3, s - 6, s - 6); g.fill();
  }
  return c;
}
function tiles(line, light){ const [c, g] = canvas(512); g.fillStyle = light; g.fillRect(0, 0, 512, 512); g.fillStyle = line;
  g.fillRect(0, 0, 512, 3); g.fillRect(0, 256, 512, 3); g.fillRect(0, 0, 3, 512); g.fillRect(256, 0, 3, 512); return c; }
function rep(c, x, y){ const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); t.anisotropy = 8; return t; }


  function build(){
    tmpQ = new THREE.Quaternion(); tmpM = new THREE.Matrix4(); gLocal = new THREE.Vector3();
    const c = layer.querySelector('canvas');
    renderer = new THREE.WebGLRenderer({canvas:c, antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.outputEncoding = THREE.sRGBEncoding;
    scene = new THREE.Scene(); scene.background = new THREE.Color(0xf2f3f0); scene.fog = new THREE.Fog(0xf2f3f0, 11, 30);
    camera = new THREE.PerspectiveCamera(44, 1, .1, 100);
    lights.hemi = new THREE.HemisphereLight(0xffffff, 0xe4e8e1, 1); scene.add(lights.hemi);
    lights.key = new THREE.DirectionalLight(0xf5fbff, .45); lights.key.position.set(.8, HGT - .2, 1.2); lights.key.castShadow = true;
    lights.key.shadow.mapSize.set(2048, 2048); Object.assign(lights.key.shadow.camera, {left:-4, right:4, top:4, bottom:-4, near:1, far:12}); lights.key.shadow.radius = 5; scene.add(lights.key);

    const wallMat = new THREE.MeshStandardMaterial({map:rep(cushions(false), ROOM / 2.6, HGT / 2.6), bumpMap:rep(cushions(true), ROOM / 2.6, HGT / 2.6), bumpScale:.08, roughness:.95});
    [[0, -ROOM / 2, 0], [0, ROOM / 2, Math.PI], [-ROOM / 2, 0, Math.PI / 2], [ROOM / 2, 0, -Math.PI / 2]].forEach(([x, z, r]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, HGT), wallMat); m.position.set(x, HGT / 2, z); m.rotation.y = r; scene.add(m); });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, ROOM), new THREE.MeshStandardMaterial({map:rep(tiles('#cfd4cc', '#f4f5f2'), ROOM / 2.4, ROOM / 2.4), roughness:.35}));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, ROOM), new THREE.MeshStandardMaterial({map:rep(tiles('#dcdfd8', '#f6f7f4'), ROOM / 2, ROOM / 2), roughness:1}));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = HGT; scene.add(ceil);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++){
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .7), new THREE.MeshBasicMaterial({color:0xffffff, fog:false})); p.rotation.x = Math.PI / 2; p.position.set(i * 5, HGT - .01, j * 5); scene.add(p); panels.push(p); }

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(CS + .3, .2, CS + .3), new THREE.MeshStandardMaterial({color:0xf7f8f5, roughness:.8}));
    plinth.position.y = .1; plinth.receiveShadow = plinth.castShadow = true; scene.add(plinth);
    cube = new THREE.Group(); cube.position.y = CY; scene.add(cube);
    glass = new THREE.Mesh(new THREE.BoxGeometry(CS, CS, CS), new THREE.MeshStandardMaterial({color:0xffffff, transparent:true, opacity:.1, roughness:.1, depthWrite:false})); cube.add(glass);
    cube.add(new THREE.Mesh(new THREE.BoxGeometry(CS - .01, CS - .01, CS - .01), new THREE.MeshStandardMaterial({color:0xeaf2f0, transparent:true, opacity:.1, side:THREE.BackSide, depthWrite:false})));
    const barM = new THREE.MeshStandardMaterial({color:0xf7f8f5, roughness:.45}), b = CS / 2, t = .05;
    for (const [sx, sy, sz, px, py, pz] of [
      [CS + t, t, t, 0, b, b], [CS + t, t, t, 0, b, -b], [CS + t, t, t, 0, -b, b], [CS + t, t, t, 0, -b, -b],
      [t, CS, t, b, 0, b], [t, CS, t, -b, 0, b], [t, CS, t, b, 0, -b], [t, CS, t, -b, 0, -b],
      [t, t, CS, b, b, 0], [t, t, CS, -b, b, 0], [t, t, CS, b, -b, 0], [t, t, CS, -b, -b, 0]]){
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), barM); m.position.set(px, py, pz); m.castShadow = true; cube.add(m); }
    upright = new THREE.Quaternion().setFromEuler(new THREE.Euler(.16, -.42, 0));
    cube.quaternion.copy(upright);
    fig = makeFigure(); fig.root.scale.setScalar(FS); fig.root.position.set(.2, -FLOOR, -.3); cube.add(fig.root);
    resize(); addEventListener('resize', resize); bindDrag(); built = true;
  }
  function resize(){ if (!renderer) return; const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < 600 ? 60 : 44;
    camera.position.set(0, CY + .7, w < 600 ? 7.6 : 6.9); camera.lookAt(0, CY - .25, 0); camera.updateProjectionMatrix(); }

  function makeFigure(){
  const ink = new THREE.MeshStandardMaterial({color:0x050706, roughness:.4, fog:false});
  const limb = (len, r) => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * .9, len, 8), ink); m.position.y = -len / 2; m.castShadow = true;
    const j = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 8, 6), ink); j.castShadow = true; g.add(m, j); g.userData.len = len; return g; };
  const root = new THREE.Group(), hips = new THREE.Group(); hips.position.y = .5; root.add(hips);
  const upper = new THREE.Group(); hips.add(upper);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(.034, .03, .38, 8), ink); torso.position.y = .19; torso.castShadow = true; upper.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.1, 16, 12), ink); head.position.y = .5; head.castShadow = true; upper.add(head);
  const parts = {hips, upper, head};
  for (const s of [-1, 1]){
    const th = limb(.25, .03), sh = limb(.25, .027); th.position.x = s * .055; sh.position.y = -.25; th.add(sh); hips.add(th);
    const ua = limb(.2, .025), fa = limb(.19, .022); ua.position.set(s * .075, .36, 0); fa.position.y = -.2; ua.add(fa); upper.add(ua);
    parts[s < 0 ? 'L' : 'R'] = {th, sh, ua, fa};
  }
  return {root, parts, state:'idle', until:1.5, target:null, phase:0, floor:{axis:'y', sign:-1}, goalQ:null};
}
const ease = (o, k, v, a) => { o[k] += (v - o[k]) * a; };
function pose(f, name, ph, dt){
  const {hips, upper, head} = f.parts, a = Math.min(1, dt * (name === 'fall' ? 14 : 8));
  const P = {hipY:.5, lean:0, head:0, L:{th:0, sh:0, ua:0, uz:0, fa:0}, R:{th:0, sh:0, ua:0, uz:0, fa:0}};
  if (name === 'walk'){
    const s = Math.sin(ph);
    P.hipY = .5 + Math.abs(Math.cos(ph)) * .018; P.lean = .06;
    P.L = {th:-s * .55, sh:Math.max(0, s) * .8, ua:s * .45, uz:0, fa:-.3}; P.R = {th:s * .55, sh:Math.max(0, -s) * .8, ua:-s * .45, uz:0, fa:-.3};
  } else if (name === 'press'){
    P.lean = -.05; P.head = Math.sin(ph * .4) * .08;
    P.L = {th:0, sh:0, ua:-1.45, uz:-.18, fa:-.12}; P.R = {th:0, sh:0, ua:-1.45, uz:.18, fa:-.12};
  } else if (name === 'crouch' || name === 'land'){
    P.hipY = .2; P.lean = .55; P.head = .25;
    P.L = {th:-2.0, sh:2.35, ua:-1.0, uz:-.1, fa:-1.0}; P.R = {th:-2.0, sh:2.35, ua:-1.0, uz:.1, fa:-1.0};
  } else if (name === 'fall'){       // limbs flung out
    const w = Math.sin(ph * 9) * .3;
    P.hipY = .5; P.lean = -.2;
    P.L = {th:-.5 + w, sh:.7, ua:-2.7 + w, uz:-.6, fa:-.3}; P.R = {th:.4 - w, sh:.5, ua:-2.5 - w, uz:.6, fa:-.3};
  } else { P.head = Math.sin(ph * .35) * .45; P.L.fa = P.R.fa = -.1; P.hipY = .5 + Math.sin(ph * .9) * .004; }
  ease(hips.position, 'y', P.hipY, a); ease(upper.rotation, 'x', P.lean, a); ease(head.rotation, 'y', P.head, a * .5);
  for (const k of ['L', 'R']){ const p = f.parts[k], q = P[k];
    ease(p.th.rotation, 'x', q.th, a); ease(p.sh.rotation, 'x', q.sh, a); ease(p.ua.rotation, 'x', q.ua, a); ease(p.ua.rotation, 'z', q.uz, a); ease(p.fa.rotation, 'x', q.fa, a); }
}

/* gravity: the figure lives in the cube's own space, but gravity always points down the room.
   Whichever side of the cube gravity pushes into is its floor. Tip the cube and that floor goes away. */
const AX = ['x', 'y', 'z'], FS = .3, FLOOR = CS / 2 - .006, EDGE = CS / 2 - .07, IN = CS / 2 - .16, G = 7;
function tangents(f){ return AX.filter(k => k !== f.floor.axis); }
function upOf(f){ const u = new THREE.Vector3(); u[f.floor.axis] = -f.floor.sign; return u; }
function decide(f){
  const [a, b] = tangents(f), r = Math.random(), rnd = () => (Math.random() * 2 - 1) * IN, p = f.root.position;
  const t = new THREE.Vector3(); t[f.floor.axis] = f.floor.sign * FLOOR;
  if (r < .22){                      // walk to the glass the viewer is looking through, and press against it
    const cam = cube.worldToLocal(camera.position.clone()), k = Math.abs(cam[a]) > Math.abs(cam[b]) ? a : b, o = k === a ? b : a;
    t[k] = Math.sign(cam[k]) * (CS / 2 - .06); t[o] = Math.max(-IN, Math.min(IN, p[o])); f.then = 'press'; f.wall = k;
  } else if (r < .34){ t[a] = Math.sign(rnd() || 1) * IN; t[b] = Math.sign(rnd() || 1) * IN; f.then = 'crouch'; }
  else { t[a] = rnd(); t[b] = rnd(); f.then = Math.random() < .7 ? 'idle' : 'walk'; }
  f.target = t; f.state = 'walk';
}
function face(f, dir){ // stand on the floor, turned toward dir
  const up = upOf(f), fwd = dir.clone().projectOnPlane(up); if (fwd.lengthSq() < 1e-6) return;
  fwd.normalize(); const right = new THREE.Vector3().crossVectors(up, fwd);
  tmpQ.setFromRotationMatrix(tmpM.makeBasis(right, up, fwd)); f.goalQ = tmpQ.clone();
}
function stepFigure(f, dt){
  const p = f.root.position;
  gLocal.set(0, -1, 0).applyQuaternion(tmpQ.copy(cube.quaternion).invert());
  f.phase += dt * (f.state === 'walk' ? 7 : 1);
  if (f.state !== 'fall' && gLocal[f.floor.axis] * f.floor.sign < .5){    // the floor has tipped away
    f.state = 'fall'; f.v = new THREE.Vector3(); f.spin = new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(); f.spinRate = 4 + Math.random() * 4;
  }
  if (f.state === 'fall'){
    f.v.addScaledVector(gLocal, G * dt); p.addScaledVector(f.v, dt);
    f.root.quaternion.multiply(tmpQ.setFromAxisAngle(f.spin, f.spinRate * dt));
    let a = 'x'; for (const k of AX) if (Math.abs(gLocal[k]) > Math.abs(gLocal[a])) a = k;
    for (const k of AX){ const lim = k === a ? FLOOR : EDGE; if (Math.abs(p[k]) > lim){ p[k] = Math.sign(p[k]) * lim; f.v[k] *= -.15; } }
    if (p[a] * Math.sign(gLocal[a]) >= FLOOR - 1e-4 && gLocal[a] * Math.sign(gLocal[a]) > .5){   // landed on whatever is down now
      f.floor = {axis:a, sign:Math.sign(gLocal[a])}; f.state = 'land'; f.until = .5 + Math.random() * .8;
      const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(f.root.quaternion); face(f, fw.lengthSq() ? fw : new THREE.Vector3(1, 0, 0));
      if (!f.goalQ || f.goalQ.lengthSq() === 0) face(f, new THREE.Vector3(...AX.map(k => k === a ? 0 : 1)));
    }
  } else if (f.state === 'walk'){
    const d = f.target.clone().sub(p); d[f.floor.axis] = 0; const len = d.length();
    if (len < .02){
      f.state = f.then;
      if (f.state === 'press'){ const dir = new THREE.Vector3(); dir[f.wall] = Math.sign(p[f.wall]); face(f, dir); f.until = 3 + Math.random() * 3; }
      else if (f.state === 'crouch'){ face(f, p.clone().negate()); f.until = 6 + Math.random() * 6; }
      else if (f.state === 'idle') f.until = 1.5 + Math.random() * 3;
      else decide(f);
    } else { p.addScaledVector(d, Math.min(len, dt * .16) / len); face(f, d); }
    p[f.floor.axis] = f.floor.sign * FLOOR;
  } else if ((f.until -= dt) <= 0) decide(f);
  if (f.state !== 'fall' && f.goalQ) f.root.quaternion.slerp(f.goalQ, Math.min(1, dt * (f.state === 'land' ? 10 : 6)));
  pose(f, f.state, f.phase, dt);
}



  const ray = () => new THREE.Raycaster();
  function onCube(e){ const r = renderer.domElement.getBoundingClientRect(), v = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    const rc = ray(); rc.setFromCamera(v, camera); return rc.intersectObject(glass).length > 0; }
  function spin(dx, dy){ cube.quaternion.premultiply(tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx)).premultiply(tmpQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy)); }
  function bindDrag(){
    const el = renderer.domElement; let last = null, moved = 0, grabbed = false;
    el.addEventListener('pointerdown', e => { grabbed = onCube(e); last = {x:e.clientX, y:e.clientY}; moved = 0; if (grabbed){ dragging = true; vel = {x:0, y:0}; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; } });
    el.addEventListener('pointermove', e => {
      if (!dragging){ el.style.cursor = onCube(e) ? 'grab' : 'default'; return; }
      const dx = e.clientX - last.x, dy = e.clientY - last.y; moved += Math.abs(dx) + Math.abs(dy); last = {x:e.clientX, y:e.clientY};
      spin(dx * .008, dy * .008); vel = {x:dx * .008, y:dy * .008};
    });
    el.addEventListener('pointerup', () => { if (!grabbed) stop(); dragging = false; grabbed = false; el.style.cursor = 'grab'; });
  }

  let lastT = 0, flickerAt = 0;
  function loop(t){
    raf = requestAnimationFrame(loop);
    const dt = Math.min(.05, (t - lastT) / 1000 || 0); lastT = t;
    if (!dragging){
      if (Math.abs(vel.x) + Math.abs(vel.y) > .0015){ spin(vel.x, vel.y); vel.x *= .94; vel.y *= .94; }
      else {   // drift back upright, then keep turning slowly, like any screen saver
        if (!still) idleSpin += dt * .12;
        const target = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), idleSpin).multiply(upright);
        cube.quaternion.slerp(target, still ? 1 : .035);
      }
    }
    stepFigure(fig, dt);
    if (!still && t > flickerAt){ const k = t - flickerAt, dim = k < 70 || (k > 140 && k < 190);
      lights.hemi.intensity = dim ? .55 : 1; lights.key.intensity = dim ? .2 : .45; panels.forEach(p => p.material.color.setHex(dim ? 0xb9bdb6 : 0xffffff));
      if (k > 260) flickerAt = t + 6000 + Math.random() * 10000; }
    renderer.render(scene, camera);
  }

  function start(){
    if (active) return; active = true; clearTimeout(timer);
    try { localStorage.setItem('chm-seen-ss', '1'); } catch(e){}
    layer.hidden = false; requestAnimationFrame(() => layer.classList.add('on'));
    loadThree().then(T => { THREE = T; if (!active) return; if (!built) build();
      // continue from wherever the cube was left; the light flickers soon after it appears
      lastT = performance.now(); flickerAt = lastT + 2500 + Math.random() * 3000; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); })
      .catch(() => { layer.querySelector('.note').textContent = 'The screen saver could not load.'; });
  }
  function stop(){
    if (!active) return; active = false; dragging = false; layer.classList.remove('on');
    setTimeout(() => { if (!active){ layer.hidden = true; cancelAnimationFrame(raf); } }, 900); arm();
  }
  let timer = 0;
  function arm(){ clearTimeout(timer); if (!active) timer = setTimeout(start, IDLE_MS); }
  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, () => { if (!active) arm(); }, {passive:true}));
  addEventListener('keydown', e => { if (active && e.key === 'Escape') stop(); });
  arm();
  // fetch the 3D library quietly once the desktop is idle, so the screen saver appears without a pause
  setTimeout(() => loadThree().then(T => THREE = T).catch(() => {}), 4000);
  return {start, stop};
})();
