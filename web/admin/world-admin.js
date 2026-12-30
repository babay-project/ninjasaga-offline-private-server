'use strict';
/**
 * Ninja Saga Admin Panel — World, Village Map, Music Studio,
 * Bosses/Events, Daily Login, Scratch Card, Friendship/Clan/PvP Shops
 * + 3-Slot Active Element Switcher
 */

const EL_META = [
  { key: 'fire',      id: 'elFire',      name: 'Fire',    icon: '🔥', cls: 'slot-fire' },
  { key: 'wind',      id: 'elWind',      name: 'Wind',    icon: '🌪️', cls: 'slot-wind' },
  { key: 'lightning', id: 'elLightning', name: 'Thunder', icon: '⚡', cls: 'slot-thunder' },
  { key: 'water',     id: 'elWater',     name: 'Water',   icon: '💧', cls: 'slot-water' },
  { key: 'earth',     id: 'elEarth',     name: 'Earth',   icon: '🪨', cls: 'slot-earth' },
];

const worldState = {
  config: null,
  enemies: [],
  maps: [],
  music: null,
};

/* ==================== 3-SLOT ELEMENT SWITCHER ==================== */
function syncElementSlotsUI() {
  const active = [];
  for (const el of EL_META) {
    const inp = $(el.id);
    const val = Number(inp && inp.value) || 0;
    const btn = document.querySelector(`.el-toggle-btn[data-el="${el.id}"]`);
    if (val > 0) {
      active.push({ ...el, val });
      if (btn) {
        btn.textContent = 'ON';
        btn.classList.add('el-on');
      }
    } else if (btn) {
      btn.textContent = 'OFF';
      btn.classList.remove('el-on');
    }
  }
  const cnt = $('elActiveCount');
  if (cnt) cnt.textContent = String(active.length);

  const box = $('elSlotPreview');
  if (!box) return;
  const ordKeys = ($('elOrder1') && $('elOrder2') && $('elOrder3'))
    ? [$('elOrder1').value, $('elOrder2').value, $('elOrder3').value]
    : active.map(x => x.key);
  let html = '';
  for (let i = 0; i < 3; i++) {
    const meta = EL_META.find(e => e.key === ordKeys[i]);
    const val = meta ? (Number($(meta.id) && $(meta.id).value) || 0) : 0;
    if (meta && val > 0) {
      html += `<div class="el-slot-pill ${meta.cls}">${meta.icon} Slot ${i + 1}: <strong>${meta.name}</strong> (${val})</div>`;
    } else if (meta) {
      html += `<div class="el-slot-pill slot-empty">${meta.icon} Slot ${i + 1}: ${meta.name} (OFF)</div>`;
    } else {
      html += `<div class="el-slot-pill slot-empty">Slot ${i + 1}: Kosong</div>`;
    }
  }
  if (active.length > 3) {
    html += `<div class="el-slot-warn">⚠️ Terpilih ${active.length} elemen! In-game maksimal 3 elemen agar menu Jutsu tidak error.</div>`;
  }
  box.innerHTML = html;
}
window.syncElementSlotsUI = syncElementSlotsUI;

// Sinkronisasi dropdown Urutan Slot 1-3 -> aktifkan tepat 3 elemen yang dipilih
document.addEventListener('change', (ev) => {
  if (!ev.target || !ev.target.classList || !ev.target.classList.contains('el-order-sel')) return;
  const s1 = $('elOrder1'), s2 = $('elOrder2'), s3 = $('elOrder3');
  if (!s1 || !s2 || !s3) return;
  const chosen = [s1.value, s2.value, s3.value];
  const chosenSet = new Set(chosen);
  for (const el of EL_META) {
    const inp = $(el.id);
    if (!inp) continue;
    if (chosenSet.has(el.key)) {
      if ((Number(inp.value) || 0) <= 0) inp.value = 80;
    } else {
      inp.value = 0;
    }
  }
  syncElementSlotsUI();
});

/* ==================== WORLD LOADER & SAVER ==================== */
async function loadWorldData(silent = false) {
  try {
    const res = await api('/api/admin/world');
    worldState.config = res.config;
    worldState.enemies = res.enemies || [];
    worldState.maps = res.maps || [];
    worldState.music = res.music || { tracks: {}, custom: [], originals: [] };
    renderWorldTab();
    renderRewardsTab();
    if (!silent) toast('Pengaturan World, Boss & Shop dimuat!');
  } catch (e) {
    toast('Gagal memuat World config: ' + e.message, true);
  }
}

function collectWorldInputs() {
  const cfg = worldState.config;
  if (!cfg) return null;

  cfg.events = cfg.events || {};
  cfg.events.genzuStoryStatus = Number($('wGenzuChapter').value) || 4;
  if ($('wCustomEventPanel')) cfg.events.customEventPanel = $('wCustomEventPanel').value;
  cfg.xpMultiplier = Math.max(1, Number($('wXpMult') && $('wXpMult').value) || 1);

  cfg.bossRewards = {
    base: $('wBossBase').value.split(',').map(s => s.trim()).filter(Boolean),
    items: $('wBossItems').value.split(',').map(s => s.trim()).filter(Boolean),
  };

  // Hunting House zones
  cfg.huntingZones = cfg.huntingZones || {};
  for (let z = 0; z <= 5; z++) {
    const inp = $(`wHuntZone${z}`);
    if (!inp) continue;
    const vals = inp.value.split(',').map(s => s.trim()).filter(Boolean);
    cfg.huntingZones[`zone${z}`] = z === 0 ? vals.map(v => [v]) : vals;
  }

  // Scratch Card
  cfg.scratchCard = cfg.scratchCard || {};
  cfg.scratchCard.remainTime = Math.max(1, Number($('wScratchRemain').value) || 99);
  cfg.scratchCard.bonusDiscount = $('wScratchDiscount').value === 'true';

  // Friendship Shop
  cfg.friendshipShop = cfg.friendshipShop || {};
  cfg.friendshipShop.kunai = Math.max(0, Number($('wFriendKunai').value) || 0);

  // Daily Login
  cfg.dailyLogin = cfg.dailyLogin || {};
  cfg.dailyLogin.desc1 = $('wDailyDesc1').value;
  cfg.dailyLogin.desc2 = $('wDailyDesc2').value;
  cfg.dailyLogin.desc3 = $('wDailyDesc3').value;
  const days = [];
  for (let i = 0; i < 31; i++) {
    const inp = $(`wDailyDay${i}`);
    days.push((inp && inp.value.trim()) || 'token_500');
  }
  cfg.dailyLogin.days = days;

  return cfg;
}

async function saveWorldConfig(label = 'Pengaturan World & Shop') {
  const cfg = collectWorldInputs();
  if (!cfg) return;
  try {
    const res = await api('/api/admin/world', {
      method: 'POST',
      body: JSON.stringify(cfg),
    });
    worldState.config = res.config;
    renderWorldTab();
    renderRewardsTab();
    toast(`${label} berhasil disimpan!`);
  } catch (e) {
    toast('Gagal menyimpan: ' + e.message, true);
  }
}

function renderSidebarToggleBtns() {
  const sb = (worldState.config && worldState.config.sidebar) || { showLeft: true, showRight: true };
  const lOn = sb.showLeft !== false;
  const rOn = sb.showRight !== false;
  const bl = $('btnToggleLeftSidebar');
  const br = $('btnToggleRightSidebar');
  if (bl) {
    bl.textContent = lOn ? '◀ Panel Kiri (Event): ON' : '◀ Panel Kiri (Event): OFF (Hidden)';
    bl.className = 'ns-btn ' + (lOn ? 'ns-btn-green' : 'ns-btn-red');
  }
  if (br) {
    br.textContent = rOn ? '▶ Panel Kanan (Utility): ON' : '▶ Panel Kanan (Utility): OFF (Hidden)';
    br.className = 'ns-btn ' + (rOn ? 'ns-btn-green' : 'ns-btn-red');
  }
}

/* ==================== RENDERERS: WORLD, MAP, MUSIC, BOSSES ==================== */
function renderWorldTab() {
  const cfg = worldState.config;
  if (!cfg) return;

  // 1. Village Maps
  const mapEl = $('villageMapsList');
  mapEl.innerHTML = worldState.maps.map(m => {
    const active = cfg.villageMap === m.file;
    const kb = Math.round(m.size / 1024);
    return `
      <div class="world-row ${active ? 'is-active' : ''}">
        <div>
          <strong>🗺️ ${escapeHtml(m.file)}</strong>
          <div class="item-meta">${kb.toLocaleString('id-ID')} KB ${active ? '• <span class="badge-ok">AKTIF</span>' : ''}</div>
        </div>
        <button class="ns-btn ${active ? 'ns-btn-gold' : 'ns-btn-wood'}" data-setmap="${escapeHtml(m.file)}">
          ${active ? '✓ Sedang Dipakai' : 'Pakai Desa Ini'}
        </button>
      </div>
    `;
  }).join('') || '<div class="item-meta">Tidak ada file .swf di folder maps.</div>';

  // 2. Music Tracks
  const mus = worldState.music || { tracks: {}, custom: [], originals: [] };
  const allOptions = [
    { id: 'original', label: '🎵 Original Bawaan' },
    ...mus.custom.map(c => ({ id: c.id, label: `⭐ Custom: ${c.name}` })),
    ...mus.originals.map(o => ({ id: o.id, label: `📀 Bawaan: ${o.name}` })),
  ];

  const tracksEl = $('musicTracksList');
  tracksEl.innerHTML = Object.entries(mus.tracks).map(([sym, title]) => {
    const cur = (cfg.music && cfg.music[sym]) || 'original';
    const previewUrl = cur === 'original'
      ? `/music/originals/${encodeURIComponent(sym + '.mp3')}`
      : `/music/${cur.split('/').map(encodeURIComponent).join('/')}`;
    const optsHtml = allOptions.map(o =>
      `<option value="${escapeHtml(o.id)}" ${o.id === cur ? 'selected' : ''}>${escapeHtml(o.label)}</option>`
    ).join('');
    return `
      <div class="world-row">
        <div style="min-width:155px;">
          <strong>${escapeHtml(title)}</strong>
          <div class="item-meta">${escapeHtml(sym)}</div>
        </div>
        <select class="ns-select music-slot-sel" data-sym="${escapeHtml(sym)}" style="flex:1;margin:0 6px;">${optsHtml}</select>
        <button class="ns-mini-btn" data-playmusic="${escapeHtml(previewUrl)}" data-playtitle="${escapeHtml(title)}">▶ Play</button>
      </div>
    `;
  }).join('');

  // Custom MP3 chips
  $('musicCustomList').innerHTML = mus.custom.length
    ? mus.custom.map(c => `
        <span class="stat-pill">
          🎵 ${escapeHtml(c.name)} (${Math.round(c.size / 1024)} KB)
          <button class="ns-mini-btn" data-playmusic="${escapeHtml(c.url)}" data-playtitle="${escapeHtml(c.name)}">▶</button>
          <button class="ns-mini-btn" style="color:#ff8080;" data-delmusic="${escapeHtml(c.id)}">✕</button>
        </span>
      `).join('')
    : '<span class="item-meta">Belum ada file .mp3 custom. Klik "⬆ Upload .mp3" di atas untuk menambahkan musik sendiri!</span>';

  // 3. Events, XP Multiplier & Boss Rewards
  $('wGenzuChapter').value = String((cfg.events && cfg.events.genzuStoryStatus) || 4);
  if ($('wXpMult')) $('wXpMult').value = String(Math.max(1, Number(cfg.xpMultiplier) || 1));
  if ($('wCustomEventPanel')) $('wCustomEventPanel').value = (cfg.events && cfg.events.customEventPanel) || 'Panel_Christmas_2014_Menu.swf';
  renderSidebarToggleBtns();
  document.querySelectorAll('.xp-mult-btn').forEach(b => {
    b.classList.toggle('el-on', Number(b.dataset.xpmult) === Math.max(1, Number(cfg.xpMultiplier) || 1));
  });
  $('wBossBase').value = ((cfg.bossRewards && cfg.bossRewards.base) || []).join(', ');
  $('wBossItems').value = ((cfg.bossRewards && cfg.bossRewards.items) || []).join(', ');

  // 4. Eudemon Garden Rooms
  const rooms = cfg.eudemonRooms || [];
  $('eudemonCount').textContent = String(rooms.length);
  $('eudemonRoomsList').innerHTML = rooms.map((r, idx) => `
    <div class="boss-card-row">
      <div class="boss-card-head">
        <strong>#${idx + 1} ${escapeHtml(r.name || r.boss.join(' + '))}</strong>
        <button class="ns-mini-btn" style="color:#ff8080;" data-deleudemon="${idx}">✕ Hapus</button>
      </div>
      <div class="form-row-3">
        <div class="field"><label>Boss ID (maks 2)</label><input class="ns-input eud-boss" data-idx="${idx}" value="${escapeHtml((r.boss || []).join(', '))}" /></div>
        <div class="field"><label>XP</label><input type="number" class="ns-input eud-xp" data-idx="${idx}" value="${r.xp || 0}" /></div>
        <div class="field"><label>Gold</label><input type="number" class="ns-input eud-gold" data-idx="${idx}" value="${r.gold || 0}" /></div>
      </div>
      <div class="form-row-2 mt-4">
        <div class="field"><label>Rewards (pisah koma)</label><input class="ns-input eud-rew" data-idx="${idx}" value="${escapeHtml((r.rewards || []).join(', '))}" /></div>
        <div class="field"><label>Rank / Sisa Masuk</label>
          <div style="display:flex;gap:4px;">
            <input type="number" class="ns-input eud-rank" data-idx="${idx}" value="${r.rank || 1}" style="width:55px;" title="Rank 1-5" />
            <input type="number" class="ns-input eud-time" data-idx="${idx}" value="${r.time == null ? 99 : r.time}" style="width:65px;" title="Sisa Masuk" />
          </div>
        </div>
      </div>
    </div>
  `).join('');

  // 5. Hunting House Zones
  const hz = cfg.huntingZones || {};
  let hzHtml = '';
  for (let z = 0; z <= 5; z++) {
    const raw = hz[`zone${z}`] || [];
    const flat = z === 0 ? raw.map(x => Array.isArray(x) ? x[0] : x) : raw;
    hzHtml += `
      <div class="field mb-4">
        <label>Zone ${z} ${z === 0 ? '(Special Boss)' : `(Map Spot #${z})`}</label>
        <input type="text" id="wHuntZone${z}" class="ns-input" value="${escapeHtml(flat.join(', '))}" />
      </div>
    `;
  }
  $('huntingZonesList').innerHTML = hzHtml;

  // 6. Enemy Reference List
  renderEnemyRefList();
}

function renderEnemyRefList() {
  const q = ($('enemySearchInput') && $('enemySearchInput').value || '').trim().toLowerCase();
  const filtered = worldState.enemies.filter(e =>
    e.hasSwf && (!q || e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q))
  );
  $('enemyTotalCount').textContent = String(filtered.length);
  $('enemyRefList').innerHTML = filtered.slice(0, 60).map(e => `
    <div class="world-row compact">
      <span><strong>${escapeHtml(e.id)}</strong> — ${escapeHtml(e.name)} <span class="item-meta">(Lv.${e.level}, ${e.skills} skill)</span></span>
      <button class="ns-mini-btn" data-quickboss="${escapeHtml(e.id)}" data-quickname="${escapeHtml(e.name)}">+ Eudemon</button>
    </div>
  `).join('');
}

/* ==================== RENDERERS: REWARDS & SHOPS ==================== */
function renderRewardsTab() {
  const cfg = worldState.config;
  if (!cfg) return;

  // 1. Scratch Card
  const sc = cfg.scratchCard || { remainTime: 99, bonusDiscount: true, pool: [] };
  $('wScratchRemain').value = sc.remainTime != null ? sc.remainTime : 99;
  $('wScratchDiscount').value = sc.bonusDiscount ? 'true' : 'false';

  const types = ['TOKEN', 'GOLD', 'XP', 'WEAPON', 'BACK', 'SKILL', 'CLOTH', 'PET', 'ITEM'];
  $('scratchPoolList').innerHTML = (sc.pool || []).map((p, idx) => `
    <div class="world-row compact">
      <select class="ns-select sc-type" data-idx="${idx}" style="width:95px;">
        ${types.map(t => `<option value="${t}" ${p.type === t ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
      <input class="ns-input sc-amt" data-idx="${idx}" value="${escapeHtml(String(p.amount))}" style="width:110px;" placeholder="Jumlah / ID" />
      <input type="number" class="ns-input sc-wt" data-idx="${idx}" value="${p.weight || 5}" style="width:55px;" title="Bobot peluang" />
      <button class="ns-mini-btn" style="color:#ff8080;" data-delscratch="${idx}">✕</button>
    </div>
  `).join('');

  // 2. Friendship Shop
  const fs = cfg.friendshipShop || { kunai: 9999, rewards: [] };
  $('wFriendKunai').value = fs.kunai != null ? fs.kunai : 9999;
  const fTypes = ['token', 'gold', 'weapon', 'back', 'cloth', 'skill', 'pet', 'item'];
  $('friendshipShopList').innerHTML = (fs.rewards || []).map((r, idx) => `
    <div class="world-row compact">
      <input class="ns-input fs-id" data-idx="${idx}" value="${escapeHtml(r.rewardId || '')}" style="width:95px;" placeholder="rewardId" />
      <select class="ns-select fs-type" data-idx="${idx}" style="width:85px;">
        ${fTypes.map(t => `<option value="${t}" ${r.type === t ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
      <input type="number" class="ns-input fs-amt" data-idx="${idx}" value="${r.amount || 1}" style="width:72px;" title="Jumlah" />
      <input type="number" class="ns-input fs-price" data-idx="${idx}" value="${r.price || 1}" style="width:52px;" title="Harga Kunai" />
      <button class="ns-mini-btn" style="color:#ff8080;" data-delfshop="${idx}">✕</button>
    </div>
  `).join('');

  // 3. Daily Login 31 Days
  const dl = cfg.dailyLogin || { desc1: '', desc2: '', desc3: '', days: [] };
  $('wDailyDesc1').value = dl.desc1 || '';
  $('wDailyDesc2').value = dl.desc2 || '';
  $('wDailyDesc3').value = dl.desc3 || '';
  let dHtml = '';
  for (let i = 0; i < 31; i++) {
    const val = (dl.days && dl.days[i]) || 'token_500';
    dHtml += `
      <div class="daily-day-card">
        <label>Hari ${i + 1}</label>
        <input type="text" id="wDailyDay${i}" class="ns-input" value="${escapeHtml(val)}" />
      </div>
    `;
  }
  $('dailyLoginGrid').innerHTML = dHtml;
}

/* ==================== EVENT WIRING ==================== */
window.addEventListener('DOMContentLoaded', () => {
  // 3-Slot Element toggle buttons & inputs
  document.querySelectorAll('.el-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.el;
      const inp = $(id);
      if (!inp) return;
      const cur = Number(inp.value) || 0;
      if (cur > 0) {
        inp.value = 0;
      } else {
        const activeCnt = EL_META.filter(e => (Number($(e.id).value) || 0) > 0).length;
        if (activeCnt >= 3) {
          toast('Maksimal 3 elemen aktif agar menu Jutsu in-game tidak error! Nonaktifkan 1 elemen dulu.', true);
          return;
        }
        inp.value = 80;
      }
      syncElementSlotsUI();
    });
  });

  for (const el of EL_META) {
    const inp = $(el.id);
    if (inp) inp.addEventListener('input', syncElementSlotsUI);
  }

  // World Save / Reload / Reset
  document.addEventListener('click', (ev) => {
    const b = ev.target && ev.target.closest && ev.target.closest('.xp-mult-btn');
    if (!b || !$('wXpMult')) return;
    $('wXpMult').value = b.dataset.xpmult;
    document.querySelectorAll('.xp-mult-btn').forEach(x => x.classList.toggle('el-on', x === b));
  });
  $('btnWorldSave').addEventListener('click', () => saveWorldConfig('Pengaturan World & Boss'));
  $('btnWorldReload').addEventListener('click', () => loadWorldData(false));
  $('btnWorldReset').addEventListener('click', async () => {
    if (!confirm('Reset seluruh pengaturan World, Boss, Daily Login, Scratch Card & Musik ke default keren?')) return;
    const res = await api('/api/admin/world/reset', { method: 'POST', body: '{}' });
    worldState.config = res.config;
    worldState.music = res.music;
    renderWorldTab();
    renderRewardsTab();
    toast('World config berhasil di-reset ke default keren!');
  });

  $('btnRewardsSave').addEventListener('click', () => saveWorldConfig('Daily Login, Scratch Card & Shop'));
  $('btnMaxShopPoints').addEventListener('click', async () => {
    $('pPrestige').value = 999999;
    $('pPvpCurrency').value = 999999;
    await saveCurrentChar('Prestige & PvP Point');
  });

  // Village Map Switch & Upload
  if ($('wCustomEventPanel')) {
    $('wCustomEventPanel').addEventListener('change', async () => {
      worldState.config.events = worldState.config.events || {};
      worldState.config.events.customEventPanel = $('wCustomEventPanel').value;
      await saveWorldConfig('Event Launcher (' + $('wCustomEventPanel').value + ')');
    });
  }

  const syncSidebar = async (nextLeft, nextRight) => {
    try {
      const res = await api('/api/admin/sidebar', {
        method: 'POST',
        body: JSON.stringify({ showLeft: nextLeft, showRight: nextRight }),
      });
      worldState.config.sidebar = { showLeft: res.showLeft, showRight: res.showRight };
      renderSidebarToggleBtns();
      toast(`✅ Panel Kiri: ${res.showLeft ? 'ON' : 'OFF'} • Panel Kanan: ${res.showRight ? 'ON' : 'OFF'} (Launch ulang Flash untuk melihat efeknya)`);
    } catch (e) {
      toast('Gagal mengatur panel sidebar: ' + e.message, true);
    }
  };
  if ($('btnToggleLeftSidebar')) {
    $('btnToggleLeftSidebar').addEventListener('click', () => {
      const sb = (worldState.config && worldState.config.sidebar) || { showLeft: true, showRight: true };
      syncSidebar(!(sb.showLeft !== false), sb.showRight !== false);
    });
  }
  if ($('btnToggleRightSidebar')) {
    $('btnToggleRightSidebar').addEventListener('click', () => {
      const sb = (worldState.config && worldState.config.sidebar) || { showLeft: true, showRight: true };
      syncSidebar(sb.showLeft !== false, !(sb.showRight !== false));
    });
  }

  $('villageMapsList').addEventListener('click', async e => {
    const btn = e.target.closest('[data-setmap]');
    if (!btn) return;
    worldState.config.villageMap = btn.dataset.setmap;
    await saveWorldConfig('Tampilan Desa (' + btn.dataset.setmap + ')');
  });

  $('mapUploadInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const b64 = String(reader.result).split(',')[1] || '';
        const res = await api('/api/admin/maps/upload', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, data: b64 }),
        });
        worldState.maps = res.maps;
        renderWorldTab();
        toast(`Map "${res.file}" berhasil diupload!`);
      } catch (err) {
        toast('Upload map gagal: ' + err.message, true);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });

  // Music Play / Upload / Delete / Apply
  const playMusicUrl = (url, title) => {
    const audio = $('musicAudioPlayer');
    $('musicNowPlaying').textContent = 'Preview: ' + title;
    audio.src = url + '?t=' + Date.now();
    audio.play().catch(() => {});
  };

  $('musicTracksList').addEventListener('click', e => {
    const btn = e.target.closest('[data-playmusic]');
    if (btn) playMusicUrl(btn.dataset.playmusic, btn.dataset.playtitle);
  });

  $('musicTracksList').addEventListener('change', e => {
    const sel = e.target.closest('.music-slot-sel');
    if (!sel) return;
    worldState.config.music = worldState.config.music || {};
    worldState.config.music[sel.dataset.sym] = sel.value;
    renderWorldTab();
  });

  $('musicCustomList').addEventListener('click', async e => {
    const playBtn = e.target.closest('[data-playmusic]');
    if (playBtn) return playMusicUrl(playBtn.dataset.playmusic, playBtn.dataset.playtitle);
    const delBtn = e.target.closest('[data-delmusic]');
    if (!delBtn) return;
    if (!confirm('Hapus file MP3 ' + delBtn.dataset.delmusic + '?')) return;
    const res = await api('/api/admin/music/' + encodeURIComponent(delBtn.dataset.delmusic), { method: 'DELETE' });
    worldState.music = res.music;
    renderWorldTab();
    toast('File musik dihapus.');
  });

  $('musicUploadInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    toast('Mengupload ' + file.name + '...');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const b64 = String(reader.result).split(',')[1] || '';
        const res = await api('/api/admin/music/upload', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, data: b64 }),
        });
        worldState.music = res.music;
        renderWorldTab();
        toast(`Musik "${res.item.name}" berhasil diupload! Pilih di slot lalu klik "Terapkan ke Game".`);
      } catch (err) {
        toast('Upload MP3 gagal: ' + err.message, true);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });

  $('btnApplyMusic').addEventListener('click', async () => {
    try {
      toast('Mempatch library.swf dengan musik pilihan...');
      const res = await api('/api/admin/music/apply', {
        method: 'POST',
        body: JSON.stringify({ music: worldState.config.music }),
      });
      worldState.config = res.config;
      worldState.music = res.music;
      renderWorldTab();
      toast('Musik berhasil diterapkan ke library.swf! Restart Game untuk mendengarnya.');
    } catch (err) {
      toast('Gagal menerapkan musik: ' + err.message, true);
    }
  });

  // Eudemon Garden edits
  $('eudemonRoomsList').addEventListener('input', e => {
    const idx = Number(e.target.dataset.idx);
    const r = worldState.config.eudemonRooms[idx];
    if (!r) return;
    if (e.target.classList.contains('eud-boss')) r.boss = e.target.value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 2);
    if (e.target.classList.contains('eud-xp')) r.xp = Number(e.target.value) || 0;
    if (e.target.classList.contains('eud-gold')) r.gold = Number(e.target.value) || 0;
    if (e.target.classList.contains('eud-rew')) r.rewards = e.target.value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6);
    if (e.target.classList.contains('eud-rank')) r.rank = Math.max(1, Math.min(5, Number(e.target.value) || 1));
    if (e.target.classList.contains('eud-time')) r.time = Math.max(1, Number(e.target.value) || 99);
  });

  $('eudemonRoomsList').addEventListener('click', e => {
    const del = e.target.closest('[data-deleudemon]');
    if (!del) return;
    worldState.config.eudemonRooms.splice(Number(del.dataset.deleudemon), 1);
    renderWorldTab();
  });

  $('btnAddEudemonRoom').addEventListener('click', () => {
    worldState.config.eudemonRooms.push({
      name: 'Custom Boss Room',
      boss: ['enemy501'],
      rank: 5,
      time: 99,
      xp: 80000,
      gold: 100000,
      rewards: ['wpn_1596', 'back_688'],
    });
    renderWorldTab();
    toast('Room boss baru ditambahkan! Klik "Simpan Pengaturan World".');
  });

  $('enemySearchInput').addEventListener('input', renderEnemyRefList);
  $('enemyRefList').addEventListener('click', e => {
    const btn = e.target.closest('[data-quickboss]');
    if (!btn) return;
    worldState.config.eudemonRooms.unshift({
      name: btn.dataset.quickname,
      boss: [btn.dataset.quickboss],
      rank: 5,
      time: 99,
      xp: 75000,
      gold: 100000,
      rewards: ['wpn_1596', 'back_688', 'skill_966'],
    });
    renderWorldTab();
    toast(`Boss ${btn.dataset.quickname} (${btn.dataset.quickboss}) ditambahkan ke Eudemon Garden!`);
  });

  // Scratch Card edits
  $('scratchPoolList').addEventListener('input', e => {
    const idx = Number(e.target.dataset.idx);
    const p = worldState.config.scratchCard.pool[idx];
    if (!p) return;
    if (e.target.classList.contains('sc-type')) p.type = e.target.value;
    if (e.target.classList.contains('sc-amt')) {
      p.amount = ['GOLD', 'TOKEN', 'XP'].includes(p.type) ? (Number(e.target.value) || 0) : e.target.value.trim();
    }
    if (e.target.classList.contains('sc-wt')) p.weight = Math.max(1, Number(e.target.value) || 1);
  });
  $('scratchPoolList').addEventListener('change', e => {
    const idx = Number(e.target.dataset.idx);
    const p = worldState.config.scratchCard.pool[idx];
    if (p && e.target.classList.contains('sc-type')) p.type = e.target.value;
  });
  $('scratchPoolList').addEventListener('click', e => {
    const del = e.target.closest('[data-delscratch]');
    if (!del) return;
    worldState.config.scratchCard.pool.splice(Number(del.dataset.delscratch), 1);
    renderRewardsTab();
  });
  $('btnAddScratchPrize').addEventListener('click', () => {
    worldState.config.scratchCard.pool.push({ type: 'TOKEN', amount: 1000, weight: 10, label: '1,000 Tokens' });
    renderRewardsTab();
  });

  // Friendship Shop edits
  $('friendshipShopList').addEventListener('input', e => {
    const idx = Number(e.target.dataset.idx);
    const r = worldState.config.friendshipShop.rewards[idx];
    if (!r) return;
    if (e.target.classList.contains('fs-id')) r.rewardId = e.target.value.trim();
    if (e.target.classList.contains('fs-type')) r.type = e.target.value;
    if (e.target.classList.contains('fs-amt')) r.amount = Math.max(1, Number(e.target.value) || 1);
    if (e.target.classList.contains('fs-price')) r.price = Math.max(1, Number(e.target.value) || 1);
  });
  $('friendshipShopList').addEventListener('change', e => {
    const idx = Number(e.target.dataset.idx);
    const r = worldState.config.friendshipShop.rewards[idx];
    if (r && e.target.classList.contains('fs-type')) r.type = e.target.value;
  });
  $('friendshipShopList').addEventListener('click', e => {
    const del = e.target.closest('[data-delfshop]');
    if (!del) return;
    worldState.config.friendshipShop.rewards.splice(Number(del.dataset.delfshop), 1);
    renderRewardsTab();
  });
  $('btnAddFriendReward').addEventListener('click', () => {
    worldState.config.friendshipShop.rewards.push({
      rewardId: 'wpn1596', type: 'weapon', amount: 1, price: 3, priority: 3, active: 1,
    });
    renderRewardsTab();
  });

  // Hook into Database JSON tab for world-config.json
  const origDbTarget = $('dbTarget');
  if (origDbTarget) {
    origDbTarget.addEventListener('change', () => {
      if (origDbTarget.value === 'world' && worldState.config) {
        $('dbEditor').value = JSON.stringify(worldState.config, null, 2);
      }
    });
  }
  const dbSaveBtn = $('btnDbSave');
  if (dbSaveBtn) {
    dbSaveBtn.addEventListener('click', async (ev) => {
      if ($('dbTarget').value !== 'world') return;
      ev.stopImmediatePropagation();
      try {
        const parsed = JSON.parse($('dbEditor').value);
        const res = await api('/api/admin/world', { method: 'POST', body: JSON.stringify(parsed) });
        worldState.config = res.config;
        renderWorldTab();
        renderRewardsTab();
        toast('world-config.json berhasil disimpan!');
      } catch (e) {
        toast('Error JSON: ' + e.message, true);
      }
    }, true);
  }

  // Initial load of World data
  loadWorldData(true);

  // ---- SUB-TABS (World & Rewards sub-menus) ----
  document.querySelectorAll('.subtab-bar').forEach(bar => {
    bar.addEventListener('click', e => {
      const btn = e.target.closest('[data-subpanel]');
      if (!btn) return;
      const targetId = btn.dataset.subpanel;
      bar.querySelectorAll('.ns-subtab').forEach(b => b.classList.toggle('active', b === btn));
      const parentPanel = bar.closest('.ns-panel');
      if (parentPanel) {
        parentPanel.querySelectorAll('.subpanel').forEach(sp => sp.classList.toggle('active', sp.id === targetId));
      }
    });
  });

  // ---- TOOLTIP & FONT STUDIO ----
  function syncTooltipPreview() {
    const sz = Math.max(9, Math.min(20, Number($('ttFontSize') && $('ttFontSize').value) || 12));
    const fam = ($('ttFontFamily') && $('ttFontFamily').value) || 'Verdana';
    if ($('ttSizeLabel')) $('ttSizeLabel').textContent = String(sz);
    if ($('ttFontSizeRange')) $('ttFontSizeRange').value = String(Math.min(18, sz));
    const pv = $('ttLivePreview');
    if (pv) {
      pv.style.fontSize = sz + 'pt';
      pv.style.fontFamily = `'${fam}', sans-serif`;
    }
  }
  if ($('ttFontSizeRange')) {
    $('ttFontSizeRange').addEventListener('input', () => {
      if ($('ttFontSize')) $('ttFontSize').value = $('ttFontSizeRange').value;
      syncTooltipPreview();
    });
  }
  if ($('ttFontSize')) $('ttFontSize').addEventListener('input', syncTooltipPreview);
  if ($('ttFontFamily')) $('ttFontFamily').addEventListener('change', syncTooltipPreview);
  document.querySelectorAll('.tt-size-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      if ($('ttFontSize')) $('ttFontSize').value = btn.dataset.ttsize;
      syncTooltipPreview();
    });
  });
  if ($('btnApplyTooltipStyle')) {
    $('btnApplyTooltipStyle').addEventListener('click', async () => {
      const fontSize = Math.max(9, Math.min(20, Number($('ttFontSize').value) || 12));
      const fontFamily = $('ttFontFamily').value || 'Verdana';
      try {
        const res = await api('/api/admin/tooltip-style', {
          method: 'POST',
          body: JSON.stringify({ fontSize, fontFamily }),
        });
        worldState.config = res.config;
        toast(`✨ Font Tooltip diterapkan: ${fontFamily} ${fontSize}pt! Klik Restart All di Launcher.`);
      } catch (e) {
        toast('Gagal patch font tooltip: ' + e.message, true);
      }
    });
  }
  // Sync loaded tooltipStyle from worldState.config once loaded
  const origRenderWorld = typeof renderWorldTab === 'function' ? renderWorldTab : null;
  if (origRenderWorld) {
    setTimeout(() => {
      const ts = worldState.config && worldState.config.tooltipStyle;
      if (ts) {
        if ($('ttFontSize')) $('ttFontSize').value = String(ts.fontSize || 12);
        if ($('ttFontFamily')) $('ttFontFamily').value = ts.fontFamily || 'Verdana';
      }
      syncTooltipPreview();
    }, 600);
  }

  // ---- FLOATING SAVE BUTTON (Context-Aware) ----
  const floatBtn = $('btnFloatingSave');
  const floatTxt = $('floatingSaveText');
  function updateFloatingSaveLabel() {
    if (!floatTxt) return;
    const activeTab = document.querySelector('#mainTabs .ns-tab.active');
    const tab = activeTab ? activeTab.dataset.tab : 'profile';
    const map = {
      profile: 'SAVE KARAKTER',
      gear: 'SAVE KARAKTER',
      jutsu: 'SAVE JUTSU & CHAR',
      talent: 'SAVE KARAKTER',
      senjutsu: 'SAVE KARAKTER',
      pets: 'SAVE KARAKTER',
      friends: 'SAVE TEMAN',
      world: 'SAVE WORLD',
      rewards: 'SAVE REWARDS',
      database: 'SAVE JSON',
    };
    floatTxt.textContent = map[tab] || 'SAVE';
  }
  const mainTabs = $('mainTabs');
  if (mainTabs) mainTabs.addEventListener('click', () => setTimeout(updateFloatingSaveLabel, 20));
  updateFloatingSaveLabel();

  if (floatBtn) {
    floatBtn.addEventListener('click', () => {
      const activeTab = document.querySelector('#mainTabs .ns-tab.active');
      const tab = activeTab ? activeTab.dataset.tab : 'profile';
      if (tab === 'world' && $('btnWorldSave')) return $('btnWorldSave').click();
      if (tab === 'rewards' && $('btnRewardsSave')) return $('btnRewardsSave').click();
      if (tab === 'friends' && $('btnSaveFriend')) return $('btnSaveFriend').click();
      if (tab === 'database' && $('btnDbSave')) return $('btnDbSave').click();
      if ($('btnSaveAll')) return $('btnSaveAll').click();
    });
  }
});
