'use strict';
/* Gateway AMF Ninja Saga — respons login sesuai hasil pembongkaran bytecode.
 *
 * Rantai verifikasi yang direkonstruksi dari client_library.swf:
 *   Account.setupAccount(result, signature)
 *     result = [ account_id, account_type, account_balance, session_key ]
 *     cek: signature == SHA1( id + "|" + type + "|" + balance + SALT + session_key )
 *     lolos jika account_id > 0
 */

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { decodePacket, encodePacket } = require('./amf');
const { buildStub } = require('./stub');
const chars = require('./chardata');
const { cloneFrom } = require('./assetclone');
const HARGA = require('./harga');   // id -> [gold, crystal]
const { HAIR_DATA } = require('./hairdata');
const { handleAdminRequest } = require('./admin-api');
const worldConfig = require('./world-config');
const timeManager = require('./time-manager');
const accountManager = require('./account-manager');
const { startPvpServer, PVP_PORT } = require('./pvp-server');
const FRIENDS_FILE = path.join(__dirname, 'friends.json');
const CLANS_FILE = path.join(__dirname, 'clans.json');
const CLAN_REQUESTS_FILE = path.join(__dirname, 'clan-requests.json');

function loadClanRequests() {
  try {
    if (fs.existsSync(CLAN_REQUESTS_FILE)) {
      return JSON.parse(fs.readFileSync(CLAN_REQUESTS_FILE, 'utf8')) || {};
    }
  } catch { /* ignore */ }
  return {};
}
function saveClanRequests(data) {
  try {
    fs.writeFileSync(CLAN_REQUESTS_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.log('!! gagal simpan clan-requests.json:', e.message);
  }
}

function loadFriends() {
  try {
    if (fs.existsSync(FRIENDS_FILE)) {
      return JSON.parse(fs.readFileSync(FRIENDS_FILE, 'utf8')) || {};
    }
  } catch (e) {
    console.log('!! gagal baca friends.json:', e.message);
  }
  return {};
}

function loadClansDb() {
  try {
    if (fs.existsSync(CLANS_FILE)) {
      const arr = JSON.parse(fs.readFileSync(CLANS_FILE, 'utf8'));
      return Array.isArray(arr) ? arr : [];
    }
  } catch (e) {
    console.log('!! gagal baca clans.json:', e.message);
  }
  return [];
}

const PORT = 8080;
const LOG = path.join(__dirname, 'amf-log.txt');

// Helper karakter aktif untuk sesi/jendela saat ini (kompatibel Multi-Window)
const karakterAktif = () => chars.characterById(chars.getActiveId()) || chars.firstCharacter();

// Salt dari slot ClientLibrary._s
const SALT = 'Vmn34aAciYK00Hen26nT01';

// ---- Ubah ke 1 kalau ingin klien masuk ke pembuatan karakter ----
const IS_NEW_ACCOUNT = 0;

// Ninja Emblem = keanggotaan premium. Ubah ke false untuk kembali biasa.
// Nilainya dikonfirmasi dari konstanta kelas ninjasaga:Account di
// network_library.swf:  FREE = 1,  PREMIUM = 2
const EMBLEM = true;

const ACCOUNT = {
  id: 1,
  // Dibaca Account.setupAccount() sebagai result[1] lalu disimpan ke
  // account_type; Account.getAccountType() memverifikasinya terhadap
  // accountTypeHash = SHA1(String(account_type)) yang dihitung klien sendiri,
  // jadi tidak ada yang perlu kita tandatangani untuk bagian ini.
  type: EMBLEM ? 2 : 1,
  balance: 0,       // saldo token
  sessionKey: 'localdevsession0001',
};

// Multi-Window Session Map: setiap jendela Adobe Flash Player mendapat
// sessionKey unik saat login (SystemService.snsLogin) dan terikat ke
// account_id & character_id pilihannya. Disimpan ringan ke sessions-cache.json
// agar tetap sinkron meskipun Node.js di-restart tanpa menutup Flash Player!
const SESSIONS_CACHE_FILE = path.join(__dirname, 'sessions-cache.json');
const sessionCharMap = new Map();    // sessionKey -> character_id string
const sessionAccountMap = new Map(); // sessionKey -> account_id number
let sessionSeq = 0;

(function loadSessionsCache() {
  try {
    if (fs.existsSync(SESSIONS_CACHE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SESSIONS_CACHE_FILE, 'utf8'));
      if (raw && raw.chars) Object.entries(raw.chars).forEach(([k, v]) => sessionCharMap.set(k, String(v)));
      if (raw && raw.accounts) Object.entries(raw.accounts).forEach(([k, v]) => sessionAccountMap.set(k, Number(v)));
      if (raw && Number(raw.seq) > 0) sessionSeq = Number(raw.seq);
    }
  } catch { /* ignore */ }
})();

function saveSessionsCache() {
  try {
    // Batasi max 50 sesi terbaru agar file tetap ringan
    const charsObj = Object.fromEntries(Array.from(sessionCharMap.entries()).slice(-50));
    const accsObj = Object.fromEntries(Array.from(sessionAccountMap.entries()).slice(-50));
    fs.writeFileSync(SESSIONS_CACHE_FILE, JSON.stringify({ seq: sessionSeq, chars: charsObj, accounts: accsObj }, null, 2), 'utf8');
  } catch { /* ignore */ }
}

function createWindowSessionKey() {
  sessionSeq += 1;
  const suffix = String(sessionSeq).padStart(4, '0') + '_' + Date.now().toString(36).slice(-4);
  return 'localdev_' + suffix;
}

// Gabungkan seluruh karakter player (characters.json) + seluruh friend (friends.json)
// sebagai Universal Friend List yang bisa di-Recruit, Visit, & Challenge!
function getAllUniversalFriends(excludeCharId) {
  const map = new Map();
  const excl = excludeCharId != null ? String(excludeCharId) : null;
  // Masukkan karakter player dulu agar muncul paling atas (Aizakme, Bbaay, Admin, tester, dll)
  for (const c of chars.listCharacters()) {
    if (!c || c.character_id == null) continue;
    const id = String(c.character_id);
    if (excl && id === excl) continue;
    map.set(id, c);
  }
  // Lanjutkan dengan semua karakter dari friends.json
  const friends = loadFriends();
  for (const f of Object.values(friends)) {
    if (!f || f.character_id == null) continue;
    const id = String(f.character_id);
    if (excl && id === excl) continue;
    if (!map.has(id)) map.set(id, f);
  }
  return Array.from(map.values());
}

// Versi aset. Klien memetakan tiap entri ke AppData[type + "Ver"],
// dan nilainya dipakai LANGSUNG sebagai nama folder di path:
//   cdn/swf/<version>/swf/<kategori>/<nama>.swf
// Karena folder Anda bernama "latest", nilainya harus "latest" juga.
// Kategori di bawah ini terkonfirmasi dari permintaan nyata klien.
const SWF_VERSIONS = [
  'data', 'library', 'language', 'panels', 'items', 'actions',
  'sns', 'skills', 'npc', 'enemies', 'mission', 'pets', 'icons', 'sound',
].map(type => ({ type, version: 'latest' }));

const sha1 = s => crypto.createHash('sha1').update(s, 'binary').digest('hex');

// penghitung id pertarungan, dinaikkan tiap misi dimulai
let battleSeq = 0;

function signAccount(a) {
  return sha1(`${a.id}|${a.type}|${a.balance}` + SALT + a.sessionKey);
}

let stdoutBroken = false;
if (process.stdout) process.stdout.on('error', () => { stdoutBroken = true; });
if (process.stderr) process.stderr.on('error', () => { stdoutBroken = true; });

function log(...a) {
  const line = a.map(x => typeof x === 'string' ? x : JSON.stringify(x, null, 1)).join(' ');
  if (!stdoutBroken && process.stdout && process.stdout.writable) {
    try { console.log(line); } catch { stdoutBroken = true; }
  }
  try { fs.appendFileSync(LOG, line + '\n'); } catch { /* ignore */ }
}


/* Field yang dibaca parseSystemData.
 * Data berat (skill/item/weapon/enemy) TIDAK dikirim di sini karena
 * Data.TEST_VERSION = false, sehingga klien mengambilnya dari
 * data_library_en.swf lewat dataLib.getSkill(), dst.
 */
function systemDataFields() {
  const now = Math.floor(Date.now() / 1000);
  return {
    server_time: now,
    current_date: now,
    // kalau diisi, klien memanggil socket.setServer(nilai ini)
    pvp_server_status: 0,
    animation: [],
    news: [],
    ads_path: [],
    special_ads: [],
    proc: null,
  };
}

// ---------------------------------------------------------------
/* Bahan yang dibutuhkan tiap slot implant gauntlet.
 *
 * Dibaca dari GAUNTLET_UPGRADE_COST di konstruktor Gauntleluptade @3-143:
 *     item1144 Fire Stone Fragment       220 + 100.000 gold
 *     item1145 Wind Stone Fragment       220 + 200.000 gold
 *     item1146 Water Stone Fragment      220 + 300.000 gold
 *     item1147 Lightning Stone Fragment  220 + 400.000 gold
 *     item1148 Earth Stone Fragment      220 + 500.000 gold
 *     item1150 Chakra Stone Fragment     220 + 700.000 gold
 *
 * Tombol Implant (uBtn1..uBtn6) baru hidup kalau SEMUA syarat ini terpenuhi
 * (setPanelContent @1875-1995):
 *     toolkit.hasItem('wpn1596')
 *     stateObj<N> != 2                       slot belum ter-implant
 *     toolkit.getItemCount(<batu>) >= 220     bahannya cukup
 *
 * Batu-batu ini tidak dijual lewat servis AMF mana pun di panel -- di server
 * aslinya didapat dari event. Karena itu disediakan di sini: setel true untuk
 * membekali karakter 220 batu tiap jenis saat login, sehingga tombol Implant
 * bisa ditekan. Setel false kalau mau mengumpulkannya sendiri.
 */
// HARUS false. Memenuhi syarat 220 batu berarti menaruh 220 x 6 = 1320 entri
// di inventaris, dan MapMenu.countArrItems menelusuri seluruh entri tiap kali
// panel dibuka -- akibatnya
//     Error #1502: A script has executed for longer than 15 seconds
//         at MapMenu/countArrItems()
// dan Gear tidak pernah selesai digambar (tab barang tampak kosong).
//
// Syarat batunya sudah diturunkan ke 0 di Popup_Gauntlet_menu.swf, jadi
// tombol Implant hidup tanpa perlu satu batu pun. Nilai false di sini juga
// MEMBERSIHKAN 1320 entri yang telanjur masuk saat login berikutnya.
//
// Setel true hanya kalau memakai Popup_Gauntlet_menu.swf yang asli.
const BEKALI_BATU_GAUNTLET = false;
const BATU_GAUNTLET = ['1144', '1145', '1146', '1147', '1148', '1150'];

/* Mysterious Merchant / Legendary Skill Package
 * (swf/panels/limited_package_store_2018.swf, kelas LimitSkill2018).
 *
 * Papan "under construction" muncul kalau paketnya dianggap tidak ada.
 * getstatus @16-43 memutuskan begini:
 *
 *     if (result.package_data != null && result.package_type != 9) {
 *         typeleft   = result.package_type
 *         packageDataleft = result.package_data
 *         countdownRemainTimeleft = result.time_limit
 *         haveleft   = true
 *     } else if (typeleft == 9) haveleft = false
 *
 * Jadi package_type 9 (atau package_data null) = tutup. Nilai lainnya
 * memilih tata letak di check() @100-624:
 *     1 -> kotak tunggal 'leftone'
 *     2 -> 'twoboxleft' / 'threeboxleft' / 'fourboxleft'  menurut
 *          package_data.length (2 / 3 / selain itu)
 *     3 -> versi "update" dari ketiganya
 *
 * Tiap entri package_data cuma perlu DUA field:
 *     id    dipakai buyPackage @158-173 (packageIdForBuy) dan dikirim ke
 *           SkillPackageLimit.buySkillLimit([sessionKey, id])
 *     cost  STRING "hargaEmblem_hargaNormal", dipecah dengan "_".
 *           buyPackage @103-155: pemilik Emblem membayar potongan [0],
 *           pengguna biasa potongan [1]. display() @18-64 memakai keduanya
 *           untuk menghitung teks diskon: (normal - emblem) / normal * 100.
 *
 * Isi hadiahnya TIDAK ada di panel (gambar kotaknya tertanam di timeline),
 * jadi ditentukan di sini. buySkillLimit membalas res.cost yang dipakai
 * getBuyPackage @16-29 untuk mengurangi saldo akun di layar.
 */
const PAKET_MERCHANT = {
  // JANGAN pakai tipe 2 dengan daftar datar.
  //
  // getstatus @85-121: kalau typeleft == 2, klien menjalankan
  //     packageDataright = result.package_data[1]
  // sedangkan field packageDataright DIDEKLARASIKAN bertipe Array. Jadi
  // elemen ke-2 harus berupa LARIK (daftar paket untuk sisi kanan panel),
  // bukan satu entri paket. Mengirim daftar datar menghasilkan
  //     #1034 Type Coercion failed: cannot convert Object to Array
  //         at LimitSkill2018/getstatus()
  // dan panel berhenti sebelum sempat digambar.
  //
  // Tipe 1 hanya memakai sisi kiri ('leftone') dan tidak pernah menyentuh
  // cabang itu, jadi paling aman. Isi `daftar` boleh lebih dari satu entri;
  // dengan tipe 1 yang ditampilkan entri pertama (display() @18-27 membaca
  // packageDataleft[0].cost).
  tipe: 1,               // 1 = satu kotak (aman), 3 = versi "update", 9 = tutup
  batas_waktu: 604800,   // hitung mundur di panel, dalam detik (7 hari)

  // `id` HARUS STRING, dan isinya NOMOR SKILL saja (tanpa awalan "skill").
  //
  //   setPanelContent @483-498 menjalankan  packageDataleft[i].id.split('_')
  //   -> mengirim angka menghasilkan "#1006 value is not a function",
  //      karena Number tidak punya metode split.
  //
  //   @523-547 lalu mencari  SKILL_DATA['skill' + id]  dan @601-624 memakai
  //   hasilnya untuk mengisi teks skillName. Jadi id "902" -> skill902,
  //   yaitu Kinjutsu: Unstoppable Rage. Nama dan ikonnya diambil klien
  //   sendiri dari data_library, server tidak perlu mengirimnya.
  //
  // Catatan: sisi KANAN panel memakai bentuk berbeda (@3935-3957 memeriksa
  // potongan pertama terhadap 'skill', jadi id di sana berbentuk
  // "skill_902"). Sisi kanan belum dipakai karena butuh package_type 2.
  daftar: [
    { id: '902', cost: '1039_1299', isi: ['skill_902'] },
  ],
};

/* ====================================================================
 * DAFTAR MUSUH: Eudemon Garden dan Hunting House
 *
 * Pakai kolom "kunci" dari database/enemy.csv (enemy1 ... enemy346).
 * Hanya 209 di antaranya berstat lengkap; yang tidak lengkap tetap tampil
 * tapi bisa aneh saat bertarung.
 * ==================================================================== */

/* Eudemon Garden -- satu entri = satu "room" di panel OldHuntingHouse.
 *
 * BattleStatusResponse @90-233 memetakan tiap entri result.room jadi:
 *     boss    -> enemyId   LARIK id musuh, MAKSIMAL 2
 *                (panel cuma punya previewMc0 dan previewMc1)
 *     rank    -> nomor frame lencana rankMc
 *     rewards -> LARIK id barang, ditampilkan sebagai kemungkinan hadiah
 *     time    -> sisa pertarungan hari ini; 0 mematikan tombol serang
 *     xp/gold -> angka yang dipamerkan
 *
 * Konstanta panel: 5 room per halaman, maxEnemy 2, maxItem 6.
 * Kunci level diambil dari minLevel musuh PERTAMA.
 */
const EUDEMON_ROOM = [
  { boss: ['enemy338'],             rank: 1, time: 3, xp: 550, gold: 400,
    rewards: ['wpn_1498', 'set_2248'] },
  { boss: ['enemy339', 'enemy340'], rank: 2, time: 3, xp: 900, gold: 700,
    rewards: ['wpn_1343', 'back_557'] },
];

/* Hunting House (HuntingHouse2) -- dikelompokkan per zona di peta panel.
 *
 * getHuntingListResponse @54-122 membaca hunting_list, hunting_cost,
 * update_time, get_hunting_passport, dan show_item (STRING dipisah koma).
 *     zone0  diperlakukan khusus: hanya elemen pertama tiap sub-larik
 *     zoneN  larik id musuh; N memilih movieclip EasyBoss<N> di peta
 */
const HUNTING_ZONE = {
  zone0: [],
  zone1: ['enemy338', 'enemy339'],
  zone2: ['enemy340', 'enemy341'],
};

/* Hadiah yang tampil di jendela akhir pertarungan.
 *
 * MissionResult.init(..., rewardList, rewardGetList, ...):
 *     rewardList    <- field `reward`      = yang DIGAMBAR
 *     rewardGetList <- field `reward_get`  = penanda mana yang DIDAPAT
 * rewardDisplay @45-100 hanya mengulang rewardList. Batas 10 barang
 * (panel cuma punya rewardIcon_0 sampai rewardIcon_9).
 *
 * Entri berupa STRING "<jenis>_<nilai>", dipecah klien dengan "_".
 * Urutan pemeriksaannya memakai indexOf dan KRITIS: petxp diperiksa
 * sebelum xp, karena "petxp" mengandung "xp".
 *     petxp_N / xp_N / gold_N  -> masuk penghitung, TIDAK jadi ikon
 *     item_N / wpn_N / set_N / hair_N / back_N / skill_N / pet_N -> ikon
 */
const HADIAH_BOS = ['xp_50000', 'gold_100000'];
const HADIAH_MATERIAL = ['item_600', 'item_604', 'item_605', 'item_606'];

// Pool material boss yang bervariasi & semua ikonnya valid di data_library_en.swf
const POOL_MATERIAL_BOS = [
  'item_600', 'item_601', 'item_602', 'item_603', 'item_604', 'item_605', 'item_606', 'item_607',
  'item_608', 'item_609', 'item_610', 'item_611', 'item_612', 'item_613', 'item_614', 'item_615',
  'item_616', 'item_617', 'item_618', 'item_619', 'item_620', 'item_621', 'item_622', 'item_623',
  'item_624', 'item_625', 'item_626', 'item_627', 'item_628', 'item_629', 'item_630', 'item_631',
  'item_632', 'item_633', 'item_634', 'item_635', 'item_636', 'item_637', 'item_638', 'item_639',
  'item_640', 'item_641', 'item_642', 'item_643', 'item_644',
  'item_500', 'item_503', 'item_513', 'item_514', 'item_515', 'item_516', 'item_549',
];
const POOL_MATERIAL_LANGKA = [
  'item_501', 'item_517', 'item_518', 'item_636', 'item_642', 'item_1087', 'item_1088', 'item_1089', 'item_1092',
];

function pilihMaterialAcak(jumlah = 4) {
  const br = (worldConfig.loadConfig().bossRewards) || {};
  const cfgItems = Array.isArray(br.items) ? br.items : null;
  const isDefaultItems = !cfgItems || (
    cfgItems.length === HADIAH_MATERIAL.length &&
    cfgItems.every((v, i) => v === HADIAH_MATERIAL[i])
  );
  // Jika user sengaja mengatur item custom di Admin Panel, pakai itu + tetap acak 1-2 bonus unik
  if (!isDefaultItems && cfgItems.length > 0) {
    const out = [...new Set(cfgItems)].slice(0, 6);
    const bonus = POOL_MATERIAL_BOS[Math.floor(Math.random() * POOL_MATERIAL_BOS.length)];
    if (!out.includes(bonus) && out.length < 6) out.push(bonus);
    return out;
  }
  const n = Math.max(2, Math.min(6, jumlah));
  const picked = new Set();
  // 25% peluang dapat 1 material langka / pill / maple coin
  if (Math.random() < 0.25) {
    picked.add(POOL_MATERIAL_LANGKA[Math.floor(Math.random() * POOL_MATERIAL_LANGKA.length)]);
  }
  let guard = 0;
  while (picked.size < n && guard < 40) {
    guard++;
    picked.add(POOL_MATERIAL_BOS[Math.floor(Math.random() * POOL_MATERIAL_BOS.length)]);
  }
  return [...picked];
}

function hitungHadiahBosOrganik(tambahan) {
  const cfg = worldConfig.loadConfig();
  const xpMult = Math.max(1, Number(cfg.xpMultiplier) || 1);
  const active = chars.characterById(chars.getActiveId());
  const lv = Math.max(1, Number(active && active.level) || 1);

  // Ambil angka dasar dari config bossRewards jika ada, atau default dinamis
  const br = cfg.bossRewards || {};
  const baseArr = Array.isArray(br.base) ? br.base : [];
  let cfgXp = 50000;
  let cfgGold = 80000;
  for (const b of baseArr) {
    const mx = String(b || '').match(/^xp_(\d+)$/i);
    const mg = String(b || '').match(/^gold_(\d+)$/i);
    if (mx) cfgXp = Number(mx[1]) || cfgXp;
    if (mg) cfgGold = Number(mg[1]) || cfgGold;
  }

  const rawXpBase = (tambahan && tambahan.xp != null) ? Number(tambahan.xp) : cfgXp;
  const rawGoldBase = (tambahan && tambahan.gold != null) ? Number(tambahan.gold) : cfgGold;

  // Skala persentase dari level karakter (+ ~1.5%..2.5% per level) + variasi organik acak (±12%)
  const levelBoostXp = Math.round(rawXpBase * (lv * 0.018));
  const levelBoostGold = Math.round(rawGoldBase * (lv * 0.015));
  const jitterXp = 0.89 + Math.random() * 0.23;    // 0.89x .. 1.12x
  const jitterGold = 0.88 + Math.random() * 0.25;  // 0.88x .. 1.13x
  // Tambahkan sedikit digit organik (1..97) supaya tidak pernah bulat kaku 50000/100000
  const organicXp = Math.floor(Math.random() * 97) + 1;
  const organicGold = Math.floor(Math.random() * 97) + 1;

  const bossXp = Math.max(100, Math.round((rawXpBase + levelBoostXp) * jitterXp * xpMult) + organicXp);
  const bossGold = Math.max(100, Math.round((rawGoldBase + levelBoostGold) * jitterGold) + organicGold);
  const dropCount = 3 + (Math.random() < 0.55 ? 1 : 0); // 3 atau 4 material unik tiap battle
  const materials = pilihMaterialAcak(dropCount);
  return { bossXp, bossGold, materials };
}

const semuaHadiah  = () => {
  const { bossXp, bossGold, materials } = hitungHadiahBosOrganik();
  return [`xp_${bossXp}`, `gold_${bossGold}`, ...materials].slice(0, 10);
};
const barangHadiah = () => pilihMaterialAcak(3 + (Math.random() < 0.55 ? 1 : 0));

function beriHadiah(id) {
  const raw = String(id || '').trim();
  if (!raw) return null;
  const tok = raw.match(/^token_?(\d+)$/i);
  if (tok) {
    const c = chars.characterById(chars.getActiveId());
    if (c) { c.token = (Number(c.token) || 0) + Number(tok[1]); chars.save(); }
    return c;
  }
  const gld = raw.match(/^gold_?(\d+)$/i);
  if (gld) {
    const c = chars.characterById(chars.getActiveId());
    if (c) { c.gold = (Number(c.gold) || 0) + Number(gld[1]); chars.save(); }
    return c;
  }
  const xpM = raw.match(/^xp_?(\d+)$/i);
  if (xpM) {
    const c = chars.characterById(chars.getActiveId());
    if (c) { c.xp = (Number(c.xp) || 0) + Number(xpM[1]); chars.save(); }
    return c;
  }
  const sk = raw.match(/^skill_?(\d+)$/i);
  if (sk) return chars.addSkill(sk[1]);
  const pt = raw.match(/^pet_?(\d+)$/i);
  if (pt) return chars.addPet({ id: pt[1] });
  return chars.addItem(raw.replace('_', ''), 1);
}

/* Balasan baku untuk semua servis akhir-pertarungan.
 *
 * Battle memakai TIGA callback tergantung jalurnya:
 *     callBattleFinishHAV -> getBossRewardResponse02   (paling ketat)
 *     actionFinish_CB     -> getBossRewardResponse04
 *     jalur bos lain      -> getBossRewardResponse03
 *
 * Syarat Response02:
 *   reward, reward_get   WAJIB larik. @329/@342 di-coerce Array lalu @878
 *                        dibaca .length -> field hilang = null = #1009.
 *   result               null ATAU objek. @356 hanya menjaga terhadap null
 *                        lalu membaca result.add_favorability; mengirim
 *                        angka menghasilkan #1069 pada Number.
 *   extra_reward, extra_reward_get, pet
 *                        diuji Boolean(). Larik kosong bernilai TRUE di
 *                        AS3, jadi dikirim null supaya bloknya dilewati.
 */
function balasanHadiah(tambahan) {
  const { bossXp, bossGold, materials } = hitungHadiahBosOrganik(tambahan);
  let c = null;
  try { c = chars.addProgress(bossXp, bossGold); } catch { /* ignore */ }
  for (const mat of materials) {
    try { beriHadiah(mat); } catch { /* ignore */ }
  }
  const rewardList = [`xp_${bossXp}`, `gold_${bossGold}`, ...materials].slice(0, 10);
  return Object.assign({
    status: 1, error: null,
    result: null,                  // JANGAN angka
    reward: rewardList,            // WAJIB larik -- yang DIGAMBAR (sinkron dgn XP/Gold asli!)
    reward_get: materials,         // WAJIB larik -- penanda DIDAPAT (material acak unik!)
    reward_items: [],
    player_pet: [],
    extra_reward: null,
    extra_reward_get: null,
    pet: null,
    gold: bossGold, xp: bossXp, dmg: 0,
    double_reward: false,
    message: '',
    z9f: null,
    update_inventory: c ? { xp: c.xp, gold: c.gold, token: c.token || 0 } : undefined,
  }, tambahan || {});
}

/* Peta nomor ekor -> id pet, disalin dari tailPetArr di konstruktor
 * paymentTailPet: [0,146,141,131,86,74,73,71,68,65]. Indeks 0 dibuang,
 * jadi elemen ke-0 di sini = ekor 1.
 *     1 Ichibi  2 Nibi   3 Sanbi   4 Yobi    5 Gobi
 *     6 Rokubi  7 Nanabi 8 Hachibi 9 Kyubi
 */
const EKOR_KE_PET = ['146', '141', '131', '86', '74', '73', '71', '68', '65'];

/* ====================================================================
 * PAKET KLAIM (tombol PackageBtnNN di peta)
 *
 * Tiap tombol memuat popup_4th_claim_code_pNN.swf yang berbeda, tapi
 * semuanya kelas Anni4_ClaimCode dengan alur yang sama:
 *     gotoClaimPanel     -> SpecialReward.claim<Nama>Package([sessionKey])
 *     ClaimItemResponse  -> HANYA membaca res.message:
 *         == 'You do not have a claim for this package.'  -> buka toko
 *         selain itu                                       -> showOk(message)
 * Tanpa `message`, showOk(undefined) melempar #2007 di ConfirmationDoc.
 *
 * Isi paket dibaca dari show() tiap popup, yang menimpa ClaimRewardArr
 * menurut CHAR_GENDER (daftar di konstruktor cuma sisa salinan -- jangan
 * dipakai). Urutan: set, wpn, hair, back, skill, pet. Semua id sudah
 * dicocokkan ke data_library_en.
 * ==================================================================== */
const PAKET_KLAIM = {
  // popup_4th_claim_code_p8
  'SpecialReward.claimAugustPackage': { nama: 'August Package',
    g0: ['set_2248', 'wpn_1343', 'hair_683', 'back_557', 'skill_719', 'pet_71'],
    g1: ['set_2249', 'wpn_1343', 'hair_684', 'back_557', 'skill_719', 'pet_71'] },
  // popup_4th_claim_code_p11
  'SpecialReward.claimPatriotPackage': { nama: 'Patriot Package',
    g0: ['set_1430', 'wpn_1109', 'hair_429', 'back_427', 'skill_896', 'pet_205'],
    g1: ['set_1431', 'wpn_1109', 'hair_430', 'back_427', 'skill_896', 'pet_205'] },
  // popup_4th_claim_code_p15 -- Magic Emissary Set
  'SpecialReward.claimMagicPackage': { nama: 'Magic Package',
    g0: ['set_2424', 'wpn_1502', 'hair_765', 'back_688', 'skill_914', 'pet_157'],
    g1: ['set_2425', 'wpn_1502', 'hair_766', 'back_688', 'skill_914', 'pet_157'] },
  // popup_4th_claim_code_p16 -- Kendo Ronin Set + Hachibi
  'SpecialReward.claimSeptemberPackage': { nama: 'September Package',
    g0: ['set_2218', 'wpn_1342', 'hair_679', 'back_606', 'skill_703', 'pet_68'],
    g1: ['set_2219', 'wpn_1342', 'hair_680', 'back_606', 'skill_703', 'pet_68'] },
};

const KANTONG_PAKET = { set: 'bodysets', wpn: 'weapons', hair: 'hairs',
                        back: 'backitems', skill: 'skills' };

/* Apakah karakter sudah memiliki barang "<jenis>_<nomor>"? */
function sudahPunya(c, id) {
  const m = String(id).match(/^([a-z]+)_?(\d+)$/);
  if (!m) return false;
  const [, jenis, no] = m;
  if (jenis === 'pet') return (c.pets || []).some(p => String(p.id) === no);
  const bag = KANTONG_PAKET[jenis];
  return !!bag && (c[bag] || []).map(String).includes(no);
}

function klaimPaket(servis) {
  const p = PAKET_KLAIM[servis];
  const c = chars.characterById(chars.getActiveId()) || chars.firstCharacter();
  if (!p) {
    log('   paket belum dikenal: ' + servis);
    return { status: 1, error: null, result: null,
             message: 'Paket ini belum tersedia di server.' };
  }
  if (!c) return { status: 1, error: null, result: null, message: 'Karakter tidak ditemukan.' };

  const isi  = Number(c.gender) === 1 ? p.g1 : p.g0;
  const baru = isi.filter(id => !sudahPunya(c, id));
  if (!baru.length) {
    log('   ' + p.nama + ': semua isi sudah dimiliki');
    // JANGAN pakai kalimat 'You do not have a claim for this package.' --
    // kalimat persis itu membuat klien membuka toko, bukan menampilkan pesan.
    return { status: 1, error: null, result: null,
             message: p.nama + ' sudah pernah kamu klaim.' };
  }
  for (const id of baru) {
    try { beriHadiah(id); } catch (e) { log('   !! ' + id + ': ' + e.message); }
  }
  log('   ' + p.nama + ' diberikan: ' + baru.join(', '));
  return { status: 1, error: null, result: null,
           message: p.nama + ' berhasil diklaim!\n' +
                    'Muat ulang game untuk melihat semua barangnya.' };
}

/* ------------------------------------------------------------------ *
 * PANEL KAGE (kage_menu.swf, kelas ninjasaga.linkage.nine_kage)
 *
 *   Anni9th.kageMissionStatus([sk])            -> showResponseFunction
 *   Anni9th.selectKageMission([sk, guru 1..5]) -> getStatus
 *   Anni9th.claimKageMissionReward([sk, id])   -> getmissionStatus
 *
 * Bentuk balasan yang dibaca klien:
 *   kage          null = layar pilih guru; 'e1' Earth, 'l1' Lightning,
 *                 'f1' Fire, 'wa1' Water, 'wi1' Wind
 *   mission       14 entri { mission_id:'<prefix><1..14>', reward:['jenis_no'],
 *                 target:{item_112x:n}, claim_status:0/1/2 }
 *                 (2 = sudah diklaim/centang; misi ke-n baru bisa dibuka
 *                 kalau misi sebelumnya 2). getmissionStatus menentukan guru
 *                 dari mission[0].mission_id, jadi larik ini tidak boleh
 *                 kosong di balasan klaim.
 *   learned_kaga  larik prefix guru yang sudah tamat (isKageLearned)
 *   completed     SELALU false: true membuka popup 'kageskill_package'
 *                 yang swf-nya tidak ada.
 *   target        essence yang disyaratkan tombol Claim (getItemCount >= n).
 *                 Essence aslinya didapat dari 'kage_battle' yang swf-nya
 *                 tidak ada, jadi syaratnya dikosongkan (KAGE_BUTUH_ESSENCE).
 * Klien TIDAK menambahkan hadiah ke tas sendiri -> server yang menyimpan.
 * ------------------------------------------------------------------ */
const KAGE_BUTUH_ESSENCE = false;   // true = tiap misi minta 1 essence elemennya
const KAGE_GURU = {
  1: { prefix: 'e1',  huruf: 'e',  nama: 'Earth',     essence: 'item_1127', skill: ['skill_892', 'skill_893', 'skill_915'] },
  2: { prefix: 'l1',  huruf: 'l',  nama: 'Lightning', essence: 'item_1128', skill: ['skill_890', 'skill_891', 'skill_914'] },
  3: { prefix: 'f1',  huruf: 'f',  nama: 'Fire',      essence: 'item_1126', skill: ['skill_888', 'skill_889', 'skill_913'] },
  4: { prefix: 'wa1', huruf: 'wa', nama: 'Water',     essence: 'item_1129', skill: ['skill_896', 'skill_897', 'skill_916'] },
  5: { prefix: 'wi1', huruf: 'wi', nama: 'Wind',      essence: 'item_1130', skill: ['skill_894', 'skill_899', 'skill_917'] },
};
const KAGE_JUMLAH_MISI = 14;
// Misi ke-5, ke-10 dan ke-14 memberi tiga skill guru; sisanya essence elemennya.
const KAGE_MISI_SKILL = { 5: 0, 10: 1, 14: 2 };

function guruDariPrefix(prefix) {
  for (const n of Object.keys(KAGE_GURU)) if (KAGE_GURU[n].prefix === prefix) return KAGE_GURU[n];
  return null;
}

function hadiahMisiKage(guru, no) {
  return (no in KAGE_MISI_SKILL) ? guru.skill[KAGE_MISI_SKILL[no]] : guru.essence;
}

function daftarMisiKage(guru, misi) {
  const out = [];
  for (let no = 1; no <= KAGE_JUMLAH_MISI; no++) {
    const id = guru.huruf + no;
    const target = {};
    if (KAGE_BUTUH_ESSENCE && !(no in KAGE_MISI_SKILL)) target[guru.essence] = 1;
    out.push({ mission_id: id, reward: [hadiahMisiKage(guru, no)], target,
               claim_status: Number(misi[id]) === 2 ? 2 : 1 });
  }
  return out;
}

function karakterKage() {
  return chars.characterById(chars.getActiveId()) || chars.firstCharacter();
}

function balasanKage(st, guruPaksa) {
  const guru = guruPaksa || (st.kage ? guruDariPrefix(st.kage) : null);
  return {
    status: 1, error: null, result: null,
    kage: st.kage || null,
    mission: guru ? daftarMisiKage(guru, st.misi) : [],
    learned_kaga: st.learned.slice(),
    completed: false,
  };
}

function kageStatus() {
  return balasanKage(chars.stateKage(karakterKage()));
}

function kagePilih(args) {
  const n = Number(args && args[1]);
  const guru = KAGE_GURU[n];
  const st = chars.stateKage(karakterKage());
  if (!guru) { log('   Kage: guru tak dikenal (' + (args && args[1]) + ')'); return balasanKage(st); }
  if (st.kage !== guru.prefix) { st.kage = guru.prefix; st.misi = {}; }
  chars.setKage(st);
  log('   Kage dipilih: ' + guru.nama + ' (' + guru.prefix + ')');
  return balasanKage(st);
}

function kageKlaim(args) {
  const id = String((args && args[1]) || '');
  const st = chars.stateKage(karakterKage());
  const guru = st.kage ? guruDariPrefix(st.kage) : null;
  if (!guru) {
    // Klik ganda setelah guru tamat: getmissionStatus tetap membaca
    // mission[0].mission_id, jadi kirim ulang 14 misi guru itu (semua centang).
    log('   Kage: klaim tanpa guru aktif (' + id + ')');
    const hm = id.match(/^([a-z]+)\d+$/);
    const lama = hm && Object.values(KAGE_GURU).find(g => g.huruf === hm[1]);
    if (!lama) return balasanKage(st);
    const semua = {};
    for (let i = 1; i <= KAGE_JUMLAH_MISI; i++) semua[lama.huruf + i] = st.learned.includes(lama.prefix) ? 2 : 1;
    return balasanKage({ kage: null, misi: semua, learned: st.learned }, lama);
  }

  const m = id.match(/^([a-z]+)(\d+)$/);
  const no = m && m[1] === guru.huruf ? Number(m[2]) : 0;
  if (!(no >= 1 && no <= KAGE_JUMLAH_MISI)) {
    log('   Kage: misi ' + id + ' bukan milik guru ' + guru.nama);
    return balasanKage(st);
  }
  if (Number(st.misi[id]) === 2) { log('   Kage: ' + id + ' sudah diklaim'); return balasanKage(st); }
  if (no > 1 && Number(st.misi[guru.huruf + (no - 1)]) !== 2) {
    log('   Kage: ' + id + ' terkunci (misi sebelumnya belum diklaim)');
    return balasanKage(st);
  }

  const hadiah = hadiahMisiKage(guru, no);
  try { beriHadiah(hadiah); } catch (e) { log('   !! hadiah ' + hadiah + ': ' + e.message); }
  st.misi[id] = 2;
  log('   Kage ' + guru.nama + ' misi ' + no + ' diklaim -> ' + hadiah);

  // Semua misi selesai: guru ditandai tamat dan layar kembali ke pilih guru.
  // Balasan kali ini tetap membawa 14 misi (klien membaca guru dari
  // mission[0]); status baru baru terlihat saat panel dibuka lagi.
  let selesai = true;
  for (let i = 1; i <= KAGE_JUMLAH_MISI; i++) if (Number(st.misi[guru.huruf + i]) !== 2) selesai = false;
  const balas = balasanKage(st, guru);
  if (selesai) {
    if (!st.learned.includes(guru.prefix)) st.learned.push(guru.prefix);
    st.kage = null; st.misi = {};
    balas.learned_kaga = st.learned.slice();
    log('   Kage ' + guru.nama + ' TAMAT');
  }
  chars.setKage(st);
  return balas;
}

const handlers = {

  // Panel Kage -- lihat blok PANEL KAGE di atas.
  'Anni9th.kageMissionStatus':      () => kageStatus(),
  'Anni9th.selectKageMission':      (args) => kagePilih(args),
  'Anni9th.claimKageMissionReward': (args) => kageKlaim(args),

  'SystemService.requireLogin': () => ({ status: 1, error: null }),

  // args: [uid, snsType, build, "", tokenSha1, null, null, lang]
  'SystemService.snsLogin': (args) => {
    const lang = (args && args[7]) || 'en';
    const rawUid = args && args[0];
    const acc = accountManager.resolveAccountFromUidOrName(rawUid);
    const accId = acc ? Number(acc.id) : 1;
    const allChars = chars.listCharacters();
    const maxTok = allChars.reduce((m, c) => Math.max(m, Number(c && c.token) || 0), 0);
    ACCOUNT.balance = maxTok > 0 ? maxTok : 999999999;
    const winKey = createWindowSessionKey();
    sessionAccountMap.set(winKey, accId);
    saveSessionsCache();
    const winAccount = Object.assign({}, ACCOUNT, { id: accId, sessionKey: winKey });
    log('   [Multi-Account] Login akun #' + accId + ' (' + (acc ? acc.username : 'default') + ') -> sesi ' + winKey);
    return {
      status: 1,
      error: null,
      result: [winAccount.id, winAccount.type, winAccount.balance, winAccount.sessionKey],
      signature: signAccount(winAccount),
      country_area: 'ID',
      isNewAccount: IS_NEW_ACCOUNT,
      promote_id: 0,
      isTrialEmblem: 0,
      isExpired: 0,
      account_lock: null,

      // Status security password akun. NinjaSaga.onAmfLoginResult @705-708:
      //     Main.accRegActiveStatus = res.account_registered_password;
      //     Main.accRegTutStatus    = res.account_registered_tutored;
      // Konstanta di ninjasaga::Main:
      //     ACC_REG_ACTIVE_STATUS_NOT_REGISTERED = 0
      //     ACC_REG_ACTIVE_STATUS_ACTIVE         = 1
      //     ACC_REG_TUT_STATUS_NONE = 0, ACC_REG_TUT_STATUS_READ = 1
      //
      // ClanPanel.confirmDonateTokenPromptSecurity @7-18 membandingkannya:
      //     if (accRegActiveStatus == ACC_REG_ACTIVE_STATUS_ACTIVE)
      //         showSecurityPasswordConfirmation(..., confirmDonateToken, ...)
      //     else
      //         showSecurityPasswordSignupInvitation(...)   <-- notice signup
      //
      // Selama nilainya 0, donasi TOKEN tidak pernah sampai ke
      // ClanManagement.donateToken -- klien berhenti di tawaran pendaftaran.
      // Donasi GOLD tidak lewat jalur ini, makanya gold sudah bisa.
      account_registered_password: 1,   // 1 = ACTIVE
      account_registered_tutored:  1,   // 1 = READ, lewati tutorialnya

      swf_versions: SWF_VERSIONS,
      lang,
      serverTime: Math.floor(Date.now() / 1000),
    };
  },

  'ReportService.reportAmfError2': () => ({ status: 1, error: null }),

  // --- Karakter -----------------------------------------------

  // args: [sessionKey, nama, gender, elemen, warnaKulit, rambut, wajah]
  'CharacterDAO.createCharacter': (args) => {
    const reqSk = (args && typeof args[0] === 'string' && args[0].startsWith('localdev')) ? args[0] : null;
    const accId = (reqSk && sessionAccountMap.get(reqSk)) || ACCOUNT.id || 1;
    const c = chars.createCharacter(args);
    accountManager.attachCharacterToAccount(accId, c.character_id);
    log('   karakter dibuat: ' + c.name + ' (id ' + c.character_id + ', akun #' + accId + ')');
    return {
      status: 1, error: null,
      result: chars.databaseCharacter(c),
      character_id: c.character_id,
    };
  },

  // PENTING: klien membaca tiap entri sebagai ARRAY BERINDEKS ANGKA,
  // bukan objek. Dari SelectCharMenu.setupSelectMenu:
  //
  //   charactersList[i][0]  -> character_id
  //   charactersList[i][1]  -> charName.text
  //   charactersList[i][2]  -> charLevel.text
  //   charactersList[i][3]  -> gender (0 = pria, selain itu wanita)
  //
  // Mengirim objek dengan nama field lengkap membuat slot tampil kosong
  // (tulisan "text" bawaan TextField tidak pernah tergantikan).
  'CharacterDAO.getCharactersList': (args) => {
    const reqSk = (args && typeof args[0] === 'string' && args[0].startsWith('localdev')) ? args[0] : null;
    const accId = (reqSk && sessionAccountMap.get(reqSk)) || ACCOUNT.id || 1;
    const acc = accountManager.getAccountById(accId);
    const friends = loadFriends();
    let list = [];
    if (acc && Array.isArray(acc.character_ids)) {
      for (const cid of acc.character_ids.slice(0, 6)) {
        const ch = chars.characterById(cid) || friends[String(cid)];
        if (ch) list.push(ch);
      }
    } else {
      list = chars.listCharacters().slice(0, 6);
    }
    log('   [Akun #' + accId + ' ' + (acc ? acc.username : '') + '] jumlah karakter: ' + list.length +
        (list.length ? '  ->  ' + list.map(c => c.name + ' lv' + c.level).join(', ') : ''));
    return {
      status: 1,
      error: null,
      result: list.map(c => [
        c.character_id,
        c.name,
        String(c.level),
        Number(c.gender) || 0,
      ]),
    };
  },

  // Dipanggil saat pemain mengklik slot karakter.
  // Responsnya diproses DataParser.parseRawCharacter, yang memakai
  // format MENTAH (baris database) — bukan format databaseCharacter().
  // Lihat rawCharacter() di chardata.js.
  'CharacterDAO.getCharacterById': (args) => {
    const reqSk = (args && typeof args[0] === 'string' && args[0].startsWith('localdev')) ? args[0] : null;
    const idDiminta = args && args[1];
    // Jika karakter berasal dari friends.json (akun #2..#20), otomatis jadikan playable di characters.json!
    if (idDiminta != null && !chars.characterById(idDiminta)) {
      const friends = loadFriends();
      const fObj = friends[String(idDiminta)];
      if (fObj) {
        chars.importFriendAsPlayable(fObj);
        log('   [Multi-Account] Karakter friend #' + idDiminta + ' (' + fObj.name + ') diaktifkan sebagai playable!');
      }
    }
    const dipakai = chars.setActiveCharacter(idDiminta);
    const c = dipakai ? chars.characterById(dipakai) : chars.firstCharacter();
    if (!c) return { status: 1, error: null, result: null };
    if (reqSk) {
      sessionCharMap.set(reqSk, String(c.character_id));
      saveSessionsCache();
      log('   [Multi-Window] Sesi ' + reqSk + ' terikat ke karakter ' + c.name + ' (id=' + c.character_id + ')');
    }
    if (!dipakai && idDiminta != null) {
      log('   !! id karakter ' + idDiminta + ' tidak ada, memakai karakter pertama');
    }
    log('   karakter dipilih: ' + c.name + ' lv' + c.level +
        ' (id=' + (chars.getActiveId() || '?') + ')');

    // Bekali batu gauntlet kalau kurang dari 220. Tombol Implant memeriksa
    // toolkit.getItemCount(<batu>) >= 220 dari inventaris hasil login, jadi
    // penambahannya harus terjadi SEBELUM rawCharacter() disusun.
    if (BEKALI_BATU_GAUNTLET) {
      // Ditulis sebagai BAHAN, bukan barang biasa. Dua alasan:
      //   - Toolkit.getItemCount @101-131 memakai getDisplayData(id).type
      //     lalu mencari di inventaris TYPE_MATERIAL; batu di character_item
      //     tidak akan pernah terhitung, jadi tetap tampil 0/220
      //   - character_material memakai format "id:jumlah", jadi 6 potongan
      //     saja -- bukan 1320 entri yang membuat tab Consumable Item
      //     kelebihan kapasitas
      // Buang dulu batu yang pernah masuk ke inventaris BARANG. Selama masih
      // di sana, MapMenu.countArrItems menelusuri 1300+ entri dan tiap
      // pencarian gagal ("(count) Item not exist :: ID-item1147-"), sampai
      // Flash memutusnya dengan
      //     #1502 A script has executed for longer than 15 seconds
      // di updateEquipmentList -- itulah sebab panel Gear tidak pernah
      // selesai menggambar isinya.
      const dibuang = chars.bersihkanBatuGauntlet(BATU_GAUNTLET);
      if (dibuang) log('   batu salah tempat dibuang dari inventaris: ' + dibuang + ' entri');

      const kurang = [];
      for (const b of BATU_GAUNTLET) {
        const punya = Number((c.materials || {})[b]) || 0;
        if (punya < 220) { chars.setMaterial(b, 220); kurang.push('item' + b); }
      }
      if (kurang.length) log('   bahan gauntlet dilengkapi (220): ' + kurang.join(', '));
    } else {
      // Buang batu yang terlanjur masuk, supaya Gear tidak lagi kelebihan
      // kapasitas. Barang lain tidak disentuh.
      const dibuang = chars.bersihkanBatuGauntlet(BATU_GAUNTLET);
      if (dibuang) log('   batu gauntlet dibersihkan dari inventaris: ' + dibuang + ' entri');
      for (const b of BATU_GAUNTLET) chars.setMaterial(b, 0);
    }

    return { status: 1, error: null,
             result: chars.rawCharacter(chars.characterById(chars.getActiveId()) || c,
                                        args && args[0]) };
  },

  // Pemilihan kelas Special Jounin. args: [sessionKey, nomorKelas]
  //
  // ExamPanel.onAmfSPClassResult() hanya butuh status=1; setelah itu klien
  // sendiri yang menulis kelasnya ke DBCharacterData.CONTROL, memberi skill
  // kelas dari CLASS_SKILL_ARR[spClass-1], plus set1090/set1091 dan skill345.
  // Tapi semua itu hanya di memori — server WAJIB menyimpannya dan
  // mengirimkannya balik lewat character_control (lihat rawCharacter),
  // kalau tidak kelasnya hilang setiap relogin.
  'CharacterDAO.SJClassSelect': (args) => {
    const kelas = args && args[1];
    const hasil = chars.simpanKelasSJ(kelas);
    if (hasil) {
      log('   kelas Special Jounin dipilih: ' + hasil.kelas +
          (hasil.berubah ? ' (sebelumnya ' + hasil.lama + ')' : ' (tidak berubah)'));
    } else {
      log('   !! nomor kelas tidak dikenali: ' + kelas);
    }
    return { status: 1, error: null };
  },

  // Pembelian pet dari Pet Centre.
  // Argumen (dari PetShop.amfBuyItem @73):
  //     [sessionKey, petId, namaPet, bahasa]     mis. ["...", "2", "Chiko", "en"]
  //
  // PetShop.onAmfBuyItemResult TIDAK lewat Main.validateAmfResponse -- yang
  // dibaca cuma response.result, dan hanya kalau result.equipped bernilai
  // true. Lihat komentar di chardata.petBuyResult() untuk rinciannya.
  //
  // Klien selalu MENGAKTIFKAN pet yang baru dibeli (deactivatePet lalu
  // initPet), jadi server mencatat hal yang sama supaya keduanya sepakat
  // setelah muat ulang.
  'CharacterDAO.buyPet': (args) => {
    const id   = String((args && args[1]) != null ? args[1] : '');
    const nama = String((args && args[2]) != null ? args[2] : '');
    if (!id) {
      log('   !! buyPet tanpa id: ' + JSON.stringify(args));
      return { status: 1, error: null, result: null };
    }

    // swfName/clsName dari PET_DATA (petdata.js) -- sumber yang sama dengan
    // yang dipakai klien, jadi grafis dan hash-nya pasti cocok.
    const a = chars.petAsset(id);
    const bisa = chars.petBisaBertarung(id);
    const pet = chars.addPet({
      id, name: nama || a.name, level: 1, xp: 0,
      equipped: true,                 // pet baru selalu jadi pet aktif
    });
    if (!bisa) {
      log('   !! PET_DATA tidak punya blok skill untuk pet ' + id + ' -- pet ini ' +
          'TIDAK BISA bertarung (giliran pet akan membekukan pertarungan). ' +
          'Disimpan sebagai cadangan saja.');
    }

    const bayar = chars.bayarPet(id);
    // equipped hanya true kalau pet-nya memang bisa bertarung; kalau tidak,
    // klien melewati blok initPet dan pet cukup muncul setelah muat ulang.
    const hasil = chars.petBuyResult(pet, ACCOUNT.sessionKey);
    hasil.equipped = !!pet.equipped;

    log('   pet dibeli: id=' + id + ' "' + pet.name + '" swf=' + a.swfName +
        ' cls=' + a.clsName + ' (dipasang sebagai pet aktif)' +
        '  total=' + chars.listPets().length);
    if (bayar) {
      log('   harga: ' + bayar.gold + ' gold + ' + bayar.token + ' token  ->  ' +
          'sisa ' + bayar.sisaGold + ' gold, ' + bayar.sisaToken + ' token');
    }
    log('   hash pet: ' + [hasil.id, hasil.swfName, hasil.clsName,
                           hasil.level, hasil.xp].join(',') + '  -> ' + hasil.hash);

    return { status: 1, error: null, result: hasil };
  },

  // Status misi latihan Sennin, dipanggil MissionPanel_2.getSagaMissionStatus
  // setiap kali panel misi dibuka. args: [sessionKey]
  //
  // Balasan generik {result: []} membuat sageMissionResponse melempar #1010
  // SEBELUM hideAmfLoading(), sehingga layar loading tidak pernah ditutup dan
  // panel misi tampak blank. result WAJIB objek dengan status + array mission
  // -- lihat komentar di chardata.statusMisiSennin().
  'SSTraining.getMissionStatus': () => {
    const aktif = chars.getActiveId();
    const c = (aktif && chars.characterById(aktif)) || chars.firstCharacter();
    const hasil = chars.statusMisiSennin(c || {});
    log('   misi Sennin: status=' + hasil.status +
        (hasil.status === 0 ? ' (terbuka)' : ' (terkunci, rank <= 7)') +
        '  misi=' + hasil.mission.map(m => m.id).join(','));
    return { status: 1, error: null, result: hasil };
  },

  // Mengaktifkan pet dari panel Pets. args: [sessionKey, petId]
  // Klien sudah menukar pet aktifnya sendiri; ini yang membuat pilihannya
  // bertahan setelah muat ulang.
  'CharacterDAO.activatePet': (args) => {
    const id = (args && args[1]) != null ? String(args[1]) : null;
    const hasil = chars.setPetEquipped(id);
    if (hasil && hasil.ditolak) {
      log('   !! aktivasi pet ' + id + ' ditolak: tidak ada data skill di PET_DATA');
      return { status: 0, error: 'pet has no skill data' };
    }
    if (hasil && hasil.ketemu) log('   pet aktif -> id=' + hasil.id);
    else log('   pet dilepas (tidak ada yang aktif), id diminta=' + id);
    return { status: 1, error: null, result: 0 };
  },

  // Menonaktifkan pet aktif. args: [sessionKey]
  'CharacterDAO.deactivatePet': () => {
    chars.setPetEquipped(null);
    log('   semua pet dinonaktifkan');
    return { status: 1, error: null, result: 0 };
  },

  // Melatih skill pet dari panel Pets.
  // args: [sessionKey, petId, indeksSkill, mataUang]   mis. ["...", 13, 0, "token"]
  //
  // MapMenu.trainPetSkillResult meneruskan response.result ke
  // Pet.setupAvailableSkills -> PetBase.setupAvailableSkills, yang di @97-102
  // membaca `skills.length`. Kalau result bukan Array, koersi `as Array`
  // menghasilkan null -> #1009 dan panel membeku. Jadi result WAJIB berupa
  // ARRAY indeks skill, bukan angka.
  'CharacterDAO.trainPetSkill': (args) => {
    const petId = (args && args[1]) != null ? String(args[1]) : '';
    const index = (args && args[2]) != null ? Number(args[2]) : 0;
    const mata  = (args && args[3]) != null ? String(args[3]) : 'gold';

    const hasil = chars.latihSkillPet(petId, index, mata);
    if (!hasil) {
      log('   !! trainPetSkill: pet ' + petId + ' tidak ada di koleksi');
      // Tetap kirim ARRAY supaya klien tidak melempar #1009.
      return { status: 1, error: null, result: [] };
    }
    if (hasil.ditolak) {
      log('   !! trainPetSkill ditolak: ' + hasil.ditolak);
      return { status: 1, error: null, result: hasil.skills };
    }

    log('   latih skill pet ' + petId + ' indeks ' + index +
        ' (butuh level ' + hasil.levelMin + ', bayar ' +
        hasil.biaya.gold + ' gold + ' + hasil.biaya.token + ' token)' +
        '  ->  skills=[' + hasil.skills.join(',') + ']' +
        '  sisa ' + hasil.sisaGold + ' gold, ' + hasil.sisaToken + ' token');

    return { status: 1, error: null, result: hasil.skills };
  },

  // Status klan, dipanggil MapMenu sebelum memuat clan_panel.swf.
  // args: [sessionKey]. Balasan generik tidak memicu error, tapi handler ini
  // membuat tombol Clan menampilkan keadaan yang benar.
  // Graduasi Sennin / Lv80 exam. args: [sessionKey]
  //
  // Dipanggil SenninExamPanel.amfClaimReward(). Callback-nya
  // confirmClaimReward() membaca satu field:
  //
  //     rewardStatus = int(response.character_reward);
  //     ... rewardList[rewardStatus - 1].length ...     <- #1010 kalau 0
  //
  // Jadi character_reward WAJIB 1, 2, atau 3 -- JANGAN 0/null/undefined.
  // Kalau memang mau menolak klaim, balas status 0 + error terisi; klien
  // berhenti di validateAmfResponse sebelum menyentuh rewardList.
  //
  // Tier ditentukan dari riwayat misi: EXAM_SENNIN (hard) -> 3 (rank 9),
  // EXAM_SENNIN_EASY -> 2 (rank 8), selain itu 1.
  'CharacterDAO.NTClassSelect': () => {
    const hasil = chars.graduasiSennin();
    if (hasil) {
      log('   graduasi Sennin: tier=' + hasil.tier +
          ' rank=' + hasil.rankLama + '->' + hasil.rank +
          ' gender=' + hasil.gender +
          ' barang=' + hasil.barang.join(','));
      return { status: 1, error: null, character_reward: hasil.tier };
    }
    // Karakter tidak ketemu: tetap kirim tier valid supaya panel tidak crash.
    log('   !! graduasi Sennin: karakter aktif tidak ditemukan, kirim tier 1');
    return { status: 1, error: null, character_reward: 1 };
  },

  // Notice ujian Special Jounin sudah dilihat. args: [sessionKey]
  //
  // Dikirim Main.SJENoticeOk saat tombol OK di popup ditekan.
  // Main.onSJENoticeResult @19-26 hanya menaikkan Central.main.sje_notice di
  // MEMORI, jadi tanpa handler ini notice-nya kembali setiap kali halaman
  // dimuat ulang -- Main.updateMapSideBtn membacanya dari
  // sje_end_date_notice yang dikirim server.
  'CharacterDAO.watchSJENotice': () => {
    const hasil = chars.tandaiSJENotice();
    if (hasil) {
      log(hasil.sudah
        ? '   notice SJE: sudah ditandai sebelumnya'
        : '   notice SJE ditandai sudah dilihat -- tidak muncul lagi setelah reload');
    }
    return { status: 1, error: null, result: 0 };
  },

  // Status klan, dipanggil MapBase.onClickClan sebelum panel dibuka.
  // args: [sessionKey]
  //
  // MapBase.getClanStatus (map_1.swf, method 283):
  //
  //     Central.main.hideAmfLoading();
  //     Central.main.ClanStatus = res.clan_status;        // @17  TINGKAT ATAS
  //     if (res.result.account_locked) {                  // @24-30
  //         Central.main.showOk(res.result.lock_message, new Function());
  //         return;                                       // panel TIDAK dibuka
  //     }
  //     this.onShowClan();                                // @57 -> panel.show("clan_panel")
  //
  // Dua hal yang gampang salah:
  //  1. `clan_status` dibaca di TINGKAT ATAS response, bukan di dalam result.
  //  2. `result` harus OBJEK. Kalau berupa angka, res.result.account_locked
  //     melempar #1069 (Number kelas tertutup, tidak punya properti itu).
  //     Pada Object dinamis, properti tak dikenal cuma jadi undefined.
  //
  // account_locked falsy -> onShowClan() dipanggil dan clan_panel dibuka.
  'ClanService.getClanStatus': () => {
    const punya = !!chars.klanAktif();
    log('   status klan: akun tidak dikunci, panel dibuka' +
        (punya ? ' (sudah punya klan)' : ' (belum punya klan)'));
    return {
      status: 1,
      error: null,
      clan_status: punya ? 1 : 0,
      result: {
        account_locked: 0,     // truthy = akun dikunci, panel tidak dibuka
        lock_message: '',
      },
    };
  },

  // Data klan untuk ClanPanel. args: [sessionKey]
  //
  // ClanPanel.getClanResponse (clan_panel.swf, method 1153):
  //
  //     if (!validateAmfResponse(res)) return;
  //     if (res.getclan_key != null) clanGetKey = String(res.getclan_key);
  //     Server_Time = res.server_time;
  //     st = int(res.result as int);                       // @64-72
  //     clanDate = res.clan_lang[ lang == ZH ? 0 : 1 ];    // @87-114  <-- #1010
  //     switch (st) {
  //       case 0: gotoAndPlay(NO_CLAN_TL); break;          // belum punya klan
  //       case 1:
  //       case 3: Clan.clanData    = res.clan_data;
  //               Clan.buildingData = res.building_data;
  //               gotoBase(); break;
  //       case 2: showOk(res.message, hide); break;
  //     }
  //     remainingTime = res.remaining_time;
  //     bonusBoardReputationArr = [res.today_reputation,
  //                                res.target_reputation,
  //                                res.extra_reputation];
  //     showBonusBoard = res.daily_reputation_show;
  //
  // `clan_lang` dibaca DI LUAR switch, jadi WAJIB ada berapa pun nilai result,
  // dan harus array dengan minimal 2 elemen (indeks 0 untuk bahasa ZH, 1 untuk
  // selainnya). Tanpa itu res.clan_lang[1] -> #1010, callback berhenti sebelum
  // gotoAndPlay, dan panel tidak pernah digambar -- itulah layar putihnya.
  //
  // result 0 = belum punya klan; panel membuka layar buat/cari klan.
  'ClanService.getClan': () => {
    const seasonInfo = timeManager.syncClanSeason();
    const wib = timeManager.getWibNow();
    const clan = chars.klanAktif();

    const dasar = {
      status: 1,
      error: null,
      getclan_key: null,
      server_time: wib.sec,
      season: seasonInfo.season,
      clan_lang: [
        'Season ' + seasonInfo.season + ' (Reset tgl 25 WIB)',
        'Season ' + seasonInfo.season + ' • Reset tgl 25 WIB (' + seasonInfo.dateWib + ')',
      ],
      remaining_time: seasonInfo.remainingSec,
      today_reputation: clan ? (Number(clan.reputation) || 0) : 0,
      target_reputation: 10000,
      extra_reputation: 500,
      daily_reputation_show: true,
      stamina_item: 5,
      group_id: null,
      message: '',
    };

    if (!clan) {
      log('   data klan: result=0 (belum punya klan, Season ' + seasonInfo.season + ' WIB)');
      return Object.assign(dasar, { result: 0, clan_data: {}, building_data: [] });
    }
    const reqDb = loadClanRequests();
    const dbClans = loadClansDb();
    const dbMatch = dbClans.find(cl =>
      Number(cl.id) === Number(clan.id) ||
      String(cl.name || '').toLowerCase() === String(clan.name || '').toLowerCase()
    );
    const effectiveId = dbMatch ? Number(dbMatch.id) : Number(clan.id);
    const pendingReqs = Array.isArray(reqDb[String(effectiveId)]) ? reqDb[String(effectiveId)] : [];
    const clanOut = Object.assign({}, clan, {
      id: effectiveId,
      reputation: dbMatch ? Math.max(Number(clan.reputation) || 0, Number(dbMatch.reputation) || 0) : (Number(clan.reputation) || 0),
      new_request: pendingReqs.length,
      member_number: chars.anggotaKlan().length,
    });
    log('   data klan: result=1 "' + clan.name + '" Season ' + seasonInfo.season + ' anggota ' +
        clanOut.member_number + '/' + clan.member_slots + ' (pending req=' + pendingReqs.length + ')');
    const bangunan = chars.daftarBangunan();
    if (bangunan.length) {
      log('   bangunan klan: ' +
          bangunan.map(b => chars.BUILDING_DATA[b.id].name + ' Lv' + b.level).join(', '));
    }
    return Object.assign(dasar, { result: 1, clan_data: clanOut, building_data: bangunan });
  },

  'ClanService.getRemainingTime': () => {
    const seasonInfo = timeManager.syncClanSeason();
    return { status: 1, error: null, remaining_time: seasonInfo.remainingSec, season: seasonInfo.season };
  },

  // Penyerahan hasil misi latihan Sennin (grade S / SS training).
  // args: [sessionKey, idMisi, itemDipakai, gagal(0|1), hash]
  //        mis. [..., "msn280", [], 0, ...]
  //
  // Mission.completeMission @3306 memasang callback ANONIM (code_library
  // method 844) sebagai penerima balasan:
  //
  //      0: getlocal1                     res
  //      1: getproperty update_inventory  <-- TANPA penjagaan
  //      4: pushfalse
  //      5: setproperty showPopup         <-- #1010 kalau update_inventory tidak ada
  //     15: validateAmfResponse(res)
  //     36: getproperty SENJUTSU_SS
  //     64: pushbyte 30
  //     67: updateData(SENJUTSU_SS, int(...) + 30)
  //
  // Beda dengan Mission.getSGradeResponse yang @6 punya
  // `if (res.update_inventory)`, di sini baris PERTAMA langsung menulis ke
  // properti objek yang tidak ada. Jadi update_inventory wajib berupa objek;
  // isinya boleh apa saja, klien menyetel showPopup sendiri.
  //
  // args[3]: 0 dari completeMission, 1 dari failMission.
  'SSTraining.finishSSMission': (args) => {
    const idMisi = (args && args[1]) ? String(args[1]) : '';
    const gagal  = Number(args && args[3]) === 1;

    if (idMisi && !gagal) {
      const m = chars.recordMission(idMisi);
      if (m) {
        log('   misi Sennin selesai: msn' + m.no +
            '  (total misi tercatat: ' + m.total + ')');
      } else {
        log('   !! id misi Sennin tidak dikenali: ' + idMisi);
      }
    } else if (gagal) {
      log('   misi Sennin GAGAL: ' + idMisi);
    }

    // Klien menambah 30 poin SENJUTSU_SS hanya di memori; simpan juga di sini
    // supaya tidak hilang saat muat ulang.
    if (!gagal) {
      const p = chars.tambahSenjutsuSS(30);
      if (p) log('   poin latihan Sennin: ' + p.lama + ' -> ' + p.baru);
    }

    const c = chars.characterById(chars.getActiveId());
    return {
      status: 1,
      error: null,
      result: 0,
      update_inventory: {
        showPopup: false,
        xp:    c ? c.xp    : 0,
        gold:  c ? c.gold  : 0,
        token: c ? (c.token || 0) : 0,
      },
    };
  },

  // --- Senjutsu / Sage Mode (SenjutsuService) --------------------

  // Mempelajari sistem senjutsu di Sage Shop.
  // args (SagaShop2015.onClickLearn @95-106):
  //     [sessionKey, skillID, sequence, hash(sessionKey + skillID)]
  //
  // SagaShop2015.amfClientLearnSageModeResponse (method 666):
  //      8: if (!validateAmfResponse(res)) return;
  //     22: Central.main.senjutsuSystem = res.senjutsu_system_id;   <-- WAJIB
  //     50: setGold(getGold() - 2000000);   klien memotong 2 juta gold sendiri
  //     65: if (senjutsuSystem == 2) isToad = true; else isSnake = true;
  //    125: panel.show("Panel_2015_Sage_Profile");
  //
  // Tanpa senjutsu_system_id, senjutsuSystem jadi undefined: pilihan Toad
  // selalu jatuh ke cabang Snake dan tidak ada yang tersimpan.
  'SenjutsuService.discoverSenjutsu': (args) => {
    const skillID = (args && args[1] != null) ? String(args[1]) : '';
    const h = chars.pelajariSenjutsu(skillID);

    if (!h || h.gagal) {
      log('   !! pelajari senjutsu ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      // Tetap kirim senjutsu_system_id yang tersimpan (kalau ada) supaya
      // tampilan panel tidak jadi undefined.
      return {
        status: 1, error: null,
        senjutsu_system_id: (h && h.sistem) || 0,
      };
    }

    log('   senjutsu dipelajari: skillID=' + h.skillId +
        ' sistem=' + h.sistem + ' (' + (h.sistem === 2 ? 'Toad' : 'Snake') + ')' +
        '  biaya ' + h.biaya + ' gold, sisa ' + h.sisaGold);

    return {
      status: 1,
      error: null,
      senjutsu_system_id: h.sistem,
    };
  },

  // Konversi token menjadi poin Senjutsu (SS).
  // args (SagaProfile2015.buyConfirm @119-129):
  //     [sessionKey, jumlahToken, sequence, hash(sessionKey+accountId+charId+jumlah)]
  //     mis. [..., "400", ...] -> paket keempat, 400 token = 250 SS
  //
  // convertResponse (method 750) @31-34:
  //     updateData(SENJUTSU_SS, res.final_sen_spirit)
  // lalu @55 loadPanelContent() memasang nilai itu ke TextField. Kalau
  // final_sen_spirit tidak ada, SENJUTSU_SS jadi undefined dan
  // TextField.text menolaknya -> #2007 Parameter text must be non-null.
  //
  // Klien memotong tokennya sendiri di @42 (balance - currBtnNum), jadi
  // server memotong jumlah yang sama supaya keduanya tetap sepakat.
  'SenjutsuService.convertSS': (args) => {
    const jumlah = (args && args[1] != null) ? args[1] : 0;
    const h = chars.konversiSS(jumlah);
    if (!h || h.gagal) {
      log('   !! konversi SS ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      // Tetap kirim angka supaya TextField tidak menerima null.
      const c = chars.characterById(chars.getActiveId());
      return { status: 1, error: null,
               final_sen_spirit: Number(c && c.senjutsuSS) || 0 };
    }
    log('   konversi SS: ' + h.bayar + ' token -> +' + h.dapat + ' SS' +
        '  (total ' + h.totalSS + ' SS, sisa ' + h.sisaToken + ' token)');
    return { status: 1, error: null, final_sen_spirit: h.totalSS };
  },

  // Naikkan level skill senjutsu.
  // args (onClickUpGrade @152-162): [sessionKey, skillId, sequence, hash]
  //
  // upgradeResponse (method 747) tidak membaca satu pun field dari balasan --
  // level baru dan pengurangan SS dihitung klien sendiri (@99-140). Handler
  // ini hanya menyimpan hasilnya supaya bertahan setelah muat ulang.
  'SenjutsuService.skillUpdate': (args) => {
    const skillId = (args && args[1] != null) ? String(args[1]) : '';
    const h = chars.naikkanSkillSenjutsu(skillId);
    if (!h || h.gagal) {
      log('   !! upgrade skill senjutsu ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      return { status: 1, error: null, result: 0 };
    }
    log('   skill senjutsu ' + h.skillId + ' -> Lv' + h.level);
    return { status: 1, error: null, result: 0 };
  },

  // --- Bloodline / Talent (BloodlineService) ---------------------

  // Membuka satu bloodline di Bloodline Shop.
  // args (BloodlineShop.ConfirmDiscover @114-123):
  //     [sessionKey, bloodlineId, sequence, hash(sessionKey + bloodlineId)]
  //
  // BloodlineShop.BloodlineDiscoverResponse (method 649) tidak membaca satu
  // pun field balasan: @59 hanya validateAmfResponse, lalu harga dipotong dari
  // selectObj di klien (@215-245 token, @495-548 gold) dan saveTP(20) @800.
  // Kalau validate gagal, @1186 menampilkan "TEST cannot discover".
  'BloodlineService.discoverBloodline': (args) => {
    const id = (args && args[1] != null) ? String(args[1]) : '';
    const h = chars.bukaBloodline(id);
    if (!h || h.gagal) {
      log('   !! buka bloodline ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      // status 1 tetap, supaya klien tidak menampilkan "cannot discover"
      // hanya karena bloodline itu sudah dimiliki.
      return { status: 1, error: null, result: 0 };
    }
    log('   bloodline dibuka: id=' + h.bloodlineId + ' (total ' + h.total + ')');
    return { status: 1, error: null, result: 0 };
  },

  // Konversi token menjadi poin bloodline (BP).
  // args (BloodlineProfile.ConfirmConvert):
  //     [sessionKey, idxPaket, idxPaket, jumlahToken, sequence, hash]
  //     mis. [..., "1", "1", "400", ...]
  //
  // convertResponse (method 720) tidak membaca field balasan -- @55-86
  // menambah BLOODLINE sebanyak BPPackage dan @90-108 mengurangi
  // Account.balance sebanyak tokenPackage, keduanya nilai klien. Server
  // memakai tabel yang sama supaya keduanya sepakat setelah muat ulang.
  'BloodlineService.convertBP': (args) => {
    const jumlah = (args && args[3] != null) ? args[3] : 0;
    const h = chars.konversiBP(jumlah);
    if (!h || h.gagal) {
      log('   !! konversi BP ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      return { status: 1, error: null, result: 0, remain_bp: chars.bloodlinePoin() };
    }
    log('   konversi BP: ' + h.bayar + ' token -> +' + h.dapat + ' BP' +
        '  (total ' + h.totalBP + ' BP, sisa ' + h.sisaToken + ' token)');
    return { status: 1, error: null, result: 0, remain_bp: h.totalBP };
  },

  // Naikkan level skill bloodline.
  // args (BloodlineProfile.ConfirmUpgrade):
  //     [sessionKey, tipe, levelBaru, skillId, biayaBP, sequence, hash]
  //     mis. [..., "1", "10", "1041", "2", ...]
  //
  // upgradeResponse (method 723) @544-572:
  //     updateData(BLOODLINE, int(res.remain_bp));
  // SATU-SATUNYA field yang dibaca. Tanpa itu int(undefined) = 0 dan poin
  // bloodline pemain jadi nol setiap kali menaikkan skill.
  'BloodlineService.skillUpdate': (args) => {
    const level   = (args && args[2] != null) ? args[2] : 1;
    const skillId = (args && args[3] != null) ? String(args[3]) : '';
    const biaya   = (args && args[4] != null) ? Number(args[4]) : 0;

    const h = chars.naikkanSkillBloodline(skillId, level, biaya);
    if (!h || h.gagal) {
      log('   !! upgrade skill bloodline ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      return { status: 1, error: null, remain_bp: chars.bloodlinePoin() };
    }
    log('   skill bloodline ' + h.skillId + ' -> Lv' + h.level +
        ' (biaya ' + biaya + ' BP, sisa ' + h.sisaBP + ')');
    return { status: 1, error: null, remain_bp: h.sisaBP };
  },

  // --- Arena / PvP (SystemData) ----------------------------------

  // Inisialisasi server PvP. args: [sessionKey, bahasa]
  //
  // ArenaPanel2.setPvpServer (arena.swf, method 1157):
  //     11: Out.debug("setPvpServer", "#1")
  //     24: result.pvpstatus.status        <-- #1010 kalau pvpstatus tidak ada
  //     48: if (result == null || status == null || status == false) {
  //             Central.main.pvpstatus = result.pvpstatus;
  //             Central.main.checkPVPinvite();
  //             this.hide();                  <-- panel DITUTUP dengan rapi
  //             return;
  //         }
  //     ... selain itu lanjut ke:
  //     190: socket.stx(result.handoff_token)
  //     207: socket.stn(result.handoff_nonce)
  //     240: Main.pvpTimeList = result.time_list
  //     261: result.pvpstatus.mode[0..2]  -> 1v1 / 2v2 / 3v3
  //     568: socket.setUpServer(result.pvp_server, charId, startConnectPVPServer)
  //     614: result.ads, 635: result.pvp_layout,
  //     661: result.daily_first_bonus, 754: result.choose_room_message
  //
  // Balasan generik membuat result berupa Array kosong; result.pvpstatus
  // undefined lalu .status melempar #1010 -- callback berhenti sebelum
  // hideAmfLoading, jadi Arena "loading terus".
  //
  // KENAPA status: false
  // Ninja Saga menjalankan Arena lewat XMLSocket, bukan AMF. Alamat servernya
  // di-hardcode di code_library (xmlsocket://8.19.33.107:843 dan seterusnya)
  // dan server ini hanya melayani AMF di port 8080. Kalau status diisi true,
  // klien akan meneruskan ke socket.setUpServer() lalu menggantung di
  // connectTimeoutTimer -- loading yang sama, hanya lebih lama.
  //
  // Dengan status false, Main.checkPVPinvite (code_library method 160)
  // @57-133 mengambil pvpstatus["status_" + AppData.lang] (jatuh ke
  // status_en kalau kosong) dan menampilkannya lewat showGeneralNotice.
  // Jadi pemain dapat pesan yang jelas, bukan layar menggantung.
  'SystemData.getPvpServerInit': (args) => {
    const lang = (args && args[1]) ? String(args[1]) : 'en';
    const pvpServers = [
      {
        name: 'Shinobi Offline Arena',
        ip: '127.0.0.1',
        port: PVP_PORT,
        secure: false,
      },
    ];
    const pvpPayload = {
      status: 1,
      error: null,
      pvpstatus: {
        status: true,
        mode: [true, true, true],
        status_en: '',
        ['status_' + lang]: '',
      },
      pvp_server: pvpServers,
      server_select: false,
      handoff_token: '',
      handoff_nonce: '',
      time_list: [
        { day: 'All Day', time: '00:00 - 23:59 WIB', mode: '1v1 / 2v2 / 3v3' },
      ],
      ads: [],
      pvp_layout: 2,
      daily_first_bonus: 0,
      choose_room_message: 'Welcome to Shinobi Offline Live PvP Arena!',
    };
    log('   PvP init: ONLINE -> ws://127.0.0.1:' + PVP_PORT + ' (1v1/2v2/3v3)');
    return Object.assign({ result: pvpPayload }, pvpPayload);
  },

  'SystemData.getPvpServer': () => ({
    status: 1,
    error: null,
    pvp_server: [
      { name: 'Shinobi Offline Arena', ip: '127.0.0.1', port: PVP_PORT, secure: false },
    ],
  }),

  'PVPService.getRankingList': () => {
    const all = getAllUniversalFriends(null).slice(0, 30);
    return {
      status: 1,
      error: null,
      ranking_list: all.map((c, i) => ({
        rank: i + 1,
        character_id: String(c.character_id),
        character_name: String(c.name || 'Shinobi'),
        character_level: Number(c.level) || 100,
        pvp_points: Math.max(100, 10000 - i * 250),
        win: Math.max(5, 100 - i * 2),
        lose: i + 1,
      })),
    };
  },

  'PVPService.getMyRanking': () => ({
    status: 1,
    error: null,
    my_ranking_num: 1,
    pvp_points: 10000,
  }),

  // --- Kartu gosok harian (RouletteService) ----------------------

  // Data awal panel kartu gosok. args: [sessionKey]
  //
  // daily_login4.show (daily_login_4.swf, method 786):
  //     Central.main.showAmfLoading();
  //     amfClient.service("RouletteService.getScratchCardData",
  //                       [session_key], getEventResponse);
  //
  // getEventResponse (method 787):
  //      8: if (!validateAmfResponse(res)) return;      <-- kalau gagal, BERHENTI
  //     30: remainScratchTime = res.dailyRoulette_remainTime;
  //     37: if (res.bouns_discount) scratchTokenPrice = 3;
  //     67: Central.main.hideAmfLoading();
  //     77: this.gotoAndPlay(Timeline.SHOW);
  //
  // hideAmfLoading DAN gotoAndPlay(SHOW) dua-duanya ada DI DALAM cabang
  // validateAmfResponse. Jadi kalau balasannya tidak lolos, layar loading
  // tidak pernah ditutup dan panel tidak pernah pindah ke frame isinya --
  // yang terlihat: panel putih kosong.
  'RouletteService.getScratchCardData': () => {
    const sc = worldConfig.loadConfig().scratchCard || {};
    log('   data kartu gosok dikirim');
    return {
      status: 1,
      error: null,
      dailyRoulette_remainTime: sc.remainTime != null ? Number(sc.remainTime) : 99,
      bouns_discount: sc.bonusDiscount != null ? Boolean(sc.bonusDiscount) : true,
    };
  },

  // Daily Lucky Spin / Daily Login Day 1-5 (WIB)
  'RouletteService.luckySpin': () => {
    const c = karakterAktif();
    const dl = timeManager.claimDailyLoginToday();
    const dayPools = [
      ['token_500', 'gold_350000', 'wpn_9001', 'skill_966', 'back_9001'],
      ['wpn_9001', 'wpn_9005', 'token_500', 'gold_500000'],
      ['back_9001', 'back_688', 'token_750', 'skill_987'],
      ['skill_966', 'skill_987', 'wpn_1596', 'token_1000'],
      ['pet_65', 'pet_68', 'wpn_1813', 'token_1500'],
    ];
    const pool = dayPools[(dl.day - 1) % 5];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    try { beriHadiah(pick); } catch { /* ignore */ }
    log('   Daily Login Day ' + dl.day + ' (WIB) -> ' + pick);
    return {
      status: 1, error: null,
      reward: pick,
      remaining_spin: 1,
      currentLoginDay: dl.day,
      rewardBonus: dl.day,
      update_inventory: c ? { xp: c.xp, gold: c.gold, token: c.token || 0 } : undefined,
    };
  },

  // Penambahan kartu gosok acak setelah menyelesaikan misi. args: [sessionKey]
  'RouletteService.randomAddScatchCard': () => {
    return { status: 1, error: null, result: 1, add_card: 1 };
  },

  'RouletteService.scratchCardAtfer20Level': (args) => {
    const sc = worldConfig.loadConfig().scratchCard || {};
    const c = chars.characterById(chars.getActiveId());

    // Pilih hadiah acak 100% valid dari seluruh katalog HARGA / PET_DATA!
    const pickRandomFull = () => {
      const cats = ['WEAPON', 'BACK', 'SKILL', 'CLOTH', 'PET', 'ITEM', 'TOKEN', 'GOLD', 'XP'];
      const cat = cats[Math.floor(Math.random() * cats.length)];
      if (cat === 'TOKEN') return { type: 'TOKEN', amount: [500, 1000, 1500, 2500, 5000][Math.floor(Math.random() * 5)] };
      if (cat === 'GOLD')  return { type: 'GOLD',  amount: [250000, 500000, 1000000, 2000000][Math.floor(Math.random() * 4)] };
      if (cat === 'XP')    return { type: 'XP',    amount: [50000, 100000, 250000, 500000][Math.floor(Math.random() * 4)] };
      if (cat === 'PET') {
        const pids = Object.keys(chars.PET_DATA || {}).filter(id => Number(id) > 0);
        const pid = pids[Math.floor(Math.random() * pids.length)] || '65';
        return { type: 'PET', amount: pid };
      }
      const pfxMap = { WEAPON: 'wpn', BACK: 'back', SKILL: 'skill', CLOTH: 'set', ITEM: 'item' };
      const pfx = pfxMap[cat];
      const maxId = cat === 'ITEM' ? 100 : 4999;
      const re = new RegExp('^' + pfx + '(\\d+)$');
      const ids = [];
      for (const k of Object.keys(HARGA)) {
        const m = k.match(re);
        if (m && Number(m[1]) > 0 && Number(m[1]) <= maxId) ids.push(m[1]);
      }
      const chosen = ids[Math.floor(Math.random() * ids.length)] || '1';
      return { type: cat, amount: chosen };
    };

    let pick;
    if (sc.fullRandom !== false && Math.random() < 0.75) {
      pick = pickRandomFull();
    } else {
      const pool = Array.isArray(sc.pool) && sc.pool.length
        ? sc.pool
        : [pickRandomFull()];
      const totalW = pool.reduce((s, p) => s + Math.max(1, Number(p.weight) || 1), 0);
      let r = Math.random() * totalW;
      pick = pool[0];
      for (const p of pool) {
        r -= Math.max(1, Number(p.weight) || 1);
        if (r <= 0) { pick = p; break; }
      }
    }

    const jenis = String(pick.type || 'TOKEN').toUpperCase();
    // KRITIS: daily_login_4.swf menambahkan prefix ("wpn", "back", "skill", "set", "pet", "item")
    // sendiri pada reward_amount! Jadi kirim angka/ID polos (mis. "1596", "680", "987"), BUKAN "wpn1596"!
    const rawAmt = String(pick.amount);
    const numId = rawAmt.replace(/^(wpn|back|skill|set|pet|item)_?/i, '');
    const jumlah = ['GOLD', 'TOKEN', 'XP'].includes(jenis) ? (Number(numId) || 500) : numId;

    let petDataOut = null;
    try {
      if (c) {
        if (jenis === 'GOLD') {
          c.gold = (Number(c.gold) || 0) + Number(jumlah);
          chars.save();
        } else if (jenis === 'TOKEN') {
          c.token = (Number(c.token) || 0) + Number(jumlah);
          chars.save();
        } else if (jenis === 'XP') {
          c.xp = (Number(c.xp) || 0) + Number(jumlah);
          chars.save();
        } else if (jenis === 'SKILL') {
          chars.addSkill(numId);
        } else if (jenis === 'PET') {
          chars.addPet({ id: numId });
          const pRec = (c.pets || []).find(p => String(p.id) === String(numId));
          if (pRec && chars.petEntry) petDataOut = chars.petEntry(pRec, ACCOUNT.sessionKey);
        } else if (jenis === 'WEAPON') {
          chars.addItem('wpn' + numId, 1, 0, 0);
        } else if (jenis === 'BACK') {
          chars.addItem('back' + numId, 1, 0, 0);
        } else if (jenis === 'CLOTH') {
          chars.addItem('set' + numId, 1, 0, 0);
        } else if (jenis === 'ITEM') {
          chars.addItem('item' + numId, 1, 0, 0);
        }
      }
    } catch (e) {
      log('   !! scratch grant err: ' + e.message);
    }

    const signature = sha1(String(jenis) + String(jumlah) + SALT + ACCOUNT.sessionKey);
    log('   kartu gosok: ' + jenis + ' ' + jumlah +
        ' (tipe gosok: ' + ((args && args[1]) || '-') + ')');

    const resp = {
      status: 1,
      error: null,
      reward_type:   jenis,
      reward_amount: jumlah,
      signature,
      update_inventory: {
        showPopup: false,
        xp:    c ? c.xp    : 0,
        gold:  c ? c.gold  : 0,
        token: c ? (c.token || 0) : 0,
      },
    };
    if (petDataOut) resp.pet_data = petDataOut;
    return resp;
  },

  // --- Misi Lv80 (SLevelMission) --------------------------------

  // Penyerahan hasil misi Lv80.
  // args: [sessionKey, idMisi, arrayItem, skor, hash]   mis. [..., "msn274", [], 0, ...]
  //
  // Mission.getSGradeResponse (code_library, method 846):
  //      6: if (res.update_inventory) res.update_inventory.showPopup = false;   <- ADA penjagaan
  //     26: if (!validateAmfResponse(res)) return;
  //     37: if (Mission.sMissioncomplete != 1) return;
  //     48: arr = res.update_inventory.add_item_id as Array;   <- TANPA penjagaan -> #1010
  //     68: if (arr[0] !== "item1") {
  //             Main.showSMissionReward  = true;
  //             Main.sMissionRewardItem  = arr[0];
  //             Main.sMissionRewardList  = res.reward_list;
  //             MISSION_DATA[id].xp   = arr[1].replace("xp","").replace("_1","");
  //             MISSION_DATA[id].gold = arr[2].replace("gold","").replace("_1","");
  //         }
  //
  // Jadi update_inventory WAJIB ada dan add_item_id WAJIB array.
  //
  // arr[0] sengaja diisi "item1" -- itu penanda "tidak ada item hadiah
  // khusus", dan membuat klien melompat ke akhir (@74 ifstricteq L185).
  // Kalau diisi selain itu, klien akan membaca arr[1] dan arr[2] sebagai
  // "xp<n>_1" / "gold<n>_1" dan MENIMPA MISSION_DATA; kalau salah satunya
  // tidak ada, .replace() pada undefined melempar #1009. Lebih aman
  // memberi xp/gold lewat update_inventory seperti misi biasa.
  'SLevelMission.finishMission': (args) => {
    const idMisi = (args && args[1]) ? String(args[1]) : '';
    const m = idMisi ? chars.recordMission(idMisi) : null;
    if (m) {
      log('   misi Lv80 selesai: msn' + m.no +
          '  success=' + m.entry.success +
          '  (total misi tercatat: ' + m.total + ')');
    } else if (idMisi) {
      log('   !! id misi Lv80 tidak dikenali: ' + idMisi);
    }

    const c = chars.characterById(chars.getActiveId());
    return {
      status: 1,
      error: null,
      result: 0,
      reward_list: [],
      update_inventory: {
        add_item_id: ['item1'],   // penanda "tanpa item hadiah"
        showPopup: false,
        xp:    c ? c.xp    : 0,
        gold:  c ? c.gold  : 0,
        token: c ? (c.token || 0) : 0,
      },
    };
  },

  // Upgrade batas stamina klan. args: [sessionKey]
  //
  // UpgradeStaminaResponse (method 1336) @142-150 membaca res.max_stamina dan
  // memakainya untuk CHARACTER_STAMINA sekaligus CHARACTER_MAX_STAMINA.
  // Tanpa field itu int(undefined) = 0 -> stamina jadi 0/0.
  // result 9 = gagal (klien menampilkan langLib 501).
  'ClanService.upgradeStamina': () => {
    const h = chars.upgradeStaminaKlan();
    if (!h || h.gagal) {
      log('   !! upgrade stamina ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      return { status: 1, error: null, result: 9 };
    }
    log('   stamina klan -> ' + h.maxStamina +
        ' (biaya ' + h.biayaToken + ' token, sisa ' + h.sisaToken + ')');
    return { status: 1, error: null, result: 0, max_stamina: h.maxStamina };
  },

  // Isi ulang stamina klan. args: [sessionKey]
  // RestoreStaminaResponse (method 1333) @232-289 memakai konstanta klien
  // (Restore_Sta_Amt 50, Restore_Sta_requiretoken 20); server menyamakan.
  // show_captcha JANGAN diisi -- @60-64 akan membuka webview captcha.
  'ClanService.restoreStamina': () => {
    const h = chars.restoreStaminaKlan();
    if (!h || h.gagal) {
      log('   !! isi ulang stamina ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      return { status: 1, error: null, result: 9 };
    }
    log('   stamina klan diisi -> ' + h.stamina + '/' + h.maks +
        ' (sisa token ' + h.sisaToken + ')');
    return { status: 1, error: null, result: 0 };
  },

  // Tambah slot anggota klan. args: [sessionKey]
  //
  // buyMemberSlotResponse (method 1212) @37-113:
  //     slot = int(res.member_slots);
  //     clanData[MEMBER_SLOTS] = slot;
  //     clanData[TOKEN] -= slot * 10;      <-- token KLAN, slot BARU x 10
  // Tanpa member_slots, slot jadi 0 dan panel menampilkan "0".
  'ClanManagement.buyMemberSlot': () => {
    const h = chars.tambahSlotAnggota();
    if (!h || h.gagal) {
      log('   !! tambah slot ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      return { status: 1, error: null, result: 9 };
    }
    log('   slot anggota -> ' + h.memberSlots +
        ' (biaya ' + h.biaya + ' token klan, kas ' + h.kasToken + ')');
    return { status: 1, error: null, member_slots: h.memberSlots };
  },

  // Riwayat klan. args: [sessionKey, hash, halaman]
  //
  // loadClanHistoryResponse (method 1214) @51-135: int(res.result) dipakai
  // sebagai penanda; kalau 0 klien memakai clan_history sebagai Array.
  // Array kosong aman -- klien menyiapkan entri "tidak ada riwayat" sendiri.
  'ClanService.getHistory': () => {
    return { status: 1, error: null, result: 0, clan_history: [] };
  },

  // Bangun / upgrade bangunan klan.
  // args: [sessionKey, hash, idBangunan]   mis. ["...", "b1e984fb…", 1]
  //
  // ClanPanel.constructBuildingResponse (method 1151):
  //     @52-73  if (res.result) { if (int(res.result) == 9) { showOk(501); return; } }
  //     @107    b = res.building_data as Object;          <-- WAJIB objek
  //     @184    ... selectedBuilding.gold[ b.level - 1 ]  <-- b null -> #1009
  //     @264+   masukkan/perbarui b di Clan.buildingData
  //
  // Balasan generik tidak punya building_data, jadi `as Object` menghasilkan
  // null dan pembacaan b.level melempar #1009 -- upgrade gagal diam-diam.
  //
  // result 9 = gagal (klien menampilkan pesan langLib 501). result 0/falsy
  // dilewati pemeriksaannya, jadi itu yang dipakai untuk sukses.
  //
  // Biaya dipotong dari KAS KLAN, bukan dari saldo pemain -- tabelnya sama
  // dengan ClanData.BUILDING_DATA yang dipakai klien, jadi angka di panel
  // dan di server cocok.
  'ClanManagement.constructBuilding': (args) => {
    const id = (args && args[2] != null) ? args[2] : null;
    const h = chars.bangunBangunanKlan(id);
    if (!h || h.gagal) {
      log('   !! upgrade bangunan ditolak: ' + ((h && h.gagal) || 'karakter tidak ada'));
      return { status: 1, error: null, result: 9 };
    }
    log('   ' + h.nama + ' -> Lv' + h.level +
        '  (biaya ' + h.biayaGold + ' gold + ' + h.biayaToken + ' token)' +
        '  kas klan: ' + h.kasGold + ' gold, ' + h.kasToken + ' token' +
        '  bonus: ' + JSON.stringify(h.bonus));
    return {
      status: 1,
      error: null,
      result: 0,
      building_data: { id: h.id, level: h.level },
    };
  },

  // Donasi gold ke kas klan.
  // args (ClanPanel.confirmDonateGold): [sessionKey, sequence, hash, jumlah]
  //
  // ClanPanel.donateGoldResult (method 1246) @65-146:
  //     amt = int(res.result);
  //     clanData[GOLD] = int(clanData[GOLD]) + amt;
  //     getMainChar().saveGold(0 - amt);
  //
  // `result` adalah JUMLAH yang benar-benar disumbang, bukan kode status.
  // Balasan generik `result: []` -> int([]) = 0, jadi klien menambah 0 ke kas
  // dan mengurangi 0 dari gold pemain: donasi tampak berhasil tapi tidak ada
  // yang berpindah. Karena itu kembalikan angkanya, dan kembalikan 0 kalau
  // ditolak supaya klien tidak mengurangi apa pun.
  'ClanManagement.donateGold': (args) => {
    const jumlah = Number((args && args[3]) || 0);
    const h = chars.donasiKlan('gold', jumlah);
    if (!h || h.tidakPunyaKlan || h.jumlahTidakSah) {
      log('   !! donasi gold ditolak: ' +
          (h && h.tidakPunyaKlan ? 'belum punya klan' : 'jumlah tidak sah'));
      return { status: 1, error: null, result: 0 };
    }
    log('   donasi gold ' + h.diberikan +
        (h.diberikan !== h.diminta ? ' (diminta ' + h.diminta + ', dibatasi saldo)' : '') +
        '  -> kas klan ' + h.kasKlan + ', sisa gold ' + h.sisa);
    return { status: 1, error: null, result: h.diberikan };
  },

  // Donasi token ke kas klan.
  // args (ClanPanel.confirmDonateToken): [sessionKey, password, sequence,
  //                                       hash(tokenToDonate), jumlah, ...]
  //
  // ClanPanel.donateTokenResult (method 1254) @215-310 memakai pola yang sama
  // dengan donateGold. Selain itu @71-201 memeriksa res.msg lebih dulu:
  //     "wrong_password"  -> showInfo(langLib 1823)
  //     "not_registered"  -> showInfo("Not Registered")
  // Jadi msg TIDAK boleh diisi kalau donasinya berhasil.
  'ClanManagement.donateToken': (args) => {
    // args[1] = security password yang diketik pemain. Server ini tidak
    // menyimpan password akun, jadi apa pun diterima. Yang penting `msg`
    // TIDAK diisi -- donateTokenResult @151-201 memeriksanya lebih dulu dan
    // "wrong_password" / "not_registered" akan menghentikan alur.
    const jumlah = Number((args && args[4]) || 0);
    const h = chars.donasiKlan('token', jumlah);
    if (!h || h.tidakPunyaKlan || h.jumlahTidakSah) {
      log('   !! donasi token ditolak: ' +
          (h && h.tidakPunyaKlan ? 'belum punya klan' : 'jumlah tidak sah'));
      return { status: 1, error: null, result: 0 };
    }
    log('   donasi token ' + h.diberikan +
        (h.diberikan !== h.diminta ? ' (diminta ' + h.diminta + ', dibatasi saldo)' : '') +
        '  -> kas klan ' + h.kasKlan + ', sisa token ' + h.sisa);
    return { status: 1, error: null, result: h.diberikan };
  },

  // Daftar anggota klan. args: [sessionKey]
  //
  // ClanPanel.gotMemberList (method 1228) @45-58:
  //     memberList = GF.objectToArray(res.result as Object);
  //     memberList.sortOn("level", NUMERIC | DESCENDING);
  //     clanData[MEMBER_NUMBER] = int(res.member_number);
  // result dibaca sebagai Object lalu diubah jadi array, jadi array biasa pun
  // diterima. member_number ada di TINGKAT ATAS, bukan di dalam result.
  'ClanService.getMemberList': () => {
    const anggota = chars.anggotaKlan();
    log('   daftar anggota klan: ' + anggota.length + ' orang');
    return {
      status: 1,
      error: null,
      result: anggota,
      member_number: anggota.length,
    };
  },

  'ClanService.getClanList': () => {
    const list = loadClansDb();
    log('   daftar klan database: ' + list.length + ' klan');
    return { status: 1, error: null, result: 1, clan_list: list };
  },

  'ClanService.searchClan': (args) => {
    const q = String((args && (args[2] || args[1])) || '').trim().toLowerCase();
    const all = loadClansDb();
    const list = q
      ? all.filter(cl =>
          String(cl.name || '').toLowerCase().includes(q) ||
          String(cl.tag || '').toLowerCase().includes(q) ||
          String(cl.id) === q
        )
      : all;
    log('   cari klan "' + q + '": ' + list.length + ' hasil');
    return { status: 1, error: null, result: list.length ? 1 : 0, clan_list: list };
  },

  'ClanService.getWarList': () => {
    const seasonInfo = timeManager.syncClanSeason();
    const myClan = chars.klanAktif();
    const myClanId = myClan ? Number(myClan.id) : -1;
    const list = loadClansDb()
      .filter(cl => Number(cl.id) !== myClanId)
      .map(cl => ({
        id: cl.id,
        clan_id: cl.id,
        name: cl.name,
        clan_name: cl.name,
        master_id: cl.master_id,
        master_name: cl.master_name,
        member_number: cl.member_number,
        member_slots: cl.member_slots,
        reputation: cl.reputation,
        gold: cl.gold,
        token: cl.token,
        buildings: cl.buildings,
      }));
    log('   daftar Clan War Season ' + seasonInfo.season + ': ' + list.length + ' klan lawan');
    return { status: 1, error: null, result: 1, season: seasonInfo.season, character_stamina: 100, war_list: list };
  },

  'ClanWar.searchClan': (args) => {
    const q = String((args && (args[2] || args[1])) || '').trim().toLowerCase();
    const all = loadClansDb();
    const list = q
      ? all.filter(cl =>
          String(cl.name || '').toLowerCase().includes(q) ||
          String(cl.tag || '').toLowerCase().includes(q) ||
          String(cl.id) === q
        )
      : all;
    log('   ClanWar cari klan "' + q + '": ' + list.length + ' hasil');
    return { status: 1, error: null, result: list.length ? 1 : 0, war_list: list };
  },

  'ClanWar.getMemberList': () => {
    // Tampilkan 6 rekan SGB Clan (clan_id === 100 / 1) agar bisa direkrut ikut 3v3 Clan War!
    const allF = Object.values(loadFriends());
    const sgbMates = allF.filter(f => f && (Number(f.clan_id) === 100 || Number(f.clan_id) === 1));
    const pool = sgbMates.length ? sgbMates : allF.slice(0, 6);
    const members = pool.map(f => ({
      id: Number(f.character_id),
      character_id: Number(f.character_id),
      name: f.name,
      character_name: f.name,
      level: Number(f.level) || 100,
      character_level: Number(f.level) || 100,
      stamina: 100,
      max_stamina: 100,
      reputation: 150000,
      account_type: 2,
    }));
    log('   ClanWar.getMemberList (SGB CLAN): ' + members.length + ' rekan');
    return { status: 1, error: null, result: 1, clan_members: members };
  },

  'ClanWar.getBattleDefender': (args) => {
    const targetClanId = Number(args && args[3]) || 0;
    const allClans = loadClansDb();
    const target = allClans.find(cl => Number(cl.id) === targetClanId) || allClans[0];
    const pool = (target && Array.isArray(target.members) ? target.members : []).map(m => String(m.character_id));
    // Acak 3 defender Lv.100 dari 6 anggota klan lawan!
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const defenders = shuffled.slice(0, 3);
    // Tandai sedang fetch profil 3v3 Clan War (8 detik) agar pet defender di-skip demi cegah lag 12 aktor!
    global.__clanWarFetchUntil = Date.now() + 8000;
    log('   ClanWar.getBattleDefender -> lawan klan ' + (target ? target.name : targetClanId) + ' defenders=' + defenders.join(','));
    return {
      status: 1,
      error: null,
      result: 1,
      battle_id: 'clanwar_' + Date.now(),
      defenders,
      building_data: (target && target.buildings) || [],
      prestige_gain: 50,
      rep_gain: 500,
    };
  },

  'ClanWar.generateBattleResult': (args) => {
    const battleResult = Number(args && args[2]) || 1; // 1 = win, 2 = lose
    const repGain = battleResult === 1 ? 500 : 50;
    const prestigeGain = battleResult === 1 ? 50 : 10;
    try { chars.tambahReputasiKlan(repGain); } catch { /* ignore */ }
    try { balasanHadiah(); } catch { /* ignore */ }
    log('   ClanWar.generateBattleResult -> result=' + battleResult + ' repGain=+' + repGain + ' prestige=+' + prestigeGain);
    return {
      status: 1,
      error: null,
      result: repGain,           // Battle.gotClanBattleResult membaca repGain = param1.result (WAJIB ANGKA!)
      prestige_gain: prestigeGain,
      rep_gain: repGain,
      battle_result: battleResult,
    };
  },

  'ClanWar.finishBattle': () => {
    const res = balasanHadiah();
    return Object.assign(res, { result: 500, battle_result: 1, rep_gain: 500, prestige_gain: 50 });
  },
  'ClanWar.submitBattleResult': () => {
    const res = balasanHadiah();
    return Object.assign(res, { result: 500, battle_result: 1, rep_gain: 500, prestige_gain: 50 });
  },
  'ClanService.finishBattle': () => {
    const res = balasanHadiah();
    return Object.assign(res, { result: 500, battle_result: 1, rep_gain: 500, prestige_gain: 50 });
  },

  'ClanService.getCharacterByUIDs': (args) => {
    const friends = loadFriends();
    const rawArg = (args && args[2] != null) ? args[2] : (args && args[1]);
    let uids = [];
    if (Array.isArray(rawArg)) {
      uids = rawArg.map(String);
    } else if (typeof rawArg === 'string') {
      uids = rawArg.split(',').map(s => s.trim()).filter(Boolean);
    } else if (rawArg != null) {
      uids = [String(rawArg)];
    }
    const out = uids
      .map(id => friends[id] || chars.characterById(id))
      .filter(Boolean)
      .map(c => chars.rawCharacter(c, args && args[0]));
    return { status: 1, error: null, result: out };
  },

  // Request bergabung ke sebuah Klan (dari akun yang belum punya klan)
  'ClanService.requestMembership': (args) => {
    const clanId = String(Number(args && args[2]) || 100);
    const c = karakterAktif();
    if (!c) return { status: 1, error: null, message: 'Karakter tidak ditemukan.' };
    if (c.clan) return { status: 1, error: null, has_clan: true };

    const reqDb = loadClanRequests();
    const list = Array.isArray(reqDb[clanId]) ? reqDb[clanId] : [];
    const cid = String(c.character_id);
    if (!list.some(r => String(r.id) === cid)) {
      const el = Array.isArray(c.elements) ? c.elements : [0, 0, 0, 0, 0];
      const activeEls = [];
      if (el[2] > 0) activeEls.push('1'); // wind
      if (el[0] > 0) activeEls.push('2'); // fire
      if (el[4] > 0) activeEls.push('3'); // lightning
      if (el[1] > 0) activeEls.push('4'); // water
      if (el[3] > 0) activeEls.push('5'); // earth
      list.push({
        id: Number(cid),
        character_id: Number(cid),
        name: String(c.name || 'Shinobi'),
        level: Number(c.level) || 1,
        account_type: 1,
        skill_type: activeEls.join(',') || '1,2,5',
        requested_at: timeManager.getWibNow().formatted,
      });
      reqDb[clanId] = list;
      saveClanRequests(reqDb);
    }
    log('   [Clan Request] ' + c.name + ' (#' + cid + ') melamar ke Clan #' + clanId);
    return { status: 1, error: null, result: 1 };
  },

  // Daftar permintaan masuk klan (dibuka oleh Master/Admin Klan di Request List)
  'ClanService.getMemberRequest': () => {
    const clan = chars.klanAktif();
    if (!clan) return { status: 1, error: null, result: 0, request_list: [] };
    const reqDb = loadClanRequests();
    const list = Array.isArray(reqDb[String(clan.id)]) ? reqDb[String(clan.id)] : [];
    log('   [Clan Request List] Clan #' + clan.id + ' (' + clan.name + '): ' + list.length + ' permintaan');
    return {
      status: 1,
      error: null,
      result: list.length > 0 ? 1 : 0,
      request_list: list,
    };
  },

  // Terima permintaan masuk klan (Master klik Accept) -> langsung gabung permanen di characters.json!
  'ClanManagement.acceptMemberRequest': (args) => {
    const targetId = String(args && args[2] != null ? args[2] : '');
    const clan = chars.klanAktif();
    if (!clan || !targetId) return { status: 1, error: null, result: 2 };

    const reqDb = loadClanRequests();
    const cidKey = String(clan.id);
    const list = Array.isArray(reqDb[cidKey]) ? reqDb[cidKey] : [];
    const reqObj = list.find(r => String(r.id) === targetId);
    reqDb[cidKey] = list.filter(r => String(r.id) !== targetId);
    saveClanRequests(reqDb);

    // Masukkan karakter pemohon ke dalam klan di characters.json!
    let acceptedMember = null;
    try {
      const charsPath = path.join(__dirname, 'characters.json');
      const allChars = JSON.parse(fs.readFileSync(charsPath, 'utf8'));
      const targetChar = allChars[targetId];
      if (targetChar) {
        targetChar.clan = Object.assign({}, clan, {
          member_number: (Number(clan.member_number) || 7) + 1,
          new_request: reqDb[cidKey].length,
        });
        // Update juga member_number di karakter master
        for (const ch of Object.values(allChars)) {
          if (ch && ch.clan && Number(ch.clan.id) === Number(clan.id)) {
            ch.clan.member_number = targetChar.clan.member_number;
          }
        }
        fs.writeFileSync(charsPath, JSON.stringify(allChars, null, 2), 'utf8');
        // Refresh cache in-memory agar jendela lain (Multi-Window) langsung melihat status klan baru secara LIVE!
        chars.reloadFromDisk();
        // Sinkronkan juga ke server/clans.json agar Clan Leaderboard & Web Admin Panel langsung update
        try {
          const clansPath = path.join(__dirname, 'clans.json');
          if (fs.existsSync(clansPath)) {
            const clansList = JSON.parse(fs.readFileSync(clansPath, 'utf8'));
            const dbClan = clansList.find(cl => Number(cl.id) === Number(clan.id));
            if (dbClan) {
              if (!Array.isArray(dbClan.members)) dbClan.members = [];
              if (!dbClan.members.some(m => Number(m.character_id) === Number(targetChar.character_id))) {
                dbClan.members.push({
                  character_id: Number(targetChar.character_id),
                  character_name: String(targetChar.name || ''),
                  character_level: Number(targetChar.level) || 1,
                  level: Number(targetChar.level) || 1,
                  stamina: 100,
                  max_stamina: 100,
                  reputation: 0,
                  donate_golds: 0,
                  donate_tokens: 0,
                  role: 0,
                });
              }
              dbClan.member_number = dbClan.members.length;
              dbClan.new_request = reqDb[cidKey].length;
              fs.writeFileSync(clansPath, JSON.stringify(clansList, null, 2), 'utf8');
            }
          }
        } catch (ce) {
          log('   !! sync clans.json err: ' + ce.message);
        }
        acceptedMember = {
          id: Number(targetChar.character_id),
          name: String(targetChar.name || ''),
          level: Number(targetChar.level) || 1,
          account_type: 2,
          skill_type: Number(targetChar.sjClass) || 0,
          position: 0,
          reputation: 0,
          last_login: Math.floor(Date.now() / 1000),
        };
      }
    } catch (e) {
      log('   !! acceptMemberRequest err: ' + e.message);
    }

    if (!acceptedMember && reqObj) {
      acceptedMember = {
        id: Number(reqObj.id),
        name: reqObj.name,
        level: Number(reqObj.level) || 1,
        account_type: 2,
        skill_type: 0,
        position: 0,
        reputation: 0,
        last_login: Math.floor(Date.now() / 1000),
      };
    }

    log('   [Clan Accept] #' + targetId + ' resmi bergabung ke ' + clan.name + '!');
    return {
      status: 1,
      error: null,
      result: 0, // ClanPanel.AcceptMembershipResponse: case 0 = BERHASIL DITERIMA!
      accept_member: acceptedMember ? [acceptedMember] : [],
    };
  },

  'ClanManagement.rejectMemberRequest': (args) => {
    const targetId = String(args && args[2] != null ? args[2] : '');
    const clan = chars.klanAktif();
    if (clan && targetId) {
      const reqDb = loadClanRequests();
      const cidKey = String(clan.id);
      reqDb[cidKey] = (Array.isArray(reqDb[cidKey]) ? reqDb[cidKey] : []).filter(r => String(r.id) !== targetId);
      saveClanRequests(reqDb);
      log('   [Clan Reject] #' + targetId + ' ditolak dari ' + clan.name);
    }
    return { status: 1, error: null, result: 1 };
  },

  'ClanManagement.rejectAllMemberRequest': () => {
    const clan = chars.klanAktif();
    if (clan) {
      const reqDb = loadClanRequests();
      reqDb[String(clan.id)] = [];
      saveClanRequests(reqDb);
      log('   [Clan Reject All] semua permintaan masuk ' + clan.name + ' dibersihkan');
    }
    return { status: 1, error: null, result: 1 };
  },

  // Data ruang klan (Clan Hall). args: [sessionKey]
  //
  // ClanPanel.getClanHallDataResponse (method 1198) @35-113 MENIMPA tiga
  // field di clanData yang sudah ada:
  //     clanData[GOLD]          = res.result.clan_gold
  //     clanData[TOKEN]         = res.result.clan_token
  //     clanData[MEMBER_NUMBER] = res.result.member_number
  // lalu clanHallMc.gotoAndStop("profile") -> frame11 -> onClanProfile().
  //
  // onClanProfile @460-540 memasang nilai itu ke TextField:
  //     goldTxt.text = clanData[GOLD]
  // Balasan generik membuat res.result berupa Array kosong, jadi ketiganya
  // undefined. TextField.text bertipe String, dan undefined dikoersi jadi
  // null -> #2007 Parameter text must be non-null, panel profil klan gagal
  // digambar. Karena itu result harus objek dengan ketiga field tersebut.
  //
  // res.status juga diperiksa @26-31 dan harus bernilai 1.
  'ClanService.getClanHallData': () => {
    const clan = chars.klanAktif();
    if (!clan) {
      log('   !! getClanHallData dipanggil tapi karakter belum punya klan');
      return {
        status: 1, error: null,
        result: { clan_gold: 0, clan_token: 0, member_number: 0 },
      };
    }
    log('   data ruang klan "' + clan.name + '": gold=' + clan.gold +
        ' token=' + clan.token + ' anggota=' + clan.member_number);
    return {
      status: 1,
      error: null,
      result: {
        clan_gold:     clan.gold,
        clan_token:    clan.token,
        member_number: clan.member_number,
      },
    };
  },

  // Pembuatan klan. args (dari ClanPanel.confirmCreateClan @90-107):
  //     [sessionKey, sequence, hash(saldo token), namaKlan, saldoToken]
  //
  // ClanPanel.createClanResponse (method 1157) @39-47 membaca
  // int(response.result as int):
  //     0 = BERHASIL -> saldo dikurangi 400, Clan.clanData = res.clan_data,
  //         lalu gotoBase() (kalau group_id ada) atau gotoAndPlay(BASE_TL)
  //     1 = nama sudah dipakai   -> showInfo(langLib 172)
  //     2 = token tidak cukup    -> showOk(langLib 1792[8])
  //
  // Balasan generik `result: []` dikoersi jadi 0 alias BERHASIL, padahal
  // clan_data-nya tidak ada -> Clan.clanData = null -> panel loncat ke
  // frame13 -> onBase -> updateClanStatus -> #1009, dan frame terus diulang
  // sehingga panel tampak kelap-kelip. Karena itu result harus jujur.
  'ClanManagement.createClan': (args) => {
    const nama = (args && args[3] != null) ? String(args[3]).trim() : '';
    if (!nama) {
      log('   !! createClan tanpa nama: ' + JSON.stringify(args));
      return { status: 1, error: null, result: 1, stamina_item: 0 };
    }

    const saldo = Number(chars.characterById(chars.getActiveId())?.token) || 0;
    if (saldo < chars.BIAYA_BUAT_KLAN_TOKEN) {
      log('   createClan ditolak: token ' + saldo + ' < ' +
          chars.BIAYA_BUAT_KLAN_TOKEN);
      return { status: 1, error: null, result: 2, stamina_item: 0 };
    }

    const hasil = chars.buatKlan(nama);
    if (!hasil) {
      log('   !! createClan: karakter aktif tidak ditemukan');
      return { status: 1, error: null, result: 1, stamina_item: 0 };
    }
    if (hasil.sudahPunya) {
      log('   createClan ditolak: sudah punya klan "' + hasil.clan.name + '"');
      return { status: 1, error: null, result: 1, stamina_item: 0 };
    }

    log('   klan dibuat: "' + hasil.clan.name + '" (biaya ' +
        chars.BIAYA_BUAT_KLAN_TOKEN + ' token, sisa ' + hasil.sisaToken + ')');
    return {
      status: 1,
      error: null,
      result: 0,                       // berhasil
      clan_data: hasil.clan,
      group_id: hasil.clan.id,         // non-null -> gotoBase()
      server_time: Math.floor(Date.now() / 1000),
      stamina_item: 0,
    };
  },

  // Merekrut NPC jadi anggota party (dipanggil dari panel Recruit Friends).
  // args: [sessionKey, npcId, saldoTokenSaatIni]
  //
  // Main.setNpcParty() memverifikasi:
  //     response.signature == Main.getHash( response.status + response.npc_id
  //                                         + Account.getAccountBalance() )
  // dan Main.getHash(x) = SHA1(x + SALT + sessionKey).
  //
  // PENTING: penjumlahannya NUMERIK, bukan penggabungan string — ketiganya
  // angka, jadi hasilnya 1 + 3 + 999999999 = 1000000003, lalu String()-nya
  // yang di-hash. Ini terbukti dari log klien: saat npc_id tidak dikirim,
  // 1 + undefined + saldo menghasilkan "AC Full: NaN" dan hash yang dihitung
  // klien sama persis dengan SHA1("NaN" + SALT + sessionKey).
  //
  // Tanpa npc_id + signature yang benar, klien memanggil Main.onError('120')
  // dan panel rekrut mentok.
  //
  // old_recruit=true membuat klien melewati perhitungan potongan token dan
  // langsung memuat SWF NPC-nya — sesuai untuk server pribadi tanpa ekonomi token.
  'CharacterDAO.recruitNpc': (args) => {
    const status = 1;
    const npcId  = Number(args && args[1] != null ? args[1] : 0) || 0;
    const saldo  = Number(args && args[2] != null ? args[2] : ACCOUNT.balance) || 0;
    const input  = String(status + npcId + saldo);
    const signature = sha1(input + SALT + ACCOUNT.sessionKey);
    log('   rekrut NPC: id=' + npcId + ' saldo=' + saldo +
        '  input=' + input + '  signature=' + signature);
    return {
      status, error: null,
      npc_id: npcId,
      old_recruit: true,
      signature,
    };
  },

  // Dipakai saat misi memakai "salinan diri" sebagai lawan (dan pada tantangan
  // teman). Mission.gotCharacterProfile() menyuapkan response.result langsung ke
  // dataParser.parseRawCharacter(), jadi bentuknya WAJIB sama persis dengan
  // CharacterDAO.getCharacterById — bukan objek kosong. Tanpa handler ini
  // parser gagal ("Character Data Error 2") lalu gotCharacterProfile() meledak
  // dengan TypeError #1009 dan peta ikut error beruntun di checkGameStatus().
  'CharacterDAO.getCharacterProfileById': (args) => {
    const id = args && args[1];
    const friends = loadFriends();
    // Prioritaskan characters.json agar progres terbaru karakter yang dimainkan selalu sinkron!
    const c = (id != null && (chars.characterById(id) || friends[String(id)])) || chars.firstCharacter();
    if (!c) return { status: 1, error: null, result: null };
    // Saat 3v3 Clan War (8 detik setelah getBattleDefender), skip pet defender supaya tidak 12 aktor animasi berat & lag!
    const isClanWarFetch = global.__clanWarFetchUntil && Date.now() < global.__clanWarFetchUntil;
    let eqPet = null;
    if (!isClanWarFetch) {
      try {
        const plist = chars.daftarPet(c, args && args[0]);
        eqPet = plist.find(p => p && p.equipped && p.swfName) || null;
      } catch { eqPet = null; }
    }
    log('   profil karakter diminta: ' + c.name + ' lv' + c.level + ' (id=' + id + (eqPet ? ', pet=' + eqPet.name + ' lv' + eqPet.level : (isClanWarFetch ? ', ClanWar-Lite' : '')) + ')');
    return {
      status: 1, error: null,
      account_type: (c.premium == null || Number(c.premium) > 0) ? 2 : 1, // VisitFriendPanel2.as membaca param1.account_type == Account.PREMIUM (2)!
      result: chars.rawCharacter(c, args && args[0]),
      pet_data: eqPet,
    };
  },

  // Dipanggil oleh Main.loadDBCharForBattle() saat masuk Live PvP Battle (Room -> Battle)
  'CharacterDAO.getPvpCharacter': (args) => {
    const id = args && args[1];
    const friends = loadFriends();
    const c = (id != null && (chars.characterById(id) || friends[String(id)])) || chars.firstCharacter();
    if (!c) return { status: 1, error: null, result: null };
    let eqPet = null;
    try {
      const plist = chars.daftarPet(c, args && args[0]);
      eqPet = plist.find(p => p && p.equipped && p.swfName) || null;
    } catch { eqPet = null; }
    log('   [Live PvP] loadDBCharForBattle: ' + c.name + ' lv' + c.level + ' (id=' + id + ')');
    return {
      status: 1,
      error: null,
      account_type: (c.premium == null || Number(c.premium) > 0) ? 2 : 1,
      result: chars.rawCharacter(c, args && args[0]),
      pet_data: eqPet,
    };
  },

  // Mengirim seluruh rekaman karakter. parseCharacterData membaca 200+ field;
  // yang diakses berantai wajib berupa objek/array (lihat chardata.js).
  'CharacterDAO.getExtraData': () => {
    const aktif = chars.getActiveId();
    const c = (aktif && chars.characterById(aktif)) || chars.firstCharacter();
    if (!c) {
      log('   !! getExtraData dipanggil tapi belum ada karakter tersimpan');
      return { status: 1, error: null, result: null };
    }
    const data = chars.buildExtraData(c, ACCOUNT.sessionKey);

    // Klien memverifikasi hash ini; kalau salah, parseCharacterData
    // memanggil onError() dan mengembalikan false tanpa exception.
    const h = chars.extraDataHash(data, ACCOUNT.sessionKey);
    data.extra_data_hash = h.hash;
    log('   hash extra data: input=' + JSON.stringify(h.input));
    log('                    hash =' + h.hash);

    // Periksa rekaman terhadap tipe deklarasi DBCharacter di klien.
    const bad = chars.validate(data.databaseCharacter);
    if (bad.length) {
      log('   !! TIPE FIELD TIDAK COCOK (' + bad.length + '):');
      bad.forEach(b => log('        ' + b));
    } else {
      log('   tipe rekaman karakter: semua benar (72 field)');
    }
    log('   character_skills = ' + JSON.stringify(data.databaseCharacter.character_skills));
    const pets = data.player_pet || [];
    log('   player_pet = ' + pets.length + ' pet' +
        (pets.length ? ' (aktif: ' +
          (pets.filter(p => p.equipped).map(p => p.name).join(',') || 'tidak ada') + ')' : ''));

    return { status: 1, error: null, result: data };
  },

  // PENTING: berbeda dengan SystemData.get, callback-nya memanggil
  //   dataParser.parseSystemData(response)   <- respons UTUH
  // bukan parseSystemData(response.result). Jadi field harus ada di
  // tingkat atas. Disertakan juga di dalam .result supaya aman
  // kalau ada jalur lain yang membacanya dari sana.
  'SystemData.getCreateCharacter': () => {
    const f = systemDataFields();
    return Object.assign({ status: 1, error: null, result: f }, f);
  },

  'ReportService.reportLogDump': () => ({ status: 1, error: null }),

  // --- Panel & fitur lain ---------------------------------------

  // Responsnya diproses NewDailyLogin2017.showResponseFunction, yang
  // melakukan `item_list as Array` lalu membaca .length di akhir loop.
  // Kalau item_list bukan Array, hasil coerce-nya null -> #1009.
  // Responsnya diproses NewDailyLogin2017.showResponseFunction.
  // Tipe diambil dari deklarasi slot di Panel_New_Daily_Login.swf:
  //   loginDay   : Array      <- bukan angka
  //   rewardDay  : Array      <- bukan angka
  //   nowtime    : int
  //   part2      : Boolean
  // dan item_list di-coerce ke Array lalu dibaca .length-nya,
  // sedangkan tiap elemennya juga di-coerce ke Array lalu di-join.
  'NewDailyRewardStamp2017.getStatus': () => {
    const st = timeManager.getHourlyStampStatus();
    const milestones = ['3', '6', '10', '16', '23', '31'];
    const hourlyRewards = [
      ['wpn1813'],   // 3 Stempel  -> Senjata Langka Project Zenshin
      ['skill966'],  // 6 Stempel  -> Kinjutsu Hebat
      ['pet65'],     // 10 Stempel -> Pet Langka Kyubi
      ['back1058'],  // 16 Stempel -> Back Item Legendaris Zenshin
      ['skill987'],  // 23 Stempel -> Kinjutsu Legendaris
      ['wpn1596'],   // 31 Stempel -> Senjata Ultimate Six-Element Gauntlet
    ];
    return {
      status: 1, error: null,
      loginDay:    Array.from({ length: st.count }, (_, i) => String(i + 1)),
      rewardDay:   milestones,
      item_list:   hourlyRewards,
      claimReward: st.claimed,
      txt: {
        desc1: '4-Hour Login Reward (WIB)',
        desc2: 'Stempel +1 tiap 4 JAM (WIB) & jalan terus! Berikutnya: ' + st.nextInText,
        desc3: 'Penuh 31 stempel reset ulang! (' + st.count + '/31 • ' + st.wib.timeStr + ')',
      },
      now_time: st.wib.sec,
      part2: false,
    };
  },

  'NewDailyRewardStamp2017.claimReward': (args) => {
    const hourlyRewards = ['wpn1813', 'skill966', 'pet65', 'back1058', 'skill987', 'wpn1596'];
    const idx = Math.max(0, Math.min(hourlyRewards.length - 1, Number(args && args[1]) || 0));
    const entry = hourlyRewards[idx];
    timeManager.markHourlyClaimed(idx);

    if (entry) {
      try {
        beriHadiah(entry);
        log('   4-Hour Login Reward klaim milestone #' + (idx + 1) + ': ' + entry);
      } catch (e) {
        log('   !! 4-Hour Reward err: ' + e.message);
      }
    }
    return { status: 1, error: null, item_list: entry ? [[entry]] : [], result: [] };
  },

  'SpecialReward.getLvUpReward': () => ({
    status: 1, error: null, result: [], reward_list: [],
  }),

  'SpecialReward.claimLvUpReward': () => ({
    status: 1, error: null, result: [],
  }),

  // Tanpa Facebook, daftar teman selalu kosong.
  // RequestBox.gotoHide() berbunyi:
  //     Central.main.currRequest = this.requestListResult.requests.length;
  // dan requestListResult diisi mentah dari balasan servis ini. Tanpa field
  // `requests`, `.length` dibaca dari undefined -> #1010, dan panelnya tidak
  // pernah bisa ditutup. `remain` dipakai updatePanel()/acceptGiftResponse()
  // sebagai peta yang diindeks request_type.
  // InviteReward2.gotInviteRecord(response):
  //     Central.main.friendship_kunai = response.friendship_kunai;
  //     this.CLAIM_REWARD_ARR = response.reward_list;
  //     this.Maxpage = Math.ceil((CLAIM_REWARD_ARR.length - 1) / PER_PAGE);
  // Tanpa `reward_list`, .length dibaca dari null -> #1009 dan panel ajak
  // teman tidak pernah tampil.
  // reward_list TIDAK BOLEH kosong. InviteReward2.updateRewardList():
  //     this.clearRewardList();
  //     this.LoadRewardItem(0, this.CLAIM_REWARD_ARR[0]);   // <- tanpa penjaga
  // dan LoadRewardItem membaca data itu di instruksi pertamanya:
  //     panel["item" + idx].claimBtn.numToClaim = data.price;
  // Array kosong -> arr[0] undefined -> #1009 di LoadRewardItem.
  //
  // Field yang dibaca dari tiap entri (hasil pembongkaran LoadRewardItem):
  //   price     -> claimBtn.numToClaim, dan label tombolnya
  //   rewardId  -> Central.main.itemPrototype(String(rewardId))
  //   amount    -> kalau > 1 dan type gold/token, ditulis "x<amount>"
  //   type      -> dibandingkan dengan "gold" dan "token"
  //   priority  -> dibandingkan dengan 3 untuk menampilkan penanda "new"
  //
  // amount 1 dipilih supaya cabang label "x<amount>" tidak diambil, dan
  // rewardId "item1" karena id itu terbukti dikenali ITEM_DATA (dipakai juga
  // oleh panel daily login).
  // Daftar rambut yang DIMILIKI pemain. Katalognya sendiri sudah ada di
  // klien (HAIR_DATA berisi 575 entri dari data_library), jadi server cuma
  // perlu menyebut mana yang dipunya.
  //
  // StyleShop.getInvHairResponse():
  //     Central.main.hideAmfLoading();
  //     if (validateAmfResponse(response)) {
  //         var arr:Array = response.inv_hair as Array;      // null kalau absen
  //         this.invHair = arr;
  //         for (i = 0; i < arr.length; i++)                 // null.length -> #1009
  //             getMainChar().addInventory(InventoryData.TYPE_HAIR, "hair" + arr[i]);
  //         this.gotoShow();                                 // <- tidak pernah tercapai
  //     }
  // Tanpa `inv_hair`, gotoShow() tidak jalan dan panelnya tinggal putih.
  // Array kosong aman: perulangannya dilewati dan gotoShow() tetap dipanggil.
  //
  // Isi entri berupa id telanjang — klien menambahkan awalan "hair" sendiri,
  // pola yang sama dengan character_item.
  // Rumah berburu lama. OldHuntingHouse.BattleStatusResponse():
  //     if (validateAmfResponse(response)) {
  //         this.enemyList = [];
  //         for (i = 0; i < response.result.room.length; i++) { ... }
  //         this.currPage = 1;
  //         this.initDetail();
  //         this.loadPanelContent();
  //         this.gotoAndPlay(Timeline.SHOW);
  //         Central.main.hideAmfLoading();          // <- PALING AKHIR
  //     }
  //
  // Catch-all mengirim result: [] sehingga result.room undefined, dan
  // `.length` melempar #1010. Karena hideAmfLoading() ada di baris terakhir,
  // exception itu meninggalkan lapisan pemblokir tetap terpasang — layarnya
  // macet, bukan sekadar panel kosong.
  //
  // `room` satu-satunya field yang dibaca dari result di seluruh SWF ini.
  // Array kosong aman: perulangannya dilewati, dan initDetail() maupun
  // loadPanelContent() tidak menyentuh enemyList sama sekali.
  // Panel tail pet (popup_tail_pet.swf, kelas paymentTailPet).
  //
  //   getCanBuyTailsResponse(response) {
  //       this.method_tokenBuy = response.active_tail_number;         // <- Array
  //       this.ownedTailArr = (response.owned_tail_number != null)
  //                           ? response.owned_tail_number as Array : [];
  //       for (i = 0; i < tailPetCanShowArr.length; i++)
  //           if (method_tokenBuy.indexOf(tailPetCanShowArr[i]) < 0) ...
  //       this.defaultPost = method_tokenBuy[method_tokenBuy.length - 1];
  //       Central.main.hideAmfLoading();                              // <- sesudahnya
  //   }
  //
  // `method_tokenBuy` bertipe Array, jadi `active_tail_number` yang tidak ada
  // ter-coerce jadi NULL (bukan undefined) — lalu .indexOf() atau .length
  // melempar #1009. Karena hideAmfLoading() baru dipanggil sesudah itu,
  // layarnya ikut macet.
  //
  // `owned_tail_number` sudah punya penjaga null di klien, jadi sebenarnya
  // opsional — dikirim juga supaya bentuknya konsisten.
  //
  // Array KOSONG tidak cukup: defaultPost jadi undefined, lalu checkMcPost()
  // dan updateTab() meledak saat panel digambar (#1009 dan #1010 di frame10).
  //
  // Isinya diambil dari nilai bawaan panel itu sendiri. Konstruktornya
  // menyiapkan:
  //     tailPetArr        = [141, 131, 86, 74, 73, 71, 68, 65]
  //     tailSwfArr        = ['pet_146','pet_141','pet_131','tail_4_3',
  //                          'tail_5','tail_6','tail_7','snake_0','fox_1']
  //     tailBtnArr        = ['tailx','pet1Btn' ... 'pet9Btn']
  //     tailPetCanShowArr = [1, 2]
  //     method_tokenBuy   = [1, 2, 3, 4, 5, 6, 7, 8, 9]   <- lalu DITIMPA respons ini
  //
  // Jadi mengirim 1..9 mengembalikan panel ke perilaku bawaannya, dan
  // defaultPost = method_tokenBuy[length-1] = 9 seperti semula.
  // Panel pet ekor (popup_tail_pet.swf, kelas paymentTailPet).
  //
  // Konstanta panel, dibaca dari konstruktornya:
  //     tailPetArr        = [0, 146, 141, 131, 86, 74, 73, 71, 68, 65]
  //     tailPetCanShowArr = [1, 2, 3, 4]        <- EMPAT ekor bisa tampil
  //     method_tokenBuy   = [1..9]              <- DITIMPA active_tail_number
  //
  // getCanBuyTailsResponse @19-130:
  //     method_tokenBuy = res.active_tail_number
  //     for i in 0..tailPetCanShowArr.length-1:
  //         if (method_tokenBuy.indexOf(tailPetCanShowArr[i]) < 0)
  //             tailPetOverDateArr.push(...)      <- dianggap kedaluwarsa
  //     defaultPost = method_tokenBuy[method_tokenBuy.length - 1]
  //
  // Larik ini punya DUA tugas sekaligus, dan itu jebakannya:
  //
  //   a) Tiap nomor ekor 1..4 HARUS ada di sini. Yang tidak ada masuk
  //      tailPetOverDateArr, jadi tombol beli-token tidak pernah dibuat.
  //      Nilai lama [1,2,0] itulah sebab Sanbi (3) dan Yonbi (4) tidak
  //      punya tombol dan tidak bisa dibeli dengan token.
  //
  //   b) Elemen TERAKHIR dipakai sebagai defaultPost = nowPost, yaitu
  //      INDEKS ke tailPetCanShowArr -- bukan nomor ekor:
  //          updateDetail @66-86: getTailDetail(tailPetCanShowArr[nowPost])
  //          getTailDetail @14-31: PET_DATA.find("pet" + tailPetArr[tailNum])
  //      Jadi nilainya harus 0..3. Kalau diisi 4, tailPetCanShowArr[4]
  //      undefined -> petObj null -> #1009 di setUpGetMethodBtn, persis
  //      yang dicetak panel sendiri di flashlog:
  //          Jane..............this.tailPetArr[tailNum] = 0
  //          Jane..............petObj = null
  //
  // [1,2,3,4,0] memenuhi keduanya: 1-4 membuat keempat ekor bisa dibeli,
  // lalu 0 di akhir menjadikan nowPost = 0 -> tailPetCanShowArr[0] = 1 ->
  // tailPetArr[1] = 146, pet yang terbukti ditemukan PET_DATA di log Anda.
  // Pembelian pet ekor dengan token.
  //
  // confirmBuyPet @21-71 mengirim
  //     Anni5th.buyPet([sessionKey, String(petObj.id), petObj.name, lang])
  // dengan petObj = getTailDetail(tailPetCanShowArr[nowPost]), yaitu entri
  // PET_DATA hasil pencarian "pet" + tailPetArr[tailNum]. Jadi args[1]
  // berbentuk "pet86" (Yobi), "pet131" (Sanbi), "pet141" (Nibi),
  // "pet146" (Ichibi).
  //
  // onAmfBuyItemResult @48-404 TIDAK menyimpan apa pun:
  //     res.result -> kalau truthy DAN .equipped, pet langsung dipasang
  //                   (parsePetData + initPet + muat swf/pets/<swfName>.swf)
  //     Account.balance dikurangi petObj.token yang dibaca dari PET_DATA
  //                   milik KLIEN, bukan dari balasan server
  //     ownedTailArr.push(...), updateDetail, updateGoldDisplay
  // Jadi tanpa handler ini pembelian cuma terlihat berhasil di layar lalu
  // hilang saat muat ulang -- pola yang sama seperti gauntlet dulu.
  //
  // result dikirim null supaya blok pemasangan otomatis dilewati: pet baru
  // disimpan tidak-terpasang, dan pemain memilihnya sendiri lewat panel Pets.
  // Mengirim objek ber-equipped:true akan memaksa pet langsung aktif, dan
  // pet ekor tanpa blok skill di data_library bisa membekukan pertarungan.
  'Anni5th.buyPet': (args) => {
    const mentah = String((args && args[1]) || '');
    const id = mentah.replace(/^pet/, '');
    if (!id) {
      log('   buyPet: id pet tidak sah (' + mentah + ')');
      return { status: 1, error: null, result: null };
    }
    const sudah = (chars.listPets() || []).some(p => String(p.id) === id);
    if (sudah) {
      log('   pet ' + id + ' sudah dimiliki, tidak ditambah lagi');
    } else {
      chars.addPet({ id, equipped: false });
      log('   pet ekor dibeli: pet' + id +
          ((args && args[2]) ? ' (' + args[2] + ')' : ''));
    }
    return { status: 1, error: null, result: null };
  },

  // Pet hadiah dari panel yang sama (confirmClaimPet @19).
  'SpecialReward.claimPaymentPet': () => ({
    status: 1, error: null, result: null, message: '',
  }),

  'Anni5th.getTailPet': () => ({
    status: 1, error: null, result: [],
    // 1..9 = SEMUA ekor bisa dibeli; 0 di akhir = defaultPost (indeks 0).
    //
    // Angka 1-9 harus cocok dengan tailPetCanShowArr di panel. Panel ASLI
    // hanya berisi [1,2,3,4], jadi Gobi..Kyubi tak pernah dibangun sama
    // sekali -- tak ada tab, tak ada tombol beli. Itu batas KLIEN, tidak
    // bisa dibuka dari sini: active_tail_number cuma disaring TERHADAP
    // daftar tersebut.
    //
    // Dipakai bersama popup_tail_pet.swf yang sudah dipatch jadi [1..9]
    // (skrip tail9.py). Kalau memakai panel asli, kembalikan ke
    // [1, 2, 3, 4, 0] supaya elemen terakhir tetap indeks yang sah.
    // 1..9 = SEMUA ekor bisa dibeli; elemen terakhir (9) dipakai sebagai
    // defaultPost yang dicari lewat tailPetCanShowArr.indexOf(defaultPost),
    // sehingga HARUS berupa nomor ekor yang ada di [1..9] (bukan 0, karena
    // indexOf(0) = -1 -> petObj null -> #1009 di setUpGetMethodBtn).
    active_tail_number: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    // Nomor ekor yang SUDAH dimiliki. setUpGetMethodBtn @94-117 menyembunyikan
    // tombol payBtn untuk tiap nomor yang ada di sini, jadi kalau selalu
    // dikirim kosong, pet yang sudah dibeli tetap tampak belum dimiliki dan
    // bisa dibeli berulang kali.
    //
    // Dihitung dari koleksi pet karakter lewat peta tailPetArr milik panel:
    //     ekor 1..9 -> pet146,141,131,86,74,73,71,68,65
    owned_tail_number: EKOR_KE_PET
      .map((petId, i) => ({ petId, ekor: i + 1 }))
      .filter(x => (chars.listPets() || []).some(p => String(p.id) === String(x.petId)))
      .map(x => x.ekor),
  }),

  // args: [sessionKey, characterId, tradingBodySet, tradingWeapon, ?, tradingBackItem, accessory]
  //
  // KETIDAKPASTIAN: saya sudah menelusuri pemanggilnya (Character.equipCharacter)
  // sampai ke titik ini, tapi belum memverifikasi apakah tiap argumen berupa
  // string tunggal atau array (mis. getTradingWeapon() bisa saja mengembalikan
  // Array kalau senjata dua tangan). Untuk sekarang disimpan sebagai string
  // apa adanya lewat setEquip(). Kalau nanti equip masih tidak sinkron
  // sesudah dipasang, kirim flashlog saat mengganti perlengkapan -- errornya
  // (kalau ada) akan menunjukkan bentuk yang benar.
  //
  // Callback klien (Main.onAmfResult) generik -- tidak menuntut field selain
  // status, jadi balasan minimal ini aman.
  // args: [sessionKey, characterId, "wpn2", jumlah]
  //
  // ShopPanel.sellItemResponse() menghapus barang dari inventaris KLIEN sendiri
  // (removeInventory) sesudah balasan valid, tapi tidak pernah memberi tahu
  // server apa yang terjual. Tanpa handler ini, catch-all menjawab tanpa
  // menyentuh characters.json, jadi barangnya muncul lagi saat login.
  //
  // update_inventory bernilai ABSOLUT. Harga jual di Ninja Saga adalah
  // separuh harga beli untuk barang ber-gold; barang ber-token tidak
  // menghasilkan token kembali.
  'CharacterDAO.sellItem': (args) => {
    // KOREKSI: susunannya BUKAN [sessionKey, characterId, id, jumlah].
    // Dari log nyata:
    //   [ "localdevsession0001", "wpn2", "<hash 40 hex>", 1 ]
    // Jadi id ada di args[1] dan jumlah di args[3]; args[2] hash verifikasi.
    // Versi sebelumnya mengambil args[2], sehingga removeItem() mencari
    // "b1e984fb..." di inventaris, tidak menemukan apa pun, dan barangnya
    // tetap ada saat login berikutnya.
    const id = args && args[1];
    const n  = Math.max(1, Number(args && args[3]) || 1);
    const h  = HARGA[String(id)];
    const kembali = h ? Math.floor(h[0] / 2) * n : 0;

    const c = chars.removeItem(id, n, kembali);
    if (!c) return { status: 1, error: null, result: 1 };

    log('   jual ' + id + ' x' + n + '  +' + kembali + ' gold' +
        '  -> gold=' + c.gold);
    return {
      status: 1, error: null, result: 1,
      update_inventory: { xp: c.xp, gold: c.gold, token: c.token || 0 },
    };
  },

  'CharacterDAO.equipCharacter': (args) => {
    // args: [sessionKey, characterId, bodySet, weapon, jutsuArr, backItem, accessory]
    // args[4] adalah daftar jutsu yang DIPASANG di slot bertarung, mis.
    // ["skill13","skill16"]. Klien membacanya kembali dari
    // character_equipped_skills (@722, di-split ","), dan tanpa disimpan
    // slot jutsu selalu kosong lagi setiap login.
    const c = chars.setEquip(args && args[3], args && args[2],
                             args && args[5], args && args[6], args && args[4]);
    if (c) log('   equip -> ' + JSON.stringify(c.equip));
    return { status: 1, error: null };
  },

  'EudemonGarden.getHuntingStatus': () => {
    const rooms = worldConfig.loadConfig().eudemonRooms || EUDEMON_ROOM;
    return {
      status: 1, error: null,
      result: { room: rooms.map(r => ({
        boss:    Array.isArray(r.boss) ? r.boss.slice(0, 2) : ['enemy501'],
        rank:    r.rank || 1,
        rewards: Array.isArray(r.rewards) ? r.rewards.slice(0, 6) : [],
        status:  0,
        time:    r.time == null ? 99 : Number(r.time),
        xp:      Number(r.xp) || 0,
        gold:    Number(r.gold) || 0,
      })) },
    };
  },

  'ItemDAO.getCharacterHuntingList': () => {
    const zones = worldConfig.loadConfig().huntingZones || HUNTING_ZONE;
    return {
      status: 1, error: null,
      hunting_list: zones,
      hunting_cost: 0,
      update_time: 0,
      get_hunting_passport: 1,
      hunting_daren: [],
      show_item: '',            // STRING dipisah koma, bukan larik
    };
  },

  // Mulai & selesai berburu. Keempat servis akhir-pertarungan memakai
  // bentuk balasan yang sama karena satu servis bisa dipanggil dari
  // jalur callback yang berbeda.
  'ItemDAO.startHunting':           () => ({ status: 1, error: null, result: 1 }),
  'CharacterDAO.startHunting':      () => ({ status: 1, error: null, result: 1 }),
  'EudemonGarden.startHunting':     () => ({ status: 1, error: null, result: 1 }),
  'EudemonGarden.finishHunting':    () => balasanHadiah(),
  'CharacterDAO.finishHunting':     () => balasanHadiah(),
  'ValentinesDay2017.finishHunting': () => balasanHadiah(),

  'CharacterDAO.getSkillProfiles': () => ({
    status: 1, error: null, result: [], data: {},
  }),

  'SystemData.getHairData': () => ({
    status: 1, error: null,
    hair_data: HAIR_DATA,
    data: HAIR_DATA,
    result: HAIR_DATA,
  }),

  'CharacterManagement.getInvHair': () => {
    const c = karakterAktif();
    const owned = (c && Array.isArray(c.hairs))
      ? c.hairs.map(h => String(h).replace(/^hair/i, '')).filter(Boolean)
      : [];
    return {
      status: 1, error: null, result: [],
      inv_hair: owned,
    };
  },

  'CharacterDAO.changeAppearance': (args) => {
    const c = karakterAktif();
    if (c && Array.isArray(args)) {
      // args: [sessionKey, hairIdOrNull, hairColor, skinColor, ...]
      const hairArg = args[1];
      if (hairArg && typeof hairArg === 'string' && hairArg !== '0') {
        const cleanId = hairArg.startsWith('hair') ? hairArg : ('hair' + hairArg);
        const found = HAIR_DATA.find(h => h.id === cleanId || h.swfName === hairArg);
        if (found) {
          c.hair = found.swfName;
          if (!Array.isArray(c.hairs)) c.hairs = [];
          if (!c.hairs.includes(found.id)) c.hairs.unshift(found.id);
        } else if (hairArg.includes('_')) {
          c.hair = hairArg;
        }
      }
      if (args[2] !== undefined && args[2] !== null && args[2] !== '') c.hair_color = String(args[2]);
      if (args[3] !== undefined && args[3] !== null && args[3] !== '') c.skin_color = String(args[3]);
      chars.save();
    }
    return {
      status: 1, error: null, result: 1,
      character_gold: c ? c.gold : 999999999,
      account_balance: c ? c.token : 999999999,
    };
  },

  'FacebookService.getInviteRecord': () => {
    const fsCfg = worldConfig.loadConfig().friendshipShop || {};
    const list = Array.isArray(fsCfg.rewards) && fsCfg.rewards.length
      ? fsCfg.rewards.map(r => Object.assign({ active: 1, priority: 2, amount: 1, price: 1 }, r))
      : [{ rewardId: 'item1', type: 'gold', amount: 1, price: 1, priority: 1, active: 1 }];
    return {
      status: 1, error: null, result: [],
      friendship_kunai: fsCfg.kunai != null ? Number(fsCfg.kunai) : 9999,
      reward_list: list,
    };
  },

  'FacebookService.claimInviteReward': (args) => {
    const rewardId = args && args[1];
    const fsCfg = worldConfig.loadConfig().friendshipShop || {};
    const item = (fsCfg.rewards || []).find(r => String(r.rewardId) === String(rewardId));
    try {
      if (item && (item.type === 'token' || item.type === 'gold')) {
        beriHadiah(item.type + '_' + (Number(item.amount) || 1));
      } else if (rewardId) {
        beriHadiah(String(rewardId));
      }
      log('   friendship shop klaim: ' + rewardId);
    } catch (e) {
      log('   !! friendship claim err: ' + e.message);
    }
    return {
      status: 1, error: null, result: 1,
      friendship_kunai: fsCfg.kunai != null ? Number(fsCfg.kunai) : 9999,
      update_inventory: {},
    };
  },

  'FacebookService.getRequestList': () => ({
    status: 1, error: null, result: [],
    requests: [], remain: {},
  }),

  'FacebookService.getFriendList': () => {
    const activeId = chars.getActiveId();
    const friends = getAllUniversalFriends(activeId);
    return {
      status: 1, error: null, result: [],
      friend_list: friends.map(f => ({
        id: String(f.source_id || f.character_id),
        name: f.name,
        pic_square: 'https://cdn.ninjasaga.offline/avatars/' + String(f.source_id || f.character_id) + '.png',
      })),
    };
  },

  'FacebookService.getFriendsData': () => {
    const activeId = chars.getActiveId();
    const friends = getAllUniversalFriends(activeId);
    return {
      status: 1, error: null,
      result: friends.map(f => ({
        character_id: String(f.character_id),
        source_id: String(f.source_id || f.character_id),
        character_name: f.name,
        character_level: Number(f.level) || 80,
        character_xp: Number(f.xp) || 55735935,
        recruit_last_time: 0,
      })),
    };
  },

  'FacebookService.getChallengeRecord': () => {
    const activeId = chars.getActiveId();
    const friends = getAllUniversalFriends(activeId);
    const now = Math.floor(Date.now() / 1000);
    return {
      status: 1, error: null,
      result: friends.map(f => ({
        character_id: String(f.character_id),
        source_id: String(f.source_id || f.character_id),
        character_name: f.name,
        character_level: Number(f.level) || 80,
        character_xp: Number(f.xp) || 55735935,
        challenge_last_time: 0,
        server_time: now,
      })),
    };
  },

  'FacebookService.saveChallengeRecord': () => ({
    status: 1, error: null, result: 1,
  }),

  'SocialNetwork.saveChallengeRecord': () => ({
    status: 1, error: null, result: 1,
  }),

  'FacebookService.saveRecruitRecord': () => ({
    status: 1, error: null, result: 1,
  }),

  'SocialNetwork.saveRecruitRecord': () => ({
    status: 1, error: null, result: 1,
  }),

  // Alokasi attribute point
  // Character.updateAP mengirim TOTAL poin elemen, bukan selisih:
  //   service("CharacterDAO.updateAP", [sessionKey, dbChar.character_id,
  //            [character_fire, character_water, character_wind,
  //             character_earth, character_lightning]], onAmfResult)
  // Jadi "atribut" yang dinaikkan pemain sebenarnya penguasaan elemen.
  'CharacterDAO.updateAP': (args) => {
    const el = (args && args[2]) || [];
    const c = chars.setElements(el);
    if (c) log('   poin elemen -> api=' + c.elements[0] + ' air=' + c.elements[1] +
               ' angin=' + c.elements[2] + ' tanah=' + c.elements[3] +
               ' petir=' + c.elements[4]);
    return { status: 1, error: null, result: 1 };
  },

  // Pembelian di toko. Emas dipotong lewat update_inventory
  // (nilainya ABSOLUT — total baru, bukan selisih).
  // args: [sessionKey, itemId, jumlah, ...]
  'CharacterDAO.buyItem': (args) => {
    // args: [sessionKey, "item1", jumlah]
    const id = args && args[1];
    const n  = Math.max(1, Number(args && args[2]) || 1);
    const h  = HARGA[String(id)];            // [gold, crystal] atau undefined

    const c = chars.addItem(id, n, h ? h[0] : 0, h ? h[1] : 0);
    if (!c) return { status: 1, error: null, result: 1 };

    if (h) {
      log('   beli ' + id + ' x' + n + '  -' + (h[0] * n) + ' gold' +
          (h[1] ? '  -' + (h[1] * n) + ' token' : '') +
          '  -> gold=' + c.gold + '  inventaris: [' + c.items.join(',') + ']');
    } else {
      log('   beli ' + id + ' x' + n + '  (harga TIDAK DIKENAL, tidak dipotong)' +
          '  -> inventaris: [' + c.items.join(',') + ']');
    }

    // update_inventory SENGAJA dikirim kosong.
    //
    // Emas dipotong DUA KALI kalau kita mengirim `gold`:
    //   ShopPanel.buyItemResponse() -> validateAmfResponse(response)
    //        -> if (update_inventory.gold !== undefined) setGold(gold)   // ABSOLUT
    //   lalu di offset 1832 method yang sama:
    //        getMainChar().updateGold(0 - selectedItem.gold * amount)    // SELISIH
    //
    // Jadi klien selalu mengurangi sendiri dari saldonya. Dengan mengirim
    // saldo yang SUDAH kita potong, pengurangan itu terjadi lagi dan angka
    // di layar melenceng dua kali lipat harga.
    //
    // Objek kosong tetap truthy, jadi validateAmfResponse masuk ke blok
    // update_inventory lalu melewati semua field karena semuanya undefined.
    // Item juga tidak perlu dikirim: buyItemResponse memanggil
    // addInventory() sendiri untuk tiap kategori.
    return { status: 1, error: null, result: 1, update_inventory: {} };
  },

  // Pembelian di Clan Shop (Prestige)
  'CharacterDAO.buyItemWithPrestige': (args) => {
    const id = args && args[1];
    const n  = Math.max(1, Number(args && args[2]) || 1);
    const c = chars.addItem(id, n, 0, 0);
    if (c) log('   [Clan Shop] beli ' + id + ' x' + n);
    return { status: 1, error: null, result: 1, update_inventory: {} };
  },

  // Pembelian di PvP Shop (PvP Point)
  'CharacterDAO.buyItemWithPvpPoint': (args) => {
    const id = args && args[1];
    const n  = Math.max(1, Number(args && args[2]) || 1);
    const c = chars.addItem(id, n, 0, 0);
    if (c) log('   [PvP Shop] beli ' + id + ' x' + n);
    return { status: 1, error: null, result: 1, update_inventory: {} };
  },

  // Dikirim klien setelah misi selesai, membawa statistik pencapaian.
  // args: [sessionKey, hash1, hash2, { "12": 250, "13": 0, ... }]
  // Kuncinya id tipe statistik, nilainya jumlah tambahan.
  'Achievement.flushCharStat': (args) => {
    const stat = (args && args[3]) || {};
    const n = chars.mergeStats(stat);
    const isi = Object.keys(stat).filter(k => stat[k]);
    if (isi.length) log('   statistik disimpan: ' + isi.map(k => k + '=+' + stat[k]).join(', '));
    return { status: 1, error: null, result: [] };
  },

  // --- Pelatihan skill -----------------------------------------

  // Klien: `recall = int(response.recall); if (recall != 1) { ...proses... }`
  //
  // Perhitungan target lompatan (pc 60, ifne, panjang 4 byte):
  //   pc berikutnya = 64, target = 64 + 1 = 65
  // Jadi recall != 1 -> LANJUT memproses; recall == 1 -> returnvoid.
  //
  // Kalau diproses, klien memanggil addNewSkill() untuk skill yang
  // sedang dilatih dan mencari SKILL_DATA[id].name -> #1010 kalau
  // tidak ada pelatihan berjalan. Maka recall=1 = "tidak ada apa-apa".
  // JANGAN kembalikan recall:1 di sini. Character.verifyTrainingSkill()
  // memanggil Main.showAmfLoading() sebelum mengirim permintaan ini, dan
  // lapisan loading itu MEMBLOKIR seluruh klik di panggung. Penurunannya
  // hanya terjadi di baris terakhir Character.verifyTrainingSkillResult:
  //
  //     if (String(response.status) == "0") { Main.onError(...); return; }
  //     if (int(response.recall) == 1) return;      // <- keluar dini
  //     ... proses result ...
  //     Main.hideAmfLoading();                      // <- hanya tercapai bila recall != 1
  //
  // Dengan recall:1 klien keluar lewat pintu kedua dan lapisan pemblokir
  // tidak pernah turun -> layar hasil misi tampak beku, tidak bisa diklik.
  //
  // result juga harus > 0. Kalau result:0, klien masuk ke cabang
  // addNewSkill(_trainingSkill.id, cb) dengan id "0" — memberi skill palsu.
  // Dengan result positif ia mengambil cabang aman: mengisi trainingSkill,
  // memanggil callback, lalu hideAmfLoading().
  'CharacterDAO.verifyTrainingSkill': () => ({
    status: 1, error: null, recall: 0, result: 1,
  }),

  // Dipanggil dua tempat, dan keduanya menaikkan lapisan pemblokir lebih dulu:
  //   Popup.readyMissionComplete()  -> showAmfLoading(), lalu servis ini
  //   MissionResult.hide()          -> showAmfLoading(), lalu servis ini
  // Pembuka kuncinya masing-masing Popup.onFriendReward dan
  // MissionResult.popFeedResponse, dan keduanya memanggil hideAmfLoading()
  // TANPA syarat — jadi balasan apa pun sudah cukup membuka layar.
  //
  // status HARUS 1. Catatan lama (-1 dianggap "lolos diam-diam") ternyata salah:
  // Main.validateAmfResponse hanya meneruskan kalau String(status) == "1"
  // (AMFData.STATUS_SUCCESS). Untuk nilai lain -- termasuk -1 -- ia jatuh ke
  // cabang onError(String(response.error)) lalu meledak dengan TypeError #1009
  // di Main.hideAmfLoading().
  //
  // hash_str WAJIB ikut dikirim. Popup.onMissionComplete menghitung:
  //     Main.getHash( String(status) + String(reward_type) +
  //                   String(reward_amount) + String(reward_id) +
  //                   String(wallfeed_id) )
  // dan Main.getHash(x) = clientLib.getHash(sessionKey, x)
  //                     = SHA1(x + SALT + sessionKey)   (pola sama seperti
  //                       yang sudah dipakai SystemService.checkAmf).
  // Kalau hasilnya tidak sama dengan reward.hash_str, klien memanggil
  // Main.onError('120') -> dialog error + #1009 di Main.initButton.
  //
  // Dengan semua nilai reward 0, reward_id 0 jatuh ke cabang default switch
  // reward_id, dan cabang itu aman (lanjut normal, tanpa publishShareFeed).
  'FriendReward.getFriendReward': () => {
    const r = {
      status: 1, error: null,
      reward_type: 0, reward_amount: 0, reward_id: 0, wallfeed_id: 0,
    };
    const input = String(r.status) + String(r.reward_type) +
                  String(r.reward_amount) + String(r.reward_id) +
                  String(r.wallfeed_id);
    r.hash_str = sha1(input + SALT + ACCOUNT.sessionKey);
    log('   hash_str reward: input=' + input + ' hash=' + r.hash_str);
    return r;
  },

  // AMAN apa adanya. AcademyPanel.onAmfTrainSkillResult memanggil
  // hideAmfLoading() di instruksi PERTAMA, sebelum pemeriksaan apa pun, dan
  // tidak pernah membaca `recall`. Jadi jebakan yang mengunci layar hasil misi
  // tidak berlaku di sini.
  //   result <  0  -> trainSkillFailure()
  //   result >= 0  -> sukses, klien memotong gold sendiri
  // args: [sessionKey, skillId, sequence]
  //
  // AcademyPanelUpgradeSkill.onAmfTrainSkillResult():
  //     hideAmfLoading();                       // instruksi pertama, aman
  //     if (String(status) == STATUS_ERROR) { onError(error); return; }
  //     var r:int = int(response.result);
  //     if (r < 0)  { trainSkillFailure(); return; }
  //     if (r == 0) { trainSkillSuccess(); ... }
  //
  // trainSkillSuccess() memotong gold/token di sisi KLIEN saja dan tidak
  // menambahkan skill ke dbChar.character_skills — daftar itu hanya diisi
  // ulang dari respons server saat login. Karena itu skill harus disimpan
  // di sini, atau hilang tiap kali keluar-masuk game.
  'CharacterDAO.trainSkill': (args) => {
    const c = chars.addSkill(args && args[1]);
    if (c) log('   pelajari skill: ' + args[1] + '  -> [' + c.skills.join(',') + ']');
    return { status: 1, error: null, recall: 1, result: 0 };
  },

  // Melepas skill yang sedang dilatih (UIModule_TrainTimer.amfUnlearnSkill).
  // status HARUS persis 1. onAmfUnlearnSkillResult begini:
  //     if (String(status) == "0") { Out.error(...); return; }   // tanpa hide
  //     if (String(status) == "1") {
  //         getMainChar().trainingFdSkill = null;
  //         updateProgress();
  //         Central.main.hideAmfLoading();                        // <- HANYA di sini
  //     }
  // Nilai selain "1" membuat klien keluar tanpa menurunkan lapisan pemblokir,
  // dan akademi membeku seperti layar hasil misi dulu.
  'VisitFriendService.unlearn': () => ({
    status: 1, error: null, result: 1,
  }),

  // Melatih skill milik teman. Tanpa Facebook fitur ini tidak ada isinya.
  // onPracticeFdSkill memanggil hideAmfLoading() lebih dulu tanpa syarat, jadi
  // layar tetap aman berapa pun status-nya. status -1 dipilih supaya klien
  // melewati cabang sukses — cabang itu membaca banyak field lanjutan dari
  // respons dan akan melempar #1009 kalau kita mengarangnya.
  'VisitFriendService.getLearnedSkill': () => ({
    status: -1, error: null, result: [],
  }),

  'CharacterService.selectFreeSkill': () => ({
    status: 1, error: null, result: 1,
  }),

  // Ganti nama karakter atau pet lewat popup_rename.swf
  // args biasanya: [sessionKey, newName, targetType/petId, ...]
  'CharacterService.newChangeCharPetName': (args) => {
    const c = chars.characterById(chars.getActiveId());
    log('   newChangeCharPetName args: ' + JSON.stringify(args));
    if (c && Array.isArray(args)) {
      // Cari argumen nama baru (string bukan sessionKey dan bukan angka/hash)
      const strArgs = args.slice(1).filter(a => typeof a === 'string' && a.trim().length > 0);
      const newName = (strArgs.find(s => !/^(pet|char|character|item\d+)$/i.test(s) && !/^[0-9a-f]{40}$/i.test(s) && !/^\d+$/.test(s)) || strArgs[0] || '').trim();
      const isPet = args.some(a => /pet/i.test(String(a)));
      if (newName) {
        if (isPet && Array.isArray(c.pets)) {
          const petIdArg = args.slice(1).find(a => /^\d+$/.test(String(a)));
          const pet = (petIdArg && c.pets.find(p => String(p.id) === String(petIdArg))) || c.pets.find(p => p.equipped) || c.pets[0];
          if (pet) {
            pet.name = newName;
            chars.save();
            log('   nama pet diubah -> ' + newName);
          }
        } else {
          c.name = newName;
          chars.save();
          log('   nama karakter diubah -> ' + newName);
        }
      }
    }
    return { status: 1, error: null, result: 1, update_inventory: {} };
  },

  // --- Misi ---------------------------------------------------

  // args: [sessionKey, missionId, ?, ?, ?]
  // Klien menyimpan startBattleId lalu memulai pertarungan.
  'CharacterService.startMission': (args) => {
    battleSeq += 1;
    log('   mulai misi: ' + (args && args[1]) + '  startBattleId=' + battleSeq);
    return { status: 1, error: null, startBattleId: battleSeq };
  },

  // Dipanggil saat misi selesai (Character.updateDB).
  // args: [sessionKey, character_id, character_level, xpDidapat, goldDidapat,
  //        itemDipakai, skillId, skillLevel, ...]
  //
  // Klien menerapkan hadiah lewat field `update_inventory` di respons —
  // mekanisme universal yang diproses Main.validateAmfResponse untuk
  // SEMUA respons AMF. Nilainya ABSOLUT (total baru), bukan selisih:
  //   setGold(update_inventory.gold)  ->  dbChar.character_gold = nilai
  //   setXp(update_inventory.xp, ...) ->  dbChar.character_xp = nilai,
  //                                       lalu level dihitung ulang klien
  //                                       lewat Formula.getLvByXp()
  'CharacterService.updateCharacter': (args) => {
    const xpMult   = Math.max(1, Number(worldConfig.loadConfig().xpMultiplier) || 1);
    const xpGain   = Math.round((Number(args && args[3]) || 0) * xpMult);
    const goldGain = (Number(args && args[4]) || 0) * 2;

    // args[8] berisi id misi yang barusan diselesaikan, mis. "msn55".
    // Tanpa ini progres misi hanya hidup di memori klien: begitu relogin
    // server mengirim character_mission kosong dan rantai misi berjenjang
    // (mis. ujian Chuunin) mengulang dari tahap pertama.
    const missionId = args && args[8];
    if (missionId) {
      const m = chars.recordMission(missionId);
      if (m) {
        log('   misi selesai: msn' + m.no +
            '  success=' + m.entry.success +
            '  (total misi tercatat: ' + m.total + ')');
        if (m.naikRank) {
          const nama = { 0:'Student', 1:'Genin', 2:'Chunin', 3:'Chunin Talented',
                         4:'Jounin', 5:'Jounin Talented', 6:'Special Jounin',
                         7:'Special Jounin Talented', 8:'Tutor', 9:'Tutor Senior' };
          log('   *** NAIK RANK: ' + (nama[m.rankLama] || m.rankLama) +
              ' -> ' + (nama[m.rank] || m.rank) + ' ***');
        }
      }
      else   log('   !! id misi tidak dikenali: ' + missionId);
    }

    // Level pet ikut dikirim di sini. Character.updateDB @624-730 menyusun 20
    // argumen, dan dua di antaranya milik pet:
    //     args[6] = id pet      args[7] = level pet
    // (args[8] = id misi, dipakai di atas)
    //
    // Klien TIDAK menyimpan progres pet sendiri, jadi tanpa blok ini pet naik
    // level hanya di layar hasil battle lalu kembali ke level lama.
    //
    // XP wajib ikut disimpan: klien mengabaikan field `level` yang kita kirim
    // dan menghitung ulang dari `xp` lewat Formula.getPetLvByXp. Menyimpan
    // level saja membuat pet tetap terbaca level 1.
    const petId = args && args[6];
    const petLv = Number(args && args[7]);
    if (petId && petLv > 0) {
      const lama = (chars.listPets() || []).find(x => String(x.id) === String(petId));
      if (lama && petLv > (Number(lama.level) || 1)) {
        const xp = chars.xpPetUntukLevel(petLv);
        chars.addPet({ id: petId, level: petLv, xp });
        log('   pet ' + petId + ' naik level: ' + lama.level + ' -> ' + petLv +
            '  (xp disetel ke ' + xp + ')');
      }
    }

    const hasil = chars.addProgress(xpGain, goldGain);
    if (!hasil) {
      log('   !! updateCharacter tapi belum ada karakter tersimpan');
      return { status: 1, error: null, maintenance: 0, reward_items: [] };
    }

    const { c, lvLama, naik } = hasil;
    log('   +' + xpGain + ' xp, +' + goldGain + ' gold  ->  ' +
        'xp=' + c.xp + ' gold=' + c.gold + ' level=' + c.level +
        (naik > 0 ? '  NAIK LEVEL dari ' + lvLama : ''));

    return {
      status: 1,
      error: null,
      maintenance: 0,
      reward_items: [],
      update_inventory: {
        xp: c.xp,
        gold: c.gold,
        token: c.token || 0,
      },
    };
  },

  'ItemDAO.getBossReward': () => {
    // Klien hanya MENAMPILKAN isi reward; penyimpanannya tugas server.
    for (const h of barangHadiah()) {
      try { beriHadiah(h); } catch (e) { log('   !! hadiah ' + h + ': ' + e.message); }
    }
    return balasanHadiah();
  },

  // Dipanggil layar pembuatan/pemilihan karakter.
  // args: [sessionKey, TEST_VERSION]
  //
  // Karena Data.TEST_VERSION = false, klien mengambil SKILL_DATA, ITEM_DATA,
  // WEAPON_DATA, ENEMY_DATA, BLOODLINE, dan BODY_SET dari data_library_en.swf
  // (lewat dataLib.getSkill(), dst) — jadi server TIDAK perlu mengirimnya.
  // Yang tetap dibaca dari respons hanya field di bawah ini.
  // Genzu's Chronicles (genzu_chronicles.swf, kelas xmas2012_menu).
  //
  // show() @26-48 memanggil GenzusEvent.getStoryStatus, dan
  // getStatusResponse @25-37 menyalin dua field saja:
  //     EventStatus = res.story_status
  //     BossStatus  = res.reward_status
  //
  // onShow @378-439 memasang empat chapter:
  //     setupStage(stage1, 1, STORY_1) ... setupStage(stage4, 4, STORY_4)
  //
  // dan setupStage @2-47 menguncinya begini:
  //     if (EventStatus < indeksChapter) -> gotoAndStop('locked') + "coming soon"
  //     else                             -> gotoAndStop('enable') + tombol StoryBtn
  //
  // Jadi story_status = nomor chapter TERTINGGI yang terbuka. Nilai 3 membuka
  // chapter 1, 2, dan 3; chapter 4 tetap terkunci. Ubah ke 4 kalau mau semua.
  'SkillPackageLimit.getPackageStatus': () => ({
    status: 1, error: null,
    result: {
      package_type: PAKET_MERCHANT.tipe,
      package_data: PAKET_MERCHANT.daftar.map(p => ({ id: p.id, cost: p.cost })),
      time_limit: PAKET_MERCHANT.batas_waktu,
    },
  }),

  // args: [sessionKey, id paket]
  'SkillPackageLimit.buySkillLimit': (args) => {
    const id = args && args[1];
    const p = PAKET_MERCHANT.daftar.find(x => String(x.id) === String(id));
    if (!p) {
      log('   paket merchant tidak dikenal: ' + id);
      return { status: 1, error: null, cost: 0 };
    }
    for (const h of (p.isi || [])) {
      try { beriHadiah(h); } catch (e) { log('   !! ' + h + ': ' + e.message); }
    }
    // Pemilik Emblem membayar potongan pertama, pengguna biasa yang kedua.
    const harga = String(p.cost).split('_');
    const bayar = Number(EMBLEM ? harga[0] : harga[1]) || 0;
    log('   paket merchant ' + id + ' dibeli (' + bayar + ' token): ' +
        (p.isi || []).join(', '));
    return { status: 1, error: null, cost: bayar };
  },

  // Nama servis alternatif yang juga ada di panel yang sama.
  'SkillPackageLimit.buyLimitPackage': (args) =>
    handlers['SkillPackageLimit.buySkillLimit'](args),

  'GenzusEvent.getStoryStatus': () => {
    const ev = worldConfig.loadConfig().events || {};
    return {
      status: 1, error: null,
      story_status: ev.genzuStoryStatus != null ? Number(ev.genzuStoryStatus) : 4,
      reward_status: 0,
    };
  },

  // Special Event Boss Panels (Father's Day 2015 / Children's Day 2018 / Mother's Day 2016)
  'FathersDay2015.getBattleStatus': () => ({
    status: 1, error: null,
    result: { is_free: 1, daily_battle_data: 99, count: 99, remain: 99, limit: 99, claim_status: 0 },
    battle_status: 1, claim_status: 0, package_status: 0,
  }),
  'FathersDay2015.buyShrineKey': (args) => {
    const qty = Math.max(1, Number(args && args[1]) || 1);
    try { chars.addItem('item877', qty, 0, 0); } catch { /* ignore */ }
    log('   [FatherDay] beli Shrine Key (item877) x' + qty);
    return { status: 1, error: null, result: 1, update_inventory: {} };
  },
  'FathersDay2015.buyMotherMaterial': (args) => {
    const qty = Math.max(1, Number(args && args[1]) || 1);
    try { chars.addItem('item878', qty, 0, 0); } catch { /* ignore */ }
    return { status: 1, error: null, result: 1, update_inventory: {} };
  },
  'FathersDay2015.claimSecretReward': () => {
    try { beriHadiah('wpn_1596'); beriHadiah('pet_65'); } catch { /* ignore */ }
    log('   [FatherDay] klaim Ultimate/Secret Reward!');
    return { status: 1, error: null, result: 1, reward: ['wpn_1596', 'pet_65'], update_inventory: {} };
  },
  'FathersDay2015.claimPackage': () => {
    try { beriHadiah('skill_966'); beriHadiah('back_688'); } catch { /* ignore */ }
    log('   [FatherDay] klaim Event Package!');
    return { status: 1, error: null, result: 1, update_inventory: {} };
  },
  'FathersDay2015.startBattle': () => ({ status: 1, error: null, result: 1 }),
  'FathersDay2015.finishBattle': () => balasanHadiah(),
  'FathersDay2015.finishHunting': () => balasanHadiah(),

  'ChildrensDay2018.getSpecialBattleStatus': () => ({
    status: 1, error: null,
    result: { daily_battle_data: 99, battle_count: 99, remain_time: 99, free_times: 99 },
    battle_count: 99, remain_time: 99, boss_status: 1, reward_status: 0, free_times: 99,
  }),
  'ChildrensDay2018.startSpecialBattle': () => ({ status: 1, error: null, result: 1 }),
  'ChildrensDay2018.finishSpecialBattle': () => balasanHadiah(),

  'MothersDay2016.getSpecialBattleStatus': () => ({
    status: 1, error: null,
    result: { daily_battle_data: 99, battle_count: 99, remain_time: 99, free_times: 99 },
    battle_count: 99, remain_time: 99, boss_status: 1, reward_status: 0, free_times: 99,
  }),
  'MothersDay2016.startSpecialBattle': () => ({ status: 1, error: null, result: 1 }),
  'MothersDay2016.finishSpecialBattle': () => balasanHadiah(),
  'MothersDay2016.startBattle': () => ({ status: 1, error: null, result: 1 }),
  'MothersDay2016.finishBattle': () => balasanHadiah(),
  'MothersDay2016.finishHunting': () => balasanHadiah(),

  'FathersDay2016.getSpecialBattleStatus': () => ({
    status: 1, error: null,
    result: { daily_battle_data: 99, battle_count: 99, remain_time: 99, free_times: 99 },
    battle_count: 99, remain_time: 99, boss_status: 1, reward_status: 0, free_times: 99,
  }),
  'FathersDay2016.startSpecialBattle': () => ({ status: 1, error: null, result: 1 }),
  'FathersDay2016.finishSpecialBattle': () => balasanHadiah(),

  // Wishing Tree (6th Anniversary) — Reset otomatis setiap 1 JAM (WIB) + hadiah keren!
  'WishingTree.claimWishingTreeReward': () => {
    const res = timeManager.claimWishingTreeHourly();
    if (!res.ok) {
      log('   wishing tree cooldown: ' + res.message);
      return {
        status: 1, error: null,
        result: 0,
        reward: [],
        reward_get: [],
        rewards: [],
        message: res.message,
        remain_time: res.remainSec,
      };
    }
    try { beriHadiah(res.pick); } catch { /* ignore */ }
    log('   wishing tree reward (1h WIB): ' + res.pick);
    return {
      status: 1, error: null,
      result: 1,
      reward: [res.pick],
      reward_get: [res.pick],
      rewards: [res.pick],
      remain_time: res.remainSec,
    };
  },

  'InviteToken.getTokenClaimStatus': () => ({
    status: 1, error: null, result: 1, claim_status: 0,
  }),

  // =========================================================================
  // Project Zenshin: Thanksgiving 2026 Event (Thanksgiving_2026.swf)
  // =========================================================================
  'ThanksgivingEvent.getEventStatus': () => ({
    status: 1, error: null, active: true, left: 31536000,
    end: '2027-12-31 23:59:59', message: 'Thanksgiving 2026 Event Active!',
  }),

  'ThanksgivingHarvest.getStatus': () => ({
    status: 1, error: null, active: true, plays_left: 99, max_plays: 99,
    best: 300, target: 150, excellent: 300, message: '',
  }),
  'ThanksgivingHarvest.start': () => ({
    status: 1, error: null, plays_left: 99,
    round_id: 'tg_' + Date.now(), seed: Math.floor(Math.random() * 999999) + 1,
  }),

  // =========================================================================
  // NS CC Official Christmas 2014/2015 & Thanksgiving 2015/2017 Event Panels
  // =========================================================================
  'ChristmasEvent2014.markTutorialRead': () => ({ status: 1, error: null, result: 1 }),
  'ChristmasEvent2014.claimPackage': () => {
    try { beriHadiah('wpn_9001'); beriHadiah('back_9001'); } catch { /* ignore */ }
    log('   [Christmas2014] klaim paket Christmas!');
    return { status: 1, error: null, result: 1, reward: ['wpn_9001', 'back_9001'], update_inventory: {} };
  },
  'ChristmasEvent2014.getBattleStatus': () => ({
    status: 1, error: null, z9f: '',
    result: { remain_heart: 99, key_number: 99, heart_refill_remain: 0, area: [1, 2, 3, 4, 5] },
  }),
  'ChristmasEvent2014.buyKey': () => ({ status: 1, error: null, result: 1, key_number: 99, update_inventory: {} }),
  'ChristmasEvent2014.buyBattleHeart': () => ({ status: 1, error: null, result: 1, remain_heart: 99, update_inventory: {} }),
  'ChristmasEvent2014.startBattle': () => ({ status: 1, error: null, z9f: '', result: 1, battle_code: 'xmas14_' + Date.now() }),
  'ChristmasEvent2014.finishBattle': () => balasanHadiah(),

  'ChristmasEvent2015.getMiniGameStatus': () => ({
    status: 1, error: null, z9f: '',
    result: { remain_heart: 99, heart_refill_remain: 0 },
  }),
  'ChristmasEvent2015.buyMiniGameEnergy': () => ({ status: 1, error: null, result: 1, remain_heart: 99 }),
  'ChristmasEvent2015.buyMiniGameLife': () => ({ status: 1, error: null, result: 1, life: 99 }),
  'ChristmasEvent2015.startMiniGame': () => ({ status: 1, error: null, z9f: '', result: 1, game_id: 'xmas15_' + Date.now(), remain_heart: 99 }),
  'ChristmasEvent2015.finishMiniGame': () => balasanHadiah(),

  'SpecialReward.claimChristmasPackage': () => {
    try { beriHadiah('wpn_9002'); beriHadiah('set_9001'); } catch { /* ignore */ }
    log('   [ChristmasClaim] klaim Special Christmas Package!');
    return { status: 1, error: null, result: 1, reward: ['wpn_9002', 'set_9001'], update_inventory: {} };
  },
  'Anni4th.claimStickerGift': () => balasanHadiah(),

  'Thanksgiving2015.getMiniGameStatus': () => ({
    status: 1, error: null, z9f: '',
    result: { remain_heart: 99, heart_refill_remain: 0 },
  }),
  'Thanksgiving2015.buyMiniGameEnergy': () => ({ status: 1, error: null, result: 1, remain_heart: 99 }),
  'Thanksgiving2015.buyMiniGameLife': () => ({ status: 1, error: null, result: 1, life: 99 }),
  'Thanksgiving2015.startMiniGame': () => ({ status: 1, error: null, z9f: '', result: 1, game_id: 'tg15_' + Date.now(), remain_heart: 99 }),
  'Thanksgiving2015.finishMiniGame': () => balasanHadiah(),
  'Thanksgiving2015.getBattleStatus': () => ({
    status: 1, error: null, z9f: '', tutorial: false,
    result: { remain_heart: 99, heart_refill_remain: 0 },
  }),
  'Thanksgiving2015.buyBattleHeart': () => ({ status: 1, error: null, result: 1, remain_heart: 99, update_inventory: {} }),
  'Thanksgiving2015.startBattle': () => ({ status: 1, error: null, z9f: '', result: 1, battle_code: 'tg15b_' + Date.now() }),
  'Thanksgiving2015.finishBattle': () => balasanHadiah(),

  'Thanksgiving2017.buyPackage': () => {
    try { beriHadiah('skill_966'); beriHadiah('wpn_9003'); } catch { /* ignore */ }
    log('   [Thanksgiving2017] klaim Skill Package!');
    return { status: 1, error: null, result: 1, reward: ['skill_966', 'wpn_9003'], update_inventory: {} };
  },
  'Thanksgiving2017.upgradeSkill1': () => ({ status: 1, error: null, result: 1, update_inventory: {} }),

  // Gashapon (Thanksgiving 2017 Gacha & Event Gacha)
  'Gashapon.getWorldHistory': () => ({
    status: 1, error: null,
    result: { history: [], gp_history: [], gp_winner: 0 },
  }),
  'Gashapon.returnGashaponPool': () => ({
    status: 1, error: null,
    reward_item_list: [
      ['wpn_9001', 'wpn_9005', 'wpn_9010', 'back_9001', 'back_9003', 'set_9001'],
      ['wpn_1596', 'back_688', 'skill_966', 'skill_987', 'pet_65', 'pet_68'],
      ['gold_250000', 'xp_100000', 'token_500', 'item_600', 'item_604', 'item_605'],
    ],
    new_item: ['wpn_9001', 'back_9001', 'set_9001'],
    special_item: ['wpn_9001', 'wpn_1596', 'skill_966'],
    rates: {},
  }),
  'Gashapon.playGashapon': () => {
    const pool = ['wpn_9001', 'wpn_9005', 'wpn_9010', 'back_9001', 'back_9003', 'set_9001', 'wpn_1596', 'back_688', 'skill_966', 'pet_65', 'gold_250000', 'token_500'];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    try { beriHadiah(pick); } catch { /* ignore */ }
    log('   [Gashapon] Spin reward -> ' + pick);
    return { status: 1, error: null, result: [pick], reward: [pick], rewards: [pick], update_inventory: {} };
  },
  'ThanksgivingHarvest.finish': (args) => {
    const score = Number(args && args[2]) || 300;
    const coin = score >= 150 ? 1 : 0;
    if (coin > 0) {
      try { beriHadiah('item_1092'); } catch { /* ignore */ }
    }
    return {
      status: 1, error: null, plays_left: 99, score, best: Math.max(score, 300),
      coin, reward: coin ? 'item1092' : '', flagged: false,
    };
  },

  'ThanksgivingEvent.getBattleStatus': () => ({
    status: 1, error: null,
    result: { remain_heart: 10, heart_max: 10, heart_refill_remain: 0, refill_price: 10 },
    remain_heart: 10, heart_max: 10, heart_refill_remain: 0, refill_price: 10,
    done_today: false,
    bosses: [
      {
        id: 'enemy562', name: 'Turkey Tengu', level: 80, gold: 500000, xp: 1500000,
        drops: ['item1087', 'item1088', 'item1089', 'item1092'],
        reward: ['item1087', 'item1088', 'item1089', 'item1092'],
      },
    ],
    special: {
      id: 'enemy477', name: 'Roasted Turkey Monster', level: 80,
      done_today: false, emblem_only: false, gold: 1000000, xp: 3000000,
      jackpot: 'wpn1813', reward: ['item1092', 'wpn1813'],
    },
  }),
  'ThanksgivingEvent.startBattle': (args) => ({
    status: 1, error: 0,
    id: (args && args[1]) || 'enemy562',
    boss: (args && args[1]) || 'enemy562',
    remain_heart: 10,
  }),
  'ThanksgivingEvent.buyBattleHeart': () => {
    const c = karakterAktif();
    return {
      status: 1, error: 0,
      result: { remain_heart: 10 }, remain_heart: 10,
      token: c ? c.token : 999999,
    };
  },

  'ThanksgivingEvent.getSkillPackage': () => {
    const c = karakterAktif();
    const sks = (c && Array.isArray(c.skills)) ? c.skills : [];
    const has722 = sks.includes('skill722');
    const has723 = sks.includes('skill723');
    return {
      status: 1, error: null, emblem: true,
      skills: [
        { id: 'skill722', price_free: 500, price_emblem: 250, owned: has722, can: !has722 },
        { id: 'skill723', price_free: 800, price_emblem: 400, owned: has723, can: !has723 },
      ],
    };
  },
  'ThanksgivingEvent.buySkill': (args) => {
    const c = karakterAktif();
    const reqId = String((args && args[1]) || 'skill722').replace(/^skill_?/, 'skill');
    if (c && Array.isArray(c.skills) && !c.skills.includes(reqId)) {
      c.skills.push(reqId);
      chars.save();
    }
    return {
      status: 1, error: 0, update_inventory: true,
      token: c ? c.token : 999999,
    };
  },

  'ThanksgivingGacha.getStatus': () => {
    if (!global._tgGacha) {
      global._tgGacha = {
        draws: 0,
        bonus: [
          { need: 5, reward: 'back1058', claimed: false },
          { need: 10, reward: 'set2970', claimed: false },
          { need: 20, reward: 'wpn1813', claimed: false },
        ],
        history: [],
      };
    }
    return {
      status: 1, error: null,
      price: 20, price6: 100,
      draws: global._tgGacha.draws,
      coins: 99, coin_today: 0,
      bonus: global._tgGacha.bonus,
      prizes: [
        { reward: 'wpn1813', tier: 0 },
        { reward: 'wpn1812', tier: 0 },
        { reward: 'set2970', tier: 0 },
        { reward: 'back1058', tier: 1 },
        { reward: 'back1057', tier: 1 },
        { reward: 'set2969', tier: 1 },
        { reward: 'wpn1811', tier: 1 },
        { reward: 'skill845', tier: 1 },
        { reward: 'item1087', tier: 2 },
        { reward: 'item1088', tier: 2 },
        { reward: 'item1089', tier: 2 },
        { reward: 'gold_100000', tier: 2 },
      ],
    };
  },
  'ThanksgivingGacha.draw': (args) => {
    if (!global._tgGacha) {
      global._tgGacha = {
        draws: 0,
        bonus: [
          { need: 5, reward: 'back1058', claimed: false },
          { need: 10, reward: 'set2970', claimed: false },
          { need: 20, reward: 'wpn1813', claimed: false },
        ],
        history: [],
      };
    }
    const c = karakterAktif();
    const times = Number(args && args[1]) === 6 ? 6 : 1;
    const pool = [
      { reward: 'wpn1813', tier: 0 },
      { reward: 'wpn1812', tier: 0 },
      { reward: 'set2970', tier: 0 },
      { reward: 'back1058', tier: 1 },
      { reward: 'back1057', tier: 1 },
      { reward: 'set2969', tier: 1 },
      { reward: 'wpn1811', tier: 1 },
      { reward: 'gold_100000', tier: 2 },
    ];
    const rewards = [];
    const tiers = [];
    for (let i = 0; i < times; i++) {
      const p = pool[Math.floor(Math.random() * pool.length)];
      rewards.push(p.reward);
      tiers.push(p.tier);
      try { beriHadiah(p.reward); } catch { /* ignore */ }
      if (p.tier <= 1) {
        global._tgGacha.history.unshift({
          name: c ? c.name : 'Shinobi',
          char_level: c ? c.level : 100,
          tier: p.tier,
          reward: p.reward,
          reward_name: p.reward,
          date: 'Today',
        });
        if (global._tgGacha.history.length > 20) global._tgGacha.history.pop();
      }
    }
    global._tgGacha.draws += times;
    return {
      status: 1, error: 0,
      reward: rewards, tiers, mail: false,
      draws: global._tgGacha.draws,
      bonus: global._tgGacha.bonus,
      coins: 99, update_inventory: true,
      token: c ? c.token : 999999,
    };
  },
  'ThanksgivingGacha.claimBonus': (args) => {
    const c = karakterAktif();
    const idx = Number(args && args[1]) || 0;
    const g = global._tgGacha || { draws: 20, bonus: [{ need: 5, reward: 'back1058', claimed: false }] };
    const b = g.bonus[idx] || g.bonus[0];
    if (b) {
      b.claimed = true;
      try { beriHadiah(b.reward); } catch { /* ignore */ }
    }
    return {
      status: 1, error: 0,
      draws: g.draws, bonus: g.bonus,
      reward: b ? b.reward : 'wpn1813', mail: false,
      update_inventory: true, token: c ? c.token : 999999,
    };
  },
  'ThanksgivingGacha.getWorldHistory': () => ({
    status: 1, error: null,
    history: (global._tgGacha && global._tgGacha.history.length) ? global._tgGacha.history : [
      { name: 'Admin', char_level: 100, tier: 0, reward: 'wpn1813', reward_name: 'Zenshin Weapon 1813', date: 'Today' },
    ],
  }),

  'ThanksgivingEvent.getExchangeStatus': () => ({
    status: 1, error: null,
    materials: { item1087: 99, item1088: 99, item1089: 99, item1090: 99, item1092: 99 },
    exchange_list: [
      { reward: 'wpn1813', set: [{ id: 'item1087', qty: 5 }, { id: 'item1088', qty: 5 }] },
      { reward: 'back1058', set: [{ id: 'item1089', qty: 5 }] },
      { reward: 'set2970', set: [{ id: 'item1090', qty: 5 }] },
      { reward: 'skill845', set: [{ id: 'item1087', qty: 10 }] },
    ],
  }),

  'ThanksgivingEvent.getPuzzleStatus': () => ({
    status: 1, error: null,
    hearts: 5, heart_max: 5, heart_refill_remain: 0, refill_price: 10,
    puzzles: 99, extra_sec: 15, extra_price: 10, extra_max: 3,
    stages: [
      { rows: 3, cols: 3, time: 90 },
      { rows: 3, cols: 4, time: 120 },
      { rows: 4, cols: 4, time: 150 },
    ],
  }),
  'ThanksgivingEvent.startPuzzle': () => ({
    status: 1, error: 0, hearts: 5,
    stages: [
      { rows: 3, cols: 3, time: 90 },
      { rows: 3, cols: 4, time: 120 },
      { rows: 4, cols: 4, time: 150 },
    ],
  }),
  'ThanksgivingEvent.finishPuzzle': () => {
    try { beriHadiah('item_1090'); } catch { /* ignore */ }
    return { status: 1, error: 0, reward: 'item1090', puzzles: 99 };
  },
  'ThanksgivingEvent.refillPuzzle': () => {
    const c = karakterAktif();
    return { status: 1, error: 0, hearts: 5, token: c ? c.token : 999999 };
  },
  'ThanksgivingEvent.buyPuzzleTime': () => {
    const c = karakterAktif();
    return { status: 1, error: 0, extra_sec: 15, token: c ? c.token : 999999 };
  },
  'Anni4th.claimStickerGift': () => balasanHadiah(),
  'SpecialReward.claimValentinePackage': () => balasanHadiah(),

  // Soccer Fever 2018 (SoccerFever_2018.swf)
  'Football2018.getFootballData': () => ({
    status: 1, error: null,
    price: 50,
    available_country: ['1','2','3','4','5','6','7','8','9','10','11','12','13','14','15','16','17','18','19','20','21','22','23','24','25','26','27','28','29','30','31','32'],
    selected_combination: global._soccerCards || [],
    winner_1: '0',
    winner_2: '0',
    event_end: 0,
    hash: '',
  }),
  'Football2018.buyFootballCard': (args) => {
    if (!global._soccerCards) global._soccerCards = [];
    const combo = (args && args[1]) || ['1', '2'];
    global._soccerCards.push({
      id: String(global._soccerCards.length + 1),
      combination: Array.isArray(combo) ? combo : [String(combo), '2'],
      claimed: 0,
      date: 'Today',
    });
    return { status: 1, error: null, result: 1, message: 'Soccer ticket berhasil dibeli!' };
  },
  'Football2018.getFootballCardHistory': () => ({
    status: 1, error: null,
    card_data: global._soccerCards || [],
  }),
  'Football2018.claimCard': () => balasanHadiah({ player_pet: [] }),

  // Dipanggil Popup_Gauntlet_menu. Balasan generik sudah tidak menimbulkan
  // error; didaftarkan supaya tidak lagi tercatat "handler BELUM ADA".
  // Six-Element Gauntlet (Popup_Gauntlet_menu.swf, kelas Gauntleluptade).
  //
  // confirmBuynew @84-129 memilih servis menurut btnNum:
  //     btnNum 1 -> GodSnap.buyPackage        (senjata gauntlet)
  //     btnNum 2 -> GodSnap.buySkillPackage   (kinjutsu)
  // keduanya mengirim [sessionKey, 1] dan memakai callback buyItemResponse.
  //
  // Kedua id barangnya terbaca langsung di buyItemResponse:
  //     @284 toolkit.hasItem('wpn1596')   -> senjata Six-Element Gauntlet
  //     @205 trainingSkill id 'skill902'  -> Kinjutsu: Unstoppable Rage
  //
  // buyItemResponse @100-346 membaca:
  //     res.stateInv   opsional (@13 iffalse -> dilewati kalau tidak ada)
  //     res.result     diuji Boolean(); harus bernilai benar supaya lanjut
  //     res.result.train.remaining_time
  //
  // PERHATIAN: `result` HARUS OBJEK, bukan true. @114-143 memang tampak
  // seperti hubung-singkat:
  //     Boolean(res.result) && Boolean(res.result.train)
  // tapi Boolean() itu PANGGILAN FUNGSI, jadi res.result.train tetap
  // dievaluasi lebih dulu. Kalau result bernilai true, Flash membaca
  // .train pada Boolean -- kelas TERTUTUP tanpa properti dinamis --
  // dan melempar
  //     #1069 Property train not found on Boolean
  // Panel lalu menggantung di layar loading karena hideAmfLoading()
  // tidak pernah tercapai. Objek kosong {} lolos: truthy, dan .train-nya
  // undefined sehingga blok timer dilewati.
  //
  // PENTING: klien TIDAK menyimpan pembelian ini sendiri. Sesudah
  // "Purchase Successful~" ia cuma memanggil loadPanelContent() lalu
  // memeriksa hasItem('wpn1596') dari inventaris yang dimuat saat login.
  // Jadi kalau server tidak menambahkan barangnya, pembelian terlihat
  // berhasil tapi hilang begitu muat ulang -- persis gejalanya.
  // Tiga servis upgrade di panel yang sama. Argumennya (confirmU @28-35,
  // confirmUnlockPower @28, confirmLearnSlotSkill @28-35):
  //     GodSnap.upgradeWeapon   [sessionKey, btnNum - 10]   -> slot 1..6
  //     GodSnap.unlockPower     [sessionKey, 1]
  //     GodSnap.learnSlotSkill  [sessionKey, btnNum - 20]   -> slot 1..6
  //
  // Ketiga callback-nya (upgradeWeaponUResponse, unlockPowerResponse,
  // learnSlotSkillResponse) berpola sama seperti buyItemResponse:
  // validateAmfResponse, lalu Boolean(res.result) harus TRUE.
  // res.result HARUS OBJEK, bukan true -- lihat catatan di buyPackage:
  // res.result.train dievaluasi walau Boolean(res.result) sudah false-kan
  // hubung-singkatnya, dan .train pada Boolean melempar #1069.
  // upgradeWeaponUResponse juga membaca res.stateInv, tapi @26-43
  // menjaganya terhadap undefined DAN null, jadi boleh tidak dikirim.
  //
  // Penyimpanannya lewat chars.setGauntlet -> characters.json, dan dikirim
  // balik saat login sebagai rawCharacter.stateInv "wpn_1596" (lihat
  // stateGauntlet() di chardata.js). Tanpa itu upgrade hilang tiap login.
  'GodSnap.upgradeWeapon': (args) => {
    const slot = Number(args && args[1]);
    if (!(slot >= 1 && slot <= 6)) {
      log('   upgradeWeapon: slot tidak sah (' + slot + ')');
      return { status: 1, error: null, result: false };
    }
    // Nilai 2, bukan 1. setPanelContent @1946-1956 menguji
    //     stateObj<N> == 2
    // untuk menandai slot yang SUDAH ter-implant (tombolnya lalu dimatikan).
    // Nilai 1 akan tampak seperti belum ter-implant.
    const g = chars.setGauntlet('slot', slot - 1, 2);
    log('   gauntlet slot ' + slot + ' di-implant -> ' +
        (g ? g.slot.join(',') : 'gagal'));
    return { status: 1, error: null, result: {},
             stateInv: { 'wpn_1596': (g ? g.slot : [0,0,0,0,0,0]).join(',') } };
  },

  'GodSnap.unlockPower': () => {
    const g = chars.setGauntlet('power', 0, 1);
    log('   gauntlet power dibuka' + (g ? '' : ' (gagal)'));
    return { status: 1, error: null, result: {} };
  },

  'GodSnap.learnSlotSkill': (args) => {
    const slot = Number(args && args[1]);
    if (!(slot >= 1 && slot <= 6)) {
      log('   learnSlotSkill: slot tidak sah (' + slot + ')');
      return { status: 1, error: null, result: false };
    }
    const g = chars.setGauntlet('slotSkill', slot - 1, 1);
    log('   gauntlet slot skill ' + slot + ' dipelajari -> ' +
        (g ? g.slotSkill.join(',') : 'gagal'));
    return { status: 1, error: null, result: {} };
  },

  'GodSnap.buyPackage': () => {
    const c = chars.characterById(chars.getActiveId()) || chars.firstCharacter();
    if (!c) return { status: 1, error: null, result: false };
    if (!(Array.isArray(c.weapons) && c.weapons.includes('1596'))) {
      chars.addItem('wpn1596', 1);
      log('   gauntlet dibeli: wpn1596');
    } else {
      log('   gauntlet sudah dimiliki, tidak ditambah lagi');
    }
    return { status: 1, error: null, result: {} };
  },

  'GodSnap.buySkillPackage': () => {
    const c = chars.characterById(chars.getActiveId()) || chars.firstCharacter();
    if (!c) return { status: 1, error: null, result: false };
    if (!(Array.isArray(c.skills) && c.skills.map(String).includes('902'))) {
      chars.addSkill('902');
      log('   kinjutsu dibeli: skill902 (Unstoppable Rage)');
    } else {
      log('   kinjutsu sudah dimiliki, tidak ditambah lagi');
    }
    return { status: 1, error: null, result: {} };
  },

  'SystemData.get': () => ({
    status: 1, error: null, result: systemDataFields(),
  }),

  // Dipanggil setelah data_library termuat.
  // args: [BUILD_NO, cls, hash, sessionKey]  — hash = SHA1(cls + SALT + sessionKey)
  // status 1 -> klien memanggil gotoSelchar() (layar pilih karakter)
  'SystemService.checkAmf': (args) => {
    if (args && args[1] != null && args[2] != null) {
      const expect = sha1(String(args[1]) + SALT + String(args[3]));
      log('   cek hash cls: klien=' + args[2] + ' hitung=' + expect +
          (expect === args[2] ? '  COCOK' : '  BEDA (diabaikan)'));
    }
    return { status: 1, error: null };
  },

  'SystemService.login': () => ({ status: 1, error: null }),
};

function dispatch(target, args) {
  const h = handlers[target];
  // Multi-Window Per-Session Routing:
  // Klien mengirim sessionKey di args[0] pada hampir seluruh panggilan AMF.
  // Ikat ACCOUNT.sessionKey & karakter aktif ke sesi jendela pemanggil agar
  // beberapa jendela Flash Player bisa bermain beda karakter secara LIVE.
  const reqSk = (Array.isArray(args) && typeof args[0] === 'string' && args[0].startsWith('localdev'))
    ? args[0]
    : null;
  const prevSk = ACCOUNT.sessionKey;
  const prevAccId = ACCOUNT.id;
  const prevActiveId = chars.getActiveId();
  if (reqSk) {
    ACCOUNT.sessionKey = reqSk;
    const boundAccId = sessionAccountMap.get(reqSk);
    if (boundAccId) ACCOUNT.id = boundAccId;
    const boundCharId = sessionCharMap.get(reqSk);
    if (boundCharId) {
      chars.setActiveCharacter(boundCharId);
    }
  }
  try {
    if (h) {
      log('   -> handler ADA' + (reqSk ? ' [' + reqSk + ' char=' + (sessionCharMap.get(reqSk) || '-') + ']' : ''));
      try {
        return h(args);
      } catch (e) {
        // Tanpa ini, exception di dalam handler membuat server DIAM: klien
        // menunggu balasan yang tidak pernah datang dan layar membeku tanpa
        // satu pun pesan error — gejala yang paling mahal untuk dilacak.
        log('   !! HANDLER ERROR: ' + (e && e.stack ? e.stack : String(e)));
        return { status: 1, error: null, result: [], data: {} };
      }
    }
    // Paket klaim: semua servis SpecialReward.claim<Nama>Package dibalas
    // lewat klaimPaket(), termasuk yang belum ada di PAKET_KLAIM -- balasan
    // generik tanpa `message` membuat klien melempar #2007.
    if (/^SpecialReward\.claim\w*Package$/.test(target)) {
      log('   -> paket klaim');
      return klaimPaket(target);
    }
    log('   -> handler BELUM ADA, balas status=1 kosong');
    return { status: 1, error: null, result: [], data: {} };
  } finally {
    ACCOUNT.sessionKey = prevSk;
    ACCOUNT.id = prevAccId;
    if (prevActiveId && target !== 'CharacterDAO.getCharacterById') {
      chars.setActiveCharacter(prevActiveId);
    }
  }
}

// ---------------------------------------------------------------
const missing = new Set();

// Folder aset. Server ada di C:\ninjasaga\server, web di C:\ninjasaga\web
const WEB_ROOT = path.resolve(__dirname, '..', 'web');

const MIME = {
  '.swf': 'application/x-shockwave-flash',
  '.xml': 'text/xml',
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

// File inti — kalau ini sampai hilang, JANGAN dibuatkan stub.
// Stub kosong untuk file inti = layar putih tanpa pesan error apa pun.
const INTI = new Set([
  'ninja_saga', 'code_library', 'client_library', 'network_library',
  'library', 'menu', 'popup', 'en', 'data_library_en', 'facebook_connector',
  'action_base',
]);

/* Jangan biarkan peramban menyimpan salinan berkas.
 *
 * ninja_saga.swf dimuat halaman lewat URL yang querynya selalu sama
 * (?fb_uid=...), tidak seperti SWF lain yang diberi "?_t=<waktu>" oleh
 * Preloader. Tanpa header ini peramban terus memakai salinan lama, sehingga
 * SWF hasil patch "tidak berefek" walaupun berkas di disk sudah benar.
 */
const TANPA_CACHE = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
};

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const safe = path.normalize(urlPath).replace(/^([/\\])+/, '');
  let full = path.join(WEB_ROOT, safe);

  // jangan biarkan keluar dari WEB_ROOT
  if (!full.startsWith(WEB_ROOT)) { res.writeHead(403); return res.end(); }

  // Dynamic Village Map Switcher: redirect map_1.swf to active villageMap from world-config.json
  const safeNorm = safe.replace(/\\/g, '/').toLowerCase();
  if (safeNorm === 'cdn/swf/latest/swf/maps/map_1.swf') {
    const vm = worldConfig.loadConfig().villageMap;
    if (vm && vm !== 'map_1.swf') {
      const alt = path.join(WEB_ROOT, 'cdn', 'swf', 'latest', 'swf', 'maps', path.basename(vm));
      if (fs.existsSync(alt) && fs.statSync(alt).isFile()) full = alt;
    }
  }

  // Dynamic Event Panel Launcher: sambungkan tombol sidebar event ke 11 Panel Christmas & Thanksgiving NS CC!
  if (safeNorm.startsWith('cdn/swf/latest/swf/panels/')) {
    const reqPanel = path.basename(safeNorm);
    const STATIC_EVENT_MAP = {
      'popup_events_panel_2017.swf': 'Panel_Christmas_2014_Menu.swf',
      'popup_thanksgivingchef_2016_menu.swf': 'Popup_Thanksgiving_2015_Menu.swf',
      'panel_2016_minigamecover_1.swf': 'Panel_christmas_2015_MinigameCover.swf',
      'popup_easter_2018_menu.swf': 'Panel_2017_thanksgiving_Gacha.swf',
      'popup_easter_2020_menu.swf': 'Panel_Christmas_2014_Battle.swf',
    };
    let targetPanel = STATIC_EVENT_MAP[reqPanel] || null;
    if (targetPanel) {
      const altPanel = path.join(WEB_ROOT, 'cdn', 'swf', 'latest', 'swf', 'panels', targetPanel);
      if (fs.existsSync(altPanel) && fs.statSync(altPanel).isFile()) {
        full = altPanel;
      }
    }
  }

  if (fs.existsSync(full) && fs.statSync(full).isFile()) {
    const data = fs.readFileSync(full);
    res.writeHead(200, Object.assign({
      'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
      'Content-Length': data.length,
    }, TANPA_CACHE));
    return res.end(data);
  }

  // Tidak ada di disk. Kalau .swf, buatkan pengganti kosong.
  if (full.toLowerCase().endsWith('.swf')) {
    const name = path.basename(full, path.extname(full));

    if (INTI.has(name)) {
      log('\n!! FILE INTI TIDAK DITEMUKAN: ' + name + '.swf');
      log('   dicari di: ' + full);
      log('   Ini TIDAK dibuatkan stub, karena stub kosong akan');
      log('   menghasilkan layar putih tanpa penjelasan.');
      log('   Periksa letak file ini.\n');
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('file inti hilang: ' + name + '.swf\n');
    }

    if (!missing.has(name)) {
      missing.add(name);
      fs.writeFileSync(path.join(__dirname, 'aset-hilang.txt'),
                       [...missing].sort().join('\n'));
    }

    // Coba KLONING aset lain dari folder yang sama.
    //
    // SWF stub kosong tidak bisa dipakai: klien memanggil
    // applicationDomain.getDefinition(nama), yang mensyaratkan kelasnya
    // ada di bytecode ABC. Stub cuma punya entri SymbolClass, sehingga
    // Flash melempar "Variable X is not defined" saat memuatnya.
    //
    // Donor asli punya ABC lengkap, jadi cukup diganti namanya.
    // Hasilnya terlihat seperti donor, tapi tidak error.
    const swf = cloneOrStub(path.dirname(full), name);
    res.writeHead(200, Object.assign({
      'Content-Type': 'application/x-shockwave-flash',
      'Content-Length': swf.length,
    }, TANPA_CACHE));
    return res.end(swf);
  }

  log('   [404] ' + urlPath);
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('tidak ditemukan: ' + urlPath + '\n');
}


// Cache donor per folder supaya tidak memindai ulang tiap permintaan.
const donorCache = new Map();

function isSwf(p) {
  try {
    const fd = fs.openSync(p, 'r');
    const b = Buffer.alloc(3);
    fs.readSync(fd, b, 0, 3, 0);
    fs.closeSync(fd);
    const s = b.toString();
    return s === 'FWS' || s === 'CWS' || s === 'ZWS';
  } catch { return false; }
}

/* Mencari donor yang benar-benar bisa dikloning.
 * Kandidat diurutkan dari yang terkecil, lalu dicoba satu per satu —
 * tidak semua SWF punya SymbolClass + DoABC yang dibutuhkan.
 */
// Batas pemindaian donor. Folder swf/items/ berisi ribuan file (rambut,
// senjata, body set, ikon), dan versi lama fungsi ini menyentuh SEMUANYA:
//
//     .filter(isSwf)                                    // buka & baca tiap file
//     .sort((a,b) => fs.statSync(a).size - fs.statSync(b).size)
//
// `sort` memanggil statSync DUA KALI per perbandingan, jadi jumlah panggilan
// sinkron tumbuh seperti n log n. Semuanya di thread tunggal Node, sehingga
// event loop terkunci dan permintaan HTTP yang sedang berjalan tidak pernah
// dijawab — klien melihat "http=-1 STALL=no-open" dan menunggu selamanya.
//
// Sekarang: nama file dulu (murah), stat SEKALI per kandidat, baru buka
// beberapa yang terkecil.
const MAKS_PINDAI = 200;   // nama file yang dipertimbangkan per folder
const MAKS_COBA   = 8;     // file yang benar-benar dibuka sebagai calon donor

function findDonor(dir) {
  if (donorCache.has(dir)) return donorCache.get(dir);

  const t0 = Date.now();
  const cari = [dir, path.join(WEB_ROOT, 'cdn', 'swf', 'latest', 'swf', 'items')];
  let hasil = null;

  for (const d of cari) {
    if (!fs.existsSync(d)) continue;

    const nama = fs.readdirSync(d)
      .filter(x => x.toLowerCase().endsWith('.swf'))
      .slice(0, MAKS_PINDAI);

    // satu statSync per kandidat, ukurannya disimpan — bukan dihitung ulang
    // di dalam pembanding sort.
    const terukur = [];
    for (const x of nama) {
      const p = path.join(d, x);
      try { terukur.push({ p, size: fs.statSync(p).size }); } catch { /* lewati */ }
    }
    terukur.sort((a, b) => a.size - b.size);

    for (const { p } of terukur.slice(0, MAKS_COBA)) {
      try {
        if (!isSwf(p)) continue;
        cloneFrom(fs.readFileSync(p), 'uji_donor_x', path.basename(p, '.swf'));
        hasil = p;
        break;
      } catch { /* donor ini tidak cocok, coba berikutnya */ }
    }
    if (hasil) break;
  }

  const ms = Date.now() - t0;
  if (ms > 200) log('   [donor] pemindaian ' + dir + ' makan ' + ms + 'ms');

  donorCache.set(dir, hasil);
  return hasil;
}

function cloneOrStub(dir, name) {
  const donor = findDonor(dir);
  if (donor) {
    try {
      // nama berkas donor ikut dikirim supaya cloneFrom bisa memilih simbol
      // yang benar (kelas utama aset senama dengan berkasnya) dan menyamakan
      // pola huruf besar/kecilnya
      const swf = cloneFrom(fs.readFileSync(donor), name, path.basename(donor, '.swf'));
      log('   [klon] ' + name + '  <- ' + path.basename(donor));
      return swf;
    } catch (e) {
      log('   [klon gagal] ' + name + ' : ' + e.message);
    }
  }
  log('   [stub kosong] ' + name + '  (tidak ada donor cocok di ' + dir + ')');
  return buildStub(name);
}

/* Satu baris per permintaan berkas statis.
 *
 * Tanpa ini, log tidak bisa membedakan "peramban tidak pernah sampai ke
 * server" (Caddy mati, hosts hilang, sertifikat) dari "peramban sampai tapi
 * game berhenti sebelum login" -- keduanya sama-sama terlihat sebagai log
 * kosong sesudah banner. Baris pertama sebuah sesi mestinya
 *     [http] GET /ninja_saga.swf -> 200  2872142 B
 */
function catatHttp(req, res) {
  const url = String(req.url || '').split('?')[0];
  // Header yang dioper lewat writeHead(status, {...}) tidak bisa dibaca balik
  // dengan getHeader(), jadi ukurannya dihitung dari yang benar-benar dikirim.
  let terkirim = 0;
  const endAsli = res.end;
  res.end = function (chunk, ...sisa) {
    if (chunk && typeof chunk !== 'function') terkirim += Buffer.byteLength(chunk);
    return endAsli.call(this, chunk, ...sisa);
  };
  res.on('finish', () => {
    log('[http] ' + req.method + ' ' + url + ' -> ' + res.statusCode +
        '  ' + terkirim.toLocaleString('id-ID') + ' B');
  });
}

const server = http.createServer((req, res) => {
  if (handleAdminRequest(req, res, { WEB_ROOT, chars })) return;
  if (req.method !== 'POST') {
    // Dibungkus: satu URL aneh (mis. %-escape rusak yang membuat
    // decodeURIComponent melempar) dulu cukup untuk MEMATIKAN proses Node,
    // dan jejaknya hanya tampil di jendela konsol, tidak di amf-log.txt.
    try {
      catatHttp(req, res);
      return serveStatic(req, res);
    } catch (e) {
      log('!! ERROR BERKAS STATIS ' + req.url + '\n' + (e && e.stack ? e.stack : String(e)));
      try {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('error\n');
      } catch { /* koneksi sudah tertutup */ }
      return;
    }
  }
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
   // Seluruh pemrosesan dibungkus supaya server TIDAK PERNAH diam.
   // decodePacket sudah punya penjaga sendiri, tapi log(), encodePacket(),
   // dan penulisan respons belum. Kalau salah satunya melempar, koneksi
   // menggantung tanpa jawaban: klien menunggu sampai timeout dan layarnya
   // membeku tanpa satu pun pesan error. Itu mode kegagalan yang paling
   // mahal untuk dilacak, jadi lebih baik membalas 500 daripada bisu.
   try {
    const buf = Buffer.concat(chunks);
    let pkt;
    try { pkt = decodePacket(buf); }
    catch (e) {
      log('\n!! GAGAL DECODE:', e.message);
      log('   hex:', buf.slice(0, 64).toString('hex'));
      res.writeHead(500); return res.end();
    }

    const out = [];
    let amf3 = false;
    for (const b of pkt.bodies) {
      amf3 = amf3 || b.amf3;
      log('\n======================================');
      log('AMF ->', b.target, '  (responseURI=' + b.response + ', amf3=' + b.amf3 + ')');
      log('   argumen:', b.data);
      const result = dispatch(b.target, b.data);
      log('   balasan:', result);
      out.push({ target: (b.response || '/1') + '/onResult', response: '', data: result });
    }
    const body = encodePacket(out, amf3);
    res.writeHead(200, { 'Content-Type': 'application/x-amf', 'Content-Length': body.length });
    res.end(body);
   } catch (e) {
    console.log('!! ERROR MEMPROSES AMF: ' + (e && e.stack ? e.stack : String(e)));
    try {
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('error\n');
    } catch { /* koneksi sudah tertutup */ }
   }
  });
});

// Kalau ada error yang lolos dari semua try/catch, catat ke amf-log.txt dan
// JANGAN matikan server. Dulu proses langsung berhenti dan satu-satunya
// jejaknya ada di jendela konsol -- yang biasanya sudah tertutup.
process.on('uncaughtException', e => {
  if (e && e.code === 'EPIPE') { stdoutBroken = true; return; }
  try { log('\n!! ERROR TAK TERTANGANI (server tetap jalan):\n' + (e && e.stack ? e.stack : String(e))); }
  catch { /* ignore */ }
});

// Port 8080 sudah dipakai = server lain (atau jendela lama) masih hidup.
server.on('error', e => {
  if (e && e.code === 'EADDRINUSE') {
    log('\n!! PORT ' + PORT + ' SUDAH DIPAKAI.');
    log('   Ada server lain (mungkin jendela lama) yang masih jalan.');
    log('   Tutup semua jendela node, lalu jalankan lagi.');
    process.exit(1);
  }
  log('\n!! SERVER GAGAL: ' + (e && e.stack ? e.stack : String(e)));
});

server.listen(PORT, '127.0.0.1', () => {
  log('\n\n### Server jalan di http://127.0.0.1:' + PORT + ' — ' + new Date().toLocaleString());
  log('### folder aset : ' + WEB_ROOT);

  if (!fs.existsSync(WEB_ROOT)) {
    log('\n!! FOLDER ASET TIDAK DITEMUKAN.');
    log('   Server berhenti, karena kalau diteruskan SEMUA file akan');
    log('   dijawab stub kosong dan hasilnya cuma layar putih.');
    log('   Struktur yang diharapkan:');
    log('      C:\\ninjasaga\\server\\index.js   (file ini)');
    log('      C:\\ninjasaga\\web\\ninja_saga.swf');
    process.exit(1);
  }

  const cek = path.join(WEB_ROOT, 'ninja_saga.swf');
  log('### ninja_saga.swf : ' + (fs.existsSync(cek) ? 'ADA' : 'TIDAK ADA di ' + cek));
  log('### signature login = ' + signAccount(ACCOUNT));
  log('### ninja emblem = ' + (ACCOUNT.type === 2 ? 'AKTIF (premium)' : 'mati (biasa)'));

  // Jalankan Live PvP Socket.IO (WebSocket) Server di port 9191
  startPvpServer({
    log,
    resolveCharBySessionKey: (sk) => {
      const boundId = sessionCharMap.get(sk);
      if (boundId) {
        const ch = chars.characterById(boundId);
        if (ch) return ch;
      }
      return karakterAktif();
    },
    getCharById: (id) => {
      const ch = chars.characterById(id);
      if (ch) return ch;
      const friends = loadFriends();
      return friends[String(id)] || null;
    },
  });
});
