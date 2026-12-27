import { ICONS } from './icons.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const enc = encodeURIComponent;
export const icon = (n, size = 18) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 256 256" aria-hidden="true"><path d="${ICONS[n] || ICONS.file}"/></svg>`;
export const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n || 0));
export const num = (n) => Number(n || 0).toLocaleString();
export const plural = (n, w) => `${num(n)} ${w}${Number(n) === 1 ? '' : 's'}`;

export const CATS = Object.fromEntries(['Addons', 'Maps', 'Dupes', 'Saves', 'Weapons', 'Vehicles', 'NPCs', 'Tools', 'Models', 'Materials', 'Scripts', 'Other'].map((c) => [c, `c_${c}`]));
export const NEEDS = ['Counter-Strike: Source', 'Half-Life 2: Episode Two', 'Team Fortress 2', 'Wiremod', 'DarkRP'];

export function bytes(n) {
  if (!n) return '0 B';
  let i = 0;
  for (n = Number(n); n >= 1024 && i < 3; i++) n /= 1024;
  return `${i && n < 100 ? n.toFixed(1) : Math.round(n)} ${['B', 'KB', 'MB', 'GB'][i]}`;
}
export function ago(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  for (const [w, n] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (s >= n) return `${plural(Math.floor(s / n), w)} ago`;
  }
  return 'just now';
}

// Bottom-right hints that slide in, like the game's "Undone Prop".
export function hint(message, kind = 'check', ms = 4000) {
  const el = document.createElement('div');
  el.className = `hint ${kind === 'warn' ? 'bad' : ''}`;
  el.innerHTML = `${icon(kind)}<span>${esc(message)}</span>`;
  const box = $('#hints');
  box.append(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, ms);
}
export const fail = (e) => hint(e?.message || String(e), 'warn', 6000);

// Runs an async action from a button: disables it, and reports any failure.
export async function busy(btn, fn) {
  if (btn.disabled) return;
  btn.disabled = true;
  try { return await fn(); } catch (e) { fail(e); } finally { btn.disabled = false; }
}

export function avatar(p, size = 24) {
  const s = `style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.5)}px"`;
  return p?.avatar_url ? `<img class="ava" src="${esc(p.avatar_url)}" alt="" ${s}>` : `<span class="ava" ${s}>${esc((p?.username || '?')[0].toUpperCase())}</span>`;
}
export const userLink = (p) => (p?.username ? `<a href="#/user/${enc(p.username)}">${esc(p.username)}</a>` : 'someone');

export function rank(uploads, downloads, override) {
  if (override?.trim()) return override.trim();
  if (uploads >= 20 || downloads >= 5000) return 'Vault Legend';
  if (uploads >= 5 || downloads >= 500) return 'Veteran';
  return uploads >= 1 ? 'Contributor' : 'Newcomer';
}
export const rankTag = (r) => `<span class="rank">${esc(r)}</span>`;
export const roleTags = (p) => (p?.is_admin ? `<span class="tag role">Admin</span>` : '') + (p?.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');

export function stars(avg, count) {
  if (!count) return '<span class="dim">Not rated yet</span>';
  return `<span class="score">${icon('star', 16)}<b>${Number(avg).toFixed(1)}</b></span> <span class="dim">${plural(count, 'rating')}</span>`;
}

// One upload in a grid. Without a picture it shows its category instead.
export function tile(x) {
  return `<a class="spawn${x.hidden ? ' is-hidden' : ''}" href="#/item/${x.id}">
    <span class="pic">${x.cover_url ? `<img src="${esc(x.cover_url)}" alt="" loading="lazy">` : icon(CATS[x.category] || 'c_Other', 56)}</span>
    <b>${esc(x.title)}</b>
    <span class="under"><span class="who-by"><i>${esc(x.category)} by </i>${esc(x.profiles?.username || 'unknown')}</span><span class="dl" title="${plural(x.downloads, 'download')}">${icon('down', 13)}${short(x.downloads)}</span></span>
  </a>`;
}
export const grid = (rows, empty) => (rows.length ? `<div class="grid">${rows.map(tile).join('')}</div>` : `<div class="empty">${empty}</div>`);
export const ghosts = (n = 12) => `<div class="grid" aria-hidden="true">${'<span class="spawn ghost"><span class="pic"></span><b></b><span class="under"></span></span>'.repeat(n)}</div>`;

// Description formatting: bold, inline code, lists, headings and links. Input is escaped first.
export function rich(src) {
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/https?:\/\/[^\s<&]+(?:&#38;[^\s<&]+)*/g, (u) => `<a href="${u}" rel="nofollow noopener noreferrer" target="_blank">${u}</a>`);
  const out = [];
  let list = null, para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.join('<br>')}</p>`);
    if (list) out.push(`<ul>${list.join('')}</ul>`);
    para = []; list = null;
  };
  for (const line of String(src || '').split(/\r?\n/)) {
    const li = line.match(/^\s*[-*]\s+(.+)/), h = line.match(/^#{1,3}\s+(.+)/);
    if (li) { if (para.length) flush(); (list ||= []).push(`<li>${inline(li[1])}</li>`); }
    else if (h) { flush(); out.push(`<h3>${inline(h[1])}</h3>`); }
    else if (!line.trim()) flush();
    else { if (list) flush(); para.push(inline(line)); }
  }
  flush();
  return out.join('') || '<p class="dim">No description.</p>';
}

const FILE_ICON = { lua: 'code', bsp: 'c_Maps', mdl: 'cube', vtx: 'cube', vvd: 'cube', phy: 'cube', vmt: 'text', vtf: 'picture', png: 'picture', jpg: 'picture', wav: 'sound', mp3: 'sound', ogg: 'sound', txt: 'text', json: 'text', exe: 'exe', dll: 'exe' };
export function fileTree(c) {
  const root = {};
  for (const [path, size] of c.files) {
    const parts = path.split('/').filter(Boolean);
    let n = root;
    parts.forEach((p, i) => { n = i === parts.length - 1 ? (n[`/${p}`] = size) : (n[p] ||= {}); });
  }
  const total = (n) => Object.values(n).reduce((a, v) => a + (typeof v === 'object' ? total(v) : v), 0);
  const draw = (n, open) => Object.entries(n)
    .sort(([a, x], [b, y]) => (typeof y === 'object') - (typeof x === 'object') || a.localeCompare(b))
    .map(([k, v]) => (typeof v === 'object'
      ? `<li><details ${open ? 'open' : ''}><summary>${icon('folder')}<span>${esc(k)}</span><em>${bytes(total(v))}</em></summary><ul>${draw(v, open && Object.keys(v).length <= 4)}</ul></details></li>`
      : `<li class="f">${icon(FILE_ICON[k.split('.').pop().toLowerCase()] || 'file')}<span>${esc(k.slice(1))}</span><em>${bytes(v)}</em></li>`)).join('');
  return `<ul class="files">${draw(root, true)}</ul>${c.count > c.files.length ? `<p class="dim">Showing the first ${num(c.files.length)} of ${num(c.count)} files.</p>` : ''}`;
}
