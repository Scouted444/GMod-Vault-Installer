// Sample data for previews. Same interface as api.js, kept in memory only.
const day = 864e5, now = Date.now(), at = (d) => new Date(now - d * day).toISOString();
const PEOPLE = [['bolt_eater', true, []], ['Marrow', false, ['Mapper']], ['tinfoil_dave', false, []], ['kestrel', false, ['Wiremod wizard']], ['PlankMan', false, []], ['sofa_king', false, []]]
  .map(([username, is_admin, tags], i) => ({ id: `u${i}`, username, is_admin, tags, bio: ['Runs the Vault.', 'Big empty maps, mostly at night.', '', 'If it moves I put a chip in it.', '', ''][i], avatar_url: null, rank_override: null, is_banned: false, created_at: at(400 - i * 40) }));

const scene = (name) => `sample/${name}.jpg`;
const addon = (n, more = []) => ({ files: [['addon.json', 212], [`lua/autorun/${n}.lua`, 4120], [`lua/autorun/client/cl_${n}.lua`, 2890], [`materials/${n}/icon.png`, 18204], ...more] });
const U = [
  [1, 'rp_saltmarsh', 'Maps', 1, 4120, 4.7, 61, 'city', 'roleplay, city, night', 'A small coastal city for roleplay servers.\n\n**What\'s in it**\n- 34 buyable buildings\n- Working drawbridge and tram\n- Sewer that connects the whole map\n\nBest with 20 to 40 players.', { files: [['maps/rp_saltmarsh.bsp', 38200400], ['maps/rp_saltmarsh.nav', 812044], ['maps/thumb/rp_saltmarsh.png', 48200], ['materials/saltmarsh/brick_wet.vtf', 1398200], ['materials/saltmarsh/brick_wet.vmt', 210]] }, ['Counter-Strike: Source'], [], 3],
  [2, 'Wire Forklift', 'Dupes', 3, 1890, 4.4, 27, 'forklift', 'wiremod, vehicle, working', 'Drives, lifts and tilts. Get in the seat and use the numpad for the forks.', { files: [['wire_forklift.dupe', 92110], ['wire_forklift.jpg', 20411]] }, ['Wiremod'], [], 1],
  [3, 'Bathtub Kart', 'Vehicles', 2, 2604, 4.1, 33, 'tub', 'kart, seats', 'A bathtub with an engine. Seats one, floods at speed.', addon('bathtub_kart', [['models/bathtub_kart/body.mdl', 90211], ['models/bathtub_kart/body.vvd', 802100], ['scripts/vehicles/bathtub_kart.txt', 3120]]), [], [], 9],
  [4, 'Pipe Dream (co-op save)', 'Saves', 4, 310, 0, 0, 'pipes', 'puzzle, co-op', 'Four rooms of pipes and bad decisions.', { files: [['pipe_dream.gms', 402110]] }, [], [], 0.2],
  [5, 'gm_longfield', 'Maps', 1, 5380, 4.8, 92, 'farm', 'building, flying, big', 'Flat enough for planes, bumpy enough for cars. One farmhouse.', { files: [['maps/gm_longfield.bsp', 21900112], ['maps/gm_longfield.nav', 500120]] }, [], [], 140],
  [6, 'Better Weld Tool', 'Tools', 3, 960, 4.6, 19, 'weld', 'stool, building', 'Weld a whole contraption in one click. Hold **Shift** to pick a base prop first.', addon('better_weld', [['lua/weapons/gmod_tool/stools/better_weld.lua', 8110]]), [], [], 22],
  [7, 'Cafeteria NPC pack', 'NPCs', 5, 744, 3.9, 11, null, 'npc, friendly', 'Lunch staff. They do not like you.', addon('cafeteria', [['models/cafeteria/cook.mdl', 120400]]), [], [], 31],
  [8, 'Abandoned Pool', 'Maps', 1, 1502, 4.5, 24, 'pool', 'horror, small', 'Indoor horror map with one way out.', { files: [['maps/gm_oldpool.bsp', 14200119]] }, ['Half-Life 2: Episode Two'], [], 17],
  [9, 'Server Greeter', 'Scripts', 2, 402, 2.2, 9, null, 'server, chat', 'Welcomes players and loads its messages from my website.', { files: [['lua/autorun/server/greeter.lua', 3110]] }, [], ['remote'], 12],
  [10, 'Plank Launcher', 'Weapons', 4, 3310, 4.9, 71, 'planks', 'fun, physics', 'Fires planks. Right click fires a lot of planks.', addon('plank_launcher', [['lua/weapons/weapon_plank.lua', 6120], ['sound/plank/fire.wav', 88100]]), [], [], 60],
  [11, 'Wet Floor materials', 'Materials', 5, 288, 4.0, 5, 'tiles', 'textures, tile', '24 tile floors, dry and wet.', { files: Array.from({ length: 24 }, (_, i) => [`materials/wetfloor/tile_${String(i + 1).padStart(2, '0')}.vtf`, 700000]) }, [], [], 44],
  [12, 'Office Chair Racing', 'Addons', 0, 2077, 4.6, 40, 'chairs', 'minigame, multiplayer', 'A lap-based minigame with chairs.', addon('chair_racing', [['lua/entities/chair_racer/init.lua', 9120]]), [], [], 5],
].map(([id, title, category, who, downloads, rating_avg, rating_count, sc, tags, description, contents, needs, flags, d]) => {
  contents.count = contents.files.length;
  const cover_url = sc ? scene(sc) : null;
  return { id, title, category, user_id: `u${who}`, downloads, rating_avg, rating_count, cover_url, screenshots: cover_url ? [cover_url, ...(id === 1 ? [scene('bridge'), scene('pipes')] : [])] : [], tags: tags.split(', '), description, contents, needs, flags, hidden: false, version: id === 1 ? '2.1' : '1.0', changelog: id === 1 ? 'Fixed the tram getting stuck at the market.' : '', file_name: `${title.toLowerCase().replace(/[^a-z0-9_]+/g, '_')}.zip`, file_path: 'x', file_size: contents.files.reduce((a, f) => a + f[1], 0) * 0.7, created_at: at(d + (id === 1 ? 90 : 0)), updated_at: at(d) };
});

export function createDemo() {
  let user = null, next = 100;
  const wait = (v) => new Promise((r) => { setTimeout(() => r(v), 120); });
  const row = (x) => x && { ...x, profiles: PEOPLE.find((p) => p.id === x.user_id) };
  const vis = () => U.filter((u) => !u.hidden || user?.is_admin);
  const C = [[1, 5, 'Bridge works great, tram ate my friend.', 1], [1, 3, 'Any chance of a daytime version?', 2], [10, 0, 'Banned on my server. 10/10.', 20], [2, 4, 'Forks go up. They do not come down.', 0.5]].map(([upload_id, u, content, d], i) => ({ id: i, upload_id, user_id: `u${u}`, content, created_at: at(d) }));
  const V = [{ id: 1, upload_id: 1, version: '2.0', changelog: 'Added the sewer and the market district.', file_name: 'rp_saltmarsh_2.zip', file_path: 'x', file_size: 25100200, created_at: at(40) }, { id: 2, upload_id: 1, version: '1.0', changelog: 'First release.', file_name: 'rp_saltmarsh.zip', file_path: 'x', file_size: 19100200, created_at: at(93) }];
  const L = [{ id: 1, user_id: 'u2', title: 'Everything for a night server', description: 'What we run on Fridays.', ids: [1, 8, 12] }, { id: 2, user_id: 'u4', title: 'Bad vehicles', description: '', ids: [3, 2] }];
  const R = [{ id: 1, upload_id: 9, user_id: 'u3', reason: 'malware', details: 'It runs whatever the website sends.', resolved: false, created_at: at(3) }];
  const favs = new Set(), mineR = {}, mineS = {};
  const coll = (c) => ({ ...c, profiles: PEOPLE.find((p) => p.id === c.user_id), items: c.ids.map((i) => row(U.find((u) => u.id === i))).filter(Boolean) });
  const board = () => PEOPLE.map((p) => { const m = U.filter((u) => u.user_id === p.id); return { ...p, upload_count: m.length, total_downloads: m.reduce((a, u) => a + u.downloads, 0) }; });
  const find = (id) => U.find((u) => u.id == id);
  return {
    demo: true, onAuth() {}, isRecovery: () => false,
    me: () => wait(user && { ...user, email: 'you@example.com' }),
    async signUp(e, p, username) { user = { ...PEOPLE[0], id: 'me', username, bio: '', tags: [], created_at: at(0) }; PEOPLE.push(user); return {}; },
    async signIn() { [user] = PEOPLE; }, async signOut() { user = null; }, sendReset: () => wait(), setPassword: () => wait(),
    search({ q = '', cat = '', tag = '', sort = 'new', from = 0, size = 30 }) {
      const w = q.toLowerCase().split(/\s+/).filter(Boolean);
      const r = vis().filter((u) => (!cat || u.category === cat) && (!tag || u.tags.includes(tag)) && w.every((t) => `${u.title} ${u.description} ${u.tags}`.toLowerCase().includes(t)));
      const by = { new: (u) => +new Date(u.created_at), updated: (u) => +new Date(u.updated_at), popular: (u) => u.downloads, rating: (u) => u.rating_avg }[sort];
      return wait({ rows: r.sort((a, b) => by(b) - by(a)).slice(from, from + size).map(row), total: r.length });
    },
    stats: () => wait({ uploads: U.length, members: PEOPLE.length, downloads: 0, categories: U.reduce((a, u) => ({ ...a, [u.category]: (a[u.category] || 0) + 1 }), {}) }),
    random: () => wait(row(U[Math.floor(Math.random() * U.length)])),
    upload: (id) => wait(row(find(id))), uploadsBy: (id) => wait(U.filter((u) => u.user_id === id).map(row)),
    related: (x) => wait(U.filter((u) => u.category === x.category && u.id !== x.id).map(row)),
    versions: (id) => wait(V.filter((v) => v.upload_id == id)), comments: (id) => wait(C.filter((c) => c.upload_id == id).map(row).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))),
    myState: (id) => { const base = { '🔥': id * 3 % 11, '😂': id * 5 % 7, '👍': id * 7 % 13 }, m = [...(mineR[id] || [])]; m.forEach((e) => { base[e] = (base[e] || 0) + 1; }); return wait({ counts: base, mine: m, fav: favs.has(+id), rating: mineS[id] || 0 }); },
    async rate(id, n) { const x = find(id); if (!mineS[id]) { x.rating_avg = (x.rating_avg * x.rating_count + n) / ++x.rating_count; } mineS[id] = n; },
    async react(id, e, on) { (mineR[id] ||= new Set())[on ? 'add' : 'delete'](e); }, async favorite(id, on) { favs[on ? 'add' : 'delete'](+id); },
    async comment(id, content) { C.push({ id: ++next, upload_id: +id, user_id: user.id, content, created_at: new Date().toISOString() }); }, async deleteComment(id) { C.splice(C.findIndex((c) => c.id == id), 1); },
    async report(id, reason, details) { R.push({ id: ++next, upload_id: +id, user_id: user.id, reason, details, created_at: new Date().toISOString() }); },
    fileUrl: () => '#/', countDownload: () => wait(),
    async putFile(b, f, on) { for (let p = 0; p <= 1; p += 0.2) { on?.(p); await wait(); } return { path: 'x', url: URL.createObjectURL(f) }; }, async removeFiles() {},
    async saveUpload(p, id) { if (id) { Object.assign(find(id), p); return id; } U.push({ ...p, id: ++next, user_id: user.id, downloads: 0, rating_avg: 0, rating_count: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }); return next; },
    async deleteUpload(x) { U.splice(U.findIndex((u) => u.id === x.id), 1); }, async deleteVersion(v) { V.splice(V.indexOf(v), 1); },
    profile: (n) => wait(PEOPLE.find((p) => p.username === n)), async updateProfile(p) { Object.assign(user, p); },
    activity: (id) => wait({ comments: C.filter((c) => c.user_id === id).length, collections: L.filter((c) => c.user_id === id).length }),
    favorites: () => wait([...favs].map(find).filter(Boolean).map(row)), collections: (id) => wait(L.filter((c) => !id || c.user_id === id).map(coll)), collection: (id) => wait(L.filter((c) => c.id == id).map(coll)[0]),
    async createCollection(title, description) { L.unshift({ id: ++next, user_id: user.id, title, description, ids: [] }); return next; }, async deleteCollection(id) { L.splice(L.findIndex((c) => c.id == id), 1); },
    async addToCollection(c, id) { const l = L.find((x) => x.id == c); if (l.ids.includes(+id)) return false; l.ids.push(+id); return true; }, async removeFromCollection(c, id) { const l = L.find((x) => x.id == c); l.ids = l.ids.filter((i) => i != id); },
    leaderboard: () => wait(board().filter((p) => p.upload_count).sort((a, b) => b.total_downloads - a.total_downloads)),
    admin: {
      reports: () => wait(R.filter((r) => !r.resolved).map((r) => ({ ...row(r), uploads: find(r.upload_id) }))), async resolve(id) { R.find((r) => r.id == id).resolved = true; }, async setHidden(id, h) { find(id).hidden = h; },
      uploads: () => wait(U.map(row)), comments: () => wait(C.map((c) => ({ ...row(c), uploads: find(c.upload_id) }))), users: () => wait(board()), async setUser(id, p) { Object.assign(PEOPLE.find((x) => x.id === id), p); },
    },
  };
}
