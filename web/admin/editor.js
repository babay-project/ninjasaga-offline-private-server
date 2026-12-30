'use strict';
/**
 * Ninja Saga Game Database Editor Pro (data_library_en.swf)
 * Category-specific, schema-safe visual + JSON editor for all 13 DB tables:
 * WEAPON, SKILL, ENEMY, BACK_ITEM, BODY_SET_BOY, BODY_SET_GIRL, HAIR,
 * ITEM, ACCESSORY, PET, BLOODLINE_SKILL, SENJUTSU_SKILL, GEAR_SET
 */

const $ = id => document.getElementById(id);

const TABLE_LABELS = {
  WEAPON:          '⚔️ Weapons',
  SKILL:           '🔥 Jutsu / Skills',
  ENEMY:           '👹 Boss & Enemies',
  BACK_ITEM:       '🪽 Back Items',
  ACCESSORY:       '💍 Accessories',
  PET:             '🦊 Pets',
  BLOODLINE_SKILL: '👁️ Talent Skills',
  SENJUTSU_SKILL:  '🐍 Senjutsu Skills',
  BODY_SET_BOY:    '🥋 Clothes (Boy)',
  BODY_SET_GIRL:   '👘 Clothes (Girl)',
  HAIR:            '💇 Hairs',
  ITEM:            '🧪 Items & Materials',
  GEAR_SET:        '🛡️ Gear Sets',
};

const EFFECT_HINTS = {
  // Weapon / Back / Accessory / Gear Set
  attacker_damage_bonus: 'Tambah damage serangan penyerang (%)',
  attacker_critical_damage_bonus: 'Tambah damage serangan kritikal (%)',
  attacker_restore_cp_present: 'Pulihkan CP penyerang saat menyerang (%)',
  attacker_restore_hp_present: 'Pulihkan HP penyerang saat menyerang (%)',
  absorb_attacker_hp_present: 'Serap HP lawan menjadi HP sendiri (%)',
  absorb_buff: 'Serap buff lawan saat menyerang',
  add_hp_amount: 'Pulihkan HP flat setiap turn',
  add_hp_amount_present: 'Pulihkan HP persentase (%) setiap turn',
  add_cp_amount: 'Pulihkan CP flat setiap turn',
  add_cp_amount_present: 'Pulihkan CP persentase (%) setiap turn',
  add_sp_amount_present: 'Pulihkan SP Senjutsu (%) setiap turn',
  add_critical_chance: 'Tambah peluang Critical (%)',
  add_dodge_bonus: 'Tambah peluang Dodge (%)',
  add_dodge_random: 'Tambah peluang Dodge acak (%)',
  add_dodge_reduction: 'Kurangi Dodge lawan / tambah akurasi (%)',
  add_damage_bonus: 'Tambah semua damage (%)',
  add_purify_chance: 'Peluang Purify hapus debuff tiap turn (%)',
  add_feedback_chance: 'Peluang pantulkan damage kembali ke lawan (%)',
  add_combustion_chance: 'Peluang aktifkan Combustion (bakar HP %) tiap turn',
  accurate: 'Tingkatkan akurasi serangan (%)',
  attack_reduce_cooldown: 'Kurangi cooldown jutsu saat menyerang',
  backitem_guard: 'Peluang aktifkan Full Guard (kebal damage)',
  blood_feed: 'Lifesteal / serap HP dari damage yang diberikan (%)',
  effect_agility: 'Tambah Agility karakter',
  effect_max_hp_present: 'Tambah Max HP (%)',
  effect_max_cp_present: 'Tambah Max CP (%)',
  reduce_damage_bonus: 'Kurangi damage yang diterima (%)',
  reduce_damage_amount: 'Kurangi damage yang diterima (flat)',
  recieve_damage_cp: 'Pulihkan CP saat menerima damage (%)',
  guard_below_damage: 'Aktifkan Guard jika menerima damage besar',
  rewind: 'Peluang kurangi cooldown semua skill (Rewind)',
  attacker_bleeding: 'Beri efek Bleeding ke lawan saat menyerang',
  attacker_burning: 'Beri efek Burn ke lawan saat menyerang',
  attacker_freeze: 'Beri efek Freeze ke lawan saat menyerang',
  attacker_poison: 'Beri efek Poison ke lawan saat menyerang',
  attacker_bundle: 'Beri efek Bundle (ikat/stun) ke lawan',
  attacker_blind: 'Beri efek Blind (turunkan akurasi) ke lawan',
  attacker_reduce_hp_present: 'Kurangi HP lawan (%) saat menyerang',
  // Jutsu / Pet / Boss Skill
  stun: 'Stun: lawan tidak bisa bergerak selama durasi turn',
  sleep: 'Sleep: lawan tertidur hingga terkena serangan / durasi habis',
  freeze: 'Freeze: lawan membeku & tidak bisa beraksi',
  restriction: 'Restriction: kunci jutsu lawan tidak bisa dipakai',
  burn: 'Burn: kurangi HP lawan (%) tiap turn',
  bleeding: 'Bleeding: lawan menerima ekstra damage (%) tiap diserang',
  poison: 'Poison: racuni HP lawan (%) tiap turn',
  blind: 'Blind: kurangi akurasi lawan (%)',
  fear: 'Fear / Chaos: lawan kehilangan kendali aksi',
  chaos: 'Chaos: aksi lawan menjadi acak / menyerang diri sendiri',
  weak: 'Weaken: kurangi damage serangan lawan (%)',
  purify: 'Purify: bersihkan semua debuff pada target',
  disperse: 'Disperse: hapus semua buff pada lawan',
  guard: 'Guard: lindungi diri / kurangi damage masuk',
  reflect: 'Reflect: pantulkan sebagian damage ke penyerang (%)',
  drain_hp: 'Drain HP: sedot HP lawan ke diri sendiri (%)',
  drain_cp: 'Drain CP: sedot CP lawan ke diri sendiri (%)',
  reduce_hp: 'Kurangi HP lawan (%)',
  reduce_cp: 'Kurangi CP lawan (%)',
  restore_hp: 'Pulihkan HP target (%)',
  restore_cp: 'Pulihkan CP target (%)',
  charge: 'Charge: tambah CP / buff serangan berikutnya',
  'no effect': 'Tanpa efek tambahan (serangan murni)',
  // Talent / Senjutsu
  bl_update_hp: 'Talent: ubah HP target (% negatif=damage/DoT, positif=heal)',
  bl_update_cp: 'Talent: ubah CP target (%)',
  bl_stun: 'Talent: Stun target selama durasi turn',
  bl_dodge: 'Talent: ubah Dodge target (%)',
  bl_damage: 'Talent: ubah Damage target (%)',
  bl_critical: 'Talent: ubah Critical target (%)',
  bl_purify: 'Talent: bersihkan debuff (Purify)',
  bl_guard: 'Talent: aktifkan Guard / perisai',
};

function getEffectHint(type) {
  const t = String(type || '').trim();
  if (!t) return 'Pilih atau ketik kode effect dari katalog resmi game.';
  if (EFFECT_HINTS[t]) return '💡 ' + EFFECT_HINTS[t];
  // Auto-generate readable Indonesian hint from snake_case code
  const lower = t.toLowerCase();
  const hints = [];
  if (lower.includes('hp')) hints.push('HP');
  if (lower.includes('cp')) hints.push('CP');
  if (lower.includes('sp')) hints.push('SP');
  if (lower.includes('damage') || lower.includes('dmg')) hints.push('Damage');
  if (lower.includes('dodge')) hints.push('Dodge');
  if (lower.includes('crit')) hints.push('Critical');
  if (lower.includes('purify')) hints.push('Purify Debuff');
  if (lower.includes('stun')) hints.push('Stun');
  if (lower.includes('burn')) hints.push('Burn');
  if (lower.includes('bleed')) hints.push('Bleeding');
  if (lower.includes('poison')) hints.push('Poison');
  if (lower.includes('freeze')) hints.push('Freeze');
  if (lower.includes('blind')) hints.push('Blind');
  if (lower.includes('guard')) hints.push('Guard');
  if (lower.includes('cooldown')) hints.push('Cooldown');
  if (lower.includes('agility') || lower.includes('speed')) hints.push('Agility/Speed');
  if (lower.includes('absorb') || lower.includes('drain')) hints.push('Serap/Drain');
  if (lower.includes('reduce')) hints.push('Pengurangan');
  if (lower.includes('restore') || lower.includes('heal') || lower.includes('add')) hints.push('Pemulihan/Bonus');
  return hints.length
    ? `💡 Efek game resmi (${t}): terkait ${hints.join(', ')}.`
    : `💡 Efek game resmi: ${t}`;
}

const SUB_LABELS = {
  WEAPON: [
    { id: 'all', label: 'Semua' },
    { id: 'sw', label: '⚔️ [SW]' },
    { id: 'nsg', label: '🔥 [NSG]' },
    { id: 'clan', label: '🏯 Clan/Season' },
    { id: 'shadow_war', label: '🌑 Shadow War' },
    { id: 'hunting', label: '🎯 Hunting/Boss' },
    { id: 'event', label: '🎉 Event' },
    { id: 'ori', label: '⭐ Shop/Ori' },
    { id: 'modified', label: '✏️ Diedit' },
  ],
  BACK_ITEM: [
    { id: 'all', label: 'Semua' },
    { id: 'sw', label: '⚔️ [SW]' },
    { id: 'nsg', label: '🔥 [NSG]' },
    { id: 'clan', label: '🏯 Clan/Season' },
    { id: 'shadow_war', label: '🌑 Shadow War' },
    { id: 'hunting', label: '🎯 Hunting/Boss' },
    { id: 'event', label: '🎉 Event' },
    { id: 'ori', label: '⭐ Ori' },
    { id: 'modified', label: '✏️ Diedit' },
  ],
  BODY_SET_BOY: [
    { id: 'all', label: 'Semua' },
    { id: 'sw', label: '⚔️ [SW]' },
    { id: 'nsg', label: '🔥 [NSG]' },
    { id: 'clan', label: '🏯 Clan' },
    { id: 'event', label: '🎉 Event' },
    { id: 'ori', label: '⭐ Ori' },
    { id: 'modified', label: '✏️ Diedit' },
  ],
  BODY_SET_GIRL: [
    { id: 'all', label: 'Semua' },
    { id: 'sw', label: '⚔️ [SW]' },
    { id: 'nsg', label: '🔥 [NSG]' },
    { id: 'clan', label: '🏯 Clan' },
    { id: 'event', label: '🎉 Event' },
    { id: 'ori', label: '⭐ Ori' },
    { id: 'modified', label: '✏️ Diedit' },
  ],
  HAIR: [
    { id: 'all', label: 'Semua' },
    { id: 'sw', label: '⚔️ [SW]' },
    { id: 'nsg', label: '🔥 [NSG]' },
    { id: 'nz', label: '🌸 [NZ]' },
    { id: 'event', label: '🎉 Event' },
    { id: 'ori', label: '⭐ Ori' },
    { id: 'modified', label: '✏️ Diedit' },
  ],
  ACCESSORY: [
    { id: 'all', label: 'Semua' },
    { id: 'nsg', label: '🔥 [NSG]' },
    { id: 'clan', label: '🏯 Clan' },
    { id: 'event', label: '🎉 Event' },
    { id: 'ori', label: '⭐ Ori' },
    { id: 'modified', label: '✏️ Diedit' },
  ],
  SKILL: [
    { id: 'all', label: 'Semua' },
    { id: 'fire', label: '🔥 Fire' },
    { id: 'wind', label: '🌪️ Wind' },
    { id: 'water', label: '💧 Water' },
    { id: 'earth', label: '🪨 Earth' },
    { id: 'lightning', label: '⚡ Lightning' },
    { id: 'taijutsu', label: '🥊 Taijutsu' },
    { id: 'genjutsu', label: '👁️ Genjutsu' },
    { id: 'other', label: '💀 Kinjutsu/Lain' },
    { id: 'modified', label: '✏️ Diedit' },
  ],
  ENEMY: [
    { id: 'all', label: 'Semua' },
    { id: 'boss', label: '👑 Boss (HP≥10k)' },
    { id: 'normal', label: '⚔️ Normal' },
    { id: 'modified', label: '✏️ Diedit' },
  ],
};

function classifyEffectTarget(type) {
  const t = String(type || '').toLowerCase();
  if (t.includes('all_cp') || t.includes('all_hp') || t.includes('team') || t.includes('ally') || t.includes('party') || t.includes('add_all_')) {
    return { tgt: 'team', label: 'TEAM', cls: 'ed-tgt-team' };
  }
  if (/stun|sleep|freeze|restrict|burn|bleed|poison|blind|fear|chaos|weak|bundle|disperse|internal_injury|darkness|defender_|reduce_hp|reduce_cp|drain_|slow|silence|curse|seal|pet_weaken/.test(t)) {
    return { tgt: 'enemy', label: 'ENEMY', cls: 'ed-tgt-enemy' };
  }
  if (/add_hp|add_cp|add_sp|restore_|heal|dodge|critical|purify|guard|reflect|feedback|charge|agility|accurate|damage_bonus|max_hp|max_cp|reduce_damage|blood_feed|absorb|rewind|berserk|shield|rage|focus|recieve_damage|cooldown/.test(t)) {
    return { tgt: 'self', label: 'SELF', cls: 'ed-tgt-self' };
  }
  return { tgt: 'mix', label: 'MIX/KHUSUS', cls: 'ed-tgt-mix' };
}

function classifyEffectGroup(type) {
  const t = String(type || '').toLowerCase();
  if (/stun|sleep|freeze|restrict|bundle|chaos|fear|blind|silence|seal/.test(t)) return 'cc';
  if (/burn|bleed|poison|combustion|internal_injury/.test(t)) return 'dot';
  if (/hp|cp|sp|heal|restore|drain|blood_feed/.test(t)) return 'regen';
  return 'other';
}

const edState = {
  tables: [],
  catalog: { effects: {}, enums: {} },
  currentTable: 'WEAPON',
  currentSub: 'all',
  query: '',
  page: 1,
  pageSize: 40,
  listData: null,
  currentKey: null,
  currentRecord: null,
  currentModified: false,
  selectedSkillLvIdx: 0,
  jsonExpanded: false,
  encyQuery: '',
  encyFilter: 'all',
  encyVisible: true,
};

function toast(msg, isError = false) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'ns-toast show' + (isError ? ' error' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 3800);
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/* ==================== LOADERS ==================== */
async function loadCatalog() {
  try {
    const res = await api('/api/editor/catalog');
    edState.catalog = { effects: res.effects || {}, enums: res.enums || {} };
    buildDatalists();
  } catch (e) {
    console.warn('Gagal memuat effect catalog:', e);
  }
}

function buildDatalists() {
  const box = $('edDatalists');
  if (!box) return;
  let html = '';
  for (const [cat, list] of Object.entries(edState.catalog.effects || {})) {
    html += `<datalist id="dl_eff_${cat}">` +
      list.map(it => `<option value="${escapeHtml(it.type)}">${escapeHtml(it.type)} (${it.count}x)</option>`).join('') +
      `</datalist>`;
  }
  box.innerHTML = html;
}

async function loadTables() {
  const res = await api('/api/editor/tables');
  edState.tables = res.tables || [];
  renderTableTabs();
}

async function loadList() {
  const params = new URLSearchParams({
    table: edState.currentTable,
    sub: edState.currentSub,
    q: edState.query,
    page: String(edState.page),
    pageSize: String(edState.pageSize),
  });
  const res = await api('/api/editor/list?' + params.toString());
  edState.listData = res;
  renderSubPills();
  renderList();
}

function renderSubPills() {
  const box = $('edSubPills');
  if (!box || !edState.listData) return;
  const counts = edState.listData.subCounts || {};
  const defs = SUB_LABELS[edState.currentTable] || [
    { id: 'all', label: 'Semua' },
    { id: 'modified', label: '✏️ Diedit' },
  ];
  box.innerHTML = defs
    .filter(d => d.id === 'all' || d.id === 'modified' || (counts[d.id] || 0) > 0)
    .map(d => {
      const cnt = counts[d.id] || 0;
      const active = d.id === edState.currentSub;
      return `<button type="button" class="ed-sub-pill ${active ? 'active' : ''}" data-sub="${d.id}">${d.label} <span>${cnt}</span></button>`;
    }).join('');
}

function getActiveEncyCatalogKey() {
  const t = edState.currentTable;
  if (t === 'PET') return 'PET_SKILL';
  if (t === 'ENEMY') return 'ENEMY_SKILL';
  if (['WEAPON', 'SKILL', 'BACK_ITEM', 'ACCESSORY', 'BLOODLINE_SKILL', 'SENJUTSU_SKILL', 'ITEM', 'GEAR_SET'].includes(t)) return t;
  return 'WEAPON';
}

function renderEncyclopedia() {
  const listEl = $('edEncyList');
  if (!listEl) return;
  const catKey = getActiveEncyCatalogKey();
  const rawList = edState.catalog.effects[catKey] || [];
  const q = edState.encyQuery.trim().toLowerCase();
  const f = edState.encyFilter;

  const filtered = rawList.filter(it => {
    const tgtInfo = classifyEffectTarget(it.type);
    const grp = classifyEffectGroup(it.type);
    if (f === 'self' && tgtInfo.tgt !== 'self') return false;
    if (f === 'team' && tgtInfo.tgt !== 'team') return false;
    if (f === 'enemy' && tgtInfo.tgt !== 'enemy') return false;
    if (f === 'cc' && grp !== 'cc') return false;
    if (f === 'dot' && grp !== 'dot') return false;
    if (f === 'regen' && grp !== 'regen') return false;
    if (q) {
      const hint = getEffectHint(it.type).toLowerCase();
      if (!it.type.toLowerCase().includes(q) && !hint.includes(q)) return false;
    }
    return true;
  });

  if ($('edEncyCount')) $('edEncyCount').textContent = String(filtered.length);
  const canApply = Boolean(edState.currentRecord) && ['WEAPON','SKILL','BACK_ITEM','ACCESSORY','PET','BLOODLINE_SKILL','SENJUTSU_SKILL','ENEMY','ITEM','GEAR_SET'].includes(edState.currentTable);

  listEl.innerHTML = filtered.map((it, idx) => {
    const tgt = classifyEffectTarget(it.type);
    const s = it.sample || {};
    const sampleParts = [];
    if (s.amount !== undefined) sampleParts.push(`Amt:${s.amount}`);
    if (s.chance !== undefined) sampleParts.push(`Ch:${s.chance}%`);
    if (s.duration !== undefined) sampleParts.push(`Dur:${s.duration}t`);
    return `
      <div class="ed-ency-card">
        <div class="ed-ency-head">
          <span class="ed-ency-code">${idx + 1}. ${escapeHtml(it.type)}</span>
          <span class="ed-tgt ${tgt.cls}">${tgt.label}</span>
        </div>
        <div class="ed-ency-desc">${escapeHtml(getEffectHint(it.type).replace(/^💡\s*/, ''))}</div>
        <div class="ed-ency-foot">
          <span>${sampleParts.join(' • ') || 'Efek standar'} (${it.count}x)</span>
          <button type="button" class="ns-mini-btn" data-encyapply="${escapeHtml(it.type)}" ${canApply ? '' : 'disabled title="Pilih item dulu di kiri"'}>➕ Pakai</button>
        </div>
      </div>
    `;
  }).join('') || '<div class="ed-empty" style="padding:20px;">Tidak ada efek yang cocok dengan filter.</div>';
}

function applyEffectFromEncyclopedia(effType) {
  const rec = edState.currentRecord;
  const tbl = edState.currentTable;
  if (!rec) return toast('Pilih item dulu di kolom kiri!', true);
  const catKey = getActiveEncyCatalogKey();
  const sample = ((edState.catalog.effects[catKey] || []).find(x => x.type === effType) || {}).sample || {};
  const amt = sample.amount != null ? sample.amount : 15;
  const ch = sample.chance != null ? sample.chance : 100;
  const dur = sample.duration != null ? sample.duration : 2;

  if (['WEAPON', 'BACK_ITEM', 'ACCESSORY', 'GEAR_SET'].includes(tbl)) {
    if (!Array.isArray(rec.effect)) rec.effect = [];
    rec.effect.push({ type: effType, amount: amt, chance: ch, duration: dur });
  } else if (tbl === 'SKILL') {
    rec.effect = { type: effType, amount: amt, duration: dur };
  } else if (tbl === 'ITEM') {
    rec.effect = effType;
    if (rec.amount !== undefined && !rec.amount) rec.amount = amt;
    if (rec.duration !== undefined && !rec.duration) rec.duration = dur;
  } else if (tbl === 'BLOODLINE_SKILL' || tbl === 'SENJUTSU_SKILL') {
    const lv = Array.isArray(rec.effect) ? rec.effect[edState.selectedSkillLvIdx] : null;
    if (!lv) return toast('Skill ini tidak punya tabel level.', true);
    const slot = [1, 2, 3].find(s => !lv[`effect_type_${s}`]) || 1;
    lv[`effect_type_${slot}`] = effType;
    lv[`effect_amount_${slot}`] = amt;
    lv[`duration_${slot}`] = dur;
    lv[`effect_target_${slot}`] = sample.target != null ? sample.target : 1;
    lv[`effect_chancetohit_${slot}`] = 100;
    lv[`effect_chancetoeffect_${slot}`] = ch;
  } else if (tbl === 'PET') {
    if (!Array.isArray(rec.skill) || !rec.skill.length) return toast('Pet belum punya skill.', true);
    const sk = rec.skill[rec.skill.length - 1];
    if (!Array.isArray(sk.effect)) sk.effect = [];
    if (sk.effect.length === 1 && sk.effect[0].type === 'no effect') sk.effect = [];
    sk.effect.push({ type: effType, amount: amt, duration: dur });
  } else if (tbl === 'ENEMY') {
    if (!Array.isArray(rec.skill) || !rec.skill.length) return toast('Boss belum punya serangan.', true);
    const sk = rec.skill[rec.skill.length - 1];
    if (!Array.isArray(sk.effect)) sk.effect = [];
    sk.effect.push({ type: effType, amount: amt, duration: dur });
  } else {
    return toast('Kategori kosmetik ini tidak memakai efek battle.', true);
  }
  renderRecordEditor();
  toast(`✅ Efek "${effType}" ditambahkan! Klik Simpan & Compile.`);
}

async function loadRecord(table, key) {
  try {
    const res = await api(`/api/editor/record?table=${encodeURIComponent(table)}&key=${encodeURIComponent(key)}`);
    edState.currentKey = res.key;
    edState.currentRecord = res.record;
    edState.currentModified = res.modified;
    edState.selectedSkillLvIdx = 0;
    renderList();
    renderRecordEditor();
  } catch (e) {
    toast('Gagal memuat item: ' + e.message, true);
  }
}

/* ==================== RENDERERS ==================== */
function renderTableTabs() {
  $('edTableTabs').innerHTML = edState.tables.map(t => {
    const active = t.name === edState.currentTable;
    const modBadge = t.modifiedCount > 0 ? `<span class="ed-badge-mod">${t.modifiedCount} edit</span>` : '';
    return `
      <button class="ed-tab ${active ? 'active' : ''}" data-tbl="${escapeHtml(t.name)}">
        ${TABLE_LABELS[t.name] || t.name}
        <span class="ed-badge">${t.count}</span>
        ${modBadge}
      </button>
    `;
  }).join('');
}

function renderList() {
  const d = edState.listData;
  if (!d) return;
  $('edListTitle').textContent = TABLE_LABELS[d.table] || d.table;
  $('edTotalCount').textContent = String(d.total);

  $('edList').innerHTML = d.items.map(it => {
    const sel = it.key === edState.currentKey;
    const metaParts = [];
    if (it.level != null) metaParts.push(`Lv.${it.level}`);
    if (it.damage != null && it.damage !== 0) metaParts.push(`⚔️ ${it.damage}`);
    if (it.hp != null) metaParts.push(`❤️ ${Number(it.hp).toLocaleString('id-ID')}`);
    if (it.cp != null && it.cp !== 0) metaParts.push(`🌀 ${Number(it.cp).toLocaleString('id-ID')}`);
    if (it.cooldown != null && it.cooldown !== 0) metaParts.push(`⏱️ CD:${it.cooldown}`);
    if (it.type) metaParts.push(String(it.type).toUpperCase());
    if (it.modified) metaParts.push('<span style="color:#6effa8;font-weight:800;">● DIUBAH</span>');
    return `
      <div class="ed-row ${sel ? 'selected' : ''} ${it.modified ? 'modified' : ''}" data-key="${escapeHtml(it.key)}">
        <div class="ed-row-top">
          <span>${escapeHtml(it.name || it.key)}</span>
          <span class="ns-id-pill" style="font-size:10px;">${escapeHtml(it.key)}</span>
        </div>
        <div class="ed-row-meta">${metaParts.join(' • ')}</div>
      </div>
    `;
  }).join('') || '<div class="ed-empty">Tidak ada item yang cocok.</div>';

  $('edPager').innerHTML = `
    <button class="ns-mini-btn" id="edPrev" ${d.page <= 1 ? 'disabled' : ''}>◀ Prev</button>
    <span>Hal ${d.page} / ${d.pages}</span>
    <button class="ns-mini-btn" id="edNext" ${d.page >= d.pages ? 'disabled' : ''}>Next ▶</button>
  `;
  const prev = $('edPrev'), next = $('edNext');
  if (prev) prev.onclick = () => { if (edState.page > 1) { edState.page--; loadList(); } };
  if (next) next.onclick = () => { if (edState.page < d.pages) { edState.page++; loadList(); } };
}

/* ==================== FORM HELPERS ==================== */
const numField = (id, label, val, step = 'any') => `
  <div class="field">
    <label>${label}</label>
    <input type="number" step="${step}" id="${id}" class="ns-input ed-bind" value="${val != null ? val : 0}" />
  </div>
`;
const txtField = (id, label, val, placeholder = '') => `
  <div class="field">
    <label>${label}</label>
    <input type="text" id="${id}" class="ns-input ed-bind" value="${escapeHtml(val != null ? val : '')}" placeholder="${escapeHtml(placeholder)}" />
  </div>
`;
const selField = (id, label, val, options) => {
  const cur = String(val == null ? '' : val);
  const opts = options.slice();
  if (cur && !opts.some(o => String(o.v) === cur)) {
    opts.unshift({ v: cur, l: `${cur} (Saat Ini)` });
  }
  return `
    <div class="field">
      <label>${label}</label>
      <select id="${id}" class="ns-input ed-bind">
        ${opts.map(o => `<option value="${escapeHtml(o.v)}" ${String(o.v) === cur ? 'selected' : ''}>${escapeHtml(o.l)}</option>`).join('')}
      </select>
    </div>
  `;
};
const chkField = (id, label, val) => `
  <label><input type="checkbox" id="${id}" class="ed-bind-chk" ${val ? 'checked' : ''} /> ${label}</label>
`;

function renderQuickEffectChips(catKey, targetAction) {
  const list = (edState.catalog.effects[catKey] || []).slice(0, 12);
  if (!list.length) return '';
  return `
    <div class="ed-chips">
      <span style="font-size:11px;color:#f5d08a;font-weight:700;margin-right:4px;">Efek Populer:</span>
      ${list.map(it => `<button type="button" class="ed-chip" data-quickeff="${escapeHtml(it.type)}" data-quickcat="${escapeHtml(catKey)}" data-quickaction="${targetAction}">+ ${escapeHtml(it.type)}</button>`).join('')}
    </div>
  `;
}

function renderRecordEditor() {
  const rec = edState.currentRecord;
  const tbl = edState.currentTable;
  const key = edState.currentKey;
  if (!rec) return;

  $('edDetailTitle').innerHTML = `${escapeHtml(rec.name || key)} <span class="ns-id-pill">${escapeHtml(tbl)}.${escapeHtml(key)}</span> ${edState.currentModified ? '<span class="ed-badge-mod">DIUBAH</span>' : ''}`;
  $('btnSaveRecord').disabled = false;
  $('btnResetRecord').disabled = false;
  $('btnFloatingSaveDb').classList.add('visible');

  let html = '';

  // 1. CATEGORY-SPECIFIC PRESET BAR
  html += `<div class="ed-preset-bar">`;
  if (tbl === 'WEAPON') {
    html += `<button type="button" class="ns-btn ns-btn-gold" id="presetWpnOp">⚡ OP Weapon (DMG 2500, Crit/Dodge +50%)</button>`;
    html += `<button type="button" class="ns-btn ns-btn-green" id="presetWpnBal">⚖️ Balanced Lv.90 (DMG 650)</button>`;
    html += `<button type="button" class="ns-btn ns-btn-wood" id="presetAutoDesc">📝 Auto-Deskripsi dari Efek</button>`;
  } else if (tbl === 'BACK_ITEM') {
    html += `<button type="button" class="ns-btn ns-btn-gold" id="presetBackOp">🪽 OP Back Item (+30% DMG, Regen HP/CP 10%, Guard)</button>`;
    html += `<button type="button" class="ns-btn ns-btn-green" id="presetBackTank">🛡️ Tank &amp; Purify (+25% Purify, +20% Dodge)</button>`;
    html += `<button type="button" class="ns-btn ns-btn-wood" id="presetAutoDesc">📝 Auto-Deskripsi dari Efek</button>`;
  } else if (tbl === 'ACCESSORY') {
    html += `<button type="button" class="ns-btn ns-btn-gold" id="presetAcsyOp">💍 OP Accessory (+25% DMG, +25% Crit, +15% HP)</button>`;
    html += `<button type="button" class="ns-btn ns-btn-wood" id="presetAutoDesc">📝 Auto-Deskripsi dari Efek</button>`;
  } else if (tbl === 'SKILL') {
    html += `<button type="button" class="ns-btn ns-btn-gold" id="presetSkillOp">🔥 OP Jutsu (DMG 5000, CP 10, CD 0)</button>`;
    html += `<button type="button" class="ns-btn ns-btn-green" id="presetSkillNoCd">⏱️ Cooldown 0 &amp; CP 0</button>`;
    html += `<button type="button" class="ns-btn ns-btn-wood" id="presetSkillStun">⚡ Stun 3 Turn</button>`;
  } else if (tbl === 'PET') {
    html += `<button type="button" class="ns-btn ns-btn-gold" id="presetPetOp">🦊 OP Pet (Rate 100%, Semua Skill CD 0)</button>`;
  } else if (tbl === 'BLOODLINE_SKILL' || tbl === 'SENJUTSU_SKILL') {
    html += `<button type="button" class="ns-btn ns-btn-gold" id="presetBlOp">⚡ CD 0 &amp; Buff Semua Level 2x</button>`;
    html += `<button type="button" class="ns-btn ns-btn-green" id="presetBl100">🎯 100% Chance Semua Level</button>`;
  } else if (tbl === 'ENEMY') {
    html += `<button type="button" class="ns-btn ns-btn-gold" id="presetBossBuff">💪 Boss 2x Kuat (HP/CP 2x, Reward 3x)</button>`;
    html += `<button type="button" class="ns-btn ns-btn-green" id="presetBossEasy">🩹 Boss Santai (HP 10.000, Reward 5x)</button>`;
  }
  html += `</div>`;

  // 2. BASIC INFO SECTION
  html += `
    <div class="ed-section">
      <div class="ed-section-title"><span>📋 Informasi Utama</span><span class="ed-badge-info">SWF: ${escapeHtml(rec.swfName || rec.swf_name || '-')}</span></div>
      <div class="form-row-2">
        ${txtField('ef_name', 'Nama Item / Jutsu / Boss / Pet', rec.name)}
        ${rec.level !== undefined ? numField('ef_level', 'Level Requirement / Boss Level', rec.level, 1) : txtField('ef_id_ro', 'Record ID', key)}
      </div>
      <div class="field mt-4">
        <label>Deskripsi (Tooltip In-Game)</label>
        <input type="text" id="ef_desc" class="ns-input ed-bind" value="${escapeHtml(rec.description || '')}" />
      </div>
      <div class="ed-toggle-row">
        ${rec.vendor !== undefined ? chkField('ef_vendor', '🏪 Muncul di Shop (vendor)', rec.vendor) : ''}
        ${rec.sellable !== undefined ? chkField('ef_sellable', '💰 Bisa Dijual (sellable)', rec.sellable) : ''}
        ${rec.premium !== undefined ? chkField('ef_premium', '👑 Emblem/Premium', rec.premium) : ''}
        ${rec.level_lock !== undefined ? chkField('ef_level_lock', '🔒 Level Lock', rec.level_lock) : ''}
        ${rec.randomBattle !== undefined ? chkField('ef_randomBattle', '🎲 Random Battle', rec.randomBattle) : ''}
      </div>
    </div>
  `;

  // 3. CATEGORY-SPECIFIC STATS & EDITORS
  if (tbl === 'WEAPON') {
    const anims = (edState.catalog.enums.weaponAnimations || ['attack_01','attack_02','attack_03','attack_04','attack_05','attack_06'])
      .map(a => ({ v: a, l: a }));
    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>⚔️ Statistik Senjata &amp; Harga</span></div>
        <div class="ed-form-4">
          ${numField('ef_damage', '⚔️ Damage', rec.damage, 1)}
          ${numField('ef_agility', '⚡ Agility', rec.agility, 1)}
          ${numField('ef_dodge', '💨 Dodge %', rec.dodge, 1)}
          ${numField('ef_critical', '💥 Critical %', rec.critical, 1)}
          ${selField('ef_animation', '🎬 Animasi Serangan', rec.animation || 'attack_06', anims)}
          ${numField('ef_rarity', '⭐ Rarity (1–5)', rec.rarity, 1)}
          ${numField('ef_gold', '🪙 Harga Gold', rec.gold, 1)}
          ${numField('ef_token', '💎 Harga Token', rec.token != null ? rec.token : rec.crystal, 1)}
          ${numField('ef_crystal', '💠 Crystal', rec.crystal, 1)}
          ${numField('ef_prestige', '🏯 Clan Prestige', rec.prestige, 1)}
          ${numField('ef_pvp_point', '⚔️ PvP Point', rec.pvp_point, 1)}
          ${numField('ef_merit', '🎖️ Merit', rec.merit, 1)}
        </div>
      </div>
    `;
    html += renderArrayEffectSection('WEAPON', rec.effect, '✨ Weapon Effects (Katalog Lengkap ' + (edState.catalog.effects.WEAPON || []).length + ' Efek Resmi)');
  }
  else if (tbl === 'BACK_ITEM') {
    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>🪽 Statistik Back Item &amp; Harga</span></div>
        <div class="ed-form-4">
          ${numField('ef_damage', '⚔️ Damage', rec.damage, 1)}
          ${numField('ef_agility', '⚡ Agility', rec.agility, 1)}
          ${numField('ef_dodge', '💨 Dodge %', rec.dodge, 1)}
          ${numField('ef_critical', '💥 Critical %', rec.critical, 1)}
          ${numField('ef_rarity', '⭐ Rarity (1–5)', rec.rarity, 1)}
          ${numField('ef_gold', '🪙 Harga Gold', rec.gold, 1)}
          ${numField('ef_token', '💎 Harga Token', rec.token != null ? rec.token : rec.crystal, 1)}
          ${numField('ef_crystal', '💠 Crystal', rec.crystal, 1)}
          ${numField('ef_prestige', '🏯 Clan Prestige', rec.prestige, 1)}
          ${numField('ef_pvp_point', '⚔️ PvP Point', rec.pvp_point, 1)}
          ${numField('ef_merit', '🎖️ Merit', rec.merit, 1)}
        </div>
      </div>
    `;
    html += renderArrayEffectSection('BACK_ITEM', rec.effect, '✨ Back Item Effects (Katalog Lengkap ' + (edState.catalog.effects.BACK_ITEM || []).length + ' Efek Resmi)');
  }
  else if (tbl === 'ACCESSORY') {
    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>💍 Statistik Accessory &amp; Harga</span></div>
        <div class="ed-form-4">
          ${numField('ef_damage', '⚔️ Damage', rec.damage, 1)}
          ${numField('ef_agility', '⚡ Agility', rec.agility, 1)}
          ${numField('ef_rarity', '⭐ Rarity (1–5)', rec.rarity, 1)}
          ${numField('ef_gold', '🪙 Harga Gold', rec.gold, 1)}
          ${numField('ef_token', '💎 Harga Token', rec.token != null ? rec.token : rec.crystal, 1)}
          ${numField('ef_crystal', '💠 Crystal', rec.crystal, 1)}
          ${numField('ef_prestige', '🏯 Clan Prestige', rec.prestige, 1)}
          ${numField('ef_pvp_point', '⚔️ PvP Point', rec.pvp_point, 1)}
        </div>
      </div>
    `;
    html += renderArrayEffectSection('ACCESSORY', rec.effect, '✨ Accessory Effects (Katalog Lengkap ' + (edState.catalog.effects.ACCESSORY || []).length + ' Efek Resmi)');
  }
  else if (tbl === 'SKILL') {
    const skTypes = (edState.catalog.enums.skillTypes || ['fire','wind','water','earth','lightning','taijutsu','genjutsu','kinjutsu']).map(v => ({ v, l: v.toUpperCase() }));
    const posTypes = (edState.catalog.enums.skillPosTypes || ['melee1','melee2','melee3','range1','range2','range3']).map(v => ({ v, l: v }));
    const targetOpts = [
      { v: '0', l: '0 — Enemy (1 Lawan)' },
      { v: '1', l: '1 — Self (Diri Sendiri)' },
      { v: '2', l: '2 — All Enemies (Semua Lawan)' },
      { v: '3', l: '3 — Ally / Team' },
    ];
    const natureOpts = [
      { v: '0', l: '0 — Netral / Damage' },
      { v: '1', l: '1 — Buff (Positif)' },
      { v: '2', l: '2 — Debuff (Negatif)' },
    ];
    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>🔥 Statistik Jutsu</span></div>
        <div class="ed-form-4">
          ${numField('ef_damage', '⚔️ Damage', rec.damage, 1)}
          ${numField('ef_cp', '🌀 CP Cost', rec.cp, 1)}
          ${numField('ef_cooldown', '⏱️ Cooldown (Turn)', rec.cooldown, 1)}
          ${selField('ef_type', '🌀 Elemen / Tipe', rec.type || 'fire', skTypes)}
          ${selField('ef_target', '🎯 Target', rec.target != null ? rec.target : 0, targetOpts)}
          ${selField('ef_posType', '📍 Posisi Animasi', rec.posType || 'range1', posTypes)}
          ${selField('ef_effect_nature', '☯️ Sifat Efek', rec.effect_nature != null ? rec.effect_nature : 0, natureOpts)}
          ${numField('ef_skill_hit_num', '💥 Jumlah Hit', rec.skill_hit_num != null ? rec.skill_hit_num : 1, 1)}
          ${numField('ef_skill_hit_chance', '🎯 Hit Chance %', rec.skill_hit_chance != null ? rec.skill_hit_chance : 100, 1)}
          ${numField('ef_rarity', '⭐ Rarity', rec.rarity, 1)}
          ${numField('ef_gold', '🪙 Harga Gold', rec.gold, 1)}
          ${numField('ef_crystal', '💎 Harga Token', rec.crystal, 1)}
        </div>
      </div>
    `;
    const ef = (rec.effect && typeof rec.effect === 'object' && !Array.isArray(rec.effect)) ? rec.effect : null;
    const ex = (rec.extra_effect && typeof rec.extra_effect === 'object' && !Array.isArray(rec.extra_effect)) ? rec.extra_effect : null;
    html += `
      <div class="ed-section">
        <div class="ed-section-title">
          <span>✨ Jutsu Primary Effect (Katalog ${(edState.catalog.effects.SKILL || []).length} Efek Resmi)</span>
          <div class="btn-group">
            ${ef ? '<button type="button" class="ns-mini-btn" style="color:#ff8080;" id="btnClearSkillEff">Hapus Efek Utama</button>' : '<button type="button" class="ns-mini-btn" id="btnAddSkillEff">+ Tambah Efek Utama</button>'}
          </div>
        </div>
        ${renderQuickEffectChips('SKILL', 'set-skill-eff')}
        ${ef ? `
          <div class="ed-eff-card">
            <div class="ed-eff-grid-3">
              <div class="field">
                <label>Effect Type (Ketik / Pilih)</label>
                <input class="ns-input" id="sk_eff_type" list="dl_eff_SKILL" value="${escapeHtml(ef.type || '')}" placeholder="stun / burn / bleeding / poison..." />
              </div>
              <div class="field"><label>Amount (% / Nilai)</label><input type="number" class="ns-input" id="sk_eff_amount" value="${ef.amount != null ? ef.amount : 0}" /></div>
              <div class="field"><label>Duration (Turn)</label><input type="number" class="ns-input" id="sk_eff_dur" value="${ef.duration != null ? ef.duration : 0}" /></div>
              <div></div>
            </div>
            <div class="ed-eff-hint" id="sk_eff_hint">${escapeHtml(getEffectHint(ef.type))}</div>
          </div>
        ` : '<div class="item-meta">Jutsu ini belum punya Primary Effect. Klik <strong>+ Tambah Efek Utama</strong> atau pilih chip di atas.</div>'}

        <div class="ed-section-title" style="margin-top:10px;">
          <span>🌟 Extra Effect (Opsional — Efek Kedua Jutsu)</span>
          ${ex ? '<button type="button" class="ns-mini-btn" style="color:#ff8080;" id="btnClearSkillExtra">Hapus Extra</button>' : '<button type="button" class="ns-mini-btn" id="btnAddSkillExtra">+ Tambah Extra Effect</button>'}
        </div>
        ${ex ? `
          <div class="ed-eff-card">
            <div class="ed-eff-grid-3">
              <div class="field"><label>Extra Effect Type</label><input class="ns-input" id="sk_ex_type" list="dl_eff_SKILL" value="${escapeHtml(ex.type || '')}" /></div>
              <div class="field"><label>Amount</label><input type="number" class="ns-input" id="sk_ex_amount" value="${ex.amount != null ? ex.amount : 0}" /></div>
              <div class="field"><label>Duration</label><input type="number" class="ns-input" id="sk_ex_dur" value="${ex.duration != null ? ex.duration : 0}" /></div>
              <div></div>
            </div>
            <div class="ed-eff-hint">${escapeHtml(getEffectHint(ex.type))}</div>
          </div>
        ` : '<div class="item-meta">Tidak ada Extra Effect.</div>'}
      </div>
    `;
  }
  else if (tbl === 'PET') {
    const petActions = (edState.catalog.enums.petActions || ['attack','buff','heal']).map(v => ({ v, l: v }));
    const petAnims = (edState.catalog.enums.petAnimations || ['attack_01','attack_02','attack_03','attack_04','attack_05','attack_06']).map(v => ({ v, l: v }));
    const petPos = (edState.catalog.enums.petPosTypes || ['melee1','range1','range2','range3']).map(v => ({ v, l: v }));
    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>🦊 Statistik Pet &amp; Harga</span></div>
        <div class="ed-form-4">
          ${numField('ef_attack_rate', '⚔️ Attack Rate', rec.attack_rate, 1)}
          ${numField('ef_defend_rate', '🛡️ Defend Rate', rec.defend_rate, 1)}
          ${numField('ef_support_rate', '✨ Support Rate', rec.support_rate, 1)}
          ${numField('ef_ep_max', '🔋 Max EP', rec.ep_max, 1)}
          ${numField('ef_gold', '🪙 Harga Gold', rec.gold, 1)}
          ${numField('ef_token', '💎 Harga Token', rec.token, 1)}
          ${txtField('ef_type', 'Tipe Pet', rec.type)}
          ${txtField('ef_attr_type', 'Attribute Type', rec.attribute_type)}
        </div>
      </div>
    `;
    const skills = Array.isArray(rec.skill) ? rec.skill : [];
    html += `
      <div class="ed-section">
        <div class="ed-section-title">
          <span>🐾 Pet Skills Editor (${skills.length} Skill — Katalog ${(edState.catalog.effects.PET_SKILL || []).length} Efek Pet)</span>
          <button type="button" class="ns-mini-btn" id="btnAddPetSkill">+ Tambah Skill Pet</button>
        </div>
        <div id="edPetSkills">
          ${skills.map((sk, sIdx) => {
            const seffs = Array.isArray(sk.effect) ? sk.effect : [];
            return `
              <div class="ed-subcard" data-pskill="${sIdx}">
                <div class="ed-subcard-head">
                  <span>Skill #${sIdx + 1}: ${escapeHtml(sk.name || 'Unnamed')} (Unlock Lv.${sk.level || 1})</span>
                  <button type="button" class="ns-mini-btn" style="color:#ff8080;" data-delpskill="${sIdx}">✕ Hapus</button>
                </div>
                <div class="ed-form-4">
                  <div class="field"><label>Nama Skill</label><input class="ns-input ps-field" data-sidx="${sIdx}" data-prop="name" value="${escapeHtml(sk.name || '')}" /></div>
                  <div class="field"><label>Unlock Level</label><input type="number" class="ns-input ps-field" data-sidx="${sIdx}" data-prop="level" value="${sk.level || 1}" /></div>
                  <div class="field"><label>Damage Multiplier</label><input type="number" step="0.1" class="ns-input ps-field" data-sidx="${sIdx}" data-prop="damageBonus" value="${sk.damageBonus != null ? sk.damageBonus : 1}" /></div>
                  <div class="field"><label>Cooldown (Turn)</label><input type="number" class="ns-input ps-field" data-sidx="${sIdx}" data-prop="cooldown" value="${sk.cooldown != null ? sk.cooldown : 0}" /></div>
                  <div class="field"><label>CP Cost</label><input type="number" class="ns-input ps-field" data-sidx="${sIdx}" data-prop="skill_cp" value="${sk.skill_cp != null ? sk.skill_cp : 0}" /></div>
                  <div class="field"><label>Action</label><select class="ns-input ps-field" data-sidx="${sIdx}" data-prop="action">${petActions.map(o => `<option value="${escapeHtml(o.v)}" ${sk.action === o.v ? 'selected' : ''}>${escapeHtml(o.l)}</option>`).join('')}</select></div>
                  <div class="field"><label>Animation</label><select class="ns-input ps-field" data-sidx="${sIdx}" data-prop="animation">${petAnims.map(o => `<option value="${escapeHtml(o.v)}" ${sk.animation === o.v ? 'selected' : ''}>${escapeHtml(o.l)}</option>`).join('')}</select></div>
                  <div class="field"><label>PosType</label><select class="ns-input ps-field" data-sidx="${sIdx}" data-prop="posType">${petPos.map(o => `<option value="${escapeHtml(o.v)}" ${sk.posType === o.v ? 'selected' : ''}>${escapeHtml(o.l)}</option>`).join('')}</select></div>
                </div>
                <div class="field mt-4">
                  <label>Deskripsi Skill (Mendukung tag HTML &lt;b&gt;/&lt;br&gt;)</label>
                  <input class="ns-input ps-field" data-sidx="${sIdx}" data-prop="description" value="${escapeHtml(sk.description || '')}" />
                </div>
                <div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:11.5px;font-weight:800;color:#ffe49c;">Efek Skill Pet:</span>
                  <button type="button" class="ns-mini-btn" data-addpseff="${sIdx}">+ Tambah Efek</button>
                </div>
                ${seffs.map((ef, eIdx) => `
                  <div class="ed-eff-grid-3" style="margin-top:5px;">
                    <div class="field"><label>Effect Type</label><input class="ns-input ps-eff" list="dl_eff_PET_SKILL" data-sidx="${sIdx}" data-eidx="${eIdx}" data-eprop="type" value="${escapeHtml(ef.type || '')}" /></div>
                    <div class="field"><label>Amount (%)</label><input type="number" class="ns-input ps-eff" data-sidx="${sIdx}" data-eidx="${eIdx}" data-eprop="amount" value="${ef.amount != null ? ef.amount : 0}" /></div>
                    <div class="field"><label>Duration (Turn)</label><input type="number" class="ns-input ps-eff" data-sidx="${sIdx}" data-eidx="${eIdx}" data-eprop="duration" value="${ef.duration != null ? ef.duration : 0}" /></div>
                    <button type="button" class="ns-mini-btn" style="color:#ff8080;height:32px;" data-delpseff="${sIdx}:${eIdx}">✕</button>
                  </div>
                  <div class="ed-eff-hint">${escapeHtml(getEffectHint(ef.type))}</div>
                `).join('')}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }
  else if (tbl === 'BLOODLINE_SKILL' || tbl === 'SENJUTSU_SKILL') {
    const isSenj = tbl === 'SENJUTSU_SKILL';
    const costKey = isSenj ? 'skill_sp' : 'skill_cp';
    const costLabel = isSenj ? '🌀 SP Cost' : '🌀 CP Cost';
    const catKey = tbl;
    const levels = Array.isArray(rec.effect) ? rec.effect : [];
    const lvIdx = Math.min(edState.selectedSkillLvIdx, Math.max(0, levels.length - 1));
    const curLv = levels[lvIdx] || null;

    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>${isSenj ? '🐍 Statistik Senjutsu' : '👁️ Statistik Talent / Bloodline'}</span></div>
        <div class="ed-form-4">
          ${numField('ef_cooldown', '⏱️ Cooldown (Turn)', rec.cooldown, 1)}
          ${numField('ef_rarity', '⭐ Rarity', rec.rarity, 1)}
          ${txtField('ef_type', 'Tipe Skill', rec.type)}
          ${txtField('ef_postype', 'PosType', rec.postype)}
          ${numField('ef_hit_num', '💥 Hit Num', rec.hit_num, 1)}
          ${numField('ef_hit_chance', '🎯 Hit Chance %', rec.hit_chance, 1)}
        </div>
      </div>

      <div class="ed-section">
        <div class="ed-section-title">
          <span>📊 Editor Level 1 – ${levels.length} (Katalog ${(edState.catalog.effects[catKey] || []).length} Efek Resmi)</span>
          <div class="btn-group">
            <button type="button" class="ns-mini-btn" id="btnCopyLvEffectsAll">📋 Salin Efek Lv.${lvIdx + 1} ke Semua Level</button>
          </div>
        </div>
        <div class="ed-lv-tabs">
          ${levels.map((lv, i) => `<button type="button" class="ed-lv-btn ${i === lvIdx ? 'active' : ''}" data-lvtab="${i}">Lv.${lv.skill_level || (i + 1)}</button>`).join('')}
        </div>
        ${curLv ? `
          <div class="ed-subcard">
            <div class="form-row-2">
              <div class="field"><label>⚔️ Skill Damage (Lv.${curLv.skill_level})</label><input type="number" class="ns-input bl-lv-field" data-lprop="skill_damage" value="${curLv.skill_damage != null ? curLv.skill_damage : 0}" /></div>
              <div class="field"><label>${costLabel} (Lv.${curLv.skill_level})</label><input type="number" class="ns-input bl-lv-field" data-lprop="${costKey}" value="${curLv[costKey] != null ? curLv[costKey] : 0}" /></div>
            </div>
            ${[1, 2, 3].map(slot => `
              <div class="ed-eff-card" style="margin-top:8px;">
                <div style="font-size:11.5px;font-weight:800;color:#ffd978;margin-bottom:5px;">Slot Efek #${slot}</div>
                <div class="ed-form-4">
                  <div class="field" style="grid-column:span 2;"><label>Effect Type #${slot}</label><input class="ns-input bl-lv-field" list="dl_eff_${catKey}" data-lprop="effect_type_${slot}" value="${escapeHtml(curLv['effect_type_' + slot] || '')}" placeholder="(kosong jika tidak dipakai)" /></div>
                  <div class="field"><label>Amount #${slot}</label><input type="number" class="ns-input bl-lv-field" data-lprop="effect_amount_${slot}" value="${curLv['effect_amount_' + slot] != null ? curLv['effect_amount_' + slot] : 0}" /></div>
                  <div class="field"><label>Duration #${slot}</label><input type="number" class="ns-input bl-lv-field" data-lprop="duration_${slot}" value="${curLv['duration_' + slot] != null ? curLv['duration_' + slot] : 0}" /></div>
                  <div class="field"><label>Target #${slot} (1=Enemy, 2=Self)</label><input type="number" class="ns-input bl-lv-field" data-lprop="effect_target_${slot}" value="${curLv['effect_target_' + slot] != null ? curLv['effect_target_' + slot] : 0}" /></div>
                  <div class="field"><label>Hit Chance %</label><input type="number" class="ns-input bl-lv-field" data-lprop="effect_chancetohit_${slot}" value="${curLv['effect_chancetohit_' + slot] != null ? curLv['effect_chancetohit_' + slot] : 100}" /></div>
                  <div class="field"><label>Effect Chance %</label><input type="number" class="ns-input bl-lv-field" data-lprop="effect_chancetoeffect_${slot}" value="${curLv['effect_chancetoeffect_' + slot] != null ? curLv['effect_chancetoeffect_' + slot] : 100}" /></div>
                  <div class="field"><label>Requirement</label><input class="ns-input bl-lv-field" data-lprop="effect_requirement_${slot}" value="${escapeHtml(curLv['effect_requirement_' + slot] != null ? curLv['effect_requirement_' + slot] : '')}" /></div>
                </div>
                <div class="ed-eff-hint">${escapeHtml(getEffectHint(curLv['effect_type_' + slot]))}</div>
              </div>
            `).join('')}
          </div>
        ` : '<div class="item-meta">Skill ini tidak memiliki tabel level.</div>'}
      </div>
    `;
  }
  else if (tbl === 'ENEMY') {
    const hp = Array.isArray(rec.max_hp) && rec.max_hp[0] ? rec.max_hp[0].x : 0;
    const cp = Array.isArray(rec.max_cp) && rec.max_cp[0] ? rec.max_cp[0].x : 0;
    const spd = Array.isArray(rec.speed) && rec.speed[0] ? rec.speed[0].x : 0;
    const enAnims = (edState.catalog.enums.enemyAnimations || ['attack_01','attack_02','attack_03','attack_04']).map(v => ({ v, l: v }));
    const enPos = (edState.catalog.enums.enemyPosTypes || ['melee1','melee2','range1','range2','range3']).map(v => ({ v, l: v }));
    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>👹 Statistik Boss / Enemy &amp; Elemental Resist</span></div>
        <div class="ed-form-4">
          ${numField('ef_enemy_hp', '❤️ Max HP Boss', hp, 1)}
          ${numField('ef_enemy_cp', '🌀 Max CP Boss', cp, 1)}
          ${numField('ef_enemy_spd', '⚡ Speed / Agility', spd, 1)}
          ${numField('ef_gold', '💰 Gold Reward', rec.gold, 1)}
          ${numField('ef_xp', '⭐ XP Reward', rec.xp, 1)}
          ${numField('ef_minLevel', 'Min Level', rec.minLevel, 1)}
          ${numField('ef_maxLevel', 'Max Level', rec.maxLevel, 1)}
          ${numField('ef_fire', '🔥 Fire Resist', rec.fire, 1)}
          ${numField('ef_water', '💧 Water Resist', rec.water, 1)}
          ${numField('ef_wind', '🌪️ Wind Resist', rec.wind, 1)}
          ${numField('ef_earth', '🪨 Earth Resist', rec.earth, 1)}
          ${numField('ef_lightning', '⚡ Lightning Resist', rec.lightning, 1)}
        </div>
      </div>
    `;
    const skills = Array.isArray(rec.skill) ? rec.skill : [];
    html += `
      <div class="ed-section">
        <div class="ed-section-title">
          <span>💥 Boss Attacks / Skills (${skills.length} Serangan)</span>
          <button type="button" class="ns-mini-btn" id="btnAddEnemySkill">+ Tambah Serangan</button>
        </div>
        <div id="edEnemySkills">
          ${skills.map((sk, sIdx) => {
            const dmgX = Array.isArray(sk.damage) && sk.damage[0] ? sk.damage[0].x : 0;
            const seffs = Array.isArray(sk.effect) ? sk.effect : [];
            return `
              <div class="ed-subcard">
                <div class="ed-subcard-head">
                  <span>Serangan #${sIdx + 1}: ${escapeHtml(sk.description || 'Attack')}</span>
                  <button type="button" class="ns-mini-btn" style="color:#ff8080;" data-deleskill="${sIdx}">✕ Hapus</button>
                </div>
                <div class="ed-form-4">
                  <div class="field"><label>Nama Serangan</label><input class="ns-input es-field" data-sidx="${sIdx}" data-prop="description" value="${escapeHtml(sk.description || '')}" /></div>
                  <div class="field"><label>⚔️ Base Damage (x)</label><input type="number" class="ns-input es-field" data-sidx="${sIdx}" data-prop="dmg_x" value="${dmgX}" /></div>
                  <div class="field"><label>⏱️ Cooldown</label><input type="number" class="ns-input es-field" data-sidx="${sIdx}" data-prop="cooldown" value="${sk.cooldown || 0}" /></div>
                  <div class="field"><label>🎯 Priority</label><input type="number" class="ns-input es-field" data-sidx="${sIdx}" data-prop="priority" value="${sk.priority || 5}" /></div>
                  <div class="field"><label>Animation</label><select class="ns-input es-field" data-sidx="${sIdx}" data-prop="animation">${enAnims.map(o => `<option value="${escapeHtml(o.v)}" ${sk.animation === o.v ? 'selected' : ''}>${escapeHtml(o.l)}</option>`).join('')}</select></div>
                  <div class="field"><label>PosType</label><select class="ns-input es-field" data-sidx="${sIdx}" data-prop="posType">${enPos.map(o => `<option value="${escapeHtml(o.v)}" ${sk.posType === o.v ? 'selected' : ''}>${escapeHtml(o.l)}</option>`).join('')}</select></div>
                  <div style="grid-column:span 2;display:flex;align-items:flex-end;justify-content:flex-end;">
                    <button type="button" class="ns-mini-btn" data-addeseff="${sIdx}">+ Tambah Efek Serangan</button>
                  </div>
                </div>
                ${seffs.map((ef, eIdx) => `
                  <div class="ed-eff-grid-3" style="margin-top:6px;">
                    <div class="field"><label>Effect Type</label><input class="ns-input es-eff" list="dl_eff_ENEMY_SKILL" data-sidx="${sIdx}" data-eidx="${eIdx}" data-eprop="type" value="${escapeHtml(ef.type || '')}" /></div>
                    <div class="field"><label>Amount (%)</label><input type="number" class="ns-input es-eff" data-sidx="${sIdx}" data-eidx="${eIdx}" data-eprop="amount" value="${ef.amount != null ? ef.amount : 0}" /></div>
                    <div class="field"><label>Duration (Turn)</label><input type="number" class="ns-input es-eff" data-sidx="${sIdx}" data-eidx="${eIdx}" data-eprop="duration" value="${ef.duration != null ? ef.duration : 0}" /></div>
                    <button type="button" class="ns-mini-btn" style="color:#ff8080;height:32px;" data-deleseff="${sIdx}:${eIdx}">✕</button>
                  </div>
                  <div class="ed-eff-hint">${escapeHtml(getEffectHint(ef.type))}</div>
                `).join('')}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }
  else if (tbl === 'ITEM') {
    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>🧪 Statistik Item / Consumable (Katalog ${(edState.catalog.effects.ITEM || []).length} Efek)</span></div>
        <div class="ed-form-4">
          <div class="field" style="grid-column:span 2;">
            <label>Effect Type (String)</label>
            <input type="text" id="ef_item_effect" list="dl_eff_ITEM" class="ns-input ed-bind" value="${escapeHtml(typeof rec.effect === 'string' ? rec.effect : '')}" />
          </div>
          ${numField('ef_amount', 'Amount / Nilai', rec.amount, 1)}
          ${numField('ef_duration', 'Duration (Turn)', rec.duration, 1)}
          ${numField('ef_rarity', '⭐ Rarity', rec.rarity, 1)}
          ${numField('ef_gold', '🪙 Harga Gold', rec.gold, 1)}
          ${numField('ef_crystal', '💎 Harga Token', rec.crystal, 1)}
          ${numField('ef_prestige', '🏯 Prestige', rec.prestige, 1)}
        </div>
        <div class="ed-eff-hint">${escapeHtml(getEffectHint(typeof rec.effect === 'string' ? rec.effect : ''))}</div>
      </div>
    `;
  }
  else if (tbl === 'GEAR_SET') {
    html += renderArrayEffectSection('GEAR_SET', rec.effect, '🛡️ Gear Set Bonus Effects');
  }
  else {
    // BODY_SET_BOY, BODY_SET_GIRL, HAIR
    html += `
      <div class="ed-section">
        <div class="ed-section-title"><span>🎨 Harga &amp; Pengaturan Kosmetik</span></div>
        <div class="ed-form-4">
          ${numField('ef_rarity', '⭐ Rarity (1–5)', rec.rarity, 1)}
          ${numField('ef_gold', '🪙 Harga Gold', rec.gold, 1)}
          ${numField('ef_token', '💎 Harga Token', rec.token != null ? rec.token : 0, 1)}
          ${numField('ef_crystal', '💠 Crystal', rec.crystal != null ? rec.crystal : 0, 1)}
          ${rec.prestige !== undefined ? numField('ef_prestige', '🏯 Prestige', rec.prestige, 1) : ''}
          ${rec.pvp_point !== undefined ? numField('ef_pvp_point', '⚔️ PvP Point', rec.pvp_point, 1) : ''}
        </div>
      </div>
    `;
  }

  // 4. COLLAPSIBLE FULL RAW JSON EDITOR
  html += `
    <div class="ed-section">
      <div class="ed-section-title">
        <span>🔧 Full Record JSON (Mode Lanjutan — Sinkron Otomatis)</span>
        <button type="button" class="ns-mini-btn" id="btnToggleJson">${edState.jsonExpanded ? '▲ Sembunyikan JSON' : '▼ Buka JSON Lanjutan'}</button>
      </div>
      <textarea id="edRawJson" class="ed-json-area" spellcheck="false" style="display:${edState.jsonExpanded ? 'block' : 'none'};">${escapeHtml(JSON.stringify(rec, null, 2))}</textarea>
    </div>
  `;

  $('edFormArea').innerHTML = html;
  wireFormEvents();
  renderEncyclopedia();
}

function renderArrayEffectSection(catKey, effVal, title) {
  const effArr = Array.isArray(effVal) ? effVal : (effVal && typeof effVal === 'object' ? [effVal] : []);
  return `
    <div class="ed-section">
      <div class="ed-section-title">
        <span>${title}</span>
        <button type="button" class="ns-mini-btn" id="btnAddEffect">+ Tambah Effect</button>
      </div>
      ${renderQuickEffectChips(catKey, 'add-array-eff')}
      <div id="edEffectsList">
        ${effArr.length ? effArr.map((ef, idx) => `
          <div class="ed-eff-card">
            <div class="ed-eff-grid">
              <div class="field">
                <label>Effect Type (Ketik / Pilih dari Katalog)</label>
                <input class="ns-input eff-type" list="dl_eff_${catKey}" data-idx="${idx}" value="${escapeHtml(ef.type || '')}" placeholder="Pilih effect..." />
              </div>
              <div class="field"><label>Amount (% / Nilai)</label><input type="number" class="ns-input eff-amount" data-idx="${idx}" value="${ef.amount != null ? ef.amount : 0}" /></div>
              <div class="field"><label>Chance (%)</label><input type="number" class="ns-input eff-chance" data-idx="${idx}" value="${ef.chance != null ? ef.chance : 100}" /></div>
              <div class="field"><label>Duration (Turn)</label><input type="number" class="ns-input eff-dur" data-idx="${idx}" value="${ef.duration != null ? ef.duration : 0}" /></div>
              <button type="button" class="ns-mini-btn" style="color:#ff8080;height:32px;" data-deleff="${idx}">✕</button>
            </div>
            <div class="ed-eff-hint" id="eff_hint_${idx}">${escapeHtml(getEffectHint(ef.type))}</div>
          </div>
        `).join('') : '<div class="item-meta">Belum ada effect khusus. Klik <strong>+ Tambah Effect</strong> atau klik salah satu chip efek populer di atas.</div>'}
      </div>
    </div>
  `;
}

function syncJsonBox() {
  if ($('edRawJson')) {
    $('edRawJson').value = JSON.stringify(edState.currentRecord, null, 2);
  }
}

function syncFormToRecord() {
  const rec = edState.currentRecord;
  const tbl = edState.currentTable;
  if (!rec) return;

  if ($('ef_name')) rec.name = $('ef_name').value;
  if ($('ef_level') && rec.level !== undefined) rec.level = Number($('ef_level').value) || 1;
  if ($('ef_desc') && rec.description !== undefined) {
    rec.description = $('ef_desc').value;
    if (rec.tooltip !== undefined) rec.tooltip = rec.description;
  }

  const setNum = (elId, prop) => {
    const el = $(elId);
    if (el && rec[prop] !== undefined) rec[prop] = Number(el.value) || 0;
  };
  const setStr = (elId, prop) => {
    const el = $(elId);
    if (el && rec[prop] !== undefined) rec[prop] = el.value.trim();
  };
  const setChk = (elId, prop) => {
    const el = $(elId);
    if (el && rec[prop] !== undefined) rec[prop] = Boolean(el.checked);
  };

  setNum('ef_damage', 'damage');
  setNum('ef_cp', 'cp');
  setNum('ef_cooldown', 'cooldown');
  setNum('ef_rarity', 'rarity');
  setNum('ef_gold', 'gold');
  setNum('ef_crystal', 'crystal');
  setNum('ef_token', 'token');
  setNum('ef_prestige', 'prestige');
  setNum('ef_pvp_point', 'pvp_point');
  setNum('ef_merit', 'merit');
  setNum('ef_agility', 'agility');
  setNum('ef_dodge', 'dodge');
  setNum('ef_critical', 'critical');
  setNum('ef_xp', 'xp');
  setNum('ef_minLevel', 'minLevel');
  setNum('ef_maxLevel', 'maxLevel');
  setNum('ef_fire', 'fire');
  setNum('ef_water', 'water');
  setNum('ef_wind', 'wind');
  setNum('ef_earth', 'earth');
  setNum('ef_lightning', 'lightning');
  setNum('ef_amount', 'amount');
  setNum('ef_duration', 'duration');
  setNum('ef_attack_rate', 'attack_rate');
  setNum('ef_defend_rate', 'defend_rate');
  setNum('ef_support_rate', 'support_rate');
  setNum('ef_ep_max', 'ep_max');
  setNum('ef_target', 'target');
  setNum('ef_effect_nature', 'effect_nature');
  setNum('ef_skill_hit_num', 'skill_hit_num');
  setNum('ef_skill_hit_chance', 'skill_hit_chance');
  setNum('ef_hit_num', 'hit_num');
  setNum('ef_hit_chance', 'hit_chance');

  setStr('ef_type', 'type');
  setStr('ef_posType', 'posType');
  setStr('ef_postype', 'postype');
  setStr('ef_animation', 'animation');
  setStr('ef_attr_type', 'attribute_type');

  setChk('ef_vendor', 'vendor');
  setChk('ef_sellable', 'sellable');
  setChk('ef_premium', 'premium');
  setChk('ef_level_lock', 'level_lock');
  setChk('ef_randomBattle', 'randomBattle');

  if ($('ef_item_effect') && typeof rec.effect === 'string') {
    rec.effect = $('ef_item_effect').value.trim();
  }

  if (tbl === 'ENEMY') {
    if ($('ef_enemy_hp') && Array.isArray(rec.max_hp) && rec.max_hp[0]) rec.max_hp[0].x = Number($('ef_enemy_hp').value) || 100;
    if ($('ef_enemy_cp') && Array.isArray(rec.max_cp) && rec.max_cp[0]) rec.max_cp[0].x = Number($('ef_enemy_cp').value) || 100;
    if ($('ef_enemy_spd') && Array.isArray(rec.speed) && rec.speed[0]) rec.speed[0].x = Number($('ef_enemy_spd').value) || 10;
  }

  syncJsonBox();
}

function wireFormEvents() {
  document.querySelectorAll('.ed-bind').forEach(el => {
    el.addEventListener('input', syncFormToRecord);
    el.addEventListener('change', syncFormToRecord);
  });
  document.querySelectorAll('.ed-bind-chk').forEach(el => {
    el.addEventListener('change', syncFormToRecord);
  });

  // Toggle JSON panel
  const tj = $('btnToggleJson');
  if (tj) {
    tj.onclick = () => {
      edState.jsonExpanded = !edState.jsonExpanded;
      $('edRawJson').style.display = edState.jsonExpanded ? 'block' : 'none';
      tj.textContent = edState.jsonExpanded ? '▲ Sembunyikan JSON' : '▼ Buka JSON Lanjutan';
    };
  }

  // Quick Effect Chips
  document.querySelectorAll('[data-quickeff]').forEach(btn => {
    btn.onclick = () => {
      const effType = btn.dataset.quickeff;
      const cat = btn.dataset.quickcat;
      const action = btn.dataset.quickaction;
      const sample = ((edState.catalog.effects[cat] || []).find(x => x.type === effType) || {}).sample || {};
      const rec = edState.currentRecord;
      if (action === 'add-array-eff') {
        if (!Array.isArray(rec.effect)) rec.effect = [];
        rec.effect.push({
          type: effType,
          amount: sample.amount != null ? sample.amount : 15,
          chance: sample.chance != null ? sample.chance : 100,
          duration: sample.duration != null ? sample.duration : 2,
        });
        renderRecordEditor();
      } else if (action === 'set-skill-eff') {
        rec.effect = {
          type: effType,
          amount: sample.amount != null ? sample.amount : 10,
          duration: sample.duration != null ? sample.duration : 2,
        };
        renderRecordEditor();
      }
    };
  });

  // Array Effect Editor (WEAPON / BACK_ITEM / ACCESSORY / GEAR_SET)
  const effBox = $('edEffectsList');
  if (effBox) {
    effBox.addEventListener('input', e => {
      const idx = Number(e.target.dataset.idx);
      const rec = edState.currentRecord;
      const target = Array.isArray(rec.effect) ? rec.effect[idx] : null;
      if (!target || typeof target !== 'object') return;
      if (e.target.classList.contains('eff-type')) {
        target.type = e.target.value.trim();
        const hintEl = $('eff_hint_' + idx);
        if (hintEl) hintEl.textContent = getEffectHint(target.type);
      }
      if (e.target.classList.contains('eff-amount')) target.amount = Number(e.target.value) || 0;
      if (e.target.classList.contains('eff-chance')) target.chance = Number(e.target.value) || 0;
      if (e.target.classList.contains('eff-dur')) target.duration = Number(e.target.value) || 0;
      syncJsonBox();
    });
    effBox.addEventListener('click', e => {
      const del = e.target.closest('[data-deleff]');
      if (!del) return;
      if (Array.isArray(edState.currentRecord.effect)) {
        edState.currentRecord.effect.splice(Number(del.dataset.deleff), 1);
      }
      renderRecordEditor();
    });
  }

  const addEff = $('btnAddEffect');
  if (addEff) {
    addEff.onclick = () => {
      const rec = edState.currentRecord;
      if (!Array.isArray(rec.effect)) rec.effect = [];
      const firstCat = (edState.catalog.effects[edState.currentTable] || [])[0];
      rec.effect.push({
        type: firstCat ? firstCat.type : 'attacker_damage_bonus',
        amount: firstCat && firstCat.sample ? firstCat.sample.amount : 20,
        chance: firstCat && firstCat.sample ? firstCat.sample.chance : 100,
        duration: firstCat && firstCat.sample ? firstCat.sample.duration : 2,
      });
      renderRecordEditor();
    };
  }

  // SKILL single-object Primary & Extra Effect handlers
  if ($('btnAddSkillEff')) {
    $('btnAddSkillEff').onclick = () => {
      edState.currentRecord.effect = { type: 'stun', duration: 2, amount: 0 };
      renderRecordEditor();
    };
  }
  if ($('btnClearSkillEff')) {
    $('btnClearSkillEff').onclick = () => {
      edState.currentRecord.effect = null;
      renderRecordEditor();
    };
  }
  if ($('btnAddSkillExtra')) {
    $('btnAddSkillExtra').onclick = () => {
      edState.currentRecord.extra_effect = { type: 'bleeding', duration: 2, amount: 15 };
      renderRecordEditor();
    };
  }
  if ($('btnClearSkillExtra')) {
    $('btnClearSkillExtra').onclick = () => {
      edState.currentRecord.extra_effect = null;
      renderRecordEditor();
    };
  }
  const bindSkEff = (prefix, field) => {
    const tEl = $(prefix + '_type'), aEl = $(prefix + '_amount'), dEl = $(prefix + '_dur');
    const update = () => {
      const rec = edState.currentRecord;
      if (!rec[field] || typeof rec[field] !== 'object') rec[field] = { type: '', amount: 0, duration: 0 };
      if (tEl) {
        rec[field].type = tEl.value.trim();
        if (prefix === 'sk_eff' && $('sk_eff_hint')) $('sk_eff_hint').textContent = getEffectHint(rec[field].type);
      }
      if (aEl) rec[field].amount = Number(aEl.value) || 0;
      if (dEl) rec[field].duration = Number(dEl.value) || 0;
      syncJsonBox();
    };
    if (tEl) tEl.addEventListener('input', update);
    if (aEl) aEl.addEventListener('input', update);
    if (dEl) dEl.addEventListener('input', update);
  };
  bindSkEff('sk_eff', 'effect');
  bindSkEff('sk_ex', 'extra_effect');

  // PET SKILLS Editor handlers
  const petBox = $('edPetSkills');
  if (petBox) {
    petBox.addEventListener('input', e => {
      const rec = edState.currentRecord;
      if (e.target.classList.contains('ps-field')) {
        const sk = rec.skill[Number(e.target.dataset.sidx)];
        const prop = e.target.dataset.prop;
        if (!sk) return;
        sk[prop] = ['level', 'damageBonus', 'cooldown', 'skill_cp'].includes(prop) ? (Number(e.target.value) || 0) : e.target.value;
        syncJsonBox();
      } else if (e.target.classList.contains('ps-eff')) {
        const sk = rec.skill[Number(e.target.dataset.sidx)];
        const ef = sk && Array.isArray(sk.effect) ? sk.effect[Number(e.target.dataset.eidx)] : null;
        if (!ef) return;
        const prop = e.target.dataset.eprop;
        ef[prop] = prop === 'type' ? e.target.value.trim() : (Number(e.target.value) || 0);
        syncJsonBox();
      }
    });
    petBox.addEventListener('click', e => {
      const rec = edState.currentRecord;
      const add = e.target.closest('[data-addpseff]');
      if (add) {
        const sk = rec.skill[Number(add.dataset.addpseff)];
        if (sk) {
          if (!Array.isArray(sk.effect)) sk.effect = [];
          if (sk.effect.length === 1 && sk.effect[0].type === 'no effect') sk.effect = [];
          sk.effect.push({ type: 'stun', duration: 2, amount: 0 });
          renderRecordEditor();
        }
        return;
      }
      const delEf = e.target.closest('[data-delpseff]');
      if (delEf) {
        const [si, ei] = delEf.dataset.delpseff.split(':').map(Number);
        const sk = rec.skill[si];
        if (sk && Array.isArray(sk.effect)) {
          sk.effect.splice(ei, 1);
          if (!sk.effect.length) sk.effect.push({ type: 'no effect' });
          renderRecordEditor();
        }
        return;
      }
      const delSk = e.target.closest('[data-delpskill]');
      if (delSk) {
        rec.skill.splice(Number(delSk.dataset.delpskill), 1);
        renderRecordEditor();
      }
    });
  }
  if ($('btnAddPetSkill')) {
    $('btnAddPetSkill').onclick = () => {
      const rec = edState.currentRecord;
      if (!Array.isArray(rec.skill)) rec.skill = [];
      rec.skill.push({
        level: Math.min(30, rec.skill.length * 5 + 1),
        damageBonus: 2,
        cooldown: 3,
        target: '',
        name: 'New Pet Skill',
        description: '<b>New Pet Skill</b><br>Custom pet attack.',
        action: 'attack',
        animation: 'attack_01',
        posType: 'melee1',
        hasDamage: true,
        skill_cp: 0,
        effect: [{ type: 'no effect' }],
      });
      renderRecordEditor();
    };
  }

  // BLOODLINE_SKILL / SENJUTSU_SKILL per-level tabs & fields
  document.querySelectorAll('[data-lvtab]').forEach(btn => {
    btn.onclick = () => {
      edState.selectedSkillLvIdx = Number(btn.dataset.lvtab) || 0;
      renderRecordEditor();
    };
  });
  document.querySelectorAll('.bl-lv-field').forEach(el => {
    el.addEventListener('input', () => {
      const rec = edState.currentRecord;
      const lv = Array.isArray(rec.effect) ? rec.effect[edState.selectedSkillLvIdx] : null;
      if (!lv) return;
      const prop = el.dataset.lprop;
      lv[prop] = el.type === 'number' ? (Number(el.value) || 0) : el.value.trim();
      syncJsonBox();
    });
  });
  if ($('btnCopyLvEffectsAll')) {
    $('btnCopyLvEffectsAll').onclick = () => {
      const rec = edState.currentRecord;
      const levels = Array.isArray(rec.effect) ? rec.effect : [];
      const src = levels[edState.selectedSkillLvIdx];
      if (!src) return;
      for (const lv of levels) {
        for (const s of [1, 2, 3]) {
          lv[`effect_type_${s}`] = src[`effect_type_${s}`];
          lv[`duration_${s}`] = src[`duration_${s}`];
          lv[`effect_target_${s}`] = src[`effect_target_${s}`];
          lv[`effect_amount_${s}`] = src[`effect_amount_${s}`];
          lv[`effect_chancetohit_${s}`] = src[`effect_chancetohit_${s}`];
          lv[`effect_chancetoeffect_${s}`] = src[`effect_chancetoeffect_${s}`];
          lv[`effect_requirement_${s}`] = src[`effect_requirement_${s}`];
        }
      }
      renderRecordEditor();
      toast(`Efek Lv.${edState.selectedSkillLvIdx + 1} disalin ke semua ${levels.length} level!`);
    };
  }

  // ENEMY SKILLS Editor handlers
  const enBox = $('edEnemySkills');
  if (enBox) {
    enBox.addEventListener('input', e => {
      const rec = edState.currentRecord;
      if (e.target.classList.contains('es-field')) {
        const sk = rec.skill[Number(e.target.dataset.sidx)];
        const prop = e.target.dataset.prop;
        if (!sk) return;
        if (prop === 'dmg_x') {
          if (!Array.isArray(sk.damage) || !sk.damage[0]) sk.damage = [{ x: 0, y: 0.03, z: 1.4 }];
          sk.damage[0].x = Number(e.target.value) || 0;
        } else {
          sk[prop] = ['cooldown', 'priority'].includes(prop) ? (Number(e.target.value) || 0) : e.target.value;
        }
        syncJsonBox();
      } else if (e.target.classList.contains('es-eff')) {
        const sk = rec.skill[Number(e.target.dataset.sidx)];
        const ef = sk && Array.isArray(sk.effect) ? sk.effect[Number(e.target.dataset.eidx)] : null;
        if (!ef) return;
        const prop = e.target.dataset.eprop;
        ef[prop] = prop === 'type' ? e.target.value.trim() : (Number(e.target.value) || 0);
        syncJsonBox();
      }
    });
    enBox.addEventListener('click', e => {
      const rec = edState.currentRecord;
      const add = e.target.closest('[data-addeseff]');
      if (add) {
        const sk = rec.skill[Number(add.dataset.addeseff)];
        if (sk) {
          if (!Array.isArray(sk.effect)) sk.effect = [];
          sk.effect.push({ type: 'bleeding', duration: 2, amount: 20 });
          renderRecordEditor();
        }
        return;
      }
      const delEf = e.target.closest('[data-deleseff]');
      if (delEf) {
        const [si, ei] = delEf.dataset.deleseff.split(':').map(Number);
        const sk = rec.skill[si];
        if (sk && Array.isArray(sk.effect)) {
          sk.effect.splice(ei, 1);
          renderRecordEditor();
        }
        return;
      }
      const delSk = e.target.closest('[data-deleskill]');
      if (delSk) {
        rec.skill.splice(Number(delSk.dataset.deleskill), 1);
        renderRecordEditor();
      }
    });
  }
  if ($('btnAddEnemySkill')) {
    $('btnAddEnemySkill').onclick = () => {
      const rec = edState.currentRecord;
      if (!Array.isArray(rec.skill)) rec.skill = [];
      rec.skill.push({
        lock: false,
        priority: 6,
        cooldown: 2,
        target: '',
        description: 'Boss Special Attack',
        action: 'attack',
        animation: 'attack_01',
        posType: 'melee1',
        damage: [{ x: 30, y: 0.04, z: 1.4 }],
        effect: [],
      });
      renderRecordEditor();
    };
  }

  // ==================== PRESETS ====================
  if ($('presetWpnOp')) {
    $('presetWpnOp').onclick = () => {
      const r = edState.currentRecord;
      r.damage = 2500;
      if (r.critical !== undefined) r.critical = 50;
      if (r.dodge !== undefined) r.dodge = 50;
      renderRecordEditor();
      toast('Preset OP Weapon diterapkan! Klik Simpan & Compile.');
    };
  }
  if ($('presetWpnBal')) {
    $('presetWpnBal').onclick = () => {
      const r = edState.currentRecord;
      r.level = 90; r.damage = 650;
      renderRecordEditor();
      toast('Preset Balanced Lv.90 diterapkan!');
    };
  }
  if ($('presetBackOp')) {
    $('presetBackOp').onclick = () => {
      const r = edState.currentRecord;
      r.effect = [
        { type: 'attacker_damage_bonus', amount: 30, chance: 100, duration: 2 },
        { type: 'add_hp_amount_present', amount: 10, chance: 100, duration: 0 },
        { type: 'add_cp_amount_present', amount: 10, chance: 100, duration: 0 },
        { type: 'backitem_guard', amount: 100, chance: 25, duration: 1 },
      ];
      renderRecordEditor();
      toast('Preset OP Back Item diterapkan! Klik Simpan & Compile.');
    };
  }
  if ($('presetBackTank')) {
    $('presetBackTank').onclick = () => {
      const r = edState.currentRecord;
      r.effect = [
        { type: 'add_purify_chance', amount: 25, chance: 100, duration: 0 },
        { type: 'add_dodge_random', amount: 20, chance: 100, duration: 0 },
        { type: 'reduce_damage_bonus', amount: 15, chance: 100, duration: 0 },
      ];
      renderRecordEditor();
      toast('Preset Tank & Purify Back Item diterapkan!');
    };
  }
  if ($('presetAcsyOp')) {
    $('presetAcsyOp').onclick = () => {
      const r = edState.currentRecord;
      r.effect = [
        { type: 'attacker_damage_bonus', amount: 25, chance: 100, duration: 0 },
        { type: 'add_critical_chance', amount: 25, chance: 100, duration: 0 },
        { type: 'effect_max_hp_present', amount: 15, chance: 100, duration: 0 },
      ];
      renderRecordEditor();
      toast('Preset OP Accessory diterapkan!');
    };
  }
  if ($('presetAutoDesc')) {
    $('presetAutoDesc').onclick = () => {
      const r = edState.currentRecord;
      const effs = Array.isArray(r.effect) ? r.effect : [];
      if (!effs.length) return toast('Tambahkan minimal 1 efek dulu!', true);
      r.description = effs.map(e => {
        const base = (EFFECT_HINTS[e.type] || e.type).replace(/\(%\)/g, `${e.amount}%`);
        const ch = e.chance && e.chance < 100 ? ` (${e.chance}% chance)` : '';
        const dur = e.duration > 0 ? ` [${e.duration} turn]` : '';
        return `${base}${e.amount && !base.includes('%') ? ' ' + e.amount : ''}${ch}${dur}`;
      }).join('. ') + '.';
      renderRecordEditor();
      toast('Deskripsi otomatis dibuat dari daftar efek!');
    };
  }
  if ($('presetSkillOp')) {
    $('presetSkillOp').onclick = () => {
      const r = edState.currentRecord;
      r.damage = 5000; r.cp = 10; r.cooldown = 0;
      renderRecordEditor();
      toast('Preset OP Jutsu diterapkan!');
    };
  }
  if ($('presetSkillNoCd')) {
    $('presetSkillNoCd').onclick = () => {
      const r = edState.currentRecord;
      r.cp = 0; r.cooldown = 0;
      renderRecordEditor();
      toast('Cooldown 0 & CP 0 diterapkan!');
    };
  }
  if ($('presetSkillStun')) {
    $('presetSkillStun').onclick = () => {
      const r = edState.currentRecord;
      r.effect = { type: 'stun', duration: 3, amount: 0 };
      renderRecordEditor();
      toast('Efek Stun 3 Turn diterapkan!');
    };
  }
  if ($('presetPetOp')) {
    $('presetPetOp').onclick = () => {
      const r = edState.currentRecord;
      r.attack_rate = 100; r.defend_rate = 100; r.support_rate = 100;
      if (Array.isArray(r.skill)) r.skill.forEach(s => { s.cooldown = 0; s.skill_cp = 0; s.damageBonus = Math.max(3, s.damageBonus || 1); });
      renderRecordEditor();
      toast('Preset OP Pet diterapkan!');
    };
  }
  if ($('presetBlOp')) {
    $('presetBlOp').onclick = () => {
      const r = edState.currentRecord;
      r.cooldown = 0;
      if (Array.isArray(r.effect)) {
        r.effect.forEach(lv => {
          if (lv.skill_damage) lv.skill_damage = Math.round(lv.skill_damage * 2);
          if (lv.skill_cp) lv.skill_cp = Math.max(10, Math.round(lv.skill_cp * 0.5));
          if (lv.skill_sp) lv.skill_sp = Math.max(10, Math.round(lv.skill_sp * 0.5));
        });
      }
      renderRecordEditor();
      toast('CD 0 & Damage semua level dinaikkan 2x!');
    };
  }
  if ($('presetBl100')) {
    $('presetBl100').onclick = () => {
      const r = edState.currentRecord;
      if (Array.isArray(r.effect)) {
        r.effect.forEach(lv => {
          for (const s of [1, 2, 3]) {
            if (lv[`effect_type_${s}`]) {
              lv[`effect_chancetohit_${s}`] = 100;
              lv[`effect_chancetoeffect_${s}`] = 100;
            }
          }
        });
      }
      renderRecordEditor();
      toast('Semua efek Talent/Senjutsu diset 100% Chance!');
    };
  }
  if ($('presetBossBuff')) {
    $('presetBossBuff').onclick = () => {
      const r = edState.currentRecord;
      if (Array.isArray(r.max_hp) && r.max_hp[0]) r.max_hp[0].x = Math.round((r.max_hp[0].x || 10000) * 2);
      if (Array.isArray(r.max_cp) && r.max_cp[0]) r.max_cp[0].x = Math.round((r.max_cp[0].x || 10000) * 2);
      r.gold = Math.round((r.gold || 10000) * 3);
      r.xp = Math.round((r.xp || 10000) * 3);
      renderRecordEditor();
      toast('Boss diperkuat 2x & Reward 3x!');
    };
  }
  if ($('presetBossEasy')) {
    $('presetBossEasy').onclick = () => {
      const r = edState.currentRecord;
      if (Array.isArray(r.max_hp) && r.max_hp[0]) r.max_hp[0].x = 10000;
      r.gold = Math.max(50000, (r.gold || 10000) * 5);
      r.xp = Math.max(50000, (r.xp || 10000) * 5);
      renderRecordEditor();
      toast('HP Boss diset 10.000 & Reward 5x!');
    };
  }
}

/* ==================== SAVE HANDLER ==================== */
async function saveCurrentRecord() {
  if (!edState.currentKey) return;
  try {
    const parsed = edState.jsonExpanded ? JSON.parse($('edRawJson').value) : edState.currentRecord;
    toast('Mengcompile perubahan ke data_library_en.swf...');
    const res = await api('/api/editor/record', {
      method: 'POST',
      body: JSON.stringify({ table: edState.currentTable, key: edState.currentKey, record: parsed }),
    });
    edState.currentRecord = res.record;
    edState.currentModified = true;
    await loadTables();
    await loadList();
    renderRecordEditor();
    toast(`✅ ${edState.currentKey} tersimpan aman & tercompile ke data_library_en.swf! Restart Game untuk melihat efeknya.`);
  } catch (e) {
    toast('Gagal menyimpan: ' + e.message, true);
  }
}

/* ==================== GLOBAL EVENTS ==================== */
window.addEventListener('DOMContentLoaded', async () => {
  $('edTableTabs').addEventListener('click', e => {
    const btn = e.target.closest('.ed-tab');
    if (!btn) return;
    edState.currentTable = btn.dataset.tbl;
    edState.currentSub = 'all';
    edState.page = 1;
    edState.currentKey = null;
    edState.currentRecord = null;
    $('btnSaveRecord').disabled = true;
    $('btnResetRecord').disabled = true;
    $('btnFloatingSaveDb').classList.remove('visible');
    renderTableTabs();
    renderEncyclopedia();
    loadList();
  });

  $('edSubPills').addEventListener('click', e => {
    const pill = e.target.closest('.ed-sub-pill');
    if (!pill) return;
    edState.currentSub = pill.dataset.sub || 'all';
    edState.page = 1;
    loadList();
  });

  $('btnToggleEncy').addEventListener('click', () => {
    edState.encyVisible = !edState.encyVisible;
    $('edLayout').classList.toggle('hide-ency', !edState.encyVisible);
    $('btnToggleEncy').textContent = edState.encyVisible ? '📚 Kamus Efek: ON' : '📚 Kamus Efek: OFF';
  });

  $('edEncySearch').addEventListener('input', () => {
    edState.encyQuery = $('edEncySearch').value;
    renderEncyclopedia();
  });

  $('edEncyFilters').addEventListener('click', e => {
    const btn = e.target.closest('[data-efilter]');
    if (!btn) return;
    edState.encyFilter = btn.dataset.efilter;
    $('edEncyFilters').querySelectorAll('.ed-sub-pill').forEach(b => b.classList.toggle('active', b === btn));
    renderEncyclopedia();
  });

  $('edEncyList').addEventListener('click', e => {
    const btn = e.target.closest('[data-encyapply]');
    if (!btn || btn.disabled) return;
    applyEffectFromEncyclopedia(btn.dataset.encyapply);
  });

  let searchTimer = null;
  $('edSearch').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      edState.query = $('edSearch').value.trim();
      edState.page = 1;
      loadList();
    }, 180);
  });

  $('edList').addEventListener('click', e => {
    const row = e.target.closest('.ed-row');
    if (!row) return;
    loadRecord(edState.currentTable, row.dataset.key);
  });

  $('btnSaveRecord').addEventListener('click', saveCurrentRecord);
  $('btnFloatingSaveDb').addEventListener('click', saveCurrentRecord);

  $('btnResetRecord').addEventListener('click', async () => {
    if (!edState.currentKey) return;
    if (!confirm(`Kembalikan ${edState.currentKey} ke nilai asli?`)) return;
    try {
      toast('Mengembalikan data asli...');
      const res = await api('/api/editor/reset-record', {
        method: 'POST',
        body: JSON.stringify({ table: edState.currentTable, key: edState.currentKey }),
      });
      edState.currentRecord = res.record;
      edState.currentModified = false;
      await loadTables();
      await loadList();
      renderRecordEditor();
      toast(`${edState.currentKey} dikembalikan ke nilai asli!`);
    } catch (e) {
      toast('Gagal reset: ' + e.message, true);
    }
  });

  $('btnResetAllDb').addEventListener('click', async () => {
    if (!confirm('Reset SELURUH data_library_en.swf ke versi asli sebelum diedit?')) return;
    try {
      await api('/api/editor/reset-all', { method: 'POST', body: '{}' });
      edState.currentKey = null;
      edState.currentRecord = null;
      $('btnFloatingSaveDb').classList.remove('visible');
      await loadTables();
      await loadList();
      toast('Seluruh database dikembalikan ke asli!');
    } catch (e) {
      toast('Gagal reset semua: ' + e.message, true);
    }
  });

  await Promise.all([loadCatalog(), loadTables()]);
  renderEncyclopedia();
  await loadList();
});
