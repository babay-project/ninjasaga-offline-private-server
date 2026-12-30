# ⛩️ Ninja Saga Offline (`ninjasaga.offline`) — Full Private Server & Shinobi Control Center

> **✨ Disponsori oleh [Babayshop.id](https://babayshop.id)**  
> **🆓 100% GRATIS untuk dimainkan, dipelajari, dan dimodifikasi!**

**`ninjasaga.offline`** adalah server lokal / private server **Ninja Saga** yang dibangun menggunakan **Node.js + Caddy HTTPS + Live PvP WebSocket + Adobe Flash Player 32**, lengkap dengan aplikasi desktop **Shinobi Control Center**, **Web Admin Panel**, dan **Game Database Editor Pro**.

Proyek ini dibuat untuk menghidupkan kembali seluruh fitur klasik maupun modern Ninja Saga yang sebelumnya **tidak ada, rusak, atau tidak aktif** agar bisa dimainkan secara bebas di komputer lokal (atau dikembangkan lebih lanjut menjadi private server sendiri).

---

## 📢 Catatan Penting (Gratis & Ramah AI Agent)

- **100% Gratis:** Seluruh source code, server, dan tools di repositori ini dibagikan secara gratis untuk komunitas.
- **Masih Terbuka untuk Perbaikan:** Karena skala fiturnya sangat besar, mungkin masih ada beberapa bug atau error kecil di beberapa sudut game.
- **Bebas Diperbaiki & Dikembangkan dengan AI Agent:** Kamu bisa langsung membuka folder proyek ini menggunakan AI Agent pilihanmu — seperti **Google Antigravity**, **ChatGPT Codex**, **Claude Code**, **Cursor**, atau lainnya — lalu minta AI memperbaiki bug atau menambah fitur baru sesuai keinginanmu. **Cukup sesuaikan lokasi folder di komputermu!**

---

## 🌟 Daftar Lengkap Fitur yang Diaktifkan & Dibangun (`ninjasaga.offline`)

| No | Fitur | Keterangan Lengkap |
| :-: | :--- | :--- |
| 1 | **⚔️ Live PvP Arena (1v1 / 2v2 / 3v3)** | Server real-time **WebSocket / Engine.IO v3 (`:9191`)** + **Flash Socket Policy Server (`:843`)** murni Node.js. Mendukung Lobby, Online Count, Live Chat, Create/Join/Kick Room, Quick Match 1v1, Ready, ATB Speed Sync, Weapon Attack, Jutsu, Charge, Dodge, **Extreme Talent**, **Secret Talent**, **Senjutsu** (dengan koordinat animasi asli dari database SWF), hingga hasil menang/kalah & PvP Point! |
| 2 | **👥 Sistem 20 Akun & Multi-Window Live (Maks 4 Window)** | Tersedia **20 Akun Emblem** siap pakai (masing-masing menampung hingga **6 karakter**, total **70 karakter playable**). Login super praktis **cukup pakai Username** tanpa kode/password ribet. Bisa membuka hingga **4 jendela Adobe Flash Player sekaligus** secara live (beda akun & beda karakter tanpa tabrakan sesi!). |
| 3 | **🖥️ Shinobi Control Center (`launcher.py`)** | Aplikasi desktop GUI bertema Ninja dengan **Halaman Login**, animasi **Shuriken berputar + Chakra Aura**, jam **WIB & Season aktif**, 5 tombol kontrol master simetris (`Start All`, `Restart All`, `Restart Game`, `Admin Panel`, `Stop All`), panel **Multi-Window Live (`1x–4x`)**, auto-restart watchdog jika server crash, dan Live Console log. |
| 4 | **🏯 Sistem Clan Lengkap, Clan War 3v3, & Web Clan Manager** | **11 Klan aktif** (`#100 SGB Clan` Rank #1 + 10 klan legendaris lainnya), **Clan War 3v3** lancar bebas macet, **Clan Shop berisi 1.070+ item** (696 Weapon + 374 Back Item), sistem **Request Join / Waiting List / Accept / Reject** live, ditambah tab **⛩️ Clan Manager** di Web Admin Panel untuk mengatur Leaderboard, Reputation, Gold, Token, Level Bangunan (Lv 0–3), Tambah/Kick Member, hingga Promosi Master. |
| 5 | **🤝 Universal Friend List (70 Karakter + 66 Avatar Asli)** | Seluruh **70 karakter** (karakter player + 66 karakter Lv.100 Overpower) muncul di Friend List dan semuanya bisa di-**Recruit**, **Visit**, dan **Battle Challenge Friends**. Semua karakter berstatus **Premium/Emblem**, memiliki **3 Elemen**, **Full Talent**, Pet **Tailed Beast Lv.100**, dan **66 foto profil asli**. |
| 6 | **👹 15 Recruitable Boss Partners** | **15 Boss ikonik** (*Vengeful Fury Jin*, *Turkey Tengu*, *Minotaur*, *Cerberus*, *Infernal Chimera*, *Battle Angel*, *Wyvern*, *5 Naga Legendaris*, *Rage Asura Realm*, *Rogue Samurai Mochi*, *Chocolate Demon King*) dapat direkrut menjadi **rekan tim bertarung** melalui Tab **`3. Boss Partner`** di Event Hub! |
| 7 | **🕒 Sistem Waktu Indonesia (WIB) & Jadwal Season 2026–2028** | Berjalan otomatis mengikuti **Waktu Indonesia Barat (UTC+7)**: jadwal **Season 01 s/d Season 30** (siklus 25 hari otomatis hingga tahun 2028, tampil di peta desa), **Stempel Login per 4 Jam**, **Daily Login Day 1–5**, **Wishing Tree reset per jam**, dan pertumbuhan reputasi harian klan. |
| 8 | **🎉 Special Event & Boss Hub (3 Tab) + Kontrol Sidebar** | Panel SWF kustom (**`Panel_Offline_Event_Hub.swf`**) yang bisa dibuka dari **Hunting House → Event Boss** maupun sidebar kiri: berisi puluhan event musiman & klasik siap main (Christmas, Thanksgiving, Valentine, Easter, Sakura Festival, Mother's Day, Children's Day, dll.) + tombol **Show/Hide Panel Kiri & Kanan** langsung dari Web Admin Panel. |
| 9 | **🎁 Dynamic Organic Boss Rewards** | Hadiah setiap mengalahkan boss dibuat dinamis & organik: XP dan Gold berskala level karakter (±12% variasi + XP Multiplier) serta drop acak 3–4 material langka dari 52+ koleksi material boss. |
| 10 | **🛠️ Web Admin Panel & Game Database Editor Pro** | Portal & Admin Panel di `http://ninjasaga.offline/admin` yang ringan dan lengkap: edit Profil/Level (1–500)/Stats/Gear/Jutsu (987 Jutsu dengan stats asli)/Talent/Senjutsu/Pets/Friends, **Clan Manager**, **Account Manager**, **Tooltip & Font Studio** (atur ukuran & jenis font preview in-game), **World & Music Studio**, serta **Game DB Editor Pro** lengkap dengan **Kamus Efek (Mini-Encyclopedia)** untuk edit langsung `data_library_en.swf`. |
| 11 | **📈 Ekspansi Level 500, 70 Room Eudemon Garden, & Ribuan Aset** | Kurva **Max Level 500** aman dari overflow, **70 Room Eudemon Garden** (termasuk Co-op Raid Boss solo-playable), ribuan koleksi Weapon, Back Item, Body Set, Hair, Accessory, Skill, Pet, dan Enemy eksklusif dengan format nama rapi `Nama | id`. |

---

## 💻 Persyaratan Sistem

Sebelum memulai, pastikan komputer Windows kamu sudah terinstal:
1. **Windows 10 / 11** (64-bit disarankan).
2. **Node.js versi 18 atau lebih baru** → Download di https://nodejs.org (pilih versi **LTS**, lalu klik Next sampai selesai).
3. **Python 3.10 atau lebih baru** → Download di https://www.python.org/downloads/ (**WAJIB centang `"Add Python to PATH"`** saat instalasi!).
4. *(Opsional untuk modding SWF)* **Java Runtime + JPEXS FFDec** jika ingin mengedit file `.swf` lebih lanjut.

> **Catatan:** `caddy.exe` (server HTTPS lokal) dan `flashplayer_32_sa_debug.exe` (Adobe Flash Player 32) **sudah termasuk** di dalam repositori ini, jadi tidak perlu download terpisah!

---

## 🚀 Panduan Instalasi & Cara Menjalankan (Step-by-Step)

### Langkah 1 — Download / Clone Proyek
Pilih salah satu cara berikut:
- **Cara A (Pakai Git):**
  ```powershell
  git clone https://github.com/babay-project/ninjasaga-offline-private-server.git
  cd ninjasaga-offline-private-server
  ```
- **Cara B (Download ZIP):**
  1. Klik tombol hijau **`<> Code`** di atas halaman GitHub ini → pilih **`Download ZIP`**.
  2. Ekstrak file ZIP ke folder mana saja (misalnya `C:\ninjasaga-offline\`).

### Langkah 2 — Jalankan Aplikasi (1-Klik!)
1. Masuk ke folder hasil ekstrak/clone.
2. Klik dua kali file **`start-ninjasaga.bat`**.
3. Jika muncul jendela konfirmasi **Administrator (UAC)**, klik **Yes**.
   > *Kenapa butuh Administrator?* Agar Caddy bisa mengaktifkan HTTPS lokal di port `443`, Flash Policy Server di port `843`, serta menambahkan domain `ninjasaga.offline` ke file `hosts` Windows secara otomatis.

### Langkah 3 — Login di Shinobi Control Center
1. Akan muncul **Halaman Login Shinobi Control Center**.
2. Masukkan **Username** akun (tanpa password/kode), contoh akun admin utama:
   - Username: **`aizakme`**
   - *(Atau klik tombol **`📋 PILIH CEPAT DARI 20 AKUN SHINOBI`** lalu klik 2x akun mana saja untuk langsung masuk!)*
3. Klik **`🔓 LOGIN & MASUK CONTROL CENTER`**.

### Langkah 4 — Mulai Bermain!
1. Di Dashboard Control Center, klik tombol **`▶ START ALL`**.
2. Tunggu 2–3 detik hingga ketiga kartu berstatus **`ONLINE`** (Caddy `:443`, Node.js + Live PvP `:8080/:9191`, dan Adobe Flash Player terbuka otomatis).
3. Pilih karakter yang ingin kamu mainkan, dan selamat bermain!

---

## ⚔️ Cara Bermain Multi-Window & Live PvP (1v1 / 2v2 / 3v3)

Kamu bisa membuka hingga **4 jendela Flash Player sekaligus** untuk tanding **Live PvP** atau tes fitur Clan secara langsung:
1. Login sebagai **`aizakme`** → klik **`Launch`** (atau `▶ START ALL`) untuk membuka **Window 1** → pilih karakter (misal `Aizakme`) → masuk ke **Arena** → klik **Create Room (1v1)**.
2. Kembali ke **Control Center** → klik **`🔄 GANTI AKUN (20 AKUN)`** → pilih akun lain (misal **`jounin_jg`** atau **`sgb_squad1`**).
3. Klik tombol **`➕ +1 WINDOW`** di bar **`⚔ MULTI-WINDOW LIVE`** → **Window 2** akan terbuka dengan akun berbeda!
4. Di **Window 2**, pilih karakter → masuk **Arena** → klik **Join Room** (masukkan nomor Room, misal `1001`) → klik **Ready!**.
5. Di **Window 1** (Host), klik **Confirm** (jika mode Manual) lalu klik **Start!** → kedua window langsung masuk medan **Live PvP Battle** dan bisa saling serang secara real-time!

---

## 🛠️ Cara Membuka Web Admin Panel & Game DB Editor

1. Dari **Shinobi Control Center**, klik tombol **`🛠 ADMIN PANEL`** (atau buka browser ke **`http://ninjasaga.offline/admin`** / **`http://127.0.0.1:8080/admin`**).
2. Di halaman login Web Panel, masukkan username **`aizakme`** lalu klik **Masuk**.
3. Menu utama yang tersedia:
   - **👤 Profile, Gear, Jutsu, Talent, Senjutsu, Pets, Friends:** Edit seluruh data karakter secara instan.
   - **⛩️ Clan Manager:** Atur Leaderboard Klan, buat/hapus klan, ubah Reputation/Gold/Token/Level Bangunan, terima/tolak Request Waiting List, tambah/kick member, & ganti Clan Master.
   - **🔐 Accounts (20):** Kelola seluruh akun, buat akun baru, & pindahkan karakter antar akun (maks 6 slot/akun).
   - **🏯 World, Boss & Music:** Ganti Map Desa, XP Multiplier, Tooltip & Font Studio, Show/Hide Sidebar Kiri/Kanan, Music Studio, & 70 Room Eudemon Garden.
   - **🎁 Rewards & Shops:** Atur Scratch Card, Friendship Shop, dan Daily/Hourly Login Reward.
   - **📚 Game DB Editor (`editor.html`):** Edit langsung isi `data_library_en.swf` (senjata, jutsu, boss, pet, talent, senjutsu, back item, body set, hair, accessory) lengkap dengan **Kamus Efek (Mini-Encyclopedia)**.

---

## 🌐 Arsitektur Koneksi & Port (`ninjasaga.offline`)

```text
Adobe Flash Player 32 (1–4 Windows)
   ├── HTTPS :443  (Caddy Proxy)   ──►  Node.js :8080 (AMF Gateway, Asset SWF, Web Portal & Admin API)
   ├── TCP   :843                  ──►  Flash Socket Policy Server (Izin koneksi WebSocket Live PvP)
   └── WS    :9191                 ──►  Live PvP Socket.IO Server (Lobby, Room, Chat, & Battle Engine)
```

Domain lokal yang otomatis ditambahkan ke `C:\Windows\System32\drivers\etc\hosts`:
```txt
127.0.0.1 ninjasaga.offline
127.0.0.1 www.ninjasaga.offline
127.0.0.1 cdn.ninjasaga.offline
127.0.0.1 amf.ninjasaga.offline
```

---

## 📁 Struktur Folder Proyek

```text
ninjasaga-offline-private-server/
├── start-ninjasaga.bat           # Launcher 1-klik (otomatis jalankan sebagai Administrator)
├── launcher.py                   # Aplikasi GUI Shinobi Control Center (Login, Multi-Window 1–4, Server)
├── Caddyfile                     # Konfigurasi HTTPS lokal ninjasaga.offline
├── caddy.exe                     # Reverse proxy HTTPS lokal
├── flashplayer_32_sa_debug.exe   # Adobe Flash Player 32 Standalone
├── README.md                     # Dokumentasi lengkap proyek (file ini)
├── CHANGELOG.md                  # Riwayat pembaruan & perbaikan bug
│
├── server/                       # Backend Node.js (Zero external npm dependencies!)
│   ├── index.js                  # Gateway AMF utama, Multi-Window Router, & Static Asset Server (:8080)
│   ├── pvp-server.js             # Live PvP WebSocket Server (:9191) & Flash Policy Server (:843)
│   ├── account-manager.js        # Manajemen 20+ akun (accounts.json)
│   ├── clan-admin.js             # Backend Clan Manager (clans.json & clan-requests.json)
│   ├── time-manager.js           # Sistem Waktu WIB (UTC+7) & Jadwal Season 01–30 (2026–2028)
│   ├── chardata.js               # Manajemen karakter, Level 1–500, inventaris, & 3-element filter
│   ├── admin-api.js              # REST API Web Admin Panel & Game DB Editor
│   ├── gamedb-editor.js          # Parser & editor langsung data_library_en.swf
│   ├── world-config.js / .json   # Konfigurasi Map, BGM, XP Multiplier, & 70 Room Eudemon Garden
│   ├── tooltip-style.js          # Pengatur ukuran & jenis font tooltip in-game
│   ├── sidebar-control.js        # Pengatur Show/Hide panel kiri & kanan
│   ├── characters.json           # Save data karakter player
│   ├── friends.json              # Database 66 karakter friend Lv.100 OP
│   └── accounts.json             # Database 20 akun Emblem bawaan
│
├── web/                          # Aset SWF, Web Portal, & Web Admin Panel
│   ├── ninja_saga.swf            # Client utama Ninja Saga (ninjasaga.offline)
│   ├── index.html & portal/      # Web Portal ninjasaga.offline
│   ├── admin/                    # Web Admin Panel, Clan Manager, Account Manager, & DB Editor Pro
│   ├── avatars/                  # 70 foto profil karakter asli
│   └── cdn/swf/latest/swf/       # Seluruh aset SWF (library, panels, items, skills, enemies, pets, npc, maps)
│
└── tools/                        # Alat bantu & skrip patcher historis (non-runtime)
```

---

## ❓ Troubleshooting Singkat

- **Layar Flash putih saat pertama buka:** Pastikan **Caddy (:443)** dan **Node.js (:8080)** berstatus `ONLINE` di Control Center. Klik **🔄 RESTART ALL** lalu centang `Auto +1 nocache`.
- **Setelah edit data di Web Admin Panel / DB Editor belum berubah di game:** Klik **🔄 RESTART GAME** (atau **RESTART ALL**) di Control Center agar Flash memuat data terbaru.
- **FPS terasa berat saat memakai gear berefek ramai:** Klik kanan di layar Flash Player → **Quality → Medium** atau **Low**.
- **Ingin memperbaiki bug atau menambah fitur baru sendiri:** Buka folder proyek ini dengan AI Agent favoritmu (**Google Antigravity**, **ChatGPT Codex**, **Cursor**, **Claude Code**, dll.) — seluruh kode backend di folder `server/` memakai **JavaScript murni tanpa `node_modules`**, sehingga sangat mudah dibaca, di-debug, dan dimodifikasi!

---

<p align="center">
  <b>Ninja Saga Offline (<code>ninjasaga.offline</code>)</b><br/>
  Disponsori oleh <a href="https://babayshop.id"><b>Babayshop.id</b></a> • 100% Gratis untuk Komunitas
</p>
