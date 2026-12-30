'use strict';
/**
 * Clan Manager Frontend (Web Admin Panel)
 * Mengelola Leaderboard Klan, Edit Detail & Building Level, Waiting List Request,
 * serta Penambahan / Pengurangan / Promosi Member secara live.
 */
(function () {
  const $ = (id) => document.getElementById(id);

  const cmState = {
    clans: [],
    requests: {},
    season: null,
    candidates: [],
    selectedId: null,
    isCreating: false,
  };

  function cmToast(msg, isErr) {
    if (typeof window.toast === 'function') {
      window.toast(msg, isErr);
      return;
    }
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'ns-toast show' + (isErr ? ' error' : '');
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.className = 'ns-toast'; }, 3200);
  }

  async function cmApi(url, opts = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...opts,
    });
    const data = await res.json();
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || 'Request gagal (' + res.status + ')');
    }
    return data;
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString('id-ID');
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyDashboard(data) {
    cmState.clans = Array.isArray(data.clans) ? data.clans : [];
    cmState.requests = data.requests || {};
    cmState.season = data.season || null;
    cmState.candidates = Array.isArray(data.candidates) ? data.candidates : [];

    if (!cmState.isCreating) {
      const stillExists = cmState.clans.some(c => Number(c.id) === Number(cmState.selectedId));
      if (!stillExists) {
        cmState.selectedId = cmState.clans.length ? Number(cmState.clans[0].id) : null;
      }
    }
    renderAll();
  }

  async function loadDashboard() {
    try {
      const data = await cmApi('/api/admin/clans');
      applyDashboard(data);
    } catch (e) {
      cmToast('Gagal memuat Clan Manager: ' + e.message, true);
    }
  }

  function renderHeaderStats() {
    const s = cmState.season;
    if ($('cmSeasonPill')) {
      $('cmSeasonPill').textContent = s
        ? `⚔ ${s.seasonLabel || 'Season 01'} • Sisa ${s.daysLeft} Hari • ${s.wibNow || 'WIB'}`
        : '⚔ Season 01';
    }
    const totalMembers = cmState.clans.reduce((acc, c) => acc + (c.members ? c.members.length : 0), 0);
    const totalReqs = Object.values(cmState.requests).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
    if ($('cmStatsPill')) {
      $('cmStatsPill').textContent = `⛩️ ${cmState.clans.length} Klan • ${totalMembers} Member • ${totalReqs} Pending Request`;
    }
  }

  function renderLeaderboard() {
    const box = $('cmLeaderboardList');
    if (!box) return;
    const q = ($('cmSearchClan')?.value || '').trim().toLowerCase();
    const list = cmState.clans.filter(c => {
      if (!q) return true;
      return String(c.id).includes(q)
        || String(c.name || '').toLowerCase().includes(q)
        || String(c.tag || '').toLowerCase().includes(q)
        || String(c.master_name || '').toLowerCase().includes(q);
    });

    if (!list.length) {
      box.innerHTML = '<div style="padding:16px;text-align:center;opacity:0.7;">Tidak ada klan yang cocok.</div>';
      return;
    }

    box.innerHTML = list.map(c => {
      const active = !cmState.isCreating && Number(c.id) === Number(cmState.selectedId);
      const rankBadge = c.rank === 1 ? '👑 #1' : c.rank === 2 ? '🥈 #2' : c.rank === 3 ? '🥉 #3' : '#' + c.rank;
      const reqCount = Array.isArray(cmState.requests[String(c.id)]) ? cmState.requests[String(c.id)].length : 0;
      const reqBadge = reqCount > 0
        ? `<span style="background:#b91c1c;color:#fff;padding:1px 6px;border-radius:10px;font-size:11px;font-weight:700;">📩 ${reqCount}</span>`
        : '';
      return `
        <div class="cm-clan-row" data-clan-id="${c.id}" style="
          cursor:pointer;padding:9px 11px;border-radius:8px;
          border:1px solid ${active ? '#f5c242' : 'rgba(200,146,46,0.28)'};
          background:${active ? 'rgba(245,194,66,0.16)' : 'rgba(0,0,0,0.22)'};
          display:flex;justify-content:space-between;align-items:center;gap:8px;
        ">
          <div>
            <div style="font-weight:700;font-size:13px;display:flex;align-items:center;gap:6px;">
              <span style="color:#f5c242;">${rankBadge}</span>
              <span>${escHtml(c.name)}</span>
              <span style="opacity:0.7;font-size:11px;">[#${c.id}]</span>
              ${reqBadge}
            </div>
            <div style="font-size:11px;opacity:0.8;margin-top:2px;">
              Master: <strong>${escHtml(c.master_name || '-')}</strong> • Member: ${c.members ? c.members.length : 0}/${c.member_slots || 30}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:700;color:#4ade80;font-size:12px;">${fmtNum(c.reputation)}</div>
            <div style="font-size:10px;opacity:0.7;">Reputation</div>
          </div>
        </div>
      `;
    }).join('');

    box.querySelectorAll('.cm-clan-row').forEach(el => {
      el.addEventListener('click', () => {
        cmState.isCreating = false;
        cmState.selectedId = Number(el.dataset.clanId);
        renderAll();
      });
    });
  }

  function getSelectedClan() {
    if (cmState.isCreating) return null;
    return cmState.clans.find(c => Number(c.id) === Number(cmState.selectedId)) || null;
  }

  function renderEditor() {
    const cl = getSelectedClan();
    if (cmState.isCreating || !cl) {
      $('cmEditorTitle').textContent = '➕ Buat Klan Baru';
      $('cmId').value = '';
      $('cmName').value = '';
      $('cmTag').value = '';
      $('cmMasterName').value = 'Aizakme';
      $('cmRep').value = '50000';
      $('cmGold').value = '10000000';
      $('cmToken').value = '10000';
      $('cmSlots').value = '30';
      $('cmAnnouncement').value = 'Selamat datang di klan baru!';
      $('cmBldRamen').value = '3';
      $('cmBldHotSpring').value = '3';
      $('cmBldTemple').value = '3';
      $('cmBldTraining').value = '3';
      $('cmBtnDelete').style.display = 'none';
      return;
    }

    $('cmEditorTitle').textContent = `⚙️ Edit Klan: ${cl.name} (ID #${cl.id} • Rank #${cl.rank})`;
    $('cmId').value = cl.id;
    $('cmName').value = cl.name || '';
    $('cmTag').value = cl.tag || '';
    $('cmMasterName').value = cl.master_name || '';
    $('cmRep').value = Number(cl.reputation) || 0;
    $('cmGold').value = Number(cl.gold) || 0;
    $('cmToken').value = Number(cl.token) || 0;
    $('cmSlots').value = Number(cl.member_slots) || 30;
    $('cmAnnouncement').value = cl.announcement || '';

    const bldMap = { 1: 0, 2: 0, 3: 0, 4: 0 };
    (cl.buildings || []).forEach(b => { bldMap[Number(b.id)] = Number(b.level) || 0; });
    $('cmBldRamen').value = String(bldMap[1]);
    $('cmBldHotSpring').value = String(bldMap[2]);
    $('cmBldTemple').value = String(bldMap[3]);
    $('cmBldTraining').value = String(bldMap[4]);
    $('cmBtnDelete').style.display = '';
  }

  function renderRequests() {
    const cl = getSelectedClan();
    const box = $('cmRequestList');
    if (!box) return;
    const list = cl && Array.isArray(cmState.requests[String(cl.id)]) ? cmState.requests[String(cl.id)] : [];
    $('cmReqCount').textContent = String(list.length);

    if (!cl) {
      box.innerHTML = '<div style="font-size:12px;opacity:0.7;">Simpan klan terlebih dahulu.</div>';
      return;
    }
    if (!list.length) {
      box.innerHTML = '<div style="font-size:12px;opacity:0.7;">Belum ada permintaan masuk (waiting list kosong).</div>';
      return;
    }

    box.innerHTML = list.map(r => `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border-radius:6px;background:rgba(0,0,0,0.22);border:1px solid rgba(200,146,46,0.25);">
        <div>
          <div style="font-weight:700;font-size:12px;">${escHtml(r.name)} <span style="opacity:0.7;">(ID #${r.id} • Lv.${r.level || 1})</span></div>
          <div style="font-size:11px;opacity:0.75;">Waktu: ${escHtml(r.requested_at || '-')}</div>
        </div>
        <div class="btn-group">
          <button class="ns-mini-btn cm-req-accept" data-char-id="${r.id}" style="background:#166534;color:#fff;">✅ Terima</button>
          <button class="ns-mini-btn cm-req-reject" data-char-id="${r.id}" style="background:#991b1b;color:#fff;">❌ Tolak</button>
        </div>
      </div>
    `).join('');

    box.querySelectorAll('.cm-req-accept').forEach(btn => {
      btn.addEventListener('click', () => handleRequest(cl.id, Number(btn.dataset.charId), 'accept'));
    });
    box.querySelectorAll('.cm-req-reject').forEach(btn => {
      btn.addEventListener('click', () => handleRequest(cl.id, Number(btn.dataset.charId), 'reject'));
    });
  }

  function renderCandidatesSelect() {
    const sel = $('cmCandSelect');
    if (!sel) return;
    const cl = getSelectedClan();
    const memberSet = new Set((cl && cl.members ? cl.members : []).map(m => Number(m.character_id)));
    const q = ($('cmCandSearch')?.value || '').trim().toLowerCase();

    const filtered = cmState.candidates.filter(c => {
      if (memberSet.has(Number(c.id))) return false;
      if (!q) return true;
      return String(c.id).includes(q)
        || String(c.name || '').toLowerCase().includes(q)
        || String(c.clan_name || '').toLowerCase().includes(q);
    });

    sel.innerHTML = filtered.length
      ? filtered.map(c => {
          const tag = c.source === 'player' ? '⭐ PLAYER' : '🤝 FRIEND';
          const curClan = c.clan_name ? ` [Klan: ${c.clan_name}]` : ' [Tanpa Klan]';
          return `<option value="${c.id}">${tag} • ${escHtml(c.name)} (ID #${c.id}, Lv.${c.level})${escHtml(curClan)}</option>`;
        }).join('')
      : '<option value="">-- Tidak ada kandidat tersedia --</option>';
  }

  function renderMembers() {
    const cl = getSelectedClan();
    const box = $('cmMemberList');
    if (!box) return;
    const members = cl && Array.isArray(cl.members) ? cl.members : [];
    $('cmMemberCount').textContent = `${members.length} / ${cl ? (cl.member_slots || 30) : 30}`;

    if (!cl) {
      box.innerHTML = '<div style="font-size:12px;opacity:0.7;">Pilih klan untuk melihat daftar member.</div>';
      return;
    }
    if (!members.length) {
      box.innerHTML = '<div style="font-size:12px;opacity:0.7;">Belum ada member di klan ini.</div>';
      return;
    }

    const sorted = members.slice().sort((a, b) => (Number(b.role) || 0) - (Number(a.role) || 0) || (Number(b.reputation) || 0) - (Number(a.reputation) || 0));
    box.innerHTML = sorted.map(m => {
      const isMaster = Number(m.role) === 1 || Number(m.character_id) === Number(cl.master_id);
      const isPlayer = cmState.candidates.some(c => c.source === 'player' && Number(c.id) === Number(m.character_id));
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border-radius:6px;background:rgba(0,0,0,0.2);border:1px solid ${isMaster ? '#f5c242' : 'rgba(255,255,255,0.08)'};">
          <div>
            <div style="font-weight:700;font-size:12px;">
              ${isMaster ? '👑' : (isPlayer ? '⭐' : '🥷')} ${escHtml(m.character_name)}
              <span style="opacity:0.7;font-weight:400;">(ID #${m.character_id} • Lv.${m.character_level || m.level || 1})</span>
            </div>
            <div style="font-size:11px;opacity:0.75;">
              ${isMaster ? 'Clan Master' : 'Member'} • Rep: ${fmtNum(m.reputation)}
            </div>
          </div>
          <div class="btn-group">
            ${!isMaster ? `<button class="ns-mini-btn cm-mem-master" data-char-id="${m.character_id}" title="Jadikan Clan Master">👑 Master</button>` : ''}
            <button class="ns-mini-btn cm-mem-kick" data-char-id="${m.character_id}" style="background:#7f1d1d;color:#fff;" title="Keluarkan dari Klan">🚪 Kick</button>
          </div>
        </div>
      `;
    }).join('');

    box.querySelectorAll('.cm-mem-master').forEach(btn => {
      btn.addEventListener('click', () => setMemberRole(cl.id, Number(btn.dataset.charId), 1));
    });
    box.querySelectorAll('.cm-mem-kick').forEach(btn => {
      btn.addEventListener('click', () => removeMember(cl.id, Number(btn.dataset.charId)));
    });
  }

  function renderAll() {
    renderHeaderStats();
    renderLeaderboard();
    renderEditor();
    renderRequests();
    renderCandidatesSelect();
    renderMembers();
  }

  async function saveCurrentClan() {
    const payload = {
      id: $('cmId').value ? Number($('cmId').value) : 0,
      name: $('cmName').value.trim(),
      tag: $('cmTag').value.trim(),
      master_name: $('cmMasterName').value.trim(),
      reputation: Number($('cmRep').value) || 0,
      gold: Number($('cmGold').value) || 0,
      token: Number($('cmToken').value) || 0,
      member_slots: Number($('cmSlots').value) || 30,
      announcement: $('cmAnnouncement').value,
      ramen: Number($('cmBldRamen').value) || 0,
      hotspring: Number($('cmBldHotSpring').value) || 0,
      temple: Number($('cmBldTemple').value) || 0,
      training: Number($('cmBldTraining').value) || 0,
    };
    if (!payload.name) {
      cmToast('Nama klan wajib diisi!', true);
      return;
    }
    try {
      const res = await cmApi('/api/admin/clans/save', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      cmState.isCreating = false;
      cmState.selectedId = Number(res.clan.id);
      applyDashboard(res.dashboard);
      cmToast(`✅ Klan "${res.clan.name}" (#${res.clan.id}) berhasil disimpan & disinkronkan!`);
    } catch (e) {
      cmToast('Gagal menyimpan klan: ' + e.message, true);
    }
  }

  async function deleteCurrentClan() {
    const cl = getSelectedClan();
    if (!cl) return;
    if (!confirm(`Hapus klan "${cl.name}" (ID #${cl.id}) secara permanen? Semua member akan dikeluarkan.`)) return;
    try {
      const res = await cmApi('/api/admin/clans/' + encodeURIComponent(cl.id), { method: 'DELETE' });
      cmState.selectedId = null;
      applyDashboard(res.dashboard);
      cmToast(`🗑️ Klan "${cl.name}" berhasil dihapus.`);
    } catch (e) {
      cmToast('Gagal menghapus klan: ' + e.message, true);
    }
  }

  async function addSelectedMember() {
    const cl = getSelectedClan();
    if (!cl) {
      cmToast('Pilih atau simpan klan dulu sebelum menambah member.', true);
      return;
    }
    const charId = Number($('cmCandSelect').value);
    if (!charId) {
      cmToast('Pilih karakter/friend terlebih dahulu!', true);
      return;
    }
    try {
      const res = await cmApi('/api/admin/clans/member/add', {
        method: 'POST',
        body: JSON.stringify({ clan_id: cl.id, character_id: charId, role: 0 }),
      });
      applyDashboard(res.dashboard);
      cmToast(`✅ Member #${charId} berhasil ditambahkan ke "${cl.name}"!`);
    } catch (e) {
      cmToast('Gagal menambah member: ' + e.message, true);
    }
  }

  async function removeMember(clanId, charId) {
    if (!confirm(`Keluarkan member #${charId} dari klan ini?`)) return;
    try {
      const res = await cmApi('/api/admin/clans/member/remove', {
        method: 'POST',
        body: JSON.stringify({ clan_id: clanId, character_id: charId }),
      });
      applyDashboard(res.dashboard);
      cmToast(`🚪 Member #${charId} dikeluarkan dari klan.`);
    } catch (e) {
      cmToast('Gagal mengeluarkan member: ' + e.message, true);
    }
  }

  async function setMemberRole(clanId, charId, role) {
    try {
      const res = await cmApi('/api/admin/clans/member/role', {
        method: 'POST',
        body: JSON.stringify({ clan_id: clanId, character_id: charId, role }),
      });
      applyDashboard(res.dashboard);
      cmToast(`👑 Clan Master berhasil diperbarui!`);
    } catch (e) {
      cmToast('Gagal mengubah role: ' + e.message, true);
    }
  }

  async function handleRequest(clanId, charId, action) {
    try {
      const res = await cmApi('/api/admin/clans/request/handle', {
        method: 'POST',
        body: JSON.stringify({ clan_id: clanId, character_id: charId, action }),
      });
      applyDashboard(res.dashboard);
      const label = action === 'accept' ? '✅ Permintaan diterima & langsung bergabung!' : '❌ Permintaan ditolak.';
      cmToast(label);
    } catch (e) {
      cmToast('Gagal memproses request: ' + e.message, true);
    }
  }

  async function boostRep() {
    try {
      const res = await cmApi('/api/admin/clans/boost-rep', { method: 'POST', body: '{}' });
      applyDashboard(res.dashboard);
      cmToast('🎲 Reputasi harian semua klan berhasil ditambah!');
    } catch (e) {
      cmToast('Gagal boost reputasi: ' + e.message, true);
    }
  }

  function init() {
    $('cmBtnRefresh')?.addEventListener('click', loadDashboard);
    $('cmBtnNew')?.addEventListener('click', () => {
      cmState.isCreating = true;
      renderAll();
    });
    $('cmBtnSave')?.addEventListener('click', saveCurrentClan);
    $('cmBtnDelete')?.addEventListener('click', deleteCurrentClan);
    $('cmBtnAddMember')?.addEventListener('click', addSelectedMember);
    $('cmBtnBoostRep')?.addEventListener('click', boostRep);
    $('cmBtnRejectAll')?.addEventListener('click', () => {
      const cl = getSelectedClan();
      if (cl) handleRequest(cl.id, 0, 'reject_all');
    });
    $('cmSearchClan')?.addEventListener('input', renderLeaderboard);
    $('cmCandSearch')?.addEventListener('input', renderCandidatesSelect);

    // Muat data otomatis ketika tab Clan Manager dibuka
    $('mainTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.ns-tab');
      if (btn && btn.dataset.tab === 'clans') {
        loadDashboard();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
