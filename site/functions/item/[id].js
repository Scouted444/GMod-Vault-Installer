// Cloudflare Pages Function: gives /item/123 links a title and picture when they
// are shared in Discord and similar apps, then sends people to the real page.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function onRequestGet({ params, request, env }) {
  const url = new URL(request.url);
  const id = /^\d+$/.test(params.id) ? params.id : '';
  const target = id ? `/#/item/${id}` : '/';
  let x = null;
  try {
    const cfg = await (await env.ASSETS.fetch(new URL('/vault.json', url))).json();
    const r = await fetch(`${cfg.supabaseUrl}/rest/v1/uploads?id=eq.${id}&select=title,description,category,cover_url,profiles(username)`, { headers: { apikey: cfg.supabaseKey } });
    if (id && r.ok) [x] = await r.json();
  } catch { /* fall through to a plain redirect */ }
  if (!x) return Response.redirect(new URL(target, url), 302);
  const desc = (x.description || `${x.category} for Garry's Mod`).slice(0, 180);
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(x.title)} on GMod Vault</title>
<meta property="og:site_name" content="GMod Vault"><meta property="og:title" content="${esc(x.title)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url.href)}">
${x.cover_url ? `<meta property="og:image" content="${esc(x.cover_url)}"><meta name="twitter:card" content="summary_large_image">` : ''}
<meta http-equiv="refresh" content="0;url=${target}"><p><a href="${target}">${esc(x.title)}</a></p></html>`,
  { headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'public, max-age=300' } });
}
