'use strict';
const gameDb = require('./gamedb-editor');

/**
 * Muat metadata item/skill/weapon/set/back/acsy/senjutsu/pet secara lossless
 * langsung dari parser AVM2 penuh milik gamedb-editor (data_library_en.swf).
 * Tidak perlu cache terpisah karena gameDb.loadDatabase() sudah otomatis
 * menyinkronkan cache saat ada perubahan dari DB Editor.
 */
function loadDataLib(/* webRoot */) {
  const map = {};
  try {
    const db = gameDb.loadDatabase();
    const tables = (db && db.tables) || {};

    const copyTable = (tableName, keyPrefix) => {
      const tbl = tables[tableName];
      if (!tbl || typeof tbl !== 'object') return;
      for (const [k, rec] of Object.entries(tbl)) {
        if (!rec || typeof rec !== 'object') continue;
        const entry = {
          name: rec.name || '',
          description: rec.description || '',
          level: Number(rec.level) || 1,
          damage: Number(rec.damage) || 0,
          cp: Number(rec.cp) || 0,
          cooldown: Number(rec.cooldown) || 0,
          type: rec.type != null ? String(rec.type) : '',
          swfName: rec.swfName || rec.swf_name || '',
        };
        map[k] = entry;
        if (keyPrefix && !k.startsWith(keyPrefix)) {
          map[keyPrefix + k] = entry;
        }
        // Normalisasi key skill_123 -> skill123 atau senjutsu_skill3000
        if (rec.id && rec.id !== k && !map[rec.id]) {
          map[rec.id] = entry;
        }
        if (rec.skill_id && !map['senjutsu_skill' + rec.skill_id]) {
          map['senjutsu_skill' + rec.skill_id] = entry;
        }
      }
    };

    copyTable('WEAPON');
    copyTable('BODY_SET');
    copyTable('BACK_ITEM');
    copyTable('ACCESSORY');
    copyTable('ITEM');
    copyTable('SKILL');
    copyTable('PET');
    copyTable('SENJUTSU', 'senjutsu_skill');
    copyTable('BLOODLINE');
  } catch (e) {
    console.log('!! datalib load warning:', e.message);
  }
  return map;
}

module.exports = { loadDataLib };
