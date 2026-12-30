'use strict';
const fs = require('fs');
const path = require('path');
const HARGA = require('./harga');
const { HAIR_DATA } = require('./hairdata');
const { PET_DATA } = require('./petdata');
const { BLOODLINE_SKILL } = require('./bloodlinedata');
const { composeCharacterSwf, composeIconSwf } = require('./char-swf');
const { loadDataLib } = require('./datalib');
const worldConfig = require('./world-config');
const swfMusic = require('./swf-music');
const gameDb = require('./gamedb-editor');
const tooltipStyle = require('./tooltip-style');
const sidebarControl = require('./sidebar-control');
const clanAdmin = require('./clan-admin');
const accountManager = require('./account-manager');

const CHARS_FILE = path.join(__dirname, 'characters.json');
const FRIENDS_FILE = path.join(__dirname, 'friends.json');

const BLOODLINE_META = [
  { id: '1',  name: 'Eye of Mirror',     kind: 'extreme', skills: ['1023','1024','1019','1020','1021','1022'] },
  { id: '2',  name: 'Eight Extremities', kind: 'extreme', skills: ['1025','1026','1007','1008','1009','1010'] },
  { id: '3',  name: 'Dark Eye',          kind: 'extreme', skills: ['1027','1028','1029','1004','1005','1006','1040'] },
  { id: '4',  name: 'Onmyouji / Samurai',kind: 'extreme', skills: ['1030','1031','1015','1016','1017','1018'] },
  { id: '10', name: 'Saint',             kind: 'extreme', skills: ['1041','1042','1043','1044','1045','1046'] },
  { id: '11', name: 'Beetle / Holocaust',kind: 'extreme', skills: ['1047','1048','1049','1050','1051','1052'] },
  { id: '5',  name: 'Demon Song',        kind: 'secret',  skills: ['1032','1013','1014'] },
  { id: '6',  name: 'Explosive Lava',    kind: 'secret',  skills: ['1033','1002','1003'] },
  { id: '7',  name: 'Silhouette',        kind: 'secret',  skills: ['1034','1011','1012'] },
  { id: '8',  name: 'Enraged Forest',    kind: 'secret',  skills: ['1035','1000','1001'] },
  { id: '9',  name: 'Icy Crystal',       kind: 'secret',  skills: ['1036','1037','1038'] },
];

const BLOODLINE_SKILL_NAMES = {
  '1000': 'Smothering Bind', '1001': 'Matsuri', '1002': 'Lava Shield', '1003': 'Lava Spirits',
  '1004': 'Meridian Kekkai', '1005': 'Meridian Anesthesia', '1006': 'Meridians Destruction',
  '1007': 'Soul Punch', '1008': 'Eight Extremities Fist', '1009': 'Extreme Mode', '1010': 'Ultimate Dance',
  '1011': 'Strangle', '1012': 'Extinguish', '1013': 'Phantom Wave', '1014': 'Song of Fantasia',
  '1015': 'Wondrous Doors', '1016': 'One Sword', '1017': 'Burial of Dead Bone', '1018': 'Divine Wind',
  '1019': 'Mirror of Passion', '1020': 'Mirror of Grace', '1021': 'Mirror of Strength', '1022': 'Mirror of Freedom',
  '1023': 'Eye of Mirror', '1024': 'Crescent Eye of Mirror', '1025': 'Eight Extremities', '1026': 'Eight Extremities Strengthen',
  '1027': 'Dark Eye', '1028': 'Meridian Search', '1029': 'Meridian Strengthen',
  '1030': 'Soul of Onmyouji', '1031': 'Soul of Samurai', '1032': 'Demon Song', '1033': 'Explosive Lava',
  '1034': 'Silhouette Capture', '1035': 'Nature Power', '1036': 'Absolute Zero Zone',
  '1037': 'Hakukage Horo', '1038': 'Icy Kaleidoscope', '1040': 'Needle Barrage',
  '1041': 'Saint Soul', '1042': 'Saint Physique', '1043': 'Saint Fist', '1044': 'Saint Light',
  '1045': 'Saint Blessing', '1046': 'Unyielding Saint', '1047': 'Beetle Carapace',
  '1048': 'Primal Evolution', '1049': 'Pestilence', '1050': 'Medial Evolution',
  '1051': 'Ultimate Evolution', '1052': 'Holocaust',
};

let catalogCache = null;

function readJson(file) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')) || {};
  } catch (e) { /* ignore */ }
  return {};
}

function writeJson(file, data) {
  const bak = file + '.admin.bak';
  if (fs.existsSync(file)) {
    try { fs.copyFileSync(file, bak); } catch { /* ignore */ }
  }
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function buildCatalog(webRoot) {
  if (catalogCache) return catalogCache;

  const itemsDir = path.join(webRoot, 'cdn', 'swf', 'latest', 'swf', 'items');
  const skillsDir = path.join(webRoot, 'cdn', 'swf', 'latest', 'swf', 'skills');
  const petsDir = path.join(webRoot, 'cdn', 'swf', 'latest', 'swf', 'pets');

  const itemFiles = new Set(fs.existsSync(itemsDir) ? fs.readdirSync(itemsDir) : []);
  const skillFiles = new Set(fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir) : []);
  const petFiles = new Set(fs.existsSync(petsDir) ? fs.readdirSync(petsDir) : []);

  const findSwf = (set, prefix, id, suffix = '') => {
    const n = String(id);
    const pad = n.length === 1 ? '0' + n : n;
    if (set.has(`${prefix}_${n}${suffix}.swf`)) return `${prefix}_${n}${suffix}.swf`;
    if (set.has(`${prefix}_${pad}${suffix}.swf`)) return `${prefix}_${pad}${suffix}.swf`;
    return null;
  };

  const weapons = [], bodysetsBoy = [], bodysetsGirl = [], backitems = [], accessories = [], items = [], skills = [];
  const dlib = loadDataLib(webRoot);

  for (const [k, price] of Object.entries(HARGA)) {
    const m = k.match(/^(wpn|skill|set|item|back|acsy)(\d+)$/);
    if (!m) continue;
    const [, cat, idStr] = m;
    const idNum = Number(idStr);
    if (idNum <= 0 || idNum >= 50000) continue;
    const [gold = 0, token = 0] = Array.isArray(price) ? price : [0, 0];
    const meta = dlib[k] || {};
    const name = meta.name || '';
    const description = meta.description || '';
    const level = Number(meta.level) || 1;
    const damage = Number(meta.damage) || 0;
    const cp = Number(meta.cp) || 0;
    const cooldown = Number(meta.cooldown) || 0;

    if (cat === 'wpn') {
      const swf = (meta.swfName && itemFiles.has(meta.swfName + '.swf') ? meta.swfName + '.swf' : null) || findSwf(itemFiles, 'wpn', idStr);
      if (swf) weapons.push({ id: idStr, name, description, level, damage, gold, token, swf: `/cdn/swf/latest/swf/items/${swf}` });
    } else if (cat === 'back') {
      const swf = (meta.swfName && itemFiles.has(meta.swfName + '.swf') ? meta.swfName + '.swf' : null) || findSwf(itemFiles, 'back', idStr);
      if (swf) backitems.push({ id: idStr, name, description, level, gold, token, swf: `/cdn/swf/latest/swf/items/${swf}` });
    } else if (cat === 'set') {
      const mapped0 = meta.swfName && meta.swfName.endsWith('_0') && itemFiles.has(meta.swfName + '.swf') ? meta.swfName + '.swf' : null;
      const mapped1 = meta.swfName && meta.swfName.endsWith('_1') && itemFiles.has(meta.swfName + '.swf') ? meta.swfName + '.swf' : null;
      const swf0 = mapped0 || findSwf(itemFiles, 'set', idStr, '_0');
      const swf1 = mapped1 || findSwf(itemFiles, 'set', idStr, '_1');
      if (swf0) bodysetsBoy.push({ id: idStr, name, description, level, gender: 0, gold, token, swf: `/cdn/swf/latest/swf/items/${swf0}` });
      if (swf1) bodysetsGirl.push({ id: idStr, name, description, level, gender: 1, gold, token, swf: `/cdn/swf/latest/swf/items/${swf1}` });
    } else if (cat === 'acsy') {
      const swf = (meta.swfName && itemFiles.has(meta.swfName + '.swf') ? meta.swfName + '.swf' : null) || findSwf(itemFiles, 'acsy', idStr);
      accessories.push({ id: idStr, name, description, level, gold, token, swf: swf ? `/cdn/swf/latest/swf/items/${swf}` : null });
    } else if (cat === 'item' && idNum <= 100) {
      items.push({ id: idStr, name, description: description && description !== 'SmokeBomb' ? description : '', level, gold, token, swf: null });
    } else if (cat === 'skill') {
      const swf = findSwf(skillFiles, 'skill', idStr);
      if (swf) skills.push({ id: idStr, name, description, level, type: meta.type || '', damage, cp, cooldown, gold, token, swf: `/cdn/swf/latest/swf/skills/${swf}` });
    }
  }

  const byId = (a, b) => Number(a.id) - Number(b.id);
  weapons.sort(byId);
  bodysetsBoy.sort(byId);
  bodysetsGirl.sort(byId);
  backitems.sort(byId);
  accessories.sort(byId);
  items.sort(byId);
  skills.sort(byId);

  const hairs = HAIR_DATA
    .filter(h => h && h.id && /^hair\d+$/.test(h.id))
    .map(h => {
      const id = h.id.replace(/^hair/, '');
      const swfName = `hair_${h.swfName}.swf`;
      return {
        id,
        name: h.name || ('Hair #' + id),
        gender: Number(h.gender) || 0,
        swfName: h.swfName,
        swf: itemFiles.has(swfName) ? `/cdn/swf/latest/swf/items/${swfName}` : null,
      };
    })
    .sort(byId);

  const pets = Object.entries(PET_DATA)
    .map(([id, p]) => {
      const swfFile = p.swfName ? `${p.swfName}.swf` : null;
      const pmeta = dlib['pet' + id] || {};
      return {
        id: String(id),
        name: p.name || ('Pet #' + id),
        description: pmeta.description || pmeta.name || '',
        swfName: p.swfName,
        clsName: p.clsName,
        skillCount: (p.skillLevels || [1]).length,
        gold: p.gold || 0,
        token: p.token || 0,
        swf: swfFile && petFiles.has(swfFile) ? `/cdn/swf/latest/swf/pets/${swfFile}` : null,
      };
    })
    .sort(byId);

  const senjutsuMeta = {};
  for (const sid of ['3000','3001','3002','3003','3004','3005','3006','3007','3008','3009','3010','3101','3102','3103','3104','3105','3106','3107','3108','3109','3110']) {
    const sm = dlib['senjutsu_skill' + sid] || dlib['skill' + sid] || {};
    senjutsuMeta[sid] = { name: sm.name || (sid === '3000' ? 'Sage Mode' : 'Senjutsu #' + sid), description: sm.description || '' };
  }

  catalogCache = {
    weapons,
    bodysetsBoy,
    bodysetsGirl,
    backitems,
    accessories,
    items,
    skills,
    hairs,
    pets,
    bloodlines: BLOODLINE_META,
    bloodlineSkillNames: BLOODLINE_SKILL_NAMES,
    bloodlineSkillMap: BLOODLINE_SKILL,
    senjutsuMeta,
  };
  return catalogCache;
}

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error('JSON tidak valid: ' + e.message));
      }
    });
    req.on('error', reject);
  });
}

function handleAdminRequest(req, res, ctx) {
  const urlPath = String(req.url || '').split('?')[0];

  // Serve /admin -> /admin/index.html, /admin/editor -> /admin/editor.html
  if (req.method === 'GET' && (urlPath === '/admin/editor' || urlPath === '/admin/editor/')) {
    const ed = path.join(ctx.WEB_ROOT, 'admin', 'editor.html');
    if (fs.existsSync(ed)) {
      const html = fs.readFileSync(ed);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': html.length,
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return true;
    }
  }

  if (req.method === 'GET' && (urlPath === '/' || urlPath === '/portal' || urlPath === '/portal/')) {
    const portalHtml = path.join(ctx.WEB_ROOT, 'index.html');
    if (fs.existsSync(portalHtml)) {
      const html = fs.readFileSync(portalHtml);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': html.length,
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return true;
    }
  }

  if (req.method === 'GET' && (urlPath === '/admin' || urlPath === '/admin/')) {
    const idx = path.join(ctx.WEB_ROOT, 'admin', 'index.html');
    if (fs.existsSync(idx)) {
      const html = fs.readFileSync(idx);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': html.length,
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return true;
    }
  }

  if (urlPath.startsWith('/api/editor/')) {
    (async () => {
      try {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (req.method === 'GET' && urlPath === '/api/editor/tables') {
          return sendJson(res, 200, { ok: true, tables: gameDb.getTablesMeta() });
        }
        if (req.method === 'GET' && urlPath === '/api/editor/catalog') {
          return sendJson(res, 200, Object.assign({ ok: true }, gameDb.getEffectCatalog()));
        }
        if (req.method === 'GET' && urlPath === '/api/editor/list') {
          const table = u.searchParams.get('table') || 'WEAPON';
          const q = u.searchParams.get('q') || '';
          const sub = u.searchParams.get('sub') || 'all';
          const page = Number(u.searchParams.get('page')) || 1;
          const pageSize = Number(u.searchParams.get('pageSize')) || 40;
          return sendJson(res, 200, Object.assign({ ok: true }, gameDb.listTableSummary(table, q, page, pageSize, sub)));
        }
        if (req.method === 'GET' && urlPath === '/api/editor/record') {
          const table = u.searchParams.get('table') || 'WEAPON';
          const key = u.searchParams.get('key') || '';
          return sendJson(res, 200, Object.assign({ ok: true }, gameDb.getRecord(table, key)));
        }
        if (req.method === 'POST' && urlPath === '/api/editor/record') {
          const body = await readBody(req);
          const result = gameDb.saveRecord(body.table, body.key, body.record);
          catalogCache = null;
          return sendJson(res, 200, result);
        }
        if (req.method === 'POST' && urlPath === '/api/editor/reset-record') {
          const body = await readBody(req);
          const result = gameDb.resetRecord(body.table, body.key);
          catalogCache = null;
          return sendJson(res, 200, result);
        }
        if (req.method === 'POST' && urlPath === '/api/editor/reset-all') {
          catalogCache = null;
          return sendJson(res, 200, gameDb.resetAll());
        }
        return sendJson(res, 404, { ok: false, error: 'Editor endpoint tidak dikenal: ' + urlPath });
      } catch (e) {
        return sendJson(res, 500, { ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (urlPath.startsWith('/api/auth/')) {
    (async () => {
      try {
        if (req.method === 'POST' && urlPath === '/api/auth/login') {
          const body = await readBody(req);
          const result = accountManager.verifyLogin(body.username, body.code);
          return sendJson(res, result.ok ? 200 : 401, result);
        }
        if (req.method === 'GET' && urlPath === '/api/auth/me') {
          const tok = req.headers['x-auth-token'] || u.searchParams.get('token') || '';
          const sess = accountManager.validateToken(tok);
          if (!sess) return sendJson(res, 401, { ok: false, error: 'Belum login atau sesi berakhir.' });
          return sendJson(res, 200, { ok: true, session: sess, account: sess.account });
        }
        if (req.method === 'POST' && urlPath === '/api/auth/logout') {
          const tok = req.headers['x-auth-token'] || (await readBody(req)).token || '';
          return sendJson(res, 200, accountManager.logoutToken(tok));
        }
        return sendJson(res, 404, { ok: false, error: 'Auth endpoint tidak dikenal' });
      } catch (e) {
        return sendJson(res, 500, { ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (!urlPath.startsWith('/api/admin/')) return false;

  if (req.method === 'GET' && urlPath === '/api/admin/character-swf') {
    try {
      const qs = new URL(req.url, 'http://127.0.0.1').searchParams;
      const numOrUndef = k => (qs.has(k) && qs.get(k) !== '' ? Number(qs.get(k)) : undefined);
      const swf = composeCharacterSwf(ctx.WEB_ROOT, {
        bodySet: qs.get('set') || 'set1',
        weapon: qs.get('wpn') || '',
        backItem: qs.get('back') || '',
        hair: qs.get('hair') || '01_0',
        face: qs.get('face') || '01_0',
        gender: Number(qs.get('gender')) || 0,
        x: numOrUndef('x'),
        y: numOrUndef('y'),
        scale: numOrUndef('scale'),
      });
      res.writeHead(200, {
        'Content-Type': 'application/x-shockwave-flash',
        'Content-Length': swf.length,
        'Cache-Control': 'no-store',
      });
      res.end(swf);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Gagal menyusun SWF karakter: ' + (e && e.message ? e.message : String(e)));
    }
    return true;
  }

  if (req.method === 'GET' && urlPath === '/api/admin/icon-swf') {
    try {
      const qs = new URL(req.url, 'http://127.0.0.1').searchParams;
      const rel = String(qs.get('swf') || '').replace(/^\/+/, '');
      const full = path.resolve(ctx.WEB_ROOT, rel);
      if (!full.startsWith(ctx.WEB_ROOT)) { res.writeHead(403); res.end('Forbidden'); return true; }
      const swf = composeIconSwf(full);
      if (!swf) { res.writeHead(404); res.end('Icon not found'); return true; }
      res.writeHead(200, {
        'Content-Type': 'application/x-shockwave-flash',
        'Content-Length': swf.length,
        'Cache-Control': 'public, max-age=3600',
      });
      res.end(swf);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Error: ' + e.message);
    }
    return true;
  }

  (async () => {
    try {
      if (req.method === 'GET' && urlPath === '/api/admin/state') {
        const characters = readJson(CHARS_FILE);
        const friends = readJson(FRIENDS_FILE);
        return sendJson(res, 200, {
          ok: true,
          activeId: ctx.chars.getActiveId(),
          characters,
          friends,
        });
      }

      if (req.method === 'GET' && urlPath === '/api/admin/catalog') {
        return sendJson(res, 200, { ok: true, catalog: buildCatalog(ctx.WEB_ROOT) });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/character') {
        const charObj = await readBody(req);
        const all = readJson(CHARS_FILE);
        let id = String(charObj.character_id || charObj.id || '').trim();
        if (!id) {
          const maxId = Object.keys(all).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
          id = String(maxId + 1);
        }
        charObj.character_id = id;
        charObj.id = id;
        // Normalisasi kantong inventaris ke angka murni (tanpa prefix wpn/set/back/acsy/hair)
        for (const bagKey of ['weapons', 'bodysets', 'backitems', 'accessories', 'hairs']) {
          if (Array.isArray(charObj[bagKey])) {
            const seen = new Set();
            charObj[bagKey] = charObj[bagKey]
              .map(v => String(v || '').trim().replace(/^(wpn|set|back|acsy|hair|item)_?/i, ''))
              .filter(v => v && !seen.has(v) && (seen.add(v), true));
          }
        }
        // Sinkronkan XP agar sesuai dengan Level yang dipilih di Admin Panel
        // (karena normalizeLevel & Formula.getLvByXp menghitung level dari XP!)
        const targetLv = Math.max(1, Number(charObj.level) || 1);
        if (ctx.chars && ctx.chars.getLvByXp && ctx.chars.xpForLevel) {
          if (ctx.chars.getLvByXp(Number(charObj.xp) || 0) !== targetLv) {
            charObj.xp = ctx.chars.xpForLevel(targetLv);
          }
        }
        all[id] = charObj;
        writeJson(CHARS_FILE, all);
        if (ctx.chars && ctx.chars.reloadFromDisk) ctx.chars.reloadFromDisk();
        return sendJson(res, 200, { ok: true, id, character: charObj, characters: all });
      }

      if (req.method === 'DELETE' && urlPath.startsWith('/api/admin/character/')) {
        const id = decodeURIComponent(urlPath.slice('/api/admin/character/'.length));
        const all = readJson(CHARS_FILE);
        if (!all[id]) return sendJson(res, 404, { ok: false, error: 'Karakter tidak ditemukan' });
        delete all[id];
        writeJson(CHARS_FILE, all);
        if (ctx.chars && ctx.chars.reloadFromDisk) ctx.chars.reloadFromDisk();
        return sendJson(res, 200, { ok: true, id, characters: all });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/characters/raw') {
        const payload = await readBody(req);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          return sendJson(res, 400, { ok: false, error: 'Root characters.json harus berupa object' });
        }
        writeJson(CHARS_FILE, payload);
        if (ctx.chars && ctx.chars.reloadFromDisk) ctx.chars.reloadFromDisk();
        return sendJson(res, 200, { ok: true, characters: payload });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/friend') {
        const fObj = await readBody(req);
        const all = readJson(FRIENDS_FILE);
        let id = String(fObj.character_id || fObj.id || '').trim();
        if (!id) {
          const maxId = Object.keys(all).reduce((m, k) => Math.max(m, Number(k) || 9000), 9000);
          id = String(maxId + 1);
        }
        fObj.character_id = id;
        fObj.id = id;
        fObj.source_id = id;
        all[id] = fObj;
        writeJson(FRIENDS_FILE, all);
        return sendJson(res, 200, { ok: true, id, friend: fObj, friends: all });
      }

      if (req.method === 'DELETE' && urlPath.startsWith('/api/admin/friend/')) {
        const id = decodeURIComponent(urlPath.slice('/api/admin/friend/'.length));
        const all = readJson(FRIENDS_FILE);
        if (!all[id]) return sendJson(res, 404, { ok: false, error: 'Teman tidak ditemukan' });
        delete all[id];
        writeJson(FRIENDS_FILE, all);
        return sendJson(res, 200, { ok: true, id, friends: all });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/friends/raw') {
        const payload = await readBody(req);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          return sendJson(res, 400, { ok: false, error: 'Root friends.json harus berupa object' });
        }
        writeJson(FRIENDS_FILE, payload);
        return sendJson(res, 200, { ok: true, friends: payload });
      }

      // ---- World, Bosses, Events, Shops, Village Maps & Music ----
      const listMaps = () => {
        const mapsDir = path.join(ctx.WEB_ROOT, 'cdn', 'swf', 'latest', 'swf', 'maps');
        if (!fs.existsSync(mapsDir)) return [];
        return fs.readdirSync(mapsDir)
          .filter(f => /\.swf$/i.test(f))
          .sort()
          .map(f => ({
            file: f,
            url: '/cdn/swf/latest/swf/maps/' + encodeURIComponent(f),
            size: fs.statSync(path.join(mapsDir, f)).size,
          }));
      };

      if (req.method === 'GET' && urlPath === '/api/admin/world') {
        return sendJson(res, 200, {
          ok: true,
          config: worldConfig.loadConfig(),
          enemies: worldConfig.loadEnemies(),
          maps: listMaps(),
          music: swfMusic.listMusicFiles(),
        });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/world') {
        const body = await readBody(req);
        const saved = worldConfig.saveConfig(body);
        return sendJson(res, 200, { ok: true, config: saved });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/world/reset') {
        const saved = worldConfig.saveConfig(worldConfig.DEFAULT_CONFIG);
        try { swfMusic.applyMusicConfig(saved.music); } catch { /* ignore */ }
        return sendJson(res, 200, { ok: true, config: saved, music: swfMusic.listMusicFiles() });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/maps/upload') {
        const body = await readBody(req);
        const safe = path.basename(String(body.filename || 'custom_map.swf')).replace(/[^a-zA-Z0-9._ -]/g, '_');
        const finalName = /\.swf$/i.test(safe) ? safe : safe + '.swf';
        const buf = Buffer.from(String(body.data || ''), 'base64');
        const sig = buf.slice(0, 3).toString('ascii');
        if (buf.length < 32 || !['FWS', 'CWS', 'ZWS'].includes(sig)) {
          return sendJson(res, 400, { ok: false, error: 'File bukan SWF yang valid (header harus FWS/CWS/ZWS).' });
        }
        const mapsDir = path.join(ctx.WEB_ROOT, 'cdn', 'swf', 'latest', 'swf', 'maps');
        if (!fs.existsSync(mapsDir)) fs.mkdirSync(mapsDir, { recursive: true });
        fs.writeFileSync(path.join(mapsDir, finalName), buf);
        return sendJson(res, 200, { ok: true, file: finalName, maps: listMaps() });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/music/upload') {
        const body = await readBody(req);
        const item = swfMusic.saveUploadedMusic(body.filename, body.data);
        return sendJson(res, 200, { ok: true, item, music: swfMusic.listMusicFiles() });
      }

      if (req.method === 'DELETE' && urlPath.startsWith('/api/admin/music/')) {
        const file = decodeURIComponent(urlPath.slice('/api/admin/music/'.length));
        swfMusic.deleteCustomMusic(file);
        return sendJson(res, 200, { ok: true, music: swfMusic.listMusicFiles() });
      }

      if (req.method === 'POST' && urlPath === '/api/admin/music/apply') {
        const body = await readBody(req);
        const cfg = worldConfig.loadConfig();
        cfg.music = Object.assign({}, cfg.music, body.music || {});
        const saved = worldConfig.saveConfig(cfg);
        const result = swfMusic.applyMusicConfig(saved.music);
        return sendJson(res, 200, { ok: true, config: saved, result, music: swfMusic.listMusicFiles() });
      }

      if (req.method === 'GET' && urlPath === '/api/admin/sidebar') {
        return sendJson(res, 200, Object.assign({ ok: true }, sidebarControl.readSidebarState()));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/sidebar') {
        const body = await readBody(req);
        const result = sidebarControl.applySidebarVisibility(body.showLeft !== false, body.showRight !== false);
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && urlPath === '/api/admin/tooltip-style') {
        const body = await readBody(req);
        const result = tooltipStyle.applyTooltipStyle({
          fontSize: body.fontSize,
          fontFamily: body.fontFamily,
        });
        const cfg = worldConfig.loadConfig();
        cfg.tooltipStyle = { fontSize: result.fontSize, fontFamily: result.fontFamily };
        const saved = worldConfig.saveConfig(cfg);
        return sendJson(res, 200, { ok: true, config: saved, result });
      }

      // ---- CLAN MANAGER ENDPOINTS ----
      if (req.method === 'GET' && urlPath === '/api/admin/clans') {
        return sendJson(res, 200, Object.assign({ ok: true }, clanAdmin.getClanDashboard()));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/clans/save') {
        const body = await readBody(req);
        return sendJson(res, 200, clanAdmin.saveClan(body, ctx.chars));
      }
      if (req.method === 'DELETE' && urlPath.startsWith('/api/admin/clans/')) {
        const id = decodeURIComponent(urlPath.slice('/api/admin/clans/'.length));
        return sendJson(res, 200, clanAdmin.deleteClan(id, ctx.chars));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/clans/member/add') {
        const body = await readBody(req);
        return sendJson(res, 200, clanAdmin.addMemberToClan(body, ctx.chars));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/clans/member/remove') {
        const body = await readBody(req);
        return sendJson(res, 200, clanAdmin.removeMemberFromClan(body, ctx.chars));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/clans/member/role') {
        const body = await readBody(req);
        return sendJson(res, 200, clanAdmin.setMemberRole(body, ctx.chars));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/clans/request/handle') {
        const body = await readBody(req);
        return sendJson(res, 200, clanAdmin.handleClanRequest(body, ctx.chars));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/clans/boost-rep') {
        return sendJson(res, 200, clanAdmin.boostAllClansReputation(ctx.chars));
      }

      // ---- ACCOUNT MANAGER ENDPOINTS (20+ AKUN) ----
      if (req.method === 'GET' && urlPath === '/api/admin/accounts') {
        return sendJson(res, 200, Object.assign({ ok: true }, accountManager.getAccountsDashboard()));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/accounts/save') {
        const body = await readBody(req);
        return sendJson(res, 200, accountManager.saveAccount(body));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/accounts/reset-code') {
        const body = await readBody(req);
        return sendJson(res, 200, accountManager.resetAccountCode(body.id));
      }
      if (req.method === 'POST' && urlPath === '/api/admin/accounts/assign-char') {
        const body = await readBody(req);
        const r = accountManager.attachCharacterToAccount(body.account_id, body.character_id);
        return sendJson(res, 200, Object.assign(r, { dashboard: accountManager.getAccountsDashboard() }));
      }
      if (req.method === 'DELETE' && urlPath.startsWith('/api/admin/accounts/')) {
        const id = decodeURIComponent(urlPath.slice('/api/admin/accounts/'.length));
        return sendJson(res, 200, accountManager.deleteAccount(id));
      }

      return sendJson(res, 404, { ok: false, error: 'Endpoint tidak dikenal: ' + urlPath });
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message || String(e) });
    }
  })();

  return true;
}

module.exports = { handleAdminRequest };
