"""Everything the app does apart from drawing the window."""
import hashlib
import json
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
import time
import urllib.request
import uuid
import zipfile
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath

SITE = "https://gmodvault.pages.dev"
RELEASES = "https://api.github.com/repos/Scouted444/GMod-Vault-Installer/releases/latest"
MAX_DOWNLOAD = 50 * 1024 * 1024
MAX_UNPACKED = 4 * 1024 ** 3
ARCHIVES = {".zip", ".7z", ".rar", ".tar", ".tgz", ".gz", ".bz2", ".xz"}
CONTENT = {"lua", "materials", "models", "sound", "particles", "resource", "gamemodes", "scripts", "shaders"}
PACK = CONTENT | {"addons", "maps", "data", "dupes", "saves", "save", "demos"}
PROGRAMS = {".exe", ".dll", ".bat", ".cmd", ".com", ".scr", ".msi", ".vbs", ".ps1", ".lnk", ".jar", ".pif", ".reg"}
LOOSE = {".gma": ("Addon", "addons"), ".bsp": ("Map", "maps"), ".dupe": ("Dupe", "dupes"), ".gms": ("Save", "saves"), ".sav": ("Save", "save"), ".dem": ("Demo", "demos")}
JUNK = {"__macosx", ".git", ".github", ".svn", "thumbs.db", ".ds_store", "desktop.ini"}
FLAG_TEXT = {
    "remote": "A script in here downloads code from the internet and runs it. Most GMod backdoors work this way.",
    "hidden": "A script in here has its code scrambled so it can't be read.",
}


class VaultError(Exception):
    """A problem worth showing to the person as it is."""


def state_dir():
    d = Path(os.environ.get("GMODVAULT_STATE") or Path(os.environ.get("APPDATA") or Path.home() / ".config") / "GModVault")
    d.mkdir(parents=True, exist_ok=True)
    return d


# ---------------------------------------------------------------- finding GMod
def _registry_steam():
    try:
        import winreg
    except ImportError:
        return []
    found = []
    for root, key, name in ((winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"), (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath")):
        try:
            with winreg.OpenKey(root, key) as k:
                found.append(Path(winreg.QueryValueEx(k, name)[0]))
        except OSError:
            pass
    return found


def steam_libraries(roots=None):
    if roots is None:
        roots = _registry_steam()
        roots += [Path(os.environ[v]) / "Steam" for v in ("PROGRAMFILES(X86)", "PROGRAMFILES") if os.environ.get(v)]
        for d in "CDEFGHIJ":
            roots += [Path(f"{d}:/Steam"), Path(f"{d}:/SteamLibrary"), Path(f"{d}:/Games/Steam")]
        roots += [Path.home() / ".local/share/Steam", Path.home() / ".steam/steam"]
    out = {}
    for r in roots:
        try:
            if not r.is_dir():
                continue
            out.setdefault(str(r).lower(), r)
            vdf = r / "steamapps" / "libraryfolders.vdf"
            if vdf.is_file():
                for p in re.findall(r'"path"\s+"([^"]+)"', vdf.read_text("utf-8", "ignore")):
                    lib = Path(p.replace("\\\\", "\\"))
                    if lib.is_dir():
                        out.setdefault(str(lib).lower(), lib)
        except OSError:
            continue
    return list(out.values())


def find_gmod(roots=None):
    for lib in steam_libraries(roots):
        g = lib / "steamapps" / "common" / "GarrysMod" / "garrysmod"
        try:
            if g.is_dir():
                return g
        except OSError:
            continue
    return None


def as_gmod_folder(path):
    """Accepts the garrysmod folder or the GarrysMod folder above it."""
    path = Path(path)
    for p in (path / "garrysmod", path):
        if p.name.lower() == "garrysmod" and (p / "addons").is_dir() and ((p / "gameinfo.txt").is_file() or (p / "lua").is_dir()):
            return p
    return None


# ---------------------------------------------------------------- unpacking
def _inside(base, name):
    name = name.replace("\\", "/")
    p = PurePosixPath(name)
    if p.is_absolute() or ".." in p.parts or re.match(r"^[A-Za-z]:", name):
        raise VaultError(f"This archive tries to write outside its own folder ({name}), so it was not opened.")
    return base / p


def _tool():
    """7-Zip if it's there, otherwise the tar that comes with Windows 10 and 11."""
    for v in ("PROGRAMFILES", "PROGRAMFILES(X86)"):
        p = Path(os.environ.get(v) or "?") / "7-Zip" / "7z.exe"
        if p.is_file():
            return "7z", str(p)
    for n in ("7z", "7zz"):
        if shutil.which(n):
            return "7z", shutil.which(n)
    tar = Path(os.environ.get("SystemRoot") or "?") / "System32" / "tar.exe"
    return ("tar", str(tar)) if tar.is_file() else (None, None)


def unpack(archive, dest):
    archive, dest = Path(archive), Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    if zipfile.is_zipfile(archive):
        with zipfile.ZipFile(archive) as z:
            infos = [i for i in z.infolist() if not i.is_dir()]
            if sum(i.file_size for i in infos) > MAX_UNPACKED:
                raise VaultError("This archive unpacks to more than 4 GB, so it was not opened.")
            for i in infos:
                if i.flag_bits & 1:
                    raise VaultError("This zip has a password. Unpack it yourself and add the folder instead.")
                out = _inside(dest, i.filename)
                out.parent.mkdir(parents=True, exist_ok=True)
                with z.open(i) as a, open(out, "wb") as b:
                    shutil.copyfileobj(a, b, 1 << 20)
        return
    if tarfile.is_tarfile(archive):
        with tarfile.open(archive) as t:
            members = [m for m in t.getmembers() if m.isfile()]
            if sum(m.size for m in members) > MAX_UNPACKED:
                raise VaultError("This archive unpacks to more than 4 GB, so it was not opened.")
            for m in members:
                out = _inside(dest, m.name)
                out.parent.mkdir(parents=True, exist_ok=True)
                with t.extractfile(m) as a, open(out, "wb") as b:
                    shutil.copyfileobj(a, b, 1 << 20)
        return
    kind, exe = _tool()
    if not exe:
        raise VaultError("Opening this kind of archive needs 7-Zip. Install it from 7-zip.org and try again.")
    cmd = [exe, "x", str(archive), f"-o{dest}", "-y", "-p"] if kind == "7z" else [exe, "-xf", str(archive), "-C", str(dest)]
    r = subprocess.run(cmd, capture_output=True, text=True, errors="replace", creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode:
        raise VaultError("This archive couldn't be opened. It may be damaged or have a password." + ("" if kind == "7z" else " Installing 7-Zip may help."))
    base = dest.resolve()
    for p in dest.rglob("*"):
        if p.is_symlink() or base not in p.resolve().parents:
            raise VaultError("This archive has links that point outside its own folder, so it was not opened.")


def gma_title(path):
    """Title and file list of a .gma, without unpacking it."""
    data = Path(path).read_bytes()
    if data[:4] != b"GMAD":
        raise VaultError(f"{Path(path).name} isn't a working .gma file.")
    pos = 21

    def text():
        nonlocal pos
        end = data.index(b"\0", pos)
        s = data[pos:end].decode("utf-8", "replace")
        pos = end + 1
        return s
    if data[4] > 1:
        while text():
            pass
    title = text()
    text(), text()
    pos += 4
    files = []
    while int.from_bytes(data[pos:pos + 4], "little"):
        pos += 4
        name = text()
        size = int.from_bytes(data[pos:pos + 8], "little")
        pos += 12
        files.append((name, size))
    pos += 4
    flags = set()
    for name, size in files:
        if name.endswith(".lua"):
            flags |= scan_lua(data[pos:pos + size].decode("utf-8", "replace"))
        pos += size
    return title, files, flags


# ---------------------------------------------------------------- planning
@dataclass
class Plan:
    name: str
    kinds: list = field(default_factory=list)
    items: list = field(default_factory=list)      # (source file, path inside garrysmod)
    warnings: list = field(default_factory=list)
    skipped: list = field(default_factory=list)
    temp: str = ""
    vault_id: int = 0

    @property
    def size(self):
        return sum(s.stat().st_size for s, _ in self.items)

    @property
    def places(self):
        out = {}
        for _, rel in self.items:
            p = PurePosixPath(rel).parts
            k = "/".join(p[:2]) if p[0] == "addons" and len(p) > 2 else p[0]
            out[k] = out.get(k, 0) + 1
        return out

    def close(self):
        if self.temp:
            shutil.rmtree(self.temp, ignore_errors=True)
            self.temp = ""


def slug(name):
    return re.sub(r"[^a-z0-9_]+", "_", name.lower()).strip("_")[:60] or "addon"


def scan_lua(src):
    code = re.sub(r"--\[\[.*?\]\]|--[^\n]*", "", src, flags=re.S)
    out = set()
    runs = re.search(r"\b(RunString(Ex)?|CompileString)\b", code)
    if runs and re.search(r"\bhttp\s*\.\s*(Fetch|Post)\b|\bHTTP\s*\(", code):
        out.add("remote")
    if re.search(r"(\\x[0-9a-fA-F]{2}|\\\d{2,3}){24,}", code) or (runs and re.search(r"string\s*\.\s*char\s*\(\s*(\d+\s*,\s*){12,}|Base64Decode", code, re.I)):
        out.add("hidden")
    return out


def _children(d):
    return sorted((c for c in d.iterdir() if c.name.lower() not in JUNK), key=lambda c: c.name.lower())


def _files(d):
    return [p for p in sorted(d.rglob("*")) if p.is_file() and not p.is_symlink() and not {x.lower() for x in p.relative_to(d).parts} & JUNK]


def make_plan(source, name=None):
    """Works out where every file in an archive, folder or single file belongs."""
    source = Path(source)
    if not source.exists():
        raise VaultError(f"{source.name} isn't there any more.")
    plan = Plan(name or (source.name if source.is_dir() else source.stem))
    try:
        if source.is_dir():
            root = source
        elif source.suffix.lower() in ARCHIVES:
            plan.temp = tempfile.mkdtemp(prefix="gmodvault_")
            root = Path(plan.temp) / "0"
            unpack(source, root)
            inner = _files(root)
            if len(inner) == 1 and inner[0].suffix.lower() in ARCHIVES:
                root = Path(plan.temp) / "1"
                unpack(inner[0], root)
        else:
            root = None
        if root is None:
            _loose([source], plan)
        else:
            _walk(root, plan, plan.name)
        _check(plan)
        if not plan.items:
            raise VaultError(f"Nothing in {source.name} looks like it belongs in Garry's Mod.")
        return plan
    except Exception:
        plan.close()
        raise


def _add(plan, kind, src, rel):
    if src.suffix.lower() in PROGRAMS:
        plan.skipped.append(src.name)
        return
    if kind not in plan.kinds:
        plan.kinds.append(kind)
    plan.items.append((src, rel))


def _walk(d, plan, name):
    kids = _children(d)
    dirs = {c.name.lower(): c for c in kids if c.is_dir()}
    files = [c for c in kids if c.is_file()]

    # A folder laid out like garrysmod itself.
    if "garrysmod" in dirs:
        return _walk(dirs["garrysmod"], plan, name)
    if "addons" in dirs:
        for n, sub in dirs.items():
            if n == "addons":
                for a in _children(sub):
                    if a.is_dir():
                        for f in _files(a):
                            _add(plan, "Addon", f, f"addons/{slug(a.name)}/{f.relative_to(a).as_posix()}")
                    elif a.suffix.lower() == ".gma":
                        _add(plan, "Addon", a, f"addons/{a.name}")
            elif n in PACK:
                for f in _files(sub):
                    _add(plan, "Game files", f, f"{n}/{f.relative_to(sub).as_posix()}")
            else:
                plan.skipped.append(sub.name + "/")
        return

    # An addon: keep its folders exactly as they are.
    if set(dirs) & CONTENT or any(f.name.lower() == "addon.json" for f in files):
        target = slug(name)
        used = {PurePosixPath(r).parts[1] for _, r in plan.items if r.startswith("addons/") and r.count("/") > 1}
        n = 2
        while target in used:
            target, n = f"{slug(name)}_{n}", n + 1
        for f in _files(d):
            if f.suffix.lower() in LOOSE and f.suffix.lower() not in (".bsp",) and len(f.relative_to(d).parts) == 1:
                _loose([f], plan)
            else:
                _add(plan, "Addon", f, f"addons/{target}/{f.relative_to(d).as_posix()}")
        return

    _loose(files, plan)
    for n, sub in dirs.items():
        if n == "maps":
            for f in _files(sub):
                _add(plan, "Map", f, f"maps/{f.relative_to(sub).as_posix()}")
        elif n in ("dupes", "saves", "save", "demos"):
            for f in _files(sub):
                _add(plan, {"dupes": "Dupe", "demos": "Demo"}.get(n, "Save"), f, f"{n}/{f.relative_to(sub).as_posix()}")
        else:
            _walk(sub, plan, sub.name if len(dirs) > 1 or name == plan.name else name)


def _loose(files, plan):
    stems = {}
    for f in files:
        if f.suffix.lower() in LOOSE:
            stems[f.stem.lower()] = LOOSE[f.suffix.lower()][1]
    for f in files:
        ext, stem = f.suffix.lower(), f.stem.lower()
        if ext in LOOSE:
            kind, folder = LOOSE[ext]
            _add(plan, kind, f, f"{folder}/{f.name}")
        elif ext == ".nav":
            _add(plan, "Map", f, f"maps/{f.name}")
        elif ext == ".ain":
            _add(plan, "Map", f, f"maps/graphs/{f.name}")
        elif ext in (".jpg", ".png") and stems.get(stem) in ("dupes", "saves"):
            _add(plan, plan.kinds[-1] if plan.kinds else "Dupe", f, f"{stems[stem]}/{f.name}")
        elif ext == ".png" and stems.get(stem) == "maps":
            _add(plan, "Map", f, f"maps/thumb/{f.name}")
        elif ext == ".lua":
            _add(plan, "Script", f, f"addons/{slug(plan.name)}/lua/autorun/{f.name.lower()}")
        elif ext in PROGRAMS:
            plan.skipped.append(f.name)


def _check(plan):
    flags = set()
    for src, _ in plan.items:
        ext = src.suffix.lower()
        if ext == ".lua" and src.stat().st_size < 2 << 20:
            flags |= scan_lua(src.read_text("utf-8", "replace"))
        elif ext == ".gma":
            flags |= gma_title(src)[2]
        elif ext == ".bsp":
            with open(src, "rb") as f:
                if f.read(4) != b"VBSP":
                    plan.warnings.append(f"{src.name} doesn't look like a working map.")
    plan.warnings += [FLAG_TEXT[f] for f in sorted(flags)]
    if plan.skipped:
        plan.warnings.append(f"Left out {', '.join(plan.skipped[:4])}{' and more' if len(plan.skipped) > 4 else ''}. Programs and unknown folders are never copied.")


# ---------------------------------------------------------------- installing
class Library:
    """What has been installed, so it can be taken out again."""

    def __init__(self, folder=None):
        self.dir = Path(folder or state_dir())
        self.dir.mkdir(parents=True, exist_ok=True)
        self.file = self.dir / "installed.json"
        try:
            self.records = json.loads(self.file.read_text("utf-8"))
        except (OSError, ValueError):
            self.records = []

    def save(self):
        tmp = self.file.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.records, indent=1), "utf-8")
        os.replace(tmp, self.file)

    def conflicts(self, plan, gmod):
        """Files already in the game that this would replace, apart from its own older version."""
        own = {f for r in self.records if plan.vault_id and r["vault_id"] == plan.vault_id and not r.get("off") for f in r["files"]}
        return [rel for _, rel in plan.items if rel not in own and (Path(gmod) / rel).exists()]

    def get(self, rid):
        return next(r for r in self.records if r["id"] == rid)

    def install(self, plan, gmod, progress=lambda done, total: None):
        rid = uuid.uuid4().hex[:12]
        saved = self._put(plan.items, Path(gmod), rid, progress)
        rec = {"id": rid, "name": plan.name, "kinds": plan.kinds, "files": [r for _, r in plan.items], "saved": saved, "gmod": str(gmod), "size": plan.size, "time": time.time(), "vault_id": plan.vault_id, "off": False}
        older = [r for r in self.records if plan.vault_id and r["vault_id"] == plan.vault_id]
        self.records.insert(0, rec)
        self.save()
        for r in older:             # the new version is in, so the old one can go
            self.uninstall(r["id"])
        return rec

    def _put(self, items, gmod, rid, progress=lambda done, total: None):
        """Copies files into the game, keeping whatever they replace. All or nothing."""
        backup = self.dir / "backups" / rid
        done, saved = [], []
        need = sum(s.stat().st_size for s, _ in items)
        if shutil.disk_usage(gmod).free < need + (50 << 20):
            raise VaultError(f"Not enough free space. This needs {need // (1 << 20) + 1} MB.")
        rel = ""
        try:
            for i, (src, rel) in enumerate(items):
                dst = _inside(gmod, rel)
                dst.parent.mkdir(parents=True, exist_ok=True)
                if dst.exists() and rel not in done:
                    keep = backup / rel
                    keep.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(dst, keep)
                    saved.append(rel)
                done.append(rel)
                shutil.copyfile(src, dst)
                progress(i + 1, len(items))
        except (OSError, VaultError) as e:
            self._revert(gmod, done, set(saved), backup)
            if isinstance(e, PermissionError):
                raise VaultError(f"Windows wouldn't allow changing {rel}. Close Garry's Mod and try again.") from e
            raise VaultError(f"The install stopped and was undone: {e}") from e
        return saved

    def _take_out(self, rec, stash=None):
        """Removes a record's files from the game, putting back what they replaced."""
        gmod, rid = Path(rec["gmod"]), rec["id"]
        mine, saved = list(dict.fromkeys(rec["files"])), set(rec["saved"])
        newer = [r for r in reversed(self.records[:self.records.index(rec)]) if r["gmod"] == rec["gmod"] and not r.get("off")]
        try:
            if stash:
                for rel in mine:
                    # If something newer replaced this file, our copy is in that one's backup.
                    over = next((n for n in newer if rel in n["files"]), None)
                    src = self.dir / "backups" / over["id"] / rel if over else gmod / rel
                    if src.is_file():
                        (stash / rel).parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(src, stash / rel)
            # A newer install may have replaced some of these files. Those stay, and the
            # newer install inherits the original so removing it later still restores it.
            for n in newer:
                for rel in set(n["files"]) & set(mine):
                    mine.remove(rel)
                    theirs, ours = self.dir / "backups" / n["id"] / rel, self.dir / "backups" / rid / rel
                    if rel in saved:
                        theirs.parent.mkdir(parents=True, exist_ok=True)
                        os.replace(ours, theirs)
                    else:
                        theirs.unlink(missing_ok=True)
                        if rel in n["saved"]:
                            n["saved"].remove(rel)
            self._revert(gmod, mine, saved & set(mine), self.dir / "backups" / rid)
        except PermissionError as e:
            raise VaultError("Windows wouldn't allow removing some files. Close Garry's Mod and try again.") from e

    def uninstall(self, rid):
        rec = self.get(rid)
        if rec.get("off"):
            shutil.rmtree(self.dir / "off" / rid, ignore_errors=True)
        else:
            self._take_out(rec)
        self.records.remove(rec)
        self.save()

    def switch(self, rid, on):
        """Turns something off without losing it, or back on."""
        rec, stash = self.get(rid), self.dir / "off" / rid
        if on == (not rec.get("off")):
            return
        if on:
            items = [(stash / rel, rel) for rel in dict.fromkeys(rec["files"]) if (stash / rel).is_file()]
            if not items:
                raise VaultError("The stored files are gone. Remove this and install it again.")
            rec["saved"] = self._put(items, Path(rec["gmod"]), rid)
            rec["off"] = False
            self.records.remove(rec)
            self.records.insert(0, rec)     # it now sits on top of everything installed before
        else:
            shutil.rmtree(stash, ignore_errors=True)
            self._take_out(rec, stash)
            rec["saved"], rec["off"] = [], True
        self.save()
        if on:
            shutil.rmtree(stash, ignore_errors=True)

    @staticmethod
    def _revert(gmod, files, saved, backup):
        parents = set()
        for rel in files:
            dst = gmod / rel
            if rel in saved:
                shutil.copy2(backup / rel, dst)
            else:
                dst.unlink(missing_ok=True)
                p = dst.parent
                while gmod in p.parents and p.parent != gmod:
                    parents.add(p)
                    p = p.parent
        for p in sorted(parents, key=lambda p: -len(p.parts)):
            try:
                p.rmdir()       # only succeeds when empty
            except OSError:
                pass
        shutil.rmtree(backup, ignore_errors=True)


# ---------------------------------------------------------------- the website
def parse_link(text):
    m = re.fullmatch(r"gmodvault://install/(\d{1,18})/?", (text or "").strip().strip('"'), re.I)
    return int(m.group(1)) if m else None


def _get(url, headers=None):
    if not url.startswith("https://"):
        raise VaultError("The Vault sent an address that isn't secure, so it was not opened.")
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "GModVault", **(headers or {})}), timeout=30)


def fetch_upload(vault_id, progress=lambda done, total: None):
    """Downloads an upload by number. The link never carries an address, only the number."""
    try:
        with _get(f"{SITE}/vault.json") as r:
            cfg = json.load(r)
        if not cfg.get("supabaseUrl"):
            raise VaultError("The Vault has no database connected right now.")
        with _get(f"{cfg['supabaseUrl']}/rest/v1/uploads?id=eq.{int(vault_id)}&select=title,file_name,file_path,file_size,file_hash", {"apikey": cfg["supabaseKey"]}) as r:
            rows = json.load(r)
        if not rows:
            raise VaultError("That upload isn't in the Vault any more.")
        x = rows[0]
        folder = Path(tempfile.mkdtemp(prefix="gmodvault_dl_"))
        out = folder / (re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", x["file_name"])[-120:].strip(" .") or "file")
        digest, got = hashlib.sha256(), 0
        with _get(f"{cfg['supabaseUrl']}/storage/v1/object/public/files/{urllib.request.quote(x['file_path'])}") as r, open(out, "wb") as f:
            while chunk := r.read(1 << 16):
                got += len(chunk)
                if got > MAX_DOWNLOAD:
                    raise VaultError("That file is bigger than the Vault allows.")
                digest.update(chunk)
                f.write(chunk)
                progress(got, x["file_size"])
        if x.get("file_hash") and digest.hexdigest() != x["file_hash"]:
            raise VaultError("The download doesn't match what was uploaded. Try again.")
        return out, x["title"]
    except (OSError, ValueError, KeyError) as e:
        raise VaultError("Couldn't reach the Vault. Check your internet connection and try again.") from e


def newer_version(current):
    """The number and download address of a newer release, or None."""
    try:
        with _get(RELEASES) as r:
            rel = json.load(r)
        num = lambda v: tuple(int(x) for x in re.findall(r"\d+", v)[:3])
        url = next((a["browser_download_url"] for a in rel["assets"] if a["name"].endswith("Setup.exe")), None)
        return (rel["tag_name"].lstrip("v"), url) if url and num(rel["tag_name"]) > num(current) else None
    except (OSError, ValueError, KeyError, VaultError):
        return None
