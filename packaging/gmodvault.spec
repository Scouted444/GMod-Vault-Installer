# -*- mode: python ; coding: utf-8 -*-
# pyinstaller --noconfirm --distpath out --workpath out/work packaging/gmodvault.spec
import os
app = os.path.join(SPECPATH, '..', 'app')

a = Analysis([os.path.join(app, 'main.py')], pathex=[app],
             datas=[(os.path.join(app, 'assets'), 'assets'), (os.path.join(app, 'version.txt'), '.')],
             hiddenimports=['selfcheck'], excludes=['tkinter', 'unittest', 'pydoc'])

# Parts of Qt this app never uses
unused = ('opengl32sw', 'qt6quick', 'qt6qml', 'qt6pdf', 'qt6virtualkeyboard', 'qt6opengl', 'translations')
keep = lambda item: not any(u in item[0].lower().replace('libqt6', 'qt6') for u in unused)
a.binaries = [b for b in a.binaries if keep(b)]
a.datas = [d for d in a.datas if keep(d)]

pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, exclude_binaries=True, name='GMod Vault', console=False, upx=False, icon=os.path.join(app, 'assets', 'gmodvault.ico'))
coll = COLLECT(exe, a.binaries, a.datas, name='GMod Vault', upx=False)
