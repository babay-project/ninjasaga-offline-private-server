# Ninja Saga Offline — Full Private Server & Shinobi Control Center

Server private/offline **Ninja Saga** berbasis **Node.js + Caddy HTTPS + Live PvP WebSocket + Adobe Flash Player 32** yang telah direkonstruksi dan diperluas secara menyeluruh — menghidupkan kembali hampir seluruh fitur yang sebelumnya **tidak ada, rusak, atau tidak aktif** di versi offline biasa!

> **Domain Lokal:** `ninjasaga.offline` (100% terpisah dari `ninjasaga.cc`, sehingga tidak mengganggu server online lain).

---

## Ringkasan Fitur yang Diaktifkan Kembali & Dibangun dari Nol

| Kategori | Kondisi Awal (Offline Biasa) | Kondisi Sekarang (Aktif & Diperbaiki) |
| :--- | :--- | :--- |
| **Live PvP Arena (1v1/2v2/3v3)** | Mati (`Error #1010` / `5002`, tidak ada server socket) | **AKTIF 100%!** Server Engine.IO v3 / WebSocket (`:9191`) + Flash Policy (`:843`), Lobby, Chat Live, Create/Join Room, Ready, ATB Sync, Weapon/Jutsu/Extreme & Secret Talent/Senjutsu dengan `posType` asli `data_library_en.swf`, Quick Match, & Battle Finish |
| **Multi-Account & Multi-Window** | Hanya 1 akun tunggal, tabrakan jika buka 2 window | **20 Akun Emblem** (maks 6 char/akun, total 70 karakter playable!), login praktis cukup pakai **Username**, isolasi sesi per-window (`sessions-cache.json`), hingga **4 Window Adobe Flash Player** sekaligus secara LIVE |
| **Shinobi Control Center** | Batch file manual | **Aplikasi Desktop GUI (`launcher.py`)** dengan Halaman Login, animasi Shuriken berputar + Chakra Aura, jam WIB & Season live, grid 5 tombol master simetris, panel Multi-Window (1–4 Win), auto-restart watchdog, & live console |
| **Clan System & Clan War 3v3** | Clan War macet/stuck, Clan Shop kosong, Request Join error | **11 Klan (`#100 SGB Clan` Rank #1 + 10 Klan Legendaris)**, **Clan War 3v3** lancar tanpa stuck, **Clan Shop 1.070+ item** (696 Weapon + 374 Back Item), sistem **Request / Accept / Reject** live, + tab **⛩️ Clan Manager** lengkap di Web Panel |
| **Universal Friend List & Visit** | Hanya sedikit teman dummy, Visit error `#2007` & status Free | **Seluruh 70 Karakter (Player + 66 Friend Lv.100 OP)** muncul di Friend List (bisa **Recruit, Visit, & Challenge**!), semua status **Premium/Emblem**, 3 Elemen, Full Talent, Pet **Tailed Beast Lv.100**, & **66 Avatar Asli** |
| **Recruitable Boss Partners** | Tidak ada | **15 Boss Ikonik** (Vengeful Fury Jin, Turkey Tengu, Minotaur, Cerberus, Infernal Chimera, Battle Angel, Wyvern, 5 Dragon, dll.) dapat direkrut sebagai **Ally Partner** lewat Tab `3. Boss Partner` di Event Hub |
| **Sistem Waktu WIB & Season 2026–2028** | Statis / `Season 00` | **Time Manager UTC+7 (WIB)**: jadwal **Season 01–30** (siklus 25 hari hingga 2028, tampil `Season 01` di peta desa), **Stempel Login per 4 Jam**, **Daily Login Day 1–5**, **Wishing Tree reset per jam**, & pertumbuhan reputasi harian klan |
| **Special Event Hub & 11 Panel Baru** | Banyak tombol event mati / `Error 302` | **Custom SWF 3-Tab Event Hub** (`Panel_Offline_Event_Hub.swf`) di Hunting House (`Event Boss`) & sidebar kiri, **11 Panel Christmas/Thanksgiving NS CC** baru, perbaikan Valentine/Easter/Anniv, plus toggle **Show/Hide Sidebar Kiri & Kanan** |
| **Turkey Tengu (`ene_562`) & Boss Rewards** | Not responding (`#1502`), serangan kejauhan, reward kaku | **100% Fixed** (hapus `effect: []` kosong & selaraskan `posType`), plus **Reward Boss Organik Dinamis** (XP & Gold berskala level ±12% + drop acak dari 52+ material langka) |
| **Web Admin Panel & DB Editor Pro** | Loading berat (Ruffle lag), stats Jutsu `0`, editor terbatas | **Super Ringan** (lazy render + LRU icon cache + debounce), semua **987 Jutsu** tampil stats asli, **DB Editor Pro** + **Kamus Efek Mini-Encyclopedia**, **Tooltip & Font Studio**, **Clan Manager**, **Account Manager**, & **Web Portal** gaya `ninjasaga.cc` |
| **Ekspansi Konten & Level** | Max Lv 100, item terbatas | **Max Level 500**, **70 Room Eudemon Garden**, **2.607+ Item Eksklusif** + **Shinobi Warfare Sesi 1–3** (81 Weapon, 90 Back Item, 28 Body Set, 34 Hair), format nama `Nama | id [ASAL]`, bersih dari 207 set Jersey |

---

## Cara Menjalankan (1-Klik)

1. Pastikan **Node.js 18+** dan **Python 3** sudah terinstal di Windows.
2. Klik dua kali **[start-ninjasaga.bat](start-ninjasaga.bat)** (otomatis meminta izin Administrator untuk Caddy `:443` & Flash Policy `:843`, serta menambahkan domain `ninjasaga.offline` ke `hosts`).
3. Pada **Halaman Login Shinobi Control Center**:
   - Masukkan **Username** (contoh akun utama: **`aizakme`**, atau klik **`📋 PILIH CEPAT DARI 20 AKUN SHINOBI`**).
   - Klik **`🔓 LOGIN & MASUK CONTROL CENTER`**.
4. Klik **`▶ START ALL`** (atau pilih `2x` di bar **Multi-Window Live** untuk main 2 akun sekaligus & **Live PvP 1v1**!).
5. Buka **Web Admin Panel** di `http://ninjasaga.offline/admin` (atau `http://127.0.0.1:8080/admin`) dan login cukup dengan username **`aizakme`**.

---

## Arsitektur Server

```text
Flash Player (1–4 Windows)
   ├── HTTPS :443 (Caddy) ──► Node.js :8080 (AMF Gateway, Static SWF, Admin API, Web Portal)
   ├── TCP   :843         ──► Flash Socket Policy Server (izin WebSocket Live PvP)
   └── WS    :9191        ──► Live PvP Socket.IO (Engine.IO v3) + Turn-Based Battle Engine
```

---

## Struktur Utama Proyek

- **[start-ninjasaga.bat](start-ninjasaga.bat)** & **[launcher.py](launcher.py)** — Shinobi Control Center (Login Screen, Multi-Window 1–4, Server Manager, Live Console).
- **[server/index.js](server/index.js)** — Gateway AMF utama, Multi-Window Session Router, Universal Friend List, Dynamic Boss Rewards, & Event Handlers.
- **[server/pvp-server.js](server/pvp-server.js)** — Live PvP WebSocket Server (`:9191`), Flash Policy (`:843`), Room Manager, & Live Battle Engine.
- **[server/account-manager.js](server/account-manager.js)** & **[server/accounts.json](server/accounts.json)** — Sistem 20 Akun Emblem & autentikasi.
- **[server/clan-admin.js](server/clan-admin.js)**, **[server/clans.json](server/clans.json)**, & **[server/clan-requests.json](server/clan-requests.json)** — Manajemen Klan, Leaderboard, & Waiting List.
- **[server/time-manager.js](server/time-manager.js)** & **[server/time-db.json](server/time-db.json)** — Sistem Waktu WIB (UTC+7), Season 01–30 (2026–2028), 4-Hour Stamp, Daily Login, & Wishing Tree.
- **[server/gamedb-editor.js](server/gamedb-editor.js)**, **[server/admin-api.js](server/admin-api.js)**, & **[web/admin/](web/admin/)** — Web Admin Panel, Clan Manager, Account Manager, Tooltip Studio, & DB Editor Pro.
- **[CHANGELOG.md](CHANGELOG.md)** — Riwayat detail seluruh pembaruan dan perbaikan bug.
