'use strict';

const state = {
  characters: {},
  friends: {},
  catalog: null,
  currentCharId: null,
  currentFriendId: null,
  profileStageMode: 'full',
  gearCat: 'weapons',
  gearPage: 1,
  jutsuCat: 'all',
  selectedJutsuId: null,
  jutsuPage: 1,
  petPage: 1,
};

const PAGE_SIZE = 24;
const $ = id => document.getElementById(id);

function toast(msg, isErr = false) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'ns-toast show' + (isErr ? ' err' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2800);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}

function getChar() {
  return state.characters[state.currentCharId];
}

function ensureArrays(c) {
  c.elements = Array.isArray(c.elements) && c.elements.length === 5 ? c.elements : [0, 0, 0, 0, 0];
  c.skills = Array.isArray(c.skills) ? c.skills.map(String) : [];
  c.weapons = Array.isArray(c.weapons) ? c.weapons.map(String) : [];
  c.bodysets = Array.isArray(c.bodysets) ? c.bodysets.map(String) : [];
  c.backitems = Array.isArray(c.backitems) ? c.backitems.map(String) : [];
  c.hairs = Array.isArray(c.hairs) ? c.hairs.map(String) : [];
  c.accessories = Array.isArray(c.accessories) ? c.accessories.map(String) : [];
  c.items = Array.isArray(c.items) ? c.items.map(String) : [];
  c.pets = Array.isArray(c.pets) ? c.pets : [];
  c.bloodline = Array.isArray(c.bloodline) ? c.bloodline : [];
  c.senjutsu = Array.isArray(c.senjutsu) ? c.senjutsu : [];
  c.equip = c.equip && typeof c.equip === 'object' ? c.equip : {};
  c.equip.jutsu = Array.isArray(c.equip.jutsu) ? c.equip.jutsu.map(String) : [];
  return c;
}

/* ==================== PAN & ZOOM STAGE ==================== */
const stageTransforms = {};

function getTransform(stageId) {
  if (!stageTransforms[stageId]) stageTransforms[stageId] = { x: 0, y: 0, scale: 1 };
  return stageTransforms[stageId];
}

function applyTransform(stageId) {
  const stage = $(stageId);
  if (!stage) return;
  const inner = stage.querySelector('.panzoom-inner');
  if (!inner) return;
  const t = getTransform(stageId);
  inner.style.transform = `translate(${t.x}px, ${t.y}px) scale(${t.scale})`;
}

window.zoomStage = (stageId, delta) => {
  const t = getTransform(stageId);
  t.scale = Math.max(0.25, Math.min(4.0, +(t.scale + delta).toFixed(2)));
  applyTransform(stageId);
};

window.nudgeStage = (stageId, dx, dy) => {
  const t = getTransform(stageId);
  t.x += dx;
  t.y += dy;
  applyTransform(stageId);
};

window.resetStage = stageId => {
  stageTransforms[stageId] = { x: 0, y: 0, scale: 1 };
  applyTransform(stageId);
};

function bindPanZoom(stageId) {
  const stage = $(stageId);
  if (!stage || stage._panBound) return;
  stage._panBound = true;
  let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
  stage.addEventListener('mousedown', e => {
    dragging = true;
    const t = getTransform(stageId);
    sx = e.clientX; sy = e.clientY; ox = t.x; oy = t.y;
  });
  window.addEventListener('mousemove', e => {
    if (!dragging) return;
    const t = getTransform(stageId);
    t.x = ox + (e.clientX - sx);
    t.y = oy + (e.clientY - sy);
    applyTransform(stageId);
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    window.zoomStage(stageId, e.deltaY < 0 ? 0.1 : -0.1);
  }, { passive: false });
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatLabel(item, pfx) {
  const code = `${pfx}_${item.id}`;
  return item.name ? `${item.name} (${code})` : code;
}

/* ==================== RUFFLE SWF RENDERER ==================== */
function unmountSwfIn(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('ruffle-player').forEach(p => {
    try { p.remove(); } catch { /* ignore */ }
  });
  rootEl.querySelectorAll('[data-swf-url]').forEach(el => {
    delete el.dataset.swfUrl;
  });
  if (rootEl.dataset && rootEl.dataset.swfUrl) delete rootEl.dataset.swfUrl;
}

function debounce(fn, ms = 160) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function mountSwf(container, swfUrl, label = '') {
  if (!container) return;
  const nextUrl = swfUrl || '';
  // Skip re-spawning Ruffle WebAssembly if the exact same SWF is already mounted!
  if (nextUrl && container.dataset.swfUrl === nextUrl && container.querySelector('ruffle-player')) {
    return;
  }
  unmountSwfIn(container);
  container.innerHTML = '';
  container.dataset.swfUrl = nextUrl;
  if (!nextUrl) {
    container.innerHTML = `<div class="swf-empty-note">${label || 'Tidak ada file SWF untuk item ini.'}</div>`;
    return;
  }
  if (window.RufflePlayer && typeof window.RufflePlayer.newest === 'function') {
    const ruffle = window.RufflePlayer.newest();
    const player = ruffle.createPlayer();
    player.style.width = '100%';
    player.style.height = '100%';
    container.appendChild(player);
    player.load({
      url: nextUrl,
      autoplay: 'on',
      unmuteOverlay: 'hidden',
      backgroundColor: '#6e4724',
      wmode: 'transparent',
      scale: 'showAll',
      letterbox: 'off',
      splashScreen: false,
      contextMenu: 'off',
    }).catch(() => {
      delete container.dataset.swfUrl;
      container.innerHTML = `<div class="swf-empty-note">Gagal memuat SWF:<br><code>${nextUrl}</code></div>`;
    });
  } else {
    // Graceful fallback if offline / Ruffle CDN unavailable
    container.innerHTML = `
      <div class="swf-empty-note">
        <strong>SWF:</strong> <code>${nextUrl}</code><br/>
        <small>(Aktifkan internet agar Ruffle WebAssembly bisa merender SWF live di browser, atau buka file SWF langsung.)</small><br/>
        <a href="${nextUrl}" target="_blank" style="color:#ffd952;font-weight:800;">Buka SWF langsung ↗</a>
      </div>`;
  }
}

function findSwfUrlForEquip(c, kind) {
  const cat = state.catalog;
  if (!cat) return null;
  const g = Number(c.gender) || 0;
  const eq = c.equip || {};
  if (kind === 'weapon') {
    const id = String(eq.weapon || '').replace(/^wpn/, '');
    const hit = cat.weapons.find(x => x.id === id);
    return hit ? hit.swf : (id ? `/cdn/swf/latest/swf/items/wpn_${id}.swf` : null);
  }
  if (kind === 'bodySet') {
    const id = String(eq.bodySet || '').replace(/^set/, '');
    const list = g === 1 ? cat.bodysetsGirl : cat.bodysetsBoy;
    const hit = list.find(x => x.id === id);
    return hit ? hit.swf : (id ? `/cdn/swf/latest/swf/items/set_${id}_${g}.swf` : null);
  }
  if (kind === 'backItem') {
    const id = String(eq.backItem || '').replace(/^back/, '');
    const hit = cat.backitems.find(x => x.id === id);
    return hit ? hit.swf : (id ? `/cdn/swf/latest/swf/items/back_${id}.swf` : null);
  }
  if (kind === 'hair') {
    const h = String(c.hair || '');
    return h ? `/cdn/swf/latest/swf/items/hair_${h}.swf` : null;
  }
  if (kind === 'pet') {
    const pet = (c.pets || []).find(p => p.equipped) || (c.pets || [])[0];
    return pet && pet.swfName ? `/cdn/swf/latest/swf/pets/${pet.swfName}.swf` : null;
  }
  return null;
}

/* ==================== LOAD & SAVE ==================== */
async function loadAll(keepId = true) {
  try {
    const [st, catRes] = await Promise.all([
      api('/api/admin/state'),
      state.catalog ? Promise.resolve({ catalog: state.catalog }) : api('/api/admin/catalog'),
    ]);
    state.characters = st.characters || {};
    state.friends = st.friends || {};
    state.catalog = catRes.catalog;

    const ids = Object.keys(state.characters);
    if (!keepId || !state.characters[state.currentCharId]) {
      state.currentCharId = state.characters[st.activeId] ? st.activeId : (ids[0] || null);
    }
    const fIds = Object.keys(state.friends);
    if (!state.friends[state.currentFriendId]) {
      state.currentFriendId = fIds[0] || null;
    }

    renderCharSelect();
    renderAllTabs();
    toast('Database berhasil dimuat!');
  } catch (e) {
    toast('Gagal memuat: ' + e.message, true);
  }
}

function collectProfileInputsIntoChar() {
  const c = getChar();
  if (!c) return null;
  ensureArrays(c);
  c.name = $('pName').value.trim() || 'Ninja';
  c.gender = Number($('pGender').value) || 0;
  c.level = Math.max(1, Number($('pLevel').value) || 1);
  c.rank = Math.max(1, Number($('pRank').value) || 1);
  c.skin_color = Number($('pSkin').value) || 15;
  c.hair = $('pHair').value.trim() || (c.gender === 1 ? '01_1' : '01_0');
  c.face = $('pFace').value.trim() || (c.gender === 1 ? '01_1' : '01_0');
  c.hp = Number($('pHp').value) || 100;
  c.cp = Number($('pCp').value) || 100;
  c.xp = Number($('pXp').value) || 0;
  c.gold = Number($('pGold').value) || 0;
  c.token = Number($('pToken').value) || 0;
  c.crystal = Number($('pCrystal').value) || 0;
  c.mcoin = Number($('pMcoin').value) || 0;
  c.prestige = Number($('pPrestige').value) || 0;
  c.pvp_currency = Number($('pPvpCurrency').value) || 0;
  c.str = Number($('pStr').value) || 1;
  c.agi = Number($('pAgi').value) || 1;
  c.sta = Number($('pSta').value) || 1;
  c.chakra = Number($('pChakra').value) || 1;
  c.intel = Number($('pIntel').value) || 1;
  c.ap = Number($('pAp').value) || 0;
  // [fire, water, wind, earth, lightning]
  c.elements = [
    Number($('elFire').value) || 0,
    Number($('elWater').value) || 0,
    Number($('elWind').value) || 0,
    Number($('elEarth').value) || 0,
    Number($('elLightning').value) || 0,
  ];
  if ($('elOrder1') && $('elOrder2') && $('elOrder3')) {
    c.elementOrder = [$('elOrder1').value, $('elOrder2').value, $('elOrder3').value];
  }
  c.equip.weapon = $('eqWpnInput').value.trim();
  c.equip.bodySet = $('eqSetInput').value.trim();
  c.equip.backItem = $('eqBackInput').value.trim();
  c.equip.accessory = $('eqAcsyInput').value.trim();
  c.bloodlinePoint = Number($('blPoints').value) || 0;
  c.senjutsuSystem = Number($('sjSystem').value) || 3;
  c.senjutsuSS = Number($('sjSS').value) || 0;
  return c;
}

async function saveCurrentChar(label = 'Karakter') {
  const c = collectProfileInputsIntoChar();
  if (!c) return;
  try {
    const res = await api('/api/admin/character', {
      method: 'POST',
      body: JSON.stringify(c),
    });
    state.characters = res.characters;
    state.currentCharId = res.id;
    renderCharSelect();
    renderHud();
    renderDbEditor();
    toast(`${label} "${c.name}" berhasil disimpan!`);
  } catch (e) {
    toast('Gagal menyimpan: ' + e.message, true);
  }
}

/* ==================== RENDERERS ==================== */
function renderCharSelect() {
  const sel = $('charSelect');
  sel.innerHTML = '';
  for (const [id, c] of Object.entries(state.characters)) {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = `#${id} ${c.name} (Lv.${c.level})`;
    if (id === state.currentCharId) opt.selected = true;
    sel.appendChild(opt);
  }
}

function renderHud() {
  const c = getChar();
  if (!c) return;
  $('hudGold').textContent = (Number(c.gold) || 0).toLocaleString('id-ID');
  $('hudToken').textContent = (Number(c.token) || 0).toLocaleString('id-ID');
  $('hudMcoin').textContent = (Number(c.mcoin) || 0).toLocaleString('id-ID');
}

function getActiveTabName() {
  const active = document.querySelector('.ns-tab.active');
  return active ? active.dataset.tab : 'profile';
}

function renderActiveTab(tabName) {
  const t = tabName || getActiveTabName();
  if (t === 'profile') renderProfileTab();
  else if (t === 'gear') renderGearTab();
  else if (t === 'jutsu') renderJutsuTab();
  else if (t === 'talent') renderTalentTab();
  else if (t === 'senjutsu') renderSenjutsuTab();
  else if (t === 'pets') renderPetsTab();
  else if (t === 'friends') renderFriendsTab();
  else if (t === 'database') renderDbEditor();
}

function renderAllTabs() {
  renderHud();
  // Lazy-render ONLY the currently visible tab so hidden tabs don't spawn 10+ Ruffle WASM players!
  renderActiveTab();
}

/* ---------- PROFILE ---------- */
function renderProfileTab() {
  const c = getChar();
  if (!c) return;
  ensureArrays(c);

  $('profId').textContent = c.character_id || state.currentCharId;
  $('pName').value = c.name || '';
  $('pGender').value = String(Number(c.gender) || 0);
  $('pLevel').value = c.level ?? 1;
  $('pRank').value = c.rank ?? 1;
  $('pSkin').value = c.skin_color ?? 15;
  $('pHair').value = c.hair || '01_0';
  $('pFace').value = c.face || '01_0';
  $('pHp').value = c.hp ?? 100;
  $('pCp').value = c.cp ?? 100;
  $('pXp').value = c.xp ?? 0;
  $('pGold').value = c.gold ?? 0;
  $('pToken').value = c.token ?? 0;
  $('pCrystal').value = c.crystal ?? 0;
  $('pMcoin').value = c.mcoin ?? 0;
  $('pPrestige').value = c.prestige != null ? c.prestige : 999999;
  $('pPvpCurrency').value = c.pvp_currency != null ? c.pvp_currency : 999999;
  $('pStr').value = c.str ?? 1;
  $('pAgi').value = c.agi ?? 1;
  $('pSta').value = c.sta ?? 1;
  $('pChakra').value = c.chakra ?? 1;
  $('pIntel').value = c.intel ?? 1;
  $('pAp').value = c.ap ?? 0;

  $('elFire').value = c.elements[0] ?? 0;
  $('elWater').value = c.elements[1] ?? 0;
  $('elWind').value = c.elements[2] ?? 0;
  $('elEarth').value = c.elements[3] ?? 0;
  $('elLightning').value = c.elements[4] ?? 0;
  if ($('elOrder1') && $('elOrder2') && $('elOrder3')) {
    const ord = (Array.isArray(c.elementOrder) && c.elementOrder.length === 3)
      ? c.elementOrder
      : ['wind', 'fire', 'earth'];
    $('elOrder1').value = ord[0];
    $('elOrder2').value = ord[1];
    $('elOrder3').value = ord[2];
  }
  if (typeof syncElementSlotsUI === 'function') syncElementSlotsUI();

  $('eqWpnInput').value = c.equip.weapon || '';
  $('eqSetInput').value = c.equip.bodySet || '';
  $('eqBackInput').value = c.equip.backItem || '';
  $('eqAcsyInput').value = c.equip.accessory || '';

  $('eqSetLabel').textContent = c.equip.bodySet || '-';
  $('eqWpnLabel').textContent = c.equip.weapon || '-';
  $('eqBackLabel').textContent = c.equip.backItem || '-';
  $('eqAcsyLabel').textContent = c.equip.accessory || '-';
  const eqPet = c.pets.find(p => p.equipped);
  $('eqPetLabel').textContent = eqPet ? `${eqPet.name} (Lv.${eqPet.level})` : '-';

  $('collectionSummary').innerHTML = [
    `Jutsu: ${c.skills.length}`,
    `Weapons: ${c.weapons.length}`,
    `Sets: ${c.bodysets.length}`,
    `Back: ${c.backitems.length}`,
    `Hairs: ${c.hairs.length}`,
    `Acsy: ${c.accessories.length}`,
    `Pets: ${c.pets.length}`,
    `Talent: ${c.bloodline.length}`,
    `Senjutsu: ${c.senjutsu.length}`,
  ].map(t => `<span class="stat-pill">${t}</span>`).join('');

  renderProfileShowcase();
}

function buildFullCharSwfUrl(c, overrides = {}) {
  const eq = c.equip || {};
  const g = overrides.gender != null ? Number(overrides.gender) : (Number(c.gender) || 0);
  const params = new URLSearchParams({
    set: overrides.bodySet != null ? overrides.bodySet : (eq.bodySet || 'set1'),
    wpn: overrides.weapon != null ? overrides.weapon : (eq.weapon || ''),
    back: overrides.backItem != null ? overrides.backItem : (eq.backItem || ''),
    hair: overrides.hair != null ? overrides.hair : (c.hair || (g === 1 ? '01_1' : '01_0')),
    face: overrides.face != null ? overrides.face : (c.face || (g === 1 ? '01_1' : '01_0')),
    gender: String(g),
    t: String(Date.now()),
  });
  return '/api/admin/character-swf?' + params.toString();
}

function renderProfileShowcase() {
  const c = getChar();
  const stage = $('profileSwfStage');
  if (!c) return;
  bindPanZoom('profileSwfStage');
  const mode = state.profileStageMode;

  if (mode === 'full') {
    stage.innerHTML = `<div class="panzoom-inner"><div class="swf-single-wrap" id="slotFull" style="height:360px"></div></div>`;
    applyTransform('profileSwfStage');
    mountSwf($('slotFull'), buildFullCharSwfUrl(c), 'Full Karakter SWF');
  } else if (mode === 'grid') {
    stage.innerHTML = `<div class="swf-grid-4">
      <div class="swf-tile"><div class="swf-tile-title">🥋 Clothes (${c.equip.bodySet || '-'})</div><div class="swf-slot" id="slotSet"></div></div>
      <div class="swf-tile"><div class="swf-tile-title">⚔️ Weapon (${c.equip.weapon || '-'})</div><div class="swf-slot" id="slotWpn"></div></div>
      <div class="swf-tile"><div class="swf-tile-title">🪽 Back (${c.equip.backItem || '-'})</div><div class="swf-slot" id="slotBack"></div></div>
      <div class="swf-tile"><div class="swf-tile-title">🦊 Pet / 💇 Hair</div><div class="swf-slot" id="slotPet"></div></div>
    </div>`;
    mountSwf($('slotSet'), findSwfUrlForEquip(c, 'bodySet'), 'Belum pakai baju');
    mountSwf($('slotWpn'), findSwfUrlForEquip(c, 'weapon'), 'Belum pakai senjata');
    mountSwf($('slotBack'), findSwfUrlForEquip(c, 'backItem'), 'Belum pakai back item');
    mountSwf($('slotPet'), findSwfUrlForEquip(c, 'pet') || findSwfUrlForEquip(c, 'hair'), 'Belum ada pet');
  } else {
    stage.innerHTML = `<div class="panzoom-inner"><div class="swf-single-wrap" id="slotSingle"></div></div>`;
    applyTransform('profileSwfStage');
    mountSwf($('slotSingle'), findSwfUrlForEquip(c, mode), `Tidak ada SWF untuk ${mode}`);
  }
}

/* ---------- GEAR & SWF ---------- */
function getGearCatalogList(catName, gender) {
  const cat = state.catalog;
  if (!cat) return [];
  if (catName === 'weapons') return cat.weapons;
  if (catName === 'bodysets') return gender === 1 ? cat.bodysetsGirl : cat.bodysetsBoy;
  if (catName === 'backitems') return cat.backitems;
  if (catName === 'hairs') return cat.hairs.filter(h => h.gender === gender);
  if (catName === 'accessories') return cat.accessories;
  if (catName === 'items') return cat.items;
  return [];
}

const EFFECT_REGEX = {
  stun: /stun|restrict|petrif|freeze|sleep|chaos|blind|paraly/i,
  burn: /burn|flame|fire|ignit/i,
  bleed: /bleed|poison|internal injury|venom/i,
  heal: /heal|recover.*hp|restore.*hp|lifesteal|drain.*hp/i,
  purify: /purif|dispel|cleanse|remove.*debuff|negative status/i,
  cp: /\bcp\b|chakra/i,
  crit: /crit/i,
  dodge: /dodge|accurac|evas/i,
};

function matchesEffect(item, eff) {
  if (!eff) return true;
  const re = EFFECT_REGEX[eff];
  if (!re) return true;
  const text = `${item.name || ''} ${item.description || ''}`;
  return re.test(text);
}

function accScore(item) {
  const t = `${item.name || ''} ${item.description || ''}`;
  let s = 0;
  const mAcc = t.match(/accuracy[^0-9]*(\d+)%/i); if (mAcc) s += Number(mAcc[1]) * 3;
  const mCrit = t.match(/critical[^0-9]*(\d+)%/i); if (mCrit) s += Number(mCrit[1]) * 2;
  const mDodge = t.match(/dodge[^0-9]*(\d+)%/i); if (mDodge) s += Number(mDodge[1]) * 2;
  return s;
}

function getFilteredGearList() {
  const c = getChar();
  const catName = state.gearCat;
  const g = Number(c.gender) || 0;
  const ownedSet = new Set(c[catName] || []);
  const q = $('gearSearch').value.trim().toLowerCase();
  const filter = $('gearFilter').value;
  const sort = $('gearSort') ? $('gearSort').value : 'id';
  const eff = $('gearEffect') ? $('gearEffect').value : '';

  let list = [...getGearCatalogList(catName, g)];
  if (filter === 'owned') list = list.filter(x => ownedSet.has(x.id));
  if (q) list = list.filter(x =>
    x.id.includes(q) ||
    (x.name && x.name.toLowerCase().includes(q)) ||
    (x.description && x.description.toLowerCase().includes(q))
  );
  if (eff) list = list.filter(x => matchesEffect(x, eff));

  if (sort === 'dmg') list.sort((a, b) => (b.damage || 0) - (a.damage || 0));
  else if (sort === 'acc') list.sort((a, b) => accScore(b) - accScore(a) || (b.damage || 0) - (a.damage || 0));
  else if (sort === 'name') list.sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
  return list;
}

function renderGearTab() {
  const c = getChar();
  if (!c || !state.catalog) return;
  ensureArrays(c);
  const catName = state.gearCat;
  const ownedSet = new Set(c[catName] || []);

  const eqMap = {
    weapons: String(c.equip.weapon || '').replace(/^wpn/, ''),
    bodysets: String(c.equip.bodySet || '').replace(/^set/, ''),
    backitems: String(c.equip.backItem || '').replace(/^back/, ''),
    accessories: String(c.equip.accessory || '').replace(/^acsy/, ''),
    hairs: String(c.hair || ''),
  };

  const list = getFilteredGearList();

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (state.gearPage > totalPages) state.gearPage = totalPages;
  const slice = list.slice((state.gearPage - 1) * PAGE_SIZE, state.gearPage * PAGE_SIZE);

  const pfxMap = { weapons: 'wpn', bodysets: 'set', backitems: 'back', accessories: 'acsy', hairs: 'hair', items: 'item' };
  const pfx = pfxMap[catName];

  $('gearList').innerHTML = slice.map(item => {
    const owned = ownedSet.has(item.id);
    const isEq = catName === 'hairs' ? (item.swfName === eqMap.hairs) : (eqMap[catName] === item.id);
    const label = formatLabel(item, pfx);
    const desc = item.description ? `<div class="item-desc" title="${escapeHtml(item.description)}">${escapeHtml(item.description)}</div>` : '';
    const dmgBadge = item.damage ? `<strong>DMG ${item.damage}</strong> • ` : '';
    return `
      <div class="item-card ${owned ? 'owned' : ''} ${isEq ? 'equipped' : ''}">
        <div class="item-head">
          <span>${escapeHtml(label)}</span>
          ${isEq ? '<span class="item-badge badge-eq">EQUIPPED</span>' : (owned ? '<span class="item-badge badge-own">OWNED</span>' : '')}
        </div>
        ${desc}
        <div class="item-meta">${dmgBadge}G:${item.gold || 0} / T:${item.token || 0}</div>
        <div class="item-actions">
          ${item.swf ? `<button class="ns-btn ns-btn-blue" onclick="previewGear('${catName}','${item.id}')">👁 Coba</button>` : ''}
          ${catName !== 'items' ? `<button class="ns-btn ns-btn-gold" onclick="equipGear('${catName}','${item.id}','${item.swfName || ''}')">✔ Equip</button>` : ''}
          <button class="ns-btn ${owned ? 'ns-btn-red' : 'ns-btn-green'}" onclick="toggleOwned('${catName}','${item.id}')">${owned ? '− Hapus' : '+ Tambah'}</button>
        </div>
      </div>`;
  }).join('') || '<div class="swf-empty-note">Tidak ada item ditemukan.</div>';

  $('gearPager').innerHTML = `
    <button class="ns-btn ns-btn-wood" onclick="changeGearPage(-1)">◀ Prev</button>
    <span>Halaman ${state.gearPage} / ${totalPages} (${list.length} item)</span>
    <button class="ns-btn ns-btn-wood" onclick="changeGearPage(1)">Next ▶</button>`;
}

window.changeGearPage = d => { state.gearPage = Math.max(1, state.gearPage + d); renderGearTab(); };
window.previewGear = (catName, id) => {
  const c = getChar();
  const g = Number(c.gender) || 0;
  const item = getGearCatalogList(catName, g).find(x => x.id === id);
  if (!item) return;
  const pfxMap = { weapons: 'wpn', bodysets: 'set', backitems: 'back', accessories: 'acsy', hairs: 'hair', items: 'item' };
  const label = formatLabel(item, pfxMap[catName]);
  $('gearPreviewTitle').textContent = label;
  $('gearPreviewInfo').innerHTML = `
    <strong>${escapeHtml(label)}</strong><br/>
    ${item.description ? `<span>${escapeHtml(item.description)}</span><br/>` : '<span style="opacity:.75">Tidak ada deskripsi tambahan.</span><br/>'}
    <small>Harga: Gold ${item.gold || 0} • Token ${item.token || 0}</small>`;

  // Render full-body character trying on this item!
  bindPanZoom('gearSwfStage');
  const stage = $('gearSwfStage');
  const overrides = {};
  if (catName === 'weapons') overrides.weapon = 'wpn' + id;
  else if (catName === 'bodysets') overrides.bodySet = 'set' + id;
  else if (catName === 'backitems') overrides.backItem = 'back' + id;
  else if (catName === 'hairs' && item.swfName) overrides.hair = item.swfName;

  stage.innerHTML = `<div class="panzoom-inner"><div class="swf-single-wrap" id="slotGearFull" style="height:370px"></div></div>`;
  applyTransform('gearSwfStage');
  mountSwf($('slotGearFull'), buildFullCharSwfUrl(c, overrides), label);

  // Render crisp in-game icon SWF beside description
  if (item.swf) {
    mountSwf($('gearIconBox'), '/api/admin/icon-swf?v=4&swf=' + encodeURIComponent(item.swf), 'Ikon');
  } else {
    $('gearIconBox').innerHTML = 'No Icon';
  }
};
window.toggleOwned = (catName, id) => {
  const c = getChar();
  const arr = c[catName];
  const idx = arr.indexOf(id);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push(id);
  renderGearTab();
  renderProfileTab();
};
window.equipGear = (catName, id, swfName) => {
  const c = getChar();
  if (!c[catName].includes(id)) c[catName].push(id);
  if (catName === 'weapons') c.equip.weapon = 'wpn' + id;
  if (catName === 'bodysets') c.equip.bodySet = 'set' + id;
  if (catName === 'backitems') c.equip.backItem = 'back' + id;
  if (catName === 'accessories') c.equip.accessory = 'acsy' + id;
  if (catName === 'hairs' && swfName) c.hair = swfName;
  renderGearTab();
  renderProfileTab();
  toast(`Dipasang! Jangan lupa klik "Save Karakter".`);
};

/* ---------- JUTSU ---------- */
const JUTSU_TYPE_ICON = {
  wind: '🌪️', fire: '🔥', lightning: '⚡', water: '💧', earth: '🪨', taijutsu: '🥋', genjutsu: '👁️',
};

function isKinjutsuSkill(s) {
  return /\bkinjutsu\b|^S\d+\b/i.test(s.name || '');
}
function isEventSkill(s) {
  return /hanami|halloween|easter|christmas|valentine|anniversary|cerberus|hinokami|cursed|festival|summer|winter|spring|thanksgiving|xmas|soccer|dragon|event/i.test(`${s.name || ''} ${s.description || ''}`) || (Number(s.token) > 0 && !isKinjutsuSkill(s));
}

function renderJutsuTab() {
  const c = getChar();
  if (!c || !state.catalog) return;
  ensureArrays(c);

  const ownedSet = new Set(c.skills);
  const eqSet = new Set(c.equip.jutsu);
  const q = $('jutsuSearch').value.trim().toLowerCase();
  const filter = $('jutsuFilter').value;
  const sort = $('jutsuSort') ? $('jutsuSort').value : 'dmg';
  const eff = $('jutsuEffect') ? $('jutsuEffect').value : '';
  const jcat = state.jutsuCat || 'all';

  let list = [...state.catalog.skills];
  if (filter === 'owned') list = list.filter(x => ownedSet.has(x.id));
  if (filter === 'equipped') list = list.filter(x => eqSet.has(x.id));
  if (jcat === 'kinjutsu') list = list.filter(isKinjutsuSkill);
  else if (jcat === 'event') list = list.filter(isEventSkill);
  else if (jcat !== 'all') list = list.filter(x => (x.type || '').toLowerCase() === jcat);

  if (q) list = list.filter(x =>
    x.id.includes(q) ||
    (x.name && x.name.toLowerCase().includes(q)) ||
    (x.description && x.description.toLowerCase().includes(q))
  );
  if (eff) list = list.filter(x => matchesEffect(x, eff));

  if (sort === 'dmg') list.sort((a, b) => (b.damage || 0) - (a.damage || 0));
  else if (sort === 'cp') list.sort((a, b) => (a.cp || 0) - (b.cp || 0));
  else if (sort === 'cd') list.sort((a, b) => (a.cooldown || 0) - (b.cooldown || 0));
  else if (sort === 'name') list.sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));

  if ($('jutsuCatCount')) $('jutsuCatCount').textContent = list.length;

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (state.jutsuPage > totalPages) state.jutsuPage = totalPages;
  const slice = list.slice((state.jutsuPage - 1) * PAGE_SIZE, state.jutsuPage * PAGE_SIZE);

  if (!state.selectedJutsuId && slice.length) state.selectedJutsuId = slice[0].id;

  $('jutsuList').innerHTML = slice.map(s => {
    const owned = ownedSet.has(s.id);
    const eq = eqSet.has(s.id);
    const sel = state.selectedJutsuId === s.id;
    const ico = JUTSU_TYPE_ICON[s.type] || '✨';
    const label = formatLabel(s, 'skill');
    return `
      <div class="jutsu-row ${sel ? 'selected' : ''} ${eq ? 'equipped' : ''}" onclick="selectJutsu('${s.id}')">
        <div class="jutsu-row-top">
          <span>${ico} ${escapeHtml(label)}</span>
          ${eq ? '<span class="item-badge badge-eq">EQUIPPED</span>' : (owned ? '<span class="item-badge badge-own">OWNED</span>' : '')}
        </div>
        <div class="jutsu-row-meta">
          <span>Lv.${s.level || 1}</span>
          <span>⚔️ DMG ${s.damage || 0}</span>
          <span>🌀 CP ${s.cp || 0}</span>
          <span>⏱️ CD ${s.cooldown || 0}</span>
        </div>
      </div>`;
  }).join('') || '<div class="swf-empty-note">Tidak ada jutsu di kategori ini.</div>';

  $('jutsuPager').innerHTML = `
    <button class="ns-btn ns-btn-wood" onclick="changeJutsuPage(-1)">◀ Prev</button>
    <span>Halaman ${state.jutsuPage} / ${totalPages} (${list.length} jutsu)</span>
    <button class="ns-btn ns-btn-wood" onclick="changeJutsuPage(1)">Next ▶</button>`;

  renderJutsuDetail();
  renderEquippedJutsuSlots();
}

function renderEquippedJutsuSlots() {
  const c = getChar();
  if (!c || !state.catalog) return;
  const sig = c.equip.jutsu.join(',');
  const wrap = $('equippedJutsuSlots');
  if (wrap.dataset.slotSig === sig) return; // Skip DOM rebuild if slots unchanged!
  wrap.dataset.slotSig = sig;

  const slots = [];
  for (let i = 0; i < 8; i++) {
    const sid = c.equip.jutsu[i];
    if (sid) {
      const sk = state.catalog.skills.find(x => x.id === sid);
      const ico = (sk && JUTSU_TYPE_ICON[sk.type]) || '✨';
      const rawName = (sk && sk.name ? sk.name.split(' | ')[0] : `skill_${sid}`);
      const shortName = rawName.length > 14 ? rawName.slice(0, 13) + '…' : rawName;
      const sLabel = sk && sk.name ? `${sk.name} (skill_${sid})` : `skill_${sid}`;
      slots.push(`
        <div class="j-slot" title="${escapeHtml(sLabel)} — Klik untuk lepas" onclick="removeJutsuSlot(${i})" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:3px;text-align:center;line-height:1.1;cursor:pointer;background:linear-gradient(180deg,#4a2c17,#2c180c);border:1px solid #d49d4b;border-radius:6px;">
          <div style="font-size:18px;line-height:1;">${ico}</div>
          <div style="font-size:9px;font-weight:700;color:#ffe6a7;margin-top:2px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(shortName)}</div>
          <div style="font-size:8px;color:#b89c78;">#${sid}</div>
          <span class="j-slot-x">✕</span>
        </div>`);
    } else {
      slots.push(`<div class="j-slot empty" title="Slot ${i + 1} Kosong">✕</div>`);
    }
  }
  wrap.innerHTML = slots.join('');
}

function renderJutsuDetail() {
  const c = getChar();
  const s = state.catalog && state.catalog.skills.find(x => x.id === state.selectedJutsuId);
  if (!s || !c) return;
  const owned = c.skills.includes(s.id);
  const eq = c.equip.jutsu.includes(s.id);
  const ico = JUTSU_TYPE_ICON[s.type] || '✨';
  const label = formatLabel(s, 'skill');

  $('jutsuDetailTitle').textContent = `${ico} ${s.name || ('skill_' + s.id)}`;
  $('jutsuPreviewTitle').textContent = `skill_${s.id}`;
  if ($('jStatLv')) $('jStatLv').textContent = `Lv. ${s.level || 1}`;
  $('jStatType').textContent = s.type || 'special';
  $('jStatCp').textContent = s.cp || 0;
  $('jStatDmg').textContent = s.damage || 0;
  $('jStatCd').textContent = s.cooldown || 0;
  $('jStatDesc').textContent = s.description || 'Tidak ada deskripsi tambahan.';

  $('jDetailActions').innerHTML = `
    <button class="ns-btn ns-btn-gold" onclick="toggleEquipJutsu('${s.id}')">${eq ? '✕ Lepas dari Slot' : '✔ Equip ke Slot'}</button>
    <button class="ns-btn ${owned ? 'ns-btn-red' : 'ns-btn-green'}" onclick="toggleOwned('skills','${s.id}');renderJutsuTab();">${owned ? '− Hapus dari Dimiliki' : '+ Pelajari Jutsu'}</button>
    <button class="ns-btn ns-btn-blue" onclick="openJutsuAnim('${s.id}')">🎬 Lihat Animasi</button>`;

  // Render crisp Jutsu ICON SWF (not battle animation!)
  mountSwf($('jutsuIconStage'), '/api/admin/icon-swf?v=4&swf=' + encodeURIComponent(s.swf), 'Ikon');
}

window.selectJutsu = id => {
  state.selectedJutsuId = id;
  if ($('jutsuAnimWrap')) {
    $('jutsuAnimWrap').style.display = 'none';
    unmountSwfIn($('jutsuSwfStage'));
  }
  document.querySelectorAll('#jutsuList .jutsu-row').forEach(el => {
    const on = el.getAttribute('onclick') === `selectJutsu('${id}')`;
    el.classList.toggle('selected', on);
  });
  renderJutsuDetail();
};
window.openJutsuAnim = id => {
  const s = state.catalog.skills.find(x => x.id === id);
  if (!s) return;
  $('jutsuAnimWrap').style.display = 'block';
  bindPanZoom('jutsuSwfStage');
  const stage = $('jutsuSwfStage');
  stage.innerHTML = `<div class="panzoom-inner"><div class="swf-single-wrap" id="slotJutsuSingle" style="height:220px"></div></div>`;
  applyTransform('jutsuSwfStage');
  mountSwf($('slotJutsuSingle'), s.swf, formatLabel(s, 'skill'));
};
window.closeJutsuAnim = () => {
  $('jutsuAnimWrap').style.display = 'none';
  unmountSwfIn($('jutsuSwfStage'));
};
window.changeJutsuPage = d => { state.jutsuPage = Math.max(1, state.jutsuPage + d); renderJutsuTab(); };
window.toggleEquipJutsu = id => {
  const c = getChar();
  const idx = c.equip.jutsu.indexOf(id);
  if (idx >= 0) {
    c.equip.jutsu.splice(idx, 1);
  } else {
    if (c.equip.jutsu.length >= 8) return toast('Slot Jutsu sudah penuh (maks 8)! Lepas salah satu dulu.', true);
    if (!c.skills.includes(id)) c.skills.push(id);
    c.equip.jutsu.push(id);
  }
  renderJutsuTab();
};
window.removeJutsuSlot = i => {
  const c = getChar();
  c.equip.jutsu.splice(i, 1);
  renderJutsuTab();
};

/* ---------- TALENT (BLOODLINE) ---------- */
function renderTalentTab() {
  const c = getChar();
  if (!c || !state.catalog) return;
  ensureArrays(c);
  $('blPoints').value = c.bloodlinePoint ?? 0;

  const activeBls = new Set(c.bloodline.filter(x => x.bloodline_id && !x.skill_id).map(x => String(x.bloodline_id)));
  const skillLvs = {};
  for (const x of c.bloodline) {
    if (x.skill_id) skillLvs[String(x.skill_id)] = Number(x.level) || 0;
  }

  $('bloodlineGrid').innerHTML = state.catalog.bloodlines.map(bl => {
    const isAct = activeBls.has(bl.id);
    const rows = bl.skills.map(sid => {
      const nm = state.catalog.bloodlineSkillNames[sid] || ('Skill ' + sid);
      const lv = skillLvs[sid] || 0;
      return `
        <div class="skill-lv-row">
          <span>${nm} <small>(#${sid})</small></span>
          <input type="number" class="ns-input" min="0" max="10" value="${lv}"
                 onchange="setBlSkill('${bl.id}','${sid}',this.value)" />
        </div>`;
    }).join('');
    return `
      <div class="talent-card ${isAct ? 'active-bl' : ''}">
        <div class="talent-head">
          <span>${bl.name} <small>(${bl.kind})</small></span>
          <button class="ns-btn ${isAct ? 'ns-btn-red' : 'ns-btn-green'}" onclick="toggleBloodline('${bl.id}')">${isAct ? 'Aktif ✓' : 'Aktifkan'}</button>
        </div>
        ${rows}
      </div>`;
  }).join('');
}

window.toggleBloodline = bid => {
  const c = getChar();
  const has = c.bloodline.some(x => String(x.bloodline_id) === bid && !x.skill_id);
  const meta = state.catalog.bloodlines.find(b => b.id === bid);
  if (has) {
    const sids = new Set(meta ? meta.skills : []);
    c.bloodline = c.bloodline.filter(x => !(String(x.bloodline_id) === bid || sids.has(String(x.skill_id))));
  } else {
    c.bloodline.push({ bloodline_id: bid, skill_id: '', level: '' });
    if (meta) {
      for (const sid of meta.skills) {
        if (!c.bloodline.some(x => String(x.skill_id) === sid)) {
          c.bloodline.push({ bloodline_id: '', skill_id: sid, level: '10' });
        }
      }
    }
  }
  renderTalentTab();
};

window.setBlSkill = (bid, sid, val) => {
  const c = getChar();
  const lv = Math.max(0, Math.min(10, Number(val) || 0));
  if (lv > 0 && !c.bloodline.some(x => String(x.bloodline_id) === bid && !x.skill_id)) {
    c.bloodline.push({ bloodline_id: bid, skill_id: '', level: '' });
  }
  const existing = c.bloodline.find(x => String(x.skill_id) === sid);
  if (lv === 0) {
    c.bloodline = c.bloodline.filter(x => String(x.skill_id) !== sid);
  } else if (existing) {
    existing.level = String(lv);
  } else {
    c.bloodline.push({ bloodline_id: '', skill_id: sid, level: String(lv) });
  }
};

/* ---------- SENJUTSU ---------- */
function renderSenjutsuTab() {
  const c = getChar();
  if (!c) return;
  ensureArrays(c);
  const sys = (Number(c.senjutsuSystem) === 2) ? 2 : 3;
  $('sjSystem').value = String(sys);
  $('sjSS').value = c.senjutsuSS ?? 0;

  const base = sys === 2 ? 3001 : 3101;
  const ids = ['3000'];
  for (let i = 0; i < 10; i++) ids.push(String(base + i));

  const lvMap = {};
  for (const s of c.senjutsu) {
    if (s && s.skill_id) lvMap[String(s.skill_id)] = Number(s.level) || 0;
  }

  const sjMeta = (state.catalog && state.catalog.senjutsuMeta) || {};
  $('senjutsuGrid').innerHTML = ids.map(sid => {
    const m = sjMeta[sid] || {};
    const nm = m.name || (sid === '3000' ? 'Sage Mode' : 'Senjutsu #' + sid);
    return `
    <div class="talent-card">
      <div class="skill-lv-row" style="border:none">
        <span><strong>${escapeHtml(nm)}</strong> <small>(skill_${sid})</small></span>
        <input type="number" class="ns-input" min="0" max="10" value="${lvMap[sid] || 0}"
               onchange="setSjSkill('${sid}', this.value)" />
      </div>
      ${m.description ? `<div class="item-desc" style="margin-top:4px" title="${escapeHtml(m.description)}">${escapeHtml(m.description)}</div>` : ''}
    </div>`;
  }).join('');
}

window.setSjSkill = (sid, val) => {
  const c = getChar();
  const sys = String(Number($('sjSystem').value) === 2 ? 2 : 3);
  const lv = Math.max(0, Math.min(10, Number(val) || 0));
  c.senjutsu = c.senjutsu.filter(x => String(x.skill_id) !== sid);
  if (lv > 0) c.senjutsu.push({ senjutsu_id: sys, level: String(lv), skill_id: sid });
};

/* ---------- PETS ---------- */
function renderPetsTab() {
  const c = getChar();
  if (!c || !state.catalog) return;
  ensureArrays(c);
  $('ownedPetCount').textContent = c.pets.length;

  $('ownedPetsList').innerHTML = c.pets.map((p, idx) => `
    <div class="pet-row ${p.equipped ? 'equipped' : ''}">
      <div>
        <strong>${p.name}</strong> <small>(#${p.id} • Lv.${p.level} • ${p.swfName})</small>
        ${p.equipped ? '<span class="item-badge badge-eq">ACTIVE</span>' : ''}
      </div>
      <div class="btn-group">
        <button class="ns-btn ns-btn-blue" onclick="previewPet('/cdn/swf/latest/swf/pets/${p.swfName}.swf','${p.name}')">👁 SWF</button>
        <button class="ns-btn ns-btn-gold" onclick="equipPet(${idx})">${p.equipped ? 'Lepas' : 'Pasang'}</button>
        <button class="ns-btn ns-btn-red" onclick="deletePet(${idx})">✕</button>
      </div>
    </div>`).join('') || '<div class="swf-empty-note">Belum punya pet.</div>';

  const q = $('petSearch').value.trim().toLowerCase();
  let list = state.catalog.pets;
  if (q) list = list.filter(p => p.id.includes(q) || p.name.toLowerCase().includes(q));

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (state.petPage > totalPages) state.petPage = totalPages;
  const slice = list.slice((state.petPage - 1) * PAGE_SIZE, state.petPage * PAGE_SIZE);

  $('petCatalogList').innerHTML = slice.map(p => `
    <div class="item-card">
      <div class="item-head"><span>${escapeHtml(p.name)} (pet_${p.id})</span></div>
      ${p.description ? `<div class="item-desc" title="${escapeHtml(p.description)}">${escapeHtml(p.description)}</div>` : ''}
      <div class="item-meta">${p.swfName} • ${p.skillCount} skill</div>
      <div class="item-actions">
        ${p.swf ? `<button class="ns-btn ns-btn-blue" onclick="previewPet('${p.swf}','${escapeHtml(p.name)} (pet_${p.id})')">👁 SWF</button>` : ''}
        <button class="ns-btn ns-btn-green" onclick="addPetFromCatalog('${p.id}')">+ Tambah Lv.80</button>
      </div>
    </div>`).join('');

  $('petPager').innerHTML = `
    <button class="ns-btn ns-btn-wood" onclick="changePetPage(-1)">◀ Prev</button>
    <span>Halaman ${state.petPage} / ${totalPages} (${list.length} pet)</span>
    <button class="ns-btn ns-btn-wood" onclick="changePetPage(1)">Next ▶</button>`;
}

window.changePetPage = d => { state.petPage = Math.max(1, state.petPage + d); renderPetsTab(); };
window.previewPet = (swf, title) => {
  $('petPreviewTitle').textContent = title;
  bindPanZoom('petSwfStage');
  const stage = $('petSwfStage');
  stage.innerHTML = `<div class="panzoom-inner"><div class="swf-single-wrap" id="slotPetSingle" style="height:370px"></div></div>`;
  applyTransform('petSwfStage');
  mountSwf($('slotPetSingle'), swf, title);
};
window.equipPet = idx => {
  const c = getChar();
  const wasEq = !!c.pets[idx].equipped;
  c.pets.forEach(p => p.equipped = false);
  if (!wasEq) c.pets[idx].equipped = true;
  renderPetsTab();
  renderProfileTab();
};
window.deletePet = idx => {
  const c = getChar();
  c.pets.splice(idx, 1);
  renderPetsTab();
  renderProfileTab();
};
window.addPetFromCatalog = pid => {
  const c = getChar();
  const p = state.catalog.pets.find(x => x.id === pid);
  if (!p) return;
  c.pets.push({
    id: p.id,
    name: p.name,
    level: 80,
    xp: 55735935,
    skills: Array(p.skillCount || 6).fill(p.id),
    swfName: p.swfName,
    clsName: p.clsName,
    equipped: false,
  });
  renderPetsTab();
  toast(`Pet ${p.name} (Lv.80) ditambahkan! Klik Save Karakter untuk menyimpan.`);
};

/* ---------- FRIENDS ---------- */
function renderFriendsTab() {
  const list = Object.values(state.friends);
  $('friendsGrid').innerHTML = list.map(f => `
    <div class="friend-card ${f.character_id === state.currentFriendId ? 'selected' : ''}" onclick="selectFriend('${f.character_id}')">
      <img class="friend-avatar" src="/avatars/${f.character_id}.png" onerror="this.style.visibility='hidden'" />
      <div>
        <strong>${f.name}</strong><br/>
        <small>Lv.${f.level} • #${f.character_id}</small>
      </div>
    </div>`).join('') || '<div class="swf-empty-note">Belum ada teman.</div>';

  const f = state.friends[state.currentFriendId];
  if (!f) return;
  $('friendEditId').textContent = '#' + f.character_id;
  $('fAvatarPreview').src = `/avatars/${f.character_id}.png`;
  $('fName').value = f.name || '';
  $('fLevel').value = f.level ?? 80;
  $('fGender').value = String(Number(f.gender) || 0);
  $('fHp').value = f.hp ?? 3260;
  $('fHair').value = f.hair || '01_0';
  $('fFace').value = f.face || '01_0';
  $('fWpn').value = (f.equip && f.equip.weapon) || '';
  $('fSet').value = (f.equip && f.equip.bodySet) || '';
  $('fBack').value = (f.equip && f.equip.backItem) || '';
  $('fElements').value = (f.elements || [0,0,0,0,0]).join(',');
  $('fJutsu').value = ((f.equip && f.equip.jutsu) || []).join(',');
}

window.selectFriend = id => { state.currentFriendId = id; renderFriendsTab(); };

/* ---------- DATABASE JSON ---------- */
function renderDbEditor() {
  const target = $('dbTarget').value;
  const obj = target === 'friends' ? state.friends : state.characters;
  $('dbEditor').value = JSON.stringify(obj, null, 2);
}

/* ==================== EVENT WIRING ==================== */
document.addEventListener('DOMContentLoaded', () => {
  // Main tabs
  $('mainTabs').addEventListener('click', e => {
    const btn = e.target.closest('.ns-tab');
    if (!btn) return;
    const prevPanel = document.querySelector('.ns-panel.active');
    if (prevPanel && prevPanel.id !== 'tab-' + btn.dataset.tab) {
      unmountSwfIn(prevPanel); // Free Ruffle WebAssembly + WebGL contexts on hidden tabs!
    }
    document.querySelectorAll('.ns-tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.ns-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $('tab-' + btn.dataset.tab).classList.add('active');
    renderActiveTab(btn.dataset.tab);
  });

  // Character select & CRUD
  $('charSelect').addEventListener('change', e => {
    state.currentCharId = e.target.value;
    renderAllTabs();
  });

  $('btnSaveAll').addEventListener('click', () => saveCurrentChar('Karakter'));
  $('btnSaveJutsu').addEventListener('click', () => saveCurrentChar('Jutsu'));
  $('btnReload').addEventListener('click', () => loadAll(true));

  $('btnNewChar').addEventListener('click', async () => {
    const name = prompt('Nama karakter baru:', 'ShinobiBaru');
    if (!name) return;
    const newC = {
      name: name.trim(),
      gender: 0, element: 0, skin_color: 15, hair: '01_0', face: '01_0',
      level: 80, xp: 55735935, rank: 9,
      gold: 99999999, token: 999999, crystal: 999999, mcoin: 999999, premium: 1,
      hp: 3260, cp: 3260, str: 80, agi: 80, sta: 80, chakra: 80, intel: 80, ap: 0,
      elements: [80, 0, 80, 80, 0],
      skills: ['178', '166', '126', '171', '203', '156'],
      weapons: ['1596'], bodysets: ['2424'], hairs: ['1'], backitems: ['688'], accessories: [], items: ['1', '2'], pets: [],
      equip: { weapon: 'wpn1596', bodySet: 'set2424', backItem: 'back688', accessory: '', jutsu: ['178', '166', '126', '171', '203', '156'] },
      missions: {}, materials: {}, senjutsuSystem: 3, senjutsu: [{ senjutsu_id: '3', level: '10', skill_id: '3000' }], senjutsuSS: 99999,
      bloodline: [], bloodlinePoint: 99999,
    };
    const res = await api('/api/admin/character', { method: 'POST', body: JSON.stringify(newC) });
    state.characters = res.characters;
    state.currentCharId = res.id;
    renderCharSelect();
    renderAllTabs();
    toast(`Karakter baru "${name}" dibuat!`);
  });

  $('btnDupChar').addEventListener('click', async () => {
    const c = collectProfileInputsIntoChar();
    if (!c) return;
    const copy = JSON.parse(JSON.stringify(c));
    delete copy.character_id;
    delete copy.id;
    copy.name = c.name + '_Copy';
    const res = await api('/api/admin/character', { method: 'POST', body: JSON.stringify(copy) });
    state.characters = res.characters;
    state.currentCharId = res.id;
    renderCharSelect();
    renderAllTabs();
    toast(`Karakter diduplikat menjadi "${copy.name}"!`);
  });

  $('btnDelChar').addEventListener('click', async () => {
    const c = getChar();
    if (!c) return;
    if (Object.keys(state.characters).length <= 1) return toast('Minimal harus ada 1 karakter!', true);
    if (!confirm(`Hapus karakter "${c.name}" (#${state.currentCharId})?`)) return;
    const res = await api('/api/admin/character/' + encodeURIComponent(state.currentCharId), { method: 'DELETE' });
    state.characters = res.characters;
    state.currentCharId = Object.keys(state.characters)[0];
    renderCharSelect();
    renderAllTabs();
    toast(`Karakter "${c.name}" dihapus.`);
  });

  // Profile showcase switcher
  document.querySelectorAll('.ns-mini-btn[data-stage]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ns-mini-btn[data-stage]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.profileStageMode = btn.dataset.stage;
      renderProfileShowcase();
    });
  });

  // Presets
  $('pLevel').addEventListener('change', () => {
    const lv = Math.max(1, Math.min(100, Number($('pLevel').value) || 1));
    let xp = 0;
    for (let i = 1; i < lv; i++) xp += Math.round(i * 130 * Math.pow(50, i / 50));
    $('pXp').value = xp;
    $('pHp').value = Math.max(Number($('pHp').value) || 0, 100 + (lv - 1) * 40);
    $('pCp').value = Math.max(Number($('pCp').value) || 0, 100 + (lv - 1) * 40);
  });
  $('btnPresetMax').addEventListener('click', () => {
    $('pLevel').value = 80; $('pRank').value = 9; $('pXp').value = 55735935;
    $('pHp').value = 3260; $('pCp').value = 3260;
    $('pGold').value = 999999999; $('pToken').value = 999999999;
    $('pCrystal').value = 999999999; $('pMcoin').value = 999999999;
    toast('Preset Max Lv80 & Duit diterapkan! Klik Save Karakter.');
  });
  $('btnPresetStats').addEventListener('click', () => {
    $('pStr').value = 80; $('pAgi').value = 80; $('pSta').value = 80; $('pChakra').value = 80; $('pIntel').value = 80;
    toast('Semua stat di-set ke 80! Klik Save Karakter.');
  });
  $('btnElFireWindEarth').addEventListener('click', () => {
    $('elFire').value = 80; $('elWater').value = 0; $('elWind').value = 80; $('elEarth').value = 80; $('elLightning').value = 0;
    if ($('elOrder1')) { $('elOrder1').value = 'wind'; $('elOrder2').value = 'fire'; $('elOrder3').value = 'earth'; }
    if (typeof syncElementSlotsUI === 'function') syncElementSlotsUI();
    toast('3 Elemen Aktif: Angin + Api + Tanah! Klik Save Karakter.');
  });
  $('btnElWaterThunderWind').addEventListener('click', () => {
    $('elFire').value = 0; $('elWater').value = 80; $('elWind').value = 80; $('elEarth').value = 0; $('elLightning').value = 80;
    if ($('elOrder1')) { $('elOrder1').value = 'wind'; $('elOrder2').value = 'lightning'; $('elOrder3').value = 'water'; }
    if (typeof syncElementSlotsUI === 'function') syncElementSlotsUI();
    toast('3 Elemen Aktif: Angin + Petir + Air! Klik Save Karakter.');
  });

  // Gear subtabs & search
  $('gearSubtabs').addEventListener('click', e => {
    const b = e.target.closest('.ns-subtab');
    if (!b) return;
    document.querySelectorAll('.ns-subtab').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    state.gearCat = b.dataset.cat;
    state.gearPage = 1;
    renderGearTab();
  });
  $('gearSearch').addEventListener('input', debounce(() => { state.gearPage = 1; renderGearTab(); }, 160));
  $('gearFilter').addEventListener('change', () => { state.gearPage = 1; renderGearTab(); });
  $('gearSort').addEventListener('change', () => { state.gearPage = 1; renderGearTab(); });
  $('gearEffect').addEventListener('change', () => { state.gearPage = 1; renderGearTab(); });
  $('btnPinGearOrder').addEventListener('click', async () => {
    const c = getChar();
    const catName = state.gearCat;
    const owned = new Set(c[catName] || []);
    const sortedIds = getFilteredGearList().map(x => x.id).filter(id => owned.has(id));
    const rest = (c[catName] || []).filter(id => !sortedIds.includes(id));
    c[catName] = [...sortedIds, ...rest];
    await saveCurrentChar('Urutan ' + catName);
  });
  $('btnUnlockAllGear').addEventListener('click', () => {
    const c = getChar();
    const list = getGearCatalogList(state.gearCat, Number(c.gender) || 0);
    c[state.gearCat] = [...new Set([...c[state.gearCat], ...list.map(x => x.id)])];
    renderGearTab();
    renderProfileTab();
    toast(`Unlocked ${list.length} item di kategori ${state.gearCat}! Klik Save Karakter.`);
  });

  // Jutsu events
  $('jutsuCatTabs').addEventListener('click', e => {
    const b = e.target.closest('.ns-jtab');
    if (!b) return;
    document.querySelectorAll('.ns-jtab').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    state.jutsuCat = b.dataset.jcat;
    state.jutsuPage = 1;
    state.selectedJutsuId = null;
    renderJutsuTab();
  });
  $('jutsuSearch').addEventListener('input', debounce(() => { state.jutsuPage = 1; renderJutsuTab(); }, 160));
  $('jutsuFilter').addEventListener('change', () => { state.jutsuPage = 1; renderJutsuTab(); });
  $('jutsuSort').addEventListener('change', () => { state.jutsuPage = 1; renderJutsuTab(); });
  $('jutsuEffect').addEventListener('change', () => { state.jutsuPage = 1; renderJutsuTab(); });
  $('btnUnlockAllJutsu').addEventListener('click', () => {
    const c = getChar();
    c.skills = [...new Set([...c.skills, ...state.catalog.skills.map(x => x.id)])];
    renderJutsuTab();
    toast(`Unlocked semua ${c.skills.length} jutsu! Klik Save Jutsu.`);
  });
  $('btnClearJutsuSlots').addEventListener('click', () => {
    getChar().equip.jutsu = [];
    renderJutsuTab();
  });

  // Talent buttons
  $('btnBlMaxAll').addEventListener('click', () => {
    const c = getChar();
    for (const x of c.bloodline) { if (x.skill_id) x.level = '10'; }
    $('blPoints').value = 999999;
    renderTalentTab();
    toast('Semua skill talent aktif di-Max Lv.10! Klik Save Karakter.');
  });
  $('btnBlPresetTop3').addEventListener('click', () => {
    const c = getChar();
    c.bloodline = [];
    for (const bid of ['1', '6', '8']) {
      c.bloodline.push({ bloodline_id: bid, skill_id: '', level: '' });
      const meta = state.catalog.bloodlines.find(b => b.id === bid);
      for (const sid of meta.skills) c.bloodline.push({ bloodline_id: '', skill_id: sid, level: '10' });
    }
    $('blPoints').value = 999999;
    renderTalentTab();
    toast('Preset Top 3 Talent (Eye of Mirror + Lava + Forest Lv.10) diterapkan!');
  });

  // Senjutsu events
  $('sjSystem').addEventListener('change', () => {
    getChar().senjutsuSystem = Number($('sjSystem').value);
    renderSenjutsuTab();
  });
  $('btnSjMaxAll').addEventListener('click', () => {
    const c = getChar();
    const sys = Number($('sjSystem').value) === 2 ? 2 : 3;
    const base = sys === 2 ? 3001 : 3101;
    c.senjutsuSystem = sys;
    c.senjutsuSS = 999999;
    c.senjutsu = [{ senjutsu_id: String(sys), level: '10', skill_id: '3000' }];
    for (let i = 0; i < 10; i++) c.senjutsu.push({ senjutsu_id: String(sys), level: '10', skill_id: String(base + i) });
    renderSenjutsuTab();
    toast('Semua Senjutsu + Sage Mode di-Max Lv.10! Klik Save Karakter.');
  });

  // Pets events
  $('petSearch').addEventListener('input', () => { state.petPage = 1; renderPetsTab(); });
  $('btnAddAllTails').addEventListener('click', () => {
    const c = getChar();
    const tails = ['146', '141', '131', '86', '74', '73', '71', '68', '65'];
    for (const pid of tails) {
      if (c.pets.some(p => String(p.id) === pid)) continue;
      const pd = state.catalog.pets.find(x => x.id === pid);
      if (!pd) continue;
      c.pets.push({
        id: pd.id, name: pd.name, level: 80, xp: 55735935,
        skills: Array(pd.skillCount || 6).fill(pd.id),
        swfName: pd.swfName, clsName: pd.clsName, equipped: false,
      });
    }
    renderPetsTab();
    toast('Semua 9 Tailed Beast (Lv.80) ditambahkan! Klik Save Karakter.');
  });

  // Friends events
  $('btnSaveFriend').addEventListener('click', async () => {
    const f = state.friends[state.currentFriendId];
    if (!f) return;
    f.name = $('fName').value.trim() || 'Friend';
    f.level = Number($('fLevel').value) || 80;
    f.gender = Number($('fGender').value) || 0;
    f.hp = Number($('fHp').value) || 3260;
    f.cp = f.hp;
    f.hair = $('fHair').value.trim() || (f.gender === 1 ? '01_1' : '01_0');
    f.face = $('fFace').value.trim() || (f.gender === 1 ? '01_1' : '01_0');
    f.elements = $('fElements').value.split(',').map(x => Number(x.trim()) || 0).slice(0, 5);
    while (f.elements.length < 5) f.elements.push(0);
    f.equip = f.equip || {};
    f.equip.weapon = $('fWpn').value.trim();
    f.equip.bodySet = $('fSet').value.trim();
    f.equip.backItem = $('fBack').value.trim();
    f.equip.jutsu = $('fJutsu').value.split(',').map(x => x.trim()).filter(Boolean);
    f.skills = [...f.equip.jutsu];
    const res = await api('/api/admin/friend', { method: 'POST', body: JSON.stringify(f) });
    state.friends = res.friends;
    renderFriendsTab();
    toast(`Teman "${f.name}" disimpan!`);
  });

  $('btnNewFriend').addEventListener('click', async () => {
    const name = prompt('Nama teman baru:', 'Sasuke');
    if (!name) return;
    const base = Object.values(state.friends)[0] || getChar();
    const nf = JSON.parse(JSON.stringify(base));
    delete nf.character_id; delete nf.id; delete nf.source_id;
    nf.name = name.trim();
    nf.face = Number(nf.gender) === 1 ? '01_1' : '01_0';
    const res = await api('/api/admin/friend', { method: 'POST', body: JSON.stringify(nf) });
    state.friends = res.friends;
    state.currentFriendId = res.id;
    renderFriendsTab();
    toast(`Teman "${name}" ditambahkan!`);
  });

  $('btnDelFriend').addEventListener('click', async () => {
    const f = state.friends[state.currentFriendId];
    if (!f) return;
    if (!confirm(`Hapus teman "${f.name}"?`)) return;
    const res = await api('/api/admin/friend/' + encodeURIComponent(state.currentFriendId), { method: 'DELETE' });
    state.friends = res.friends;
    state.currentFriendId = Object.keys(state.friends)[0] || null;
    renderFriendsTab();
    toast(`Teman "${f.name}" dihapus.`);
  });

  // Database JSON events
  $('dbTarget').addEventListener('change', renderDbEditor);
  $('btnDbSave').addEventListener('click', async () => {
    try {
      const parsed = JSON.parse($('dbEditor').value);
      const target = $('dbTarget').value;
      const endpoint = target === 'friends' ? '/api/admin/friends/raw' : '/api/admin/characters/raw';
      const res = await api(endpoint, { method: 'POST', body: JSON.stringify(parsed) });
      if (target === 'friends') state.friends = res.friends;
      else state.characters = res.characters;
      renderCharSelect();
      renderAllTabs();
      toast(`Database ${target}.json berhasil disimpan!`);
    } catch (e) {
      toast('Error JSON: ' + e.message, true);
    }
  });

  $('btnDbDownload').addEventListener('click', () => {
    const target = $('dbTarget').value;
    const blob = new Blob([$('dbEditor').value], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${target}-backup.json`;
    a.click();
  });

  $('dbUpload').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      $('dbEditor').value = reader.result;
      toast('File JSON dimuat ke editor! Klik "Simpan JSON ke Server" untuk menerapkan.');
    };
    reader.readAsText(file);
  });

  // Initial load
  loadAll(false);
});
