// Looks inside a file before it is uploaded: lists what's in it, works out the
// category, and flags things a downloader should know about. Runs in the browser.
const u16 = (d, o) => d.getUint16(o, true), u32 = (d, o) => d.getUint32(o, true);
const text = new TextDecoder();
const PROGRAMS = /\.(exe|dll|bat|cmd|com|scr|msi|vbs|ps1|lnk|jar|pif|reg)$/i;
export const BLOCKED = /\.(exe|bat|cmd|com|scr|msi|vbs|ps1|lnk|jar|pif|reg|html?|js|svg)$/i;
export const FLAG_TEXT = {
  programs: 'Contains Windows programs (.exe, .dll or similar). Garry\'s Mod addons rarely need them.',
  remote: 'Has a script that downloads code from the internet and runs it. This is how most GMod backdoors work.',
  hidden: 'Has a script with its code scrambled so it can\'t be read.',
};
const BY_EXT = { bsp: 'Maps', dupe: 'Dupes', gms: 'Saves', sav: 'Saves', dem: 'Other', lua: 'Scripts', mdl: 'Models', vtf: 'Materials', vmt: 'Materials' };
const BY_TYPE = { map: 'Maps', weapon: 'Weapons', vehicle: 'Vehicles', npc: 'NPCs', tool: 'Tools', model: 'Models', effects: 'Materials', gamemode: 'Addons', servercontent: 'Addons', entity: 'Addons' };

export async function inspect(file) {
  const out = { count: 0, files: [], flags: [], needs: [], tags: [], category: '', title: '', opaque: false };
  const ext = file.name.split('.').pop().toLowerCase();
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const magic = String.fromCharCode(...head);
  let entries = null, read = null;
  if (magic === 'GMAD') ({ entries, read } = await openGma(file, out));
  else if (magic.startsWith('PK')) ({ entries, read } = await openZip(file));
  else if (['7z', 'rar', 'gz', 'tgz', 'tar', 'bz2', 'xz'].includes(ext)) out.opaque = true;
  else entries = [{ name: file.name, size: file.size }];

  out.hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!entries) { out.category = BY_EXT[ext] || ''; out.title ||= pretty(file.name); return out; }

  out.count = entries.length;
  out.files = entries.slice(0, 500).map((e) => [e.name, e.size]);
  const flags = new Set(), needs = new Set();
  if (entries.some((e) => PROGRAMS.test(e.name))) flags.add('programs');

  const luaReader = read || (async () => new Uint8Array(await file.arrayBuffer()));
  let budget = 8 << 20;
  for (const e of entries) {
    const n = e.name.toLowerCase();
    if (/(^|\/)addon\.json$/.test(n) && read) {
      try {
        const j = JSON.parse(text.decode(await read(e)));
        if (j.title) out.title = String(j.title).slice(0, 100);
        out.category = BY_TYPE[String(j.type).toLowerCase()] || out.category;
        if (Array.isArray(j.tags)) out.tags = j.tags.map(String).slice(0, 6);
      } catch { /* a broken addon.json is the author's to fix */ }
    }
    if (n.endsWith('.lua') && e.size < 1 << 20 && budget > 0) {
      budget -= e.size;
      try { scanLua(text.decode(await luaReader(e)), flags, needs); } catch { /* unreadable entry */ }
    }
  }
  out.flags = [...flags];
  out.needs = [...needs];
  out.category ||= guess(entries, ext);
  out.title ||= pretty(file.name);
  return out;
}

export function scanLua(src, flags, needs = new Set()) {
  const code = src.replace(/--\[\[[\s\S]*?\]\]|--[^\n]*/g, '');
  if (/\b(RunString(Ex)?|CompileString)\b/.test(code) && /\bhttp\s*\.\s*(Fetch|Post)\b|\bHTTP\s*\(/.test(code)) flags.add('remote');
  if (/(\\x[0-9a-f]{2}|\\\d{2,3}){24,}/i.test(code) || (/\b(RunString(Ex)?|CompileString)\b/.test(code) && /string\s*\.\s*char\s*\(\s*(\d+\s*,\s*){12,}|Base64Decode/i.test(code))) flags.add('hidden');
  if (/\bWireLib\b|\bWire_CreateOutputs\b/.test(code)) needs.add('Wiremod');
  if (/\bDarkRP\s*\./.test(code)) needs.add('DarkRP');
}

function guess(entries, ext) {
  const names = entries.map((e) => e.name.toLowerCase());
  const has = (re) => names.some((n) => re.test(n));
  if (has(/\.bsp$/)) return 'Maps';
  if (has(/\.dupe$/)) return 'Dupes';
  if (has(/\.gms$/)) return 'Saves';
  if (has(/lua\/weapons\/gmod_tool\/stools\//)) return 'Tools';
  if (has(/lua\/weapons\//)) return 'Weapons';
  if (has(/scripts\/vehicles\//)) return 'Vehicles';
  if (has(/\.lua$/)) return has(/\.mdl$/) ? 'Addons' : 'Scripts';
  if (has(/\.mdl$/)) return 'Models';
  if (has(/\.(vmt|vtf)$/)) return 'Materials';
  return BY_EXT[ext] || 'Other';
}

function pretty(name) {
  return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

async function openZip(file) {
  const tail = Math.min(file.size, 66000);
  const end = new DataView(await file.slice(file.size - tail).arrayBuffer());
  let p = end.byteLength - 22;
  while (p >= 0 && u32(end, p) !== 0x06054b50) p--;
  if (p < 0) throw new Error("This zip is damaged and can't be opened.");
  const count = u16(end, p + 10), size = u32(end, p + 12), off = u32(end, p + 16);
  const buf = await file.slice(off, off + size).arrayBuffer(), d = new DataView(buf);
  const entries = [];
  for (let o = 0, i = 0; i < count && o + 46 <= d.byteLength && u32(d, o) === 0x02014b50; i++) {
    const nl = u16(d, o + 28), xl = u16(d, o + 30), cl = u16(d, o + 32);
    const name = text.decode(new Uint8Array(buf, o + 46, nl)).replace(/\\/g, '/');
    if (!name.endsWith('/')) entries.push({ name, size: u32(d, o + 24), packed: u32(d, o + 20), method: u16(d, o + 10), at: u32(d, o + 42) });
    o += 46 + nl + xl + cl;
  }
  const read = async (e) => {
    const h = new DataView(await file.slice(e.at, e.at + 30).arrayBuffer());
    const start = e.at + 30 + u16(h, 26) + u16(h, 28);
    const raw = file.slice(start, start + e.packed);
    if (e.method === 0) return new Uint8Array(await raw.arrayBuffer());
    if (e.method !== 8) throw new Error('Unsupported compression');
    return new Uint8Array(await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  };
  return { entries, read };
}

async function openGma(file, out) {
  const buf = await file.arrayBuffer(), d = new DataView(buf), b = new Uint8Array(buf);
  let o = 4;
  const str = () => { const s = o; while (o < b.length && b[o]) o++; return text.decode(b.subarray(s, o++)); };
  const version = b[o++];
  o += 16;
  if (version > 1) while (str() !== '') { /* required content list, always empty in practice */ }
  out.title = str().slice(0, 100);
  const desc = str();
  str(); o += 4;
  try {
    const j = JSON.parse(desc);
    out.category = BY_TYPE[String(j.type).toLowerCase()] || '';
    out.tags = (j.tags || []).map(String).slice(0, 6);
  } catch { /* plain text description */ }
  const entries = [];
  while (o + 4 <= b.length && u32(d, o) !== 0) {
    o += 4;
    const name = str(), size = Number(d.getBigInt64(o, true));
    o += 12;
    entries.push({ name, size });
  }
  o += 4;
  for (const e of entries) { e.at = o; o += e.size; }
  return { entries, read: async (e) => b.subarray(e.at, e.at + e.size) };
}
