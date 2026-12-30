'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DEF_TAGS = new Set([2, 6, 7, 10, 11, 14, 20, 21, 22, 32, 33, 34, 35, 36, 37, 39, 46, 48, 60, 75, 83, 84, 90]);
const SKIP_PART_TAGS = new Set([0, 1, 4, 5, 9, 26, 28, 43, 69, 70, 76, 77, 82, 86]);

// Slot character IDs inside StaticFullBody (186) & Head (44) of action_base.swf
const PART_TO_SLOT = {
  back_hair: 5,
  right_upper_arm: 8,
  right_lower_arm: 11,
  right_hand: 14,
  right_shoe: 17,
  right_upper_leg: 20,
  right_lower_leg: 23,
  left_upper_leg: 26,
  left_shoe: 29,
  left_lower_leg: 32,
  lower_body: 35,
  skirt: 37,
  upper_body: 40,
  face: 42,
  hair: 43,
  left_upper_arm: 47,
  weapon: 50,
  left_hand: 56,
  left_lower_arm: 53,
};
const REPLACED_SLOTS = new Set([4, ...Object.values(PART_TO_SLOT)]);

let swfNameMapCache = null;

function buildSwfNameMap(webRoot) {
  if (swfNameMapCache) return swfNameMapCache;
  const map = {};
  try {
    const dlPath = path.join(webRoot, 'cdn', 'swf', 'latest', 'swf', 'language', 'data_library_en.swf');
    const raw = fs.readFileSync(dlPath);
    const body = raw.slice(0, 3).toString() === 'CWS' ? zlib.inflateSync(raw.slice(8)) : raw.slice(8);
    const str = body.toString('latin1');
    // Match setNNNN ... set_MMMM_G
    const reSet = /set(\d{1,4})[\s\S]{1,120}?(set_\d+_[01])/g;
    let m;
    while ((m = reSet.exec(str)) !== null) {
      if (!map['set' + m[1]]) map['set' + m[1]] = m[2];
    }
    const reWpn = /wpn(\d{1,4})[\s\S]{1,120}?(wpn_\d+)/g;
    while ((m = reWpn.exec(str)) !== null) {
      if (!map['wpn' + m[1]]) map['wpn' + m[1]] = m[2];
    }
    const reBack = /back(\d{1,4})[\s\S]{1,120}?(back_\d+)/g;
    while ((m = reBack.exec(str)) !== null) {
      if (!map['back' + m[1]]) map['back' + m[1]] = m[2];
    }
  } catch { /* fallback to direct filename */ }
  swfNameMapCache = map;
  return map;
}

function resolveItemSwf(webRoot, kind, rawId, gender) {
  const itemsDir = path.join(webRoot, 'cdn', 'swf', 'latest', 'swf', 'items');
  if (!rawId) return null;
  const g = Number(gender) === 1 ? 1 : 0;

  if (kind === 'hair') {
    const clean = String(rawId).replace(/^hair_?/, '').replace(/\.swf$/, '');
    const p1 = path.join(itemsDir, `hair_${clean}.swf`);
    if (fs.existsSync(p1)) return p1;
    const p2 = path.join(itemsDir, `hair_01_${g}.swf`);
    return fs.existsSync(p2) ? p2 : null;
  }
  if (kind === 'face') {
    const clean = String(rawId).replace(/^face_?/, '').replace(/\.swf$/, '');
    const p1 = path.join(itemsDir, `face_${clean}.swf`);
    if (fs.existsSync(p1)) return p1;
    const p2 = path.join(itemsDir, `face_01_${g}.swf`);
    return fs.existsSync(p2) ? p2 : null;
  }

  const num = String(rawId).replace(/^(set|wpn|back)_?/, '').replace(/\.swf$/, '');
  const pad = num.length === 1 ? '0' + num : num;
  const key = kind + num;
  const map = buildSwfNameMap(webRoot);
  const candidates = [];
  if (map[key]) candidates.push(map[key] + '.swf');
  if (kind === 'set') {
    candidates.push(`set_${num}_${g}.swf`, `set_${pad}_${g}.swf`, `set_01_${g}.swf`);
  } else if (kind === 'wpn') {
    candidates.push(`wpn_${num}.swf`, `wpn_${pad}.swf`);
  } else if (kind === 'back') {
    candidates.push(`back_${num}.swf`, `back_${pad}.swf`);
  }
  for (const fn of candidates) {
    const full = path.join(itemsDir, fn);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

function parseSwfTags(filePath) {
  const raw = fs.readFileSync(filePath);
  const sig = raw.slice(0, 3).toString('ascii');
  const body = sig === 'CWS' ? zlib.inflateSync(raw.slice(8)) : Buffer.from(raw.slice(8));
  const nbits = body[0] >> 3;
  let pos = Math.ceil((5 + 4 * nbits) / 8) + 4;
  const tags = [];
  const symbols = {};
  while (pos + 2 <= body.length) {
    const hdr = body.readUInt16LE(pos); pos += 2;
    const tag = hdr >> 6;
    let len = hdr & 0x3f;
    if (len === 0x3f) { len = body.readUInt32LE(pos); pos += 4; }
    const data = body.slice(pos, pos + len);
    pos += len;
    if (tag === 76) {
      let q = 0;
      const cnt = data.readUInt16LE(q); q += 2;
      for (let i = 0; i < cnt; i++) {
        const cid = data.readUInt16LE(q); q += 2;
        const nul = data.indexOf(0, q);
        const name = data.slice(q, nul).toString('utf8');
        symbols[name] = cid;
        q = nul + 1;
      }
    }
    tags.push({ tag, data });
    if (tag === 0) break;
  }
  return { tags, symbols };
}

function encodeTag(tag, data) {
  const len = data.length;
  if (len < 0x3f) {
    const hdr = Buffer.alloc(2);
    hdr.writeUInt16LE((tag << 6) | len, 0);
    return Buffer.concat([hdr, data]);
  }
  const hdr = Buffer.alloc(6);
  hdr.writeUInt16LE((tag << 6) | 0x3f, 0);
  hdr.writeUInt32LE(len, 2);
  return Buffer.concat([hdr, data]);
}

function remapSpriteBody(spriteData, offset) {
  const out = [];
  let pos = 4; // skip spriteId (2) + frameCount (2)
  while (pos + 2 <= spriteData.length) {
    const hdr = spriteData.readUInt16LE(pos); pos += 2;
    const tag = hdr >> 6;
    let len = hdr & 0x3f;
    if (len === 0x3f) { len = spriteData.readUInt32LE(pos); pos += 4; }
    let d = Buffer.from(spriteData.slice(pos, pos + len));
    pos += len;
    if (tag === 26 || tag === 70) {
      const flags = d[0];
      const o = (tag === 70 ? 2 : 1) + 2; // after flags + depth
      if ((flags & 2) && o + 2 <= d.length) {
        d.writeUInt16LE(d.readUInt16LE(o) + offset, o);
      }
    }
    out.push(encodeTag(tag, d));
    if (tag === 0) break;
  }
  const head = Buffer.alloc(4);
  head.writeUInt16LE(spriteData.readUInt16LE(0) + offset, 0);
  head.writeUInt16LE(spriteData.readUInt16LE(2), 2);
  return Buffer.concat([head, ...out]);
}

function stripDepthFromSprite(spriteData, skipDepth) {
  const out = [];
  let pos = 4;
  while (pos + 2 <= spriteData.length) {
    const hdr = spriteData.readUInt16LE(pos); pos += 2;
    const tag = hdr >> 6;
    let len = hdr & 0x3f;
    if (len === 0x3f) { len = spriteData.readUInt32LE(pos); pos += 4; }
    const d = spriteData.slice(pos, pos + len);
    pos += len;
    if (tag === 26 || tag === 70) {
      const depth = d.readUInt16LE(tag === 70 ? 2 : 1);
      if (depth === skipDepth) continue;
    }
    out.push(encodeTag(tag, d));
    if (tag === 0) break;
  }
  return Buffer.concat([spriteData.slice(0, 4), ...out]);
}

function makePlaceObject2(depth, charId, matrixBuf = null) {
  let flags = 0x02; // HasCharacter
  const parts = [Buffer.alloc(1), Buffer.alloc(2), Buffer.alloc(2)];
  parts[1].writeUInt16LE(depth, 0);
  parts[2].writeUInt16LE(charId, 0);
  if (matrixBuf) {
    flags |= 0x04; // HasMatrix
    parts.push(matrixBuf);
  }
  parts[0][0] = flags;
  return encodeTag(26, Buffer.concat(parts));
}

function makeWrapperSprite(slotCid, childCids) {
  const head = Buffer.alloc(4);
  head.writeUInt16LE(slotCid, 0);
  head.writeUInt16LE(1, 2); // 1 frame
  const body = [];
  childCids.forEach((cid, i) => {
    if (cid) body.push(makePlaceObject2(i + 1, cid));
  });
  body.push(encodeTag(1, Buffer.alloc(0))); // ShowFrame
  body.push(encodeTag(0, Buffer.alloc(0))); // End
  return encodeTag(39, Buffer.concat([head, ...body]));
}

// Bit writer for SWF RECT & MATRIX
class BitWriter {
  constructor() { this.bits = []; }
  writeUnsigned(val, nbits) {
    for (let i = nbits - 1; i >= 0; i--) this.bits.push((val >>> i) & 1);
  }
  writeSigned(val, nbits) {
    const mask = (1 << nbits) - 1;
    this.writeUnsigned(val & mask, nbits);
  }
  toBuffer() {
    while (this.bits.length % 8 !== 0) this.bits.push(0);
    const buf = Buffer.alloc(this.bits.length / 8);
    for (let i = 0; i < buf.length; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | this.bits[i * 8 + j];
      buf[i] = b;
    }
    return buf;
  }
}

function makeRect(wPx, hPx) {
  const w = wPx * 20, h = hPx * 20;
  const maxVal = Math.max(w, h);
  let nbits = 2;
  while ((1 << (nbits - 1)) <= maxVal) nbits++;
  const bw = new BitWriter();
  bw.writeUnsigned(nbits, 5);
  bw.writeSigned(0, nbits);
  bw.writeSigned(w, nbits);
  bw.writeSigned(0, nbits);
  bw.writeSigned(h, nbits);
  return bw.toBuffer();
}

function makeMatrix(txPx, tyPx, scale = 1.0) {
  const bw = new BitWriter();
  if (scale !== 1.0) {
    const s = Math.round(scale * 65536);
    let sb = 2;
    while ((1 << (sb - 1)) <= Math.abs(s)) sb++;
    bw.writeUnsigned(1, 1); // HasScale
    bw.writeUnsigned(sb, 5);
    bw.writeSigned(s, sb);
    bw.writeSigned(s, sb);
  } else {
    bw.writeUnsigned(0, 1);
  }
  bw.writeUnsigned(0, 1); // HasRotate = 0
  const tx = Math.round(txPx * 20), ty = Math.round(tyPx * 20);
  const maxT = Math.max(Math.abs(tx), Math.abs(ty), 1);
  let tb = 2;
  while ((1 << (tb - 1)) <= maxT) tb++;
  bw.writeUnsigned(tb, 5);
  bw.writeSigned(tx, tb);
  bw.writeSigned(ty, tb);
  return bw.toBuffer();
}

function composeCharacterSwf(webRoot, opts) {
  const basePath = path.join(webRoot, 'cdn', 'swf', 'latest', 'swf', 'actions', 'action_base.swf');
  const base = parseSwfTags(basePath);

  const outTags = [];
  // FileAttributes (AS3=0, UseNetwork=0 -> pure DisplayList SWF!)
  outTags.push(encodeTag(69, Buffer.from([0x00, 0x00, 0x00, 0x00])));
  // SetBackgroundColor (transparent/parchment fallback)
  outTags.push(encodeTag(9, Buffer.from([0x6e, 0x47, 0x24])));

  // 1. Import equipment SWFs with unique character ID offsets
  const slotChildren = {}; // slotCid -> [remappedCid, ...]
  let idOffset = 2000;

  const partFiles = [
    { kind: 'set',  file: resolveItemSwf(webRoot, 'set',  opts.bodySet || 'set1', opts.gender) },
    { kind: 'wpn',  file: resolveItemSwf(webRoot, 'wpn',  opts.weapon, opts.gender) },
    { kind: 'back', file: resolveItemSwf(webRoot, 'back', opts.backItem, opts.gender) },
    { kind: 'hair', file: resolveItemSwf(webRoot, 'hair', opts.hair, opts.gender) },
    { kind: 'face', file: resolveItemSwf(webRoot, 'face', opts.face, opts.gender) },
  ];

  for (const pf of partFiles) {
    if (!pf.file) continue;
    const parsed = parseSwfTags(pf.file);
    const off = idOffset;
    idOffset += 2000;

    for (const t of parsed.tags) {
      if (SKIP_PART_TAGS.has(t.tag)) continue;
      if (t.tag === 39) {
        outTags.push(encodeTag(39, remapSpriteBody(t.data, off)));
      } else if (DEF_TAGS.has(t.tag) && t.data.length >= 2) {
        const d = Buffer.from(t.data);
        d.writeUInt16LE(d.readUInt16LE(0) + off, 0);
        outTags.push(encodeTag(t.tag, d));
      }
    }

    for (const [symName, origCid] of Object.entries(parsed.symbols)) {
      if (!origCid) continue;
      const mappedCid = origCid + off;
      if (symName === 'back_item') {
        slotChildren[4] = slotChildren[4] || [];
        slotChildren[4].unshift(mappedCid); // back_item behind set's back
      } else if (symName === 'back') {
        slotChildren[4] = slotChildren[4] || [];
        slotChildren[4].push(mappedCid);
      } else if (PART_TO_SLOT[symName] != null) {
        slotChildren[PART_TO_SLOT[symName]] = [mappedCid];
      }
    }
  }

  // 2. Emit base tags from action_base.swf, replacing placeholder slots with our equipment wrappers
  for (const t of base.tags) {
    if (SKIP_PART_TAGS.has(t.tag)) continue;
    if (t.tag === 39 && t.data.length >= 4) {
      const cid = t.data.readUInt16LE(0);
      if (REPLACED_SLOTS.has(cid)) {
        outTags.push(makeWrapperSprite(cid, slotChildren[cid] || []));
        continue;
      }
      if (cid === 186) {
        // StaticFullBody: strip depth 74 (duplicate handweapon slot)
        outTags.push(encodeTag(39, stripDepthFromSprite(t.data, 74)));
        continue;
      }
    }
    if (DEF_TAGS.has(t.tag)) {
      outTags.push(encodeTag(t.tag, t.data));
    }
  }

  // 3. Place StaticFullBody (186) centered head-to-toe on 280x340 stage
  // (origin of StaticFullBody is near head/chest, body extends downward ~190px)
  const tx = Number.isFinite(opts.x) ? opts.x : 140;
  const ty = Number.isFinite(opts.y) ? opts.y : 85;
  const sc = Number.isFinite(opts.scale) ? opts.scale : 1.15;
  outTags.push(makePlaceObject2(1, 186, makeMatrix(tx, ty, sc)));
  outTags.push(encodeTag(1, Buffer.alloc(0))); // ShowFrame
  outTags.push(encodeTag(0, Buffer.alloc(0))); // End

  const rect = makeRect(280, 340);
  const fpsAndFrames = Buffer.from([0x00, 0x18, 0x01, 0x00]); // 24 fps, 1 frame
  const body = Buffer.concat([rect, fpsAndFrames, ...outTags]);

  const hdr = Buffer.alloc(8);
  hdr.write('CWS', 0, 'ascii');
  hdr[3] = 10; // SWF version 10
  hdr.writeUInt32LE(body.length + 8, 4);
  return Buffer.concat([hdr, zlib.deflateSync(body, { level: 6 })]);
}

function readRectAt(buf, offset) {
  let bitPos = offset * 8;
  function readBits(n, signed) {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const byte = buf[bitPos >> 3];
      const bit = (byte >> (7 - (bitPos & 7))) & 1;
      v = (v << 1) | bit;
      bitPos++;
    }
    if (signed && (v & (1 << (n - 1)))) v -= (1 << n);
    return v;
  }
  const nb = readBits(5, false);
  return {
    xMin: readBits(nb, true) / 20,
    xMax: readBits(nb, true) / 20,
    yMin: readBits(nb, true) / 20,
    yMax: readBits(nb, true) / 20,
  };
}

const iconSwfCache = new Map();
const ICON_CACHE_MAX = 500;

function composeIconSwf(swfPath) {
  if (!swfPath || !fs.existsSync(swfPath)) return null;
  let mtimeMs = 0;
  try { mtimeMs = fs.statSync(swfPath).mtimeMs; } catch { /* ignore */ }
  const cacheKey = `${swfPath}|${mtimeMs}`;
  if (iconSwfCache.has(cacheKey)) {
    return iconSwfCache.get(cacheKey);
  }
  const parsed = parseSwfTags(swfPath);
  const iconCid = parsed.symbols.icon || parsed.symbols.Icon || parsed.symbols.weapon || parsed.symbols.back_item || parsed.symbols.hair;
  if (!iconCid) return null;

  // Measure the exact icon bounding box (preferring the clip-mask / first child shape RECT)
  const shapes = {};
  let iconSpriteData = null;
  const outTags = [];
  outTags.push(encodeTag(69, Buffer.from([0x00, 0x00, 0x00, 0x00])));
  outTags.push(encodeTag(9, Buffer.from([0x3d, 0x20, 0x0d])));
  for (const t of parsed.tags) {
    if (SKIP_PART_TAGS.has(t.tag)) continue;
    if (DEF_TAGS.has(t.tag)) {
      outTags.push(encodeTag(t.tag, t.data));
      if ((t.tag === 2 || t.tag === 22 || t.tag === 32 || t.tag === 83) && t.data.length > 6) {
        shapes[t.data.readUInt16LE(0)] = readRectAt(t.data, 2);
      }
      if (t.tag === 39 && t.data.length >= 4 && t.data.readUInt16LE(0) === iconCid) {
        iconSpriteData = t.data;
      }
    }
  }

  let bounds = shapes[iconCid] || null;
  if (!bounds && iconSpriteData) {
    let p = 4;
    while (p + 2 <= iconSpriteData.length) {
      const h = iconSpriteData.readUInt16LE(p); p += 2;
      const t = h >> 6; let l = h & 0x3f; if (l === 0x3f) { l = iconSpriteData.readUInt32LE(p); p += 4; }
      const d = iconSpriteData.slice(p, p + l); p += l;
      if (t === 26 || t === 70) {
        const fl = d[0], o = (t === 70 ? 2 : 1) + 2;
        if (fl & 2) {
          const cid = d.readUInt16LE(o);
          if (shapes[cid]) {
            bounds = shapes[cid];
            if (fl & 0x40) break; // clip-mask defines exact visible icon frame!
          }
        }
      }
    }
  }

  let stageW = 100, stageH = 100, tx = 0, ty = 0, sc = 1.0;
  if (bounds && (bounds.xMax - bounds.xMin) > 4 && (bounds.yMax - bounds.yMin) > 4) {
    const bw = bounds.xMax - bounds.xMin;
    const bh = bounds.yMax - bounds.yMin;
    const sq = Math.max(bw, bh);
    sc = 100 / sq;
    tx = (-bounds.xMin + (sq - bw) / 2) * sc;
    ty = (-bounds.yMin + (sq - bh) / 2) * sc;
  } else {
    tx = 50; ty = 50; sc = 1.0;
  }

  outTags.push(makePlaceObject2(1, iconCid, makeMatrix(tx, ty, sc)));
  outTags.push(encodeTag(1, Buffer.alloc(0)));
  outTags.push(encodeTag(0, Buffer.alloc(0)));

  const rect = makeRect(stageW, stageH);
  const fpsAndFrames = Buffer.from([0x00, 0x18, 0x01, 0x00]);
  const body = Buffer.concat([rect, fpsAndFrames, ...outTags]);
  const hdr = Buffer.alloc(8);
  hdr.write('CWS', 0, 'ascii');
  hdr[3] = 10;
  hdr.writeUInt32LE(body.length + 8, 4);
  const outBuf = Buffer.concat([hdr, zlib.deflateSync(body, { level: 6 })]);
  if (iconSwfCache.size >= ICON_CACHE_MAX) {
    const firstKey = iconSwfCache.keys().next().value;
    iconSwfCache.delete(firstKey);
  }
  iconSwfCache.set(cacheKey, outBuf);
  return outBuf;
}

module.exports = { composeCharacterSwf, composeIconSwf };
