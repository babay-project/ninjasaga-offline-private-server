'use strict';
/**
 * Multi-Account & Auth Manager (Ninja Saga Private Server Ready)
 * Mengelola 20+ akun dengan Username + 6-Digit Kode Unik (maks 6 karakter/akun).
 * Tersinkronisasi dengan Flash AMF Login, Web Admin Panel, dan Shinobi Control Center.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ACCOUNTS_FILE = path.join(__dirname, 'accounts.json');
const CHARS_FILE = path.join(__dirname, 'characters.json');
const FRIENDS_FILE = path.join(__dirname, 'friends.json');
const MAX_CHARS_PER_ACCOUNT = 6;

// Token sesi aktif untuk Web Admin Panel / API (in-memory + persist ringan)
const activeTokens = new Map(); // token -> { accountId, username, role, loginAt }

function readJsonSafe(file, fallback) {
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed != null) return parsed;
    }
  } catch (e) { /* ignore */ }
  return fallback;
}

function writeJsonSafe(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function generate6DigitCode(existingCodes = new Set()) {
  for (let i = 0; i < 50; i++) {
    const code = String(100000 + crypto.randomInt(0, 900000));
    if (!existingCodes.has(code)) return code;
  }
  return String(100000 + Math.floor(Math.random() * 900000));
}

function seedDefaultAccounts() {
  const charsDb = readJsonSafe(CHARS_FILE, {});
  const friendsDb = readJsonSafe(FRIENDS_FILE, {});
  const playerIds = Object.keys(charsDb).map(String);
  const friendIds = Object.keys(friendsDb).map(String).sort((a, b) => Number(a) - Number(b));

  const templates = [
    { id: 1,  username: 'aizakme',      display_name: 'Aizakme (Admin Utama)', code: '100202', role: 'admin',  count: 0 },
    { id: 2,  username: 'jounin_jg',    display_name: 'Jounin Gakure Alpha',   code: '204819', role: 'player', count: 4 },
    { id: 3,  username: 'zheninjas_zn', display_name: 'Zheninjas Elite',       code: '319472', role: 'player', count: 4 },
    { id: 4,  username: 'shadow_snc',   display_name: 'Shad0w Ninja Core',     code: '482910', role: 'player', count: 4 },
    { id: 5,  username: 'nbtf_elite',   display_name: 'NBTF Vanguard',         code: '537184', role: 'player', count: 4 },
    { id: 6,  username: 'mahogakure',   display_name: 'Mahogakure Legends',    code: '614925', role: 'player', count: 4 },
    { id: 7,  username: 'emblem_ee',    display_name: 'Emblem Elite Squad',    code: '728361', role: 'player', count: 4 },
    { id: 8,  username: 'nsic_indo',    display_name: 'NS Indonesia Core',     code: '845290', role: 'player', count: 4 },
    { id: 9,  username: 'kamikaze_pk',  display_name: 'Pasukan Kamikaze',      code: '916403', role: 'player', count: 4 },
    { id: 10, username: 'soul_legends', display_name: 'Soul Of Legends',       code: '158734', role: 'player', count: 4 },
    { id: 11, username: 'invicta_fam',  display_name: 'Invicta Family',        code: '269481', role: 'player', count: 3 },
    { id: 12, username: 'sgb_squad1',   display_name: 'SGB Clan Divisi 1',     code: '374912', role: 'player', count: 3 },
    { id: 13, username: 'sgb_squad2',   display_name: 'SGB Clan Divisi 2',     code: '485023', role: 'player', count: 3 },
    { id: 14, username: 'jg_legends',   display_name: 'Jounin Gakure Beta',    code: '596134', role: 'player', count: 3 },
    { id: 15, username: 'snc_phantom',  display_name: 'SNC Phantom Force',     code: '607245', role: 'player', count: 3 },
    { id: 16, username: 'mhg_shinobi',  display_name: 'MHG Shinobi ID',        code: '718356', role: 'player', count: 3 },
    { id: 17, username: 'ee_kage',      display_name: 'Emblem Kage Force',     code: '829467', role: 'player', count: 3 },
    { id: 18, username: 'nsic_garuda',  display_name: 'NSIC Garuda Strike',    code: '930578', role: 'player', count: 3 },
    { id: 19, username: 'pk_susanoo',   display_name: 'Kamikaze Susanoo',      code: '142689', role: 'player', count: 3 },
    { id: 20, username: 'inv_dragneel', display_name: 'Invicta BloodMoon',     code: '253790', role: 'player', count: 3 },
  ];

  // Akun #1 mendapat seluruh karakter awal di characters.json (Aizakme, Bbaay, Admin, tester)
  let cursor = 0;
  const nowStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' WIB';

  const accounts = templates.map((t, idx) => {
    let cids = [];
    if (idx === 0) {
      cids = playerIds.slice(0, MAX_CHARS_PER_ACCOUNT);
    } else {
      cids = friendIds.slice(cursor, cursor + t.count);
      cursor += t.count;
    }
    return {
      id: t.id,
      username: t.username,
      display_name: t.display_name,
      code: t.code,
      role: t.role,
      emblem: true,
      max_slots: MAX_CHARS_PER_ACCOUNT,
      character_ids: cids,
      created_at: nowStr,
    };
  });

  // Jika masih ada sisa friendIds, distribusikan ke akun yang slotnya < 6
  while (cursor < friendIds.length) {
    const acc = accounts.find((a, i) => i > 0 && a.character_ids.length < MAX_CHARS_PER_ACCOUNT);
    if (!acc) break;
    acc.character_ids.push(friendIds[cursor++]);
  }

  writeJsonSafe(ACCOUNTS_FILE, accounts);
  return accounts;
}

function loadAccounts() {
  if (!fs.existsSync(ACCOUNTS_FILE)) {
    return seedDefaultAccounts();
  }
  const arr = readJsonSafe(ACCOUNTS_FILE, null);
  if (!Array.isArray(arr) || arr.length === 0) {
    return seedDefaultAccounts();
  }
  return arr;
}

function saveAccounts(arr) {
  writeJsonSafe(ACCOUNTS_FILE, arr);
}

function getAccountById(id) {
  const accounts = loadAccounts();
  const num = Number(id);
  return accounts.find(a => Number(a.id) === num) || null;
}

function getAccountByUsername(username) {
  const u = String(username || '').trim().toLowerCase();
  if (!u) return null;
  const accounts = loadAccounts();
  return accounts.find(a => String(a.username || '').toLowerCase() === u) || null;
}

function resolveAccountFromUidOrName(uid, name) {
  const accounts = loadAccounts();
  if (uid != null && String(uid).trim() !== '') {
    const raw = String(uid).trim();
    // Flash Player sering mengirim format "2&fb_name=jounin_jg&time=0" karena %26 di URL SWF
    const cleanUid = raw.split('&')[0].trim();
    const byId = accounts.find(a => Number(a.id) === Number(cleanUid));
    if (byId) return byId;
    const byUser = accounts.find(a => String(a.username).toLowerCase() === cleanUid.toLowerCase());
    if (byUser) return byUser;
    const mName = raw.match(/(?:^|&)fb_name=([^&]+)/i);
    if (mName && mName[1]) {
      const parsedName = decodeURIComponent(mName[1]).trim().toLowerCase();
      const byEmbedded = accounts.find(a => String(a.username).toLowerCase() === parsedName);
      if (byEmbedded) return byEmbedded;
    }
  }
  if (name) {
    const byName = accounts.find(a => String(a.username).toLowerCase() === String(name).trim().toLowerCase());
    if (byName) return byName;
  }
  return accounts[0] || null;
}

function verifyLogin(username) {
  const u = String(username || '').trim().toLowerCase();
  if (!u) return { ok: false, error: 'Username wajib diisi!' };
  const accounts = loadAccounts();
  const acc = accounts.find(a => String(a.username || '').toLowerCase() === u);
  if (!acc) return { ok: false, error: 'Username "' + u + '" tidak ditemukan!' };

  const token = crypto.randomBytes(20).toString('hex');
  const session = {
    token,
    accountId: acc.id,
    username: acc.username,
    display_name: acc.display_name || acc.username,
    role: acc.role || 'player',
    character_ids: acc.character_ids || [],
    loginAt: Date.now(),
  };
  activeTokens.set(token, session);
  return { ok: true, token, account: acc, session };
}

function validateToken(token) {
  if (!token) return null;
  const sess = activeTokens.get(String(token));
  if (!sess) return null;
  const acc = getAccountById(sess.accountId);
  if (!acc) return null;
  return Object.assign({}, sess, { account: acc });
}

function logoutToken(token) {
  if (token) activeTokens.delete(String(token));
  return { ok: true };
}

function attachCharacterToAccount(accountId, charId) {
  const accounts = loadAccounts();
  const cid = String(charId);
  // Lepas dari akun lama jika ada
  for (const a of accounts) {
    if (Array.isArray(a.character_ids)) {
      a.character_ids = a.character_ids.filter(id => String(id) !== cid);
    }
  }
  const target = accounts.find(a => Number(a.id) === Number(accountId)) || accounts[0];
  if (!target) return { ok: false, error: 'Akun tidak ditemukan.' };
  if (!Array.isArray(target.character_ids)) target.character_ids = [];
  if (target.character_ids.length >= MAX_CHARS_PER_ACCOUNT) {
    return { ok: false, error: `Akun "${target.username}" sudah penuh (maks ${MAX_CHARS_PER_ACCOUNT} karakter)!` };
  }
  target.character_ids.push(cid);
  saveAccounts(accounts);
  return { ok: true, account: target };
}

function getAllCharacterDirectory() {
  const charsDb = readJsonSafe(CHARS_FILE, {});
  const friendsDb = readJsonSafe(FRIENDS_FILE, {});
  const dir = {};
  for (const [id, f] of Object.entries(friendsDb)) {
    if (!f) continue;
    dir[String(id)] = {
      id: String(f.character_id || id),
      name: String(f.name || 'Shinobi #' + id),
      level: Number(f.level) || 100,
      gender: Number(f.gender) || 0,
      clan_name: f.clan_name || (f.clan && f.clan.name) || '',
      source: 'friend',
    };
  }
  for (const [id, c] of Object.entries(charsDb)) {
    if (!c) continue;
    dir[String(id)] = {
      id: String(c.character_id || id),
      name: String(c.name || 'Player #' + id),
      level: Number(c.level) || 1,
      gender: Number(c.gender) || 0,
      clan_name: (c.clan && c.clan.name) || '',
      source: 'player',
    };
  }
  return dir;
}

function getAccountsDashboard() {
  const accounts = loadAccounts();
  const dir = getAllCharacterDirectory();
  const assignedSet = new Set();

  const enriched = accounts.map(a => {
    const cids = Array.isArray(a.character_ids) ? a.character_ids.map(String) : [];
    const chars = cids.map(id => {
      assignedSet.add(id);
      return dir[id] || { id, name: 'Char #' + id, level: 1, gender: 0, clan_name: '', source: 'unknown' };
    });
    return Object.assign({}, a, {
      characters: chars,
      slot_used: chars.length,
      max_slots: MAX_CHARS_PER_ACCOUNT,
    });
  });

  const unassigned = Object.values(dir).filter(c => !assignedSet.has(String(c.id)));
  return {
    accounts: enriched,
    all_characters: Object.values(dir),
    unassigned,
    total_accounts: enriched.length,
    total_characters: Object.keys(dir).length,
  };
}

function saveAccount(body) {
  const accounts = loadAccounts();
  const isNew = !body.id || Number(body.id) <= 0;
  const username = String(body.username || '').trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
  if (!username || username.length < 3) {
    return { ok: false, error: 'Username minimal 3 karakter (huruf/angka/underscore).' };
  }
  let code = String(body.code || '').trim();
  if (!code) {
    const existing = new Set(accounts.map(a => String(a.code || '')));
    code = generate6DigitCode(existing);
  }

  if (isNew) {
    if (accounts.some(a => String(a.username).toLowerCase() === username)) {
      return { ok: false, error: 'Username "' + username + '" sudah dipakai akun lain!' };
    }
    const maxId = accounts.reduce((m, a) => Math.max(m, Number(a.id) || 0), 0);
    const nowStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' WIB';
    const acc = {
      id: maxId + 1,
      username,
      display_name: String(body.display_name || username).trim(),
      code,
      role: body.role === 'admin' ? 'admin' : 'player',
      emblem: true,
      max_slots: MAX_CHARS_PER_ACCOUNT,
      character_ids: [],
      created_at: nowStr,
    };
    accounts.push(acc);
    saveAccounts(accounts);
    return { ok: true, account: acc, dashboard: getAccountsDashboard() };
  }

  const id = Number(body.id);
  const acc = accounts.find(a => Number(a.id) === id);
  if (!acc) return { ok: false, error: 'Akun #' + id + ' tidak ditemukan.' };
  if (accounts.some(a => Number(a.id) !== id && String(a.username).toLowerCase() === username)) {
    return { ok: false, error: 'Username "' + username + '" sudah dipakai akun lain!' };
  }
  acc.username = username;
  acc.display_name = String(body.display_name || username).trim();
  acc.code = code;
  acc.role = body.role === 'admin' ? 'admin' : 'player';
  saveAccounts(accounts);
  return { ok: true, account: acc, dashboard: getAccountsDashboard() };
}

function resetAccountCode(id) {
  const accounts = loadAccounts();
  const acc = accounts.find(a => Number(a.id) === Number(id));
  if (!acc) return { ok: false, error: 'Akun tidak ditemukan.' };
  const existing = new Set(accounts.map(a => String(a.code)));
  acc.code = generate6DigitCode(existing);
  saveAccounts(accounts);
  return { ok: true, account: acc, dashboard: getAccountsDashboard() };
}

function deleteAccount(id) {
  const num = Number(id);
  if (num === 1) return { ok: false, error: 'Akun utama #1 (aizakme) tidak boleh dihapus!' };
  const accounts = loadAccounts();
  const next = accounts.filter(a => Number(a.id) !== num);
  if (next.length === accounts.length) return { ok: false, error: 'Akun tidak ditemukan.' };
  saveAccounts(next);
  return { ok: true, dashboard: getAccountsDashboard() };
}

module.exports = {
  ACCOUNTS_FILE,
  MAX_CHARS_PER_ACCOUNT,
  loadAccounts,
  saveAccounts,
  getAccountById,
  getAccountByUsername,
  resolveAccountFromUidOrName,
  verifyLogin,
  validateToken,
  logoutToken,
  attachCharacterToAccount,
  getAccountsDashboard,
  saveAccount,
  resetAccountCode,
  deleteAccount,
  generate6DigitCode,
};
