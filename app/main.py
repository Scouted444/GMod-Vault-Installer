"""GMod Vault for Windows: the window. The work happens in vault_core.py."""
import json
import os
import shutil
import sys
import time
import webbrowser
from pathlib import Path

from PySide6.QtCore import (Property, QByteArray, QObject, QPropertyAnimation, QRect, QRectF, QRunnable, QSize, Qt, QThreadPool, QTimer, Signal)
from PySide6.QtGui import QAction, QColor, QFont, QFontDatabase, QIcon, QPainter, QPixmap
from PySide6.QtNetwork import QLocalServer, QLocalSocket
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import (QAbstractButton, QApplication, QFileDialog, QFrame, QGraphicsOpacityEffect, QHBoxLayout, QLabel, QLineEdit, QMenu, QProgressBar, QPushButton, QScrollArea, QSizePolicy, QVBoxLayout, QWidget)

import vault_core as core

HERE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
ASSETS = HERE / "assets"
VERSION = (HERE / "version.txt").read_text().strip()
BLUE, INK, DIM, FAINT, SOFT = "#1173e6", "#14171a", "#5d656c", "#9aa3aa", "#f0f2f4"
KIND_ICON = {"Addon": "addon", "Map": "map", "Dupe": "dupe", "Save": "save", "Demo": "demo", "Script": "script", "Game files": "folder"}
FILE_ICON = {"lua": "code", "bsp": "map", "mdl": "cube", "vtf": "picture", "png": "picture", "jpg": "picture", "wav": "sound", "mp3": "sound", "ogg": "sound", "txt": "text", "json": "text", "vmt": "text"}
TYPES = "Garry's Mod files (*.zip *.7z *.rar *.tar *.tgz *.gz *.gma *.bsp *.dupe *.gms *.sav *.dem *.lua);;All files (*)"
STYLE = """
* { font-family: 'Vault Grotesk'; color: #14171a; }
QWidget#root, QScrollArea, QWidget#list { background: #ffffff; border: 0; }
QWidget#side { background: #1173e6; }
QPushButton { font-size: 15px; font-weight: 700; border: 2px solid transparent; border-radius: 9px; padding: 0 16px; min-height: 38px; background: #f0f2f4; }
QPushButton:hover { background: #e4e7ea; }
QPushButton:pressed { background: #d8dce0; }
QPushButton:focus { border-color: #7ab6ff; }
QPushButton:disabled { color: #ffffff; background: #b9c2ca; }
QPushButton[kind="go"] { background: #1173e6; color: #ffffff; }
QPushButton[kind="go"]:hover { background: #0a58b8; }
QPushButton[kind="go"]:disabled { background: #b9c2ca; }
QPushButton[kind="white"] { background: #ffffff; min-height: 44px; font-size: 16px; }
QPushButton[kind="white"]:hover { background: #e7f0fc; }
QPushButton[kind="white"]:disabled { background: rgba(255,255,255,70); color: #ffffff; }
QPushButton[kind="side"] { background: transparent; color: #ffffff; text-align: left; padding: 0 10px; font-size: 15px; min-height: 36px; }
QPushButton[kind="side"]:hover { background: rgba(3,40,96,70); }
QPushButton[kind="danger"] { background: #c22b1d; color: #ffffff; }
QPushButton[kind="danger"]:hover { background: #a02114; }
QPushButton[kind="icon"] { background: transparent; padding: 0; min-width: 34px; max-width: 34px; min-height: 34px; }
QPushButton[kind="icon"]:hover { background: #f0f2f4; }
QPushButton[kind="link"] { background: transparent; color: #5d656c; padding: 0; margin-left: -2px; min-height: 24px; text-align: left; }
QPushButton[kind="link"]:hover { color: #14171a; }
QLineEdit { font-size: 15px; border: 1px solid #c5cbd0; border-radius: 9px; padding: 0 14px; min-height: 40px; background: #ffffff; selection-background-color: #1173e6; }
QLineEdit:focus { border: 2px solid #1173e6; padding: 0 13px; }
QFrame#row { background: transparent; border-radius: 12px; }
QFrame#row:hover { background: #f6f7f8; }
QFrame#drop { background: #f0f2f4; border-radius: 18px; }
QFrame#card { background: #ffffff; border-radius: 18px; }
QFrame#warn { background: #fff0c2; border-radius: 10px; }
QFrame#files { background: #f6f7f8; border-radius: 10px; }
QProgressBar { background: #e4e7ea; border: 0; border-radius: 4px; max-height: 8px; min-height: 8px; }
QProgressBar::chunk { background: #1173e6; border-radius: 4px; }
QMenu { background: #ffffff; border: 1px solid #dfe3e6; padding: 6px; }
QMenu::item { font-size: 15px; padding: 9px 26px 9px 14px; border-radius: 6px; }
QMenu::item:selected { background: #f0f2f4; }
QScrollBar:vertical { width: 12px; background: transparent; margin: 2px; }
QScrollBar::handle:vertical { background: #cfd4d8; border-radius: 4px; min-height: 40px; }
QScrollBar::handle:vertical:hover { background: #a4adb5; }
QScrollBar::add-line, QScrollBar::sub-line, QScrollBar::add-page, QScrollBar::sub-page { height: 0; background: transparent; }
QToolTip { background: #14171a; color: #ffffff; border: 0; padding: 6px 9px; font-size: 14px; }
"""


def size_text(n):
    for u in ("B", "KB", "MB", "GB"):
        if n < 1024 or u == "GB":
            return f"{n:.0f} {u}" if u == "B" or n >= 100 else f"{n:.1f} {u}"
        n /= 1024


def count(n, word):
    return f"{n:,} {word}{'' if n == 1 else 's'}"


def day_text(t):
    days = (time.mktime(time.localtime()[:3] + (0, 0, 0, 0, 0, -1)) - t) / 86400
    return "today" if days <= 0 else "yesterday" if days <= 1 else time.strftime("%d %b %Y", time.localtime(t)).lstrip("0")


# ---------------------------------------------------------------- small pieces
ICONS = json.loads((ASSETS / "icons.json").read_text())


def picture(name, size, color=INK):
    svg = QSvgRenderer(QByteArray(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><path fill="{color}" d="{ICONS[name]}"/></svg>'.encode()))
    pm = QPixmap(size * 3, size * 3)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    svg.render(p)
    p.end()
    pm.setDevicePixelRatio(3)
    return pm


def text(s, size=15, bold=False, color=INK, wrap=False):
    w = QLabel(s)
    w.setTextFormat(Qt.PlainText)
    w.setStyleSheet(f"font-size:{size}px;font-weight:{700 if bold else 400};color:{color};background:transparent;")
    w.setWordWrap(wrap)
    if size > 19:
        f = w.font()
        f.setLetterSpacing(QFont.PercentageSpacing, 97)
        w.setFont(f)
    return w


def button(label, kind, fn, icon=None, color="#ffffff"):
    b = QPushButton(f"  {label}" if icon and label else label)
    b.setProperty("kind", kind)
    b.setCursor(Qt.PointingHandCursor)
    b.clicked.connect(lambda: fn())
    if icon:
        b.setIcon(QIcon(picture(icon, 18, color)))
        b.setIconSize(QSize(18, 18))
    return b


def column(parent=None, m=(0, 0, 0, 0), gap=0):
    v = QVBoxLayout(parent)
    v.setContentsMargins(*m)
    v.setSpacing(gap)
    return v


def line(parent=None, m=(0, 0, 0, 0), gap=0):
    h = QHBoxLayout(parent)
    h.setContentsMargins(*m)
    h.setSpacing(gap)
    return h


class Badge(QWidget):
    """The rounded square with a picture of what kind of thing it is."""

    def __init__(self, icon, size=48, color=BLUE, back="#e3effd"):
        super().__init__()
        self.setFixedSize(size, size)
        self.pm, self.back = picture(icon, round(size * 0.52), color), back

    def paintEvent(self, _):
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        p.setPen(Qt.NoPen)
        p.setBrush(QColor(self.back))
        p.drawRoundedRect(self.rect(), 12, 12)
        d = round(self.width() * 0.52)
        p.drawPixmap(QRect((self.width() - d) // 2, (self.height() - d) // 2, d, d), self.pm)


class Switch(QAbstractButton):
    def __init__(self, on):
        super().__init__()
        self.setCheckable(True)
        self.setChecked(on)
        self.setFixedSize(50, 30)
        self.setCursor(Qt.PointingHandCursor)
        self._at = 1.0 if on else 0.0
        self.move_ = QPropertyAnimation(self, b"at", self)
        self.move_.setDuration(140)
        self.toggled.connect(self.slide)

    def slide(self, on):
        self.move_.stop()
        self.move_.setEndValue(1.0 if on else 0.0)
        self.move_.start()

    def _get(self):
        return self._at

    def _set(self, v):
        self._at = v
        self.update()
    at = Property(float, _get, _set)

    def paintEvent(self, _):
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        off, on, k = QColor("#c3cad0"), QColor(BLUE), self._at
        p.setBrush(QColor(*(round(a + (b - a) * k) for a, b in zip(off.getRgb()[:3], on.getRgb()[:3]))))
        p.setPen(QColor("#7ab6ff") if self.hasFocus() else Qt.NoPen)
        p.drawRoundedRect(QRectF(1, 2, 48, 26), 13, 13)
        p.setPen(Qt.NoPen)
        p.setBrush(QColor("#ffffff"))
        p.drawEllipse(QRectF(4 + 22 * k, 5, 20, 20))


class Elided(QLabel):
    """One line of text that shortens itself instead of widening the window."""

    def __init__(self, s, size, bold, color=INK):
        super().__init__()
        self.full = s
        self.setTextFormat(Qt.PlainText)
        self.setStyleSheet(f"font-size:{size}px;font-weight:{700 if bold else 400};color:{color};background:transparent;")
        self.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        self.setToolTip("")

    def resizeEvent(self, e):
        s = self.fontMetrics().elidedText(self.full, Qt.ElideRight, self.width())
        super().setText(s)
        self.setToolTip(self.full if s != self.full else "")
        super().resizeEvent(e)

    def sizeHint(self):
        return QSize(self.fontMetrics().horizontalAdvance(self.full) + 4, self.fontMetrics().height() + 2)


class Side(QWidget):
    """The blue panel, with the crates standing at the bottom of it."""

    def __init__(self):
        super().__init__(objectName="side")
        self.setFixedWidth(286)
        self.art = QPixmap(str(ASSETS / "crates.png"))

    def paintEvent(self, _):
        p = QPainter(self)
        p.fillRect(self.rect(), QColor(BLUE))
        p.setRenderHint(QPainter.SmoothPixmapTransform)
        w = 330
        h = round(w * self.art.height() / self.art.width())
        p.drawPixmap(QRect((self.width() - w) // 2 - 6, self.height() - h - 82, w, h), self.art)


# ---------------------------------------------------------------- background work
class Relay(QObject):
    """Lives in the window's thread, so results arrive there."""
    done = Signal(object, str)
    step = Signal(float)

    def __init__(self, then, step):
        super().__init__()
        self.then, self.on_step = then, step
        self.done.connect(self.finish)
        self.step.connect(self.move_on)

    def finish(self, r, err):
        self.then(r, err)

    def move_on(self, x):
        if self.on_step:
            self.on_step(x)


class Job(QRunnable):
    def __init__(self, work, then, step=None):
        super().__init__()
        self.work, self.s = work, Relay(then, step)
        self.last = 0.0

    def tell(self, done, total):
        now = time.monotonic()
        if now - self.last > 0.04 or done >= total:
            self.last = now
            self.s.step.emit(min(1.0, done / max(1, total)))

    def run(self):
        try:
            r, err = self.work(self.tell), ""
        except core.VaultError as e:
            r, err = None, str(e)
        except Exception as e:  # keep the window alive and say what happened
            r, err = None, f"Something unexpected went wrong: {e}"
        self.s.done.emit(r, err)


# ---------------------------------------------------------------- the sheet on top
class Sheet(QWidget):
    """A card over the dimmed window. Everything that needs an answer happens here."""

    def __init__(self, parent):
        super().__init__(parent)
        self.card = None
        self.busy = False
        self.on_close = None
        self.fx = QGraphicsOpacityEffect(self)
        self.setGraphicsEffect(self.fx)
        self.fade = QPropertyAnimation(self.fx, b"opacity", self)
        self.fade.setDuration(130)
        self.hide()

    def paintEvent(self, _):
        QPainter(self).fillRect(self.rect(), QColor(16, 22, 28, 150))

    def open(self, width=520):
        """Clears the card and returns its layout, ready to be filled."""
        if self.card:
            self.card.hide()
            self.card.deleteLater()
        self.card = QFrame(self, objectName="card")
        self.card.setFixedWidth(width)
        lay = column(self.card, (32, 30, 32, 28), 0)
        fresh = not self.isVisible()
        self.setGeometry(self.parentWidget().rect())
        self.show()
        self.raise_()
        if fresh:
            self.fade.setStartValue(0.0)
            self.fade.setEndValue(1.0)
            self.fade.start()
        QTimer.singleShot(0, self.place)
        QTimer.singleShot(40, self.place)       # once wrapped text knows its height
        return lay

    def place(self):
        if not self.card:
            return
        self.card.show()
        for w in self.card.findChildren(QWidget):
            w.ensurePolished()
        lay, width = self.card.layout(), self.card.width()
        lay.invalidate()
        lay.activate()
        want = lay.totalHeightForWidth(width) if lay.hasHeightForWidth() else lay.totalSizeHint().height()
        h = min(want, self.height() - 40)
        self.card.setGeometry((self.width() - width) // 2, (self.height() - h) // 2, width, h)

    def resizeEvent(self, _):
        self.place()

    def close_(self):
        if self.busy:
            return
        self.hide()
        self.parentWidget().setFocus()
        fn, self.on_close = self.on_close, None
        if fn:
            fn()

    def mousePressEvent(self, e):
        if self.card and not self.card.geometry().contains(e.position().toPoint()):
            self.close_()

    def keyPressEvent(self, e):
        if e.key() == Qt.Key_Escape:
            self.close_()


# ---------------------------------------------------------------- the window
class Window(QWidget):
    def __init__(self):
        super().__init__(objectName="root")
        self.setWindowTitle("GMod Vault")
        self.setWindowIcon(QIcon(str(ASSETS / "gmodvault.ico")))
        self.resize(1000, 680)
        self.setMinimumSize(840, 580)
        self.setAcceptDrops(True)
        self.setFocusPolicy(Qt.StrongFocus)     # so no button looks picked when the app opens
        self.lib = core.Library()
        self.pool = QThreadPool(self)
        self.pool.setMaxThreadCount(1)
        self.net = QThreadPool(self)
        self.jobs, self.plans, self.waiting = set(), [], 0
        self.settings_file = core.state_dir() / "settings.json"
        try:
            self.settings = json.loads(self.settings_file.read_text("utf-8"))
        except (OSError, ValueError):
            self.settings = {}
        saved = self.settings.get("gmod")
        self.gmod = (core.as_gmod_folder(saved) if saved else None) or core.find_gmod()

        row = line(self)
        row.addWidget(self.build_side())
        self.main = QWidget()
        self.main_lay = column(self.main, (34, 28, 22, 0), 0)
        row.addWidget(self.main, 1)
        head = line(gap=10, m=(0, 0, 12, 0))
        self.title = text("Installed", 30, True)
        head.addWidget(self.title)
        head.addStretch()
        self.search = QLineEdit(placeholderText="Search")
        self.search.setFixedWidth(180)
        self.search.setClearButtonEnabled(True)
        self.search.textChanged.connect(self.draw)
        head.addWidget(self.search)
        self.add_button = button("Add files", "go", self.choose, "add")
        head.addWidget(self.add_button)
        self.main_lay.addLayout(head)
        self.main_lay.addSpacing(16)
        self.area = QScrollArea(widgetResizable=True)
        self.area.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.main_lay.addWidget(self.area, 1)

        self.sheet = Sheet(self)
        self.veil = Veil(self)
        self.toast = Toast(self)
        self.draw()
        self.setFocus()
        if getattr(sys, "frozen", False):
            self.run(self.net, lambda t: core.newer_version(VERSION), self.offer_update)

    def run(self, pool, work, then, step=None):
        job = Job(work, lambda r, e: (self.jobs.discard(job), then(r, e)), step)
        job.setAutoDelete(False)
        self.jobs.add(job)
        pool.start(job)

    # ------------------------------------------------------------ left side
    def build_side(self):
        self.side = Side()
        v = column(self.side, (18, 28, 18, 20), 4)
        name = line(m=(10, 0, 0, 0), gap=10)
        mark = QLabel()
        mark.setPixmap(picture("brand", 30, "#ffffff"))
        name.addWidget(mark)
        name.addWidget(text("GMod Vault", 25, True, "#ffffff"))
        name.addStretch()
        v.addLayout(name)
        v.addSpacing(16)
        v.addWidget(button("Find more on the website", "side", lambda: webbrowser.open(core.SITE), "globe"))
        self.folder_button = button("", "side", self.pick_gmod, "gear")
        v.addWidget(self.folder_button)
        self.update_button = button("", "side", lambda: webbrowser.open(self.update_url), "down")
        self.update_button.hide()
        v.addWidget(self.update_button)
        v.addStretch()
        self.play_button = button("Play Garry's Mod", "white", self.play, "play", BLUE)
        v.addWidget(self.play_button)
        return self.side

    def offer_update(self, r, _):
        if r:
            self.update_url = r[1]
            self.update_button.setText(f"  Get version {r[0]}")
            self.update_button.show()

    def play(self):
        webbrowser.open("steam://rungameid/4000")
        self.toast.say("Starting Garry's Mod")

    def pick_gmod(self):
        p = QFileDialog.getExistingDirectory(self, "Choose the GarrysMod folder", str(self.gmod or ""))
        if not p:
            return
        g = core.as_gmod_folder(p)
        if not g:
            self.message("That isn't the Garry's Mod folder", "In Steam, right-click Garry's Mod, choose Manage, then Browse local files. Pick the folder that opens.", [("Choose again", "go", self.pick_gmod)])
            return
        self.gmod = g
        self.settings["gmod"] = str(g)
        self.settings_file.write_text(json.dumps(self.settings), "utf-8")
        self.toast.say("Garry's Mod folder saved")
        self.draw()
        if self.plans:
            self.review()

    # ------------------------------------------------------------ installed list
    def draw(self, *_):
        found = bool(self.gmod)
        self.folder_button.setText("  Change game folder" if found else "  Choose game folder")
        self.folder_button.setToolTip(str(self.gmod) if found else "")
        self.play_button.setEnabled(found)
        self.add_button.setVisible(found)
        self.search.setVisible(len(self.lib.records) > 5)
        box = QWidget(objectName="list")
        v = column(box, (0, 0, 12, 24), 2)
        q = self.search.text().strip().lower() if self.search.isVisibleTo(self) else ""
        shown = [r for r in self.lib.records if q in f"{r['name']} {' '.join(r['kinds'])}".lower()]
        if not found:
            self.title.setText("Welcome")
            v.addWidget(self.hello("Where's Garry's Mod?", "It wasn't found on this PC. In Steam, right-click Garry's Mod, choose Manage, then Browse local files, to see where it is.", "Choose the folder", self.pick_gmod), 1)
        elif not self.lib.records:
            self.title.setText("Ready to go")
            v.addWidget(self.hello("Drop a file here", "Zips, maps, dupes, saves and gma files all work. Or press Install to GMod on the website.", "Choose files", self.choose), 1)
        else:
            self.title.setText("Installed")
            for r in shown:
                v.addWidget(self.row(r))
            if not shown:
                v.addWidget(text(f'Nothing called "{self.search.text().strip()}".', 15, color=DIM))
            v.addStretch()
        at = self.area.verticalScrollBar().value()
        self.area.setWidget(box)
        QTimer.singleShot(0, lambda: self.area.verticalScrollBar().setValue(at))

    def hello(self, head, body, act, fn):
        f = QFrame(objectName="drop")
        v = column(f, (40, 40, 40, 40), 0)
        v.addStretch()
        a, b = text(head, 30, True), text(body, 16, color=DIM, wrap=True)
        for w in (a, b):
            w.setAlignment(Qt.AlignCenter)
        b.setFixedWidth(400)
        b.ensurePolished()
        b.setFixedHeight(b.heightForWidth(400) + 2)
        v.addWidget(a)
        v.addSpacing(10)
        v.addWidget(b, 0, Qt.AlignHCenter)
        v.addSpacing(24)
        go = button(act, "go", fn)
        go.setMinimumWidth(170)
        v.addWidget(go, 0, Qt.AlignHCenter)
        v.addStretch()
        return f

    def row(self, r):
        on = not r.get("off")
        f = QFrame(objectName="row")
        h = line(f, (10, 10, 10, 10), 14)
        icon = KIND_ICON.get(r["kinds"][0], "folder")
        h.addWidget(Badge(icon) if on else Badge(icon, color="#8a939a", back="#e9ecee"))
        t = column(gap=1)
        t.addWidget(Elided(r["name"], 17, True, INK if on else DIM))
        t.addWidget(Elided(f"{', '.join(r['kinds'])}, {size_text(r['size'])}, " + (f"added {day_text(r['time'])}" if on else "switched off"), 14, False, DIM))
        h.addLayout(t, 1)
        s = Switch(on)
        s.setToolTip("Switch off without removing" if on else "Switch back on")
        s.setAccessibleName(f"{r['name']} on or off")
        s.clicked.connect(lambda on, r=r: QTimer.singleShot(150, lambda: self.switch(r, on)))
        h.addWidget(s)
        more = button("", "icon", lambda: None, "more", DIM)
        more.setAccessibleName(f"More for {r['name']}")
        more.clicked.connect(lambda _=False, r=r, b=more: self.menu(r, b))
        h.addWidget(more)
        return f

    def menu(self, r, b):
        m = QMenu(self)
        a = QAction("Open folder", m)
        a.triggered.connect(lambda: self.open_folder(r))
        a.setEnabled(not r.get("off"))
        m.addAction(a)
        a = QAction("Remove", m)
        a.triggered.connect(lambda: self.ask_remove(r))
        m.addAction(a)
        m.exec(b.mapToGlobal(b.rect().bottomRight()) - b.rect().topRight() * 3)

    def switch(self, r, on):
        def done(_, err):
            self.draw()
            if err:
                self.message("That didn't work", err)
            else:
                self.toast.say(f"{r['name']} is {'on' if on else 'off'}")
        self.run(self.pool, lambda t: self.lib.switch(r["id"], on), done)

    def open_folder(self, r):
        parts = r["files"][0].split("/")
        p = Path(r["gmod"]).joinpath(*(parts[:2] if parts[0] == "addons" and len(parts) > 2 else parts[:-1]))
        if p.is_dir() and sys.platform == "win32":
            os.startfile(p)

    def ask_remove(self, r):
        body = "It comes out of Garry's Mod and off this PC." + (" The files it replaced will be put back." if r["saved"] else "")
        self.message(f"Remove {r['name']}?", body, [("Remove", "danger", lambda: self.remove(r))], "Keep it")

    def remove(self, r):
        def done(_, err):
            self.draw()
            if err:
                self.message("Couldn't remove it", err)
            else:
                self.toast.say(f"Removed {r['name']}")
        self.run(self.pool, lambda t: self.lib.uninstall(r["id"]), done)

    # ------------------------------------------------------------ adding
    def choose(self):
        paths, _ = QFileDialog.getOpenFileNames(self, "Choose files to install", "", TYPES)
        self.add([Path(p) for p in paths])

    def open_arg(self, a):
        n = core.parse_link(a)
        if n:
            self.from_vault(n)
        elif a and not a.lower().startswith("gmodvault:") and Path(a).exists():
            self.add([Path(a)])

    def add(self, paths, name=None, vault_id=0, keep=None):
        if self.sheet.busy and paths:
            self.toast.say("Wait for the current install to finish")
            return
        for p in paths:
            self.waiting += 1

            def done(plan, err, p=p):
                self.waiting -= 1
                if plan:
                    plan.vault_id = vault_id
                    if keep and not plan.temp:
                        plan.temp = str(keep)       # a single downloaded file, installed straight from here
                    self.plans.append(plan)
                if keep and not (plan and plan.temp == str(keep)):
                    shutil.rmtree(keep, ignore_errors=True)
                if err:
                    self.failed = getattr(self, "failed", []) + [(name or p.name, err)]
                if not self.waiting:
                    bad, self.failed = getattr(self, "failed", []), []
                    if bad and not self.plans:
                        self.message(f"Can't install {bad[0][0]}", bad[0][1])
                    elif self.plans:
                        self.review(bad)
            self.run(self.pool, lambda t, p=p: core.make_plan(p, name), done)

    def from_vault(self, n):
        if self.sheet.busy:
            self.toast.say("Wait for the current install to finish")
            return
        bar = self.working("Getting it from the Vault")

        def done(r, err):
            self.sheet.busy = False
            if err:
                self.message("Can't get that upload", err)
            else:
                self.add([r[0]], r[1], n, r[0].parent)
        self.run(self.pool, lambda t: core.fetch_upload(n, t), done, lambda x: bar.setValue(round(x * 1000)))

    # ------------------------------------------------------------ sheets
    def message(self, head, body, acts=(), close="Close"):
        v = self.sheet.open(440)
        v.addWidget(text(head, 23, True, wrap=True))
        v.addSpacing(8)
        v.addWidget(text(body, 16, color=DIM, wrap=True))
        v.addSpacing(24)
        h = line(gap=8)
        for label, kind, fn in acts:
            b = button(label, kind, lambda fn=fn: (self.sheet.hide(), fn()))
            h.addWidget(b)
        c = button(close, "" if acts else "go", self.sheet.close_)
        h.addWidget(c)
        h.addStretch()
        v.addLayout(h)
        c.setFocus()

    def working(self, head):
        v = self.sheet.open(440)
        self.sheet.busy = True
        v.addWidget(text(head, 23, True, wrap=True))
        v.addSpacing(20)
        bar = QProgressBar(textVisible=False)
        bar.setRange(0, 1000)
        v.addWidget(bar)
        v.addSpacing(6)
        return bar

    def forget_plans(self):
        for p in self.plans:
            p.close()
        self.plans = []

    def review(self, bad=()):
        """The one question before installing: this is what it is and where it goes."""
        n, v = len(self.plans), self.sheet.open(540)
        self.sheet.on_close = self.forget_plans
        v.addWidget(text(f"Install {self.plans[0].name}?" if n == 1 else f"Install {n} things?", 25, True, wrap=True))
        v.addSpacing(16)
        inner = QWidget(objectName="list")
        w = column(inner, (0, 0, 8 if n > 3 else 0, 0), 12)
        risky = False
        for p in self.plans:
            h = line(gap=14)
            h.addWidget(Badge(KIND_ICON.get(p.kinds[0], "folder")), 0, Qt.AlignTop)
            t = column(gap=1)
            kinds = " and ".join([", ".join(p.kinds[:-1]), p.kinds[-1]] if len(p.kinds) > 1 else p.kinds)
            t.addWidget(Elided(kinds if n == 1 else p.name, 17, True))
            t.addWidget(Elided(f"{'' if n == 1 else kinds + ', '}{count(len(p.items), 'file')}, {size_text(p.size)}", 14, False, DIM))
            h.addLayout(t, 1)
            if n > 1:
                h.addWidget(button("", "icon", lambda p=p: self.skip(p), "close", DIM))
            w.addLayout(h)
            old = len(self.lib.conflicts(p, self.gmod)) if self.gmod else 0
            again = p.vault_id and any(r["vault_id"] == p.vault_id for r in self.lib.records)
            notes = p.warnings + ([f"Replaces {count(old, 'file')} you already have. Removing this later puts {'it' if old == 1 else 'them'} back."] if old else [])
            for s in notes:
                w.addWidget(self.warning(s))
            if again:
                w.addWidget(text("You already have this. The new one takes its place.", 14, color=DIM, wrap=True))
            risky = risky or any(x in p.warnings for x in core.FLAG_TEXT.values())
        for name, err in bad:
            w.addWidget(self.warning(f"{name} was left out. {err}"))
        if n > 3:
            a = QScrollArea(widgetResizable=True)
            a.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
            a.setWidget(inner)
            a.setMinimumHeight(min(300, 74 * n))
            v.addWidget(a, 1)
        else:
            v.addWidget(inner)
        if n == 1:
            v.addSpacing(12)
            v.addWidget(self.contents(self.plans[0]))
        v.addSpacing(22)
        h = line(gap=8)
        if not self.gmod:
            go = button("Choose the game folder first", "go", self.pick_gmod)
        elif risky:
            go = button("Install anyway", "danger", self.install)
        else:
            go = button("Install", "go", self.install)
        no = button("Cancel", "", self.sheet.close_)
        go.setMinimumWidth(150)
        h.addWidget(go)
        h.addWidget(no)
        h.addStretch()
        v.addLayout(h)
        (no if risky else go).setFocus()

    def skip(self, p):
        p.close()
        self.plans.remove(p)
        self.review() if self.plans else self.sheet.close_()

    def warning(self, s):
        f = QFrame(objectName="warn")
        h = line(f, (14, 11, 14, 11), 11)
        i = QLabel()
        i.setPixmap(picture("warn", 20, "#b37a00"))
        h.addWidget(i, 0, Qt.AlignTop)
        h.addWidget(text(s, 14, wrap=True), 1)
        return f

    def contents(self, p):
        box = QWidget()
        v = column(box, gap=6)
        files = QFrame(objectName="files")
        fv = column(files, (12, 10, 12, 10), 5)
        for _, rel in p.items[:7]:
            h = line(gap=9)
            i = QLabel()
            i.setPixmap(picture(FILE_ICON.get(rel.rsplit(".", 1)[-1].lower(), "file"), 16, "#8a939a"))
            h.addWidget(i)
            h.addWidget(Elided(rel, 13, False, DIM), 1)
            fv.addLayout(h)
        if len(p.items) > 7:
            fv.addWidget(text(f"and {len(p.items) - 7:,} more", 13, color=FAINT))
        files.hide()

        def flip():
            files.setVisible(files.isHidden())
            b.setText("Hide files" if not files.isHidden() else "Show files")
            QTimer.singleShot(0, self.sheet.place)
        b = button("Show files", "link", flip)
        v.addWidget(b, 0, Qt.AlignLeft)
        v.addWidget(files)
        return box

    def install(self):
        plans, gmod = self.plans, self.gmod
        self.plans, self.sheet.on_close = [], None
        bar = self.working(f"Installing {plans[0].name}" if len(plans) == 1 else f"Installing {len(plans)} things")

        def work(tell):
            ok, bad = [], []
            for i, p in enumerate(plans):
                try:
                    self.lib.install(p, gmod, lambda a, b, i=i: tell(i + a / max(1, b), len(plans)))
                    ok.append(p)
                except core.VaultError as e:
                    bad.append((p, str(e)))
                finally:
                    p.close()
            return ok, bad

        def done(r, err):
            self.sheet.busy = False
            self.draw()
            ok, bad = r or ([], [])
            if err or bad:
                self.message(f"Couldn't install {bad[0][0].name if bad else 'it'}", err or bad[0][1])
            else:
                self.finished(ok)
        self.run(self.pool, work, done, lambda x: bar.setValue(round(x * 1000)))

    def finished(self, ok):
        v = self.sheet.open(440)
        v.addWidget(Badge("check", 56, "#ffffff", "#1f9d55"), 0, Qt.AlignLeft)
        v.addSpacing(16)
        v.addWidget(text(f"{ok[0].name} is installed" if len(ok) == 1 else f"{len(ok)} things are installed", 23, True, wrap=True))
        v.addSpacing(6)
        what = {"Map": "Find it in the map list under New Game.", "Dupe": "Find it under Dupes in the spawn menu.", "Save": "Find it under Saves in the spawn menu.", "Demo": "Find it under Demos in the main menu."}
        kinds = {k for p in ok for k in p.kinds}
        v.addWidget(text(what[next(iter(kinds))] if len(kinds) == 1 and kinds & set(what) else "If Garry's Mod is open, restart it to see the change.", 16, color=DIM, wrap=True))
        v.addSpacing(24)
        h = line(gap=8)
        d = button("Done", "go", self.sheet.close_)
        h.addWidget(d)
        h.addWidget(button("Play Garry's Mod", "", lambda: (self.sheet.close_(), self.play())))
        h.addStretch()
        v.addLayout(h)
        d.setFocus()

    # ------------------------------------------------------------ window events
    def dragEnterEvent(self, e):
        if e.mimeData().hasUrls() and not self.sheet.busy:
            e.acceptProposedAction()
            self.veil.up()

    def dragLeaveEvent(self, _):
        self.veil.hide()

    def dropEvent(self, e):
        self.veil.hide()
        self.add([Path(u.toLocalFile()) for u in e.mimeData().urls() if u.isLocalFile()])

    def resizeEvent(self, _):
        for w in (self.sheet, self.veil):
            w.setGeometry(self.rect())
        self.toast.place()

    def closeEvent(self, e):
        if self.sheet.busy:
            e.ignore()
            self.toast.say("Almost done, one moment")
            return
        self.forget_plans()
        e.accept()


class Veil(QWidget):
    """What you see while holding a file over the window."""

    def __init__(self, parent):
        super().__init__(parent)
        self.setAttribute(Qt.WA_TransparentForMouseEvents)
        self.art = QPixmap(str(ASSETS / "crates.png"))
        self.hide()

    def up(self):
        self.setGeometry(self.parentWidget().rect())
        self.show()
        self.raise_()

    def paintEvent(self, _):
        p = QPainter(self)
        p.setRenderHints(QPainter.Antialiasing | QPainter.SmoothPixmapTransform)
        p.fillRect(self.rect(), QColor(BLUE))
        w = min(560, self.width() - 200)
        h = round(w * self.art.height() / self.art.width())
        p.drawPixmap(QRect((self.width() - w) // 2, self.height() - h + 10, w, h), self.art)
        f = QFont("Vault Grotesk")
        f.setPixelSize(46)
        f.setBold(True)
        f.setLetterSpacing(QFont.PercentageSpacing, 97)
        p.setFont(f)
        p.setPen(QColor("#ffffff"))
        p.drawText(QRect(0, 60, self.width(), 70), Qt.AlignCenter, "Let go to add it")


class Toast(QLabel):
    def __init__(self, parent):
        super().__init__(parent)
        self.setTextFormat(Qt.PlainText)
        self.setStyleSheet("background:#14171a;color:#ffffff;border-radius:10px;padding:12px 18px;font-size:15px;font-weight:700;")
        self.timer = QTimer(self, singleShot=True, interval=2600)
        self.timer.timeout.connect(self.hide)
        self.hide()

    def say(self, s):
        self.setText(self.fontMetrics().elidedText(s, Qt.ElideMiddle, 460))
        self.adjustSize()
        self.place()
        self.show()
        self.raise_()
        self.timer.start()

    def place(self):
        p = self.parentWidget()
        self.move(286 + (p.width() - 286 - self.width()) // 2, p.height() - self.height() - 24)


# ---------------------------------------------------------------- starting up
def link_name():
    return f"gmodvault-{os.environ.get('USERNAME') or os.environ.get('USER') or 'me'}"


def pass_to_running(args):
    """If the app is already open, hand it the link and stop."""
    s = QLocalSocket()
    s.connectToServer(link_name())
    if not s.waitForConnected(300):
        return False
    s.write(json.dumps(args).encode() + b"\n")
    s.waitForBytesWritten(1000)
    s.waitForReadyRead(1000)
    return True


def listen(win):
    QLocalServer.removeServer(link_name())
    srv = QLocalServer(win, socketOptions=QLocalServer.UserAccessOption)

    def arrived():
        c = srv.nextPendingConnection()

        def ready():
            if not c.canReadLine():
                return
            try:
                args = json.loads(bytes(c.readLine(65536)))
            except ValueError:
                args = []
            c.write(b"ok")
            c.disconnectFromServer()
            win.setWindowState(win.windowState() & ~Qt.WindowMinimized)
            win.raise_()
            win.activateWindow()
            for a in args if isinstance(args, list) else []:
                win.open_arg(str(a))
        c.readyRead.connect(ready)
        ready()
    srv.newConnection.connect(arrived)
    srv.listen(link_name())


def make_app():
    app = QApplication(sys.argv[:1])
    app.setApplicationName("GMod Vault")
    app.setStyle("Fusion")
    for f in ("Regular", "Bold"):
        QFontDatabase.addApplicationFont(str(ASSETS / f"VaultGrotesk-{f}.ttf"))
    app.setStyleSheet(STYLE)
    return app


def main():
    args = sys.argv[1:]
    if args[:1] == ["--check"]:         # used by the build to try the finished program
        import selfcheck
        return selfcheck.run(Path(args[1]), make_app(), Window)
    app = make_app()
    if pass_to_running(args):
        return 0
    win = Window()
    listen(win)
    win.show()
    for a in args:
        win.open_arg(a)
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
