'use strict';
/**
 * Ninja Saga Offline — Live PvP Socket.IO (Engine.IO v3 / WebSocket) + Battle Engine
 * Port WebSocket: 9191 | Flash Socket Policy Port: 843
 * Mendukung Live Lobby, Room 1v1/2v2/3v3, Ready, Chat, Quick Match, dan
 * Live Turn-Based Battle Sync (info/join -> info/init -> info/start -> ATB -> battle_command -> battle_finish).
 */
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { BLOODLINE_SKILL } = require('./bloodlinedata');
const gameDb = require('./gamedb-editor');

const SECRET_BLOODLINE_IDS = new Set(['5', '6', '7', '8', '9']);
let cachedDbTables = null;
function getDbTables() {
  if (!cachedDbTables) {
    try {
      const db = gameDb.loadDatabase();
      cachedDbTables = (db && db.tables) || {};
    } catch {
      cachedDbTables = {};
    }
  }
  return cachedDbTables;
}

const PVP_PORT = 9191;
const POLICY_PORT = 843;
const POLICY_XML =
  '<?xml version="1.0"?>' +
  '<!DOCTYPE cross-domain-policy SYSTEM "http://www.adobe.com/xml/dtds/cross-domain-policy.dtd">' +
  '<cross-domain-policy>' +
  '<site-control permitted-cross-domain-policies="all"/>' +
  '<allow-access-from domain="*" to-ports="*" secure="false"/>' +
  '</cross-domain-policy>\0';

// ---- RFC 6455 WebSocket Minimal Framing ----
function wsAcceptKey(key) {
  return crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
}

function wsEncodeFrame(str, opcode = 0x1) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function createWsClient(socket, onText, onClose) {
  let buf = Buffer.alloc(0);
  let closed = false;

  const client = {
    sendRaw(text) {
      if (closed || socket.destroyed) return;
      try { socket.write(wsEncodeFrame(text, 0x1)); } catch { /* ignore */ }
    },
    sendPong(payloadBuf) {
      if (closed || socket.destroyed) return;
      try {
        const len = payloadBuf ? payloadBuf.length : 0;
        const h = Buffer.alloc(2);
        h[0] = 0x8a;
        h[1] = len;
        socket.write(len ? Buffer.concat([h, payloadBuf]) : h);
      } catch { /* ignore */ }
    },
    close() {
      if (closed) return;
      closed = true;
      try { socket.end(); } catch { /* ignore */ }
    },
  };

  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;
      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        payloadLen = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (buf.length < offset + maskLen + payloadLen) return;

      let payload = buf.slice(offset + maskLen, offset + maskLen + payloadLen);
      if (masked) {
        const mask = buf.slice(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i++) unmasked[i] = payload[i] ^ mask[i & 3];
        payload = unmasked;
      }
      buf = buf.slice(offset + maskLen + payloadLen);

      if (opcode === 0x8) {
        client.close();
        onClose();
        return;
      } else if (opcode === 0x9) {
        client.sendPong(payload);
      } else if (opcode === 0x1 || opcode === 0x2) {
        onText(payload.toString('utf8'));
      }
    }
  });

  socket.on('close', () => {
    if (!closed) { closed = true; onClose(); }
  });
  socket.on('error', () => {
    if (!closed) { closed = true; onClose(); }
  });

  return client;
}

// ---- Live PvP State & Battle Engine ----
function startPvpServer(ctx) {
  const { resolveCharBySessionKey, getCharById, log } = ctx;
  const clients = new Map(); // sid -> clientState
  const rooms = new Map();   // roomName -> roomObj
  const qmQueue = [];
  let nextRoomId = 1001;
  let chatMsgSeq = 1;

  function emitMsg(cState, payload) {
    cState.ws.sendRaw('42' + JSON.stringify(['message', payload]));
  }

  function emitBattle(room, battlePayload) {
    broadcastRoom(room, { event: 'battle_msg', message: battlePayload });
  }

  function broadcastAll(payload) {
    for (const c of clients.values()) {
      if (c.authed) emitMsg(c, payload);
    }
  }

  function broadcastRoom(room, payload) {
    for (const sid of room.sids) {
      const c = clients.get(sid);
      if (c) emitMsg(c, payload);
    }
  }

  function broadcastOnlineCount() {
    let cnt = 0;
    for (const c of clients.values()) if (c.authed) cnt++;
    broadcastAll({ event: 'online_count', count: cnt });
    broadcastAll({ event: 'system_get_user', users: cnt });
  }

  function buildCharSummary(charObj) {
    const el = Array.isArray(charObj.elements) ? charObj.elements : [1, 1, 1, 0, 0];
    const activeEls = [];
    if (el[2] > 0) activeEls.push(1);
    if (el[0] > 0) activeEls.push(2);
    if (el[4] > 0) activeEls.push(3);
    if (el[1] > 0) activeEls.push(4);
    if (el[3] > 0) activeEls.push(5);
    return {
      char_id: String(charObj.character_id),
      source: 'facebook',
      source_id: String(charObj.source_id || charObj.character_id),
      char_name: String(charObj.name || 'Shinobi'),
      char_level: Number(charObj.level) || 1,
      char_skills: Array.isArray(charObj.equippedSkills) ? charObj.equippedSkills.join(',') : '',
      element1: activeEls[0] || 1,
      element2: activeEls[1] || 2,
      element3: activeEls[2] || 3,
    };
  }

  // ---- Battle Controller per Room (Sesuai ninjasaga.net.Client & BattleController) ----
  function initRoomBattleState(room, teamA, teamB) {
    const actors = new Map();
    const makeActor = (cid, side) => {
      const ch = getCharById(cid) || { character_id: cid, name: 'Shinobi', level: 80 };
      const lv = Math.max(1, Number(ch.level) || 80);
      const maxHp = Math.max(500, 100 + lv * 50 + (Number(ch.earth) || 0) * 30);
      const maxCp = Math.max(500, 100 + lv * 40 + (Number(ch.water) || 0) * 30);
      const agility = Math.min(240, 10 + lv + (Number(ch.wind) || 0));
      return {
        id: String(cid),
        type: 'player',
        name: String(ch.name || 'Shinobi'),
        level: lv,
        side,
        maxHp,
        hp: maxHp,
        maxCp,
        cp: maxCp,
        agility,
        atbPos: 0,
        isDead: false,
        dodging: false,
      };
    };
    teamA.forEach(id => actors.set(String(id), makeActor(id, 1)));
    teamB.forEach(id => actors.set(String(id), makeActor(id, 2)));

    room.battle = {
      teamA: teamA.map(String),
      teamB: teamB.map(String),
      actors,
      initDone: new Set(),
      readyDone: new Set(),
      atbReady: new Set(),
      atbFinish: new Set(),
      actionFinish: new Set(),
      actionQueue: [],
      onAction: false,
      roundNum: 1,
      finished: false,
    };
  }

  function runAtbTick(room) {
    const b = room.battle;
    if (!b || b.finished) return;
    const alive = Array.from(b.actors.values()).filter(a => !a.isDead);
    if (alive.length === 0) return;

    let minDur = 0;
    for (const a of alive) {
      const spd = 300 * 48 / Math.max(8, 48 - a.agility / 10);
      const d = (600 - a.atbPos) / spd;
      if (minDur === 0 || d < minDur) minDur = d;
    }
    const atbArr = [];
    for (const a of alive) {
      const spd = 300 * 48 / Math.max(8, 48 - a.agility / 10);
      let nextPos = Math.ceil(a.atbPos + spd * minDur);
      if (nextPos > 600) nextPos = 600;
      a.atbPos = nextPos;
      atbArr.push({ charId: a.id, charType: a.type, moveTo: nextPos });
    }
    b.atbReady.clear();
    b.atbFinish.clear();
    log('[PvP Battle] start_atb dur=' + minDur.toFixed(2) + 's arr=' + JSON.stringify(atbArr));
    emitBattle(room, {
      event: 'info',
      state: 'start_atb',
      duration: minDur,
      atbArr,
    });
  }

  function buildSyncData(room) {
    const b = room.battle;
    if (!b) return [];
    const arr = [];
    for (const a of b.actors.values()) {
      arr.push({
        type: 1,
        ID: String(a.id),
        HP: Math.max(0, Number(a.hp) || 0),
        CP: Math.max(0, Number(a.cp) || 0),
        SP: Math.max(0, Number(a.sp) || 0),
      });
    }
    return arr;
  }

  function processNextTurn(room) {
    const b = room.battle;
    if (!b || b.finished) return;
    while (b.actionQueue.length > 0) {
      const next = b.actionQueue.shift();
      const actor = b.actors.get(String(next.charId));
      if (!actor || actor.isDead) continue;
      b.onAction = true;
      actor.dodging = false;
      log('[PvP Battle] Giliran -> ' + actor.name + ' (id=' + actor.id + ')');
      emitBattle(room, {
        event: 'command',
        state: 'action',
        charId: actor.id,
        charType: actor.type,
        roundObj: { round: b.roundNum++, skipRound: false },
        syncData: buildSyncData(room),
      });
      return;
    }
    b.onAction = false;
    emitBattle(room, { event: 'command', state: 'continue' });
  }

  function checkBattleWinner(room) {
    const b = room.battle;
    if (!b || b.finished) return false;
    const aliveA = b.teamA.some(id => { const a = b.actors.get(id); return a && !a.isDead; });
    const aliveB = b.teamB.some(id => { const a = b.actors.get(id); return a && !a.isDead; });
    if (aliveA && aliveB) return false;

    b.finished = true;
    room.inBattle = false;
    room.readySet.clear();
    const winSide = aliveA ? 1 : 2;
    const winners = winSide === 1 ? b.teamA : b.teamB;
    const losers = winSide === 1 ? b.teamB : b.teamA;
    const currencyGainList = {};
    const pointGainList = {};
    winners.forEach(id => { currencyGainList[String(id)] = 50; pointGainList[String(id)] = 25; });
    losers.forEach(id => { currencyGainList[String(id)] = 10; pointGainList[String(id)] = 5; });
    log('[PvP Battle] FINISH di Room #' + room.name + ' -> Winner Team ' + winSide + ' (' + winners.join(',') + ')');
    emitBattle(room, {
      event: 'command',
      state: 'battle_finish',
      winSide,
      winnerIDs: winners.map(String),
      winner: winners,
      loser: losers,
      currencyGainList,
      eventCurrencyGainList: {},
      pointGainList,
      reward: {},
      score: {},
      result: winSide,
    });
    return true;
  }

  function handleBattleMsg(room, cState, msg) {
    const b = room.battle;
    if (!b) return;
    const ev = msg.event;
    const st = msg.state;
    log('[PvP Battle] Room #' + room.name + ' <- ' + cState.charName + ' ' + ev + '/' + st + ' ' + JSON.stringify(msg).slice(0, 180));

    if (ev === 'info' && st === 'init') {
      b.initDone.add(cState.charId);
      if (b.initDone.size >= room.members.length) {
        log('[PvP Battle] Semua pemain selesai loadDB -> kirim info/init');
        emitBattle(room, { event: 'info', state: 'init' });
      }
      return;
    }

    if (ev === 'info' && st === 'ready') {
      b.readyDone.add(cState.charId);
      emitBattle(room, { event: 'info', state: 'ready', userId: cState.charId });
      if (b.readyDone.size >= room.members.length) {
        log('[PvP Battle] Semua pemain ready di arena -> kirim info/start!');
        // Jangan kirim bgNum jika arena_bg.swf belum ada agar tidak memicu #2007 di Battle.changeBg()
        emitBattle(room, { event: 'info', state: 'start' });
      }
      return;
    }

    if (ev === 'info' && st === 'start_atb') {
      b.atbReady.add(cState.charId);
      if (b.atbReady.size >= room.members.length) {
        runAtbTick(room);
      }
      return;
    }

    if (ev === 'info' && st === 'action') {
      b.atbFinish.add(cState.charId);
      if (b.atbFinish.size >= room.members.length) {
        b.atbFinish.clear();
        for (const a of b.actors.values()) {
          if (!a.isDead && a.atbPos >= 600) {
            a.atbPos = 0;
            b.actionQueue.push({ charId: a.id, charType: a.type });
          }
        }
        if (!b.onAction) processNextTurn(room);
      }
      return;
    }

    if (ev === 'info' && st === 'battle_command') {
      const attacker = b.actors.get(String(msg.charId || cState.charId));
      const targetId = String(msg.targetId || '');
      const defender = b.actors.get(targetId) || Array.from(b.actors.values()).find(a => attacker && a.side !== attacker.side && !a.isDead);
      if (!attacker) return;

      const rawAct = msg.battleAction || {};
      const actType = String(rawAct.action || 'weapon_attack');
      let dmg = 0;
      let crit = false;
      let dodged = false;
      let cpGain = 0;
      let cpCost = 0;

      if (actType === 'charge') {
        cpGain = Math.floor(attacker.maxCp * 0.25);
        attacker.cp = Math.min(attacker.maxCp, attacker.cp + cpGain);
      } else if (actType === 'dodge') {
        attacker.dodging = true;
      } else if (actType === 'pass') {
        // skip turn
      } else {
        // weapon_attack / skill / bloodline / senjutsu
        const baseDmg = actType === 'weapon_attack'
          ? Math.floor(140 + attacker.level * 5.5)
          : Math.floor(260 + attacker.level * 9.5);
        const jitter = 0.9 + Math.random() * 0.22;
        crit = Math.random() < 0.18;
        dodged = defender ? (defender.dodging && Math.random() < 0.55) : false;
        dmg = dodged ? 0 : Math.floor(baseDmg * jitter * (crit ? 1.5 : 1.0));
        if (actType !== 'weapon_attack') {
          cpCost = Math.min(attacker.cp, Math.floor(120 + attacker.level * 2));
          attacker.cp = Math.max(0, attacker.cp - cpCost);
        }
        if (defender && dmg > 0) {
          defender.hp = Math.max(0, defender.hp - dmg);
          if (defender.hp <= 0) defender.isDead = true;
        }
      }

      const defId = defender ? String(defender.id) : String(targetId);
      const dodgeMap = {};
      if (defId) dodgeMap[defId] = dodged;

      const isAttack = actType === 'weapon_attack' || actType === 'skill' || actType === 'bloodline' || actType === 'senjutsu';
      const dmgArr = (isAttack && defId) ? [{
        characterId: Number(defId),
        dmg,
        damage: dmg,
        critical: crit,
        crit,
        dodge: dodged,
      }] : [];

      const tables = getDbTables();
      const skillNum = String(rawAct.skillId || rawAct.BLSKILLID || rawAct.SENSKILLID || '');
      const pureNum = skillNum.replace(/^skill_?/i, '');
      const actionPayload = Object.assign({}, rawAct, {
        action: actType,
        damage: dmg,
        dmg,
        dmgArr,
        critical: crit,
        crit,
        dodge: dodgeMap,
        cp: actType === 'charge' ? cpGain : cpCost,
        sp: actType === 'senjutsu' ? 50 : 0,
        cpCost,
        cpGain,
        attackerRestoreCp: actType === 'charge' ? cpGain : 0,
        attackerBuff: [],
        attackerDebuff: [],
        defenderBuff: [],
        defenderDebuff: [],
        effect: {},
        feedback: [],
        attackerHp: attacker.hp,
        attackerCp: attacker.cp,
        defenderHp: defender ? defender.hp : 0,
        defenderCp: defender ? defender.cp : 0,
      });

      if (actType === 'bloodline') {
        // Skill.getBloodline(param1) -> BLSKILLID angka murni!
        // CharacterDisplay.playBloodline(): BLTYPE == 0 (Extreme), BLTYPE == 1 (Secret: bloodline_id 5..9)
        const blMeta = BLOODLINE_SKILL[pureNum];
        const blRec = (tables.BLOODLINE_SKILL && tables.BLOODLINE_SKILL['bloodline_skill' + pureNum]) || null;
        const blIdStr = String((blMeta && blMeta.bloodline_id) || (blRec && blRec.bloodline_id) || '1');
        actionPayload.BLSKILLID = pureNum;
        actionPayload.skillId = 'skill' + pureNum;
        actionPayload.BLTYPE = SECRET_BLOODLINE_IDS.has(blIdStr) ? 1 : 0;
        actionPayload.posType = (blRec && (blRec.postype || blRec.posType)) || 'range2';
      } else if (actType === 'senjutsu') {
        // Skill.getSenjutsu(param1) -> SENSKILLID angka murni!
        const sjRec = (tables.SENJUTSU_SKILL && tables.SENJUTSU_SKILL['senjutsu_skill' + pureNum]) || null;
        actionPayload.SENSKILLID = pureNum;
        actionPayload.skillId = 'skill' + pureNum;
        actionPayload.posType = (sjRec && (sjRec.postype || sjRec.posType)) || 'range2';
      } else if (actType === 'skill') {
        const skRec = (tables.SKILL && tables.SKILL['skill' + pureNum]) || null;
        actionPayload.skillId = 'skill' + pureNum;
        actionPayload.posType = (skRec && (skRec.posType || skRec.postype)) || 'range2';
        if (skRec && Number(skRec.cp) >= 0) actionPayload.cp = Number(skRec.cp);
      }

      b.actionFinish.clear();
      emitBattle(room, {
        event: 'command',
        state: 'battle_action',
        charId: attacker.id,
        charType: attacker.type,
        targetId: defId,
        battleAction: actionPayload,
        syncData: buildSyncData(room),
        time: Date.now(),
      });
      return;
    }

    if (ev === 'info' && st === 'action_finish') {
      b.actionFinish.add(cState.charId);
      if (msg.char_dead && msg.charId) {
        const deadA = b.actors.get(String(msg.charId));
        if (deadA) deadA.isDead = true;
      }
      if (b.actionFinish.size >= room.members.length) {
        b.actionFinish.clear();
        if (!checkBattleWinner(room)) {
          processNextTurn(room);
        }
      }
      return;
    }

    // Fallback relay untuk pesan lainnya
    emitBattle(room, msg);
  }

  function leaveCurrentRoom(cState) {
    if (!cState.roomName || cState.roomName === 'lobby') {
      cState.roomName = 'lobby';
      return;
    }
    const room = rooms.get(cState.roomName);
    cState.roomName = 'lobby';
    if (!room) return;

    room.sids.delete(cState.sid);
    room.readySet.delete(cState.charId);
    room.ta = room.ta.map(id => (id === cState.charId ? '' : id));
    room.tb = room.tb.map(id => (id === cState.charId ? '' : id));
    room.members = room.members.filter(id => id !== cState.charId);

    broadcastRoom(room, { event: 'leave_room', character_id: cState.charId });

    if (room.members.length === 0 || room.creator === cState.charId) {
      for (const sid of room.sids) {
        const other = clients.get(sid);
        if (other) {
          other.roomName = 'lobby';
          emitMsg(other, { event: 'force_lobby', reason: 'Host left the room.' });
        }
      }
      rooms.delete(room.name);
    }
  }

  function handleSioEvent(cState, eventName, data) {
    const d = (data && typeof data === 'object') ? data : {};
    log('[PvP] <- ' + (cState.charName || cState.sid.slice(0, 6)) + ' event=' + eventName + ' data=' + JSON.stringify(d).slice(0, 180));

    if (eventName === 'auth') {
      const sk = String(d.sessionKey || '');
      const ch = resolveCharBySessionKey(sk);
      if (!ch) {
        emitMsg(cState, { event: 'auth', status: 0 });
        return;
      }
      cState.authed = true;
      cState.sessionKey = sk;
      cState.charId = String(ch.character_id);
      cState.charName = String(ch.name || 'Shinobi');
      cState.roomName = 'lobby';
      log('[PvP] Auth OK: ' + cState.charName + ' (id=' + cState.charId + ')');
      emitMsg(cState, { event: 'auth', status: 1 });
      broadcastOnlineCount();
      return;
    }

    if (!cState.authed) return;

    if (eventName === 'system_get_user') {
      let cnt = 0;
      for (const c of clients.values()) if (c.authed) cnt++;
      emitMsg(cState, { event: 'system_get_user', users: cnt });
      emitMsg(cState, { event: 'online_count', count: cnt });
      return;
    }

    if (eventName === 'get_room_summary') {
      const roomArr = [];
      const charMap = new Map();
      for (const r of rooms.values()) {
        if (r.inBattle) continue;
        roomArr.push({
          room_name: r.name,
          room_type: r.mode,
          ta: r.ta,
          tb: r.tb,
          character_array: r.members,
          has_password: r.password ? 1 : 0,
          quest: r.quest || 0,
        });
        for (const cid of r.members) {
          if (!charMap.has(cid)) {
            const ch = getCharById(cid);
            if (ch) charMap.set(cid, buildCharSummary(ch));
          }
        }
      }
      const charArr = Array.from(charMap.values());
      emitMsg(cState, {
        event: 'get_room_summary',
        pktver: 1,
        room_array: roomArr,
        char_array: charArr,
        char_count: charArr.length,
        char_loaded: true,
      });
      return;
    }

    if (eventName === 'join_room') {
      if (d.room_name === 'lobby') {
        leaveCurrentRoom(cState);
        // Jangan balas join_room untuk lobby pada PvP karena ArenaPanel2 akan masuk ke joinRoom() dengan ta=null (#1009)
        return;
      }

      if (d.room_name == null || d.room_name === '') {
        leaveCurrentRoom(cState);
        const mode = Math.max(1, Math.min(3, Number(d.mode) || 1));
        const rName = String(nextRoomId++);
        const ta = Array(mode).fill('');
        const tb = Array(mode).fill('');
        ta[0] = cState.charId;
        const room = {
          name: rName,
          mode,
          password: String(d.password || ''),
          quest: Number(d.quest) || 0,
          creator: cState.charId,
          members: [cState.charId],
          ta,
          tb,
          sids: new Set([cState.sid]),
          readySet: new Set(),
          battle: null,
          inBattle: false,
        };
        rooms.set(rName, room);
        cState.roomName = rName;
        log('[PvP] Room #' + rName + ' (' + mode + 'v' + mode + ') dibuat oleh ' + cState.charName);
        emitMsg(cState, {
          event: 'join_room',
          status: 1,
          room_name: rName,
          character_array: room.members,
          characterId: cState.charId,
          ta: room.ta,
          tb: room.tb,
          creator: room.creator,
          roomType: room.mode,
          quest: room.quest,
        });
        return;
      }

      const targetName = String(d.room_name);
      const room = rooms.get(targetName);
      if (!room) {
        emitMsg(cState, { event: 'join_room', status: 0, room_name: targetName });
        return;
      }
      if (room.password && room.password !== String(d.password || '')) {
        emitMsg(cState, { event: 'join_room', status: 2, room_name: targetName });
        return;
      }
      const maxPlayers = room.mode * 2;
      if (room.members.length >= maxPlayers && !room.members.includes(cState.charId)) {
        emitMsg(cState, { event: 'join_room', status: 3, room_name: targetName });
        return;
      }
      leaveCurrentRoom(cState);
      room.sids.add(cState.sid);
      cState.roomName = room.name;
      if (!room.members.includes(cState.charId)) {
        room.members.push(cState.charId);
        const emptyB = room.tb.indexOf('');
        const emptyA = room.ta.indexOf('');
        if (emptyB >= 0) room.tb[emptyB] = cState.charId;
        else if (emptyA >= 0) room.ta[emptyA] = cState.charId;
      }
      log('[PvP] ' + cState.charName + ' bergabung ke Room #' + room.name + ' (total ' + room.members.length + ')');
      broadcastRoom(room, {
        event: 'join_room',
        status: 1,
        room_name: room.name,
        character_array: room.members,
        characterId: cState.charId,
        ta: room.ta,
        tb: room.tb,
        creator: room.creator,
        roomType: room.mode,
        quest: room.quest,
      });
      return;
    }

    if (eventName === 'room_chat_message') {
      const msgId = String(chatMsgSeq++);
      if (!cState.roomName || cState.roomName === 'lobby') {
        broadcastAll({
          event: 'room_chat_message',
          room: 'lobby',
          message: String(d.message || ''),
          senderId: cState.charId,
          msgId,
        });
      } else {
        const room = rooms.get(cState.roomName);
        if (room) {
          broadcastRoom(room, {
            event: 'room_chat_message',
            room: room.name,
            message: String(d.message || ''),
            senderId: cState.charId,
            msgId,
          });
        }
      }
      return;
    }

    const room = cState.roomName && cState.roomName !== 'lobby' ? rooms.get(cState.roomName) : null;

    if (eventName === 'start_set_team' && room) {
      broadcastRoom(room, { event: 'start_set_team' });
      return;
    }

    if (eventName === 'updateTeam' && room) {
      if (Array.isArray(d.ta)) room.ta = d.ta.map(x => String(x || ''));
      if (Array.isArray(d.tb)) room.tb = d.tb.map(x => String(x || ''));
      room.readySet.clear();
      broadcastRoom(room, { event: 'updateTeam', ta: room.ta, tb: room.tb });
      return;
    }

    if (eventName === 'kick_user' && room && room.creator === cState.charId) {
      const targetId = String(d.character_id || '');
      broadcastRoom(room, { event: 'kick_user', character_id: targetId });
      for (const sid of Array.from(room.sids)) {
        const c = clients.get(sid);
        if (c && c.charId === targetId) leaveCurrentRoom(c);
      }
      return;
    }

    if (eventName === 'ready' && room) {
      const cid = String(d.character_id || cState.charId);
      const isHostStart = Array.isArray(d.ta) && Array.isArray(d.tb);
      if (isHostStart) {
        room.ta = d.ta.map(x => String(x || ''));
        room.tb = d.tb.map(x => String(x || ''));
      }
      room.readySet.add(cid);
      broadcastRoom(room, { event: 'ready', character_array: Array.from(room.readySet) });

      const teamAFilled = room.ta.filter(Boolean);
      const teamBFilled = room.tb.filter(Boolean);
      const allReady = room.members.length >= 2 && room.members.every(id => room.readySet.has(id));
      if ((isHostStart || allReady) && teamAFilled.length > 0 && teamBFilled.length > 0) {
        room.inBattle = true;
        initRoomBattleState(room, teamAFilled, teamBFilled);
        log('[PvP] BATTLE JOIN di Room #' + room.name + ' TeamA=' + teamAFilled.join(',') + ' vs TeamB=' + teamBFilled.join(','));
        // Sesuai ninjasaga.net.Client.receiveDataHAV: kirim info/join agar client load karakter lawan!
        emitBattle(room, {
          event: 'info',
          state: 'join',
          ta: teamAFilled,
          tb: teamBFilled,
          mode: room.mode,
        });
      }
      return;
    }

    if (eventName === 'cancel_ready' && room) {
      const cid = String(d.character_id || cState.charId);
      room.readySet.delete(cid);
      broadcastRoom(room, { event: 'cancel_ready', character_array: Array.from(room.readySet) });
      return;
    }

    if (eventName === 'battle_msg' && room) {
      handleBattleMsg(room, cState, d.message || {});
      return;
    }

    if (eventName === 'enqueue') {
      if (!qmQueue.includes(cState.sid)) qmQueue.push(cState.sid);
      log('[PvP QM] ' + cState.charName + ' masuk antrean Quick Match (total=' + qmQueue.length + ')');
      if (qmQueue.length >= 2) {
        const s1 = clients.get(qmQueue.shift());
        const s2 = clients.get(qmQueue.shift());
        if (s1 && s2 && s1.authed && s2.authed) {
          const rName = String(nextRoomId++);
          const room = {
            name: rName,
            mode: 1,
            password: '',
            quest: 0,
            creator: s1.charId,
            members: [s1.charId, s2.charId],
            ta: [s1.charId],
            tb: [s2.charId],
            sids: new Set([s1.sid, s2.sid]),
            readySet: new Set([s1.charId, s2.charId]),
            battle: null,
            inBattle: true,
          };
          rooms.set(rName, room);
          s1.roomName = rName;
          s2.roomName = rName;
          initRoomBattleState(room, room.ta, room.tb);
          emitBattle(room, {
            event: 'info',
            state: 'join',
            ta: room.ta,
            tb: room.tb,
            mode: 1,
          });
        }
      }
      return;
    }

    if (eventName === 'dequeue') {
      const idx = qmQueue.indexOf(cState.sid);
      if (idx >= 0) qmQueue.splice(idx, 1);
      return;
    }
  }

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
    res.end('Ninja Saga Offline Live PvP Server OK\n');
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = wsAcceptKey(key);
    const reqProto = req.headers['sec-websocket-protocol'];
    const firstProto = reqProto ? String(reqProto).split(',')[0].trim() : '';
    log('[PvP] WS Upgrade masuk: ' + req.url + (firstProto ? ' (proto=' + firstProto + ')' : ''));
    let resp =
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      'Sec-WebSocket-Accept: ' + accept + '\r\n';
    if (firstProto) {
      resp += 'Sec-WebSocket-Protocol: ' + firstProto + '\r\n';
    }
    resp += '\r\n';
    socket.write(resp);

    const sid = crypto.randomBytes(12).toString('hex');
    const cState = {
      sid,
      authed: false,
      sessionKey: '',
      charId: '',
      charName: '',
      roomName: 'lobby',
      ws: null,
    };

    const ws = createWsClient(
      socket,
      (text) => {
        if (text === '2' || text.startsWith('2')) {
          ws.sendRaw('3' + text.slice(1));
          return;
        }
        if (text.startsWith('42')) {
          try {
            const arr = JSON.parse(text.slice(2));
            if (Array.isArray(arr) && arr.length >= 1) {
              handleSioEvent(cState, String(arr[0]), arr[1]);
            }
          } catch (e) {
            log('[PvP] JSON parse err: ' + e.message);
          }
        }
      },
      () => {
        leaveCurrentRoom(cState);
        const qi = qmQueue.indexOf(sid);
        if (qi >= 0) qmQueue.splice(qi, 1);
        clients.delete(sid);
        if (cState.authed) {
          log('[PvP] Disconnect: ' + cState.charName);
          broadcastOnlineCount();
        }
      }
    );

    cState.ws = ws;
    clients.set(sid, cState);

    ws.sendRaw('0' + JSON.stringify({ sid, upgrades: [], pingInterval: 25000, pingTimeout: 60000 }));
    ws.sendRaw('40');
  });

  const policyServer = net.createServer((sock) => {
    sock.setTimeout(3000);
    sock.on('data', (chunk) => {
      if (chunk.toString('utf8').includes('policy-file-request')) {
        log('[PvP] Policy Port 843: <policy-file-request/> -> OK');
        try { sock.end(POLICY_XML); } catch { /* ignore */ }
      }
    });
    sock.on('timeout', () => { try { sock.destroy(); } catch {} });
    sock.on('error', () => {});
  });
  policyServer.listen(POLICY_PORT, '0.0.0.0', () => {
    log('Flash Socket Policy Server aktif di TCP port ' + POLICY_PORT + ' (izinkan WebSocket Live PvP)');
  });
  policyServer.on('error', (err) => {
    log('!! Flash Policy Server gagal bind port ' + POLICY_PORT + ': ' + err.message);
  });

  server.listen(PVP_PORT, '0.0.0.0', () => {
    log('Live PvP Socket.IO Server aktif di ws://127.0.0.1:' + PVP_PORT + '/socket.io/?EIO=3&transport=websocket');
  });

  server.on('error', (err) => {
    log('!! Live PvP Server gagal start di port ' + PVP_PORT + ': ' + err.message);
  });

  return server;
}

module.exports = { startPvpServer, PVP_PORT };
