'use strict';
/**
 * tooltip-style.js — Patcher ukuran & jenis font untuk semua tooltip preview in-game
 * (Item, Gear, Shop, Jutsu, Talent, Senjutsu, Pet) pada 4 SWF inti:
 *   - web/ninja_saga.swf
 *   - web/cdn/swf/latest/swf/library/code_library.swf
 *   - web/cdn/swf/latest/swf/library/menu.swf
 *   - web/cdn/swf/latest/swf/library/popup.swf
 *
 * Selalu menyimpan backup .pre_tooltip_style.bak sebelum patch pertama, dan
 * setiap perubahan dari Web Admin Panel dipatch ulang secara bersih dari backup tersebut.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const TARGET_SWFS = [
  { rel: 'web/ninja_saga.swf', editTextId: 1714 },
  { rel: 'web/cdn/swf/latest/swf/library/code_library.swf', editTextId: null },
  { rel: 'web/cdn/swf/latest/swf/library/menu.swf', editTextId: null },
  { rel: 'web/cdn/swf/latest/swf/library/popup.swf', editTextId: 37 },
];

const ALLOWED_FONTS = [
  'Verdana', 'Arial', 'Tahoma', 'Segoe UI', 'Calibri',
  'Trebuchet MS', 'Georgia', 'Consolas', 'Courier New',
];

function pad2(n) {
  const v = Math.max(9, Math.min(20, Math.round(Number(n) || 12)));
  return v < 10 ? '0' + v : String(v);
}

function patchSwfBuffer(raw, fontSize, fontFamily, editTextId) {
  const sig = raw.slice(0, 3).toString('ascii');
  if (sig !== 'CWS' && sig !== 'FWS') throw new Error('Unsupported SWF signature: ' + sig);
  const ver = raw[3];
  const body = sig === 'CWS' ? zlib.inflateSync(raw.slice(8)) : Buffer.from(raw.slice(8));

  const mainSz = pad2(fontSize);
  const subSz = pad2(Math.max(9, Math.round(Number(fontSize) || 12) - 1));
  const fam = ALLOWED_FONTS.includes(fontFamily) ? fontFamily : 'Verdana';

  // Parse SWF header RECT
  const nbits = body[0] >> 3;
  const headerLen = Math.ceil((5 + 4 * nbits) / 8) + 4;

  // Walk tags and rebuild cleanly (so DefineFont name length changes are 100% valid!)
  const chunks = [body.slice(0, headerLen)];
  let pos = headerLen;
  let tooltipFontId = null;

  // First pass: find tooltipFontId from DefineEditText if editTextId is specified
  if (editTextId !== null) {
    let p2 = headerLen;
    while (p2 + 2 <= body.length) {
      const tc = body.readUInt16LE(p2); p2 += 2;
      const tt = tc >> 6;
      let tl = tc & 0x3f;
      if (tl === 0x3f) { tl = body.readUInt32LE(p2); p2 += 4; }
      const td = body.slice(p2, p2 + tl); p2 += tl;
      if (tt === 37 && td.readUInt16LE(0) === editTextId) {
        const nb = td[2] >> 3;
        const rbytes = Math.ceil((5 + 4 * nb) / 8);
        const fp = 2 + rbytes;
        const fl1 = td[fp];
        if (fl1 & 0x01) tooltipFontId = td.readUInt16LE(fp + 2);
      }
      if (tt === 0) break;
    }
  }

  function writeTag(tt, td) {
    if (td.length < 0x3f && tt !== 82 && tt !== 48 && tt !== 75) {
      const hdr = Buffer.alloc(2);
      hdr.writeUInt16LE((tt << 6) | td.length, 0);
      chunks.push(hdr, td);
    } else {
      const hdr = Buffer.alloc(6);
      hdr.writeUInt16LE((tt << 6) | 0x3f, 0);
      hdr.writeUInt32LE(td.length, 2);
      chunks.push(hdr, td);
    }
  }

  let htmlReplaced = 0;
  let editPatched = 0;
  let fontPatched = 0;

  while (pos + 2 <= body.length) {
    const tc = body.readUInt16LE(pos); pos += 2;
    const tt = tc >> 6;
    let tl = tc & 0x3f;
    if (tl === 0x3f) { tl = body.readUInt32LE(pos); pos += 4; }
    let td = Buffer.from(body.slice(pos, pos + tl));
    pos += tl;

    if (tt === 82) {
      // DoABC: exact same-length byte replacements for <font size='16'> & <font size='13'>
      // Zero ABC offset shift, 100% AVM2 verifier safe!
      const patterns = [
        ["<font size='16'>", `<font size='${mainSz}'>`],
        ["<font size ='16'>", `<font size ='${mainSz}'>`],
        ["<font size='16' color='#990000'>", `<font size='${mainSz}' color='#990000'>`],
        ["<font size='13'>", `<font size='${subSz}'>`],
      ];
      for (const [fromStr, toStr] of patterns) {
        const fromBuf = Buffer.from(fromStr, 'ascii');
        const toBuf = Buffer.from(toStr, 'ascii');
        if (fromBuf.length !== toBuf.length) continue;
        let idx = 0;
        while ((idx = td.indexOf(fromBuf, idx)) !== -1) {
          toBuf.copy(td, idx);
          htmlReplaced++;
          idx += fromBuf.length;
        }
      }
    } else if (tt === 37 && editTextId !== null && td.readUInt16LE(0) === editTextId) {
      // DefineEditText: update FontHeight (in twips: pt * 20)
      const nb = td[2] >> 3;
      const rbytes = Math.ceil((5 + 4 * nb) / 8);
      const fp = 2 + rbytes;
      const fl1 = td[fp];
      if (fl1 & 0x01) {
        const twips = Math.max(160, Math.min(440, Math.round((Number(fontSize) || 12) * 20)));
        td.writeUInt16LE(twips, fp + 4);
        editPatched++;
      }
    } else if ((tt === 48 || tt === 75) && tooltipFontId !== null && td.readUInt16LE(0) === tooltipFontId) {
      // DefineFont2 / DefineFont3: update font name (bytes: 0..1 fontId, 2 flags, 3 lang, 4 nameLen, 5..5+nameLen name, rest...)
      const oldLen = td[4];
      const newNameBuf = Buffer.from(fam + '\x00', 'utf8');
      if (newNameBuf.length <= 255) {
        td = Buffer.concat([
          td.slice(0, 4),
          Buffer.from([newNameBuf.length]),
          newNameBuf,
          td.slice(5 + oldLen),
        ]);
        fontPatched++;
      }
    }

    writeTag(tt, td);
    if (tt === 0) break;
  }

  const newBody = Buffer.concat(chunks);
  const comp = zlib.deflateSync(newBody, { level: 9 });
  const out = Buffer.alloc(8 + comp.length);
  out.write('CWS', 0, 'ascii');
  out[3] = ver;
  out.writeUInt32LE(newBody.length + 8, 4);
  comp.copy(out, 8);
  return { buf: out, htmlReplaced, editPatched, fontPatched };
}

function applyTooltipStyle(opts = {}) {
  const fontSize = Math.max(9, Math.min(20, Math.round(Number(opts.fontSize) || 12)));
  const fontFamily = ALLOWED_FONTS.includes(opts.fontFamily) ? opts.fontFamily : 'Verdana';
  const report = [];

  for (const item of TARGET_SWFS) {
    const full = path.join(ROOT, item.rel);
    if (!fs.existsSync(full)) continue;
    const bak = full + '.pre_tooltip_style.bak';
    if (!fs.existsSync(bak)) fs.copyFileSync(full, bak);
    const baseRaw = fs.readFileSync(bak);
    const res = patchSwfBuffer(baseRaw, fontSize, fontFamily, item.editTextId);
    fs.writeFileSync(full, res.buf);
    report.push({
      file: path.basename(full),
      htmlReplaced: res.htmlReplaced,
      editPatched: res.editPatched,
      fontPatched: res.fontPatched,
    });
  }
  return { fontSize, fontFamily, report };
}

module.exports = { applyTooltipStyle, ALLOWED_FONTS };
