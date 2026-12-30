'use strict';
/**
 * SWF Embedded MP3 Music Extractor & Patcher for library.swf
 * Pure Node.js (zero external dependencies).
 *
 * library.swf contains 6 DefineSound (Tag 14, format=2 MP3) symbols:
 *   MainMusic, BattleBGM, TutorialBGM, expiredMainMusic, okami_1_56, OpenScroll
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WEB_ROOT = path.join(__dirname, '..', 'web');
const LIB_SWF = path.join(WEB_ROOT, 'cdn', 'swf', 'latest', 'swf', 'library', 'library.swf');
const LIB_ORIG = LIB_SWF + '.orig.bak';
const MUSIC_DIR = path.join(WEB_ROOT, 'music');
const ORIG_MUSIC_DIR = path.join(MUSIC_DIR, 'originals');

const TRACK_LABELS = {
  MainMusic: 'Village / Main BGM',
  BattleBGM: 'Battle BGM',
  TutorialBGM: 'Tutorial / Login BGM',
  expiredMainMusic: 'Classic / Alt Main BGM',
  okami_1_56: 'Event / Okami BGM',
  OpenScroll: 'Scroll Open SFX',
};

function ensureBackupAndOriginals() {
  if (!fs.existsSync(MUSIC_DIR)) fs.mkdirSync(MUSIC_DIR, { recursive: true });
  if (!fs.existsSync(ORIG_MUSIC_DIR)) fs.mkdirSync(ORIG_MUSIC_DIR, { recursive: true });
  if (!fs.existsSync(LIB_ORIG) && fs.existsSync(LIB_SWF)) {
    fs.copyFileSync(LIB_SWF, LIB_ORIG);
  }
  const srcSwf = fs.existsSync(LIB_ORIG) ? LIB_ORIG : LIB_SWF;
  if (!fs.existsSync(srcSwf)) return;

  // Extract original MP3s if not yet extracted
  const needExtract = Object.keys(TRACK_LABELS).some(
    (name) => !fs.existsSync(path.join(ORIG_MUSIC_DIR, name + '.mp3'))
  );
  if (!needExtract) return;

  try {
    const parsed = parseSwf(fs.readFileSync(srcSwf));
    const idToName = {};
    for (const [sym, id] of Object.entries(parsed.symbolMap)) idToName[id] = sym;
    for (const tag of parsed.tags) {
      if (tag.code !== 14) continue;
      const id = tag.body.readUInt16LE(0);
      const name = idToName[id];
      if (!name || !TRACK_LABELS[name]) continue;
      const fmt = (tag.body[2] >> 4) & 0xF;
      if (fmt !== 2) continue;
      // DefineSound MP3 layout: 2B id + 1B flags + 4B sampleCount + 2B seekSamples + MP3 frames
      const mp3Data = tag.body.slice(9);
      fs.writeFileSync(path.join(ORIG_MUSIC_DIR, name + '.mp3'), mp3Data);
    }
  } catch (e) {
    // Non-fatal
  }
}

function parseSwf(buf) {
  const sig = buf.slice(0, 3).toString('ascii');
  const version = buf[3];
  const raw = sig === 'CWS' ? Buffer.concat([buf.slice(0, 8), zlib.inflateSync(buf.slice(8))]) : buf;
  const nbits = raw[8] >> 3;
  const rectBytes = Math.ceil((5 + nbits * 4) / 8);
  const headerEnd = 8 + rectBytes + 4;
  const headerPrefix = raw.slice(0, headerEnd);

  const tags = [];
  const symbolMap = {};
  let pos = headerEnd;
  while (pos < raw.length) {
    const th = raw.readUInt16LE(pos);
    pos += 2;
    const code = th >> 6;
    let len = th & 0x3F;
    if (len === 0x3F) {
      len = raw.readUInt32LE(pos);
      pos += 4;
    }
    const body = raw.slice(pos, pos + len);
    pos += len;
    tags.push({ code, body });
    if (code === 76) {
      const cnt = body.readUInt16LE(0);
      let p = 2;
      for (let i = 0; i < cnt; i++) {
        const id = body.readUInt16LE(p);
        p += 2;
        let e = p;
        while (e < body.length && body[e] !== 0) e++;
        const name = body.slice(p, e).toString('utf8');
        p = e + 1;
        symbolMap[name] = id;
      }
    }
    if (code === 0) break;
  }
  return { version, headerPrefix, tags, symbolMap };
}

function buildSwf(parsed) {
  const parts = [Buffer.from(parsed.headerPrefix)];
  for (const t of parsed.tags) {
    const len = t.body.length;
    if (len >= 0x3F || t.code === 14) {
      const hdr = Buffer.alloc(6);
      hdr.writeUInt16LE((t.code << 6) | 0x3F, 0);
      hdr.writeUInt32LE(len, 2);
      parts.push(hdr, t.body);
    } else {
      const hdr = Buffer.alloc(2);
      hdr.writeUInt16LE((t.code << 6) | len, 0);
      parts.push(hdr, t.body);
    }
  }
  const full = Buffer.concat(parts);
  full.writeUInt32LE(full.length, 4);
  const bodyCompressed = zlib.deflateSync(full.slice(8));
  const out = Buffer.alloc(8 + bodyCompressed.length);
  out.write('CWS', 0, 'ascii');
  out[3] = parsed.version;
  out.writeUInt32LE(full.length, 4);
  bodyCompressed.copy(out, 8);
  return out;
}

/**
 * Strip ID3v2 / ID3v1 tags and scan MP3 frame headers to compute sample rate,
 * stereo flag, and total sample count required by SWF DefineSound Tag 14.
 */
function parseMp3ForSwf(mp3Buf) {
  let start = 0;
  let end = mp3Buf.length;

  // Strip ID3v2 header if present
  if (mp3Buf.length >= 10 && mp3Buf.slice(0, 3).toString('ascii') === 'ID3') {
    const size =
      ((mp3Buf[6] & 0x7F) << 21) |
      ((mp3Buf[7] & 0x7F) << 14) |
      ((mp3Buf[8] & 0x7F) << 7) |
      (mp3Buf[9] & 0x7F);
    start = Math.min(mp3Buf.length, 10 + size);
  }
  // Strip ID3v1 footer if present
  if (end - start >= 128 && mp3Buf.slice(end - 128, end - 125).toString('ascii') === 'TAG') {
    end -= 128;
  }

  // Find first valid MPEG sync word (0xFFE0)
  while (start < end - 4) {
    if (mp3Buf[start] === 0xFF && (mp3Buf[start + 1] & 0xE0) === 0xE0) {
      const ver = (mp3Buf[start + 1] >> 3) & 3;
      const layer = (mp3Buf[start + 1] >> 1) & 3;
      const brIdx = (mp3Buf[start + 2] >> 4) & 0xF;
      const srIdx = (mp3Buf[start + 2] >> 2) & 3;
      if (ver !== 1 && layer !== 0 && brIdx !== 0 && brIdx !== 15 && srIdx !== 3) break;
    }
    start++;
  }

  const clean = mp3Buf.slice(start, end);
  if (clean.length < 4) throw new Error('File MP3 tidak valid atau terlalu kecil.');

  // Parse frame headers to count frames & samples
  const BR_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
  const BR_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
  const SR_V1 = [44100, 48000, 32000, 0];
  const SR_V2 = [22050, 24000, 16000, 0];
  const SR_V25 = [11025, 12000, 8000, 0];

  let pos = 0;
  let totalSamples = 0;
  let detectedSr = 44100;
  let detectedStereo = 1;

  while (pos < clean.length - 4) {
    if (clean[pos] !== 0xFF || (clean[pos + 1] & 0xE0) !== 0xE0) {
      pos++;
      continue;
    }
    const ver = (clean[pos + 1] >> 3) & 3;
    const layer = (clean[pos + 1] >> 1) & 3;
    const brIdx = (clean[pos + 2] >> 4) & 0xF;
    const srIdx = (clean[pos + 2] >> 2) & 3;
    const pad = (clean[pos + 2] >> 1) & 1;
    const mode = (clean[pos + 3] >> 6) & 3;
    if (ver === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) {
      pos++;
      continue;
    }
    const isV1 = ver === 3;
    const br = (isV1 ? BR_V1_L3[brIdx] : BR_V2_L3[brIdx]) * 1000;
    const sr = isV1 ? SR_V1[srIdx] : (ver === 2 ? SR_V2[srIdx] : SR_V25[srIdx]);
    if (!br || !sr) { pos++; continue; }
    const spf = isV1 ? 1152 : 576;
    const frameLen = Math.floor(((spf / 8) * br) / sr) + pad;
    if (frameLen < 4) { pos++; continue; }
    if (totalSamples === 0) {
      detectedSr = sr;
      detectedStereo = mode === 3 ? 0 : 1;
    }
    totalSamples += spf;
    pos += frameLen;
  }

  // SWF soundRate code: 0=5.5k, 1=11k, 2=22k, 3=44k
  let rateCode = 3;
  if (detectedSr <= 12000) rateCode = 1;
  else if (detectedSr <= 24000) rateCode = 2;

  return {
    cleanMp3: clean,
    rateCode,
    stereo: detectedStereo,
    sampleCount: totalSamples || 1152 * 100,
  };
}

function listMusicFiles() {
  ensureBackupAndOriginals();
  const custom = fs.existsSync(MUSIC_DIR)
    ? fs.readdirSync(MUSIC_DIR).filter((f) => /\.mp3$/i.test(f)).sort()
    : [];
  const originals = fs.existsSync(ORIG_MUSIC_DIR)
    ? fs.readdirSync(ORIG_MUSIC_DIR).filter((f) => /\.mp3$/i.test(f)).sort()
    : [];
  return {
    tracks: TRACK_LABELS,
    custom: custom.map((f) => ({
      id: f,
      name: f,
      url: '/music/' + encodeURIComponent(f),
      size: fs.statSync(path.join(MUSIC_DIR, f)).size,
    })),
    originals: originals.map((f) => ({
      id: 'originals/' + f,
      name: f,
      url: '/music/originals/' + encodeURIComponent(f),
      size: fs.statSync(path.join(ORIG_MUSIC_DIR, f)).size,
    })),
  };
}

function resolveMusicPath(ref) {
  if (!ref || ref === 'original') return null;
  const clean = String(ref).replace(/\\/g, '/').replace(/^\/+/, '');
  if (clean.includes('..')) return null;
  const full = path.join(MUSIC_DIR, clean);
  if (!full.startsWith(MUSIC_DIR) || !fs.existsSync(full)) return null;
  return full;
}

/**
 * Rebuild library.swf from library.swf.orig.bak using the given musicMap:
 * { MainMusic: 'original' | 'my_song.mp3' | 'originals/BattleBGM.mp3', ... }
 */
function applyMusicConfig(musicMap) {
  ensureBackupAndOriginals();
  const src = fs.existsSync(LIB_ORIG) ? LIB_ORIG : LIB_SWF;
  if (!fs.existsSync(src)) throw new Error('library.swf tidak ditemukan.');

  const anyCustom = Object.values(musicMap || {}).some((v) => v && v !== 'original');
  if (!anyCustom) {
    if (fs.existsSync(LIB_ORIG)) fs.copyFileSync(LIB_ORIG, LIB_SWF);
    return { patched: 0, restored: true };
  }

  const parsed = parseSwf(fs.readFileSync(src));
  const idToName = {};
  for (const [sym, id] of Object.entries(parsed.symbolMap)) idToName[id] = sym;

  let patched = 0;
  for (const tag of parsed.tags) {
    if (tag.code !== 14) continue;
    const id = tag.body.readUInt16LE(0);
    const sym = idToName[id];
    if (!sym || !musicMap[sym] || musicMap[sym] === 'original') continue;
    const mp3Path = resolveMusicPath(musicMap[sym]);
    if (!mp3Path) continue;

    const info = parseMp3ForSwf(fs.readFileSync(mp3Path));
    // Flags: format=2 (MP3, bits 7-4), rateCode (bits 3-2), size=1 (16-bit, bit 1), stereo (bit 0)
    const flags = (2 << 4) | (info.rateCode << 2) | (1 << 1) | (info.stereo & 1);
    const newBody = Buffer.alloc(9 + info.cleanMp3.length);
    newBody.writeUInt16LE(id, 0);
    newBody[2] = flags;
    newBody.writeUInt32LE(info.sampleCount >>> 0, 3);
    newBody.writeUInt16LE(0, 7); // seekSamples = 0
    info.cleanMp3.copy(newBody, 9);
    tag.body = newBody;
    patched++;
  }

  const outBuf = buildSwf(parsed);
  fs.writeFileSync(LIB_SWF, outBuf);
  return { patched, restored: false, bytes: outBuf.length };
}

function saveUploadedMusic(filename, base64Data) {
  ensureBackupAndOriginals();
  const safe = path.basename(String(filename || 'track.mp3')).replace(/[^a-zA-Z0-9._ -]/g, '_');
  const finalName = /\.mp3$/i.test(safe) ? safe : safe + '.mp3';
  const buf = Buffer.from(String(base64Data || ''), 'base64');
  if (buf.length < 128) throw new Error('File MP3 terlalu kecil atau kosong.');
  // Validate MP3 header before saving
  parseMp3ForSwf(buf);
  fs.writeFileSync(path.join(MUSIC_DIR, finalName), buf);
  return { id: finalName, name: finalName, url: '/music/' + encodeURIComponent(finalName), size: buf.length };
}

function deleteCustomMusic(filename) {
  const safe = path.basename(String(filename || ''));
  const full = path.join(MUSIC_DIR, safe);
  if (!full.startsWith(MUSIC_DIR) || full.startsWith(ORIG_MUSIC_DIR)) {
    throw new Error('Tidak boleh menghapus musik bawaan.');
  }
  if (fs.existsSync(full)) fs.unlinkSync(full);
  return { deleted: safe };
}

module.exports = {
  MUSIC_DIR,
  TRACK_LABELS,
  ensureBackupAndOriginals,
  listMusicFiles,
  applyMusicConfig,
  saveUploadedMusic,
  deleteCustomMusic,
};
