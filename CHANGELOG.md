# Changelog — Ninja Saga Offline (Pengembangan Bersama Antigravity)

Catatan lengkap seluruh pembaruan fitur, penambahan aset, patch SWF, dan perbaikan bug yang dikerjakan bersama Antigravity.

---

## [2026-12-30] — Live PvP Arena (1v1/2v2/3v3), 20 Akun & Multi-Window (4 Win), Clan Manager, Universal Friend List, & Sistem Waktu WIB 2026–2028

### 1. Live PvP Arena Real-Time (`server/pvp-server.js`, `server/index.js`, `network_library.swf`)
- **Membangun Live PvP Socket.IO / WebSocket Server dari Nol (Port `9191`) + Flash Socket Policy Server (Port `843`):**
  - Membongkar protokol `ninjasaga.Socket`, `ArenaPanel2`, `ninjasaga.net.Client`, `Battle`, dan `CharacterDisplay` untuk implementasi Engine.IO v3 / WebSocket + echo `Sec-WebSocket-Protocol` murni di Node.js tanpa dependensi eksternal.
  - Memperbaiki `Error #1010` di `ArenaPanel2/setPvpServer()` (mengembalikan `pvpstatus`, `pvp_server`, `time_list`, `pvp_layout` di top-level response `SystemData.getPvpServerInit`) + menambahkan `SystemData.getPvpServer`, `PVPService.getRankingList`, `PVPService.getMyRanking`, dan `CharacterDAO.getPvpCharacter`.
  - Memperbaiki `Error #5002` (SecurityError) dengan Flash Policy Server di TCP port `843`, `Error #1006` (`setPvpWatchers` guard di `network_library.swf`), `Error #2007` (`Battle$/changeBg`), serta `Error #1009` saat Host keluar room & di `syncHpCpCommandAction` / `damageTarget`.
  - **Full Live Turn-Based Battle Engine:** Mendukung Lobby, Online Count, Live Chat, Create/Join/Kick Room, Quick Match 1v1, Ready, ATB Speed Sync, `syncData` HP/CP/SP, `dmgArr`, Weapon Attack, Jutsu, Charge, Dodge, **Extreme Talent (`BLTYPE: 0`)**, **Secret Talent (`BLTYPE: 1`, termasuk Hidden Silhouette)**, Senjutsu, pembacaan **`posType` asli dari `data_library_en.swf`** (koordinat animasi akurat ke musuh), hingga `battle_finish` & hadiah PvP Point.
  - Mengaudit & membersihkan skill rusak (`skill_482`, `skill_461`) di `skills` & `equip.jutsu` seluruh 70 karakter.

### 2. Sistem 20 Akun, Multi-Window Live (Maks 4 Window), & Upgrade Shinobi Control Center (`launcher.py`, `server/account-manager.js`)
- **Database 20 Akun Emblem (`server/accounts.json`):** Membagi seluruh 70 karakter (4 karakter utama di akun `#1 aizakme` + 66 shinobi klan di akun `#2..#20`, maks 6 karakter/akun). Semua karakter dari `friends.json` otomatis menjadi playable permanen saat dimainkan (`importFriendAsPlayable`).
- **Isolasi Sesi Multi-Window Persisten (`sessions-cache.json`):** Setiap jendela Flash Player menerima `sessionKey` unik yang terikat ke `account_id` & `character_id`-nya masing-masing, tetap sinkron walau Node.js di-restart, dan langsung live sync saat menerima anggota klan.
- **Upgrade Shinobi Control Center (`launcher.py`) & Web Admin Panel:**
  - **Halaman Login Dedicated** cukup menggunakan **Username** (tanpa kode unik) + tombol cepat **📋 Pilih dari 20 Akun**; begitu juga Gerbang Login & tab **`🔐 Accounts (20)`** di Web Admin Panel.
  - **Panel Multi-Window Live (Maks 4 Window):** Pilihan `1x–4x`, `⚡ BUKA X WIN`, `➕ +1 WINDOW`, `✖ TUTUP SEMUA`, badge live status, animasi **Shuriken berputar + Chakra Aura**, jam WIB & Season live, serta grid 5 tombol master simetris.
  - **Fix Permanen `EPIPE: broken pipe` Infinite Loop** pada `log()` & `uncaughtException` di `server/index.js`.

### 3. Sistem Waktu WIB & Season 01–30 (2026–2028), Clan War 3v3, & Web Clan Manager
- **Time Manager WIB (`server/time-manager.js` + `server/time-db.json`):**
  - Jadwal **Season 01 s/d Season 30** (siklus 25 hari WIB hingga 2028, tampil `Season 01` di peta desa), **Stempel Login per 4 Jam**, **Daily Login Day 1–5**, **Wishing Tree reset per jam**, dan pertumbuhan reputasi harian klan.
- **66 Friend Lv.100 OP + 11 Klan + 66 Avatar Asli + Universal Friend List:**
  - Menggabungkan seluruh 70 karakter (`characters.json` + `friends.json`) ke **Universal Friend List** (semua bisa di-Recruit, Visit, & Challenge; status **Premium/Emblem**, 3 Elemen, Full Talent, Pet **Tailed Beast Lv.100**, dan 66 avatar asli beragam).
  - **#100 SGB Clan (Rank #1)** + 10 Klan Legendaris (`#101–#110`), **Clan War 3v3** (`ClanWar-Lite` + `generateBattleResult` anti-stuck), **Clan Shop 1.070+ item**, perbaikan `karakterAktif()` pada **Request Join / Waiting List**, dan tab baru **`⛩️ Clan Manager`** di Web Admin Panel (`server/clan-admin.js`, `web/admin/clan-admin.js`).

### 4. 15 Recruitable Boss Partners, Turkey Tengu Fix, Boss Rewards Dinamis, & Optimasi Admin Panel
- **15 Boss Partner Rekrutabel (`npc_boss_*.swf`):** Menambahkan Tab `3. Boss Partner` di `Panel_Offline_Event_Hub.swf` untuk merekrut 15 boss ikonik (Vengeful Fury Jin, Turkey Tengu, Minotaur, Cerberus, Infernal Chimera, Battle Angel, Wyvern, 5 Dragon, dll.) sebagai rekan tim battle.
- **Fix Turkey Tengu (`ene_562.swf`):** Menghapus `effect: []` kosong (fix `#1502` freeze) dan menyelaraskan `posType` semua 7 serangannya; mengubah reward semua boss menjadi **XP/Gold organik berskala level ±12% + drop acak dari 52+ material langka**.
- **Optimasi Admin Panel:** Memuat stats asli seluruh **987 Jutsu** langsung dari `data_library_en.swf`, serta menghilangkan lag Ruffle WASM (lazy tab, unmount SWF tersembunyi, LRU icon cache, debounce pencarian).

---

## [2026-12-28] — Official NS CC Web Portal, Tema Admin Panel, & 11 Event Panel SWF Baru

### Web Portal Resmi & Tema Admin Panel (Referensi `ninjasaga.cc` + Domain `ninjasaga.offline`)
- **Migrasi Total Domain Offline ke `ninjasaga.offline` (Bebas Bentrok dengan NS CC Online!)**:
  - Mem-patch string pool `DoABC` pada **25 file SWF** (`ninja_saga.swf`, `code_library.swf`, `network_library.swf`, `popup.swf`, `menu.swf`, `en.swf`, dan 19 panel SWF, dengan backup `.pre_offline_domain.bak`) untuk mengubah seluruh URL `ninjasaga.cc` → **`ninjasaga.offline`** (`cdn.ninjasaga.offline`, `amf.ninjasaga.offline`, `ninjasaga.offline`).
  - Memperbarui `Caddyfile`, `launcher.py`, `server/index.js`, dan `web/index.html` agar hanya menggunakan **`ninjasaga.offline`** dan menghapus blokir `www.ninjasaga.cc` di `hosts` — sehingga `ninjasaga.cc` tetap 100% bebas untuk bermain NS CC online!
- Menyalin banner resmi `Ninja_Saga_Banner.webp` (`web/portal/images/banner.webp`) dan logo HD `NS PANEL.png` (`web/portal/images/ns_panel_logo.png`) bersama seluruh aset `ninjasaga.cc` ke `web/portal/`.
- Merombak tampilan **Web Portal** (`web/index.html`) agar persis gaya `ninjasaga.cc` (banner penuh, **Server Time live**, navbar dark espresso, kartu *Welcome Back to the Shinobi World!*, tombol **PLAY NOW!** dengan **Copy URL SWF untuk Adobe Flash Player 32**, serta daftar karakter & stats live).
- Merombak tampilan **Admin Panel** (`web/admin/style.css`, `web/admin/index.html`, `web/admin/editor.html`) agar senada dengan gaya dark espresso `ninjasaga.cc`, lengkap dengan banner atas, logo HD `ns_panel_logo.png`, font resmi `Teko` & `Open Sans`, dan tombol navigasi `🏯 Web Portal`.
- Menambahkan MIME type `.webp`, `.woff2`, dan `.ico` di `server/index.js` serta route `GET /` & `/portal` di `server/admin-api.js`.

### Impor Aset SWF Baru dari `cdn.ninjasaga.cc` (100% Aman, Tanpa Menimpa SWF Lama)
- Menambahkan **11 file Event Panel SWF resmi baru** yang sebelumnya belum ada di `web/cdn/swf/latest/swf/panels/`:
  - **Christmas Event:** `Panel_Christmas_2014_Menu.swf`, `Panel_Christmas_2014_Battle.swf`, `Panel_christmas_2015_MinigameCover.swf`, `Popup_christmas_2015_mini_game.swf`, `popup_4th_claim_code_christmas.swf`
  - **Thanksgiving Event:** `Popup_Thanksgiving_2015_Menu.swf`, `Panel_thanksgiving_2015_MinigameCover.swf`, `Popup_Thanksgiving_2015_mini_game.swf`, `Popup_thanksgiving_skill_Package.swf`, `thanksgiving_battle.swf`, `Panel_2017_thanksgiving_Gacha.swf`
- **Kontrol Show / Hide Panel Kiri & Panel Kanan di Admin Panel (`server/sidebar-control.js` + `/api/admin/sidebar`)**:
  - Menambahkan tombol toggle **◀ Panel Kiri (Event): ON/OFF** dan **▶ Panel Kanan (Utility): ON/OFF** di Web Admin Panel (`World → Map & XP`).
  - Menyembunyikan seluruh ikon + panah atas/bawah sidebar kiri atau kanan secara instan tanpa menyentuh `code_library.swf` (swap marker 5-byte aman `SBL_1`/`SBL_0` & `SBR_1`/`SBR_0` di `map_1.swf`), sehingga peta desa bisa dibuat jauh lebih lega sementara Event Hub tetap bisa diakses lewat **Hunting House → Event Boss**.
- **Custom Panel SWF Event Hub (`Panel_Offline_Event_Hub.swf`) di Tombol Discord Sidebar Kiri**:
  - Membangun panel SWF AS3 kustom **`web/cdn/swf/latest/swf/panels/Panel_Offline_Event_Hub.swf`** (*Ninja Saga Offline — Special Event Hub*) berisi **18 tombol event siap main** dalam 3 kolom rapi:
    - **Christmas Events (NS CC):** Christmas 2014 Hub, Boss Battle, Christmas 2015 Minigame Cover/Direct, Claim Package
    - **Thanksgiving Events (NS CC + Zenshin):** Thanksgiving 2015 Hub, Boss Battle, Minigame Cover/Direct, Skill Package, 2017 Gacha, Thanksgiving 2026 (Zenshin)
    - **Special & Classic Events:** Mother's Day Boss Battle, Sakura Festival, Valentine's Day, Easter 2015, 6th Anniv Wishing Tree, & tombol buka `https://babayshop.id`
  - Mengaktifkan tombol ke-4 bawaan (`dragonHuntBtn`) di menu gedung **Hunting House** (`web/cdn/swf/latest/swf/maps/map_1.swf`, backup `.pre_event_boss_btn.bak`) sebagai tombol **`Event Boss`** yang langsung membuka `Panel_Offline_Event_Hub` (tanpa perlu scroll sidebar kiri!).
  - Mem-patch `DiscordBtn` di `code_library.swf` (backup `code_library.swf.pre_event_hub.bak`) agar langsung membuka **`Panel_Offline_Event_Hub`**.
- **Dynamic Event Launcher & Handler AMF Offline untuk 11 Panel Christmas/Thanksgiving**:
  - Menyambungkan 5 slot tombol event sidebar kiri yang sebelumnya kosong langsung ke `Panel_Christmas_2014_Menu.swf`, `Popup_Thanksgiving_2015_Menu.swf`, `Panel_christmas_2015_MinigameCover.swf`, `Panel_2017_thanksgiving_Gacha.swf`, dan `Panel_Christmas_2014_Battle.swf`.
  - Menambahkan dropdown **🎄 Event Launcher (11 Panel Christmas & Thanksgiving NS CC)** di Admin Panel (`World → Map & XP`) untuk mengganti tombol Event di sidebar kiri in-game ke **salah satu dari 11 panel secara live tanpa restart game**!
  - Menambahkan handler AMF offline lengkap (`ChristmasEvent2014.*`, `ChristmasEvent2015.*`, `SpecialReward.claimChristmasPackage`, `Anni4th.claimStickerGift`, `Thanksgiving2015.*`, `Thanksgiving2017.*`) di `server/index.js`.
- Seluruh 66 SWF lain & `ninja_saga.swf` hasil patch sebelumnya **tidak ditimpa** agar seluruh fitur kustom tetap 100% aman bebas error.

---

## [2026-12-27] — Game DB Editor Pro, SW Sesi 3 (Body Sets & Hairs), Karakter `tester` Lv.250, Tooltip Studio, & Format Nama Item

### Game Database Editor Pro (`web/admin/editor.html`, `web/admin/editor.js`, `server/gamedb-editor.js`)
- **API Katalog Efek Otomatis (`GET /api/editor/catalog`)**: mengekstrak seluruh kode efek asli langsung dari `data_library_en.swf` untuk tiap kategori (**Weapon**, **Jutsu**, **Back Item**, **Accessory**, **Pet Skills**, **Talent**, **Senjutsu**, **Boss Attacks**, **Item**, **Gear Set**) beserta daftar enum (`animation`, `posType`, `type`, `action`) dan menambahkan tab **Hairs** (`HAIR`).
- **Validasi Skema Anti-Error (`sanitizeRecord()`)**: memastikan tipe data ActionScript selalu aman saat disimpan (misal `SKILL.effect` selalu single object/null, `WEAPON`/`BACK_ITEM`/`ACCESSORY` selalu array objek bersih, `BLOODLINE_SKILL`/`SENJUTSU_SKILL` mempertahankan tabel 10 level, dan `id`/`swfName` tidak bisa terhapus tidak sengaja).
- **Editor Visual Khusus Tiap Kategori**:
  - **Weapons / Back Items / Accessories**: semua statistik, animasi, rarity, toggle Shop (`vendor`/`sellable`/`premium`), pemilih efek searchable + chip efek populer + penjelasan bahasa Indonesia + tombol **Auto-Deskripsi** & preset khusus masing-masing kategori.
  - **Jutsu / Skills**: elemen, target, posType, sifat efek (Buff/Debuff), hit num/chance, **Primary Effect** & **Extra Effect** terpisah sesuai skema Flash.
  - **Pets**: statistik pet + **Pet Skills Editor lengkap** (edit nama, unlock level, damage multiplier, cooldown, CP, action, animasi, deskripsi, dan efek tiap skill pet).
  - **Talent (`BLOODLINE_SKILL`) & Senjutsu (`SENJUTSU_SKILL`)**: **Editor Tab Level 1–10** lengkap dengan **3 Slot Efek per level**, tombol *Salin Efek ke Semua Level*, dan preset *100% Chance*.
  - **Boss & Enemies**: Max HP/CP/Speed, 5 Elemental Resist, Reward Gold/XP, plus **Boss Attacks Editor** lengkap.
  - Dilengkapi **tombol Floating Save** besar di pojok kanan bawah dan panel JSON Lanjutan yang bisa dilipat/dibuka.
- **📚 Mini-Encyclopedia / Kamus Efek Ninja Saga (Panel Kanan 3-Kolom)**:
  - Menampilkan seluruh daftar efek resmi bernomor urut (`1. stun`, `2. sleep`, `3. accurate`, dst.) otomatis sesuai kategori aktif, lengkap dengan **badge target (`🟢 SELF`, `🔵 TEAM`, `🔴 ENEMY`, `🟣 MIX`)**, filter grup (**Self / Team / Enemy / Control / DoT / Regen**), penjelasan bahasa Indonesia, contoh nilai aman, dan **tombol `➕ Pakai` 1-klik** langsung masuk ke item/jutsu tanpa typo.
- **Filter Sub-Kategori di Daftar Kiri**:
  - **Weapons (2.613) & Back Items (1.411)**: dipecah otomatis menjadi sub-kategori **`⚔️ [SW]`**, **`🔥 [NSG]`**, **`🏯 Clan/Season`**, **`🌑 Shadow War`**, **`🎯 Hunting/Boss`**, **`🎉 Event`**, **`⭐ Shop/Ori`**, dan **`✏️ Diedit`** lengkap dengan jumlah item live.
  - **Jutsu (987)**: sub-kategori per elemen (`Fire`, `Wind`, `Water`, `Earth`, `Lightning`, `Taijutsu`, `Genjutsu`, `Kinjutsu/Lain`). **Boss (348)**: `Boss (HP≥10k)` vs `Normal`. **Hairs / Clothes**: `[SW]`, `[NSG]`, `[NZ]`, `Clan`, `Event`, `Ori`.

### Impor Aset Shinobi Warfare — Sesi 3 (28 Body Sets + 34 Hairs Eksklusif)
- Audit MD5 & inspeksi visual terhadap seluruh `set_*` dan `hair_*`/`nhair_*` Shinobi Warfare:
  - Menyaring **147** duplikat MD5 Body Set & **112** duplikat MD5 Hair (identik dengan aset Ninja Saga lama).
  - Menyaring **47** set bertema Jersey/Football/World Cup agar tidak masuk kembali ke game.
- Mengimpor **28 Body Set unik baru** (**20 Boy** + **8 Girl**, 24 ID aman `set9001`–`set9024`) dan **34 Hair unik baru** (**18 Boy** + **16 Girl**, ID aman `hair9001`–`hair9034`) ke `web/cdn/swf/latest/swf/items/` dengan format nama **`<Nama> | set_90XX [SW]`** & **`<Nama> | hair_90XX [SW]`** (tanpa `relate_set` clutter).
  - Highlight Body Set: *Astral Eclipse Shogun Armor*, *Astral Eclipse Valkyrie Armor*, *Crimson/Azure Cloud Samurai Armor*, *Frostblossom Shadow Kimono*, *Frostlight Astral Coat*, *Abyssal Tide Sovereign/Mystic Coat*, *Obsidian Ronin Trenchcoat*, *Crimson Sakura Furisode*, *Crimson Queen Gothic Gown*, *Ironclad Vanguard Plate*, *Wildwood Hunter/Huntress Vest*, *Templar Vanguard Leather*, dll.
  - Highlight Hair: *Crimson Oni Kabuto Helm*, *Phantom Demon Skull*, *Emerald Direwolf Head*, *Savage Fenrir Mask*, *Phantom Geisha Mask*, *Spectral Oiran Mask*, *Plumed Cavalier Hat*, *Scarlet Imp/Devil Horn Hood*, *Spiky Blonde Oni Mask*, serta 16 gaya rambut shinobi klasik (`nhair_01`–`08`).
- Terdaftar lengkap di `data_library_en.swf` (backup `data_library_en.swf.pre_sw_s3.bak`), `server/hairdata.js` (backup `hairdata.js.pre_sw_s3.bak`, total **1.058** hair), `server/harga.js` (backup `harga.js.pre_sw_s3.bak`), dan ditambahkan sesuai gender (angka murni, halaman 1 in-game) ke `tester`, `Aizakme`, dan `Bbaay`.

### Karakter Khusus, Format ID Nama Item/Jutsu, Tooltip Studio, & UI Admin Panel
- **Hapus Set Effect Clutter**: membersihkan `relate_set` pada **2.629 item** di `data_library_en.swf` (backup `data_library_en.swf.pre_no_set_effect.bak`) agar tooltip item tidak lagi kepanjangan oleh daftar `Set Effect(s)`.
- **Tooltip & Font Studio (`server/tooltip-style.js` + `/api/admin/tooltip-style`)**:
  - Mengecilkan font default semua tooltip preview in-game (Item, Gear, Shop, Jutsu, Talent, Senjutsu, Pet) menjadi **12pt Verdana** yang rapi (patch aman pada `ninja_saga.swf`, `code_library.swf`, `menu.swf`, `popup.swf` dengan backup `*.pre_tooltip_style.bak`).
  - Menambahkan kontrol **Ukuran Font (`9–20 pt`)**, **Jenis Font (9 pilihan)**, dan **Live Preview** di Web Admin Panel (`World → 🎨 Tooltip & Font`).
- **Rapikan Admin Panel**: menambahkan **sub-menu / sub-tab** rapi di tab `World` (`Map & XP`, `Tooltip & Font`, `Music Studio`, `Boss & Eudemon`) & `Rewards` (`Scratch Card`, `Friendship & Shops`, `Hourly/Daily Login`), serta tombol **💾 SAVE besar & floating** di pojok kanan bawah yang otomatis mengikuti tab aktif.
- **Fix Permanen Inventaris Karakter (`tester` & semua karakter)**:
  - Menambahkan normalisasi defensif di `server/chardata.js` (`rapikanInventaris()` & `rawCharacter()`) serta `server/admin-api.js` (`POST /api/admin/character`) agar awalan prefix (`wpn`/`set`/`back`/`acsy`/`hair`) pada array inventaris selalu otomatis dibersihkan ke angka murni, dan memperbaiki bug `rapikanInventaris()` yang sebelumnya menimpa karakter pertama saat merapikan karakter lain.
  - Membersihkan **2.714** entri ber-prefix/duplikat di `server/characters.json` sehingga seluruh tas `tester` (**875 Weapon**, **728 Back Item**, **974 Body Set**, **137 Accessory**, **508 Hair**) langsung terbaca sempurna di Gear in-game maupun Web Admin Panel.
- Mengubah format nama seluruh **10.021 item & jutsu** di `data_library_en.swf` (backup `data_library_en.swf.pre_id_names.bak`) & `server/hairdata.js` (backup `server/hairdata.js.pre_id_names.bak`) menjadi **`<Nama> | <id> [ASAL]`**:
  - Item/jutsu asli Ninja Saga: tanpa tag (contoh `S13 Hidden Katana Yoakeng | wpn_793`, `Lightning Edge | skill_1`).
  - Item impor Shinobi Warfare: **`[SW]`** (contoh `Golden Ring Khakkhara | wpn_9001 [SW]`, 81 Weapon + 90 Back Item).
  - Item impor Ninja Sage: **`[NSG]`** (contoh `S25 Crew: Blue Flame Axe | wpn_8127 [NSG]`, 802 Weapon, 646 Back Item, 373 Body Set, 138 Accessory, 447 Hair).
  - Item impor Project Zenshin: **`[NZ]`** (contoh `Zenshin Hair #862 | hair_862 [NZ]`, 6 Hair).
- Membuat karakter khusus **`tester` (Level 250)** di `server/characters.json` yang tasnya difokuskan berisi seluruh item baru hasil pengembangan (**Shinobi Warfare Sesi 1 & 2**, **Ninja Sage**, dan **Project Zenshin**).
- Menghapus total **207 set bertema Jersey / Soccer / Football / World Cup** (**115 Boy** + **92 Girl**, termasuk *Qatar Jersey*, *USA Jersey*, *Soccer Champion*, *World Cup 2010/2012/2014/2018/2022/2026*, *Referee Uniform*, *American Football*) dari `data_library_en.swf` (backup `data_library_en.swf.pre_clean_jersey.bak`), `server/characters.json`, dan 207 file SWF fisiknya.

---

## [2026-12-26] — Impor Shinobi Warfare (Sesi 1 & 2: 81 Weapons + 90 Back Items), Organisasi Proyek, & Full Backup

### Impor Aset Shinobi Warfare — Sesi 2 (90 Back Items Eksklusif)
- Mengimpor **90 back item baru unik** dari Shinobi Warfare (`81 back` + `9 clbck` Clan Back Items) ke ID aman **`back9001`–`back9090`** (`web/cdn/swf/latest/swf/items/back_9001.swf`..`back_9090.swf`, 100% native `CWS`).
- Seluruh 90 back item diinspeksi desain & warnanya satu per satu untuk menghasilkan nama, deskripsi, dan 2–3 efek pasif asli Ninja Saga yang cocok dengan bentuk & elemennya (misal *Solar Kitsune Nine Tails*, *Blazing Kyubi Flame Tails*, *Chronos Golden Timepiece*, *Inferno Flare Wings*, *Obsidian Raven Wings*, *Crimson Valkyrie Blade Wings*, *Spectral Frost Wyrm Wings*, *Sakura Branch Wings*, *Thundercloud Spiral Halo*, *Abyssal Bloodcrest Wings*, *Sakura Drift Skateboard*, dll.).
- Terdaftar lengkap di `data_library_en.swf` (backup `data_library_en.swf.pre_sw_s2.bak`, total Back Item kini **1.411**), `server/harga.js`, Shop, Web Admin Panel, dan tas `Aizakme` & `Admin`.

### Impor Aset Shinobi Warfare — Sesi 1 (81 Weapons Eksklusif)
- Mengimpor **81 senjata baru unik** dari Shinobi Warfare (`9 clnwp` senjata clan + `72 wpn` senjata eksklusif) ke ID aman **`wpn9001`–`wpn9081`** (`web/cdn/swf/latest/swf/items/wpn_9001.swf`..`wpn_9081.swf`, 100% native `CWS` tanpa menimpa senjata lama).
- Seluruh 81 senjata diinspeksi bentuk & warna aslinya satu per satu untuk menghasilkan nama, deskripsi, damage, level (Lv.50–100), dan 2–3 efek tempur asli Ninja Saga yang sesuai tema (misal *Golden Ring Khakkhara*, *Crimson Magma Cleaver*, *Blazing Sunburst Warfan*, *Grim Skull Reaper*, *Phoenix/Suzaku Flame Set*, *Seraphim Winged Sabre*, *Bloodmoon Shadow Katana*, *Triple Reaper Scythes*, hingga *Rainbow Swirl Lollipop* & *Golden Banana Peel*).
- Terdaftar lengkap di `data_library_en.swf` (backup `data_library_en.swf.pre_sw_s1.bak`, total Weapon kini **2.613**), `server/harga.js`, Shop, Web Admin Panel, dan tas `Aizakme` & `Admin` (animasi aman `attack_06`).

### Dokumentasi & Kerapian Proyek
- Merapikan seluruh skrip patcher lama (`godmode.py`, `onehit.py`, `patch_*.py`, `patch-*.js`, `make-asset.js`, `set-level.js`, `periksa-aset.js`) ke folder [`tools/patches/`](tools/patches/).
- Memindahkan skrip diagnostik (`cek-koneksi.bat`, `cek-koneksi.js`, `cek-koneksi-hasil.txt`) ke [`tools/diagnostics/`](tools/diagnostics/).
- Menghapus folder sampah `__pycache__/` dan mereset `server/amf-log.txt` agar ringan.
- Memperbarui [`README.md`](README.md) dan menambahkan [`CHANGELOG.md`](CHANGELOG.md) ini.

### Full Backup
- Membuat arsip cadangan penuh proyek: `NinjaSaga-FULL-BACKUP-2026-12-26.zip` (**10.767 file**, 779,7 MB → 733,0 MB, 0 file terlewat).

---

## [2026-12-25] — Ekspansi 2.607 Item Eksklusif, Eudemon Garden 70 Room, & Co-op Raid Boss

### Impor 2.607 Item Eksklusif (Konverter `ZWS → CWS`)
- Membangun pipeline konversi SWF `ZWS` → `CWS` v10 dengan injeksi AVM2 `DoABC` + `SymbolClass` sesuai instance `PlaceObject2` dan dedup ketat berdasarkan nama & ID item.
- Menambahkan **2.607 item baru unik** ke `data_library_en.swf`, `server/harga.js`, `server/hairdata.js`, dan `server/characters.json`:
  - **+796 Weapons** (total 2.532; animasi diselaraskan ke `attack_06` untuk mencegah `Error #1069: gotoWin_TypeAttack10`).
  - **+640 Back Items** (total 1.321).
  - **+591 Boy Body Sets** (total 1.982).
  - **+137 Accessories** (total 176).
  - **+443 Boy Hairs** (total 1.024).
- Meningkatkan kapasitas `character_inv_slots` di `server/chardata.js` menjadi `5000` dan membuka batas ID `50000` di `server/admin-api.js` agar seluruh item ID 7000–8000+ tampil di Web Admin Panel.

### Eudemon Garden 70 Room & 5 Co-op Raid Boss (Solo Playable)
- Mengonversi 5 Boss Raid Co-op 3-Bagian Tubuh (**Gashadokuro**, **Minotaur**, **Cerberus**, **Griffin**, **Wanyudo**) menjadi solo-playable (`limb: 0`, `type: 2`, HP 250k–500k, damage & speed disesuaikan, target `all_friendly` → `self`) dan menempatkannya di Halaman 1 Eudemon Garden.
- Menambahkan 25+ room boss legendaris tambahan (Kojima 3 form, Boss Ujian Chuunin/Jounin/Special Jounin/Tutor, Monster 5 Elemen, Deva/Asura/Mantra/Hell/Human/Preta Realms, Kirin & Dark Kirin, Four Sacred Beasts, Phoenix, Tengu, Giants) → total **70 Room / 14 Halaman** di `server/world-config.json`.
- Menyembunyikan tampilan Grade (`C–S`) & `x99` di `web/cdn/swf/latest/swf/panels/hunting_house.swf` agar daftar boss lebih bersih.
- Memperbaiki `Error #1502` script timeout di `Enemy$/getEnemySwf()` untuk pemain Lv.100–500 dengan menaikkan `maxLevel` menjadi `500` pada 336 enemy di `data_library_en.swf`.

### Sidebar 17 Event, Hourly Login Reward, & Babayshop.id
- Mengaktifkan **17 tombol Event Sidebar kiri** yang sudah diverifikasi di `code_library.swf` (menghapus 4 menu shell yang memicu `Error Code 302`).
- Menambahkan handler AMF `Football2018.*` di `server/index.js` untuk memperbaiki `SoccerFever_2018.swf` (`Error #1010`).
- Mengubah **Daily Login Stamp** (`NewDailyRewardStamp2017.*`) menjadi **Hourly Login Reward** (stempel +1 tiap 1 jam, tersimpan di `server/hourly-stamp.json`, reset otomatis setelah 31 jam, hadiah milestone senjata/kinjutsu/pet langka).
- Mengubah banner **Admin Message** di `web/ninja_saga.swf` dan tombol `DiscordBtn` menjadi tautan klik ke **Babayshop.id**.

### NPC & Project Zenshin Integration
- Mengonversi 13 file NPC Project Zenshin (`npc_1.swf`–`npc_13.swf`, termasuk **Kabuki** `npc_9.swf`) dari namespace `ninjazenshin` → `ninjasaga` untuk memperbaiki `Error #1009` saat rekrut NPC.
- Menghubungkan event **Thanksgiving 2026** (`Thanksgiving_2026.swf`) dengan 19 handler AMF (`ThanksgivingEvent.*`, `ThanksgivingHarvest.*`, `ThanksgivingGacha.*`) di `server/index.js`.

---

## [2026-12-25] — Max Level 500, Hybrid XP Curve, & 3-Element Switcher

### Level Cap 500 & Hybrid XP Curve
- Mem-patch seluruh 5 batas level `RankData$` (`GENIN`–`TUTOR`) ke **500** di `code_library.swf`.
- Mem-patch `Formula$.getXpByLv` & `Formula$.getLvByXp` di **20 file SWF** (`code_library.swf`, `menu.swf`, `popup.swf`, `mission_2.swf`, dan 16 panel) serta `server/chardata.js` ke **Hybrid XP Curve** yang aman `int32`:
  - `Lv 1 → 100`: rumus resmi Ninja Saga asli (`Math.round(lv * 130 * Math.pow(50, lv / 50))`).
  - `Lv 100 → 500`: `3.500.000 + (lv - 100) × 4.500` (total Lv 500 = `2.105.405.328 < int32 max`).
- Memperbaiki bug XP minus di HUD & Profil (fix opcode `ifngt` → `ifge` pada 20 SWF).
- Menambahkan pengaturan **XP Multiplier (`×1`, `×2`, `×5`, `×10`, custom)** di `server/world-config.js`, `server/index.js`, dan Web Admin Panel.
- Mengembalikan level bawaan (default level) pada **2.375 record** item & jutsu di `data_library_en.swf`.

### 3-Element Active Switcher
- Menambahkan pemilih urutan **3 Elemen Aktif** di Web Admin Panel (`#elOrder1`, `#elOrder2`, `#elOrder3`) dengan filter otomatis di `server/chardata.js` (`orderSkillsForActiveElements`) sehingga Profil & Menu Jutsu di dalam game selalu sinkron menampilkan 3 elemen pilihan tanpa menghapus skill lain di save data.

---

## [2026-12-24] — GUI Control Center, Game DB Editor, Style Shop, & Perbaikan Stabilitas

### Launcher & Admin Tools
- Meng-upgrade [`start-ninjasaga.bat`](start-ninjasaga.bat) menjadi GUI modern **Ninja Saga Control Center** ([`launcher.py`](launcher.py)) dengan fitur auto-start, monitor status, log live, dan tombol **Restart All** tanpa perlu menutup jendela launcher.
- Membangun **Game Database Editor** ([`web/admin/editor.html`](web/admin/editor.html) + [`server/gamedb-editor.js`](server/gamedb-editor.js)) untuk mengedit seluruh data Weapon, Skill, Enemy, Boss, Pet, Item, HP/CP, cooldown, damage, dan efek langsung ke `data_library_en.swf`.
- Meng-upgrade **Web Admin Panel** ([`web/admin/index.html`](web/admin/index.html)):
  - Tampilan **Jutsu** berbasis ikon kategori (Api, Air, Angin, Tanah, Petir, Kinjutsu, Genjutsu, Event) + slot jutsu terpasang.
  - **SWF Viewer** interaktif dengan zoom in/out dan drag/geser.
  - Pengaturan **Village Map Switcher**, **Music Editor/Uploader**, **Daily/Hourly Reward**, **Scratch Card**, **Friendship Shop**, **Clan/PvP Shop**, dan **Eudemon Garden**.

### Perbaikan Bug & Kebersihan Data
- **Style Shop / Hair Shop**: menambahkan `SystemData.getHairData`, `CharacterDAO.changeAppearance`, dan 6 hair baru di `server/hairdata.js` untuk memperbaiki `Error #1009` di `parseHairData()`.
- **Pembersihan Item Rusak**: mengaudit dan membersihkan item yang tidak punya SWF / salah gender dari `server/characters.json` (-691 bodysets, -1 weapon, -2 accessories).
- **Rename Karakter**: memasang `popup_rename.swf` dan melepas pembatasan karakter nama di server.
- **Lucky Start & Anti-Cheat**: memperbaiki hadiah acak Lucky Start, memperbaiki tampilan Token & koin Hunting House awal game, serta menonaktifkan sistem anti-cheat untuk kebutuhan uji coba offline.
- **Pet Centre**: melengkapi data seluruh pet kompatibel di `data_library_en.swf` (total 184 pet) dan membersihkan file pet yang tidak kompatibel.
