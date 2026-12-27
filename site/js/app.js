import { $, $$, esc, enc, icon, num, plural, CATS, NEEDS, bytes, ago, hint, fail, busy, avatar, userLink, rank, rankTag, roleTags, stars, tile, grid, ghosts, rich, fileTree } from './ui.js';
import { createApi, coverPath } from './api.js';
import { inspect, BLOCKED, FLAG_TEXT } from './inspect.js';
import { field } from './field.js';

const app = $('#app'), stage = $('#stage');
const MAX_FILE = 50 * 1048576, MAX_IMG = 5 * 1048576, IMG_TYPES = 'image/png,image/jpeg,image/webp';
const REACTIONS = ['🔥', '😂', '👍', '❤️', '😮'];
const REASONS = { malware: 'Backdoor, virus or malicious code', stolen: 'Uploaded without the author\'s permission', broken: "Broken or doesn't install", inappropriate: 'Inappropriate content', other: 'Something else' };
const TROPHIES = [
  ['package', 'First steps', 'Share your first upload', 'uploads', 1], ['stack_fill', 'High five', 'Share 5 uploads', 'uploads', 5], ['trophy', 'Archivist', 'Share 20 uploads', 'uploads', 20],
  ['eye', 'Getting noticed', 'Reach 100 downloads', 'downloads', 100], ['heart', 'Fan favorite', 'Reach 500 downloads', 'downloads', 500], ['crown', 'Vault legend', 'Reach 5,000 downloads', 'downloads', 5000],
  ['comment', 'Commentator', 'Write 10 comments', 'comments', 10], ['folder', 'Curator', 'Make 3 collections', 'collections', 3], ['star', 'Crowd pleaser', 'Get 10 ratings', 'ratings', 10],
];
let config = {}, api, me = null, cleanup = null, turn = 0;

const signInFirst = (what) => `<div class="empty"><h2>Log in to ${what}</h2><p>An account is free and only needs an email.</p><a class="btn go" href="#/login">Log in</a> <a class="btn" href="#/register">Create account</a></div>`;
const oops = (e) => `<div class="empty"><h2>This page couldn't load</h2><p>${esc(e?.message || e)}</p><button class="btn" data-retry>${icon('refresh')}Try again</button></div>`;
const missing = (what) => `<div class="error-model" aria-hidden="true"><b>ERROR</b></div><h1>${what} isn't here</h1><p class="dim">It may have been deleted, or the link is wrong.</p><p style="margin-top:12px"><a class="btn" href="#/browse">Browse the Vault</a></p>`;
const title = (t) => { document.title = t ? `${t} - GMod Vault` : 'GMod Vault'; };
const params = () => new URLSearchParams(location.hash.split('?')[1] || '');
const link = (path, p) => { const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v)); return `#/${path}${[...q].length ? `?${q}` : ''}`; };

// ---------- frame ----------
function drawFrame(page) {
  const on = { item: 'browse', edit: 'upload', collection: 'collections', people: 'authors', leaderboard: 'authors', user: 'authors', login: 'profile', register: 'profile', reset: 'profile' }[page] ?? page;
  const a = (p, n, i) => `<a href="#/${p}" ${on === p ? 'aria-current="page"' : ''}>${i ? icon(i, 22) : ''}<span>${n}</span></a>`;
  $('#tabs').innerHTML = a('browse', 'Browse') + a('collections', 'Collections') + a('authors', 'Authors') + a('installer', 'Windows app');
  $('#dock').innerHTML = a('', 'Home', 'house') + a('browse', 'Browse', 'browse') + a('upload', 'Upload', 'upload') + a('collections', 'Collections', 'layers') + a('profile', 'You', 'user');
}
function drawAccount() {
  $('#account').innerHTML = `<button class="btn quiet" id="find" aria-label="Search" title="Search (Q)">${icon('search', 20)}</button><a class="btn quiet up-link" href="#/upload">Upload</a>${me
    ? `${me.is_admin ? '<a class="btn quiet" href="#/admin">Admin</a>' : ''}<a class="me" href="#/profile" aria-label="Your profile">${avatar(me, 34)}</a><button class="btn quiet" id="out" title="Log out" aria-label="Log out">${icon('logout', 20)}</button>`
    : '<a class="btn dark" href="#/login">Log in</a>'}`;
  $('#find').onclick = quick;
  $('#out')?.addEventListener('click', async () => { await api.signOut(); me = null; drawAccount(); hint('Logged out', 'logout'); location.hash = '#/'; });
}
async function refreshMe() {
  try { me = await api.me(); } catch { me = null; }
  drawAccount();
}

// ---------- home ----------
const more = (href, name) => `<a class="more" href="${href}">${name}${icon('right', 14)}</a>`;
async function home() {
  title('');
  stage.innerHTML = `<div class="field"></div><div class="pitch"><h1>Addons, maps and dupes for Garry's Mod</h1>
    <form class="find"><input name="q" type="search" placeholder="Search the Vault" aria-label="Search the Vault"><button aria-label="Search">${icon('search', 22)}</button></form></div>`;
  $('form', stage).onsubmit = (e) => { e.preventDefault(); location.hash = link('browse', { q: e.target.q.value.trim() }); };
  const here = turn;
  field($('.field', stage)).then((stop) => { if (here === turn) cleanup = stop; else stop(); }).catch(() => {});
  app.innerHTML = `<nav class="cats" aria-label="Categories">${Object.entries(CATS).map(([c, i]) => `<a href="${link('browse', { category: c })}">${icon(i, 20)}${c}</a>`).join('')}</nav>
    <section class="sec"><div class="bar"><h2>Popular</h2>${more('#/browse?sort=popular', 'All popular')}</div><div id="pop" class="lead">${ghosts(5)}</div></section>
    <section class="sec"><div class="bar"><h2>New</h2>${more('#/browse', 'All new')}</div><div id="new">${ghosts(8)}</div></section>
    <section class="sec promo"><div><h2>Install with one click</h2><p>The GMod Vault app finds your game, puts every file where it belongs, and lets you switch things off or remove them later.</p></div><a class="btn go" href="#/installer">Get it for Windows</a></section>`;
  const [fresh, popular] = await Promise.allSettled([api.search({ size: 8 }), api.search({ sort: 'popular', size: 5 })]);
  if (!$('#new')) return;
  const pop = $('#pop').closest('section');
  if (fresh.status === 'rejected') { $('#new').innerHTML = oops(fresh.reason); pop.remove(); return; }
  $('#new').innerHTML = grid(fresh.value.rows, '<h2>The Vault is empty</h2><p>Share the first addon, map or dupe.</p><a class="btn go" href="#/upload">Upload a file</a>');
  if (popular.value?.rows.length === 5) $('#pop').innerHTML = grid(popular.value.rows, ''); else pop.remove();
}

// ---------- browse ----------
const SORTS = { new: 'Newest', updated: 'Recently updated', popular: 'Most downloaded', rating: 'Best rated' };
async function browse() {
  const p = params(), s = { category: p.get('category') || '', q: p.get('q') || '', tag: p.get('tag') || '', sort: p.get('sort') || 'new' };
  if (s.category === 'All' || !CATS[s.category]) s.category = '';
  title(s.category || 'Browse');
  const to = (o) => link('browse', { ...s, ...o, ...(o.sort === 'new' ? { sort: '' } : {}) });
  const cur = (c) => (s.category === c ? 'aria-current="true"' : '');
  app.innerHTML = `<div class="split"><nav class="tree" aria-label="Categories"><a href="${to({ category: '' })}" ${cur('')}>Everything</a><ul>${Object.entries(CATS).map(([c, i]) => `<li><a href="${to({ category: c })}" ${cur(c)} data-c="${c}">${icon(i)}${c}<em></em></a></li>`).join('')}</ul></nav>
    <div><nav class="cats chips" aria-label="Categories"><a href="${to({ category: '' })}" ${cur('')}>Everything</a>${Object.entries(CATS).map(([c, i]) => `<a href="${to({ category: c })}" ${cur(c)}>${c}</a>`).join('')}</nav>
      <h1>${s.category || 'Everything'}</h1><div class="bar"><form class="find"><input name="q" type="search" value="${esc(s.q)}" placeholder="Search titles, descriptions and tags" aria-label="Search"><button aria-label="Search">${icon('search', 20)}</button></form>
        <select aria-label="Sort by">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === s.sort ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="row" id="found"></div><div id="rows">${ghosts()}</div><div id="more" style="text-align:center;margin-top:12px"></div></div></div>`;
  $('.cats [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  $('.bar form').onsubmit = (e) => { e.preventDefault(); location.hash = to({ q: e.target.q.value.trim() }); };
  $('.bar select').onchange = (e) => { location.hash = to({ sort: e.target.value }); };
  api.stats().then((n) => $$('.tree [data-c] em').forEach((el) => { el.textContent = n.categories[el.parentNode.dataset.c] || ''; })).catch(() => {});
  const rows = $('#rows'), more = $('#more');
  const page = async (from) => {
    const r = await api.search({ ...s, cat: s.category, from });
    if (!rows.isConnected) return;
    if (!from) {
      $('#found').innerHTML = `<span class="dim">${plural(r.total, 'upload')}${s.q ? ` matching "${esc(s.q)}"` : ''}</span>${s.tag ? `<a class="tag" href="${to({ tag: '' })}" title="Remove this tag">#${esc(s.tag)} ${icon('close')}</a>` : ''}`;
      rows.innerHTML = grid(r.rows, s.q || s.tag ? `<h2>Nothing matches</h2><p>Try fewer words, or look in every category.</p><a class="btn" href="#/browse">Clear the search</a>` : `<h2>No ${s.category.toLowerCase() || 'uploads'} yet</h2><p>Be the first to share one.</p><a class="btn go" href="#/upload">Upload a file</a>`);
    } else {
      const d = document.createElement('div');
      d.innerHTML = grid(r.rows, '');
      $('.grid', rows).append(...$('.grid', d).children);
    }
    const next = from + r.rows.length;
    more.innerHTML = next < r.total && r.rows.length ? `<button class="btn">Show more</button>` : '';
    if (more.firstChild) more.firstChild.onclick = (e) => busy(e.currentTarget, () => page(next));
  };
  try { await page(0); } catch (e) { rows.innerHTML = oops(e); }
}

// ---------- one upload ----------
async function item(id) {
  if (!/^\d+$/.test(id || '')) { app.innerHTML = missing('That upload'); return; }
  app.innerHTML = '<p class="dim">Loading...</p>';
  const x = await api.upload(id);
  if (!x) { title('Not found'); app.innerHTML = missing('That upload'); return; }
  const [state, comments, versions, related] = await Promise.all([api.myState(id), api.comments(id), api.versions(id), api.related(x)]);
  title(x.title);
  const mine = me?.id === x.user_id, shots = [...new Set([x.cover_url, ...(x.screenshots || [])].filter(Boolean))];
  const flags = (x.flags || []).filter((f) => FLAG_TEXT[f]);
  app.innerHTML = `<article class="item"><div class="media">
      ${shots.length ? `<button class="shot" aria-label="View full size"><img src="${esc(shots[0])}" alt="Screenshot of ${esc(x.title)}"></button>${shots.length > 1 ? `<div class="shots">${shots.map((s, i) => `<button aria-pressed="${!i}" aria-label="Screenshot ${i + 1}"><img src="${esc(s)}" alt=""></button>`).join('')}</div>` : ''}` : `<div class="shot none">${icon(CATS[x.category] || 'c_Other', 110)}</div>`}
      <div class="row" style="margin-top:12px;justify-content:space-between"><div class="react">${REACTIONS.map((e) => `<button class="btn" data-e="${e}" aria-pressed="${state.mine.includes(e)}">${e} <span>${state.counts[e] || 0}</span></button>`).join('')}</div>
      ${!mine ? `<fieldset class="rate" aria-label="Rate this upload">${[1, 2, 3, 4, 5].map((n) => `<button data-n="${n}" class="${n <= state.rating ? 'on' : ''}" aria-label="${plural(n, 'star')}">${icon('star', 24)}</button>`).join('')}</fieldset>` : ''}</div>
    </div><div class="info">
      <h1>${esc(x.title)}</h1>
      <div class="by">${avatar(x.profiles, 22)}<span>by <b>${userLink(x.profiles)}</b></span>${roleTags(x.profiles)}<span id="rating">${stars(x.rating_avg, x.rating_count)}</span></div>
      ${x.hidden ? `<div class="caution">${icon('warn')}<p>An admin has hidden this upload. Only you and admins can see it.</p></div>` : ''}
      ${flags.length ? `<div class="caution">${icon('warn')}<ul>${flags.map((f) => `<li>${FLAG_TEXT[f]}</li>`).join('')}</ul></div>` : ''}
      <div class="get"><button class="btn go big" id="dl">Download</button>
        <div class="row"><button class="btn" id="install">Install to GMod</button><button class="btn" id="fav" aria-pressed="${state.fav}"><span>${state.fav ? 'Favorited' : 'Favorite'}</span></button></div>
        <p class="dim" id="note">${bytes(x.file_size)}. Install to GMod uses the free <a href="#/installer">GMod Vault app</a> for Windows.</p></div>
      ${x.needs?.length ? `<p style="margin-bottom:10px"><b>You also need:</b> ${x.needs.map(esc).join(', ')}</p>` : ''}
      <dl class="facts"><dt>Category</dt><dd><a href="${link('browse', { category: x.category })}">${esc(x.category)}</a></dd><dt>Version</dt><dd>${esc(x.version)}</dd><dt>Downloads</dt><dd id="dls">${num(x.downloads)}</dd><dt>Uploaded</dt><dd title="${new Date(x.created_at).toLocaleString()}">${ago(x.created_at)}</dd>${x.updated_at && new Date(x.updated_at) - new Date(x.created_at) > 60000 ? `<dt>Updated</dt><dd>${ago(x.updated_at)}</dd>` : ''}<dt>File</dt><dd>${esc(x.file_name)}</dd></dl>
      ${x.tags?.length ? `<p class="row" style="margin-bottom:14px">${x.tags.map((t) => `<a class="tag" href="${link('browse', { tag: t })}">#${esc(t)}</a>`).join('')}</p>` : ''}
      <div class="row acts"><button class="btn quiet" id="share">${icon('link')}Copy link</button><button class="btn quiet" id="col">${icon('folder_add')}Add to collection</button>
        ${mine ? `<a class="btn quiet" href="#/edit/${x.id}">${icon('edit')}Edit or update</a>` : `<button class="btn quiet" id="rep">${icon('flag')}Report</button>`}${mine || me?.is_admin ? `<button class="btn quiet del" id="del">${icon('bin')}Delete</button>` : ''}</div>
    </div></article>
    <div class="sheet"><div role="tablist"></div><div role="tabpanel" tabindex="0"></div></div>
    ${related.length ? `<section class="sec"><div class="bar"><h2>More ${esc(x.category.toLowerCase())}</h2></div>${grid(related, '')}</section>` : ''}`;

  const panes = {
    about: ['About', () => `<div class="prose">${rich(x.description)}</div>`],
    files: [`What's inside${x.contents ? ` (${num(x.contents.count)})` : ''}`, () => (x.contents?.files?.length ? fileTree(x.contents) : '<p class="dim">The file list isn\'t available for this upload.</p>')],
    versions: [`Versions (${versions.length + 1})`, () => `<div class="list"><div><b class="grow">${esc(x.version)} <span class="tag">Latest</span><br><span class="prose" style="font-weight:normal">${esc(x.changelog || '')}</span></b><span class="dim">${ago(x.updated_at || x.created_at)}</span><button class="btn" data-latest aria-label="Download the latest version">${bytes(x.file_size)}</button></div>${versions.map((v) => `<div><b class="grow">${esc(v.version)}<br><span style="font-weight:normal">${esc(v.changelog)}</span></b><span class="dim">${ago(v.created_at)}</span><a class="btn" href="${esc(api.fileUrl(v.file_path, v.file_name))}">${bytes(v.file_size)}</a>${mine ? `<button class="btn del" data-delver="${v.id}" aria-label="Delete version ${esc(v.version)}">${icon('bin')}</button>` : ''}</div>`).join('')}</div>`],
    comments: [`Comments (${comments.length})`, () => `${me ? `<form class="say"><input name="c" maxlength="1000" required placeholder="Write a comment" aria-label="Write a comment"><button class="btn go">Post</button></form>` : '<p style="margin-bottom:12px"><a href="#/login">Log in</a> to comment.</p>'}${comments.map((c) => `<div class="cmt">${avatar(c.profiles, 32)}<span><b>${userLink(c.profiles)}</b> ${roleTags(c.profiles)} <span class="dim">${ago(c.created_at)}</span></span>${me && (me.id === c.user_id || me.is_admin) ? `<button data-delc="${c.id}" aria-label="Delete comment">${icon('close')}</button>` : '<span></span>'}<p>${esc(c.content)}</p></div>`).join('') || '<p class="dim">No comments yet.</p>'}`],
  };
  const list = $('.sheet [role=tablist]'), panel = $('.sheet [role=tabpanel]');
  const show = (k) => {
    list.innerHTML = Object.entries(panes).map(([n, [t]]) => `<button role="tab" data-k="${n}" aria-selected="${n === k}" tabindex="${n === k ? 0 : -1}">${t}</button>`).join('');
    panel.innerHTML = panes[k][1]();
    $('[data-latest]', panel)?.addEventListener('click', () => $('#dl').click());
    $$('[data-delver]', panel).forEach((b) => { b.onclick = () => busy(b, async () => { if (!await ask('Delete this old version? Its file is removed for good.')) return; await api.deleteVersion(versions.find((v) => v.id == b.dataset.delver)); hint('Version deleted', 'bin'); route(); }); });
    $$('[data-delc]', panel).forEach((b) => { b.onclick = () => busy(b, async () => { if (!await ask('Delete this comment?')) return; await api.deleteComment(b.dataset.delc); comments.splice(comments.findIndex((c) => c.id == b.dataset.delc), 1); panes.comments[0] = `Comments (${comments.length})`; show('comments'); }); });
    const f = $('.say', panel);
    if (f) f.onsubmit = (e) => { e.preventDefault(); const text = f.c.value.trim(); if (text) busy($('button', f), async () => { await api.comment(id, text); comments.splice(0, comments.length, ...await api.comments(id)); panes.comments[0] = `Comments (${comments.length})`; show('comments'); }); };
  };
  list.onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { show(b.dataset.k); $('[aria-selected=true]', list).focus(); } };
  list.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const k = Object.keys(panes), i = k.indexOf($('[aria-selected=true]', list).dataset.k); show(k[(i + d + k.length) % k.length]); $('[aria-selected=true]', list).focus(); };
  show('about');

  const gated = (fn) => (e) => { if (!me) { hint('Log in first', 'key'); location.hash = '#/login'; return; } busy(e.currentTarget, () => fn(e.currentTarget)); };
  let shot = shots[0];
  $$('.shots button').forEach((b, i) => { b.onclick = () => { shot = shots[i]; $('.shot img').src = shot; $$('.shots button').forEach((o) => o.setAttribute('aria-pressed', o === b)); }; });
  if (shots.length) $('.shot').onclick = () => dialog(x.title, `<img src="${esc(shot)}" alt="">`, 'photo');
  const counted = () => {
    try { if (sessionStorage[`dl${id}`]) return; sessionStorage[`dl${id}`] = 1; } catch { /* storage is off, count it */ }
    api.countDownload(id).catch(() => {});
    $('#dls').textContent = num(++x.downloads);
  };
  $('#install').onclick = () => {
    if (api.demo) return hint('On the real site this opens the GMod Vault app', 'install');
    location.href = `gmodvault://install/${x.id}`;
    $('#note').innerHTML = `Opening the app. If nothing happened, <a href="#/installer">install it first</a>, then try again.`;
  };
  $('#dl').onclick = () => {
    if (api.demo) return hint('This is a sample upload, so there is no file behind it', 'info');
    const a = document.createElement('a');
    a.href = api.fileUrl(x.file_path, x.file_name);
    a.download = x.file_name;
    a.click();
    counted();
  };
  $('#fav').onclick = gated(async (b) => { state.fav = !state.fav; await api.favorite(id, state.fav); b.setAttribute('aria-pressed', state.fav); $('span', b).textContent = state.fav ? 'Favorited' : 'Favorite'; });
  $$('.react button').forEach((b) => { b.onclick = gated(async () => { const on = b.getAttribute('aria-pressed') !== 'true'; await api.react(id, b.dataset.e, on); b.setAttribute('aria-pressed', on); const n = $('span', b); n.textContent = Math.max(0, +n.textContent + (on ? 1 : -1)); }); });
  $$('.rate button').forEach((b) => { b.onclick = gated(async () => { await api.rate(id, +b.dataset.n); $$('.rate button').forEach((o) => o.classList.toggle('on', +o.dataset.n <= +b.dataset.n)); const y = await api.upload(id); $('#rating').innerHTML = stars(y.rating_avg, y.rating_count); hint(`Rated ${plural(+b.dataset.n, 'check')}`, 'star'); }); });
  $('#share').onclick = async () => { try { await navigator.clipboard.writeText(api.demo ? location.href : `${location.origin}/item/${id}`); hint('Link copied', 'link'); } catch { hint("Your browser didn't allow copying", 'warn'); } };
  $('#col').onclick = gated(() => pickCollection(id));
  $('#rep')?.addEventListener('click', gated(() => reportDialog(x)));
  $('#del')?.addEventListener('click', (e) => busy(e.currentTarget, async () => { if (!await ask(`Delete "${x.title}"? The file, comments and ratings go with it.`)) return; await api.deleteUpload(x); hint('Upload deleted', 'bin'); location.hash = mine ? '#/profile' : '#/browse'; }));
}

function dialog(name, body, cls = '') {
  const d = document.createElement('dialog');
  d.className = cls;
  d.innerHTML = `<div class="title"><span>${esc(name)}</span><button aria-label="Close">${icon('close')}</button></div><div class="body">${body}</div>`;
  document.body.append(d);
  $('.title button', d).onclick = () => d.close();
  d.onclick = (e) => { if (e.target === d) d.close(); };
  d.onclose = () => d.remove();
  d.showModal();
  return d;
}
function ask(question, yes = 'Delete') {
  return new Promise((done) => {
    const d = dialog('Are you sure?', `<p style="margin-bottom:14px">${esc(question)}</p><div class="row"><button class="btn go" data-yes>${esc(yes)}</button><button class="btn" data-no>Cancel</button></div>`);
    let answer = false;
    $('[data-yes]', d).onclick = () => { answer = true; d.close(); };
    $('[data-no]', d).onclick = () => d.close();
    d.addEventListener('close', () => done(answer));
  });
}
async function pickCollection(id) {
  const mine = await api.collections(me.id);
  const d = dialog('Add to a collection', `${mine.length ? `<div class="list" style="margin-bottom:14px">${mine.map((c) => `<div><b class="grow">${esc(c.title)}</b><span class="dim">${plural(c.items.length, 'item')}</span><button class="btn" data-c="${c.id}">Add</button></div>`).join('')}</div>` : ''}<form class="find"><input name="t" maxlength="80" required placeholder="New collection name" aria-label="New collection name"><button class="btn go">Create and add</button></form>`);
  const add = async (cid) => { hint(await api.addToCollection(cid, id) ? 'Added to collection' : "It's already in that collection", 'folder_add'); d.close(); };
  $$('[data-c]', d).forEach((b) => { b.onclick = () => busy(b, () => add(b.dataset.c)); });
  $('form', d).onsubmit = (e) => { e.preventDefault(); busy($('form button', d), async () => add(await api.createCollection(e.target.t.value.trim(), ''))); };
}
function reportDialog(x) {
  const d = dialog('Report this upload', `<form><div class="fld"><span>What's wrong with ${esc(x.title)}?</span><div class="checks">${Object.entries(REASONS).map(([k, v], i) => `<label><input type="radio" name="r" value="${k}" ${i ? '' : 'checked'} style="width:16px;min-height:16px">${v}</label>`).join('')}</div></div><label class="fld"><span>Details <small class="dim">(optional)</small></span><textarea name="d" rows="3" maxlength="1000"></textarea></label><button class="btn go">Send report</button></form>`);
  $('form', d).onsubmit = (e) => { e.preventDefault(); busy($('form button', d), async () => { await api.report(x.id, e.target.r.value, e.target.d.value.trim()); hint('Report sent to the admins', 'flag'); d.close(); }); };
}

// ---------- upload and edit ----------
async function upload(id) {
  title(id ? 'Edit upload' : 'Upload');
  if (!me) { app.innerHTML = signInFirst('share a file'); return; }
  const old = id ? await api.upload(id) : null;
  if (id && old?.user_id !== me.id) { app.innerHTML = missing('That upload'); return; }
  let file = null, seen = null;
  let shots = [...new Set([old?.cover_url, ...(old?.screenshots || [])].filter(Boolean))].map((url) => ({ url }));
  app.innerHTML = `<h1>${old ? `Edit ${esc(old.title)}` : 'Share something with the Vault'}</h1>
  <form class="up"><div>
    <label class="drop" id="drop"><input type="file" name="file"><b>${old ? 'Drop a new version here' : 'Drop your file here'}</b><span class="dim">${old ? 'Leave empty to keep the current file. The old version stays available.' : 'or tap to choose one. Zip, 7z, rar, gma, bsp, dupe, gms or dem, up to 50 MB.'}</span></label>
    <div id="found"></div>
    <label class="fld"><span>Title</span><input name="title" maxlength="100" required value="${esc(old?.title)}"></label>
    <div class="two"><label class="fld"><span>Category</span><select name="category" style="width:100%">${Object.keys(CATS).map((c) => `<option ${c === old?.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="fld"><span>Version</span><input name="version" maxlength="20" value="${esc(old?.version || '1.0')}"></label></div>
    <label class="fld" id="change" hidden><span>What changed in this version?</span><textarea name="changelog" rows="2" maxlength="1000"></textarea></label>
    <label class="fld"><span>Description</span><textarea name="description" rows="9" maxlength="5000" placeholder="What it does, how to use it, who made it">${esc(old?.description)}</textarea><small class="dim">**bold**, \`code\`, lines starting with - become a list.</small></label>
    <label class="fld"><span>Tags <small class="dim">(up to 6, separated by commas)</small></span><input name="tags" value="${esc((old?.tags || []).join(', '))}" placeholder="roleplay, city, night"></label>
  </div><div class="side">
    <section><h2>Screenshots</h2><div><div class="thumbs" id="thumbs"></div><label class="drop small" id="imgdrop"><input type="file" name="imgs" multiple accept="${IMG_TYPES}"><span>${icon('image_add', 20)} Add pictures</span><small class="dim">Up to 6, 5 MB each. The first one is the cover.</small></label></div></section>
    <section><h2>Players also need</h2><div class="checks">${NEEDS.map((n) => `<label><input type="checkbox" name="needs" value="${n}" ${old?.needs?.includes(n) ? 'checked' : ''}>${n}</label>`).join('')}</div></section>
    <section><h2>${old ? 'Save' : 'Publish'}</h2><div><p class="dim" style="margin-bottom:10px">Only share files you made or have permission to share.</p><button class="btn go big" style="width:100%">${old ? 'Save changes' : 'Publish'}</button><div id="prog" hidden><div class="meter"><i></i></div><p class="dim"></p></div></div></section>
  </div></form>`;
  const f = $('form.up'), found = $('#found');
  const drawShots = () => {
    $('#thumbs').innerHTML = shots.map((s, i) => `<figure><img src="${esc(s.url)}" alt="">${i ? '' : '<figcaption>Cover</figcaption>'}<button type="button" data-i="${i}" aria-label="Remove picture">${icon('close')}</button></figure>`).join('');
    $$('#thumbs button').forEach((b) => { b.onclick = () => { shots.splice(b.dataset.i, 1); drawShots(); }; });
  };
  drawShots();
  const addShots = (files) => {
    for (const s of files) {
      if (!IMG_TYPES.includes(s.type) || !s.type) hint(`${s.name} isn't a PNG, JPG or WebP`, 'warn');
      else if (s.size > MAX_IMG) hint(`${s.name} is over 5 MB`, 'warn');
      else if (shots.length >= 6) { hint('Six pictures is the limit', 'warn'); break; } else shots.push({ url: URL.createObjectURL(s), file: s });
    }
    drawShots();
  };
  const take = async (c) => {
    if (!c) return;
    file = null; seen = null;
    if (c.size > MAX_FILE) { found.innerHTML = ''; f.file.value = ''; return hint(`${c.name} is ${bytes(c.size)}. The limit is 50 MB.`, 'warn', 7000); }
    if (BLOCKED.test(c.name)) { found.innerHTML = ''; f.file.value = ''; return hint('Programs and scripts for Windows can\'t be uploaded', 'warn', 7000); }
    if (!c.size) return hint(`${c.name} is empty`, 'warn');
    found.innerHTML = '<p class="dim" style="margin-bottom:14px">Looking inside...</p>';
    try { seen = await inspect(c); } catch (e) { found.innerHTML = ''; f.file.value = ''; return fail(e); }
    file = c;
    if (!old) {
      if (!f.title.value) f.title.value = seen.title;
      if (seen.category) f.category.value = seen.category;
      if (!f.tags.value) f.tags.value = seen.tags.join(', ').toLowerCase();
    } else $('#change').hidden = false;
    $$('[name=needs]', f).forEach((n) => { if (seen.needs.includes(n.value)) n.checked = true; });
    found.innerHTML = `<div class="get"><b>${esc(c.name)}</b> <span class="dim">${bytes(c.size)}${seen.count ? `, ${plural(seen.count, 'file')} inside` : ''}</span>${seen.opaque ? '<p class="dim">7z, rar and tar files can\'t be previewed. Use a zip if you want players to see what\'s inside.</p>' : seen.count > 1 ? `<details style="margin-top:8px"><summary>See what's inside</summary>${fileTree(seen)}</details>` : ''}</div>${seen.flags.length ? `<div class="caution">${icon('warn')}<ul>${seen.flags.map((k) => `<li>${FLAG_TEXT[k]} Players will see this warning.</li>`).join('')}</ul></div>` : ''}`;
  };
  f.file.onchange = () => take(f.file.files[0]);
  f.imgs.onchange = () => { addShots(f.imgs.files); f.imgs.value = ''; };
  for (const [el, fn] of [[$('#drop'), (l) => take(l[0])], [$('#imgdrop'), addShots]]) {
    el.ondragover = (e) => { e.preventDefault(); el.classList.add('over'); };
    el.ondragleave = () => el.classList.remove('over');
    el.ondrop = (e) => { e.preventDefault(); el.classList.remove('over'); fn([...e.dataTransfer.files]); };
  }
  f.onsubmit = (e) => {
    e.preventDefault();
    if (!old && !file) return hint('Choose a file first', 'warn');
    busy($('.go.big', f), async () => {
      const prog = $('#prog'), step = (t, p) => { prog.hidden = false; $('p', prog).textContent = t; $('i', prog).style.width = `${p * 100}%`; };
      const sent = { files: [], covers: [] };
      try {
        const body = {
          title: f.title.value.trim(), category: f.category.value, version: f.version.value.trim() || '1.0', description: f.description.value.trim(),
          tags: [...new Set(f.tags.value.split(',').map((t) => t.trim().toLowerCase().replace(/^#/, '').slice(0, 24)).filter(Boolean))].slice(0, 6),
          needs: $$('[name=needs]:checked', f).map((n) => n.value),
        };
        const fresh = shots.filter((s) => s.file);
        for (const [i, s] of fresh.entries()) {
          step(`Uploading picture ${i + 1} of ${fresh.length}`, 0);
          const r = await api.putFile('covers', s.file, (p) => step(`Uploading picture ${i + 1} of ${fresh.length}`, p));
          sent.covers.push(r.path);
          s.final = r.url;
        }
        const urls = shots.map((s) => s.final || s.url);
        Object.assign(body, { cover_url: urls[0] || null, screenshots: urls });
        if (file) {
          const r = await api.putFile('files', file, (p) => step(`Uploading ${file.name}, ${Math.round(p * 100)}%`, p));
          sent.files.push(r.path);
          Object.assign(body, { file_name: file.name, file_path: r.path, file_size: file.size, file_hash: seen.hash, flags: seen.flags, changelog: f.changelog.value.trim(), contents: seen.count ? { count: seen.count, files: seen.files } : null });
        }
        step('Saving', 1);
        const done = await api.saveUpload(body, old?.id);
        if (old) {
          const gone = [old.cover_url, ...(old.screenshots || [])].filter((c) => c && !urls.includes(c)).map(coverPath).filter(Boolean);
          api.removeFiles('covers', [...new Set(gone)]).catch(() => {});
        }
        hint(old ? 'Changes saved' : 'Published to the Vault', 'check');
        location.hash = `#/item/${done}`;
      } catch (err) {
        prog.hidden = true;
        for (const b of ['files', 'covers']) api.removeFiles(b, sent[b]).catch(() => {});
        shots.forEach((s) => delete s.final);
        throw err;
      }
    });
  };
}

// ---------- accounts ----------
function auth(mode) {
  const T = { login: ['Log in', 'Log in'], register: ['Create an account', 'Create account'], reset: ['Reset your password', 'Email me a link'], newpass: ['Choose a new password', 'Save password'] }[mode];
  title(T[0]);
  app.innerHTML = `<form class="form"><h1>${T[0]}</h1>
    ${mode === 'register' ? '<label class="fld"><span>Username</span><input name="username" autocomplete="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_\\-]+" title="Letters, numbers, - and _" required></label>' : ''}
    ${mode !== 'newpass' ? '<label class="fld"><span>Email</span><input name="email" type="email" autocomplete="email" required></label>' : ''}
    ${mode !== 'reset' ? `<label class="fld"><span>Password</span><input name="password" type="password" minlength="${mode === 'login' ? 1 : 8}" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required>${mode === 'login' ? '' : '<small class="dim">At least 8 characters.</small>'}</label>` : ''}
    <button class="btn go">${T[1]}</button>
    <p style="margin-top:16px">${{ login: 'New here? <a href="#/register">Create an account</a>. Forgot it? <a href="#/reset">Reset your password</a>.', register: 'Already have one? <a href="#/login">Log in</a>.', reset: '<a href="#/login">Back to log in</a>', newpass: '' }[mode]}</p></form>`;
  const f = $('form', app);
  f.onsubmit = (e) => {
    e.preventDefault();
    busy($('.go', f), async () => {
      if (mode === 'login') { await api.signIn(f.email.value, f.password.value); await refreshMe(); hint(`Logged in as ${me?.username}`, 'check'); location.hash = '#/'; }
      if (mode === 'register') {
        const r = await api.signUp(f.email.value, f.password.value, f.username.value.trim());
        if (r.needsConfirm) app.innerHTML = `<h1>Check your email</h1><p style="margin-top:8px">Open the link sent to ${esc(f.email.value)} to finish making your account.</p>`;
        else { await refreshMe(); hint('Account created', 'check'); location.hash = '#/'; }
      }
      if (mode === 'reset') { await api.sendReset(f.email.value); app.innerHTML = `<h1>Check your email</h1><p style="margin-top:8px">If ${esc(f.email.value)} has an account, a reset link is on its way.</p>`; }
      if (mode === 'newpass') { await api.setPassword(f.password.value); hint('Password saved', 'key'); location.hash = '#/profile'; }
    });
  };
}

async function profile(name) {
  const own = !name;
  if (own && !me) { app.innerHTML = signInFirst('see your profile'); return; }
  const p = own ? me : await api.profile(decodeURIComponent(name));
  if (!p) { app.innerHTML = missing('That player'); return; }
  title(p.username);
  const [ups, act, cols] = await Promise.all([api.uploadsBy(p.id), api.activity(p.id), api.collections(p.id)]);
  const favs = own ? await api.favorites() : null;
  const sum = (k) => ups.reduce((a, u) => a + Number(u[k] || 0), 0);
  const s = { uploads: ups.length, downloads: sum('downloads'), ratings: sum('rating_count'), ...act };
  app.innerHTML = `<div class="who">${avatar(p, 96)}<div><h1>${esc(p.username)}</h1><p class="row" style="margin:4px 0 8px">${rankTag(rank(s.uploads, s.downloads, p.rank_override))}${roleTags(p)}<span class="dim">Joined ${new Date(p.created_at).toLocaleDateString()}</span></p><p style="white-space:pre-wrap;max-width:60ch">${esc(p.bio || '')}</p>
      <div class="nums"><span><b>${num(s.uploads)}</b> upload${s.uploads === 1 ? '' : 's'}</span><span><b>${num(s.downloads)}</b> downloads</span><span><b>${num(s.ratings)}</b> ratings</span></div></div>${own ? `<button class="btn" id="editme">Edit profile</button>` : ''}</div>
    <section class="sec"><div class="bar"><h2>Uploads</h2></div>${grid(ups, own ? '<p>You haven\'t shared anything yet.</p><a class="btn go" href="#/upload">Upload a file</a>' : 'No uploads yet.')}</section>
    ${own ? `<section class="sec"><div class="bar"><h2>Favorites</h2></div>${grid(favs, 'Press Favorite on an upload to keep it here.')}</section>` : ''}
    ${cols.length ? `<section class="sec"><div class="bar"><h2>Collections</h2></div>${colGrid(cols)}</section>` : ''}
    <section class="sec"><div class="bar"><h2>Trophies</h2></div><ul class="trophies">${TROPHIES.map(([i, n, d, k, t]) => { const v = Math.min(s[k], t), won = v >= t; return `<li class="${won ? '' : 'no'}">${icon(i, 28)}<b>${n}</b>${won ? `<span>${d}</span>` : `<span>${d} (${num(v)} of ${num(t)})<br><progress max="${t}" value="${v}"></progress></span>`}</li>`; }).join('')}</ul></section>`;
  $('#editme')?.addEventListener('click', () => {
    const d = dialog('Edit profile', `<form><label class="fld"><span>Picture <small class="dim">(PNG, JPG or WebP, up to 5 MB)</small></span><input type="file" name="pic" accept="${IMG_TYPES}"></label><label class="fld"><span>Username</span><input name="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_\\-]+" required value="${esc(p.username)}"></label><label class="fld"><span>About you</span><textarea name="bio" rows="3" maxlength="300">${esc(p.bio || '')}</textarea></label><label class="fld"><span>New password <small class="dim">(leave empty to keep yours)</small></span><input type="password" name="pw" minlength="8" autocomplete="new-password"></label><button class="btn go">Save changes</button></form>`);
    $('form', d).onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      busy($('.go', d), async () => {
        const patch = { username: f.username.value.trim(), bio: f.bio.value.trim() };
        const pic = f.pic.files[0];
        if (pic?.size > MAX_IMG) throw new Error('That picture is over 5 MB.');
        if (pic) patch.avatar_url = (await api.putFile('avatars', pic)).url;
        await api.updateProfile(patch);
        if (f.pw.value) await api.setPassword(f.pw.value);
        await refreshMe();
        d.close();
        hint('Changes saved', 'check');
        route();
      });
    };
  });
}

// ---------- collections, authors, installer ----------
const colGrid = (cols) => `<div class="cols">${cols.map((c) => `<a class="col" href="#/collection/${c.id}"><span class="mos">${[0, 1, 2, 3].map((i) => { const x = c.items[i]; return `<span>${x ? (x.cover_url ? `<img src="${esc(x.cover_url)}" alt="" loading="lazy">` : icon(CATS[x.category] || 'c_Other', 28)) : ''}</span>`; }).join('')}</span><div><h3>${esc(c.title)}</h3><p class="dim">${plural(c.items.length, 'item')} by ${esc(c.profiles?.username || 'someone')}</p></div></a>`).join('')}</div>`;
async function collections() {
  title('Collections');
  app.innerHTML = `<div class="bar"><h1>Collections</h1><button class="btn" id="newc">New collection</button></div><div id="cl"><p class="dim">Loading...</p></div>`;
  $('#newc').onclick = () => {
    if (!me) { location.hash = '#/login'; return; }
    const d = dialog('New collection', '<form><label class="fld"><span>Name</span><input name="t" maxlength="80" required></label><label class="fld"><span>Description <small class="dim">(optional)</small></span><textarea name="d" rows="3" maxlength="300"></textarea></label><button class="btn go">Create collection</button></form>');
    $('form', d).onsubmit = (e) => { e.preventDefault(); busy($('.go', d), async () => { const id = await api.createCollection(e.target.t.value.trim(), e.target.d.value.trim()); d.close(); hint('Collection created', 'folder_add'); location.hash = `#/collection/${id}`; }); };
  };
  const c = await api.collections();
  if ($('#cl')) $('#cl').innerHTML = c.length ? colGrid(c) : '<div class="empty"><h2>No collections yet</h2><p>Group uploads that go well together, like everything for a roleplay server.</p></div>';
}
async function collection(id) {
  const c = await api.collection(id);
  if (!c) { app.innerHTML = missing('That collection'); return; }
  title(c.title);
  const mine = me?.id === c.user_id;
  app.innerHTML = `<div class="bar"><h1>${esc(c.title)}</h1>${mine || me?.is_admin ? `<button class="btn del" id="delc">${icon('bin')}Delete collection</button>` : ''}</div><p class="dim" style="margin-bottom:12px">${plural(c.items.length, 'item')} picked by ${userLink(c.profiles)}</p>${c.description ? `<p class="prose" style="margin-bottom:14px">${esc(c.description)}</p>` : ''}<div>${grid(c.items, 'Empty so far. Use "Add to collection" on any upload.')}</div>`;
  if (mine) {
    $$('.spawn').forEach((el, i) => { const b = document.createElement('button'); b.className = 'btn'; b.style.width = '100%'; b.style.marginTop = '4px'; b.textContent = 'Remove'; const w = document.createElement('div'); el.replaceWith(w); w.append(el, b); b.onclick = () => busy(b, async () => { await api.removeFromCollection(id, c.items[i].id); w.remove(); hint('Removed from collection', 'check'); }); });
  }
  $('#delc')?.addEventListener('click', (e) => busy(e.currentTarget, async () => { if (!await ask('Delete this collection? The uploads in it stay.')) return; await api.deleteCollection(id); hint('Collection deleted', 'bin'); location.hash = '#/collections'; }));
}
async function people() {
  title('Authors');
  app.innerHTML = '<h1>Top authors</h1><div id="pl"><p class="dim">Loading...</p></div>';
  const l = await api.leaderboard();
  if ($('#pl')) $('#pl').innerHTML = l.length ? `<div class="list">${l.map((r, i) => `<a href="#/user/${enc(r.username)}"><span class="place">${i + 1}</span>${avatar(r, 44)}<span class="grow"><b>${esc(r.username)}</b> ${roleTags(r)}<br>${rankTag(rank(r.upload_count, r.total_downloads, r.rank_override))}</span><span><b>${num(r.total_downloads)}</b> downloads</span><span class="dim">${plural(r.upload_count, 'upload')}</span></a>`).join('')}</div>` : '<div class="empty">No authors yet. Share something and take first place.</div>';
}
function installer() {
  title('Windows app');
  app.innerHTML = `<div class="install"><div><h1>GMod Vault for Windows</h1><p class="big">Press Install to GMod on any upload and the app does the rest. You can also drop in files you already have.</p>
    <a class="btn go big" href="${esc(config.installer)}">Download the app</a><p class="dim" style="margin-top:14px">For Windows 10 and 11. No admin rights needed.</p></div>
    <img src="img/app.webp" width="1000" height="680" alt="The GMod Vault app showing a list of installed addons with on and off switches"></div>
    <dl class="perks"><dt>Finds your game</dt><dd>On any drive, in any Steam library.</dd><dt>Puts files in the right place</dt><dd>Zip, 7z, rar, gma, maps, dupes, saves and demos.</dd><dt>Switches things on and off</dt><dd>Turn an addon off without losing it, or remove it completely.</dd><dt>Checks first</dt><dd>Warns you about programs and suspicious scripts before copying anything.</dd></dl>
    <section class="sec"><h2>Installing by hand</h2><p class="prose">In Steam, right-click Garry's Mod, choose Manage, then Browse local files, and open the <code>garrysmod</code> folder. Restart the game after adding an addon.</p>
    <table><tbody>${[['Addons', 'addons, each in its own folder'], ['.gma files', 'addons'], ['Maps (.bsp)', 'maps'], ['Dupes (.dupe)', 'dupes'], ['Saves (.gms)', 'saves'], ['Demos (.dem)', 'demos']].map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('')}</tbody></table></section>`;
}

// ---------- admin ----------
async function admin(tab = 'reports') {
  title('Admin');
  if (!me?.is_admin) { app.innerHTML = missing('That page'); return; }
  const tabs = { reports: 'Reports', uploads: 'Uploads', comments: 'Comments', users: 'People' };
  app.innerHTML = `<div class="sheet" style="margin:0"><div role="tablist">${Object.entries(tabs).map(([k, v]) => `<button role="tab" aria-selected="${k === tab}" data-k="${k}">${v}</button>`).join('')}</div><div role="tabpanel"><p class="dim">Loading...</p></div></div>`;
  $$('[role=tab]').forEach((b) => { b.onclick = () => { location.hash = `#/admin/${b.dataset.k}`; }; });
  const pane = $('[role=tabpanel]');
  const act = (sel, fn) => $$(sel, pane).forEach((b) => { b.onclick = () => busy(b, async () => { if (await fn(b, b.closest('[data-id]').dataset.id) !== false) admin(tab); }); });
  const A = api.admin;
  if (tab === 'reports') {
    const r = await A.reports();
    pane.innerHTML = r.length ? `<div class="list">${r.map((x) => `<div data-id="${x.id}" data-up="${x.uploads.id}" data-h="${x.uploads.hidden}"><span class="grow"><a href="#/item/${x.uploads.id}"><b>${esc(x.uploads.title)}</b></a> ${x.uploads.flags?.length ? icon('warn') : ''}<br>${esc(REASONS[x.reason])}${x.details ? `: ${esc(x.details)}` : ''}<br><span class="dim">${esc(x.profiles?.username)}, ${ago(x.created_at)}</span></span><button class="btn hide">${x.uploads.hidden ? 'Unhide upload' : 'Hide upload'}</button><button class="btn ok">Mark as handled</button></div>`).join('')}</div>` : '<p class="dim">No open reports.</p>';
    act('.hide', (b) => { const d = b.closest('[data-id]').dataset; return A.setHidden(d.up, d.h !== 'true'); });
    act('.ok', (b, id) => A.resolve(id));
  } else if (tab === 'uploads') {
    const r = await A.uploads();
    pane.innerHTML = `<div class="list">${r.map((x) => `<div data-id="${x.id}"><span class="grow"><a href="#/item/${x.id}"><b>${esc(x.title)}</b></a> ${x.flags?.length ? icon('warn') : ''} ${x.hidden ? '<span class="tag">Hidden</span>' : ''}<br><span class="dim">${esc(x.category)} by ${esc(x.profiles?.username)}, ${ago(x.created_at)}</span></span><button class="btn hide">${x.hidden ? 'Unhide' : 'Hide'}</button><button class="btn del">Delete</button></div>`).join('')}</div>`;
    act('.hide', (b, id) => A.setHidden(id, !r.find((x) => x.id == id).hidden));
    act('.del', async (b, id) => (await ask('Delete this upload and its file for good?') ? api.deleteUpload(r.find((x) => x.id == id)) : false));
  } else if (tab === 'comments') {
    const r = await A.comments();
    pane.innerHTML = r.length ? `<div class="list">${r.map((c) => `<div data-id="${c.id}"><span class="grow"><b>${esc(c.profiles?.username)}</b> on <a href="#/item/${c.uploads?.id}">${esc(c.uploads?.title)}</a> <span class="dim">${ago(c.created_at)}</span><br>${esc(c.content)}</span><button class="btn del">Delete</button></div>`).join('')}</div>` : '<p class="dim">No comments.</p>';
    act('.del', (b, id) => api.deleteComment(id));
  } else {
    const r = await A.users();
    pane.innerHTML = `<div class="list">${r.map((u) => `<div data-id="${u.id}">${avatar(u, 32)}<span class="grow"><a href="#/user/${enc(u.username)}"><b>${esc(u.username)}</b></a> ${roleTags(u)}${u.is_banned ? '<span class="tag">Banned</span>' : ''}<br><span class="dim">${plural(u.upload_count, 'upload')}, joined ${new Date(u.created_at).toLocaleDateString()}</span></span><input class="rk" maxlength="30" value="${esc(u.rank_override || '')}" placeholder="Automatic rank" aria-label="Rank"><input class="tg" value="${esc((u.tags || []).join(', '))}" placeholder="Tags" aria-label="Tags"><button class="btn save">Save</button>${u.id === me.id ? '' : `<button class="btn ban">${u.is_banned ? 'Unban' : 'Ban'}</button><button class="btn adm">${u.is_admin ? 'Remove admin' : 'Make admin'}</button>`}</div>`).join('')}</div>`;
    const of = (id) => r.find((u) => u.id === id);
    act('.save', async (b, id) => { const d = b.closest('[data-id]'); await A.setUser(id, { rank_override: $('.rk', d).value.trim() || null, tags: $('.tg', d).value.split(',').map((t) => t.trim().slice(0, 20)).filter(Boolean).slice(0, 5) }); hint('Changes saved'); });
    act('.ban', async (b, id) => (of(id).is_banned || await ask(`Ban ${of(id).username}? They can't upload or comment.`, 'Ban') ? A.setUser(id, { is_banned: !of(id).is_banned }) : false));
    act('.adm', async (b, id) => (await ask(`${of(id).is_admin ? 'Remove' : 'Give'} admin rights ${of(id).is_admin ? 'from' : 'to'} ${of(id).username}?`, of(id).is_admin ? 'Remove admin' : 'Make admin') ? A.setUser(id, { is_admin: !of(id).is_admin }) : false));
  }
}

// ---------- Q: quick search ----------
function quick() {
  if ($('dialog[open]')) return;
  const d = dialog('Quick search', `<input type="search" placeholder="Search the Vault" aria-label="Search"><div class="res"></div>`);
  const i = $('input', d), res = $('.res', d);
  let t, n = 0;
  const run = async () => {
    const k = ++n;
    try { const r = await api.search({ q: i.value.trim(), sort: i.value ? 'popular' : 'new', size: 8 }); if (k === n) res.innerHTML = r.rows.length ? grid(r.rows, '') : '<p class="dim" style="padding:14px 0">Nothing matches.</p>'; } catch (e) { res.innerHTML = `<p style="padding:14px 0">${esc(e.message)}</p>`; }
  };
  i.oninput = () => { clearTimeout(t); t = setTimeout(run, 180); };
  i.onkeydown = (e) => { if (e.key === 'Enter') { d.close(); location.hash = link('browse', { q: i.value.trim() }); } };
  res.onclick = (e) => { if (e.target.closest('a')) d.close(); };
  i.focus();
  run();
}
addEventListener('keydown', (e) => {
  if ((e.key.toLowerCase() === 'q' || e.key === '/') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input,textarea,select,dialog')) { e.preventDefault(); quick(); }
});

// ---------- routing ----------
async function route() {
  const mine = ++turn;
  if (/^#(access_token|error)=/.test(location.hash)) {
    if (location.hash.startsWith('#error')) { hint('That email link has expired. Ask for a new one.', 'warn', 8000); location.replace('#/reset'); }
    return;
  }
  const [page = '', id] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  cleanup?.(); cleanup = null;
  stage.innerHTML = '';
  document.body.classList.toggle('home', !page);
  drawFrame(page);
  const pages = { '': home, browse, item, upload: () => upload(), edit: upload, login: () => auth('login'), register: () => auth('register'), reset: () => auth('reset'), newpass: () => auth('newpass'), profile: () => profile(), user: profile, favorites: () => profile(), collections, collection, people, authors: people, leaderboard: people, installer, admin };
  try {
    if (!config.supabaseUrl && !api.demo) throw new Error('The Vault has no database connected yet.');
    if (!pages[page]) { title('Not found'); app.innerHTML = missing('That page'); return; }
    await pages[page](id);
  } catch (e) { if (mine === turn) app.innerHTML = oops(e); }
}
app.addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) route(); });
addEventListener('hashchange', () => { scrollTo(0, 0); route(); });
// Pictures that fail to load fall back to a plain tile instead of a broken icon.
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && true) e.target.style.visibility = 'hidden'; }, true);

async function start() {
  try { config = await (await fetch('vault.json')).json(); } catch { /* handled below */ }
  if (config.demo) {
    api = (await import('./demo.js')).createDemo();
    document.body.classList.add('has-sample');
    document.body.insertAdjacentHTML('afterbegin', '<p class="sample">Preview with made-up uploads. Nothing is saved.</p>');
  } else if (config.supabaseUrl) api = createApi(config);
  else { api = {}; drawAccount(); route(); return; }
  api.onAuth(async (ev) => {
    if (ev === 'PASSWORD_RECOVERY') { await refreshMe(); location.hash = '#/newpass'; } else if (ev === 'SIGNED_IN' && /^#access_token=/.test(location.hash)) { await refreshMe(); location.hash = api.isRecovery() ? '#/newpass' : '#/'; } else if (ev === 'SIGNED_OUT') { me = null; drawAccount(); }
  });
  await refreshMe();
  route();
}
start();
