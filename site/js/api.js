// Everything the site reads from or writes to Supabase goes through this file.
const ROW = '*,profiles(username,avatar_url,is_admin,tags,rank_override)';

export function createApi(config) {
  const sb = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
  let recovery = false;
  const ok = ({ data, error, count }) => {
    if (error) throw new Error(friendly(error));
    return count != null && data == null ? count : data;
  };
  const uid = async () => (await sb.auth.getSession()).data.session?.user || null;
  const need = async () => {
    const u = await uid();
    if (!u) throw new Error('Log in first.');
    return u;
  };

  return {
    demo: false,
    onAuth(fn) {
      sb.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') recovery = true;
        // Supabase holds a lock while this callback runs, so do the work after it.
        setTimeout(() => fn(event), 0);
      });
    },
    isRecovery: () => recovery,
    async me() {
      const u = await uid();
      if (!u) return null;
      const p = ok(await sb.from('profiles').select('*').eq('id', u.id).maybeSingle());
      return { id: u.id, email: u.email, username: u.email?.split('@')[0], tags: [], ...p };
    },
    async signUp(email, password, username) {
      const taken = ok(await sb.from('profiles').select('id').eq('username', username).maybeSingle());
      if (taken) throw new Error('That username is taken.');
      const d = ok(await sb.auth.signUp({ email, password, options: { data: { username }, emailRedirectTo: home() } }));
      return { needsConfirm: !d.session };
    },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async sendReset(email) { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: home() })); },
    async setPassword(password) { ok(await sb.auth.updateUser({ password })); recovery = false; },

    async search({ q = '', cat = '', tag = '', sort = 'new', from = 0, size = 30 }) {
      const { data, error, count } = await sb.rpc('search_uploads', { q, cat, tag, sort }, { count: 'exact' })
        .select(ROW).range(from, from + size - 1);
      if (error) throw new Error(friendly(error));
      return { rows: data, total: count ?? data.length };
    },
    async stats() { return ok(await sb.rpc('vault_stats')); },
    async random() { return ok(await sb.rpc('get_random_upload'))?.[0] || null; },
    async upload(id) { return ok(await sb.from('uploads').select(ROW).eq('id', id).maybeSingle()); },
    async uploadsBy(userId) { return ok(await sb.from('uploads').select(ROW).eq('user_id', userId).order('created_at', { ascending: false })); },
    async related(x) { return ok(await sb.from('uploads').select(ROW).eq('category', x.category).eq('hidden', false).neq('id', x.id).order('downloads', { ascending: false }).limit(6)); },
    async versions(id) { return ok(await sb.from('upload_versions').select('*').eq('upload_id', id).order('created_at', { ascending: false })); },
    async comments(id) { return ok(await sb.from('comments').select('*,profiles(username,avatar_url,is_admin,tags)').eq('upload_id', id).order('created_at', { ascending: false }).limit(200)); },
    async myState(id) {
      const u = await uid();
      const reactions = ok(await sb.from('reactions').select('emoji,user_id').eq('upload_id', id));
      const counts = {}, mine = [];
      for (const r of reactions) {
        counts[r.emoji] = (counts[r.emoji] || 0) + 1;
        if (u && r.user_id === u.id) mine.push(r.emoji);
      }
      if (!u) return { counts, mine, fav: false, rating: 0 };
      const [f, r] = await Promise.all([
        sb.from('favorites').select('id').eq('upload_id', id).eq('user_id', u.id).maybeSingle(),
        sb.from('ratings').select('rating').eq('upload_id', id).eq('user_id', u.id).maybeSingle(),
      ]);
      return { counts, mine, fav: !!ok(f), rating: ok(r)?.rating || 0 };
    },
    async rate(id, rating) { const u = await need(); ok(await sb.from('ratings').upsert({ upload_id: id, user_id: u.id, rating }, { onConflict: 'upload_id,user_id' })); },
    async react(id, emoji, on) {
      const u = await need();
      ok(on ? await sb.from('reactions').insert({ upload_id: id, user_id: u.id, emoji })
        : await sb.from('reactions').delete().match({ upload_id: id, user_id: u.id, emoji }));
    },
    async favorite(id, on) {
      const u = await need();
      ok(on ? await sb.from('favorites').insert({ upload_id: id, user_id: u.id })
        : await sb.from('favorites').delete().match({ upload_id: id, user_id: u.id }));
    },
    async comment(id, content) { const u = await need(); ok(await sb.from('comments').insert({ upload_id: id, user_id: u.id, content })); },
    async deleteComment(id) { ok(await sb.from('comments').delete().eq('id', id)); },
    async report(id, reason, details) {
      const u = await need();
      const { error } = await sb.from('reports').insert({ upload_id: id, user_id: u.id, reason, details });
      if (error?.code === '23505') throw new Error('You already reported this upload.');
      if (error) throw new Error(friendly(error));
    },

    fileUrl(path, name) { return sb.storage.from('files').getPublicUrl(path, { download: name || true }).data.publicUrl; },
    async countDownload(id) { await sb.rpc('increment_downloads', { upload_id: id }); },
    async putFile(bucket, file, onProgress) {
      const u = await need();
      const token = (await sb.auth.getSession()).data.session.access_token;
      const clean = file.name.replace(/[^A-Za-z0-9._()\- ]/g, '_').slice(-120);
      const path = `${u.id}/${crypto.randomUUID()}-${clean}`;
      await new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('POST', `${config.supabaseUrl}/storage/v1/object/${bucket}/${encodeURI(path)}`);
        x.setRequestHeader('apikey', config.supabaseKey);
        x.setRequestHeader('authorization', `Bearer ${token}`);
        x.setRequestHeader('content-type', file.type || 'application/octet-stream');
        x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
        x.onload = () => {
          if (x.status < 300) return resolve();
          let m = '';
          try { m = JSON.parse(x.responseText).message; } catch { /* not JSON */ }
          reject(new Error(m || `The file server answered with error ${x.status}.`));
        };
        x.onerror = () => reject(new Error('The upload was interrupted. Check your connection and try again.'));
        x.send(file);
      });
      return { path, url: sb.storage.from(bucket).getPublicUrl(path).data.publicUrl };
    },
    async removeFiles(bucket, paths) { if (paths.length) await sb.storage.from(bucket).remove(paths); },
    async saveUpload(payload, id) {
      const u = await need();
      if (id) { ok(await sb.from('uploads').update(payload).eq('id', id)); return id; }
      return ok(await sb.from('uploads').insert({ ...payload, user_id: u.id }).select('id').single()).id;
    },
    async deleteUpload(x) {
      const old = ok(await sb.from('upload_versions').select('file_path').eq('upload_id', x.id));
      ok(await sb.from('uploads').delete().eq('id', x.id));
      const covers = [...new Set([x.cover_url, ...(x.screenshots || [])])].map(coverPath).filter(Boolean);
      await sb.storage.from('files').remove([x.file_path, ...old.map((o) => o.file_path)]);
      if (covers.length) await sb.storage.from('covers').remove(covers);
    },
    async deleteVersion(v) {
      ok(await sb.from('upload_versions').delete().eq('id', v.id));
      await sb.storage.from('files').remove([v.file_path]);
    },

    async profile(username) { return ok(await sb.from('profiles').select('*').eq('username', username).maybeSingle()); },
    async updateProfile(patch) {
      const u = await need();
      const { error } = await sb.from('profiles').update(patch).eq('id', u.id);
      if (error?.code === '23505') throw new Error('That username is taken.');
      if (error) throw new Error(friendly(error));
    },
    async activity(userId) {
      const [c, col] = await Promise.all([
        sb.from('comments').select('*', { count: 'exact', head: true }).eq('user_id', userId),
        sb.from('collections').select('*', { count: 'exact', head: true }).eq('user_id', userId),
      ]);
      return { comments: c.count || 0, collections: col.count || 0 };
    },
    async favorites() {
      const u = await need();
      return ok(await sb.from('favorites').select(`uploads(${ROW})`).eq('user_id', u.id).order('created_at', { ascending: false })).map((r) => r.uploads).filter(Boolean);
    },
    async collections(userId) {
      let z = sb.from('collections').select('*,profiles(username,avatar_url),collection_items(uploads(id,category,cover_url))').order('created_at', { ascending: false }).limit(100);
      if (userId) z = z.eq('user_id', userId);
      return ok(await z).map((c) => ({ ...c, items: c.collection_items.map((i) => i.uploads).filter(Boolean) }));
    },
    async collection(id) {
      const c = ok(await sb.from('collections').select('*,profiles(username,avatar_url)').eq('id', id).maybeSingle());
      if (!c) return null;
      const rows = ok(await sb.from('collection_items').select(`id,uploads(${ROW})`).eq('collection_id', id).order('created_at', { ascending: false }));
      return { ...c, items: rows.map((r) => r.uploads).filter(Boolean) };
    },
    async createCollection(title, description) { const u = await need(); return ok(await sb.from('collections').insert({ user_id: u.id, title, description }).select('id').single()).id; },
    async deleteCollection(id) { ok(await sb.from('collections').delete().eq('id', id)); },
    async addToCollection(cid, id) {
      const { error } = await sb.from('collection_items').insert({ collection_id: cid, upload_id: id });
      if (error?.code === '23505') return false;
      if (error) throw new Error(friendly(error));
      return true;
    },
    async removeFromCollection(cid, id) { ok(await sb.from('collection_items').delete().match({ collection_id: cid, upload_id: id })); },
    async leaderboard() { return ok(await sb.from('leaderboard').select('*').gt('upload_count', 0).order('total_downloads', { ascending: false }).limit(50)); },

    admin: {
      async reports() { return ok(await sb.from('reports').select('*,profiles(username),uploads(id,title,hidden,flags)').eq('resolved', false).order('created_at', { ascending: false })); },
      async resolve(id) { ok(await sb.from('reports').update({ resolved: true }).eq('id', id)); },
      async setHidden(id, hidden) { ok(await sb.from('uploads').update({ hidden }).eq('id', id)); },
      async uploads() { return ok(await sb.from('uploads').select(ROW).order('created_at', { ascending: false }).limit(100)); },
      async comments() { return ok(await sb.from('comments').select('*,profiles(username),uploads(id,title)').order('created_at', { ascending: false }).limit(100)); },
      async users() { return ok(await sb.from('leaderboard').select('*').order('created_at', { ascending: false }).limit(300)); },
      async setUser(id, patch) { ok(await sb.from('profiles').update(patch).eq('id', id)); },
    },
  };
}

export const coverPath = (url) => decodeURIComponent((url || '').split('/object/public/covers/')[1] || '');
const home = () => location.origin + location.pathname;

function friendly(e) {
  const m = e.message || 'Something went wrong.';
  if (/failed to fetch|networkerror|load failed/i.test(m)) return "Can't reach the Vault right now.";
  if (/row-level security/i.test(m)) return "You don't have permission to do that.";
  if (/invalid login/i.test(m)) return 'Wrong email or password.';
  return m;
}
