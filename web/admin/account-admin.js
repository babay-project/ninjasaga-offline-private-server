'use strict';
/**
 * Login Gate (Username + 6-Digit Code) & Account Manager (20+ Akun)
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const TOKEN_KEY = 'ns_shinobi_auth_token';

  const accState = {
    session: null,
    accounts: [],
    allCharacters: [],
    selectedId: 1,
    isCreating: false,
  };

  function accToast(msg, isErr) {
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

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function accApi(url, opts = {}) {
    const token = localStorage.getItem(TOKEN_KEY) || '';
    const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (token) headers['x-auth-token'] = token;
    const res = await fetch(url, { ...opts, headers });
    const data = await res.json();
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || 'Request gagal (' + res.status + ')');
    }
    return data;
  }

  // ---- AUTH GATE ----
  function showGate(msg) {
    const gate = $('nsAuthGate');
    if (gate) gate.style.display = 'flex';
    const err = $('gateError');
    if (err) {
      if (msg) {
        err.textContent = msg;
        err.style.display = 'block';
      } else {
        err.style.display = 'none';
      }
    }
  }

  function hideGate() {
    const gate = $('nsAuthGate');
    if (gate) gate.style.display = 'none';
  }

  async function checkExistingSession() {
    const tok = localStorage.getItem(TOKEN_KEY);
    if (!tok) {
      showGate('');
      return;
    }
    try {
      const res = await accApi('/api/auth/me');
      accState.session = res.session;
      updateSessionBadge();
      hideGate();
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      showGate('');
    }
  }

  async function doLogin() {
    const username = ($('gateUsername')?.value || '').trim();
    if (!username) {
      showGate('Masukkan Username akun Anda!');
      return;
    }
    try {
      const res = await accApi('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username }),
      });
      localStorage.setItem(TOKEN_KEY, res.token);
      accState.session = res.session;
      updateSessionBadge();
      hideGate();
      accToast(`🔓 Selamat datang, ${res.account.display_name || res.account.username}!`);
    } catch (e) {
      showGate(e.message);
    }
  }

  async function doLogout() {
    try {
      await accApi('/api/auth/logout', { method: 'POST', body: '{}' });
    } catch { /* ignore */ }
    localStorage.removeItem(TOKEN_KEY);
    accState.session = null;
    if ($('gateCode')) $('gateCode').value = '';
    showGate('Anda telah logout. Silakan login kembali.');
  }

  function updateSessionBadge() {
    const pill = $('accCurrentUserPill');
    if (!pill) return;
    if (accState.session) {
      pill.textContent = `👤 Login: ${accState.session.username} (${accState.session.role.toUpperCase()})`;
    } else {
      pill.textContent = '👤 Belum Login';
    }
  }

  // ---- ACCOUNT MANAGER DASHBOARD ----
  function applyDashboard(data) {
    accState.accounts = Array.isArray(data.accounts) ? data.accounts : [];
    accState.allCharacters = Array.isArray(data.all_characters) ? data.all_characters : [];
    if (!accState.isCreating) {
      const ok = accState.accounts.some(a => Number(a.id) === Number(accState.selectedId));
      if (!ok && accState.accounts.length) accState.selectedId = Number(accState.accounts[0].id);
    }
    renderAll();
  }

  async function loadAccounts() {
    try {
      const data = await accApi('/api/admin/accounts');
      applyDashboard(data);
    } catch (e) {
      accToast('Gagal memuat daftar akun: ' + e.message, true);
    }
  }

  function getSelectedAccount() {
    if (accState.isCreating) return null;
    return accState.accounts.find(a => Number(a.id) === Number(accState.selectedId)) || null;
  }

  function renderAccountList() {
    const box = $('accList');
    if (!box) return;
    if ($('accStatsPill')) {
      $('accStatsPill').textContent = `🔐 ${accState.accounts.length} Akun • ${accState.allCharacters.length} Total Karakter`;
    }
    const q = ($('accSearch')?.value || '').trim().toLowerCase();
    const list = accState.accounts.filter(a => {
      if (!q) return true;
      const charMatch = (a.characters || []).some(c => String(c.name || '').toLowerCase().includes(q));
      return String(a.id).includes(q)
        || String(a.username || '').toLowerCase().includes(q)
        || String(a.display_name || '').toLowerCase().includes(q)
        || String(a.code || '').includes(q)
        || charMatch;
    });

    box.innerHTML = list.map(a => {
      const active = !accState.isCreating && Number(a.id) === Number(accState.selectedId);
      const roleBadge = a.role === 'admin'
        ? '<span style="background:#b45309;color:#fff;padding:1px 6px;border-radius:8px;font-size:10px;font-weight:700;">ADMIN</span>'
        : '<span style="background:#1e3a8a;color:#bfdbfe;padding:1px 6px;border-radius:8px;font-size:10px;font-weight:700;">EMBLEM</span>';
      return `
        <div class="acc-row" data-acc-id="${a.id}" style="
          cursor:pointer;padding:9px 11px;border-radius:8px;
          border:1px solid ${active ? '#f5c242' : 'rgba(200,146,46,0.28)'};
          background:${active ? 'rgba(245,194,66,0.16)' : 'rgba(0,0,0,0.22)'};
          display:flex;justify-content:space-between;align-items:center;gap:8px;
        ">
          <div>
            <div style="font-weight:700;font-size:13px;display:flex;align-items:center;gap:6px;">
              <span style="color:#f5c242;">#${a.id}</span>
              <span>${escHtml(a.username)}</span>
              ${roleBadge}
            </div>
            <div style="font-size:11px;opacity:0.8;margin-top:2px;">
              ${escHtml(a.display_name || '')} • Slot: <strong>${a.slot_used}/${a.max_slots}</strong>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-family:Consolas,monospace;font-weight:800;color:#4ade80;font-size:13px;letter-spacing:1px;">${escHtml(a.code)}</div>
            <div style="font-size:10px;opacity:0.7;">Kode Unik</div>
          </div>
        </div>
      `;
    }).join('');

    box.querySelectorAll('.acc-row').forEach(el => {
      el.addEventListener('click', () => {
        accState.isCreating = false;
        accState.selectedId = Number(el.dataset.accId);
        renderAll();
      });
    });
  }

  function renderEditor() {
    const a = getSelectedAccount();
    if (accState.isCreating || !a) {
      $('accEditorTitle').textContent = '➕ Buat Akun Baru';
      $('accId').value = '';
      $('accUsername').value = '';
      $('accCode').value = String(100000 + Math.floor(Math.random() * 900000));
      $('accDisplayName').value = '';
      $('accRole').value = 'player';
      $('accBtnDelete').style.display = 'none';
      $('accBtnResetCode').style.display = 'none';
      return;
    }
    $('accEditorTitle').textContent = `⚙️ Edit Akun #${a.id}: ${a.username}`;
    $('accId').value = a.id;
    $('accUsername').value = a.username || '';
    $('accCode').value = a.code || '';
    $('accDisplayName').value = a.display_name || '';
    $('accRole').value = a.role === 'admin' ? 'admin' : 'player';
    $('accBtnDelete').style.display = Number(a.id) === 1 ? 'none' : '';
    $('accBtnResetCode').style.display = '';
  }

  function renderAccountChars() {
    const a = getSelectedAccount();
    const box = $('accCharList');
    const sel = $('accAssignSelect');
    if (!box || !sel) return;

    const chars = a && Array.isArray(a.characters) ? a.characters : [];
    $('accCharCount').textContent = `${chars.length} / 6`;

    const ownedSet = new Set(chars.map(c => String(c.id)));
    const avail = accState.allCharacters.filter(c => !ownedSet.has(String(c.id)));
    sel.innerHTML = avail.map(c =>
      `<option value="${c.id}">#${c.id} • ${escHtml(c.name)} (Lv.${c.level}${c.clan_name ? ' • ' + escHtml(c.clan_name) : ''})</option>`
    ).join('');

    if (!a) {
      box.innerHTML = '<div style="font-size:12px;opacity:0.7;">Simpan akun baru dulu untuk menambahkan karakter.</div>';
      return;
    }
    if (!chars.length) {
      box.innerHTML = '<div style="font-size:12px;opacity:0.7;">Akun ini belum memiliki karakter (0/6 slot).</div>';
      return;
    }
    box.innerHTML = chars.map((c, idx) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:6px;background:rgba(0,0,0,0.22);border:1px solid rgba(200,146,46,0.22);">
        <div>
          <div style="font-weight:700;font-size:12px;">Slot ${idx + 1}: ${escHtml(c.name)} <span style="opacity:0.7;">(ID #${c.id} • Lv.${c.level})</span></div>
          <div style="font-size:11px;opacity:0.75;">Klan: ${escHtml(c.clan_name || 'Tanpa Klan')}</div>
        </div>
        <span style="font-size:11px;color:#4ade80;font-weight:700;">✔ Aktif</span>
      </div>
    `).join('');
  }

  function renderAll() {
    updateSessionBadge();
    renderAccountList();
    renderEditor();
    renderAccountChars();
  }

  async function saveAccount() {
    const payload = {
      id: $('accId').value ? Number($('accId').value) : 0,
      username: $('accUsername').value.trim(),
      code: $('accCode').value.trim(),
      display_name: $('accDisplayName').value.trim(),
      role: $('accRole').value,
    };
    try {
      const res = await accApi('/api/admin/accounts/save', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      accState.isCreating = false;
      accState.selectedId = Number(res.account.id);
      applyDashboard(res.dashboard);
      accToast(`✅ Akun "${res.account.username}" (Kode: ${res.account.code}) disimpan!`);
    } catch (e) {
      accToast('Gagal simpan akun: ' + e.message, true);
    }
  }

  async function resetCode() {
    const a = getSelectedAccount();
    if (!a) return;
    try {
      const res = await accApi('/api/admin/accounts/reset-code', {
        method: 'POST',
        body: JSON.stringify({ id: a.id }),
      });
      applyDashboard(res.dashboard);
      accToast(`🎲 Kode baru untuk "${a.username}": ${res.account.code}`);
    } catch (e) {
      accToast('Gagal acak kode: ' + e.message, true);
    }
  }

  async function deleteAccount() {
    const a = getSelectedAccount();
    if (!a || Number(a.id) === 1) return;
    if (!confirm(`Hapus akun "${a.username}" (#${a.id})?`)) return;
    try {
      const res = await accApi('/api/admin/accounts/' + encodeURIComponent(a.id), { method: 'DELETE' });
      accState.selectedId = 1;
      applyDashboard(res.dashboard);
      accToast(`🗑️ Akun "${a.username}" dihapus.`);
    } catch (e) {
      accToast('Gagal hapus akun: ' + e.message, true);
    }
  }

  async function assignChar() {
    const a = getSelectedAccount();
    if (!a) return;
    const charId = $('accAssignSelect').value;
    if (!charId) return;
    try {
      const res = await accApi('/api/admin/accounts/assign-char', {
        method: 'POST',
        body: JSON.stringify({ account_id: a.id, character_id: charId }),
      });
      applyDashboard(res.dashboard);
      accToast(`✅ Karakter #${charId} dipindahkan ke akun "${a.username}"!`);
    } catch (e) {
      accToast(e.message, true);
    }
  }

  function init() {
    $('gateLoginBtn')?.addEventListener('click', doLogin);
    $('gateUsername')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });

    $('accBtnLogout')?.addEventListener('click', doLogout);
    $('accBtnRefresh')?.addEventListener('click', loadAccounts);
    $('accBtnNew')?.addEventListener('click', () => { accState.isCreating = true; renderAll(); });
    $('accBtnSave')?.addEventListener('click', saveAccount);
    $('accBtnResetCode')?.addEventListener('click', resetCode);
    $('accBtnDelete')?.addEventListener('click', deleteAccount);
    $('accBtnAssignChar')?.addEventListener('click', assignChar);
    $('accSearch')?.addEventListener('input', renderAccountList);

    $('mainTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.ns-tab');
      if (btn && btn.dataset.tab === 'accounts') {
        loadAccounts();
      }
    });

    checkExistingSession();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
