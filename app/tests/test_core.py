import json, os, struct, sys, tarfile, tempfile, unittest, zipfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import vault_core as v


def gma(files, title="T"):
    b = b"GMAD\x03" + b"\0" * 16 + b"\0" + title.encode() + b"\0d\0a\0" + struct.pack("<i", 1)
    for i, (n, d) in enumerate(files):
        b += struct.pack("<I", i + 1) + n.encode() + b"\0" + struct.pack("<qI", len(d), 0)
    return b + struct.pack("<I", 0) + b"".join(d for _, d in files) + b"\0" * 4


class T(unittest.TestCase):
    def setUp(self):
        self.d = Path(tempfile.mkdtemp())
        self.g = self.d / "Steam/steamapps/common/GarrysMod/garrysmod"
        for x in ("addons", "lua", "maps"):
            (self.g / x).mkdir(parents=True)
        self.lib = v.Library(self.d / "state")

    def zip(self, files, name="Cool Thing.zip"):
        p = self.d / name
        with zipfile.ZipFile(p, "w") as z:
            for n, c in files.items():
                z.writestr(n, c)
        return p

    def rels(self, files, name="Cool Thing.zip"):
        p = v.make_plan(self.zip(files, name))
        r = sorted(x for _, x in p.items)
        p.close()
        return r

    def test_lua_only_addon_keeps_its_lua_folder(self):
        self.assertEqual(self.rels({"lua/autorun/a.lua": "x"}), ["addons/cool_thing/lua/autorun/a.lua"])

    def test_wrapped_addon_with_readme_beside_it(self):
        self.assertEqual(self.rels({"readme.txt": "x", "MyAddon/lua/a.lua": "x", "MyAddon/addon.json": "{}"}), ["addons/myaddon/addon.json", "addons/myaddon/lua/a.lua"])

    def test_two_addons(self):
        self.assertEqual(self.rels({"A/lua/a.lua": "", "B/materials/b.vtf": ""}), ["addons/a/lua/a.lua", "addons/b/materials/b.vtf"])

    def test_map_with_textures_is_an_addon(self):
        self.assertEqual(self.rels({"maps/gm_x.bsp": "VBSP", "materials/x.vtf": ""}), ["addons/cool_thing/maps/gm_x.bsp", "addons/cool_thing/materials/x.vtf"])

    def test_plain_map_keeps_nav_and_thumb(self):
        self.assertEqual(self.rels({"gm_x/gm_x.bsp": "VBSP", "gm_x/gm_x.nav": "", "gm_x/gm_x.png": "", "gm_x/read me.txt": ""}), ["maps/gm_x.bsp", "maps/gm_x.nav", "maps/thumb/gm_x.png"])

    def test_dupe_keeps_picture(self):
        self.assertEqual(self.rels({"car.dupe": "", "car.jpg": "", "other.jpg": ""}), ["dupes/car.dupe", "dupes/car.jpg"])

    def test_full_pack(self):
        self.assertEqual(self.rels({"garrysmod/addons/Foo/lua/a.lua": "", "garrysmod/maps/b.bsp": "VBSP", "garrysmod/cfg/autoexec.cfg": "", "garrysmod/bin/x.dll": ""}), ["addons/foo/lua/a.lua", "maps/b.bsp"])

    def test_nested_zip(self):
        inner = self.zip({"lua/a.lua": ""}, "inner.zip").read_bytes()
        self.assertEqual(self.rels({"inner.zip": inner}), ["addons/cool_thing/lua/a.lua"])

    def test_programs_left_out_and_nothing_found(self):
        p = v.make_plan(self.zip({"lua/a.lua": "", "setup.exe": "MZ"}))
        self.assertEqual(len(p.items), 1)
        self.assertIn("setup.exe", p.warnings[0])
        with self.assertRaises(v.VaultError):
            v.make_plan(self.zip({"holiday.jpg": ""}, "b.zip"))

    def test_escape_is_refused(self):
        for bad in ("../../evil.lua", "/etc/evil.lua", "C:/evil.lua", "..\\evil.lua"):
            with self.assertRaises(v.VaultError):
                v.make_plan(self.zip({bad: "x", "lua/a.lua": ""}))

    def test_tar_and_gma_and_loose(self):
        src = self.d / "s"
        (src / "lua").mkdir(parents=True)
        (src / "lua/a.lua").write_text("")
        with tarfile.open(self.d / "t.tar.gz", "w:gz") as t:
            t.add(src, "thing")
        self.assertEqual([r for _, r in v.make_plan(self.d / "t.tar.gz").items], ["addons/thing/lua/a.lua"])
        g = self.d / "x.gma"
        g.write_bytes(gma([("lua/a.lua", b"http.Fetch(u,function(b) RunString(b) end)")]))
        p = v.make_plan(g)
        self.assertEqual(p.items[0][1], "addons/x.gma")
        self.assertIn("backdoors", p.warnings[0])

    def test_scan_ignores_comments(self):
        self.assertEqual(v.scan_lua("-- http.Fetch RunString\n--[[ RunString http.Fetch ]] print(1)"), set())

    def test_install_and_uninstall_restore(self):
        (self.g / "maps/gm_x.bsp").write_text("old")
        p = v.make_plan(self.zip({"gm_x.bsp": "VBSPnew", "gm_y.bsp": "VBSP"}))
        self.assertEqual(self.lib.conflicts(p, self.g), ["maps/gm_x.bsp"])
        r = self.lib.install(p, self.g)
        self.assertEqual((self.g / "maps/gm_x.bsp").read_text(), "VBSPnew")
        v.Library(self.d / "state").uninstall(r["id"])
        self.assertEqual((self.g / "maps/gm_x.bsp").read_text(), "old")
        self.assertFalse((self.g / "maps/gm_y.bsp").exists())
        self.assertTrue((self.g / "maps").is_dir())

    def test_uninstall_in_any_order(self):
        a = self.lib.install(v.make_plan(self.zip({"lua/a.lua": "1", "lua/only1.lua": ""})), self.g)
        b = self.lib.install(v.make_plan(self.zip({"lua/a.lua": "2"})), self.g)
        f = self.g / "addons/cool_thing/lua/a.lua"
        self.lib.uninstall(a["id"])
        self.assertEqual(f.read_text(), "2")
        self.assertFalse(f.with_name("only1.lua").exists())
        self.lib.uninstall(b["id"])
        self.assertFalse((self.g / "addons/cool_thing").exists())
        self.assertTrue((self.g / "addons").is_dir())

    def test_switch_off_and_on(self):
        f = self.g / "addons/cool_thing/lua/a.lua"
        a = self.lib.install(v.make_plan(self.zip({"lua/a.lua": "1", "lua/b.lua": "b"})), self.g)
        b = self.lib.install(v.make_plan(self.zip({"lua/a.lua": "2"})), self.g)
        self.lib.switch(a["id"], False)             # covered by b, so a.lua stays b's
        self.assertEqual(f.read_text(), "2")
        self.assertFalse(f.with_name("b.lua").exists())
        self.lib.switch(b["id"], False)
        self.assertFalse(f.exists())
        lib = v.Library(self.d / "state")
        lib.switch(a["id"], True)
        self.assertEqual((f.read_text(), f.with_name("b.lua").read_text()), ("1", "b"))
        lib.switch(b["id"], True)
        self.assertEqual(f.read_text(), "2")
        lib.uninstall(b["id"])
        self.assertEqual(f.read_text(), "1")
        lib.uninstall(a["id"])
        self.assertFalse((self.g / "addons/cool_thing").exists())
        self.assertEqual([x for x in (self.d / "state").rglob("*") if x.is_file() and x.name != "installed.json"], [])

    def test_switched_off_can_be_removed_and_keeps_originals(self):
        (self.g / "maps/x.bsp").write_text("old")
        a = self.lib.install(v.make_plan(self.zip({"x.bsp": "VBSP"})), self.g)
        self.lib.switch(a["id"], False)
        self.assertEqual((self.g / "maps/x.bsp").read_text(), "old")
        self.lib.uninstall(a["id"])
        self.assertEqual((self.g / "maps/x.bsp").read_text(), "old")
        self.assertEqual(self.lib.records, [])

    def test_new_version_replaces_the_old_one(self):
        for files in ({"lua/a.lua": "1", "lua/gone.lua": ""}, {"lua/a.lua": "2"}):
            p = v.make_plan(self.zip(files))
            p.vault_id = 7
            self.assertEqual(self.lib.conflicts(p, self.g), [])
            self.lib.install(p, self.g)
        self.assertEqual(len(self.lib.records), 1)
        self.assertEqual([x.name for x in (self.g / "addons/cool_thing/lua").iterdir()], ["a.lua"])
        self.lib.uninstall(self.lib.records[0]["id"])
        self.assertEqual(list((self.g / "addons").iterdir()), [])

    def test_failed_install_is_undone(self):
        (self.g / "maps/a.bsp").write_text("old")
        p = v.make_plan(self.zip({"a.bsp": "VBSP", "b.bsp": "VBSP"}))
        real = v.shutil.copyfile
        v.shutil.copyfile = lambda a, b, **k: real(a, b) if "a.bsp" in str(a) else (_ for _ in ()).throw(OSError("disk"))
        try:
            with self.assertRaises(v.VaultError):
                self.lib.install(p, self.g)
        finally:
            v.shutil.copyfile = real
        self.assertEqual((self.g / "maps/a.bsp").read_text(), "old")
        self.assertEqual(sorted(x.name for x in (self.g / "maps").iterdir()), ["a.bsp"])
        self.assertEqual(self.lib.records, [])

    def test_find_gmod(self):
        other = self.d / "Main"
        (other / "steamapps").mkdir(parents=True)
        (other / "steamapps/libraryfolders.vdf").write_text('"path" "%s"' % str(self.d / "Steam").replace("\\", "\\\\"))
        self.assertEqual(v.find_gmod([other]), self.g)
        self.assertEqual(v.as_gmod_folder(self.g.parent).resolve(), self.g.resolve())
        self.assertIsNone(v.as_gmod_folder(self.d))

    def test_links(self):
        self.assertEqual(v.parse_link("gmodvault://install/42/"), 42)
        for bad in ("gmodvault://install/../x", "gmodvault://install/4?url=http://x", "http://install/4", "", None):
            self.assertIsNone(v.parse_link(bad))


if __name__ == "__main__":
    unittest.main()
