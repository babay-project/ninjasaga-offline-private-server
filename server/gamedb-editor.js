'use strict';
/**
 * Ninja Saga Full Game Database Editor (data_library_en.swf)
 * Decodes all 16 SystemDataEN tables (WEAPON, SKILL, ENEMY, BACK_ITEM, BODY_SET_BOY,
 * BODY_SET_GIRL, ITEM, ACCESSORY, PET, BLOODLINE_SKILL, SENJUTSU_SKILL, etc.)
 * and recompiles SystemDataEN::cinit (mi=75) back into data_library_en.swf losslessly!
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WEB_ROOT = path.join(__dirname, '..', 'web');
const DL_SWF = path.join(WEB_ROOT, 'cdn', 'swf', 'latest', 'swf', 'language', 'data_library_en.swf');
const DL_ORIG = DL_SWF + '.editor.bak';
const OVERRIDES_FILE = path.join(__dirname, 'game-db-overrides.json');

const EDITABLE_TABLES = [
  'WEAPON',
  'SKILL',
  'ENEMY',
  'BACK_ITEM',
  'BODY_SET_BOY',
  'BODY_SET_GIRL',
  'HAIR',
  'ITEM',
  'ACCESSORY',
  'PET',
  'BLOODLINE_SKILL',
  'SENJUTSU_SKILL',
  'GEAR_SET',
];

let parsedCache = null;
let catalogCache = null;

function readU30(buf, o) {
  let r = 0, s = 0, by;
  for (let i = 0; i < 5; i++) {
    by = buf[o.p++];
    r |= (by & 0x7f) << s;
    if (!(by & 0x80)) break;
    s += 7;
  }
  return r >>> 0;
}

function readS32(buf, o) {
  let r = 0, s = 0, by;
  for (let i = 0; i < 5; i++) {
    by = buf[o.p++];
    r |= (by & 0x7f) << s;
    if (!(by & 0x80)) {
      if (s < 28 && (by & 0x40)) r |= -(1 << (s + 7));
      break;
    }
    s += 7;
  }
  return r | 0;
}

function encU30(v) {
  v = v >>> 0;
  const out = [];
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return Buffer.from(out);
}

function encS32(v) {
  v = v | 0;
  const out = [];
  for (;;) {
    let b = v & 0x7f;
    v >>= 7;
    const done = (v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0);
    if (!done) b |= 0x80;
    out.push(b);
    if (done) break;
  }
  return Buffer.from(out);
}

function ensureBackup() {
  if (!fs.existsSync(DL_ORIG) && fs.existsSync(DL_SWF)) {
    fs.copyFileSync(DL_SWF, DL_ORIG);
  }
}

function readOverrides() {
  try {
    if (fs.existsSync(OVERRIDES_FILE)) return JSON.parse(fs.readFileSync(OVERRIDES_FILE, 'utf8')) || {};
  } catch { /* ignore */ }
  return {};
}

function writeOverrides(obj) {
  fs.writeFileSync(OVERRIDES_FILE, JSON.stringify(obj, null, 2), 'utf8');
}

function parseDataLibrarySwf(swfFile) {
  const rawBuf = fs.readFileSync(swfFile);
  const sig = rawBuf.slice(0, 3).toString('ascii');
  const version = rawBuf[3];
  const body = sig === 'CWS' ? zlib.inflateSync(rawBuf.slice(8)) : rawBuf.slice(8);

  const nbits = body[0] >> 3;
  const headerEnd = Math.ceil((5 + 4 * nbits) / 8) + 4;
  const swfHeader = body.slice(0, headerEnd);

  const tags = [];
  let abcTagIdx = -1;
  let pos = headerEnd;
  while (pos < body.length) {
    const h = body.readUInt16LE(pos);
    pos += 2;
    const code = h >> 6;
    let len = h & 0x3f;
    if (len === 0x3f) {
      len = body.readUInt32LE(pos);
      pos += 4;
    }
    const tagBody = body.slice(pos, pos + len);
    pos += len;
    if (code === 82 && abcTagIdx === -1) abcTagIdx = tags.length;
    tags.push({ code, body: tagBody });
    if (code === 0) break;
  }
  if (abcTagIdx === -1) throw new Error('DoABC tag tidak ditemukan di data_library_en.swf');

  const abcTagBody = tags[abcTagIdx].body;
  const nameEnd = abcTagBody.indexOf(0, 4);
  const abcTagPrefix = abcTagBody.slice(0, nameEnd + 1);
  const abc = abcTagBody.slice(nameEnd + 1);

  const o = { p: 4 }; // skip minor/major (4 bytes)
  const abcVerBytes = abc.slice(0, 4);

  const ints = [0];
  const intCnt = readU30(abc, o);
  for (let i = 1; i < intCnt; i++) ints.push(readS32(abc, o));

  const uints = [0];
  const uintCnt = readU30(abc, o);
  for (let i = 1; i < uintCnt; i++) uints.push(readU30(abc, o));

  const doubles = [0];
  const dblCnt = readU30(abc, o);
  for (let i = 1; i < dblCnt; i++) {
    doubles.push(abc.readDoubleLE(o.p));
    o.p += 8;
  }

  const strs = [''];
  const strCnt = readU30(abc, o);
  for (let i = 1; i < strCnt; i++) {
    const l = readU30(abc, o);
    strs.push(abc.slice(o.p, o.p + l).toString('utf8'));
    o.p += l;
  }

  const midStart = o.p; // start of namespaces .. method_bodies header

  // Parse namespaces & multinames so we know table property names & multiname indices
  const nsCnt = readU30(abc, o);
  for (let i = 1; i < nsCnt; i++) { o.p++; readU30(abc, o); }
  const nssCnt = readU30(abc, o);
  for (let i = 1; i < nssCnt; i++) { const c = readU30(abc, o); for (let j = 0; j < c; j++) readU30(abc, o); }
  const mnCnt = readU30(abc, o);
  const mnName = [''];
  for (let i = 1; i < mnCnt; i++) {
    const k = abc[o.p++];
    if (k === 7 || k === 0x0d) { readU30(abc, o); mnName.push(strs[readU30(abc, o)]); }
    else if (k === 9 || k === 0x0e) { mnName.push(strs[readU30(abc, o)]); readU30(abc, o); }
    else if (k === 0x0f || k === 0x10) { mnName.push(strs[readU30(abc, o)]); }
    else if (k === 0x1b || k === 0x1c) { readU30(abc, o); mnName.push('[]'); }
    else if (k === 0x1d) { readU30(abc, o); const c = readU30(abc, o); for (let j = 0; j < c; j++) readU30(abc, o); mnName.push('Vec'); }
    else mnName.push('*');
  }

  // Skip methods, metadata, instances, classes, scripts
  const skipTraits = () => {
    const tc = readU30(abc, o);
    for (let j = 0; j < tc; j++) {
      readU30(abc, o);
      const tk = abc[o.p++], kind = tk & 0xf;
      if (kind === 0 || kind === 6) { readU30(abc, o); readU30(abc, o); if (readU30(abc, o)) o.p++; }
      else { readU30(abc, o); readU30(abc, o); }
      if (tk & 0x40) { const x = readU30(abc, o); for (let k = 0; k < x; k++) readU30(abc, o); }
    }
  };
  const mCnt = readU30(abc, o);
  for (let i = 0; i < mCnt; i++) {
    const pc = readU30(abc, o); readU30(abc, o);
    for (let j = 0; j < pc; j++) readU30(abc, o);
    readU30(abc, o);
    const fl = abc[o.p++];
    if (fl & 8) { const oc = readU30(abc, o); for (let j = 0; j < oc; j++) { readU30(abc, o); o.p++; } }
    if (fl & 0x80) { for (let j = 0; j < pc; j++) readU30(abc, o); }
  }
  const mdCnt = readU30(abc, o);
  for (let i = 0; i < mdCnt; i++) { readU30(abc, o); const ic = readU30(abc, o); for (let j = 0; j < ic; j++) { readU30(abc, o); readU30(abc, o); } }
  const cCnt = readU30(abc, o);
  for (let i = 0; i < cCnt; i++) {
    readU30(abc, o); readU30(abc, o);
    const fl = abc[o.p++]; if (fl & 8) readU30(abc, o);
    const ic = readU30(abc, o); for (let j = 0; j < ic; j++) readU30(abc, o);
    readU30(abc, o); skipTraits();
  }
  for (let i = 0; i < cCnt; i++) { readU30(abc, o); skipTraits(); }
  const scCnt = readU30(abc, o);
  for (let i = 0; i < scCnt; i++) { readU30(abc, o); skipTraits(); }

  const mbCnt = readU30(abc, o);
  let targetMbStart = -1, targetMbEnd = -1, targetMeta = null, codeBuf = null;
  for (let i = 0; i < mbCnt; i++) {
    const mbStart = o.p;
    const mi = readU30(abc, o);
    const maxStack = readU30(abc, o);
    const localCount = readU30(abc, o);
    const initScope = readU30(abc, o);
    const maxScope = readU30(abc, o);
    const cl = readU30(abc, o);
    const cStart = o.p;
    o.p += cl;
    const ec = readU30(abc, o);
    for (let j = 0; j < ec; j++) { for (let k = 0; k < 5; k++) readU30(abc, o); }
    skipTraits();
    const mbEnd = o.p;
    if (mi === 75) {
      targetMbStart = mbStart;
      targetMbEnd = mbEnd;
      targetMeta = { mi, maxStack, localCount, initScope, maxScope };
      codeBuf = abc.slice(cStart, cStart + cl);
      break;
    }
  }
  if (!codeBuf) throw new Error('Method body mi=75 (SystemDataEN::cinit) tidak ditemukan');

  // Decode mi=75 bytecode into ordered list of { propMn, propName, initOp, value }
  const stack = [];
  const tableOrder = [];
  const tables = {};
  const co = { p: 0 };
  while (co.p < codeBuf.length) {
    const op = codeBuf[co.p++];
    if (op === 0xd0 || op === 0x30 || op === 0x47 || op === 0x02) continue;
    if (op === 0x20) stack.push(null);
    else if (op === 0x21) stack.push(undefined);
    else if (op === 0x24) { const v = codeBuf[co.p++]; stack.push(v >= 128 ? v - 256 : v); }
    else if (op === 0x25) { stack.push(readS32(codeBuf, co)); }
    else if (op === 0x26) stack.push(true);
    else if (op === 0x27) stack.push(false);
    else if (op === 0x2c) stack.push(strs[readU30(codeBuf, co)]);
    else if (op === 0x2d) stack.push(ints[readU30(codeBuf, co)]);
    else if (op === 0x2e) stack.push(uints[readU30(codeBuf, co)]);
    else if (op === 0x2f) stack.push(doubles[readU30(codeBuf, co)]);
    else if (op === 0x5d || op === 0x5e) {
      const fmn = readU30(codeBuf, co);
      stack.push({ __scopeOp: op, __scopeMn: fmn });
    } else if (op === 0x55) {
      const cnt = readU30(codeBuf, co);
      const obj = {};
      const pairs = stack.splice(stack.length - cnt * 2, cnt * 2);
      for (let i = 0; i < pairs.length; i += 2) obj[pairs[i]] = pairs[i + 1];
      stack.push(obj);
    } else if (op === 0x56) {
      const cnt = readU30(codeBuf, co);
      stack.push(stack.splice(stack.length - cnt, cnt));
    } else if (op === 0x68 || op === 0x61) {
      const pmn = readU30(codeBuf, co);
      const val = stack.pop();
      const sc = stack.pop();
      const name = mnName[pmn];
      tableOrder.push({ name, propMn: pmn, initOp: op, scopeOp: sc.__scopeOp, scopeMn: sc.__scopeMn });
      tables[name] = val;
    } else {
      throw new Error('Unexpected opcode 0x' + op.toString(16) + ' at ' + (co.p - 1));
    }
  }

  return {
    version,
    swfHeader,
    tags,
    abcTagIdx,
    abcTagPrefix,
    abcVerBytes,
    ints,
    uints,
    doubles,
    strs,
    abcMiddle: abc.slice(midStart, targetMbStart),
    abcAfter: abc.slice(targetMbEnd),
    targetMeta,
    tableOrder,
    tables,
  };
}

function loadDatabase(forceReload = false) {
  ensureBackup();
  if (parsedCache && !forceReload) return parsedCache;
  parsedCache = parseDataLibrarySwf(DL_SWF);
  return parsedCache;
}

function compileAndWrite(db) {
  // Build lookup maps from existing constant pools (NEVER modify existing indices 1..N-1!)
  const ints = db.ints.slice();
  const intMap = new Map();
  for (let i = 1; i < ints.length; i++) if (!intMap.has(ints[i])) intMap.set(ints[i], i);

  const doubles = db.doubles.slice();
  const dblMap = new Map();
  for (let i = 1; i < doubles.length; i++) if (!dblMap.has(doubles[i])) dblMap.set(doubles[i], i);

  const strs = db.strs.slice();
  const strMap = new Map();
  for (let i = 1; i < strs.length; i++) if (!strMap.has(strs[i])) strMap.set(strs[i], i);

  const getStrIdx = (s) => {
    const str = String(s);
    let idx = strMap.get(str);
    if (idx === undefined) {
      idx = strs.length;
      strs.push(str);
      strMap.set(str, idx);
    }
    return idx;
  };
  const getIntIdx = (n) => {
    const v = n | 0;
    let idx = intMap.get(v);
    if (idx === undefined) {
      idx = ints.length;
      ints.push(v);
      intMap.set(v, idx);
    }
    return idx;
  };
  const getDblIdx = (n) => {
    let idx = dblMap.get(n);
    if (idx === undefined) {
      idx = doubles.length;
      doubles.push(n);
      dblMap.set(n, idx);
    }
    return idx;
  };

  // Emit bytecode for mi=75 (SystemDataEN::cinit)
  const chunks = [Buffer.from([0xd0, 0x30])]; // getlocal0; pushscope

  let curDepth = 0;
  let maxDepth = db.targetMeta.maxStack || 10;

  const pushVal = (v) => {
    if (v === null) {
      chunks.push(Buffer.from([0x20]));
      curDepth++;
    } else if (v === undefined) {
      chunks.push(Buffer.from([0x21]));
      curDepth++;
    } else if (v === true) {
      chunks.push(Buffer.from([0x26]));
      curDepth++;
    } else if (v === false) {
      chunks.push(Buffer.from([0x27]));
      curDepth++;
    } else if (typeof v === 'number') {
      if (Number.isInteger(v) && v >= -128 && v <= 127) {
        chunks.push(Buffer.from([0x24, v & 0xff]));
      } else if (Number.isInteger(v) && v >= -2147483648 && v <= 2147483647) {
        chunks.push(Buffer.from([0x2d]), encU30(getIntIdx(v)));
      } else {
        chunks.push(Buffer.from([0x2f]), encU30(getDblIdx(v)));
      }
      curDepth++;
    } else if (typeof v === 'string') {
      chunks.push(Buffer.from([0x2c]), encU30(getStrIdx(v)));
      curDepth++;
    } else if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) pushVal(v[i]);
      chunks.push(Buffer.from([0x56]), encU30(v.length));
      curDepth = curDepth - v.length + 1;
    } else if (typeof v === 'object') {
      const keys = Object.keys(v);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        chunks.push(Buffer.from([0x2c]), encU30(getStrIdx(k)));
        curDepth++;
        if (curDepth > maxDepth) maxDepth = curDepth;
        pushVal(v[k]);
      }
      chunks.push(Buffer.from([0x55]), encU30(keys.length));
      curDepth = curDepth - keys.length * 2 + 1;
    } else {
      chunks.push(Buffer.from([0x20]));
      curDepth++;
    }
    if (curDepth > maxDepth) maxDepth = curDepth;
  };

  for (const t of db.tableOrder) {
    chunks.push(Buffer.from([t.scopeOp]), encU30(t.scopeMn));
    curDepth++;
    if (curDepth > maxDepth) maxDepth = curDepth;
    pushVal(db.tables[t.name]);
    chunks.push(Buffer.from([t.initOp]), encU30(t.propMn));
    curDepth -= 2;
  }
  chunks.push(Buffer.from([0x47])); // returnvoid

  const newCode = Buffer.concat(chunks);

  // Rebuild constant pools
  const poolParts = [db.abcVerBytes];
  poolParts.push(encU30(ints.length));
  for (let i = 1; i < ints.length; i++) poolParts.push(encS32(ints[i]));

  poolParts.push(encU30(db.uints.length));
  for (let i = 1; i < db.uints.length; i++) poolParts.push(encU30(db.uints[i]));

  poolParts.push(encU30(doubles.length));
  for (let i = 1; i < doubles.length; i++) {
    const dbuf = Buffer.alloc(8);
    dbuf.writeDoubleLE(doubles[i], 0);
    poolParts.push(dbuf);
  }

  poolParts.push(encU30(strs.length));
  for (let i = 1; i < strs.length; i++) {
    const sb = Buffer.from(strs[i], 'utf8');
    poolParts.push(encU30(sb.length), sb);
  }

  const newMb = Buffer.concat([
    encU30(db.targetMeta.mi),
    encU30(maxDepth + 2),
    encU30(db.targetMeta.localCount),
    encU30(db.targetMeta.initScope),
    encU30(db.targetMeta.maxScope),
    encU30(newCode.length),
    newCode,
    encU30(0),
    encU30(0),
  ]);

  const newAbc = Buffer.concat([...poolParts, db.abcMiddle, newMb, db.abcAfter]);
  const newAbcTagBody = Buffer.concat([db.abcTagPrefix, newAbc]);

  // Rebuild SWF tags
  const swfParts = [db.swfHeader];
  for (let i = 0; i < db.tags.length; i++) {
    const t = db.tags[i];
    const tBody = i === db.abcTagIdx ? newAbcTagBody : t.body;
    if (tBody.length >= 0x3f || t.code === 82) {
      const hdr = Buffer.alloc(6);
      hdr.writeUInt16LE((t.code << 6) | 0x3f, 0);
      hdr.writeUInt32LE(tBody.length, 2);
      swfParts.push(hdr, tBody);
    } else {
      const hdr = Buffer.alloc(2);
      hdr.writeUInt16LE((t.code << 6) | tBody.length, 0);
      swfParts.push(hdr, tBody);
    }
  }

  const uncompressedBody = Buffer.concat(swfParts);
  const fullUncompressedLen = 8 + uncompressedBody.length;
  const comp = zlib.deflateSync(uncompressedBody);
  const out = Buffer.alloc(8 + comp.length);
  out.write('CWS', 0, 'ascii');
  out[3] = db.version;
  out.writeUInt32LE(fullUncompressedLen, 4);
  comp.copy(out, 8);

  fs.writeFileSync(DL_SWF, out);

  // Update cached pools
  db.ints = ints;
  db.doubles = doubles;
  db.strs = strs;
  db.tags[db.abcTagIdx] = { code: 82, body: newAbcTagBody };
  db.targetMeta.maxStack = maxDepth + 2;

  return { bytes: out.length, codeBytes: newCode.length };
}

function classifySubCategory(tableName, key, rec) {
  const name = String(rec.name || '');
  const desc = String(rec.description || '');
  const hay = (name + ' ' + desc).toLowerCase();

  if (tableName === 'SKILL') {
    const t = String(rec.type || '').toLowerCase();
    if (['fire', 'wind', 'water', 'earth', 'lightning', 'taijutsu', 'genjutsu'].includes(t)) return t;
    return 'other';
  }
  if (tableName === 'ENEMY') {
    const hp = Array.isArray(rec.max_hp) && rec.max_hp[0] ? Number(rec.max_hp[0].x) || 0 : 0;
    return hp >= 10000 ? 'boss' : 'normal';
  }
  if (['WEAPON', 'BACK_ITEM', 'BODY_SET_BOY', 'BODY_SET_GIRL', 'HAIR', 'ACCESSORY'].includes(tableName)) {
    if (name.includes('[SW]')) return 'sw';
    if (name.includes('[NZ]')) return 'nz';
    if (name.includes('[NSG]')) return 'nsg';
    if (/\bshadow\s*war\b|\bshadow\s+reward\b/i.test(hay)) return 'shadow_war';
    if (/\bclan\b|\bs\d{1,2}\b|\bseason\s*\d+\b|\bcrew\b/i.test(hay) || (Number(rec.prestige) || 0) > 0) return 'clan';
    if (/\bhunting\b|\bboss\b|\beudemon\b|\bforge\b|\bdragon\b|\bgasha|\bminotaur|\bcerberus|\bgriffin|\bkimi|\bexam\b|\btutor\b|\bchunin\b|\bjounin\b/i.test(hay)) return 'hunting';
    if (/\bevent\b|\bhalloween\b|\bchristmas\b|\bxmas\b|\beaster\b|\bvalentine\b|\banniversary\b|\bsummer\b|\bnew\s*year\b|\bfestival\b|\blunar\b|\bhanami\b|\bthanksgiving\b|\bwinter\b|\bspring\b|\bautumn\b|\bfather|\bmother|\bapril\b|\b20\d\d\b/i.test(hay)) return 'event';
    return 'ori';
  }
  return 'all';
}

function listTableSummary(tableName, query = '', page = 1, pageSize = 40, sub = 'all') {
  const db = loadDatabase();
  const tbl = db.tables[tableName];
  if (!tbl || typeof tbl !== 'object') throw new Error('Tabel tidak ditemukan: ' + tableName);
  const overrides = readOverrides();
  const tblOv = overrides[tableName] || {};

  const q = String(query || '').trim().toLowerCase();
  const activeSub = String(sub || 'all').trim().toLowerCase();
  const subCounts = { all: 0, modified: 0 };
  const rows = [];
  for (const [key, rec] of Object.entries(tbl)) {
    if (!rec || typeof rec !== 'object') continue;
    const isMod = Boolean(tblOv[key]);
    const cat = classifySubCategory(tableName, key, rec);
    subCounts.all++;
    if (isMod) subCounts.modified++;
    if (cat && cat !== 'all') subCounts[cat] = (subCounts[cat] || 0) + 1;

    if (activeSub === 'modified' && !isMod) continue;
    if (activeSub !== 'all' && activeSub !== 'modified' && cat !== activeSub) continue;

    const name = String(rec.name || '');
    const desc = String(rec.description || '');
    const effStr = JSON.stringify(rec.effect || '').toLowerCase();
    if (q && !key.toLowerCase().includes(q) && !name.toLowerCase().includes(q) && !desc.toLowerCase().includes(q) && !effStr.includes(q)) {
      continue;
    }
    const hp = Array.isArray(rec.max_hp) && rec.max_hp[0] ? rec.max_hp[0].x : undefined;
    const cp = Array.isArray(rec.max_cp) && rec.max_cp[0] ? rec.max_cp[0].x : rec.cp;
    const spd = Array.isArray(rec.speed) && rec.speed[0] ? rec.speed[0].x : rec.agility;
    rows.push({
      key,
      id: rec.id || key,
      name,
      level: rec.level,
      damage: rec.damage,
      cp,
      hp,
      speed: spd,
      cooldown: rec.cooldown,
      gold: rec.gold,
      crystal: rec.crystal != null ? rec.crystal : rec.token,
      type: rec.type,
      sub: cat,
      modified: isMod,
    });
  }

  // Sort numeric ID
  rows.sort((a, b) => {
    const na = Number(String(a.key).replace(/\D+/g, '')) || 0;
    const nb = Number(String(b.key).replace(/\D+/g, '')) || 0;
    return na - nb;
  });

  const total = rows.length;
  const p = Math.max(1, Number(page) || 1);
  const ps = Math.max(1, Math.min(200, Number(pageSize) || 40));
  const items = rows.slice((p - 1) * ps, p * ps);
  return { table: tableName, sub: activeSub, subCounts, total, page: p, pageSize: ps, pages: Math.max(1, Math.ceil(total / ps)), items };
}

function getRecord(tableName, key) {
  const db = loadDatabase();
  const tbl = db.tables[tableName];
  if (!tbl || !tbl[key]) throw new Error(`Record ${tableName}.${key} tidak ditemukan`);
  const overrides = readOverrides();
  return {
    table: tableName,
    key,
    record: tbl[key],
    modified: Boolean(overrides[tableName] && overrides[tableName][key]),
  };
}

function sanitizeRecord(tableName, orig, rec) {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
    throw new Error('Record harus berupa object JSON yang valid');
  }
  const out = Object.assign({}, rec);

  // Preserve critical identity / asset linkage fields if accidentally cleared
  for (const k of ['id', 'skill_id', 'dbid', 'swfName', 'swf_name', 'clsName']) {
    if (orig[k] !== undefined && (out[k] === undefined || out[k] === null || out[k] === '')) {
      out[k] = orig[k];
    }
  }

  const cleanEffectEntry = e => {
    if (!e || typeof e !== 'object') return null;
    const t = String(e.type || '').trim();
    if (!t) return null;
    const cleaned = Object.assign({}, e, { type: t });
    if (cleaned.amount !== undefined) cleaned.amount = Number(cleaned.amount) || 0;
    if (cleaned.duration !== undefined) cleaned.duration = Number(cleaned.duration) || 0;
    if (cleaned.chance !== undefined) cleaned.chance = Number(cleaned.chance) || 0;
    if (cleaned.hit_num !== undefined) cleaned.hit_num = Number(cleaned.hit_num) || 0;
    return cleaned;
  };

  if (tableName === 'WEAPON' || tableName === 'BACK_ITEM' || tableName === 'ACCESSORY' || tableName === 'GEAR_SET') {
    const arr = Array.isArray(out.effect)
      ? out.effect
      : (out.effect && typeof out.effect === 'object' ? [out.effect] : []);
    out.effect = arr.map(cleanEffectEntry).filter(Boolean);
    for (const nk of ['damage', 'agility', 'dodge', 'critical', 'level', 'rarity', 'gold', 'token', 'crystal', 'prestige', 'pvp_point', 'merit']) {
      if (out[nk] !== undefined) out[nk] = Number(out[nk]) || 0;
    }
  } else if (tableName === 'SKILL') {
    // SKILL.effect MUST be a single object or null (never an array!)
    if (Array.isArray(out.effect)) {
      out.effect = cleanEffectEntry(out.effect[0]);
    } else if (out.effect && typeof out.effect === 'object') {
      out.effect = cleanEffectEntry(out.effect);
    } else {
      out.effect = null;
    }
    if (out.extra_effect && typeof out.extra_effect === 'object') {
      out.extra_effect = cleanEffectEntry(Array.isArray(out.extra_effect) ? out.extra_effect[0] : out.extra_effect);
    }
    for (const nk of ['damage', 'cp', 'cooldown', 'level', 'rarity', 'gold', 'crystal', 'prestige', 'pvp_point', 'merit', 'target', 'effect_nature', 'skill_hit_num', 'skill_hit_chance']) {
      if (out[nk] !== undefined) out[nk] = Number(out[nk]) || 0;
    }
  } else if (tableName === 'BLOODLINE_SKILL' || tableName === 'SENJUTSU_SKILL') {
    if (Array.isArray(out.effect)) {
      out.effect = out.effect.map((lv, idx) => {
        if (!lv || typeof lv !== 'object') return lv;
        const row = Object.assign({}, lv);
        row.skill_level = Number(row.skill_level) || (idx + 1);
        if (row.skill_cp !== undefined) row.skill_cp = Number(row.skill_cp) || 0;
        if (row.skill_sp !== undefined) row.skill_sp = Number(row.skill_sp) || 0;
        if (row.skill_damage !== undefined) row.skill_damage = Number(row.skill_damage) || 0;
        for (const s of [1, 2, 3]) {
          if (row[`effect_type_${s}`] !== undefined) row[`effect_type_${s}`] = String(row[`effect_type_${s}`] || '').trim();
          if (row[`duration_${s}`] !== undefined) row[`duration_${s}`] = Number(row[`duration_${s}`]) || 0;
          if (row[`effect_target_${s}`] !== undefined) row[`effect_target_${s}`] = Number(row[`effect_target_${s}`]) || 0;
          if (row[`effect_amount_${s}`] !== undefined) row[`effect_amount_${s}`] = Number(row[`effect_amount_${s}`]) || 0;
          if (row[`effect_chancetohit_${s}`] !== undefined) row[`effect_chancetohit_${s}`] = Number(row[`effect_chancetohit_${s}`]) || 0;
          if (row[`effect_chancetoeffect_${s}`] !== undefined) row[`effect_chancetoeffect_${s}`] = Number(row[`effect_chancetoeffect_${s}`]) || 0;
        }
        return row;
      });
    }
    for (const nk of ['cooldown', 'rarity', 'hit_num', 'hit_chance']) {
      if (out[nk] !== undefined) out[nk] = Number(out[nk]) || 0;
    }
  } else if (tableName === 'PET') {
    for (const nk of ['attack_rate', 'defend_rate', 'support_rate', 'ep_max', 'gold', 'token']) {
      if (out[nk] !== undefined) out[nk] = Number(out[nk]) || 0;
    }
    if (Array.isArray(out.skill)) {
      out.skill = out.skill.map(sk => {
        if (!sk || typeof sk !== 'object') return sk;
        const s = Object.assign({}, sk);
        s.level = Number(s.level) || 1;
        s.damageBonus = Number(s.damageBonus) || 0;
        s.cooldown = Number(s.cooldown) || 0;
        s.skill_cp = Number(s.skill_cp) || 0;
        if (Array.isArray(s.effect)) {
          const cleaned = s.effect.map(cleanEffectEntry).filter(Boolean);
          s.effect = cleaned.length ? cleaned : [{ type: 'no effect' }];
        }
        return s;
      });
    }
  } else if (tableName === 'ENEMY') {
    for (const nk of ['level', 'minLevel', 'maxLevel', 'gold', 'xp']) {
      if (out[nk] !== undefined) out[nk] = Number(out[nk]) || 0;
    }
    if (Array.isArray(out.skill)) {
      out.skill = out.skill.map(sk => {
        if (!sk || typeof sk !== 'object') return sk;
        const s = Object.assign({}, sk);
        s.cooldown = Number(s.cooldown) || 0;
        s.priority = Number(s.priority) || 0;
        if (Array.isArray(s.damage) && s.damage[0]) {
          s.damage[0].x = Number(s.damage[0].x) || 0;
          if (s.damage[0].y !== undefined) s.damage[0].y = Number(s.damage[0].y) || 0;
          if (s.damage[0].z !== undefined) s.damage[0].z = Number(s.damage[0].z) || 0;
        }
        if (Array.isArray(s.effect)) {
          s.effect = s.effect.map(cleanEffectEntry).filter(Boolean);
          if (s.effect.length === 0) delete s.effect;
        } else if (s.effect === null) {
          delete s.effect;
        }
        return s;
      });
    }
  } else if (tableName === 'ITEM') {
    if (typeof out.effect !== 'string') out.effect = String(out.effect || '');
    for (const nk of ['amount', 'duration', 'level', 'rarity', 'gold', 'crystal', 'prestige', 'pvp_point', 'merit']) {
      if (out[nk] !== undefined) out[nk] = Number(out[nk]) || 0;
    }
  }

  return out;
}

function saveRecord(tableName, key, newRecord) {
  const db = loadDatabase();
  const tbl = db.tables[tableName];
  if (!tbl || !tbl[key]) throw new Error(`Record ${tableName}.${key} tidak ditemukan`);
  const safeRecord = sanitizeRecord(tableName, tbl[key], newRecord);
  tbl[key] = safeRecord;
  const overrides = readOverrides();
  overrides[tableName] = overrides[tableName] || {};
  overrides[tableName][key] = safeRecord;
  writeOverrides(overrides);
  const compiled = compileAndWrite(db);
  return { ok: true, table: tableName, key, record: safeRecord, compiled };
}

function resetRecord(tableName, key) {
  ensureBackup();
  const origDb = parseDataLibrarySwf(DL_ORIG);
  if (!origDb.tables[tableName] || !origDb.tables[tableName][key]) {
    throw new Error(`Original ${tableName}.${key} tidak ditemukan`);
  }
  const db = loadDatabase();
  db.tables[tableName][key] = origDb.tables[tableName][key];
  const overrides = readOverrides();
  if (overrides[tableName]) {
    delete overrides[tableName][key];
    if (Object.keys(overrides[tableName]).length === 0) delete overrides[tableName];
  }
  writeOverrides(overrides);
  const compiled = compileAndWrite(db);
  return { ok: true, table: tableName, key, record: db.tables[tableName][key], compiled };
}

function resetAll() {
  ensureBackup();
  fs.copyFileSync(DL_ORIG, DL_SWF);
  writeOverrides({});
  parsedCache = null;
  catalogCache = null;
  loadDatabase(true);
  return { ok: true };
}

function getEffectCatalog() {
  if (catalogCache) return catalogCache;
  const db = loadDatabase();

  const collect = (map, rawType, sample) => {
    const t = String(rawType || '').trim();
    if (!t || t === '0' || t === 'none') return;
    if (!map.has(t)) {
      map.set(t, { type: t, count: 0, sample });
    }
    map.get(t).count++;
  };
  const toSorted = map => [...map.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));

  const catalogs = {};
  const enums = {
    weaponAnimations: new Set(),
    skillTypes: new Set(),
    skillPosTypes: new Set(),
    petActions: new Set(),
    petAnimations: new Set(),
    petPosTypes: new Set(),
    enemyAnimations: new Set(),
    enemyPosTypes: new Set(),
  };

  for (const tn of ['WEAPON', 'BACK_ITEM', 'ACCESSORY', 'GEAR_SET']) {
    const m = new Map();
    for (const r of Object.values(db.tables[tn] || {})) {
      if (!r) continue;
      if (tn === 'WEAPON' && r.animation) enums.weaponAnimations.add(String(r.animation).trim());
      const list = Array.isArray(r.effect) ? r.effect : (r.effect && typeof r.effect === 'object' ? [r.effect] : []);
      for (const e of list) {
        if (e && e.type) {
          collect(m, e.type, { amount: Number(e.amount) || 0, chance: Number(e.chance) || 100, duration: Number(e.duration) || 0 });
        }
      }
    }
    catalogs[tn] = toSorted(m);
  }

  // SKILL
  {
    const m = new Map();
    for (const r of Object.values(db.tables.SKILL || {})) {
      if (!r) continue;
      if (r.type) enums.skillTypes.add(String(r.type).trim());
      if (r.posType) enums.skillPosTypes.add(String(r.posType).trim());
      if (r.effect && typeof r.effect === 'object' && r.effect.type) {
        collect(m, r.effect.type, { amount: Number(r.effect.amount) || 0, duration: Number(r.effect.duration) || 0 });
      }
      if (r.extra_effect && typeof r.extra_effect === 'object' && r.extra_effect.type) {
        collect(m, r.extra_effect.type, { amount: Number(r.extra_effect.amount) || 0, duration: Number(r.extra_effect.duration) || 0 });
      }
    }
    catalogs.SKILL = toSorted(m);
  }

  // PET_SKILL
  {
    const m = new Map();
    for (const p of Object.values(db.tables.PET || {})) {
      if (!p || !Array.isArray(p.skill)) continue;
      for (const sk of p.skill) {
        if (!sk) continue;
        if (sk.action) enums.petActions.add(String(sk.action).trim());
        if (sk.animation) enums.petAnimations.add(String(sk.animation).trim());
        if (sk.posType) enums.petPosTypes.add(String(sk.posType).trim());
        if (Array.isArray(sk.effect)) {
          for (const e of sk.effect) {
            if (e && e.type) collect(m, e.type, { amount: Number(e.amount) || 0, duration: Number(e.duration) || 0 });
          }
        }
      }
    }
    catalogs.PET_SKILL = toSorted(m);
  }

  // ENEMY_SKILL
  {
    const m = new Map();
    for (const en of Object.values(db.tables.ENEMY || {})) {
      if (!en || !Array.isArray(en.skill)) continue;
      for (const sk of en.skill) {
        if (!sk) continue;
        if (sk.animation) enums.enemyAnimations.add(String(sk.animation).trim());
        if (sk.posType) enums.enemyPosTypes.add(String(sk.posType).trim());
        if (Array.isArray(sk.effect)) {
          for (const e of sk.effect) {
            if (e && e.type) collect(m, e.type, { amount: Number(e.amount) || 0, duration: Number(e.duration) || 0 });
          }
        }
      }
    }
    catalogs.ENEMY_SKILL = toSorted(m);
  }

  // BLOODLINE_SKILL & SENJUTSU_SKILL
  for (const tn of ['BLOODLINE_SKILL', 'SENJUTSU_SKILL']) {
    const m = new Map();
    for (const r of Object.values(db.tables[tn] || {})) {
      if (!r || !Array.isArray(r.effect)) continue;
      for (const lv of r.effect) {
        if (!lv || typeof lv !== 'object') continue;
        for (const s of [1, 2, 3]) {
          const t = lv[`effect_type_${s}`];
          if (t) {
            collect(m, t, {
              amount: Number(lv[`effect_amount_${s}`]) || 0,
              duration: Number(lv[`duration_${s}`]) || 0,
              target: Number(lv[`effect_target_${s}`]) || 1,
              chance: Number(lv[`effect_chancetoeffect_${s}`]) || 100,
            });
          }
        }
      }
    }
    catalogs[tn] = toSorted(m);
  }

  // ITEM
  {
    const m = new Map();
    for (const r of Object.values(db.tables.ITEM || {})) {
      if (r && typeof r.effect === 'string' && r.effect.trim()) {
        collect(m, r.effect, { amount: Number(r.amount) || 0, duration: Number(r.duration) || 0 });
      }
    }
    catalogs.ITEM = toSorted(m);
  }

  catalogCache = {
    effects: catalogs,
    enums: {
      weaponAnimations: [...enums.weaponAnimations].sort(),
      skillTypes: [...enums.skillTypes].sort(),
      skillPosTypes: [...enums.skillPosTypes].sort(),
      petActions: [...enums.petActions].sort(),
      petAnimations: [...enums.petAnimations].sort(),
      petPosTypes: [...enums.petPosTypes].sort(),
      enemyAnimations: [...enums.enemyAnimations].sort(),
      enemyPosTypes: [...enums.enemyPosTypes].sort(),
    },
  };
  return catalogCache;
}

function getTablesMeta() {
  const db = loadDatabase();
  const overrides = readOverrides();
  return EDITABLE_TABLES.filter(t => db.tables[t]).map(t => ({
    name: t,
    count: Object.keys(db.tables[t] || {}).length,
    modifiedCount: Object.keys(overrides[t] || {}).length,
  }));
}

module.exports = {
  EDITABLE_TABLES,
  loadDatabase,
  getTablesMeta,
  getEffectCatalog,
  listTableSummary,
  getRecord,
  saveRecord,
  resetRecord,
  resetAll,
};
