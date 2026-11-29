/* Runs a project's Python program in the browser, in a small terminal.

   Two ways to run it, chosen automatically:
   - worker (preferred): Python runs in a background worker and input() truly pauses (js/py-worker.js).
     Needs a cross-origin-isolated page, which coi-serviceworker.js sets up.
   - replay (fallback): when the browser can't do that, input() can't pause, so on every Enter the
     program is replayed from the start with all the answers so far, on a frozen clock and a fixed
     seed, and only the new output is shown (py/runner.py).
   Either way the project's code is unchanged, and files it writes (the diary's memory)
   are kept in this browser between visits. */

const canPause = () => self.crossOriginIsolated && typeof SharedArrayBuffer === 'function';

// ---------- saved state, kept in this browser ----------
const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); };
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function store(key){
  return {
    load(){ try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(key) || '{}')).map(([n, b]) => [n, fromB64(b)])); } catch(e){ return {}; } },
    save(files){ try { localStorage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(files).map(([n, b]) => [n, toB64(b)])))); } catch(e){} },
    clear(){ try { localStorage.removeItem(key); } catch(e){} }
  };
}

// ---------- worker engine ----------
let worker = null, workerReady = null, sab, flag, data;
function workerEngine(ui){
  if (!worker){
    sab = new SharedArrayBuffer(8 + 65536); flag = new Int32Array(sab, 0, 2); data = new Uint8Array(sab, 8);
    worker = new Worker('js/py-worker.js');
    workerReady = new Promise((res, rej) => { worker.addEventListener('message', function once(e){
      if (e.data.type === 'ready'){ worker.removeEventListener('message', once); res(); }
      if (e.data.type === 'fail'){ worker.removeEventListener('message', once); rej(new Error(e.data.text)); } }); });
    worker.postMessage({type:'init', sab});
  }
  const enc = new TextEncoder();
  let handler = null;
  worker.addEventListener('message', e => handler?.(e.data));
  return {
    ready: workerReady,
    start(p, files, state){
      handler = m => { if (m.type === 'out') ui.out(m.text); else if (m.type === 'input') ui.waiting(); else if (m.type === 'state') ui.state(m.files); else if (m.type === 'exit') ui.exit(); };
      worker.postMessage({type:'run', files, entry:p.entry, state});
    },
    send(line){ const b = enc.encode(line).slice(0, 65536); data.set(b); Atomics.store(flag, 1, b.length); Atomics.store(flag, 0, 1); Atomics.notify(flag, 0); },
    stop(){ Atomics.store(flag, 0, 2); Atomics.notify(flag, 0); }
  };
}

// ---------- replay engine (fallback) ----------
let replayPy = null;
function loadReplayPython(){
  if (!replayPy){
    const base = new URL('vendor/pyodide/', document.baseURI).href;
    replayPy = new Promise((res, rej) => { const s = document.createElement('script'); s.src = base + 'pyodide.js'; s.onload = res; s.onerror = () => rej(new Error('Python could not load')); document.head.appendChild(s); })
      .then(() => Promise.all([loadPyodide({indexURL:base}), fetch('py/runner.py').then(r => r.text())]))
      .then(([py, harness]) => { py.runPython(harness); return py; })
      .catch(err => { replayPy = null; throw err; });
  }
  return replayPy;
}
function replayEngine(ui){
  let py, p, files, inputs, times, seed, mods;
  const now = () => Date.now() / 1000;
  const own = dir => py.FS.readdir(dir).filter(n => !n.startsWith('.') && !(n in files) && py.FS.isFile(py.FS.stat(dir + '/' + n).mode));
  const run = () => { const r = py.globals.get('_chm_run')(p.entry, py.toPy(inputs), seed, py.toPy(mods), py.toPy(times)); const js = r.toJs(); r.destroy(); return {segs:js[0], status:js[1]}; };
  const step = () => {
    const {segs, status} = run();
    ui.out(segs[inputs.length] ?? '');
    const w = {}; for (const n of own('/work')) w[n] = py.FS.readFile('/work/' + n); ui.state(w);
    status === 'ended' ? ui.exit() : ui.waiting();
  };
  return {
    ready: loadReplayPython().then(x => { py = x; }),
    start(proj, f, state){
      p = proj; files = f; mods = Object.keys(files).map(n => n.slice(0, -3).replace(/\//g, '.'));
      py.runPython("import shutil\nshutil.rmtree('/work_init', ignore_errors=True)"); py.FS.mkdirTree('/work_init');
      for (const [n, body] of Object.entries(files)){ const dir = n.split('/').slice(0, -1).join('/'); if (dir) py.FS.mkdirTree('/work_init/' + dir); py.FS.writeFile('/work_init/' + n, body); }
      for (const [n, b] of Object.entries(state)) py.FS.writeFile('/work_init/' + n, b);
      inputs = []; times = [now()]; seed = Math.floor(Math.random() * 1e9); step();
    },
    send(line){ inputs.push(line); times.push(now()); try { step(); } catch(err){ ui.out('\n[' + err.message + ']\n'); ui.exit(); } },
    stop(){ ui.exit(); }
  };
}

// ---------- the terminal ----------
export function mountRunner(el, p, files){
  const label = p.name.toLowerCase();
  el.innerHTML = `<div class="term"><div class="out" aria-live="polite"></div>
    <form><input aria-label="Type to ${p.name}" autocomplete="off" autocapitalize="off" spellcheck="false" disabled><button>Enter</button></form>
    <div class="status"><span class="st">Starting…</span><button type="button" class="forget">Clear ${label}</button></div></div>`;
  const out = el.querySelector('.out'), input = el.querySelector('input'), form = el.querySelector('form'), st = el.querySelector('.st');
  const put = (t, cls) => { if (!t) return; const s = document.createElement('span'); if (cls) s.className = cls; s.textContent = t; out.appendChild(s); out.scrollTop = 1e9; };
  const saved = store('chm-state-' + p.id);
  let running = false, afterExit = null;
  const ui = {
    out: t => put(t),
    waiting(){ input.disabled = false; input.focus(); },
    state: f => saved.save(f),
    exit(){ running = false; input.disabled = false;
      if (afterExit){ const f = afterExit; afterExit = null; f(); return; }
      st.textContent = 'Closed'; put(`\n[Press Enter to open ${label} again]\n`, 'sys'); }
  };
  const engine = canPause() ? workerEngine(ui) : replayEngine(ui);
  const start = () => { out.textContent = ''; running = true; input.disabled = true; st.textContent = 'Running'; engine.start(p, files, saved.load()); };

  engine.ready.then(start).catch(err => { st.textContent = 'Could not start'; put(`${p.name} could not open (${err.message}).\n`, 'sys'); });
  el.querySelector('.forget').addEventListener('click', () => {
    saved.clear();
    if (running){ afterExit = () => { saved.clear(); start(); }; engine.stop(); } else start();
    input.focus();
  });
  form.addEventListener('submit', e => {
    e.preventDefault(); if (input.disabled) return;
    const v = input.value; input.value = '';
    if (!running){ start(); return; }
    put(v + '\n', 'you'); input.disabled = true; engine.send(v);
  });
}
