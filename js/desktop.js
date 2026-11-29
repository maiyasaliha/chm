/* The desktop: icons, windows, taskbar, right-click menu.
   Each project from projects.js is one app; its window has three tabs: the app itself, its Code and its Notes. */
import {PROJECTS} from './projects.js';
import {loadProject} from './github.js';
import {mountRunner} from './runner.js';
import {SS} from './screensaver.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const coarse = matchMedia('(pointer:coarse)').matches;

const ICONS = {
  diary:`<svg viewBox="0 0 48 48"><rect x="9" y="5" width="30" height="38" rx="3" fill="#7b4a3a"/><rect x="12" y="5" width="27" height="38" rx="2" fill="#a0634c"/><rect x="9" y="5" width="5" height="38" rx="2" fill="#6a3e30"/><rect x="18" y="14" width="16" height="9" rx="1.5" fill="#f3e7d3"/><path d="M20 18h12M20 20.5h8" stroke="#a0634c" stroke-width="1.2"/><rect x="33" y="26" width="6" height="6" fill="#d8b25a"/></svg>`,
  trash:`<svg viewBox="0 0 48 48"><path d="M13 14h22l-2 28H15z" fill="#e8edf0" stroke="#9aa6ad"/><rect x="10" y="10" width="28" height="4" rx="1.5" fill="#c7d0d5"/><rect x="20" y="7" width="8" height="3" rx="1" fill="#c7d0d5"/><path d="M19 19v18M24 19v18M29 19v18" stroke="#b6c0c6" stroke-width="1.6"/></svg>`
};
const APPS = [
  ...PROJECTS.map(p => ({id:p.id, name:p.name, icon:p.icon, w:p.size[0], h:p.size[1], render:el => renderProject(el, p)})),
  {id:'trash', name:'Trash', icon:'trash', w:420, h:300, render:el => { el.innerHTML = `<div class="trash">${ICONS.trash}Trash is empty.</div>`; }}
];

/* ---------- icons ---------- */
$('#icons').innerHTML = APPS.map(a => `<button class="icon" role="listitem" data-app="${a.id}">${ICONS[a.icon]}<span>${esc(a.name)}</span></button>`).join('');
document.querySelectorAll('.icon').forEach(b => {
  b.addEventListener('click', e => { document.querySelectorAll('.icon').forEach(x => x.classList.toggle('sel', x === b)); if (coarse) openApp(b.dataset.app); e.stopPropagation(); });
  b.addEventListener('dblclick', () => openApp(b.dataset.app));
  b.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); openApp(b.dataset.app); } });
});
$('#desk').addEventListener('click', () => document.querySelectorAll('.icon').forEach(x => x.classList.remove('sel')));

/* ---------- windows ---------- */
const wins = {}; let z = 10, cascade = 0;
function openApp(id){
  const app = APPS.find(a => a.id === id); if (!app) return;
  if (wins[id]){ wins[id].classList.remove('min'); front(wins[id]); return; }
  const w = document.createElement('section'); w.className = 'win'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', app.name);
  const dw = $('#desk').clientWidth, dh = $('#desk').clientHeight, ww = Math.min(app.w, dw - 40), wh = Math.min(app.h, dh - 40);
  Object.assign(w.style, {width:ww + 'px', height:wh + 'px', left:Math.max(120, (dw - ww) / 2 - 80 + cascade) + 'px', top:Math.max(16, (dh - wh) / 2 - 30 + cascade) + 'px'});
  cascade = (cascade + 28) % 140;
  w.innerHTML = `<div class="tbar"><span class="ttl">${ICONS[app.icon]}${esc(app.name)}</span><button class="mn" aria-label="Minimise">–</button><button class="mx" aria-label="Maximise">□</button><button class="x" aria-label="Close">×</button></div><div class="body"></div>`;
  $('#desk').appendChild(w); wins[id] = w; front(w);
  w.addEventListener('pointerdown', () => front(w));
  w.querySelector('.x').addEventListener('click', () => closeApp(id));
  w.querySelector('.mn').addEventListener('click', e => { e.stopPropagation(); w.classList.add('min'); w.classList.remove('front'); tasks(); });
  w.querySelector('.mx').addEventListener('click', () => w.classList.toggle('max'));
  const bar = w.querySelector('.tbar'); bar.addEventListener('dblclick', () => w.classList.toggle('max'));
  bar.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || w.classList.contains('max') || innerWidth <= 640) return;
    const sx = e.clientX - w.offsetLeft, sy = e.clientY - w.offsetTop; bar.setPointerCapture(e.pointerId);
    const mv = ev => { w.style.left = Math.min(dw - 60, Math.max(60 - w.offsetWidth, ev.clientX - sx)) + 'px'; w.style.top = Math.min(dh - 36, Math.max(0, ev.clientY - sy)) + 'px'; };
    const up = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); };
    bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up);
  });
  app.render(w.querySelector('.body')); tasks();
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
}
function closeApp(id){ wins[id]?.remove(); delete wins[id]; tasks(); if (location.hash === '#' + id) history.replaceState(null, '', location.pathname + location.search); }
function front(w){ Object.values(wins).forEach(x => x.classList.remove('front')); w.style.zIndex = ++z; w.classList.add('front'); tasks(); }
function tasks(){
  $('#tasks').innerHTML = Object.keys(wins).map(id => { const w = wins[id], a = APPS.find(x => x.id === id), on = w.classList.contains('front') && !w.classList.contains('min');
    return `<button class="task${on ? ' on' : ''}" data-app="${id}">${ICONS[a.icon]}${esc(a.name)}</button>`; }).join('');
  document.querySelectorAll('.task').forEach(b => b.addEventListener('click', () => { const w = wins[b.dataset.app];
    if (w.classList.contains('min')){ w.classList.remove('min'); front(w); } else if (w.classList.contains('front')){ w.classList.add('min'); w.classList.remove('front'); tasks(); } else front(w); }));
}
const clock = () => { const d = new Date(); $('#clock').innerHTML = `${d.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})}<br>${d.toLocaleDateString([], {day:'numeric', month:'short', year:'numeric'})}`; };
clock(); setInterval(clock, 15000);

/* ---------- a project's window: the app, its Code, its Notes ---------- */
function renderProject(el, p){
  const tabs = [['app', p.name], ['code', 'Code'], ['notes', 'Notes']];
  el.style.overflow = 'hidden';
  el.innerHTML = `<div class="proj"><div class="mbar" role="tablist">${tabs.map(([k, l], i) => `<button role="tab" data-k="${k}" aria-selected="${i === 0}">${esc(l)}</button>`).join('')}</div>${tabs.map(([k], i) => `<div class="pane" data-k="${k}"${i ? ' hidden' : ''}></div>`).join('')}</div>`;
  const pane = k => el.querySelector(`.pane[data-k=${k}]`), done = {};
  tabs.forEach(([k]) => { pane(k).innerHTML = `<div class="notes"><span class="empty">Opening…</span></div>`; });
  const show = k => { el.querySelectorAll('.mbar button').forEach(b => b.setAttribute('aria-selected', b.dataset.k === k)); el.querySelectorAll('.pane').forEach(x => x.hidden = x.dataset.k !== k);
    if (k === 'app') pane(k).querySelector('input:not([disabled])')?.focus(); };
  el.querySelectorAll('.mbar button').forEach(b => b.addEventListener('click', () => show(b.dataset.k)));
  loadProject(p).then(({files, notes}) => {
    mountRunner(pane('app'), p, files); renderCode(pane('code'), p, files); renderNotes(pane('notes'), notes);
  }).catch(err => {
    tabs.forEach(([k]) => { pane(k).innerHTML = `<div class="notes"><span class="empty">${esc(err.message)}</span></div>`; });
  });
}

function highlight(line){
  const ci = line.indexOf('#'); let code = line, com = '';
  if (ci >= 0 && !/["'][^"']*#/.test(line.slice(0, ci + 1))){ code = line.slice(0, ci); com = line.slice(ci); }
  return esc(code).replace(/(&quot;.*?&quot;|&#39;.*?&#39;)/g, '<span class="s">$1</span>')
    .replace(/\b(def|class|return|import|from|if|elif|else|for|while|in|not|and|or|with|as|try|except|break|True|False|None|self)\b(?![^<]*<\/span>)/g, '<span class="k">$1</span>')
    + (com ? `<span class="c">${esc(com)}</span>` : '');
}
function renderCode(el, p, files){
  const names = Object.keys(files);
  el.innerHTML = `<div class="code"><div class="tree"><div class="dir">▾ ${esc(p.repo.split('/')[1])}</div>${names.map((n, i) => `<button data-i="${i}">${esc(n)}</button>`).join('')}
    <a class="gh" href="https://github.com/${esc(p.repo)}">View on GitHub</a></div><div class="view"><pre></pre></div></div>`;
  const show = i => { el.querySelector('pre').innerHTML = files[names[i]].split('\n').map(l => `<span class="ln">${highlight(l) || ' '}</span>`).join('');
    el.querySelectorAll('.tree button').forEach(b => b.setAttribute('aria-current', b.dataset.i == i)); el.querySelector('.view').scrollTop = 0; };
  el.querySelectorAll('.tree button').forEach(b => b.addEventListener('click', () => show(+b.dataset.i)));
  show(0);
}
// Notes come from a Markdown file in the project's repo: # headings, > quotes, blank lines between paragraphs.
function renderNotes(el, md){
  if (!md || !md.trim()){ el.innerHTML = `<div class="notes"><span class="empty">Nothing written yet.</span></div>`; return; }
  const blocks = md.replace(/\r/g, '').split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  el.innerHTML = `<article class="notes md">${blocks.map(b => {
    const h = b.match(/^(#{1,3})\s+(.*)/); if (h) return `<h${h[1].length + 1}>${esc(h[2])}</h${h[1].length + 1}>`;
    if (b.startsWith('>')) return `<blockquote>${esc(b.replace(/^>\s?/gm, ''))}</blockquote>`;
    return `<p>${esc(b)}</p>`; }).join('')}</article>`;
}

/* ---------- right-click the desktop ---------- */
let ctx = null;
const closeCtx = () => { ctx?.remove(); ctx = null; };
$('#desk').addEventListener('contextmenu', e => {
  if (e.target.closest('.win')) return;
  e.preventDefault(); closeCtx();
  ctx = document.createElement('div'); ctx.className = 'ctx'; ctx.setAttribute('role', 'menu');
  ctx.innerHTML = `<button role="menuitem" data-a="ss">Start screen saver</button><hr><button role="menuitem" data-a="arrange">Arrange windows</button>`;
  document.body.appendChild(ctx);
  ctx.style.left = Math.min(e.clientX, innerWidth - ctx.offsetWidth - 6) + 'px'; ctx.style.top = Math.min(e.clientY, innerHeight - ctx.offsetHeight - 50) + 'px';
  ctx.querySelector('button').focus();
  ctx.addEventListener('click', ev => { const a = ev.target.dataset.a; closeCtx();
    if (a === 'ss') SS.start();
    if (a === 'arrange') Object.values(wins).forEach((w, i) => { w.classList.remove('min', 'max'); w.style.left = 140 + i * 30 + 'px'; w.style.top = 30 + i * 30 + 'px'; }); });
});
addEventListener('pointerdown', e => { if (ctx && !e.target.closest('.ctx')) closeCtx(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeCtx(); });

/* ---------- open an app from the page address, e.g. #diary ---------- */
const route = () => { const id = location.hash.slice(1); if (APPS.some(a => a.id === id)) openApp(id); };
addEventListener('hashchange', route); route();
