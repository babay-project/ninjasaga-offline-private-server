'use strict';
/**
 * ============================================================================
 * NINJA SAGA OFFLINE — MODUL WAKTU INDONESIA (WIB / UTC+7)
 * ============================================================================
 * Mengelola seluruh data berbasis waktu server secara persisten di time-db.json:
 *   1. Jam & Tanggal Indonesia (WIB, UTC+7)
 *   2. Hourly Login Stamp -> +1 stempel setiap 4 JAM (jalan terus, reset tiap 31)
 *   3. Daily Login Day 1 - Day 5 -> reset harian WIB + hadiah keren
 *   4. Wishing Tree -> reset otomatis setiap 1 JAM (WIB) + hadiah langka
 *   5. Clan Season -> mulai dari Season 1, reset otomatis tiap TANGGAL 25 WIB
 *      (Season maju +1), plus pertumbuhan reputasi harian acak untuk tiap klan.
 */
const fs = require('fs');
const path = require('path');

const TIME_DB_FILE = path.join(__dirname, 'time-db.json');
const CLANS_FILE = path.join(__dirname, 'clans.json');
const CHARS_FILE = path.join(__dirname, 'characters.json');
const WIB_OFFSET_MS = 7 * 3600 * 1000;
const FOUR_HOURS_MS = 4 * 3600 * 1000;
const ONE_HOUR_MS = 3600 * 1000;
const ONE_DAY_MS = 24 * 3600 * 1000;
const SEASON_DAYS = 25;
const SEASON_MS = SEASON_DAYS * ONE_DAY_MS;
// Epoch Season 01: 2026-12-30 00:00:00 WIB (berlangsung 25 hari per season sampai akhir 2028+)
const SEASON_EPOCH_UTC_MS = Date.UTC(2026, 11, 30, 0, 0, 0) - WIB_OFFSET_MS;

function formatWibDate(utcMs) {
  const d = new Date(utcMs + WIB_OFFSET_MS);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function buildSeasonSchedule2028() {
  const list = [];
  const endCutoff = Date.UTC(2029, 0, 1, 0, 0, 0) - WIB_OFFSET_MS;
  let num = 1;
  let startMs = SEASON_EPOCH_UTC_MS;
  while (startMs < endCutoff) {
    const endMs = startMs + SEASON_MS;
    list.push({
      season: num,
      label: 'Season ' + String(num).padStart(2, '0'),
      startWib: formatWibDate(startMs) + ' 00:00:00 WIB',
      endWib: formatWibDate(endMs) + ' 00:00:00 WIB',
      startUtcMs: startMs,
      endUtcMs: endMs,
      durationDays: SEASON_DAYS,
    });
    startMs = endMs;
    num++;
  }
  return list;
}

function getWibNow(nowMs = Date.now()) {
  const shifted = new Date(nowMs + WIB_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const pad = n => String(n).padStart(2, '0');
  const dateStr = `${year}-${pad(month)}-${pad(day)}`;
  const timeStr = `${pad(hour)}:${pad(minute)}:${pad(second)} WIB`;
  const block4h = Math.floor((nowMs + WIB_OFFSET_MS) / FOUR_HOURS_MS);
  const block1h = Math.floor((nowMs + WIB_OFFSET_MS) / ONE_HOUR_MS);

  // Hitung nomor Season otomatis berdasarkan siklus tepat 25 hari WIB sejak 2026-12-30 00:00 WIB
  const elapsedMs = Math.max(0, nowMs - SEASON_EPOCH_UTC_MS);
  const seasonNum = Math.floor(elapsedMs / SEASON_MS) + 1;
  const seasonStartMs = SEASON_EPOCH_UTC_MS + (seasonNum - 1) * SEASON_MS;
  const seasonEndMs = seasonStartMs + SEASON_MS;
  const seasonRemainSec = Math.max(0, Math.floor((seasonEndMs - nowMs) / 1000));
  const seasonCycleKey = `S${String(seasonNum).padStart(2, '0')}`;

  // Hitung sisa detik menuju blok 4 jam & 1 jam berikutnya
  const next4hRemainSec = Math.max(0, Math.ceil(((block4h + 1) * FOUR_HOURS_MS - (nowMs + WIB_OFFSET_MS)) / 1000));
  const next1hRemainSec = Math.max(0, Math.ceil(((block1h + 1) * ONE_HOUR_MS - (nowMs + WIB_OFFSET_MS)) / 1000));

  return {
    ms: nowMs,
    sec: Math.floor(nowMs / 1000),
    wibSec: Math.floor((nowMs + WIB_OFFSET_MS) / 1000),
    year, month, day, hour, minute, second,
    dateStr,
    timeStr,
    formatted: `${dateStr} ${timeStr}`,
    block4h,
    block1h,
    seasonNum,
    seasonCycleKey,
    seasonStartDateWib: formatWibDate(seasonStartMs),
    seasonEndDateWib: formatWibDate(seasonEndMs),
    next4hRemainSec,
    next1hRemainSec,
    seasonRemainSec,
  };
}

function defaultDb(wib) {
  return {
    timezone: 'Asia/Jakarta (WIB / UTC+7)',
    updatedAt: wib.formatted,
    hourly: {
      intervalHours: 4,
      count: 1,
      lastBlock4h: wib.block4h,
      claimed: ['0', '0', '0', '0', '0', '0'],
    },
    dailyLogin: {
      day: 1, // 1..5
      lastDateWib: '',
      claimedDates: [],
      claimedToday: false,
      rewards: [
        { day: 1, items: ['token_500', 'gold_350000'], label: 'Day 1: 500 Token + 350k Gold' },
        { day: 2, items: ['wpn_9001', 'token_300'], label: 'Day 2: SW Weapon + 300 Token' },
        { day: 3, items: ['back_9001', 'gold_500000'], label: 'Day 3: SW Back Item + 500k Gold' },
        { day: 4, items: ['skill_966', 'token_500'], label: 'Day 4: OP Kinjutsu + 500 Token' },
        { day: 5, items: ['pet_65', 'token_1500'], label: 'Day 5: Kyubi Pet + 1500 Token' },
      ],
    },
    wishingTree: {
      resetHours: 1,
      lastBlock1h: -1,
      wishesThisHour: 0,
      maxPerHour: 1,
      totalWishes: 0,
      lastReward: '',
    },
    clanSeason: {
      season: wib.seasonNum,
      durationDays: SEASON_DAYS,
      epochWib: '2026-12-30 00:00:00 WIB',
      currentCycleKey: wib.seasonCycleKey,
      lastRepGrowDateWib: wib.dateStr,
      schedule: buildSeasonSchedule2028(),
      history: [],
    },
  };
}

function loadTimeDb() {
  const wib = getWibNow();
  let db = null;
  try {
    if (fs.existsSync(TIME_DB_FILE)) {
      db = JSON.parse(fs.readFileSync(TIME_DB_FILE, 'utf8'));
    }
  } catch { db = null; }
  if (!db || typeof db !== 'object') {
    db = defaultDb(wib);
    saveTimeDb(db);
    return db;
  }
  const def = defaultDb(wib);
  if (!db.hourly) db.hourly = def.hourly;
  if (!db.dailyLogin) db.dailyLogin = def.dailyLogin;
  if (!db.wishingTree) db.wishingTree = def.wishingTree;
  if (!db.clanSeason) db.clanSeason = def.clanSeason;
  return db;
}

function saveTimeDb(db) {
  db.updatedAt = getWibNow().formatted;
  try {
    fs.writeFileSync(TIME_DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (e) {
    console.log('!! gagal simpan time-db.json:', e.message);
  }
}

/* ==================== 1. HOURLY LOGIN (PER 4 JAM, JALAN TERUS) ==================== */
function getHourlyStampStatus() {
  const wib = getWibNow();
  const db = loadTimeDb();
  const h = db.hourly;
  if (!Array.isArray(h.claimed) || h.claimed.length !== 6) {
    h.claimed = ['0', '0', '0', '0', '0', '0'];
  }
  const prevBlock = typeof h.lastBlock4h === 'number' ? h.lastBlock4h : wib.block4h;
  const diff = wib.block4h - prevBlock;
  if (diff > 0) {
    const nextCount = (Number(h.count) || 1) + diff;
    if (nextCount > 31) {
      h.count = ((nextCount - 1) % 31) + 1;
      h.claimed = ['0', '0', '0', '0', '0', '0'];
    } else {
      h.count = nextCount;
    }
    h.lastBlock4h = wib.block4h;
    saveTimeDb(db);
  }
  const count = Math.max(1, Math.min(31, Number(h.count) || 1));
  const remH = Math.floor(wib.next4hRemainSec / 3600);
  const remM = Math.floor((wib.next4hRemainSec % 3600) / 60);
  return {
    count,
    claimed: h.claimed,
    nextInText: `${remH}j ${remM}m`,
    wib,
  };
}

function markHourlyClaimed(idx) {
  const db = loadTimeDb();
  if (!Array.isArray(db.hourly.claimed) || db.hourly.claimed.length !== 6) {
    db.hourly.claimed = ['0', '0', '0', '0', '0', '0'];
  }
  const i = Math.max(0, Math.min(5, Number(idx) || 0));
  db.hourly.claimed[i] = '1';
  saveTimeDb(db);
  return db.hourly;
}

/* ==================== 2. DAILY LOGIN DAY 1 - DAY 5 (WIB) ==================== */
function getDailyLoginState() {
  const wib = getWibNow();
  const db = loadTimeDb();
  const dl = db.dailyLogin;
  if (dl.lastDateWib && dl.lastDateWib !== wib.dateStr) {
    // Hari baru (WIB)! Maju ke hari berikutnya (1 -> 2 -> 3 -> 4 -> 5 -> 1)
    dl.day = (Number(dl.day) % 5) + 1;
    dl.claimedToday = false;
    dl.lastDateWib = wib.dateStr;
    saveTimeDb(db);
  } else if (!dl.lastDateWib) {
    dl.lastDateWib = wib.dateStr;
    dl.claimedToday = false;
    saveTimeDb(db);
  }
  const day = Math.max(1, Math.min(5, Number(dl.day) || 1));
  const rewardObj = (dl.rewards && dl.rewards[day - 1]) || { day, items: ['token_500'], label: 'Day ' + day };
  return {
    day,
    claimedToday: Boolean(dl.claimedToday),
    rewardObj,
    dateWib: wib.dateStr,
    wib,
  };
}

function claimDailyLoginToday() {
  const st = getDailyLoginState();
  const db = loadTimeDb();
  const already = Boolean(db.dailyLogin.claimedToday);
  db.dailyLogin.claimedToday = true;
  db.dailyLogin.lastDateWib = st.dateWib;
  if (!Array.isArray(db.dailyLogin.claimedDates)) db.dailyLogin.claimedDates = [];
  if (!db.dailyLogin.claimedDates.includes(st.dateWib)) {
    db.dailyLogin.claimedDates.push(st.dateWib);
    if (db.dailyLogin.claimedDates.length > 60) db.dailyLogin.claimedDates.shift();
  }
  saveTimeDb(db);
  return { already, day: st.day, rewardObj: st.rewardObj, wib: st.wib };
}

/* ==================== 3. WISHING TREE (RESET TIAP 1 JAM WIB) ==================== */
const WISHING_TREE_POOL = [
  'wpn_9001', 'wpn_9005', 'wpn_1596', 'wpn_1813',
  'back_9001', 'back_688', 'back_1058',
  'skill_966', 'skill_987',
  'pet_65', 'pet_68', 'pet_146',
  'token_1000', 'gold_500000',
];

function claimWishingTreeHourly() {
  const wib = getWibNow();
  const db = loadTimeDb();
  const wt = db.wishingTree;
  if (wt.lastBlock1h !== wib.block1h) {
    wt.lastBlock1h = wib.block1h;
    wt.wishesThisHour = 0;
  }
  const canWish = wt.wishesThisHour < (Number(wt.maxPerHour) || 1);
  if (!canWish) {
    const remM = Math.ceil(wib.next1hRemainSec / 60);
    return {
      ok: false,
      remainSec: wib.next1hRemainSec,
      message: `Wishing Tree sudah dipakai jam ini! Reset lagi dalam ${remM} menit (WIB).`,
      wib,
    };
  }
  const pick = WISHING_TREE_POOL[Math.floor(Math.random() * WISHING_TREE_POOL.length)];
  wt.wishesThisHour += 1;
  wt.totalWishes = (Number(wt.totalWishes) || 0) + 1;
  wt.lastReward = pick;
  saveTimeDb(db);
  return {
    ok: true,
    pick,
    remainSec: wib.next1hRemainSec,
    wib,
  };
}

/* ==================== 4. CLAN SEASON (25 HARI/SEASON, 2026-2028 WIB) ==================== */
function syncClanSeason() {
  const wib = getWibNow();
  const db = loadTimeDb();
  const cs = db.clanSeason;
  let dirtyDb = false;

  // Pastikan jadwal lengkap 2026-2028 (Season 01..30) selalu tersimpan di time-db.json
  if (!Array.isArray(cs.schedule) || cs.schedule.length < 25) {
    cs.schedule = buildSeasonSchedule2028();
    cs.durationDays = SEASON_DAYS;
    cs.epochWib = '2026-12-30 00:00:00 WIB';
    dirtyDb = true;
  }

  // Migrasi format lama (YYYY-MM) ke S01 tanpa reset paksa di hari pertama
  if (!/^S\d+$/.test(String(cs.currentCycleKey || ''))) {
    cs.currentCycleKey = wib.seasonCycleKey;
    cs.season = wib.seasonNum;
    dirtyDb = true;
  }

  // Cek apakah sudah masuk Season 25-hari berikutnya -> Season maju otomatis & reset reputasi!
  if (cs.currentCycleKey !== wib.seasonCycleKey || Number(cs.season) !== wib.seasonNum) {
    const prevSeason = Number(cs.season) || 1;
    cs.history = Array.isArray(cs.history) ? cs.history : [];
    cs.history.push({
      season: prevSeason,
      endedAtWib: wib.formatted,
      cycle: cs.currentCycleKey,
    });
    cs.season = wib.seasonNum;
    cs.currentCycleKey = wib.seasonCycleKey;
    cs.lastRepGrowDateWib = wib.dateStr;
    dirtyDb = true;

    // Reset reputasi semua klan di clans.json & characters.json
    try {
      if (fs.existsSync(CLANS_FILE)) {
        const clans = JSON.parse(fs.readFileSync(CLANS_FILE, 'utf8'));
        if (Array.isArray(clans)) {
          for (const cl of clans) {
            cl.reputation = Math.floor(500 + Math.random() * 2500);
            if (Array.isArray(cl.members)) {
              for (const m of cl.members) m.reputation = Math.floor(100 + Math.random() * 500);
            }
          }
          fs.writeFileSync(CLANS_FILE, JSON.stringify(clans, null, 2), 'utf8');
        }
      }
      if (fs.existsSync(CHARS_FILE)) {
        const charsObj = JSON.parse(fs.readFileSync(CHARS_FILE, 'utf8'));
        for (const ch of Object.values(charsObj)) {
          if (ch && ch.clan) ch.clan.reputation = 0;
        }
        fs.writeFileSync(CHARS_FILE, JSON.stringify(charsObj, null, 2), 'utf8');
      }
    } catch (e) {
      console.log('!! clan season reset warning:', e.message);
    }
  }

  // Pertumbuhan reputasi harian acak untuk tiap klan di clans.json (sekali per hari WIB)
  if (cs.lastRepGrowDateWib !== wib.dateStr) {
    try {
      if (fs.existsSync(CLANS_FILE)) {
        const clans = JSON.parse(fs.readFileSync(CLANS_FILE, 'utf8'));
        if (Array.isArray(clans)) {
          for (const cl of clans) {
            const gain = Math.floor(1500 + Math.random() * 17000);
            cl.reputation = (Number(cl.reputation) || 0) + gain;
            if (Array.isArray(cl.members) && cl.members.length > 0) {
              const perMember = Math.floor(gain / cl.members.length);
              for (const m of cl.members) {
                m.reputation = (Number(m.reputation) || 0) + perMember + Math.floor(Math.random() * 400);
              }
            }
          }
          fs.writeFileSync(CLANS_FILE, JSON.stringify(clans, null, 2), 'utf8');
        }
      }
      cs.lastRepGrowDateWib = wib.dateStr;
      dirtyDb = true;
    } catch (e) {
      console.log('!! clan daily rep growth warning:', e.message);
    }
  }

  if (dirtyDb) saveTimeDb(db);
  const season = Number(cs.season) || wib.seasonNum || 1;
  return {
    season,
    seasonStr2: String(season % 100).padStart(2, '0'),
    seasonStr3: String(season % 1000).padStart(3, '0'),
    durationDays: SEASON_DAYS,
    startDateWib: wib.seasonStartDateWib,
    endDateWib: wib.seasonEndDateWib,
    remainingSec: wib.seasonRemainSec,
    dateWib: wib.dateStr,
    timeWib: wib.timeStr,
  };
}

module.exports = {
  getWibNow,
  loadTimeDb,
  saveTimeDb,
  getHourlyStampStatus,
  markHourlyClaimed,
  getDailyLoginState,
  claimDailyLoginToday,
  claimWishingTreeHourly,
  syncClanSeason,
};
