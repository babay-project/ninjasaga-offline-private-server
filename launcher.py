#!/usr/bin/env python3
"""
Ninja Saga Offline - Control Center Launcher
Retro Ninja Saga themed desktop GUI launcher using Python standard library (tkinter).
Manages Caddy HTTPS (:443), Node.js Server (:8080), Flash Player, and Web Admin Panel
with live logs, 1-click restarts, and optional crash auto-recovery.
"""

import ctypes
import datetime
import json
import math
import os
import queue
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
import tkinter as tk
from tkinter import messagebox, scrolledtext

# ---------------------------------------------------------------------------
# Paths & Constants
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
SERVER_DIR = BASE_DIR / "server"
CADDY_EXE = BASE_DIR / "caddy.exe"
FLASH_EXE = BASE_DIR / "flashplayer_32_sa_debug.exe"
SERVER_ENTRY = SERVER_DIR / "index.js"
AMF_LOG_FILE = SERVER_DIR / "amf-log.txt"
TIME_DB_FILE = SERVER_DIR / "time-db.json"
ACCOUNTS_FILE = SERVER_DIR / "accounts.json"
ADMIN_URL = "http://ninjasaga.offline/admin"
ADMIN_FALLBACK_URL = "http://127.0.0.1:8080/admin"
PORTAL_URL = "http://ninjasaga.offline/"
MAX_FLASH_WINDOWS = 4

WIB_TZ = datetime.timezone(datetime.timedelta(hours=7))


def get_wib_season_info() -> tuple[str, str]:
    now_wib = datetime.datetime.now(WIB_TZ)
    clock_str = now_wib.strftime("%H:%M:%S WIB")
    season_str = "Season 01"
    try:
        if TIME_DB_FILE.exists():
            data = json.loads(TIME_DB_FILE.read_text(encoding="utf-8", errors="ignore"))
            s_num = int(data.get("currentSeason") or data.get("season_number") or 1)
            season_str = f"Season {s_num:02d}"
    except Exception:
        pass
    return clock_str, season_str


def load_accounts_list() -> list[dict]:
    try:
        if ACCOUNTS_FILE.exists():
            data = json.loads(ACCOUNTS_FILE.read_text(encoding="utf-8", errors="ignore"))
            if isinstance(data, list):
                return data
    except Exception:
        pass
    return []


def verify_account_login(username: str) -> dict | None:
    u = (username or "").strip().lower()
    if not u:
        return None
    for acc in load_accounts_list():
        if str(acc.get("username", "")).strip().lower() == u:
            return acc
    return None

def ensure_local_hosts():
    if os.name != "nt":
        return
    hosts_path = Path(r"C:\Windows\System32\drivers\etc\hosts")
    needed = [
        "ninjasaga.offline",
        "www.ninjasaga.offline",
        "cdn.ninjasaga.offline",
        "amf.ninjasaga.offline",
    ]
    try:
        lines = hosts_path.read_text(encoding="utf-8", errors="ignore").splitlines()
        # Hapus baris aktif www.ninjasaga.cc jika sempat ditambahkan agar NS CC online tetap lancar
        cleaned = [ln for ln in lines if ln.strip().lower() != "127.0.0.1 www.ninjasaga.cc"]
        joined_lower = "\n".join(cleaned).lower()
        missing = [d for d in needed if f"127.0.0.1 {d}" not in joined_lower and f"127.0.0.1\t{d}" not in joined_lower]
        if missing or len(cleaned) != len(lines):
            if missing:
                cleaned.append("")
                cleaned.append("# Ninja Saga Offline Local Domains")
                for d in missing:
                    cleaned.append(f"127.0.0.1 {d}")
            hosts_path.write_text("\n".join(cleaned).rstrip() + "\n", encoding="utf-8")
    except Exception:
        pass

CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0

# Retro Ninja Saga Color Palette
COLORS = {
    "bg_dark": "#160F0A",
    "bg_panel": "#241810",
    "bg_card": "#312015",
    "bg_card_hover": "#3D291B",
    "border_gold": "#C8922E",
    "border_dim": "#5A3D24",
    "gold": "#F5C242",
    "gold_soft": "#E3B866",
    "parchment": "#F4E3C1",
    "muted": "#B59C7A",
    "green": "#2EB872",
    "green_dark": "#1D7A4A",
    "red": "#E04F4F",
    "red_dark": "#9B2C2C",
    "blue": "#3B82F6",
    "blue_dark": "#2557A7",
    "amber": "#D97706",
    "amber_dark": "#9A5204",
    "purple": "#9B6DFF",
    "purple_dark": "#5B34B5",
    "cyan": "#22D3EE",
    "cyan_dark": "#0E7490",
    "crimson": "#DC2626",
    "crimson_dark": "#7F1D1D",
    "log_bg": "#0F0B08",
    "log_fg": "#E6D5B8",
}


# ---------------------------------------------------------------------------
# Windows Process & Port Helpers
# ---------------------------------------------------------------------------
def is_admin() -> bool:
    if os.name != "nt":
        return False
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def is_port_open(port: int, host: str = "127.0.0.1", timeout: float = 0.25) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def count_process_by_name(image_name: str) -> int:
    """Count running processes matching image_name via tasklist."""
    try:
        out = subprocess.check_output(
            ["tasklist", "/FI", f"IMAGENAME eq {image_name}", "/NH"],
            creationflags=CREATE_NO_WINDOW,
            text=True,
            stderr=subprocess.DEVNULL,
            timeout=3,
        )
        target = image_name.lower()
        return sum(1 for line in out.splitlines() if target in line.lower())
    except Exception:
        return 0


def kill_process_by_name(image_name: str) -> None:
    try:
        subprocess.run(
            ["taskkill", "/IM", image_name, "/T", "/F"],
            creationflags=CREATE_NO_WINDOW,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=5,
        )
    except Exception:
        pass


def kill_process_on_port(port: int) -> None:
    """Find and kill any process listening on the given TCP port using netstat."""
    try:
        out = subprocess.check_output(
            ["netstat", "-ano", "-p", "TCP"],
            creationflags=CREATE_NO_WINDOW,
            text=True,
            stderr=subprocess.DEVNULL,
            timeout=4,
        )
        pids = set()
        needle = f":{port}"
        for line in out.splitlines():
            parts = line.split()
            if len(parts) >= 5 and parts[0].upper() == "TCP":
                local_addr, state, pid = parts[1], parts[3].upper(), parts[4]
                if local_addr.endswith(needle) and state == "LISTENING" and pid.isdigit():
                    pids.add(pid)
        for pid in pids:
            subprocess.run(
                ["taskkill", "/PID", pid, "/T", "/F"],
                creationflags=CREATE_NO_WINDOW,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=4,
            )
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Styled Flat Button with Ninja Gold Hover Glow & Press Feedback
# ---------------------------------------------------------------------------
class NinjaButton(tk.Button):
    def __init__(self, master, bg_color, hover_color, fg_color="#FFFFFF", glow_color=None, **kwargs):
        self._bg = bg_color
        self._hover = hover_color
        self._glow = glow_color or COLORS["gold"]
        self._base_border = COLORS["border_dim"]
        super().__init__(
            master,
            bg=bg_color,
            fg=fg_color,
            activebackground=hover_color,
            activeforeground=fg_color,
            relief="flat",
            bd=0,
            cursor="hand2",
            highlightthickness=1,
            highlightbackground=self._base_border,
            highlightcolor=self._glow,
            **kwargs,
        )
        self.bind("<Enter>", self._on_enter)
        self.bind("<Leave>", self._on_leave)
        self.bind("<ButtonPress-1>", self._on_press)
        self.bind("<ButtonRelease-1>", self._on_release)

    def _on_enter(self, _event):
        if str(self["state"]) != "disabled":
            self.configure(bg=self._hover, highlightbackground=self._glow)

    def _on_leave(self, _event):
        if str(self["state"]) != "disabled":
            self.configure(bg=self._bg, highlightbackground=self._base_border)

    def _on_press(self, _event):
        if str(self["state"]) != "disabled":
            self.configure(bg=self._bg, highlightbackground=COLORS["parchment"])

    def _on_release(self, _event):
        if str(self["state"]) != "disabled":
            self.configure(bg=self._hover, highlightbackground=self._glow)


# ---------------------------------------------------------------------------
# Main Application
# ---------------------------------------------------------------------------
class NinjaSagaLauncher(tk.Tk):
    def __init__(self, autostart: bool = False):
        super().__init__()
        self.title("Ninja Saga Offline — Shinobi Control Center")
        self.geometry("1020x740")
        self.minsize(920, 650)
        self.configure(bg=COLORS["bg_dark"])

        # Center window on screen
        self.update_idletasks()
        sw = self.winfo_screenwidth()
        sh = self.winfo_screenheight()
        x = max(0, (sw - 1020) // 2)
        y = max(0, (sh - 740) // 2 - 20)
        self.geometry(f"1020x740+{x}+{y}")

        # Managed subprocess handles
        self.caddy_proc: subprocess.Popen | None = None
        self.node_proc: subprocess.Popen | None = None
        self.flash_proc: subprocess.Popen | None = None
        self.flash_procs: list[subprocess.Popen] = []

        # Desired running state (for crash watchdog)
        self.want_caddy = False
        self.want_node = False
        self._busy = False
        self._shutting_down = False
        self._start_time = time.time()

        # Ninja animation state
        self._shuriken_angle = 0.0
        self._pulse_phase = 0.0
        self._anim_tick = 0
        self.emblem_canvas: tk.Canvas | None = None
        self.login_emblem_canvas: tk.Canvas | None = None
        self.login_screen: tk.Frame | None = None
        self.dashboard_screen: tk.Frame | None = None

        # Thread-safe log queue & history
        self.log_queue: queue.Queue[tuple[str, str]] = queue.Queue()
        self.log_history: list[tuple[str, str]] = []
        self.log_filter = tk.StringVar(value="ALL")

        # Launch options & Account Auth state
        self.fb_uid_var = tk.StringVar(value="1")
        self.fb_name_var = tk.StringVar(value="aizakme")
        self.nocache_var = tk.StringVar(value="3")
        self.multi_win_var = tk.IntVar(value=2)
        self.auto_bump_nocache = tk.BooleanVar(value=True)
        self.auto_recover_var = tk.BooleanVar(value=True)
        self.login_user_var = tk.StringVar(value="aizakme")
        self.login_code_var = tk.StringVar(value="")
        self.logged_in_account: dict | None = None

        # Status state
        self.status_data = {
            "caddy": False,
            "node": False,
            "flash_count": 0,
        }

        self._build_ui()
        self.protocol("WM_DELETE_WINDOW", self.on_close)

        self.log("LAUNCHER", f"Ninja Saga Control Center siap (Multi-Window Live Mode aktif). Workspace: {BASE_DIR}")
        if not is_admin():
            self.log(
                "ERROR",
                "Tidak berjalan sebagai Administrator! Caddy mungkin gagal bind port 443. "
                "Jalankan lewat start-ninjasaga.bat.",
            )

        # Start background status poller, UI log drainer, & Ninja animation loop
        threading.Thread(target=self._status_poll_loop, daemon=True).start()
        self.after(100, self._drain_logs)
        self.after(500, self._refresh_status_ui)
        self.after(60, self._animate_ninja_fx)

        # Mulai Caddy & Node di background jika --autostart, namun tetap tampilkan Halaman Login dulu
        if autostart:
            def _warm_servers():
                self._start_caddy()
                self._start_node()
            self.after(350, lambda: self._run_async(_warm_servers))

    # -----------------------------------------------------------------------
    # UI Construction (Halaman 1: Login Screen -> Halaman 2: Dashboard)
    # -----------------------------------------------------------------------
    def _build_ui(self):
        # ====== HALAMAN 1: GERBANG LOGIN SHINOBI ======
        self.login_screen = tk.Frame(self, bg=COLORS["bg_dark"])
        self.login_screen.pack(fill="both", expand=True)

        # Top gold accent bar
        tk.Frame(self.login_screen, bg=COLORS["border_gold"], height=3).pack(fill="x", side="top")

        center_wrap = tk.Frame(self.login_screen, bg=COLORS["bg_dark"])
        center_wrap.place(relx=0.5, rely=0.49, anchor="center")

        # Animated large Shuriken emblem
        self.login_emblem_canvas = tk.Canvas(
            center_wrap, width=82, height=82, bg=COLORS["bg_dark"], highlightthickness=0
        )
        self.login_emblem_canvas.pack(pady=(0, 8))
        self._draw_shuriken(self.login_emblem_canvas, 41, 41, 30, angle_deg=0.0, pulse=0.5)

        tk.Label(
            center_wrap,
            text="NINJA SAGA OFFLINE",
            font=("Segoe UI", 22, "bold"),
            fg=COLORS["gold"],
            bg=COLORS["bg_dark"],
        ).pack()
        tk.Label(
            center_wrap,
            text="SHINOBI SERVER AUTHENTICATION  •  MULTI-ACCOUNT GATE",
            font=("Segoe UI", 9, "bold"),
            fg=COLORS["muted"],
            bg=COLORS["bg_dark"],
        ).pack(pady=(2, 16))

        login_card = tk.Frame(
            center_wrap,
            bg=COLORS["bg_panel"],
            highlightthickness=2,
            highlightbackground=COLORS["border_gold"],
            padx=28,
            pady=24,
        )
        login_card.pack()

        tk.Label(
            login_card,
            text="Masuk Cukup dengan Username Akun",
            font=("Segoe UI", 11, "bold"),
            fg=COLORS["parchment"],
            bg=COLORS["bg_panel"],
        ).pack(anchor="w", pady=(0, 14))

        tk.Label(
            login_card,
            text="Username Akun",
            font=("Segoe UI", 9, "bold"),
            fg=COLORS["gold_soft"],
            bg=COLORS["bg_panel"],
        ).pack(anchor="w")
        self.login_user_entry = tk.Entry(
            login_card,
            textvariable=self.login_user_var,
            width=36,
            bg=COLORS["log_bg"],
            fg=COLORS["gold"],
            insertbackground=COLORS["gold"],
            relief="flat",
            highlightthickness=1,
            highlightbackground=COLORS["border_gold"],
            font=("Consolas", 12, "bold"),
        )
        self.login_user_entry.pack(fill="x", ipady=8, pady=(5, 10))
        self.login_user_entry.bind("<Return>", lambda _e: self._do_launcher_login())

        self.login_err_lbl = tk.Label(
            login_card,
            text="",
            font=("Segoe UI", 9, "bold"),
            fg="#FCA5A5",
            bg=COLORS["bg_panel"],
        )
        self.login_err_lbl.pack(anchor="w", pady=(0, 8))

        NinjaButton(
            login_card,
            bg_color=COLORS["green_dark"],
            hover_color=COLORS["green"],
            glow_color=COLORS["gold"],
            text="🔓  LOGIN & MASUK CONTROL CENTER",
            font=("Segoe UI", 10, "bold"),
            padx=18,
            pady=10,
            command=self._do_launcher_login,
        ).pack(fill="x", pady=(2, 8))

        NinjaButton(
            login_card,
            bg_color=COLORS["blue_dark"],
            hover_color=COLORS["blue"],
            text="📋  PILIH CEPAT DARI 20 AKUN SHINOBI",
            font=("Segoe UI", 9, "bold"),
            padx=14,
            pady=8,
            command=self._open_accounts_picker,
        ).pack(fill="x")

        tk.Label(
            center_wrap,
            text="Akun Admin Utama: aizakme  •  Maksimal 4 Window Live PvP",
            font=("Consolas", 9),
            fg=COLORS["gold_soft"],
            bg=COLORS["bg_dark"],
        ).pack(pady=(14, 0))

        # ====== HALAMAN 2: DASHBOARD SHINOBI CONTROL CENTER ======
        self.dashboard_screen = tk.Frame(self, bg=COLORS["bg_dark"])

        # 1. Header Banner
        header = tk.Frame(self.dashboard_screen, bg=COLORS["bg_panel"], height=74)
        header.pack(fill="x", side="top")
        header.pack_propagate(False)

        # Gold bottom accent line on header
        tk.Frame(self.dashboard_screen, bg=COLORS["border_gold"], height=2).pack(fill="x", side="top")

        # Animated Emblem Canvas (Rotating Shuriken + Chakra Aura)
        self.emblem_canvas = tk.Canvas(header, width=54, height=54, bg=COLORS["bg_panel"], highlightthickness=0)
        self.emblem_canvas.pack(side="left", padx=(16, 10), pady=10)
        self._draw_shuriken(self.emblem_canvas, 27, 27, 19, angle_deg=0.0, pulse=0.5)

        title_box = tk.Frame(header, bg=COLORS["bg_panel"])
        title_box.pack(side="left", pady=10)
        tk.Label(
            title_box,
            text="NINJA SAGA OFFLINE",
            font=("Segoe UI", 16, "bold"),
            fg=COLORS["gold"],
            bg=COLORS["bg_panel"],
        ).pack(anchor="w")
        tk.Label(
            title_box,
            text="Shinobi Control Center  •  Multi-Window Live, HTTPS, Node AMF & Admin Panel",
            font=("Segoe UI", 9),
            fg=COLORS["muted"],
            bg=COLORS["bg_panel"],
        ).pack(anchor="w")

        # Right side of header: Season + WIB Clock + Admin badge + Uptime
        right_hdr = tk.Frame(header, bg=COLORS["bg_panel"])
        right_hdr.pack(side="right", padx=16)

        badges_row = tk.Frame(right_hdr, bg=COLORS["bg_panel"])
        badges_row.pack(anchor="e")

        wib_clock, season_lbl = get_wib_season_info()
        self.season_badge = tk.Label(
            badges_row,
            text=f" ⚔ {season_lbl} • {wib_clock} ",
            font=("Consolas", 8, "bold"),
            fg=COLORS["gold"],
            bg=COLORS["bg_card"],
            highlightthickness=1,
            highlightbackground=COLORS["border_gold"],
            padx=7,
            pady=3,
        )
        self.season_badge.pack(side="left", padx=(0, 8))

        admin_ok = is_admin()
        tk.Label(
            badges_row,
            text=" ADMIN ✓ " if admin_ok else " NON-ADMIN ⚠ ",
            font=("Segoe UI", 8, "bold"),
            fg="#FFFFFF",
            bg=COLORS["green_dark"] if admin_ok else COLORS["red_dark"],
            padx=6,
            pady=3,
        ).pack(side="left")

        self.uptime_lbl = tk.Label(
            right_hdr,
            text="Uptime: 00:00:00",
            font=("Consolas", 9),
            fg=COLORS["gold_soft"],
            bg=COLORS["bg_panel"],
        )
        self.uptime_lbl.pack(anchor="e", pady=(5, 0))

        # Main Content Container
        main = tk.Frame(self.dashboard_screen, bg=COLORS["bg_dark"])
        main.pack(fill="both", expand=True, padx=14, pady=12)

        # 2. Service Status Cards (3 columns)
        cards_row = tk.Frame(main, bg=COLORS["bg_dark"])
        cards_row.pack(fill="x", pady=(0, 10))
        cards_row.columnconfigure(0, weight=1, uniform="card")
        cards_row.columnconfigure(1, weight=1, uniform="card")
        cards_row.columnconfigure(2, weight=1, uniform="card")

        self.caddy_card = self._create_service_card(
            cards_row,
            col=0,
            title="Caddy HTTPS Proxy",
            subtitle="Port 443 • cdn.ninjasaga.offline",
            on_start=lambda: self._run_async(self._start_caddy),
            on_restart=lambda: self._run_async(self._restart_caddy),
            on_stop=lambda: self._run_async(self._stop_caddy),
        )
        self.node_card = self._create_service_card(
            cards_row,
            col=1,
            title="Node.js + Live PvP",
            subtitle="Port 8080 / 9191 • AMF, Admin & Arena",
            on_start=lambda: self._run_async(self._start_node),
            on_restart=lambda: self._run_async(self._restart_node),
            on_stop=lambda: self._run_async(self._stop_node),
        )
        self.flash_card = self._create_service_card(
            cards_row,
            col=2,
            title="Adobe Flash Player",
            subtitle=f"SA Debug 32 • Maks {MAX_FLASH_WINDOWS} Window",
            on_start=lambda: self._run_async(self._launch_flash),
            on_restart=lambda: self._run_async(self._restart_flash),
            on_stop=lambda: self._run_async(self._stop_flash),
            start_label="Launch",
        )

        # 3. Master Quick Actions Bar (5-Column Uniform Grid — Simetris & Rapih)
        action_bar = tk.Frame(
            main,
            bg=COLORS["bg_panel"],
            highlightthickness=1,
            highlightbackground=COLORS["border_dim"],
            padx=10,
            pady=9,
        )
        action_bar.pack(fill="x", pady=(0, 10))
        for col_i in range(5):
            action_bar.columnconfigure(col_i, weight=1, uniform="act")

        self.btn_start_all = NinjaButton(
            action_bar,
            bg_color=COLORS["green_dark"],
            hover_color=COLORS["green"],
            text="▶  START ALL",
            font=("Segoe UI", 9, "bold"),
            pady=8,
            command=self.start_all,
        )
        self.btn_start_all.grid(row=0, column=0, sticky="ew", padx=(0, 6))

        self.btn_restart_all = NinjaButton(
            action_bar,
            bg_color=COLORS["amber_dark"],
            hover_color=COLORS["amber"],
            text="🔄  RESTART ALL",
            font=("Segoe UI", 9, "bold"),
            pady=8,
            command=self.restart_all,
        )
        self.btn_restart_all.grid(row=0, column=1, sticky="ew", padx=3)

        self.btn_restart_game = NinjaButton(
            action_bar,
            bg_color="#6B4423",
            hover_color="#8C5A2B",
            text="🎮  RESTART GAME",
            font=("Segoe UI", 9, "bold"),
            pady=8,
            command=lambda: self._run_async(self._restart_flash),
        )
        self.btn_restart_game.grid(row=0, column=2, sticky="ew", padx=3)

        self.btn_admin = NinjaButton(
            action_bar,
            bg_color=COLORS["blue_dark"],
            hover_color=COLORS["blue"],
            text="🛠  ADMIN PANEL",
            font=("Segoe UI", 9, "bold"),
            pady=8,
            command=self.open_admin_panel,
        )
        self.btn_admin.grid(row=0, column=3, sticky="ew", padx=3)

        self.btn_stop_all = NinjaButton(
            action_bar,
            bg_color=COLORS["red_dark"],
            hover_color=COLORS["red"],
            text="⏹  STOP ALL",
            font=("Segoe UI", 9, "bold"),
            pady=8,
            command=self.stop_all,
        )
        self.btn_stop_all.grid(row=0, column=4, sticky="ew", padx=(6, 0))

        # 3b. Multi-Window Shinobi Panel (Live Multi-Character Support)
        multi_bar = tk.Frame(
            main,
            bg=COLORS["bg_panel"],
            highlightthickness=1,
            highlightbackground=COLORS["border_gold"],
            padx=10,
            pady=8,
        )
        multi_bar.pack(fill="x", pady=(0, 10))

        tk.Label(
            multi_bar,
            text="⚔ MULTI-WINDOW LIVE:",
            font=("Segoe UI", 9, "bold"),
            fg=COLORS["gold"],
            bg=COLORS["bg_panel"],
        ).pack(side="left", padx=(0, 8))

        # Window count selector pills (1..5)
        pill_box = tk.Frame(multi_bar, bg=COLORS["bg_panel"])
        pill_box.pack(side="left", padx=(0, 10))
        for n in range(1, MAX_FLASH_WINDOWS + 1):
            tk.Radiobutton(
                pill_box,
                text=f"{n}x",
                variable=self.multi_win_var,
                value=n,
                indicatoron=False,
                bg=COLORS["bg_card"],
                fg=COLORS["parchment"],
                selectcolor=COLORS["border_gold"],
                activebackground=COLORS["bg_card_hover"],
                activeforeground="#000000",
                font=("Consolas", 9, "bold"),
                bd=0,
                padx=8,
                pady=3,
                cursor="hand2",
                command=self._update_multi_btn_label,
            ).pack(side="left", padx=2)

        self.btn_launch_multi = NinjaButton(
            multi_bar,
            bg_color=COLORS["purple_dark"],
            hover_color=COLORS["purple"],
            glow_color=COLORS["cyan"],
            text="⚡ BUKA 2 WIN",
            font=("Segoe UI", 9, "bold"),
            padx=9,
            pady=5,
            command=self.launch_multi_windows,
        )
        self.btn_launch_multi.pack(side="left", padx=(0, 6))

        self.btn_add_window = NinjaButton(
            multi_bar,
            bg_color=COLORS["cyan_dark"],
            hover_color=COLORS["cyan"],
            fg_color="#FFFFFF",
            glow_color=COLORS["gold"],
            text="➕ +1 WINDOW",
            font=("Segoe UI", 9, "bold"),
            padx=9,
            pady=5,
            command=lambda: self._run_async(self._launch_extra_window),
        )
        self.btn_add_window.pack(side="left", padx=(0, 6))

        self.btn_close_all_flash = NinjaButton(
            multi_bar,
            bg_color=COLORS["crimson_dark"],
            hover_color=COLORS["crimson"],
            text="✖ TUTUP SEMUA",
            font=("Segoe UI", 9, "bold"),
            padx=9,
            pady=5,
            command=lambda: self._run_async(self._stop_flash),
        )
        self.btn_close_all_flash.pack(side="left")

        self.active_win_badge = tk.Label(
            multi_bar,
            text=f" ○ 0 / {MAX_FLASH_WINDOWS} WIN ",
            font=("Consolas", 8, "bold"),
            fg=COLORS["muted"],
            bg=COLORS["bg_card"],
            highlightthickness=1,
            highlightbackground=COLORS["border_dim"],
            padx=7,
            pady=4,
        )
        self.active_win_badge.pack(side="right")

        # 3c. Active Authenticated Account Strip (di dalam Dashboard)
        auth_bar = tk.Frame(
            main,
            bg=COLORS["bg_card"],
            highlightthickness=1,
            highlightbackground=COLORS["border_gold"],
            padx=10,
            pady=7,
        )
        auth_bar.pack(fill="x", pady=(0, 8))

        self.auth_status_badge = tk.Label(
            auth_bar,
            text=" 🔒 BELUM LOGIN ",
            font=("Consolas", 9, "bold"),
            fg="#FECACA",
            bg=COLORS["red_dark"],
            padx=10,
            pady=4,
        )
        self.auth_status_badge.pack(side="left")

        NinjaButton(
            auth_bar,
            bg_color=COLORS["crimson_dark"],
            hover_color=COLORS["crimson"],
            text="🚪 LOGOUT",
            font=("Segoe UI", 8, "bold"),
            padx=10,
            pady=4,
            command=self._do_launcher_logout,
        ).pack(side="right", padx=(6, 0))

        NinjaButton(
            auth_bar,
            bg_color=COLORS["blue_dark"],
            hover_color=COLORS["blue"],
            text="🔄 GANTI AKUN (20 AKUN)",
            font=("Segoe UI", 8, "bold"),
            padx=10,
            pady=4,
            command=self._open_accounts_picker,
        ).pack(side="right")

        # 4. Launch Settings Strip
        opts_bar = tk.Frame(
            main,
            bg=COLORS["bg_card"],
            highlightthickness=1,
            highlightbackground=COLORS["border_dim"],
            padx=10,
            pady=6,
        )
        opts_bar.pack(fill="x", pady=(0, 10))

        self._add_labeled_entry(opts_bar, "nocache:", self.nocache_var, width=5)

        tk.Checkbutton(
            opts_bar,
            text="Auto +1 nocache",
            variable=self.auto_bump_nocache,
            bg=COLORS["bg_card"],
            fg=COLORS["parchment"],
            selectcolor=COLORS["bg_dark"],
            activebackground=COLORS["bg_card"],
            activeforeground=COLORS["gold"],
            font=("Segoe UI", 9),
        ).pack(side="left", padx=(12, 8))

        tk.Checkbutton(
            opts_bar,
            text="Auto-Restart Server jika Crash",
            variable=self.auto_recover_var,
            bg=COLORS["bg_card"],
            fg=COLORS["gold_soft"],
            selectcolor=COLORS["bg_dark"],
            activebackground=COLORS["bg_card"],
            activeforeground=COLORS["gold"],
            font=("Segoe UI", 9),
        ).pack(side="left", padx=(4, 0))

        self.busy_lbl = tk.Label(
            opts_bar,
            text="Siap",
            font=("Segoe UI", 9, "italic"),
            fg=COLORS["muted"],
            bg=COLORS["bg_card"],
        )
        self.busy_lbl.pack(side="right")

        # 5. Live Console Section
        console_frame = tk.Frame(
            main,
            bg=COLORS["bg_panel"],
            highlightthickness=1,
            highlightbackground=COLORS["border_dim"],
        )
        console_frame.pack(fill="both", expand=True)

        console_hdr = tk.Frame(console_frame, bg=COLORS["bg_panel"], padx=10, pady=6)
        console_hdr.pack(fill="x")

        tk.Label(
            console_hdr,
            text="LIVE SERVER CONSOLE",
            font=("Segoe UI", 9, "bold"),
            fg=COLORS["gold"],
            bg=COLORS["bg_panel"],
        ).pack(side="left")

        # Filter pills
        filter_box = tk.Frame(console_hdr, bg=COLORS["bg_panel"])
        filter_box.pack(side="left", padx=(16, 0))
        for tag in ("ALL", "NODE", "CADDY", "LAUNCHER"):
            tk.Radiobutton(
                filter_box,
                text=tag,
                variable=self.log_filter,
                value=tag,
                indicatoron=False,
                bg=COLORS["bg_card"],
                fg=COLORS["parchment"],
                selectcolor=COLORS["border_gold"],
                activebackground=COLORS["bg_card_hover"],
                activeforeground="#000000",
                font=("Segoe UI", 8, "bold"),
                bd=0,
                padx=8,
                pady=2,
                cursor="hand2",
                command=self._rerender_logs,
            ).pack(side="left", padx=2)

        # Utility buttons on console header
        NinjaButton(
            console_hdr,
            bg_color=COLORS["bg_card"],
            hover_color=COLORS["bg_card_hover"],
            fg_color=COLORS["parchment"],
            text="Clear",
            font=("Segoe UI", 8),
            padx=8,
            pady=2,
            command=self.clear_logs,
        ).pack(side="right", padx=(6, 0))

        NinjaButton(
            console_hdr,
            bg_color=COLORS["bg_card"],
            hover_color=COLORS["bg_card_hover"],
            fg_color=COLORS["parchment"],
            text="Buka amf-log.txt",
            font=("Segoe UI", 8),
            padx=8,
            pady=2,
            command=self.open_amf_log,
        ).pack(side="right", padx=(6, 0))

        NinjaButton(
            console_hdr,
            bg_color=COLORS["bg_card"],
            hover_color=COLORS["bg_card_hover"],
            fg_color=COLORS["parchment"],
            text="Buka Folder",
            font=("Segoe UI", 8),
            padx=8,
            pady=2,
            command=lambda: os.startfile(str(BASE_DIR)),
        ).pack(side="right")

        self.log_text = scrolledtext.ScrolledText(
            console_frame,
            bg=COLORS["log_bg"],
            fg=COLORS["log_fg"],
            insertbackground=COLORS["gold"],
            font=("Consolas", 9),
            relief="flat",
            bd=6,
            state="disabled",
            wrap="word",
        )
        self.log_text.pack(fill="both", expand=True)

        # Tag colors
        self.log_text.tag_config("TIME", foreground="#7A6A58")
        self.log_text.tag_config("LAUNCHER", foreground=COLORS["gold"])
        self.log_text.tag_config("NODE", foreground="#5CE1E6")
        self.log_text.tag_config("CADDY", foreground=COLORS["purple"])
        self.log_text.tag_config("ERROR", foreground="#FF6B6B")
        self.log_text.tag_config("OK", foreground="#4ADE80")

    def _update_multi_btn_label(self):
        n = int(self.multi_win_var.get() or 2)
        self.btn_launch_multi.configure(text=f"⚡ BUKA {n} WIN")

    def _draw_shuriken(self, canvas: tk.Canvas, cx: int, cy: int, r: int, angle_deg: float = 0.0, pulse: float = 0.5):
        canvas.delete("all")
        rad0 = math.radians(angle_deg)
        # Outer pulsing chakra ring
        aura_r = r + 3 + pulse * 2.0
        aura_color = COLORS["gold"] if pulse > 0.65 else COLORS["border_gold"]
        canvas.create_oval(
            cx - aura_r, cy - aura_r, cx + aura_r, cy + aura_r,
            outline=aura_color, width=2,
        )
        # 4-point rotated shuriken polygon
        pts = []
        inner_r = r * 0.34
        for i in range(8):
            ang = rad0 + i * (math.pi / 4.0)
            rad = r if i % 2 == 0 else inner_r
            pts.extend([cx + math.cos(ang) * rad, cy + math.sin(ang) * rad])
        canvas.create_polygon(pts, fill=COLORS["gold"], outline="#8C5A00", width=1)
        canvas.create_oval(
            cx - 4, cy - 4, cx + 4, cy + 4,
            fill=COLORS["bg_panel"], outline=COLORS["border_gold"], width=1,
        )

    def _animate_ninja_fx(self):
        if self._shutting_down:
            return
        self._anim_tick += 1
        # Faster ninja spin when busy/launching, smooth steady spin when idle
        step = 11.0 if self._busy else (3.5 if self.status_data["node"] else 1.4)
        self._shuriken_angle = (self._shuriken_angle + step) % 360.0
        self._pulse_phase = (self._pulse_phase + 0.14) % (2.0 * math.pi)
        pulse = 0.5 + 0.5 * math.sin(self._pulse_phase)

        if self.logged_in_account is None:
            if self.login_emblem_canvas is not None:
                self._draw_shuriken(self.login_emblem_canvas, 41, 41, 30, angle_deg=self._shuriken_angle, pulse=pulse)
        elif self.emblem_canvas is not None:
            self._draw_shuriken(self.emblem_canvas, 27, 27, 19, angle_deg=self._shuriken_angle, pulse=pulse)

        self.after(45, self._animate_ninja_fx)

    def _add_labeled_entry(self, parent, label_text: str, var: tk.StringVar, width: int):
        tk.Label(
            parent,
            text=label_text,
            font=("Segoe UI", 9, "bold"),
            fg=COLORS["gold_soft"],
            bg=COLORS["bg_card"],
        ).pack(side="left", padx=(0, 4))
        tk.Entry(
            parent,
            textvariable=var,
            width=width,
            bg=COLORS["log_bg"],
            fg=COLORS["parchment"],
            insertbackground=COLORS["gold"],
            relief="flat",
            highlightthickness=1,
            highlightbackground=COLORS["border_dim"],
            font=("Consolas", 9),
        ).pack(side="left", padx=(0, 10))

    def _create_service_card(
        self,
        parent,
        col: int,
        title: str,
        subtitle: str,
        on_start,
        on_restart,
        on_stop,
        start_label: str = "Start",
    ) -> dict:
        pad = (0, 8) if col < 2 else (0, 0)
        card = tk.Frame(
            parent,
            bg=COLORS["bg_card"],
            highlightthickness=1,
            highlightbackground=COLORS["border_dim"],
            padx=12,
            pady=10,
        )
        card.grid(row=0, column=col, sticky="nsew", padx=pad)

        top = tk.Frame(card, bg=COLORS["bg_card"])
        top.pack(fill="x")

        tk.Label(
            top,
            text=title,
            font=("Segoe UI", 10, "bold"),
            fg=COLORS["parchment"],
            bg=COLORS["bg_card"],
        ).pack(side="left")

        badge = tk.Label(
            top,
            text="● OFFLINE",
            font=("Segoe UI", 8, "bold"),
            fg="#FFFFFF",
            bg=COLORS["red_dark"],
            padx=7,
            pady=2,
        )
        badge.pack(side="right")

        tk.Label(
            card,
            text=subtitle,
            font=("Segoe UI", 8),
            fg=COLORS["muted"],
            bg=COLORS["bg_card"],
        ).pack(anchor="w", pady=(2, 8))

        btn_row = tk.Frame(card, bg=COLORS["bg_card"])
        btn_row.pack(fill="x")

        NinjaButton(
            btn_row,
            bg_color=COLORS["green_dark"],
            hover_color=COLORS["green"],
            text=start_label,
            font=("Segoe UI", 8, "bold"),
            padx=8,
            pady=3,
            command=on_start,
        ).pack(side="left", padx=(0, 5))

        NinjaButton(
            btn_row,
            bg_color=COLORS["amber_dark"],
            hover_color=COLORS["amber"],
            text="Restart",
            font=("Segoe UI", 8, "bold"),
            padx=8,
            pady=3,
            command=on_restart,
        ).pack(side="left", padx=(0, 5))

        NinjaButton(
            btn_row,
            bg_color=COLORS["red_dark"],
            hover_color=COLORS["red"],
            text="Stop",
            font=("Segoe UI", 8, "bold"),
            padx=8,
            pady=3,
            command=on_stop,
        ).pack(side="left")

        return {"frame": card, "badge": badge}

    # -----------------------------------------------------------------------
    # Logging
    # -----------------------------------------------------------------------
    def log(self, source: str, message: str):
        ts = datetime.datetime.now().strftime("%H:%M:%S")
        self.log_queue.put((source, f"[{ts}] [{source}] {message.rstrip()}"))

    def _drain_logs(self):
        flushed = False
        while not self.log_queue.empty():
            try:
                source, line = self.log_queue.get_nowait()
            except queue.Empty:
                break
            self.log_history.append((source, line))
            if len(self.log_history) > 1500:
                self.log_history = self.log_history[-1000:]
            if self._matches_filter(source):
                self._append_log_line(source, line)
                flushed = True
        if flushed:
            self.log_text.see("end")
        if not self._shutting_down:
            self.after(120, self._drain_logs)

    def _matches_filter(self, source: str) -> bool:
        flt = self.log_filter.get()
        if flt == "ALL":
            return True
        if flt == "LAUNCHER":
            return source in ("LAUNCHER", "ERROR", "OK")
        return source == flt

    def _append_log_line(self, source: str, line: str):
        self.log_text.configure(state="normal")
        tag = source if source in ("LAUNCHER", "NODE", "CADDY", "ERROR", "OK") else "LAUNCHER"
        # Split timestamp prefix for softer color
        if line.startswith("[") and len(line) > 10 and line[9] == "]":
            self.log_text.insert("end", line[:11], "TIME")
            self.log_text.insert("end", line[11:] + "\n", tag)
        else:
            self.log_text.insert("end", line + "\n", tag)
        self.log_text.configure(state="disabled")

    def _rerender_logs(self):
        self.log_text.configure(state="normal")
        self.log_text.delete("1.0", "end")
        for source, line in self.log_history:
            if self._matches_filter(source):
                tag = source if source in ("LAUNCHER", "NODE", "CADDY", "ERROR", "OK") else "LAUNCHER"
                if line.startswith("[") and len(line) > 10 and line[9] == "]":
                    self.log_text.insert("end", line[:11], "TIME")
                    self.log_text.insert("end", line[11:] + "\n", tag)
                else:
                    self.log_text.insert("end", line + "\n", tag)
        self.log_text.configure(state="disabled")
        self.log_text.see("end")

    def clear_logs(self):
        self.log_history.clear()
        self.log_text.configure(state="normal")
        self.log_text.delete("1.0", "end")
        self.log_text.configure(state="disabled")

    def open_amf_log(self):
        if AMF_LOG_FILE.exists():
            os.startfile(str(AMF_LOG_FILE))
        else:
            messagebox.showinfo("Info", f"File log belum ada:\n{AMF_LOG_FILE}")

    def _stream_pipe(self, proc: subprocess.Popen, source: str):
        if not proc.stdout:
            return
        try:
            for raw in iter(proc.stdout.readline, ""):
                if not raw:
                    break
                line = raw.strip()
                if line:
                    self.log(source, line)
        except Exception:
            pass

    # -----------------------------------------------------------------------
    # Process Controls
    # -----------------------------------------------------------------------
    def _set_busy(self, text: str, busy: bool):
        self._busy = busy
        self.after(0, lambda: self.busy_lbl.configure(text=text))

    def _run_async(self, fn):
        if self._busy:
            self.log("LAUNCHER", "Masih memproses perintah sebelumnya, tunggu sebentar...")
            return

        def worker():
            try:
                fn()
            except Exception as exc:
                self.log("ERROR", f"Terjadi kesalahan: {exc}")
            finally:
                self._set_busy("Siap", False)

        threading.Thread(target=worker, daemon=True).start()

    def _build_game_url(self) -> str:
        uid = self.fb_uid_var.get().strip() or "1"
        name = self.fb_name_var.get().strip() or "Player"
        nocache = self.nocache_var.get().strip() or "3"
        return (
            f"https://cdn.ninjasaga.offline/ninja_saga.swf"
            f"?fb_uid={uid}%26fb_name={name}%26time=0&fb_name={name}&nocache={nocache}"
        )

    def _bump_nocache_if_enabled(self):
        if not self.auto_bump_nocache.get():
            return
        try:
            val = int(self.nocache_var.get().strip())
            new_val = str(val + 1)
        except ValueError:
            new_val = str(int(time.time()) % 10000)
        self.after(0, lambda: self.nocache_var.set(new_val))
        # Give Tk a tiny moment or just read new_val cleanly
        return new_val

    def _start_caddy(self):
        ensure_local_hosts()
        self._set_busy("Menjalankan Caddy...", True)
        self.want_caddy = True
        if not CADDY_EXE.exists():
            self.log("ERROR", f"caddy.exe tidak ditemukan di {CADDY_EXE}")
            return
        if is_port_open(443) or count_process_by_name("caddy.exe") > 0:
            self.log("LAUNCHER", "Caddy sudah berjalan di port 443.")
            return
        self.log("LAUNCHER", "Menjalankan Caddy (HTTPS :443)...")
        self.caddy_proc = subprocess.Popen(
            [str(CADDY_EXE), "run"],
            cwd=str(BASE_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=CREATE_NO_WINDOW,
        )
        threading.Thread(target=self._stream_pipe, args=(self.caddy_proc, "CADDY"), daemon=True).start()
        for _ in range(20):
            if is_port_open(443):
                self.log("OK", "Caddy HTTPS aktif di port 443.")
                return
            time.sleep(0.2)
        self.log("LAUNCHER", "Caddy dijalankan (menunggu port 443).")

    def _stop_caddy(self):
        self._set_busy("Menghentikan Caddy...", True)
        self.want_caddy = False
        self.log("LAUNCHER", "Menghentikan Caddy...")
        if self.caddy_proc and self.caddy_proc.poll() is None:
            try:
                self.caddy_proc.terminate()
                self.caddy_proc.wait(timeout=2)
            except Exception:
                pass
        self.caddy_proc = None
        kill_process_by_name("caddy.exe")
        time.sleep(0.3)
        self.log("LAUNCHER", "Caddy dihentikan.")

    def _restart_caddy(self):
        self._stop_caddy()
        time.sleep(0.3)
        self._start_caddy()

    def _start_node(self):
        self._set_busy("Menjalankan Node.js Server...", True)
        self.want_node = True
        if not SERVER_ENTRY.exists():
            self.log("ERROR", f"server/index.js tidak ditemukan di {SERVER_ENTRY}")
            return
        if is_port_open(8080):
            self.log("LAUNCHER", "Node.js Server sudah berjalan di port 8080.")
            return
        self.log("LAUNCHER", "Menjalankan Node.js Server (port 8080)...")
        self.node_proc = subprocess.Popen(
            ["node", "index.js"],
            cwd=str(SERVER_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=CREATE_NO_WINDOW,
        )
        threading.Thread(target=self._stream_pipe, args=(self.node_proc, "NODE"), daemon=True).start()
        for _ in range(25):
            if is_port_open(8080):
                self.log("OK", "Node.js Server aktif di port 8080.")
                return
            time.sleep(0.2)
        self.log("ERROR", "Node.js Server belum merespons di port 8080. Cek log di atas.")

    def _stop_node(self):
        self._set_busy("Menghentikan Node.js Server...", True)
        self.want_node = False
        self.log("LAUNCHER", "Menghentikan Node.js Server (port 8080)...")
        if self.node_proc and self.node_proc.poll() is None:
            try:
                self.node_proc.terminate()
                self.node_proc.wait(timeout=2)
            except Exception:
                pass
        self.node_proc = None
        kill_process_on_port(8080)
        time.sleep(0.3)
        self.log("LAUNCHER", "Node.js Server dihentikan.")

    def _restart_node(self):
        self._stop_node()
        time.sleep(0.3)
        self._start_node()

    def _show_dashboard_screen(self):
        if self.login_screen is not None:
            self.login_screen.pack_forget()
        if self.dashboard_screen is not None:
            self.dashboard_screen.pack(fill="both", expand=True)

    def _show_login_screen(self):
        if self.dashboard_screen is not None:
            self.dashboard_screen.pack_forget()
        if self.login_screen is not None:
            self.login_screen.pack(fill="both", expand=True)

    def _do_launcher_login(self):
        user = self.login_user_var.get().strip()
        acc = verify_account_login(user)
        if not acc:
            msg = f"Username '{user}' tidak ditemukan! (Contoh: aizakme, jounin_jg)"
            if hasattr(self, "login_err_lbl"):
                self.login_err_lbl.configure(text="⚠ " + msg)
            self.log("ERROR", f"Login gagal untuk '{user}'.")
            return
        if hasattr(self, "login_err_lbl"):
            self.login_err_lbl.configure(text="")
        self.logged_in_account = acc
        self.fb_uid_var.set(str(acc.get("id", 1)))
        self.fb_name_var.set(str(acc.get("username", "aizakme")))
        slots = len(acc.get("character_ids") or [])
        role_txt = "ADMIN" if acc.get("role") == "admin" else "EMBLEM"
        self.auth_status_badge.configure(
            text=f" ✅ AKUN AKTIF: {acc.get('username')} (#{acc.get('id')} • {role_txt} • {slots}/6 Char) ",
            fg="#FFFFFF",
            bg=COLORS["green_dark"],
        )
        self._show_dashboard_screen()
        self.log("OK", f"Login berhasil! Masuk sebagai {acc.get('display_name') or acc.get('username')} (Akun #{acc.get('id')}, {slots}/6 karakter).")

    def _do_launcher_logout(self):
        self.logged_in_account = None
        if hasattr(self, "login_err_lbl"):
            self.login_err_lbl.configure(text="")
        self.auth_status_badge.configure(
            text=" 🔒 BELUM LOGIN ",
            fg="#FECACA",
            bg=COLORS["red_dark"],
        )
        self._show_login_screen()
        self.log("LAUNCHER", "Logout berhasil — kembali ke Halaman Login Shinobi.")

    def _open_accounts_picker(self):
        accounts = load_accounts_list()
        if not accounts:
            messagebox.showinfo("Daftar Akun", "File server/accounts.json belum ditemukan. Jalankan Node.js Server dulu.")
            return
        win = tk.Toplevel(self)
        win.title("Daftar 20 Akun Shinobi (Klik 2x untuk Langsung Login)")
        win.geometry("600x460")
        win.configure(bg=COLORS["bg_dark"])
        win.transient(self)

        tk.Label(
            win,
            text="📋 DAFTAR 20 AKUN SHINOBI (KLIK 2x UNTUK LOGIN)",
            font=("Segoe UI", 11, "bold"),
            fg=COLORS["gold"],
            bg=COLORS["bg_panel"],
            pady=10,
        ).pack(fill="x")

        lb = tk.Listbox(
            win,
            bg=COLORS["log_bg"],
            fg=COLORS["parchment"],
            selectbackground=COLORS["border_gold"],
            selectforeground="#000000",
            font=("Consolas", 10),
            bd=0,
            highlightthickness=1,
            highlightbackground=COLORS["border_dim"],
        )
        lb.pack(fill="both", expand=True, padx=12, pady=10)

        for a in accounts:
            slots = len(a.get("character_ids") or [])
            role = "ADMIN " if a.get("role") == "admin" else "EMBLEM"
            disp = str(a.get("display_name") or a.get("username") or "")[:22]
            lb.insert(
                "end",
                f" #{int(a.get('id', 0)):02d} | {str(a.get('username','')):<14} | {disp:<22} | {role} | {slots}/6 Char",
            )

        def pick(_evt=None):
            sel = lb.curselection()
            if not sel:
                return
            acc = accounts[sel[0]]
            self.login_user_var.set(str(acc.get("username", "")))
            win.destroy()
            self._do_launcher_login()

        lb.bind("<Double-Button-1>", pick)
        NinjaButton(
            win,
            bg_color=COLORS["green_dark"],
            hover_color=COLORS["green"],
            text="🔓 PILIH & LOGIN AKUN INI",
            font=("Segoe UI", 9, "bold"),
            padx=14,
            pady=7,
            command=pick,
        ).pack(pady=(0, 12))

    def _launch_flash(self, bumped_nocache: str | None = None, window_label: str = ""):
        if not self.logged_in_account:
            self.log("ERROR", "Harap LOGIN dulu dengan Username akun sebelum membuka Flash Player!")
            self.after(0, lambda: messagebox.showwarning(
                "Login Diperlukan",
                "Silakan login terlebih dahulu dengan Username akun Anda.\n\n"
                "Tip: Klik tombol '📋 PILIH CEPAT DARI 20 AKUN' untuk memilih akun langsung!",
            ))
            return
        self._set_busy("Membuka Flash Player...", True)
        if not FLASH_EXE.exists():
            self.log("ERROR", f"flashplayer_32_sa_debug.exe tidak ditemukan di {FLASH_EXE}")
            return
        uid = str(self.logged_in_account.get("id", 1))
        name = str(self.logged_in_account.get("username", "aizakme"))
        nocache = bumped_nocache if bumped_nocache is not None else (self.nocache_var.get().strip() or "3")
        url = f"https://cdn.ninjasaga.offline/ninja_saga.swf?fb_uid={uid}%26fb_name={name}%26time=0&fb_name={name}&nocache={nocache}"
        lbl = f" ({window_label})" if window_label else ""
        self.log("LAUNCHER", f"Membuka Flash Player{lbl} sebagai Akun #{uid} ({name}) → nocache={nocache}")
        proc = subprocess.Popen(
            [str(FLASH_EXE), url],
            cwd=str(BASE_DIR),
        )
        self.flash_proc = proc
        self.flash_procs = [p for p in self.flash_procs if p.poll() is None]
        self.flash_procs.append(proc)
        self.log("OK", f"Flash Player{lbl} berhasil dibuka untuk akun '{name}'!")

    def _launch_extra_window(self):
        cur = count_process_by_name("flashplayer_32_sa_debug.exe")
        if cur >= MAX_FLASH_WINDOWS:
            self.log("ERROR", f"Batas maksimal {MAX_FLASH_WINDOWS} window Flash Player sudah tercapai!")
            return
        if not is_port_open(443):
            self._start_caddy()
        if not is_port_open(8080):
            self._start_node()
            time.sleep(0.3)
        self._launch_flash(window_label=f"Window #{cur + 1}")

    def launch_multi_windows(self):
        target_count = max(1, min(MAX_FLASH_WINDOWS, int(self.multi_win_var.get() or 2)))

        def task():
            self.log("LAUNCHER", f"=== MULTI-WINDOW LIVE: Membuka {target_count} jendela Flash Player ===")
            if not is_port_open(443):
                self._start_caddy()
            if not is_port_open(8080):
                self._start_node()
                time.sleep(0.4)
            existing = count_process_by_name("flashplayer_32_sa_debug.exe")
            allow = max(0, MAX_FLASH_WINDOWS - existing)
            to_open = min(target_count, allow)
            if to_open == 0:
                self.log("ERROR", f"Sudah ada {existing} window aktif (maks {MAX_FLASH_WINDOWS}). Tutup dulu jika ingin membuka lagi.")
                return
            for i in range(to_open):
                self._launch_flash(window_label=f"Window #{existing + i + 1}")
                if i < to_open - 1:
                    time.sleep(0.55)
            self.log("OK", f"=== {to_open} jendela Flash Player siap! Silakan pilih karakter berbeda di tiap window. ===")

        self._run_async(task)

    def _stop_flash(self):
        self._set_busy("Menutup semua Flash Player...", True)
        self.log("LAUNCHER", "Menutup semua jendela Flash Player...")
        kill_process_by_name("flashplayer_32_sa_debug.exe")
        self.flash_proc = None
        self.flash_procs.clear()
        time.sleep(0.3)

    def _restart_flash(self):
        self._stop_flash()
        new_nc = self._bump_nocache_if_enabled()
        time.sleep(0.3)
        self._launch_flash(bumped_nocache=new_nc)

    # Master Actions
    def start_all(self):
        def task():
            self.log("LAUNCHER", "=== START ALL: Menyalakan Caddy, Node.js, & Flash Player ===")
            self._start_caddy()
            self._start_node()
            time.sleep(0.4)
            if count_process_by_name("flashplayer_32_sa_debug.exe") == 0:
                self._launch_flash()
            else:
                self.log("LAUNCHER", "Flash Player sudah terbuka.")
            self.log("OK", "=== Semua layanan aktif! Selamat bermain! ===")

        self._run_async(task)

    def restart_all(self):
        def task():
            self.log("LAUNCHER", "=== RESTART ALL: Memuat ulang seluruh server & game ===")
            self._stop_flash()
            self._stop_node()
            self._stop_caddy()
            time.sleep(0.5)
            self._start_caddy()
            self._start_node()
            new_nc = self._bump_nocache_if_enabled()
            time.sleep(0.5)
            self._launch_flash(bumped_nocache=new_nc)
            self.log("OK", "=== Restart All selesai tanpa menutup Launcher! ===")

        self._run_async(task)

    def stop_all(self):
        def task():
            self.log("LAUNCHER", "=== STOP ALL: Mematikan Flash Player, Node.js, & Caddy ===")
            self._stop_flash()
            self._stop_node()
            self._stop_caddy()
            self.log("OK", "=== Semua layanan berhasil dimatikan. ===")

        self._run_async(task)

    def open_admin_panel(self):
        def task():
            ensure_local_hosts()
            if not is_port_open(8080):
                self.log("LAUNCHER", "Node.js belum aktif, menyalakan server dulu untuk Web Admin Panel...")
                self._start_node()
            target_url = ADMIN_URL if is_port_open(80) else ADMIN_FALLBACK_URL
            self.log("LAUNCHER", f"Membuka Web Admin Panel: {target_url}")
            webbrowser.open(target_url)

        self._run_async(task)

    # -----------------------------------------------------------------------
    # Background Status Poller & Auto-Recovery Watchdog
    # -----------------------------------------------------------------------
    def _status_poll_loop(self):
        while not self._shutting_down:
            caddy_up = is_port_open(443)
            node_up = is_port_open(8080)
            flash_cnt = count_process_by_name("flashplayer_32_sa_debug.exe")

            self.status_data["caddy"] = caddy_up
            self.status_data["node"] = node_up
            self.status_data["flash_count"] = flash_cnt

            # Crash Auto-Recovery Watchdog
            if self.auto_recover_var.get() and not self._busy and not self._shutting_down:
                if self.want_node and not node_up:
                    self.log("ERROR", "[Watchdog] Node.js Server terdeteksi mati! Auto-restart...")
                    try:
                        self._start_node()
                    finally:
                        self._set_busy("Siap", False)
                if self.want_caddy and not caddy_up:
                    self.log("ERROR", "[Watchdog] Caddy HTTPS terdeteksi mati! Auto-restart...")
                    try:
                        self._start_caddy()
                    finally:
                        self._set_busy("Siap", False)

            time.sleep(1.4)

    def _refresh_status_ui(self):
        if self._shutting_down:
            return

        # Uptime + Live WIB Clock & Season
        elapsed = int(time.time() - self._start_time)
        h, rem = divmod(elapsed, 3600)
        m, s = divmod(rem, 60)
        self.uptime_lbl.configure(text=f"Uptime: {h:02d}:{m:02d}:{s:02d}")
        wib_clock, season_lbl = get_wib_season_info()
        self.season_badge.configure(text=f" ⚔ {season_lbl} • {wib_clock} ")

        dot = "◉" if (elapsed % 2 == 0) else "●"

        # Caddy badge
        if self.status_data["caddy"]:
            self.caddy_card["badge"].configure(text=f"{dot} ONLINE :443", bg=COLORS["green_dark"])
            self.caddy_card["frame"].configure(highlightbackground=COLORS["green_dark"])
        else:
            self.caddy_card["badge"].configure(text="● OFFLINE", bg=COLORS["red_dark"])
            self.caddy_card["frame"].configure(highlightbackground=COLORS["border_dim"])

        # Node badge
        if self.status_data["node"]:
            self.node_card["badge"].configure(text=f"{dot} ONLINE :8080", bg=COLORS["green_dark"])
            self.node_card["frame"].configure(highlightbackground=COLORS["green_dark"])
        else:
            self.node_card["badge"].configure(text="● OFFLINE", bg=COLORS["red_dark"])
            self.node_card["frame"].configure(highlightbackground=COLORS["border_dim"])

        # Flash badge + Multi-Window active counter
        fc = self.status_data["flash_count"]
        if fc > 0:
            self.flash_card["badge"].configure(text=f"{dot} RUNNING ({fc})", bg=COLORS["green_dark"])
            self.flash_card["frame"].configure(highlightbackground=COLORS["green_dark"])
            if fc >= 2:
                self.active_win_badge.configure(
                    text=f" ⚡ LIVE: {fc} / {MAX_FLASH_WINDOWS} WIN ",
                    fg="#FFFFFF",
                    bg=COLORS["purple_dark"],
                    highlightbackground=COLORS["cyan"],
                )
            else:
                self.active_win_badge.configure(
                    text=f" ● ACTIVE: {fc} / {MAX_FLASH_WINDOWS} WIN ",
                    fg="#FFFFFF",
                    bg=COLORS["green_dark"],
                    highlightbackground=COLORS["green"],
                )
        else:
            self.flash_card["badge"].configure(text="● CLOSED", bg=COLORS["red_dark"])
            self.flash_card["frame"].configure(highlightbackground=COLORS["border_dim"])
            self.active_win_badge.configure(
                text=f" ○ ACTIVE: 0 / {MAX_FLASH_WINDOWS} WIN ",
                fg=COLORS["muted"],
                bg=COLORS["bg_card"],
                highlightbackground=COLORS["border_dim"],
            )

        self.after(700, self._refresh_status_ui)

    # -----------------------------------------------------------------------
    # Clean Shutdown
    # -----------------------------------------------------------------------
    def on_close(self):
        any_running = (
            self.status_data["caddy"]
            or self.status_data["node"]
            or self.status_data["flash_count"] > 0
        )
        if any_running:
            ans = messagebox.askyesnocancel(
                "Keluar dari Ninja Saga Control Center",
                "Server atau game masih berjalan.\n\n"
                "• Yes: Matikan Caddy, Node.js, & Flash Player lalu keluar\n"
                "• No: Biarkan server tetap jalan di background lalu keluar\n"
                "• Cancel: Batal keluar",
            )
            if ans is None:
                return
            self._shutting_down = True
            self.want_caddy = False
            self.want_node = False
            if ans is True:
                kill_process_by_name("flashplayer_32_sa_debug.exe")
                kill_process_on_port(8080)
                kill_process_by_name("caddy.exe")
        else:
            self._shutting_down = True
        self.destroy()


def main():
    autostart = "--autostart" in sys.argv
    app = NinjaSagaLauncher(autostart=autostart)
    app.mainloop()


if __name__ == "__main__":
    main()
