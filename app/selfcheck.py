"""Uses the real window on a made-up game folder, and saves pictures of it.

Run with: GMod Vault.exe --check <empty folder>
Exits with 0 when everything worked. result.txt says what went wrong otherwise.
"""
import os
import struct
import time
import traceback
import zipfile


def run(out, app, window):
    out.mkdir(parents=True, exist_ok=True)
    try:
        steps(out, app, window)
        (out / "result.txt").write_text("ok")
        return 0
    except BaseException:
        (out / "result.txt").write_text(traceback.format_exc())
        return 1


def steps(out, app, window):
    from PySide6.QtWidgets import QPushButton
    os.environ["GMODVAULT_STATE"] = str(out / "state")
    (out / "state").mkdir()
    game = out / "GarrysMod" / "garrysmod"
    for d in ("addons", "lua", "maps"):
        (game / d).mkdir(parents=True)

    def zipped(name, files):
        with zipfile.ZipFile(out / name, "w") as z:
            for n, d in files.items():
                z.writestr(n, d)
        return out / name

    def wait(test, what, secs=20):
        end = time.time() + secs
        while not test():
            app.processEvents()
            time.sleep(0.01)
            if time.time() > end:
                raise AssertionError(f"Timed out waiting for {what}")

    def pause(s=0.35):
        end = time.time() + s
        wait(lambda: time.time() > end, "a moment")

    def snap(name):
        pause()
        win.grab().save(str(out / f"{name}.png"))

    def press(label):
        pause(0.1)
        b = [b for b in win.findChildren(QPushButton) if b.text().strip() == label and b.isVisible()]
        assert b, f"No button called {label}"
        b[0].click()

    import vault_core
    find, vault_core.find_gmod = vault_core.find_gmod, lambda *a: None
    win = window()
    win.show()
    snap("1-no-game")
    vault_core.find_gmod = find
    win.gmod = vault_core.as_gmod_folder(game.parent)
    assert win.gmod == game
    win.draw()
    snap("2-empty")
    win.veil.up()
    snap("3-drop")
    win.veil.hide()

    big = "x" * 900000
    win.add([zipped("rp_saltmarsh.zip", {"rp_saltmarsh/maps/rp_saltmarsh.bsp": "VBSP" + big * 9, "rp_saltmarsh/maps/rp_saltmarsh.nav": big, "rp_saltmarsh/materials/saltmarsh/brick_wet.vtf": big, "rp_saltmarsh/addon.json": "{}"})])
    wait(lambda: win.plans, "the zip to be read")
    press("Show files")
    snap("4-review")
    press("Install")
    wait(lambda: win.lib.records and not win.sheet.busy, "the install")
    snap("5-done")
    press("Done")
    assert (game / "addons/rp_saltmarsh/maps/rp_saltmarsh.bsp").is_file()

    lua = b'http.Fetch("http://example.com", function(b) RunString(b) end)'
    gma = b"GMAD\x03" + b"\0" * 17 + b"Server Greeter\0d\0a\0" + struct.pack("<iI", 1, 1) + b"lua/a.lua\0" + struct.pack("<qII", len(lua), 0, 0) + lua + b"\0" * 4
    (out / "server_greeter.gma").write_bytes(gma)
    win.add([out / "server_greeter.gma"])
    wait(lambda: win.plans, "the gma to be read")
    snap("6-warning")
    press("Cancel")
    assert not win.plans and len(win.lib.records) == 1

    win.add([zipped("Better Weld Tool.zip", {"lua/weapons/gmod_tool/stools/better_weld.lua": "print(1)" * 900}), zipped("Bathtub Kart.zip", {"lua/a.lua": "", "models/tub.mdl": big}), zipped("Wire Forklift.zip", {"wire_forklift.dupe": "d" * 90000}), zipped("gm_longfield.zip", {"gm_longfield.bsp": "VBSP" + big * 4}), zipped("junk.zip", {"photo.jpg": ""})])
    wait(lambda: len(win.plans) == 4 and not win.waiting, "four files to be read")
    snap("7-several")
    press("Install")
    wait(lambda: len(win.lib.records) == 5 and not win.sheet.busy, "the installs")
    press("Done")
    tub = next(r for r in win.lib.records if r["name"] == "Bathtub Kart")
    win.switch(tub, False)
    wait(lambda: tub["off"], "switching off")
    assert not (game / "addons/bathtub_kart").exists()
    win.toast.hide()
    snap("8-list")
    win.switch(tub, True)
    wait(lambda: not tub["off"], "switching on")
    assert (game / "addons/bathtub_kart/models/tub.mdl").is_file()
    win.ask_remove(tub)
    snap("9-remove")
    press("Remove")
    wait(lambda: len(win.lib.records) == 4, "the removal")
    for r in list(win.lib.records):
        n = len(win.lib.records)
        win.remove(r)
        wait(lambda: len(win.lib.records) < n, "the removal")
    assert not [p for p in game.rglob("*") if p.is_file()], "files were left behind"
    win.add([out / "junk.zip"])
    wait(lambda: win.sheet.isVisible(), "the message")
    snap("10-refused")
    win.sheet.close_()
    win.close()
