# The replay harness for running a project's Python program in the browser. See js/runner.js.

import sys, io, builtins, random, runpy, os, shutil, traceback, time, datetime
class _NeedInput(Exception): pass
_real_time, _real_dt = time.time, datetime.datetime
def _chm_run(entry, inputs, seed, mods, times):
    segs = [io.StringIO()]
    feed = list(inputs)
    _clock = lambda: times[min(len(segs) - 1, len(times) - 1)]
    class _DT(_real_dt):
        @classmethod
        def now(cls, tz=None): return _real_dt.fromtimestamp(_clock(), tz)
    class _W:
        def write(self, s): segs[-1].write(s); return len(s)
        def flush(self): pass
    def _inp(prompt=''):
        segs[-1].write(str(prompt))
        if not feed: raise _NeedInput()
        segs.append(io.StringIO()); return feed.pop(0)
    os.chdir('/')
    if os.path.exists('/work'): shutil.rmtree('/work')
    shutil.copytree('/work_init', '/work'); os.chdir('/work')
    for m in mods: sys.modules.pop(m, None)
    if '/work' not in sys.path: sys.path.insert(0, '/work')
    random.seed(seed)
    old = sys.stdout, sys.stderr, builtins.input
    sys.stdout = sys.stderr = _W(); builtins.input = _inp
    time.time = _clock; datetime.datetime = _DT
    status = 'ended'
    try: runpy.run_path(entry, run_name='__main__')
    except _NeedInput: status = 'waiting'
    except SystemExit: pass
    except BaseException: traceback.print_exc()
    finally:
        sys.stdout, sys.stderr, builtins.input = old
        time.time = _real_time; datetime.datetime = _real_dt
    return [s.getvalue() for s in segs], status
