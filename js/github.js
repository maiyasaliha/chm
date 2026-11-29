/* Reads a project's files straight from its GitHub repo, so the site always shows the latest push.
   GitHub caches files for a few minutes, so a push can take up to ~5 minutes to appear. */

const loaded = new Map();
const raw = (p, path) => `https://raw.githubusercontent.com/${p.repo}/${p.branch}/${path.split('/').map(encodeURIComponent).join('/')}`;

async function listFiles(p){
  // One call to GitHub's API lists every file; keep .py files only (data files stay out via the repo's .gitignore).
  try {
    const r = await fetch(`https://api.github.com/repos/${p.repo}/git/trees/${p.branch}?recursive=1`);
    if (r.ok){
      const paths = (await r.json()).tree.filter(t => t.type === 'blob' && t.path.endsWith('.py')).map(t => t.path);
      if (paths.length) return paths;
    } else if (r.status === 404) throw new Error(`Couldn't find ${p.repo}. It may be private; the site can only read public repos.`);
  } catch(e){ if (/private/.test(e.message)) throw e; }
  return p.files || [p.entry];   // GitHub's API is rate-limited per visitor; fall back to the known list
}

async function text(url, optional){
  const r = await fetch(url, {cache:'no-cache'});
  if (r.ok) return r.text();
  if (optional && r.status === 404) return null;
  throw new Error(`${url.split('/').pop()} couldn't be loaded from GitHub (${r.status}).`);
}

// Returns {files: {path: source}, notes: string|null}. The entry file comes first, the rest alphabetically.
export function loadProject(p){
  if (!loaded.has(p.id)){
    const job = (async () => {
      const paths = (await listFiles(p)).sort((a, b) => (b === p.entry) - (a === p.entry) || a.localeCompare(b));
      const bodies = await Promise.all(paths.map(path => text(raw(p, path))));
      const notes = p.notes ? await text(raw(p, p.notes), true).catch(() => null) : null;
      return {files: Object.fromEntries(paths.map((path, i) => [path, bodies[i]])), notes};
    })();
    job.catch(() => loaded.delete(p.id));   // let a later open try again
    loaded.set(p.id, job);
  }
  return loaded.get(p.id);
}
