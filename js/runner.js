/* Runs a project's Python program in the browser, in a small terminal.

   input() can't pause in a browser, so each time Enter is pressed the program is replayed
   from the start with every answer typed so far, on a frozen clock and a fixed random seed,
   and only the new output is shown (see py/runner.py). The project's own code is unchanged.
   Files the program writes (the diary's memory) are kept in this browser between visits. */

let py = null, pyLoading = null;
function loadPython(){
  if (py) return Promise.resolve(py);
  if (!pyLoading){
    const base = new URL('vendor/pyodide/', document.baseURI).href;
    pyLoading = new Promise((res, rej) => { const s = document.createElement('script'); s.src = base + 'pyodide.js'; s.onload = res; s.onerror = () => rej(new Error('Python could not load')); document.head.appendChild(s); })
      .then(() => Promise.all([loadPyodide({indexURL:base}), fetch('py/runner.py').then(r => r.text())]))
      .then(([p, harness]) => { p.runPython(harness); py = p; return p; })
      .catch(err => { pyLoading = null; throw err; });
  }
  return pyLoading;
}

export function mountRunner(el, p, files){
  el.innerHTML = `<div class="term"><div class="out" aria-live="polite"></div>
    <form><input aria-label="Type to ${p.name}" autocomplete="off" autocapitalize="off" spellcheck="false" disabled><button>Enter</button></form>
    <div class="status"><span class="st">Starting…</span><button type="button" class="forget">Clear ${p.name.toLowerCase()}</button></div></div>`;
  const out = el.querySelector('.out'), input = el.querySelector('input'), form = el.querySelector('form'), st = el.querySelector('.st');
  const put = (t, cls) => { const s = document.createElement('span'); if (cls) s.className = cls; s.textContent = t; out.appendChild(s); out.scrollTop = 1e9; };
  const KEY = 'chm-state-' + p.id, own = n => !n.startsWith('.') && !(n in files);
  const mods = Object.keys(files).map(n => n.slice(0, -3).replace(/\//g, '.'));
  let inputs = [], times = [], seed = 0, ended = false;
  const now = () => Date.now() / 1000;
  const stateFiles = dir => py.FS.readdir(dir).filter(n => own(n) && py.FS.isFile(py.FS.stat(dir + '/' + n).mode));
  const persist = () => { try { const o = {}; for (const n of stateFiles('/work')){ const b = py.FS.readFile('/work/' + n); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); o[n] = btoa(s); } localStorage.setItem(KEY, JSON.stringify(o)); } catch(e){} };
  const restore = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const [n, b] of Object.entries(o)) py.FS.writeFile('/work_init/' + n, Uint8Array.from(atob(b), c => c.charCodeAt(0))); } catch(e){} };
  const reset = () => { try { py.FS.readdir('/work_init'); py.runPython("import shutil; shutil.rmtree('/work_init')"); } catch(e){} py.FS.mkdirTree('/work_init');
    for (const [n, body] of Object.entries(files)){ const parts = n.split('/'); if (parts.length > 1) py.FS.mkdirTree('/work_init/' + parts.slice(0, -1).join('/')); py.FS.writeFile('/work_init/' + n, body); } };
  const run = () => { const r = py.globals.get('_chm_run')(p.entry, py.toPy(inputs), seed, py.toPy(mods), py.toPy(times)); const js = r.toJs(); r.destroy(); return {segs:js[0], status:js[1]}; };
  const finish = () => { ended = true; for (const n of stateFiles('/work')) py.FS.writeFile('/work_init/' + n, py.FS.readFile('/work/' + n)); st.textContent = 'Closed'; put(`\n[Press Enter to open ${p.name.toLowerCase()} again]\n`, 'sys'); };
  const start = () => { reset(); restore(); inputs = []; times = [now()]; seed = Math.floor(Math.random() * 1e9); ended = false; st.textContent = 'Running';
    const {segs, status} = run(); put(segs[0]); if (status === 'ended') finish(); };
  loadPython().then(() => { input.disabled = false; input.focus(); start(); })
    .catch(err => { st.textContent = 'Could not start'; put(`${p.name} could not open (${err.message}).\n`, 'sys'); });
  el.querySelector('.forget').addEventListener('click', () => { try { localStorage.removeItem(KEY); } catch(e){} if (!py) return; out.textContent = ''; start(); input.focus(); });
  form.addEventListener('submit', e => {
    e.preventDefault(); if (!py || input.disabled) return;
    const v = input.value; input.value = '';
    if (ended){ out.textContent = ''; start(); return; }
    put(v + '\n', 'you'); inputs.push(v); times.push(now());
    try { const {segs, status} = run(); put(segs[inputs.length] ?? ''); persist(); if (status === 'ended') finish(); }
    catch(err){ put('\n[' + err.message + ']\n', 'sys'); }
  });
}
