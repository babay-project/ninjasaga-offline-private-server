'use strict';
/**
 * Clan Manager Backend Helper untuk Web Admin Panel
 * Mengelola server/clans.json, server/clan-requests.json, serta sinkronisasi
 * live ke server/characters.json dan server/friends.json.
 */
const fs = require('fs');
const path = require('path');
const timeManager = require('./time-manager');

const CLANS_FILE = path.join(__dirname, 'clans.json');
const REQUESTS_FILE = path.join(__dirname, 'clan-requests.json');
const CHARS_FILE = path.join(__dirname, 'characters.json');
const FRIENDS_FILE = path.join(__dirname, 'friends.json');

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

function loadClans() {
  const arr = readJsonSafe(CLANS_FILE, []);
  return Array.isArray(arr) ? arr : [];
}

function saveClans(arr) {
  writeJsonSafe(CLANS_FILE, arr);
}

function loadRequests() {
  const obj = readJsonSafe(REQUESTS_FILE, {});
  return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
}

function saveRequests(obj) {
  writeJsonSafe(REQUESTS_FILE, obj);
}

function buildCharClanPayload(cl, reqCount) {
  const bld = Array.isArray(cl.buildings) ? cl.buildings : [
    { id: 1, level: 0 }, { id: 2, level: 0 }, { id: 3, level: 0 }, { id: 4, level: 0 },
  ];
  const byId = {};
  for (const b of bld) byId[Number(b.id)] = Math.max(0, Math.min(3, Number(b.level) || 0));
  return {
    id: Number(cl.id),
    name: String(cl.name || 'Clan'),
    master_id: Number(cl.master_id) || 0,
    master_name: String(cl.master_name || ''),
    member_slots: Math.max(10, Number(cl.member_slots) || 30),
    member_number: Array.isArray(cl.members) ? cl.members.length : (Number(cl.member_number) || 1),
    reputation: Math.max(0, Number(cl.reputation) || 0),
    gold: Math.max(0, Number(cl.gold) || 0),
    token: Math.max(0, Number(cl.token) || 0),
    announcement: String(cl.announcement || ''),
    new_request: Number(reqCount) || 0,
    ramen: byId[1] || 0,
    hotspring: byId[2] || 0,
    temple: byId[3] || 0,
    training: byId[4] || 0,
    buildings: [
      { id: 1, level: byId[1] || 0 },
      { id: 2, level: byId[2] || 0 },
      { id: 3, level: byId[3] || 0 },
      { id: 4, level: byId[4] || 0 },
    ],
  };
}

function syncClanToCharacters(cl, reqDb, charsMod) {
  const allChars = readJsonSafe(CHARS_FILE, {});
  const memberIds = new Set((cl.members || []).map(m => String(m.character_id)));
  const reqCount = Array.isArray(reqDb[String(cl.id)]) ? reqDb[String(cl.id)].length : 0;
  const payload = buildCharClanPayload(cl, reqCount);
  let changed = false;

  for (const [cid, ch] of Object.entries(allChars)) {
    if (!ch) continue;
    const inClan = memberIds.has(String(cid)) || memberIds.has(String(ch.character_id));
    if (inClan) {
      ch.clan = Object.assign({}, payload);
      changed = true;
    } else if (ch.clan && Number(ch.clan.id) === Number(cl.id)) {
      ch.clan = null;
      changed = true;
    }
  }
  if (changed) {
    writeJsonSafe(CHARS_FILE, allChars);
    if (charsMod && typeof charsMod.reloadFromDisk === 'function') {
      charsMod.reloadFromDisk();
    }
  }
}

function getClanDashboard() {
  const clans = loadClans();
  const requests = loadRequests();
  const allChars = readJsonSafe(CHARS_FILE, {});
  const allFriends = readJsonSafe(FRIENDS_FILE, {});

  // Sort leaderboard by reputation DESC, then ID ASC
  const sorted = clans.slice().sort((a, b) => {
    const diff = (Number(b.reputation) || 0) - (Number(a.reputation) || 0);
    return diff !== 0 ? diff : (Number(a.id) || 0) - (Number(b.id) || 0);
  });

  const clanNameById = {};
  const memberClanMap = {};
  sorted.forEach((cl, idx) => {
    cl.rank = idx + 1;
    cl.member_number = Array.isArray(cl.members) ? cl.members.length : (Number(cl.member_number) || 0);
    const reqList = Array.isArray(requests[String(cl.id)]) ? requests[String(cl.id)] : [];
    cl.new_request = reqList.length;
    clanNameById[String(cl.id)] = cl.name;
    for (const m of (cl.members || [])) {
      memberClanMap[String(m.character_id)] = { clan_id: Number(cl.id), clan_name: cl.name };
    }
  });

  const candidates = [];
  for (const [cid, ch] of Object.entries(allChars)) {
    if (!ch) continue;
    const id = Number(ch.character_id || cid);
    const cur = memberClanMap[String(id)] || (ch.clan ? { clan_id: Number(ch.clan.id), clan_name: ch.clan.name } : null);
    candidates.push({
      id,
      name: String(ch.name || 'Player #' + id),
      level: Number(ch.level) || 1,
      source: 'player',
      clan_id: cur ? cur.clan_id : null,
      clan_name: cur ? cur.clan_name : null,
    });
  }
  for (const [fid, fr] of Object.entries(allFriends)) {
    if (!fr) continue;
    const id = Number(fr.character_id || fid);
    const cur = memberClanMap[String(id)] || (fr.clan_id ? { clan_id: Number(fr.clan_id), clan_name: fr.clan_name || clanNameById[String(fr.clan_id)] || '' } : null);
    candidates.push({
      id,
      name: String(fr.name || 'Friend #' + id),
      level: Number(fr.level) || 100,
      source: 'friend',
      clan_id: cur ? cur.clan_id : null,
      clan_name: cur ? cur.clan_name : null,
    });
  }

  let season = { seasonNumber: 1, seasonLabel: 'Season 01', daysLeft: 25, wibNow: '' };
  try {
    const info = timeManager.syncClanSeason();
    const wib = timeManager.getWibNow();
    const sNum = Number(info.seasonNumber || info.season || 1);
    season = {
      seasonNumber: sNum,
      seasonLabel: 'Season ' + String(sNum).padStart(2, '0'),
      daysLeft: Math.max(0, Math.ceil((Number(info.remainingSec) || 0) / 86400)),
      startDateWib: info.startDateWib || '',
      endDateWib: info.endDateWib || '',
      wibNow: wib.formatted,
    };
  } catch (e) { /* ignore */ }

  return {
    clans: sorted,
    requests,
    season,
    candidates,
  };
}

function saveClan(body, charsMod) {
  const clans = loadClans();
  const reqDb = loadRequests();
  const isNew = !body.id || Number(body.id) <= 0;
  let id = Number(body.id);
  if (isNew) {
    const maxId = clans.reduce((m, c) => Math.max(m, Number(c.id) || 0), 100);
    id = maxId + 1;
  }

  const blds = [
    { id: 1, level: Math.max(0, Math.min(3, Number(body.ramen) || 0)) },
    { id: 2, level: Math.max(0, Math.min(3, Number(body.hotspring) || 0)) },
    { id: 3, level: Math.max(0, Math.min(3, Number(body.temple) || 0)) },
    { id: 4, level: Math.max(0, Math.min(3, Number(body.training) || 0)) },
  ];

  const existingIdx = clans.findIndex(c => Number(c.id) === id);
  const prev = existingIdx >= 0 ? clans[existingIdx] : null;
  const name = String(body.name || (prev ? prev.name : 'New Clan')).trim() || 'New Clan';
  const tag = String(body.tag || (prev ? prev.tag : name.slice(0, 4).toUpperCase())).trim().toUpperCase();

  const updated = {
    id,
    clan_id: id,
    name,
    clan_name: name,
    tag,
    master_id: body.master_id != null ? Number(body.master_id) : (prev ? Number(prev.master_id) : 1),
    master_name: body.master_name != null ? String(body.master_name).trim() : (prev ? String(prev.master_name || '') : 'Master'),
    member_slots: Math.max(10, Math.min(100, Number(body.member_slots != null ? body.member_slots : (prev ? prev.member_slots : 30)) || 30)),
    member_number: prev && Array.isArray(prev.members) ? prev.members.length : 0,
    reputation: Math.max(0, Number(body.reputation != null ? body.reputation : (prev ? prev.reputation : 0)) || 0),
    gold: Math.max(0, Number(body.gold != null ? body.gold : (prev ? prev.gold : 1000000)) || 0),
    token: Math.max(0, Number(body.token != null ? body.token : (prev ? prev.token : 10000)) || 0),
    announcement: String(body.announcement != null ? body.announcement : (prev ? prev.announcement : '')),
    new_request: Array.isArray(reqDb[String(id)]) ? reqDb[String(id)].length : 0,
    buildings: blds,
    members: prev && Array.isArray(prev.members) ? prev.members : [],
  };

  if (existingIdx >= 0) {
    clans[existingIdx] = updated;
  } else {
    clans.push(updated);
  }
  saveClans(clans);
  syncClanToCharacters(updated, reqDb, charsMod);
  return { ok: true, clan: updated, dashboard: getClanDashboard() };
}

function deleteClan(clanId, charsMod) {
  const cid = Number(clanId);
  const clans = loadClans();
  const next = clans.filter(c => Number(c.id) !== cid);
  if (next.length === clans.length) {
    return { ok: false, error: 'Clan ID #' + cid + ' tidak ditemukan.' };
  }
  saveClans(next);

  const reqDb = loadRequests();
  delete reqDb[String(cid)];
  saveRequests(reqDb);

  // Unlink player characters
  const allChars = readJsonSafe(CHARS_FILE, {});
  let charChanged = false;
  for (const ch of Object.values(allChars)) {
    if (ch && ch.clan && Number(ch.clan.id) === cid) {
      ch.clan = null;
      charChanged = true;
    }
  }
  if (charChanged) {
    writeJsonSafe(CHARS_FILE, allChars);
    if (charsMod && typeof charsMod.reloadFromDisk === 'function') charsMod.reloadFromDisk();
  }

  // Unlink friends
  const allFriends = readJsonSafe(FRIENDS_FILE, {});
  let frChanged = false;
  for (const fr of Object.values(allFriends)) {
    if (fr && Number(fr.clan_id) === cid) {
      delete fr.clan_id;
      delete fr.clan_name;
      frChanged = true;
    }
  }
  if (frChanged) writeJsonSafe(FRIENDS_FILE, allFriends);

  return { ok: true, dashboard: getClanDashboard() };
}

function addMemberToClan({ clan_id, character_id, role = 0, reputation = 0 }, charsMod) {
  const cid = Number(clan_id);
  const charId = Number(character_id);
  const clans = loadClans();
  const targetClan = clans.find(c => Number(c.id) === cid);
  if (!targetClan) return { ok: false, error: 'Clan #' + cid + ' tidak ditemukan.' };

  const allChars = readJsonSafe(CHARS_FILE, {});
  const allFriends = readJsonSafe(FRIENDS_FILE, {});
  const charObj = allChars[String(charId)] || Object.values(allChars).find(c => c && Number(c.character_id) === charId);
  const friendObj = !charObj ? (allFriends[String(charId)] || Object.values(allFriends).find(f => f && Number(f.character_id) === charId)) : null;
  const actor = charObj || friendObj;
  if (!actor) return { ok: false, error: 'Karakter/Friend ID #' + charId + ' tidak ditemukan.' };

  // Remove from any previous clan first
  for (const cl of clans) {
    if (Array.isArray(cl.members)) {
      const before = cl.members.length;
      cl.members = cl.members.filter(m => Number(m.character_id) !== charId);
      if (cl.members.length !== before) {
        cl.member_number = cl.members.length;
      }
    }
  }

  if (!Array.isArray(targetClan.members)) targetClan.members = [];
  const memberRole = Number(role) === 1 ? 1 : 0;
  if (memberRole === 1) {
    for (const m of targetClan.members) m.role = 0;
    targetClan.master_id = charId;
    targetClan.master_name = String(actor.name || 'Master');
  }
  targetClan.members.push({
    character_id: charId,
    character_name: String(actor.name || 'Shinobi'),
    character_level: Number(actor.level) || 1,
    level: Number(actor.level) || 1,
    stamina: 100,
    max_stamina: 100,
    reputation: Math.max(0, Number(reputation) || 0),
    donate_golds: 0,
    donate_tokens: 0,
    role: memberRole,
  });
  targetClan.member_number = targetClan.members.length;
  saveClans(clans);

  // Remove any pending join request for this character in this clan
  const reqDb = loadRequests();
  if (Array.isArray(reqDb[String(cid)])) {
    reqDb[String(cid)] = reqDb[String(cid)].filter(r => Number(r.id) !== charId);
    saveRequests(reqDb);
  }

  // Sync to characters.json or friends.json
  if (charObj) {
    syncClanToCharacters(targetClan, reqDb, charsMod);
  } else if (friendObj) {
    friendObj.clan_id = cid;
    friendObj.clan_name = targetClan.name;
    writeJsonSafe(FRIENDS_FILE, allFriends);
  }

  return { ok: true, dashboard: getClanDashboard() };
}

function removeMemberFromClan({ clan_id, character_id }, charsMod) {
  const cid = Number(clan_id);
  const charId = Number(character_id);
  const clans = loadClans();
  const targetClan = clans.find(c => Number(c.id) === cid);
  if (!targetClan) return { ok: false, error: 'Clan #' + cid + ' tidak ditemukan.' };

  targetClan.members = (targetClan.members || []).filter(m => Number(m.character_id) !== charId);
  targetClan.member_number = targetClan.members.length;
  if (Number(targetClan.master_id) === charId && targetClan.members.length > 0) {
    targetClan.members[0].role = 1;
    targetClan.master_id = Number(targetClan.members[0].character_id);
    targetClan.master_name = String(targetClan.members[0].character_name || '');
  }
  saveClans(clans);

  const reqDb = loadRequests();
  syncClanToCharacters(targetClan, reqDb, charsMod);

  const allFriends = readJsonSafe(FRIENDS_FILE, {});
  if (allFriends[String(charId)] && Number(allFriends[String(charId)].clan_id) === cid) {
    delete allFriends[String(charId)].clan_id;
    delete allFriends[String(charId)].clan_name;
    writeJsonSafe(FRIENDS_FILE, allFriends);
  }

  return { ok: true, dashboard: getClanDashboard() };
}

function setMemberRole({ clan_id, character_id, role }, charsMod) {
  const cid = Number(clan_id);
  const charId = Number(character_id);
  const clans = loadClans();
  const targetClan = clans.find(c => Number(c.id) === cid);
  if (!targetClan) return { ok: false, error: 'Clan #' + cid + ' tidak ditemukan.' };

  const member = (targetClan.members || []).find(m => Number(m.character_id) === charId);
  if (!member) return { ok: false, error: 'Member #' + charId + ' tidak ditemukan di klan ini.' };

  if (Number(role) === 1) {
    for (const m of targetClan.members) m.role = 0;
    member.role = 1;
    targetClan.master_id = charId;
    targetClan.master_name = String(member.character_name || '');
  } else {
    member.role = 0;
  }
  saveClans(clans);
  syncClanToCharacters(targetClan, loadRequests(), charsMod);
  return { ok: true, dashboard: getClanDashboard() };
}

function handleClanRequest({ clan_id, character_id, action }, charsMod) {
  const cid = String(Number(clan_id));
  const reqDb = loadRequests();
  const list = Array.isArray(reqDb[cid]) ? reqDb[cid] : [];

  if (action === 'reject_all') {
    reqDb[cid] = [];
    saveRequests(reqDb);
    return { ok: true, dashboard: getClanDashboard() };
  }
  if (action === 'reject') {
    reqDb[cid] = list.filter(r => Number(r.id) !== Number(character_id));
    saveRequests(reqDb);
    return { ok: true, dashboard: getClanDashboard() };
  }
  if (action === 'accept') {
    return addMemberToClan({ clan_id: Number(cid), character_id: Number(character_id), role: 0, reputation: 0 }, charsMod);
  }
  return { ok: false, error: 'Aksi tidak dikenal: ' + action };
}

function boostAllClansReputation(charsMod) {
  const clans = loadClans();
  const reqDb = loadRequests();
  for (const cl of clans) {
    const add = 2500 + Math.floor(Math.random() * 12500);
    cl.reputation = (Number(cl.reputation) || 0) + add;
    syncClanToCharacters(cl, reqDb, charsMod);
  }
  saveClans(clans);
  return { ok: true, dashboard: getClanDashboard() };
}

module.exports = {
  getClanDashboard,
  saveClan,
  deleteClan,
  addMemberToClan,
  removeMemberFromClan,
  setMemberRole,
  handleClanRequest,
  boostAllClansReputation,
};
