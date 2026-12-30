'use strict';
const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, 'world-config.json');
const ENEMY_CSV_PATH = path.join(__dirname, 'enemy.csv');
const WEB_ROOT = path.join(__dirname, '..', 'web');

const DEFAULT_CONFIG = {
  villageMap: 'map_1.swf',
  xpMultiplier: 1,
  music: {
    MainMusic: 'original',
    BattleBGM: 'original',
    TutorialBGM: 'original',
    expiredMainMusic: 'original',
    okami_1_56: 'original',
    OpenScroll: 'original',
  },
  events: {
    genzuStoryStatus: 4,
    unlockAllEvents: true,
    customEventPanel: 'Panel_Christmas_2014_Menu.swf',
  },
  bossRewards: {
    base: ['xp_50000', 'gold_100000'],
    items: ['item_600', 'item_604', 'item_605', 'item_606'],
  },
  eudemonRooms: [
    // Halaman 1: Ultimate Solo Bosses (100% Single-Player Compatible!)
    { name: 'Infernal Chimera', boss: ['enemy470'], rank: 5, time: 99, xp: 90000, gold: 130000, rewards: ['wpn_1596', 'back_688', 'skill_966'] },
    { name: 'Ancient Wyvern', boss: ['enemy471'], rank: 5, time: 99, xp: 85000, gold: 120000, rewards: ['wpn_1590', 'back_685', 'skill_987'] },
    { name: 'Battle Angel', boss: ['enemy469'], rank: 5, time: 99, xp: 82000, gold: 115000, rewards: ['wpn_1585', 'back_680', 'skill_958'] },
    { name: 'Ghost Soldier', boss: ['enemy468'], rank: 5, time: 99, xp: 80000, gold: 110000, rewards: ['wpn_1580', 'back_675', 'skill_943'] },
    { name: 'Oceans Queen', boss: ['enemy467'], rank: 5, time: 99, xp: 78000, gold: 105000, rewards: ['wpn_1575', 'back_670', 'skill_951'] },
    // Halaman 2: Norse Gods (Father's Day) & Classic Hunting Bosses
    { name: 'Odin (Father Day Boss)', boss: ['enemy400'], rank: 5, time: 99, xp: 85000, gold: 125000, rewards: ['wpn_1596', 'skill_966', 'set_2424'] },
    { name: 'Frigga (Norse Goddess)', boss: ['enemy399'], rank: 5, time: 99, xp: 78000, gold: 110000, rewards: ['wpn_1585', 'back_680', 'skill_958'] },
    { name: 'Mammoth King', boss: ['enemy466'], rank: 4, time: 99, xp: 68000, gold: 90000, rewards: ['wpn_1520', 'back_620', 'pet_65'] },
    { name: 'Thunder Eagle', boss: ['enemy465'], rank: 4, time: 99, xp: 64000, gold: 85000, rewards: ['wpn_1510', 'back_610', 'pet_68'] },
    { name: 'Kabutomushi Musha', boss: ['enemy462'], rank: 4, time: 99, xp: 60000, gold: 80000, rewards: ['wpn_1498', 'set_2248', 'back_557'] },
    // Halaman 3: Classic Bosses & Elemental Dragons
    { name: 'Hell Horse', boss: ['enemy461'], rank: 4, time: 99, xp: 56000, gold: 76000, rewards: ['wpn_1480', 'back_580', 'pet_71'] },
    { name: 'Kamaitachi', boss: ['enemy460'], rank: 4, time: 99, xp: 54000, gold: 72000, rewards: ['wpn_1460', 'back_560', 'pet_73'] },
    { name: 'Kinkaku & Ginkaku', boss: ['enemy463', 'enemy464'], rank: 4, time: 99, xp: 60000, gold: 82000, rewards: ['wpn_1498', 'back_557', 'skill_91'] },
    { name: 'Evil Clown & Snow Blue Dragon', boss: ['enemy338', 'enemy339'], rank: 4, time: 99, xp: 58000, gold: 78000, rewards: ['wpn_1498', 'back_540', 'skill_672'] },
    { name: 'Earth & Thunder Triple Dragon', boss: ['enemy340', 'enemy341'], rank: 4, time: 99, xp: 58000, gold: 78000, rewards: ['wpn_1343', 'back_520', 'pet_74'] },
    // Halaman 4: Six Paths of Pain & Sacred Kirin
    { name: 'Inferno Chains Dragon', boss: ['enemy342'], rank: 4, time: 99, xp: 56000, gold: 75000, rewards: ['wpn_1530', 'back_620', 'pet_86'] },
    { name: 'Six Paths: Deva & Rage Asura', boss: ['enemy362', 'enemy358'], rank: 4, time: 99, xp: 70000, gold: 95000, rewards: ['wpn_1550', 'back_680', 'skill_943'] },
    { name: 'Six Paths: Mantra & Hell', boss: ['enemy363', 'enemy361'], rank: 4, time: 99, xp: 68000, gold: 90000, rewards: ['wpn_1540', 'back_640', 'skill_951'] },
    { name: 'Six Paths: Human & Preta', boss: ['enemy360', 'enemy359'], rank: 4, time: 99, xp: 65000, gold: 86000, rewards: ['wpn_1520', 'back_610', 'skill_909'] },
    { name: 'Sacred Kirin & Dark Kirin', boss: ['enemy518', 'enemy519'], rank: 4, time: 99, xp: 68000, gold: 92000, rewards: ['wpn_1565', 'back_660', 'pet_131'] },
    // Halaman 5: Four Mythical Beasts & Phantoms
    { name: 'Azure Dragon & Vermilion Bird', boss: ['enemy514', 'enemy515'], rank: 4, time: 99, xp: 64000, gold: 88000, rewards: ['wpn_1510', 'back_620', 'skill_829'] },
    { name: 'White Tiger & Black Turtle', boss: ['enemy516', 'enemy517'], rank: 4, time: 99, xp: 64000, gold: 88000, rewards: ['wpn_1520', 'back_630', 'skill_987'] },
    { name: 'Phantom Dragon & Bird', boss: ['enemy526', 'enemy527'], rank: 4, time: 99, xp: 66000, gold: 90000, rewards: ['wpn_1570', 'back_665', 'skill_966'] },
    { name: 'Phantom Tiger & Turtle', boss: ['enemy528', 'enemy529'], rank: 4, time: 99, xp: 66000, gold: 90000, rewards: ['wpn_1575', 'back_670', 'skill_958'] },
    { name: 'Phantom of Kirin', boss: ['enemy530'], rank: 4, time: 99, xp: 62000, gold: 84000, rewards: ['wpn_1580', 'back_675', 'pet_141'] },
    // Halaman 6: Seven Lucky Gods & Ancient Demons
    { name: 'Ebisu & Daikokuten', boss: ['enemy403', 'enemy407'], rank: 4, time: 99, xp: 62000, gold: 85000, rewards: ['wpn_1540', 'back_640', 'skill_91'] },
    { name: 'Fukurokuju & Jurojin', boss: ['enemy411', 'enemy415'], rank: 4, time: 99, xp: 62000, gold: 85000, rewards: ['wpn_1550', 'back_680', 'skill_672'] },
    { name: 'Hotei & Bishamonten', boss: ['enemy419', 'enemy423'], rank: 4, time: 99, xp: 62000, gold: 85000, rewards: ['wpn_1565', 'back_660', 'skill_943'] },
    { name: 'Benzaiten', boss: ['enemy427'], rank: 4, time: 99, xp: 60000, gold: 82000, rewards: ['wpn_1570', 'back_665', 'skill_951'] },
    { name: 'Ancient Demons: Taowu & Taotie', boss: ['enemy432', 'enemy436'], rank: 4, time: 99, xp: 70000, gold: 98000, rewards: ['wpn_1585', 'back_680', 'skill_987'] },
    // Halaman 7: Exam, Tutor & Kage Masters
    { name: 'Kaguya & Genjiro', boss: ['enemy441', 'enemy442'], rank: 3, time: 99, xp: 58000, gold: 78000, rewards: ['wpn_1498', 'set_2248', 'back_557'] },
    { name: 'Kenta & Kumataro', boss: ['enemy440', 'enemy443'], rank: 3, time: 99, xp: 56000, gold: 75000, rewards: ['wpn_1480', 'back_580', 'skill_91'] },
    { name: 'Ayako & Rebel Ninja Captain', boss: ['enemy444', 'enemy459'], rank: 3, time: 99, xp: 60000, gold: 80000, rewards: ['wpn_1510', 'back_610', 'skill_672'] },
    { name: 'Vengeful Jin & Samurai Mochi', boss: ['enemy387', 'enemy388'], rank: 3, time: 99, xp: 58000, gold: 78000, rewards: ['wpn_1520', 'back_620', 'skill_829'] },
    { name: 'Ravan & Batarizord', boss: ['enemy373', 'enemy372'], rank: 3, time: 99, xp: 62000, gold: 84000, rewards: ['wpn_1530', 'back_630', 'skill_909'] },
    // Halaman 8: Halloween, Winter, Valentine & Mother's Day Bosses
    { name: 'Dracula & Witch', boss: ['enemy475', 'enemy476'], rank: 3, time: 99, xp: 55000, gold: 74000, rewards: ['wpn_1460', 'back_560', 'pet_68'] },
    { name: 'Mr. Pumpkin & Monster Pumpkin', boss: ['enemy474', 'enemy478'], rank: 3, time: 99, xp: 55000, gold: 74000, rewards: ['wpn_1498', 'back_540', 'pet_71'] },
    { name: 'Frost Giant & Snow Monster', boss: ['enemy497', 'enemy500'], rank: 3, time: 99, xp: 58000, gold: 78000, rewards: ['wpn_1540', 'back_640', 'pet_73'] },
    { name: 'Devil Queen & Chocolate Demon', boss: ['enemy503', 'enemy392'], rank: 3, time: 99, xp: 58000, gold: 78000, rewards: ['wpn_1550', 'back_680', 'pet_74'] },
    { name: 'Blossom Spirit & Holy Unicorn', boss: ['enemy531', 'enemy365'], rank: 3, time: 99, xp: 60000, gold: 82000, rewards: ['wpn_1590', 'back_685', 'pet_146'] },
  ],
  huntingZones: {
    zone0: [['enemy470'], ['enemy471'], ['enemy400'], ['enemy432']],
    zone1: ['enemy465'],
    zone2: ['enemy466'],
    zone3: ['enemy467'],
    zone4: ['enemy468'],
    zone5: ['enemy469'],
  },
  dailyLogin: {
    desc1: 'Ninja Saga Offline - Mega Daily Rewards!',
    desc2: 'Klaim Token, Gold, Senjata Langka & Kinjutsu setiap hari!',
    desc3: 'Edit hadiah kapan saja lewat Web Admin Panel.',
    days: [
      'token_500', 'gold_250000', 'wpn1498_1', 'item600_10', 'token_750',
      'back557_1', 'skill91_1', 'gold_500000', 'item604_10', 'token_1000',
      'wpn1530_1', 'set2248_1', 'item605_10', 'skill672_1', 'token_1500',
      'back620_1', 'gold_1000000', 'wpn1550_1', 'item606_10', 'token_2000',
      'skill829_1', 'back680_1', 'wpn1575_1', 'gold_2000000', 'token_2500',
      'skill909_1', 'back680_1', 'wpn1590_1', 'skill966_1', 'token_5000',
      'wpn1596_1',
    ],
  },
  scratchCard: {
    remainTime: 99,
    bonusDiscount: true,
    pool: [
      { type: 'TOKEN',  amount: 500,       weight: 16, label: '500 Tokens' },
      { type: 'TOKEN',  amount: 1500,      weight: 10, label: '1,500 Tokens' },
      { type: 'TOKEN',  amount: 5000,      weight: 5,  label: 'JACKPOT 5,000 Tokens' },
      { type: 'GOLD',   amount: 250000,    weight: 14, label: '250,000 Gold' },
      { type: 'GOLD',   amount: 1000000,   weight: 8,  label: '1,000,000 Gold' },
      { type: 'XP',     amount: 100000,    weight: 8,  label: '100,000 XP' },
      { type: 'WEAPON', amount: 'wpn1596', weight: 6,  label: 'Six-Element Gauntlet (wpn1596)' },
      { type: 'WEAPON', amount: 'wpn1590', weight: 7,  label: 'Legendary Weapon (wpn1590)' },
      { type: 'WEAPON', amount: 'wpn1575', weight: 7,  label: 'Epic Weapon (wpn1575)' },
      { type: 'BACK',   amount: 'back688', weight: 6,  label: 'Legendary Backitem (back688)' },
      { type: 'BACK',   amount: 'back680', weight: 7,  label: 'Epic Backitem (back680)' },
      { type: 'SKILL',  amount: 'skill987',weight: 6,  label: 'Requiem of Cerberus (skill987)' },
      { type: 'SKILL',  amount: 'skill966',weight: 6,  label: 'Kinjutsu: Shattered Fate (skill966)' },
      { type: 'SKILL',  amount: 'skill909',weight: 6,  label: 'Kinjutsu: Gashadokuro (skill909)' },
      { type: 'CLOTH',  amount: 'set2424', weight: 6,  label: 'Legendary Ninja Set (set2424)' },
      { type: 'PET',    amount: 'pet65',   weight: 5,  label: 'Kyubi Tailed Beast (pet65)' },
      { type: 'ITEM',   amount: 'item600', weight: 8,  label: 'Rare Material (item600)' },
    ],
  },
  friendshipShop: {
    kunai: 9999,
    rewards: [
      { rewardId: 'token',    type: 'token',  amount: 1000, price: 1, priority: 3, active: 1 },
      { rewardId: 'gold',     type: 'gold',   amount: 500000, price: 1, priority: 2, active: 1 },
      { rewardId: 'wpn1596',  type: 'weapon', amount: 1, price: 5, priority: 3, active: 1 },
      { rewardId: 'wpn1590',  type: 'weapon', amount: 1, price: 3, priority: 3, active: 1 },
      { rewardId: 'back688',  type: 'back',   amount: 1, price: 5, priority: 3, active: 1 },
      { rewardId: 'back680',  type: 'back',   amount: 1, price: 3, priority: 2, active: 1 },
      { rewardId: 'set2424',  type: 'cloth',  amount: 1, price: 4, priority: 3, active: 1 },
      { rewardId: 'skill987', type: 'skill',  amount: 1, price: 5, priority: 3, active: 1 },
      { rewardId: 'skill966', type: 'skill',  amount: 1, price: 5, priority: 3, active: 1 },
      { rewardId: 'skill909', type: 'skill',  amount: 1, price: 4, priority: 2, active: 1 },
      { rewardId: 'pet65',    type: 'pet',    amount: 1, price: 5, priority: 3, active: 1 },
      { rewardId: 'pet68',    type: 'pet',    amount: 1, price: 4, priority: 2, active: 1 },
    ],
  },
  shopSettings: {
    defaultPrestige: 999999,
    defaultPvpCurrency: 999999,
    freeClanShop: false,
    freePvpShop: false,
  },
};

let cachedConfig = null;
let cachedMtime = 0;
let cachedEnemies = null;

function deepMerge(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return target;
  const out = Object.assign({}, target);
  for (const k of Object.keys(source)) {
    const sv = source[k];
    const tv = out[k];
    if (sv && typeof sv === 'object' && !Array.isArray(sv) && tv && typeof tv === 'object' && !Array.isArray(tv)) {
      out[k] = deepMerge(tv, sv);
    } else if (sv !== undefined) {
      out[k] = sv;
    }
  }
  return out;
}

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    cachedConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    saveConfig(cachedConfig);
    return cachedConfig;
  }
  try {
    const mtime = fs.statSync(CONFIG_PATH).mtimeMs;
    if (cachedConfig && mtime === cachedMtime) return cachedConfig;
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    cachedConfig = deepMerge(JSON.parse(JSON.stringify(DEFAULT_CONFIG)), raw);
    cachedMtime = mtime;
  } catch (e) {
    cachedConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  }
  return cachedConfig;
}

function saveConfig(cfg) {
  const merged = deepMerge(JSON.parse(JSON.stringify(DEFAULT_CONFIG)), cfg || {});
  // Ensure dailyLogin.days always has 31 entries
  if (!Array.isArray(merged.dailyLogin.days)) merged.dailyLogin.days = DEFAULT_CONFIG.dailyLogin.days.slice();
  while (merged.dailyLogin.days.length < 31) merged.dailyLogin.days.push('token_500');
  if (merged.dailyLogin.days.length > 31) merged.dailyLogin.days = merged.dailyLogin.days.slice(0, 31);
  // Ensure friendshipShop.rewards is non-empty
  if (!Array.isArray(merged.friendshipShop.rewards) || merged.friendshipShop.rewards.length === 0) {
    merged.friendshipShop.rewards = DEFAULT_CONFIG.friendshipShop.rewards.slice();
  }
  cachedConfig = merged;
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf8');
  return cachedConfig;
}

function reloadConfig() {
  cachedConfig = null;
  return loadConfig();
}

function loadEnemies() {
  if (cachedEnemies) return cachedEnemies;
  const list = [];
  if (!fs.existsSync(ENEMY_CSV_PATH)) return list;
  const lines = fs.readFileSync(ENEMY_CSV_PATH, 'utf8').trim().split(/\r?\n/).slice(1);
  for (const l of lines) {
    const m = l.match(/^([^,]+),("[^"]+"|[^,]+),([^,]+),([^,]+),([^,]+),(\d+),(\d+),(\d+),(\d+),(\d+),(\d+),([^,]+),(\d+),([^,]*),/);
    if (!m) continue;
    const [, id, rawName, swfName, cls, swfPath, lv, minLv, maxLv, gold, xp, tipe, lengkap, nSkill, hp] = m;
    const name = rawName.replace(/"/g, '').trim();
    if (!name || /^\d+$/.test(name)) continue;
    const hasSwf = fs.existsSync(path.join(WEB_ROOT, swfPath));
    list.push({
      id,
      name,
      swf: swfName,
      swfPath,
      hasSwf,
      level: Number(lv) || 1,
      minLevel: Number(minLv) || 1,
      maxLevel: Number(maxLv) || 100,
      gold: Number(gold) || 0,
      xp: Number(xp) || 0,
      complete: lengkap === 'ya',
      skills: Number(nSkill) || 0,
      hp: Number(hp) || 0,
    });
  }
  list.sort((a, b) => (b.complete - a.complete) || (b.level - a.level) || (b.skills - a.skills));
  cachedEnemies = list;
  return list;
}

module.exports = {
  CONFIG_PATH,
  DEFAULT_CONFIG,
  loadConfig,
  saveConfig,
  reloadConfig,
  loadEnemies,
};
