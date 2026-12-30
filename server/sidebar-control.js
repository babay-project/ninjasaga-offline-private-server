'use strict';
/**
 * Sidebar Show/Hide Controller (Panel Kiri & Panel Kanan)
 * Toggles exact 5-byte ASCII markers ("SBL_1"<->"SBL_0", "SBR_1"<->"SBR_0")
 * inside web/cdn/swf/latest/swf/maps/map_1.swf losslessly without recompiling!
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MAP_SWF = path.join(__dirname, '..', 'web', 'cdn', 'swf', 'latest', 'swf', 'maps', 'map_1.swf');
const CONFIG_FILE = path.join(__dirname, 'world-config.json');

function readSidebarState() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (cfg && cfg.sidebar && typeof cfg.sidebar === 'object') {
        return {
          showLeft: cfg.sidebar.showLeft !== false,
          showRight: cfg.sidebar.showRight !== false,
        };
      }
    }
  } catch { /* ignore */ }
  return { showLeft: true, showRight: true };
}

function saveSidebarToConfig(showLeft, showRight) {
  let cfg = {};
  try {
    if (fs.existsSync(CONFIG_FILE)) cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) || {};
  } catch { cfg = {}; }
  cfg.sidebar = { showLeft: Boolean(showLeft), showRight: Boolean(showRight) };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

function patchMarker(buf, prefix, enable) {
  const cur0 = Buffer.from(prefix + '0', 'ascii');
  const cur1 = Buffer.from(prefix + '1', 'ascii');
  const target = enable ? cur1 : cur0;
  let replaced = 0;
  for (const needle of [cur0, cur1]) {
    let idx = 0;
    while ((idx = buf.indexOf(needle, idx)) !== -1) {
      target.copy(buf, idx);
      replaced++;
      idx += 5;
    }
  }
  return replaced;
}

function applySidebarVisibility(showLeft, showRight) {
  const leftOn = Boolean(showLeft);
  const rightOn = Boolean(showRight);
  if (!fs.existsSync(MAP_SWF)) {
    throw new Error('map_1.swf tidak ditemukan');
  }

  const raw = fs.readFileSync(MAP_SWF);
  const sig = raw.slice(0, 3).toString('ascii');
  const ver = raw[3];
  const body = Buffer.from(sig === 'CWS' ? zlib.inflateSync(raw.slice(8)) : raw.slice(8));

  const lHits = patchMarker(body, 'SBL_', leftOn);
  const rHits = patchMarker(body, 'SBR_', rightOn);
  if (lHits === 0 && rHits === 0) {
    throw new Error('Marker sidebar SBL_/SBR_ tidak ditemukan di map_1.swf');
  }

  const comp = zlib.deflateSync(body);
  const out = Buffer.alloc(8 + comp.length);
  out.write('CWS', 0, 'ascii');
  out[3] = ver;
  out.writeUInt32LE(8 + body.length, 4);
  comp.copy(out, 8);
  fs.writeFileSync(MAP_SWF, out);

  saveSidebarToConfig(leftOn, rightOn);
  return { ok: true, showLeft: leftOn, showRight: rightOn, patched: { left: lHits, right: rHits } };
}

module.exports = {
  readSidebarState,
  applySidebarVisibility,
};
