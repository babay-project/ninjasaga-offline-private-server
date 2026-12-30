'use strict';
/* ============================================================================
 * patch-menu-filter.js
 * Menyuntikkan UI Search (Nama/Efek) + Filter Efek + Sort Damage langsung ke
 * panel Gear & Jutsu di dalam menu.swf (in-game Flash), secara aman:
 *   - Backup otomatis ke menu.swf.pre_filter.bak
 *   - Kelas baru `GearFilterMod` diletakkan di tag DoABC kedua (terpisah)
 *   - Hanya 5 hook pendek di MapMenu (onEquipment, onSkill, hide,
 *     updateEquipmentList, updateSkillList) dengan penyesuaian otomatis
 *     semua offset cabang s24.
 *
 * Cara pakai:
 *   node server/patch-menu-filter.js           (terapkan patch)
 *   node server/patch-menu-filter.js --restore (kembalikan dari backup)
 * ============================================================================ */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MENU_SWF = path.resolve(__dirname, '..', 'web', 'cdn', 'swf', 'latest', 'swf', 'library', 'menu.swf');
const BAK_SWF  = MENU_SWF + '.pre_filter.bak';

if (process.argv.includes('--restore')) {
  if (!fs.existsSync(BAK_SWF)) {
    console.error('Backup tidak ditemukan:', BAK_SWF);
    process.exit(1);
  }
  fs.copyFileSync(BAK_SWF, MENU_SWF);
  console.log('menu.swf berhasil dikembalikan dari backup!');
  process.exit(0);
}

/* ---------- U30 / S24 / ABC helpers ---------- */
function readU30(buf, pos) {
  let r = 0, s = 0, p = pos;
  for (let i = 0; i < 5; i++) {
    const b = buf[p++];
    r |= (b & 0x7f) << s;
    if (!(b & 0x80)) break;
    s += 7;
  }
  return { val: r, next: p };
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

function encS24(v) {
  const b = Buffer.alloc(3);
  b[0] = v & 0xff;
  b[1] = (v >> 8) & 0xff;
  b[2] = (v >> 16) & 0xff;
  return b;
}

function readS24(buf, o) {
  let v = buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16);
  if (v & 0x800000) v -= 0x1000000;
  return v;
}

function encodeTag(tag, data) {
  const len = data.length;
  if (len < 0x3f && tag !== 82) {
    const h = Buffer.alloc(2);
    h.writeUInt16LE((tag << 6) | len, 0);
    return Buffer.concat([h, data]);
  }
  const h = Buffer.alloc(6);
  h.writeUInt16LE((tag << 6) | 0x3f, 0);
  h.writeUInt32LE(len, 2);
  return Buffer.concat([h, data]);
}

/* ---------- AVM2 Instruction Length & Branch Adjuster ---------- */
// Returns length of AVM2 instruction at code[p] and any s24 branch operand offsets
function avm2InsnInfo(code, p) {
  const op = code[p];
  let q = p + 1;
  const u = () => { const r = readU30(code, q); q = r.next; return r.val; };
  const branches = [];

  // Branch opcodes (s24)
  if ((op >= 0x0c && op <= 0x1a)) {
    branches.push(q);
    q += 3;
    return { len: q - p, branches };
  }
  if (op === 0x1b) { // lookupswitch: default_s24, case_count_u30, (case_count+1)*s24
    branches.push(q); q += 3;
    const cnt = u();
    for (let i = 0; i <= cnt; i++) { branches.push(q); q += 3; }
    return { len: q - p, branches };
  }
  // 1-byte immediate
  if (op === 0x24 || op === 0x08 || op === 0xf1) { q += 1; return { len: q - p, branches }; }
  // 1 u30 immediate
  if ([0x04,0x05,0x06,0x25,0x2c,0x2d,0x2e,0x2f,0x30,0x31,0x40,0x41,0x42,0x49,0x53,0x55,0x56,0x58,0x59,0x5a,0x5d,0x5e,0x60,0x61,0x62,0x63,0x65,0x66,0x68,0x6a,0x6c,0x6d,0x6e,0x6f,0x80,0x86,0x92,0x94,0xb2,0xc2,0xc3,0xf0].includes(op)) {
    u(); return { len: q - p, branches };
  }
  // 2 u30 immediates
  if ([0x32,0x43,0x44,0x45,0x46,0x4a,0x4c,0x4e,0x4f,0xef].includes(op)) {
    if (op === 0xef) { // debug: 1 byte + u30 + 1 byte + u30
      q += 1; u(); q += 1; u(); return { len: q - p, branches };
    }
    u(); u(); return { len: q - p, branches };
  }
  // 0-operand opcodes
  return { len: 1, branches };
}

function insertIntoCode(code, insertAt, patchBuf) {
  const delta = patchBuf.length;
  // Walk instructions before modifying to find all s24 branches
  const insns = [];
  let p = 0;
  while (p < code.length) {
    const info = avm2InsnInfo(code, p);
    insns.push({ start: p, end: p + info.len, op: code[p], branches: info.branches });
    p += info.len;
  }
  if (p !== code.length) throw new Error('AVM2 walk mismatch: ' + p + ' vs ' + code.length);

  const patched = Buffer.from(code);
  for (const ins of insns) {
    for (const bo of ins.branches) {
      const origOff = readS24(code, bo);
      // For lookupswitch (0x1b), base is ins.start; for all other branches, base is ins.end
      const base = ins.op === 0x1b ? ins.start : ins.end;
      const target = base + origOff;
      let newOff = origOff;
      if (base <= insertAt && target > insertAt) newOff += delta;
      else if (base > insertAt && target <= insertAt) newOff -= delta;
      // Note: if base === insertAt (jumping from right at insertAt), ins moves by +delta, so if target <= insertAt it becomes backward by -delta
      if (ins.start >= insertAt && target < insertAt) {
        newOff = origOff - delta;
      } else if (ins.start < insertAt && target >= insertAt) {
        newOff = origOff + delta;
      } else {
        newOff = origOff;
      }
      if (newOff !== origOff) encS24(newOff).copy(patched, bo);
    }
  }
  return Buffer.concat([patched.slice(0, insertAt), patchBuf, patched.slice(insertAt)]);
}

/* ---------- Mini ABC Builder for GearFilterMod (2nd DoABC tag) ---------- */
class AbcBuilder {
  constructor() {
    this.ints = [0];
    this.uints = [0];
    this.strings = [''];
    this.ns = [null];
    this.mns = [null];
    this.methods = [];
    this.bodies = [];
    this.nsMap = new Map();
    this.mnMap = new Map();
    this.strMap = new Map();
    this.intMap = new Map();
    this.uintMap = new Map();
    this.pubNs = this.addNs(0x16, '');
  }
  addStr(s) {
    if (this.strMap.has(s)) return this.strMap.get(s);
    const id = this.strings.length;
    this.strings.push(s);
    this.strMap.set(s, id);
    return id;
  }
  addInt(v) {
    if (this.intMap.has(v)) return this.intMap.get(v);
    const id = this.ints.length;
    this.ints.push(v);
    this.intMap.set(v, id);
    return id;
  }
  addUint(v) {
    if (this.uintMap.has(v)) return this.uintMap.get(v);
    const id = this.uints.length;
    this.uints.push(v >>> 0);
    this.uintMap.set(v, id);
    return id;
  }
  addNs(kind, name) {
    const key = kind + ':' + name;
    if (this.nsMap.has(key)) return this.nsMap.get(key);
    const id = this.ns.length;
    this.ns.push({ kind, name: this.addStr(name) });
    this.nsMap.set(key, id);
    return id;
  }
  qname(nsName, name) {
    const nsId = this.addNs(0x16, nsName);
    const key = '7:' + nsId + ':' + name;
    if (this.mnMap.has(key)) return this.mnMap.get(key);
    const id = this.mns.length;
    this.mns.push({ kind: 7, ns: nsId, name: this.addStr(name) });
    this.mnMap.set(key, id);
    return id;
  }
  rtqnameL() {
    const key = '0x1b:' + this.pubNs;
    if (this.mnMap.has(key)) return this.mnMap.get(key);
    // MultinameL (0x1b) needs ns_set; use simple single-ns set
    const id = this.mns.length;
    this.mns.push({ kind: 0x1b, nss: 1 });
    this.mnMap.set(key, id);
    return id;
  }
  addMethod(paramCount, retMn, maxStack, localCount, codeBuf) {
    const mi = this.methods.length;
    this.methods.push({ paramCount, retMn });
    this.bodies.push({ mi, maxStack, localCount, initScope: 0, maxScope: 4, code: codeBuf });
    return mi;
  }
}

class CodeAsm {
  constructor(abc) {
    this.abc = abc;
    this.chunks = [];
    this.pos = 0;
    this.labels = new Map();
    this.fixups = [];
  }
  emit(...bytes) { const b = Buffer.from(bytes); this.chunks.push(b); this.pos += b.length; }
  emitBuf(b) { this.chunks.push(b); this.pos += b.length; }
  u30(v) { this.emitBuf(encU30(v)); }
  label(name) { this.labels.set(name, this.pos); }
  branch(op, labelName) {
    this.emit(op);
    const fixPos = this.pos;
    this.emit(0, 0, 0);
    this.fixups.push({ fixPos, base: this.pos, labelName });
  }
  getlex(mn) { this.emit(0x60); this.u30(mn); }
  getprop(mn) { this.emit(0x66); this.u30(mn); }
  setprop(mn) { this.emit(0x61); this.u30(mn); }
  initprop(mn) { this.emit(0x68); this.u30(mn); }
  callprop(mn, argc) { this.emit(0x46); this.u30(mn); this.u30(argc); }
  callpropvoid(mn, argc) { this.emit(0x4f); this.u30(mn); this.u30(argc); }
  findpropstrict(mn) { this.emit(0x5d); this.u30(mn); }
  constructprop(mn, argc) { this.emit(0x4a); this.u30(mn); this.u30(argc); }
  pushstr(s) { this.emit(0x2c); this.u30(this.abc.addStr(s)); }
  pushint(v) { this.emit(0x2d); this.u30(this.abc.addInt(v)); }
  pushuint(v) { this.emit(0x2e); this.u30(this.abc.addUint(v)); }
  pushbyte(v) { this.emit(0x24, v & 0xff); }
  pushshort(v) { this.emit(0x25); this.u30(v); }
  getlocal(n) { if (n <= 3) this.emit(0xd0 + n); else { this.emit(0x62); this.u30(n); } }
  setlocal(n) { if (n <= 3) this.emit(0xd4 + n); else { this.emit(0x63); this.u30(n); } }
  build() {
    const buf = Buffer.concat(this.chunks);
    for (const f of this.fixups) {
      const target = this.labels.get(f.labelName);
      if (target == null) throw new Error('Unknown label: ' + f.labelName);
      encS24(target - f.base).copy(buf, f.fixPos);
    }
    return buf;
  }
}

function buildGearFilterModAbc() {
  const abc = new AbcBuilder();
  const q = (ns, nm) => abc.qname(ns, nm);
  const p = nm => q('', nm);

  const mnObject = p('Object');
  const mnArray  = p('Array');
  const mnString = p('String');
  const mnNumber = p('Number');
  const mnInt    = p('int');
  const mnVoid   = p('void');
  const mnMod    = p('GearFilterMod');
  const mnSprite = q('flash.display', 'Sprite');
  const mnTF     = q('flash.text', 'TextField');
  const mnEvent  = q('flash.events', 'Event');
  const mnMouse  = q('flash.events', 'MouseEvent');
  const mnIdx    = abc.rtqnameL();

  // Static field multinames
  const fBar = p('bar'), fInput = p('input'), fModeBtn = p('modeBtn'), fClearBtn = p('clearBtn');
  const fCurMenu = p('curMenu'), fCurPanel = p('curPanel'), fQuery = p('query'), fMode = p('mode');
  const fLabels = p('LABELS'), fKeywords = p('KEYWORDS');

  // 0: iinit (unused)
  const aIinit = new CodeAsm(abc);
  aIinit.emit(0xd0, 0x30, 0xd0, 0x49, 0x00, 0x47);
  const miIinit = abc.addMethod(0, 0, 2, 1, aIinit.build());

  // 1: cinit -> initialize static LABELS, KEYWORDS, query="", mode=0
  const aCinit = new CodeAsm(abc);
  aCinit.emit(0xd0, 0x30);
  // LABELS = [" Filter: ALL ", " Sort: DMG v ", " Efek: STUN ", ...]
  aCinit.getlocal(0);
  const labels = [
    ' Filter: ALL ', ' Sort: DMG v ', ' Efek: STUN ', ' Efek: BURN ',
    ' Efek: BLEED ', ' Efek: HEAL ', ' Efek: PURIFY ', ' Efek: CP ',
    ' Efek: CRIT ', ' Efek: DODGE ',
  ];
  for (const s of labels) aCinit.pushstr(s);
  aCinit.emit(0x56, labels.length);
  aCinit.setprop(fLabels);

  // KEYWORDS = ["", "", "stun", "burn", "bleed", "heal", "purify", "cp", "crit", "dodge"]
  aCinit.getlocal(0);
  const kws = ['', '', 'stun', 'burn', 'bleed', 'heal', 'purify', 'cp', 'crit', 'dodge'];
  for (const s of kws) aCinit.pushstr(s);
  aCinit.emit(0x56, kws.length);
  aCinit.setprop(fKeywords);

  aCinit.getlocal(0); aCinit.pushstr(''); aCinit.setprop(fQuery);
  aCinit.getlocal(0); aCinit.pushbyte(0);  aCinit.setprop(fMode);
  aCinit.emit(0x47);
  const miCinit = abc.addMethod(0, 0, 14, 1, aCinit.build());

  // 2: refresh():void
  const aRef = new CodeAsm(abc);
  aRef.emit(0xd0, 0x30);
  aRef.getlex(mnMod); aRef.getprop(fCurMenu); aRef.setlocal(1);
  aRef.getlocal(1); aRef.emit(0x20); aRef.branch(0x13, 'done'); // if (m == null) return
  aRef.getlex(mnMod); aRef.getprop(fCurPanel); aRef.pushstr('gear'); aRef.branch(0x14, 'trySkill');
  aRef.getlocal(1); aRef.pushbyte(1); aRef.setprop(p('curEquipmentPage'));
  aRef.getlocal(1); aRef.callpropvoid(p('updateEquipmentList'), 0);
  aRef.branch(0x10, 'done');
  aRef.label('trySkill');
  aRef.getlex(mnMod); aRef.getprop(fCurPanel); aRef.pushstr('skill'); aRef.branch(0x14, 'done');
  aRef.getlocal(1); aRef.pushbyte(1); aRef.setprop(p('curPage'));
  aRef.getlocal(1); aRef.callpropvoid(p('updateSkillList'), 0);
  aRef.label('done');
  aRef.emit(0x47);
  const miRefresh = abc.addMethod(0, mnVoid, 4, 2, aRef.build());

  // 3: onSearchChange(e:Object):void
  const aSearch = new CodeAsm(abc);
  aSearch.emit(0xd0, 0x30);
  aSearch.getlex(mnMod);
  aSearch.getlex(mnMod); aSearch.getprop(fInput); aSearch.getprop(p('text'));
  aSearch.callprop(p('toLowerCase'), 0);
  aSearch.setprop(fQuery);
  aSearch.getlex(mnMod); aSearch.callpropvoid(p('refresh'), 0);
  aSearch.emit(0x47);
  const miSearch = abc.addMethod(1, mnVoid, 4, 2, aSearch.build());

  // 4: onModeClick(e:Object):void
  const aMode = new CodeAsm(abc);
  aMode.emit(0xd0, 0x30);
  // mode = (mode + 1) % 10
  aMode.getlex(mnMod);
  aMode.getlex(mnMod); aMode.getprop(fMode); aMode.pushbyte(1); aMode.emit(0xa0); // add
  aMode.pushbyte(10); aMode.emit(0xa4); // modulo
  aMode.setprop(fMode);
  // modeBtn.text = LABELS[mode]
  aMode.getlex(mnMod); aMode.getprop(fModeBtn);
  aMode.getlex(mnMod); aMode.getprop(fLabels);
  aMode.getlex(mnMod); aMode.getprop(fMode);
  aMode.getprop(mnIdx);
  aMode.setprop(p('text'));
  aMode.getlex(mnMod); aMode.callpropvoid(p('refresh'), 0);
  aMode.emit(0x47);
  const miMode = abc.addMethod(1, mnVoid, 5, 2, aMode.build());

  // 5: onClearClick(e:Object):void
  const aClr = new CodeAsm(abc);
  aClr.emit(0xd0, 0x30);
  aClr.getlex(mnMod); aClr.pushstr(''); aClr.setprop(fQuery);
  aClr.getlex(mnMod); aClr.pushbyte(0);  aClr.setprop(fMode);
  aClr.getlex(mnMod); aClr.getprop(fInput); aClr.pushstr(''); aClr.setprop(p('text'));
  aClr.getlex(mnMod); aClr.getprop(fModeBtn); aClr.pushstr(' Filter: ALL '); aClr.setprop(p('text'));
  aClr.getlex(mnMod); aClr.callpropvoid(p('refresh'), 0);
  aClr.emit(0x47);
  const miClr = abc.addMethod(1, mnVoid, 4, 2, aClr.build());

  // 6: attach(menu:Object, panelType:String):void
  // local1 = menu, local2 = panelType, local3 = bar/tmp
  const aAtt = new CodeAsm(abc);
  aAtt.emit(0xd0, 0x30);
  aAtt.getlex(mnMod); aAtt.getlocal(1); aAtt.setprop(fCurMenu);
  aAtt.getlex(mnMod); aAtt.getlocal(2); aAtt.setprop(fCurPanel);
  aAtt.getlex(mnMod); aAtt.getprop(fBar); aAtt.emit(0x20); aAtt.branch(0x14, 'showBar'); // if (bar != null) goto showBar

  // Create bar = new Sprite(); bar.x = 220; bar.y = 8;
  aAtt.findpropstrict(mnSprite); aAtt.constructprop(mnSprite, 0); aAtt.setlocal(3);
  aAtt.getlocal(3); aAtt.pushshort(220); aAtt.setprop(p('x'));
  aAtt.getlocal(3); aAtt.pushbyte(8);    aAtt.setprop(p('y'));
  aAtt.getlex(mnMod); aAtt.getlocal(3);  aAtt.setprop(fBar);

  // Create input = new TextField()
  aAtt.findpropstrict(mnTF); aAtt.constructprop(mnTF, 0); aAtt.setlocal(4);
  aAtt.getlocal(4); aAtt.pushstr('input'); aAtt.setprop(p('type'));
  aAtt.getlocal(4); aAtt.emit(0x26); aAtt.setprop(p('background'));
  aAtt.getlocal(4); aAtt.pushuint(0xF7E8CE); aAtt.setprop(p('backgroundColor'));
  aAtt.getlocal(4); aAtt.emit(0x26); aAtt.setprop(p('border'));
  aAtt.getlocal(4); aAtt.pushuint(0x3B1E0B); aAtt.setprop(p('borderColor'));
  aAtt.getlocal(4); aAtt.pushuint(0x241004); aAtt.setprop(p('textColor'));
  aAtt.getlocal(4); aAtt.pushshort(165); aAtt.setprop(p('width'));
  aAtt.getlocal(4); aAtt.pushbyte(22);   aAtt.setprop(p('height'));
  aAtt.getlocal(4); aAtt.pushbyte(0);    aAtt.setprop(p('x'));
  aAtt.getlocal(4); aAtt.pushbyte(0);    aAtt.setprop(p('y'));
  aAtt.getlocal(4); aAtt.getlex(mnEvent); aAtt.getprop(p('CHANGE')); aAtt.getlex(mnMod); aAtt.getprop(p('onSearchChange')); aAtt.callpropvoid(p('addEventListener'), 2);
  aAtt.getlex(mnMod); aAtt.getlocal(4); aAtt.setprop(fInput);
  aAtt.getlocal(3); aAtt.getlocal(4); aAtt.callpropvoid(p('addChild'), 1);

  // Create modeBtn = new TextField()
  aAtt.findpropstrict(mnTF); aAtt.constructprop(mnTF, 0); aAtt.setlocal(4);
  aAtt.getlocal(4); aAtt.emit(0x27); aAtt.setprop(p('selectable'));
  aAtt.getlocal(4); aAtt.emit(0x26); aAtt.setprop(p('background'));
  aAtt.getlocal(4); aAtt.pushuint(0xFFBE30); aAtt.setprop(p('backgroundColor'));
  aAtt.getlocal(4); aAtt.emit(0x26); aAtt.setprop(p('border'));
  aAtt.getlocal(4); aAtt.pushuint(0x2B1305); aAtt.setprop(p('borderColor'));
  aAtt.getlocal(4); aAtt.pushuint(0x241004); aAtt.setprop(p('textColor'));
  aAtt.getlocal(4); aAtt.pushshort(98);  aAtt.setprop(p('width'));
  aAtt.getlocal(4); aAtt.pushbyte(22);   aAtt.setprop(p('height'));
  aAtt.getlocal(4); aAtt.pushshort(170); aAtt.setprop(p('x'));
  aAtt.getlocal(4); aAtt.pushbyte(0);    aAtt.setprop(p('y'));
  aAtt.getlocal(4); aAtt.pushstr(' Filter: ALL '); aAtt.setprop(p('text'));
  aAtt.getlocal(4); aAtt.getlex(mnMouse); aAtt.getprop(p('CLICK')); aAtt.getlex(mnMod); aAtt.getprop(p('onModeClick')); aAtt.callpropvoid(p('addEventListener'), 2);
  aAtt.getlex(mnMod); aAtt.getlocal(4); aAtt.setprop(fModeBtn);
  aAtt.getlocal(3); aAtt.getlocal(4); aAtt.callpropvoid(p('addChild'), 1);

  // Create clearBtn = new TextField()
  aAtt.findpropstrict(mnTF); aAtt.constructprop(mnTF, 0); aAtt.setlocal(4);
  aAtt.getlocal(4); aAtt.emit(0x27); aAtt.setprop(p('selectable'));
  aAtt.getlocal(4); aAtt.emit(0x26); aAtt.setprop(p('background'));
  aAtt.getlocal(4); aAtt.pushuint(0xC92D20); aAtt.setprop(p('backgroundColor'));
  aAtt.getlocal(4); aAtt.emit(0x26); aAtt.setprop(p('border'));
  aAtt.getlocal(4); aAtt.pushuint(0x2B1305); aAtt.setprop(p('borderColor'));
  aAtt.getlocal(4); aAtt.pushuint(0xFFFFFF); aAtt.setprop(p('textColor'));
  aAtt.getlocal(4); aAtt.pushbyte(24);   aAtt.setprop(p('width'));
  aAtt.getlocal(4); aAtt.pushbyte(22);   aAtt.setprop(p('height'));
  aAtt.getlocal(4); aAtt.pushshort(272); aAtt.setprop(p('x'));
  aAtt.getlocal(4); aAtt.pushbyte(0);    aAtt.setprop(p('y'));
  aAtt.getlocal(4); aAtt.pushstr(' X '); aAtt.setprop(p('text'));
  aAtt.getlocal(4); aAtt.getlex(mnMouse); aAtt.getprop(p('CLICK')); aAtt.getlex(mnMod); aAtt.getprop(p('onClearClick')); aAtt.callpropvoid(p('addEventListener'), 2);
  aAtt.getlex(mnMod); aAtt.getlocal(4); aAtt.setprop(fClearBtn);
  aAtt.getlocal(3); aAtt.getlocal(4); aAtt.callpropvoid(p('addChild'), 1);

  aAtt.label('showBar');
  aAtt.getlex(mnMod); aAtt.getprop(fBar); aAtt.emit(0x26); aAtt.setprop(p('visible'));
  aAtt.getlocal(1); aAtt.getlex(mnMod); aAtt.getprop(fBar); aAtt.callpropvoid(p('addChild'), 1);
  aAtt.emit(0x47);
  const miAttach = abc.addMethod(2, mnVoid, 6, 5, aAtt.build());

  // 7: detach(menu:Object):void
  const aDet = new CodeAsm(abc);
  aDet.emit(0xd0, 0x30);
  aDet.getlex(mnMod); aDet.getprop(fBar); aDet.emit(0x20); aDet.branch(0x13, 'done');
  aDet.getlex(mnMod); aDet.getprop(fBar); aDet.emit(0x27); aDet.setprop(p('visible'));
  aDet.label('done');
  aDet.emit(0x47);
  const miDetach = abc.addMethod(1, mnVoid, 4, 2, aDet.build());

  // Helper to build filterEquip (isEquip=true) and filterSkill (isEquip=false)
  // params: local1=menu, local2=arr
  // locals: 3=q, 4=m, 5=out, 6=i, 7=el, 8=info, 9=hay, 10=kw
  function buildFilterMethod(isEquip) {
    const a = new CodeAsm(abc);
    a.emit(0xd0, 0x30);
    // if (arr == null) return arr
    a.getlocal(2); a.emit(0x20); a.branch(0x14, 'notNull');
    a.getlocal(2); a.emit(0x48);
    a.label('notNull');
    a.getlex(mnMod); a.getprop(fQuery); a.setlocal(3);
    a.getlex(mnMod); a.getprop(fMode);  a.setlocal(4);
    // if (q == "" && m == 0) return arr
    a.getlocal(3); a.pushstr(''); a.branch(0x14, 'doFilter');
    a.getlocal(4); a.pushbyte(0); a.branch(0x14, 'doFilter');
    a.getlocal(2); a.emit(0x48);

    a.label('doFilter');
    a.emit(0x56, 0); a.setlocal(5); // out = []
    a.getlex(mnMod); a.getprop(fKeywords); a.getlocal(4); a.getprop(mnIdx); a.setlocal(10); // kw = KEYWORDS[m]
    a.pushbyte(0); a.setlocal(6); // i = 0
    a.branch(0x10, 'loopCond');

    a.label('loopBody');
    a.getlocal(2); a.getlocal(6); a.getprop(mnIdx); a.setlocal(7); // el = arr[i]
    if (isEquip) {
      // info = (menu.curDataList != null) ? menu.curDataList.find(el.id) : el
      a.getlocal(1); a.getprop(p('curDataList')); a.emit(0x20); a.branch(0x13, 'useEl');
      a.getlocal(1); a.getprop(p('curDataList')); a.getlocal(7); a.getprop(p('id')); a.callprop(p('find'), 1); a.setlocal(8);
      a.getlocal(8); a.emit(0x20); a.branch(0x14, 'haveInfo');
      a.label('useEl');
      a.getlocal(7); a.setlocal(8);
      a.label('haveInfo');
    } else {
      a.getlocal(7); a.setlocal(8);
    }

    // hay = (String(info.name) + " " + String(info.description) + " " + String(el.id)).toLowerCase()
    a.findpropstrict(mnString); a.getlocal(8); a.getprop(p('name')); a.callprop(mnString, 1);
    a.pushstr(' '); a.emit(0xa0);
    a.findpropstrict(mnString); a.getlocal(8); a.getprop(p('description')); a.callprop(mnString, 1);
    a.emit(0xa0);
    a.pushstr(' '); a.emit(0xa0);
    a.findpropstrict(mnString); a.getlocal(7); a.getprop(p('id')); a.callprop(mnString, 1);
    a.emit(0xa0);
    a.callprop(p('toLowerCase'), 0);
    a.setlocal(9);

    // if (q != "" && hay.indexOf(q) < 0) continue
    a.getlocal(3); a.pushstr(''); a.branch(0x13, 'checkKw');
    a.getlocal(9); a.getlocal(3); a.callprop(p('indexOf'), 1); a.pushbyte(0); a.branch(0x15, 'loopNext');

    a.label('checkKw');
    // if (kw != "" && hay.indexOf(kw) < 0) continue
    a.getlocal(10); a.pushstr(''); a.branch(0x13, 'pushItem');
    a.getlocal(9); a.getlocal(10); a.callprop(p('indexOf'), 1); a.pushbyte(0); a.branch(0x15, 'loopNext');

    a.label('pushItem');
    // el._dmg = Number(info.damage) || 0
    a.getlocal(7);
    a.findpropstrict(mnNumber); a.getlocal(8); a.getprop(p('damage')); a.callprop(mnNumber, 1);
    a.emit(0x2a); a.emit(0x2a); a.branch(0x13, 'dmgOk'); // if (d == d) (not NaN)
    a.emit(0x29); a.pushbyte(0);
    a.label('dmgOk');
    a.setprop(p('_dmg'));
    a.getlocal(5); a.getlocal(7); a.callpropvoid(p('push'), 1);

    a.label('loopNext');
    a.getlocal(6); a.pushbyte(1); a.emit(0xa0); a.setlocal(6);
    a.label('loopCond');
    a.getlocal(6); a.getlocal(2); a.getprop(p('length')); a.branch(0x15, 'loopBody'); // if (i < arr.length)

    // if (m == 1) out.sortOn("_dmg", 18)  (16 | 2 = NUMERIC | DESCENDING)
    a.getlocal(4); a.pushbyte(1); a.branch(0x14, 'retOut');
    a.getlocal(5); a.pushstr('_dmg'); a.pushbyte(18); a.callpropvoid(p('sortOn'), 2);

    a.label('retOut');
    a.getlocal(5); a.emit(0x48);
    return abc.addMethod(2, mnArray, 8, 11, a.build());
  }

  const miFilterEquip = buildFilterMethod(true);
  const miFilterSkill = buildFilterMethod(false);

  // Script init: getlocal_0; pushscope; getscopeobject 0; getlex Object; pushscope; getlex Object; newclass 0; popscope; initproperty GearFilterMod; returnvoid
  const aSinit = new CodeAsm(abc);
  aSinit.emit(0xd0, 0x30, 0x65, 0x00);
  aSinit.getlex(mnObject); aSinit.emit(0x30);
  aSinit.getlex(mnObject); aSinit.emit(0x58, 0x00, 0x1d);
  aSinit.initprop(mnMod);
  aSinit.emit(0x47);
  const miSinit = abc.addMethod(0, 0, 4, 1, aSinit.build());

  // Pre-register all static field & method multinames BEFORE serializing constant pools!
  const staticFields = [fBar, fInput, fModeBtn, fClearBtn, fCurMenu, fCurPanel, fQuery, fMode, fLabels, fKeywords];
  const staticMethods = [
    [p('refresh'), miRefresh],
    [p('onSearchChange'), miSearch],
    [p('onModeClick'), miMode],
    [p('onClearClick'), miClr],
    [p('attach'), miAttach],
    [p('detach'), miDetach],
    [p('filterEquip'), miFilterEquip],
    [p('filterSkill'), miFilterSkill],
  ];

  // Serialize ABC file
  const parts = [];
  parts.push(Buffer.from([0x10, 0x00, 0x2e, 0x00])); // minor 16, major 46
  // ints
  parts.push(encU30(abc.ints.length));
  for (let i = 1; i < abc.ints.length; i++) parts.push(encU30(abc.ints[i] >>> 0));
  // uints
  parts.push(encU30(abc.uints.length));
  for (let i = 1; i < abc.uints.length; i++) parts.push(encU30(abc.uints[i] >>> 0));
  // doubles (0)
  parts.push(encU30(0));
  // strings
  parts.push(encU30(abc.strings.length));
  for (let i = 1; i < abc.strings.length; i++) {
    const b = Buffer.from(abc.strings[i], 'utf8');
    parts.push(encU30(b.length), b);
  }
  // namespaces
  parts.push(encU30(abc.ns.length));
  for (let i = 1; i < abc.ns.length; i++) {
    parts.push(Buffer.from([abc.ns[i].kind]), encU30(abc.ns[i].name));
  }
  // ns_sets: 1 set containing pubNs
  parts.push(encU30(2), encU30(1), encU30(abc.pubNs));
  // multinames
  parts.push(encU30(abc.mns.length));
  for (let i = 1; i < abc.mns.length; i++) {
    const m = abc.mns[i];
    if (m.kind === 7) parts.push(Buffer.from([7]), encU30(m.ns), encU30(m.name));
    else if (m.kind === 0x1b) parts.push(Buffer.from([0x1b]), encU30(m.nss));
  }
  // method_info
  parts.push(encU30(abc.methods.length));
  for (const m of abc.methods) {
    parts.push(encU30(m.paramCount), encU30(m.retMn));
    for (let j = 0; j < m.paramCount; j++) parts.push(encU30(0));
    parts.push(encU30(0), Buffer.from([0]));
  }
  // metadata (0)
  parts.push(encU30(0));
  // classes (1: GearFilterMod)
  parts.push(encU30(1));
  // instance_info (flags=0x00 dynamic, no protectedNs)
  parts.push(encU30(mnMod), encU30(mnObject), Buffer.from([0x00]), encU30(0), encU30(miIinit), encU30(0));
  // class_info (static fields + static methods)
  parts.push(encU30(miCinit), encU30(staticFields.length + staticMethods.length));
  for (const f of staticFields) {
    parts.push(encU30(f), Buffer.from([0x00]), encU30(0), encU30(0), encU30(0));
  }
  for (const [mn, mi] of staticMethods) {
    parts.push(encU30(mn), Buffer.from([0x01]), encU30(0), encU30(mi));
  }
  // script_info (1)
  parts.push(encU30(1), encU30(miSinit), encU30(1), encU30(mnMod), Buffer.from([0x04]), encU30(0), encU30(0));
  // method_body_info
  parts.push(encU30(abc.bodies.length));
  for (const b of abc.bodies) {
    parts.push(encU30(b.mi), encU30(b.maxStack), encU30(b.localCount), encU30(b.initScope), encU30(b.maxScope));
    parts.push(encU30(b.code.length), b.code, encU30(0), encU30(0));
  }
  return Buffer.concat(parts);
}

/* ---------- Patch menu.swf ---------- */
function patchMenuSwf() {
  if (!fs.existsSync(BAK_SWF)) {
    fs.copyFileSync(MENU_SWF, BAK_SWF);
    console.log('Backup dibuat:', BAK_SWF);
  }
  const raw = fs.readFileSync(BAK_SWF);
  const sig = raw.slice(0, 3).toString('ascii'), ver = raw[3];
  const body = sig === 'CWS' ? zlib.inflateSync(raw.slice(8)) : Buffer.from(raw.slice(8));

  const nbits = body[0] >> 3;
  const headerEnd = Math.ceil((5 + 4 * nbits) / 8) + 4;
  let pos = headerEnd;
  const swfTags = [];
  let mainAbcIdx = -1;
  while (pos + 2 <= body.length) {
    const h = body.readUInt16LE(pos); pos += 2;
    const tag = h >> 6;
    let len = h & 0x3f;
    if (len === 0x3f) { len = body.readUInt32LE(pos); pos += 4; }
    const data = body.slice(pos, pos + len);
    pos += len;
    if (tag === 82 && mainAbcIdx === -1) mainAbcIdx = swfTags.length;
    swfTags.push({ tag, data });
    if (tag === 0) break;
  }

  // Parse main ABC structure to append strings/multinames and hook 5 methods
  const abcTagData = swfTags[mainAbcIdx].data;
  const nulPos = abcTagData.indexOf(0, 4);
  const abcPrefix = abcTagData.slice(0, nulPos + 1);
  const abc = abcTagData.slice(nulPos + 1);

  let p = 4;
  const u30 = () => { const r = readU30(abc, p); p = r.next; return r.val; };
  for (let n = u30(); n > 1; n--) u30(); // ints
  for (let n = u30(); n > 1; n--) u30(); // uints
  for (let n = u30(); n > 1; n--) p += 8; // doubles

  const strCountPos = p;
  const strCount = u30();
  const strStart = p;
  const mainStrs = [''];
  for (let i = 1; i < strCount; i++) {
    const l = u30();
    mainStrs.push(abc.slice(p, p + l).toString('utf8'));
    p += l;
  }
  const strEnd = p;

  const nsCount = u30();
  let pubNsIdx = -1;
  for (let i = 1; i < nsCount; i++) {
    const k = abc[p++]; const nm = u30();
    if (k === 0x16 && mainStrs[nm] === '' && pubNsIdx === -1) pubNsIdx = i;
  }
  if (pubNsIdx === -1) throw new Error('Public empty namespace "" not found in menu.swf!');
  for (let n = u30(); n > 1; n--) { const c = u30(); for (let j = 0; j < c; j++) u30(); }

  const mnCountPos = p;
  const mnCount = u30();
  const mnStart = p;
  for (let i = 1; i < mnCount; i++) {
    const k = abc[p++];
    if (k === 7 || k === 0x0d || k === 9 || k === 0x0e) { u30(); u30(); }
    else if (k === 0x0f || k === 0x10 || k === 0x1b || k === 0x1c) { u30(); }
    else if (k === 0x1d) { u30(); const c = u30(); for (let j = 0; j < c; j++) u30(); }
  }
  const mnEnd = p;

  // Skip methods, metadata, classes, scripts to reach method_body_info
  for (let n = u30(); n > 0; n--) { const pc = u30(); u30(); for (let j = 0; j < pc; j++) u30(); u30(); const fl = abc[p++]; if (fl & 8) { const oc = u30(); for (let j = 0; j < oc; j++) { u30(); p++; } } if (fl & 0x80) { for (let j = 0; j < pc; j++) u30(); } }
  for (let n = u30(); n > 0; n--) { u30(); const ic = u30(); for (let j = 0; j < ic; j++) { u30(); u30(); } }
  const cc = u30();
  for (let i = 0; i < cc; i++) { u30(); u30(); const fl = abc[p++]; if (fl & 8) u30(); const ic = u30(); for (let j = 0; j < ic; j++) u30(); u30(); const tc = u30(); for (let j = 0; j < tc; j++) { u30(); const tk = abc[p++], kind = tk & 0xf; if (kind === 0 || kind === 6) { u30(); u30(); if (u30()) p++; } else { u30(); u30(); } if (tk & 0x40) { const x = u30(); for (let k = 0; k < x; k++) u30(); } } }
  for (let i = 0; i < cc; i++) { u30(); const tc = u30(); for (let j = 0; j < tc; j++) { u30(); const tk = abc[p++], kind = tk & 0xf; if (kind === 0 || kind === 6) { u30(); u30(); if (u30()) p++; } else { u30(); u30(); } if (tk & 0x40) { const x = u30(); for (let k = 0; k < x; k++) u30(); } } }
  for (let i = u30(); i > 0; i--) { u30(); const tc = u30(); for (let j = 0; j < tc; j++) { u30(); const tk = abc[p++], kind = tk & 0xf; if (kind === 0 || kind === 6) { u30(); u30(); if (u30()) p++; } else { u30(); u30(); } if (tk & 0x40) { const x = u30(); for (let k = 0; k < x; k++) u30(); } } }

  const mbStart = p;
  const mbc = u30();

  // New strings & multinames to append
  const newStrs = ['GearFilterMod', 'attach', 'detach', 'filterEquip', 'filterSkill', 'gear', 'skill'];
  const strIds = {};
  const addedStrBufs = [];
  newStrs.forEach((s, i) => {
    strIds[s] = strCount + i;
    const b = Buffer.from(s, 'utf8');
    addedStrBufs.push(encU30(b.length), b);
  });

  const newMns = ['GearFilterMod', 'attach', 'detach', 'filterEquip', 'filterSkill'];
  const mnIds = {};
  const addedMnBufs = [];
  newMns.forEach((nm, i) => {
    mnIds[nm] = mnCount + i;
    addedMnBufs.push(Buffer.from([7]), encU30(pubNsIdx), encU30(strIds[nm]));
  });

  // Build hook snippets
  const hookAttachGear = Buffer.concat([
    Buffer.from([0x60]), encU30(mnIds.GearFilterMod),
    Buffer.from([0xd0, 0x2c]), encU30(strIds.gear),
    Buffer.from([0x4f]), encU30(mnIds.attach), encU30(2),
  ]);
  const hookAttachSkill = Buffer.concat([
    Buffer.from([0x60]), encU30(mnIds.GearFilterMod),
    Buffer.from([0xd0, 0x2c]), encU30(strIds.skill),
    Buffer.from([0x4f]), encU30(mnIds.attach), encU30(2),
  ]);
  const hookDetach = Buffer.concat([
    Buffer.from([0x60]), encU30(mnIds.GearFilterMod),
    Buffer.from([0xd0, 0x4f]), encU30(mnIds.detach), encU30(1),
  ]);
  const hookFilterEquip = Buffer.concat([
    Buffer.from([0x60]), encU30(mnIds.GearFilterMod),
    Buffer.from([0xd0, 0x62, 0x0a, 0x46]), encU30(mnIds.filterEquip), encU30(2),
    Buffer.from([0x63, 0x0a]),
  ]);
  const hookFilterSkill = Buffer.concat([
    Buffer.from([0x60]), encU30(mnIds.GearFilterMod),
    Buffer.from([0xd0, 0x62, 0x04, 0x46]), encU30(mnIds.filterSkill), encU30(2),
    Buffer.from([0x2a, 0x63, 0x04, 0xd7]), // dup; setlocal 4; setlocal_3
  ]);

  // Rebuild method bodies with the 5 hooks
  const newBodies = [encU30(mbc)];
  for (let i = 0; i < mbc; i++) {
    const mi = u30(), ms = u30(), lc = u30(), isc = u30(), msc = u30(), cl = u30();
    let code = abc.slice(p, p + cl); p += cl;
    const ecStart = p;
    const ec = u30(); for (let j = 0; j < ec; j++) { u30(); u30(); u30(); u30(); u30(); }
    const tc = u30(); for (let j = 0; j < tc; j++) { u30(); const tk = abc[p++], kind = tk & 0xf; if (kind === 0 || kind === 6) { u30(); u30(); if (u30()) p++; } else { u30(); u30(); } if (tk & 0x40) { const x = u30(); for (let k = 0; k < x; k++) u30(); } }
    const tail = abc.slice(ecStart, p);

    let newMs = ms;
    if (mi === 1446) { // hide: right after d0 30
      code = insertIntoCode(code, 2, hookDetach);
      newMs = Math.max(ms, 4);
    } else if (mi === 1515) { // onEquipment: right before final returnvoid
      code = insertIntoCode(code, code.length - 1, hookAttachGear);
      newMs = Math.max(ms, 4);
    } else if (mi === 1547) { // onSkill: right before final returnvoid
      code = insertIntoCode(code, code.length - 1, hookAttachSkill);
      newMs = Math.max(ms, 5);
    } else if (mi === 1523) { // updateEquipmentList: right after 2nd sortOn (local10.sortOn)
      const pat = Buffer.from('4ffa1d02d060e61a620a', 'hex');
      const at = code.indexOf(pat);
      if (at === -1) throw new Error('sortOn anchor not found in mi=1523');
      code = insertIntoCode(code, at + 4, hookFilterEquip);
      newMs = Math.max(ms, 6);
    } else if (mi === 1598) { // updateSkillList: right after local4.reverse()
      const pat = Buffer.from('62044fcc1d00d060e61ad3', 'hex');
      const at = code.indexOf(pat);
      if (at === -1) throw new Error('reverse anchor not found in mi=1598');
      code = insertIntoCode(code, at + 6, hookFilterSkill);
      newMs = Math.max(ms, 6);
    }

    newBodies.push(encU30(mi), encU30(newMs), encU30(lc), encU30(isc), encU30(msc), encU30(code.length), code, tail);
  }

  const newMainAbc = Buffer.concat([
    abc.slice(0, strCountPos),
    encU30(strCount + newStrs.length),
    abc.slice(strStart, strEnd),
    ...addedStrBufs,
    abc.slice(strEnd, mnCountPos),
    encU30(mnCount + newMns.length),
    abc.slice(mnStart, mnEnd),
    ...addedMnBufs,
    abc.slice(mnEnd, mbStart),
    ...newBodies,
  ]);

  swfTags[mainAbcIdx].data = Buffer.concat([abcPrefix, newMainAbc]);

  // Build 2nd DoABC tag for GearFilterMod and insert right BEFORE main DoABC (so class is defined before MapMenu calls it!)
  const modAbc = buildGearFilterModAbc();
  const modTagData = Buffer.concat([Buffer.from([0x01, 0x00, 0x00, 0x00]), Buffer.from('GearFilterMod\0', 'utf8'), modAbc]);
  swfTags.splice(mainAbcIdx, 0, { tag: 82, data: modTagData });

  const newBody = Buffer.concat([
    body.slice(0, headerEnd),
    ...swfTags.map(t => encodeTag(t.tag, t.data)),
  ]);
  const hdr = Buffer.alloc(8);
  hdr.write(sig, 0, 'ascii');
  hdr[3] = ver;
  hdr.writeUInt32LE(newBody.length + 8, 4);
  const out = sig === 'CWS' ? Buffer.concat([hdr, zlib.deflateSync(newBody, { level: 9 })]) : Buffer.concat([hdr, newBody]);
  fs.writeFileSync(MENU_SWF, out);
  console.log('BERHASIL! menu.swf dipatch dengan GearFilterMod (Search + Filter Efek + Sort Damage).');
  console.log('  Ukuran baru:', out.length, 'byte (backup asli:', BAK_SWF + ')');
}

patchMenuSwf();
