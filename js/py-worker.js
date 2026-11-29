/* Runs a project's Python program in a background worker, so input() can truly pause.

   The page and this worker share a small block of memory. When the program calls input(),
   the worker sends the prompt to the page and then sleeps (Atomics.wait) until the page
   writes the visitor's answer into that memory and wakes it. Only the worker sleeps; the
   page stays responsive. This needs a cross-origin-isolated page (see coi-serviceworker.js).

   Shared memory layout: int32 [0] = flag (0 waiting, 1 answer ready, 2 stop), int32 [1] = answer length,
   then from byte 8 the answer as UTF-8. */
importScripts('../vendor/pyodide/pyodide.js');

let py, flag, data, sources = new Set(), stopping = false;
const outDecoder = new TextDecoder(), inDecoder = new TextDecoder();

// the files the program has written (the diary's memory), so the page can keep them for the next visit
function written(){
  const out = {};
  for (const n of py.FS.readdir('/work')){
    if (n.startsWith('.') || sources.has(n)) continue;
    const path = '/work/' + n;
    if (py.FS.isFile(py.FS.stat(path).mode)) out[n] = py.FS.readFile(path);
  }
  return out;
}

// Called from Python as input(). Returns the visitor's answer, or null when the page asks the program to stop.
self.readLine = prompt => {
  if (stopping) return null;
  if (prompt) postMessage({type:'out', text:prompt});
  postMessage({type:'state', files:written()});
  postMessage({type:'input'});
  Atomics.wait(flag, 0, 0);
  const f = Atomics.load(flag, 0); Atomics.store(flag, 0, 0);
  if (f === 2){ stopping = true; return null; }
  return inDecoder.decode(data.slice(0, Atomics.load(flag, 1)));
};

const RUN = `
import sys, os, builtins, runpy, js
class _ChmStop(BaseException): pass          # BaseException, so a program's own "except Exception" can't swallow it
def _chm_input(prompt=''):
    sys.stdout.flush()
    line = js.readLine(str(prompt))
    if line is None: raise _ChmStop()
    return line
os.chdir('/work')
if '/work' not in sys.path: sys.path.insert(0, '/work')
for _m in _chm_mods: sys.modules.pop(_m, None)
builtins.input = _chm_input
try:
    runpy.run_path(_chm_entry, run_name='__main__')
except (SystemExit, _ChmStop):
    pass
except BaseException:
    import traceback; traceback.print_exc()
finally:
    sys.stdout.flush(); sys.stderr.flush()
`;

function run({files, entry, state}){
  stopping = false; Atomics.store(flag, 0, 0);   // clear any stop left over from the last run
  py.runPython("import os, shutil\nos.chdir('/')\nshutil.rmtree('/work', ignore_errors=True)");
  py.FS.mkdirTree('/work');
  for (const [n, body] of Object.entries(files)){
    const dir = n.split('/').slice(0, -1).join('/'); if (dir) py.FS.mkdirTree('/work/' + dir);
    py.FS.writeFile('/work/' + n, body);
  }
  for (const [n, bytes] of Object.entries(state || {})) py.FS.writeFile('/work/' + n, bytes);
  sources = new Set(Object.keys(files));
  py.globals.set('_chm_entry', entry);
  py.globals.set('_chm_mods', py.toPy(Object.keys(files).map(n => n.slice(0, -3).replace(/\//g, '.'))));
  try { py.runPython(RUN); } catch(err){ postMessage({type:'out', text:'\n' + err.message + '\n'}); }
  postMessage({type:'state', files:written()});
  postMessage({type:'exit'});
}

self.onmessage = async ({data:m}) => {
  if (m.type === 'init'){
    flag = new Int32Array(m.sab, 0, 2); data = new Uint8Array(m.sab, 8);
    try {
      py = await loadPyodide({indexURL:new URL('../vendor/pyodide/', location.href).href});
      const write = b => { postMessage({type:'out', text:outDecoder.decode(b, {stream:true})}); return b.length; };
      py.setStdout({write}); py.setStderr({write});
      postMessage({type:'ready'});
    } catch(err){ postMessage({type:'fail', text:err.message}); }
  }
  if (m.type === 'run') run(m);
};
