// ==UserScript==
// @name         Elvenar AW Sniping Monitor
// @namespace    aw-sniping-monitor-v2
// @version      2.0.0-rc27
// @updateURL    https://phusi319.github.io/elvenar-aw-scripts/aw-sniping-monitor.user.js
// @downloadURL  https://phusi319.github.io/elvenar-aw-scripts/aw-sniping-monitor.user.js
// @description  Theo dõi đóng góp KP vào Ancient Wonder của người khác và báo Telegram khi rương sắp bị cướp. Bản viết lại 2.x (tắt bản 1.8.0 khi bật bản này).
// @match        https://*.elvenar.com/game*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @grant        GM_info
// @grant        GM_registerMenuCommand
// @connect      api.telegram.org
// @connect      firebaseio.com
// @connect      firebasedatabase.app
// ==/UserScript==
/* global module, require, AWMain, globalThis */

/* ===== AWM2 tự kiểm bản cài (mã thuần, không phụ thuộc mô-đun nào, không bao giờ ném) ===== */
var __AWM2_SUM = {"n":13739,"len":799625,"h":["d9e04dd4","3e72d6e2","c7849902","62e26452","bc4ff005","28c092d2","a72a9043","8a79880f","143f2772","57674655","13bbd7b8","1ad30b69","07c97074","8d7885c8","2b3d13cd","a36af92e","f07af06b","de886bc7","f4ad165e","db53c454","06f55cdb","90a5e527","a4ed1dc2","4a4f81ab","5e43cb7f","e19bb985","a7e1f7f2","d41bdc3d","b5058b4e","06fb9843","a43f91d5","30ebbf77","006894d7","e15e599d","974b5a16","b7757ff4","d9d02e88","554edf00","aebdbdd5","99ceba71","607c5860","3090105a","21fb6a34","42f847da","fd0d7d7a","2696ef0e","11f53e12","81b77b11","c43703be","048a6451","d8d2660d","be9c020a","bb2a1360","6cfc7351","2f286e4e","093f558b","c400d66d","ad43aa45","bc968227","cdebe6ce","079bade2","ff47936d","c9fe817c","b0935e6d","17129d7b","a21d1e2b","b5cb9039","021c77d2","22d95198"]}; // @@SUM@@
var __awm2St = { res: null, checked: false, err: null };
function __awm2Lines(text) {
  text = String(text);
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  var L = text.replace(/\r\n/g, '\n').split('\n'), i, s;
  for (i = 0; i < L.length; i++) {
    s = L[i].replace(/\s+$/, '');
    // vùng KHÔNG băm: dòng bảng băm, bốn dòng cấu hình Telegram và dòng định danh AW_IDENT (rc27, C72) (bản mồi có token / định danh không được báo lệch)
    if (s.slice(-10) === '// @@' + 'SUM@@' || s.indexOf('/* ===== cấu hình Telegram') === 0 || /^const (?:TELEGRAM_(?:BOT_TOKEN|CHAT_ID|TOPIC_ID)|AW_IDENT) = /.test(s)) s = '';
    L[i] = s;
  }
  return L;
}
function __awm2Fnv(s) {
  var h = 0x811c9dc5, i;
  for (i = 0; i < s.length; i++) {
    h = (h ^ s.charCodeAt(i)) >>> 0;
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return ('00000000' + h.toString(16)).slice(-8);
}
function __awm2Sum(L) {
  var h = [], b;
  for (b = 0; b < L.length; b += 200) h.push(__awm2Fnv(L.slice(b, b + 200).join('\n')));
  return { n: L.length, len: L.join('\n').length, h: h };
}
function __awm2Check(src) {
  var E = __AWM2_SUM, A = __awm2Sum(__awm2Lines(src)), m = Math.max(E.h.length, A.h.length), i;
  for (i = 0; i < m; i++) if (E.h[i] !== A.h[i]) break;
  if (i >= m && A.n === E.n && A.len === E.len) return null;
  var a = i * 200 + 1, d = A.len - E.len;
  return { a: a, b: Math.max(a, Math.min(a + 199, Math.max(E.n, A.n))), sign: d > 0 ? 'thừa' : 'thiếu', n: Math.abs(d) };
}
function __awm2Src() {
  var s;
  try { if (typeof GM_info !== 'undefined' && GM_info) { s = GM_info.scriptSource; if (typeof s === 'string' && s.length) return s; } } catch (e1) { /* bỏ qua */ }
  try { if (typeof GM_info !== 'undefined' && GM_info && GM_info.script) { s = GM_info.script.source; if (typeof s === 'string' && s.length) return s; } } catch (e2) { /* bỏ qua */ }
  return null;
}
function __awm2Health() {
  try {
    if (typeof GM_xmlhttpRequest !== 'function' || typeof GM_getValue !== 'function' || typeof GM_setValue !== 'function') return;
    var tok = TELEGRAM_BOT_TOKEN, chat = TELEGRAM_CHAT_ID, top = typeof TELEGRAM_TOPIC_ID !== 'undefined' ? TELEGRAM_TOPIC_ID : null;
    if (typeof tok !== 'string' || tok.indexOf('__') === 0 || tok.length <= 10 || !chat) {
      // rc25: bản cập nhật công khai không mang bí mật: lấy cấu hình Telegram đã lưu trong Tampermonkey (khóa AWM2_tg)
      try { var sj = JSON.parse(GM_getValue('AWM2_tg', '') || 'null'); if (sj && typeof sj.t === 'string' && sj.c) { tok = sj.t; chat = String(sj.c); top = sj.p === undefined ? null : sj.p; } } catch (e6) { /* bỏ qua */ }
      if (typeof tok !== 'string' || tok.indexOf('__') === 0 || tok.length <= 10 || !chat) return;
    }
    var key = 'AWM2_installWarn', mark = JSON.stringify('2.0.0-rc27');
    if (GM_getValue(key, null) === mark) return;
    var p = { chat_id: chat, text: '🩺 Bản cài bị sửa hoặc dán thiếu, hãy cài lại từ file gốc' };
    if (top !== null && top !== undefined && top !== '') p.message_thread_id = top;
    GM_xmlhttpRequest({
      method: 'POST', url: 'https://api.telegram.org/bot' + tok + '/sendMessage', headers: { 'Content-Type': 'application/json' }, data: JSON.stringify(p), timeout: 30000,
      onload: function (r) { try { var j = JSON.parse(r.responseText); if (j && j.ok === true) GM_setValue(key, mark); } catch (e3) { /* bỏ qua */ } },
      onerror: function () {}, ontimeout: function () {}, onabort: function () {}
    });
  } catch (e4) { /* bỏ qua */ }
}
function __awm2Say(level, m) { try { if (typeof console !== 'undefined') console[level](m); } catch (e0) { /* bỏ qua */ } }
// Chạy MỘT lần ở đầu file (trước mọi mô-đun): so bản cài với bảng băm; lệch → một dòng console + (nếu Telegram dùng được) một tin sức khỏe mỗi phiên bản.
function __awm2Verify() {
  try {
    var src = __awm2Src();
    if (src !== null) { try { __awm2St.res = __awm2Check(src); __awm2St.checked = true; } catch (e5) { __awm2St.checked = false; } }
    var res = __awm2St.res;
    if (res) {
      __awm2Say('error', '[AWM2] Bản cài khác bản gốc ở khoảng dòng ' + res.a + '–' + res.b + ' (' + res.sign + ' ' + res.n + ' ký tự). Cài lại từ file gốc.');
      __awm2Health();
    }
  } catch (e6) { /* không bao giờ ném */ }
}
// Chạy MỘT lần ở cuối file: lỗi tải (nếu có) hoặc dòng khởi động thành công.
function __awm2Fin() {
  try {
    var err = __awm2St.err;
    if (err) {
      var nm = String((err && err.name) || 'Error').replace(/\W/g, '') || 'Error';
      var ms = String(err && err.message !== undefined ? err.message : err).replace(/\d{5,}:[A-Za-z0-9_-]{20,}/g, '[token]').replace(/\s+/g, ' ');
      __awm2Say('error', '[AWM2] Script không tải được: ' + nm + ': ' + ms + '. Bản cài có thể bị thiếu hoặc lẫn ký tự. Cài lại từ file gốc.');
    } else if (typeof AWMain !== 'undefined' && AWMain && AWMain.instance) {
      __awm2Say('log', '[AWM2] 2.0.0-rc27 đã chạy · ' + (!__awm2St.checked ? 'không kiểm được bản cài (trình quản lý script không cấp mã nguồn)' : (__awm2St.res ? 'bản cài không khớp bản gốc' : 'bản cài nguyên vẹn')));
    }
  } catch (e7) { /* không bao giờ ném */ }
}
/* ===== cấu hình Telegram (giữ chỗ, bản --no-secrets) ===== */
const TELEGRAM_BOT_TOKEN = "__TELEGRAM_BOT_TOKEN__";
const TELEGRAM_CHAT_ID = "__TELEGRAM_CHAT_ID__";
const TELEGRAM_TOPIC_ID = null;
const AW_IDENT = null;
__awm2Verify();
try {
/* ===== parse.js ===== */
/* parse.js — tầng phân tích gói AW (SPEC_DATA 1.0 mục 1). Hàm thuần, UMD, không thư viện, không ném lỗi.
 * Quy ước lỗi: parseX(...) trả giá trị hoặc null. Bản có lý do: parseXEx(...) trả {ok, value, reason}
 * (reason là chuỗi mã ngắn, vd 'no_phase'); parseX = parseXEx(...).value. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AWParse = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULTS = { shardValueKp: 15 };

  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function numOr(x, d) { return isNum(x) ? x : d; }
  function cfgOf(cfg) {
    var v = cfg && isNum(cfg.shardValueKp) ? cfg.shardValueKp : DEFAULTS.shardValueKp;
    return { shardValueKp: v };
  }
  function ok(value) { return { ok: true, value: value, reason: null }; }
  function fail(reason) { return { ok: false, value: null, reason: reason }; }
  function levelOf(rawAwId) {
    var m = /_(\d+)$/.exec(String(rawAwId));
    return m ? Number(m[1]) : null;
  }

  // 1.1
  function parseReward(reward, cfg) {
    var c = cfgOf(cfg);
    var out = { kp: 0, shards: 0, value: 0, icon: null, unknown: [], books: [] };
    if (!isObj(reward) || !reward.icon) return out;
    out.icon = reward.icon;
    var list = Array.isArray(reward.rewards) ? reward.rewards : [], bookN = {};
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!isObj(r) || typeof r.subType !== 'string') continue;
      var amount = numOr(r.amount, 0);
      var m = /^INS_KP_AW_(\d+)$/.exec(r.subType);
      if (m) { out.kp += Number(m[1]) * amount; bookN[m[1]] = (bookN[m[1]] || 0) + amount; }
      else if (/_shards$/.test(r.subType)) out.shards += amount;
      else if (out.unknown.indexOf(r.subType) < 0) out.unknown.push(r.subType);
    }
    out.value = out.kp + out.shards * c.shardValueKp;
    Object.keys(bookN).map(Number).sort(function (a, b) { return b - a; }).forEach(function (kp) { if (bookN[kp] !== 0) out.books.push({ kp: kp, n: bookN[kp] }); });
    return out;
  }

  // 1.2
  function parseDetailEx(responseData, myPlayerId, ts, cfg) {
    if (!isObj(responseData)) return fail('not_object');
    var phases = responseData.ancientWonderPhases;
    if (!Array.isArray(phases) || !isObj(phases[0])) return fail('no_phase');
    var phase = phases[0];
    var ent = Array.isArray(responseData.cityEntities) ? responseData.cityEntities[0] : null;
    if (!isObj(ent) || typeof ent.id !== 'string' || !ent.id) return fail('no_city_entity');
    var pi = isObj(responseData.playerInfo) ? responseData.playerInfo : {};
    var ownerId = isNum(pi.player_id) ? pi.player_id : (isNum(phase.playerId) ? phase.playerId : null);
    if (ownerId === null) return fail('no_owner');
    if (!isNum(phase.requiredKnowledgePoints)) return fail('no_required_kp');
    if (!Array.isArray(phase.contributions)) return fail('no_contributions');

    var Q = phase.requiredKnowledgePoints;
    var T = numOr(phase.investedKnowledgePoints, 0);
    var rawAwId = ent.id;
    var level = isNum(ent.level) ? ent.level : levelOf(rawAwId);

    var rows = [], chests = [], owner = null, me = null, emptySlots = 0;
    var unknown = [], rewardByRank = {}, S = 0, sumKp = 0;
    var cons = phase.contributions;
    for (var i = 0; i < cons.length; i++) {
      var row = cons[i];
      if (!isObj(row)) continue;
      var rank = row.rank;
      if (!isNum(rank)) continue;
      var pl = isObj(row.player) ? row.player : {};
      var pid = isNum(pl.player_id) ? pl.player_id : null;
      var kp = numOr(row.knowledgePoints, 0);
      if (rank > 0 && isObj(row.reward) && row.reward.icon) {
        var pr = parseReward(row.reward, cfg);
        if (!(rank in rewardByRank)) { rewardByRank[rank] = pr; S++; }     // RS3-09: hạng trùng không làm S tăng đôi
        for (var u = 0; u < pr.unknown.length; u++) if (unknown.indexOf(pr.unknown[u]) < 0) unknown.push(pr.unknown[u]);
      }
      if (rank < 0) {
        if (!owner) owner = { kp: kp };
        else owner.kp += kp;
        sumKp += kp;
      } else if (rank > 0) {
        if (pid === -3) { emptySlots++; continue; }
        if (pid !== null && pid > 0) {
          rows.push({ rank: rank, playerId: pid, name: typeof pl.name === 'string' ? pl.name : '', kp: kp });
          sumKp += kp;
          if (pid === myPlayerId && !me) me = { rank: rank, kp: kp };
        }
      }
    }
    var V = [0];
    for (var k = 1; k <= S; k++) {
      var p = rewardByRank[k];
      V.push(p ? p.value : 0);
      chests.push(p ? { rank: k, kp: p.kp, shards: p.shards, value: p.value, icon: p.icon, books: p.books }
                    : { rank: k, kp: 0, shards: 0, value: 0, icon: null, books: [] });
    }
    return ok({
      awKey: ownerId + '_' + rawAwId,
      ownerId: ownerId,
      ownerName: typeof pi.name === 'string' ? pi.name : '',
      rawAwId: rawAwId,
      level: level,
      Q: Q, T: T, R: Math.max(0, Q - T),
      S: S, V: V, chests: chests, rows: rows,
      owner: owner, me: me, emptySlots: emptySlots,
      unknownRewards: unknown,
      consistent: sumKp === T,
      ts: ts === undefined ? null : ts
    });
  }
  function parseDetail(responseData, myPlayerId, ts, cfg) { return parseDetailEx(responseData, myPlayerId, ts, cfg).value; }

  // 1.3 — "tôi" là hàng có rank == me.rank (hạng người chơi là duy nhất, FACTS F6)
  function toEngineInput(snapshot) {
    if (!isObj(snapshot) || !Array.isArray(snapshot.rows) || !Array.isArray(snapshot.V)) return null;
    var me = isObj(snapshot.me) ? snapshot.me : null;
    var opps = [];
    for (var i = 0; i < snapshot.rows.length; i++) {
      var r = snapshot.rows[i];
      if (!isObj(r)) continue;     // RS3-07: không ném lỗi khi snapshot có hàng hỏng
      if (me && r.rank === me.rank) continue;
      opps.push({ id: r.playerId, name: r.name, kp: r.kp, aboveMe: me ? r.rank < me.rank : true });
    }
    return { m: me ? me.kp : 0, R: snapshot.R, V: snapshot.V.slice(), opps: opps };
  }

  // 1.4
  function parseContributionsEx(responseData, ts, cfg) {
    if (!Array.isArray(responseData)) return fail('not_array');
    var out = [];
    for (var i = 0; i < responseData.length; i++) {
      var it = responseData[i];
      if (!isObj(it) || !isObj(it.owner) || !isNum(it.owner.player_id) ||
          typeof it.ancientWonderId !== 'string' || !it.ancientWonderId || !isNum(it.requiredKPs)) continue;
      var Q = it.requiredKPs, T = numOr(it.totalInvestedKPs, 0);
      out.push({
        awKey: it.owner.player_id + '_' + it.ancientWonderId,
        ownerId: it.owner.player_id,
        ownerName: typeof it.owner.name === 'string' ? it.owner.name : '',
        rawAwId: it.ancientWonderId,
        m: numOr(it.contributedKPs, 0),
        T: T, Q: Q, R: Math.max(0, Q - T),
        reward: parseReward(it.reward, cfg),
        hasChest: !!(isObj(it.reward) && it.reward.icon),
        ts: ts === undefined ? null : ts
      });
    }
    if (responseData.length > 0 && out.length === 0) return fail('no_valid_item');
    return ok(out);
  }
  function parseContributions(responseData, ts, cfg) { return parseContributionsEx(responseData, ts, cfg).value; }

  // 1.5 — nhận responseData của StartupService.getData (có user_data) hoặc chính user_data
  function parseProfileEx(startupResponseData) {
    if (!isObj(startupResponseData)) return fail('not_object');
    var u = isObj(startupResponseData.user_data) ? startupResponseData.user_data : startupResponseData;
    if (!isNum(u.player_id)) return fail('no_player_id');
    var name = typeof u.user_name === 'string' ? u.user_name : (typeof u.name === 'string' ? u.name : '');
    return ok({ playerId: u.player_id, name: name });
  }
  function parseProfile(d) { return parseProfileEx(d).value; }

  // responseData của InventoryService.updateItems: mảng {subtype, amount}
  function parseInventoryEx(updateItemsResponseData) {
    if (!Array.isArray(updateItemsResponseData)) return fail('not_array');
    var out = {};
    for (var i = 0; i < updateItemsResponseData.length; i++) {
      var it = updateItemsResponseData[i];
      if (!isObj(it) || typeof it.subtype !== 'string' || !isNum(it.amount)) continue;
      var m = /^INS_KP_AW_(\d+)$/.exec(it.subtype);
      if (m) out[Number(m[1])] = it.amount;
    }
    return ok(out);
  }
  function parseInventory(d) { return parseInventoryEx(d).value; }

  // SPEC_POLICY 13.4 — mảnh rune. kind 'startup': rd.resources.resources + rd.resources_cap.resources.broken_shards;
  // kind 'resources': rd.resources. Chỉ nhận khóa *_shards có số nguyên >= 0; không có khóa hợp lệ nào → null.
  function parseResources(responseData, kind) {
    if (!isObj(responseData)) return null;
    var src, cap = null;
    if (kind === 'startup') {
      var a = isObj(responseData.resources) ? responseData.resources : null;
      src = a && isObj(a.resources) ? a.resources : null;
      var c = isObj(responseData.resources_cap) ? responseData.resources_cap : null;
      var cr = c && isObj(c.resources) ? c.resources : null;
      if (cr && Number.isInteger(cr.broken_shards) && cr.broken_shards >= 0) cap = cr.broken_shards;
    } else if (kind === 'resources') {
      src = isObj(responseData.resources) ? responseData.resources : null;
    } else return null;
    if (!src) return null;
    var shards = {}, broken = null, any = false, ks = Object.keys(src);
    for (var i = 0; i < ks.length; i++) {
      var k = ks[i], v = src[k];
      if (!/_shards$/.test(k) || !Number.isInteger(v) || v < 0) continue;
      if (k === 'broken_shards') { broken = v; any = true; continue; }
      var key = k.slice(0, -'_shards'.length);
      if (!key) continue;
      shards[key] = v; any = true;
    }
    if (!any) return null;
    return { shards: shards, broken: broken, brokenCap: cap };
  }

  return {
    DEFAULTS: DEFAULTS,
    parseResources: parseResources,
    parseReward: parseReward,
    parseDetail: parseDetail, parseDetailEx: parseDetailEx,
    toEngineInput: toEngineInput,
    parseContributions: parseContributions, parseContributionsEx: parseContributionsEx,
    parseProfile: parseProfile, parseProfileEx: parseProfileEx,
    parseInventory: parseInventory, parseInventoryEx: parseInventoryEx
  };
}));

/* ===== diff.js ===== */
/* diff.js — so sánh hai snapshot AW (SPEC_DATA 1.0 mục 2). Hàm thuần, UMD, không thư viện, không ném lỗi.
 * Đầu vào: snapshot của parseDetail / phần tử của parseContributions. Đầu vào hỏng hoặc khác awKey -> null. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AWDiff = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULTS = { bigMoveKp: 10 };

  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function tsMs(t) {
    if (isNum(t)) return t;
    if (typeof t === 'string') { var v = Date.parse(t); return isNaN(v) ? null : v; }
    if (t instanceof Date) { var w = t.getTime(); return isNaN(w) ? null : w; }
    return null;
  }
  function dtOf(a, b) {
    var x = tsMs(a), y = tsMs(b);
    return x === null || y === null ? null : y - x;
  }
  function validSnap(s) {
    return isObj(s) && typeof s.awKey === 'string' && isNum(s.Q) && isNum(s.T) && Array.isArray(s.rows) && Array.isArray(s.V);
  }
  function valueAt(s, rank) {
    if (!s.me || rank === null || rank === undefined) return 0;
    if (rank < 1 || rank > s.S) return 0;
    var v = s.V[rank];
    return isNum(v) ? v : 0;
  }
  // id của "tôi" trong snapshot: hàng có rank === me.rank (snapshot không lưu myPlayerId)
  function myIdOf(s) {
    if (!s.me) return null;
    for (var i = 0; i < s.rows.length; i++) if (s.rows[i].rank === s.me.rank) return s.rows[i].playerId;
    return null;
  }

  function diffDetail(prev, curr, cfg) {
    if (!validSnap(prev) || !validSnap(curr)) return null;
    if (prev.awKey !== curr.awKey) return null;
    var bigMoveKp = cfg && isNum(cfg.bigMoveKp) ? cfg.bigMoveKp : DEFAULTS.bigMoveKp;
    var dtMs = dtOf(prev.ts, curr.ts);
    if (curr.Q !== prev.Q || curr.T < prev.T) return { reset: true, awKey: curr.awKey, dtMs: dtMs };

    var prevMe = prev.me || null, currMe = curr.me || null;
    var myCurrId = myIdOf(curr), myPrevId = myIdOf(prev);
    var myId = myCurrId !== null ? myCurrId : myPrevId;

    var byId = {}, order = [], i, r;
    for (i = 0; i < curr.rows.length; i++) {
      r = curr.rows[i];
      if (!(r.playerId in byId)) { byId[r.playerId] = { id: r.playerId, name: r.name, kpPrev: 0, kpCurr: r.kp, rankPrev: null, rankCurr: r.rank }; order.push(r.playerId); }
    }
    for (i = 0; i < prev.rows.length; i++) {
      r = prev.rows[i];
      var e = byId[r.playerId];
      if (!e) { e = byId[r.playerId] = { id: r.playerId, name: r.name, kpPrev: 0, kpCurr: 0, rankPrev: null, rankCurr: null }; order.push(r.playerId); }
      e.kpPrev = r.kp; e.rankPrev = r.rank;
    }
    var players = [], othersDelta = 0;
    for (i = 0; i < order.length; i++) {
      var p = byId[order[i]];
      p.delta = p.kpCurr - p.kpPrev;
      p.isNew = p.rankPrev === null;
      p.gone = p.rankCurr === null;
      p.isMe = p.id === myId;
      if (!p.isMe) othersDelta += p.delta;
      players.push({ id: p.id, name: p.name, kpPrev: p.kpPrev, kpCurr: p.kpCurr, delta: p.delta,
        rankPrev: p.rankPrev, rankCurr: p.rankCurr, isNew: p.isNew, gone: p.gone, isMe: p.isMe });
    }
    var ownerDelta = (curr.owner ? curr.owner.kp : 0) - (prev.owner ? prev.owner.kp : 0);
    var myDelta = (currMe ? currMe.kp : 0) - (prevMe ? prevMe.kp : 0);

    var me = {
      kpPrev: prevMe ? prevMe.kp : 0, kpCurr: currMe ? currMe.kp : 0,
      rankPrev: prevMe ? prevMe.rank : null, rankCurr: currMe ? currMe.rank : null,
      valuePrev: valueAt(prev, prevMe ? prevMe.rank : null),
      valueCurr: valueAt(curr, currMe ? currMe.rank : null)
    };
    me.lostValue = Math.max(0, me.valuePrev - me.valueCurr);

    var overtakers = [], bigMoves = [];
    for (i = 0; i < players.length; i++) {
      var q = players[i];
      if (q.isMe) continue;
      if (q.delta >= bigMoveKp) bigMoves.push(q);
      // vượt: hiện đứng trên tôi, trước đó không đứng trên tôi. Tôi vắng ở một trong hai bảng -> không có vượt.
      if (me.rankCurr !== null && me.rankPrev !== null && q.rankCurr !== null && q.rankCurr < me.rankCurr &&
          (q.rankPrev === null || q.rankPrev > me.rankPrev)) {
        overtakers.push({ id: q.id, name: q.name, kpPrev: q.kpPrev, kpCurr: q.kpCurr, delta: q.delta,
          rankPrev: q.rankPrev, rankCurr: q.rankCurr, isNew: q.isNew, gone: q.gone, isMe: false,
          leadOverMe: q.kpCurr - me.kpCurr });
      }
    }
    return {
      reset: false, awKey: curr.awKey, dtMs: dtMs,
      R: { prev: prev.R, curr: curr.R }, dT: curr.T - prev.T,
      ownerDelta: ownerDelta, myDelta: myDelta, othersDelta: othersDelta,
      me: me, players: players, overtakers: overtakers, bigMoves: bigMoves
    };
  }

  function validItem(x) { return isObj(x) && typeof x.awKey === 'string' && isNum(x.Q) && isNum(x.T); }
  function itemValue(x) { return isObj(x.reward) && isNum(x.reward.value) ? x.reward.value : 0; }

  function diffContrib(prevItem, currItem) {
    if (!validItem(prevItem) || !validItem(currItem) || prevItem.awKey !== currItem.awKey) return null;
    var reset = currItem.Q !== prevItem.Q || currItem.T < prevItem.T;
    var vp = itemValue(prevItem), vc = itemValue(currItem);
    var mp = isNum(prevItem.m) ? prevItem.m : 0, mc = isNum(currItem.m) ? currItem.m : 0;
    return {
      reset: reset,
      dT: currItem.T - prevItem.T,
      dm: mc - mp,
      RPrev: isNum(prevItem.R) ? prevItem.R : Math.max(0, prevItem.Q - prevItem.T),
      RCurr: isNum(currItem.R) ? currItem.R : Math.max(0, currItem.Q - currItem.T),
      valuePrev: vp, valueCurr: vc,
      chestDrop: !reset && vc < vp,
      lostChest: !reset && !!prevItem.hasChest && !currItem.hasChest
    };
  }

  return { DEFAULTS: DEFAULTS, diffDetail: diffDetail, diffContrib: diffContrib };
}));
/* ===== cầu nối tên toàn cục (rc9) ===== */
(function () { try { var g = typeof globalThis !== 'undefined' ? globalThis : null, s = typeof self !== 'undefined' ? self : null; if (!g || !s || g === s) return; ['AWParse', 'AWDiff', 'AWRelay'].forEach(function (n) { try { if (!g[n] && s[n]) g[n] = s[n]; else if (!s[n] && g[n]) s[n] = g[n]; } catch (e) { /* bỏ qua */ } }); } catch (e) { /* bỏ qua */ } }());

/* ===== engine.js ===== */
/*!
 * AWEngine v4 — lõi tính toán cọc KP cho Ancient Wonder (Elvenar).
 * Cài đặt theo docs/SPEC_ENGINE_V4.md (đặc tả 4.4), mục 1–8.
 * Hàm thuần, tất định, không sửa đầu vào, không phụ thuộc DOM/GM_*, không thư viện ngoài.
 * UMD: module.exports trên Node, biến toàn cục AWEngine trên trình duyệt.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.AWEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var VERSION = '4.4.0';

  /** Mục 1 đặc tả. */
  var DEFAULTS = Object.freeze({
    tieDelta: 1,
    minNetKp: 3,
    riskMarginPct: 0.15,
    tolKp: 5,
    tolUnresponsiveKp: 10,
    outsiderTolBonusKp: 5,
    insuranceMaxPremiumKp: 5,
    capX: null,
    forecastSpanKp: 300,
    windows: true
  });

  /** Tên hiển thị của ứng viên "người ngoài" (đặc tả không quy định tên). */
  var OUTSIDER_NAME = 'Người ngoài';

  // ---------------------------------------------------------------------------
  // Chuẩn hóa đầu vào (không sửa đối tượng của người gọi)
  // ---------------------------------------------------------------------------

  function num(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : 0;
  }

  function nonNegInt(v) {
    var n = Math.floor(num(v));
    return n > 0 ? n : 0;
  }

  function mergeCfg(cfg) {
    var src = (cfg && typeof cfg === 'object') ? cfg : {};
    var out = {};
    for (var key in DEFAULTS) {
      out[key] = (src[key] === undefined) ? DEFAULTS[key] : src[key];
    }
    return out;
  }

  /**
   * Ngữ cảnh một AW: bản sao đã chuẩn hóa của input + cfg.
   * m == 0: mọi opp coi như aboveMe = true, r0 = S + 1 (mục 2).
   * sorted: opps theo kp giảm dần, hòa thì giữ thứ tự đầu vào (ổn định).
   */
  function makeCtx(input, cfg) {
    var inp = (input && typeof input === 'object') ? input : {};
    var c = mergeCfg(cfg);
    var m = nonNegInt(inp.m);
    var R = nonNegInt(inp.R);
    var vSrc = Array.isArray(inp.V) ? inp.V : [0];
    var S = Math.max(0, vSrc.length - 1);
    var V = new Array(S + 2);
    var k;
    V[0] = 0;
    for (k = 1; k <= S; k++) V[k] = num(vSrc[k]);
    V[S + 1] = 0;
    // sufMax[k] = max(val(k..S+1)); chặn trên giá trị khi biết hạng tốt nhất còn với tới.
    var sufMax = new Array(S + 2);
    sufMax[S + 1] = 0;
    for (k = S; k >= 1; k--) sufMax[k] = Math.max(V[k], sufMax[k + 1]);
    sufMax[0] = sufMax[S >= 1 ? 1 : S + 1];

    var oSrc = Array.isArray(inp.opps) ? inp.opps : [];
    var opps = [];
    var nAbove = 0;
    for (var i = 0; i < oSrc.length; i++) {
      var o = (oSrc[i] && typeof oSrc[i] === 'object') ? oSrc[i] : {};
      var above = (m === 0) ? true : !!o.aboveMe;
      if (above) nAbove++;
      var tb = num(o.tolBonus);
      opps.push({ id: o.id, name: o.name, kp: num(o.kp), aboveMe: above, tolBonus: tb > 0 ? tb : 0, idx: i });
    }
    var sorted = opps.slice().sort(function (p, q) {
      return (q.kp - p.kp) || (p.idx - q.idx);
    });
    var capRaw = (c.capX === null || c.capX === undefined) ? V[1] : c.capX;
    var capX = (typeof capRaw === 'number' && !isNaN(capRaw)) ? capRaw : 0;

    return {
      m: m, R: R, V: V, S: S, sufMax: sufMax, opps: opps, sorted: sorted,
      r0: (m === 0) ? S + 1 : 1 + nAbove,
      delta: num(c.tieDelta),
      minNet: num(c.minNetKp),
      riskPctInt: Math.round(num(c.riskMarginPct) * 100), // [4.4] phần trăm nguyên
      tolR: num(c.tolKp),
      tolU: num(c.tolUnresponsiveKp),
      outBonus: num(c.outsiderTolBonusKp),
      premium: num(c.insuranceMaxPremiumKp),
      capX: capX,
      span: nonNegInt(c.forecastSpanKp),
      windows: c.windows !== false
    };
  }

  function withR(ctx, R) {
    var o = {};
    for (var k in ctx) o[k] = ctx[k];
    o.R = R;
    return o;
  }

  /** val(k) = V[k] nếu 1 <= k <= S, ngược lại 0. */
  function val(ctx, k) {
    return (k >= 1 && k <= ctx.S) ? ctx.V[k] : 0;
  }

  function xMaxFor(ctx) {
    var lim = Math.floor(Math.min(ctx.R, ctx.capX));
    return lim > 0 ? lim : 0;
  }

  function isUnresp(mode) { return mode === 'UNRESPONSIVE'; }

  // ---------------------------------------------------------------------------
  // Mục 2: thứ hạng và chi phí vượt
  // ---------------------------------------------------------------------------

  function aboveAfterCtx(ctx, o, x) {
    if (x === 0) return o.aboveMe;
    return o.aboveMe && (o.kp + ctx.delta > ctx.m + x);
  }

  /** r(x). M == 0 thì S + 1. Giá trị thô, có thể lớn hơn S + 1. */
  function rankAtCtx(ctx, x) {
    if (ctx.m + x === 0) return ctx.S + 1;
    var n = 0;
    for (var i = 0; i < ctx.opps.length; i++) if (aboveAfterCtx(ctx, ctx.opps[i], x)) n++;
    return 1 + n;
  }

  function passCostCtx(ctx, o, x) {
    var M = ctx.m + x;
    if (o === null) return M + ctx.delta;
    return aboveAfterCtx(ctx, o, x) ? 0 : (M + ctx.delta - o.kp);
  }

  // ---------------------------------------------------------------------------
  // Mục 3: bảo đảm tuyệt đối
  // ---------------------------------------------------------------------------

  /**
   * Tổng tích lũy C[0..K] tại x: C[k] = tổng k chi phí passCost nhỏ nhất trên opps ∪ (vô hạn người ngoài).
   */
  function prefixCosts(ctx, x, K) {
    var M = ctx.m + x;
    var out = M + ctx.delta;
    var oc = [];
    for (var i = 0; i < ctx.opps.length; i++) oc.push(passCostCtx(ctx, ctx.opps[i], x));
    oc.sort(function (a, b) { return a - b; });
    var C = new Array(K + 1);
    C[0] = 0;
    var p = 0;
    for (var k = 1; k <= K; k++) {
      var c;
      if (p < oc.length && oc[p] <= out) { c = oc[p]; p++; } else { c = out; }
      C[k] = C[k - 1] + c;
    }
    return C;
  }

  function absFloorCtx(ctx, x) {
    var S = ctx.S;
    if (ctx.m + x === 0) return S + 1;
    if (S === 0) return 1;
    // Không dựng mảng tổng tích lũy: duyệt chi phí nhỏ nhất theo thứ tự tăng (chèn sắp xếp, n nhỏ).
    var M = ctx.m + x;
    var out = M + ctx.delta;
    var rho = ctx.R - x;
    var oc = [];
    for (var i = 0; i < ctx.opps.length; i++) {
      var c0 = passCostCtx(ctx, ctx.opps[i], x);
      var j = oc.length;
      oc.push(c0);
      while (j > 0 && oc[j - 1] > c0) { oc[j] = oc[j - 1]; j--; }
      oc[j] = c0;
    }
    var sum = 0, p = 0;
    for (var k = 1; k <= S; k++) {
      var c;
      if (p < oc.length && oc[p] <= out) { c = oc[p]; p++; } else { c = out; }
      sum += c;
      if (sum > rho) return k;
    }
    return S + 1;
  }

  /** Bảng lockKp(k) cho k = 1..K [4.2]: L[k] = min{x in 0..R : absFloor(x) <= k} hoặc null. */
  function lockTableCtx(ctx, K) {
    var L = new Array(K + 1);
    var k;
    for (k = 0; k <= K; k++) L[k] = null;
    var remaining = K;
    for (var x = 0; x <= ctx.R && remaining > 0; x++) {
      var g = absFloorCtx(ctx, x); // M == 0 cho S + 1 nên không bao giờ nhận x đó với k <= S
      for (k = Math.max(1, g); k <= K; k++) {
        if (L[k] === null) { L[k] = x; remaining--; }
      }
    }
    return L;
  }

  // ---------------------------------------------------------------------------
  // Mục 4: mô phỏng kẻ cướp lý trí
  // ---------------------------------------------------------------------------

  /** Chia opps sau khi nạp x thành above (kp giảm dần) và below (kp giảm dần, ổn định). */
  function splitAt(ctx, x) {
    var above = [];
    var below = [];
    for (var i = 0; i < ctx.sorted.length; i++) {
      var o = ctx.sorted[i];
      if (aboveAfterCtx(ctx, o, x)) above.push(o.kp); else below.push(o);
    }
    return { above: above, below: below };
  }

  /**
   * Đánh giá cặp (ứng viên c, mục tiêu j) tại trạng thái hiện tại.
   * T = ngưỡng điểm của hạng j; a = kp của c; provoked = c thuộc tập provoked.
   */
  function pairEval(ctx, M, rho, r, T, j, a, altRank, unresp, provoked) {
    var delta = ctx.delta;
    var pass = T + delta - a;
    var lock = Math.max(pass, Math.floor((rho + T - a - delta) / 2) + 1);
    var usePass = unresp || (j === r && provoked);
    var cost = usePass ? pass : lock;
    return {
      pass: pass,
      lock: lock,
      cost: cost,
      kind: usePass ? 'pass' : 'lock',
      feasible: cost <= rho,
      gain: val(ctx, j) - val(ctx, altRank) - cost
    };
  }

  /**
   * Mô phỏng mục 4 tại x. Trả {rank (= min(r, S+1) sau mô phỏng), steps}.
   * Chưa lấy min với absFloor.
   */
  function simulateCtx(ctx, x, unresp, wantSteps) {
    var S = ctx.S;
    var M = ctx.m + x;
    var steps = [];
    if (M === 0) return { rank: S + 1, steps: steps };
    var rho = ctx.R - x;
    var sp = splitAt(ctx, x);
    var above = sp.above;
    var below = sp.below;
    var r = 1 + above.length;
    var tol = unresp ? ctx.tolU : ctx.tolR;

    while (r <= S) {
      var pickCi = -1, pickJ = 0, pickCost = 0, pickGain = 0, pickPass = false;
      for (var ci = 0; ci <= below.length; ci++) {
        var isOut = (ci === below.length);
        var o = isOut ? null : below[ci];
        var a = isOut ? 0 : o.kp;
        var bonus = isOut ? ctx.outBonus : o.tolBonus;
        var provoked = isOut ? false : o.aboveMe; // x > 0 và aboveMe ban đầu = true: vừa bị tôi vượt
        var altRank = r + 1 + ci;
        for (var j = 1; j <= r; j++) {
          var T = (j === r) ? M : above[j - 1];
          // Nội tuyến của pairEval (không cấp phát đối tượng) vì đây là vòng lặp nóng.
          var pass = T + ctx.delta - a;
          var usePass = unresp || (j === r && provoked);
          var cost;
          if (usePass) cost = pass;
          else {
            var lk = Math.floor((rho + T - a - ctx.delta) / 2) + 1;
            cost = lk > pass ? lk : pass;
          }
          if (cost > rho) continue;
          var gain = val(ctx, j) - val(ctx, altRank) - cost;
          if (gain < -(tol + bonus)) continue;
          // Thứ tự ưu tiên: gain lớn, cost nhỏ, j lớn; hòa hết thì ứng viên đến trước (người ngoài cuối) giữ nguyên.
          if (pickCi < 0 ||
              gain > pickGain ||
              (gain === pickGain && (cost < pickCost || (cost === pickCost && j > pickJ)))) {
            pickCi = ci; pickJ = j; pickCost = cost; pickGain = gain; pickPass = usePass;
          }
        }
      }
      if (pickCi < 0) break;
      var pIsOut = (pickCi === below.length);
      var pO = pIsOut ? null : below[pickCi];
      var pA = pIsOut ? 0 : pO.kp;
      if (wantSteps) {
        steps.push({
          name: pIsOut ? OUTSIDER_NAME : pO.name,
          id: pIsOut ? null : pO.id,
          outsider: pIsOut,
          targetRank: pickJ,
          cost: pickCost,
          gain: pickGain,
          fromRank: r,
          kind: pickPass ? 'pass' : 'lock'
        });
      }
      rho -= pickCost;
      above.splice(pickJ - 1, 0, pA + pickCost);
      if (!pIsOut) below.splice(pickCi, 1);
      r += 1;
    }
    return { rank: r > S ? S + 1 : r, steps: steps };
  }

  /** floor_g(x) = min(min(r, S+1), absFloor(x)); M == 0 thì S + 1. */
  function floorGCtx(ctx, x, unresp) {
    var S = ctx.S;
    if (ctx.m + x === 0) return S + 1;
    var g = absFloorCtx(ctx, x);
    // Mô phỏng chỉ làm hạng xấu đi từ r(x): nếu g <= min(r(x), S+1) thì min(sim, g) = g, khỏi mô phỏng.
    if (g <= Math.min(rankAtCtx(ctx, x), S + 1)) return g;
    var sim = simulateCtx(ctx, x, unresp).rank;
    return sim < g ? sim : g;
  }

  /** Mối đe dọa tại x = 0 (mục 5, threats). */
  function threatsCtx(ctx, unresp) {
    var S = ctx.S;
    var M = ctx.m;
    if (M === 0 || ctx.r0 > S) return [];
    var rho = ctx.R;
    var sp = splitAt(ctx, 0);
    var above = sp.above;
    var below = sp.below;
    var r = 1 + above.length;
    var tol = unresp ? ctx.tolU : ctx.tolR;
    var out = [];
    for (var ci = 0; ci <= below.length; ci++) {
      var isOut = (ci === below.length);
      var o = isOut ? null : below[ci];
      var a = isOut ? 0 : o.kp;
      var bonus = isOut ? ctx.outBonus : o.tolBonus;
      var altRank = r + 1 + ci;
      var pick = null;
      for (var j = 1; j <= r; j++) {
        var T = (j === r) ? M : above[j - 1];
        var e = pairEval(ctx, M, rho, r, T, j, a, altRank, unresp, false);
        // Ưu tiên cặp khả thi; trong cùng nhóm: gain lớn, cost nhỏ, j lớn.
        var better = pick === null ||
          (e.feasible && !pick.feasible) ||
          (e.feasible === pick.feasible &&
            (e.gain > pick.gain || (e.gain === pick.gain && (e.cost < pick.cost || (e.cost === pick.cost && j > pick.j)))));
        if (better) pick = { j: j, pass: e.pass, lock: e.lock, cost: e.cost, kind: e.kind, feasible: e.feasible, gain: e.gain };
      }
      out.push({
        name: isOut ? OUTSIDER_NAME : o.name,
        kp: a,
        targetRank: pick.j,
        collateral: pick.j < ctx.r0,
        passKp: pick.pass,
        lockKp: pick.lock,
        cost: pick.cost,
        kind: pick.kind,
        feasible: pick.feasible,
        gain: pick.gain,
        wouldAttack: pick.feasible && pick.gain >= -(tol + bonus),
        _ci: ci
      });
    }
    out.sort(function (p, q) { return (q.gain - p.gain) || (p._ci - q._ci); });
    out = out.slice(0, 3);
    for (var t = 0; t < out.length; t++) delete out[t]._ci;
    return out;
  }

  // ---------------------------------------------------------------------------
  // Mục 5: phương án và tối ưu
  // ---------------------------------------------------------------------------

  /** [4.4] biên rủi ro = ceil(pct * x / 100), pct nguyên (Math.round(riskMarginPct * 100)), x nguyên: không epsilon, không nhân số thực. */
  function riskMargin(ctx, x) {
    return Math.ceil(ctx.riskPctInt * x / 100);
  }

  /** [4.3] x được chấp nhận: x == 0 hoặc net >= minNetKp + (bảo đảm ? 0 : ceil(riskMarginPct * x)). */
  function acceptedNet(ctx, x, net, guaranteed) {
    if (x === 0) return true;
    var margin = guaranteed ? 0 : riskMargin(ctx, x);
    return net >= ctx.minNet + margin;
  }

  /** Nhãn loại [4.3]: NONE xét trước; r bị chặn ở S + 1 trong mọi phép so. */
  function classify(ctx, x, r, f, g) {
    if (x === 0) return 'HOLD';
    if (f === ctx.S + 1) return 'NONE'; // [4.3]
    var rc = r > ctx.S + 1 ? ctx.S + 1 : r; // [4.3] r bị chặn ở S + 1 cho mọi phép so, kể cả r < r0
    if (f === rc) {
      if (g === rc) return (rc < ctx.r0) ? 'UPGRADE_LOCK' : 'LOCK';
      return (rc < ctx.r0) ? 'JUMP' : 'DETER';
    }
    return (g === f) ? 'FLOOR_LOCK' : 'FLOOR_DETER';
  }

  /** Bảng r, absFloor, floor_g, value_g, valueAbs cho x = 0..xMax. */
  function buildTable(ctx, unresp) {
    var xMax = xMaxFor(ctx);
    var t = { xMax: xMax, r: [], g: [], f: [], vG: [], vA: [] };
    for (var x = 0; x <= xMax; x++) {
      var g = absFloorCtx(ctx, x);
      var f;
      if (ctx.m + x === 0) f = ctx.S + 1;
      else { var sim = simulateCtx(ctx, x, unresp).rank; f = sim < g ? sim : g; }
      t.r.push(rankAtCtx(ctx, x));
      t.g.push(g);
      t.f.push(f);
      t.vG.push(val(ctx, f) - x);
      t.vA.push(val(ctx, g) - x);
    }
    return t;
  }

  function argmax(arr, n) {
    var bx = 0;
    for (var x = 1; x <= n; x++) if (arr[x] > arr[bx]) bx = x;
    return bx;
  }

  function makeOption(ctx, t, x, useAbs, netOverride) {
    var f = t.f[x];
    var g = t.g[x];
    var value = useAbs ? t.vA[x] : t.vG[x];
    var base = useAbs ? t.vA[0] : t.vG[0];
    return {
      type: classify(ctx, x, t.r[x], f, g),
      x: x,
      M: ctx.m + x,
      rankAfter: t.r[x],
      floor: f,
      absFloor: g,
      value: value,
      net: (netOverride === undefined) ? value - base : netOverride,
      guaranteed: g === f,
      cap: val(ctx, f) - val(ctx, t.f[0]),
      valueG: t.vG[x],
      valueAbs: t.vA[x]
    };
  }

  /**
   * `best` (mục 5) dùng cho dự báo cửa sổ: cùng định nghĩa với bảng đầy đủ nhưng bỏ qua x
   * mà chặn trên giá trị không thể vượt giá trị tốt nhất đang có (floor >= min(r(x), absFloor(x))).
   */
  function bestCtx(ctx, unresp) {
    var S = ctx.S;
    var xMax = xMaxFor(ctx);
    var f0 = floorGCtx(ctx, 0, unresp);
    var v0 = val(ctx, f0);
    var bx = 0, bv = v0, bf = f0;
    var vTop = ctx.sufMax[S >= 1 ? 1 : S + 1]; // max val(k) trên mọi hạng
    for (var x = 1; x <= xMax; x++) {
      // P-A: value_g(x) <= vTop - x; x được chấp nhận cần value_g(x) - v0 >= minNet. Vế trái giảm theo x nên dừng cả vòng.
      if (vTop - x - v0 < ctx.minNet) break;
      var rc = Math.min(rankAtCtx(ctx, x), S + 1);
      var g = absFloorCtx(ctx, x);
      // P-B: floor_g(x) >= lb nên value_g(x) <= ub = sufMax[lb] - x.
      var ub = ctx.sufMax[Math.min(rc, g)] - x;
      if (ub <= bv) continue;                 // không thể vượt best hiện có (hòa thì x nhỏ hơn đã thắng)
      if (ub - v0 < ctx.minNet) continue;     // không thể đạt minNetKp
      // P-C: nếu valueAbs(x) - v0 < minNetKp thì x không thể được chấp nhận khi bảo đảm
      // (bảo đảm => value_g = valueAbs), nên chỉ được chấp nhận khi không bảo đảm: cần net >= minNet + biên rủi ro.
      if (val(ctx, g) - x - v0 < ctx.minNet &&
          ub - v0 < ctx.minNet + riskMargin(ctx, x)) continue;
      var f = floorGCtx(ctx, x, unresp);
      var v = val(ctx, f) - x;
      if (v > bv && acceptedNet(ctx, x, v - v0, g === f)) { bv = v; bx = x; bf = f; }
    }
    var r = rankAtCtx(ctx, bx);
    return { x: bx, r: r, f: bf, g: absFloorCtx(ctx, bx), value: bv, net: bv - v0 };
  }

  // ---------------------------------------------------------------------------
  // Mục 6: dự báo cửa sổ
  // ---------------------------------------------------------------------------

  function enemyWindowCtx(ctx, unresp) {
    if (ctx.r0 > ctx.S) return null;
    var dMax = Math.min(ctx.R, ctx.span);
    for (var d = 0; d <= dMax; d++) {
      var c2 = withR(ctx, ctx.R - d);
      if (floorGCtx(c2, 0, unresp) > ctx.r0) return { kpUntilExposed: d, atR: ctx.R - d };
    }
    return null;
  }

  function myWindowCtx(ctx, unresp) {
    var dMax = Math.min(ctx.R, ctx.span);
    for (var d = 0; d <= dMax; d++) {
      var c2 = withR(ctx, ctx.R - d);
      var b = bestCtx(c2, unresp);
      if (b.x === 0) continue;
      var type = classify(c2, b.x, b.r, b.f, b.g);
      if (type === 'UPGRADE_LOCK' || type === 'JUMP') {
        return { kpUntilOpen: d, atR: ctx.R - d, x: b.x, rankAfter: b.r, net: b.net };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Mục 5: thang cọc
  // ---------------------------------------------------------------------------

  function ladderCtx(ctx) {
    var res = { xC: null, xB: null, xA: null };
    var S = ctx.S;
    var r0 = ctx.r0;
    if (r0 > S) return res;
    res.xA = lockTableCtx(ctx, r0)[r0];
    var xB = null, xR = null;
    for (var x = 0; x <= ctx.R && (xB === null || xR === null); x++) {
      if (xB === null && floorGCtx(ctx, x, true) <= r0) xB = x;
      if (xR === null && floorGCtx(ctx, x, false) <= r0) xR = x;
    }
    res.xB = xB;
    res.xC = (xB === null) ? xR : (xR === null ? xB : Math.min(xB, xR));
    return res;
  }

  // ---------------------------------------------------------------------------
  // Mục 8: evaluate
  // ---------------------------------------------------------------------------

  function evaluate(input, regime, cfg) {
    var ctx = makeCtx(input, cfg);
    var mode = (regime === 'UNRESPONSIVE') ? 'UNRESPONSIVE' : 'RESPONSIVE';
    var unresp = isUnresp(mode);
    var S = ctx.S;
    var r0 = ctx.r0;
    var t = buildTable(ctx, unresp);
    var xMax = t.xMax;

    // best
    var bx = 0;
    for (var xx = 1; xx <= xMax; xx++) {
      if (t.vG[xx] > t.vG[bx] && acceptedNet(ctx, xx, t.vG[xx] - t.vG[0], t.g[xx] === t.f[xx])) bx = xx;
    }
    var best = makeOption(ctx, t, bx, false);
    // insurance
    var ix = argmax(t.vA, xMax);
    var insurance = makeOption(ctx, t, ix, true);
    // recommended
    var recommended = (insurance.x > 0 && insurance.net >= ctx.minNet && (t.vG[bx] - t.vA[ix]) <= ctx.premium) ? insurance : best;

    // alternatives [4.3]: chỉ x > 0 được chấp nhận; mỗi loại giữ value_g lớn nhất (hòa: x nhỏ); bỏ loại trùng best;
    // sắp net giảm dần (hòa net: x nhỏ hơn, rồi tên nhãn theo bảng chữ cái); tối đa 3.
    var reps = {};
    for (var x = 1; x <= xMax; x++) {
      if (!acceptedNet(ctx, x, t.vG[x] - t.vG[0], t.g[x] === t.f[x])) continue;
      var ty = classify(ctx, x, t.r[x], t.f[x], t.g[x]);
      if (!reps[ty] || t.vG[x] > t.vG[reps[ty].x]) reps[ty] = { x: x, type: ty };
    }
    var altList = [];
    for (var key in reps) if (key !== best.type) altList.push({ x: reps[key].x, nv: t.vG[reps[key].x] - t.vG[0], type: key });
    altList.sort(function (p, q) { return (q.nv - p.nv) || (p.x - q.x) || (p.type < q.type ? -1 : (p.type > q.type ? 1 : 0)); }); // [4.3] hòa net: x nhỏ, rồi tên nhãn
    var alternatives = [];
    for (var a = 0; a < altList.length && a < 3; a++) alternatives.push(makeOption(ctx, t, altList[a].x, false));

    var lockT = lockTableCtx(ctx, S);
    var locks = {};
    for (var k = 1; k <= S; k++) locks[k] = lockT[k];

    var floor0 = t.f[0];
    var sim0 = simulateCtx(ctx, 0, unresp, true);
    var recSteps = (recommended.x === 0) ? sim0.steps : simulateCtx(ctx, recommended.x, unresp, true).steps;

    return {
      version: VERSION,
      r0: r0,
      S: S,
      regime: mode,
      absFloor0: t.g[0],
      floor0: floor0,
      holdValue: val(ctx, floor0),
      atRisk: val(ctx, r0) - val(ctx, floor0),
      secured: r0 <= S && locks[r0] === 0,
      locks: locks,
      ladder: ladderCtx(ctx),
      threats: threatsCtx(ctx, unresp),
      attackSteps: sim0.steps,
      attackStepsRecommended: recSteps,
      best: best,
      insurance: insurance,
      recommended: recommended,
      alternatives: alternatives,
      enemyWindow: ctx.windows ? enemyWindowCtx(ctx, unresp) : null,
      myWindow: ctx.windows ? myWindowCtx(ctx, unresp) : null
    };
  }

  // ---------------------------------------------------------------------------
  // Hàm con xuất ra để kiểm thử. Quy ước: (input, ..., cfg), cfg thiếu khóa thì lấy DEFAULTS.
  // ---------------------------------------------------------------------------

  /** r(x): thô (có thể > S + 1); M == 0 thì S + 1. */
  function rankAfter(input, x, cfg) {
    return rankAtCtx(makeCtx(input, cfg), x);
  }

  /**
   * passCost(input, o, x, cfg). o = chỉ số trong input.opps, hoặc đối tượng opp
   * (dùng kp/aboveMe của chính nó; m == 0 thì aboveMe coi là true), hoặc null/'outsider' = người ngoài.
   */
  function passCost(input, o, x, cfg) {
    var ctx = makeCtx(input, cfg);
    var opp = null;
    if (typeof o === 'number') {
      opp = ctx.opps[o] || null;
    } else if (o && typeof o === 'object') {
      opp = { kp: num(o.kp), aboveMe: (ctx.m === 0) ? true : !!o.aboveMe };
    }
    return passCostCtx(ctx, opp, x);
  }

  /** advCost(input, k, x, cfg) = C_k(x). */
  function advCost(input, k, x, cfg) {
    var ctx = makeCtx(input, cfg);
    var K = Math.max(0, Math.floor(num(k)));
    return prefixCosts(ctx, x, K)[K];
  }

  function absFloor(input, x, cfg) {
    return absFloorCtx(makeCtx(input, cfg), x);
  }

  /** lockKp(input, k, cfg): x nhỏ nhất trong 0..R (M > 0) với C_k(x) > R − x, hoặc null. */
  function lockKp(input, k, cfg) {
    var K = Math.floor(num(k));
    if (K < 1 || K > makeCtx(input, cfg).S) return null; // [4.3] chỉ k in 1..S
    return lockTableCtx(makeCtx(input, cfg), K)[K];
  }

  /**
   * floorSim(input, x, mode, cfg) =>
   *   { floor: floor_g(x) = min(sim, absFloor), simRank: min(r_cuối, S+1), absFloor, rankAfter: r(x),
   *     attackSteps: [{name, id, outsider, targetRank, cost, gain, fromRank, kind}] }
   */
  function floorSim(input, x, mode, cfg) {
    var ctx = makeCtx(input, cfg);
    var un = isUnresp(mode);
    var g = absFloorCtx(ctx, x);
    var sim = simulateCtx(ctx, x, un, true);
    var f = (ctx.m + x === 0) ? ctx.S + 1 : Math.min(sim.rank, g);
    return { floor: f, simRank: sim.rank, absFloor: g, rankAfter: rankAtCtx(ctx, x), attackSteps: sim.steps };
  }

  function valueG(input, x, mode, cfg) {
    var ctx = makeCtx(input, cfg);
    return val(ctx, floorGCtx(ctx, x, isUnresp(mode))) - x;
  }

  function valueAbs(input, x, cfg) {
    var ctx = makeCtx(input, cfg);
    return val(ctx, absFloorCtx(ctx, x)) - x;
  }

  /** Mục 7. Gọi lockKp, không có công thức đóng riêng. delta = tieDelta. */
  function conservativeLockRank1(m, totalKp, R, delta) {
    var othersMax = Math.max(0, num(totalKp) - num(m));
    var opps = othersMax > 0 ? [{ id: 'others', name: 'others', kp: othersMax, aboveMe: othersMax >= num(m) }] : [];
    return lockKp({ m: m, R: R, V: [0, 0], opps: opps }, 1, { tieDelta: delta === undefined ? DEFAULTS.tieDelta : delta });
  }

  return {
    VERSION: VERSION,
    DEFAULTS: DEFAULTS,
    evaluate: function (input, regime, cfg) {
      return evaluate(input, regime === undefined ? 'RESPONSIVE' : regime, cfg === undefined ? DEFAULTS : cfg);
    },
    enemyWindow: function (input, regime, cfg) {
      return enemyWindowCtx(makeCtx(input, cfg === undefined ? DEFAULTS : cfg), regime === 'UNRESPONSIVE');
    },
    myWindow: function (input, regime, cfg) {
      return myWindowCtx(makeCtx(input, cfg === undefined ? DEFAULTS : cfg), regime === 'UNRESPONSIVE');
    },
    rankAfter: rankAfter,
    passCost: passCost,
    advCost: advCost,
    absFloor: absFloor,
    lockKp: lockKp,
    floorSim: floorSim,
    valueG: valueG,
    valueAbs: valueAbs,
    conservativeLockRank1: conservativeLockRank1
  };
});

/* ===== coalition.js ===== */
/*!
 * AWCoalition — mô-đun THUẦN tính đòn nạp dồn PHỐI HỢP của K tài khoản ngoài (gói C25, LGV-C25).
 * Cùng quy ước với src/engine.js (đóng băng): hòa điểm theo cfg.tieDelta, xếp hạng theo aboveMe,
 * V[k] = 0 ngoài 1..S. Không sửa đầu vào, không phụ thuộc DOM/GM_*, không thư viện ngoài, không ném lỗi
 * (đầu vào hỏng -> null). UMD: module.exports trên Node, biến toàn cục AWCoalition trên trình duyệt.
 *
 * Mô hình (LGV-C25 mục 2): K tài khoản đều đang có 0 KP nạp cùng lúc x_1..x_K, rồi còn R' = R - tổng.
 * "Mốc neo" = người ở hạng j (hoặc "không ai" = hạng n+1, T = 0); cả K tài khoản đứng ở hạng j..j+K-1,
 * mốc neo và mọi người dưới nó tụt K hạng. "Khóa chắc": không ai bị vượt vượt lại được dù dùng hết R',
 * tức với mọi i: x_i >= T + delta (vượt được) và x_i >= T + R' + 1 - delta (không bị vượt lại).
 *
 * LÀM RÕ (landing, mặc định bật): để K tài khoản thật sự đứng ở hạng j..j+K-1 thì không tài khoản nào được
 * vượt người ở hạng j-1 (người yếu nhất phía trên mốc neo), tức x_i <= kp(hạng j-1) + delta - 1. Nếu vượt quá,
 * tài khoản đã nhảy lên cao hơn mốc neo và người bị vượt thêm có T lớn hơn nên điều kiện khóa theo T của mốc
 * neo KHÔNG còn đủ (có thể bị vượt lại). Khi đó phương án mốc neo này `feasible: false`, lý do 'overshoot'
 * (đòn tương ứng được đánh giá ở mốc neo cao hơn). `lockTotal` luôn là tổng nhỏ nhất theo điều kiện T thuần
 * (không xét landing), để so với engine. Đặt cfg.landing = false để lấy đúng công thức thuần của LGV.
 *
 * GIỚI HẠN: mô hình thứ hạng đòi bảng nhất quán (kp không tăng theo hạng, trừ hòa). Với cfg.tieDelta = 0 hoặc 1 (game thật dùng 1)
 * điều đó luôn đúng, kể cả sau khi tôi nạp thêm. Với tieDelta >= 2 thứ hạng theo quy tắc hòa không còn là thứ tự toàn phần;
 * plan/best/threat/dangerR vẫn đúng trên bảng đầu vào nhất quán, còn deterKp (dựng bảng sau khi tôi nạp) không bảo đảm.
 * Mốc neo "không ai" chỉ đòi mỗi tài khoản >= 1 KP (không có ai để vượt), nên không phụ thuộc delta ở điều kiện "vượt được".
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.AWCoalition = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var VERSION = '1.0.0';

  /** tieDelta, tolKp, outsiderTolBonusKp: giá trị mặc định của AWEngine.DEFAULTS (test khóa bằng nhau). */
  var DEFAULTS = Object.freeze({
    tieDelta: 1,
    tolKp: 5,
    outsiderTolBonusKp: 5,
    ks: [2, 3],
    landing: true
  });

  var MAX_K = 50;

  function num(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : 0;
  }

  function nonNegInt(v) {
    var n = Math.floor(num(v));
    return n > 0 ? n : 0;
  }

  function isIntK(k, lo, hi) {
    return typeof k === 'number' && isFinite(k) && Math.floor(k) === k && k >= lo && k <= hi;
  }

  function pickNum(src, key) {
    return (src[key] === undefined || src[key] === null) ? DEFAULTS[key] : src[key];
  }

  // ---------------------------------------------------------------------------
  // Chuẩn hóa: dựng ctx (bản sao, không sửa đầu vào) hoặc null nếu hỏng.
  // ---------------------------------------------------------------------------

  /**
   * order: mọi người có mặt theo thứ tự hạng: nhóm aboveMe (kp giảm dần, hòa giữ thứ tự đầu vào),
   * rồi TÔI (nếu m > 0), rồi nhóm còn lại (kp giảm dần, hòa giữ thứ tự đầu vào). m == 0: mọi opp đứng trên.
   */
  function makeCtx(input, cfg) {
    if (!input || typeof input !== 'object') return null;
    if (!Array.isArray(input.V)) return null;
    var c = (cfg && typeof cfg === 'object') ? cfg : {};
    var delta = pickNum(c, 'tieDelta');
    if (typeof delta !== 'number' || !isFinite(delta) || Math.floor(delta) !== delta || delta < 0) return null;
    var tolKp = pickNum(c, 'tolKp');
    var tolOut = pickNum(c, 'outsiderTolBonusKp');
    if (typeof tolKp !== 'number' || !isFinite(tolKp) || typeof tolOut !== 'number' || !isFinite(tolOut)) return null;
    var m = nonNegInt(input.m);
    var R = nonNegInt(input.R);
    var S = Math.max(0, input.V.length - 1);
    var V = new Array(S + 1);
    V[0] = 0;
    var k;
    for (k = 1; k <= S; k++) V[k] = num(input.V[k]);
    var oSrc = Array.isArray(input.opps) ? input.opps : [];
    var above = [], below = [];
    for (var i = 0; i < oSrc.length; i++) {
      var o = (oSrc[i] && typeof oSrc[i] === 'object') ? oSrc[i] : {};
      var e = { kp: num(o.kp), id: o.id, name: o.name, me: false, idx: i };
      if (m === 0 || o.aboveMe) above.push(e); else below.push(e);
    }
    var cmp = function (p, q) { return (q.kp - p.kp) || (p.idx - q.idx); };
    above.sort(cmp);
    below.sort(cmp);
    var order = above.slice();
    if (m > 0) order.push({ kp: m, id: null, name: null, me: true, idx: -1 });
    order = order.concat(below);
    return {
      m: m, R: R, V: V, S: S, delta: delta, tol: tolKp + tolOut,
      landing: c.landing !== false,
      order: order, n: order.length,
      myRank: m > 0 ? above.length + 1 : S + 1,   // m == 0: S + 1 (quy ước engine: chưa có hạng)
      nAbove: above.length
    };
  }

  function withR(ctx, R) {
    var o = {};
    for (var key in ctx) o[key] = ctx[key];
    o.R = R;
    return o;
  }

  function val(ctx, k) {
    return (k >= 1 && k <= ctx.S) ? ctx.V[k] : 0;
  }

  // ---------------------------------------------------------------------------
  // Lõi: tổng nhỏ nhất khóa chắc cho K tài khoản tại mốc neo j
  // ---------------------------------------------------------------------------

  /**
   * Tổng S nhỏ nhất với chia đều (x_min = floor(S/K), x_max = ceil(S/K)) thỏa:
   *   x_min >= T + delta, x_min >= 1, x_min >= T + (R - S) + 1 - delta.
   * Chia đều tối ưu cả cho x_min lớn nhất lẫn x_max nhỏ nhất với cùng tổng; vế khóa đơn điệu theo S
   * nên S nhỏ nhất tìm bằng chặt nhị phân. Trả {S, fitsR}.
   */
  function minLockTotal(ctx, K, T, nobody) {
    var L = T + ctx.R + 1 - ctx.delta;            // floor(S/K) + S >= L
    var lo = 0, hi = L > 0 ? L : 0;
    while (lo < hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (Math.floor(mid / K) + mid >= L) hi = mid; else lo = mid + 1;
    }
    var S = lo;
    // "Vượt được mốc neo" (x >= T + delta) chỉ có nghĩa khi có một người để vượt; mốc neo "không ai" chỉ đòi x >= 1.
    // Khác biệt chỉ xuất hiện khi delta >= 2 (với delta 0 và 1 thì max(1, delta) = 1 nên hai cách trùng nhau).
    var low = K * (nobody ? 1 : Math.max(1, T + ctx.delta));
    if (S < low) S = low;
    return { S: S, fitsR: S <= ctx.R };
  }

  function planCtx(ctx, K, j) {
    if (!isIntK(j, 1, ctx.n + 1)) return null;
    var T = (j <= ctx.n) ? ctx.order[j - 1].kp : 0;
    var ent = (j <= ctx.n) ? ctx.order[j - 1] : null;
    var res = {
      feasible: false, reason: null,
      K: K, anchorRank: j, T: T,
      anchor: ent ? { id: ent.id, name: ent.name, kp: ent.kp, isMe: ent.me } : null,
      costs: null, total: null, rhoAfter: null, ranks: null, gains: null, gainTotal: null,
      profitable: false, lockTotal: null,
      myRankBefore: ctx.myRank, myRankAfter: null
    };
    var lk = minLockTotal(ctx, K, T, j > ctx.n);
    if (!lk.fitsR) { res.reason = 'no_lock'; return res; }
    var S = lk.S;
    res.lockTotal = S;
    if (ctx.landing && j > 1) {
      var minAbove = ctx.order[0].kp;
      for (var a = 1; a < j - 1; a++) if (ctx.order[a].kp < minAbove) minAbove = ctx.order[a].kp;
      var U = minAbove + ctx.delta - 1;
      if (Math.ceil(S / K) > U) { res.reason = 'overshoot'; return res; }
    }
    var q = Math.floor(S / K), rem = S - q * K;
    var costs = [], ranks = [], gains = [], gt = 0;
    for (var i = 0; i < K; i++) {
      var x = q + (i < rem ? 1 : 0);
      var g = val(ctx, j + i) - x;
      costs.push(x); ranks.push(j + i); gains.push(g); gt += g;
    }
    res.feasible = true;
    res.costs = costs;
    res.total = S;
    res.rhoAfter = ctx.R - S;
    res.ranks = ranks;
    res.gains = gains;
    res.gainTotal = gt;
    res.profitable = gt >= -K * ctx.tol;
    res.myRankAfter = (ctx.m > 0 && j <= ctx.myRank) ? ctx.myRank + K : ctx.myRank;
    return res;
  }

  function bestCtx(ctx, K) {
    var best = null;
    for (var j = 1; j <= ctx.n + 1; j++) {
      var p = planCtx(ctx, K, j);
      if (p.feasible && (best === null || p.gainTotal > best.gainTotal)) best = p;   // hòa: giữ mốc neo cao hơn
    }
    return best;
  }

  function threatCtx(ctx, K) {
    if (ctx.m <= 0) return null;
    var best = null;
    for (var j = 1; j <= ctx.myRank; j++) {
      var p = planCtx(ctx, K, j);
      if (p.feasible && p.profitable && (best === null || p.gainTotal > best.gainTotal)) best = p;
    }
    return best;
  }

  function dangerRCtx(ctx, K) {
    for (var rho = ctx.R; rho >= 0; rho--) {
      var p = threatCtx(withR(ctx, rho), K);
      if (p !== null) return { rho: rho, plan: p };
    }
    return null;
  }

  /** Bảng sau khi tôi nạp d (m + d, R - d, aboveMe theo aboveAfterCtx của engine). */
  function afterDeposit(ctx, d) {
    var M = ctx.m + d;
    var opps = [];
    for (var i = 0; i < ctx.order.length; i++) {
      var e = ctx.order[i];
      if (e.me) continue;
      var wasAbove = (i < ctx.nAbove) || ctx.m === 0;
      var above = (d === 0) ? wasAbove : (wasAbove && (e.kp + ctx.delta > M));
      opps.push({ id: e.id, name: e.name, kp: e.kp, aboveMe: above });
    }
    return opps;
  }

  function deterCtx(ctx, input, cfg, Kmax) {
    for (var d = 0; d <= ctx.R; d++) {
      var c2;
      if (d === 0) {
        c2 = ctx;
      } else {
        c2 = makeCtx({ m: ctx.m + d, R: ctx.R - d, V: input.V, opps: afterDeposit(ctx, d) }, cfg);
        if (c2 === null) return null;
      }
      var ok = true;
      for (var K = 1; K <= Kmax; K++) {
        if (threatCtx(c2, K) !== null) { ok = false; break; }
      }
      if (ok) return { d: d, rankAfter: (ctx.m + d > 0) ? c2.myRank : ctx.S + 1, rhoAfter: ctx.R - d };
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // API công khai: mọi hàm bọc try/catch, hỏng -> null
  // ---------------------------------------------------------------------------

  function plan(input, K, anchorRank, cfg) {
    try {
      if (!isIntK(K, 1, MAX_K)) return null;
      var ctx = makeCtx(input, cfg);
      if (ctx === null) return null;
      return planCtx(ctx, K, anchorRank);
    } catch (e) { return null; }
  }

  function best(input, K, cfg) {
    try {
      if (!isIntK(K, 1, MAX_K)) return null;
      var ctx = makeCtx(input, cfg);
      return ctx === null ? null : bestCtx(ctx, K);
    } catch (e) { return null; }
  }

  function threat(input, K, cfg) {
    try {
      if (!isIntK(K, 1, MAX_K)) return null;
      var ctx = makeCtx(input, cfg);
      return ctx === null ? null : threatCtx(ctx, K);
    } catch (e) { return null; }
  }

  function dangerR(input, K, cfg) {
    try {
      if (!isIntK(K, 1, MAX_K)) return null;
      var ctx = makeCtx(input, cfg);
      return ctx === null ? null : dangerRCtx(ctx, K);
    } catch (e) { return null; }
  }

  function deterKp(input, Kmax, cfg) {
    try {
      if (!isIntK(Kmax, 1, MAX_K)) return null;
      var ctx = makeCtx(input, cfg);
      return ctx === null ? null : deterCtx(ctx, input, cfg, Kmax);
    } catch (e) { return null; }
  }

  /**
   * summary: threat và dangerR cho K = 1, 2, 3; deterKp cho Kmax thuộc cfg.ks (mặc định [2, 3]).
   * Khóa của ba đối tượng là chuỗi số ('1','2','3'; deterKp: '2','3'). null nếu đầu vào hỏng.
   */
  function summary(input, cfg) {
    try {
      var ctx = makeCtx(input, cfg);
      if (ctx === null) return null;
      var ks = (cfg && Array.isArray(cfg.ks)) ? cfg.ks : DEFAULTS.ks;
      var out = { threat: {}, dangerR: {}, deterKp: {} };
      var K;
      for (K = 1; K <= 3; K++) {
        out.threat[K] = threatCtx(ctx, K);
        out.dangerR[K] = dangerRCtx(ctx, K);
      }
      for (var i = 0; i < ks.length; i++) {
        if (!isIntK(ks[i], 1, MAX_K)) continue;
        out.deterKp[ks[i]] = deterCtx(ctx, input, cfg, ks[i]);
      }
      return out;
    } catch (e) { return null; }
  }

  return {
    VERSION: VERSION,
    DEFAULTS: DEFAULTS,
    plan: plan,
    best: best,
    threat: threat,
    dangerR: dangerR,
    deterKp: deterKp,
    summary: summary
  };
});

/* ===== hazard.js ===== */
/*!
 * AW hazard v1.1 — ước lượng "AW có thể đầy sớm tới mức nào".
 * Cài đặt theo docs/SPEC_HAZARD.md (bản 1.1). Hàm thuần, tất định, không sửa đầu vào, không thư viện ngoài.
 * UMD: module.exports trên Node, biến toàn cục AWHazard trên trình duyệt.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.AWHazard = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var DEFAULTS = Object.freeze({
    heartbeatMs: 5 * 60000,
    historyMaxAgeMs: 72 * 3600000,
    historyMaxSamples: 300,
    scanGapMaxMs: 10 * 60000,
    rateMinSpanMs: 10 * 60000,
    rateShortWindowMs: 120 * 60000,
    rateLongWindowMs: 24 * 3600000,
    reactionMin: 10,
    soonHorizonH: 8,
    burstFloorKp: 30,
    soonFloorKp: 150,
    safety: 1.5,
    minIntervals: 6
  });

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function mergeCfg(cfg) {
    var src = (cfg && typeof cfg === 'object') ? cfg : {};
    var out = {};
    for (var k in DEFAULTS) out[k] = (isNum(src[k])) ? src[k] : DEFAULTS[k];
    return out;
  }

  /** Mẫu hợp lệ: ts, T, Q, m đều là số hữu hạn. Trả bản sao {ts, T, Q, m} hoặc null. */
  function cleanSample(s) {
    if (!s || typeof s !== 'object') return null;
    if (!isNum(s.ts) || !isNum(s.T) || !isNum(s.Q) || !isNum(s.m)) return null;
    return { ts: s.ts, T: s.T, Q: s.Q, m: s.m };
  }

  /** Lịch sử sạch: bỏ mẫu hỏng, sắp ổn định tăng dần theo ts. */
  function cleanHistory(h) {
    var out = [];
    if (Array.isArray(h)) {
      for (var i = 0; i < h.length; i++) {
        var c = cleanSample(h[i]);
        if (c) { c._i = i; out.push(c); }
      }
    }
    out.sort(function (a, b) { return (a.ts - b.ts) || (a._i - b._i); });
    for (var j = 0; j < out.length; j++) delete out[j]._i;
    return out;
  }

  // ---------------------------------------------------------------------------
  // Mục 1
  // ---------------------------------------------------------------------------

  function prune(h, newTs, c) {
    var start = 0;
    while (start < h.length && h[start].ts < newTs - c.historyMaxAgeMs) start++;
    if (start > 0) h = h.slice(start);
    if (h.length > c.historyMaxSamples) h = h.slice(h.length - c.historyMaxSamples);
    return h;
  }

  /**
   * appendSample(history, sample, cfg) => mảng mẫu mới {ts, T, Q, m} (đầu vào không bị sửa).
   * Mẫu hỏng: trả bản sao đã làm sạch của history, không đổi gì.
   */
  function appendSample(history, sample, cfg) {
    var c = mergeCfg(cfg);
    var h = cleanHistory(history);
    var s = cleanSample(sample);
    if (!s) return h;
    if (h.length === 0) return prune([s], s.ts, c);
    var last = h[h.length - 1];
    if (s.ts <= last.ts) return h; // [1.1 mục 2b.3] ts không tăng: bỏ qua, trả lịch sử cũ
    if (s.Q !== last.Q || s.T < last.T) return [s];
    if (s.T === last.T && s.m === last.m) {
      if (s.ts - last.ts < c.heartbeatMs) return h;
      var prev = h.length >= 2 ? h[h.length - 2] : null;
      if (prev && prev.T === last.T && prev.m === last.m) {
        h[h.length - 1] = s;
      } else {
        h.push(s);
      }
      return prune(h, s.ts, c);
    }
    h.push(s);
    return prune(h, s.ts, c);
  }

  // ---------------------------------------------------------------------------
  // Mục 2
  // ---------------------------------------------------------------------------

  function others(a, b) {
    return Math.max(0, (b.T - a.T) - (b.m - a.m));
  }

  /** Danh sách others (chỉ khoảng quét hợp lệ) của một lịch sử đã làm sạch. */
  function validOthers(h, c) {
    var out = [];
    for (var i = 1; i < h.length; i++) {
      if (h[i].ts - h[i - 1].ts <= c.scanGapMaxMs) out.push(others(h[i - 1], h[i]));
    }
    return out;
  }

  function rateOver(h, now, W, c) {
    var from = now - W;
    var first = -1;
    for (var i = 0; i < h.length; i++) if (h[i].ts >= from) { first = i; break; }
    if (first < 0) return null;
    if (h.length - first < 2) return null;
    var span = h[h.length - 1].ts - h[first].ts;
    if (span < c.rateMinSpanMs) return null;
    var sum = 0;
    for (var j = first + 1; j < h.length; j++) sum += others(h[j - 1], h[j]);
    return sum / (span / 60000);
  }

  /** Lớn nhất của tổng others trên mọi cửa sổ [ts_i, ts_i + H giờ] (hai con trỏ trên mẫu). */
  function maxWindowDelta(h, Hhours) {
    if (h.length < 2 || !(Hhours > 0)) return 0; // [1.1 mục 2b.4] H == 0 cho 0
    var span = Hhours * 3600000;
    var pre = [0];
    for (var i = 1; i < h.length; i++) pre.push(pre[i - 1] + others(h[i - 1], h[i]));
    var best = 0;
    var j = 0;
    for (var a = 0; a < h.length; a++) {
      if (j < a) j = a;
      while (j + 1 < h.length && h[j + 1].ts - h[a].ts <= span) j++;
      var d = pre[j] - pre[a];
      if (d > best) best = d;
    }
    return best;
  }

  /**
   * globalStats(histories, cfg) => { burstP90 }.
   * histories: mảng các lịch sử, hoặc đối tượng {khóa: lịch sử}. burstP90 = phân vị 90 (nearest-rank:
   * phần tử thứ ceil(0.9 n) của dãy tăng dần) của các others > 0 trên khoảng quét hợp lệ của mọi lịch sử; 0 nếu không có.
   */
  function globalStats(histories, cfg) {
    var c = mergeCfg(cfg);
    var list = [];
    if (Array.isArray(histories)) list = histories;
    else if (histories && typeof histories === 'object') list = Object.keys(histories).map(function (k) { return histories[k]; });
    var vals = [];
    for (var i = 0; i < list.length; i++) {
      var o = validOthers(cleanHistory(list[i]), c);
      for (var j = 0; j < o.length; j++) if (o[j] > 0) vals.push(o[j]);
    }
    if (vals.length === 0) return { burstP90: 0 };
    vals.sort(function (a, b) { return a - b; });
    var idx = Math.ceil(0.9 * vals.length) - 1;
    if (idx < 0) idx = 0;
    return { burstP90: vals[idx] };
  }

  /**
   * assess(history, R, presence, now, cfg, globalStats) =>
   * { class, regime, burstKp, reachReactKp, reachLongKp, rateShort, rateLong, etaMin,
   *   confidence, validIntervals, armBufferKp }
   */
  function assess(history, R, presence, now, cfg, gStats) {
    var c = mergeCfg(cfg);
    var h = cleanHistory(history);
    var Rv = isNum(R) && R > 0 ? R : 0;
    var nowV = isNum(now) ? now : 0;
    var away = !!(presence && typeof presence === 'object' && presence.mode === 'AWAY');

    var burstObserved = 0;
    var validIntervals = 0;
    var o = validOthers(h, c);
    for (var i = 0; i < o.length; i++) {
      validIntervals++;
      if (o[i] > burstObserved) burstObserved = o[i];
    }
    var rateShort = rateOver(h, nowV, c.rateShortWindowMs, c);
    var rateLong = rateOver(h, nowV, c.rateLongWindowMs, c);
    var gb = (gStats && typeof gStats === 'object' && isNum(gStats.burstP90)) ? gStats.burstP90 : 0;

    var burstKp = Math.max(c.burstFloorKp, Math.ceil(c.safety * Math.max(burstObserved, gb)));
    var reachReactKp = Math.max(burstKp, Math.ceil(c.safety * (rateShort === null ? 0 : rateShort) * c.reactionMin));
    var H;
    if (away) {
      var until = isNum(presence.awayUntilTs) ? presence.awayUntilTs : nowV;
      H = Math.max(0, (until - nowV) / 3600000);
    } else {
      H = c.soonHorizonH;
    }
    var rl = (rateLong === null ? 0 : rateLong);
    var reachLongKp = Math.max(c.soonFloorKp, reachReactKp,
      Math.ceil(c.safety * Math.max(rl * 60 * H, maxWindowDelta(h, H))));

    var cls;
    if (Rv === 0) cls = 'DONE';
    else if (Rv <= reachReactKp) cls = 'IMMINENT';
    else if (Rv <= reachLongKp) cls = 'SOON';
    else cls = 'FAR';
    var regime = (cls === 'DONE') ? 'RESPONSIVE'
      : ((cls === 'IMMINENT' || (away && cls === 'SOON')) ? 'UNRESPONSIVE' : 'RESPONSIVE');

    // [1.1 mục 2b.1] rateShort nếu > 0, không thì rateLong nếu > 0, không thì null
    var rt = (rateShort !== null && rateShort > 0) ? rateShort : ((rateLong !== null && rateLong > 0) ? rateLong : null);
    var etaMin = rt === null ? null : Math.ceil(Rv / rt);

    return {
      class: cls,
      regime: regime,
      burstKp: burstKp,
      reachReactKp: reachReactKp,
      reachLongKp: reachLongKp,
      rateShort: rateShort,
      rateLong: rateLong,
      etaMin: etaMin,
      confidence: validIntervals >= c.minIntervals ? 'MEASURED' : 'DEFAULT',
      validIntervals: validIntervals,
      armBufferKp: burstKp
    };
  }

  return {
    DEFAULTS: DEFAULTS,
    appendSample: appendSample,
    assess: assess,
    globalStats: globalStats
  };
});

/* ===== policy.js ===== */
/*!
 * AW policy v1.0 — tầng chính sách thông báo (SPEC_POLICY mục 1-5, 9; CARD_SCHEMA).
 * Hàm thuần, tất định, không sửa đầu vào (trả trạng thái mới), không gọi Date.now(), không DOM/GM_*.
 * UMD: module.exports trên Node, biến toàn cục AWPolicy trên trình duyệt.
 * Policy KHÔNG tự tính lại con số chiến thuật: mọi số trong thẻ được sao chép nguyên văn từ ev/hazard/diff/snap/list.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.AWPolicy = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Cấu hình mặc định: đúng SPEC_POLICY mục 9.
  // ---------------------------------------------------------------------------
  var DEFAULTS = {
    minAtRiskKp: 3, bigMoveKp: 10, creepGapKp: 15, windowsMaxR: 600, completeGuessKp: 60,
    oppRenotifyKp: 10, hotNetKp: 15, refreshMinDeltaKp: 2,
    criticalRemindMs: 10 * 60000, criticalMaxReminds: 6, minSoundGapMs: 4 * 60000, batchThreshold: 3,
    staleListMs: 10 * 60000, healthRemindMs: 30 * 60000, staleSnapMs: 15 * 60000, staleSnapShare: 0.2,
    boardEditMs: 60000, tickMs: 30000, pruneAfterMs: 72 * 3600000,
    tieSafetyKp: 1, shardValueKp: 15,
    tgIntervalMs: 3000, tgMaxRetries: 5, tgFailThreshold: 5,
    threadBigStakeKp: 100, threadBigStakeCount: 2, burstFloorThreadKp: 300, burstFloorQuietKp: 100, markerMaxKp: 30,
    decideDebounceMs: 3000, staleEditMs: 60000, reRingMs: 15 * 60000, baselineMs: 6 * 60000,
    firstRunMaxCritical: 5, vanishConfirmPackets: 2,
    // Bổ sung 1.5 (SPEC_POLICY mục 12, HỢP ĐỒNG C7b mục 7): ba số 100, 60, 20 là số tạm, chỉnh sau khi có log
    oppMinNetKp: 10, armSendKp: 100, armSendEtaMin: 60, noProfitMinKp: 20, baselineRestartGapMs: 30 * 60000, authRetryMs: 5 * 60000,
    // Bổ sung 1.6 (SPEC_POLICY mục 13, HỢP ĐỒNG C11 mục 1): phiên bản bàn phím và danh sách lệnh; format không đọc
    keyboardVersion: 1, commandMenuVersion: 1
  };

  // SPEC 13.3: danh sách lệnh (nguồn duy nhất, setMyCommands và /help dùng chung)
  var COMMANDS = [
    { command: 'status', description: 'Bảng tình hình' },
    { command: 'near', description: 'AW sắp đầy (còn thiếu ≤ 200 KP)' },
    { command: 'rune', description: 'Số mảnh rune đang có' },
    { command: 'sleep', description: 'Vắng mặt N giờ: /sleep 8' },
    { command: 'awake', description: 'Có mặt trở lại' },
    { command: 'mute', description: 'Tắt tiếng N phút: /mute 60' },
    { command: 'thread', description: 'Đặt AW là thread: /thread 12' },
    { command: 'quiet', description: 'Đặt AW là yên: /quiet 12' },
    { command: 'auto', description: 'Bỏ đặt loại AW: /auto 12' },
    { command: 'help', description: 'Danh sách lệnh và bàn phím' }
  ];
  // SPEC 13.2: bàn phím cố định (☀️ = U+2600 U+FE0F)
  var KEYBOARD_ROWS = [['📋 Bảng', '⏳ Sắp đầy'], ['😴 Ngủ 8 giờ', '\u2600\uFE0F Dậy'], ['🔕 Im 1 giờ', '💎 Rune']];
  // SPEC 13.1: nút dưới tin cũ của bản 1.8.0
  var LEGACY_CALLBACKS = { cmd_summary: '/status', cmd_near: '/near', cmd_refresh: '/status' };
  function commandOfCallback(data) {
    return typeof data === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_CALLBACKS, data) ? LEGACY_CALLBACKS[data] : null;
  }

  // Hằng nội bộ (SPEC không đặt tên): có thể ghi đè bằng khóa cùng tên trong cfg.
  var INTERNAL = {
    earlyTtlMs: 30 * 60000,      // tin báo sớm BỊ VƯỢT còn hiệu lực để "bổ sung" bằng thẻ đầy đủ
    pendingTtlMs: 120000,        // SEND chưa có msgId sau thời gian này coi là thất bại
    sentLogWindowMs: 60 * 60000, // SPEC_POLICY mục 3: tin đã phát trong 60 phút trước
    sentLogMax: 20,
    nearR: 200,                  // /near: AW có R <= 200
    muteOneHourMs: 3600000,
    vanishClearMs: 5 * 60000,    // RS2-05: AW vắng mặt đủ lâu (R lớn, không thể là AW đầy) thì dọn mức
    sendRetryMs: 60000,          // RS2-01: giãn nhịp gửi lại tin mức bị lỗi
    maxSleepHours: 168, maxMuteMin: 10080   // RS2-11
  };

  // ---------------------------------------------------------------------------
  // rc9 (LGV-C27b Gói A): MỌI thứ liên quan relay nằm sau cờ cfg.relayOn === true. Không có cờ: hành vi, thẻ, trạng thái GIỐNG HỆT rc8
  // (test\rc8_parity.test.js). Facts do main cấp khi relayOn: f.entry (AWHunt.makeEntry), f.coal (AWHunt.coalitionOf), f.watched (boolean), f.src (chuỗi nguồn bảng).
  // cfg.huntBoard = { items, total } (AWHunt.boardHunt) cho mục «Có thể săn»; cfg.extraCommands = AWHunt.COMMANDS cho thẻ KEYBOARD.
  // Chống lặp chuông của thẻ hành động khi entry vào strike (C29a: CHỈ strike; race không kêu): cùng thuật toán AWHunt.ringStep (bản sao; test khóa hai bản giống nhau);
  // khóa cfg: ringReMs 15 phút, ringMinKp 5, ringMinFrac 0,005 (cùng tên với AWHunt.DEFAULTS).
  // ---------------------------------------------------------------------------
  function relayOn(c) { return !!c && c.relayOn === true; }
  // rc24: cfg.quietKeys = { <awKey>: true } do main cấp khi /myaw off (AW của người có trong tab list mà không thuộc wishlist, trừ /watch). decide không phát thẻ nào cho các AW đó.
  function isQuiet(c, awKey) { return !!c && !!c.quietKeys && typeof c.quietKeys === 'object' && c.quietKeys[awKey] === true; }
  function hasEntry(f) { return !!f && !!f.entry && typeof f.entry === 'object' && typeof f.entry.state === 'string'; }
  /** Chữ ký nội dung entry hiển thị trên thẻ hành động (đổi thì sửa thẻ). null khi không relayOn / không fresh / không có entry. */
  function entrySigOf(f, c) {
    if (!relayOn(c) || !isFresh(f) || !hasEntry(f)) return null;
    var e = f.entry;
    function p(x) { return x && typeof x === 'object' ? [x.x, x.rank, x.net, x.gain === undefined ? null : x.gain] : null; }
    var wz = e.waitToZone && typeof e.waitToZone === 'object' ? [e.waitToZone.x, e.waitToZone.net, e.waitToZone.gain === undefined ? null : e.waitToZone.gain] : null;
    var idle = e.idle && typeof e.idle === 'object' ? [e.idle.rank, e.idle.value] : null;
    return JSON.stringify([e.state, e.tier === undefined ? null : e.tier, f.snap.R, p(e.shield), p(e.lockNow), wz, f.watched === true, idle]);
  }
  /** Bản sao AWHunt.ringStep (rs = { Q, state, awaySince, ringed }); hold = true: chỉ kiểm, không ghi. */
  function entryRingStep(rs0, es, R, Q, now, c, hold) {
    var reMs = isNum(c.ringReMs) ? c.ringReMs : 15 * 60000, minKp = isNum(c.ringMinKp) ? c.ringMinKp : 5, minFrac = isNum(c.ringMinFrac) ? c.ringMinFrac : 0.005;
    var rs = rs0 && typeof rs0 === 'object' ? clone(rs0) : {};
    if (rs.Q !== Q || !rs.ringed || typeof rs.ringed !== 'object') rs = { Q: Q, state: null, awaySince: null, ringed: {} };
    var live = es === 'strike', ring = false;
    if (live) {
      var rg = rs.ringed[es];
      if (!rg) ring = true;
      else if (rs.state !== es && isNum(rs.awaySince) && now - rs.awaySince >= reMs && Math.abs(R - rg.R) >= Math.max(minKp, Math.ceil(minFrac * Q))) ring = true;
    }
    if (hold && ring) return { rs: rs0, ring: true };
    if (ring) rs.ringed[es] = { R: R, ts: now };
    if (es === 'wait' || es === 'ready') { if (rs.state !== 'wait' && rs.state !== 'ready') rs.awaySince = now; }
    else if (live) rs.awaySince = null;
    if (typeof es === 'string') rs.state = es;
    return { rs: rs, ring: ring };
  }

  var ACTION_CARD_TYPES = { ARM: 1, EXPOSED: 1, CRITICAL: 1, WAIT_BOARD: 1, OPPORTUNITY: 1, ACK_NOT_ENOUGH: 1, BREACH_EARLY: 1, BREACH: 1 };
  var LEVEL_CARD_TYPES = { ARM: 1, EXPOSED: 1, CRITICAL: 1, WAIT_BOARD: 1 };

  // ---------------------------------------------------------------------------
  // Tiện ích
  // ---------------------------------------------------------------------------
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  var ENGINE = null;
  function engine() {
    if (ENGINE) return ENGINE;
    try { if (typeof module === 'object' && module && module.exports && typeof require === 'function') ENGINE = require('./engine.js'); } catch (e) { ENGINE = null; }
    if (!ENGINE && typeof globalThis !== 'undefined' && globalThis.AWEngine) ENGINE = globalThis.AWEngine;
    return ENGINE;
  }
  function mergeCfg(cfg) {
    var o = {}, k;
    for (k in DEFAULTS) o[k] = DEFAULTS[k];
    for (k in INTERNAL) o[k] = INTERNAL[k];
    if (cfg && typeof cfg === 'object') for (k in cfg) if (cfg[k] !== undefined) o[k] = cfg[k];
    return o;
  }
  function num(x, d) { return isNum(x) ? x : d; }

  /** classifyAw(snap, hazardInfo, override, cfg) -> 'THREAD'|'QUIET'|'UNKNOWN' (SPEC_POLICY 1.2 mục 1b). hazardInfo bị bỏ qua. */
  function classifyAw(snap, hazardInfo, override, cfg) {
    var c = mergeCfg(cfg);
    if (override === 'THREAD' || override === 'QUIET') return override;
    if (!snap || typeof snap !== 'object') return 'UNKNOWN';
    var rows = Array.isArray(snap.rows) ? snap.rows : [];
    var myRank = snap.me && isNum(snap.me.rank) ? snap.me.rank : null;
    var big = 0;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r) continue;
      if (myRank !== null && r.rank === myRank) continue;
      if (isNum(r.kp) && r.kp >= c.threadBigStakeKp) big++;
    }
    return big >= c.threadBigStakeCount ? 'THREAD' : 'QUIET';
  }

  /**
   * strikePlan(input, ev, regime, engineCfg, cfg?) -> null | {enemyAtR, myAtR, now, atTrigger, earlyCostKp, watchers}
   * cfg (policy, tùy chọn) chỉ dùng markerMaxKp. Trả null khi không có gì để hiển thị (bốn mốc/phương án đều null và không có kẻ rình).
   * Bên gọi (decide) chỉ gọi khi fresh và list.R <= windowsMaxR.
   */
  function strikePlan(input, ev, regime, engineCfg, cfg) {
    if (!input || !ev) return null;
    var c = mergeCfg(cfg);
    var enemyAtR = ev.enemyWindow && isNum(ev.enemyWindow.atR) ? ev.enemyWindow.atR : null;
    var myAtR = ev.myWindow && isNum(ev.myWindow.atR) ? ev.myWindow.atR : null;
    var now = ev.insurance && isNum(ev.insurance.x) && ev.insurance.x > 0 ? clone(ev.insurance) : null;
    var atTrigger = null;
    var E = typeof c.evaluateFn === 'function' ? { evaluate: c.evaluateFn } : engine();
    if (enemyAtR !== null && enemyAtR < input.R && E) {
      var inp2 = {}, k, ec = {};
      for (k in input) inp2[k] = input[k];
      inp2.R = enemyAtR;
      if (engineCfg) for (k in engineCfg) ec[k] = engineCfg[k];
      ec.windows = false;
      var r2 = E.evaluate(inp2, regime, ec);
      atTrigger = r2 && r2.recommended ? clone(r2.recommended) : null;
    }
    var earlyCostKp = now && atTrigger ? now.x - atTrigger.x : null;
    var watchers = [], opps = Array.isArray(input.opps) ? input.opps : [];
    for (var i = 0; i < opps.length; i++) {
      if (opps[i] && isNum(opps[i].kp) && opps[i].kp <= c.markerMaxKp) watchers.push({ name: opps[i].name, kp: opps[i].kp, aboveMe: !!opps[i].aboveMe });
    }
    if (enemyAtR === null && myAtR === null && now === null && atTrigger === null && !watchers.length) return null;
    return { enemyAtR: enemyAtR, myAtR: myAtR, now: now, atTrigger: atTrigger, earlyCostKp: earlyCostKp, watchers: watchers };
  }
  function strikeFor(f, c) {
    if (!isFresh(f) || !f.list || !(f.list.R <= c.windowsMaxR) || !f.input) return null;
    return strikePlan(f.input, f.ev, f.ev.regime, f.engineCfg || {}, c);
  }
  function classOf(f, st, c) {
    if (st && (st.override === 'THREAD' || st.override === 'QUIET')) return st.override;
    if (f.awClass === 'THREAD' || f.awClass === 'QUIET' || f.awClass === 'UNKNOWN') return f.awClass;
    return classifyAw(f.snap, null, null, c);
  }
  function classRank(x) { return x === 'QUIET' ? 0 : 1; }

  function normGlobal(g) {
    var o = clone(g) || {};
    if (o.initialized !== true) o.initialized = false;
    if (!o.presence || typeof o.presence !== 'object') o.presence = { mode: 'ACTIVE', awayUntilTs: null };
    if (o.presence.mode !== 'AWAY') o.presence = { mode: 'ACTIVE', awayUntilTs: null };
    if (o.mutedUntil === undefined) o.mutedUntil = null;
    if (o.lastListTs === undefined) o.lastListTs = null;
    if (o.inventory === undefined) o.inventory = null;
    if (o.keyboardVersion === undefined) o.keyboardVersion = null;
    if (o.commandMenuVersion === undefined) o.commandMenuVersion = null;
    var b = o.board || {};
    o.board = { msgId: b.msgId === undefined ? null : b.msgId, lastEditTs: b.lastEditTs === undefined ? null : b.lastEditTs,
      pendingKey: b.pendingKey === undefined ? null : b.pendingKey, pendingTs: b.pendingTs === undefined ? null : b.pendingTs };
    var bl = o.baseline && typeof o.baseline === 'object' ? o.baseline : {};
    o.baseline = { active: bl.active === true, startTs: bl.startTs === undefined ? null : bl.startTs, critLeft: num(bl.critLeft, 0) };
    var h = o.health || {};
    var dg = o.digest && typeof o.digest === 'object' ? o.digest : {};
    o.digest = { msgId: dg.msgId === undefined ? null : dg.msgId, lastEditAt: dg.lastEditAt === undefined ? null : dg.lastEditAt,
      ringedKeys: Array.isArray(dg.ringedKeys) ? dg.ringedKeys.slice() : [], pendingKey: dg.pendingKey === undefined ? null : dg.pendingKey,
      pendingTs: dg.pendingTs === undefined ? null : dg.pendingTs, sig: dg.sig === undefined ? null : dg.sig, failed: dg.failed === true };
    o.health = { stopped: h.stopped === true, msgId: h.msgId === undefined ? null : h.msgId,
      lastRemindAt: h.lastRemindAt === undefined ? null : h.lastRemindAt, remindN: num(h.remindN, 0),
      stopLastListTs: h.stopLastListTs === undefined ? null : h.stopLastListTs,
      resumedTs: h.resumedTs === undefined ? null : h.resumedTs,
      pendingKey: h.pendingKey === undefined ? null : h.pendingKey, pendingTs: h.pendingTs === undefined ? null : h.pendingTs };
    return o;
  }

  function newAwState() {
    return {
      aw: null, level: 0, levelSince: null,
      msgId: null, msgLevel: 0, msgType: null, cardType: null, reason: null,
      lastRecKey: null, lastRecX: null, lastSentAt: null, lastSoundAt: null,
      pendingKey: null, pendingTs: null, inDigest: false,
      remindCount: 0, lastRemindAt: null,
      early: null, opp: null,
      ackedAt: null, ackM: null, mutedUntil: null, conceded: false,
      lastFresh: null, lossPrior: null, lastBreach: null,
      sentLog: [], lastList: null, minR: null, missingSince: null, completedAt: null,
      override: null, openSoon: false, msgStale: false, lastCarry: null, lastD: null, staleEditAt: null,
      ringedStale: false, lastRingAt: null, lastRingLevel: 0, noRemind: false, baselineHeld: false, clearedReason: null,
      gated: false, lastMyWin: null, digestSig: null
    };
  }

  function normState(s) {
    var o = clone(s) || {};
    for (var k in o) {
      var d = newAwState();
      if (!o[k] || typeof o[k] !== 'object') { o[k] = d; continue; }
      for (var key in d) if (o[k][key] === undefined) o[k][key] = d[key];
    }
    return o;
  }

  function identityOf(f, old, awClass) {
    var lvl = isNum(f.level) ? f.level : (f.snap && isNum(f.snap.level) ? f.snap.level : (old && isNum(old.level) ? old.level : null));
    var idx = isNum(f.idx) ? f.idx : (old && isNum(old.idx) ? old.idx : 0);
    var raw = f.rawAwId === undefined || f.rawAwId === null ? '' : f.rawAwId;
    var awName = f.awName ? f.awName : raw;
    return { awKey: f.awKey, idx: idx, ownerName: f.ownerName === undefined || f.ownerName === null ? '' : f.ownerName,
      awName: awName, awShort: f.awShort ? f.awShort : awName,
      rawAwId: raw, level: lvl, awClass: awClass || 'UNKNOWN' };
  }

  function hzOf(f) {
    var h = f.hazard;
    if (!h) return { class: 'FAR', regime: f.ev && f.ev.regime ? f.ev.regime : 'RESPONSIVE', etaMin: null, armBufferKp: 0, confidence: 'DEFAULT' };
    return { class: h.class, regime: h.regime, etaMin: h.etaMin === undefined ? null : h.etaMin, armBufferKp: num(h.armBufferKp, 0), confidence: h.confidence };
  }
  function hzClass(f) { return f.hazard && f.hazard.class ? f.hazard.class : 'FAR'; }
  function isFresh(f) { return f.fresh === true && !!f.ev && !!f.snap; }
  function chestAt(snap, rank) {
    if (!snap || !isNum(rank) || rank < 1 || rank > snap.S) return 0;
    return num(snap.V[rank], 0);
  }
  function recKeyOf(ev) { return ev && ev.recommended ? ev.recommended.type + ':' + ev.recommended.x : null; }
  function isMuted(st, global, now) {
    return (st && st.mutedUntil !== null && st.mutedUntil !== undefined && now < st.mutedUntil) ||
      (global && global.mutedUntil !== null && global.mutedUntil !== undefined && now < global.mutedUntil);
  }

  // ---------------------------------------------------------------------------
  // Mức nghiêm trọng (SPEC_POLICY mục 2)
  // ---------------------------------------------------------------------------
  function findCreeper(boardDiff, c) {
    if (!boardDiff || boardDiff.reset || !boardDiff.me || boardDiff.me.rankCurr === null || boardDiff.me.rankCurr === undefined) return null;
    var best = null, ps = boardDiff.players || [];
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      if (p.isMe || p.gone || p.rankCurr === null || p.rankCurr === undefined) continue;
      if (!(p.rankCurr > boardDiff.me.rankCurr)) continue;
      if (!(p.delta >= c.bigMoveKp)) continue;
      if (!(boardDiff.me.kpCurr - p.kpCurr <= c.creepGapKp)) continue;
      if (!best || p.delta > best.delta || (p.delta === best.delta && p.kpCurr > best.kpCurr)) best = p;
    }
    return best ? clone(best) : null;
  }

  // Trạng thái dữ kiện (SPEC_POLICY 11.1): FRESH | AHEAD (danh sách đi trước bảng) | BEHIND (bảng đi trước danh sách)
  // | NOSNAP (chưa từng có bảng) | NOEV (có bảng nhưng bên gọi không đưa ev) | NOLIST.
  function modeOf(f) {
    if (!f.list) return 'NOLIST';
    if (!f.snap) return 'NOSNAP';
    if (!f.ev) return 'NOEV';
    if (isFresh(f)) return 'FRESH';
    return f.list.T > f.snap.T ? 'AHEAD' : 'BEHIND';
  }
  function listChestValue(list) {
    return list && list.hasChest && list.reward && isNum(list.reward.value) ? list.reward.value : 0;
  }
  /** staleInfo(f, now, cfg) -> {d, a, ageSec, listR, listM, listChestValue, carry} (chỉ có nghĩa khi AHEAD). */
  function staleInfo(f, now, cfg) {
    var c = mergeCfg(cfg);
    var d = f.list.T - f.snap.T;
    var meKp = f.snap.me ? f.snap.me.kp : 0;
    var a = Math.max(0, f.list.m - meKp);
    return { d: d, a: a, ageSec: Math.max(0, Math.floor((now - f.snap.ts) / 1000)), listR: f.list.R, listM: f.list.m,
      listT: f.list.T, listQ: f.list.Q, listReward: listRewardOf(f.list), listChestValue: listChestValue(f.list), carry: carryOf(f, c) };
  }
  /** carryOf(f, cfg): số khóa chắc chắn của bảng cũ còn hiệu lực sau khi trừ phần tôi đã nạp (SPEC 11.1). */
  function carryOf(f, cfg) {
    var c = mergeCfg(cfg);
    var g = f.ev && f.ev.insurance;
    if (!g || !isNum(g.x) || !(g.x > 0) || !f.snap || !f.list) return null;
    var d = f.list.T - f.snap.T;
    var a = Math.max(0, f.list.m - (f.snap.me ? f.snap.me.kp : 0));
    var rank = g.absFloor, value = chestAt(f.snap, rank);
    if (g.x - a <= 0) return { x: 0, done: true, rank: rank, value: value, fromX: g.x, a: a, d: d };
    if (g.x - a + c.tieSafetyKp <= f.list.R) return { x: g.x - a, rank: rank, value: value, net: g.net, fromX: g.x, a: a, d: d };
    return null;
  }
  function carryKeyOf(carry) { return carry ? (carry.done ? 'done' : carry.x) : null; }

  /** W khi ahead mà ev.enemyWindow == null (SPEC 11.1 bổ sung 1.4a): bảng cũ với số còn thiếu của danh sách; chỉ để xác định W,
   *  không số nào của evH lên thẻ. Gọi qua cfg.evaluateFn (main.js đệm theo nội dung: snap, list.R, chế độ). */
  function futureExposed(f, c) {
    var ev = f.ev;
    if (!f.input || !(ev.r0 <= ev.S) || ev.secured || !f.list) return false;
    var E = engine();
    var evalFn = typeof c.evaluateFn === 'function' ? c.evaluateFn : (E ? function (i, r, e) { return E.evaluate(i, r, e); } : null);
    if (!evalFn) return false;
    var inp = {}, ec = {}, k;
    for (k in f.input) inp[k] = f.input[k];
    inp.R = f.list.R;
    if (f.engineCfg) for (k in f.engineCfg) ec[k] = f.engineCfg[k];
    ec.windows = false;
    var regime = f.hazard && f.hazard.regime ? f.hazard.regime : ev.regime;
    var evH = evalFn(inp, regime, ec);
    return !!(evH && isNum(evH.floor0) && isNum(evH.r0) && evH.floor0 > evH.r0);
  }

  function freshLevel(f, st, c, mode) {
    var ev = f.ev, rec = ev.recommended;
    var x = rec && isNum(rec.x) ? rec.x : 0;
    if (ev.secured) return { level: 0, reason: 'SECURED', mode: mode };
    var cls = hzClass(f);
    var ew = ev.enemyWindow;
    if (cls === 'IMMINENT' && ev.atRisk >= c.minAtRiskKp && x > 0) return { level: 5, reason: 'CRITICAL', mode: mode };
    if (ev.atRisk >= c.minAtRiskKp && ew && ew.kpUntilExposed === 0 && x > 0) return { level: 3, reason: 'EXPOSED', mode: mode };
    var arm = f.hazard && isNum(f.hazard.armBufferKp) ? f.hazard.armBufferKp : 0;
    if (ew && isNum(ew.kpUntilExposed) && ew.kpUntilExposed > 0 && ew.kpUntilExposed <= arm) return { level: 2, reason: 'WINDOW', mode: mode };
    if (ev.atRisk >= c.minAtRiskKp && x === 0) return { level: 2, reason: 'NO_PROFIT', mode: mode };
    var cr = findCreeper(f.boardDiff, c);
    if (cr) return { level: 2, reason: 'CREEP', creeper: cr, mode: mode };
    // rc9 (Y5, C29a): entry vào strike (CHỈ strike; race/shielded/exposed không nâng mức) thì AW đang cọc có mức tối thiểu 2 (lý do ENTRY) để LUÔN có thẻ hành động sống;
    // đã khóa chắc (secured), nhường (conceded) đã trả mức 0 ở trên; entry rời strike thì mức trở lại như policy vốn tính (không giữ mức 2 nhân tạo)
    if (relayOn(c) && hasEntry(f) && f.entry.state === 'strike') return { level: 2, reason: 'ENTRY', mode: mode };
    return { level: 1, reason: 'WATCH', mode: mode };
  }

  /** levelOf(facts, awState, cfg) -> {level: 0|1|2|3|5, reason, mode, hold?, creeper?}. awState có thể null.
   *  hold = true: bên gọi giữ nguyên mức và thẻ hiện có (BEHIND, hoặc bảng cũ đã khóa chờ bảng mới xác nhận). */
  function levelOf(f, st, cfg) {
    var c = mergeCfg(cfg);
    st = st || {};
    var mode = modeOf(f);
    if (st.conceded) return { level: 0, reason: 'CONCEDED', mode: mode };
    if (mode === 'NOLIST') return { level: 0, reason: 'NOLIST', mode: mode };
    var cls = hzClass(f);
    if (mode === 'FRESH') return freshLevel(f, st, c, mode);
    if (mode === 'BEHIND') {
      if (isNum(st.level)) return { level: st.level, reason: st.reason || 'WATCH', mode: mode, hold: true };
      return { level: 1, reason: 'WATCH', mode: mode };
    }
    if (mode === 'AHEAD') {
      var ev = f.ev, x = ev.recommended && isNum(ev.recommended.x) ? ev.recommended.x : 0;
      if (ev.secured) return { level: isNum(st.level) ? st.level : 0, reason: 'SECURED_OLD', mode: mode, hold: true };
      var ew = ev.enemyWindow;
      var E0 = ev.atRisk >= c.minAtRiskKp && x > 0;
      var W = ew ? !!(isNum(ew.atR) && f.list.R <= ew.atR) : futureExposed(f, c);
      if (cls === 'IMMINENT' && (E0 || W)) return { level: 5, reason: 'CRITICAL', mode: mode };
      if (W) return { level: 3, reason: 'EXPOSED', mode: mode };
      var arm = f.hazard && isNum(f.hazard.armBufferKp) ? f.hazard.armBufferKp : 0;
      if (ew && isNum(ew.atR) && f.list.R - ew.atR > 0 && f.list.R - ew.atR <= arm) return { level: 2, reason: 'WINDOW', mode: mode };
      if (ev.atRisk >= c.minAtRiskKp && x === 0) return { level: 2, reason: 'NO_PROFIT', mode: mode };
      return { level: 1, reason: 'WATCH', mode: mode };
    }
    // NOSNAP, NOEV: chỉ CHỜ BẢNG ĐIỂM
    if (f.list.hasChest && cls === 'IMMINENT' && !(st.lastFresh && st.lastFresh.secured)) return { level: 2, reason: 'WAIT_BOARD', mode: mode };
    return { level: 1, reason: 'WATCH', mode: mode };
  }

  function cardTypeForLevel(res) {
    if (res.level === 5) return 'CRITICAL';
    if (res.level === 3) return 'EXPOSED';
    if (res.level === 2) return res.reason === 'WAIT_BOARD' ? 'WAIT_BOARD' : 'ARM';
    return null;
  }

  // ---------------------------------------------------------------------------
  // Dựng thẻ (CARD_SCHEMA)
  // ---------------------------------------------------------------------------
  function dataAge(f, now) {
    if (!f.snap || !isNum(f.snap.ts)) return null;
    return Math.max(0, Math.floor((now - f.snap.ts) / 1000));
  }
  /** 12.13: rương gọn {value, kp, shards, books} (books nguyên văn từ parse). */
  function rewardSubset(r) {
    if (!r || typeof r !== 'object') return null;
    return { value: num(r.value, 0), kp: num(r.kp, 0), shards: num(r.shards, 0), books: Array.isArray(r.books) ? clone(r.books) : [] };
  }
  function listRewardOf(list) { return list && list.hasChest ? rewardSubset(list.reward) : null; }
  function chestsSubset(s) {
    var out = [];
    if (!s || !Array.isArray(s.chests)) return out;
    for (var i = 0; i < s.chests.length && i < s.S; i++) {
      var c = rewardSubset(s.chests[i]);
      out.push({ rank: s.chests[i] && isNum(s.chests[i].rank) ? s.chests[i].rank : i + 1, value: c.value, kp: c.kp, shards: c.shards, books: c.books });
    }
    return out;
  }
  /** card.pushers: tối đa 2 tên khác nhau trong ev.attackSteps (người làm bạn tụt hạng), theo thứ tự. */
  function pushersOf(ev) {
    var out = [], st = ev && Array.isArray(ev.attackSteps) ? ev.attackSteps : [];
    for (var i = 0; i < st.length && out.length < 2; i++) if (st[i] && typeof st[i].name === 'string' && out.indexOf(st[i].name) < 0) out.push(st[i].name);
    return out;
  }
  var RANKING_MAX_ROWS = 16;
  /**
   * LGV-C16 1.1: bảng xếp hạng gọn {rows: [{rank, name, kp, me}], more, moreMaxKp} từ snap.rows (đã loại chủ nhà).
   * rows: người có rank <= S theo hạng tăng (+ dòng của tôi ở cuối nếu hạng của tôi > S); more/moreMaxKp: nhóm rank > S (không tính tôi).
   * Trả null khi snap không có rows.
   */
  function rankingOf(s) {
    if (!s || !Array.isArray(s.rows)) return null;
    var S = isNum(s.S) ? s.S : 0, myRank = s.me && isNum(s.me.rank) ? s.me.rank : null;
    var inside = [], mine = null, more = 0, moreMax = null, i;
    for (i = 0; i < s.rows.length; i++) {
      var r = s.rows[i];
      if (!r || typeof r !== 'object' || !isNum(r.rank)) continue;
      var isMe = myRank !== null && r.rank === myRank;
      var e = { rank: r.rank, name: typeof r.name === 'string' ? r.name : '', kp: num(r.kp, 0), me: isMe };
      if (r.rank <= S) inside.push(e);
      else if (isMe) mine = e;
      else { more++; if (moreMax === null || e.kp > moreMax) moreMax = e.kp; }
    }
    inside.sort(function (a, b) { return a.rank - b.rank; });
    if (inside.length > RANKING_MAX_ROWS) {
      var mi = null;
      for (i = 0; i < inside.length; i++) if (inside[i].me) mi = inside[i];
      inside = inside.slice(0, RANKING_MAX_ROWS);
      if (mi && !inside.some(function (x) { return x.me; })) inside[RANKING_MAX_ROWS - 1] = mi;
    }
    if (mine) {
      if (inside.length >= RANKING_MAX_ROWS) inside = inside.slice(0, RANKING_MAX_ROWS - 1);
      inside.push(mine);
    }
    return { rows: inside, more: more, moreMaxKp: more > 0 ? moreMax : null };
  }
  function snapSubset(s) {
    var o = { ts: s.ts, Q: s.Q, T: s.T, R: s.R, S: s.S, V: clone(s.V), chests: chestsSubset(s), me: s.me ? { rank: s.me.rank, kp: s.me.kp } : null,
      ownerKp: s.owner && isNum(s.owner.kp) ? s.owner.kp : null };
    var rk = rankingOf(s);
    if (rk) o.ranking = rk;
    return o;
  }
  function evSubset(ev) {
    var o = { r0: ev.r0, S: ev.S, regime: ev.regime, floor0: ev.floor0, absFloor0: ev.absFloor0, holdValue: ev.holdValue,
      atRisk: ev.atRisk, secured: ev.secured, locks: clone(ev.locks), ladder: clone(ev.ladder),
      threats: clone((ev.threats || []).slice(0, 3)), recommended: clone(ev.recommended),
      alternatives: clone((ev.alternatives || []).slice(0, 2)),
      enemyWindow: ev.enemyWindow ? clone(ev.enemyWindow) : null, myWindow: ev.myWindow ? clone(ev.myWindow) : null };
    if (ev.best && ev.recommended && (ev.best.type !== ev.recommended.type || ev.best.x !== ev.recommended.x)) o.best = clone(ev.best);
    return o;
  }
  function awBlock(st) { return clone(st.aw); }
  function baseCard(type, layer, st, now, buttons) {
    var card = { v: 1, type: type, layer: layer, now: now, aw: st ? awBlock(st) : null, buttons: buttons };
    // C18: trạng thái nút đã bấm đi theo thẻ để nhãn nút («✅ Đã nạp 05:34», «🔕 Tắt tới 06:34») còn nguyên khi tin được sửa lại
    if (st && Array.isArray(buttons) && buttons.length) {
      var bs = null;
      if (isNum(st.ackedAt)) { bs = bs || {}; bs.ack = st.ackedAt; }
      if (isNum(st.mutedUntil) && isNum(now) && st.mutedUntil > now) { bs = bs || {}; bs.mute = st.mutedUntil; }
      if (bs) card.btnState = bs;
    }
    return card;
  }
  var ACTION_BUTTONS = ['ack', 're', 'mute', 'drop'];
  var NO_ACK_BUTTONS = ['re', 'mute', 'drop'];
  /** 12.6: nút «Đã nạp» (ack) chỉ khi thẻ có số nạp. */
  function buttonsFor(hasNumber, c, f) {
    var b = (hasNumber ? ACTION_BUTTONS : NO_ACK_BUTTONS).slice();
    if (relayOn(c)) b.push(f && f.watched === true ? 'unwatch' : 'watch');      // rc9: nút theo dõi sát chỉ khi relayOn
    return b;
  }
  function recHasX(ev) { return !!(ev && ev.recommended && isNum(ev.recommended.x) && ev.recommended.x > 0); }
  /** 12.5: chỉ số mối đe dọa cho dòng ⚔️: đầu tiên feasible && wouldAttack; không có thì đầu tiên feasible; không có thì phần tử 0; rỗng thì -1. */
  function threatIndex(ev) {
    var ts = ev && Array.isArray(ev.threats) ? ev.threats : [];
    var i;
    for (i = 0; i < ts.length; i++) if (ts[i] && ts[i].feasible && ts[i].wouldAttack) return i;
    for (i = 0; i < ts.length; i++) if (ts[i] && ts[i].feasible) return i;
    return ts.length ? 0 : -1;
  }
  /** card.threat: cùng giá trị (và cùng tham chiếu với card.ev.threats[i] khi i < 3) với phần tử đã chọn của ev.threats. */
  function threatOf(ev, evCard) {
    var i = threatIndex(ev);
    if (i < 0) return null;
    if (evCard && Array.isArray(evCard.threats) && i < evCard.threats.length) return evCard.threats[i];
    return clone(ev.threats[i]);
  }
  function actionCard(type, layer, f, st, now, global, extra, c) {
    var card = baseCard(type, layer, st, now, buttonsFor(recHasX(f.ev), c, f));
    card.fresh = true;
    card.dataAgeSec = dataAge(f, now);
    card.snap = snapSubset(f.snap);
    card.hz = hzOf(f);
    card.ev = evSubset(f.ev);
    card.threat = threatOf(f.ev, card.ev);
    card.pushers = pushersOf(f.ev);
    var inv = f.inventory !== undefined && f.inventory !== null ? f.inventory : (global ? global.inventory : null);
    if (inv) card.inventory = clone(inv);
    var sk = c ? strikeFor(f, c) : null;
    if (sk) card.strike = sk;
    if (relayOn(c)) {
      // rc9: entry (điểm vào hai tầng) và coalition (chỉ ghi nhận, KHÔNG hiện lên tin) mang theo thẻ hành động
      if (hasEntry(f)) card.entry = clone(f.entry);
      if (f.coal && typeof f.coal === 'object') card.coalition = clone(f.coal);
      if (f.watched === true) card.watched = true;
      if (typeof f.src === 'string' && f.src) card.src = f.src;       // nguồn bảng ('scout' | 'game'...) cho chân tin; main cấp f.src
    }
    if (extra) for (var k in extra) card[k] = extra[k];
    return card;
  }
  function staleCard(res, f, st, now, global, remind, c) {
    var type = cardTypeForLevel(res);
    var layer = res.level === 5 ? 'L5' : (res.level === 3 ? 'L3' : 'L2');
    var si = staleInfo(f, now, c);
    var card = baseCard(type, layer, st, now, buttonsFor(!!(si.carry && !si.carry.done && isNum(si.carry.x) && si.carry.x > 0), c, f));
    card.fresh = false;
    card.dataAgeSec = si.ageSec;
    card.hz = hzOf(f);
    card.stale = si;
    var inv = f.inventory !== undefined && f.inventory !== null ? f.inventory : (global ? global.inventory : null);
    if (inv) card.inventory = clone(inv);
    if (type === 'ARM') card.reason = res.reason;
    else if (type === 'CRITICAL') card.remind = remind || null;
    return card;
  }
  function levelCard(res, f, st, now, global, remind, c) {
    var type = cardTypeForLevel(res);
    var layer = res.level === 5 ? 'L5' : (res.level === 3 ? 'L3' : 'L2');
    if (type === 'WAIT_BOARD') return waitBoardCard(f, st, now);
    if (res.mode === 'AHEAD') return staleCard(res, f, st, now, global, remind, c);
    var extra = null;
    if (type === 'ARM') {
      extra = { reason: res.reason };
      if (res.reason === 'CREEP') extra.creeper = clone(res.creeper);
    } else if (type === 'CRITICAL') {
      extra = { remind: remind || null };
    }
    return actionCard(type, layer, f, st, now, global, extra, c);
  }
  // CLEARED (SPEC 11.7, CARD_SCHEMA E2)
  function clearedCard(st, f, now, reason) {
    var card = baseCard('CLEARED', 'L1', st, now, ['re']);
    card.reason = reason;
    var pos;
    if (f && isFresh(f)) {
      pos = { rank: f.ev.r0, kp: f.snap.me ? f.snap.me.kp : 0, chestValue: chestAt(f.snap, f.ev.r0), R: f.snap.R };
    } else if (f && f.list) {
      pos = { rank: null, kp: f.list.m, chestValue: listChestValue(f.list), R: f.list.R };
    } else {
      var ll = st.lastList || { m: 0, value: 0, R: 0 };
      pos = { rank: null, kp: ll.m, chestValue: ll.value, R: ll.R };
    }
    card.pos = pos;
    return card;
  }
  var CLEARABLE = { ARM: 1, EXPOSED: 1, CRITICAL: 1, WAIT_BOARD: 1, ACK_NOT_ENOUGH: 1 };
  function waitBoardCard(f, st, now) {
    var card = baseCard('WAIT_BOARD', 'L2', st, now, ['re', 'mute', 'drop']);
    card.fresh = false;
    card.dataAgeSec = dataAge(f, now);
    card.list = { ts: f.list.ts, T: f.list.T, Q: f.list.Q, R: f.list.R, m: f.list.m, reward: listRewardOf(f.list) };
    card.snapT = f.snap ? f.snap.T : null;
    card.snapMe = f.snap && f.snap.me ? f.snap.me.kp : null;
    card.hz = hzOf(f);
    card.lastFreshSecured = st && st.lastFresh ? st.lastFresh.secured : null;
    return card;
  }
  function oppCard(f, st, now, global, renotify, prevNet, c) {
    return actionCard('OPPORTUNITY', 'L6', f, st, now, global, { renotify: !!renotify, prevNet: renotify ? prevNet : null }, c);
  }
  function ackNotEnoughCard(f, st, now, global, c) {
    var layer = hzClass(f) === 'IMMINENT' ? 'L5' : 'L3';
    var extra = { ackedAt: st.ackedAt };
    if (isNum(st.ackM)) extra.ackM = st.ackM;
    return actionCard('ACK_NOT_ENOUGH', layer, f, st, now, global, extra, c);
  }
  function securedCard(f, st, now, prevLevel, afterAck) {
    var card = baseCard('SECURED', 'L7', st, now, []);
    card.fresh = true;
    card.dataAgeSec = dataAge(f, now);
    card.snap = snapSubset(f.snap);
    card.ev = evSubset(f.ev);
    card.prevLevel = prevLevel;
    card.afterAck = !!afterAck;
    return card;
  }
  function openSoonCard(f, st, now, global, c) {
    var card = baseCard('OPEN_SOON', 'L6', st, now, ['re', 'mute', 'drop']);
    card.fresh = true;
    card.dataAgeSec = dataAge(f, now);
    card.snap = snapSubset(f.snap);
    card.hz = hzOf(f);
    card.ev = evSubset(f.ev);
    card.threat = threatOf(f.ev, card.ev);
    card.pushers = pushersOf(f.ev);
    var inv = f.inventory !== undefined && f.inventory !== null ? f.inventory : (global ? global.inventory : null);
    if (inv) card.inventory = clone(inv);
    var sk = strikeFor(f, c);
    if (sk) card.strike = sk;
    return card;
  }
  function openSoonNow(f) {
    if (!isFresh(f) || !f.ev.myWindow || !isNum(f.ev.myWindow.kpUntilOpen)) return false;
    var arm = f.hazard && isNum(f.hazard.armBufferKp) ? f.hazard.armBufferKp : 0;
    return f.ev.myWindow.kpUntilOpen > 0 && f.ev.myWindow.kpUntilOpen <= arm;
  }
  function supersededCard(st, now, oldType, oldLayer) {
    var card = baseCard('SUPERSEDED', 'L1', st, now, []);
    card.supersededType = oldType || 'ARM';
    card.supersededLayer = oldLayer || 'L2';
    card.atTs = now;
    return card;
  }
  function layerOfType(t) {
    return t === 'CRITICAL' ? 'L5' : (t === 'EXPOSED' ? 'L3' : (t === 'ARM' || t === 'WAIT_BOARD' ? 'L2' : (t === 'OPPORTUNITY' ? 'L6' : 'L3')));
  }

  function diffSubset(bd) {
    return { dtMs: bd.dtMs, R: clone(bd.R), dT: bd.dT, ownerDelta: bd.ownerDelta, myDelta: bd.myDelta, othersDelta: bd.othersDelta,
      me: clone(bd.me), overtakers: clone(bd.overtakers || []) };
  }
  function earlyCard(f, st, now, tsPrev, tsCurr) {
    var card = baseCard('BREACH_EARLY', 'L4', st, now, ['re', 'mute', 'drop']);
    card.fresh = f.fresh === true;
    card.dataAgeSec = dataAge(f, now);
    card.listDiff = clone(f.listDiff);
    card.listT = f.list.T; card.listQ = f.list.Q; card.listReward = listRewardOf(f.list);      // F2: T/Q cho khối tiến độ (R = listDiff.RCurr)
    card.tsPrev = tsPrev; card.tsCurr = tsCurr;
    card.mNow = f.list.m;
    if (f.snap) { card.lastSnapV = clone(f.snap.V); card.lastSnapTs = f.snap.ts; }
    if (f.hazard) card.hz = hzOf(f);
    return card;
  }
  function breachTs(f, bd) {
    var tsCurr = f.snap && isNum(f.snap.ts) ? f.snap.ts : null;
    var tsPrev = isNum(f.prevSnapTs) ? f.prevSnapTs : (tsCurr !== null && isNum(bd.dtMs) ? tsCurr - bd.dtMs : tsCurr);
    return { tsPrev: tsPrev, tsCurr: tsCurr };
  }
  function breachCard(f, st, now, global, followsEarly, c) {
    var bd = f.boardDiff, ts = breachTs(f, bd);
    var fresh = isFresh(f);
    var withRec = fresh && recHasX(f.ev);
    var card = baseCard('BREACH', 'L4', st, now, buttonsFor(withRec, c, f));
    card.fresh = fresh;
    card.dataAgeSec = dataAge(f, now);
    card.followsEarly = !!followsEarly;
    card.tsPrev = ts.tsPrev; card.tsCurr = ts.tsCurr;
    card.diff = diffSubset(bd);
    card.snap = f.snap ? snapSubset(f.snap) : null;
    card.hz = hzOf(f);
    if (fresh) {
      card.ev = evSubset(f.ev);
      card.threat = threatOf(f.ev, card.ev);
    card.pushers = pushersOf(f.ev);
      var inv = f.inventory !== undefined && f.inventory !== null ? f.inventory : (global ? global.inventory : null);
      if (inv) card.inventory = clone(inv);
      var sk = c ? strikeFor(f, c) : null;
      if (sk) card.strike = sk;
    } else if (f.list) {
      // F2: không fresh thì T/Q/R lấy từ danh sách (HỢP ĐỒNG mục 2); R = list.R
      card.listT = f.list.T; card.listQ = f.list.Q; card.listR = f.list.R;
    }
    return card;
  }

  // ---------------------------------------------------------------------------
  // Quan sát: cập nhật các trường theo dõi của trạng thái AW
  // ---------------------------------------------------------------------------
  function observe(st, f, c) {
    var prevFresh = st.lastFresh, prevList = st.lastList;
    st.aw = identityOf(f, st.aw, classOf(f, st, c));
    if (f.list) {
      st.lastList = { ts: f.list.ts, R: f.list.R, m: f.list.m, T: f.list.T, Q: f.list.Q,
        value: f.list.hasChest && f.list.reward && isNum(f.list.reward.value) ? f.list.reward.value : 0, hasChest: !!f.list.hasChest, reward: listRewardOf(f.list) };
      if (st.minR === null || f.list.R < st.minR) st.minR = f.list.R;
      st.missingSince = null;
    }
    if (isFresh(f)) {
      var cv = chestAt(f.snap, f.ev.r0);
      st.lastFresh = { secured: !!f.ev.secured, r0: f.ev.r0, chestValue: cv, ts: f.snap.ts };
      if (st.lossPrior && cv >= st.lossPrior.chestValue) st.lossPrior = null;
    }
    return { prevFresh: prevFresh, prevList: prevList };
  }
  function noteLossPrior(st, prevFresh) {
    if (!st.lossPrior && prevFresh) st.lossPrior = { r0: prevFresh.r0, chestValue: prevFresh.chestValue, ts: prevFresh.ts };
  }

  // ---------------------------------------------------------------------------
  // decide
  // ---------------------------------------------------------------------------
  function strip(d) {
    if (d.type === 'SEND') return { type: 'SEND', key: d.key, layer: d.layer, sound: !!d.sound, card: d.card };
    if (d.type === 'EDIT') return { type: 'EDIT', msgId: d.msgId, key: d.key, sound: false, card: d.card };
    return { type: 'DELETE', msgId: d.msgId };
  }

  function G_newCtx(now, c, global) { return { now: now, c: c, global: global, drafts: [], seq: 0 }; }

  function draftSend(G, st, role, card, sound, o) {
    G.seq++;
    if (role === 'lvl') st.gated = false;
    var d = { type: 'SEND', key: 'A:' + role + ':' + st.aw.awKey + ':' + G.now + ':' + G.seq, layer: card.layer, sound: !!sound, card: card,
      _st: st, _role: role, _batch: !!(o && o.batch), _exempt: !!(o && o.exempt), _f: o && o.f ? o.f : null, _res: o && o.res ? o.res : null,
      _level: o && isNum(o.level) ? o.level : 0, _stale: !!(o && o.stale), _wasDig: !!st.inDigest };
    G.drafts.push(d);
    return d;
  }
  function draftEdit(G, msgId, card, key) {
    G.drafts.push({ type: 'EDIT', msgId: msgId, card: card, key: key !== undefined ? key : 'A:edt:' + (card.aw ? card.aw.awKey : '') + ':' + G.now + ':' + (++G.seq) });
  }
  function draftDelete(G, msgId) { G.drafts.push({ type: 'DELETE', msgId: msgId }); }
  /** RS2-07: đồng hồ lùi: mọi mốc đã lưu nằm ở tương lai thì kéo về now (đếm lại theo đồng hồ mới). */
  function clampTs(o, keys, now) { if (!o || typeof o !== 'object') return; for (var i = 0; i < keys.length; i++) if (isNum(o[keys[i]]) && o[keys[i]] > now) o[keys[i]] = now; }
  function clampGlobal(g, now) {
    clampTs(g.board, ['lastEditTs', 'pendingTs'], now); clampTs(g.digest, ['lastEditAt', 'pendingTs'], now); clampTs(g.health, ['lastRemindAt', 'pendingTs'], now);
  }
  function clampState(state, global, now) {
    for (var k in state) {
      var s = state[k];
      if (!s || typeof s !== 'object') continue;
      clampTs(s, ['levelSince', 'lastSentAt', 'lastSoundAt', 'pendingTs', 'lastRemindAt', 'lastRingAt', 'staleEditAt', 'ackedAt', 'missingSince'], now);
      clampTs(s.early, ['ts'], now); clampTs(s.opp, ['editAt'], now);
    }
    clampGlobal(global, now);
  }
  function pendingValid(st, now, c) { return st.pendingKey && st.pendingTs !== null && now - st.pendingTs < c.pendingTtlMs; }
  function supersedeOld(G, st, oldMsgId, oldType, oldLayer) {
    if (oldMsgId === null || oldMsgId === undefined) return;
    if (!ACTION_CARD_TYPES[oldType]) return;
    draftEdit(G, oldMsgId, supersededCard(st, G.now, oldType, oldLayer));
  }

  /** 12.4: AW mức 2 chưa có tin sống chỉ được SEND tin riêng khi đủ điều kiện; mức khác luôn đúng. */
  function levelSendOk(f, res, c) {
    if (res.level !== 2) return true;
    var ev = f.ev;
    if (ev && recHasX(ev)) return true;
    if (res.reason === 'CREEP' || res.reason === 'ENTRY') return true;
    if (res.reason === 'WINDOW') {
      if (!ev) return true;
      var ew = ev.enemyWindow, left = null;
      if (ew) {
        if (res.mode === 'AHEAD') left = isNum(ew.atR) && f.list ? f.list.R - ew.atR : null;
        else left = isNum(ew.kpUntilExposed) ? ew.kpUntilExposed : null;
      }
      var eta = f.hazard && isNum(f.hazard.etaMin) ? f.hazard.etaMin : null;
      var near = (left !== null && left <= c.armSendKp) || (eta !== null && eta <= c.armSendEtaMin);
      return near && chestAt(f.snap, ev.r0) >= c.minAtRiskKp;
    }
    if (res.reason === 'NO_PROFIT') return !!ev && isNum(ev.atRisk) && ev.atRisk >= c.noProfitMinKp;
    return true;
  }
  /** Tin mức đang sống (đã có msgId, đang chờ msgId, hoặc nằm trong tin tổng hợp). */
  /** Tin mức còn nằm trong chat (thẻ CLEARED/SECURED cũ không tính là tin sống của mức). */
  function hasActionMsg(st) { return st.msgId !== null && st.msgId !== undefined && st.msgType !== 'CLEARED' && st.msgType !== 'SECURED'; }
  function hasLiveMsg(st, now, c) { return hasActionMsg(st) || !!st.inDigest || !!pendingValid(st, now, c); }
  function hasLevelDraft(G, st) {
    for (var i = 0; i < G.drafts.length; i++) if (G.drafts[i].type === 'SEND' && G.drafts[i]._role === 'lvl' && G.drafts[i]._st === st) return true;
    return false;
  }
  /** Chữ ký myWindow hiển thị trên thẻ mức (12.3): chỉ khi fresh và net >= oppMinNetKp. */
  function myWinSig(f, c) {
    var mw = isFresh(f) ? f.ev.myWindow : null;
    return mw && isNum(mw.net) && mw.net >= c.oppMinNetKp ? JSON.stringify(mw) : null;
  }

  function setLevelBookkeeping(st, res, f, now, c) {
    st.cardType = cardTypeForLevel(res);
    st.reason = res.reason;
    var fresh = isFresh(f);
    st.lastMyWin = fresh ? myWinSig(f, c) : null;
    st.lastRecKey = fresh ? recKeyOf(f.ev) : null;
    st.lastRecX = fresh && f.ev.recommended ? f.ev.recommended.x : null;
    if (relayOn(c)) st.lastEntrySig = entrySigOf(f, c);      // rc9: chữ ký entry đã hiển thị (chỉ khi relayOn; không thêm khóa vào trạng thái rc8)
    st.msgStale = res.mode === 'AHEAD' && !!st.cardType && st.cardType !== 'WAIT_BOARD';
    if (st.msgStale) { var si = staleInfo(f, now, c); st.lastCarry = carryKeyOf(si.carry); st.lastD = si.d; } else { st.lastCarry = null; st.lastD = null; }
    st.staleEditAt = now;
  }

  function stepAW(G, st, f, ob) {
    var now = G.now, c = G.c, global = G.global;
    var fresh = isFresh(f);
    var res = levelOf(f, st, c);
    var L = res.level, prev = st.level || 0;
    var mode = res.mode;
    var muted = isMuted(st, global, now);
    var breachThisTick = false;     // thẻ BỊ VƯỢT đầy đủ đã phát ở nhịp này (11.6): thẻ mức tăng thì SEND không chuông
    var didSendLevel = false;
    var oldMsg = { id: st.msgId, type: st.msgType, layer: st.msgType ? layerOfType(st.msgType) : null };

    // ---- BỊ VƯỢT (L4), SPEC 11.6
    if (st.early && now - st.early.ts > c.earlyTtlMs) st.early = null;
    // RS2-13: tin báo sớm có kết quả SEND đến muộn (sau khi st.early đã bị thay) thì thay bằng SUPERSEDED
    if (st.earlyOrphans && st.earlyOrphans.length) {
      for (var oi = 0; oi < st.earlyOrphans.length; oi++) draftEdit(G, st.earlyOrphans[oi], supersededCard(st, now, 'BREACH_EARLY', 'L4'));
      st.earlyOrphans = [];
    }
    var lsd = f.listDiff;
    var drop = !!(lsd && !lsd.reset && !st.conceded && (lsd.chestDrop || lsd.lostChest) && f.list);
    var bd = f.boardDiff;
    var full = !!(bd && !bd.reset && bd.me && isNum(bd.me.rankCurr) && isNum(bd.me.rankPrev) && bd.me.rankCurr > bd.me.rankPrev);
    if (full && st.conceded) {
      // RS2-04: đã nhường rương: chỉ ghi nhận, không phát thẻ BỊ VƯỢT
      noteLossPrior(st, ob.prevFresh);
      var tsC = breachTs(f, bd);
      st.lastBreach = { tsPrev: tsC.tsPrev, tsCurr: tsC.tsCurr, diff: diffSubset(bd) };
      if (st.early && st.early.msgId !== null && st.early.msgId !== undefined) draftEdit(G, st.early.msgId, supersededCard(st, now, 'BREACH_EARLY', 'L4'));
      st.early = null;
    } else if (full) {
      noteLossPrior(st, ob.prevFresh);
      var early = st.early;
      var card = breachCard(f, st, now, global, !!(early && early.msgId !== null && early.msgId !== undefined), c);
      var rec0 = fresh ? f.ev.recommended : null;
      var sound = hzClass(f) === 'IMMINENT' || (fresh && L >= 3) || !!(fresh && rec0 && rec0.x > 0 && rec0.net >= c.hotNetKp);
      var ts = breachTs(f, bd);
      st.lastBreach = { tsPrev: ts.tsPrev, tsCurr: ts.tsCurr, diff: diffSubset(bd) };
      if (early && early.msgId !== null && early.msgId !== undefined) {
        if (sound && !early.sound) {
          draftSend(G, st, 'brc', card, sound, { exempt: true });
          draftEdit(G, early.msgId, supersededCard(st, now, 'BREACH_EARLY', 'L4'));
        } else {
          draftEdit(G, early.msgId, card);
        }
      } else {
        draftSend(G, st, 'brc', card, sound, { exempt: true });
      }
      st.early = null;
      breachThisTick = true;
    } else if (drop) {
      noteLossPrior(st, ob.prevFresh);
      var tsPrev = f.prevList && isNum(f.prevList.ts) ? f.prevList.ts : (ob.prevList ? ob.prevList.ts : f.list.ts);
      var ecard = earlyCard(f, st, now, tsPrev, f.list.ts);
      if (st.early && st.early.msgId !== null && st.early.msgId !== undefined) {
        draftEdit(G, st.early.msgId, supersededCard(st, now, 'BREACH_EARLY', 'L4'));
      }
      var es = hzClass(f) === 'IMMINENT' || prev >= 3;
      draftSend(G, st, 'early', ecard, es, { exempt: true });
      st.early = { msgId: null, ts: now, sound: es, tsPrev: tsPrev, tsCurr: f.list.ts };
    }

    // ---- Tự đặt "Đã nạp" khi bảng cũ và tôi đã nạp thêm (SPEC 11.1)
    if (mode === 'AHEAD' && st.ackedAt === null && !st.conceded) {
      var si0 = staleInfo(f, now, c);
      if (si0.a > 0) { st.ackedAt = now; st.ackM = f.snap.me ? f.snap.me.kp : 0; }
    }

    // ---- Đã nạp (rule 8): xử lý khi bảng điểm mới kế tiếp về
    var afterAck = false, ackNotEnough = false;
    if (st.ackedAt !== null && f.snapIsNew && fresh && f.snap.ts > st.ackedAt && !st.conceded) {
      if (f.ev.secured) afterAck = true;
      else if (f.ev.recommended && f.ev.recommended.x > 0) ackNotEnough = true;
    }

    // ---- rc9 Y5 (C29a): entry vừa vào strike -> gửi lại thẻ hành động CÓ CHUÔNG một lần (chỉ relayOn; fresh; đã có thẻ hành động, tức mức >= 2)
    var entryDue = false, entryRingKind = null, entryRingDone = false, entrySig = null;
    if (relayOn(c) && fresh && hasEntry(f)) {
      entrySig = entrySigOf(f, c);
      entryDue = entryRingStep(st.entryRing, f.entry.state, f.snap.R, f.snap.Q, now, c, true).ring;
      if (entryDue && !st.conceded && !res.hold && res.level >= 2 && !G.baseline) entryRingKind = f.entry.state;
    }

    // ---- Mức
    var holdAll = !!res.hold;
    if (holdAll) {
      // BEHIND, hoặc bảng cũ đã khóa chờ bảng mới: giữ nguyên mức và thẻ mức, không nhắc
    } else if (ackNotEnough) {
      var acard = ackNotEnoughCard(f, st, now, global, c);
      supersedeOld(G, st, oldMsg.id, oldMsg.type, oldMsg.layer);
      draftSend(G, st, 'lvl', acard, true, { exempt: true, level: Math.max(L, 2) });
      st.msgId = null; st.msgLevel = L; st.msgType = 'ACK_NOT_ENOUGH';
      setLevelBookkeeping(st, res, f, now, c);
      st.lastSentAt = now; st.lastRemindAt = null; st.remindCount = 0; st.inDigest = false;
      didSendLevel = true;
    } else if (L >= 2) {
      var type = cardTypeForLevel(res);
      var stale = mode === 'AHEAD' && type !== 'WAIT_BOARD';
      var recKey = fresh ? recKeyOf(f.ev) : null;
      var recX = fresh && f.ev.recommended ? f.ev.recommended.x : null;
      var sinfo = stale ? staleInfo(f, now, c) : null;
      var carryKey = sinfo ? carryKeyOf(sinfo.carry) : null;
      // 11.4: x tăng từ 1 KP thì sửa; x giảm từ refreshMinDeltaKp thì sửa; đổi loại phương án thì sửa
      var recChanged = recKey !== null && st.lastRecKey !== null && (
        recKey.split(':')[0] !== st.lastRecKey.split(':')[0] ||
        (recX !== null && st.lastRecX !== null && (recX - st.lastRecX >= 1 || st.lastRecX - recX >= c.refreshMinDeltaKp)));
      var changed = st.cardType !== type || st.reason !== res.reason || (!!st.msgStale) !== stale || recChanged ||
        (recKey !== null && st.lastRecKey === null) ||
        (fresh && myWinSig(f, c) !== (st.lastMyWin === undefined ? null : st.lastMyWin)) ||
        (stale &&(carryKey !== st.lastCarry || (now - (st.staleEditAt || 0) >= c.staleEditMs && sinfo.d !== st.lastD))) ||
        (relayOn(c) && entrySig !== (st.lastEntrySig === undefined ? null : st.lastEntrySig));
      var canSendFresh = !G.baseline;
      // nhắc lại mức 5 (rule 5; khi AHEAD dùng thẻ dạng bảng cũ)
      if (L === 5 && prev === 5 && st.ackedAt === null && !muted && !st.noRemind && st.remindCount < c.criticalMaxReminds) {
        var base = st.lastRemindAt !== null ? st.lastRemindAt : (st.lastSentAt !== null ? st.lastSentAt : st.levelSince);
        if (base !== null && now - base >= c.criticalRemindMs) {
          var rcard = levelCard(res, f, st, now, global, { n: st.remindCount + 1, max: c.criticalMaxReminds }, c);
          if (st.msgId !== null && st.msgId !== undefined) draftDelete(G, st.msgId);
          draftSend(G, st, 'lvl', rcard, true, { exempt: true, level: 5, stale: stale });
          st.msgId = null; st.msgType = 'CRITICAL'; st.msgLevel = 5;
          setLevelBookkeeping(st, res, f, now, c);
          st.remindCount += 1; st.lastRemindAt = now; st.lastSentAt = now; st.inDigest = false;
          didSendLevel = true;
        }
      }
      if (!didSendLevel) {
        var staleNoNumber = !!st.msgStale && !!st.ringedStale && !(isNum(st.lastCarry) && st.lastCarry > 0);
        var exceptionSend = !stale && fresh && L >= 3 && !!f.ev.recommended && f.ev.recommended.x > 0 && staleNoNumber && !G.baseline;
        if (exceptionSend) {
          // 11.1: lần đầu User nhận được con số sau một tin dạng bảng cũ đã kêu mà chưa có số
          var xcard = levelCard(res, f, st, now, global, null, c);
          supersedeOld(G, st, oldMsg.id, oldMsg.type, oldMsg.layer);
          draftSend(G, st, 'lvl', xcard, true, { batch: false, exempt: true, f: f, res: res, level: L, stale: false });
          st.msgId = null; st.msgType = type; st.msgLevel = L;
          setLevelBookkeeping(st, res, f, now, c);
          st.lastSentAt = now; st.inDigest = false;
        } else if (L > prev) {
          if (G.baseline) {
            // giai đoạn dựng mốc (11.5)
            if (L === 5 && G.baseline.critLeft > 0) {
              G.baseline.critLeft -= 1;
              var bcard = levelCard(res, f, st, now, global, null, c);
              supersedeOld(G, st, oldMsg.id, oldMsg.type, oldMsg.layer);
              draftSend(G, st, 'lvl', bcard, true, { batch: false, exempt: true, f: f, res: res, level: L, stale: stale });
              st.msgId = null; st.msgType = type; st.msgLevel = L;
              st.lastSentAt = now; st.remindCount = 0; st.lastRemindAt = null; st.inDigest = false;
            } else if (L === 5) {
              st.noRemind = true;        // vượt trần: không phát, không nhắc cho tới khi mức tăng lại
            } else {
              st.baselineHeld = true;    // mức 2, 3: để dành cho thẻ TỔNG HỢP cuối giai đoạn
            }
            setLevelBookkeeping(st, res, f, now, c);
          } else {
            // mức tăng (rule 2) với chống kêu lại (11.2)
            var reRing = st.lastRingAt !== null && now - st.lastRingAt < c.reRingMs && st.lastRingLevel >= L;
            var ncard = levelCard(res, f, st, now, global, null, c);
            if (L === 2 && !levelSendOk(f, res, c) && !hasLiveMsg(st, now, c)) {
              // 12.4: mức 2 dưới ngưỡng gửi tin riêng: chỉ nằm trong bảng ghim
              st.gated = true;
              setLevelBookkeeping(st, res, f, now, c);
            } else if (reRing) {
              if (st.msgId !== null && st.msgId !== undefined) {
                draftEdit(G, st.msgId, ncard, st.aw.awKey);
                st.msgType = type; st.msgLevel = L;
              } else if (!pendingValid(st, now, c)) {
                draftSend(G, st, 'lvl', ncard, false, { batch: L <= 3, exempt: false, f: f, res: res, level: L, stale: stale });
                st.msgId = null; st.msgType = type; st.msgLevel = L; st.lastSentAt = now; st.inDigest = false;
              }
              setLevelBookkeeping(st, res, f, now, c);
            } else {
              supersedeOld(G, st, oldMsg.id, oldMsg.type, oldMsg.layer);
              draftSend(G, st, 'lvl', ncard, (L >= 3 && !breachThisTick) || !!entryRingKind, { batch: L <= 3 && !entryRingKind, exempt: L === 5, f: f, res: res, level: L, stale: stale });
              if (entryRingKind) entryRingDone = true;       // rc9: thẻ mức tăng mang entry strike thì CHÍNH nó kêu, không gửi thêm
              st.msgId = null; st.msgType = type; st.msgLevel = L;
              setLevelBookkeeping(st, res, f, now, c);
              st.lastSentAt = now; st.remindCount = 0; st.lastRemindAt = null; st.inDigest = false;
            }
          }
        } else if (L === prev) {
          var gatedWait = st.gated && !hasLiveMsg(st, now, c);      // 12.4: đang bị chặn, kiểm lại ngưỡng mỗi nhịp
          // RS2-01: SEND tin mức thất bại (không msgId, không chờ, không nằm trong tin tổng hợp): gửi lại, giãn nhịp sendRetryMs
          var sendLost = !G.baseline && (st.msgId === null || st.msgId === undefined) && !st.inDigest && !st.gated && !st.baselineHeld && !st.noRemind &&
            !!st.msgType && st.msgType !== 'CLEARED' && st.msgType !== 'SECURED' && !pendingValid(st, now, c) && st.lastSentAt !== null && now - st.lastSentAt >= c.sendRetryMs;
          if (entryRingKind && hasActionMsg(st) && !st.inDigest && !pendingValid(st, now, c) && !gatedWait) {
            // rc9: gửi lại thẻ hành động (đã mang entry mới) CÓ CHUÔNG; tin cũ sửa thành «đã thay» (một AW một tin sống)
            var entryCard = levelCard(res, f, st, now, global, null, c);
            supersedeOld(G, st, oldMsg.id, oldMsg.type, oldMsg.layer);
            draftSend(G, st, 'lvl', entryCard, true, { batch: false, exempt: false, f: f, res: res, level: L, stale: false });
            entryRingDone = true;
            st.msgId = null; st.msgType = type; st.msgLevel = L;
            setLevelBookkeeping(st, res, f, now, c);
            st.lastSentAt = now; st.inDigest = false;
          } else if (changed || gatedWait || sendLost) {
            if (G.baseline && L < 5 && (st.msgId === null || st.msgId === undefined)) {
              st.baselineHeld = true;
              setLevelBookkeeping(st, res, f, now, c);
            } else if (st.msgId !== null && st.msgId !== undefined && (hasActionMsg(st) || !gatedWait)) {
              draftEdit(G, st.msgId, levelCard(res, f, st, now, global, null, c), st.aw.awKey);
              st.msgType = type; st.msgLevel = L;
              setLevelBookkeeping(st, res, f, now, c);
            } else if (st.inDigest) {
              // 12.8: AW nằm trong tin tổng hợp: tin tổng hợp được EDIT ở cuối nhịp (refreshDigest), không SEND tin lẻ
              setLevelBookkeeping(st, res, f, now, c);
            } else if (!pendingValid(st, now, c) && !st.noRemind) {
              if (L === 2 && !levelSendOk(f, res, c)) {
                st.gated = true;
                setLevelBookkeeping(st, res, f, now, c);
              } else {
                // tin riêng chưa từng gửi (hoặc vừa qua ngưỡng 12.4): gửi tin mới không chuông
                draftSend(G, st, 'lvl', levelCard(res, f, st, now, global, null, c), sendLost && L >= 3, { batch: L <= 3, exempt: false, f: f, res: res, level: L, stale: stale });
                st.msgId = null; st.msgType = type; st.msgLevel = L;
                setLevelBookkeeping(st, res, f, now, c);
                st.lastSentAt = now; st.inDigest = false;
              }
            }
          }
        } else {
          // mức giảm nhưng vẫn >= 2: EDIT tại chỗ, không chuông (rule 4)
          if (st.msgId !== null && st.msgId !== undefined) {
            draftEdit(G, st.msgId, levelCard(res, f, st, now, global, null, c), st.aw.awKey);
            st.msgType = type; st.msgLevel = L;
          }
          setLevelBookkeeping(st, res, f, now, c);
        }
      }
    } else {
      // L < 2
      if (prev >= 2 && L === 0 && fresh && f.ev.secured) {
        var scard = securedCard(f, st, now, prev, afterAck);
        st.lastRingAt = null; st.lastRingLevel = 0;      // RS2-03: sau ĐÃ KHÓA, đe dọa mới là chuyện mới: chống kêu lại 11.2 không áp
        if (st.msgId !== null && st.msgId !== undefined) {
          draftEdit(G, st.msgId, scard, st.aw.awKey);
          st.msgType = 'SECURED'; st.msgLevel = 0;
        } else if (!pendingValid(st, now, c) && !G.baseline && !st.gated) {
          // 12.8: trong giai đoạn dựng mốc không phát SECURED mới (chỉ ghi cờ); 12.4: AW chưa từng có tin (bị chặn) thì không có gì để "khóa"
          draftSend(G, st, 'lvl', scard, false, {});
          st.msgId = null; st.msgType = 'SECURED'; st.msgLevel = 0; st.lastSentAt = now;
        }
      } else if (prev >= 2 && st.msgId !== null && st.msgId !== undefined && CLEARABLE[st.msgType]) {
        // 11.7: không để lại số khuyên đã lỗi thời
        draftEdit(G, st.msgId, clearedCard(st, f, now, res.reason === 'CONCEDED' ? 'CONCEDED' : 'NO_RISK'), st.aw.awKey);
        st.msgType = 'CLEARED'; st.msgLevel = 0; st.clearedReason = res.reason === 'CONCEDED' ? 'CONCEDED' : 'NO_RISK';
      }
      if (prev >= 2) { st.cardType = null; st.reason = null; st.lastRecKey = null; st.lastRecX = null; st.msgStale = false; st.lastCarry = null; st.lastD = null; }
      st.remindCount = 0; st.lastRemindAt = null; st.baselineHeld = false; st.gated = false; st.inDigest = false; st.lastMyWin = null;
      if (relayOn(c)) st.lastEntrySig = null;
    }
    if (!holdAll) {
      if (L !== prev) st.levelSince = now;
      st.level = L;
      if (L !== 5) st.noRemind = false;
    }
    // ---- rc9: ghi nhận trạng thái chuông của entry. entryDue mà chưa gửi được (mức < 2, chưa có thẻ, thẻ trong tin tổng hợp...) thì GIỮ NGUYÊN (hold):
    // chưa tính là đã kêu, lần sau còn điều kiện thì kêu tiếp.
    if (relayOn(c) && fresh && hasEntry(f)) {
      var holdRing = entryDue && !entryRingDone;
      var rr = entryRingStep(st.entryRing, f.entry.state, f.snap.R, f.snap.Q, now, c, holdRing);
      if (!holdRing) st.entryRing = rr.rs;
    }

    // ---- Đã nạp: xóa dấu sau khi bảng điểm mới về
    // RS2-02: bảng mới về (kể cả lúc danh sách đã đi trước) mà đã chứa phần nạp của tôi thì thôi coi là "đã nạp, chờ bảng"
    if (st.ackedAt !== null && f.snapIsNew && f.snap && isNum(f.snap.ts) && f.snap.ts > st.ackedAt &&
      (fresh || (f.list && f.snap.me && isNum(f.snap.me.kp) && isNum(f.list.m) && f.snap.me.kp >= f.list.m))) { st.ackedAt = null; st.ackM = null; }

    // ---- SẮP MỞ CỬA (L6, không chuông): một lần mỗi lần cửa tiến vào vùng đệm
    // 12.3: không phát tin riêng khi AW đang có tin mức sống (nội dung myWindow nằm ở dòng ⏭ của thẻ mức, đổi thì EDIT);
    // chỉ phát khi net >= oppMinNetKp; 12.8: trong giai đoạn dựng mốc chỉ ghi cờ.
    var liveLevel = L >= 2 && (hasLiveMsg(st, now, c) || st.baselineHeld || hasLevelDraft(G, st));
    if (isFresh(f) && !st.conceded) {
      var osNow = openSoonNow(f);
      if (osNow && !st.openSoon) {
        if (G.baseline || liveLevel) st.openSoon = true;
        else if (f.ev.myWindow && isNum(f.ev.myWindow.net) && f.ev.myWindow.net >= c.oppMinNetKp) {
          draftSend(G, st, 'open', openSoonCard(f, st, now, global, c), false, {});
          st.openSoon = true;
        }
      } else if (!osNow) st.openSoon = false;
    }

    // ---- CƠ HỘI (L6)
    var oppNow = fresh && !st.conceded && f.ev.recommended && (f.ev.recommended.type === 'UPGRADE_LOCK' || f.ev.recommended.type === 'JUMP');
    if (oppNow) {
      var net = f.ev.recommended.net;
      var oppHot = net >= c.hotNetKp || hzClass(f) === 'IMMINENT';
      if (L >= 2 || ackNotEnough) {
        // RS2-06: đã có thẻ mức thay thế: tin CƠ HỘI cũ không được giữ con số khuyên lỗi thời
        if (st.opp && st.opp.msgId !== null && st.opp.msgId !== undefined) { draftEdit(G, st.opp.msgId, supersededCard(st, now, 'OPPORTUNITY', 'L6')); st.opp = null; }
        if (!st.opp) st.opp = { msgId: null, net: net };
      } else if (!st.opp) {
        if (net >= c.oppMinNetKp) {
          if (!G.baseline) {
            draftSend(G, st, 'opp', oppCard(f, st, now, global, false, null, c), oppHot, {});
          }
          st.opp = { msgId: null, net: net, shownNet: net, editAt: now, renotify: false, prevNet: null };
        }
      } else if (net - st.opp.net >= c.oppRenotifyKp) {
        if (G.baseline) {
          st.opp.net = net;
        } else {
          var oc2 = oppCard(f, st, now, global, true, st.opp.net, c);
          if (st.opp.msgId !== null && st.opp.msgId !== undefined) draftEdit(G, st.opp.msgId, supersededCard(st, now, 'OPPORTUNITY', 'L6'));
          draftSend(G, st, 'opp', oc2, oppHot, {});
          st.opp = { msgId: null, net: net, shownNet: net, editAt: now, renotify: true, prevNet: st.opp.net };
        }
      } else if (st.opp.msgId !== null && st.opp.msgId !== undefined && net !== st.opp.shownNet && now - (st.opp.editAt || 0) >= c.staleEditMs) {
        // 12.3: OPPORTUNITY lặp lại của cùng AW: EDIT tin cũ, không chuông
        draftEdit(G, st.opp.msgId, oppCard(f, st, now, global, !!st.opp.renotify, st.opp.prevNet === undefined ? null : st.opp.prevNet, c));
        st.opp.shownNet = net; st.opp.editAt = now;
      }
    } else if ((fresh || st.conceded) && st.opp) {
      // RS2-06: cơ hội đã hết: sửa tin cũ thành SUPERSEDED (SPEC 11.7)
      if (st.opp.msgId !== null && st.opp.msgId !== undefined) draftEdit(G, st.opp.msgId, supersededCard(st, now, 'OPPORTUNITY', 'L6'));
      st.opp = null;
    }
    return res;
  }

  function completedCard(st, now, how, c, snap) {
    var ll = st.lastList || { ts: now, R: 0, m: 0, value: 0 };
    var prior = st.lossPrior || (st.lastFresh ? { r0: st.lastFresh.r0, chestValue: st.lastFresh.chestValue, ts: st.lastFresh.ts } : null);
    var card = baseCard('COMPLETED', 'L7', st, now, []);
    card.how = how;
    card.final = { rank: st.lastFresh ? st.lastFresh.r0 : null, chestValue: ll.value,
      rankExact: !!(st.lastFresh && st.lastFresh.chestValue === ll.value), listTs: ll.ts };
    card.final.reward = ll.reward ? clone(ll.reward) : null;
    card.deposited = ll.m;
    // LGV-C16 1.2: bảng xếp hạng từ snapshot cuối cùng còn giữ của AW này (nếu có)
    var rk = snap ? rankingOf(snap) : null;
    if (rk) { card.ranking = rk; card.rankingS = snap.S; card.rankingV = clone(snap.V); }
    if (prior) card.prior = { r0: prior.r0, chestValue: prior.chestValue, ts: prior.ts };
    if (prior && ll.value < prior.chestValue && st.lastBreach) card.lastBreach = clone(st.lastBreach);
    var from = now - c.sentLogWindowMs, log = [];
    for (var i = 0; i < st.sentLog.length; i++) if (st.sentLog[i].ts >= from) log.push({ ts: st.sentLog[i].ts, layer: st.sentLog[i].layer });
    log.sort(function (a, b) { return a.ts - b.ts; });
    card.sentLog = log;
    return card;
  }

  function stepCompleted(G, st, how, snap) {
    var now = G.now;
    var card = completedCard(st, now, how, G.c, snap);
    if (st.msgId !== null && st.msgId !== undefined) supersedeOld(G, st, st.msgId, st.msgType, layerOfType(st.msgType));
    draftSend(G, st, 'res', card, false, {});
    st.completedAt = now; st.level = 0; st.msgId = null; st.pendingKey = null; st.early = null; st.opp = null;
    st.ackedAt = null; st.ackM = null; st.cardType = null; st.reason = null; st.lastRecKey = null; st.lastRecX = null;
    st.remindCount = 0; st.lastRemindAt = null;
  }

  function buildDigest(items, now) {
    var hasSound = false;
    var cardItems = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.layer === 'L3') hasSound = true;
      cardItems.push(it.item);
    }
    cardItems.sort(function (a, b) {
      if (a.layer !== b.layer) return a.layer === 'L3' ? -1 : 1;
      return classRank(a.awClass) - classRank(b.awClass);
    });
    return { v: 1, type: 'DIGEST', layer: hasSound ? 'L3' : 'L2', now: now, aw: null, buttons: [], hasSound: hasSound, items: cardItems };
  }
  function digestItem(d, now, G, st) {
    var card = d.card, isWait = card.type === 'WAIT_BOARD', isStale = !!card.stale;
    var fresh = !isWait && !isStale;
    var item = { idx: card.aw.idx, ownerName: card.aw.ownerName, awName: card.aw.awName, awShort: card.aw.awShort, level: card.aw.level, awClass: card.aw.awClass, layer: card.layer, type: card.type,
      R: isWait ? card.list.R : (isStale ? card.stale.listR : card.snap.R),
      T: isWait ? card.list.T : (isStale ? card.stale.listT : card.snap.T), Q: isWait ? card.list.Q : (isStale ? card.stale.listQ : card.snap.Q),
      rank: fresh ? card.ev.r0 : null, etaMin: card.hz && card.hz.etaMin !== undefined ? card.hz.etaMin : null,
      dataAgeSec: card.dataAgeSec, atRisk: fresh ? card.ev.atRisk : null, rec: fresh ? clone(card.ev.recommended) : null, stale: isStale };
    if (isStale) item.carry = clone(card.stale.carry);
    // SPEC 13.5: «việc» lấy từ CHÍNH rowOf của bảng ghim (cùng facts, cùng thời điểm; AW trong tin tổng hợp coi như inDigest)
    var f = G && st && st.aw && G.factsByKey ? G.factsByKey[st.aw.awKey] : null;
    if (f) {
      var rs = {}, kk;
      for (kk in st) rs[kk] = st[kk];
      rs.inDigest = true;
      var row = rowOf(f, rs, G.c);
      item.action = row.action; item.enemyAtR = row.enemyAtR;
    }
    return { layer: card.layer, item: item, sound: d.sound };
  }
  /** Chữ ký nội dung một mục tin tổng hợp (bỏ dataAgeSec, etaMin: trôi theo từng nhịp, không đáng sửa tin). */
  function digestItemSig(it) {
    var o = {};
    for (var k in it) if (k !== 'dataAgeSec' && k !== 'etaMin') o[k] = it[k];
    return o;
  }
  /** Các AW đang nằm trong tin tổng hợp còn hiệu lực (inDigest, mức >= 2), kèm thẻ mức hiện tại. complete=false khi thiếu facts của một thành viên. */
  function digestMembers(G, state) {
    var out = [], complete = true, now = G.now, c = G.c;
    for (var k in state) {
      var st = state[k];
      if (!st.inDigest || !(st.level >= 2) || st.completedAt !== null) continue;
      var f = G.factsByKey ? G.factsByKey[k] : null;
      if (!f || !st.aw) continue;      // RS2-05: AW vắng facts không được làm đóng băng tin tổng hợp
      var res, card;
      try {
        res = levelOf(f, st, c);
        if (res.level < 2 || res.level > 3) { continue; }
        card = levelCard(res, f, st, now, G.global, null, c);
      } catch (e) { continue; }       // RS2-12: facts hỏng của một AW không làm hỏng tin tổng hợp
      out.push({ st: st, key: k, level: res.level, d: { card: card, sound: false, _level: res.level } });
    }
    return { members: out, complete: complete };
  }

  function finalize(G, state, now, c, global) {
    var d, i;
    // 1. chuông: tắt tiếng + giới hạn tần suất (rule 7, 10)
    for (i = 0; i < G.drafts.length; i++) {
      d = G.drafts[i];
      if (d.type !== 'SEND' || !d.sound) continue;
      var st = d._st;
      if (isMuted(st, global, now)) { d.sound = false; continue; }
      if (!d._exempt && st.lastSoundAt !== null && now - st.lastSoundAt < c.minSoundGapMs) { d.sound = false; continue; }
      st.lastSoundAt = now;
    }
    for (i = 0; i < G.drafts.length; i++) {
      d = G.drafts[i];
      if (d.type !== 'SEND' || d._role !== 'lvl') continue;
      if (d.sound) { d._st.lastRingAt = now; d._st.lastRingLevel = d._level; }
      d._st.ringedStale = !!(d.sound && d._stale);
    }
    // 2. tin tổng hợp (rule 9 + SPEC 12.8: MỘT tin sống; đổi thì EDIT; SEND mới chỉ khi có AW lên mức 3 chưa từng kêu)
    var gd = global.digest, batch = [], rest = [], out = G.drafts;
    for (i = 0; i < G.drafts.length; i++) {
      d = G.drafts[i];
      if (d.type === 'SEND' && d._batch && d._role === 'lvl') batch.push(d);
    }
    var digestAlive = gd.msgId !== null && gd.msgId !== undefined;
    var digestPending = !digestAlive && !!gd.pendingKey && isNum(gd.pendingTs) && now - gd.pendingTs < c.pendingTtlMs;
    var batchNeeded = G.forceBatch ? 1 : c.batchThreshold;
    var absorbed = [], others = [];
    if (digestAlive || digestPending) {
      // AW đã nằm trong tin tổng hợp thì mọi thay đổi của nó đi vào tin đó (không bao giờ ra tin lẻ); AW mới vào chỉ gộp khi đủ batchNeeded AW cùng nhịp
      for (i = 0; i < batch.length; i++) { if (batch[i]._wasDig) absorbed.push(batch[i]); else others.push(batch[i]); }
      if (others.length >= batchNeeded) absorbed = absorbed.concat(others);
    } else if (batch.length >= batchNeeded) absorbed = batch.slice();
    var newL3 = false;
    for (i = 0; i < absorbed.length; i++) {
      if (absorbed[i]._level === 3 && gd.ringedKeys.indexOf(absorbed[i]._st.aw.awKey) < 0) newL3 = true;
    }
    var dmode = null;
    if (absorbed.length) dmode = (digestAlive || digestPending) ? (digestAlive && newL3 ? 'new' : 'fold') : 'new';
    else if (!digestAlive && !digestPending && gd.failed) dmode = 'heal';
    batch = absorbed;
    var dm = null, tail = [];
    if (dmode === 'new' || dmode === 'heal') {
      dm = digestMembers(G, state);
      // thành viên cũ (đã nằm trong tin tổng hợp) ghép với các SEND mới bị gộp; thành viên trùng AW thì lấy bản mới nhất (batch)
      var bKeys = {}, items = [], anySound = false;
      for (i = 0; i < batch.length; i++) bKeys[batch[i]._st.aw.awKey] = true;
      var all = [];
      for (i = 0; i < batch.length; i++) all.push({ d: batch[i], st: batch[i]._st, level: batch[i]._res.level });
      for (i = 0; i < dm.members.length; i++) if (!bKeys[dm.members[i].key]) all.push({ d: dm.members[i].d, st: dm.members[i].st, level: dm.members[i].level });
      if (dmode === 'heal' && !all.length) dmode = null;
      else {
        all.sort(function (a, b) { return (b.level - a.level) || (classRank(a.st.aw.awClass) - classRank(b.st.aw.awClass)); });
        for (i = 0; i < all.length; i++) {
          var di = digestItem(all[i].d, now, G, all[i].st);
          items.push(di);
          if (di.sound) anySound = true;
        }
        for (i = 0; i < batch.length; i++) {
          var bs = batch[i]._st;
          bs.msgId = null; bs.pendingKey = null; bs.inDigest = true;
          bs.sentLog.push({ ts: now, layer: batch[i].card.layer });
          if (batch[i].sound) { bs.lastRingAt = now; bs.lastRingLevel = batch[i]._level; }
          bs.ringedStale = false;
        }
        var dcard = buildDigest(items, now);
        var dkey = 'G:dig:' + now;
        if (digestAlive) tail.push({ type: 'DELETE', msgId: gd.msgId });
        var ringed = gd.ringedKeys.slice();
        for (i = 0; i < all.length; i++) if (all[i].level === 3 && ringed.indexOf(all[i].st.aw.awKey) < 0) ringed.push(all[i].st.aw.awKey);
        global.digest = gd = { msgId: null, lastEditAt: now, ringedKeys: ringed, pendingKey: dkey, pendingTs: now,
          sig: JSON.stringify(dcard.items.map(digestItemSig)), failed: false };
        tail.push({ type: 'SEND', key: dkey, layer: dcard.layer, sound: anySound, card: dcard });
        for (i = 0; i < out.length; i++) if (batch.indexOf(out[i]) < 0) rest.push(out[i]);
        out = rest.concat(tail);
      }
    }
    if (dmode === 'fold') {
      for (i = 0; i < batch.length; i++) {
        var fs = batch[i]._st;
        fs.msgId = null; fs.pendingKey = null; fs.inDigest = true; fs.ringedStale = false;
        fs.sentLog.push({ ts: now, layer: batch[i].card.layer });
      }
      for (i = 0; i < out.length; i++) if (batch.indexOf(out[i]) < 0) rest.push(out[i]);
      out = rest;
    }
    // ghi nhận AW không còn mức >= 2 khỏi danh sách "đã kêu"
    var rk2 = [];
    for (i = 0; i < gd.ringedKeys.length; i++) if (state[gd.ringedKeys[i]] && state[gd.ringedKeys[i]].level >= 2) rk2.push(gd.ringedKeys[i]);
    gd.ringedKeys = rk2;
    // tin tổng hợp đang sống: đồng bộ nội dung bằng EDIT (không chuông), cách nhau >= staleEditMs
    if ((dmode === null || dmode === 'fold') && gd.msgId !== null && gd.msgId !== undefined) {
      dm = digestMembers(G, state);
      if (dm.complete) {
        if (!dm.members.length) {
          out = out.concat([{ type: 'DELETE', msgId: gd.msgId }]);
          global.digest = gd = { msgId: null, lastEditAt: gd.lastEditAt, ringedKeys: [], pendingKey: null, pendingTs: null, sig: null, failed: false };
        } else {
          var sorted = dm.members.slice().sort(function (a, b) { return (b.level - a.level) || (classRank(a.st.aw.awClass) - classRank(b.st.aw.awClass)); });
          var ditems = [];
          for (i = 0; i < sorted.length; i++) ditems.push(digestItem(sorted[i].d, now, G, sorted[i].st));
          var dc2 = buildDigest(ditems, now);
          var sig2 = JSON.stringify(dc2.items.map(digestItemSig));
          if (sig2 !== gd.sig && (gd.lastEditAt === null || now - gd.lastEditAt >= c.staleEditMs)) {
            out = out.concat([{ type: 'EDIT', msgId: gd.msgId, key: 'DIGEST', sound: false, card: dc2 }]);
            gd.sig = sig2; gd.lastEditAt = now;
          }
        }
      }
    }
    // 3. đánh dấu SEND chờ msgId, ghi sentLog
    for (i = 0; i < out.length; i++) {
      d = out[i];
      if (d.type !== 'SEND' || !d._st) continue;
      if (batch.indexOf(d) >= 0 && dmode) continue;
      var s2 = d._st;
      s2.sentLog.push({ ts: now, layer: d.card.layer });
      if (d._role === 'lvl') { s2.pendingKey = d.key; s2.pendingTs = now; }
    }
    for (var k in state) {
      if (state[k].sentLog.length > c.sentLogMax) state[k].sentLog = state[k].sentLog.slice(-c.sentLogMax);
    }
    return out.map(strip);
  }

  /** 12.8: bắt đầu lại giai đoạn dựng mốc. AW mức >= 2 mà không còn tin sống (không msgId, không nằm trong tin tổng hợp đang sống) về mức 0
   *  để đi lại đường "mức tăng" (mức 5 tối đa firstRunMaxCritical tin lẻ, mức 2-3 để dành cho tin tổng hợp). AW có tin sống giữ nguyên. */
  function resetForRestart(state, global) {
    var gd = global.digest, digestAlive = gd.msgId !== null && gd.msgId !== undefined;
    for (var k in state) {
      var st = state[k];
      if (st.completedAt !== null) continue;
      var hasMsg = st.msgId !== null && st.msgId !== undefined;
      if (!(st.level >= 2) || hasMsg || (st.inDigest && digestAlive)) continue;
      st.level = 0; st.levelSince = null; st.cardType = null; st.reason = null; st.lastRecKey = null; st.lastRecX = null;
      st.msgStale = false; st.lastCarry = null; st.lastD = null; st.pendingKey = null; st.pendingTs = null;
      st.remindCount = 0; st.lastRemindAt = null; st.noRemind = false; st.baselineHeld = false; st.gated = false; st.inDigest = false;
      st.lastRingAt = null; st.lastRingLevel = 0; st.ringedStale = false; st.lastMyWin = null;
    }
    if (!digestAlive) global.digest = { msgId: null, lastEditAt: null, ringedKeys: [], pendingKey: null, pendingTs: null, sig: null, failed: false };
  }

  /**
   * decide(state, factsList, global, now, cfg) -> {state, global, actions}
   * state = { [awKey]: trạng thái AW } (không sửa đầu vào; trả bản mới). global được trả lại (initialized = true sau lần chạy đầu).
   */
  function decide(stateIn, factsList, globalIn, now, cfg) {
    var c = mergeCfg(cfg);
    var state = normState(stateIn);
    var global = normGlobal(globalIn);
    var list = Array.isArray(factsList) ? factsList : [];
    var seen = {}, i, k, f, st;
    clampState(state, global, now);

    var firstRun = false, restarted = false;
    if (!global.initialized) {
      // SPEC 13.5: chưa có gói danh sách nào thì chưa khởi tạo (không dựng mốc, không gửi bảng)
      if (!list.length || !isNum(global.lastListTs)) return { state: state, global: global, actions: [] };
      firstRun = true;
      global.initialized = true;
      global.baseline = { active: true, startTs: now, critLeft: c.firstRunMaxCritical };
      delete global.baselineRestart;
    } else if (global.baselineRestart === true) {
      // 12.8: khởi động lại giai đoạn dựng mốc (main đặt cờ khi chưa từng có tin nào được Telegram nhận, hoặc gói danh sách cũ quá baselineRestartGapMs)
      if (list.length) {
        delete global.baselineRestart;
        restarted = true;
        global.baseline = { active: true, startTs: now, critLeft: c.firstRunMaxCritical };
        resetForRestart(state, global);
      }
    }

    var G = G_newCtx(now, c, global);
    G.baseline = global.baseline && global.baseline.active ? global.baseline : null;
    var factsByKey = {};
    var order = list.slice();
    if (G.baseline) {
      // thứ tự ưu tiên để trần firstRunMaxCritical rơi vào các AW quan trọng nhất
      var pri = {};
      for (i = 0; i < order.length; i++) {
        f = order[i];
        if (!f || typeof f.awKey !== 'string') continue;
        var st0 = state[f.awKey] || null;
        try { pri[f.awKey] = taskOf(f, st0, levelOf(f, st0, c), c); } catch (e) { pri[f.awKey] = null; }     // RS2-12
      }
      order.sort(function (a, b) { return a && b && pri[a.awKey] && pri[b.awKey] ? taskCompare(pri[a.awKey], pri[b.awKey]) : 0; });
    }
    list = order;
    G.state = state;
    G.factsByKey = factsByKey;
    for (i = 0; i < list.length; i++) {
      f = list[i];
      if (f && typeof f.awKey === 'string') factsByKey[f.awKey] = f;
      if (!f || typeof f.awKey !== 'string') continue;
      seen[f.awKey] = true;
      try {      // RS2-12: lỗi trong facts của MỘT AW không được làm mất cảnh báo của các AW khác
        st = state[f.awKey];
        if (st && st.completedAt !== null && f.list && f.list.R > 0) { st = state[f.awKey] = null; delete state[f.awKey]; st = undefined; }
        if (!st) st = state[f.awKey] = newAwState();
        if (st.completedAt !== null) { observe(st, f, c); continue; }
        // awKey đổi (AW lên cấp): bỏ nhường, tạo trạng thái mới
        if (st.aw && st.aw.awKey !== f.awKey) { st = state[f.awKey] = newAwState(); }
        var ob = observe(st, f, c);
        if (!f.list && st.lastList) {
          // AW có facts nhưng không còn trong danh sách: xử như biến mất (dưới)
          seen[f.awKey] = false;
          continue;
        }
        // rc24: AW bị /myaw off bỏ: chỉ ghi nhận (observe), không phát / sửa thẻ nào, kể cả thẻ AW đầy.
        // rc26 (C71, T1): nhớ cờ im trong trạng thái của AW (st.quiet), để khi AW đó rời danh sách vòng «biến mất» bên dưới cũng im; AW hết bị bỏ mà còn trong danh sách thì gỡ cờ.
        if (isQuiet(c, f.awKey)) { st.quiet = true; continue; }
        if (st.quiet) delete st.quiet;
        if (f.list && f.list.R === 0) { stepCompleted(G, st, 'FULL', f.snap); continue; }
        stepAW(G, st, f, ob);
      } catch (e) {
        if (state[f.awKey] && typeof state[f.awKey] === 'object') state[f.awKey].lastError = String(e && e.message ? e.message : e);
      }
    }
    // AW biến mất khỏi danh sách
    for (k in state) {
      if (seen[k]) continue;
      st = state[k];
      if (st.completedAt !== null) { if (st.missingSince === null) st.missingSince = now; continue; }
      if (st.missingSince === null) st.missingSince = now;
      if (st.quiet === true) continue;       // rc26 (C71, T1; SPEC_WISHLIST 22.2): AW đang im vì /myaw off mà rời danh sách: im nốt, không thẻ AW đầy, không sửa tin mức cũ
      if (st.lastList && st.minR !== null && st.minR <= c.completeGuessKp && st.aw) stepCompleted(G, st, 'VANISHED', factsByKey[k] && factsByKey[k].snap ? factsByKey[k].snap : null);
      else if (st.level >= 2 && st.aw && now - st.missingSince >= c.vanishClearMs) {
        // RS2-05: vắng đủ lâu mà R lớn (lên cấp, mất khỏi danh sách): không thể là AW đầy; dọn mức, sửa tin mức thành CLEARED
        if (st.msgId !== null && st.msgId !== undefined && CLEARABLE[st.msgType]) {
          draftEdit(G, st.msgId, clearedCard(st, null, now, 'NO_RISK'), st.aw.awKey);
          st.msgType = 'CLEARED'; st.clearedReason = 'NO_RISK';
        }
        st.level = 0; st.msgLevel = 0; st.levelSince = now; st.cardType = null; st.reason = null; st.lastRecKey = null; st.lastRecX = null; st.msgStale = false;
        st.lastCarry = null; st.lastD = null; st.remindCount = 0; st.lastRemindAt = null; st.baselineHeld = false; st.gated = false; st.inDigest = false; st.lastMyWin = null;
      }
    }
    // ---- hết giai đoạn dựng mốc (11.5): mọi AW đã có snap, hoặc hết baselineMs
    if (G.baseline) {
      var allSnap = list.length > 0 && list.every(function (x) { return x && x.snap; });
      if (allSnap || now - G.baseline.startTs >= c.baselineMs) {
        G.forceBatch = true;
        for (k in state) {
          st = state[k];
          if (!st.baselineHeld) continue;
          st.baselineHeld = false;
          var fk = factsByKey[k];
          if (!fk || (st.msgId !== null && st.msgId !== undefined) || isQuiet(c, k)) continue;
          var rk = levelOf(fk, st, c);
          if (rk.level !== 2 && rk.level !== 3) continue;
          if (rk.level === 2 && !levelSendOk(fk, rk, c)) { st.gated = true; continue; }     // 12.4
          var ck = levelCard(rk, fk, st, now, global, null, c);
          draftSend(G, st, 'lvl', ck, rk.level >= 3, { batch: true, exempt: false, f: fk, res: rk, level: rk.level, stale: !!ck.stale });
          st.msgId = null; st.msgType = cardTypeForLevel(rk); st.msgLevel = rk.level; st.lastSentAt = now; st.inDigest = true;
        }
        global.baseline.active = false;
      }
    }
    var actions = finalize(G, state, now, c, global);
    if (restarted && global.board.msgId !== null && global.board.msgId !== undefined) {
      // RS2-08: đã có bảng ghim sống: sửa tại chỗ, không để lại hai bảng ghim
      global.board.lastEditTs = now;
      actions.unshift({ type: 'EDIT', msgId: global.board.msgId, key: 'BOARD', sound: false, card: buildBoardCard(state, list, global, now, c, false) });
    } else if (firstRun || restarted) {
      var bkey = 'G:brd:' + now;
      global.board = { msgId: null, lastEditTs: now, pendingKey: bkey, pendingTs: now };
      actions.unshift({ type: 'SEND', key: bkey, layer: 'L1', sound: false, card: buildBoardCard(state, list, global, now, c, true) });
    }
    return { state: state, global: global, actions: actions };
  }

  /** applyResult(state, key, msgId): ghi lại id tin sau khi gửi xong (khóa AW dạng 'A:<vai>:<awKey>:<now>:<seq>'). msgId null = gửi thất bại. */
  function applyResult(stateIn, key, msgId) {
    var state = normState(stateIn);
    if (typeof key === 'string' && key.indexOf('A:') !== 0 && state[key]) {
      // khóa trần = awKey (EDIT bị chuyển thành SEND, CARD_SCHEMA D7): ghi như tin mức
      if (state[key].pendingKey) { state[key].pendingKey = null; state[key].pendingTs = null; }
      if (msgId !== undefined && msgId !== null) state[key].msgId = msgId;
      return state;
    }
    if (typeof key !== 'string' || key.indexOf('A:') !== 0) return state;
    var parts = key.split(':');
    if (parts.length < 5) return state;
    var role = parts[1], awKey = parts.slice(2, parts.length - 2).join(':');
    var st = state[awKey];
    if (!st) return state;
    var id = msgId === undefined ? null : msgId;
    if (role === 'lvl') {
      if (st.pendingKey === key) { st.pendingKey = null; st.pendingTs = null; }
      st.msgId = id;
    } else if (role === 'early') {
      if (st.early) st.early.msgId = id;
      else if (id !== null) { st.earlyOrphans = st.earlyOrphans || []; st.earlyOrphans.push(id); }     // RS2-13
    } else if (role === 'opp') {
      if (st.opp) st.opp.msgId = id;
    }
    return state;
  }
  /** applyResultGlobal(global, key, msgId): khóa toàn cục 'G:brd:..' (bảng L1 ghim), 'G:hlt:..' (sức khỏe). Khóa khác bỏ qua. */
  function applyResultGlobal(globalIn, key, msgId) {
    var g = normGlobal(globalIn);
    var id = msgId === undefined ? null : msgId;
    if (typeof key !== 'string') return g;
    if (key === 'BOARD') {
      if (id !== null) g.board.msgId = id;
      g.board.pendingKey = null; g.board.pendingTs = null;
    } else if (key === 'HEALTH') {
      if (id !== null) g.health.msgId = id;
    } else if (key.indexOf('G:brd:') === 0) {
      if (g.board.pendingKey === key) { g.board.pendingKey = null; g.board.pendingTs = null; if (id !== null) g.board.msgId = id; }
    } else if (key === 'DIGEST') {
      if (id !== null) g.digest.msgId = id;
    } else if (key.indexOf('G:dig:') === 0) {
      if (g.digest.pendingKey === key) {
        g.digest.pendingKey = null; g.digest.pendingTs = null;
        if (id !== null) { g.digest.msgId = id; g.digest.failed = false; } else g.digest.failed = true;
      }
    } else if (key.indexOf('G:hlt:') === 0) {
      if (g.health.pendingKey === key) { g.health.pendingKey = null; g.health.pendingTs = null; }
      if (id !== null) g.health.msgId = id;
    }
    return g;
  }
  function applyResultAll(stateIn, globalIn, key, msgId) {
    return { state: applyResult(stateIn, key, msgId), global: applyResultGlobal(globalIn, key, msgId) };
  }

  // ---------------------------------------------------------------------------
  // L1 bảng tình hình
  // ---------------------------------------------------------------------------
  function snapStaleStats(factsList, now, cfg) {
    var c = mergeCfg(cfg);
    var total = (factsList || []).length, count = 0;
    for (var i = 0; i < total; i++) {
      var s = factsList[i] && factsList[i].snap;
      if (s && isNum(s.ts) && now - s.ts > c.staleSnapMs) count++;
    }
    return { count: count, total: total, thresholdMs: c.staleSnapMs, warn: total > 0 && count / total > c.staleSnapShare };
  }

  function taskOf(f, st, res, c) {
    var fresh = isFresh(f);
    var type = res.level >= 2 ? cardTypeForLevel(res) : ((fresh || res.mode === 'AHEAD') ? 'ARM' : 'WAIT_BOARD');
    var stale = res.mode === 'AHEAD';
    var t = { idx: st && st.aw ? st.aw.idx : (isNum(f.idx) ? f.idx : 0), ownerName: f.ownerName === undefined || f.ownerName === null ? '' : f.ownerName,
      awName: f.awName ? f.awName : f.rawAwId, level: f.snap && isNum(f.snap.level) ? f.snap.level : null, awClass: classOf(f, st, c), sev: res.level, type: type,
      R: fresh ? f.snap.R : (f.list ? f.list.R : 0), etaMin: f.hazard && f.hazard.etaMin !== undefined ? f.hazard.etaMin : null,
      atRisk: fresh ? f.ev.atRisk : null, rec: fresh ? clone(f.ev.recommended) : null, stale: stale };
    if (stale) t.carry = clone(carryOf(f, c));
    return t;
  }
  function taskCompare(a, b) {
    if (a.sev !== b.sev) return b.sev - a.sev;
    if (classRank(a.awClass) !== classRank(b.awClass)) return classRank(a.awClass) - classRank(b.awClass);
    var ea = a.etaMin === null ? Infinity : a.etaMin, eb = b.etaMin === null ? Infinity : b.etaMin;
    if (ea !== eb) return ea - eb;
    var na = a.rec ? a.rec.net : -Infinity, nb = b.rec ? b.rec.net : -Infinity;
    if (na !== nb) return nb - na;
    if (a.R !== b.R) return a.R - b.R;
    return a.idx - b.idx;
  }
  var GROUP_ORDER = { '5': 0, '3': 1, '2': 2, 'W': 3, 'M': 4, '1': 5, '0': 6 };
  /** Một dòng của BOARD.rows (HỢP ĐỒNG C7b mục 5; SPEC 12.7). */
  function rowOf(f, st, c) {
    var res = levelOf(f, st, c), conceded = !!(st && st.conceded);
    var fresh = isFresh(f), ev = f.ev || null, mode = res.mode, lvl = res.level;
    var id = identityOf(f, st && st.aw ? st.aw : null, classOf(f, st, c));
    var idx = st && st.aw && isNum(st.aw.idx) ? st.aw.idx : (isNum(f.idx) ? f.idx : 0);
    var T = null, Q = null, R = null;
    if (fresh) { T = f.snap.T; Q = f.snap.Q; R = f.snap.R; }
    else if (f.list) { T = f.list.T; Q = f.list.Q; R = f.list.R; }
    else if (f.snap) { T = f.snap.T; Q = f.snap.Q; R = f.snap.R; }
    var ew = ev ? ev.enemyWindow : null;
    var enemyAtR = ew && isNum(ew.atR) ? ew.atR : null;
    var group = '0', action = null;
    var danger = function () { return enemyAtR !== null ? { kind: 'DANGER' } : null; };
    if (conceded || mode === 'NOLIST') { group = '0'; }
    else if (res.reason === 'WAIT_BOARD') { group = 'W'; }
    else if (res.reason === 'SECURED_OLD' || (lvl === 0 && ev && ev.secured)) { group = '0'; action = { kind: 'SECURED' }; }
    else if (lvl >= 2) {
      group = String(lvl);
      if (mode === 'AHEAD') {
        var carry = carryOf(f, c);
        if (!carry) group = 'W';
        else action = carry.done ? { kind: 'DONE' } : { kind: 'STALE_DEPOSIT', carry: clone(carry) };
      } else if (fresh) {
        var rec = ev.recommended;
        action = rec && isNum(rec.x) && rec.x > 0 ? { kind: 'DEPOSIT', rec: clone(rec) } : { kind: 'HOLD', atRisk: isNum(ev.atRisk) ? ev.atRisk : 0 };
        // 12.4: mức 2 WINDOW chưa đủ gần, chưa có tin: chỉ là "sắp tới mốc"
        if (lvl === 2 && res.reason === 'WINDOW' && !levelSendOk(f, res, c) && !(st && ((st.msgId !== null && st.msgId !== undefined) || st.inDigest)) && enemyAtR !== null) {
          group = 'M'; action = { kind: 'DANGER' };
        }
      }
    } else if (lvl === 1) {
      if (enemyAtR !== null) { group = 'M'; action = danger(); } else group = '1';
    }
    return { idx: idx, ownerName: id.ownerName, awName: id.awName, awShort: id.awShort, level: id.level, awClass: id.awClass, group: group,
      R: R, T: T, Q: Q, rank: fresh ? ev.r0 : null, action: action, enemyAtR: enemyAtR, dupOwner: false, _conceded: conceded };
  }
  function rowSortKey(r) {
    var R = r.R === null ? Infinity : r.R;
    return r.group === 'M' && r.enemyAtR !== null ? R - r.enemyAtR : R;
  }
  function boardParts(state, factsList, now, c) {
    var counts = { '0': 0, '1': 0, '2': 0, '3': 0, '5': 0, 'W': 0 }, atRiskTotal = 0, staleCount = 0, rows = [], owners = {}, i;
    for (i = 0; i < factsList.length; i++) {
      var f = factsList[i];
      if (!f) continue;
      var st = state && state[f.awKey] ? state[f.awKey] : null;
      var res, row;
      try {      // RS2-12: facts hỏng của một AW chỉ làm mất dòng của AW đó
        res = levelOf(f, st, c);
        row = rowOf(f, st, c);
      } catch (e) { continue; }
      if (res.mode === 'AHEAD' && !(st && st.conceded)) staleCount++;
      if (isFresh(f)) atRiskTotal += f.ev.atRisk;
      rows.push(row);
      counts[row.group === 'M' ? '1' : row.group]++;
      owners[row.ownerName] = (owners[row.ownerName] || 0) + 1;
    }
    rows.sort(function (a, b) {
      if (a.group !== b.group) return GROUP_ORDER[a.group] - GROUP_ORDER[b.group];
      var ka = rowSortKey(a), kb = rowSortKey(b);
      if (ka !== kb) return ka - kb;
      return a.idx - b.idx;
    });
    for (i = 0; i < rows.length; i++) rows[i].dupOwner = !!rows[i].ownerName && owners[rows[i].ownerName] >= 2;
    var near = rows.filter(function (r) { return !r._conceded && r.R !== null && r.R > 0 && r.R <= c.nearR; });
    return { counts: counts, atRiskTotal: atRiskTotal, rows: rows, near: near, staleCount: staleCount };
  }
  function stripRow(r) {
    var o = {};
    for (var k in r) if (k !== '_conceded') o[k] = r[k];
    return o;
  }
  function buildBoardCard(state, factsList, global, now, c, initial) {
    var p = boardParts(state, factsList, now, c);
    var card = baseCard('BOARD', 'L1', null, now, []);
    card.initial = !!initial;
    card.lastListTs = global.lastListTs === undefined ? null : global.lastListTs;
    card.total = factsList.length;
    card.counts = p.counts;
    card.staleCount = p.staleCount;
    card.atRiskTotal = p.atRiskTotal;
    card.rows = p.rows.map(stripRow);
    card.presence = { mode: global.presence.mode, awayUntilTs: global.presence.mode === 'AWAY' ? global.presence.awayUntilTs : null };
    if (global.mutedUntil !== null && global.mutedUntil !== undefined && now < global.mutedUntil) card.mutedUntil = global.mutedUntil;
    var ss = snapStaleStats(factsList, now, c);
    if (ss.warn) card.staleSnapWarn = { count: ss.count, total: ss.total };
    // rc9: mục «Có thể săn» (AW chưa cọc ở trạng thái ready); chỉ khi relayOn và main cấp cfg.huntBoard
    if (relayOn(c) && c.huntBoard && typeof c.huntBoard === 'object' && Array.isArray(c.huntBoard.items) && c.huntBoard.items.length) {
      card.hunt = { items: clone(c.huntBoard.items), total: isNum(c.huntBoard.total) ? c.huntBoard.total : c.huntBoard.items.length };
    }
    return card;
  }
  /** buildBoard(state, factsList, global, now, cfg) -> thẻ BOARD (L1) thuần, không đụng global. */
  function buildBoard(state, factsList, globalIn, now, cfg) {
    return buildBoardCard(state || {}, factsList || [], normGlobal(globalIn), now, mergeCfg(cfg), false);
  }
  /**
   * board(state, factsList, global, now, cfg, opts) -> {global, actions}
   * Tin ghim: chưa có thì SEND; có rồi thì EDIT không quá một lần mỗi cfg.boardEditMs. opts.fresh = true (lệnh /status): SEND tin mới, không đụng tin ghim.
   */
  function board(state, factsList, globalIn, now, cfg, opts) {
    var c = mergeCfg(cfg), g = normGlobal(globalIn), list = factsList || [];
    clampGlobal(g, now);
    if (!isNum(g.lastListTs)) return { global: g, actions: [] };   // SPEC 13.5: chưa có gói danh sách nào thì không gửi bảng
    var card = buildBoardCard(state || {}, list, g, now, c, false);
    if (opts && opts.fresh) return { global: g, actions: [{ type: 'SEND', key: 'G:cmd:' + now, layer: 'L1', sound: false, card: card }] };
    var b = g.board;
    if (b.msgId === null || b.msgId === undefined) {
      if (b.pendingKey && b.pendingTs !== null && now - b.pendingTs < c.pendingTtlMs) return { global: g, actions: [] };
      var key = 'G:brd:' + now;
      g.board = { msgId: null, lastEditTs: now, pendingKey: key, pendingTs: now };
      return { global: g, actions: [{ type: 'SEND', key: key, layer: 'L1', sound: false, card: card }] };
    }
    if (b.lastEditTs === null || now - b.lastEditTs >= c.boardEditMs) {
      b.lastEditTs = now;
      return { global: g, actions: [{ type: 'EDIT', msgId: b.msgId, key: 'BOARD', sound: false, card: card }] };
    }
    return { global: g, actions: [] };
  }

  // ---------------------------------------------------------------------------
  // L0 sức khỏe
  // ---------------------------------------------------------------------------
  /** noteListPacket(global, ts): main gọi mỗi gói danh sách. Ghi lastListTs; nếu đang dừng thì ghi mốc chạy lại. */
  function noteListPacket(globalIn, ts) {
    var g = normGlobal(globalIn);
    g.lastListTs = ts;
    if (g.health.stopped && g.health.resumedTs === null) g.health.resumedTs = ts;
    return g;
  }
  function healthCard(state, lastListTs, now, extra) {
    var card = baseCard('HEALTH', 'L0', null, now, []);
    card.state = state; card.lastListTs = lastListTs;
    for (var k in extra) card[k] = extra[k];
    return card;
  }
  /** health(global, now, cfg) -> {global, actions}. Cũng đưa chế độ vắng mặt về ACTIVE khi hết giờ. */
  function health(globalIn, now, cfg) {
    var c = mergeCfg(cfg), g = normGlobal(globalIn), h = g.health, actions = [];
    clampGlobal(g, now);
    if (g.presence.mode === 'AWAY' && isNum(g.presence.awayUntilTs) && now >= g.presence.awayUntilTs) g.presence = { mode: 'ACTIVE', awayUntilTs: null };
    if (g.mutedUntil !== null && g.mutedUntil !== undefined && now >= g.mutedUntil) g.mutedUntil = null;
    if (g.lastListTs === null || g.lastListTs === undefined) return { global: g, actions: actions };
    var stale = now - g.lastListTs > c.staleListMs;
    if (stale) {
      if (!h.stopped) {
        var key = 'G:hlt:' + now;
        h.stopped = true; h.stopLastListTs = g.lastListTs; h.resumedTs = null; h.remindN = 0; h.lastRemindAt = now; h.msgId = null;
        h.pendingKey = key; h.pendingTs = now;
        actions.push({ type: 'SEND', key: key, layer: 'L0', sound: true,
          card: healthCard('STOPPED', g.lastListTs, now, { staleSec: Math.max(0, Math.floor((now - g.lastListTs) / 1000)), remindN: 0 }) });
      } else if (h.lastRemindAt !== null && now - h.lastRemindAt >= c.healthRemindMs) {
        var key2 = 'G:hlt:' + now;
        if (h.msgId !== null && h.msgId !== undefined) actions.push({ type: 'DELETE', msgId: h.msgId });
        h.remindN += 1; h.lastRemindAt = now; h.msgId = null; h.pendingKey = key2; h.pendingTs = now;
        actions.push({ type: 'SEND', key: key2, layer: 'L0', sound: true,
          card: healthCard('STOPPED', g.lastListTs, now, { staleSec: Math.max(0, Math.floor((now - g.lastListTs) / 1000)), remindN: h.remindN }) });
      }
    } else if (h.stopped) {
      var rts = h.resumedTs !== null ? h.resumedTs : g.lastListTs;
      var rc = healthCard('RESUMED', h.stopLastListTs, now, { resumedTs: rts });
      if (h.msgId !== null && h.msgId !== undefined) actions.push({ type: 'EDIT', msgId: h.msgId, key: 'HEALTH', sound: false, card: rc });
      else actions.push({ type: 'SEND', key: 'G:hlt:' + now, layer: 'L0', sound: false, card: rc });
      h.stopped = false; h.resumedTs = null; h.remindN = 0; h.lastRemindAt = null; h.msgId = null; h.pendingKey = null; h.pendingTs = null;
    }
    return { global: g, actions: actions };
  }

  // ---------------------------------------------------------------------------
  // Kế hoạch ngủ (L8)
  // ---------------------------------------------------------------------------
  /**
   * sleepPlan(factsListAway, global, now, cfg, hours, state?) -> hành động SEND SLEEP_PLAN.
   * factsListAway: facts đã được bên gọi tính lại với presence AWAY (hazard + ev). Policy không gọi engine/hazard.
   */
  function sleepPlan(factsList, globalIn, now, cfg, hours, state) {
    var g = normGlobal(globalIn), items = [];
    for (var i = 0; i < (factsList || []).length; i++) {
      var f = factsList[i];
      if (!f || !f.list) continue;
      var cls = hzClass(f);
      if (cls !== 'IMMINENT' && cls !== 'SOON') continue;
      var st = state && state[f.awKey] ? state[f.awKey] : null;
      if (st && (st.conceded || st.completedAt)) continue;
      var fresh = isFresh(f);
      items.push({ idx: st && st.aw ? st.aw.idx : (isNum(f.idx) ? f.idx : 0), ownerName: f.ownerName === undefined || f.ownerName === null ? '' : f.ownerName,
        awName: f.awName ? f.awName : f.rawAwId, awShort: f.awShort ? f.awShort : (f.awName ? f.awName : f.rawAwId),
        level: isNum(f.level) ? f.level : (f.snap && isNum(f.snap.level) ? f.snap.level : null), awClass: classOf(f, st, mergeCfg(cfg)), fresh: fresh,
        R: fresh ? f.snap.R : f.list.R, T: fresh ? f.snap.T : f.list.T, Q: fresh ? f.snap.Q : f.list.Q, rank: fresh ? f.ev.r0 : null, class: cls, ladder: fresh ? clone(f.ev.ladder) : null, rec: fresh ? clone(f.ev.recommended) : null });
    }
    items.sort(function (a, b) {
      var ca = a.class === 'IMMINENT' ? 0 : 1, cb = b.class === 'IMMINENT' ? 0 : 1;
      if (ca !== cb) return ca - cb;
      if (classRank(a.awClass) !== classRank(b.awClass)) return classRank(a.awClass) - classRank(b.awClass);
      if (a.R !== b.R) return a.R - b.R;
      return a.idx - b.idx;
    });
    var until = g.presence.mode === 'AWAY' && isNum(g.presence.awayUntilTs) ? g.presence.awayUntilTs : now + hours * 3600000;
    var card = baseCard('SLEEP_PLAN', 'L8', null, now, []);
    card.hours = hours; card.awayUntilTs = until; card.items = items;
    return { type: 'SEND', key: 'G:slp:' + now, layer: 'L8', sound: false, card: card };
  }

  // ---------------------------------------------------------------------------
  // Nút (a:<hành động>:<mã AW>) và lệnh
  // ---------------------------------------------------------------------------
  function findByIdx(state, idx) {
    for (var k in state) if (state[k].aw && state[k].aw.idx === idx) return k;
    return null;
  }
  function findFacts(list, awKey) {
    for (var i = 0; i < (list || []).length; i++) if (list[i] && list[i].awKey === awKey) return list[i];
    return null;
  }
  /**
   * handleButton(state, factsList, global, data, now, cfg, msgId?) -> {state, global, actions, answer}
   * data: 'a:ack:12' hoặc {code, idx}. msgId (tùy chọn): id tin chứa nút bấm (cho 're'). answer: chữ ngắn cho answerCallbackQuery.
   */
  function handleButton(stateIn, factsList, globalIn, data, now, cfg, msgId) {
    var c = mergeCfg(cfg), state = normState(stateIn), g = normGlobal(globalIn), actions = [];
    var code = null, idx = null;
    if (typeof data === 'string') {
      var m = /^a:([a-z]+):(\d+)$/.exec(data);
      if (m) { code = m[1]; idx = parseInt(m[2], 10); }
    } else if (data && typeof data === 'object') { code = data.code; idx = data.idx; }
    if (code === null || idx === null || ['ack', 're', 'mute', 'drop'].indexOf(code) < 0) return { state: state, global: g, actions: actions, answer: 'Nút không hợp lệ' };
    var key = findByIdx(state, idx);
    if (key === null) return { state: state, global: g, actions: actions, answer: 'AW không còn được theo dõi' };
    var st = state[key], f = findFacts(factsList, key), answer = '';
    // C18: mark = dấu để ghi lên nút của ĐÚNG tin vừa bấm (main đổi bàn phím của tin đó); null khi tin đó sắp được sửa cả chữ lẫn nút bằng một EDIT
    var mark = { code: code, at: now };
    if (code === 'ack') {
      st.ackedAt = now;
      st.ackM = f && f.snap && f.snap.me ? f.snap.me.kp : (f && f.list && isNum(f.list.m) ? f.list.m : null);
      answer = 'Đã ghi nhận: dừng nhắc tới bảng điểm mới';
    } else if (code === 'mute') {
      st.mutedUntil = now + c.muteOneHourMs;
      mark.until = st.mutedUntil;
      answer = 'Tắt tiếng AW này 1 giờ';
    } else if (code === 'drop') {
      var hadCard = st.msgId !== null && st.msgId !== undefined && CLEARABLE[st.msgType];
      st.conceded = true; st.level = 0; st.early = null; st.ackedAt = null; st.ackM = null; st.remindCount = 0; st.lastRemindAt = null;
      st.noRemind = false; st.baselineHeld = false;
      if (hadCard) {
        actions.push({ type: 'EDIT', msgId: st.msgId, key: key, sound: false, card: clearedCard(st, f, now, 'CONCEDED') });
        st.msgType = 'CLEARED'; st.msgLevel = 0; st.clearedReason = 'CONCEDED'; st.cardType = null; st.reason = null; st.lastRecKey = null; st.lastRecX = null; st.msgStale = false;
      }
      answer = 'Đã bỏ rương này (im cho tới khi AW đầy)';
    } else if (code === 're') {
      var onCleared = st.msgType === 'CLEARED';
      if (!f && !onCleared) answer = 'Không có dữ kiện để tính lại';
      else {
        var res = f ? levelOf(f, st, c) : { level: 0, reason: st.conceded ? 'CONCEDED' : 'NOLIST' }, card = null;
        if (f && res.level >= 2) card = levelCard(res, f, st, now, g, null, c);
        else if (f && isFresh(f) && f.ev.recommended && (f.ev.recommended.type === 'UPGRADE_LOCK' || f.ev.recommended.type === 'JUMP')) card = oppCard(f, st, now, g, false, null, c);
        // SPEC 11.7 + ĐPV-C: nút Tính lại trên tin CLEARED dựng lại thẻ CLEARED với vị thế hiện tại (giữ lý do cũ); nếu AW nay ở mức >= 2 thì dựng thẻ mức
        if (!card && onCleared) card = clearedCard(st, f || null, now, st.clearedReason || (st.conceded ? 'CONCEDED' : 'NO_RISK'));
        if (!card) answer = 'Hiện không có việc cần làm';
        else {
          card.btnState = card.btnState || {}; card.btnState.re = now;      // C18: nút «🔄 Tính lại HH:MM» trên thẻ vừa dựng lại
          var target = msgId !== undefined && msgId !== null ? msgId : st.msgId;
          if (target !== null && target !== undefined) actions.push({ type: 'EDIT', msgId: target, key: key, sound: false, card: card });
          else {
            var skey = 'A:lvl:' + key + ':' + now + ':re';
            actions.push({ type: 'SEND', key: skey, layer: card.layer, sound: false, card: card });
            st.pendingKey = skey; st.pendingTs = now;
          }
          if (f && res.level >= 2) {
            setLevelBookkeeping(st, res, f, now, c);
            if (onCleared) { st.msgType = cardTypeForLevel(res); st.msgLevel = res.level; st.level = res.level; st.levelSince = now; st.clearedReason = null; }
          }
          answer = 'Đã tính lại';
        }
      }
    }
    for (var ai = 0; ai < actions.length; ai++) {
      if (actions[ai].type === 'EDIT' && msgId !== undefined && msgId !== null && actions[ai].msgId === msgId) mark = null;
    }
    // KL-C8 V4: «Tính lại» chỉ ghi mốc lên nút khi thật sự đã tính lại
    if (mark && code === 're' && answer !== 'Đã tính lại') mark = null;
    if (mark) mark.state = { ack: isNum(st.ackedAt) ? st.ackedAt : null, mute: isNum(st.mutedUntil) && st.mutedUntil > now ? st.mutedUntil : null, drop: st.conceded === true };
    return { state: state, global: g, actions: actions, answer: answer, mark: mark };
  }

  // SPEC 13.1–13.2: khóa đã chuẩn hóa (NFC, bỏ ký tự đầu không phải chữ/số/«/», gộp khoảng trắng, chữ thường)
  var LABELS = {
    'xem summary': { cmd: '/status', args: [] }, 'sắp nổ rương': { cmd: '/near', args: [] }, 'cập nhật dữ liệu': { cmd: '/status', args: [] },
    'bảng': { cmd: '/status', args: [] }, 'sắp đầy': { cmd: '/near', args: [] },
    'ngủ 8 giờ': { cmd: '/sleep', args: ['8'] }, 'dậy': { cmd: '/awake', args: [] },
    'im 1 giờ': { cmd: '/mute', args: ['60'] }, 'rune': { cmd: '/rune', args: [] }
  };

  /** commandOf(text) -> {cmd, args} hoặc null (SPEC 13.1–13.2; nhãn bàn phím cũ và mới, có hoặc không biểu tượng đầu). */
  function commandOf(text) {
    if (typeof text !== 'string') return null;
    var t = text.normalize('NFC').replace(/️/g, '').trim().replace(/^[^\p{L}\p{N}\/]+/u, '').replace(/\s+/g, ' ');
    if (!t) return null;
    var key = t.toLowerCase();
    var lab = Object.prototype.hasOwnProperty.call(LABELS, key) ? LABELS[key] : null;
    if (lab) return { cmd: lab.cmd, args: lab.args.slice() };
    if (t.charAt(0) !== '/') return null;
    var parts = t.split(' ');
    var cmd = parts[0].replace(/@\S+$/, '').toLowerCase();
    return { cmd: cmd, args: parts.slice(1) };
  }

  /** Thẻ KEYBOARD (HỢP ĐỒNG C11 4b). */
  function keyboardCard(now, help, c) {
    var card = baseCard('KEYBOARD', 'L1', null, now, []);
    card.help = !!help;
    card.rows = clone(KEYBOARD_ROWS);
    card.commands = clone(COMMANDS);
    // rc9: khi relayOn, danh sách lệnh của /help có thêm cfg.extraCommands (AWHunt.COMMANDS)
    if (relayOn(c) && Array.isArray(c.extraCommands)) card.commands = card.commands.concat(clone(c.extraCommands));
    return card;
  }
  /** keyboardIntro(global, now, cfg) -> {global, actions}: đúng một tin bàn phím cho mỗi cfg.keyboardVersion (đếm theo lần xếp hàng). */
  function keyboardIntro(globalIn, now, cfg) {
    var c = mergeCfg(cfg), g = normGlobal(globalIn);
    if (g.keyboardVersion === c.keyboardVersion) return { global: g, actions: [] };
    g.keyboardVersion = c.keyboardVersion;
    return { global: g, actions: [{ type: 'SEND', key: 'G:kbd:' + now, layer: 'L1', sound: false, card: keyboardCard(now, false, c) }] };
  }

  /** Thẻ RUNES (HỢP ĐỒNG C11 4a): policy sắp sẵn, format không sắp lại, không tính lại tổng. */
  function runesCard(now, rd, hooks) {
    var card = baseCard('RUNES', 'L1', null, now, []);
    var shards = rd && typeof rd === 'object' && rd.shards && typeof rd.shards === 'object' ? rd.shards : null;
    if (!shards) { card.runes = null; return card; }
    function nm(key) {
      var r = null;
      try { r = hooks && typeof hooks.nameOf === 'function' ? hooks.nameOf(key) : null; } catch (e) { r = null; }
      if (r && typeof r === 'object') r = r.name;
      return typeof r === 'string' && r ? r : key;
    }
    var items = [], zero = [], total = 0;
    Object.keys(shards).forEach(function (k) {
      var n = shards[k];
      if (!isNum(n)) return;
      total += n;
      if (n > 0) items.push({ key: k, name: nm(k), n: n }); else zero.push({ key: k, name: nm(k) });
    });
    items.sort(function (a, b) { return b.n !== a.n ? b.n - a.n : (a.name < b.name ? -1 : (a.name > b.name ? 1 : 0)); });
    zero.sort(function (a, b) { return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0); });
    card.runes = { ts: isNum(rd.ts) ? rd.ts : now, total: total, items: items, zero: zero,
      broken: isNum(rd.broken) ? rd.broken : null, brokenCap: isNum(rd.brokenCap) ? rd.brokenCap : null };
    return card;
  }

  /**
   * handleCommand(text, state, factsList, global, now, cfg, hooks?) -> {state, global, actions, reply, needsPlan?}
   * reply: chuỗi văn bản thuần để bên gọi gửi (không có loại thẻ cho phản hồi chữ).
   * hooks.factsFor(presence) -> factsList tính lại với presence mới (cho /sleep). Không có hooks: /sleep chỉ đặt presence và trả needsPlan:true,
   * khi đó bên gọi tính lại facts rồi gọi sleepPlan(...).
   */
  function handleCommand(text, stateIn, factsList, globalIn, now, cfg, hooks) {
    var c = mergeCfg(cfg), state = normState(stateIn), g = normGlobal(globalIn), list = factsList || [];
    var pc = commandOf(text);
    var out = { state: state, global: g, actions: [], reply: null };
    if (!pc) return out;
    if (pc.cmd === '/status') {
      if (!isNum(g.lastListTs)) out.reply = '📋 Chưa có danh sách AW. Mở bảng đóng góp AW trong game để script đọc.';
      else out.actions = board(state, list, g, now, c, { fresh: true }).actions;
    } else if (pc.cmd === '/near') {
      var p = boardParts(state, list, now, c);
      var card = buildBoardCard(state, list, g, now, c, false);
      card.near = true;
      card.nearKp = c.nearR;
      card.rows = p.near.map(stripRow);
      out.actions = [{ type: 'SEND', key: 'G:cmd:' + now, layer: 'L1', sound: false, card: card }];
      if (!p.near.length) out.reply = 'Không có AW nào còn thiếu <= ' + c.nearR + ' KP.';
    } else if (pc.cmd === '/sleep') {
      var n = parseFloat((pc.args[0] || '').replace(',', '.'));
      if (!isFinite(n) || n <= 0 || n > c.maxSleepHours) { out.reply = 'Cách dùng: /sleep N (N là số giờ, trên 0 và tối đa ' + c.maxSleepHours + ')'; return out; }
      g.presence = { mode: 'AWAY', awayUntilTs: now + n * 3600000 };
      if (hooks && typeof hooks.factsFor === 'function') {
        out.actions = [sleepPlan(hooks.factsFor(clone(g.presence)), g, now, c, n, state)];
      } else { out.needsPlan = true; out.hours = n; }
      out.reply = 'Chế độ vắng mặt tới ' + n + ' giờ nữa.';
    } else if (pc.cmd === '/awake') {
      g.presence = { mode: 'ACTIVE', awayUntilTs: null };
      out.reply = 'Đã trở lại chế độ có mặt.';
    } else if (pc.cmd === '/mute') {
      var mm = parseFloat((pc.args[0] || '').replace(',', '.'));
      if (!isFinite(mm) || mm < 0 || mm > c.maxMuteMin) { out.reply = 'Cách dùng: /mute <phút> (0 để bỏ tắt tiếng, tối đa ' + c.maxMuteMin + ')'; return out; }
      g.mutedUntil = mm === 0 ? null : now + mm * 60000;
      out.reply = mm === 0 ? 'Đã bật lại tiếng.' : 'Đã tắt tiếng ' + mm + ' phút (trừ cảnh báo sức khỏe).';
    } else if (pc.cmd === '/thread' || pc.cmd === '/quiet' || pc.cmd === '/auto') {
      var raw = (pc.args[0] || '').replace(/^#/, '');
      var ix = /^\d+$/.test(raw) ? parseInt(raw, 10) : null;
      var kk = ix === null ? null : findByIdx(state, ix);
      if (kk === null) { out.reply = 'Không có AW số ' + (pc.args[0] || '?') + '. Dùng số #idx trong /status hoặc /near.'; return out; }
      var s2 = state[kk];
      var nm = s2.aw.ownerName + ' — ' + s2.aw.awName;
      if (pc.cmd === '/auto') {
        s2.override = null;
        var ff = findFacts(list, kk);
        s2.aw.awClass = ff ? classifyAw(ff.snap, null, null, c) : 'UNKNOWN';
        out.reply = '#' + ix + ' ' + nm + ': bỏ đặt tay, loại tự nhận diện: ' + s2.aw.awClass + '.';
      } else {
        s2.override = pc.cmd === '/thread' ? 'THREAD' : 'QUIET';
        s2.aw.awClass = s2.override;
        out.reply = '#' + ix + ' ' + nm + ': đã đặt loại ' + s2.override + '.';
      }
    } else if (pc.cmd === '/rune') {
      var rd = null;
      try { rd = hooks && typeof hooks.runes === 'function' ? hooks.runes() : null; } catch (e) { rd = null; }
      out.actions = [{ type: 'SEND', key: 'G:cmd:' + now, layer: 'L1', sound: false, card: runesCard(now, rd, hooks) }];
    } else if (pc.cmd === '/help' || pc.cmd === '/start') {
      out.actions = [{ type: 'SEND', key: 'G:kbd:' + now, layer: 'L1', sound: false, card: keyboardCard(now, true, c) }];
    } else {
      out.reply = 'Lệnh không hiểu. Gõ /help để xem danh sách.';
    }
    return out;
  }

  return {
    DEFAULTS: DEFAULTS,
    INTERNAL: INTERNAL,
    levelOf: levelOf,
    modeOf: modeOf,
    carryOf: carryOf,
    staleInfo: staleInfo,
    classifyAw: classifyAw,
    strikePlan: strikePlan,
    decide: decide,
    applyResult: applyResult,
    applyResultGlobal: applyResultGlobal,
    applyResultAll: applyResultAll,
    health: health,
    noteListPacket: noteListPacket,
    board: board,
    buildBoard: buildBoard,
    snapStaleStats: snapStaleStats,
    sleepPlan: sleepPlan,
    handleButton: handleButton,
    handleCommand: handleCommand,
    commandOf: commandOf,
    commandOfCallback: commandOfCallback,
    keyboardIntro: keyboardIntro,
    COMMANDS: COMMANDS,
    KEYBOARD_ROWS: KEYBOARD_ROWS,
    LEGACY_CALLBACKS: LEGACY_CALLBACKS,
    newAwState: newAwState,
    entryRingStep: entryRingStep,
    normGlobal: normGlobal
  };
});

/* ===== format.js ===== */
/*!
 * AW format v2.0 — dựng chữ Telegram (HTML) và bàn phím từ thẻ `card` của policy.
 * Cài đặt theo docs/CARD_DESIGN.md 1.0 (chữ và bố cục mọi tin; Phụ lục A là mẫu đích) với các chỗ Thiết kế chính đã đổi
 * (bbbg/BBTD-C7a.md mục 4), docs/CARD_SCHEMA.md 2.0 và work/C7b/HOPDONG.md.
 * Hàm thuần, tất định, không sửa đầu vào, không đọc đồng hồ hệ thống, không thư viện ngoài.
 * UMD: module.exports trên Node, biến toàn cục AWFormat trên trình duyệt.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
    // C72 (audit C2): trên Node (test, công cụ dòng lệnh) tự nạp máy chủ game từ file RIÊNG TƯ nếu nó có mặt; userscript không có `require` nên không chạy dòng này
    if (typeof require === 'function') { try { api.setDefaultWorld(require('../private/dinh_danh.json').world); } catch (eCfg) { /* không có file riêng tư: không có máy chủ mặc định */ } }
  } else {
    root.AWFormat = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  // Bảng Thứ Hạng (LGV-C16 5.2, Sửa đổi 2): một khối <pre>. Bốn chữ này có thể đổi sau khi xem trên điện thoại (không viết cứng trong hàm).
  // Giá trị mặc định do chủ dự án chốt (LGV-C16 Sửa đổi 4); chỉ ASCII để cột thẳng trên điện thoại.
  var RANK_ME_LABEL = '';       // nhãn của dòng tôi; '' = in TÊN THẬT của tôi (lấy từ dòng me trong ranking.rows; tên rỗng thì in RANK_ME_FALLBACK)
  var RANK_ME_FALLBACK = 'Ban'; // chỉ dùng khi RANK_ME_LABEL = '' mà tên thật rỗng
  var RANK_ME_MARK = ' <<';     // nối ngay sau nhãn/tên của tôi, trong cột tên, tính vào bề rộng
  var RANK_EMPTY = '---';       // hạng chưa ai giữ
  var RANK_DASH = '-';          // cột KP của hạng trống; cột rương khi không có rương
  var RANK_APPROX = '~';        // đứng trước giá trị rương có rune hoặc không rõ món (rương chỉ có sách KP: số trần)
  var RANK_NAME_MAX = 16;       // bề rộng tối đa của cột tên, tính theo ô

  var TYPES = ['BOARD', 'ARM', 'EXPOSED', 'CRITICAL', 'WAIT_BOARD', 'BREACH_EARLY', 'BREACH', 'OPPORTUNITY',
    'SECURED', 'COMPLETED', 'ACK_NOT_ENOUGH', 'HEALTH', 'DIGEST', 'SLEEP_PLAN', 'SUPERSEDED', 'OPEN_SOON', 'CLEARED', 'RUNES', 'KEYBOARD'];

  // Tên lớp: chỉ dùng cho dữ liệu nội bộ (chân tin, nhật ký); phần nhìn thấy dùng biểu tượng + câu việc.
  var LAYER_NAMES = {
    L0: 'Sức khỏe', L1: 'Bảng tình hình', L2: 'Chuẩn bị', L3: 'Đang bị đe dọa', L4: 'Vừa bị vượt',
    L5: 'Nguy cấp', L6: 'Cơ hội', L7: 'Kết quả', L8: 'Kế hoạch'
  };
  // Tên lớp trong nhật ký tin của COMPLETED (CARD_DESIGN mục 9.2: «Bị vượt/Nguy cấp/…»).
  var SENT_NAMES = {
    L0: 'Sức khỏe', L1: 'Bảng ghim', L2: 'Chuẩn bị', L3: 'Cần nạp', L4: 'Bị vượt',
    L5: 'Nguy cấp', L6: 'Cơ hội', L7: 'Kết quả', L8: 'Kế hoạch'
  };

  // Tên ngắn của loại phương án (từ điển CARD_DESIGN mục 6, không dùng thuật ngữ cũ).
  var OPTION_NAMES = {
    HOLD: 'không nạp', LOCK: 'giữ chắc', DETER: 'giữ hạng nếu không ai chịu lỗ', UPGRADE_LOCK: 'lên hạng và giữ chắc',
    JUMP: 'lên hạng nếu không ai chịu lỗ', FLOOR_LOCK: 'chắc chắn không dưới hạng', FLOOR_DETER: 'dự kiến hạng, tệ nhất hạng thấp hơn',
    NONE: 'nạp cũng không có rương'
  };

  // rc9 (LGV-C27b): các thẻ mới của trinh sát/săn/ra-đa. KHÔNG thêm vào TYPES (test cũ khóa danh sách TYPES); render nhận cả hai danh sách.
  var RC9_TYPES = ['HUNT', 'RIVAL_STRIKE', 'SCOUT', 'HUNT_LIST', 'RIVAL_PROFILE', 'WISH', 'WATCH_LIST', 'NOTE', 'AWINFO', 'TEXT', 'AWFULL'];       // rc26 (C68): AWFULL (tin «AW đã đầy»); rc26 (C71): TEXT (chữ có sẵn đi qua hàng đợi);      // rc12: WISH (wishlist theo người chơi); rc16: WATCH_LIST (/watch không đối số); rc18: NOTE (/note, /unnote, lỗi của /aw), AWINFO (/aw)

  var BUTTONS = {
    ack: 'Đã nạp', re: 'Tính lại', mute: 'Tắt 1 giờ', drop: 'Bỏ rương này',
    watch: 'Theo dõi sát', unwatch: 'Bỏ theo dõi'
  };

  var ICONS = {
    BOARD: '📋', ARM: '🔔', EXPOSED: '⚠️', CRITICAL: '🚨', WAIT_BOARD: '⏳', BREACH_EARLY: '💥', BREACH: '💥',
    OPPORTUNITY: '💡', SECURED: '✅', COMPLETED: '🏁', ACK_NOT_ENOUGH: '⛔', HEALTH: '🩺', DIGEST: '📦',
    SLEEP_PLAN: '😴', SUPERSEDED: '➖', OPEN_SOON: '🚪', CLEARED: '☑️', RUNES: '💎', KEYBOARD: '⌨️'
  };

  var OUTSIDER_NAME = 'Người ngoài';
  var NEW_PLAYER = 'Người mới vào';
  var MINUS = '−';

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isObj(v) { return v !== null && typeof v === 'object'; }
  function isArr(v) { return Array.isArray(v); }

  // ------------------------------------------------------------------ tiện ích cơ bản

  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function optionName(type) {
    return Object.prototype.hasOwnProperty.call(OPTION_NAMES, type) ? OPTION_NAMES[type] : escapeHtml(type);
  }

  function p2(n) { return (n < 10 ? '0' : '') + n; }

  function formatTime(ts, cfg, withSec) {
    if (!isNum(ts)) return withSec ? '--:--:--' : '--:--';
    var d;
    var h, mi, se;
    if (cfg && isNum(cfg.tzOffsetMin)) {
      d = new Date(ts + cfg.tzOffsetMin * 60000);
      h = d.getUTCHours(); mi = d.getUTCMinutes(); se = d.getUTCSeconds();
    } else {
      d = new Date(ts);
      h = d.getHours(); mi = d.getMinutes(); se = d.getSeconds();
    }
    if (isNaN(h)) return withSec ? '--:--:--' : '--:--';
    return p2(h) + ':' + p2(mi) + (withSec ? ':' + p2(se) : '');
  }

  // Số ngày (theo cùng múi giờ formatTime dùng) của một mốc thời gian.
  function dayIndex(ts, cfg) {
    var d;
    if (cfg && isNum(cfg.tzOffsetMin)) {
      d = new Date(ts + cfg.tzOffsetMin * 60000);
      return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000);
    }
    d = new Date(ts);
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  }

  function spanText(min) {
    var m = Math.round(min);
    if (m < 60) return m + ' phút';
    var h = Math.floor(m / 60), r = m % 60;
    return h + ' giờ' + (r ? ' ' + r + ' phút' : '');
  }

  // Phần đuôi của dòng ⏳ khi có hz.etaMin (LGV-C16 mục 3); '' khi không có.
  function etaText(card, cfg) {
    var eta = isObj(card.hz) ? card.hz.etaMin : null;
    if (!isNum(eta) || eta < 0) return '';
    if (eta >= 2880) return ' · khoảng ' + Math.round(eta / 1440) + ' ngày nữa mới đầy';
    if (isNum(card.now)) {
      var at = card.now + eta * 60000, dd = dayIndex(at, cfg) - dayIndex(card.now, cfg);
      var dayTxt = dd <= 0 ? '' : (dd === 1 ? ' ngày mai' : ' sau ' + dd + ' ngày');
      return ' · đầy khoảng ' + formatTime(at, cfg, false) + dayTxt + ' (' + spanText(eta) + ' nữa)';
    }
    return ' · đầy sau khoảng ' + spanText(eta);
  }

  // «#null»/«#undefined» do thiếu idx sẽ thành hashtag (TM-04): idx không phải số thì in «#?»
  // rc15: AW yêu thích đang canh của người trong wishlist mang số W của NGƯỜI đó (main gắn trường w); các AW khác giữ số # của AW.
  function tagOf(idx, w) { return isNum(w) ? 'W' + w : '#' + (isNum(idx) ? idx : '?'); }

  function signed(n) { return (n < 0 ? MINUS : '+') + Math.abs(n); }

  // TM-03: Telegram gắn link số điện thoại vào «981/1010»: cặp a/b có tổng ≥ 6 chữ số in «a / b» (dấu cách thường, không ký tự vô hình)
  function pair(a, b) {
    var s = String(a) + '/' + String(b);
    return s.replace(/\D/g, '').length >= 6 ? String(a) + ' / ' + String(b) : s;
  }

  function cfgNum(cfg, key, dflt) { return cfg && isNum(cfg[key]) ? cfg[key] : dflt; }

  // ------------------------------------------------------------------ comboBooks

  function comboBooks(x, inventory) {
    if (!isNum(x) || x <= 0 || x > 5000 || !isObj(inventory)) return null;     // RS3-06: trần x hạ từ 100000 (quy hoạch động chạy đồng bộ)
    var denoms = [];
    for (var k in inventory) {
      if (!Object.prototype.hasOwnProperty.call(inventory, k)) continue;
      var d = Number(k), n = inventory[k];
      if (isNum(d) && d > 0 && d <= 1000 && Math.floor(d) === d && isNum(n) && n > 0 && Math.floor(n) === n) denoms.push({ d: d, n: n });
    }
    if (!denoms.length) return null;
    denoms.sort(function (a, b) { return b.d - a.d; });
    var maxD = denoms[0].d;
    var limit = Math.ceil(x) + maxD; // tổng nhỏ nhất >= x luôn < x + maxD
    var cnt = new Array(limit + 1), vec = new Array(limit + 1);
    var i, s, j, c;
    for (i = 0; i <= limit; i++) { cnt[i] = -1; vec[i] = null; }
    cnt[0] = 0; vec[0] = [];
    for (i = 0; i < denoms.length; i++) {
      var nc = new Array(limit + 1), nv = new Array(limit + 1);
      for (s = 0; s <= limit; s++) { nc[s] = cnt[s]; nv[s] = null; if (cnt[s] >= 0) { nv[s] = vec[s].slice(); nv[s].push(0); } }
      for (s = 0; s <= limit; s++) {
        if (cnt[s] < 0) continue;
        var vs = vec[s];
        for (j = 1; j <= denoms[i].n; j++) {
          var t = s + j * denoms[i].d;
          if (t > limit) break;
          c = cnt[s] + j;
          // RS3-06: chỉ dựng mảng ứng viên khi nó thắng (không sao chép mỗi ô)
          if (nc[t] < 0 || c < nc[t] || (c === nc[t] && lexGreaterJ(vs, j, nv[t]))) { var cand = vs.slice(); cand.push(j); nc[t] = c; nv[t] = cand; }
        }
      }
      cnt = nc; vec = nv;
    }
    for (s = Math.ceil(x); s <= limit; s++) {
      if (cnt[s] >= 0) {
        var out = [];
        for (i = 0; i < denoms.length; i++) if (vec[s][i] > 0) out.push({ denom: denoms[i].d, count: vec[s][i] });
        return out;
      }
    }
    return null;
  }

  // so sánh từ điển (vs ++ [j]) với b, không dựng mảng
  function lexGreaterJ(vs, j, b) {
    for (var i = 0; i < vs.length; i++) {
      if (vs[i] !== b[i]) return vs[i] > b[i];
    }
    return j > b[vs.length];
  }

  function comboText(combo, x) {
    var parts = [], total = 0;
    for (var i = 0; i < combo.length; i++) { parts.push(combo[i].denom + 'kp ×' + combo[i].count); total += combo[i].count * combo[i].denom; }
    return parts.join(' · ') + (total !== x ? ' (tổng ' + total + ')' : '');
  }

  // ------------------------------------------------------------------ đệm hòa điểm (CARD_SCHEMA 4.3)

  function tieOf(cfg) { return cfg && isNum(cfg.tieSafetyKp) ? cfg.tieSafetyKp : 1; }

  function shown(o, R, m, cfg) {
    var tie = tieOf(cfg);
    var pad = (tie > 0 && o.guaranteed === true && o.x > 0 && isNum(R) && o.x + tie <= R) ? tie : 0;
    return {
      type: o.type, pad: pad, x: o.x + pad, net: o.net - pad, reach: m + o.x + pad, cap: o.cap,
      rankAfter: o.rankAfter, guaranteed: o.guaranteed, raw: o
    };
  }

  // ------------------------------------------------------------------ dữ liệu dùng chung

  function mOf(snap) { return isObj(snap) && isObj(snap.me) && isNum(snap.me.kp) ? snap.me.kp : 0; }

  function chestOf(snap, r) {
    return isObj(snap) && isArr(snap.V) && isNum(snap.V[r]) ? snap.V[r] : 0;
  }

  // ---- rương có gì bên trong (SPEC_POLICY 12.13)
  function rewardBody(rw) {
    if (!isObj(rw) || !(rw.value > 0)) return null;
    var parts = [], hasShards = isNum(rw.shards) && rw.shards > 0;
    if (isArr(rw.books) && rw.books.length) {
      for (var i = 0; i < rw.books.length; i++) if (isObj(rw.books[i]) && rw.books[i].n > 0) parts.push(rw.books[i].kp + 'kp ×' + rw.books[i].n);
    } else if (isNum(rw.kp) && rw.kp > 0) parts.push(rw.kp + 'kp');
    if (hasShards) parts.push('rune ×' + rw.shards);
    var tail = hasShards || !parts.length ? '(≈' + rw.value + ')' : '(' + rw.value + ' KP)';
    return (parts.length ? parts.join(' · ') + ' ' : '') + tail;
  }

  function giftLine(label, rw, none) {
    var b = rewardBody(rw);
    if (!b) return '🎁 ' + (none || 'Chưa có rương');
    return '🎁 ' + label + (b.charAt(0) === '(' ? ' ' : ': ') + b;
  }

  // snap.chests: mảng 0-based có trường rank (dạng policy xuất) hoặc đối tượng/mảng chỉ số = hạng (dạng cũ)
  function chestAtRank(chests, r) {
    if (isArr(chests)) {
      var hasRank = false, i;
      for (i = 0; i < chests.length; i++) if (isObj(chests[i]) && isNum(chests[i].rank)) { hasRank = true; if (chests[i].rank === r) return chests[i]; }
      if (hasRank) return null;
    }
    return isObj(chests) && isObj(chests[r]) ? chests[r] : null;
  }

  // Phần thân (không có tổng) của rương hạng r: các món; không biết món thì ≈v; không có thì null.
  function chestItems(snap, r) {
    var rw = chestAtRank(snap.chests, r), v = isArr(snap.V) && isNum(snap.V[r]) ? snap.V[r] : 0;
    if (isObj(rw) && rw.value > 0) {
      var parts = [];
      if (isArr(rw.books) && rw.books.length) {
        for (var i = 0; i < rw.books.length; i++) if (isObj(rw.books[i]) && rw.books[i].n > 0) parts.push(rw.books[i].kp + 'kp ×' + rw.books[i].n);
      } else if (isNum(rw.kp) && rw.kp > 0) parts.push(rw.kp + 'kp');
      if (isNum(rw.shards) && rw.shards > 0) parts.push('rune ×' + rw.shards);
      return parts.length ? parts.join(' · ') : '≈' + rw.value;
    }
    return v > 0 ? '≈' + v : null;
  }

  // Mục «Trong rương»: mỗi hạng một dòng, không in tổng (tổng đã ở bảng Thứ Hạng).
  function chestsSection(snap, cfg) {
    if (!isObj(snap) || !((isArr(snap.chests) || isObj(snap.chests)) && isNum(snap.S))) return null;
    var lines = [];
    var lim = isArr(snap.V) ? snap.V.length - 1 : 64;     // TM-05: S rất lớn không được làm treo vòng lặp
    for (var k = 1; k <= snap.S && k <= lim; k++) lines.push('h' + k + ': ' + (chestItems(snap, k) || 'chưa có rương'));
    return { h: '<b>🎁 Trong rương</b> (rune tính ' + cfgNum(cfg, 'shardValueKp', 15) + ' KP)', lines: lines };
  }

  // ---- bảng Thứ Hạng (LGV-C16 5.2, Sửa đổi 2)
  function cpSplit(s) {
    var a = [], i = 0, c, n;
    while (i < s.length) {
      c = s.charCodeAt(i);
      n = (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) ? 2 : 1;
      a.push(s.substr(i, n)); i += n;
    }
    return a;
  }
  // Bề rộng theo ô: code point > 0xFFFF (emoji) tính 2 ô, còn lại 1 ô.
  function cellW(ch) { return ch.length >= 2 ? 2 : 1; }
  function textW(s) {
    var a = cpSplit(s), w = 0;
    for (var i = 0; i < a.length; i++) w += cellW(a[i]);
    return w;
  }
  function spaces(n) { return n > 0 ? new Array(n + 1).join(' ') : ''; }
  function padRight(s, w) { s = String(s); return spaces(w - textW(s)) + s; }
  function padLeft(s, w) { s = String(s); return s + spaces(w - textW(s)); }
  // Tên dài hơn max ô: cắt còn max-2 ô + «..» (cắt trên chuỗi GỐC, không cắt giữa cặp surrogate).
  function cutName(name, max) {
    if (textW(name) <= max) return name;
    var a = cpSplit(name), w = 0, out = '';
    for (var i = 0; i < a.length; i++) {
      if (w + cellW(a[i]) > max - 2) break;
      out += a[i]; w += cellW(a[i]);
    }
    return out + '..';
  }

  // KL-C6 THẤP-1: ký tự điều khiển (xuống dòng, tab) trong tên không được làm vỡ khối <pre>
  function cleanName(s) { return String(s).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' '); }

  // Một dòng bảng (chưa escape). cell = {rank, name (đã cắt), kp (chuỗi), chest (chuỗi), tail}; W = bề rộng cột tên.
  function rankRowLine(cell, W) {
    return padRight(cell.rank, 2) + ' ' + padLeft(cell.name, W) + ' ' + padRight(cell.kp, 4) + ' ' + padRight(cell.chest, 5) + cell.tail;
  }

  // Giá trị cột rương: RANK_APPROX+v có rune hoặc không rõ món, v chỉ sách KP, RANK_DASH không có rương hoặc hạng > S.
  function chestCell(S, V, chests, r) {
    if (!(r >= 1 && r <= S) || !isArr(V)) return RANK_DASH;
    var ch = chests ? chestAtRank(chests, r) : null;
    var v = isNum(V[r]) ? V[r] : (isObj(ch) && isNum(ch.value) ? ch.value : 0);
    if (!(v > 0)) return RANK_DASH;
    var kpOnly = isObj(ch) && !(isNum(ch.shards) && ch.shards > 0) && ((isArr(ch.books) && ch.books.length > 0) || (isNum(ch.kp) && ch.kp > 0));
    return (kpOnly ? '' : RANK_APPROX) + v;
  }

  function rankingOf(card) {
    var sn = isObj(card) ? card.snap : null;
    return isObj(sn) && isObj(sn.ranking) && isArr(sn.ranking.rows) ? sn.ranking : null;
  }

  // Hai chữ của dòng tôi: opts.meLabel/meMark, hoặc cfg.rankMeLabel/rankMeMark, hoặc hằng đầu file (cho phép test cả hai chế độ).
  function meOpts(opts, cfg) {
    var o = {}, k;
    opts = opts || {};
    for (k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
    if (typeof o.meLabel !== 'string') o.meLabel = isObj(cfg) && typeof cfg.rankMeLabel === 'string' ? cfg.rankMeLabel : RANK_ME_LABEL;
    if (typeof o.meMark !== 'string') o.meMark = isObj(cfg) && typeof cfg.rankMeMark === 'string' ? cfg.rankMeMark : RANK_ME_MARK;
    return o;
  }

  // Bảng: trả {pre: '<pre>…</pre>', more: dòng «và N người nữa…» | null} hoặc null khi không dựng được. opts: {breach, overtakers}
  function rankTableParts(ranking, S, V, chests, opts) {
    if (!isObj(ranking) || !isArr(ranking.rows) || !isNum(S) || !isArr(V)) return null;
    opts = meOpts(opts, null);
    var byRank = {}, mine = null, i, rows = ranking.rows;
    for (i = 0; i < rows.length; i++) {
      if (!isObj(rows[i]) || !isNum(rows[i].rank)) continue;
      byRank[rows[i].rank] = rows[i];
      if (rows[i].me === true) mine = rows[i];
    }
    var ovs = opts.breach && isArr(opts.overtakers) ? opts.overtakers : [];
    function cellOf(r, row) {
      var cell = { rank: r, name: RANK_EMPTY, mark: '', kp: RANK_DASH, chest: chestCell(S, V, chests, r), tail: '' };
      if (!row) return cell;
      cell.kp = String(isNum(row.kp) ? row.kp : 0);
      if (row.me === true) {
        cell.name = opts.meLabel !== '' ? opts.meLabel : (typeof row.name === 'string' && cleanName(row.name).trim() !== '' ? cleanName(row.name) : RANK_ME_FALLBACK);
        cell.mark = opts.meMark;     // KL-C6 VỪA-1: dấu của dòng tôi nối SAU khi cắt tên, để tên dài không làm mất dấu
        if (opts.breach) cell.tail = ' ▼';
        return cell;
      }
      cell.name = typeof row.name === 'string' ? cleanName(row.name) : '';
      for (var j = 0; j < ovs.length; j++) {
        if (isObj(ovs[j]) && ovs[j].name === row.name && ovs[j].rankCurr === r) { cell.tail = ' ▲' + (isNum(ovs[j].delta) ? '+' + ovs[j].delta : ''); break; }
      }
      return cell;
    }
    var cells = [], lim = V.length - 1, k;
    for (k = 1; k <= S && k <= lim; k++) cells.push(cellOf(k, byRank[k]));
    if (mine && isNum(mine.rank) && mine.rank > S) cells.push(cellOf(mine.rank, mine));
    if (!cells.length) return null;
    var W = 0;
    for (i = 0; i < cells.length; i++) { cells[i].name = cutName(cells[i].name, Math.max(3, RANK_NAME_MAX - textW(cells[i].mark))) + cells[i].mark; W = Math.max(W, textW(cells[i].name)); }
    var lines = [];
    for (i = 0; i < cells.length; i++) lines.push(escapeHtml(rankRowLine(cells[i], W)));
    var more = isNum(ranking.more) && ranking.more > 0
      ? 'và ' + ranking.more + ' người nữa ngoài rương' + (isNum(ranking.moreMaxKp) ? ' (cao nhất ' + ranking.moreMaxKp + ' KP)' : '') : null;
    return { pre: '<pre>' + lines.join('\n') + '</pre>', more: more };
  }

  // Mục Thứ Hạng: tiêu đề + khối <pre> là MỘT phần tử (composeCard không cắt giữa khối); dòng «và N người nữa» là phần tử kế.
  function rankSectionFrom(title, parts) {
    if (!parts) return null;
    var lines = [title + '\n' + parts.pre];
    if (parts.more) lines.push(parts.more);
    return { h: null, lines: lines };
  }

  function rankTitle(card) {
    // KL-C6 VỪA-2: bảng của thẻ COMPLETED luôn là bảng của lần kiểm cuối (AW đầy thì lên cấp ngay, không có bảng lúc đầy)
    if (card.type === 'COMPLETED') return '<b>🏆 Thứ Hạng ở lần kiểm cuối</b>';
    return '<b>🏆 Thứ Hạng</b>';
  }

  // Mục Thứ Hạng của thẻ có snap (thẻ hành động, BREACH, SECURED, OPEN_SOON); null khi không có ranking.
  function rankSection(card, opts, cfg) {
    var sn = isObj(card.snap) ? card.snap : null, rk = rankingOf(card);
    if (!sn || !rk) return null;
    return rankSectionFrom(rankTitle(card), rankTableParts(rk, sn.S, sn.V, sn.chests, meOpts(opts, cfg)));
  }

  function rewardAt(snap, r) {
    if (!isObj(snap) || !isNum(r)) return null;
    if (isNum(snap.S) && r > snap.S) return null;
    var ch = chestAtRank(snap.chests, r);
    if (ch) return ch;
    var v = chestOf(snap, r);
    return v > 0 ? { value: v } : null;
  }

  function chestText(v) { return v > 0 ? '(≈' + v + ')' : '(hết rương)'; }

  function hasAdvice(card) {
    return card.fresh === true && isObj(card.ev) && isObj(card.ev.recommended) && isObj(card.snap);
  }

  function bar(T, Q) {
    var n = Math.max(0, Math.min(10, Math.floor(10 * T / Q)));
    return new Array(n + 1).join('█') + new Array(10 - n + 1).join('░');
  }

  function ownerOf(aw) { return escapeHtml(isObj(aw) ? aw.ownerName : ''); }

  function awNameOf(aw) { return escapeHtml(isObj(aw) ? (aw.awName || aw.rawAwId || '') : ''); }

  function nameLine(aw) {
    return '🏛 ' + awNameOf(aw) + (isObj(aw) && isNum(aw.level) ? ' · cấp ' + aw.level : '');
  }

  function head1(icon, text, aw) {
    return '<b>' + icon + ' ' + text + ' · ' + ownerOf(aw) + '</b>';
  }

  function classLabel(c) {
    if (c === 'THREAD') return 'thread (nhiều người cọc lớn)';
    if (c === 'QUIET') return 'yên';
    if (c === 'UNKNOWN') return 'chưa rõ';
    return null;
  }

  // Tiến độ T/Q/R theo HOPDONG mục 2 (thứ tự nguồn).
  function progressOf(card) {
    var T = null, Q = null, R = null, s;
    if (card.type === 'WAIT_BOARD' && isObj(card.list)) {
      T = card.list.T; Q = card.list.Q; R = card.list.R;
    } else if (card.type === 'BREACH_EARLY') {
      T = card.listT; Q = card.listQ; R = isObj(card.listDiff) ? card.listDiff.RCurr : null;
    } else if (card.fresh === true && isObj(card.snap)) {
      T = card.snap.T; Q = card.snap.Q; R = card.snap.R;
    } else if (isObj(card.stale)) {
      s = card.stale; T = s.listT; Q = s.listQ; R = s.listR;
    } else {
      T = card.listT; Q = card.listQ;
    }
    if (card.type === 'BREACH' && isObj(card.diff) && isObj(card.diff.R) && isNum(card.diff.R.curr)) R = card.diff.R.curr;
    return { T: isNum(T) ? T : null, Q: isNum(Q) ? Q : null, R: isNum(R) ? R : null };
  }

  function progressBlock(card, cfg) {
    var p = progressOf(card), out = [];
    if (p.T !== null && p.Q !== null && p.Q > 0) out.push('📊 ' + bar(p.T, p.Q) + ' ' + pair(p.T, p.Q) + ' KP đã nạp');
    if (p.R !== null) {
      var eta = etaText(card, cfg);
      out.push('⏳ Còn thiếu ' + p.R + ' KP' + (eta || ' là đầy'));
    }
    return out;
  }

  function footerLine(card, extras, withAge) {
    var p = [];
    if (isObj(card.aw) && (isNum(card.aw.idx) || isNum(card.aw.w))) p.push(tagOf(card.aw.idx, card.aw.w));       // rc15: W của người trong wishlist thay số # khi có
    for (var i = 0; i < extras.length; i++) if (extras[i]) p.push(extras[i]);
    if (card.src === 'scout' && p.indexOf(srcLabel(card)) < 0) p.push(srcLabel(card));      // rc9 (C27b-C): thẻ có nguồn trinh sát thì chân tin ghi «trinh sát» (như thẻ HUNT); thẻ không có src ra chữ y hệt rc8
    // rc26 (C70, Q6: User duyệt mẫu 30/11, tin 5529–5531): dưới 120 giây «dữ liệu N giây trước» như cũ; từ 120 giây in phút; từ 2 giờ in giờ (ageShort)
    if (withAge !== false && isNum(card.dataAgeSec)) p.push('dữ liệu ' + ageShort(card.dataAgeSec) + ' trước');
    var foot = p.length ? '<i>' + p.join(' · ') + '</i>' : '';
    var nl = noteLine(card);       // rc18: note của CHỦ AW (card.aw.note) đứng ngay trên dòng chân nghiêng
    return nl ? nl + (foot ? '\n' + foot : '') : foot;
  }

  function remindText(card) {
    return isObj(card.remind) && card.remind.n >= 1 ? 'nhắc lần ' + pair(card.remind.n, card.remind.max) : '';
  }

  // ------------------------------------------------------------------ cụm kết quả của một phương án (CARD_DESIGN 4.3)

  function outcomeText(o, snap) {
    var V = isObj(snap) && isArr(snap.V) ? snap.V : null;
    function cv(r) {
      if (!V || !isNum(r)) return '';
      var v = V[r];
      return ' ' + (isNum(v) && v > 0 && !(isNum(snap.S) && r > snap.S) ? '(≈' + v + ')' : '(hết rương)');
    }
    var r = o.rankAfter, a = o.absFloor;
    var both = isNum(a) && a !== r ? '; chắc chắn không dưới hạng ' + a + cv(a) : '';
    switch (o.type) {
      case 'LOCK': return 'giữ chắc hạng ' + r + cv(r) + both;
      case 'UPGRADE_LOCK': return 'lên hạng ' + r + ' và giữ chắc' + cv(r) + both;
      case 'DETER': return 'giữ hạng ' + r + ' nếu không ai chịu lỗ; tệ nhất hạng ' + a + cv(a);
      case 'JUMP': return 'lên hạng ' + r + ' nếu không ai chịu lỗ; tệ nhất hạng ' + a + cv(a);
      case 'FLOOR_LOCK': return 'ngay sau nạp hạng ' + r + ', chắc chắn không dưới hạng ' + a + cv(a);
      case 'FLOOR_DETER': return 'dự kiến hạng ' + o.floor + '; tệ nhất hạng ' + a + cv(a);
      case 'NONE': return 'nạp cũng không có rương';
      default: return 'hạng ' + r + cv(r);
    }
  }

  // Cụm ngắn ở dòng 1 của BREACH.
  function shortOutcome(o) {
    if (o.type === 'LOCK') return ' giữ hạng ' + o.rankAfter;
    if (o.type === 'UPGRADE_LOCK') return ' lấy lại hạng ' + o.rankAfter;
    return '';
  }

  // ------------------------------------------------------------------ dòng đe dọa (SPEC_POLICY 12.5)

  function actorName(t) { return t.name === OUTSIDER_NAME ? NEW_PLAYER : escapeHtml(t.name); }
  function actorLabel(t) { return t.name === OUTSIDER_NAME ? NEW_PLAYER : escapeHtml(t.name) + ' (' + t.kp + ' KP)'; }

  // Dòng ⚔️ dạng hai số có nhãn (LGV-C16 mục 2). Trả null khi không áp dụng, ngược lại {line, split}.
  function threatTwo(card) {
    var t = isObj(card.threat) ? card.threat : null;
    if (!t || t.feasible !== true || t.kind !== 'lock' || !isNum(t.passKp) || !isNum(t.lockKp) || !isNum(t.gain) || t.passKp > t.lockKp) return null;
    var P = t.passKp, L = t.lockKp, split = P < L, who = actorLabel(t), g, line;
    if (t.wouldAttack === true) g = t.gain < 0 ? 'họ lỗ ' + (-t.gain) : 'họ lời ' + t.gain;
    else g = 'họ lỗ ' + (t.gain < 0 ? -t.gain : 0) + ', chưa đáng';
    if (t.collateral === true) {
      var ev = isObj(card.ev) ? card.ev : null;
      if (!ev || !isNum(ev.r0) || !isNum(ev.S) || !isNum(t.targetRank)) return null;
      var N = ev.r0 + 1, pushed = N > ev.S ? 'đẩy bạn ra ngoài rương' : 'đẩy bạn xuống hạng ' + N;
      line = split
        ? '⚔️ ' + who + ' chen lên hạng ' + t.targetRank + ', ' + pushed + ': tạm +' + P + ' · khóa +' + L + ' (' + g + ')'
        : '⚔️ ' + who + ' cần +' + L + ' để chen lên hạng ' + t.targetRank + ' và khóa, ' + pushed + ' (' + g + ')';
    } else {
      line = split
        ? '⚔️ ' + who + ': vượt tạm +' + P + ' · vượt và khóa +' + L + ' (' + g + ')'
        : '⚔️ ' + who + ' cần +' + L + ' để vượt và khóa bạn (' + g + ')';
    }
    return { line: line, split: split };
  }

  function threatLine(card, R, atRisk) {
    var t = isObj(card.threat) ? card.threat : null;
    if (atRisk > 0 && (!t || t.feasible !== true)) {
      var names = [], pu = isArr(card.pushers) ? card.pushers : [];
      for (var i = 0; i < pu.length && names.length < 2; i++) {
        var nm = pu[i] === OUTSIDER_NAME ? NEW_PLAYER : escapeHtml(pu[i]);
        if (nm && names.indexOf(nm) < 0) names.push(nm);
      }
      return '⚔️ ' + (names.length ? names.join(', ') : NEW_PLAYER) + ' có thể chen lên trên bạn';
    }
    if (!t) return '⚔️ Chưa thấy ai vượt được bạn có lời';
    var who = actorLabel(t);
    var two = threatTwo(card);
    if (two) return two.line;
    var aim = t.collateral === true ? 'để lên hạng ' + t.targetRank : 'để vượt bạn';
    if (t.feasible === true && t.wouldAttack === true) {
      var pass = t.kind === 'pass';
      var verb = pass ? 'chỉ cần' : 'cần';
      var what;
      if (t.collateral === true) what = verb + ' +' + t.cost + ' để lên hạng ' + t.targetRank + ', vượt cả bạn';
      else if (pass) what = verb + ' +' + t.cost + ' là vượt bạn';
      else what = verb + ' +' + t.cost + ' để vượt và giữ chắc hạng ' + t.targetRank;
      return '⚔️ ' + who + ' ' + what + (isNum(t.gain) && t.gain < 0 ? '; sẽ lỗ ' + (-t.gain) : '; họ lời ' + t.gain);
    }
    if (t.feasible === true) {
      return '⚔️ ' + who + ' cần +' + t.cost + ' ' + aim + ' — sẽ lỗ ' + (isNum(t.gain) && t.gain < 0 ? -t.gain : 0) + ', chưa đáng';
    }
    return '⚔️ ' + who + ' cần +' + t.cost + ' ' + aim + ', nhưng AW chỉ còn thiếu ' + R;
  }

  // ------------------------------------------------------------------ mốc sắp tới (dòng 9) và chi tiết

  function oppMin(cfg) { return cfgNum(cfg, 'oppMinNetKp', 10); }

  function strikeOf(card) { return isObj(card.strike) ? card.strike : null; }

  // Trả về ngữ cảnh dùng chung của thẻ hành động fresh.
  function contextOf(card, cfg) {
    var snap = card.snap, ev = card.ev, rec = ev.recommended, R = snap.R, m = mOf(snap);
    var st = strikeOf(card);
    var enemyAtR = st && isNum(st.enemyAtR) ? st.enemyAtR : (isObj(ev.enemyWindow) && isNum(ev.enemyWindow.atR) ? ev.enemyWindow.atR : null);
    var trig = st && isObj(st.atTrigger) ? st.atTrigger : null;
    return {
      snap: snap, ev: ev, rec: rec, R: R, m: m, strike: st, enemyAtR: enemyAtR, trig: trig,
      xr: rec.x > 0 ? shown(rec, R, m, cfg) : null,
      trigShown: trig && trig.x > 0 && enemyAtR !== null ? shown(trig, enemyAtR, m, cfg) : null,
      w: isObj(ev.myWindow) ? ev.myWindow : null
    };
  }

  // Các dòng ⏭/✅ (LGV-C16 mục 4) + cờ: wExplain = mốc myWindow đã in đúng số nên được giải thích ở «Cách tính».
  function milestoneInfo(c, cfg) {
    var out = [], min = oppMin(cfg), w = c.w, enemyPrinted = false, wExplain = false;
    if (c.enemyAtR !== null && c.R > c.enemyAtR) {
      var until = isObj(c.ev.enemyWindow) && c.ev.enemyWindow.atR === c.enemyAtR && isNum(c.ev.enemyWindow.kpUntilExposed)
        ? c.ev.enemyWindow.kpUntilExposed : c.R - c.enemyAtR;
      var s = '⏭ Khi AW còn thiếu ' + c.enemyAtR + ' (sau ' + until + ' KP nữa): người khác bắt đầu vượt bạn có lời';
      if (c.trig && c.trig.x === 0) s += '; bạn vẫn chưa cần nạp';
      out.push(s);
      enemyPrinted = true;
      if (c.trigShown) {
        var merge = w && w.atR === c.enemyAtR && w.x === c.trig.x && isNum(w.net) && w.net >= min;
        if (merge) {
          out.push('✅ Lúc đó: nạp +' + c.trigShown.x + ' → lên hạng ' + w.rankAfter + ', lời ' + signed(w.net));
          wExplain = !(c.trigShown.pad > 0);     // có đệm thì «nạp x» ở dòng ✅ khác w.x: không giải thích để khỏi lệch số
        } else {
          var line = '✅ Lúc đó: nạp +' + c.trigShown.x;
          if (isObj(c.trig) && typeof c.trig.type === 'string') {
            var oc = outcomeText(c.trig, c.snap);
            line += ' → ' + oc;
            if (isNum(c.trigShown.net)) line += (oc.indexOf(';') >= 0 ? '; lời ' : ', lời ') + signed(c.trigShown.net);
          }
          out.push(line);
        }
      }
    }
    if (w && isNum(w.kpUntilOpen) && w.kpUntilOpen > 0 && isNum(w.net) && w.net >= min) {
      // BBTD-C6: cùng một mốc mà dòng ✅ đã có số nạp và kết quả thì không in thêm dòng ⏭ thứ hai với số khác (hai lời khuyên trái nhau)
      var same = enemyPrinted && c.trigShown && w.atR === c.enemyAtR;
      if (!same) {
        out.push('⏭ Khi AW còn thiếu ' + w.atR + ' (sau ' + w.kpUntilOpen + ' KP nữa): nạp +' + w.x + ' → lên hạng ' + w.rankAfter + ', lời ' + signed(w.net));
        wExplain = true;
      }
    }
    return { lines: out, wExplain: wExplain };
  }

  function milestoneLines(c, cfg) { return milestoneInfo(c, cfg).lines; }

  // Mục «Muốn giữ hạng r0 từ bây giờ» (LGV-C16 5.1 mục 4): số gõ vào game, đã cộng đệm theo quy tắc shown().
  function ladderSection(ev, R, cfg) {
    var l = ev.ladder;
    if (!isObj(l)) return null;
    var a = l.xC, b = l.xB, c = l.xA;
    function nul(v) { return v === null || v === undefined; }
    if (nul(a) && nul(b) && nul(c)) return null;
    var tie = tieOf(cfg);
    function f(v) {
      if (!isNum(v)) return '—';
      if (v === 0) return 'chưa cần nạp';
      return '+' + (v + ((tie > 0 && isNum(R) && v + tie <= R) ? tie : 0));
    }
    var lines;
    if (isNum(a) && a === b && b === c) lines = ['Mọi trường hợp: ' + f(a)];
    else lines = ['Bạn phản ứng kịp: ' + f(a), 'Bạn vắng máy: ' + f(b), 'Chắc tuyệt đối: ' + f(c)];
    return { h: '<b>🛡 Muốn giữ hạng ' + ev.r0 + ' từ bây giờ</b>', lines: lines };
  }

  function altLines(card, c, cfg) {
    var ev = c.ev, rec = c.rec, cands = [], out = [], seen = [{ t: rec.type, x: rec.x }];
    if (isObj(ev.best)) cands.push(ev.best);
    if (isArr(ev.alternatives)) cands = cands.concat(ev.alternatives);
    for (var i = 0; i < cands.length && out.length < 2; i++) {
      var o = cands[i];
      if (!isObj(o) || !(o.x > 0)) continue;
      var dup = false;
      for (var j = 0; j < seen.length; j++) if (seen[j].t === o.type && seen[j].x === o.x) dup = true;
      if (dup) continue;
      seen.push({ t: o.type, x: o.x });
      var sh = shown(o, c.R, c.m, cfg);
      out.push('Cách khác: +' + sh.x + ' → ' + outcomeText(o, c.snap) + '; lời ' + signed(sh.net));
    }
    return out;
  }

  function watchersLine(st) {
    var w = st && isArr(st.watchers) ? st.watchers : [];
    if (!w.length) return null;
    var names = [];
    for (var i = 0; i < w.length && i < 5; i++) names.push(escapeHtml(w[i].name) + ' ' + w[i].kp + ' KP');
    return 'Người cọc ít đang canh: ' + names.join(', ') + (w.length > 5 ? ' và ' + (w.length - 5) + ' người khác' : '');
  }

  function threatSplitLine(card) {
    var t = isObj(card.threat) ? card.threat : null;
    if (!t || !isNum(t.passKp) || !isNum(t.lockKp) || t.passKp === t.lockKp) return null;
    return actorName(t) + ': vượt tạm +' + t.passKp + ' (bạn còn nạp lấy lại được) · vượt và khóa +' + t.lockKp;
  }

  function classLine(aw) {
    var l = isObj(aw) ? classLabel(aw.awClass) : null;
    return l ? 'Loại AW: ' + l : null;
  }

  // 5.4: dòng giải thích lời của tôi khi nạp xr; chỉ in khi đẳng thức đúng tuyệt đối với số đang hiển thị.
  function profitLine(c) {
    var xr = c.xr, ev = c.ev, V = c.snap.V, r = c.rec.rankAfter;
    if (!xr || !isArr(V) || !isNum(r) || !isNum(V[r]) || !isNum(ev.holdValue) || !isNum(xr.net)) return null;
    if (V[r] - xr.x - ev.holdValue !== xr.net) return null;
    var H = ev.holdValue;
    return 'Lời ' + signed(xr.net) + ': rương hạng ' + r + ' (≈' + V[r] + ') − nạp ' + xr.x +
      (H > 0 ? ' − rương còn lại nếu không nạp (' + (isNum(ev.floor0) ? 'hạng ' + ev.floor0 + ', ' : '') + '≈' + H + ')' : '');
  }

  // 5.4: mốc myWindow (không có holdValue tại mốc): H suy ra; chỉ in khi H >= 0.
  function windowProfitLine(c) {
    var w = c.w, V = c.snap.V;
    if (!w || !isArr(V) || !isNum(w.rankAfter) || !isNum(V[w.rankAfter]) || !isNum(w.x) || !isNum(w.net) || !isNum(w.atR)) return null;
    var H = V[w.rankAfter] - w.x - w.net;
    if (H < 0) return null;
    return 'Lời ' + signed(w.net) + ' lúc AW còn thiếu ' + w.atR + ': rương hạng ' + w.rankAfter + ' (≈' + V[w.rankAfter] + ') − nạp ' + w.x +
      (H > 0 ? ' − rương bạn còn giữ nếu không nạp (≈' + H + ')' : '');
  }

  // 5.5: dòng giải thích lời/lỗ của người vượt; chỉ in khi A >= 0.
  function threatExplain(card, c) {
    var t = card.threat, V = c.snap.V, J = t.targetRank;
    if (!isArr(V) || !isNum(J) || !isNum(V[J]) || !isNum(t.cost) || !isNum(t.gain)) return null;
    var A = V[J] - t.cost - t.gain;
    if (A < 0) return null;
    return actorName(t) + ': rương hạng ' + J + ' (≈' + V[J] + ') − nạp ' + t.cost +
      (A > 0 ? ' − rương ' + (t.name === OUTSIDER_NAME ? 'còn trống dễ lấy' : 'họ đang có') + ' (' + A + ')' : '') +
      ' = ' + (t.gain < 0 ? 'lỗ ' + (-t.gain) : 'lời ' + t.gain);
  }

  // Chi tiết chia mục (LGV-C16 5.1). o = {threat: kết quả threatTwo của dòng ⚔️ đã in, wExplain, mid: [dòng], breach, overtakers}
  function standardDetails(card, c, cfg, o) {
    o = o || {};
    var secs = [], xr = c.xr, ev = c.ev, st = c.strike, l, i;
    var tbl = rankSection(card, { breach: o.breach === true, overtakers: o.overtakers }, cfg);
    if (tbl) secs.push(tbl);
    if (o.mid && o.mid.length) secs.push({ h: null, lines: o.mid.slice() });
    var ch = chestsSection(c.snap, cfg);
    if (ch) secs.push(ch);
    // 3. Nạp +X thì sao
    var dl = [];
    if (xr) {
      dl.push('Nạp xong bạn có ' + xr.reach + ' KP. Nạp quá +' + xr.cap + ' thì lỗ.' +
        (xr.pad > 0 ? ' Số +' + xr.x + ' đã cộng ' + xr.pad + ' KP phòng hòa điểm.' : ''));
    } else if (c.trigShown && c.trigShown.pad > 0) {
      dl.push('Số +' + c.trigShown.x + ' đã cộng ' + c.trigShown.pad + ' KP phòng hòa điểm.');
    }
    if (xr && isObj(card.inventory)) {
      var combo = comboBooks(xr.x, card.inventory);
      if (combo) dl.push('Dùng: ' + comboText(combo, xr.x));
    }
    if (xr && c.rec.guaranteed === true && c.R - xr.x >= 0) {
      dl.push('Kiểm trong game: nạp xong AW còn thiếu ' + (c.R - xr.x) + '; bạn hơn người ngay dưới ít nhất ' + (c.R - xr.x) + ' KP là chắc.');
    }
    dl = dl.concat(altLines(card, c, cfg));
    l = nowLineFor(card, c, cfg);
    if (l) dl.push(l);
    if (st && isObj(st.now) && isObj(c.trig) && isNum(st.earlyCostKp) && st.earlyCostKp > 0 && st.now.rankAfter === c.trig.rankAfter) {
      dl.push('Đợi thì đỡ tốn ' + st.earlyCostKp + ' KP');
    }
    l = profitLine(c); if (l) dl.push(l);
    if (dl.length) secs.push({ h: xr ? '<b>🧮 Nạp +' + xr.x + ' thì sao</b>' : '<b>🧮 Nếu nạp</b>', lines: dl });
    // 4. Muốn giữ hạng
    var ls = ladderSection(ev, c.R, cfg);
    if (ls) secs.push(ls);
    // 5. Cách tính
    var cl = [];
    if (o.wExplain) { l = windowProfitLine(c); if (l) cl.push(l); }
    if (o.threat) {
      l = threatExplain(card, c); if (l) cl.push(l);
      if (o.threat.split) cl.push('Vượt tạm: họ lên trên bạn, bạn còn nạp lấy lại được. Vượt và khóa: bạn không lấy lại được nữa.');
    }
    if (cl.length) secs.push({ h: '<b>🧮 Cách tính</b>', lines: cl });
    // 6. phần không tiêu đề
    var tl = [];
    if (!(o.threat && o.threat.split)) { l = threatSplitLine(card); if (l) tl.push(l); }
    if (!tbl) { l = watchersLine(st); if (l) tl.push(l); }
    l = classLine(card.aw); if (l) tl.push(l);
    if (tl.length) secs.push({ h: null, lines: tl });
    return secs;
  }

  function nowLineFor(card, c, cfg) {
    var st = c.strike, now = st && isObj(st.now) ? st.now : null;
    if (!now || !(now.x > 0)) return null;
    if (now.type === c.rec.type && now.x === c.rec.x) return null;
    var noGain = c.rec.x === 0 && now.guaranteed !== true;
    var prefix = c.rec.x === 0 && card.reason === 'NO_PROFIT' ? 'Nếu vẫn muốn nạp ngay' : 'Nạp ngay bây giờ';
    var x = shown(now, c.R, c.m, cfg).x;
    return prefix + ': +' + x + ', ' + (noGain ? 'chỉ khiến người khác vượt bạn hết lời, không bảo đảm' : outcomeText(now, c.snap));
  }

  // Phần quyết định (dòng 7–8) cho thẻ có lời khuyên.
  function decisionLines(card, c) {
    var D = [], ev = c.ev;
    if (c.xr) {
      var oc = outcomeText(c.rec, c.snap);
      var l7 = '✅ Nạp +' + c.xr.x + ': ' + oc + (oc.indexOf(';') >= 0 ? '; lời ' : ', lời ') + signed(c.xr.net);
      if (card.type === 'OPPORTUNITY' && card.renotify === true && isNum(card.prevNet)) l7 += ' (lời tăng từ ' + signed(card.prevNet) + ')';
      D.push(l7);
    } else if (card.reason === 'NO_PROFIT' || ev.atRisk > 0) {
      D.push('➖ Nên: không nạp (không có cách nạp nào có lời)');
    } else {
      D.push('➖ Bây giờ: chưa cần nạp, vẫn giữ hạng ' + ev.r0);
    }
    if (ev.atRisk > 0) {
      D.push('❌ Không nạp: dự kiến tụt hạng ' + ev.floor0 + ' ' + chestText(ev.holdValue) + ', mất ' + ev.atRisk);
    } else if (c.xr) {
      D.push('➖ Không nạp: vẫn giữ hạng ' + ev.r0 + ' ' + chestText(chestOf(c.snap, ev.r0)) + ', không mất gì');
    }
    return D;
  }

  function posLines(snap, ev) {
    return ['👤 Bạn: hạng ' + ev.r0 + ' · ' + mOf(snap) + ' KP', giftLine('Rương hạng ' + ev.r0, rewardAt(snap, ev.r0))];
  }

  // ------------------------------------------------------------------ ghép thẻ và cắt

  function plainCut(line, max) {
    var t = line.replace(/<[^>]*>/g, '');
    if (t.length <= max) return t;
    t = t.slice(0, max - 1);
    if (/[\ud800-\udbff]$/.test(t)) t = t.slice(0, -1);     // RS3-04: không để nửa cặp surrogate
    var amp = t.lastIndexOf('&');
    if (amp >= 0 && t.indexOf(';', amp) < 0) t = t.slice(0, amp);
    return t + '…';
  }

  function balanced(t) {
    function n(re) { return (t.match(re) || []).length; }
    return n(/<b>/g) === n(/<\/b>/g) && n(/<i>/g) === n(/<\/i>/g) && n(/<blockquote(?: expandable)?>/g) === n(/<\/blockquote>/g) && n(/<code>/g) === n(/<\/code>/g) && n(/<pre>/g) === n(/<\/pre>/g);
  }

  function hardCut(t, max) {
    if (t.length <= max) return t;
    var lines = t.split('\n');
    while (lines.length > 1 && lines.join('\n').length > max) lines.pop();
    var r = lines.join('\n');
    if (r.length > max || !balanced(r)) r = plainCut(t.split('\n')[0], max);
    return r;
  }

  // details: mảng chuỗi (dòng) và/hoặc mục {h: tiêu đề|null, lines: [dòng]}. Chuỗi liền nhau gộp thành một mục không tiêu đề.
  function normDet(det) {
    var secs = [], cur = null;
    for (var i = 0; i < det.length; i++) {
      var el = det[i];
      if (isObj(el) && isArr(el.lines)) {
        cur = null;
        if (el.lines.length) secs.push({ h: el.h || null, lines: el.lines.slice() });
      } else if (typeof el === 'string') {
        if (!cur) { cur = { h: null, lines: [] }; secs.push(cur); }
        cur.lines.push(el);
      }
    }
    return secs;
  }

  function detBody(secs) {
    var parts = [];
    for (var i = 0; i < secs.length; i++) parts.push((secs[i].h ? [secs[i].h].concat(secs[i].lines) : secs[i].lines).join('\n'));
    return parts.join('\n\n');
  }

  // parts = {blocks: [[dòng]...], details: [dòng | mục], footer: ''}; thiếu chỗ thì bỏ dòng cuối của Chi tiết trước (bảng Thứ Hạng đứng đầu nên được giữ lâu nhất)
  function composeCard(p, max) {
    function build(secs) {
      var segs = [];
      for (var i = 0; i < p.blocks.length; i++) if (p.blocks[i] && p.blocks[i].length) segs.push(p.blocks[i].join('\n'));
      var t = segs.join('\n\n');
      if (secs.length) t += '\n<blockquote expandable>🔎 Chi tiết\n' + detBody(secs) + '</blockquote>';
      if (p.footer) t += (t ? '\n' : '') + p.footer;
      return t;
    }
    var secs = normDet(p.details || []), t = build(secs);
    while (t.length > max && secs.length) {
      var last = secs[secs.length - 1];
      last.lines.pop();
      if (!last.lines.length) secs.pop();
      t = build(secs);
    }
    return hardCut(t, max);
  }

  // ------------------------------------------------------------------ thẻ hành động (CRITICAL, EXPOSED, ARM, OPPORTUNITY, ACK_NOT_ENOUGH)

  function actionHeadline(card, c, cfg) {
    var aw = card.aw, xr = c.xr, t = card.type;
    if (t === 'CRITICAL') return head1('🚨', xr ? 'Nạp +' + xr.x + ' KP ngay' : 'Chưa có cách nạp nào có lời', aw);
    if (t === 'EXPOSED') return head1('⚠️', xr ? 'Nên nạp +' + xr.x + ' KP' : 'Chưa có cách nạp nào có lời', aw);
    if (t === 'OPPORTUNITY') return head1('💡', xr ? 'Cơ hội: nạp +' + xr.x + ' lên hạng ' + c.rec.rankAfter : 'Cơ hội', aw);
    if (t === 'ACK_NOT_ENOUGH') return head1('⛔', xr ? 'Chưa đủ: nạp thêm +' + xr.x + ' KP' : 'Chưa đủ', aw);
    // ARM
    if (card.reason === 'CREEP' || xr) return head1('🔔', xr ? 'Nên nạp +' + xr.x + ' KP' : 'Chưa cần nạp', aw);
    if (card.reason === 'NO_PROFIT') return head1('🔔', 'Có thể mất ' + c.ev.atRisk + ', nhưng không nên nạp', aw);
    if (c.trigShown) return head1('🔔', 'Đợi còn thiếu ' + c.enemyAtR + ' rồi nạp +' + c.trigShown.x, aw);
    return head1('🔔', 'Chưa cần nạp', aw);
  }

  function buildNoAdvice(card, cfg) {
    var aw = card.aw || {};
    var A = [head1('⏳', 'Chờ bảng điểm mới', aw), nameLine(aw)];
    var D = ['❔ Chưa có số nạp: đang chờ bảng điểm mới', '👉 Mở AW này trong game để có số mới nhất'];
    return { blocks: [A, progressBlock(card, cfg), [], D], details: [], footer: footerLine(card, [remindText(card)]) };
  }

  function buildAction(card, cfg) {
    if (isObj(card.stale) && card.fresh !== true && (card.type === 'ARM' || card.type === 'EXPOSED' || card.type === 'CRITICAL')) return buildStale(card, cfg);
    if (!hasAdvice(card)) return buildNoAdvice(card, cfg);
    var aw = card.aw || {}, c = contextOf(card, cfg), ev = c.ev, snap = c.snap;
    var A = [actionHeadline(card, c, cfg), nameLine(aw)];
    var en = actionEntry(card), ex = null;     // rc9/rc10: card.entry ở trạng thái strike/race/shielded/exposed (chỉ khi relay bật); vắng thì thẻ ra chữ y hệt rc8
    if (en) {
      var cur = isObj(snap) && isObj(snap.me) && isNum(snap.me.rank) ? snap.me.rank : (isNum(ev.r0) ? ev.r0 : null);
      ex = stakedEntry(card, en, c.R, cur);
      if (ex.head) A[0] = ex.head;
    }
    var C = posLines(snap, ev);
    if (card.type === 'ARM' && card.reason === 'CREEP' && isObj(card.creeper)) {
      var cr = card.creeper;
      C.push('📈 ' + escapeHtml(cr.name) + ' vừa nạp +' + cr.delta + ' (' + cr.kpPrev + ' → ' + cr.kpCurr + ' KP), chỉ kém bạn ' + (c.m - cr.kpCurr) + ' KP');
    }
    if (card.type === 'ACK_NOT_ENOUGH') {
      if (isNum(card.ackM) && isNum(card.ackedAt)) C.push('🧾 Bạn đã nạp thêm ' + (c.m - card.ackM) + ' KP từ ' + formatTime(card.ackedAt, cfg, false) + ', chưa đủ giữ chắc');
      else if (isNum(card.ackedAt)) C.push('🧾 Bạn đã bấm Đã nạp lúc ' + formatTime(card.ackedAt, cfg, false) + ', chưa đủ giữ chắc');
      else C.push('🧾 Bạn đã bấm Đã nạp, chưa đủ giữ chắc');
      if (isObj(card.threat) && card.threat.feasible === true && !(ex && ex.dropThreat)) C.push(threatLine(card, c.R, ev.atRisk));
    } else if (!(ex && ex.dropThreat)) {
      C.push(threatLine(card, c.R, ev.atRisk));
    }
    if (ex) { C = C.concat(ex.lines); }
    var mi = milestoneInfo(c, cfg);
    // có entry strike/race: BỎ khối hành động cũ của engine (✅/➖ dòng đầu của khối, ⏭, ✅ Lúc đó); giữ dòng hệ quả «Không nạp: …» (❌/➖), để một thẻ không có hai con số trái nhau
    var D = en ? (ex.keepDecision ? decisionLines(card, c).slice(1) : []) : decisionLines(card, c).concat(mi.lines);
    var foot = footerLine(card, [remindText(card)]);
    if (en) { var lk = toolsLink(card, cfg); if (lk) foot += (foot ? '\n' : '') + lk; }
    return { blocks: [A, progressBlock(card, cfg), C, D], details: standardDetails(card, c, cfg, { threat: threatTwo(card), wExplain: mi.wExplain }), footer: foot };
  }

  // ------------------------------------------------------------------ thẻ dạng bảng cũ (SPEC 11.1)

  function buildStale(card, cfg) {
    var st = card.stale, aw = card.aw || {}, c = st.carry, icon = ICONS[card.type];
    var X = null, sh = null;
    if (isObj(c) && c.done !== true && c.x > 0) {
      sh = shown({ type: 'LOCK', x: c.x, net: 0, guaranteed: true }, st.listR, 0, cfg);
      X = sh.x;
    }
    var head;
    if (isObj(c) && c.done === true) head = head1('✅', 'Đã nạp đủ, chờ bảng điểm xác nhận', aw);
    else if (X !== null) head = head1(icon, card.type === 'CRITICAL' ? 'Nạp +' + X + ' KP ngay' : (card.type === 'EXPOSED' ? 'Nên nạp +' + X + ' KP' : 'Nên nạp +' + X + ' KP'), aw);
    else head = head1(icon, 'Mở AW trong game để có số nạp', aw);
    var C = [
      '👤 Bạn: ' + st.listM + ' KP (hạng chưa cập nhật)',
      giftLine('Rương hiện tại', isObj(st.listReward) ? st.listReward : (st.listChestValue > 0 ? { value: st.listChestValue } : null)),
      '🕒 Bảng điểm cũ ' + st.ageSec + ' giây; từ đó AW thêm ' + st.d + ' KP (bạn ' + st.a + ' KP)'
    ];
    var D = [], details = [], l;
    if (isObj(c) && c.done === true) {
      D.push('✅ Bạn đã nạp đủ để chắc chắn không dưới hạng ' + c.rank + ' ' + chestText(c.value));
      D.push('👉 Mở AW này trong game để xác nhận ngay');
    } else if (X !== null) {
      D.push('✅ Nạp +' + X + ': dù ai vừa nạp, bạn vẫn chắc chắn ít nhất hạng ' + c.rank + ' ' + chestText(c.value));
      D.push('❌ Không nạp: chưa tính được, cần bảng điểm mới');
      D.push('👉 Mở AW này trong game để có số mới nhất');
      details.push('Số +' + X + ' tính từ bảng điểm cũ nên vẫn đủ; bảng mới có thể cho số thấp hơn.' + (sh.pad > 0 ? ' Đã cộng ' + sh.pad + ' KP phòng hòa điểm.' : ''));
      if (isObj(card.inventory)) {
        var combo = comboBooks(X, card.inventory);
        if (combo) details.push('Dùng: ' + comboText(combo, X));
      }
    } else {
      D.push('❔ Chưa có số chắc chắn: AW đã được nạp nhiều từ lần kiểm trước');
      D.push('👉 Mở AW này trong game để có số mới nhất');
    }
    l = classLine(aw); if (l) details.push(l);
    return { blocks: [[head, nameLine(aw)], progressBlock(card, cfg), C, D], details: details, footer: footerLine(card, [remindText(card)]) };
  }

  // ------------------------------------------------------------------ OPEN_SOON

  function buildOpenSoon(card, cfg) {
    var aw = card.aw || {};
    if (!hasAdvice(card) || !isObj(card.ev.myWindow)) return buildNoAdvice(card, cfg);
    var c = contextOf(card, cfg), ev = c.ev, w = c.w;
    var A = [head1('🚪', 'Sắp có cơ hội: còn thiếu ' + w.atR + ' thì nạp +' + w.x, aw), nameLine(aw)];
    var D = ['➖ Bây giờ: chưa cần nạp'];
    D.push('⏭ Khi AW còn thiếu ' + w.atR + ' (sau ' + w.kpUntilOpen + ' KP nữa): nạp +' + w.x + ' → lên hạng ' + w.rankAfter + ', lời ' + signed(w.net));
    var details = [], l;
    if (c.enemyAtR !== null && c.R > c.enemyAtR) {
      details.push('Từ lúc AW còn thiếu ' + c.enemyAtR + ', người khác cũng vượt bạn có lời; lúc đó ' +
        (c.trigShown ? 'bạn nên nạp +' + c.trigShown.x + '.' : 'bạn vẫn không cần nạp.'));
    }
    var tbl = rankSection(card, {}, cfg);
    if (tbl) details.push(tbl);
    var ch = chestsSection(c.snap, cfg);
    if (ch) details.push(ch);
    l = windowProfitLine(c);
    if (l) details.push({ h: '<b>🧮 Cách tính</b>', lines: [l] });
    var tl = [];
    if (!tbl) { l = watchersLine(c.strike); if (l) tl.push(l); }
    l = classLine(aw); if (l) tl.push(l);
    if (tl.length) details.push({ h: null, lines: tl });
    return { blocks: [A, progressBlock(card, cfg), posLines(c.snap, ev), D], details: details, footer: footerLine(card, []) };
  }

  // ------------------------------------------------------------------ BREACH

  function overtakerCore(o) {
    return escapeHtml(o.name) + ' (' + (o.isNew ? 'người mới' : 'đã cọc từ trước') + '): ' + o.kpPrev + ' → ' + o.kpCurr + ' KP, hơn bạn ' +
      o.leadOverMe + ' KP, đang hạng ' + o.rankCurr;
  }

  function buildBreach(card, cfg) {
    var aw = card.aw || {}, d = card.diff || {}, me = d.me || {};
    var adv = hasAdvice(card), ev = adv ? card.ev : null, c = adv ? contextOf(card, cfg) : null;
    var ovs = isArr(d.overtakers) ? d.overtakers : [];
    var k = me.rankPrev;
    var lk = adv && isNum(k) && k >= 1 && k <= ev.S && isObj(ev.locks) ? ev.locks[String(k)] : undefined;
    var head;
    if (adv && c.xr) head = head1('💥', 'Bị vượt: nạp +' + c.xr.x + shortOutcome(c.rec), aw);
    else if (adv && lk === null) head = head1('💥', 'Bị vượt xuống hạng ' + me.rankCurr + ', nên nhường', aw);
    else if (adv) head = head1('💥', 'Bị vượt xuống hạng ' + me.rankCurr + ', chưa cần nạp', aw);
    else head = head1('💥', 'Bị vượt xuống hạng ' + me.rankCurr + ', chờ số', aw);

    var kpPart = me.kpPrev === me.kpCurr ? 'vẫn ' + me.kpCurr + ' KP' : me.kpPrev + ' → ' + me.kpCurr + ' KP';
    var C = ['📉 Bạn: hạng ' + me.rankPrev + ' → ' + me.rankCurr + ' · rương ≈' + me.valuePrev + ' → ' + (me.valueCurr > 0 ? '≈' + me.valueCurr : 'hết rương') +
      ' (mất ' + me.lostValue + ') · ' + kpPart];
    C.push(giftLine('Rương hiện tại', adv ? rewardAt(card.snap, ev.r0) : (isObj(card.stale) && isObj(card.stale.listReward) ? card.stale.listReward : (me.valueCurr > 0 ? { value: me.valueCurr } : null))));
    var extra = [], lockLine = null, D = [], details = [];
    if (adv && lk === null) lockLine = '🔒 Hạng ' + k + ': ' + (ovs.length ? escapeHtml(ovs[0].name) : 'họ') + ' đã giữ chắc, đừng nạp đuổi';
    else if (adv && isNum(lk) && lk > 0) {
      var Lh = shown({ type: 'LOCK', x: lk, net: 0, guaranteed: true }, c.R, 0, cfg).x, rk = rankingOf(card), holder = null;
      if (rk) for (var hi = 0; hi < rk.rows.length; hi++) if (isObj(rk.rows[hi]) && rk.rows[hi].rank === k) holder = rk.rows[hi];
      var Ph = holder && isNum(holder.kp) ? holder.kp - c.m + 1 : null;
      lockLine = isNum(Ph) && Ph > 0 && Ph < Lh ? '🔁 Lấy lại hạng ' + k + ': tạm +' + Ph + ' · khóa +' + Lh : '🔁 Lấy lại hạng ' + k + ' và khóa: +' + Lh + ' KP';
    }
    var spill = [], mi = null;
    if (adv) {
      mi = milestoneInfo(c, cfg);
      var dec = decisionLines(card, c), mil = mi.lines.slice();
      // trần 11 dòng nhìn thấy: dòng mốc (tùy chọn) dư chuyển vào Chi tiết, giữ dòng bắt buộc
      while (mil.length && 2 + progressBlock(card, cfg).length + C.length + (lockLine ? 1 : 0) + 1 + dec.length + mil.length > 11) spill.unshift(mil.pop());
      D = dec.concat(mil);
    } else D.push('❔ Chưa có số nạp: đang chờ bảng điểm khớp');
    // tối đa 3 kẻ vượt và tổng không quá 10 dòng nhìn thấy: dư chuyển vào Chi tiết
    var room = Math.max(1, Math.min(3, 11 - 2 - progressBlock(card, cfg).length - C.length - (lockLine ? 1 : 0) - D.length));
    if (!ovs.length) C.push('⚔️ Không xác định được người vượt; xem Chi tiết');
    for (var i = 0; i < ovs.length; i++) {
      if (i < room) C.push('⚔️ ' + overtakerCore(ovs[i]));
      else extra.push(overtakerCore(ovs[i]));
    }
    if (lockLine) C.push(lockLine);
    if (isNum(d.dtMs)) {
      details.push('Trong ' + Math.round(d.dtMs / 1000) + ' giây (' + formatTime(card.tsPrev, cfg, true) + ' → ' + formatTime(card.tsCurr, cfg, true) + '): AW thêm ' + d.dT +
        ' KP; chủ nhà +' + d.ownerDelta + ', người khác +' + d.othersDelta + ', bạn +' + d.myDelta + '.');
    }
    details = details.concat(extra, spill);
    if (adv) details = standardDetails(card, c, cfg, { mid: details, breach: true, overtakers: ovs, wExplain: mi.wExplain });
    return {
      blocks: [[head, nameLine(aw)], progressBlock(card, cfg), C, D], details: details,
      footer: footerLine(card, [card.followsEarly ? 'đã bổ sung từ bảng điểm' : ''])
    };
  }

  function buildBreachEarly(card, cfg) {
    var aw = card.aw || {}, ld = card.listDiff || {};
    var cur = ld.lostChest ? 'hết rương' : '≈' + ld.valueCurr;
    var V = isArr(card.lastSnapV) ? card.lastSnapV : null;
    function ranksFor(val) {
      var r = [];
      if (!V || !(val > 0)) return r;
      for (var k = 1; k < V.length; k++) if (V[k] === val) r.push(k);
      return r;
    }
    var rp = ranksFor(ld.valuePrev), rc = ranksFor(ld.valueCurr);
    var rank = rp.length === 1 && rc.length === 1 && !ld.lostChest ? 'hạng ' + rp[0] + ' → ' + rc[0] + ' · ' : '';
    var C = ['📉 Bạn: ' + rank + 'rương ≈' + ld.valuePrev + ' → ' + cur + ' · bạn nạp thêm ' + ld.dm + ' KP', giftLine('Rương hiện tại', isObj(card.listReward) ? card.listReward : (ld.lostChest ? null : { value: ld.valueCurr })), '❓ Chưa biết ai vượt; đang chờ bảng điểm'];
    var D = ['👉 Mở AW này trong game để biết ngay'];
    return {
      blocks: [[head1('💥', 'Vừa bị vượt: rương ≈' + ld.valuePrev + ' → ' + cur, aw), nameLine(aw)], progressBlock(card, cfg), C, D], details: [],
      footer: footerLine(card, [formatTime(card.tsPrev, cfg, true) + ' → ' + formatTime(card.tsCurr, cfg, true) + ', AW thêm ' + ld.dT + ' KP'], false)
    };
  }

  // ------------------------------------------------------------------ WAIT_BOARD

  function buildWait(card, cfg) {
    var aw = card.aw || {}, l = card.list || {};
    var never = card.snapT === null || card.snapT === undefined;
    var C = ['👤 Bạn: ' + l.m + ' KP (' + (never ? 'chưa có bảng điểm của AW này' : 'bảng điểm chưa khớp danh sách') + ')'];
    if (isObj(l.reward)) C.push(giftLine('Rương hiện tại', l.reward));
    var D = ['❔ Chưa có số nạp: cần bảng điểm', '👉 Mở AW này trong game để có số'];
    return {
      blocks: [[head1('⏳', 'Sắp đầy, mở AW để tính số', aw), nameLine(aw)], progressBlock(card, cfg), C, D], details: [],
      footer: footerLine(card, [never ? 'chưa có bảng điểm' : 'bảng điểm chưa khớp'], !never)
    };
  }

  // ------------------------------------------------------------------ SECURED, CLEARED, SUPERSEDED, COMPLETED

  // Người có KP cao nhất trong các hạng dưới tôi; chỉ in khi họ cần nhiều hơn phần AW còn thiếu (LGV-C16 6.2).
  function nearestLine(card, R) {
    var rk = rankingOf(card), ev = card.ev;
    if (!rk || !isNum(R) || !isObj(ev) || !isNum(ev.r0)) return null;
    var best = null, i, row;
    for (i = 0; i < rk.rows.length; i++) {
      row = rk.rows[i];
      if (!isObj(row) || row.me === true || !isNum(row.rank) || !isNum(row.kp) || row.rank <= ev.r0) continue;
      if (!best || row.kp > best.kp || (row.kp === best.kp && row.rank < best.rank)) best = row;
    }
    if (!best) return null;
    var need = mOf(card.snap) - best.kp + 1;
    if (!(need > R)) return null;
    return '👥 Bám gần nhất: ' + escapeHtml(typeof best.name === 'string' && best.name ? best.name : '?') + ' ' + best.kp + ' KP, cần +' + need + ' mà AW chỉ còn thiếu ' + R;
  }

  function buildSecured(card, cfg) {
    var aw = card.aw || {}, snap = card.snap || {}, ev = card.ev || {};
    var C = posLines(snap, ev).concat([
      '🛡 Không ai vượt được bạn nữa. Không cần làm gì.' + (card.afterAck ? ' (sau khi bạn bấm Đã nạp)' : '')]);
    var nl = nearestLine(card, progressOf(card).R);
    if (nl) C.push(nl);
    var tbl = rankSection(card, {}, cfg);
    return { blocks: [[head1('✅', 'Đã giữ chắc hạng ' + ev.r0, aw), nameLine(aw)], progressBlock(card, cfg), C], details: tbl ? [tbl] : [], footer: footerLine(card, []) };
  }

  function buildCleared(card) {
    var aw = card.aw || {}, pos = card.pos || {};
    var title = card.reason === 'CONCEDED' ? 'Đã bỏ rương này' : 'Hết rủi ro, không cần làm gì';
    var line = '👤 Bạn: ' + (isNum(pos.rank) ? 'hạng ' + pos.rank + ' · ' : '') + pos.kp + ' KP · ' +
      (pos.chestValue > 0 ? 'rương ≈' + pos.chestValue + ' KP' : 'không có rương') + ' · còn thiếu ' + pos.R;
    return {
      blocks: [[head1('☑️', title, aw), nameLine(aw), line]], details: [],
      footer: footerLine(card, [card.reason === 'CONCEDED' ? 'sẽ không báo nữa cho tới khi AW lên cấp' : '']), oneBlock: true
    };
  }

  function buildSuperseded(card, cfg) {
    var aw = card.aw;
    return {
      blocks: [['<i>➖ Tin cũ · ' + ownerOf(aw) + ' — ' + awNameOf(aw) + ': đã có tin mới hơn lúc ' + formatTime(card.atTs, cfg, false) + '</i>']],
      details: [], footer: ''
    };
  }

  function overtakerDetail(o) {
    return escapeHtml(o.name) + ': ' + o.kpPrev + ' → ' + o.kpCurr + ' KP (+' + o.delta + '), ' + (o.isNew ? 'người mới' : 'đã cọc từ trước') +
      ', hơn bạn ' + o.leadOverMe + ' KP, hạng ' + o.rankCurr;
  }

  function buildCompleted(card, cfg) {
    var aw = card.aw || {}, f = card.final || {};
    var profit = f.chestValue - card.deposited;
    var how = card.how === 'VANISHED' ? ' (biến mất khỏi danh sách)' : '';
    var title = 'AW đã đầy' + how + ': ' + (isNum(f.rank) ? 'bạn hạng ' + f.rank + ', ' : '') + 'lời ' + signed(profit);
    var C = ['💰 Bạn đã nạp ' + card.deposited + ' KP · ' + (f.chestValue > 0 ? 'nhận rương ≈' + f.chestValue : 'không nhận được rương') + ' · lời ' + signed(profit)];
    C.push(giftLine('Nhận', isObj(f.reward) ? f.reward : (f.chestValue > 0 ? { value: f.chestValue } : null), 'Không nhận được rương'));
    var pr = card.prior, lost = isObj(pr) && f.chestValue < pr.chestValue;
    var details = [];
    if (isObj(card.ranking) && isArr(card.ranking.rows)) {
      var rs = rankSectionFrom(rankTitle(card), rankTableParts(card.ranking, card.rankingS, card.rankingV, null, meOpts({}, cfg)));
      if (rs) details.push(rs);
    }
    if (isNum(f.rank) && !f.rankExact) details.push('Hạng ' + f.rank + ' là ước tính theo lần kiểm gần nhất.');
    if (lost) {
      var lb = card.lastBreach, ov = isObj(lb) && isObj(lb.diff) && isArr(lb.diff.overtakers) ? lb.diff.overtakers : [];
      C.push('📉 Mất rương: ≈' + pr.chestValue + ' → ' + (f.chestValue > 0 ? '≈' + f.chestValue : 'hết rương') + ' (' + MINUS + (pr.chestValue - f.chestValue) + ')' +
        (ov.length ? '; ' + escapeHtml(ov[0].name) + ' vượt lúc ' + formatTime(lb.tsCurr, cfg, false) : ''));
      for (var i = 0; i < ov.length; i++) details.push(overtakerDetail(ov[i]));
    }
    var sl = isArr(card.sentLog) ? card.sentLog : [];
    if (sl.length) {
      var items = [];
      for (var j = 0; j < sl.length && j < 8; j++) items.push(formatTime(sl[j].ts, cfg, false) + ' ' + escapeHtml(SENT_NAMES[sl[j].layer] || sl[j].layer));
      details.push('Tin đã gửi cho AW này trong 60 phút trước: ' + items.join(' · ') + (sl.length > 8 ? ' · và ' + (sl.length - 8) + ' tin khác' : ''));
    }
    return { blocks: [[head1('🏁', title, aw), nameLine(aw)], [], C], details: details, footer: footerLine(card, ['AW đã đầy'], false) };
  }

  // ------------------------------------------------------------------ HEALTH

  function buildHealth(card, cfg) {
    if (card.state === 'RESUMED') {
      return {
        blocks: [['<b>🩺 Theo dõi chạy lại lúc ' + formatTime(card.resumedTs, cfg, false) + '</b>', '<i>Đã gián đoạn từ ' + formatTime(card.lastListTs, cfg, false) + '</i>']],
        details: [], footer: '', oneBlock: true, raw: true
      };
    }
    var lines = ['<b>🩺 Theo dõi bị gián đoạn từ ' + formatTime(card.lastListTs, cfg, false) + '</b>',
      'Macro không gửi dữ liệu mới đã ' + card.staleSec + ' giây. Số trên các tin có thể đã cũ.', '👉 Kiểm tra macro và trò chơi'];
    var foot = [];
    if (isObj(card.snapStale)) foot.push('Cảnh báo thêm: ' + pair(card.snapStale.count, card.snapStale.total) + ' AW có bảng điểm cũ');
    if (card.remindN > 0) foot.push('nhắc lần ' + card.remindN);
    if (foot.length) lines.push('<i>' + foot.join(' · ') + '</i>');
    return { blocks: [lines], details: [], footer: '', oneBlock: true, raw: true };
  }

  // ------------------------------------------------------------------ dòng danh sách (BOARD, DIGEST) và các thẻ danh sách

  function ownerLabel(name, short, dup) {
    return escapeHtml(name) + (dup === true && short ? ' (' + escapeHtml(short) + ')' : '');
  }

  function rowActionText(a, R, enemyAtR, cfg) {
    if (!isObj(a)) return '';
    switch (a.kind) {
      case 'DEPOSIT':
        return isObj(a.rec) && a.rec.x > 0 ? 'nạp +' + shown(a.rec, R, 0, cfg).x : 'không nên nạp';
      case 'HOLD': return isNum(a.atRisk) && a.atRisk > 0 ? 'không nên nạp' : 'chưa cần nạp';
      case 'STALE_DEPOSIT':
        return isObj(a.carry) && a.carry.x > 0 ? 'nạp +' + shown({ type: 'LOCK', x: a.carry.x, net: 0, guaranteed: true }, R, 0, cfg).x + ' (bảng cũ)' : 'chờ bảng điểm';
      case 'DONE': return 'đã nạp đủ';
      case 'SECURED': return 'đã giữ chắc';
      case 'DANGER': return 'nguy hiểm' + (isNum(a.enemyAtR) ? ' từ ' + a.enemyAtR : (isNum(enemyAtR) ? ' từ ' + enemyAtR : ''));
      default: return '';
    }
  }

  function rowLine(r, cfg) {
    var p = [tagOf(r.idx, r.w) + (isNum(r.R) ? ' còn ' + r.R : ' chưa rõ còn thiếu')];     // RS3-02: R null không in «còn null»
    if (isNum(r.T) && isNum(r.Q)) p.push(pair(r.T, r.Q));
    if (isNum(r.rank)) p.push('h' + r.rank);
    var act = isObj(r.action) ? rowActionText(r.action, r.R, r.enemyAtR, cfg) : '';
    if (act) p.push(act);
    p.push(ownerLabel(r.ownerName, r.awShort, r.dupOwner));
    return p.join(' · ');
  }

  var GROUPS = [
    { k: '5', title: '🚨 Nạp ngay' }, { k: '3', title: '⚠️ Nên nạp' }, { k: '2', title: '🔔 Cần để ý' },
    { k: 'W', title: '⏳ Chờ bảng điểm', note: ' — mở AW trong game để có số' }, { k: 'M', title: '⏭ Sắp tới mốc nguy hiểm' },
    { k: '1', title: '👀 Theo dõi, còn lại', note: ' — chưa cần làm gì' }, { k: '0', title: '😌 Yên' }
  ];
  var TRIM_ORDER = ['1', '0', 'M', 'W', '2', '3', '5'];
  var BOARD_LEGEND = '<i>Mỗi dòng: số # của AW · còn thiếu · đã nạp/tổng KP · h = hạng của bạn · việc · chủ nhà</i>';     // TM-04: «#chữ» bị coi là hashtag

  function buildBoard(card, cfg, max) {
    var rows = isArr(card.rows) ? card.rows : [];
    var near = card.near === true, by = {}, lines = {}, kept = {}, g, i;
    for (i = 0; i < GROUPS.length; i++) { by[GROUPS[i].k] = []; }
    for (i = 0; i < rows.length; i++) { var gk = String(rows[i].group); if (by[gk]) by[gk].push(rows[i]); }
    for (i = 0; i < GROUPS.length; i++) {
      g = GROUPS[i].k; lines[g] = by[g].map(function (r) { return rowLine(r, cfg); }); kept[g] = lines[g].length;
    }
    function cnt(k) { return isObj(card.counts) && isNum(card.counts[k]) ? card.counts[k] : by[k].length; }
    var hunt = isObj(card.hunt) && isArr(card.hunt.items) && card.hunt.items.length ? card.hunt : null;     // rc9: mục «Có thể săn» (chỉ khi policy cấp card.hunt)
    var huntRows = hunt ? hunt.items.filter(isObj).map(huntRow) : [], keptH = huntRows.length;
    var title, sub;
    if (near) {
      var nearKp = isNum(card.nearKp) ? card.nearKp : cfgNum(cfg, 'nearKp', cfgNum(cfg, 'nearR', 200));
      title = '<b>📍 ' + rows.length + ' AW còn thiếu ≤ ' + nearKp + ' KP: ' + by['5'].length + ' cần nạp ngay</b>';
      sub = '<i>Cập nhật ' + formatTime(card.lastListTs, cfg, true) + '</i>';
    } else {
      var total = isNum(card.total) ? card.total : rows.length;
      title = '<b>📋 ' + total + ' AW: ' + cnt('5') + ' cần nạp ngay' + (cnt('W') > 0 ? ', ' + cnt('W') + ' chờ bảng điểm' : '') + '</b>';
      var pres = isObj(card.presence) ? card.presence : {};
      var sp = ['Cập nhật ' + formatTime(card.lastListTs, cfg, true), pres.mode === 'AWAY' ? 'vắng tới ' + formatTime(pres.awayUntilTs, cfg, false) : 'có mặt'];
      if (isNum(card.mutedUntil)) sp.push('tắt tiếng tới ' + formatTime(card.mutedUntil, cfg, false));
      if (isNum(card.atRiskTotal)) sp.push('có thể mất nếu không nạp: ' + card.atRiskTotal + ' KP');
      if (isObj(card.staleSnapWarn)) sp.push(pair(card.staleSnapWarn.count, card.staleSnapWarn.total) + ' AW có bảng điểm cũ');
      sub = '<i>' + sp.join(' · ') + '</i>';
    }
    function groupLines(k) {
      var def = GROUPS.filter(function (x) { return x.k === k; })[0];
      if (!by[k].length) return [];
      var out = ['<b>' + def.title + ' (' + by[k].length + ')</b>' + (def.note && !(near && k === 'W') ? def.note : '')];
      return out.concat(lines[k].slice(0, kept[k]));
    }
    function compose() {
      var secs = [], top = [], k, hidden = 0;
      for (var a = 0; a < ['5', '3', '2'].length; a++) top = top.concat(groupLines(['5', '3', '2'][a]));
      if (top.length) secs.push(top.join('\n'));
      ['W', 'M'].forEach(function (kk) { var l = groupLines(kk); if (l.length) secs.push(l.join('\n')); });
      if (hunt && huntRows.length) secs.push(huntSection(hunt, huntRows, keptH).join('\n'));
      for (k in by) if (Object.prototype.hasOwnProperty.call(by, k)) hidden += by[k].length - kept[k];
      var tailNote = hidden > 0 ? '…còn ' + hidden + ' AW' : null;
      var rest = ['1', '0'].map(groupLines).reduce(function (x, y) { return x.concat(y); }, []);
      var text;
      if (near) {
        ['1', '0'].forEach(function (kk) { var l = groupLines(kk); if (l.length) secs.push(l.join('\n')); });
        if (tailNote) { if (secs.length) secs[secs.length - 1] += '\n' + tailNote; else secs.push(tailNote); }
        text = title + '\n' + sub + (secs.length ? '\n\n' + secs.join('\n\n') : '') + '\n\n' + BOARD_LEGEND;
      } else if (rest.length) {
        if (tailNote) rest.push(tailNote);
        text = title + '\n' + sub + (secs.length ? '\n\n' + secs.join('\n\n') : '') + '\n\n<blockquote expandable>' + rest.join('\n') + '</blockquote>\n' + BOARD_LEGEND;
      } else {
        if (tailNote) { if (secs.length) secs[secs.length - 1] += '\n' + tailNote; else secs.push(tailNote); }
        text = title + '\n' + sub + (secs.length ? '\n\n' + secs.join('\n\n') : '') + '\n\n' + BOARD_LEGEND;
      }
      return text;
    }
    var text = compose();
    while (text.length > max) {
      var found = false;
      if (keptH > 0) { keptH--; found = true; }     // rc9: dòng săn bị bỏ trước (mục mới, ưu tiên thấp)
      else for (i = 0; i < TRIM_ORDER.length; i++) { if (kept[TRIM_ORDER[i]] > 0) { kept[TRIM_ORDER[i]]--; found = true; break; } }
      if (!found) break;
      text = compose();
    }
    return hardCut(text, max);
  }

  // ------------------------------------------------------------------ DIGEST

  function digestIcon(it) {
    if (it.type === 'WAIT_BOARD') return '⏳';
    if (it.layer === 'L5') return '🚨';
    if (it.layer === 'L3' || it.type === 'EXPOSED') return '⚠️';
    return '🔔';
  }

  function digestAction(it, cfg) {
    if (Object.prototype.hasOwnProperty.call(it, 'action')) {
      return isObj(it.action) ? (rowActionText(it.action, it.R, it.enemyAtR, cfg) || 'chờ bảng điểm') : 'chờ bảng điểm';
    }
    if (it.type === 'WAIT_BOARD') return 'chờ bảng điểm';
    if (it.stale === true) {
      var c = it.carry;
      if (isObj(c) && c.done === true) return 'đã nạp đủ';
      if (isObj(c) && c.x > 0) return 'nạp +' + shown({ type: 'LOCK', x: c.x, net: 0, guaranteed: true }, it.R, 0, cfg).x + ' (bảng cũ)';
      return 'chờ bảng điểm';
    }
    if (isObj(it.rec) && it.rec.x > 0) return 'nạp +' + shown(it.rec, it.R, 0, cfg).x;
    if (isObj(it.rec)) return it.atRisk > 0 ? 'không nên nạp' : 'chưa cần nạp';
    return 'chờ bảng điểm';
  }

  function buildDigest(card, cfg, max) {
    var items = isArr(card.items) ? card.items : [];
    var owners = Object.create(null), i;     // RS3-08: tên chủ trùng thuộc tính Object.prototype
    for (i = 0; i < items.length; i++) owners[items[i].ownerName] = (owners[items[i].ownerName] || 0) + 1;
    var k = 0, rows = [];
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      if (Object.prototype.hasOwnProperty.call(it, 'action')) { if (isObj(it.action) && it.action.kind === 'DEPOSIT') k++; }
      else if (isObj(it.rec) && it.rec.x > 0 && it.stale !== true) k++;
      var p = [tagOf(it.idx, it.w) + (isNum(it.R) ? ' còn ' + it.R : ' chưa rõ còn thiếu')];
      if (isNum(it.T) && isNum(it.Q)) p.push(pair(it.T, it.Q));
      if (isNum(it.rank)) p.push('h' + it.rank);
      p.push(digestAction(it, cfg));
      p.push(ownerLabel(it.ownerName, it.awShort, owners[it.ownerName] > 1));
      rows.push(digestIcon(it) + ' ' + p.join(' · '));
    }
    var title = '<b>📦 ' + items.length + ' AW cần để ý' + (k > 0 ? ': ' + k + ' nên nạp' : '') + '</b>';
    var legend = '<i>Gõ /status để xem cả bảng. Mỗi dòng: số # của AW · còn thiếu · đã nạp/tổng KP · h = hạng của bạn · việc · chủ nhà</i>';
    function build(n) {
      var body = rows.slice(0, n);
      if (n < rows.length) body.push('…còn ' + (rows.length - n) + ' AW');
      return title + (body.length ? '\n\n' + body.join('\n') : '') + '\n\n' + legend;
    }
    var n = rows.length, t = build(n);
    while (t.length > max && n > 0) { n--; t = build(n); }
    return hardCut(t, max);
  }

  // ------------------------------------------------------------------ SLEEP_PLAN

  function buildSleep(card, cfg, max) {
    var items = isArr(card.items) ? card.items : [];
    var need = 0, prot = 0, rows = [], dets = [], i;
    for (i = 0; i < items.length; i++) {
      var it = items[i], who = escapeHtml(it.ownerName), tag = tagOf(it.idx, it.w);
      if (it.fresh === false || !isObj(it.rec)) {
        rows.push(tag + ' chờ bảng điểm · ' + who);
        dets.push(tag + ' ' + who + ': chưa có bảng điểm, chưa tính được');
        continue;
      }
      var l = isObj(it.ladder) ? it.ladder : {}, rr = isNum(it.R) ? it.R : null;
      if (it.rec.x > 0) {
        var sh = shown(it.rec, rr, 0, cfg);
        need += sh.x; prot += sh.cap;
        rows.push(tag + ' nạp +' + sh.x + ' → ' + outcomeText(it.rec, null) + ' · ' + who);
        var d = [];
        function f(v) { return v === 0 ? 'không cần' : '+' + v; }
        if (isNum(l.xB)) d.push((isNum(it.rank) ? 'giữ hạng ' + it.rank + ' khi bạn vắng ' : 'khi bạn vắng ') + f(l.xB));
        if (isNum(l.xA)) d.push('chắc tuyệt đối ' + f(l.xA));
        d.push('giữ được ≈' + sh.cap);
        dets.push(tag + ' ' + who + ': ' + d.join(' · '));
      } else {
        rows.push(tag + ' chưa cần nạp · ' + who);
        dets.push(tag + ' ' + who + ': không có cách nạp nào có lời');
      }
    }
    var head = ['<b>😴 Vắng tới ' + formatTime(card.awayUntilTs, cfg, false) + ' (' + card.hours + ' giờ): ' + (need > 0 ? 'nạp tổng +' + need + ' KP' : 'chưa cần nạp') + '</b>'];
    if (need > 0) head.push('🛡 Nạp đủ thì giữ được tổng ≈' + prot + ' KP rương');
    if (!items.length) head.push('Không có AW nào cần để ý');
    var foot = '<i>Gõ /awake khi bạn quay lại</i>';
    function build(n) {
      var r = rows.slice(0, n), d = dets.slice(0, n);
      if (n < rows.length) r.push('…còn ' + (rows.length - n) + ' AW');
      var t = head.join('\n');
      if (r.length) t += '\n\n' + r.join('\n');
      if (d.length) t += '\n<blockquote expandable>🔎 Chi tiết\n' + d.join('\n') + '</blockquote>';
      return t + '\n' + foot;
    }
    var n = rows.length, t = build(n);
    while (t.length > max && n > 0) { n--; t = build(n); }
    return hardCut(t, max);
  }

  // ------------------------------------------------------------------ RUNES, KEYBOARD (rc4, HOPDONG C11 mục 4)

  function buildRunes(card, cfg, max) {
    var r = isObj(card.runes) ? card.runes : null;
    if (!r) return '<b>💎 Chưa có dữ liệu rune. Tải lại trang game để script đọc.</b>';
    var items = isArr(r.items) ? r.items : [], zero = isArr(r.zero) ? r.zero : [], i;
    var head = '<b>💎 Rune đang có: ' + r.total + ' mảnh · ' + items.length + ' kỳ quan</b>\n<i>Cập nhật ' + formatTime(r.ts, cfg, true) + '</i>';
    var lines = [];
    for (i = 0; i < items.length; i++) lines.push(escapeHtml(items[i].name) + ' ×' + items[i].n);
    var tail = [];
    if (zero.length) {
      var zn = [];
      for (i = 0; i < zero.length; i++) zn.push(escapeHtml(zero[i].name));
      tail.push('<blockquote expandable>Chưa có mảnh nào (' + zero.length + '): ' + zn.join(' · ') + '</blockquote>');
    }
    if (isNum(r.broken)) tail.push('🧩 Mảnh vỡ ×' + (isNum(r.brokenCap) ? pair(r.broken, r.brokenCap) : r.broken));     // C16: dùng pair() như mọi cặp a/b khác (số lớn không bị coi là số điện thoại)
    function build(n) {
      var body = lines.slice(0, n);
      if (n < lines.length) body.push('…còn ' + (lines.length - n) + ' kỳ quan');
      var segs = [head];
      if (body.length) segs.push(body.join('\n'));
      return segs.concat(tail).join('\n\n');
    }
    var n = lines.length, t = build(n);
    while (t.length > max && n > 0) { n--; t = build(n); }
    return hardCut(t, max);
  }

  function buildKeyboardCard(card) {
    var lines = ['<b>⌨️ Bàn phím lệnh đã cập nhật. Gõ / để xem danh sách lệnh.</b>'];
    if (card.help === true) {
      var cmds = isArr(card.commands) ? card.commands : [], out = [];
      for (var i = 0; i < cmds.length; i++) out.push('/' + escapeHtml(cmds[i].command) + ': ' + escapeHtml(cmds[i].description));
      if (out.length) lines.push('', out.join('\n'));
    }
    return lines.join('\n');
  }

  function replyKeyboard(card) {
    var rows = isArr(card.rows) ? card.rows : [];
    return {
      keyboard: rows.map(function (r) {
        return (isArr(r) ? r : []).filter(function (t) { return t !== null && t !== undefined && String(t) !== ''; }).map(function (t) { return { text: String(t) }; });
      }).filter(function (r) { return r.length > 0; }),     // TM-07: bỏ nhãn rỗng và hàng rỗng
      resize_keyboard: true, is_persistent: true
    };
  }

  // ------------------------------------------------------------------ bàn phím

  // C18: nhãn nút ghi lại trạng thái đã bấm. bs = {ack: ts, mute: ts hết hạn, re: ts, drop: true}; now để biết tắt chuông còn hiệu lực không.
  function buttonText(code, bs, now, cfg) {
    if (isObj(bs)) {
      if (code === 'ack' && isNum(bs.ack)) return '✅ Đã nạp ' + formatTime(bs.ack, cfg, false);
      if (code === 'mute' && isNum(bs.mute) && (!isNum(now) || bs.mute > now)) return '🔕 Tắt tới ' + formatTime(bs.mute, cfg, false);
      if (code === 're' && isNum(bs.re)) return '🔄 Tính lại ' + formatTime(bs.re, cfg, false);
      if (code === 'drop' && bs.drop === true) return '🚫 Đã bỏ rương';
    }
    return BUTTONS[code];
  }

  // C18: bàn phím mới cho ĐÚNG tin vừa bấm (giữ nguyên các nút khác). mark = {code, at, until} do policy.handleButton trả về.
  // Trả null khi không có gì để đổi (bàn phím lạ, không thấy nút, nhãn đã đúng).
  function pressedMarkup(markup, mark, cfg) {
    if (!isObj(markup) || !isArr(markup.inline_keyboard) || !isObj(mark) || !Object.prototype.hasOwnProperty.call(BUTTONS, mark.code)) return null;
    if (mark.code === 'watch' || mark.code === 'unwatch') return pressedWatch(markup, mark);     // rc9: nút bật/tắt theo dõi đổi sang nút ngược lại
    var bs = {};
    if (mark.code === 'ack') bs.ack = mark.at;
    else if (mark.code === 'mute') bs.mute = mark.until;
    else if (mark.code === 're') bs.re = mark.at;
    else bs.drop = true;
    var label = buttonText(mark.code, bs, null, cfg);
    if (typeof label !== 'string' || label === BUTTONS[mark.code]) return null;
    // mark.state = {ack, mute} hiện hành của AW: các nút khác cũng được ghi lại trạng thái đang có (một lần sửa tin trước đó có thể đã làm mất nhãn)
    var stt = isObj(mark.state) ? mark.state : {};
    var rows = [], changed = false, found = false;
    for (var i = 0; i < markup.inline_keyboard.length; i++) {
      var row = markup.inline_keyboard[i], out = [];
      if (!isArr(row)) return null;
      for (var j = 0; j < row.length; j++) {
        var b = row[j];
        if (!isObj(b) || typeof b.text !== 'string' || typeof b.callback_data !== 'string') return null;
        var text = b.text, m = /^a:(ack|re|mute|drop|watch|unwatch):/.exec(b.callback_data), want = null;
        if (m && m[1] === mark.code) { want = label; found = true; }
        // KL-C8 V2: khi biết trạng thái hiện hành thì nhãn Đã nạp / Tắt / Bỏ rương của các nút KHÁC luôn theo trạng thái đó:
        // còn hiệu lực thì ghi, hết rồi thì trả về nhãn gốc (không chép lại nhãn đã hết hạn). Nhãn «Tính lại HH:MM» là mốc thời gian nên giữ nguyên.
        else if (m && isObj(mark.state) && m[1] === 'ack') want = buttonText('ack', { ack: stt.ack }, null, cfg);
        else if (m && isObj(mark.state) && m[1] === 'mute') want = buttonText('mute', { mute: isNum(stt.mute) && (!isNum(mark.at) || stt.mute > mark.at) ? stt.mute : null }, null, cfg);
        else if (m && isObj(mark.state) && m[1] === 'drop') want = buttonText('drop', { drop: stt.drop === true }, null, cfg);
        if (want !== null && text !== want) { text = want; changed = true; }
        out.push({ text: text, callback_data: b.callback_data });
      }
      rows.push(out);
    }
    return changed && found ? { inline_keyboard: rows } : null;
  }

  function buildKeyboard(card, cfg) {
    if (card.type === 'WISH') return wishKeyboard(card);        // rc12: nút ➕ của thẻ đề xuất
    var btns = isArr(card.buttons) ? card.buttons : [];
    if (!btns.length || !isObj(card.aw) || !isNum(card.aw.idx) || card.aw.idx < 0 || Math.floor(card.aw.idx) !== card.aw.idx) return null;
    var cells = [];
    for (var i = 0; i < btns.length; i++) {
      var code = btns[i];
      if (!Object.prototype.hasOwnProperty.call(BUTTONS, code)) continue;
      var data = 'a:' + code + ':' + card.aw.idx;
      if (data.length > 64) continue;
      cells.push({ text: buttonText(code, card.btnState, card.now, cfg), callback_data: data });
    }
    if (!cells.length) return null;
    var rows = [];
    for (var k = 0; k < cells.length; k += 2) rows.push(cells.slice(k, k + 2));
    return { inline_keyboard: rows };
  }
  // rc14: thẻ săn (HUNT) của AW yêu thích trong wishlist có thêm hàng nút «⚙️ Nhắc» (mã người lấy từ khối wish của thẻ)
  function withWishOpt(card, kb) {
    var o = isObj(card.wish) ? card.wish.o : null;
    if (card.type !== 'HUNT' || !okId(o)) return kb;
    var rows = isObj(kb) && isArr(kb.inline_keyboard) ? kb.inline_keyboard.slice() : [];
    rows.push([wishOptOpener(o, null)]);
    return { inline_keyboard: rows };
  }

  // ------------------------------------------------------------------ rc9 (LGV-C27b Gói B): săn, ra-đa, trinh sát, hồ sơ kẻ cướp
  // Chữ theo docs/RC9_MAU_TIN.md (mẫu A–F User đã duyệt). Trường thiếu hoặc null: bỏ dòng tương ứng, không in undefined/NaN.
  // Tên kẻ cướp luôn lấy từ thẻ (rivalName hoặc thành viên lead), không viết cứng.
  // Các phần mẫu cần số mà lược đồ (LGV-C27b mục 3) chưa có trường chứa thì BỎ, xem docs/CARD_SCHEMA.md mục 15.5.

  var RIVAL_NOUN = 'kẻ cướp';           // khi thẻ không mang tên kẻ cướp
  // C72 (audit C2): máy chủ game không còn nằm cứng trong mã. Rỗng cho tới khi setDefaultWorld được gọi (Monitor: boot lấy từ tên máy chủ của trang hoặc từ cấu hình định danh;
  // trên Node: khối UMD cuối file tự nạp từ file riêng tư). Không có máy chủ thì thẻ KHÔNG in dòng link elvenar-tools (toolsLink trả chuỗi rỗng).
  var DEFAULT_WORLD = '';
  var WORLD_RE = /^[A-Za-z0-9_-]{1,12}$/;
  function setDefaultWorld(w) { DEFAULT_WORLD = typeof w === 'string' && WORLD_RE.test(w) ? w : ''; return DEFAULT_WORLD; }
  var TOOLS_URL = 'https://elvenar-tools.com/stats/player?server=';

  function nm(s) { return typeof s === 'string' ? escapeHtml(cleanName(s).trim()) : ''; }

  function headX(icon, text, aw) {
    var o = isObj(aw) ? nm(aw.ownerName) : '';
    return '<b>' + icon + ' ' + text + (o ? ' · ' + o : '') + '</b>';
  }

  // Dòng tên AW của thẻ mới: chỉ nhận chuỗi, ký tự điều khiển thành dấu cách; withLevel: thêm « · cấp N» khi level là số.
  function awTitle(aw, withLevel) {
    var n = isObj(aw) ? (nm(aw.awName) || nm(aw.awShort)) : '';
    return '🏛 ' + n + (withLevel && isObj(aw) && isNum(aw.level) ? ' · cấp ' + aw.level : '');
  }

  // Tên kẻ cướp: card.rivalName, không có thì card.entry.rivalName, không có nữa mới «kẻ cướp».
  function rivalOf(card) {
    var n = isObj(card) ? nm(card.rivalName) : '';
    if (!n && isObj(card) && isObj(card.entry)) n = nm(card.entry.rivalName);
    return n || RIVAL_NOUN;
  }

  function netText(net) { return net > 0 ? 'lời +' + net : (net === 0 ? 'hòa vốn' : 'lỗ ' + (-net)); }

  // Phương án khóa chắc tốt nhất ngay bây giờ: chỉ dùng khi x là số > 0.
  function lockOf(entry) {
    var l = isObj(entry) ? entry.lockNow : null;
    return isObj(l) && isNum(l.x) && l.x > 0 ? l : null;
  }
  function lockRank(l) { return isNum(l.rank) ? ' → hạng ' + l.rank : ''; }
  function lockNet(l) { return isNum(l.net) ? l.net : null; }

  // Khoảng thời gian ngắn: «N giây» (< 2 phút), «N phút» (< 2 giờ), «N giờ». up = làm tròn LÊN (cho cận trên «≤»); mặc định làm tròn xuống (tuổi dữ liệu).
  function ageShort(sec, up) {
    if (!isNum(sec)) return '';
    var rd = up ? Math.ceil : Math.floor, s = Math.max(0, rd(sec));
    if (s < 120) return s + ' giây';
    if (s < 7200) return rd(s / 60) + ' phút';
    return rd(s / 3600) + ' giờ';
  }

  function srcLabel(card) {
    var s = card.src;
    if (s === 'scout') return 'trinh sát';
    if (s === 'macro' || s === 'game') return 'macro';
    return typeof s === 'string' ? escapeHtml(cleanName(s).trim()) : '';
  }

  // Link elvenar-tools của chủ nhà (chữ thường, không dùng thẻ <a>: format chỉ dùng b, i, pre, blockquote).
  function toolsLink(card, cfg) {
    var aw = isObj(card.aw) ? card.aw : null, o = null, m;
    if (aw && isNum(aw.o) && aw.o > 0 && Math.floor(aw.o) === aw.o) o = aw.o;
    else if (aw && typeof aw.awKey === 'string' && (m = /^(\d{1,15})_/.exec(aw.awKey))) o = Number(m[1]);
    if (o === null) return '';
    var w = isObj(cfg) && typeof cfg.world === 'string' && WORLD_RE.test(cfg.world) ? cfg.world : DEFAULT_WORLD;
    if (!w) return '';       // C72: chưa biết máy chủ (không có cấu hình định danh và không đọc được tên máy chủ của trang): không in link
    // rc25 (C62, mẫu v2 User duyệt 29/11, tin 5320–5323): «🔗 <code>Tên chủ AW</code>: https://…» (chạm tên để chép); không có tên thì giữ dòng cũ
    var on = aw ? nm(aw.ownerName) : '';
    return '🔗 ' + (on ? '<code>' + on + '</code>: ' : '') + escapeHtml(TOOLS_URL + w + '&playerId=' + o);
  }

  // Thẻ hành động có card.entry ở strike hoặc shielded (policy chỉ cấp khi relay bật). rc10 (C29b lượt 2): CHỈ strike (mẫu A2) và shielded (bản sửa tại chỗ) đổi chữ;
  // race, exposed, ready, wait, locked, gone: thẻ hành động giữ NGUYÊN chữ của engine như rc8 (không dòng 🐍/⏳ của entry).
  function actionEntry(card) {
    var e = card.entry;
    return isObj(e) && (e.state === 'strike' || e.state === 'shielded') ? e : null;
  }

  // BẢNG CHỮ TẠM THỜI của hai tầng phương án (shield/lock). Người dùng CHƯA duyệt các câu này (LGV-C27b bổ sung): muốn đổi chữ chỉ sửa bảng này.
  var TIER_TEXT = {
    lock: 'khóa chắc',                                          // cụm ở dòng đầu, tầng lock (đúng mẫu đã duyệt)
    shield: 'chặn mọi người mới vào',                           // cụm ở dòng đầu, tầng shield
    raceLock: 'Khóa chắc',                                      // race: «<cụm> đang lỗ N: …»
    raceShield: 'Chặn mọi người mới vào',
    waitLock: 'Khóa chắc có lời',                               // race: dòng ⏳ «<cụm> khi AW còn thiếu N»
    waitShield: 'Chặn mọi người mới vào có lời',
    altWhenShield: '🛡 Chắc cả với người đang có mặt',          // dòng thứ hai khi dòng đầu là shield; sau đó « (tên kp)»
    altWhenLock: '🛡 Chỉ chặn người mới'                        // dòng thứ hai khi dòng đầu là lock
  };

  function validPlan(p) { return isObj(p) && isNum(p.x) && p.x > 0 ? p : null; }

  // Phương án dùng cho dòng đầu: entry.tier = 'shield' thì lấy entry.shield, ngược lại entry.lockNow (không có tier = lockNow, như trước khi có hai tầng).
  // Thiếu phương án của tầng đã chọn thì dùng tầng kia (và chữ của tầng kia). Trả {kind, p, entryR} hoặc null.
  function primaryPlan(entry) {
    var sh = validPlan(entry.shield), lk = validPlan(entry.lockNow);
    var shR = entry.shieldEntryR, lkR = entry.lockEntryR !== undefined && entry.lockEntryR !== null ? entry.lockEntryR : entry.entryR;
    if (entry.tier === 'shield') {
      if (sh) return { kind: 'shield', p: sh, entryR: shR };
      return lk ? { kind: 'lock', p: lk, entryR: lkR } : null;
    }
    if (lk) return { kind: 'lock', p: lk, entryR: lkR };
    return sh ? { kind: 'shield', p: sh, entryR: shR } : null;
  }

  // Dòng thứ hai cho tầng còn lại: chỉ khi entry.alt có số nạp > 0 và khác phương án của dòng đầu.
  function altLine(entry, plan) {
    var alt = validPlan(entry.alt);
    if (!alt || !plan) return null;
    if (alt.x === plan.p.x && alt.net === plan.p.net && alt.rank === plan.p.rank) return null;
    var net = isNum(alt.net) ? ', ' + netText(alt.net) : '';
    if (plan.kind === 'shield') {
      var ex = isArr(plan.p.exposed) ? plan.p.exposed.filter(isObj)[0] : null, who = '';
      if (ex && nm(ex.name)) who = ' (' + nm(ex.name) + (isNum(ex.kp) ? ' ' + ex.kp : '') + ')';
      return TIER_TEXT.altWhenShield + who + ': +' + alt.x + net;
    }
    return TIER_TEXT.altWhenLock + ': +' + alt.x + net;
  }

  // ---------------------------------------------------------------- rc10 (LGV-C29b): AW ĐANG CỌC theo mẫu A2 (docs\RC9_MAU_TIN.md)
  // Thẻ AW đang cọc KHÔNG dùng chữ «lời»/«lỗ» (chi phí chìm): ghi việc cần làm và cái mất nếu không làm. Mọi chuỗi mới gom ở bảng này.
  var STAKED_TEXT = {
    keep: 'giữ hạng',                                   // «Nạp +1 ngay → giữ hạng 3, …» (phương án giữ nguyên hạng đang đứng)
    up: 'lên hạng',                                     // «Nạp +x ngay → lên hạng k, …» (phương án làm tăng hạng)
    idleShield: 'Không nạp: người mới có thể đẩy bạn',  // + «xuống hạng j» / «ra ngoài vùng có rương» + « (mất ≈N)»
    idleLock: 'Không nạp: bạn có thể bị đẩy',
    idleRank: 'xuống hạng',
    idleOut: 'ra ngoài vùng có rương',
    lose: 'mất ≈',
    waitX: 'Chờ tới còn thiếu',                          // «⏳ Chờ tới còn thiếu R: +x, nhưng lúc đó đã trong vùng»
    shielded: 'Đã an toàn trước người mới',
    exposedHead: 'Chưa có cách nào chặn người mới vào',
    exposure: 'Người đang có mặt vẫn có thể vượt:',     // + « <tên> cần +<need>»
    rankWho: 'hạng',                                    // «hạng 4 có 90 KP»
    noName: 'người có'                                  // «người có 90 KP» (không biết hạng)
  };

  function stakedRank(plan, cur) {
    if (!isNum(plan.rank)) return '';
    if (isNum(cur)) {
      if (plan.rank === cur) return ' → ' + STAKED_TEXT.keep + ' ' + plan.rank;
      if (plan.rank < cur) return ' → ' + STAKED_TEXT.up + ' ' + plan.rank;
    }
    return ' → hạng ' + plan.rank;
  }

  // Hạng của người có đúng kp trong bảng xếp hạng của thẻ (không phải tôi); null nếu không biết.
  function rankOfKp(card, kp) {
    var rk = isObj(card.snap) && isObj(card.snap.ranking) && isArr(card.snap.ranking.rows) ? card.snap.ranking.rows : [];
    for (var i = 0; i < rk.length; i++) if (isObj(rk[i]) && rk[i].me !== true && isNum(rk[i].rank) && rk[i].kp === kp) return rk[i].rank;
    return null;
  }
  // «Tên 90» | «hạng 4 có 90 KP» | «người có 90 KP» | '' (thiếu cả kp)
  function exposedWho(ex, card) {
    if (!isObj(ex)) return '';
    var n = nm(ex.name);
    if (n) return n + (isNum(ex.kp) ? ' ' + ex.kp : '');
    if (!isNum(ex.kp)) return '';
    var j = rankOfKp(card, ex.kp);
    return j !== null ? STAKED_TEXT.rankWho + ' ' + j + ' có ' + ex.kp + ' KP' : STAKED_TEXT.noName + ' ' + ex.kp + ' KP';
  }
  function firstExposed(entry) {
    var sh = isObj(entry.shield) ? entry.shield : null;
    return sh && isArr(sh.exposed) ? sh.exposed.filter(isObj)[0] || null : null;
  }

  // ⚠️ Không nạp: người mới có thể đẩy bạn xuống hạng {idle.rank} (mất ≈{V[hạng phương án] − idle.value}); null khi thiếu số hoặc phần mất ≤ 0
  function stakedWarn(entry, pl, card) {
    var idle = entry.idle;
    if (!pl || !isObj(idle) || !isNum(idle.rank) || !isNum(idle.value)) return null;
    if (pl.kind !== (entry.tier === 'shield' ? 'shield' : 'lock')) return null;       // idle là của tầng đang chọn
    var V = isObj(card.snap) && isArr(card.snap.V) ? card.snap.V : null, vk = null;
    if (V && isNum(pl.p.rank) && isNum(V[pl.p.rank])) vk = V[pl.p.rank];
    else if (isNum(pl.p.gain)) vk = pl.p.gain + pl.p.x + idle.value;
    if (vk === null) return null;
    var loss = Math.round(vk - idle.value);
    if (!(loss > 0)) return null;
    var S = isObj(card.snap) && isNum(card.snap.S) ? card.snap.S : (V ? V.length - 1 : null);
    var outside = S !== null ? idle.rank > S : idle.value <= 0;
    return '⚠️ ' + (pl.kind === 'shield' ? STAKED_TEXT.idleShield : STAKED_TEXT.idleLock) + ' ' + (outside ? STAKED_TEXT.idleOut : STAKED_TEXT.idleRank + ' ' + idle.rank) + ' (' + STAKED_TEXT.lose + loss + ')';
  }

  // 🛡 Chắc cả với người đang có mặt ({tên kp}): +{alt.x}  (không lời/lỗ); alt thiếu hoặc alt.x = x thì null
  function stakedAlt(entry, pl, card) {
    var alt = validPlan(entry.alt);
    if (!alt || !pl || alt.x === pl.p.x) return null;
    if (pl.kind === 'shield') {
      var who = exposedWho(firstExposed(entry) || (isArr(pl.p.exposed) ? pl.p.exposed.filter(isObj)[0] : null), card);
      return TIER_TEXT.altWhenShield + (who ? ' (' + who + ')' : '') + ': +' + alt.x;
    }
    return TIER_TEXT.altWhenLock + ': +' + alt.x;
  }

  // ⏳ của AW đang cọc (strike): chỉ ghi số KP phải nạp ở mốc đó (không lời/lỗ)
  function stakedWait(entry, R) {
    var st = entry.state;
    if (st !== 'strike') return null;
    if (isObj(entry.zone) && entry.zone.inZone === true) return null;
    var w = isObj(entry.waitToZone) ? entry.waitToZone : null;
    if (!w || !isNum(w.R) || w.R <= 0 || !isNum(w.x) || (isNum(R) && w.R >= R)) return null;
    return '⏳ ' + STAKED_TEXT.waitX + ' ' + w.R + ': +' + w.x + ', nhưng lúc đó đã trong vùng';
  }

  // Thẻ HÀNH ĐỘNG (AW đang cọc) có entry strike/shielded -> { head, lines, dropThreat, keepDecision }
  //   head: dòng đầu mới (null = giữ dòng đầu cũ); lines: dòng thêm; dropThreat: bỏ dòng ⚔️ cũ; keepDecision: giữ dòng hệ quả «Không nạp» cũ của engine
  function stakedEntry(card, en, R, cur) {
    var st = en.state, aw = card.aw, pl = primaryPlan(en), out = { head: null, lines: [], dropThreat: true, keepDecision: false }, l;
    if (st === 'shielded') {
      out.head = headX('🛡', STAKED_TEXT.shielded, aw);
      var ex = firstExposed(en), who = ex ? exposedWho(ex, card) : '';
      if (ex && who) out.lines.push('⚔️ ' + STAKED_TEXT.exposure + ' ' + who + (isNum(ex.need) && ex.need > 0 ? ' cần +' + ex.need : ''));
      return out;
    }
    if (st === 'strike') {
      if (pl) {
        out.head = headX('🎯', 'Nạp +' + pl.p.x + ' ngay' + stakedRank(pl.p, cur) + ', ' + TIER_TEXT[pl.kind], aw);
        l = stakedWarn(en, pl, card);
        if (l) out.lines.push(l); else { out.dropThreat = false; out.keepDecision = true; }
        l = stakedAlt(en, pl, card);
        if (l) out.lines.push(l);
      } else { out.dropThreat = false; out.keepDecision = true; }       // thiếu phương án: giữ dòng đầu và khối cũ
    }
    l = snakeLine(card, en, true);
    if (l) out.lines.push(l);
    l = stakedWait(en, R);
    if (l) out.lines.push(l);
    return out;
  }

  // Dòng đầu theo entry. staked = tôi đã cọc ở AW này (mẫu A2) hay chưa (mẫu B). always = luôn trả dòng (thẻ HUNT); sai thì trả null để giữ dòng cũ.
  // cur = hạng đang đứng của tôi (chỉ để chọn «giữ hạng» hay «lên hạng» khi đã cọc).
  function entryHead(entry, staked, aw, always, cur) {
    var st = entry.state, pl = primaryPlan(entry), l = pl ? pl.p : null, net = l ? lockNet(l) : null;
    if (st === 'shielded') return headX('🛡', STAKED_TEXT.shielded, aw);
    if (st === 'exposed') return headX('⚠️', STAKED_TEXT.exposedHead, aw);
    if (staked) return null;       // thẻ hành động: dùng stakedEntry
    if (st === 'strike') {
      if (!l) return always ? headX('🎯', 'Sắp tới lúc vào', aw) : null;
      return headX('🎯', 'Vào được: nạp ' + l.x + lockRank(l) + ', ' + TIER_TEXT[pl.kind] + (net !== null ? ', ' + netText(net) : ''), aw);
    }
    if (st === 'race') {
      // đã trong vùng kẻ cướp mà phương án chưa đáng (gain nhỏ): ghi rõ số lời/lỗ và để người dùng tự quyết
      if (!l) return headX('🎯', 'Chưa có cách khóa chắc nào, bạn tự quyết', aw);
      var loss = net === null ? '' : (net < 0 ? ' đang lỗ ' + (-net) : (net === 0 ? ' chỉ hòa vốn' : ' chỉ lời +' + net));
      return headX('🎯', (pl.kind === 'shield' ? TIER_TEXT.raceShield : TIER_TEXT.raceLock) + loss + ': vào bằng nạp ' + l.x + lockRank(l) + ', bạn tự quyết', aw);
    }
    if (!always) return null;
    if (st === 'ready') return l ? headX('🎯', 'Vào được nhưng chưa gấp: nạp ' + l.x + lockRank(l) + (net !== null ? ', ' + netText(net) : ''), aw) : headX('🎯', 'Chưa gấp', aw);
    if (st === 'wait') return headX('⏳', 'Chưa tới lúc vào', aw);
    if (st === 'gone') return headX('🏁', 'Hết cơ hội săn: AW đã đầy hoặc không còn hạng nào có rương', aw);
    if (st === 'locked' && entry.staked === true) {       // rc23 (mẫu 1a User duyệt 28/11): bản cuối của tin săn khi AW vào danh sách cọc (Hunt.sweep): chưa chắc đã giữ được hạng; tên chủ ở dòng riêng
      var oS = isObj(aw) ? nm(aw.ownerName) : '';
      return '<b>📌 Đã cọc, chuyển sang theo dõi hạng</b>' + (oS ? '\n<b>👤 ' + oS + '</b>' : '');
    }
    if (st === 'locked') return headX('🔒', 'Đã giữ chắc, không cần săn nữa', aw);
    return headX('👀', 'Đang theo dõi', aw);
  }

  // Dòng 🐍 theo trạng thái. zone.inZone === true (đã trong vùng): «Đã trong vùng <tên>» ở MỌI trạng thái (kể cả strike), không có phần ngoặc.
  // Chưa trong vùng: mẫu A/B «Sắp vào vùng <tên>»; mẫu A (đang cọc) thêm «(nó hay ra tay khi còn thiếu ≤ N%)» với N = làm tròn zone.fracMax × 100, fracMax thiếu thì bỏ phần ngoặc.
  function snakeLine(card, entry, staked) {
    var st = entry.state, who = rivalOf(card), z = isObj(entry.zone) ? entry.zone : null;
    if (z && z.inZone === true && (st === 'strike' || st === 'race' || st === 'ready' || st === 'wait')) return '🐍 Đã trong vùng ' + who;
    if (st === 'strike') return '🐍 Sắp vào vùng ' + who + (staked && z && isNum(z.fracMax) ? ' (nó hay ra tay khi còn thiếu ≤ ' + pct(z.fracMax) + '%)' : '');
    if (st === 'race') return '🐍 Đã trong vùng ' + who;
    if (st === 'ready' || st === 'wait') return '🐍 Chưa tới vùng ' + who + (z && isNum(z.distKp) && z.distKp > 0 ? ' (còn cách ' + z.distKp + ' KP)' : '');
    return null;
  }

  // Dòng ⏳ của AW CHƯA cọc (HUNT). strike/ready/wait: entry.waitToZone = {R, x, net}: «Chờ tới còn thiếu R: nạp x, lời +net, nhưng lúc đó đã trong vùng» (net âm «lỗ N», 0 «hòa vốn»); thiếu x thì bỏ phần x; null thì bỏ dòng.
  // race: «<Khóa chắc|Chặn…> có lời khi AW còn thiếu <entryR>» (lockEntryR/shieldEntryR theo tầng, thiếu thì entryR; số hoặc {R}).
  function waitLine(entry, R, staked) {
    var st = entry.state;
    if (staked) return stakedWait(entry, R);
    if (st === 'race') {
      var pl = primaryPlan(entry), er = pl ? (isObj(pl.entryR) ? pl.entryR.R : pl.entryR) : null;
      if (!isNum(er) || er <= 0 || (isNum(R) && er >= R)) return null;
      return '⏳ ' + (pl.kind === 'shield' ? TIER_TEXT.waitShield : TIER_TEXT.waitLock) + ' khi AW còn thiếu ' + er + (isNum(R) ? ' (cần người khác nạp thêm ' + (R - er) + ' KP)' : '');
    }
    if (st !== 'strike' && st !== 'ready' && st !== 'wait') return null;
    if (isObj(entry.zone) && entry.zone.inZone === true) return null;      // đã trong vùng thì không còn «chờ tới vùng»
    var w = isObj(entry.waitToZone) ? entry.waitToZone : null;
    if (!w || !isNum(w.R) || w.R <= 0 || !isNum(w.net) || (isNum(R) && w.R >= R)) return null;
    return '⏳ Chờ tới còn thiếu ' + w.R + ': ' + (isNum(w.x) ? 'nạp ' + w.x + ', ' : '') + netText(w.net) + ', nhưng lúc đó đã trong vùng';
  }

  // Các dòng thêm của thẻ HUNT (AW chưa cọc): tầng còn lại (🛡), 🐍, ⏳; shielded/exposed: dòng «người đang có mặt vẫn có thể vượt».
  function entryLines(card, entry, R, staked) {
    var out = [], l;
    if (entry.state === 'shielded' || entry.state === 'exposed') {
      var ex = entry.state === 'shielded' ? firstExposed(entry) : null, who = ex ? exposedWho(ex, card) : '';
      if (ex && who) out.push('⚔️ ' + STAKED_TEXT.exposure + ' ' + who + (isNum(ex.need) && ex.need > 0 ? ' cần +' + ex.need : ''));
      return out;
    }
    l = altLine(entry, primaryPlan(entry));
    if (l) out.push(l);
    l = snakeLine(card, entry, staked);
    if (l) out.push(l);
    l = waitLine(entry, R, staked);
    if (l) out.push(l);
    return out;
  }

  function huntProgress(card) {
    var sn = isObj(card.snap) ? card.snap : null;
    if (!sn) return [];
    var T = isNum(sn.T) ? sn.T : null, Q = isNum(sn.Q) && sn.Q > 0 ? sn.Q : null, R = isNum(sn.R) ? sn.R : null, s = '';
    if (T !== null && Q !== null) s = pair(T, Q);
    if (R !== null) s += (s ? ' · còn thiếu ' : 'Còn thiếu ') + R + (Q !== null ? ' (' + Math.round(100 * R / Q) + '%)' : '');
    return s ? ['📊 ' + s] : [];
  }

  function huntPos(card) {
    var me = isObj(card.snap) && isObj(card.snap.me) ? card.snap.me : null;
    if (me && isNum(me.kp) && me.kp > 0) return '👤 Bạn: ' + (isNum(me.rank) ? 'hạng ' + me.rank + ' · ' : '') + me.kp + ' KP';
    return '👤 Bạn: chưa cọc';
  }

  function sourceFooter(card, cfg, extras) {
    var foot = footerLine(card, extras.concat([srcLabel(card)]));
    var lk = toolsLink(card, cfg);
    return foot + (lk ? (foot ? '\n' : '') + lk : '');
  }

  // Mẫu B: thẻ săn (AW chưa cọc).
  function buildHunt(card, cfg) {
    var aw = card.aw || {}, en = isObj(card.entry) ? card.entry : null, wi = isObj(card.wish) && !isArr(card.wish) ? card.wish : null;
    var head = en ? entryHead(en, false, aw, true, null) : headX('👀', 'Đang theo dõi', aw);
    var B = [head, awTitle(aw, true)], C = [], l;
    if (wi) { l = wishGuildLine(wi, cfg); if (l) B.push(l); }      // rc12 (mẫu W1): tên hội và hạng hội tại thời điểm lấy số liệu
    if (!en || (en.state !== 'gone' && en.state !== 'locked')) {
      if (wi) {
        // rc12 (mẫu W1 đã duyệt): AW yêu thích của người trong wishlist: dòng chủ nhà + rương trống thay cho «Bạn: chưa cọc»; không in dòng tầng kia / vùng kẻ cướp / chờ tới vùng
        l = wishOwnerLine(wi);
        C.push(l || huntPos(card));
        l = wishRateLine(wi);
        if (l) C.push(l);
      } else {
        C.push(huntPos(card));
        if (en) C = C.concat(entryLines(card, en, isObj(card.snap) ? card.snap.R : null, false));
      }
    }
    return { blocks: [B, huntProgress(card), C], details: [], footer: sourceFooter(card, cfg, [card.watched === true ? 'đang theo dõi sát' : '']) };
  }

  // ------------------------------------------------------------------ rc12: wishlist theo người chơi (mẫu W1–W6 User duyệt 2026-11-23, docs\WISHLIST_MAU_TIN.md)
  function dayMonth(ts, cfg, withTime) {
    if (!isNum(ts)) return '';
    var d, dd, mm;
    if (cfg && isNum(cfg.tzOffsetMin)) { d = new Date(ts + cfg.tzOffsetMin * 60000); dd = d.getUTCDate(); mm = d.getUTCMonth() + 1; }
    else { d = new Date(ts); dd = d.getDate(); mm = d.getMonth() + 1; }
    if (isNaN(dd)) return '';
    return dd + '/' + mm + (withTime ? ' ' + formatTime(ts, cfg, false) : '');
  }
  function oneDec(x) { var r = Math.round(x * 10) / 10; return String(r).replace('.', ','); }
  function durWish(ms) {
    if (!isNum(ms) || ms < 0) return '';
    var min = Math.round(ms / 60000);
    if (min < 60) return Math.max(1, min) + ' phút';
    if (min < 48 * 60) return oneDec(min / 60) + ' giờ';
    return Math.round(min / 1440) + ' ngày';
  }
  function secWish(s) { return s < 120 ? Math.round(s) + ' giây' : Math.round(s / 60) + ' phút'; }
  function guildText(g, gr, short) {
    var n = nm(g);
    if (!n) return '';
    return short ? n + (isNum(gr) ? ' (hạng ' + gr + ')' : '') : n + (isNum(gr) ? ' · hội hạng ' + gr : '');
  }
  function wishGuildLine(wi, cfg) {
    var g = guildText(wi.g, wi.gr, false);
    if (!g) return '';
    var d = dayMonth(wi.gt, cfg, false);
    return '👥 ' + g + (d ? ' (số liệu ' + d + ')' : '');
  }
  function wishOwnerLine(wi) {
    var parts = [];
    if (isNum(wi.own)) parts.push('Chủ nạp ' + wi.own);
    if (isArr(wi.free) && isNum(wi.free[0]) && isNum(wi.free[1])) parts.push('rương trống: hạng ' + (wi.free[0] === wi.free[1] ? wi.free[0] : wi.free[0] + '–' + wi.free[1]));
    return parts.length ? '👤 ' + parts.join(' · ') : '';
  }
  function wishRateLine(wi) { return isNum(wi.rate) && wi.rate >= 1 ? '⏱ Đang tăng khoảng ' + Math.round(wi.rate) + ' KP mỗi giờ' : ''; }

  // Thẻ WISH: kind = 'LIST' (W4) | 'CAND' (W3) | 'PRE' (W2) | 'GONE' (W6). Thẻ chữ; nút (chỉ CAND) lấy từ card.kb.
  function buildWish(card, cfg, max) {
    var L = [], i, r, kind = card.kind;
    if (kind === 'PRE') {
      var aw = card.aw || {}, wi = isObj(card.wish) ? card.wish : {};
      L.push(headX('⏳', 'Sắp vào được', aw));
      L.push(awTitle(aw, true));
      r = wishGuildLine(wi, cfg); if (r) L.push(r);
      L = L.concat(huntProgress(card));
      if (isNum(card.kp)) {
        var ex = [];
        if (isNum(card.etaMs)) ex.push('khoảng ' + durWish(card.etaMs));
        if (isNum(wi.rate) && wi.rate >= 1) ex.push('đang tăng ' + Math.round(wi.rate) + ' KP mỗi giờ');
        L.push('🔓 Còn ' + card.kp + ' KP nữa thì khóa chắc có lời' + (ex.length ? ' (' + ex.join(', ') + ')' : ''));
      }
      if (isNum(card.rank)) L.push('🎯 Lúc đó: nhắm hạng ' + card.rank);
      r = sourceFooter(card, cfg, []); if (r) L.push(r);
      return hardCut(L.join('\n'), max);
    }
    // ---- rc14: hai tin nhắc của wishlist (mẫu User duyệt 24/11)
    if (kind === 'NEAR' || kind === 'JUMP') {
      var awN = card.aw || {}, wN = isObj(card.wish) ? card.wish : {}, sN = isObj(card.snap) ? card.snap : {};
      if (kind === 'NEAR') {
        L.push(headX('⏳', 'Còn ' + (isNum(sN.R) ? sN.R : '?') + ' KP là đầy', awN));
        L.push(awTitle(awN, true));
        L = L.concat(huntProgress(card));
        if (isObj(card.plan) && isNum(card.plan.x) && isNum(card.plan.rank)) L.push('🎯 Đang vào được: nạp ' + card.plan.x + ' → hạng ' + card.plan.rank + (isNum(card.plan.gain) ? ', lời ' + (card.plan.gain >= 0 ? '+' : '') + card.plan.gain : ''));
        else L.push('👁 Chưa vào được' + (isNum(card.kp) && card.kp > 0 ? ': còn ' + card.kp + ' KP nữa thì mở' : ''));
        r = wishOwnerLine(wN); if (r) L.push(r);
      } else {
        var jd = isNum(card.dT) ? card.dT : 0;
        L.push(headX('📈', '+' + jd + ' KP' + (isNum(sN.R) ? ' · còn ' + sN.R : ''), awN));
        L.push(awTitle(awN, true));
        L.push('📊 ' + (isNum(card.T0) ? card.T0 + ' → ' : '') + (isNum(sN.T) ? sN.T : '?') + ' / ' + (isNum(sN.Q) ? sN.Q : '?'));   // rc17 (User duyệt mẫu): tin JUMP không in «còn thiếu R» ở dòng 📊 (tiêu đề đã có «còn R»); tin NEAR giữ (huntProgress)
        if (isNum(card.dOwn)) L.push('👤 Chủ nạp +' + card.dOwn + ' · người khác +' + Math.max(0, jd - card.dOwn));
        if (isObj(card.plan) && isNum(card.plan.x) && isNum(card.plan.rank)) L.push('🎯 Đang vào được: nạp ' + card.plan.x + ' → hạng ' + card.plan.rank + (isNum(card.plan.gain) ? ', lời ' + (card.plan.gain >= 0 ? '+' : '') + card.plan.gain : ''));
      }
      r = sourceFooter(card, cfg, []); if (r) L.push(r);
      return hardCut(L.join('\n'), max);
    }
    if (kind === 'GONE') {
      L.push('💤 ' + (nm(card.n) || 'Người chơi') + ' không nạp KP vào AW nào trong ' + (isNum(card.days) ? card.days : 7) + ' ngày: đã ra khỏi wishlist.');
      r = wishGuildLine(card, cfg); if (r) L.push(r);
      if (nm(card.n)) L.push('↩️ Muốn giữ: /wish ' + nm(card.n));
      return hardCut(L.join('\n'), max);
    }
    var rows = (isArr(card.items) ? card.items : []).filter(isObj), blocks = [], tail = [];
    // rc15 (User chốt mẫu B 25/11): /cand và /wish in cả danh sách trong MỘT khối <pre>, mỗi người một đoạn (wishCandBlock, wishListBlock); dòng đầu và dòng chân nằm ngoài khối.
    if (kind === 'CAND') {
      var when = dayMonth(card.t, cfg, true);
      // rc13: số người theo bậc trên dòng đầu (card.tiers = { A, B, C } của CẢ danh sách, không chỉ trang này)
      var tc = isObj(card.tiers) ? card.tiers : null, tcs = '';
      if (tc && (isNum(tc.A) || isNum(tc.B) || isNum(tc.C)) && ((tc.A || 0) + (tc.B || 0) + (tc.C || 0)) > 0) tcs = ' · A ' + (tc.A || 0) + ' · B ' + (tc.B || 0) + ' · C ' + (tc.C || 0);
      var headC = '<b>🧭 ' + (card.fresh === true ? (isNum(card.newN) ? card.newN : rows.length) + ' ứng viên mới cho wishlist' : 'Ứng viên cho wishlist') + (when ? ' (số liệu ' + when + ')' : '') + tcs + '</b>';
      for (i = 0; i < rows.length; i++) blocks.push(wishCandBlock(rows[i], i));
      if (isNum(card.total) && card.total > rows.length) tail.push('<i>… còn ' + (card.total - rows.length) + ' người nữa: /cand' + (isNum(card.page) ? ' ' + (card.page + 1) : '') + '</i>');
      return cellCard(headC, blocks, tail, max);
    }
    // LIST
    var headL = '<b>⭐ Wishlist · ' + (isNum(card.total) ? card.total : rows.length) + ' người</b>' + (isNum(card.pages) && card.pages > 1 ? ' (trang ' + card.page + '/' + card.pages + ')' : '');
    for (i = 0; i < rows.length; i++) blocks.push(wishListBlock(rows[i]));
    var ft = [];
    if (isNum(card.nCanh)) ft.push(card.nCanh + ' AW đang canh');
    if (isNum(card.e)) ft.push('mỗi AW ' + secWish(card.e));
    if (isNum(card.sweepsPerHour)) ft.push('quét người ' + card.sweepsPerHour + ' lần mỗi giờ');
    if (ft.length) tail.push('Trinh sát: ' + ft.join(' · '));
    if (isNum(card.pages) && card.pages > 1 && card.page < card.pages) tail.push('<i>Trang sau: /wish ' + (card.page + 1) + '</i>');
    return cellCard(headL, blocks, tail, max);
  }

  // ---- rc15: thẻ /wish và /cand. User chốt «MẪU B» ngày 25/11 sau bốn lượt xem thẻ mẫu thật trên Telegram (đã loại: mỗi người một khối <pre> có cột nhãn;
  // mỗi người một ô trích dẫn với biểu tượng ở mọi dòng; một ô trích dẫn chung chữ thường). Mẫu B: cả danh sách nằm trong MỘT khối chữ đều <pre>; phần của mỗi người
  // cách nhau MỘT dòng trống; dòng đầu của mỗi người là dòng DUY NHẤT có biểu tượng; không in đậm (trong <pre> không được có thẻ khác); không cắt tên (dòng dài tự xuống hàng).
  function cellGuild(g, gr) { return guildText(g, gr, true); }
  function cellAw(name, lvl) { var n = nm(name); return n ? n + (isNum(lvl) ? ' · cấp ' + lvl : '') : ''; }
  // «███████░░░ 899 / 1200 - Còn 301» (thanh và cặp số như thẻ AW; phần «- Còn R» theo yêu cầu của User). Thiếu T hoặc Q mà có R: «Còn thiếu R».
  function cellKp(T, Q, R) {
    if (isNum(T) && isNum(Q) && Q > 0) return bar(T, Q) + ' ' + pair(T, Q) + ' - Còn ' + Math.max(0, Q - T);
    return isNum(R) ? 'Còn thiếu ' + R : '';
  }
  function cellBlock(lines) {
    var a = [];
    for (var i = 0; i < lines.length; i++) if (typeof lines[i] === 'string' && lines[i] !== '') a.push(lines[i]);
    return a.join('\n');
  }
  // Ghép thẻ: dòng đầu, MỘT khối <pre> chứa phần của mọi người (cách nhau một dòng trống), dòng chân. Không bao giờ cắt GIỮA phần của một người: vượt max thì bỏ bớt người cuối và ghi số người bị bỏ.
  function cellCard(head, blocks, tail, max, unit) {
    var n = blocks.length, t;
    for (;;) {
      var parts = n > 0 ? [head, '<pre>' + blocks.slice(0, n).join('\n\n') + '</pre>'] : [head];
      if (n < blocks.length) parts.push('<i>… còn ' + (blocks.length - n) + ' ' + (unit || 'người') + ' không vừa tin này</i>');
      t = parts.concat(tail).join('\n');
      if (t.length <= max || n === 0) break;
      n--;
    }
    return hardCut(t, max);
  }
  // Một người trong /wish. r = hàng của Wish.listRows (+ plan do main gắn khi đang vào được và có phương án).
  function wishListBlock(r) {
    var L = [], since = isNum(r.sinceSec) ? durWish(r.sinceSec * 1000) : '', staked = r.st === 'canh' && isObj(r.mine), open = r.st === 'canh' && r.open === true && !staked;
    var icon = r.st === 'canh' ? (staked ? '📌' : (open ? '🎯' : '👁')) : (r.st === 'day' ? '💤' : '🔎');
    // rc23 (mẫu 2b User duyệt 28/11): r.mine = { rank, kp } khi tài khoản chính đã cọc AW yêu thích này (main gắn); r.ageSec = tuổi số KP (giây):
    // đang canh thì ghép vào cuối dòng KP («· bảng 26 giây trước»), đã đầy thì dòng riêng «Bảng 45 phút trước»
    var age = isNum(r.ageSec) ? 'bảng ' + ageShort(r.ageSec) + ' trước' : '';
    L.push(icon + ' ' + (isNum(r.w) ? 'W' + r.w + ' · ' : '') + (nm(r.n) || (isNum(r.o) ? String(r.o) : '?')) + (staked ? ' · ĐÃ CỌC' : (open ? ' · VÀO ĐƯỢC' : '')));
    L.push(cellGuild(r.g, r.gr));
    if (r.st === 'canh') {
      L.push(cellAw(r.awName, r.lvl));
      var kpL = cellKp(r.T, r.Q, r.R);
      L.push(kpL && age ? kpL + ' · ' + age : kpL);
      var pl = validPlan(r.plan);
      if (staked) L.push(isNum(r.mine.kp) && r.mine.kp > 0 ? 'Bạn: ' + (isNum(r.mine.rank) ? 'hạng ' + r.mine.rank + ' · ' : '') + r.mine.kp + ' KP' : 'Bạn đã cọc AW này');
      else if (open) { if (pl) L.push('Vào: nạp ' + pl.x + lockRank(pl) + (lockNet(pl) !== null ? ', ' + netText(lockNet(pl)) : '')); }
      else if (isNum(r.kp)) L.push('Còn ' + r.kp + ' KP nữa thì mở');
    } else if (r.st === 'day') {
      L.push(cellAw(r.awName, r.lvl));
      L.push('Đã đầy, chờ chủ nâng cấp' + (since ? ' (' + since + ')' : ''));
      if (age) L.push('B' + age.slice(1));
    } else if (r.st === 'tim') L.push('Chưa có AW yêu thích đang nhận KP (đang tìm' + (since ? ', ' + since : '') + ')');
    else L.push('Đang quét lần đầu');
    // rc14: mức nhắc riêng của người này (mức đặt 0 hiện «tắt»)
    var ob = [];
    if (isNum(r.on)) ob.push(r.on > 0 ? '≤' + r.on : 'nhắc tắt');
    if (isNum(r.oj)) ob.push(r.oj > 0 ? '+' + r.oj : 'nhắc lại tắt');
    if (ob.length) L.push('Nhắc: ' + ob.join(' · '));
    var inw = itemNote(r);       // rc18
    if (inw) L.push(inw);
    return cellBlock(L);
  }
  // Một người trong /cand. i = vị trí trong trang (khớp nút ➕ i + 1).
  function wishCandBlock(r, i) {
    var L = [], tm = r.tier === 'A' ? '🅰 ' : (r.tier === 'B' ? '🅱 ' : (r.tier === 'C' ? '🅲 ' : ''));
    L.push((i + 1) + ' · ' + tm + (nm(r.n) || (isNum(r.o) ? String(r.o) : '?')));
    L.push(cellGuild(r.g, r.gr));
    L.push(cellAw(r.awName, r.lvl));
    L.push(cellKp(r.T, r.Q, r.R));
    var ch = [];
    if (isNum(r.k)) ch.push('Rương trống ' + r.k + (isNum(r.ns) && r.ns > 0 ? '/' + r.ns : ''));
    if (isNum(r.gain)) ch.push('lời ~' + r.gain);
    if (ch.length) L.push(ch.join(' · '));
    var eta = isNum(r.eta) ? durWish(r.eta * 3600000) : '';
    if (isNum(r.kp)) L.push(r.kp <= 0 ? 'Đang mở' : 'Còn ' + r.kp + ' KP nữa thì mở' + (eta ? ' (~' + eta + ')' : ''));
    else if (eta) L.push('Mở sau ~' + eta);
    var inc = itemNote(r);       // rc18
    if (inc) L.push(inc);
    return cellBlock(L);
  }
  function wishKeyboard(card) {
    var kb = isArr(card.kb) ? card.kb : [], cells = [], rows = [];
    for (var i = 0; i < kb.length && cells.length < 16; i++) {
      var b = kb[i];
      if (!isObj(b) || typeof b.t !== 'string' || !isNum(b.o) || b.o <= 0 || Math.floor(b.o) !== b.o) continue;
      var data = 'a:wadd:' + b.o;
      if (data.length <= 64) cells.push({ text: b.t, callback_data: data });
    }
    for (var k = 0; k < cells.length; k += 4) rows.push(cells.slice(k, k + 4));
    if (card.kbAll === true) rows.push([{ text: '➕ Thêm hết bậc A', callback_data: 'a:wall:1' }]);       // rc13: một hàng riêng; chỉ có khi còn người bậc A chưa ở wishlist
    // rc14: nút mở bảng chọn mức nhắc. kbOpt = mã người (thẻ của MỘT người); kbOptList = [{ w, o }] (thẻ /wish: mỗi người một nút, 6 nút một hàng)
    // rc17: nút «🔕 Tắt nhắc AW này» (tin NEAR và JUMP): a:wm:<mã người>:<Q>:<nhãn của b>. kbMute = { o, Q, tag }; quá 64 ký tự thì bỏ nút.
    var km = card.kbMute;
    if (isObj(km) && okId(km.o) && isNum(km.Q) && km.Q >= 0 && Math.floor(km.Q) === km.Q && km.Q <= 999999999 && typeof km.tag === 'string' && /^[0-9a-z]{1,8}$/.test(km.tag)) {
      var mdata = 'a:wm:' + km.o + ':' + km.Q + ':' + km.tag;
      if (mdata.length <= 64) rows.push([{ text: '🔕 Tắt nhắc AW này', callback_data: mdata }]);
    }
    if (okId(card.kbOpt)) rows.push([wishOptOpener(card.kbOpt, null)]);
    if (isArr(card.kbOptList)) {
      var oc = [];
      for (var q = 0; q < card.kbOptList.length && oc.length < 30; q++) { var ol = card.kbOptList[q]; if (isObj(ol) && okId(ol.o)) oc.push(wishOptOpener(ol.o, isNum(ol.w) ? ol.w : null)); }
      for (var q2 = 0; q2 < oc.length; q2 += 6) rows.push(oc.slice(q2, q2 + 6));
    }
    return rows.length ? { inline_keyboard: rows } : null;
  }
  function okId(o) { return isNum(o) && o > 0 && Math.floor(o) === o; }
  function wishOptOpener(o, w) { return { text: w === null ? '⚙️ Nhắc' : '⚙️ W' + w, callback_data: 'a:wo:' + o }; }
  /**
   * rc14: các hàng nút của bảng chọn mức nhắc cho người o. opt = { near, jump } đang áp dụng (0 = tắt); presets = { near:[…], jump:[…] }.
   * Mức đang áp dụng có dấu ✅; mức đặt bằng lệnh mà không trùng mức định sẵn có thêm một nút riêng. Hàng cuối: «↩️ Xong · <tên>».
   */
  function wishOptRows(o, name, opt, presets) {
    if (!okId(o)) return [];
    var cur = isObj(opt) ? opt : {}, pr = isObj(presets) ? presets : {}, rows = [];
    function row(code, icon, sign, list, val) {
      var vals = (isArr(list) ? list : []).filter(function (v) { return isNum(v) && v > 0; }).slice(0, 5), cells = [], i;
      if (isNum(val) && val > 0 && vals.indexOf(val) < 0) { vals.push(val); vals.sort(function (a, b) { return a - b; }); }
      for (i = 0; i < vals.length; i++) cells.push({ text: (vals[i] === val ? '✅ ' : '') + icon + sign + vals[i], callback_data: 'a:' + code + ':' + o + ':' + vals[i] });
      cells.push({ text: (!(isNum(val) && val > 0) ? '✅ ' : '') + icon + ' Tắt', callback_data: 'a:' + code + ':' + o + ':0' });
      return cells;
    }
    rows.push(row('wn', '⏳', '≤', pr.near, cur.near));
    rows.push(row('wj', '📈', '+', pr.jump, cur.jump));
    var nmx = typeof name === 'string' ? cleanName(name).trim().slice(0, 24) : '';
    rows.push([{ text: '↩️ Xong' + (nmx ? ' · ' + nmx : ''), callback_data: 'a:wx:' + o }]);
    return rows;
  }
  function isOptMenuRow(row) {
    return isArr(row) && row.some(function (b) { return isObj(b) && typeof b.callback_data === 'string' && /^a:(wn|wj|wx):/.test(b.callback_data); });
  }
  /**
   * rc14: đổi bàn phím của một tin khi bấm nút mức nhắc. markup = reply_markup hiện có của tin; menuRows = wishOptRows(...) để MỞ / vẽ lại, hoặc null để ĐÓNG.
   * Mở: bảng chọn thay cho hàng chỉ có nút «⚙️ Nhắc» của chính người đó (thẻ một người), hoặc nối xuống cuối (thẻ /wish, giữ hàng nút ⚙️ W…); bảng chọn đang mở của người khác bị thay.
   * Đóng: bỏ bảng chọn; thẻ một người có lại nút «⚙️ Nhắc». Trả { inline_keyboard } hoặc null (không còn nút nào).
   */
  function wishOptApply(markup, o, menuRows) {
    var src = isObj(markup) && isArr(markup.inline_keyboard) ? markup.inline_keyboard : [], rows = [], hadMenu = false, single = false, i;
    var opener = 'a:wo:' + o;
    for (i = 0; i < src.length; i++) {
      var row = isArr(src[i]) ? src[i].filter(isObj) : [];
      if (isOptMenuRow(row)) { hadMenu = true; continue; }
      if (row.length === 1 && row[0].callback_data === opener && row[0].text === '⚙️ Nhắc') { single = true; continue; }
      if (row.length) rows.push(row);
    }
    var listCard = rows.some(function (r) { return r.some(function (b) { return typeof b.callback_data === 'string' && /^a:wo:/.test(b.callback_data); }); });
    if (isArr(menuRows) && menuRows.length) rows = rows.concat(menuRows);
    else if (!listCard && (single || hadMenu)) rows.push([wishOptOpener(o, null)]);
    return rows.length ? { inline_keyboard: rows } : null;
  }
  /** rc17: bàn phím của tin sau khi bấm 🔕 của người o: bỏ nút a:wm:<o>:… (các nút khác giữ nguyên). Trả { inline_keyboard } hoặc null (không còn nút nào). */
  function wishMuteApply(markup, o) {
    var src = isObj(markup) && isArr(markup.inline_keyboard) ? markup.inline_keyboard : [], rows = [], pre = 'a:wm:' + o + ':';
    for (var i = 0; i < src.length; i++) {
      var row = isArr(src[i]) ? src[i].filter(function (b) { return isObj(b) && !(typeof b.callback_data === 'string' && b.callback_data.indexOf(pre) === 0); }) : [];
      if (row.length) rows.push(row);
    }
    return rows.length ? { inline_keyboard: rows } : null;
  }
  // Câu trả lời lệnh wishlist (mẫu W5), CHỮ THƯỜNG (gửi không parse_mode). d tùy loại.
  // Ngoại lệ từ rc20: opt_reset, opt_notice, opt_state là HTML (main.js gửi với parse_mode HTML cho đúng ba loại này); tên người và tên AW đã escape.
  function wishReply(kind, d) {
    d = isObj(d) ? d : {};
    var who = (isNum(d.w) ? 'W' + d.w + ' · ' : '') + (typeof d.n === 'string' && d.n ? cleanName(d.n).trim() : (isNum(d.o) ? String(d.o) : ''));
    var g = typeof d.g === 'string' && d.g ? ' · ' + cleanName(d.g).trim() + (isNum(d.gr) ? ' (hội hạng ' + d.gr + ')' : '') : '';
    var q = typeof d.q === 'string' ? cleanName(d.q).trim().slice(0, 40) : '';
    if (kind === 'added') return '⭐ Đã thêm ' + who + g + '. Đang tìm AW yêu thích.';
    if (kind === 'exists') return '⭐ ' + who + ' đã có trong wishlist.';
    if (kind === 'muted') return '🔕 Đã tắt nhắc AW này' + (who ? ' của ' + who : '') + ' tới cấp sau (cấp mới tự bật lại).';       // rc17: lời xác nhận nút 🔕
    if (kind === 'muted_again') return '🔕 AW này đã tắt nhắc rồi' + (who ? ' (' + who + ')' : '') + ': tới cấp sau tự bật lại.';
    if (kind === 'removed') return '🚫 Đã loại ' + who + '. Sẽ không đề xuất lại cho tới khi bạn /wish lại tên này.';
    if (kind === 'many') {
      var ms = isArr(d.matches) ? d.matches.filter(isObj) : [], nAll = isNum(d.total) ? d.total : ms.length;
      var out = [isNum(d.exactN) && d.exactN > 1 ? '❓ Có ' + nAll + ' người tên "' + q + '":' : '❓ Không thấy đúng tên "' + q + '". Có ' + nAll + ' tên gần giống:'];
      for (var i = 0; i < ms.length; i++) out.push('   ' + cleanName(String(ms[i].n || '')).trim() + (ms[i].g ? ' · ' + cleanName(String(ms[i].g)).trim() : '') + ' → /' + (d.cmd === 'unwish' ? 'unwish' : (d.cmd === 'wishopt' ? 'wishopt' : 'wish')) + ' ' + ms[i].o + (d.cmd === 'wishopt' ? ' …' : ''));
      return out.join('\n');
    }
    if (kind === 'none') return '❓ Không thấy "' + q + '" trong dữ liệu Survey. Thêm bằng mã người: /wish <mã người>';
    if (kind === 'notin') return '❓ "' + q + '" không có trong wishlist. Xem danh sách: /wish';
    if (kind === 'full') return '⚠️ Wishlist đã tới trần kỹ thuật ' + (isNum(d.max) ? d.max : 1000) + ' người.';
    if (kind === 'usage_unwish') return 'Cách dùng: /unwish <tên> hoặc /unwish W3 (số W trong /wish)';
    if (kind === 'empty') return '⭐ Wishlist đang trống. Thêm người: /wish <tên>, hoặc bấm ➕ trong /cand';
    if (kind === 'nocand') return '🧭 Chưa có ứng viên nào ngoài những người đã ở wishlist hoặc đã bị loại.';
    if (kind === 'mine') return '⚠️ Đó là tài khoản của chính bạn.';
    // ---- rc13
    if (kind === 'addedmany') {      // /wish cand, /wish cand all, nút «Thêm hết bậc A»
      var nA = isNum(d.count) ? d.count : 0, rng = isNum(d.w1) && isNum(d.w2) ? ' (W' + d.w1 + (d.w2 !== d.w1 ? '–W' + d.w2 : '') + ')' : '';
      var s1 = '⭐ Đã thêm ' + nA + ' người' + (d.tierA === true ? ' bậc A' : '') + ' vào wishlist' + rng + '.';
      if (isNum(d.skipped) && d.skipped > 0) s1 += ' Bỏ qua ' + d.skipped + ' người bạn đã loại.';
      if (d.full === true) s1 += ' Wishlist đã tới trần kỹ thuật, số còn lại chưa thêm.';
      var s2 = isNum(d.total) ? 'Wishlist: ' + d.total + ' người' + (isNum(d.e) ? ' · AW còn xa hỏi mỗi ' + secWish(d.e) : '') : '';
      return s2 ? s1 + '\n' + s2 : s1;
    }
    if (kind === 'nocandA') return '🧭 Không còn ứng viên bậc A nào chưa ở wishlist.' + (isNum(d.total) && d.total > 0 ? ' Còn ' + d.total + ' người bậc khác: /wish cand all' : '');
    // rc24 (mẫu tin 5290–5292 gửi 29/11): /myaw off chỉ bỏ AW của người có trong tab list mà không thuộc wishlist. d.count = số AW bỏ khỏi want, d.people = số người đó.
    var myawN = isNum(d.count) && isNum(d.people) ? d.count + ' AW của ' + d.people + ' người' : null;
    if (kind === 'myaw_off') return '<b>🛑 Đã tắt canh AW của người ngoài wishlist</b>' + (myawN ? '\nBỏ: ' + myawN + ' trong tab list' : '') + '\nVẫn quét: wishlist · AW săn · lịch sử · /watch\n↩️ Bật lại: /myaw on';
    if (kind === 'myaw_on') return '<b>✅ Đã bật lại canh mọi AW trong tab list</b>' + (myawN ? '\nThêm lại: ' + myawN + ' ngoài wishlist' : '') + '\n↩️ Tắt: /myaw off';
    // ---- rc14: mức nhắc
    function optText(near, jump, nearOwn, jumpOwn) {
      var a = 'nhắc khi còn thiếu: ' + (isNum(near) && near > 0 ? '≤ ' + near + ' KP' : 'tắt') + (nearOwn === false ? ' (theo mức chung)' : '');
      var b = 'nhắc lại khi được cộng thêm: ' + (isNum(jump) && jump > 0 ? '≥ ' + jump + ' KP' : 'tắt') + (jumpOwn === false ? ' (theo mức chung)' : '');
      return a + ' · ' + b;
    }
    if (kind === 'opt_set') return '⚙️ ' + (who ? who : 'Mức chung') + ': ' + optText(d.near, d.jump, who ? d.nearOwn === true : undefined, who ? d.jumpOwn === true : undefined);
    if (kind === 'opt_state') {
      var ol = ['⚙️ Mức chung: ' + optText(d.near, d.jump)], pp = isArr(d.people) ? d.people.filter(isObj) : [];
      for (var oi = 0; oi < pp.length && oi < 30; oi++) {
        var pe = pp[oi], bits = [];
        if (isNum(pe.on)) bits.push(pe.on > 0 ? 'còn thiếu ≤ ' + pe.on : 'nhắc tắt');
        if (isNum(pe.oj)) bits.push(pe.oj > 0 ? 'nhắc lại ≥ ' + pe.oj : 'nhắc lại tắt');
        ol.push('   ' + (isNum(pe.w) ? 'W' + pe.w + ' · ' : '') + escapeHtml(cleanName(String(pe.n || pe.o || '')).trim()) + ': ' + bits.join(' · '));
      }
      if (pp.length > 30) ol.push('   … và ' + (pp.length - 30) + ' người nữa');
      ol.push('Đặt: /wishopt near 100 · /wishopt jump 50 · /wishopt W3 near 40 · /wishopt W3 clear (0 = tắt)');
      ol.push('Cách nhắc: AW còn thiếu ≤ mức «còn thiếu» thì báo MỘT tin (mỗi cấp); từ đó mỗi lần AW được cộng thêm đủ mức «nhắc lại» thì nhắc một tin (KP cộng dồn, không giới hạn thời gian). Ngoài vùng «còn thiếu» thì im. Bấm 🔕 dưới tin để tắt tới cấp sau.');
      // rc20: dòng cuối = công tắc tin «đổi AW fav» (cờ thiếu = bật)
      ol.push(d.notice === false ? '🔕 Tin đổi AW fav: <b>tắt</b> · bật: <code>/wishopt notice on</code>' : '🔔 Tin đổi AW fav: <b>bật</b> · tắt: <code>/wishopt notice off</code>');
      return ol.join('\n');
    }
    if (kind === 'opt_usage') return 'Cách dùng: /wishopt near <số> · /wishopt jump <số> · /wishopt <tên hoặc W3> near <số> jump <số> · /wishopt <tên hoặc W3> clear. Số từ 0 đến 100000; 0 = tắt. near = nhắc khi còn thiếu ≤ số; jump = nhắc lại mỗi lần được cộng thêm ≥ số (chỉ chạy sau khi đã vào vùng near).';
    // rc19: người đổi AW yêu thích nên mức riêng (/wishopt W3 …) tự bỏ, theo mức chung. d = { w, n, o, from, to (tên AW), on, oj (mức riêng đã bỏ, null nếu không có), gn, gj (mức chung) }. Tin im lặng.
    // rc20: HTML theo mẫu User duyệt (work\C57\cards_v3.json mẫu 1–4, test\golden\rc20_samples.txt): chỉ liệt kê trường đang có mức riêng (near rồi jump); giá trị 0 ghi «tắt»; lệnh đặt lại là MỘT lệnh với số thật.
    if (kind === 'opt_reset') {
      var rNm = typeof d.n === 'string' && d.n ? cleanName(d.n).trim() : '', rOwn = [], rCmd = [], rGen = [];
      var rTgt = isNum(d.w) ? 'W' + d.w : (rNm || (isNum(d.o) ? String(d.o) : ''));       // thiếu số W: dùng tên người (cả tiêu đề lẫn lệnh)
      var rVal = function (x) { return isNum(x) && x > 0 ? String(x) : 'tắt'; };
      if (isNum(d.on)) { rOwn.push('near ' + rVal(d.on)); rGen.push('near ' + rVal(d.gn)); rCmd.push('near ' + d.on); }
      if (isNum(d.oj)) { rOwn.push('jump ' + rVal(d.oj)); rGen.push('jump ' + rVal(d.gj)); rCmd.push('jump ' + d.oj); }
      return '<b>⚙️ ' + escapeHtml(isNum(d.w) && rNm ? rTgt + ' ' + rNm : rTgt) + ' đổi AW fav</b>\n' +
        escapeHtml(cleanName(String(d.from || '')).trim()) + ' → <b>' + escapeHtml(cleanName(String(d.to || '')).trim()) + '</b>\n' +
        '<blockquote>❌ Bỏ mức riêng: ' + rOwn.join(' · ') + '\n✅ Theo mức chung: ' + rGen.join(' · ') + '</blockquote>\n' +
        '↩️ Đặt lại (chạm để chép):\n<code>/wishopt ' + escapeHtml(rTgt) + ' ' + rCmd.join(' ') + '</code>';
    }
    // rc20: trả lời /wishopt notice on | off (cờ toàn cục tin «đổi AW fav»). d = { on: true | false }. Gõ lại khi đã ở trạng thái đó: cùng tin.
    if (kind === 'opt_notice') {
      if (d.on === true) return '<b>🔔 Đã bật tin đổi AW fav</b>\n🔕 Tắt (chạm để chép):\n<code>/wishopt notice off</code>';
      return '<b>🔕 Đã tắt tin đổi AW fav</b>\n<blockquote>Mức riêng vẫn tự về mức chung khi người đó đổi AW fav, chỉ không báo nữa.</blockquote>\n🔔 Bật lại (chạm để chép):\n<code>/wishopt notice on</code>';
    }
    // rc22 (C59a): tự bỏ /watch (HTML, im lặng, không nút; mẫu User duyệt work\C57\cards_v5.json: A1, A2, B). main.js gửi bằng sendText(text, true), cùng đường HTML của opt_reset. Tên người và tên AW đã escape.
    // watch_off_full: d = { w (số W của người có AW này là AW fav HIỆN TẠI; không có = mẫu A2), n (tên người), idx (số thẻ AW, mẫu A2), aw (tên AW), from (cấp cũ), to (cấp mới) }
    if (kind === 'watch_off_full') {
      var fuN = typeof d.n === 'string' && d.n ? escapeHtml(cleanName(d.n).trim()) : '', fuId = isNum(d.w) ? 'W' + d.w : '#' + d.idx;
      return '<b>👁 Bỏ theo dõi sát: ' + fuId + (fuN ? ' ' + fuN : '') + '</b>\n' + escapeHtml(cleanName(String(d.aw || '')).trim()) + ' c' + d.from + ' → <b>đã đầy, lên c' + d.to + '</b>\n<blockquote>AW đã đủ KP nên không canh sát nữa. Scout vẫn canh theo nhịp thường.</blockquote>\n↩️ Theo dõi lại (chạm để chép):\n<code>/watch ' + (isNum(d.w) ? 'W' + d.w : d.idx) + '</code>';
    }
    // watch_off_fav: d = { w (số W), n (tên người), from (tên AW cũ), to (tên AW mới), idx (số thẻ AW cũ) }
    if (kind === 'watch_off_fav') {
      var ffN = typeof d.n === 'string' && d.n ? escapeHtml(cleanName(d.n).trim()) : '';
      return '<b>👁 Bỏ theo dõi sát: ' + 'W' + d.w + (ffN ? ' ' + ffN : '') + '</b>\n' + escapeHtml(cleanName(String(d.from || '')).trim()) + ' → <b>' + escapeHtml(cleanName(String(d.to || '')).trim()) + '</b>\n<blockquote>Người này đổi AW fav nên AW cũ không canh sát nữa.</blockquote>' + '\n👁 Canh sát AW mới (chạm để chép):\n<code>/watch ' + 'W' + d.w + '</code>\n↩️ Canh lại AW cũ:\n<code>/watch ' + d.idx + '</code>';
    }
    if (kind === 'myaw_state') return d.off === true      // rc24 (mẫu tin 5292–5293)
      ? '<b>🛑 /myaw: đang TẮT</b>' + (myawN ? '\nĐang bỏ: ' + myawN + ' trong tab list không thuộc wishlist' : '') + '\n↩️ Bật lại: /myaw on'
      : '<b>✅ /myaw: đang BẬT</b>\nĐang canh mọi AW trong tab list' + (myawN ? '\nTắt sẽ bỏ: ' + myawN + ' ngoài wishlist' : '') + '\n↩️ Tắt: /myaw off';
    return '';
  }

  // Mẫu C (ra-đa, chỉ mới thấy tài khoản dẫn đầu) và mẫu F (cả nhóm đã vào, báo thiệt hại).
  function memberText(m) {
    var f = isNum(m.to) && isNum(m.delta) ? m.to - m.delta : null, n = nm(m.name) || RIVAL_NOUN;
    return n + (f !== null ? ' ' + f + ' → ' + m.to : (isNum(m.delta) ? ' +' + m.delta : ''));
  }

  function buildRivalStrike(card, cfg) {
    var aw = card.aw || {}, st = isObj(card.strike) ? card.strike : {}, ms = isArr(st.members) ? st.members.filter(isObj) : [];
    var staked = card.staked === true, leadOnly = card.leadOnly === true, R = isNum(st.Rafter) ? st.Rafter : null;
    var before = isNum(st.myRankBefore) ? st.myRankBefore : null, after = isNum(st.myRankAfter) ? st.myRankAfter : null;
    var K = isNum(st.K) && st.K > 0 ? st.K : ms.length;
    var head, A, B = [], C = [], D = [], i, hasSalvage = false;
    var nameL = awTitle(aw, false);     // mẫu C, F không in cấp
    if (leadOnly) {
      var lead = null;
      for (i = 0; i < ms.length; i++) if (ms[i].lead === true) { lead = ms[i]; break; }
      lead = lead || ms[0] || null;
      var f0 = lead && isNum(lead.to) && isNum(lead.delta) ? lead.to - lead.delta : null;
      head = headX('🐍', lead ? (nm(lead.name) || RIVAL_NOUN) + ' vừa nạp ' + (f0 !== null ? f0 + ' → ' + lead.to : (isNum(lead.delta) ? '+' + lead.delta : '')) : 'Kẻ cướp vừa ra tay', aw);
      A = [head, nameL];
      B.push('📊 ' + (R !== null ? 'Còn thiếu ' + R + ' · ' : '') + 'tài khoản phụ CHƯA vào');
    } else {
      var dropped = before !== null && after !== null && after > before;
      head = dropped ? headX('🚨', 'Đã bị vượt' + (K > 0 ? ': ' + K + ' tài khoản nạp dồn' : ''), aw)
        : headX('🐍', 'Nhóm vừa nạp dồn' + (K > 0 ? ': ' + K + ' tài khoản' : ''), aw);
      A = [head, nameL];
      if (ms.length) A.push(ms.map(memberText).join(' · '));
      var pos = [];
      if (before !== null && after !== null) pos.push(before === after ? 'vẫn hạng ' + after : 'hạng ' + before + ' → hạng ' + after);
      else if (!staked) pos.push('chưa cọc');
      if (isNum(st.myKp) && st.myKp > 0) pos.push(st.myKp + ' KP');
      if (R !== null) pos.push('còn thiếu ' + R);
      if (pos.length) B.push('👤 Bạn: ' + pos.join(' · '));
      // mẫu F: ✅ phương án tốt nhất còn lại (salvage {x, rank, net}) và ❌ hạng cũ không còn với tới (blocked {rank, need, left}); thiếu thì bỏ dòng
      var sv = isObj(card.salvage) && isNum(card.salvage.x) && card.salvage.x > 0 ? card.salvage : null, bk = isObj(card.blocked) && isNum(card.blocked.rank) && isNum(card.blocked.need) && isNum(card.blocked.left) ? card.blocked : null;
      if (sv) D.push('✅ Nạp +' + sv.x + (isNum(sv.rank) ? ' → lên hạng ' + sv.rank : '') + (isNum(sv.net) && !staked ? ', ' + netText(sv.net) : ''));       // AW đang cọc: không lời/lỗ (C29b lượt 2)
      if (bk) D.push('❌ Hạng ' + bk.rank + ' trở lên: cần +' + bk.need + ', chỉ còn ' + bk.left);
      hasSalvage = sv !== null;
    }
    // dòng ✅: tầng lock nếu có lời, không thì tầng shield (kèm chữ của tầng đó); không có cả hai thì lockNow như cũ (lỗ: dòng ➖ để người dùng tự quyết)
    var en = isObj(card.entry) ? card.entry : null, pl = null;
    if (staked && en && !hasSalvage) {
      // AW ĐANG CỌC (lượt 2): dòng ✅ theo nguyên tắc A2 (không «lời»/«lỗ»); chỉ khi entry ở strike; thêm ⚠️ khi có idle và phần mất > 0
      var spl = en.state === 'strike' ? primaryPlan(en) : null;
      if (spl) {
        var curRank = after !== null ? after : before;
        D.push('✅ Nạp +' + spl.p.x + ' ngay' + stakedRank(spl.p, curRank) + ', ' + TIER_TEXT[spl.kind]);
        var sw = stakedWarn(en, spl, card);
        if (sw) D.push(sw);
      }
    } else if (en && !hasSalvage && en.state !== 'gone' && en.state !== 'locked') {      // có salvage (mẫu F) thì không in thêm dòng ✅ của entry: một thẻ một lời khuyên
      var lk0 = validPlan(en.lockNow), sh0 = validPlan(en.shield);
      if (lk0 && isNum(lk0.net) && lk0.net > 0) pl = { kind: 'lock', p: lk0 };
      else if (sh0) pl = { kind: 'shield', p: sh0 };
      else if (lk0) pl = { kind: 'lock', p: lk0 };
    }
    if (pl) {
      var l = pl.p, net = lockNet(l);
      if (net !== null && net < 0) D.push('➖ ' + (pl.kind === 'shield' ? TIER_TEXT.raceShield : TIER_TEXT.raceLock) + ' đang lỗ ' + (-net) + ': ' + (staked ? 'nạp +' + l.x : 'vào bằng nạp ' + l.x) + lockRank(l) + ', bạn tự quyết');
      else D.push('✅ ' + (staked ? 'Nạp +' + l.x + ' ngay' : 'Vào được: nạp ' + l.x) + lockRank(l) + ', ' + TIER_TEXT[pl.kind] + (net !== null ? ', ' + netText(net) : ''));
    }
    return { blocks: [A, B, C, D], details: [], footer: sourceFooter(card, cfg, []) };
  }

  // Thẻ SCOUT (mẫu E + trả lời /scout).
  var SCOUT_STATE_TEXT = {
    ok: 'chạy bình thường', idle: 'đang nghỉ (chưa có danh sách cần theo dõi)', paused: 'tạm nghỉ vì lỗi',
    need_login: 'cần đăng nhập lại', off: 'đang tắt', stale: 'quét tiếp theo danh sách cũ (Monitor chưa gửi việc mới)'
  };
  var RELAY_MODE_TEXT = { stream: 'luồng', poll: 'hỏi vòng' };

  // đối tượng của nút scout có thể tới dạng đối tượng hoặc chuỗi JSON
  function scoutObj(x) {
    if (typeof x === 'string') { try { x = JSON.parse(x); } catch (e) { return null; } }
    return isObj(x) ? x : null;
  }

  function buildScout(card, cfg, max) {
    var st = card.state, t;
    if (st === 'LOST') {
      var mins = isNum(card.now) && isNum(card.lastSeenTs) ? Math.floor((card.now - card.lastSeenTs) / 60000) : null;
      t = '<b>🛰 Trinh sát mất tín hiệu' + (mins !== null && mins >= 1 ? ' ' + mins + ' phút' : '') + '. Dữ liệu AW giờ chỉ còn từ macro.</b>';
    } else if (st === 'NEED_LOGIN') {
      t = '<b>🛰 Trinh sát cần đăng nhập lại (tài khoản phụ).</b>';
    } else if (st === 'RESUMED') {
      t = '<b>🛰 Trinh sát đã có lại' + (isNum(card.now) ? ' lúc ' + formatTime(card.now, cfg, false) : '') + '. Dữ liệu AW lại có từ trinh sát.</b>';
    } else {
      var ss = card.scoutState, word = typeof ss === 'string' && ss !== '' ? (Object.prototype.hasOwnProperty.call(SCOUT_STATE_TEXT, ss) ? SCOUT_STATE_TEXT[ss] : escapeHtml(ss)) : 'chưa rõ';
      var lines = ['<b>🛰 Trinh sát: ' + word + '</b>'], parts = [];
      if (isNum(card.lastSeenTs)) lines.push('Thấy tín hiệu lần cuối lúc ' + formatTime(card.lastSeenTs, cfg, true) + (isNum(card.now) && card.now >= card.lastSeenTs ? ' (' + ageShort((card.now - card.lastSeenTs) / 1000) + ' trước)' : ''));
      else lines.push('Chưa thấy tín hiệu nào từ trinh sát');
      if (isNum(card.wantN)) parts.push('cần theo dõi ' + card.wantN + ' AW');
      if (isNum(card.seenN)) parts.push('đã có bảng ' + card.seenN + ' AW');
      if (isNum(card.oldestSeenAgeSec)) parts.push('bảng cũ nhất ' + ageShort(card.oldestSeenAgeSec));
      if (parts.length) lines.push('AW: ' + parts.join(' · '));
      // rc10 (C29b): nút scout của AW Scout 0.1.2 có thêm tiers, lag, rate, cfg; thiếu trường nào thì bỏ dòng đó (tương thích 0.1.1)
      var tr = scoutObj(card.tiers), lg = scoutObj(card.lag), sc = scoutObj(card.cfg), pp = [];
      // rc16: AW Scout 0.1.3 gộp vào bậc p1 cả AW «gần vùng» thật, mục có nhịp riêng `e` (eN, wishlist xa) và người cần quét (plN); khi thẻ mang eN và plN thì tách ba phần đó ra
      var splitP1 = isNum(card.eN) && isNum(card.plN);
      if (tr && isNum(tr.p2) && isNum(tr.p1) && isNum(tr.p0)) {
        if (splitP1) {
          lines.push('Nhịp hỏi: ' + ['sát ' + tr.p2 + ' AW', 'gần vùng ' + Math.max(0, tr.p1 - card.eN - card.plN) + ' AW', card.eN > 0 ? 'wishlist xa ' + card.eN + ' AW' : '', card.plN > 0 ? 'quét người ' + card.plN : '', tr.p0 > 0 ? 'thường ' + tr.p0 + ' AW' : ''].filter(Boolean).join(' · '));
        } else lines.push('Nhịp hỏi: sát ' + tr.p2 + ' AW · gần vùng ' + tr.p1 + ' AW · thường ' + tr.p0 + ' AW');
      }
      if (lg && (isNum(lg.p2) || isNum(lg.p1))) lines.push('Chậm nhất so với hạn: ' + [isNum(lg.p2) ? 'sát ' + Math.round(lg.p2) + ' giây' : '', isNum(lg.p1) ? (splitP1 ? 'gần vùng + wishlist + quét người ' : 'gần vùng ') + Math.round(lg.p1) + ' giây' : ''].filter(Boolean).join(' · '));
      if (isNum(card.rate)) lines.push('Đã hỏi ' + card.rate + ' lần trong 60 phút qua');
      if (sc) {
        if (isNum(sc.hotSec)) pp.push('sát ' + sc.hotSec + ' giây');
        if (isNum(sc.watchSec)) pp.push('gần vùng ' + sc.watchSec + ' giây');
        if (isNum(sc.baseSec)) pp.push('thường ' + sc.baseSec + ' giây');
        if (isNum(sc.perHour)) pp.push('tối đa ' + sc.perHour + ' lần mỗi giờ');
        if (pp.length) lines.push('Cấu hình: ' + pp.join(' · '));
      }
      if (typeof card.errKind === 'string' && card.errKind !== '') lines.push('Lỗi gần nhất: ' + escapeHtml(cleanName(card.errKind).trim()));
      var foot = [];
      if (typeof card.ver === 'string' && card.ver !== '') foot.push('bản ' + escapeHtml(cleanName(card.ver).trim()));
      if (typeof card.relayMode === 'string' && card.relayMode !== '') foot.push('kênh ' + (Object.prototype.hasOwnProperty.call(RELAY_MODE_TEXT, card.relayMode) ? RELAY_MODE_TEXT[card.relayMode] : escapeHtml(cleanName(card.relayMode).trim())));
      if (foot.length) lines.push('<i>' + foot.join(' · ') + '</i>');
      t = lines.join('\n');
    }
    return hardCut(t, max);
  }

  // Dòng một AW trong danh sách săn (HUNT_LIST và mục «Có thể săn» của BOARD).
  var HUNT_STATE_TEXT = {
    strike: 'ra tay được', race: 'đã trong vùng, chưa đáng vào', ready: 'vào được, chưa gấp', wait: 'chưa tới lúc', gone: 'đã xong', locked: 'đã giữ chắc',
    shielded: 'đã an toàn trước người mới', exposed: 'chưa có cách chặn người mới'
  };

  function huntRow(it) {
    var p = [tagOf(it.idx, it.w) + (isNum(it.R) ? ' còn ' + it.R + (isNum(it.Q) && it.Q > 0 ? ' (' + Math.round(100 * it.R / it.Q) + '%)' : '') : ' chưa rõ còn thiếu')];
    if (typeof it.state === 'string' && Object.prototype.hasOwnProperty.call(HUNT_STATE_TEXT, it.state)) p.push(HUNT_STATE_TEXT[it.state]);
    // phương án của tầng đang chọn: it.opt {tier, x, rank, total, net}; chữ theo TIER_TEXT (tier lạ hoặc thiếu = lock); thiếu opt thì bỏ phần này
    var l = validPlan(it.opt);
    if (l) p.push('nạp ' + l.x + lockRank(l) + ', ' + (l.tier === 'shield' ? TIER_TEXT.shield : TIER_TEXT.lock) + (lockNet(l) !== null ? ', ' + netText(lockNet(l)) : ''));
    if (it.p === 1) p.push('theo dõi sát');
    if (isNum(it.lastBoardAgeSec)) p.push('bảng ' + ageShort(it.lastBoardAgeSec) + ' trước');
    var o = nm(it.ownerName);
    if (o) p.push(o);
    return p.join(' · ');
  }

  // Mục «Có thể săn» trên bảng tổng hợp: tiêu đề + tối đa kept dòng + «…còn N AW».
  function huntSection(hunt, rows, kept) {
    var total = isNum(hunt.total) && hunt.total >= rows.length ? hunt.total : rows.length;
    var out = ['<b>🎯 Có thể săn (' + total + ')</b> — chưa cọc'].concat(rows.slice(0, kept));
    if (kept < rows.length) out.push('…còn ' + (rows.length - kept) + ' AW');
    return out;
  }

  // ---- rc16: thẻ /hunt theo «KIỂU C» (User chốt 25/11 sau khi xem thẻ mẫu thật trên Telegram, work\C45\samples_b.txt): AW gom theo việc cần làm; mỗi nhóm một dòng
  // tiêu đề IN ĐẬM NGOÀI khối rồi MỘT khối <pre>; mỗi AW một đoạn (cách nhau một dòng trống), biểu tượng chỉ ở dòng đầu, tên không bị cắt. 10 AW một trang («/hunt 2»).
  // Tin tổng của trần chuông (bellN) và mục «Có thể săn» của BOARD giữ dòng cũ (huntRow, buildHuntListLegacy).
  var HUNT_PER_PAGE = 10;
  var HUNT_GROUPS = ['RA TAY ĐƯỢC', 'TRONG VÙNG, CHƯA VÀO', 'VÀO ĐƯỢC, CHƯA GẤP', 'CHƯA CHẶN ĐƯỢC NGƯỜI MỚI', 'CHƯA TỚI LÚC', 'ĐÃ XONG PHẦN MÌNH'];
  var HUNT_GROUP_OF = { strike: 0, race: 1, ready: 2, exposed: 3, wait: 4, locked: 5, shielded: 5, gone: 5 };       // trạng thái lạ hoặc thiếu = nhóm «CHƯA TỚI LÚC»
  var HUNT_ICON = { strike: '🎯', race: '🏁', ready: '✅', exposed: '⚠️', wait: '⏳', locked: '🔒', shielded: '🛡', gone: '💨' };
  var HUNT_HINT = '<i>/watch 12 hoặc /watch W3: theo dõi sát\n/unwatch 12: bỏ · /watch: xem danh sách</i>';
  var WATCH_HINT = '<i>/watch 12 hoặc /watch W3: thêm\n/unwatch 12: bỏ</i>';

  function hasKey(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  function huntGroupOf(it) { return hasKey(HUNT_GROUP_OF, it.state) ? HUNT_GROUP_OF[it.state] : 4; }
  function huntRatio(it) { return isNum(it.R) && isNum(it.Q) && it.Q > 0 ? it.R / it.Q : null; }
  // Dòng 1: biểu tượng + số (#12 hoặc W3) + « · » + tên chủ. Chưa biết còn thiếu bao nhiêu mà chưa có trạng thái nào khác ngoài «chưa tới lúc» thì biểu tượng là ❓.
  function huntEntryHead(it, g) {
    var icon = g === 4 && !isNum(it.R) ? '❓' : HUNT_ICON[hasKey(HUNT_ICON, it.state) ? it.state : 'wait'], o = nm(it.ownerName);
    return icon + ' ' + tagOf(it.idx, it.w) + (o ? ' · ' + o : '');
  }
  // Dòng 2: tên AW + « c» + cấp; thiếu phần nào thì bỏ phần đó.
  function huntEntryAw(it) { var n = nm(it.awName); return n + (isNum(it.lvl) ? (n ? ' ' : '') + 'c' + it.lvl : ''); }
  // Dòng 3: thanh 10 ô (theo T/Q) + « còn R (x%)», x = làm tròn 100·R/Q; không biết R thì «chưa rõ còn thiếu»; biết R mà không biết Q thì «còn R» (không thanh).
  function huntEntryKp(it) {
    if (!isNum(it.R)) return 'chưa rõ còn thiếu';
    if (!(isNum(it.Q) && it.Q > 0)) return 'còn ' + it.R;
    return bar(isNum(it.T) ? it.T : it.Q - it.R, it.Q) + ' còn ' + it.R + ' (' + Math.round(100 * it.R / it.Q) + '%)';
  }
  // Dòng 4: «Nạp X → hạng k · lời +N» khi có phương án hợp lệ (cùng validPlan / lockRank / netText như thẻ cũ).
  function huntEntryPlan(it) {
    var l = validPlan(it.opt);
    return l ? 'Nạp ' + l.x + lockRank(l) + (lockNet(l) !== null ? ' · ' + netText(lockNet(l)) : '') : '';
  }
  // Dòng 5: «sát» (it.sat, User đánh dấu hoặc không: «sát (tự lên)» khi không có dấu của User), «đánh dấu, tràn» (User đánh dấu mà không ở bậc sát), rồi «bảng N giây».
  function huntEntryStatus(it) {
    var s = [], user = it.p === 1;
    if (it.sat === true) s.push(user ? 'sát' : 'sát (tự lên)');
    else if (user) s.push('đánh dấu, tràn');
    if (isNum(it.lastBoardAgeSec)) s.push('bảng ' + ageShort(it.lastBoardAgeSec));
    return s.join(' · ');
  }
  function huntEntry(it, g) { return cellBlock([huntEntryHead(it, g), huntEntryAw(it), huntEntryKp(it), huntEntryPlan(it), huntEntryStatus(it), itemNote(it)]); }
  // Thứ tự: nhóm, rồi R/Q tăng dần (chưa biết R/Q xếp cuối), hòa thì R nhỏ trước, rồi số hiệu (chuỗi), rồi thứ tự gốc.
  function huntSorted(items) {
    var rows = items.map(function (it, i) { return { it: it, i: i, g: huntGroupOf(it), ratio: huntRatio(it), tag: tagOf(it.idx, it.w) }; });
    rows.sort(function (a, b) {
      if (a.g !== b.g) return a.g - b.g;
      var ra = a.ratio === null ? Infinity : a.ratio, rb = b.ratio === null ? Infinity : b.ratio;
      if (ra !== rb) return ra < rb ? -1 : 1;
      var xa = isNum(a.it.R) ? a.it.R : Infinity, xb = isNum(b.it.R) ? b.it.R : Infinity;
      if (xa !== xb) return xa < xb ? -1 : 1;
      if (a.tag !== b.tag) return a.tag < b.tag ? -1 : 1;
      return a.i - b.i;
    });
    return rows;
  }
  // Các nhóm của MỘT trang (rows đã xếp): dòng tiêu đề đậm «TÊN (n)» (n = số AW của nhóm trên trang này) rồi khối <pre>.
  function huntGroupsText(rows) {
    var out = [], i = 0;
    while (i < rows.length) {
      var g = rows[i].g, blocks = [];
      while (i < rows.length && rows[i].g === g) { blocks.push(huntEntry(rows[i].it, g)); i++; }
      out.push('<b>' + HUNT_GROUPS[g] + ' (' + blocks.length + ')</b>', '<pre>' + blocks.join('\n\n') + '</pre>');
    }
    return out;
  }

  function buildHuntList(card, cfg, max) {
    if (isNum(card.bellN) && card.bellN > 0 && Math.floor(card.bellN) === card.bellN) return buildHuntListLegacy(card, cfg, max);
    var items = isArr(card.items) ? card.items.filter(isObj) : [];
    var total = isNum(card.total) && card.total >= items.length ? card.total : items.length;
    var pages = Math.max(1, Math.ceil(items.length / HUNT_PER_PAGE)), page = isNum(card.page) && card.page >= 1 ? Math.min(pages, Math.floor(card.page)) : 1;
    var title = total > 0 ? '<b>🎯 Đang săn ' + total + ' AW' + (isNum(card.cap) ? ' (tối đa ' + card.cap + ')' : '') + '</b>' + (pages > 1 ? ' · trang ' + page + '/' + pages : '') : '<b>🎯 Chưa có AW nào để săn</b>';
    var rows = huntSorted(items).slice((page - 1) * HUNT_PER_PAGE, page * HUNT_PER_PAGE), tail = [];
    if (page < pages) tail.push('<i>Trang sau: /hunt ' + (page + 1) + '</i>');
    tail.push(HUNT_HINT);
    var n = rows.length, t;
    for (;;) {       // vượt max: bỏ bớt AW cuối trang (không cắt giữa phần của một AW) và ghi số AW bị bỏ
      var parts = [title].concat(huntGroupsText(rows.slice(0, n)));
      if (n < rows.length) parts.push('<i>… còn ' + (rows.length - n) + ' AW không vừa tin này</i>');
      t = parts.concat(tail).join('\n');
      if (t.length <= max || n === 0) break;
      n--;
    }
    return hardCut(t, max);
  }

  // ---- rc16: thẻ WATCH_LIST (lệnh /watch không đối số): các chỗ «sát» đang dùng (theo thứ tự trong want) rồi các AW User đánh dấu mà bị tràn sang «gần vùng».
  // Mỗi AW: ba dòng như /hunt, dòng 4 = trạng thái bằng chữ + phương án ngắn, dòng 5 = «Đang sát (H giây) · bạn đánh dấu|tự lên» hoặc «Tràn, đang gần vùng (W giây)».
  function watchEntry(it, card) {
    var g = huntGroupOf(it), word = hasKey(HUNT_STATE_TEXT, it.state) && it.state !== 'wait' ? HUNT_STATE_TEXT[it.state] : '', l = validPlan(it.opt);
    var s4 = [word, l ? 'nạp ' + l.x + lockRank(l) : ''].filter(Boolean).join(' · ');
    var sec = function (v) { return isNum(v) ? ' (' + v + ' giây)' : ''; };
    return cellBlock([huntEntryHead(it, g), huntEntryAw(it), huntEntryKp(it), s4.charAt(0).toUpperCase() + s4.slice(1),
      it.sat === true ? 'Đang sát' + sec(card.hotSec) + ' · ' + (it.p === 1 ? 'bạn đánh dấu' : 'tự lên') : 'Tràn, đang gần vùng' + sec(card.watchSec), itemNote(it)]);
  }
  function buildWatchList(card, cfg, max) {
    var items = isArr(card.items) ? card.items.filter(isObj) : [];
    if (!items.length) return hardCut('Chưa đánh dấu AW nào. Gõ /watch 12 hoặc /watch W3 để theo dõi sát.', max);
    var sat = items.filter(function (it) { return it.sat === true; }), spill = items.filter(function (it) { return it.sat !== true; });
    var nUserSat = sat.filter(function (it) { return it.p === 1; }).length, nAuto = sat.length - nUserSat, nUser = nUserSat + spill.length, ps = [];
    if (nUser > 0) ps.push('bạn đánh dấu ' + nUser);
    if (nAuto > 0) ps.push('tự lên ' + nAuto);
    if (spill.length > 0) ps.push('tràn ' + spill.length);
    var head = '<b>👁 Theo dõi sát: ' + sat.length + (isNum(card.maxP2) ? '/' + card.maxP2 : '') + ' chỗ</b>' + (ps.length ? ' · ' + ps.join(' · ') : '');
    return cellCard(head, sat.concat(spill).map(function (it) { return watchEntry(it, card); }), [WATCH_HINT], max, 'AW');
  }

  function buildHuntListLegacy(card, cfg, max) {
    var items = isArr(card.items) ? card.items.filter(isObj) : [];
    var total = isNum(card.total) && card.total >= items.length ? card.total : items.length;
    var title = total > 0 ? '<b>🎯 Đang săn ' + total + ' AW' + (isNum(card.cap) ? ' (tối đa ' + card.cap + ')' : '') + '</b>' : '<b>🎯 Chưa có AW nào để săn</b>';
    // rc10 (C29b): tin tổng của trần chuông (card.bellN = số AW bị hạ chuông, nguyên > 0): «🎯 Có N AW đang ở điểm ra tay, xem /hunt»
    if (isNum(card.bellN) && card.bellN > 0 && Math.floor(card.bellN) === card.bellN) title = '<b>🎯 Có ' + card.bellN + ' AW đang ở điểm ra tay, xem /hunt</b>';
    var rows = items.map(huntRow);
    var hint = '<i>Gõ /watch 12 (hoặc /watch W3) để theo dõi sát, /unwatch để bỏ</i>';       // rc15: nhận cả số W của người trong wishlist
    function build(n) {
      var body = rows.slice(0, n);
      if (n < rows.length) body.push('…còn ' + (rows.length - n) + ' AW');
      return title + (body.length ? '\n\n' + body.join('\n') : '') + '\n\n' + hint;
    }
    var n = rows.length, t = build(n);
    while (t.length > max && n > 0) { n--; t = build(n); }
    return hardCut(t, max);
  }

  // Thẻ RIVAL_PROFILE (mẫu D). Phần «→ vùng báo động ≤ 18%» BỎ: thẻ chưa có trường chứa fracZone (mục 15.5).
  function pct(f) { return Math.round(100 * f); }

  function buildRivalProfile(card, cfg, max) {
    var stats = isObj(card.stats) ? card.stats : null, recent = isArr(card.recent) ? card.recent.filter(isObj) : [];
    var i, j, who = null;
    var names = {}, order = [], leadIds = {}, leadName = null;
    for (i = 0; i < recent.length; i++) {
      var ms = isArr(recent[i].members) ? recent[i].members.filter(isObj) : [];
      for (j = 0; j < ms.length; j++) {
        var key = (isNum(ms[j].id) || typeof ms[j].id === 'string') ? String(ms[j].id) : null;
        if (key === null) continue;
        if (typeof ms[j].name === 'string' && ms[j].name.trim() !== '' && !names[key]) names[key] = ms[j].name;
        if (order.indexOf(key) < 0) order.push(key);
        if (ms[j].lead === true) { leadIds[key] = true; if (leadName === null && names[key]) leadName = names[key]; }
      }
    }
    // tên: card.names {id: tên} (policy cấp) trước, thiếu thì tên trong recent; tên kẻ cướp: rivalName, leadName, rồi thành viên lead trong recent
    var cardNames = isObj(card.names) ? card.names : {};
    function nameById(id) {
      var n = Object.prototype.hasOwnProperty.call(cardNames, id) ? cardNames[id] : null;
      return typeof n === 'string' && n.trim() !== '' ? n : (names[id] || null);
    }
    var cl = typeof card.leadName === 'string' && card.leadName.trim() !== '' ? card.leadName : null;
    if (cl !== null) leadName = cl;
    if (typeof card.rivalName === 'string' && card.rivalName.trim() !== '') who = card.rivalName;
    else who = leadName;
    var whoT = who !== null ? nm(who) : RIVAL_NOUN;
    if (!stats || !isNum(stats.n) || stats.n <= 0) return hardCut('<b>🐍 Hồ sơ ' + whoT + ' · chưa ghi cú nào</b>', max);
    var lines = ['<b>🐍 Hồ sơ ' + whoT + ' · ' + stats.n + ' cú đã ghi</b>'];
    if (isNum(stats.fracMax)) {
      var hi = pct(stats.fracMax), lo = null;
      if (recent.length >= stats.n) {      // các cú gần nhất phủ hết hồ sơ thì biết cả mức thấp nhất
        lo = Infinity;
        for (i = 0; i < recent.length; i++) lo = isNum(recent[i].frac) ? Math.min(lo, pct(recent[i].frac)) : NaN;
        if (!isFinite(lo)) lo = null;
      }
      lines.push('Ra tay khi còn thiếu: ' + (lo === null ? 'tới ' + hi + '%' : (lo < hi ? lo + '–' + hi + '%' : hi + '%')) + (isObj(card.zone) && isNum(card.zone.fracZone) ? ' → vùng báo động ≤ ' + pct(card.zone.fracZone) + '%' : ''));
    } else if (isObj(card.zone) && isNum(card.zone.fracZone)) {
      lines.push('Vùng báo động: ≤ ' + pct(card.zone.fracZone) + '%');
    }
    var counts = isObj(stats.members) ? stats.members : {}, comp = [];
    for (var id in counts) {
      if (!Object.prototype.hasOwnProperty.call(counts, id) || !isNum(counts[id]) || counts[id] <= 0) continue;
      var idName = nameById(id);
      if (leadIds[id] || (leadName !== null && idName === leadName)) continue;
      var pos = order.indexOf(id);
      comp.push({ id: id, name: idName ? nm(idName) : escapeHtml(id), n: counts[id], pos: pos < 0 ? 1e9 : pos });
    }
    comp.sort(function (a, b) { return b.n - a.n || a.pos - b.pos || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)); });
    if (comp.length) lines.push('Đi cùng: ' + comp.map(function (c) { return c.name + ' ×' + c.n; }).join(' · '));
    var kb = isArr(stats.kByDeposit) ? stats.kByDeposit.filter(function (x) { return isObj(x) && isNum(x.maxDelta) && isNum(x.K); }) : [];
    kb = kb.slice().sort(function (a, b) { return b.maxDelta - a.maxDelta; });
    if (kb.length) {
      lines.push(kb.map(function (x, k) {
        var add = Math.max(0, x.K - 1);
        return k === 0 ? 'Nạp tới ~' + x.maxDelta + ': thêm ' + add + ' tài khoản' : 'nạp tới ~' + x.maxDelta + ': thêm ' + add;
      }).join(' · '));
    }
    var g = isObj(stats.gapsMs) ? stats.gapsMs : null;
    if (g && isNum(g.n) && g.n > 0 && (isNum(g.medianOfMax) || isNum(g.minOfMax))) {
      var gp = [];
      if (isNum(g.medianOfMax)) gp.push('thường ≤ ' + ageShort(g.medianOfMax / 1000, true));
      if (isNum(g.minOfMax)) gp.push('có lần ≤ ' + ageShort(g.minOfMax / 1000, true));
      lines.push('Khe hở ' + whoT + ' → tài khoản phụ: ' + gp.join(' · '));
    } else {
      lines.push('Khe hở ' + whoT + ' → tài khoản phụ: chưa đo được');
    }
    return hardCut(lines.join('\n'), max);
  }

  // Nút bật/tắt theo dõi: bấm xong đổi đúng nút đó sang nút ngược lại (cùng idx), các nút khác giữ nguyên. null khi không thấy nút.
  function pressedWatch(markup, mark) {
    var other = mark.code === 'watch' ? 'unwatch' : 'watch', rows = [], found = false;
    for (var i = 0; i < markup.inline_keyboard.length; i++) {
      var row = markup.inline_keyboard[i], out = [];
      if (!isArr(row)) return null;
      for (var j = 0; j < row.length; j++) {
        var b = row[j];
        if (!isObj(b) || typeof b.text !== 'string' || typeof b.callback_data !== 'string') return null;
        var m = /^a:(watch|unwatch):(\d+)$/.exec(b.callback_data);
        if (m && m[1] === mark.code) { found = true; out.push({ text: BUTTONS[other], callback_data: 'a:' + other + ':' + m[2] }); }
        else out.push({ text: b.text, callback_data: b.callback_data });
      }
      rows.push(out);
    }
    return found ? { inline_keyboard: rows } : null;
  }

  // ------------------------------------------------------------------ rc18: note về người chơi (/note, /unnote) và thẻ /aw
  // Chữ theo thẻ MẪU User duyệt 26/11 (work\C51\samples.txt). Hai loại thẻ mới: NOTE (mọi câu trả lời của /note, /unnote và các câu lỗi của /aw) và AWINFO (thẻ thông tin của một AW).
  // Dòng 📝 của thẻ AW mà CHỦ AW có note: card.aw.note (main gắn ở MỘT chỗ, noteTagCard); đứng ngay trên dòng chân nghiêng (footerLine). Thẻ danh sách: it.note, một dòng ngắn cuối phần của người đó.
  var NOTE_SHOW_MAX = 200;          // chỉ để in «n/200 ký tự»; giới hạn thật ở AWWish.NOTE_MAX
  var NOTE_ITEM_MAX = 60;           // dòng 📝 trong thẻ danh sách cắt còn ngần này ký tự (kèm «…»)
  var NOTE_PAGE_PER = 10, NOTE_PAGE_CHARS = 3300;
  var AW_OTHERS_MAX = 6;
  var AW_SRC_NAME = { scout: 'trinh sát', monitor: 'Monitor', survey: 'Survey' };

  function noteLine(card) {
    var n = isObj(card) && isObj(card.aw) && typeof card.aw.note === 'string' ? nm(card.aw.note) : '';
    return n ? '📝 ' + n : '';
  }
  function itemNote(it) {
    var s = isObj(it) && typeof it.note === 'string' ? cleanName(it.note).trim() : '';
    if (!s) return '';
    var a = cpSplit(s);
    if (a.length > NOTE_ITEM_MAX) s = a.slice(0, NOTE_ITEM_MAX - 1).join('') + '…';
    return '📝 ' + escapeHtml(s);
  }
  // «W3 · Tên A» | «Tên B» | «W3» | «ID 3000456»
  function noteWho(d) {
    var name = nm(d.name), lab = typeof d.label === 'string' ? nm(d.label) : '';
    if (lab && name) return lab + ' · ' + name;
    return lab || name || (isNum(d.o) ? 'ID ' + d.o : 'người chơi');
  }
  function noteRefOf(d) { var r = typeof d.ref === 'string' ? nm(d.ref) : ''; return r || (typeof d.label === 'string' && d.label ? nm(d.label) : (isNum(d.o) ? String(d.o) : '?')); }
  function noteQ(q) { return nm(typeof q === 'string' ? cpSplit(cleanName(q).trim()).slice(0, 40).join('') : ''); }
  function similarText(sim) {
    var a = (isArr(sim) ? sim : []).filter(isObj).slice(0, 3).map(function (p) { return noteWho(p); });
    return a.length ? '<i>Gần giống: ' + a.join(', ') + '</i>' : '';
  }
  function noteListBlock(it, cfg) {
    var st = isNum(it.ts) ? dayMonth(it.ts, cfg, true) : '';
    return '📝 ' + noteWho(it) + '\n' + nm(it.text) + (st ? '\nghi ' + st : '');
  }
  // Chia trang theo ký tự: tối đa NOTE_PAGE_PER người VÀ khối <pre> không quá NOTE_PAGE_CHARS ký tự (note dài tới 200 ký tự nên 10 người có thể không vừa một tin).
  function notePages(blocks) {
    var pages = [], cur = [], len = 0;
    for (var i = 0; i < blocks.length; i++) {
      var add = blocks[i].length + (cur.length ? 2 : 0);
      if (cur.length && (cur.length >= NOTE_PAGE_PER || len + add > NOTE_PAGE_CHARS)) { pages.push(cur); cur = []; len = 0; add = blocks[i].length; }
      cur.push(blocks[i]); len += add;
    }
    if (cur.length) pages.push(cur);
    return pages;
  }
  function buildNote(card, cfg, max) {
    var k = card.kind, L = [], who = noteWho(card), ref = noteRefOf(card), txt = nm(card.text), stamp = isNum(card.ts) ? dayMonth(card.ts, cfg, true) : '', i;
    // rc19: lý do đúng (card.why: 'net' = mất mạng / quá giờ, 'rej' + card.status = server từ chối, còn lại chưa rõ) và «Monitor sẽ tự thử lại.»
    var localLine = '<i>Mới lưu trong máy, chưa lên server (' + (card.why === 'net' ? 'mất mạng hoặc chậm' : (card.why === 'rej' && isNum(card.status) ? 'server từ chối, mã ' + card.status : 'chưa rõ lý do')) + '). Monitor sẽ tự thử lại.</i>';
    var cmd = card.cmd === 'aw' ? '/aw' : (card.cmd === 'unnote' ? '/unnote' : '/note');
    if (k === 'SET') {
      var prev = typeof card.prev === 'string' && card.prev ? card.prev : null;
      L.push('<b>📝 ' + (prev !== null ? 'Đã thay note của ' : 'Đã ghi note cho ') + who + '</b>', txt);
      if (prev !== null) L.push('<i>Note cũ: ' + nm(prev) + '</i>');
      L.push(card.saved === 'server' ? '<i>Lưu trên server · ' + stamp + (isNum(card.len) ? ' · ' + card.len + '/' + NOTE_SHOW_MAX + ' ký tự' : '') + '</i>' : localLine);
    } else if (k === 'LIST') {
      var items = (isArr(card.items) ? card.items : []).filter(isObj);
      if (!items.length) return hardCut('Chưa có note nào. Ghi note: /note W3 chữ (hoặc /note #12 chữ, /note Tên chữ).', max);
      var pgs = notePages(items.map(function (it) { return noteListBlock(it, cfg); })), pc = pgs.length, pg = isNum(card.page) && card.page >= 1 ? Math.min(pc, Math.floor(card.page)) : 1;
      L.push('<b>📝 Note người chơi · ' + items.length + ' người</b>' + (pc > 1 ? ' (trang ' + pg + '/' + pc + ')' : ''));
      L.push('<pre>' + pgs[pg - 1].join('\n\n') + '</pre>');
      if (pg < pc) L.push('<i>Trang sau: /note ' + (pg + 1) + '</i>');
      L.push('<i>/note W3: xem · /note W3 chữ: ghi hoặc đổi · /unnote W3: xóa</i>');
    } else if (k === 'VIEW') {
      L.push('<b>📝 ' + who + '</b>', txt, '<i>' + (stamp ? 'ghi ' + stamp + ' · ' : '') + '/note ' + ref + ' chữ: đổi · /unnote ' + ref + ': xóa</i>');
    } else if (k === 'EMPTY') {
      L.push(who + ' chưa có note. Gõ /note ' + ref + ' chữ để ghi.');
    } else if (k === 'UNSET') {
      L.push('<b>🗑 Đã xóa note của ' + who + '</b>', '<i>Note cũ: ' + nm(card.prev) + '</i>', '<i>Ghi lại: /note ' + ref + ' ' + nm(card.prev) + '</i>');
      if (card.saved !== 'server') L.push(localLine);
    } else if (k === 'UNSET_NONE') {
      L.push(who + ' không có note nào để xóa.');
    } else if (k === 'LONG') {
      L.push('Note dài ' + (isNum(card.len) ? card.len : '?') + ' ký tự, tối đa ' + NOTE_SHOW_MAX + '. Rút ngắn rồi gõ lại.');
    } else if (k === 'NOTFOUND') {
      var q = noteQ(card.q);
      if (cmd === '/aw') L.push('Không thấy «' + q + '» trong wishlist, danh sách săn hay các bảng đã thấy.', 'Thử: /aw W3 · /aw #12 · /aw tên (gõ một phần tên cũng được).');
      else L.push('Không thấy người chơi «' + q + '» trong wishlist, danh sách săn hay các bảng đã thấy.', 'Thử: ' + cmd + ' W3 · ' + cmd + ' #12 · hoặc gõ đúng tên (không phân biệt hoa thường).');
      var sm = similarText(card.similar);
      if (sm) L.push(sm);
    } else if (k === 'MANY') {
      var ms = (isArr(card.items) ? card.items : []).filter(isObj), total = isNum(card.total) && card.total >= ms.length ? card.total : ms.length, blocks = [];
      var tail = card.text ? ' ' + nm(card.text) : '';
      for (i = 0; i < ms.length; i++) {
        var m = ms[i], gl = guildText(m.g, m.gr, true), cr = noteRefOf(m);
        blocks.push(cellBlock([(i + 1) + ' · ' + noteWho(m), gl, cmd + ' ' + cr + tail]));
      }
      L.push('<b>«' + noteQ(card.q) + '» có ' + total + ' người, chọn một:</b>', '<pre>' + blocks.join('\n\n') + '</pre>');
      if (total > ms.length) L.push('<i>… còn ' + (total - ms.length) + ' người nữa: gõ tên đầy đủ hơn.</i>');
      L.push('<i>Người không có W hay #: gõ ' + cmd + ' 3000456' + (cmd === '/note' ? ' chữ' : '') + ' (mã người chơi).</i>');
    } else if (k === 'NOAW') {
      L.push('<b>🔎 ' + who + '</b>', 'Chưa có số liệu AW nào của người này (Monitor chưa thấy bảng điểm, Survey chưa đề xuất).');
    } else {       // USAGE
      if (cmd === '/aw') L.push('Cách dùng: /aw W3 · /aw #12 (AW số 12) · /aw Tên (gõ một phần tên cũng được) · /aw 3000456 (mã người chơi).');
      else if (card.sub === 'unnote') L.push('Cách dùng: /unnote W3 · /unnote #12 · /unnote Tên · /unnote 3000456 (mã người chơi).');
      else L.push('Cách dùng: /note W3 chữ · /note #12 chữ (chủ của AW số 12) · /note Tên chữ · /note 3000456 chữ (mã người chơi). Không có chữ: xem. /note một mình: danh sách. /unnote W3: xóa.');
    }
    return hardCut(L.join('\n'), max);
  }

  // Bảng góp của thẻ /aw: cùng cột và hàm của thẻ AW thật (rankRowLine, chestCell, cutName). Người chơi theo hạng 1..S (+ dòng «bạn» ngoài S); CHỦ AW không chiếm hạng nên dòng
  // «chủ» chèn theo vị trí KP, ô hạng để trống, cột rương «-». Dấu: « <<» sau tên của bạn, « ⚔» đối thủ, « chủ».
  function awTableLines(card) {
    if (!isObj(card.ranking)) return null;
    var rows = isObj(card.ranking) && isArr(card.ranking.rows) ? card.ranking.rows.filter(isObj) : [], S = isNum(card.S) ? card.S : 0, V = isArr(card.V) ? card.V : null, cells = [], i;
    var byRank = {}, extra = [], k;
    for (i = 0; i < rows.length; i++) {
      var r = rows[i], mark = r.me === true ? RANK_ME_MARK : '';
      var cell = { rank: r.rank, name: cleanName(typeof r.name === 'string' ? r.name : ''), mark: mark, kp: String(isNum(r.kp) ? r.kp : 0), chest: chestCell(S, V, card.chests, r.rank), tail: r.rival === true ? ' ⚔' : '', kpn: isNum(r.kp) ? r.kp : 0 };
      if (isNum(r.rank) && r.rank >= 1 && r.rank <= S) byRank[r.rank] = cell; else extra.push(cell);
    }
    // hạng rương 1..S: người giữ hạng, hoặc dòng trống «---» như thẻ AW thật (rương chưa ai nhận); rồi dòng «bạn» / đối thủ ngoài S
    for (k = 1; V && k <= S && k <= V.length - 1; k++) cells.push(byRank[k] || { rank: k, name: RANK_EMPTY, mark: '', kp: RANK_DASH, chest: chestCell(S, V, card.chests, k), tail: '', kpn: -1 });
    cells = cells.concat(extra);
    if (isNum(card.ownerKp) && card.ownerKp > 0) {
      var at = cells.length;
      for (i = 0; i < cells.length; i++) if (cells[i].kpn < card.ownerKp) { at = i; break; }
      cells.splice(at, 0, { rank: '', name: cleanName(typeof card.aw.ownerName === 'string' ? card.aw.ownerName : ''), mark: '', kp: String(card.ownerKp), chest: RANK_DASH, tail: ' chủ', kpn: card.ownerKp });
    }
    if (!cells.length) return null;
    var W = 0, lines = [];
    for (i = 0; i < cells.length; i++) { cells[i].name = cutName(cells[i].name, Math.max(3, RANK_NAME_MAX - textW(cells[i].mark))) + cells[i].mark; W = Math.max(W, textW(cells[i].name)); }
    for (i = 0; i < cells.length; i++) lines.push(escapeHtml(rankRowLine(cells[i], W)));
    return lines;
  }
  function freeText(free) {
    var f = isArr(free) ? free.filter(isNum).sort(function (a, b) { return a - b; }) : [];
    if (!f.length) return '';
    var contiguous = f[f.length - 1] - f[0] === f.length - 1;
    return 'rương trống: hạng ' + (f.length === 1 ? f[0] : (contiguous ? f[0] + '–' + f[f.length - 1] : f.join(', ')));
  }
  function rivalLine(rv) {
    var gap = isNum(rv.gap) ? (rv.gap > 0 ? ', hơn bạn ' + rv.gap : (rv.gap < 0 ? ', kém bạn ' + (-rv.gap) : ', ngang bạn')) : '';
    return '🐍 ' + (nm(rv.name) || RIVAL_NOUN) + ': hạng ' + rv.rank + ' · ' + rv.kp + ' KP' + gap;
  }
  function awProgressLine(T, Q, R) {
    if (isNum(T) && isNum(Q) && Q > 0) {
      var left = isNum(R) ? R : Math.max(0, Q - T);
      return bar(T, Q) + ' ' + pair(T, Q) + ' - Còn ' + left + ' (' + Math.round(100 * left / Q) + '%)';
    }
    return isNum(R) ? 'Còn thiếu ' + R : '';
  }
  function awOtherBlock(o) {
    var head = (isNum(o.idx) ? '#' + o.idx : '#?') + (nm(o.awName) ? ' ' + nm(o.awName) : '') + (isNum(o.lvl) ? ' c' + o.lvl : '');
    var kp = isNum(o.Q) && o.Q > 0 && isNum(o.R) ? bar(isNum(o.T) ? o.T : o.Q - o.R, o.Q) + ' còn ' + o.R + ' (' + Math.round(100 * o.R / o.Q) + '%)' : 'chưa có số liệu';
    return head + '\n' + kp;
  }
  function buildAwInfo(card, cfg, max) {
    var aw = isObj(card.aw) ? card.aw : {}, tag = tagOf(aw.idx, aw.w), L = [], owner = nm(aw.ownerName);
    L.push('<b>🔎 ' + tag + (owner ? ' · ' + owner : '') + '</b>');
    var gl = isObj(card.guild) ? guildText(card.guild.g, card.guild.gr, true) : '';
    if (gl) L.push('👥 ' + gl);
    var nmAw = nm(aw.awName) || nm(aw.awShort);
    if (nmAw || isNum(aw.level)) L.push('🏛 ' + nmAw + (isNum(aw.level) ? (nmAw ? ' · ' : '') + 'cấp ' + aw.level : '') + (card.multi === true && card.fav === true ? ' · ⭐ yêu thích' : ''));
    var pl = awProgressLine(card.T, card.Q, card.R);
    if (pl) L.push(pl); else L.push('<i>Chưa có số liệu KP của AW này.</i>');
    var stale = isObj(card.survey) && card.survey.stale === true;
    if (stale) L.push('⚠️ Số liệu Survey cũ ' + ageShort(card.survey.ageSec) + ', có thể đã đổi (người khác nạp thêm, hoặc AW đã lên cấp).');
    var tl = awTableLines(card);
    if (tl) {
      var rk = isObj(card.ranking) ? card.ranking : {}, nAll = isNum(rk.total) ? rk.total : tl.length;
      L.push('<b>🏆 Bảng góp · ' + nAll + ' người</b>', '<pre>' + tl.join('\n') + '</pre>');
      if (isNum(rk.more) && rk.more > 0) L.push('<i>và ' + rk.more + ' người nữa ngoài rương' + (isNum(rk.moreMaxKp) ? ' (cao nhất ' + rk.moreMaxKp + ' KP)' : '') + '</i>');
      var hasMe = isArr(rk.rows) && rk.rows.some(function (r) { return isObj(r) && r.me === true; }), hasRv = isArr(rk.rows) && rk.rows.some(function (r) { return isObj(r) && r.rival === true; });
      if (hasMe || hasRv) L.push('<i>' + [hasMe ? '&lt;&lt; bạn' : '', hasRv ? '⚔ đối thủ' : ''].filter(Boolean).join(' · ') + '</i>');
    } else if (card.noTable === true && pl) {
      L.push('<i>Chưa có bảng góp chi tiết của AW này (nguồn ' + (AW_SRC_NAME[card.src] || 'khác') + ' chỉ có tổng KP).</i>');
    }
    if (isObj(card.me) && isNum(card.me.kp) && card.me.kp > 0) L.push('👤 Bạn: ' + (isNum(card.me.rank) ? 'hạng ' + card.me.rank + ' · ' : '') + card.me.kp + ' KP');
    if (isNum(card.ownerKp)) L.push('👤 Chủ nạp ' + card.ownerKp + ' KP' + (isNum(card.ownerPos) ? ' · đứng thứ ' + card.ownerPos + ' theo KP' : '') + (freeText(card.free) ? ' · ' + freeText(card.free) : ''));
    else if (freeText(card.free)) L.push('👤 ' + freeText(card.free).charAt(0).toUpperCase() + freeText(card.free).slice(1));
    var rvs = isArr(card.rivals) ? card.rivals.filter(isObj).slice(0, 3) : [];
    for (var ri = 0; ri < rvs.length; ri++) L.push(rivalLine(rvs[ri]));
    var p = isObj(card.plan) ? card.plan : null, old = stale ? ' (tính trên số liệu cũ)' : '';
    if (p && p.kind === 'staked' && isNum(p.x) && p.x > 0) L.push('🎯 Nạp thêm ' + p.x + lockRank(p) + (isNum(p.net) ? ' · ' + netText(p.net) : '') + old);
    else if (p && p.kind === 'open' && isNum(p.x) && p.x > 0) L.push('🎯 Vào được: nạp ' + p.x + lockRank(p) + (isNum(p.net) ? ' · ' + netText(p.net) : '') + old);
    else if (p && p.kind === 'safe') L.push((p.state === 'locked' ? '🔒 Đã giữ chắc' : '🛡 Đã an toàn trước người mới') + old);
    else if (p && p.kind === 'closed') L.push('👁 Chưa đáng vào' + (isNum(p.kp) && p.kp > 0 ? ': còn ' + p.kp + ' KP nữa thì mở' : '') + old);
    var nl = noteLine(card);
    if (nl) L.push(nl);
    var fp = [tag, AW_SRC_NAME[card.src] || '', isNum(card.ageSec) ? ageShort(card.ageSec) + ' trước' : ''].filter(Boolean);
    if (fp.length) L.push('<i>' + fp.join(' · ') + '</i>');
    var lk = toolsLink(card, cfg);
    if (lk) L.push(lk);
    var others = isArr(card.others) ? card.others.filter(isObj) : [], n = Math.min(others.length, AW_OTHERS_MAX), t;
    for (;;) {
      var ex = [];
      if (n > 0) {
        ex.push('', '<b>AW khác của ' + (owner || 'người này') + '</b>', '<pre>' + others.slice(0, n).map(awOtherBlock).join('\n\n') + '</pre>');
        if (n < others.length) ex.push('<i>… còn ' + (others.length - n) + ' AW nữa</i>');
        ex.push('<i>Xem từng AW: ' + others.slice(0, n).map(function (o) { return '/aw ' + (isNum(o.idx) ? '#' + o.idx : '#?'); }).join(' · ') + '</i>');
      }
      t = L.concat(ex).join('\n');
      if (t.length <= max || n === 0) break;
      n--;
    }
    return hardCut(t, max);
  }

  // ------------------------------------------------------------------ render

  var CARD_BUILDERS = {
    ARM: buildAction, EXPOSED: buildAction, CRITICAL: buildAction, OPPORTUNITY: buildAction, ACK_NOT_ENOUGH: buildAction,
    WAIT_BOARD: buildWait, BREACH_EARLY: buildBreachEarly, BREACH: buildBreach, SECURED: buildSecured, COMPLETED: buildCompleted,
    HEALTH: buildHealth, SUPERSEDED: buildSuperseded, OPEN_SOON: buildOpenSoon, CLEARED: buildCleared,
    HUNT: buildHunt, RIVAL_STRIKE: buildRivalStrike
  };
  // rc26 (C71, V1): thẻ TEXT = chữ có sẵn (card.text) đi qua hàng đợi, không nút, không dòng chân. card.html === true: chữ đã là HTML (như các câu Format.wishReply có định dạng);
  // ngược lại là chữ thường và được thoát ký tự, để hiện y như khi gửi không parse_mode. Không cắt độ dài (như sendText trước đây).
  function buildText(card) {
    var s = typeof card.text === 'string' ? card.text : '';
    return card.html === true ? s : escapeHtml(s);
  }
  // rc26 (C70 bước 6; User duyệt mẫu B ngày 30/11, tin 5557): tin tổng gửi MỘT lần khi Telegram có lại mà trước đó đã có tin bị bỏ (quá hạn giữ hoặc hàng đợi đầy).
  // d = { n (tổng số tin đã bỏ), from, to (ms: lúc soạn tin cũ nhất bị bỏ, lúc soạn tin tổng), items: [{ at (ms), line }], replies (số trả lời lệnh: chỉ đếm) }.
  // line = dòng đầu của chính tin bị bỏ kèm tên AW và số thẻ (main.js lostLine; HTML đã thoát, không còn thẻ). Mỗi tin một dòng «HH:MM <line>», cũ nhất trước, tối đa LOST_SHOW dòng;
  // phần còn lại gộp vào «… và N tin khác»; trả lời lệnh không liệt kê, chỉ có dòng «💬 Trả lời lệnh: N».
  var LOST_SHOW = 10;
  function lostSummary(d, cfg) {
    d = isObj(d) ? d : {};
    var n = isNum(d.n) && d.n > 0 ? Math.floor(d.n) : 0, rep = isNum(d.replies) && d.replies > 0 ? Math.floor(d.replies) : 0;
    var rows = (isArr(d.items) ? d.items : []).filter(function (x) { return isObj(x) && typeof x.line === 'string' && x.line !== ''; });
    rows = rows.slice().sort(function (a, b) { return (isNum(a.at) ? a.at : 0) - (isNum(b.at) ? b.at : 0); });
    var show = rows.slice(0, LOST_SHOW), L = ['<b>📭 Đã bỏ ' + n + ' tin vì mất kết nối Telegram</b>'];
    if (isNum(d.from) && isNum(d.to)) L.push('⏱ Từ ' + formatTime(d.from, cfg, false) + ' tới ' + formatTime(d.to, cfg, false) + ' (' + ageShort(Math.max(0, (d.to - d.from) / 1000)) + ')');
    var body = show.map(function (x) { return (isNum(x.at) ? formatTime(x.at, cfg, false) + ' ' : '') + x.line; });
    var more = Math.max(0, n - rep - show.length);
    if (more > 0) body.push('… và ' + more + ' tin khác');
    if (rep > 0) body.push('💬 Trả lời lệnh: ' + rep);
    if (body.length) { L.push(''); L = L.concat(body); }
    L.push(''); L.push('👉 Xem tình hình hiện tại: /status · /hunt · /wish');
    return L.join('\n');
  }
  // ------------------------------------------------------------------ rc26 (C68): tin «AW đã đầy» (5 mẫu User duyệt, work/C68/cards.json, tin 5472–5476; chép ở test/golden/rc26_cards.json)
  // Thẻ AWFULL, không nút. card.kind:
  //  'HUNT' (mẫu A1–A3): AW đang có tin săn 🎯 còn sống, hoặc AW tài khoản chính đã có KP, vừa được biết là đầy.
  //     card.me = null (A3: không nạp) | { kp, rank } với rank là số (A1: biết hạng; card.reward = rương của hạng đó, dạng một mục snap.chests) | { kp } không rank (A2: chưa rõ hạng).
  //  'WISH' (mẫu B1, B2): AW fav của một người trong wishlist vừa đầy. card.w (số W, có thể thiếu), card.n (tên người), card.full = { R, rts, at }, card.next = { name, R } | null.
  function sp3(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ' '); }       // 1980 -> «1 980» (dấu cách thường, như mẫu B1)
  function buildAwFull(card, cfg, max) {
    var aw = card.aw || {}, L = [], r;
    if (card.kind === 'WISH') {
      var fu = isObj(card.full) ? card.full : {}, nx = isObj(card.next) ? card.next : null, who = nm(card.n);
      L.push('<b>🏁 ' + (isNum(card.w) ? 'W' + card.w + (who ? ' ' : '') : '') + who + ': AW fav đã đầy</b>');
      L.push(awTitle(aw, true));
      L.push('');
      var t0 = isNum(fu.rts) ? formatTime(fu.rts, cfg, false) : '', t1 = isNum(fu.at) ? formatTime(fu.at, cfg, false) : '';
      if (isNum(fu.R)) L.push('📊 Lần quét trước còn thiếu ' + sp3(fu.R) + (t0 ? ' (' + t0 + ')' : '') + (t1 ? ' → đầy lúc ' + t1 : ''));
      L.push(nx && nm(nx.name) ? '➡️ AW fav mới: <b>' + nm(nx.name) + '</b>' + (isNum(nx.R) ? ' · còn thiếu ' + sp3(nx.R) : '') : '➡️ Chưa có AW fav mới');
      r = toolsLink(card, cfg); if (r) L.push(r);
      return hardCut(L.join('\n'), max);
    }
    var me = isObj(card.me) && isNum(card.me.kp) && card.me.kp > 0 ? card.me : null;
    if (me && isNum(me.rank)) {
      var rw = isObj(card.reward) && card.reward.value > 0 ? card.reward : null, profit = (rw ? rw.value : 0) - me.kp;
      L.push(headX('🏁', 'AW đã đầy: bạn hạng ' + me.rank + ', lời ' + signed(profit), aw));
      L.push(awTitle(aw, true));
      L.push('');
      L.push('👤 Bạn: hạng ' + me.rank + ' · ' + me.kp + ' KP');
      L.push(giftLine('Rương hạng ' + me.rank, rw, 'Không nhận được rương'));
    } else if (me) {
      L.push(headX('🏁', 'AW đã đầy', aw));
      L.push(awTitle(aw, true));
      L.push('');
      L.push('👤 Bạn: có tên trong bảng · chưa rõ hạng (AW đầy trước lần quét kế)');
    } else {
      L.push(headX('🏁', 'Hết cơ hội săn: AW đã đầy', aw));
      L.push(awTitle(aw, true));
      L.push('');
      L.push('👤 Bạn: không nạp');
    }
    r = sourceFooter(card, cfg, []); if (r) L.push(r);
    return hardCut(L.join('\n'), max);
  }

  var TEXT_BUILDERS = {
    BOARD: buildBoard, DIGEST: buildDigest, SLEEP_PLAN: buildSleep, RUNES: buildRunes,
    HUNT_LIST: buildHuntList, RIVAL_PROFILE: buildRivalProfile, SCOUT: buildScout, WISH: buildWish, WATCH_LIST: buildWatchList, NOTE: buildNote, AWINFO: buildAwInfo, TEXT: buildText,
    AWFULL: buildAwFull
  };

  // RS3-01: phần tử không phải đối tượng trong danh sách (null, số, chuỗi) bị bỏ thay vì làm hỏng cả thẻ. Sao chép khi cần, không sửa đầu vào.
  var LIST_PATHS = [['items'], ['rows'], ['sentLog'], ['commands'], ['runes', 'items'], ['runes', 'zero'], ['strike', 'watchers'],
    ['diff', 'overtakers'], ['ev', 'alternatives'], ['lastBreach', 'diff', 'overtakers'], ['snap', 'ranking', 'rows'], ['ranking', 'rows']];
  function shallow(o) { var c = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) c[k] = o[k]; return c; }
  function cleanPath(o, path, k) {
    if (!isObj(o) || isArr(o)) return o;
    var key = path[k], v = o[key];
    if (k === path.length - 1) {
      if (!isArr(v)) return o;
      var f = v.filter(isObj);
      if (f.length === v.length) return o;
      var c1 = shallow(o); c1[key] = f; return c1;
    }
    var nv = cleanPath(v, path, k + 1);
    if (nv === v) return o;
    var c2 = shallow(o); c2[key] = nv; return c2;
  }
  function sanitizeCard(card) {
    if (card.type === 'KEYBOARD') return card;
    var out = card;
    for (var i = 0; i < LIST_PATHS.length; i++) out = cleanPath(out, LIST_PATHS[i], 0);
    return out;
  }

  function render(card, cfg) {
    cfg = isObj(cfg) ? cfg : {};
    var max = isNum(cfg.textMax) && cfg.textMax > 0 ? Math.min(4096, cfg.textMax) : 4096;     // RS3-05: giới hạn của Telegram
    var type = isObj(card) ? card.type : undefined;
    // rc26 (C71): thẻ TEXT không có chữ (card.text không phải chuỗi, hoặc chỉ có khoảng trắng) cũng là thẻ không hợp lệ: Telegram từ chối tin rỗng
    var emptyText = type === 'TEXT' && !(isObj(card) && typeof card.text === 'string' && card.text.trim() !== '');
    if (!isObj(card) || (TYPES.indexOf(type) < 0 && RC9_TYPES.indexOf(type) < 0) || emptyText) {
      return { text: '⚠️ Thẻ không hợp lệ: ' + escapeHtml(type), keyboard: null };
    }
    // rc26 (C71, T2): hàm dựng thẻ ném thì NÉM tiếp (trước đây trả chữ «⚠️ Thẻ không hợp lệ» như một thẻ hợp lệ: SEND vẫn kêu chuông, EDIT ghi đè thẻ thật, không log).
    // Bên gọi xử lý: hàng đợi (telegram.js run) ghi log, báo `failed` lý do 'render' và KHÔNG gọi Telegram; main.js keyboardNow tự bắt lỗi.
    card = sanitizeCard(card);
    var text;
    if (type === 'KEYBOARD') text = null;
    else if (Object.prototype.hasOwnProperty.call(TEXT_BUILDERS, type)) text = TEXT_BUILDERS[type](card, cfg, max);
    else {
      var parts = CARD_BUILDERS[type](card, cfg);
      if (parts.raw) text = hardCut(parts.blocks[0].join('\n'), max);
      else if (parts.oneBlock) text = hardCut(parts.blocks[0].join('\n') + (parts.footer ? '\n' + parts.footer : ''), max);
      else text = composeCard(parts, max);
    }
    if (type === 'KEYBOARD') return { text: hardCut(buildKeyboardCard(card), max), keyboard: replyKeyboard(card) };
    return { text: text, keyboard: type === 'RUNES' ? null : withWishOpt(card, buildKeyboard(card, cfg)) };
  }

  return {
    render: render, comboBooks: comboBooks, escapeHtml: escapeHtml, optionName: optionName, formatTime: formatTime, pressedMarkup: pressedMarkup, wishReply: wishReply, lostSummary: lostSummary, wishOptRows: wishOptRows, wishOptApply: wishOptApply, wishMuteApply: wishMuteApply,
    TYPES: TYPES, LAYER_NAMES: LAYER_NAMES, OPTION_NAMES: OPTION_NAMES, RC9_TYPES: RC9_TYPES,
    setDefaultWorld: setDefaultWorld       // C72
  };
});

/* ===== aw_names.js ===== */
/*!
 * AW names v1.0 — tên kỳ quan từ rawAwId (SPEC_POLICY 12.1). Bảng chép nguyên từ docs\AW_NAME_MAP.json.
 * nameOf(rawAwId) -> {name, short, level}. Không có trong bảng: name = rawAwId nguyên văn. level = số hậu tố _<cấp> hoặc null.
 * UMD: module.exports trên Node, biến toàn cục AWNames trên trình duyệt.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.AWNames = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var NAMES = {
    "b_all_aw1": "Tome of Secrets",
    "b_all_aw2": "Golden Abyss",
    "b_all_aw3": "Endless Excavation",
    "b_all_aw4": "Needles of the Tempest",
    "b_all_aw5": "Watchtower Ruins",
    "b_all_aw6": "Thrones of the High Men",
    "b_all_spire_aw": "Vestige of Eternity",
    "b_ch17_aw1": "Dragon Ark",
    "b_ch17_aw2": "Oracle of Fortune",
    "b_ch18_aw1": "Shrine of the Champions",
    "b_ch18_aw2": "Temple of Spirits",
    "b_ch19_aw1": "Vallorian Seal Tower",
    "b_ch19_aw2": "Tree of Enlightenment",
    "b_ch20_aw1": "Ancestral Resting Place",
    "b_ch20_aw2": "Scouts' Tavern",
    "b_ch21_aw1": "Maman Le Pré's Antique Shop",
    "b_ch21_aw2": "Vallorian School of Sorcery",
    "b_ch22_aw1": "Tournament Fan Curve",
    "b_ch22_aw2": "Altar of Eternity",
    "b_ch23_aw1": "Fabulous Delivery Service",
    "b_ch23_aw2": "Unicorn Park",
    "b_ch24_aw1": "Bernard's Kennel",
    "b_ch24_aw2": "Temple of the White Cat",
    "b_ch25_aw1": "Blossom Temple",
    "b_ch25_aw2": "Bastet Amun's Altar",
    "b_dwarfs_aw1": "Dwarven Bulwark",
    "b_dwarfs_aw2": "Mountain Halls",
    "b_elves_aw1": "Martial Monastery",
    "b_elves_aw2": "Crystal Lighthouse",
    "b_fairies_aw1": "Prosperity Towers",
    "b_fairies_aw2": "Blooming Trader Guild",
    "b_gr4_aw1": "Enar's Embassy",
    "b_gr4_aw2": "Flying Academy",
    "b_gr5_aw1": "Maze of the Dark Matter",
    "b_gr5_aw2": "Dragon Abbey",
    "b_gr6_aw1": "Temple of the Toads",
    "b_gr6_aw2": "Elvenar Trade Center",
    "b_gr7_aw1": "Sunset Towers",
    "b_gr7_aw2": "Victory Springs",
    "b_gr8_aw1": "Pyramid of Purification",
    "b_gr8_aw2": "Lighthouse of Good Neighborhood",
    "b_gr9_aw1": "Timewarp",
    "b_gr9_aw2": "Simia Sapiens",
    "b_gr10_aw1": "Vortex of Storage",
    "b_gr10_aw2": "Thermal Spring of Youth",
    "b_gr11_aw1": "Spire Library",
    "b_gr11_aw2": "Tournament Arena",
    "b_humans_aw1": "The Sanctuary",
    "b_humans_aw2": "The Great Bell Spire",
    "b_orcs_aw1": "Heroes' Forge",
    "b_orcs_aw2": "Shrine of the Shrewdy Shrooms"
  };
  var SHORT_MAX = 12;

  function shortOf(name) {
    var words = String(name).split(/\s+/).filter(function (w) { return w.length > 0; });
    if (words.length && words[0].toLowerCase() === 'the' && words.length > 1) words.shift();
    var w = words.length ? words[0] : String(name);
    return w.slice(0, SHORT_MAX);
  }

  // RS3-03: tên ngắn là từ đầu; nếu trùng với kỳ quan khác trong bảng thì thêm từ có nghĩa kế tiếp (bỏ of/the) để nhãn «chủ (tên ngắn)» phân biệt được
  var STOP = { of: 1, the: 1, de: 1, la: 1 };
  var SHORT_MAX2 = 18;
  var SHORTS = (function () {
    var first = {}, cnt = {}, out = {}, k;
    for (k in NAMES) if (Object.prototype.hasOwnProperty.call(NAMES, k)) { first[k] = shortOf(NAMES[k]); cnt[first[k]] = (cnt[first[k]] || 0) + 1; }
    for (k in first) {
      out[k] = first[k];
      if (cnt[first[k]] > 1) {
        var ws = String(NAMES[k]).split(/\s+/).filter(function (w) { return w.length > 0 && !STOP[w.toLowerCase()]; });
        if (ws.length && ws[0].toLowerCase() === 'the') ws.shift();
        if (ws.length > 1) out[k] = (ws[0] + ' ' + ws[1]).slice(0, SHORT_MAX2);
      }
    }
    return out;
  })();

  function nameOf(rawAwId) {
    var raw = typeof rawAwId === 'string' ? rawAwId : (rawAwId === null || rawAwId === undefined ? '' : String(rawAwId));
    var m = /^(.*?)(?:_(\d+))?$/.exec(raw);
    var base = m ? m[1] : raw;
    var level = m && m[2] !== undefined ? parseInt(m[2], 10) : null;
    var key = base.toLowerCase();
    var name = Object.prototype.hasOwnProperty.call(NAMES, key) ? NAMES[key] : raw;
    return { name: name, short: Object.prototype.hasOwnProperty.call(SHORTS, key) ? SHORTS[key] : shortOf(name), level: level };
  }

  return { nameOf: nameOf, NAMES: NAMES };
});

/* ===== telegram.js ===== */
/*!
 * AW telegram v1.0 — hàng đợi gửi tin có ưu tiên và bộ nhận cập nhật (getUpdates) cho Telegram.
 * Cài đặt theo docs/SPEC_POLICY.md mục 7 và docs/CARD_SCHEMA.md mục 6.
 * Không chứa token: `transport(method, params)` do main.js lắp (ghép URL có token ở đó).
 * Không dùng bộ hẹn giờ hay đồng hồ gốc của môi trường: đồng hồ `now()` và bộ hẹn `setTimer(fn, ms)` được tiêm vào.
 * UMD: module.exports trên Node, biến toàn cục AWTelegram trên trình duyệt.
 */
(function (root, factory) {
  'use strict';
  var fmt = null;
  if (typeof module === 'object' && module && module.exports) {
    try { fmt = require('./format.js'); } catch (e) { fmt = null; }
  } else {
    fmt = root.AWFormat || null;
  }
  var api = factory(fmt);
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.AWTelegram = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (defaultFormat) {
  'use strict';

  var DEFAULTS = Object.freeze({
    tgIntervalMs: 3000, tgMaxRetries: 5, tgFailThreshold: 5,
    tgBackoffBaseMs: 1000, tgBackoffMaxMs: 60000, tgLeaderTtlMs: 15000,
    authRetryMs: 300000,
    // C14/F1: tuổi tối đa của lệnh/nút (giây); trần chờ cho mọi mốc tuyệt đối; trần hàng đợi; nhịp hỏi lại khi 409
    commandMaxAgeSec: 120, callbackMaxAgeSec: 120, tgMaxWaitMs: 300000, tgQueueMax: 30, tgStaleMs: 600000, pollConflictBaseMs: 30000, pollConflictMaxMs: 300000,
    // rc26 (C70): hạn giữ một hành động khi Telegram không tới được (tgHoldMs, 30 phút); trần cứng của hàng đợi (tgQueueHardMax).
    // tgMaxRetries không còn dùng: lỗi mạng và HTTP 5xx là lỗi tạm thời, không đếm lần thử (khóa giữ lại để cấu hình đã lưu vẫn hợp lệ).
    tgHoldMs: 1800000, tgQueueHardMax: 100
  });

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isObj(v) { return v !== null && typeof v === 'object'; }

  function mergeCfg(cfg) {
    var out = {}, k;
    for (k in DEFAULTS) out[k] = DEFAULTS[k];
    if (isObj(cfg)) for (k in cfg) if (cfg[k] !== undefined) out[k] = cfg[k];
    return out;
  }

  // Xóa mọi thứ giống token bot khỏi chuỗi trước khi ghi log.
  function redact(s) {
    return String(s).replace(/\d{5,}:[A-Za-z0-9_-]{20,}/g, '[token]').replace(/bot[A-Za-z0-9:_-]{20,}/g, 'bot[token]');
  }

  function isHigh(card) {
    return isObj(card) && (card.layer === 'L4' || card.layer === 'L5');
  }

  function descOf(res) { return res && typeof res.description === 'string' ? res.description : ''; }

  // ===================================================================== createAuth (SPEC 12.9)
  // Trạng thái "token sai/bị thu hồi" dùng chung giữa hàng đợi và bộ nhận cập nhật: mã 401/403/404 → authFailed;
  // khi đó mọi lời gọi (gửi tin lẫn getUpdates) giãn ra mỗi cfg.authRetryMs; console đúng MỘT dòng mỗi lần chuyển trạng thái.
  function isAuthCode(code) { return code === 401 || code === 403 || code === 404; }

  function createAuth(opts) {
    opts = opts || {};
    var cfg = mergeCfg(opts.cfg);
    var log = typeof opts.log === 'function' ? opts.log : function (m) { if (typeof console !== 'undefined') console.error(m); };
    var failed = false, nextAt = 0, lastCode = null;
    return {
      get failed() { return failed; },
      get lastCode() { return lastCode; },
      // Cho phép gọi không? 0 = được (và nếu đang lỗi thì giữ chỗ cho lần thử kế tiếp); >0 = số ms phải chờ.
      wait: function (t) {
        if (!failed) return 0;
        if (nextAt > t + cfg.authRetryMs) nextAt = t + cfg.authRetryMs;      // RS1-18: đồng hồ lùi → mốc ở tương lai bị kẹp
        if (t >= nextAt) { nextAt = t + cfg.authRetryMs; return 0; }
        return nextAt - t;
      },
      fail: function (code, t) {
        lastCode = code;
        nextAt = t + cfg.authRetryMs;
        if (!failed) { failed = true; log('Token Telegram sai hoặc đã bị thu hồi (mã ' + code + ')'); }
      },
      ok: function () {
        if (failed) { failed = false; nextAt = 0; lastCode = null; log('Telegram đã nhận lại'); }
      }
    };
  }

  // ===================================================================== createQueue

  /**
   * createQueue({transport, now, setTimer, cfg, render, onResult, onError, log})
   *   transport(method, params) -> Promise<{ok, result, error_code, description, parameters:{retry_after}}>; reject = lỗi mạng
   *   now() -> ms; setTimer(fn, ms) -> handle
   *   render(card, cfg) -> {text, keyboard}   (mặc định AWFormat.render)
   *   onResult(evt): {kind:'sent', key, msgId, action, converted} | {kind:'edited', msgId} | {kind:'deleted', msgId}
   *                  | {kind:'failed', action, reason}
   *   onError(evt):  {kind:'fail_streak', streak, threshold} | {kind:'dropped', action, reason}
   *   log(msg): mặc định console.error; không bao giờ nhận token
   * Trả về {enqueue(action), size(), stats()}
   */
  function createQueue(opts) {
    opts = opts || {};
    var transport = opts.transport, now = opts.now, setTimer = opts.setTimer;
    var cfg = mergeCfg(opts.cfg);
    var render = opts.render || (defaultFormat && defaultFormat.render);
    var onResult = typeof opts.onResult === 'function' ? opts.onResult : function () {};
    var onError = typeof opts.onError === 'function' ? opts.onError : function () {};
    var log = typeof opts.log === 'function' ? opts.log : function (m) { if (typeof console !== 'undefined') console.error(m); };
    var auth = opts.auth || createAuth({ cfg: cfg, log: log });
    var canSend = typeof opts.canSend === 'function' ? opts.canSend : null;      // RS1-04: chỉ tab lãnh đạo được gửi
    if (typeof transport !== 'function' || typeof now !== 'function' || typeof setTimer !== 'function') {
      throw new Error('createQueue cần transport, now, setTimer');
    }
    if (typeof render !== 'function') throw new Error('createQueue cần render');

    var high = [], normal = [];
    var inflight = null;
    var lastCallAt = null;
    var blockedUntil = 0;
    var timerPending = false;
    var failStreak = 0;
    var tempN = 0;       // rc26 (C70): số lỗi tạm thời liên tiếp (lỗi mạng, HTTP 5xx, phản hồi không phải của Telegram) của cả hàng đợi: lùi 1, 2, 4… giây tới tgBackoffMaxMs
    var seq = 0;
    // TM-02: ghi nhớ nội dung (chữ + bàn phím) tin đang hiển thị theo msgId để bỏ lần sửa y nguyên (Telegram sẽ trả «not modified»).
    var shown = {}, shownKeys = [];
    function sigOf(p) {
      var rm = p.reply_markup;
      if (rm && Array.isArray(rm.inline_keyboard) && rm.inline_keyboard.length === 0) rm = null;
      return String(p.text) + '\u0000' + JSON.stringify(rm || null);
    }
    function noteShown(msgId, sig) {
      if (msgId === undefined || msgId === null || !sig) return;
      if (!Object.prototype.hasOwnProperty.call(shown, msgId)) { shownKeys.push(msgId); if (shownKeys.length > 400) delete shown[shownKeys.shift()]; }
      shown[msgId] = sig;
    }
    // RS1-01: khóa «họ» của tin cảnh báo: cùng AW/cùng loại chỉ giữ MỘT tin chờ gửi (tin mới thay tin cũ).
    function familyOf(key) {
      if (typeof key !== 'string') return null;
      var m = /^(A:[a-z]+:.+):\d+:\d+$/.exec(key) || /^(G:(?:brd|dig|hlt|sct)):\d+$/.exec(key);       // rc26 (C70): thêm G:sct (tin sự cố trinh sát tự gửi lại mỗi phút khi chưa có kết quả)
      return m ? m[1] : null;
    }
    // rc26 (C70): ba lớp của một SEND theo khóa.
    //  'self'  = nơi phát tự soạn lại khi tin không tới (thẻ mức A:lvl, bảng ghim G:brd, tin tổng hợp G:dig, sức khỏe G:hlt, sự cố trinh sát G:sct):
    //            giữ tgStaleMs ở lớp thường, bị bỏ sớm khi hàng đợi đầy.
    //  'reply' = trả lời lệnh (G:cmd, G:note, G:kbd, G:slp): giữ tgHoldMs, bị bỏ sau lớp 'self' khi hàng đợi đầy.
    //  'once'  = tin một lần (mọi khóa khác): giữ tgHoldMs, chỉ bị bỏ khi hàng đợi chạm trần cứng tgQueueHardMax.
    function classOf(key) {
      if (typeof key !== 'string') return 'once';
      if (/^A:lvl:/.test(key) || /^G:(?:brd|dig|hlt|sct):/.test(key)) return 'self';
      if (/^G:(?:cmd|note|kbd|slp):/.test(key)) return 'reply';
      return 'once';
    }
    // Hạn giữ của một mục. Riêng tin bàn phím lệnh (G:kbd) KHÔNG có hạn: nó đặt bàn phím trả lời, không bao giờ «cũ», và nếu bị bỏ thì tới lần tải trang sau mới được gửi lại.
    function holdMsOf(item) {
      var a = item.action;
      if (a.type === 'SEND' && typeof a.key === 'string' && a.key.indexOf('G:kbd:') === 0) return Infinity;
      return a.type === 'SEND' && !item.high && classOf(a.key) === 'self' ? cfg.tgStaleMs : cfg.tgHoldMs;
    }
    function plainOf(html) {
      return String(html).replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    }

    function size() { return high.length + normal.length + (inflight ? 1 : 0); }
    function stats() { return { pending: high.length + normal.length, inflight: !!inflight, failStreak: failStreak }; }

    function listOf(item) { return item.high ? high : normal; }

    function enqueue(action) {
      if (!isObj(action)) return;
      var item;
      if (action.type === 'SEND') {
        var fam = familyOf(action.key);
        var same = fam ? findPendingFamily(fam) : null;
        if (same) {
          same.action = action;
          var nh = isHigh(action.card);
          if (nh !== same.high) { removeFrom(listOf(same), same); same.high = nh; insertSorted(listOf(same), same); }
          pump();
          return;
        }
        item = { action: action, high: isHigh(action.card), seq: ++seq, fam: fam, at: now() };
      } else if (action.type === 'EDIT') {
        // gộp: EDIT cùng msgId còn nằm trong hàng thì giữ cái mới nhất
        var found = findPendingEdit(action.msgId);
        if (found) {
          found.action = action;
          if (isHigh(action.card) && !found.high) {
            removeFrom(normal, found);
            found.high = true;
            insertSorted(high, found);
          }
          return;
        }
        item = { action: action, high: isHigh(action.card), seq: ++seq, at: now() };
      } else if (action.type === 'DELETE') {
        dropPendingEdits(action.msgId);
        item = { action: action, high: false, seq: ++seq, at: now() };
      } else {
        return;
      }
      insertSorted(listOf(item), item);
      trim();
      pump();
    }

    // RS1-01 + rc26 (C70, V6): trần cỡ hàng đợi. Quá tgQueueMax: bỏ theo thứ tự EDIT cũ nhất, rồi SEND lớp 'self' cũ nhất, rồi trả lời lệnh cũ nhất
    // (trong mỗi nhóm: lớp thường trước, lớp cao sau). Tin một lần và DELETE ở lại; chúng chỉ bị bỏ khi hàng đợi chạm trần cứng tgQueueHardMax
    // (cũ nhất của lớp thường, rồi lớp cao). Mỗi mục bị bỏ được báo như một hành động thất bại (lý do 'overflow').
    var VICTIM_ORDER = [
      function (it) { return it.action.type === 'EDIT'; },
      function (it) { return it.action.type === 'SEND' && classOf(it.action.key) === 'self'; },
      function (it) { return it.action.type === 'SEND' && classOf(it.action.key) === 'reply'; }
    ];
    function firstOf(list, pred) { for (var i = 0; i < list.length; i++) if (pred(list[i])) return list[i]; return null; }
    function pickVictim(hard) {
      for (var k = 0; k < VICTIM_ORDER.length; k++) {
        var v = firstOf(normal, VICTIM_ORDER[k]) || firstOf(high, VICTIM_ORDER[k]);
        if (v) return v;
      }
      if (!hard) return null;
      return normal.length ? normal[0] : (high.length ? high[0] : null);
    }
    function trim() {
      for (;;) {
        var n = high.length + normal.length;
        if (n <= cfg.tgQueueMax) return;
        var victim = pickVictim(n > cfg.tgQueueHardMax);
        if (!victim) return;
        removeFrom(listOf(victim), victim);
        log('Hàng đợi Telegram quá lớn, bỏ hành động ' + victim.action.type);
        onError({ kind: 'dropped', action: victim.action, reason: 'overflow' });
        onResult({ kind: 'failed', action: victim.action, reason: 'overflow' });
      }
    }
    // RS1-01 + rc26 (C70): hành động chờ quá hạn giữ thì bỏ, không xả tin cũ khi Telegram có lại.
    //  SEND lớp 'self' ở lớp thường: quá tgStaleMs, lý do 'stale', không log (nơi phát tự soạn lại bản mới).
    //  Mọi hành động khác (tin một lần, trả lời lệnh, EDIT, DELETE, cảnh báo L4 / L5): quá tgHoldMs, lý do 'expired', có log.
    // Gom mục quá hạn trước rồi mới báo kết quả (onResult có thể xếp thêm hành động vào hàng).
    function purgeOld(t) {
      var gone = [];
      [high, normal].forEach(function (list) {
        for (var i = list.length - 1; i >= 0; i--) {
          var it = list[i];
          if (isNum(it.at) && t - it.at > holdMsOf(it)) { list.splice(i, 1); gone.push(it); }
        }
      });
      gone.sort(function (a, b) { return a.seq - b.seq; });
      for (var j = 0; j < gone.length; j++) {
        var g = gone[j], hold = holdMsOf(g);
        if (hold === cfg.tgStaleMs && g.action.type === 'SEND' && classOf(g.action.key) === 'self') { onResult({ kind: 'failed', action: g.action, reason: 'stale' }); continue; }
        log('Bỏ hành động ' + g.action.type + (typeof g.action.key === 'string' ? ' ' + g.action.key : '') + ' sau ' + Math.round(hold / 60000) + ' phút không gửi được');
        onResult({ kind: 'failed', action: g.action, reason: 'expired' });
      }
    }
    function findPendingFamily(fam) {
      var all = high.concat(normal);
      for (var i = 0; i < all.length; i++) if (all[i].action.type === 'SEND' && all[i].fam === fam) return all[i];
      return null;
    }

    function insertSorted(list, item) {
      var i = list.length;
      while (i > 0 && list[i - 1].seq > item.seq) i--;
      list.splice(i, 0, item);
    }
    function removeFrom(list, item) { var i = list.indexOf(item); if (i >= 0) list.splice(i, 1); }
    function findPendingEdit(msgId) {
      var all = high.concat(normal);
      for (var i = 0; i < all.length; i++) {
        if (all[i].action.type === 'EDIT' && all[i].action.msgId === msgId) return all[i];
      }
      return null;
    }
    function dropPendingEdits(msgId) {
      [high, normal].forEach(function (l) {
        for (var i = l.length - 1; i >= 0; i--) if (l[i].action.type === 'EDIT' && l[i].action.msgId === msgId) l.splice(i, 1);
      });
    }

    function schedule(ms) {
      if (timerPending) return;
      timerPending = true;
      setTimer(function () { timerPending = false; pump(); }, Math.max(0, ms));
    }

    function pump() {
      if (inflight) return;
      var t = now();
      purgeOld(t);
      if (inflight) return;       // onResult của mục vừa bỏ có thể đã xếp và bắt đầu gửi mục khác
      var item = high.length ? high[0] : (normal.length ? normal[0] : null);
      if (!item) return;
      // RS1-18: đồng hồ chỉnh lùi → mọi mốc tuyệt đối ở tương lai bị kẹp về trần chờ
      if (lastCallAt !== null && lastCallAt > t) lastCallAt = t;
      if (blockedUntil > t + cfg.tgMaxWaitMs) blockedUntil = t + cfg.tgMaxWaitMs;
      var readyAt = Math.max(blockedUntil, lastCallAt === null ? 0 : lastCallAt + cfg.tgIntervalMs);
      if (t < readyAt) { schedule(readyAt - t); return; }
      if (canSend) {
        var okSend = true;
        try { okSend = canSend() !== false; } catch (e) { okSend = true; }
        if (!okSend) { schedule(Math.max(1000, Math.floor(cfg.tgLeaderTtlMs / 3))); return; }
      }
      var aw = auth.wait(t);
      if (aw > 0) { schedule(aw); return; }
      (item.high ? high : normal).shift();
      inflight = item;
      run(item);
    }

    function chatParams() {
      var p = { chat_id: cfg.chatId };
      return p;
    }

    function buildCall(action, item) {
      var r, p, plain = !!(item && item.plain);
      if (action.type === 'SEND') {
        r = render(action.card, cfg);
        p = chatParams();
        p.text = plain ? plainOf(r.text) : r.text; if (!plain) p.parse_mode = 'HTML'; p.disable_web_page_preview = true;
        p.disable_notification = action.sound !== true;
        if (r.keyboard) p.reply_markup = r.keyboard;
        if (cfg.topicId !== undefined && cfg.topicId !== null && cfg.topicId !== '') p.message_thread_id = cfg.topicId;
        return { method: 'sendMessage', params: p };
      }
      if (action.type === 'EDIT') {
        r = render(action.card, cfg);
        p = chatParams();
        p.message_id = action.msgId; p.text = plain ? plainOf(r.text) : r.text; if (!plain) p.parse_mode = 'HTML'; p.disable_web_page_preview = true;
        p.reply_markup = r.keyboard || { inline_keyboard: [] };
        return { method: 'editMessageText', params: p };
      }
      p = chatParams();
      p.message_id = action.msgId;
      return { method: 'deleteMessage', params: p };
    }

    function finish() {
      inflight = null;
      lastCallAt = now();
      pump();
    }

    function requeueFront(item) {
      (item.high ? high : normal).unshift(item);
    }

    function noteFailure() {
      failStreak++;
      if (cfg.tgFailThreshold > 0 && failStreak % cfg.tgFailThreshold === 0) {
        log('Telegram lỗi liên tiếp ' + failStreak + ' lần');
        onError({ kind: 'fail_streak', streak: failStreak, threshold: cfg.tgFailThreshold });
      }
    }

    // rc26 (C70, C1): lỗi TẠM THỜI (lỗi mạng, HTTP 5xx, phản hồi không phải của Telegram): không đếm lần thử, giữ mục ở đầu hàng, lùi 1, 2, 4… giây tới tgBackoffMaxMs
    // (như cách đang làm cho 401 và 429). Mục chỉ rời hàng khi gửi được, khi quá hạn giữ (purgeOld), hoặc khi hàng đợi đầy (trim).
    // Nếu trong lúc mục này đang gửi đã có bản mới hơn cùng «họ» xếp vào hàng thì bản cũ này thôi (một «họ» chỉ giữ MỘT tin chờ).
    function holdTemp(item, reason) {
      noteFailure();
      tempN++;
      if (tempN === 1) log('Telegram tạm thời không tới được (' + redact(reason) + '): giữ tin, sẽ thử lại');
      blockedUntil = Math.max(blockedUntil, now() + backoff(tempN));
      if (!(item.action.type === 'SEND' && item.fam && findPendingFamily(item.fam))) requeueFront(item);
      finish();
    }

    function handleResponse(item, res) {
      var action = item.action;
      var code = isObj(res) ? res.error_code : undefined;
      var fromTg = isObj(res) && (res.ok === true || (typeof code === 'number' && code >= 400 && code < 500));       // một câu trả lời thật của Telegram (nhận, hoặc từ chối 4xx)
      if (fromTg && tempN > 0) { log('Telegram tới được lại sau ' + tempN + ' lần lỗi tạm thời'); tempN = 0; }
      if (isObj(res) && res.ok === true) {
        failStreak = 0;
        auth.ok();
        var mid = isObj(res.result) ? res.result.message_id : undefined;
        var bu = isObj(res.result) && isObj(res.result.from) && typeof res.result.from.username === 'string' ? res.result.from.username : null;
        if (action.type === 'SEND') {
          noteShown(mid, item.sig);
          onResult({ kind: 'sent', key: action.key, msgId: mid, action: action, converted: !!item.converted, botUser: bu });
        } else if (action.type === 'EDIT') { noteShown(action.msgId, item.sig); onResult({ kind: 'edited', msgId: action.msgId, action: action, botUser: bu }); }
        else onResult({ kind: 'deleted', msgId: action.msgId, action: action });
        finish();
        return;
      }
      var desc = descOf(res);
      if (!fromTg) {       // HTTP 5xx, hoặc phản hồi không có mã 4xx của Telegram (proxy, trang chặn, JSON hỏng): tạm thời
        holdTemp(item, (typeof code === 'number' ? 'HTTP ' + code : 'phản hồi lạ') + (desc ? ' ' + desc : ''));
        return;
      }
      if (code === 429) {
        var ra = isObj(res.parameters) && isNum(res.parameters.retry_after) ? res.parameters.retry_after : 1;
        ra = Math.min(Math.max(ra, 1), Math.floor(cfg.tgMaxWaitMs / 1000));          // RS1-18: trần chờ
        blockedUntil = Math.max(blockedUntil, now() + ra * 1000);
        requeueFront(item);
        finish();
        return;
      }
      if (isAuthCode(code)) {
        // token sai/bị thu hồi: giữ nguyên tin (không tính tgMaxRetries, không bỏ), thử lại theo nhịp authRetryMs
        auth.fail(code, now());
        requeueFront(item);
        finish();
        return;
      }
      if (action.type === 'EDIT' && /message is not modified/i.test(desc)) {
        failStreak = 0;
        noteShown(action.msgId, item.sig);
        onResult({ kind: 'edited', msgId: action.msgId, action: action, notModified: true });
        finish();
        return;
      }
      if (action.type === 'EDIT' && /message to edit not found/i.test(desc)) {
        failStreak = 0;
        delete shown[action.msgId];
        // RS1-12: sửa chỉ để đổi tin cũ thành thẻ «đã có tin mới hơn» (khóa A:edt:) mà tin đã bị xóa → không phát tin mới vô ích
        if (/^A:edt:/.test(String(action.key))) { onResult({ kind: 'edited', msgId: action.msgId, action: action, notFound: true }); finish(); return; }
        var conv = { type: 'SEND', key: action.key, layer: action.card && action.card.layer, sound: action.sound === true, card: action.card, replaces: action.msgId };
        var ni = { action: conv, high: isHigh(action.card), seq: item.seq, converted: true, at: item.at };
        requeueFront(ni);
        finish();
        return;
      }
      if (action.type === 'DELETE' && /message to delete not found/i.test(desc)) {
        failStreak = 0;
        onResult({ kind: 'deleted', msgId: action.msgId, action: action, notFound: true });
        finish();
        return;
      }
      // RS1-07: HTML bị từ chối → thử lại MỘT lần bằng chữ thuần (cùng nội dung, bỏ thẻ), không để tin/cảnh báo mất
      if ((action.type === 'SEND' || action.type === 'EDIT') && !item.plain && code === 400 && /can't parse entities/i.test(desc)) {
        item.plain = true;
        log('Telegram không đọc được định dạng HTML, gửi lại bằng chữ thuần');
        requeueFront(item);
        finish();
        return;
      }
      // lỗi vĩnh viễn (400/403/...): bỏ, không thử lại
      log('Telegram từ chối ' + action.type + ': ' + code + ' ' + redact(desc));
      onResult({ kind: 'failed', action: action, reason: String(code) + ' ' + redact(desc) });
      finish();
    }

    function backoff(n) {
      var ms = cfg.tgBackoffBaseMs * Math.pow(2, n - 1);
      return Math.min(ms, cfg.tgBackoffMaxMs);
    }

    function run(item) {
      var call;
      try { call = buildCall(item.action, item); } catch (e) {
        log('Không dựng được tin: ' + redact(e && e.message));
        onResult({ kind: 'failed', action: item.action, reason: 'render' });
        finish();
        return;
      }
      item.sig = sigOf(call.params);
      // TM-02: sửa y nguyên nội dung tin đang hiển thị → không gọi mạng, coi như đã sửa
      if (call.method === 'editMessageText' && shown[item.action.msgId] === item.sig) {
        onResult({ kind: 'edited', msgId: item.action.msgId, action: item.action, unchanged: true });
        inflight = null;
        pump();
        return;
      }
      var pr;
      try { pr = Promise.resolve(transport(call.method, call.params)); } catch (e2) { pr = Promise.reject(e2); }
      pr.then(function (res) {
        handleResponse(item, res);
      }, function (err) {
        holdTemp(item, 'lỗi mạng ' + (err && typeof err.message === 'string' && err.message ? err.message : (err && err.name ? err.name : '')));
      });
    }

    return { enqueue: enqueue, size: size, stats: stats, auth: auth };
  }

  // ===================================================================== createPoller

  /**
   * createPoller({transport, now, cfg, store, tabId, onUpdate, onError, log})
   *   store.get(key) / store.set(key, value): bộ nhớ dùng chung giữa các tab (giá trị JSON thuần)
   *   onUpdate(evt): {kind:'message', text, from, messageId} | {kind:'callback', code, idx, queryId, msgId} | {kind:'command_cb', data, queryId, msgId, from}
   *   poll() -> Promise<{skipped?:true, count:int}>
   */
  function createPoller(opts) {
    opts = opts || {};
    var transport = opts.transport, now = opts.now, store = opts.store, tabId = opts.tabId;
    var cfg = mergeCfg(opts.cfg);
    var onUpdate = typeof opts.onUpdate === 'function' ? opts.onUpdate : function () {};
    var onError = typeof opts.onError === 'function' ? opts.onError : function () {};
    var log = typeof opts.log === 'function' ? opts.log : function (m) { if (typeof console !== 'undefined') console.error(m); };
    var auth = opts.auth || createAuth({ cfg: cfg, log: log });
    var LEADER = 'AWM2_tgLeader', OFFSET = 'AWM2_tgOffset', LASTOK = 'AWM2_tgLastPollOk';
    var firstOkDone = false, firstOkStale = false, lastOkWriteAt = null;
    var pollBlockedUntil = 0, conflictN = 0, lastClaimAt = null, lastClaimOk = false;
    var onStale = typeof opts.onStale === 'function' ? opts.onStale : function () {};
    var botName = typeof opts.botName === 'function' ? opts.botName : function () { return null; };

    function chatOk(chat) {
      return isObj(chat) && chat.id !== undefined && chat.id !== null && String(chat.id) === String(cfg.chatId);
    }
    // RS1-14: khi có cấu hình chủ đề (topic) chỉ nhận tin của đúng chủ đề đó
    function topicOk(msg) {
      var tid = cfg.topicId;
      if (tid === undefined || tid === null || tid === '') return true;
      return isObj(msg) && msg.message_thread_id !== undefined && msg.message_thread_id !== null && String(msg.message_thread_id) === String(tid);
    }
    // RS1-11: lệnh có hậu tố @tên_bot chỉ nhận khi đúng tên bot này (tên học được từ kết quả gửi tin); C15-F3: chưa biết tên → nhận
    function foreignCommand(text) {
      var m = /^\/[A-Za-z0-9_]+@([A-Za-z0-9_]+)/.exec(text);
      if (!m) return false;
      var mine = botName();
      if (typeof mine !== 'string' || mine === '') return false;      // C15-F3: chưa biết tên bot → nhận (lọc chat/topic đã đủ chặt)
      return mine.toLowerCase() !== m[1].toLowerCase();
    }

    // RS1-04/RS1-18: khóa lãnh đạo; ts ở tương lai (đồng hồ lùi / tab đồng hồ nhanh) coi là hết hạn; làm mới tối đa mỗi tgLeaderTtlMs/3
    function claim(force) {
      var t = now();
      if (!force && lastClaimAt !== null && t >= lastClaimAt && t - lastClaimAt < cfg.tgLeaderTtlMs / 3) return lastClaimOk;
      var ld = store.get(LEADER);
      lastClaimAt = t;
      if (isObj(ld) && ld.tab !== tabId && isNum(ld.ts) && ld.ts <= t && t - ld.ts < cfg.tgLeaderTtlMs) { lastClaimOk = false; return false; }
      store.set(LEADER, { tab: tabId, ts: t });
      lastClaimOk = true;
      return true;
    }

    function parseCb(data) {
      var m = /^a:(ack|re|mute|drop|watch|unwatch|wadd|wall):(\d+)$/.exec(typeof data === 'string' ? data : '');       // rc12: wadd = nút ➕ của thẻ đề xuất wishlist (số = mã người); rc13: wall = nút «Thêm hết bậc A» (số luôn là 1)
      if (m) return { code: m[1], idx: parseInt(m[2], 10) };
      // rc14: nút mức nhắc của wishlist. wo = mở bảng chọn, wx = đóng (số = mã người); wn / wj = đặt mức «còn thiếu» / «được cộng» (số thứ hai = mức, 0 = tắt)
      m = /^a:(wo|wx):(\d+)$/.exec(typeof data === 'string' ? data : '');
      if (m) return { code: m[1], idx: parseInt(m[2], 10) };
      m = /^a:(wn|wj):(\d+):(\d{1,6})$/.exec(typeof data === 'string' ? data : '');
      if (m) return { code: m[1], idx: parseInt(m[2], 10), val: parseInt(m[3], 10) };
      // rc17: nút «🔕 Tắt nhắc AW này»: a:wm:<mã người>:<Q của cấp>:<nhãn base36 của b> (val = Q, tag = nhãn)
      m = /^a:wm:(\d+):(\d{1,9}):([0-9a-z]{1,8})$/.exec(typeof data === 'string' ? data : '');
      return m ? { code: 'wm', idx: parseInt(m[1], 10), val: parseInt(m[2], 10), tag: m[3] } : null;
    }

    function poll() {
      var t0 = now();
      if (pollBlockedUntil > t0 + cfg.tgMaxWaitMs) pollBlockedUntil = t0 + cfg.tgMaxWaitMs;      // RS1-18: trần chờ khi đồng hồ lùi
      if (!claim(true)) return Promise.resolve({ skipped: true, count: 0, reason: 'not_leader' });
      if (t0 < pollBlockedUntil) return Promise.resolve({ skipped: true, count: 0, reason: 'backoff' });
      if (auth.wait(now()) > 0) return Promise.resolve({ skipped: true, count: 0, reason: 'auth' });
      var off = store.get(OFFSET);
      var params = { timeout: 0, allowed_updates: ['message', 'callback_query'] };
      if (isNum(off)) params.offset = off;
      var pr;
      try { pr = Promise.resolve(transport('getUpdates', params)); } catch (e) { pr = Promise.reject(e); }
      return pr.then(function (res) {
        store.set(LEADER, { tab: tabId, ts: now() });
        if (!isObj(res) || res.ok !== true) {
          var code = isObj(res) ? res.error_code : undefined;
          if (isAuthCode(code)) {
            auth.fail(code, now());
            return { skipped: false, count: 0, error: code };
          }
          if (code === 429) {
            var ra = isObj(res.parameters) && isNum(res.parameters.retry_after) ? res.parameters.retry_after : 1;
            ra = Math.min(Math.max(ra, 1), Math.floor(cfg.tgMaxWaitMs / 1000));
            pollBlockedUntil = now() + ra * 1000;
          }
          // RS1-17: 409 = nơi khác đang hỏi getUpdates cùng bot: giãn dần (30 s → 5 phút), một dòng log khi chuyển trạng thái, không onError
          if (code === 409) {
            var wait = Math.min(cfg.pollConflictBaseMs * Math.pow(2, conflictN), cfg.pollConflictMaxMs);
            pollBlockedUntil = now() + wait;
            if (conflictN === 0) log('getUpdates bị xung đột (409): nơi khác đang hỏi cập nhật của bot này, giãn nhịp hỏi');
            conflictN++;
            return { skipped: false, count: 0, error: code };
          }
          log('getUpdates lỗi: ' + code + ' ' + redact(descOf(res)));
          onError({ kind: 'poll_error', code: code });
          return { skipped: false, count: 0, error: code };
        }
        auth.ok();
        // C15-F3: nút bấm "tồn đọng" = nằm trong lượt hỏi thành công đầu tiên của poller này và lần hỏi thành công trước đó đã quá callbackMaxAgeSec (hoặc không có/không hợp lệ/ở tương lai)
        var tOk = now();
        if (!firstOkDone) {
          firstOkDone = true;
          var cbGap = isNum(cfg.callbackMaxAgeSec) && cfg.callbackMaxAgeSec > 0 ? cfg.callbackMaxAgeSec : 0;
          if (cbGap > 0) {
            var prevOk;
            try { prevOk = store.get(LASTOK); } catch (e5) { prevOk = undefined; }
            firstOkStale = !isNum(prevOk) || prevOk > tOk || tOk - prevOk > cbGap * 1000;
          }
        }
        if (lastOkWriteAt === null || tOk < lastOkWriteAt || tOk - lastOkWriteAt >= 30000) {
          lastOkWriteAt = tOk;
          try { store.set(LASTOK, tOk); } catch (e6) { /* bỏ qua */ }
        }
        var staleCb = firstOkStale; firstOkStale = false;
        if (conflictN > 0) { conflictN = 0; log('getUpdates hỏi lại được bình thường'); }
        var ups = Array.isArray(res.result) ? res.result : [];
        var count = 0, maxId = null, answers = [], oldCount = 0, marks = [], kbNow = {};
        var nowS = now() / 1000;
        var cmdMax = isNum(cfg.commandMaxAgeSec) && cfg.commandMaxAgeSec > 0 ? cfg.commandMaxAgeSec : 0;
        var isOld = function (dateS, maxS) { return maxS > 0 && isNum(dateS) && nowS - dateS > maxS; };      // date ở tương lai (đồng hồ lệch) = mới
        for (var i = 0; i < ups.length; i++) {
          var u = ups[i];
          if (!isObj(u)) continue;
          if (isNum(u.update_id) && (maxId === null || u.update_id > maxId)) maxId = u.update_id;
          if (isObj(u.message)) {
            if (!chatOk(u.message.chat)) continue;
            if (!topicOk(u.message)) continue;
            if (typeof u.message.text !== 'string') continue;
            // RS1-15: lệnh gửi lúc script chưa chạy (cũ hơn commandMaxAgeSec) không thực hiện, chỉ đếm để báo một tin
            if (isOld(u.message.date, cmdMax)) { oldCount++; continue; }
            if (foreignCommand(u.message.text)) continue;
            count++;
            onUpdate({ kind: 'message', text: u.message.text, from: u.message.from || null, messageId: u.message.message_id });
          } else if (isObj(u.callback_query)) {
            var q = u.callback_query;
            if (!isObj(q.message) || !chatOk(q.message.chat)) continue;
            var cb = parseCb(q.data);
            // topic khác: không xử lý, chỉ tắt vòng quay của nút (im lặng).
            // C17 (KL-C7 V6): nút a:* chỉ có trên tin của chính script này; tin không còn mang message_thread_id (Telegram trả tin quá 48 giờ ở dạng rút gọn) vẫn được nhận
            var noThread = q.message.message_thread_id === undefined || q.message.message_thread_id === null;
            if (!(cb && noThread) && !topicOk(q.message)) { answers.push({ id: q.id }); continue; }
            if (staleCb) { answers.push({ id: q.id, text: 'Nút này đã cũ, gõ /status' }); continue; }
            // C17: lời xác nhận hiện trên Telegram khi bấm nút = chuỗi onUpdate trả về (trước đây luôn trả lời trống nên người bấm không thấy gì)
            var ev = null;
            if (!cb) {
              // SPEC 13.1: nút cũ của bản 1.8.0 (cmd_summary, cmd_near, cmd_refresh) → sự kiện command_cb
              if (typeof q.data === 'string' && /^cmd_(summary|near|refresh)$/.test(q.data)) {
                ev = { kind: 'command_cb', data: q.data, queryId: q.id, msgId: q.message.message_id, from: q.from || null };
              }
            } else {
              // C18: bàn phím hiện có của tin vừa bấm. KL-C8 V3: nhiều lượt bấm trên CÙNG một tin trong một lượt hỏi nối tiếp nhau trên bàn phím mới nhất
              var mid0 = q.message.message_id;
              ev = { kind: 'callback', code: cb.code, idx: cb.idx, queryId: q.id, msgId: mid0, from: q.from || null,
                markup: Object.prototype.hasOwnProperty.call(kbNow, mid0) ? kbNow[mid0] : (isObj(q.message.reply_markup) ? q.message.reply_markup : null) };
            }
            if (!ev) { answers.push({ id: q.id, text: 'Nút không còn dùng được' }); continue; }
            if (cb && cb.val !== undefined) ev.val = cb.val;
            if (cb && cb.tag !== undefined) ev.tag = cb.tag;       // rc17: nút 🔕 mang thêm nhãn của AW       // rc14: nút mức nhắc (wn / wj) mang thêm một số; các nút khác giữ nguyên dạng sự kiện cũ
            count++;
            var said;
            try { said = onUpdate(ev); } catch (e7) { said = 'Lỗi khi xử lý nút, thử lại'; log('xử lý nút lỗi: ' + (e7 && e7.message)); }
            // onUpdate trả chuỗi (lời xác nhận) hoặc {text, markup}; markup = bàn phím mới của tin vừa bấm (C18)
            // {edited: true} = chính tin đó vừa có một EDIT (sửa cả chữ lẫn nút): KL-C8 V1: bỏ lệnh đổi nhãn ĐANG CHỜ của tin đó (bàn phím ấy đã cũ);
            // lượt bấm sau đó trong cùng lượt hỏi vẫn được đặt nhãn mới
            if (isObj(said)) {
              var mid1 = q.message.message_id;
              if (said.edited === true) delete kbNow[mid1];
              if (isObj(said.markup) && Array.isArray(said.markup.inline_keyboard) && said.markup.inline_keyboard.length) {
                if (!Object.prototype.hasOwnProperty.call(kbNow, mid1)) marks.push(mid1);
                kbNow[mid1] = said.markup;
              }
              said = said.text;
            }
            answers.push({ id: q.id, text: typeof said === 'string' && said !== '' ? (said.length > 190 ? said.slice(0, 189) + '…' : said) : undefined });
          }
        }
        if (maxId !== null) store.set(OFFSET, maxId + 1);
        if (oldCount > 0) { try { onStale(oldCount); } catch (e4) { /* bỏ qua */ } }
        for (var j = 0; j < answers.length; j++) {
          try {
            var ap = { callback_query_id: answers[j].id };
            if (answers[j].text) ap.text = answers[j].text;
            // C17 (KL-C7 V2): trả lời nút bị Telegram từ chối (ví dụ «query is too old») phải để lại một dòng log để chẩn đoán
            Promise.resolve(transport('answerCallbackQuery', ap)).then(function (r) {
              if (!isObj(r) || r.ok !== true) log('trả lời nút bị từ chối: ' + (isObj(r) ? r.error_code + ' ' + redact(descOf(r)) : 'không có phản hồi'));
            }, function () { log('trả lời nút lỗi mạng'); });
          } catch (e3) { /* bỏ qua */ }
        }
        // C18: đổi nhãn nút của đúng tin vừa bấm. «message is not modified» là bình thường (bấm lại cùng phút); lỗi khác chỉ ghi log.
        // Mỗi tin tối đa MỘT lệnh mỗi lượt hỏi, mang bàn phím cuối cùng sau mọi lượt bấm của lượt đó.
        for (var mi = 0; mi < marks.length; mi++) {
          if (!Object.prototype.hasOwnProperty.call(kbNow, marks[mi])) continue;
          var kbSend = kbNow[marks[mi]];
          delete kbNow[marks[mi]];      // một tin có thể nằm hai lần trong marks (bị bỏ rồi được đặt lại): chỉ gửi một lần
          try {
            Promise.resolve(transport('editMessageReplyMarkup', { chat_id: cfg.chatId, message_id: marks[mi], reply_markup: kbSend })).then(function (r) {
              if (isObj(r) && r.ok === true) return;
              var d = descOf(r);
              if (d.indexOf('message is not modified') < 0) log('đổi nhãn nút bị từ chối: ' + (isObj(r) ? r.error_code + ' ' + redact(d) : 'không có phản hồi'));
            }, function () { log('đổi nhãn nút lỗi mạng'); });
          } catch (e8) { /* bỏ qua */ }
        }
        return { skipped: false, count: count };
      }, function (err) {
        log('getUpdates lỗi mạng ' + (err && err.name ? err.name : ''));
        onError({ kind: 'poll_network' });
        return { skipped: false, count: 0, error: 'network' };
      });
    }

    // nhả khóa lãnh đạo (pagehide): đặt ts = 0 nếu khóa đang là của tab này
    function release() {
      var ld = store.get(LEADER);
      if (isObj(ld) && ld.tab === tabId) store.set(LEADER, { tab: tabId, ts: 0 });
      lastClaimAt = null; lastClaimOk = false;
    }
    return { poll: poll, lead: function () { return claim(false); }, release: release };
  }

  return { DEFAULTS: DEFAULTS, createQueue: createQueue, createPoller: createPoller, createAuth: createAuth, redact: redact };
});

/* ===== relay.js ===== */
/* relay.js — kênh nối giữa hai userscript qua REST của Firebase Realtime Database (RTDB), gọi bằng GM_xmlhttpRequest.
 * UMD, tên toàn cục AWRelay. Thuần: không đụng DOM, không tự gọi mạng (mọi yêu cầu đi qua opts.request).
 * BÍ MẬT: baseUrl và room là bí mật của User. Chúng KHÔNG BAO GIỜ nằm trong log, lỗi, ngoại lệ hay getState().
 * Dữ liệu có cấu trúc của game phải đi dưới dạng MỘT CHUỖI JSON (xem encodeBoard): RTDB bỏ null, mảng rỗng, đối tượng rỗng. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AWRelay = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_BOARD_CHARS = 200000;      // độ dài tối đa của chuỗi JSON bảng điểm
  var MAX_BODY_CHARS = 4000000;      // trần thân yêu cầu ghi
  var MAX_DEPTH = 32;                // RTDB: sâu tối đa 32 tầng
  var SEG_RE = /^[A-Za-z0-9_-]{1,100}$/;
  var ROOM_RE = /^[A-Za-z0-9_-]{32,64}$/;
  var REMOTE_RE = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?){0,6}\.(?:firebaseio\.com|firebasedatabase\.app)$/i;
  var LOCAL_RE = /^http:\/\/(?:127\.0\.0\.1|localhost):([0-9]{1,5})$/i;
  var BAD_KEY_RE = /[.$#\[\]\/\u0000-\u001f\u007f]/;
  var HEX = '0123456789abcdef';

  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  // ------------------------------------------------------------------ cấu hình
  // Trả { ok:true } hoặc { ok:false, code } (code chỉ là tên trường, KHÔNG chứa giá trị).
  function validateConfig(o) {
    if (!o || typeof o !== 'object') return { ok: false, code: 'bad_opts' };
    if (typeof o.request !== 'function') return { ok: false, code: 'bad_request_fn' };
    var b = o.baseUrl;
    if (typeof b !== 'string' || b.length > 300) return { ok: false, code: 'bad_baseUrl' };
    var okBase = REMOTE_RE.test(b);
    if (!okBase && o.allowLocal === true) {
      var m = LOCAL_RE.exec(b);
      if (m) { var port = Number(m[1]); okBase = port >= 1 && port <= 65535 && String(port) === m[1]; }
    }
    if (!okBase) return { ok: false, code: 'bad_baseUrl' };
    if (typeof o.room !== 'string' || !ROOM_RE.test(o.room)) return { ok: false, code: 'bad_room' };
    return { ok: true };
  }

  // ------------------------------------------------------------------ băm và mã hóa bảng điểm
  function fnv1a(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    var out = '';
    for (var k = 7; k >= 0; k--) out += HEX.charAt((h >>> (k * 4)) & 15);
    return out;
  }
  // { ts, rd } -> { ts, h, s }; s là CHUỖI JSON của rd. Trả null nếu không mã hóa được.
  function encodeBoard(b) {
    if (!isObj(b) || !isNum(b.ts)) return null;
    var s;
    try { s = JSON.stringify(b.rd); } catch (e) { return null; }
    if (typeof s !== 'string' || s.length > MAX_BOARD_CHARS) return null;
    return { ts: b.ts, h: fnv1a(s), s: s };
  }
  // node -> { ts, rd } hoặc null (hỏng, quá dài, h lệch)
  function decodeBoard(node) {
    if (!isObj(node) || !isNum(node.ts) || typeof node.s !== 'string' || typeof node.h !== 'string') return null;
    if (node.s.length > MAX_BOARD_CHARS) return null;
    if (fnv1a(node.s) !== node.h) return null;
    var rd;
    try { rd = JSON.parse(node.s); } catch (e) { return null; }
    return { ts: node.ts, rd: rd };
  }

  // ------------------------------------------------------------------ bộ tách SSE
  // push(mảnh) nhận chuỗi hoặc byte (Uint8Array / ArrayBuffer), mảnh có thể cắt ở bất kỳ vị trí nào; trả mảng { event, data }.
  function createSseParser(popts) {
    var maxBuf = popts && isNum(popts.maxBuf) ? popts.maxBuf : 16000000;
    var dec = null;
    try { if (typeof TextDecoder === 'function') dec = new TextDecoder('utf-8'); } catch (e) { dec = null; }
    var buf = '', eventName = '', dataLines = [], hasData = false, first = true, crPending = false, over = false;
    function handleLine(line, out) {
      if (first) { first = false; if (line.charCodeAt(0) === 0xFEFF) line = line.slice(1); }
      if (line === '') {
        if (hasData) out.push({ event: eventName || 'message', data: dataLines.join('\n') });
        eventName = ''; dataLines = []; hasData = false;
        return;
      }
      if (line.charAt(0) === ':') return;
      var ci = line.indexOf(':'), field, value;
      if (ci < 0) { field = line; value = ''; } else { field = line.slice(0, ci); value = line.slice(ci + 1); if (value.charAt(0) === ' ') value = value.slice(1); }
      if (field === 'event') eventName = value;
      else if (field === 'data') { dataLines.push(value); hasData = true; }
    }
    function pushText(text) {
      var out = [];
      if (crPending && text.charAt(0) === '\n') text = text.slice(1);
      crPending = false;
      buf += text;
      var i = 0, n = buf.length, start = 0;
      while (i < n) {
        var c = buf.charCodeAt(i);
        if (c === 10 || c === 13) {
          var line = buf.slice(start, i);
          if (c === 13) { if (i + 1 < n) { if (buf.charCodeAt(i + 1) === 10) i++; } else crPending = true; }
          i++; start = i;
          handleLine(line, out);
        } else i++;
      }
      buf = buf.slice(start);
      if (buf.length > maxBuf) { buf = ''; eventName = ''; dataLines = []; hasData = false; over = true; }
      return out;
    }
    return {
      push: function (chunk) {
        if (typeof chunk === 'string') return pushText(chunk);
        if (chunk && (chunk instanceof Uint8Array || chunk instanceof ArrayBuffer || (chunk.buffer && typeof chunk.byteLength === 'number'))) {
          if (!dec) return [];
          var u8 = chunk instanceof ArrayBuffer ? new Uint8Array(chunk) : (chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk.buffer, chunk.byteOffset || 0, chunk.byteLength));
          return pushText(dec.decode(u8, { stream: true }));
        }
        return [];
      },
      overflowed: function () { return over; }
    };
  }

  // ------------------------------------------------------------------ cây cục bộ (áp put/patch theo path)
  // Khóa của RTDB: cấm . $ # [ ] / và ký tự điều khiển; không nhận __proto__.
  function splitKeyPath(p, absolute) {
    if (typeof p !== 'string') return null;
    if (absolute) { if (p.charAt(0) !== '/') return null; if (p === '/') return []; p = p.slice(1); }
    var parts = p.split('/');
    for (var i = 0; i < parts.length; i++) {
      var k = parts[i];
      if (k.length === 0 || k.length > 768 || k === '__proto__' || BAD_KEY_RE.test(k)) return null;
    }
    return parts;
  }
  function emptyObj(x) { return x !== null && typeof x === 'object' && Object.keys(x).length === 0; }
  // Gán value tại parts; value === null là xóa (và dọn các cha rỗng như RTDB). Trả cây mới (gốc có thể đổi).
  function setAt(rootNode, parts, value) {
    if (parts.length === 0) return value;
    if (rootNode === null || typeof rootNode !== 'object') {
      if (value === null) return rootNode === undefined ? null : rootNode;
      rootNode = {};
    }
    var node = rootNode, stack = [];
    for (var i = 0; i < parts.length - 1; i++) {
      var k = parts[i];
      var nx = hasOwn(node, k) ? node[k] : undefined;
      if (nx === null || nx === undefined || typeof nx !== 'object') {
        if (value === null) return rootNode;
        nx = {}; node[k] = nx;
      }
      stack.push([node, k]);
      node = nx;
    }
    var last = parts[parts.length - 1];
    if (value === null) {
      if (hasOwn(node, last)) delete node[last];
      for (var j = stack.length - 1; j >= 0; j--) { var pn = stack[j][0], pk = stack[j][1]; if (emptyObj(pn[pk])) delete pn[pk]; else break; }
      return emptyObj(rootNode) ? null : rootNode;
    }
    node[last] = value;
    return rootNode;
  }
  function clone(x) { return x === undefined ? null : JSON.parse(JSON.stringify(x)); }
  // Áp một tin SSE (name = 'put' | 'patch', d = { path, data }) vào cây; trả { ok, tree }.
  function applyEvent(tree, name, d) {
    if (!isObj(d) || typeof d.path !== 'string' || !('data' in d)) return { ok: false, tree: tree };
    var parts = splitKeyPath(d.path, true);
    if (parts === null) return { ok: false, tree: tree };
    var t = tree === undefined ? null : tree;
    if (name === 'put') return { ok: true, tree: setAt(t, parts, d.data === undefined ? null : clone(d.data)) };
    if (name === 'patch') {
      if (!isObj(d.data)) return { ok: false, tree: tree };
      var keys = Object.keys(d.data), plan = [];
      for (var i = 0; i < keys.length; i++) {
        var sub = splitKeyPath(keys[i], false);
        if (sub === null) return { ok: false, tree: tree };
        plan.push([parts.concat(sub), d.data[keys[i]] === undefined ? null : clone(d.data[keys[i]])]);
      }
      for (var j = 0; j < plan.length; j++) t = setAt(t, plan[j][0], plan[j][1]);
      return { ok: true, tree: t };
    }
    return { ok: false, tree: tree };
  }

  // ------------------------------------------------------------------ kiểm giá trị ghi
  function byteLen(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); n += c < 0x80 ? 1 : (c < 0x800 ? 2 : (c >= 0xD800 && c < 0xDC00 ? (i++, 4) : 3)); }
    return n;
  }
  function keysOk(v, depth) {
    if (depth > MAX_DEPTH) return false;
    if (v === null || typeof v !== 'object') return true;
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) if (!keysOk(v[i], depth + 1)) return false; return true; }
    var ks = Object.keys(v);
    for (var j = 0; j < ks.length; j++) {
      if (BAD_KEY_RE.test(ks[j]) || ks[j].length === 0 || byteLen(ks[j]) > 768) return false;
      if (!keysOk(v[ks[j]], depth + 1)) return false;
    }
    return true;
  }
  function headerOf(r, name) {
    var s = r && r.responseHeaders;
    if (typeof s !== 'string') return null;
    var lines = s.split(/\r?\n/), want = name.toLowerCase();
    for (var i = 0; i < lines.length; i++) {
      var ci = lines[i].indexOf(':');
      if (ci > 0 && lines[i].slice(0, ci).trim().toLowerCase() === want) return lines[i].slice(ci + 1).trim();
    }
    return null;
  }

  // ------------------------------------------------------------------ máy khách
  function createClient(opts) {
    var v = validateConfig(opts);
    if (!v.ok) { var err = new Error('relay: cau hinh khong hop le (' + v.code + ')'); err.code = v.code; throw err; }
    var request = opts.request;
    var baseUrl = opts.baseUrl.toLowerCase();
    var room = opts.room;
    var now = typeof opts.now === 'function' ? opts.now : function () { return Date.now(); };
    var setTimerFn = typeof opts.setTimer === 'function' ? opts.setTimer : function (fn, ms) { return setTimeout(fn, ms); };
    var clearTimerFn = typeof opts.clearTimer === 'function' ? opts.clearTimer : function (h) { clearTimeout(h); };
    var random = typeof opts.random === 'function' ? opts.random : Math.random;
    var logFn = typeof opts.log === 'function' ? opts.log : null;
    var CFG = {
      timeoutMs: isNum(opts.timeoutMs) ? opts.timeoutMs : 30000,          // thời hạn của GM_xmlhttpRequest cho yêu cầu thường
      guardExtraMs: isNum(opts.guardExtraMs) ? opts.guardExtraMs : 15000, // đồng hồ canh = thời hạn + phần này
      staleMs: isNum(opts.staleMs) ? opts.staleMs : 45000,                // không tin nào (kể cả keep-alive) trong ngần này thì nối lại
      firstMsgMs: isNum(opts.firstMsgMs) ? opts.firstMsgMs : 10000,       // sau khi nối mà chưa có tin nào
      pollMs: isNum(opts.pollMs) ? opts.pollMs : 2000,
      backoffBaseMs: isNum(opts.backoffBaseMs) ? opts.backoffBaseMs : 1000,
      backoffCapMs: isNum(opts.backoffCapMs) ? opts.backoffCapMs : 30000,
      recycleBytes: isNum(opts.recycleBytes) ? opts.recycleBytes : 2000000, // nối lại khi một kết nối đã nhận ngần này ký tự (responseText không thu nhỏ được)
      recycleMs: isNum(opts.recycleMs) ? opts.recycleMs : 900000,
      maxNoData: isNum(opts.maxNoData) ? opts.maxNoData : 2,              // số lần nối liên tiếp không có tin nào thì coi là môi trường không giao dữ liệu dần
      mode: opts.mode === 'stream' || opts.mode === 'poll' ? opts.mode : 'auto',
      // 'auto' (mặc định): thử 'stream' (responseType:'stream', KHÔNG đặt timeout: chạy trên Firefox + Tampermonkey 5.5), rồi 'progress' (onprogress + responseText: trình quản lý khác/Chrome), rồi mới hỏi vòng
      streamMode: opts.streamMode === 'rsc' || opts.streamMode === 'stream' || opts.streamMode === 'progress' ? opts.streamMode : 'auto'
    };
    var AUTO_MODES = ['stream', 'progress'];
    var S = { streamOpens: 0, reconnects: 0, messages: 0, keepAlives: 0, puts: 0, patches: 0, changes: 0, badMessages: 0, unknownEvents: 0,
      polls: 0, pollChanges: 0, resets: 0, recycles: 0, bytes: 0, noData: 0, nonProgressive: 0, requestsOk: 0, requestsFailed: 0,
      modeSwitches: 0, restBytes: 0, sumPolls: 0, boardFetches: 0, boardChanges: 0, boardsPublished: 0,
      lastAliveAt: null, lastMessageAt: null, lastErrorCode: null, fallbacks: 0 };
    var stopped = false;
    var timers = [];        // { h }
    var active = [];        // { abort: fn, owner }
    var listeners = [];

    function log(msg) { if (logFn) { try { logFn('[relay] ' + msg); } catch (e) { /* bỏ qua */ } } }
    function setErr(code) { S.lastErrorCode = code; }

    // ---- hẹn giờ có sổ sách
    function setT(fn, ms) {
      var w = { h: null, dead: false };
      w.h = setTimerFn(function () { if (w.dead) return; w.dead = true; var i = timers.indexOf(w); if (i >= 0) timers.splice(i, 1); fn(); }, Math.max(0, ms));
      timers.push(w);
      return w;
    }
    function clearT(w) {
      if (!w) return;
      w.dead = true;
      var i = timers.indexOf(w); if (i >= 0) timers.splice(i, 1);
      try { clearTimerFn(w.h); } catch (e) { /* bỏ qua */ }
    }
    function track(abortFn, owner) { var t = { abort: abortFn, owner: owner || null }; active.push(t); return t; }
    function untrack(t) { var i = active.indexOf(t); if (i >= 0) active.splice(i, 1); }
    function abortOwner(owner) {
      var mine = active.filter(function (t) { return t.owner === owner; });
      for (var i = 0; i < mine.length; i++) { untrack(mine[i]); try { mine[i].abort(); } catch (e) { /* bỏ qua */ } }
    }

    // ---- địa chỉ (bí mật: chỉ dựng ở đây, không bao giờ đưa ra ngoài trừ vào lời gọi request)
    function checkPath(p) {
      var segs = Array.isArray(p) ? p : (typeof p === 'string' ? p.split('/') : null);
      if (!segs || segs.length === 0 || segs.length > 16) return null;
      for (var i = 0; i < segs.length; i++) if (typeof segs[i] !== 'string' || !SEG_RE.test(segs[i])) return null;
      return segs.slice();
    }
    function urlOf(segs, query) { return baseUrl + '/aw/' + room + '/' + segs.join('/') + '.json' + (query ? '?' + query : ''); }
    function fail(kind, status) { return { ok: false, kind: kind, status: status || 0 }; }

    // ---- yêu cầu thường. Lời hứa LUÔN xong (resolve với { ok:false, kind, status }), không bao giờ reject.
    function call(method, segs, o) {
      o = o || {};
      if (stopped) return Promise.resolve(fail('stopped', 0));
      return new Promise(function (resolve) {
        var done = false, guard = null, token = null, handle = null;
        function finish(res) {
          if (done) return;
          done = true;
          if (guard) clearT(guard);
          if (token) untrack(token);
          if (res.ok) S.requestsOk++; else { S.requestsFailed++; setErr(res.kind === 'http' || res.kind === 'conflict' ? 'http_' + res.status : res.kind); }
          resolve(res);
        }
        try {
          token = track(function () { try { if (handle && typeof handle.abort === 'function') handle.abort(); } catch (e) { /* bỏ qua */ } finish(fail('abort', 0)); }, o.owner);
          guard = setT(function () { finish(fail('timeout', 0)); try { if (handle && typeof handle.abort === 'function') handle.abort(); } catch (e) { /* bỏ qua */ } }, CFG.timeoutMs + CFG.guardExtraMs);
          var headers = {};
          if (o.etag) headers['X-Firebase-ETag'] = 'true';
          if (o.ifMatch) headers['if-match'] = o.ifMatch;
          if (o.body !== undefined) headers['Content-Type'] = 'application/json';
          var d = {
            method: method, url: urlOf(segs, o.query), headers: headers, timeout: CFG.timeoutMs,
            onload: function (r) {
              var st = r && isNum(r.status) ? r.status : 0;
              if (r && typeof r.responseText === 'string') S.restBytes += r.responseText.length;
              if (st >= 200 && st < 300) {
                var res = { ok: true, status: st };
                if (o.wantBody) {
                  var txt = typeof r.responseText === 'string' ? r.responseText : '';
                  if (st === 204 || txt === '') res.value = null;
                  else { try { res.value = JSON.parse(txt); } catch (e) { return finish(fail('badjson', st)); } }
                  res.etag = headerOf(r, 'etag');
                }
                return finish(res);
              }
              finish(fail(st === 412 ? 'conflict' : 'http', st));
            },
            onerror: function () { finish(fail('network', 0)); },
            ontimeout: function () { finish(fail('timeout', 0)); },
            onabort: function () { finish(fail('abort', 0)); }
          };
          if (o.body !== undefined) d.data = o.body;
          handle = request(d);
        } catch (e) { finish(fail('network', 0)); }
      });
    }

    function writeCheck(value, needObj) {
      if (value === null || value === undefined || typeof value === 'function' || typeof value === 'symbol') return 'bad_value';
      if (needObj && !isObj(value)) return 'bad_value';
      if (needObj && Object.keys(value).length === 0) return 'bad_value';
      var s;
      try { s = JSON.stringify(value); } catch (e) { return 'bad_value'; }
      if (typeof s !== 'string') return 'bad_value';
      if (s.length > MAX_BODY_CHARS) return 'too_big';
      if (needObj) { // patch: khóa cấp 1 có thể là đường dẫn nhiều tầng "a/b" (cập nhật nhiều đường dẫn)
        var pk = Object.keys(value);
        for (var i = 0; i < pk.length; i++) {
          if (splitKeyPath(pk[i], false) === null || !keysOk(value[pk[i]], 2)) return 'bad_value';
        }
        return s;
      }
      if (!keysOk(value, 1)) return 'bad_value';
      return s;
    }
    function write(method, path, value, needObj, extra) {
      var segs = checkPath(path);
      if (!segs) return Promise.resolve(fail('bad_path', 0));
      var s = writeCheck(value, needObj);
      if (s === 'bad_value' || s === 'too_big') return Promise.resolve(fail(s, 0));
      // rc19: Firebase THẬT từ chối (400 «Mixing … print=silent and if-match … is not supported») mọi yêu cầu có if-match mà còn print=silent → ghi có điều kiện KHÔNG kèm print=silent (thành công trả 200 + nội dung vừa ghi, 412 khi ETag lệch).
      var cond = !!(extra && extra.ifMatch);
      return call(method, segs, { query: cond ? undefined : 'print=silent', body: s, ifMatch: cond ? extra.ifMatch : undefined });
    }
    function put(path, value, extra) { return write('PUT', path, value, false, extra); }
    function patch(path, obj) { return write('PATCH', path, obj, true, null); }
    function remove(path) {
      var segs = checkPath(path);
      if (!segs) return Promise.resolve(fail('bad_path', 0));
      return call('DELETE', segs, { query: 'print=silent' });
    }
    function get(path) {
      var segs = checkPath(path);
      if (!segs) return Promise.resolve(fail('bad_path', 0));
      return call('GET', segs, { etag: true, wantBody: true });
    }

    // ---- lắng nghe
    function backoffMs(n) {
      var d = Math.min(CFG.backoffCapMs, CFG.backoffBaseMs * Math.pow(2, Math.max(0, n - 1)));
      return Math.floor(d * (0.5 + 0.5 * random()));
    }
    function treeKey(t) { try { return JSON.stringify(t === undefined ? null : t); } catch (e) { return ''; } }
    function notify(L, info) {
      var k = treeKey(L.tree);
      if (L.notified && k === L.lastKey) return;
      L.notified = true; L.lastKey = k;
      S.changes++;
      info.mode = L.mode; info.initial = L.notifiedCount === 0; L.notifiedCount++;
      try { L.onChange(clone(L.tree), info); } catch (e) { log('onChange nem loi'); }
    }
    function teardownConn(L) {
      L.gen++;
      if (L.timer) { clearT(L.timer); L.timer = null; }
      if (L.reader) { try { L.reader.cancel(); } catch (e) { /* bỏ qua */ } L.reader = null; }
      abortOwner(L);
      L.handle = null;
    }
    function stopListener(L) {
      if (L.stopped) return;
      L.stopped = true;
      teardownConn(L);
      var i = listeners.indexOf(L); if (i >= 0) listeners.splice(i, 1);
    }
    function reconnect(L, code) {
      if (L.stopped || stopped) return;
      setErr(code);
      teardownConn(L);
      L.attempts++;
      S.reconnects++;
      var ms = backoffMs(L.attempts);
      log('noi lai sau ' + ms + ' ms (' + code + ')');
      var gen = L.gen;
      L.timer = setT(function () { L.timer = null; if (!L.stopped && L.gen === gen) openStream(L); }, ms);
    }
    function switchToPoll(L, code) {
      if (L.stopped || stopped) return;
      setErr(code);
      S.fallbacks++;
      teardownConn(L);
      L.mode = 'poll';
      L.pollFails = 0;
      log('chuyen sang hoi vong (' + code + ')');
      pollOnce(L);
    }
    function openStream(L) {
      if (L.stopped || stopped) return;
      teardownConn(L);
      var gen = ++L.gen;
      function cur() { return !L.stopped && !stopped && L.gen === gen; }
      var parser = createSseParser();
      var conn = { offset: 0, msgs: 0, bytes: 0, progressive: false, startedAt: now(), reading: false };
      L.mode = 'stream';
      S.streamOpens++;
      function arm(ms) { if (L.timer) clearT(L.timer); L.timer = setT(function () { L.timer = null; if (cur()) onWatchdog(); }, ms); }
      function onWatchdog() {
        if (conn.msgs === 0) {
          S.noData++; L.noDataStreak++;
          if (CFG.mode === 'auto' && L.noDataStreak >= CFG.maxNoData) {
            if (CFG.streamMode === 'auto' && !L.everGotMsg && L.autoIdx < AUTO_MODES.length - 1) { L.autoIdx++; L.noDataStreak = 0; S.modeSwitches++; return reconnect(L, 'no_data'); }
            return switchToPoll(L, 'no_data');
          }
          return reconnect(L, 'no_data');
        }
        reconnect(L, 'stale');
      }
      function handleMessages(msgs, fromLoad) {
        if (!msgs.length) return true;
        for (var i = 0; i < msgs.length; i++) {
          var m = msgs[i];
          conn.msgs++; L.everGotMsg = true; S.messages++; S.lastMessageAt = now(); S.lastAliveAt = S.lastMessageAt;
          if (!fromLoad) conn.progressive = true;
          L.attempts = 0; L.noDataStreak = 0;
          if (m.event === 'keep-alive') { S.keepAlives++; continue; }
          if (m.event === 'cancel' || m.event === 'auth_revoked') { reconnect(L, m.event); return false; }
          if (m.event !== 'put' && m.event !== 'patch') { S.unknownEvents++; continue; }
          var d;
          try { d = JSON.parse(m.data); } catch (e) { d = undefined; }
          var r = applyEvent(L.tree, m.event, d);
          if (!r.ok) { S.badMessages++; continue; }
          L.tree = r.tree;
          if (m.event === 'put') S.puts++; else S.patches++;
          notify(L, { event: 'stream' }); // sau MỖI tin đã áp (không gộp)
          if (!cur()) return false;
        }
        return true;
      }
      function feedText(text, fromLoad) {
        if (typeof text !== 'string') return true;
        if (text.length < conn.offset) { conn.offset = 0; parser = createSseParser(); S.resets++; }
        if (text.length === conn.offset) return true;
        var chunk = text.slice(conn.offset);
        conn.offset = text.length; conn.bytes += chunk.length; S.bytes += chunk.length;
        var ok = handleMessages(parser.push(chunk), fromLoad);
        if (parser.overflowed()) { reconnect(L, 'overflow'); return false; }
        return ok;
      }
      function afterFeed() {
        if (!cur()) return;
        if (conn.msgs > 0) arm(CFG.staleMs);
        // chế độ 'stream' đọc từng khối, không giữ responseText nên không phình: KHÔNG nối lại định kỳ (mỗi lần nối lại tải lại toàn bộ cây con = tốn lượng tải xuống)
        if (L.sm !== 'stream' && (conn.bytes > CFG.recycleBytes || now() - conn.startedAt > CFG.recycleMs)) { S.recycles++; L.attempts = 0; reconnect(L, 'recycle'); }
      }
      function onProgress(r) { if (!cur()) return; if (feedText(r && r.responseText, false)) afterFeed(); }
      function onEnd(r) {
        if (!cur()) return;
        var st = r && isNum(r.status) ? r.status : 0;
        if (st < 200 || st >= 300) { S.requestsFailed++; return reconnect(L, 'http_' + st); }
        // đang đọc bằng ReadableStream: dữ liệu cuối (vd tin cancel) có thể còn trong hàng đợi của reader; để reader xử lý xong (nó tự nối lại khi done), chỉ canh phòng nó kẹt
        if (conn.reading) { setT(function () { if (cur()) reconnect(L, 'end'); }, 100); return; }
        var ok = feedText(r && r.responseText, true);
        if (!cur() || !ok) return;
        if (conn.msgs > 0 && !conn.progressive && CFG.mode === 'auto') { S.nonProgressive++; return switchToPoll(L, 'no_progress'); }
        reconnect(L, 'end');
      }
      function startReader(rs) {
        if (conn.reading || !rs || typeof rs.getReader !== 'function') return;
        conn.reading = true;
        var reader = rs.getReader();
        L.reader = reader;
        (function pump() {
          reader.read().then(function (x) {
            if (!cur()) { try { reader.cancel(); } catch (e) { /* bỏ qua */ } return; }
            if (x.done) return reconnect(L, 'end');
            var chunk = x.value;
            S.bytes += chunk && chunk.length ? chunk.length : 0; conn.bytes += chunk && chunk.length ? chunk.length : 0;
            conn.progressive = true;
            if (handleMessages(parser.push(chunk), false)) { if (parser.overflowed()) return reconnect(L, 'overflow'); afterFeed(); if (cur()) pump(); }
          }, function () { if (cur()) reconnect(L, 'network'); });
        }());
      }
      arm(L.everGotMsg ? CFG.staleMs : CFG.firstMsgMs);
      var sm = CFG.streamMode === 'auto' ? AUTO_MODES[L.autoIdx] : CFG.streamMode;
      L.sm = sm;
      var d = {
        method: 'GET', url: urlOf(L.segs), headers: { 'Accept': 'text/event-stream', 'Cache-Control': 'no-cache' },
        onload: onEnd,
        onerror: function () { if (cur()) reconnect(L, 'network'); },
        ontimeout: function () { if (cur()) reconnect(L, 'timeout'); },
        onabort: function () { if (cur()) reconnect(L, 'abort'); }
      };
      // CHÚ Ý: ở chế độ 'stream' TUYỆT ĐỐI không đặt timeout (kể cả 0): Tampermonkey trên Firefox coi timeout:0 là hết giờ ngay (đo ở C24)
      if (sm !== 'stream') d.timeout = 0;
      if (sm === 'stream') {
        d.responseType = 'stream';
        d.onloadstart = function (r) { if (cur()) startReader(r && r.response); };
        d.onreadystatechange = function (r) { if (cur() && r && r.readyState >= 2) startReader(r.response); };
      } else {
        d.onprogress = onProgress;
        if (sm === 'rsc') d.onreadystatechange = function (r) { if (r && r.readyState === 3) onProgress(r); };
      }
      var h = null;
      try {
        h = request(d);
      } catch (e) { return reconnect(L, 'network'); }
      var tok = track(function () { try { if (h && typeof h.abort === 'function') h.abort(); } catch (e2) { /* bỏ qua */ } }, L);
      L.handle = tok;
    }
    function pollOnce(L) {
      if (L.stopped || stopped) return;
      var gen = L.gen;
      call('GET', L.segs, { etag: true, wantBody: true, owner: L }).then(function (res) {
        if (L.stopped || stopped || L.gen !== gen) return;
        S.polls++;
        var wait;
        if (res.ok) {
          L.pollFails = 0; S.lastAliveAt = now();
          var key = res.etag !== null && res.etag !== undefined ? 'e:' + res.etag : 'v:' + treeKey(res.value);
          if (!L.notified || key !== L.pollKey) {
            L.pollKey = key; L.tree = res.value === undefined ? null : res.value;
            if (L.notified) S.pollChanges++;
            notify(L, { event: 'poll' });
          }
          wait = CFG.pollMs;
        } else { L.pollFails++; wait = Math.max(CFG.pollMs, backoffMs(L.pollFails)); }
        L.timer = setT(function () { L.timer = null; if (!L.stopped && !stopped && L.gen === gen) pollOnce(L); }, wait);
      });
    }
    // listen(path, onChange): trả { stop() }. onChange(value, info) với value là bản sao của cây con tại path.
    function listen(path, onChange) {
      var segs = checkPath(path);
      if (!segs || typeof onChange !== 'function' || stopped) return { ok: false, stop: function () { } };
      var L = { segs: segs, onChange: onChange, gen: 0, timer: null, handle: null, reader: null, tree: null, notified: false, lastKey: null, notifiedCount: 0,
        attempts: 0, noDataStreak: 0, everGotMsg: false, autoIdx: 0, sm: null, mode: 'stream', pollFails: 0, pollKey: null, stopped: false };
      listeners.push(L);
      if (CFG.mode === 'poll') { L.mode = 'poll'; pollOnce(L); } else openStream(L);
      return { ok: true, stop: function () { stopListener(L); } };
    }

    // ---- bảng điểm kiểu "tóm tắt + từng bảng": tiết kiệm lượng tải xuống khi phải hỏi vòng.
    // Bố cục dưới `base`: b/<tên> = encodeBoard(...) (từng bảng, có thể lớn); sum = { ts, b: { <tên>: h } } (nút NHỎ: chỉ mã băm từng bảng; ghi SAU CÙNG).
    // Người nghe chỉ hỏi vòng `sum` (vài trăm byte); bảng nào có h đổi thì mới tải bảng đó.
    var pubDone = {};
    function boardName(n) { return typeof n === 'string' && n.length <= 60 && SEG_RE.test(n) ? n : null; }
    function publishBoards(base, boards, popts) {
      var bs = checkPath(base);
      if (!bs || !isObj(boards)) return Promise.resolve(fail('bad_path', 0));
      var names = Object.keys(boards), enc = {}, sumB = {}, i;
      if (names.length === 0 || names.length > 100) return Promise.resolve(fail('bad_value', 0));
      for (i = 0; i < names.length; i++) {
        if (!boardName(names[i])) return Promise.resolve(fail('bad_path', 0));
        var e = encodeBoard(boards[names[i]]);
        if (!e) return Promise.resolve(fail('bad_value', 0));
        enc[names[i]] = e; sumB[names[i]] = e.h;
      }
      var key = bs.join('/') + '|', force = !!(popts && popts.force);
      var todo = names.filter(function (n) { return force || pubDone[key + 'b|' + n] !== enc[n].h; });
      var sumKey = JSON.stringify(sumB);
      var sumNeeded = force || todo.length > 0 || pubDone[key + 'sum'] !== sumKey;
      var wrote = [];
      return todo.reduce(function (p, n) {
        return p.then(function (r) {
          if (!r.ok) return r;
          return put(bs.concat(['b', n]), enc[n]).then(function (x) { if (x.ok) { pubDone[key + 'b|' + n] = enc[n].h; wrote.push(n); S.boardsPublished++; } else delete pubDone[key + 'b|' + n]; return x; });
        });
      }, Promise.resolve({ ok: true, status: 0 })).then(function (r) {
        if (!r.ok) return r;
        if (!sumNeeded) return { ok: true, status: 0, wrote: wrote };
        return put(bs.concat(['sum']), { ts: now(), b: sumB }).then(function (x) {
          if (!x.ok) { delete pubDone[key + 'sum']; return x; }
          pubDone[key + 'sum'] = sumKey; x.wrote = wrote; return x;
        });
      });
    }
    // watchBoards(base, onBoards, { pollMs }): hỏi vòng `sum`; onBoards({ <tên>: { ts, rd } }, { changed, removed, sumTs }) khi có bảng đổi (và một lần đầu tiên). Trả { stop() }.
    function watchBoards(base, onBoards, wopts) {
      var bs = checkPath(base);
      if (!bs || typeof onBoards !== 'function' || stopped) return { ok: false, stop: function () { } };
      var pollMs = wopts && isNum(wopts.pollMs) ? wopts.pollMs : CFG.pollMs;
      var L = { segs: bs, gen: 0, timer: null, handle: null, reader: null, stopped: false, mode: 'poll' };
      var cache = {}, first = true, fails = 0;
      listeners.push(L);
      function schedule(ms) { L.timer = setT(function () { L.timer = null; if (!L.stopped && !stopped) tick(); }, ms); }
      function fetchBoard(n) {
        return call('GET', bs.concat(['b', n]), { etag: true, wantBody: true, owner: L }).then(function (r) {
          S.boardFetches++;
          if (!r.ok) return { ok: false };
          var b = decodeBoard(r.value);
          if (!b) { S.badMessages++; return { ok: false }; } // hỏng hay h lệch: thử lại ở lần hỏi sau
          return { ok: true, h: r.value.h, board: b };
        });
      }
      function tick() {
        if (L.stopped || stopped) return;
        call('GET', bs.concat(['sum']), { etag: true, wantBody: true, owner: L }).then(function (res) {
          if (L.stopped || stopped) return;
          S.sumPolls++;
          if (!res.ok) { fails++; return schedule(Math.max(pollMs, backoffMs(fails))); }
          S.lastAliveAt = now();
          var sum = res.value, want = {}, i;
          if (isObj(sum) && isObj(sum.b)) { var ks = Object.keys(sum.b); for (i = 0; i < ks.length; i++) if (boardName(ks[i]) && typeof sum.b[ks[i]] === 'string') want[ks[i]] = sum.b[ks[i]]; }
          var need = Object.keys(want).filter(function (n) { return !cache[n] || cache[n].h !== want[n]; });
          var removed = Object.keys(cache).filter(function (n) { return !hasOwn(want, n); });
          var changed = [], anyFail = false;
          need.reduce(function (p, n) {
            return p.then(function () {
              if (L.stopped || stopped) return null;
              return fetchBoard(n).then(function (x) {
                if (L.stopped || stopped) return null;
                if (!x.ok) { anyFail = true; return null; }
                cache[n] = { h: x.h, ts: x.board.ts, rd: x.board.rd }; changed.push(n); return null;
              });
            });
          }, Promise.resolve(null)).then(function () {
            if (L.stopped || stopped) return;
            removed.forEach(function (n) { delete cache[n]; });
            fails = anyFail ? fails + 1 : 0;
            if ((first && !anyFail) || changed.length || removed.length) {
              first = false; S.boardChanges++;
              var out = {};
              Object.keys(cache).forEach(function (n) { out[n] = { ts: cache[n].ts, rd: clone(cache[n].rd) }; });
              try { onBoards(out, { changed: changed.slice(), removed: removed, sumTs: isObj(sum) && isNum(sum.ts) ? sum.ts : null }); } catch (e) { log('onBoards nem loi'); }
            }
            schedule(anyFail ? Math.max(pollMs, backoffMs(fails)) : pollMs);
          });
        });
      }
      tick();
      return { ok: true, stop: function () { stopListener(L); } };
    }

    function stop() {
      if (stopped) return;
      stopped = true;
      var ls = listeners.slice();
      for (var i = 0; i < ls.length; i++) stopListener(ls[i]);
      var a = active.slice(); active = [];
      for (var j = 0; j < a.length; j++) { try { a[j].abort(); } catch (e) { /* bỏ qua */ } }
      var t = timers.slice(); timers = [];
      for (var k = 0; k < t.length; k++) { t[k].dead = true; try { clearTimerFn(t[k].h); } catch (e2) { /* bỏ qua */ } }
    }
    function getState() {
      var modes = listeners.map(function (l) { return l.mode; });
      var mode = modes.length === 0 ? (CFG.mode === 'poll' ? 'poll' : 'idle') : (modes.indexOf('stream') >= 0 ? 'stream' : 'poll');
      var o = {};
      for (var k in S) if (hasOwn(S, k)) o[k] = S[k];
      o.mode = mode; o.streamKind = mode === 'stream' && listeners.length ? (listeners[0].sm || null) : null; o.stopped = stopped; o.listeners = listeners.length; o.activeRequests = active.length; o.activeTimers = timers.length;
      return o;
    }
    return { put: put, patch: patch, get: get, remove: remove, listen: listen, publishBoards: publishBoards, watchBoards: watchBoards, stop: stop, getState: getState };
  }

  return {
    createClient: createClient, createSseParser: createSseParser, encodeBoard: encodeBoard, decodeBoard: decodeBoard,
    fnv1a: fnv1a, validateConfig: validateConfig, applyEvent: applyEvent, limits: { MAX_BOARD_CHARS: MAX_BOARD_CHARS, MAX_BODY_CHARS: MAX_BODY_CHARS, MAX_DEPTH: MAX_DEPTH }
  };
}));

/* ===== rival.js ===== */
/*!
 * AWRival — mô-đun THUẦN hồ sơ "kẻ cướp" AW (gói C27a, LGV-C27a): sự kiện nạp giữa hai bảng điểm, phát hiện cú ra tay
 * của một nhóm tài khoản, hồ sơ thói quen (dữ liệu JSON có giới hạn), "vùng kẻ cướp" và điểm vào khóa ngay.
 * Hàm thuần: không sửa đầu vào, không mạng, không lưu trữ, không hiển thị, không đồng hồ. Đầu vào hỏng -> null / mảng rỗng, không ném.
 * Phụ thuộc: AWEngine (src/engine.js, đóng băng), AWCoalition (src/coalition.js), AWParse (src/parse.js).
 * UMD: module.exports trên Node, biến toàn cục AWRival trên trình duyệt (cần AWEngine, AWCoalition, AWParse đã nạp trước).
 *
 * Quy ước dùng chung:
 *  - "Bảng" = snapshot của AWParse.parseDetail: { awKey, ts, Q, T, R, V, rows: [{playerId, name, kp, rank}], me: {rank, kp}|null, ownerId }.
 *    "Tôi" = hàng có rank == me.rank (như AWParse.toEngineInput). Chủ nhà không nằm trong rows.
 *  - Hồ sơ = { v: 1, strikes: [bản ghi cú] } (JSON thuần). addStrike luôn trả hồ sơ MỚI.
 *  - entry (LGV-C29a): mỗi phương án của tầng có `gain` = V[hạng] - idleValue - x, so với "hạng nếu đứng yên" (idle); không tính KP đã cọc (chi phí chìm).
 *    Trạng thái: gone, locked, shielded, exposed, strike, ready, race, wait (xem khối đầu hàm entry). Kết quả có thêm `idle: { rank, value }` của tầng đang chọn.
 */
(function (root, factory) {
  'use strict';
  var E = null, C = null, P = null;
  if (typeof module === 'object' && module && module.exports && typeof require === 'function') {
    try { E = require('./engine.js'); } catch (e1) { E = null; }
    try { C = require('./coalition.js'); } catch (e2) { C = null; }
    try { P = require('./parse.js'); } catch (e3) { P = null; }
  } else {
    E = (root && root.AWEngine) || null;
    C = (root && root.AWCoalition) || null;
    P = (root && root.AWParse) || null;
  }
  var api = factory(E, C, P);
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
    // C72 (audit C2): trên Node (test, công cụ dòng lệnh) tự nạp định danh từ file RIÊNG TƯ nếu nó có mặt. Userscript không có `require` nên không bao giờ chạy dòng này.
    if (typeof require === 'function') { try { api.configure(require('../private/dinh_danh.json')); } catch (eCfg) { /* không có file riêng tư: chạy với cấu hình rỗng */ } }
  } else {
    root.AWRival = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (E, C, P) {
  'use strict';

  var VERSION = '1.0.0';

  var DEFAULTS = Object.freeze({
    minDelta: 20,        // 3.2: nạp tối thiểu của một tài khoản để tính là "ra tay"
    maxStrikes: 60,      // 3.3: số cú tối đa giữ trong hồ sơ
    marginPct: 0.30,     // 3.4
    minFrac: 0.10,
    maxFrac: 0.50,
    defaultFrac: 0.20,   // hồ sơ rỗng
    bufferFrac: 0.02,    // 3.5: bufferKp mặc định = ceil(bufferFrac * Q)
    bufferKp: null,      // đặt số để ghi đè
    minGain: 10,         // 3.5 (LGV-C29a): gain tối thiểu (so với "hạng nếu đứng yên") để một phương án x > 0 là "đáng"; thay minNet (đã bỏ)
    engine: null,        // cfg truyền nguyên cho AWEngine (mặc định của engine khi null)
    tier: 'shield',      // 3.5 (cập nhật): tầng chọn cho state/entryR: 'shield' (chặn người mới) hoặc 'lock' (khóa chắc tuyệt đối)
    rivals: null         // danh sách rival cho tầng shield; null = DEFAULT_RIVALS
  });

  // C72 (audit C2): định danh người thật KHÔNG còn nằm trong mã. Danh sách đối thủ, hồ sơ mồi và mã tài khoản chính mặc định RỖNG;
  // bên ngoài nạp bằng configure(). Các khóa xuất DEFAULT_RIVALS, SEED, MAIN_ID trả giá trị HIỆN HÀNH (getter), nên mọi nơi đang đọc chúng không phải sửa.
  //   Trên Node (test, công cụ dòng lệnh): khối UMD ở đầu file tự nạp file riêng tư private/dinh_danh.json nếu nó có mặt.
  //   Trong userscript: main.js (Monitor) và survey_main.js (Survey) gọi configure() với hằng AW_IDENT của bản mồi hoặc với bản đã lưu trong bộ nhớ Tampermonkey.
  var EMPTY_RIVALS = Object.freeze([]);
  var defRivals = EMPTY_RIVALS, defSeed = null, defMain = null;
  /**
   * Đặt định danh mặc định. c = { rivals: [{ id, name, lead }], seed: { v: 1, strikes: [...] }, main: <mã tài khoản chính> }.
   * Khóa thiếu hoặc sai dạng thì khóa đó về rỗng; configure(null) = xóa hết. Trả { rivals: số đối thủ, strikes: số cú mồi, main: có mã tài khoản chính hay không }.
   */
  function configure(c) {
    var rv = [], i, r, sd = null;
    if (isObj(c) && Array.isArray(c.rivals)) {
      for (i = 0; i < c.rivals.length && rv.length < MAX_MEMBERS; i++) {
        r = c.rivals[i];
        if (isObj(r) && isNum(r.id) && r.id > 0 && Math.floor(r.id) === r.id) rv.push(Object.freeze({ id: r.id, name: typeof r.name === 'string' ? r.name.slice(0, NAME_MAX) : '', lead: r.lead === true }));
      }
    }
    defRivals = rv.length ? Object.freeze(rv) : EMPTY_RIVALS;
    try { if (isObj(c) && isObj(c.seed) && Array.isArray(c.seed.strikes)) sd = JSON.parse(JSON.stringify({ v: 1, strikes: c.seed.strikes })); } catch (e) { sd = null; }
    defSeed = deepFreeze(sd || { v: 1, strikes: [] });
    defMain = isObj(c) && isNum(c.main) && c.main > 0 && Math.floor(c.main) === c.main ? c.main : null;
    return { rivals: defRivals.length, strikes: defSeed.strikes.length, main: defMain !== null };
  }

  var EPS = 1e-9;
  var MAX_MEMBERS = 20;
  var NAME_MAX = 40;

  // ---------------------------------------------------------------------------
  // Tiện ích
  // ---------------------------------------------------------------------------
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function numOr(x, d) { return isNum(x) ? x : d; }

  function mergeCfg(cfg) {
    var o = {}, k;
    for (k in DEFAULTS) o[k] = DEFAULTS[k];
    if (isObj(cfg)) {
      for (k in DEFAULTS) {
        if (k === 'engine') { if (isObj(cfg.engine)) o.engine = cfg.engine; continue; }
        if (k === 'tier') { if (cfg.tier === 'lock' || cfg.tier === 'shield') o.tier = cfg.tier; continue; }
        if (k === 'rivals') { if (Array.isArray(cfg.rivals)) o.rivals = cfg.rivals; continue; }
        if (isNum(cfg[k])) o[k] = cfg[k];
      }
    }
    return o;
  }

  function median(sortedAsc) {
    var n = sortedAsc.length;
    if (n === 0) return null;
    var h = Math.floor(n / 2);
    return (n % 2) ? sortedAsc[h] : (sortedAsc[h - 1] + sortedAsc[h]) / 2;
  }
  function numAsc(a, b) { return a - b; }

  // ---------------------------------------------------------------------------
  // Chuẩn hóa bảng (bản sao sạch; không sửa đầu vào)
  // ---------------------------------------------------------------------------
  /** Trả bản sao sạch của bảng hoặc null. needV: bắt buộc có V (cho entry). */
  function normSnap(s, needV) {
    if (!isObj(s)) return null;
    if (typeof s.awKey !== 'string' || !s.awKey) return null;
    if (!isNum(s.Q) || s.Q <= 0) return null;
    if (!Array.isArray(s.rows)) return null;
    var T = isNum(s.T) ? s.T : null;
    var R = isNum(s.R) ? s.R : (T !== null ? Math.max(0, s.Q - T) : null);
    if (R === null) return null;
    var rows = [];
    for (var i = 0; i < s.rows.length; i++) {
      var r = s.rows[i];
      if (!isObj(r) || !isNum(r.playerId) || !isNum(r.kp) || !isNum(r.rank)) continue;
      rows.push({ playerId: r.playerId, name: typeof r.name === 'string' ? r.name : '', kp: r.kp, rank: r.rank });
    }
    var V = null;
    if (Array.isArray(s.V) && s.V.length >= 1) {
      V = [];
      for (var k = 0; k < s.V.length; k++) V.push(isNum(s.V[k]) ? s.V[k] : 0);
    }
    if (needV && V === null) return null;
    var me = (isObj(s.me) && isNum(s.me.rank) && isNum(s.me.kp)) ? { rank: s.me.rank, kp: s.me.kp } : null;
    return {
      awKey: s.awKey, ts: isNum(s.ts) ? s.ts : null, Q: s.Q, T: T, R: R, V: V, rows: rows, me: me,
      ownerId: isNum(s.ownerId) ? s.ownerId : null
    };
  }

  /** playerId của "tôi" trong bảng (hàng có rank == me.rank) hoặc null. */
  function meIdOf(s) {
    if (!s.me) return null;
    for (var i = 0; i < s.rows.length; i++) if (s.rows[i].rank === s.me.rank) return s.rows[i].playerId;
    return null;
  }

  // ---------------------------------------------------------------------------
  // 3.1 Sự kiện nạp
  // ---------------------------------------------------------------------------
  function depositsOf(a, b) {
    var out = [];
    if (a.awKey !== b.awKey || a.Q !== b.Q) return out;
    if (a.T !== null && b.T !== null && b.T < a.T) return out;           // AW lên cấp / bảng mới hơn đã lùi
    if (a.ts !== null && b.ts !== null && b.ts < a.ts) return out;       // bảng sai thứ tự thời gian
    var skip = {};
    var ids = [meIdOf(a), meIdOf(b), a.ownerId, b.ownerId], i;
    for (i = 0; i < ids.length; i++) if (ids[i] !== null) skip[ids[i]] = true;
    var prevBy = {};
    for (i = 0; i < a.rows.length; i++) if (!(a.rows[i].playerId in prevBy)) prevBy[a.rows[i].playerId] = a.rows[i];
    var seen = {};
    var rows = b.rows.slice().sort(function (p, q) { return p.rank - q.rank; });
    for (i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (skip[r.playerId] || seen[r.playerId]) continue;
      seen[r.playerId] = true;
      var p = prevBy[r.playerId];
      var from = p ? p.kp : 0;
      if (!(r.kp > from)) continue;
      out.push({
        awKey: b.awKey, ts: b.ts, prevTs: a.ts, playerId: r.playerId, name: r.name,
        from: from, to: r.kp, delta: r.kp - from,
        rankFrom: p ? p.rank : null, rankTo: r.rank, isNew: !p,
        Rbefore: a.R, Rafter: b.R, Q: b.Q, frac: a.R / b.Q
      });
    }
    return out;
  }

  function deposits(prev, curr) {
    try {
      var a = normSnap(prev, false), b = normSnap(curr, false);
      if (!a || !b) return [];
      return depositsOf(a, b);
    } catch (e) { return []; }
  }

  // ---------------------------------------------------------------------------
  // 3.2 Cú ra tay
  // ---------------------------------------------------------------------------
  function normRivals(rivals) {
    var src = Array.isArray(rivals) ? rivals : defRivals;
    var map = {};
    for (var i = 0; i < src.length; i++) {
      var r = src[i];
      if (!isObj(r) || !isNum(r.id)) continue;
      map[r.id] = { id: r.id, name: typeof r.name === 'string' ? r.name : '', lead: r.lead === true };
    }
    return map;
  }

  function sameMultiset(xs, ys) {
    if (xs.length !== ys.length) return false;
    var a = xs.slice().sort(numAsc), b = ys.slice().sort(numAsc);
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  /**
   * Bảng prev dựng lại như thể các thành viên chưa nạp gì: bỏ hàng của họ, cộng phần KP trước đó của họ vào R.
   * Trả { input, order } (order = người còn lại theo hạng tăng dần, kể cả tôi) hoặc null.
   */
  function boardWithoutMembers(a, memberIds, priorSum) {
    if (!P || typeof P.toEngineInput !== 'function') return null;
    var inp = P.toEngineInput(a);
    if (!inp) return null;
    var opps = [];
    for (var i = 0; i < inp.opps.length; i++) if (!memberIds[inp.opps[i].id]) opps.push(inp.opps[i]);
    inp.opps = opps;
    inp.R = inp.R + priorSum;
    var order = [];
    for (var j = 0; j < a.rows.length; j++) if (!memberIds[a.rows[j].playerId]) order.push(a.rows[j]);
    order.sort(function (p, q) { return p.rank - q.rank; });
    return { input: inp, order: order };
  }

  function strikes(prev, curr, rivals, cfg) {
    try {
      var c = mergeCfg(cfg);
      var a = normSnap(prev, false), b = normSnap(curr, false);
      if (!a || !b) return null;
      var deps = depositsOf(a, b);
      if (deps.length === 0) return null;
      var rv = normRivals(rivals);
      var members = [], i;
      for (i = 0; i < deps.length; i++) {
        var d = deps[i], rr = rv[d.playerId];
        if (!rr || d.delta < c.minDelta) continue;
        members.push({
          id: d.playerId, name: d.name || rr.name, lead: rr.lead, delta: d.delta, to: d.to, rankTo: d.rankTo,
          from: d.from, isNew: d.isNew
        });
      }
      if (members.length === 0) return null;
      members.sort(function (p, q) {
        return ((q.lead ? 1 : 0) - (p.lead ? 1 : 0)) || (q.delta - p.delta) || (p.id - q.id);
      });
      var K = members.length;
      var leadIn = false, memberIds = {}, priorSum = 0, bestRank = Infinity;
      for (i = 0; i < K; i++) {
        if (members[i].lead) leadIn = true;
        memberIds[members[i].id] = true;
        priorSum += members[i].from;
        if (members[i].rankTo < bestRank) bestRank = members[i].rankTo;
      }
      var windowMs = (a.ts !== null && b.ts !== null) ? b.ts - a.ts : null;

      // Mốc neo = người đứng ở hạng j trên bảng prev (bỏ các thành viên), j = hạng cao nhất mà nhóm đạt được ở bảng curr.
      var wb = boardWithoutMembers(a, memberIds, priorSum);
      var anchorT = null, formula = null;
      if (wb) {
        var j = bestRank;
        anchorT = (j >= 1 && j <= wb.order.length) ? wb.order[j - 1].kp : 0;
        if (C && typeof C.plan === 'function') {
          var ec = (c.engine && isNum(c.engine.tieDelta)) ? { tieDelta: c.engine.tieDelta } : undefined;
          var pl = C.plan(wb.input, K, j, ec);
          if (pl && pl.feasible) {
            var obs = [];
            for (i = 0; i < K; i++) obs.push(members[i].to);
            formula = { x: pl.costs.slice(), total: pl.total, match: sameMultiset(obs, pl.costs), anchorRank: j };
          }
        }
      }
      var outMembers = [];
      for (i = 0; i < K; i++) {
        var m = members[i];
        outMembers.push({ id: m.id, name: m.name, lead: m.lead, delta: m.delta, to: m.to, rankTo: m.rankTo });
      }
      return {
        awKey: b.awKey, Q: b.Q, ts: b.ts, prevTs: a.ts, windowMs: windowMs,
        Rbefore: a.R, Rafter: b.R, frac: a.R / b.Q,
        members: outMembers, K: K, leadIn: leadIn, anchorT: anchorT,
        myRankBefore: a.me ? a.me.rank : null, myRankAfter: b.me ? b.me.rank : null,
        formula: formula,
        // Ceravyn và tài khoản phụ nằm trong cùng một bước: khe hở giữa họ chỉ biết là <= windowMs.
        gapMinMs: (leadIn && K >= 2 && windowMs !== null) ? 0 : null,
        gapMaxMs: (leadIn && K >= 2 && windowMs !== null) ? windowMs : null
      };
    } catch (e) { return null; }
  }

  /** Khe hở thời gian giữa tài khoản dẫn đầu (cú a có lead) và tài khoản phụ (cú b không có lead) trên cùng awKey. */
  function gap(a, b) {
    try {
      if (!isObj(a) || !isObj(b)) return null;
      if (typeof a.awKey !== 'string' || a.awKey !== b.awKey) return null;
      if (a.leadIn !== true || b.leadIn === true) return null;
      if (!isNum(a.ts) || !isNum(a.prevTs) || !isNum(b.ts) || !isNum(b.prevTs)) return null;
      if (b.prevTs < a.prevTs) return null;
      return { minMs: Math.max(0, b.prevTs - a.ts), maxMs: b.ts - a.prevTs };
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------------------
  // 3.3 Hồ sơ
  // ---------------------------------------------------------------------------
  function strName(s) { return (typeof s === 'string' ? s : '').slice(0, NAME_MAX); }

  /** Chuẩn hóa một bản ghi cú (từ strikes() hoặc từ hồ sơ đã lưu). null nếu hỏng. */
  function normRecord(s) {
    if (!isObj(s)) return null;
    if (typeof s.awKey !== 'string' || !s.awKey) return null;
    if (!isNum(s.ts)) return null;
    if (!isNum(s.Q) || s.Q <= 0) return null;
    if (!Array.isArray(s.members) || s.members.length === 0) return null;
    var members = [], lead = false;
    for (var i = 0; i < s.members.length && members.length < MAX_MEMBERS; i++) {
      var m = s.members[i];
      if (!isObj(m) || !isNum(m.id) || !isNum(m.delta) || !(m.delta > 0)) continue;
      members.push({ id: m.id, name: strName(m.name), lead: m.lead === true, delta: m.delta });
      if (m.lead === true) lead = true;
    }
    if (members.length === 0) return null;
    var Rb = isNum(s.Rbefore) ? s.Rbefore : null;
    var frac = isNum(s.frac) ? s.frac : (Rb !== null ? Rb / s.Q : null);
    if (frac === null || frac < 0) return null;
    var fm = null;
    if (isObj(s.formula)) fm = typeof s.formula.match === 'boolean' ? s.formula.match : null;
    else if (typeof s.formulaMatch === 'boolean') fm = s.formulaMatch;
    var rec = {
      awKey: s.awKey, ts: s.ts, prevTs: isNum(s.prevTs) ? s.prevTs : null, Q: s.Q,
      Rbefore: Rb, frac: frac, K: members.length, leadIn: lead, members: members,
      anchorT: isNum(s.anchorT) ? s.anchorT : null, formulaMatch: fm,
      gapMinMs: isNum(s.gapMinMs) ? s.gapMinMs : null, gapMaxMs: isNum(s.gapMaxMs) ? s.gapMaxMs : null
    };
    if (s.seed === true) rec.seed = true;
    return rec;
  }

  function normProfile(p) {
    var list = [];
    if (isObj(p) && Array.isArray(p.strikes)) {
      for (var i = 0; i < p.strikes.length; i++) {
        var r = normRecord(p.strikes[i]);
        if (r) list.push(r);
      }
    }
    return { v: 1, strikes: list };
  }

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      for (var k in o) deepFreeze(o[k]);
    }
    return o;
  }

  // C72 (audit C2): hồ sơ mồi (hai cú đã ghi được từ log thật, LGV-C27a mục 1) nay nằm trong file riêng tư private/dinh_danh.json (khóa `seed`), không còn trong mã.
  // Mặc định là hồ sơ rỗng cho tới khi configure() được gọi.
  defSeed = deepFreeze({ v: 1, strikes: [] });

  /** Thêm một cú vào hồ sơ; trả hồ sơ MỚI. Cú hỏng -> trả bản sao chuẩn hóa của hồ sơ cũ. */
  function addStrike(profile, strike, cfg) {
    var prof;
    try { prof = normProfile(profile); } catch (e0) { return { v: 1, strikes: [] }; }
    try {
      var c = mergeCfg(cfg);
      var rec = normRecord(strike);
      if (!rec) return prof;
      var list = prof.strikes, i;
      for (i = 0; i < list.length; i++) if (list[i].awKey === rec.awKey && list[i].ts === rec.ts) return prof;   // trùng
      // Khe hở: cú liền trước CÙNG AW (theo ts) có lead, cú này chỉ có tài khoản phụ.
      if (!rec.leadIn) {
        var prevRec = null;
        for (i = 0; i < list.length; i++) {
          if (list[i].awKey === rec.awKey && list[i].ts <= rec.ts && (prevRec === null || list[i].ts >= prevRec.ts)) prevRec = list[i];
        }
        if (prevRec) {
          var g = gap(prevRec, rec);
          if (g) { rec.gapMinMs = g.minMs; rec.gapMaxMs = g.maxMs; }
        }
      }
      var all = list.concat([rec]);
      var idx = all.map(function (r, n) { return { r: r, n: n }; });
      idx.sort(function (p, q) { return (p.r.ts - q.r.ts) || (p.n - q.n); });
      all = idx.map(function (o) { return o.r; });
      var maxN = Math.max(1, Math.floor(c.maxStrikes));
      if (all.length > maxN) all = all.slice(all.length - maxN);
      return { v: 1, strikes: all };
    } catch (e) { return prof; }
  }

  function stats(profile) {
    var prof;
    try { prof = normProfile(profile); } catch (e) { prof = { v: 1, strikes: [] }; }
    return statsOf(prof);
  }

  function statsOf(prof) {
    var list = prof.strikes, i, j;
    var out = {
      n: list.length, nSeed: 0, fracMax: null, fracMedian: null, kByDeposit: [],
      hoursUtc: [], gapsMs: null, formulaMatchRate: null, members: {}
    };
    for (i = 0; i < 24; i++) out.hoursUtc.push(0);
    var fr = [], pairs = {}, gaps = [], fmN = 0, fmOk = 0;
    for (i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.seed) out.nSeed++;
      fr.push(s.frac);
      var md = 0;
      for (j = 0; j < s.members.length; j++) {
        if (s.members[j].delta > md) md = s.members[j].delta;
        var id = s.members[j].id;
        out.members[id] = (out.members[id] || 0) + 1;
      }
      pairs[md + ':' + s.K] = { maxDelta: md, K: s.K };
      var h = new Date(s.ts).getUTCHours();
      if (h >= 0 && h < 24) out.hoursUtc[h]++;
      if (isNum(s.gapMaxMs)) gaps.push(s.gapMaxMs);
      if (s.formulaMatch !== null) { fmN++; if (s.formulaMatch) fmOk++; }
    }
    fr.sort(numAsc);
    if (fr.length) { out.fracMax = fr[fr.length - 1]; out.fracMedian = median(fr); }
    out.kByDeposit = Object.keys(pairs).map(function (k) { return pairs[k]; })
      .sort(function (p, q) { return (p.maxDelta - q.maxDelta) || (p.K - q.K); });
    gaps.sort(numAsc);
    out.gapsMs = { n: gaps.length, minOfMax: gaps.length ? gaps[0] : null, medianOfMax: median(gaps) };
    out.formulaMatchRate = fmN ? fmOk / fmN : null;
    return out;
  }

  // ---------------------------------------------------------------------------
  // 3.4 Vùng kẻ cướp
  // ---------------------------------------------------------------------------
  function zoneOf(prof, Q, R, c) {
    var st = stats(prof);
    var f, basis;
    if (st.fracMax !== null) {
      f = st.fracMax * (1 + c.marginPct);
      f = Math.min(Math.max(f, c.minFrac), c.maxFrac);
      basis = { source: 'profile', n: st.n, fracMax: st.fracMax };
    } else {
      f = c.defaultFrac;
      basis = { source: 'default', n: 0, fracMax: null };
    }
    var RZone = Math.max(0, Math.ceil(f * Q - EPS));
    return { fracZone: f, RZone: RZone, inZone: R <= RZone, distKp: R - RZone, basis: basis };
  }

  function zone(profile, board, cfg) {
    try {
      var b = normSnap(board, false);
      if (!b) return null;
      return zoneOf(profile, b.Q, b.R, mergeCfg(cfg));
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------------------
  // 3.5 Điểm vào (LGV-C29a): mọi phương án được so với "hạng nếu đứng yên" (idle), KHÔNG tính chi phí chìm.
  //   gain = V[rank] - idleValue - x  (giá trị giữ được hoặc có thêm so với đứng yên, trừ số KP nạp THÊM). Chưa cọc: idleValue = 0 nên gain = net.
  //   net = V[rank] - (myKp + x) và total = myKp + x vẫn được trả để hiển thị.
  // ---------------------------------------------------------------------------
  function withR(input, R) {
    return { m: input.m, R: R, V: input.V, opps: input.opps };
  }
  /** Giá trị của hạng k: V[k] với 1 <= k <= S, ngoài đó 0. */
  function valAt(V, k) { return (k >= 1 && k < V.length) ? V[k] : 0; }

  // "Hạng nếu đứng yên" theo R là hàm bậc thang tăng dần (R lớn hơn: nhiều kẻ vượt được hơn). steps = [{lo, hi, rank, value}] (R nguyên, lo..hi) phủ 0..vô cùng.
  function stepAt(steps, R) {
    for (var i = 0; i < steps.length; i++) if (R >= steps[i].lo && R <= steps[i].hi) return steps[i];
    return steps[steps.length - 1];
  }
  function idleOf(steps, R) {
    var s = stepAt(steps, R);
    return { rank: s.rank, value: s.value };
  }
  function stepLo(c) { return Math.max(0, Math.ceil(c - EPS)); }
  function stepHi(c) { return Math.ceil(c - EPS) - 1; }
  /** R lớn nhất trong [lo, top] mà "giá trị nếu đứng yên" <= thr; -1 nếu không có. */
  function bestInSteps(steps, lo, top, thr) {
    for (var i = steps.length - 1; i >= 0; i--) {
      var s = steps[i];
      if (s.value > thr) continue;
      var a = Math.max(s.lo, lo), b = Math.min(s.hi, top);
      if (a <= b) return b;
    }
    return -1;
  }
  function minStepValue(steps) {
    var mn = Infinity;
    for (var i = 0; i < steps.length; i++) if (steps[i].value < mn) mn = steps[i].value;
    return mn;
  }

  /** Tầng lock: idleRank(R) = absFloor(input với R, 0) = k nhỏ nhất có C_k(0) > R (không có thì S + 1); chưa cọc: S + 1. */
  function lockSteps(input, ec) {
    var S = input.V.length - 1, steps = [], prev = 0, k;
    if (input.m === 0) return [{ lo: 0, hi: Infinity, rank: S + 1, value: 0 }];
    for (k = 1; k <= S; k++) {
      var ck = E.advCost(input, k, 0, ec);
      steps.push({ lo: stepLo(prev), hi: stepHi(ck), rank: k, value: valAt(input.V, k) });
      prev = ck;
    }
    steps.push({ lo: stepLo(prev), hi: Infinity, rank: S + 1, value: 0 });
    return steps;
  }

  /** Khóa chắc tuyệt đối tốt nhất theo gain: max_k V[k] - idleValue - lockKp(k); hòa -> x nhỏ, rồi k nhỏ. steps = lockSteps (idle tại input.R). */
  function lockNowOf(input, ec, steps) {
    var S = input.V.length - 1, best = null, m = input.m;
    var idleV = stepAt(steps, input.R).value;
    for (var k = 1; k <= S; k++) {
      var vk = input.V[k];
      if (best !== null && vk - idleV < best.gain) continue;      // gain <= V[k] - idleV, không thể hơn
      var x = E.lockKp(input, k, ec);
      if (x === null || x === undefined) continue;
      var gain = vk - idleV - x;
      if (best === null || gain > best.gain || (gain === best.gain && x < best.x)) {
        best = { x: x, rank: k, total: m + x, net: vk - (m + x), gain: gain };
      }
    }
    return best;
  }

  /**
   * R lớn nhất trong 0..R mà tầng lock có phương án x > 0 với gain >= minGain (null nếu không có).
   * Với (k, x) cố định, absFloor(x) <= k  <=>  C_k(x) > R' - x  <=>  R' <= ceil(C_k(x) + x) - 1 (C_k không phụ thuộc R'); điều kiện gain thêm
   * V[k] - idleValue(R') - x >= minGain, với idleValue là hàm bậc thang theo R'. Tập R' có phương án là hợp các đoạn; lấy R' lớn nhất rồi KIỂM LẠI
   * bằng lockNowOf thật tại R' (phương án tốt nhất phải có x > 0): hiếm khi lệch (V không đơn điệu), lệch thì hạ top và tìm tiếp.
   */
  function lockEntryRMax(input, R, minGain, ec, steps) {
    var S = input.V.length - 1, m = input.m, vmax = -Infinity, k;
    for (k = 1; k <= S; k++) if (input.V[k] > vmax) vmax = input.V[k];
    var minIdle = minStepValue(steps);
    var xTop = Math.min(R, Math.floor(vmax - minIdle - minGain + EPS));
    var top = R;
    while (top >= 0) {
      var best = -1;
      for (var x = 1; x <= xTop; x++) {
        for (k = 1; k <= S; k++) {
          var thr = input.V[k] - x - minGain;
          if (thr < minIdle) continue;
          var cap = Math.min(top, Math.ceil(E.advCost(input, k, x, ec) + x - EPS) - 1);
          if (cap < x || cap <= best) continue;
          var r = bestInSteps(steps, x, cap, thr);
          if (r > best) best = r;
        }
        if (best === top) break;
      }
      if (best < 0) return null;
      var pl = lockNowOf(withR(input, best), ec, steps);
      if (pl !== null && pl.x > 0 && pl.gain >= minGain) return best;
      top = best - 1;
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Tầng "chặn người mới" (shield): x để sau khi nạp KHÔNG tài khoản 0 KP nào (số lượng bất kỳ) và KHÔNG tài khoản `rivals` nào ĐANG ĐỨNG DƯỚI tôi
  // vượt được tôi dù dùng hết phần còn lại R - x. Rival đang đứng TRÊN tôi (sau khi nạp) không còn là điều kiện (chúng đã ở trên thì cứ ở trên).
  // ---------------------------------------------------------------------------
  function shieldCtx(input, ec, rivals) {
    var d = (ec && isNum(ec.tieDelta)) ? ec.tieDelta : E.DEFAULTS.tieDelta;
    var rid = {}, i;
    for (i = 0; i < rivals.length; i++) if (isObj(rivals[i]) && isNum(rivals[i].id)) rid[rivals[i].id] = true;
    var opps = [];
    for (i = 0; i < input.opps.length; i++) {
      var o = input.opps[i];
      opps.push({ id: o.id, name: o.name, kp: o.kp, aboveMe: input.m === 0 ? true : !!o.aboveMe, rival: rid[o.id] === true });
    }
    return { m: input.m, V: input.V, S: input.V.length - 1, d: d, opps: opps };
  }
  /** Theo quy ước của engine: x = 0 thì giữ nguyên; x > 0 thì người đứng trên chỉ còn trên khi kp + delta > M. */
  function sAbove(sc, o, x) { return x === 0 ? o.aboveMe : (o.aboveMe && o.kp + sc.d > sc.m + x); }
  function sRank(sc, x) {
    if (sc.m + x === 0) return sc.S + 1;
    var n = 0;
    for (var i = 0; i < sc.opps.length; i++) if (sAbove(sc, sc.opps[i], x)) n++;
    return 1 + n;
  }
  /**
   * Tầng shield: idleRank(R) = min(hạng hiện tại + số kẻ có thể vượt tôi nếu tôi không nạp, S + 1). Kẻ vượt = xếp tham lam theo chi phí tăng dần trong ngân sách R,
   * gồm rival đang dưới tôi (chi phí m + delta - kp) và người mới (mỗi người m + delta, không hạn chế). Chưa cọc: S + 1.
   */
  function shieldSteps(sc) {
    var S = sc.S, m = sc.m, steps = [], j;
    if (m === 0) return [{ lo: 0, hi: Infinity, rank: S + 1, value: 0 }];
    var r0 = sRank(sc, 0);
    var J = Math.max(0, S + 1 - r0), n = m + sc.d, costs = [];
    for (var i = 0; i < sc.opps.length; i++) {
      var o = sc.opps[i];
      if (o.aboveMe || !o.rival) continue;
      var c = Math.max(0, m + sc.d - o.kp);
      if (c <= n) costs.push(c);                    // rival đắt hơn người mới thì không bao giờ được chọn trước người mới
    }
    costs.sort(function (p, q) { return p - q; });
    var cum = [0];
    for (j = 1; j <= J; j++) cum.push(cum[j - 1] + (j - 1 < costs.length ? costs[j - 1] : n));
    for (j = 0; j <= J; j++) {
      var rank = Math.min(r0 + j, S + 1);
      steps.push({ lo: stepLo(cum[j]), hi: j < J ? stepHi(cum[j + 1]) : Infinity, rank: rank, value: valAt(sc.V, rank) });
    }
    return steps;
  }
  /** Mọi tài khoản 0 KP và mọi rival đang dưới tôi (sau khi nạp x) đều không vượt được tôi bằng phần còn lại, ở bảng còn thiếu Rb. */
  function sFeasible(sc, x, Rb) {
    var M = sc.m + x, rem = Rb - x;
    if (!(M + sc.d > rem)) return false;                           // người mới 0 KP
    for (var i = 0; i < sc.opps.length; i++) {
      var o = sc.opps[i];
      if (!o.rival) continue;
      if (sAbove(sc, o, x)) continue;                              // rival còn đứng trên tôi: cứ ở trên, không phải điều kiện
      if (!(M + sc.d > o.kp + rem)) return false;                  // rival đang dưới tôi dùng hết phần còn lại vẫn vượt được
    }
    return true;
  }
  function shieldAt(sc, Rb, steps) {
    var best = null, idleV = stepAt(steps, Rb).value;
    for (var x = 0; x <= Rb; x++) {
      if (!sFeasible(sc, x, Rb)) continue;
      var r = sRank(sc, x), v = valAt(sc.V, r);
      var gain = v - idleV - x;
      if (best === null || gain > best.gain) best = { x: x, rank: r, total: sc.m + x, net: v - (sc.m + x), gain: gain };
    }
    if (best === null) return null;
    var M = best.total, rem = Rb - best.x, ex = [];
    for (var i = 0; i < sc.opps.length; i++) {
      var o = sc.opps[i];
      if (o.rival || sAbove(sc, o, best.x)) continue;
      var need = M + sc.d - o.kp;
      if (need <= rem) ex.push({ id: o.id, name: o.name, kp: o.kp, need: need });
    }
    ex.sort(function (p, q) { return (p.need - q.need) || (p.kp - q.kp) || (p.id - q.id); });
    best.exposed = ex.slice(0, 3);
    return best;
  }
  /** R lớn nhất trong 0..R mà shield có phương án x > 0 với gain >= minGain (kiểm lại bằng shieldAt như lockEntryRMax). */
  function shieldEntryRMax(sc, R, minGain, steps) {
    var vmax = -Infinity, k;
    for (k = 1; k <= sc.S; k++) if (sc.V[k] > vmax) vmax = sc.V[k];
    var minIdle = minStepValue(steps);
    var xTop = Math.min(R, Math.floor(vmax - minIdle - minGain + EPS));
    var top = R;
    while (top >= 0) {
      var best = -1;
      for (var x = 1; x <= xTop; x++) {
        var thr = valAt(sc.V, sRank(sc, x)) - x - minGain;
        if (thr < minIdle) continue;
        var M = sc.m + x, lim = M + sc.d + x;                       // người mới: Rb < M + delta + x
        for (var i = 0; i < sc.opps.length; i++) {
          var o = sc.opps[i];
          if (!o.rival || sAbove(sc, o, x)) continue;
          lim = Math.min(lim, M + sc.d + x - o.kp);                 // rival đang dưới tôi: Rb < M + delta + x - kp
        }
        var cap = Math.min(top, Math.ceil(lim - EPS) - 1);
        if (cap < x || cap <= best) continue;
        var r = bestInSteps(steps, x, cap, thr);
        if (r > best) best = r;
        if (best === top) break;
      }
      if (best < 0) return null;
      var pl = shieldAt(sc, best, steps);
      if (pl !== null && pl.x > 0 && pl.gain >= minGain) return best;
      top = best - 1;
    }
    return null;
  }

  /**
   * entry(board, myKp, profile, cfg): điểm vào cho AW đang cọc (myKp > 0) hoặc chưa cọc (myKp = 0). Trạng thái (theo tầng đang chọn, dùng gain; ngưỡng cfg.minGain):
   *   gone, locked, shielded (đang cọc, x = 0 đã an toàn theo tầng), exposed (tầng không có phương án), strike, ready, race, wait.
   */
  function entry(board, myKp, profile, cfg) {
    try {
      var c = mergeCfg(cfg);
      var b = normSnap(board, true);
      if (!b || !E || typeof E.lockKp !== 'function') return null;
      if (!isNum(myKp) || myKp < 0 || Math.floor(myKp) !== myKp) return null;
      var m = myKp;
      var snap = { rows: b.rows, V: b.V, R: b.R, me: b.me };
      if (m > 0) {
        if (!b.me || b.me.kp !== m) return null;                 // khi myKp > 0 tôi phải có trong bảng với đúng số KP đó
      } else {
        // myKp = 0: tôi chưa cọc; bỏ hàng của tôi (nếu có) khỏi bảng, R giữ nguyên
        if (b.me) snap.rows = b.rows.filter(function (r) { return r.rank !== b.me.rank; });
        snap.me = null;
      }
      var input = (P && typeof P.toEngineInput === 'function') ? P.toEngineInput(snap) : null;
      if (!input) return null;
      input.m = m;
      var ec = c.engine || undefined;
      var R = b.R, S = b.V.length - 1;
      var tier = c.tier;

      var zn = zoneOf(profile, b.Q, R, c);
      var bufferKp = isNum(c.bufferKp) ? c.bufferKp : Math.ceil(c.bufferFrac * b.Q - EPS);
      var strikeR = zn.RZone + bufferKp;
      var res = {
        state: 'gone', tier: tier, lockNow: null, shield: null, entryR: null, shieldEntryR: null, lockEntryR: null,
        entryLock: null, kpToEntry: null, alt: null, zone: zn, strikeR: strikeR, gainIfWaitToZone: null, idle: null
      };
      if (R <= 0 || E.rankAfter(input, R, ec) > S) return res;

      var sc = shieldCtx(input, ec, Array.isArray(c.rivals) ? c.rivals : defRivals);
      var lSteps = lockSteps(input, ec), sSteps = shieldSteps(sc);
      var lock = lockNowOf(input, ec, lSteps);
      var shield = shieldAt(sc, R, sSteps);
      res.lockNow = lock;
      res.shield = shield;
      res.lockEntryR = lockEntryRMax(input, R, c.minGain, ec, lSteps);
      res.shieldEntryR = shieldEntryRMax(sc, R, c.minGain, sSteps);

      var isShield = tier === 'shield';
      var cur = isShield ? shield : lock;
      var steps = isShield ? sSteps : lSteps;
      var planAt = function (Rp) { return isShield ? shieldAt(sc, Rp, sSteps) : lockNowOf(withR(input, Rp), ec, lSteps); };
      res.alt = isShield ? lock : shield;
      res.idle = idleOf(steps, R);
      res.entryR = isShield ? res.shieldEntryR : res.lockEntryR;
      if (res.entryR !== null) {
        res.kpToEntry = R - res.entryR;
        res.entryLock = (res.entryR === R) ? cur : planAt(res.entryR);
      }

      var zr = Math.min(R, zn.RZone);
      var lz = (zr === R) ? cur : planAt(zr);
      res.gainIfWaitToZone = lz ? lz.gain : null;

      var actionable = cur !== null && cur.x > 0 && cur.gain >= c.minGain;
      var held = false;                                          // đã khóa chắc tuyệt đối hạng đang đứng (chỉ khi đang cọc)
      if (m > 0) held = E.absFloor(input, 0, ec) <= E.rankAfter(input, 0, ec);
      if (held && !actionable) res.state = 'locked';
      else if (m > 0 && cur !== null && cur.x === 0) res.state = 'shielded';
      else if (cur === null) res.state = 'exposed';
      else if (actionable) res.state = (R <= strikeR) ? 'strike' : 'ready';
      else if (zn.inZone) res.state = 'race';
      else res.state = 'wait';
      return res;
    } catch (e) { return null; }
  }

  return {
    VERSION: VERSION,
    DEFAULTS: DEFAULTS,
    get DEFAULT_RIVALS() { return defRivals; },       // C72: giá trị hiện hành (rỗng cho tới khi configure)
    get SEED() { return defSeed; },
    deposits: deposits,
    strikes: strikes,
    gap: gap,
    addStrike: addStrike,
    stats: stats,
    zone: zone,
    entry: entry,
    configure: configure,                             // C72
    get MAIN_ID() { return defMain; }                 // C72: mã tài khoản chính (null khi chưa có cấu hình); AWCand dùng
  };
});

/* ===== hunt.js ===== */
/*!
 * AWHunt — mô-đun THUẦN của đợt rc9 (LGV-C27b, Gói A): danh sách cần hỏi gửi trinh sát (`want`), săn AW chưa cọc, ra-đa kẻ cướp,
 * tình trạng trinh sát, nút/lệnh theo dõi sát. Hàm thuần: không sửa đầu vào (trả bản MỚI), không mạng, không lưu trữ, không hiển thị,
 * không đồng hồ (`now` luôn do bên gọi đưa vào). Đầu vào hỏng -> trả giá trị rỗng/null, KHÔNG ném lỗi ra ngoài.
 * Phụ thuộc: AWRival (src\rival.js), AWEngine (src\engine.js), AWParse (src\parse.js). UMD: module.exports trên Node, AWHunt trên trình duyệt.
 * KHÔNG viết chữ hiển thị (việc của src\format.js); chỉ dựng thẻ đúng lược đồ docs\CARD_SCHEMA.md mục 15, và vài câu trả lời lệnh ngắn.
 * Mọi thứ ở đây chỉ được gọi khi `createApp` có `opts.relay` (cờ relayOn); mô-đun không tự đọc cờ đó.
 *
 * ============================== HỢP ĐỒNG CHO GÓI C (nối dây trong main.js) ==============================
 * Khóa kho (đều là JSON; `flush` ghi như các khóa AWM2_* khác; tab không dẫn đầu KHÔNG ghi):
 *   AWM2_hunt      { "<awKey>": h }   trần DEFAULTS.huntMax (200). h = { o, b, idx, awKey, ownerName, rawAwId, level, state, stateSince,
 *                                      Q, ringed: { strike: {R, ts}, race: {R, ts} (race không còn dùng từ C29a) }, awaySince, msgId, pendingKey, pendingTs, pendingState,
 *                                      lastEditAt, lastSoundAt, lastSig, lastR, lastQ, lastTs, plan: {tier,x,rank,total,net}|null, final }
 *   AWM2_huntSnaps { "<awKey>": bảng gọn }   trần 150, thuộc SLOW; dựng bằng putSnap(map, snap, cfg); đọc làm `prev` cho AWRival.strikes
 *   AWM2_watch     { "<o>_<b>": { p: 1, at, src } }   trần 150, ghi/xóa bằng toggleWatch
 *   AWM2_known     { "<o>_<b>": { awKey, rawAwId, ownerName, lastSeen } }   trần 300, cập nhật bằng noteKnown(known, lists|snap, now, cfg)
 *   AWM2_rival     { v: 1, strikes: [...] }   hồ sơ AWRival (khởi đầu AWRival.SEED); chỉ lưu khi noteStrike trả added = true
 *   AWM2_scoutMon  { lastChangeLocal, nodeTs, state, incident: { kind, since, msgId, pendingKey, pendingTs, resolved } | null }
 * Mọi hàm trả `actions` đúng dạng hàng đợi trong main.js đang nhận từ policy:
 *   { type:'SEND', key, layer, sound:boolean, card } | { type:'EDIT', msgId, key, sound:false, card } | { type:'DELETE', msgId }
 *   Khóa SEND: 'A:hunt:<awKey>:<now>:<seq>', 'A:rad:<awKey>:<now>:<seq>', 'G:sct:<now>', lệnh: 'G:cmd:<now>'. Khóa EDIT: 'A:hunt:…' / 'G:sct:<now>'.
 *   Thẻ nào cũng { v:1, type, layer, now, aw, buttons, … }. Bên gọi xếp hàng bằng enqueue(actions) như với Policy.decide.
 *
 * Chữ ký (tham số ... -> kết quả):
 *   makeEntry(snap, myKp, profile, cfg)           -> entry | null. NGUỒN DUY NHẤT của `f.entry` (policy) và `entry` của thẻ săn/ra-đa:
 *       = AWRival.entry + { zone.fracMax, waitToZone:{R,x,net,gain}|null, rivalName } (C29a: entry có thêm `idle:{rank,value}`; mọi phương án có `gain`). myKp = 0 khi chưa cọc (bảng game/trinh sát của AW chưa cọc).
 *       cfg: { rival: cfg riêng cho AWRival, tier, rivals } (đều tùy chọn). Dùng cùng profile = AWM2_rival (hoặc AWRival.SEED nếu chưa có).
 *   coalitionOf(input)                             -> bản gọn của AWCoalition.summary(input) cho `f.coal` (policy chép sang card.coalition)
 *   wantItems(lists, known, watch, huntState, rivalProfile, myId, cfg) -> [{o,b,p}]  (ghi `want`: relay.put('want', {ts, s: JSON.stringify({v:1, items})}))
 *       BA BẬC (C29a, LGV-C29 mục 2.2): p:2 = (a) AW User đánh dấu theo dõi sát rồi (b) AW có entry ở `strike` (trong strike: gain lớn trước), trần cfg.maxP2 (mặc định 2).
 *       p:1 = phần dư của bậc 2, rồi mục đang giữ chống rung, rồi `race`, `ready`, rồi AW còn thiếu từ 5% tới fracZone+0,07 của Q mà chưa locked/gone/shielded (theo |R-strikeR|);
 *       trần cfg.maxHot (12) cho p:1 + p:2; vượt trần hạ về p:0. Giữ p >= 1 tối thiểu cfg.hotHoldMs (10 phút). Còn lại p:0.
 *       cfg.entryStates = { awKey: entry.state } và cfg.entryGains = { awKey: gain của phương án tầng đang chọn } cho AW ĐANG CỌC (main điền từ f.entry);
 *       AW chưa cọc lấy từ huntState[k].state và huntState[k].plan.gain.
 *   wantCfg(cfg) -> { hotSec, watchSec, baseSec, minGapSec, perHour, maxP2, jitterMs }: cấu hình nhịp gửi kèm `want` (mặc định 4, 60, 15, 1.5, 2400, 2, 250);
 *       trường của cfg (cấu hình người dùng) là số thì ghi đè và được KẸP vào khoảng của AW Scout (hotSec 2-600, watchSec 10-3600, baseSec 3-3600, minGapSec 1-10, perHour 300-3600, maxP2 1-6, jitterMs 0-5000).
 *   wantPlan(...cùng tham số) -> { items, hot }: như wantItems nhưng trả thêm hot = { "<o>_<b>": since }; main giữ hot trong BỘ NHỚ và đưa lại qua
 *       cfg.hot (+ cfg.now) ở lần gọi sau để có chống rung hotHoldMs
 *   huntStep(h, snap, entry, now, cfg, global, opts) -> { h, actions }
 *       h = AWM2_hunt[awKey] hoặc null; snap = bảng đã parse (AWParse.parseDetail) của AW CHƯA CỌC (khi cọc thì không gọi);
 *       entry = makeEntry(snap, 0, profile, cfg); global = S.global (đọc mutedUntil); opts = { idx (BẮT BUỘC khi h null: idxOf(awKey)),
 *       watched:boolean, watchedAt, src:'scout'|'macro', nameOf(rawAwId)->{name,short} }. Gọi mỗi khi có bảng mới của AW chưa cọc.
 *   sweep(hunt, lists, now, cfg)                   -> { hunt, actions }: AW xuất hiện trong S.lists -> sửa tin thành bản cuối; dọn + trần 200
 *   boardHunt(hunt, watch, now, cfg, nameOf)       -> { items, total } | null (mục `ready`): đặt cfg.huntBoard = kết quả này TRƯỚC khi gọi
 *       Policy.decide / Policy.board / Policy.handleCommand (policy chép sang card.hunt khi relayOn)
 *   huntItems(hunt, watch, now, cfg, nameOf)       -> items[] (HUNT_LIST.items; strike, race, ready, wait)
 *   noteStrike(profile, s, cfg)                    -> { profile, added }: s = AWRival.strikes(prev, curr, rivals); added = hồ sơ thật sự có thêm cú
 *   radar(s, ctx)                                  -> { actions:[SEND A:rad:…], card }; ctx = { aw?, myKp, entry?, snapNew, now, seq?, global?, src?, dataAgeSec?,
 *       regime?, engineCfg? }. CHỈ gọi khi noteStrike.added === true (đó là hàng rào chống báo trùng khi nhận lại cùng srcTs)
 *   scoutStep(mon, node, now, cfg, global, info)   -> { mon, actions }; node = nút `scout` mới nhất ({ts,state,ok,err,errKind,ver,seen}) hoặc null;
 *       info = { wantN, relayMode:'stream'|'poll' }. Gọi mỗi nhịp tick (leader) và mỗi khi nút `scout` đổi. scoutArm(mon, now) khi bắt đầu nghe.
 *   toggleWatch(watch, awKey, now, cfg, mode)      -> { watch, watched, key, ok }; mode 'watch'|'unwatch'|undefined (đảo). Nút a:watch:<idx>/a:unwatch:<idx>.
 *   handleCommand(text, ctx)                       -> { handled:boolean, actions, reply, watch }: gọi TRƯỚC Policy.handleCommand. ctx = { awIndex:S.awIndex,
 *       watch, hunt, rival, scoutMon, scoutNode, wantN, relayMode, now, cfg, nameOf }. handled = false thì để Policy.handleCommand xử lý.
 *   applyResult(st, key, msgId)                    -> { hunt, scoutMon }: st = { hunt: S.hunt, scoutMon: S.scoutMon }; gọi trong onResult cho khóa
 *       'A:hunt:', 'A:rad:', 'G:sct:' (khóa khác trả st nguyên). msgId null = gửi thất bại.
 *   COMMANDS (5 lệnh mới: Policy.COMMANDS.concat(Hunt.COMMANDS), commandMenuVersion 2); cfg.extraCommands = COMMANDS cho thẻ KEYBOARD (policy).
 *
 * Dạng thẻ (lược đồ docs\CARD_SCHEMA.md mục 15; HUNT, RIVAL_STRIKE, SCOUT, HUNT_LIST, RIVAL_PROFILE):
 *   HUNT   { aw:{awKey,idx,ownerName,awName,awShort,level,rawAwId,o,b}, buttons:['watch'|'unwatch'], btnState?:{watch}, snap{ts,Q,T,R,S,V,me,ownerKp},
 *            entry, rivalName, watched, dataAgeSec, src }
 *   RIVAL_STRIKE { aw, staked, strike:{K,members[{id,name,lead,delta,to,rankTo}],Rbefore,Rafter,frac,Q,windowMs,leadIn,myRankBefore,myRankAfter,myKp},
 *            leadOnly, entry?, salvage:{x,rank,net}|null, blocked:{rank,need,left}|null, dataAgeSec, src }
 *   SCOUT  { aw:null, state:'LOST'|'NEED_LOGIN'|'RESUMED'|'STATUS', lastSeenTs, scoutState, errKind, ver, seenN, oldestSeenAgeSec, relayMode, wantN }
 *   HUNT_LIST { aw:null, items[{idx,ownerName,awName,R,Q,state,p,lastBoardAgeSec,opt}], total, cap }   (opt = { tier, x, rank, total, net, gain } = phương án của TẦNG ĐANG CHỌN:
 *            entry[tier === 'shield' ? 'shield' : 'lockNow']; KHÔNG có trường lockNow ở cấp mục)
 *   RIVAL_PROFILE { aw:null, stats, recent[≤5], zone:{fracZone}, names:{"<id>":"<tên>"}, leadName, rivalName }
 *   Mục `hunt` của BOARD: card.hunt = { items, total } (policy cấp, nguồn cfg.huntBoard).
 * Trường entry do hunt.js/policy.js cấp thêm (đúng tên): entry.zone.fracMax, entry.waitToZone, entry.rivalName; thẻ hành động: card.entry, card.coalition, card.watched.
 * Facts policy đọc khi relayOn: f.entry (makeEntry), f.coal (coalitionOf), f.watched (boolean) — chỉ có khi fresh và có bảng.
 * Trạng thái AW trong policy (AWM2_states) khi relayOn: st.entryRing = { Q, state, awaySince, ringed } và st.lastEntrySig (chuỗi) — chỉ có khi relayOn;
 *   newAwState() và trạng thái rc8 KHÔNG đổi. policy.entryRingStep là BẢN SAO của AWHunt.ringStep (test policy_rc9 khóa hai bản giống nhau).
 * Facts/cfg bổ sung cho policy (relayOn): f.entry, f.coal, f.watched, f.src ('scout' khi bảng mới nhất đến từ trinh sát, 'game' khi từ macro; policy chép sang card.src); cfg.huntBoard, cfg.extraCommands; cfg.ringReMs/ringMinKp/ringMinFrac (cùng tên AWHunt.DEFAULTS).
 * Mức tối thiểu 2 (lý do ENTRY, thẻ ARM): khi relayOn, AW ĐANG CỌC có f.entry.state là `strike` (C29a: CHỈ strike; race không còn) (và chưa khóa chắc, chưa nhường) thì policy.levelOf trả mức >= 2
 *   để luôn có thẻ hành động sống mà gửi lại có chuông (một lần mỗi lần vào strike, theo st.entryRing); entry rời strike thì mức trở lại như policy vốn tính.
 * Chuông (C29a): CHỈ lần CHUYỂN vào `strike` kêu. race/ready/wait: không tạo tin mới (tin đang sống sửa tại chỗ); shielded/exposed/locked/gone: không tạo tin, tin đang sống sửa thành bản cuối.
 * Quy ước thời gian: now = Date.now() cục bộ; snap.ts do bên gọi dựng từ srcTs đã hiệu chỉnh lệch đồng hồ (min(srcTs hiệu chỉnh, now)).
 */
(function (root, factory) {
  'use strict';
  var E = null, R = null, P = null, C = null;
  if (typeof module === 'object' && module && module.exports && typeof require === 'function') {
    try { E = require('./engine.js'); } catch (e1) { E = null; }
    try { R = require('./rival.js'); } catch (e2) { R = null; }
    try { P = require('./parse.js'); } catch (e3) { P = null; }
    try { C = require('./coalition.js'); } catch (e4) { C = null; }
  } else {
    E = (root && root.AWEngine) || null;
    R = (root && root.AWRival) || null;
    P = (root && root.AWParse) || null;
    C = (root && root.AWCoalition) || null;
  }
  var api = factory(E, R, P, C);
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.AWHunt = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (E, Rv, P, Co) {
  'use strict';

  var VERSION = '1.0.0';

  var DEFAULTS = Object.freeze({
    wantMax: 150,            // Y2: trần số mục `want`
    knownMax: 300,           // Y2: trần AWM2_known
    watchMax: 150,           // Y2: trần AWM2_watch
    huntMax: 200,            // Y4: trần AWM2_hunt
    huntSnapsMax: 150,       // Y4: trần AWM2_huntSnaps
    snapRowsMax: 120,        // số hàng giữ trong bảng gọn
    zoneNearFrac: 0.05,      // Y2: p:1 khi distKp <= ceil(0,05 x Q)
    ringReMs: 15 * 60000,    // Y4: rời sang wait/ready ít nhất 15 phút mới được kêu lại cùng trạng thái
    ringMinKp: 5,            // Y4: và |R - ringed.R| >= max(5, ceil(0,005 x Q))
    ringMinFrac: 0.005,
    minSoundGapMs: 4 * 60000,   // khoảng cách chuông tối thiểu theo AW (như policy)
    editMinMs: 60000,        // sửa tin săn không dày hơn mức này
    pendingTtlMs: 120000,    // SEND chưa có msgId sau thời gian này coi là thất bại
    scoutLostMs: 10 * 60000, // Y7: quá 10 phút không thấy nút scout đổi -> mất tín hiệu
    scoutRetryMs: 60000,     // gửi lại tin sự cố trinh sát nếu lần gửi trước thất bại
    huntKeepMs: 72 * 3600000,   // dọn mục săn lâu không có bảng
    finalKeepMs: 6 * 3600000,   // dọn mục đã chốt (gone/locked)
    recentMax: 5,
    maxHot: 12,              // Y2 (chỉnh): trần số mục p:1
    maxP2: 2,                // C29a: trần số mục p:2 (sát)
    hotHoldMs: 10 * 60000,   // Y2 (chỉnh): đã p:1 thì giữ ít nhất mức này trước khi hạ
    rival: null,             // cfg truyền cho AWRival.entry
    tier: null,              // null = mặc định của AWRival (shield)
    rivals: null             // null = AWRival.DEFAULT_RIVALS
  });

  var COMMANDS = Object.freeze([
    Object.freeze({ command: 'watch', description: 'Theo dõi sát AW chưa cọc: /watch 12' }),
    Object.freeze({ command: 'unwatch', description: 'Bỏ theo dõi sát: /unwatch 12' }),
    Object.freeze({ command: 'hunt', description: 'Danh sách AW đang săn' }),
    Object.freeze({ command: 'rival', description: 'Hồ sơ kẻ cướp' }),
    Object.freeze({ command: 'scout', description: 'Tình trạng trinh sát' })
  ]);

  // ---------------------------------------------------------------------------
  // Tiện ích
  // ---------------------------------------------------------------------------
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function mergeCfg(cfg) {
    var o = {}, k;
    for (k in DEFAULTS) o[k] = DEFAULTS[k];
    if (isObj(cfg)) for (k in DEFAULTS) if (cfg[k] !== undefined && cfg[k] !== null) o[k] = cfg[k];
    return o;
  }
  function isMuted(global, now) { return isObj(global) && isNum(global.mutedUntil) && now < global.mutedUntil; }
  function sortedKeys(m) { return Object.keys(isObj(m) ? m : {}).sort(); }

  var B_RE = /^B_[A-Za-z0-9_]{1,40}$/;
  /** awKey = '<ownerId>_<rawAwId>' (rawAwId có hậu tố cấp '_<số>'); b = rawAwId bỏ hậu tố cấp. Trả { o, b, key } hoặc null. */
  function awParts(awKey, rawAwId) {
    if (typeof awKey !== 'string') return null;
    var i = awKey.indexOf('_');
    if (i < 1) return null;
    var o = Number(awKey.slice(0, i));
    if (!isNum(o) || o <= 0 || Math.floor(o) !== o) return null;
    var raw = typeof rawAwId === 'string' && rawAwId ? rawAwId : awKey.slice(i + 1);
    var b = raw.replace(/_\d+$/, '');
    if (!B_RE.test(b)) return null;
    return { o: o, b: b, key: o + '_' + b };
  }
  /** rc21 (C58a): cấp của một mục bảng / săn: trường `level` nếu là số, không thì hậu tố «_<số>» của rawAwId (hoặc của awKey). null khi không biết. */
  function levelOfKey(awKey, rawAwId, level) {
    if (isNum(level)) return level;
    var s = typeof rawAwId === 'string' && rawAwId ? rawAwId : (typeof awKey === 'string' ? awKey.slice(awKey.indexOf('_') + 1) : '');
    var m = /_(\d+)$/.exec(s);
    return m ? Number(m[1]) : null;
  }
  function keyParts(key) {
    var m = typeof key === 'string' ? /^(\d+)_(B_[A-Za-z0-9_]{1,40})$/.exec(key) : null;
    if (!m) return null;
    var o = Number(m[1]);
    return o > 0 ? { o: o, b: m[2], key: o + '_' + m[2] } : null;
  }

  // ---------------------------------------------------------------------------
  // Entry (điểm vào) làm giàu: zone.fracMax, waitToZone, rivalName
  // ---------------------------------------------------------------------------
  function rivalCfg(c) {
    var o = {}, k;
    if (isObj(c.rival)) for (k in c.rival) o[k] = c.rival[k];
    if (c.tier === 'lock' || c.tier === 'shield') o.tier = c.tier;
    if (Array.isArray(c.rivals)) o.rivals = c.rivals;
    return o;
  }
  function rivalNameOf(c, profile) {
    var rivals = Array.isArray(c.rivals) ? c.rivals : (Rv ? Rv.DEFAULT_RIVALS : []);
    var i;
    for (i = 0; i < rivals.length; i++) if (isObj(rivals[i]) && rivals[i].lead === true && typeof rivals[i].name === 'string' && rivals[i].name) return rivals[i].name;
    var ss = isObj(profile) && Array.isArray(profile.strikes) ? profile.strikes : [];
    for (i = ss.length - 1; i >= 0; i--) {
      var ms = ss[i] && Array.isArray(ss[i].members) ? ss[i].members : [];
      for (var j = 0; j < ms.length; j++) if (ms[j] && ms[j].lead === true && typeof ms[j].name === 'string' && ms[j].name) return ms[j].name;
    }
    return null;
  }
  function planOf(e) {
    if (!isObj(e)) return null;
    var p = e.tier === 'lock' ? e.lockNow : e.shield;
    return isObj(p) && isNum(p.x) ? { tier: e.tier === 'lock' ? 'lock' : 'shield', x: p.x, rank: isNum(p.rank) ? p.rank : null, total: isNum(p.total) ? p.total : null, net: isNum(p.net) ? p.net : null, gain: isNum(p.gain) ? p.gain : null } : null;
  }

  function makeEntry(snap, myKp, profile, cfg) {
    try {
      if (!Rv || !isObj(snap)) return null;
      var c = mergeCfg(cfg), rc = rivalCfg(c);
      var e = Rv.entry(snap, myKp, profile, rc);
      if (!isObj(e)) return null;
      var st = Rv.stats(profile);
      e.zone = e.zone ? Object.assign({}, e.zone, { fracMax: st && isNum(st.fracMax) ? st.fracMax : null }) : null;
      var wz = null;
      if (e.zone && e.state !== 'gone' && e.zone.inZone !== true && isNum(e.zone.RZone) && isNum(snap.R) && e.zone.RZone < snap.R && e.zone.RZone >= 0) {
        var b2 = Object.assign({}, snap, { R: e.zone.RZone, T: isNum(snap.Q) ? snap.Q - e.zone.RZone : snap.T });
        var e2 = Rv.entry(b2, myKp, profile, rc);
        var cur = isObj(e2) ? (e2.tier === 'lock' ? e2.lockNow : e2.shield) : null;
        if (isObj(cur) && isNum(cur.x)) wz = { R: e.zone.RZone, x: cur.x, net: isNum(cur.net) ? cur.net : null, gain: isNum(cur.gain) ? cur.gain : null };
      }
      e.waitToZone = wz;
      e.rivalName = rivalNameOf(c, profile);
      return e;
    } catch (err) { return null; }
  }

  /** Bản gọn của AWCoalition.summary (policy chép sang card.coalition; KHÔNG hiện lên tin). */
  function coalitionOf(input) {
    try {
      if (!Co || typeof Co.summary !== 'function' || !isObj(input)) return null;
      var s = Co.summary(input);
      if (!isObj(s)) return null;
      var out = { dangerR: {}, deterKp: {}, threat: {} }, k, v;
      for (k in s.dangerR) { v = s.dangerR[k]; out.dangerR[k] = isObj(v) && isNum(v.rho) ? v.rho : null; }
      for (k in s.deterKp) { v = s.deterKp[k]; out.deterKp[k] = isObj(v) && isNum(v.d) ? v.d : null; }
      for (k in s.threat) {
        v = s.threat[k];
        out.threat[k] = isObj(v) ? { total: isNum(v.total) ? v.total : null, gainTotal: isNum(v.gainTotal) ? v.gainTotal : null,
          profitable: v.profitable === true, myRankAfter: isNum(v.myRankAfter) ? v.myRankAfter : null } : null;
      }
      return out;
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------------------
  // Y2: danh sách cần hỏi
  // ---------------------------------------------------------------------------
  function terminalState(s) { return s === 'locked' || s === 'gone' || s === 'shielded'; }
  /**
   * wantPlan(lists, known, watch, huntState, rivalProfile, myId, cfg) -> { items:[{o,b,p}], hot:{ "<o>_<b>": since } }  (p: 2 sát, 1 gần vùng, 0 xoay vòng; xem khối hợp đồng).
   * Thứ tự giữ khi cắt (wantMax): p:2 -> p:1 -> đang cọc -> thêm tay -> lịch sử (mới nhất trước). Bỏ AW của chính tôi; b không cấp; trùng <o>_<b> gộp.
   * p:2 (LGV-C29 2.2): (a) User đánh dấu theo dõi sát rồi (b) entry là strike (trong strike: gain lớn trước, rồi R nhỏ), trần cfg.maxP2 (2).
   * p:1: phần dư của bậc 2; mục đang giữ chống rung; entry là race, rồi ready; rồi (c) R/Q từ 5% tới fracZone + 0,07 mà chưa locked/gone/shielded (theo |R - strikeR|).
   * Trần cfg.maxHot (12) cho p:1 + p:2 (thứ tự: đánh dấu, strike, đang giữ, race, ready, gần vùng); phần vượt trần hạ về p:0.
   * Trạng thái entry lấy từ huntState[k].state (AW chưa cọc; gain từ huntState[k].plan.gain) và cfg.entryStates[awKey] / cfg.entryGains[awKey] (AW đang cọc; main điền từ f.entry).
   * Chống rung: AW đã p >= 1 giữ >= cfg.hotHoldMs (10 phút) mới hạ: cfg.hot = bản đồ `hot` của lần gọi trước, cfg.now = giờ hiện tại (thiếu một trong hai thì không giữ).
   * Mục đang giữ xếp sau đánh dấu/strike, trước race/ready/gần vùng mới, và vẫn nằm trong trần.
   */
  function wantPlan(lists, known, watch, huntState, rivalProfile, myId, cfg) {
    try {
      var c = mergeCfg(cfg), cc = isObj(cfg) ? cfg : {};
      var entryStates = isObj(cc.entryStates) ? cc.entryStates : {};
      var entryGains = isObj(cc.entryGains) ? cc.entryGains : {};
      var prevHot = isObj(cc.hot) ? cc.hot : null, now = isNum(cc.now) ? cc.now : null;
      var cand = {}, k, parts;
      function slot(p) {
        var e = cand[p.key];
        if (!e) e = cand[p.key] = { key: p.key, o: p.o, b: p.b, R: null, Q: null, state: null, gain: null, inLists: false, listR: 1e9, watchP1: false, watchP0: false, watchAt: 0, lastTs: 0, seen: 0, lv: null };
        return e;
      }
      function mine(p) { return !p || (isNum(myId) && p.o === myId); }
      if (isObj(known)) for (k in known) {
        var e0 = known[k];
        parts = isObj(e0) ? (awParts(e0.awKey, e0.rawAwId) || keyParts(k)) : keyParts(k);
        if (mine(parts)) continue;
        var sl = slot(parts);
        if (isObj(e0) && isNum(e0.lastSeen)) sl.seen = Math.max(sl.seen, e0.lastSeen);
      }
      // rc21 (C58a): một AW (<chủ>_<base>) có thể có nhiều khóa theo cấp (S.hunt, S.lists). Chỉ khóa có cấp CAO NHẤT được tính (cùng cấp: khóa đứng sau thắng như trước);
      // mục của cấp thấp hơn không được đè trạng thái / R / Q của cấp hiện tại (nếu không, trạng thái của cấp cũ giữ AW ở bậc nhanh).
      var topH = {}, topL = {}, tk, tp, tl;
      if (isObj(huntState)) for (tk in huntState) {
        tp = isObj(huntState[tk]) ? awParts(tk, huntState[tk].rawAwId) : null;
        if (!tp) continue;
        tl = levelOfKey(tk, huntState[tk].rawAwId, huntState[tk].level); tl = tl === null ? -1 : tl;
        if (topH[tp.key] === undefined || tl >= topH[tp.key].lv) topH[tp.key] = { k: tk, lv: tl };
      }
      if (isObj(lists)) for (tk in lists) {
        if (!isObj(lists[tk])) continue;
        var tkey = isNum(lists[tk].ownerId) && typeof lists[tk].rawAwId === 'string' ? lists[tk].ownerId + '_' + lists[tk].rawAwId : (typeof lists[tk].awKey === 'string' ? lists[tk].awKey : tk);
        tp = awParts(tkey, lists[tk].rawAwId);
        if (!tp) continue;
        tl = levelOfKey(tkey, lists[tk].rawAwId, lists[tk].level); tl = tl === null ? -1 : tl;
        if (topL[tp.key] === undefined || tl >= topL[tp.key].lv) topL[tp.key] = { k: tk, lv: tl };
      }
      if (isObj(huntState)) for (k in huntState) {
        var h = huntState[k];
        parts = isObj(h) ? awParts(k, h.rawAwId) : null;
        if (mine(parts)) continue;
        if (topH[parts.key].k !== k) continue;
        var sh = slot(parts);
        if (topH[parts.key].lv >= 0) sh.lv = topH[parts.key].lv;
        if (isNum(h.lastR) && isNum(h.lastQ)) { sh.R = h.lastR; sh.Q = h.lastQ; }
        if (typeof h.state === 'string') sh.state = h.state;
        sh.gain = isObj(h.plan) && isNum(h.plan.gain) ? h.plan.gain : null;
        sh.lastTs = Math.max(sh.lastTs, isNum(h.lastTs) ? h.lastTs : 0);
      }
      if (isObj(lists)) for (k in lists) {
        var it = lists[k];
        if (!isObj(it)) continue;
        var awKey = isNum(it.ownerId) && typeof it.rawAwId === 'string' ? it.ownerId + '_' + it.rawAwId : (typeof it.awKey === 'string' ? it.awKey : k);
        parts = awParts(awKey, it.rawAwId);
        if (mine(parts)) continue;
        if (topL[parts.key].k !== k) continue;
        var sd = slot(parts);
        sd.inLists = true;
        if (sd.lv !== null && topL[parts.key].lv >= 0 && topL[parts.key].lv < sd.lv) continue;      // danh sách cọc của cấp thấp hơn mục săn đang giữ: không đè R / Q / trạng thái của cấp hiện tại
        if (topL[parts.key].lv >= 0) sd.lv = topL[parts.key].lv;
        if (isNum(it.R) && isNum(it.Q)) { sd.R = it.R; sd.Q = it.Q; sd.listR = it.R; }
        var st = entryStates[awKey] !== undefined ? entryStates[awKey] : entryStates[k];
        if (typeof st === 'string') sd.state = st;
        var gn = entryGains[awKey] !== undefined ? entryGains[awKey] : entryGains[k];
        if (isNum(gn)) sd.gain = gn;
      }
      if (isObj(watch)) for (k in watch) {
        var w = watch[k];
        parts = keyParts(k);
        if (mine(parts) || !isObj(w)) continue;
        var sw = slot(parts);
        if (w.p === 1) sw.watchP1 = true; else sw.watchP0 = true;
        sw.watchAt = isNum(w.at) ? w.at : 0;
      }
      // phân loại bậc (C29a): cat 0 = User đánh dấu theo dõi sát; 1 = entry strike; 2 = race; 3 = ready; 4 = gần vùng (R/Q từ 5% tới fracZone + 0,07, chưa locked/gone/shielded)
      var holdMs = isNum(cc.hotHoldMs) ? cc.hotHoldMs : 10 * 60000, maxHot = isNum(cc.maxHot) ? Math.max(0, Math.floor(cc.maxHot)) : 12;
      var maxP2 = isNum(cc.maxP2) ? Math.max(0, Math.floor(cc.maxP2)) : c.maxP2;
      var bufFrac = Rv && Rv.DEFAULTS ? Rv.DEFAULTS.bufferFrac : 0.02;
      var A = [], T = [], H = [], Qs = [], key;
      for (key in cand) {
        var e = cand[key], cat = 9, sub = 0;
        if (e.watchP1) { cat = 0; sub = -e.watchAt; }
        else if (e.state === 'strike') { cat = 1; sub = e.R === null ? 1e8 : e.R; }
        else if (e.state === 'race') { cat = 2; sub = e.R === null ? 1e8 : e.R; }
        else if (e.state === 'ready') { cat = 3; sub = e.R === null ? 1e8 : e.R; }
        else if (e.R !== null && e.Q !== null && e.Q > 0 && !terminalState(e.state)) {
          var fr = e.R / e.Q, z = Rv ? Rv.zone(rivalProfile, { awKey: 'z', Q: e.Q, R: e.R, rows: [] }) : null;
          var fz = z && isNum(z.fracZone) ? z.fracZone : 0.2;
          if (fr >= 0.05 && fr <= fz + 0.07) {
            var strikeR = (z ? z.RZone : Math.ceil(fz * e.Q)) + Math.ceil(bufFrac * e.Q - 1e-9);
            cat = 4; sub = Math.abs(e.R - strikeR) * 1e6 + e.R;
          }
        }
        e.cat = cat; e.sub = sub;
        var held = prevHot !== null && now !== null && isNum(prevHot[key]) && now - prevHot[key] < holdMs;
        if (cat === 0) A.push(e);
        else if (cat === 1) T.push(e);
        else if (held) H.push(e);
        else if (cat < 9) Qs.push(e);
      }
      // trong strike: gain lớn trước (không có gain xếp cuối), rồi R nhỏ trước
      var cmpSub = function (x, y) {
        if (x.cat !== y.cat) return x.cat - y.cat;
        if (x.cat === 1) {
          var gx = isNum(x.gain) ? x.gain : -Infinity, gy = isNum(y.gain) ? y.gain : -Infinity;
          if (gx !== gy) return gy > gx ? 1 : -1;
        }
        return (x.sub - y.sub) || (x.key < y.key ? -1 : (x.key > y.key ? 1 : 0));
      };
      A.sort(cmpSub);
      T.sort(cmpSub);
      H.sort(function (x, y) { return (x.cat - y.cat) || (prevHot[x.key] - prevHot[y.key]) || cmpSub(x, y); });
      Qs.sort(cmpSub);
      // p:2 = đánh dấu rồi strike (trần maxP2); phần dư của bậc 2 xuống đầu p:1, rồi giữ chống rung, rồi race/ready/gần vùng mới. Trần chung maxHot cho p:1 + p:2.
      var hotList = A.concat(T, H, Qs).slice(0, maxHot), isHot = {}, hot = {}, i;
      var p2 = {}, nP2 = 0;
      for (i = 0; i < hotList.length && nP2 < maxP2; i++) if (hotList[i].cat <= 1) { p2[hotList[i].key] = true; nP2++; }
      for (i = 0; i < hotList.length; i++) {
        var hk = hotList[i].key;
        isHot[hk] = true;
        hot[hk] = prevHot !== null && isNum(prevHot[hk]) && now !== null && now - prevHot[hk] < holdMs ? prevHot[hk] : (now !== null ? now : 0);
      }
      // phần còn lại: đang cọc (R tăng dần) -> thêm tay -> lịch sử (mới nhất trước)
      var tail = [];
      for (key in cand) if (!isHot[key]) tail.push(cand[key]);
      tail.sort(function (x, y) {
        var gx = x.inLists ? 1 : (x.watchP1 || x.watchP0 ? 2 : 3), gy = y.inLists ? 1 : (y.watchP1 || y.watchP0 ? 2 : 3);
        if (gx !== gy) return gx - gy;
        var ox = gx === 1 ? x.listR : (gx === 2 ? -x.watchAt : -Math.max(x.seen, x.lastTs));
        var oy = gy === 1 ? y.listR : (gy === 2 ? -y.watchAt : -Math.max(y.seen, y.lastTs));
        return (ox - oy) || (x.key < y.key ? -1 : (x.key > y.key ? 1 : 0));
      });
      var max = Math.max(0, Math.floor(c.wantMax)), items = [];
      for (i = 0; i < hotList.length && items.length < max; i++) if (p2[hotList[i].key]) items.push({ o: hotList[i].o, b: hotList[i].b, p: 2 });
      for (i = 0; i < hotList.length && items.length < max; i++) if (!p2[hotList[i].key]) items.push({ o: hotList[i].o, b: hotList[i].b, p: 1 });
      for (i = 0; i < tail.length && items.length < max; i++) items.push({ o: tail[i].o, b: tail[i].b, p: 0 });
      return { items: items, hot: hot };
    } catch (err) { return { items: [], hot: {}, err: String(err && err.message ? err.message : err) }; }       // rc26 (C71, T6): trả kèm `err` để main.js ghi log (danh sách rỗng làm Scout mất mọi AW)
  }
  function wantItems(lists, known, watch, huntState, rivalProfile, myId, cfg) {
    return wantPlan(lists, known, watch, huntState, rivalProfile, myId, cfg).items;
  }

  // cfg nhịp gửi kèm `want` (LGV-C28 mục 1, mặc định User chốt 2026-11-22); khoảng kẹp = khoảng AW Scout chấp nhận. [tối thiểu, tối đa, mặc định, làm tròn]
  var WANT_CFG = [['hotSec', 2, 600, 4, false], ['watchSec', 10, 3600, 60, false], ['baseSec', 3, 3600, 15, false], ['minGapSec', 1, 10, 1.5, false],
    ['perHour', 300, 3600, 2400, true], ['maxP2', 1, 6, 2, true], ['jitterMs', 0, 5000, 250, true]];
  function wantCfg(cfg) {
    var out = {}, src = isObj(cfg) ? cfg : {};
    for (var i = 0; i < WANT_CFG.length; i++) {
      var d = WANT_CFG[i], v = isNum(src[d[0]]) ? src[d[0]] : d[3];
      if (d[4]) v = d[0] === 'maxP2' ? Math.floor(v) : Math.round(v);
      out[d[0]] = Math.min(d[2], Math.max(d[1], v));
    }
    return out;
  }

  /** Cập nhật AWM2_known từ danh sách đóng góp (lists) hoặc một bảng (snap): trả bản mới, trần knownMax (bỏ lastSeen cũ nhất). */
  function noteKnown(known, src, now, cfg) {
    var c = mergeCfg(cfg), out = isObj(known) ? clone(known) : {};
    try {
      var arr = [];
      if (isObj(src) && typeof src.awKey === 'string' && isObj(src) && (Array.isArray(src.rows) || src.rawAwId)) arr = [src];
      else if (isObj(src)) for (var k in src) if (isObj(src[k])) arr.push(src[k]);
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i], awKey = typeof it.awKey === 'string' ? it.awKey : null;
        var parts = awParts(awKey, it.rawAwId);
        if (!parts) continue;
        out[parts.key] = { awKey: awKey, rawAwId: typeof it.rawAwId === 'string' ? it.rawAwId : awKey.slice(awKey.indexOf('_') + 1),
          ownerName: typeof it.ownerName === 'string' ? it.ownerName : '', lastSeen: now };
      }
      var ks = Object.keys(out);
      if (ks.length > c.knownMax) {
        ks.sort(function (a, b) { return (out[b].lastSeen || 0) - (out[a].lastSeen || 0) || (a < b ? -1 : 1); });
        for (var j = c.knownMax; j < ks.length; j++) delete out[ks[j]];
      }
    } catch (e) { /* giữ nguyên */ }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Chống lặp chuông (dùng chung Y4 và Y5; policy.js giữ BẢN SAO cùng thuật toán, test khóa hai bản giống nhau)
  // ---------------------------------------------------------------------------
  /**
   * ringStep(rs, es, R, Q, now, cfg, hold) -> { rs, ring }. rs = { Q, state, awaySince, ringed:{strike:{R,ts},race:{R,ts}} } (bản mới được trả).
   * Kêu CHỈ khi es là strike (C29a: race không kêu) và (ringed[es] chưa có trong pha này, HOẶC vừa chuyển vào es sau khi nằm ở wait/ready >= ringReMs
   * và |R - ringed[es].R| >= max(ringMinKp, ceil(ringMinFrac x Q))). Đổi Q = pha mới: đặt lại. hold = true: chỉ kiểm, không ghi gì (bên gọi chưa gửi được).
   */
  function ringStep(rs0, es, R, Q, now, cfg, hold) {
    var c = mergeCfg(cfg);
    var rs = isObj(rs0) ? clone(rs0) : {};
    if (rs.Q !== Q || !isObj(rs.ringed)) rs = { Q: Q, state: null, awaySince: null, ringed: {} };
    var live = es === 'strike', ring = false;
    if (live) {
      var rg = rs.ringed[es];
      if (!rg) ring = true;
      else if (rs.state !== es && isNum(rs.awaySince) && now - rs.awaySince >= c.ringReMs &&
        Math.abs(R - rg.R) >= Math.max(c.ringMinKp, Math.ceil(c.ringMinFrac * Q))) ring = true;
    }
    if (hold && ring) return { rs: isObj(rs0) ? clone(rs0) : null, ring: true };
    if (ring) rs.ringed[es] = { R: R, ts: now };
    if (es === 'wait' || es === 'ready') { if (rs.state !== 'wait' && rs.state !== 'ready') rs.awaySince = now; }
    else if (live) rs.awaySince = null;
    if (typeof es === 'string') rs.state = es;
    return { rs: rs, ring: ring };
  }

  // ---------------------------------------------------------------------------
  // Dựng thẻ
  // ---------------------------------------------------------------------------
  function awBlock(h, snapLike, opts) {
    var raw = h.rawAwId || (snapLike && snapLike.rawAwId) || '';
    var nm = opts && typeof opts.nameOf === 'function' ? safeName(opts.nameOf, raw) : null;
    return { awKey: h.awKey, idx: isNum(h.idx) ? h.idx : null, ownerName: h.ownerName || '', awName: nm && nm.name ? nm.name : raw,
      awShort: nm && nm.short ? nm.short : (nm && nm.name ? nm.name : raw), level: isNum(h.level) ? h.level : (nm && isNum(nm.level) ? nm.level : null),
      rawAwId: raw, o: h.o, b: h.b };
  }
  function safeName(fn, raw) { try { var r = fn(raw); if (typeof r === 'string') return { name: r, short: r }; return isObj(r) ? r : null; } catch (e) { return null; } }
  function snapSubset(s) {
    return { ts: isNum(s.ts) ? s.ts : null, Q: s.Q, T: isNum(s.T) ? s.T : (isNum(s.Q) && isNum(s.R) ? s.Q - s.R : null), R: s.R, S: isNum(s.S) ? s.S : (Array.isArray(s.V) ? s.V.length - 1 : null),
      V: Array.isArray(s.V) ? s.V.slice() : [], me: isObj(s.me) ? { rank: s.me.rank, kp: s.me.kp } : null,
      ownerKp: isObj(s.owner) && isNum(s.owner.kp) ? s.owner.kp : null };
  }
  function huntCard(h, snapLike, entry, now, opts) {
    var watched = !!(opts && opts.watched);
    var card = { v: 1, type: 'HUNT', layer: 'L3', now: now, aw: awBlock(h, snapLike, opts), buttons: [watched ? 'unwatch' : 'watch'] };
    if (watched) card.btnState = { watch: opts && isNum(opts.watchedAt) ? opts.watchedAt : now };
    card.snap = snapSubset(snapLike);
    card.entry = isObj(entry) ? clone(entry) : null;
    card.rivalName = isObj(entry) && typeof entry.rivalName === 'string' ? entry.rivalName : null;
    card.watched = watched;
    card.dataAgeSec = isNum(snapLike.ts) ? Math.max(0, Math.floor((now - snapLike.ts) / 1000)) : null;
    card.src = opts && typeof opts.src === 'string' ? opts.src : null;
    if (opts && isObj(opts.wish)) card.wish = clone(opts.wish);       // rc12: AW yêu thích của người trong wishlist (tên hội, hạng hội, rương trống, tốc độ)
    return card;
  }
  function entrySig(entry, R, watched) {
    if (!isObj(entry)) return null;
    function p(x) { return isObj(x) ? [x.x, x.rank, x.net, x.gain === undefined ? null : x.gain] : null; }
    var wz = isObj(entry.waitToZone) ? [entry.waitToZone.x, entry.waitToZone.net, entry.waitToZone.gain === undefined ? null : entry.waitToZone.gain] : null;
    var idle = isObj(entry.idle) ? [entry.idle.rank, entry.idle.value] : null;
    return JSON.stringify([entry.state, entry.tier, R, p(entry.shield), p(entry.lockNow), wz, !!watched, idle]);
  }

  // ---------------------------------------------------------------------------
  // Y4: săn AW chưa cọc
  // ---------------------------------------------------------------------------
  function pendingValid(h, now, c) { return !!h.pendingKey && isNum(h.pendingTs) && now - h.pendingTs < c.pendingTtlMs; }
  function liveMsg(h) { return h.msgId !== null && h.msgId !== undefined; }

  function huntStep(h0, snap, entry, now, cfg, global, opts) {
    try {
      var c = mergeCfg(cfg);
      opts = isObj(opts) ? opts : {};
      var parts = isObj(snap) ? awParts(snap.awKey, snap.rawAwId) : null;
      if (!parts || !isNum(snap.R) || !isNum(snap.Q)) return { h: isObj(h0) ? clone(h0) : null, actions: [] };
      var h = isObj(h0) ? clone(h0) : {};
      var actions = [], seq = 0;
      h.awKey = snap.awKey; h.o = parts.o; h.b = parts.b;
      if (!isNum(h.idx)) h.idx = isNum(opts.idx) ? opts.idx : null;
      h.ownerName = typeof snap.ownerName === 'string' ? snap.ownerName : (h.ownerName || '');
      h.rawAwId = typeof snap.rawAwId === 'string' ? snap.rawAwId : (h.rawAwId || '');
      h.level = isNum(snap.level) ? snap.level : (isNum(h.level) ? h.level : null);
      if (h.msgId === undefined) h.msgId = null;
      if (h.pendingKey === undefined) h.pendingKey = null;
      if (h.pendingTs === undefined) h.pendingTs = null;
      if (h.pendingState === undefined) h.pendingState = null;
      if (h.lastEditAt === undefined) h.lastEditAt = null;
      if (h.lastSoundAt === undefined) h.lastSoundAt = null;
      if (h.lastSig === undefined) h.lastSig = null;
      if (h.pendingKey && !pendingValid(h, now, c)) {      // SEND quá hạn không có kết quả: coi là thất bại, chưa tính là đã kêu (thử lại)
        if (h.pendingState && isObj(h.ringed) && h.ringed[h.pendingState]) delete h.ringed[h.pendingState];
        h.pendingKey = null; h.pendingTs = null; h.pendingState = null;
      }
      if (h.Q !== undefined && h.Q !== snap.Q) {       // pha mới (đổi Q): đặt lại, tin cũ ở lại trong chat như bản cuối
        h.ringed = {}; h.state = null; h.stateSince = null; h.awaySince = null; h.final = false; h.msgId = null; h.pendingKey = null; h.pendingTs = null; h.pendingState = null; h.lastSig = null;
      }
      h.Q = snap.Q; h.lastR = snap.R; h.lastQ = snap.Q; h.lastTs = isNum(snap.ts) ? snap.ts : h.lastTs;
      if (!isObj(h.ringed)) h.ringed = {};
      if (h.final === undefined) h.final = false;
      var es = isObj(entry) && typeof entry.state === 'string' ? entry.state : null;
      if (!es) return { h: h, actions: actions };
      h.plan = planOf(entry);
      var watched = opts.watched === true;
      var sig = entrySig(entry, snap.R, watched);
      var pending = pendingValid(h, now, c);
      var cardOpts = { watched: watched, watchedAt: opts.watchedAt, src: opts.src, nameOf: opts.nameOf, wish: opts.wish };
      var terminal = es === 'gone' || es === 'locked' || es === 'shielded' || es === 'exposed';
      var live = es === 'strike';       // C29a: CHỈ strike gửi tin mới có chuông; race/ready/wait không tạo tin (tin đang sống thì sửa tại chỗ)
      if (!terminal) h.final = false;          // quay lại trạng thái chưa chốt: lần chốt sau lại sửa tin

      function edit() {
        h.lastEditAt = now; h.lastSig = sig;
        actions.push({ type: 'EDIT', msgId: h.msgId, key: 'A:hunt:' + h.awKey + ':' + now + ':' + (++seq), sound: false, card: huntCard(h, snap, entry, now, cardOpts) });
      }
      function canEdit() { return liveMsg(h) && !pending && (h.lastEditAt === null || now - h.lastEditAt >= c.editMinMs); }

      if (terminal) {
        if (liveMsg(h) && !pending && !h.final) { edit(); h.final = true; }
      } else if (live) {
        var r = ringStep(h, es, snap.R, snap.Q, now, c, pending);
        if (r.ring && !pending) {
          h.ringed = r.rs.ringed; h.awaySince = r.rs.awaySince;
          var muted = isMuted(global, now);
          var gapOk = !isNum(h.lastSoundAt) || now - h.lastSoundAt >= c.minSoundGapMs;
          var sound = !muted && gapOk;
          if (liveMsg(h)) actions.push({ type: 'DELETE', msgId: h.msgId });
          var key = 'A:hunt:' + h.awKey + ':' + now + ':' + (++seq);
          actions.push({ type: 'SEND', key: key, layer: 'L3', sound: sound, card: huntCard(h, snap, entry, now, cardOpts) });
          h.msgId = null; h.pendingKey = key; h.pendingTs = now; h.pendingState = es; h.lastEditAt = now; h.lastSig = sig; h.final = false;
          if (sound) h.lastSoundAt = now;
        } else if (!r.ring) {
          h.ringed = r.rs.ringed; h.awaySince = r.rs.awaySince;
          if (canEdit() && sig !== h.lastSig) edit();
        }
      } else {
        // race / ready / wait: không có tin mới; tin còn sống thì sửa tại chỗ (không chuông)
        var r2 = ringStep(h, es, snap.R, snap.Q, now, c, false);
        h.ringed = r2.rs.ringed; h.awaySince = r2.rs.awaySince;
        if (canEdit() && sig !== h.lastSig) edit();
      }
      if (h.state !== es) { h.state = es; h.stateSince = now; }
      return { h: h, actions: actions };
    } catch (e) { return { h: isObj(h0) ? clone(h0) : null, actions: [], err: String(e && e.message ? e.message : e) }; }       // rc26 (C71, T6): `err` cho main.js ghi log
  }

  /** AW xuất hiện trong S.lists -> sửa tin thành bản cuối (không chuông) rồi bỏ mục; dọn mục cũ; trần huntMax. */
  function sweep(hunt0, lists, now, cfg, opts) {
    var c = mergeCfg(cfg), hunt = isObj(hunt0) ? clone(hunt0) : {}, actions = [];
    try {
      var keys = Object.keys(hunt), i, k, h;
      for (i = 0; i < keys.length; i++) {
        k = keys[i]; h = hunt[k];
        if (!isObj(h)) { delete hunt[k]; continue; }
        var inLists = isObj(lists) && isObj(lists[k]);
        if (inLists) {
          if (liveMsg(h) && !h.final && !pendingValid(h, now, c)) {
            var fin = { state: 'locked', staked: true, tier: null, lockNow: null, shield: null, zone: null, waitToZone: null, rivalName: null };       // rc23: staked = chốt vì AW đã vào danh sách cọc (Format: «📌 Đã cọc, chuyển sang theo dõi hạng»), không phải bộ máy tính ra đã giữ chắc
            var like = { ts: h.lastTs, Q: h.lastQ, R: h.lastR, T: isNum(h.lastQ) && isNum(h.lastR) ? h.lastQ - h.lastR : null, V: [], me: null };
            actions.push({ type: 'EDIT', msgId: h.msgId, key: 'A:hunt:' + k + ':' + now + ':1', sound: false, card: huntCard(h, like, fin, now, opts || {}) });
            delete hunt[k];
          } else if (!pendingValid(h, now, c)) delete hunt[k];
          continue;
        }
        var age = isNum(h.lastTs) ? now - h.lastTs : 0;
        if (!liveMsg(h) && !pendingValid(h, now, c) && age > c.huntKeepMs) delete hunt[k];
        else if (h.final && age > c.finalKeepMs) delete hunt[k];
      }
      keys = Object.keys(hunt);
      if (keys.length > c.huntMax) {
        keys.sort(function (a, b) {
          var la = liveMsg(hunt[a]) ? 1 : 0, lb = liveMsg(hunt[b]) ? 1 : 0;
          return (lb - la) || ((hunt[b].lastTs || 0) - (hunt[a].lastTs || 0)) || (a < b ? -1 : 1);
        });
        for (i = c.huntMax; i < keys.length; i++) delete hunt[keys[i]];
      }
    } catch (e) { return { hunt: hunt, actions: actions, err: String(e && e.message ? e.message : e) }; }       // giữ nguyên phần đã làm; rc26 (C71, T6): `err` cho main.js ghi log
    return { hunt: hunt, actions: actions };
  }

  var STATE_ORDER = { strike: 0, race: 1, ready: 2, wait: 3 };
  function huntItems(hunt, watch, now, cfg, nameOf) {
    var c = mergeCfg(cfg), out = [];
    if (!isObj(hunt)) return out;
    for (var k in hunt) {
      var h = hunt[k];
      if (!isObj(h) || !Object.prototype.hasOwnProperty.call(STATE_ORDER, h.state)) continue;
      var parts = awParts(k, h.rawAwId);
      var nm = typeof nameOf === 'function' ? safeName(nameOf, h.rawAwId) : null;
      var w = parts && isObj(watch) ? watch[parts.key] : null;
      out.push({ idx: isNum(h.idx) ? h.idx : null, ownerName: h.ownerName || '', awName: nm && nm.name ? nm.name : (h.rawAwId || ''), R: h.lastR, Q: h.lastQ,
        state: h.state, p: isObj(w) && w.p === 1 ? 1 : 0, lastBoardAgeSec: isNum(h.lastTs) ? Math.max(0, Math.floor((now - h.lastTs) / 1000)) : null,
        opt: isObj(h.plan) ? clone(h.plan) : null });
    }
    out.sort(function (a, b) { return (STATE_ORDER[a.state] - STATE_ORDER[b.state]) || (a.R - b.R) || ((a.idx || 0) - (b.idx || 0)); });
    return out;
  }
  /** Mục «Có thể săn» của bảng tổng hợp: chỉ AW ở trạng thái ready. null khi không có. */
  function boardHunt(hunt, watch, now, cfg, nameOf) {
    var items = huntItems(hunt, watch, now, cfg, nameOf).filter(function (it) { return it.state === 'ready'; });
    return items.length ? { items: items, total: items.length } : null;
  }

  // ---------------------------------------------------------------------------
  // Bảng gọn cho AWM2_huntSnaps
  // ---------------------------------------------------------------------------
  function compactSnap(snap, cfg) {
    var c = mergeCfg(cfg);
    if (!isObj(snap) || typeof snap.awKey !== 'string' || !Array.isArray(snap.rows)) return null;
    var rows = [];
    for (var i = 0; i < snap.rows.length && rows.length < c.snapRowsMax; i++) {
      var r = snap.rows[i];
      if (isObj(r) && isNum(r.playerId) && isNum(r.kp) && isNum(r.rank)) rows.push({ playerId: r.playerId, name: typeof r.name === 'string' ? r.name : '', kp: r.kp, rank: r.rank });
    }
    return { awKey: snap.awKey, ownerId: isNum(snap.ownerId) ? snap.ownerId : null, ownerName: typeof snap.ownerName === 'string' ? snap.ownerName : '',
      rawAwId: typeof snap.rawAwId === 'string' ? snap.rawAwId : null, level: isNum(snap.level) ? snap.level : null,
      Q: snap.Q, T: isNum(snap.T) ? snap.T : null, R: snap.R, S: isNum(snap.S) ? snap.S : null, V: Array.isArray(snap.V) ? snap.V.slice() : [],
      rows: rows, me: isObj(snap.me) ? { rank: snap.me.rank, kp: snap.me.kp } : null, ts: isNum(snap.ts) ? snap.ts : null };
  }
  /** Ghi bảng gọn vào map, trần huntSnapsMax (bỏ ts cũ nhất). Trả map mới. */
  function putSnap(map, snap, cfg) {
    var c = mergeCfg(cfg), out = isObj(map) ? clone(map) : {};
    var cs = compactSnap(snap, c);
    if (!cs) return out;
    out[cs.awKey] = cs;
    var ks = Object.keys(out);
    if (ks.length > c.huntSnapsMax) {
      ks.sort(function (a, b) { return (out[b].ts || 0) - (out[a].ts || 0) || (a < b ? -1 : 1); });
      for (var i = c.huntSnapsMax; i < ks.length; i++) delete out[ks[i]];
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Y6: ra-đa
  // ---------------------------------------------------------------------------
  function noteStrike(profile, s, cfg) {
    try {
      if (!Rv || !isObj(s)) return { profile: isObj(profile) ? profile : null, added: false };
      var before = Rv.addStrike(profile, null, cfg);        // chuẩn hóa hồ sơ cũ
      var after = Rv.addStrike(profile, s, cfg);
      var had = {}, i;
      for (i = 0; i < before.strikes.length; i++) had[before.strikes[i].awKey + '|' + before.strikes[i].ts] = true;
      var added = false;
      for (i = 0; i < after.strikes.length; i++) if (!had[after.strikes[i].awKey + '|' + after.strikes[i].ts]) added = true;
      return { profile: added ? after : before, added: added };
    } catch (e) { return { profile: isObj(profile) ? profile : null, added: false }; }
  }

  /** x nhỏ nhất để hạng sau khi nạp <= target (rankAfter không tăng theo x). null nếu không có. */
  function needForRank(input, target, left, ec) {
    var lo = left + 1, hi = left + 1, guard = 0;
    while (E.rankAfter(input, hi, ec) > target) { hi *= 2; if (++guard > 24) return null; }
    while (lo < hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (E.rankAfter(input, mid, ec) <= target) hi = mid; else lo = mid + 1;
    }
    return lo;
  }
  function salvageOf(snapNew, regime, engineCfg) {
    var out = { salvage: null, blocked: null };
    if (!E || !P || !isObj(snapNew) || !isObj(snapNew.me) || !(snapNew.me.kp > 0)) return out;
    var input = P.toEngineInput(snapNew);
    if (!input) return out;
    var ev = E.evaluate(input, regime === 'UNRESPONSIVE' ? 'UNRESPONSIVE' : 'RESPONSIVE', engineCfg || undefined);
    var rec = ev && ev.recommended;
    if (rec && isNum(rec.x) && rec.x > 0) out.salvage = { x: rec.x, rank: isNum(rec.rankAfter) ? rec.rankAfter : null, net: isNum(rec.net) ? rec.net : null };
    var left = snapNew.R, rb = E.rankAfter(input, left, engineCfg || undefined);
    if (rb > 1) {
      var target = rb - 1, need = needForRank(input, target, left, engineCfg || undefined);
      if (need !== null && need > left) out.blocked = { rank: target, need: need, left: left };
    }
    return out;
  }

  function radar(s, ctx) {
    try {
      if (!isObj(s) || !Array.isArray(s.members) || !s.members.length) return { actions: [], card: null };
      ctx = isObj(ctx) ? ctx : {};
      var now = ctx.now, myKp = isNum(ctx.myKp) ? ctx.myKp : 0;
      var parts = awParts(s.awKey, ctx.snapNew && ctx.snapNew.rawAwId);
      var aw = isObj(ctx.aw) ? clone(ctx.aw) : { awKey: s.awKey, idx: null, ownerName: '', awName: '', awShort: '', level: null, rawAwId: '', o: parts ? parts.o : null, b: parts ? parts.b : null };
      var leadOnly = s.members.every(function (m) { return m.lead === true; });
      var staked = myKp > 0;
      var strike = { K: s.K, members: s.members.map(function (m) { return { id: m.id, name: m.name, lead: m.lead === true, delta: m.delta, to: m.to, rankTo: m.rankTo }; }),
        Rbefore: s.Rbefore, Rafter: s.Rafter, frac: s.frac, Q: s.Q, windowMs: isNum(s.windowMs) ? s.windowMs : null, leadIn: s.leadIn === true,
        myRankBefore: isNum(s.myRankBefore) ? s.myRankBefore : null, myRankAfter: isNum(s.myRankAfter) ? s.myRankAfter : null, myKp: myKp };
      var salvage = null, blocked = null;
      var dropped = strike.myRankBefore !== null && strike.myRankAfter !== null && strike.myRankAfter > strike.myRankBefore;
      if (!leadOnly && staked && dropped) {
        var sv = salvageOf(ctx.snapNew, ctx.regime, ctx.engineCfg);
        salvage = sv.salvage; blocked = sv.blocked;
      }
      var card = { v: 1, type: 'RIVAL_STRIKE', layer: 'L4', now: now, aw: aw, buttons: [], staked: staked, strike: strike, leadOnly: leadOnly,
        entry: leadOnly && isObj(ctx.entry) ? clone(ctx.entry) : null, salvage: salvage, blocked: blocked,
        dataAgeSec: isNum(ctx.dataAgeSec) ? ctx.dataAgeSec : (isObj(ctx.snapNew) && isNum(ctx.snapNew.ts) && isNum(now) ? Math.max(0, Math.floor((now - ctx.snapNew.ts) / 1000)) : null),
        src: typeof ctx.src === 'string' ? ctx.src : null };
      var seq = isNum(ctx.seq) ? ctx.seq : 1;
      var sound = !isMuted(ctx.global, now);
      return { actions: [{ type: 'SEND', key: 'A:rad:' + s.awKey + ':' + now + ':' + seq, layer: 'L4', sound: sound, card: card }], card: card };
    } catch (e) { return { actions: [], card: null }; }
  }

  // ---------------------------------------------------------------------------
  // Y7: tình trạng trinh sát
  // ---------------------------------------------------------------------------
  function scoutArm(mon, now) {
    var m = isObj(mon) ? clone(mon) : {};
    if (!isNum(m.lastChangeLocal) || !isObj(m.incident)) m.lastChangeLocal = now;
    if (m.incident === undefined) m.incident = null;
    return m;
  }
  function seenInfo(node) {
    var n = 0, oldest = null;
    try {
      var seen = isObj(node) && typeof node.seen === 'string' ? JSON.parse(node.seen) : (isObj(node) && isObj(node.seen) ? node.seen : null);
      if (isObj(seen)) {
        var min = null;
        for (var k in seen) if (isNum(seen[k])) { n++; if (min === null || seen[k] < min) min = seen[k]; }
        if (min !== null && isNum(node.ts)) oldest = Math.max(0, Math.round((node.ts - min) / 1000));
      }
    } catch (e) { /* bỏ */ }
    return { n: n, oldest: oldest };
  }
  function scoutCard(kind, mon, node, now, info) {
    var si = seenInfo(node);
    return { v: 1, type: 'SCOUT', layer: 'L0', now: now, aw: null, buttons: [], state: kind,
      lastSeenTs: isNum(mon.lastChangeLocal) ? mon.lastChangeLocal : null,
      scoutState: isObj(node) && typeof node.state === 'string' ? node.state : null,
      errKind: isObj(node) && typeof node.errKind === 'string' ? node.errKind : null,
      ver: isObj(node) && typeof node.ver === 'string' ? node.ver : null,
      seenN: si.n, oldestSeenAgeSec: si.oldest,
      relayMode: info && (info.relayMode === 'stream' || info.relayMode === 'poll') ? info.relayMode : null,
      wantN: info && isNum(info.wantN) ? info.wantN : null };
  }

  function scoutStep(mon0, node, now, cfg, global, info) {
    try {
      var c = mergeCfg(cfg), mon = isObj(mon0) ? clone(mon0) : {};
      var actions = [];
      if (mon.incident === undefined) mon.incident = null;
      if (isObj(node) && isNum(node.ts) && node.ts !== mon.nodeTs) {
        mon.nodeTs = node.ts; mon.lastChangeLocal = now;
        mon.state = typeof node.state === 'string' ? node.state : mon.state;
      } else if (isObj(node) && typeof node.state === 'string') mon.state = node.state;
      if (!isNum(mon.lastChangeLocal)) return { mon: mon, actions: actions };      // chưa từng thấy tín hiệu: không báo
      var kind = null;
      if (mon.state === 'need_login') kind = 'NEED_LOGIN';
      else if (now - mon.lastChangeLocal > c.scoutLostMs) kind = 'LOST';
      var inc = mon.incident;
      if (inc && kind !== inc.kind && !inc.resolved) { inc.resolved = true; inc.resolvedAt = now; }       // sự cố cũ hết (hoặc đổi loại)
      if (inc && inc.resolved) {
        if (liveMsg(inc)) {
          actions.push({ type: 'EDIT', msgId: inc.msgId, key: 'G:sct:' + now, sound: false, card: scoutCard('RESUMED', Object.assign({}, mon, { lastChangeLocal: now }), node, now, info) });
          mon.incident = inc = null;
        } else if (!pendingValid(inc, now, c)) {
          if (inc.pendingKey) { mon.incident = inc = null; }              // lần gửi thất bại hoặc quá hạn: bỏ, không còn gì để sửa
          else mon.incident = inc = null;
        }
      }
      if (!inc && kind) {
        var key = 'G:sct:' + now;
        mon.incident = { kind: kind, since: now, msgId: null, pendingKey: key, pendingTs: now, resolved: false };
        actions.push({ type: 'SEND', key: key, layer: 'L0', sound: !isMuted(global, now), card: scoutCard(kind, mon, node, now, info) });
      } else if (inc && !inc.resolved && !liveMsg(inc) && !pendingValid(inc, now, c) && now - (isNum(inc.pendingTs) ? inc.pendingTs : 0) >= c.scoutRetryMs) {
        var key2 = 'G:sct:' + now;       // lần gửi thất bại: thử lại (vẫn là MỘT tin cho sự cố này)
        inc.pendingKey = key2; inc.pendingTs = now;
        actions.push({ type: 'SEND', key: key2, layer: 'L0', sound: !isMuted(global, now), card: scoutCard(inc.kind, mon, node, now, info) });
      }
      return { mon: mon, actions: actions };
    } catch (e) { return { mon: isObj(mon0) ? clone(mon0) : {}, actions: [] }; }
  }

  // ---------------------------------------------------------------------------
  // Y7: nút và lệnh
  // ---------------------------------------------------------------------------
  function toggleWatch(watch0, awKey, now, cfg, mode) {
    var c = mergeCfg(cfg), watch = isObj(watch0) ? clone(watch0) : {};
    var parts = awParts(awKey);
    if (!parts) return { watch: watch, watched: false, key: null, ok: false };
    var cur = isObj(watch[parts.key]) && watch[parts.key].p === 1;
    var want = mode === 'watch' ? true : (mode === 'unwatch' ? false : !cur);
    if (want) {
      watch[parts.key] = { p: 1, at: now, src: 'user' };
      var ks = Object.keys(watch);
      if (ks.length > c.watchMax) {
        ks.sort(function (a, b) { return ((watch[b] && watch[b].at) || 0) - ((watch[a] && watch[a].at) || 0) || (a < b ? -1 : 1); });
        for (var i = c.watchMax; i < ks.length; i++) delete watch[ks[i]];
      }
    } else delete watch[parts.key];
    return { watch: watch, watched: want, key: parts.key, ok: true };
  }

  function parseCmd(text) {
    if (typeof text !== 'string') return null;
    var t = text.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (t.charAt(0) !== '/') return null;
    var p = t.split(' ');
    return { cmd: p[0].replace(/@\S+$/, '').toLowerCase(), args: p.slice(1) };
  }
  function awKeyByIdx(awIndex, idx) {
    var m = isObj(awIndex) && isObj(awIndex.map) ? awIndex.map : {};
    for (var k in m) if (m[k] === idx) return k;
    return null;
  }
  function profileCard(profile, now, c) {
    var st = Rv ? Rv.stats(profile) : { n: 0 };
    var prof = Rv ? Rv.addStrike(profile, null) : { strikes: [] };
    var list = prof.strikes, recent = [], names = {}, i, j;
    for (i = list.length - 1; i >= 0 && recent.length < c.recentMax; i--) {
      recent.push({ awKey: list[i].awKey, ts: list[i].ts, frac: list[i].frac, K: list[i].K,
        members: list[i].members.map(function (m) { return { id: m.id, name: m.name, lead: m.lead === true, delta: m.delta }; }) });
    }
    for (i = 0; i < list.length; i++) for (j = 0; j < list[i].members.length; j++) { var m = list[i].members[j]; if (m.name) names[m.id] = m.name; }
    var rivals = Rv ? Rv.DEFAULT_RIVALS : [];
    for (i = 0; i < rivals.length; i++) if (rivals[i].name && !names[rivals[i].id]) names[rivals[i].id] = rivals[i].name;
    var z = Rv ? Rv.zone(profile, { awKey: 'z', Q: 1000, R: 1000, rows: [] }) : null;
    var leadName = rivalNameOf({}, profile);
    return { v: 1, type: 'RIVAL_PROFILE', layer: 'L1', now: now, aw: null, buttons: [], stats: st, recent: recent,
      zone: { fracZone: z ? z.fracZone : null }, names: names, leadName: leadName, rivalName: leadName };
  }
  function listCard(items, cap, now) {
    return { v: 1, type: 'HUNT_LIST', layer: 'L1', now: now, aw: null, buttons: [], items: items, total: items.length, cap: cap };
  }

  function handleCommand(text, ctx) {
    var out = { handled: false, actions: [], reply: null, watch: null };
    try {
      var pc = parseCmd(text);
      if (!pc || ['/watch', '/unwatch', '/hunt', '/rival', '/scout'].indexOf(pc.cmd) < 0) return out;
      ctx = isObj(ctx) ? ctx : {};
      var c = mergeCfg(ctx.cfg), now = ctx.now;
      out.handled = true; out.watch = isObj(ctx.watch) ? ctx.watch : {};
      var send = function (card) { return [{ type: 'SEND', key: 'G:cmd:' + now, layer: 'L1', sound: false, card: card }]; };
      if (pc.cmd === '/watch' || pc.cmd === '/unwatch') {
        var raw = (pc.args[0] || '').replace(/^#/, '');
        var ix = /^\d+$/.test(raw) ? parseInt(raw, 10) : null;
        if (ix === null) { out.reply = 'Cách dùng: ' + pc.cmd + ' <số thẻ> (số #idx trong /status hoặc /hunt)'; return out; }
        var key = awKeyByIdx(ctx.awIndex, ix);
        if (key === null) { out.reply = 'Không có AW số ' + ix + '. Dùng số #idx trong /status hoặc /hunt.'; return out; }
        var r = toggleWatch(out.watch, key, now, c, pc.cmd === '/watch' ? 'watch' : 'unwatch');
        if (!r.ok) { out.reply = 'AW số ' + ix + ' không hợp lệ để theo dõi.'; return out; }
        out.watch = r.watch;
        out.reply = r.watched ? '#' + ix + ': đã theo dõi sát.' : '#' + ix + ': đã bỏ theo dõi sát.';
      } else if (pc.cmd === '/hunt') {
        out.actions = send(listCard(huntItems(ctx.hunt, out.watch, now, c, ctx.nameOf), c.wantMax, now));
      } else if (pc.cmd === '/rival') {
        out.actions = send(profileCard(ctx.rival, now, c));
      } else {
        var mon = isObj(ctx.scoutMon) ? ctx.scoutMon : {};
        var card = scoutCard('STATUS', mon, ctx.scoutNode, now, { wantN: ctx.wantN, relayMode: ctx.relayMode });
        if (isObj(ctx.scoutNode) && isNum(ctx.scoutNode.ts)) card.lastSeenTs = isNum(mon.lastChangeLocal) ? mon.lastChangeLocal : null;
        out.actions = send(card);
      }
    } catch (e) { out.handled = false; out.actions = []; out.reply = null; }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Kết quả gửi tin
  // ---------------------------------------------------------------------------
  function applyResult(st0, key, msgId) {
    var st = { hunt: isObj(st0) && isObj(st0.hunt) ? st0.hunt : {}, scoutMon: isObj(st0) && isObj(st0.scoutMon) ? st0.scoutMon : null };
    try {
      if (typeof key !== 'string') return st;
      var id = msgId === undefined ? null : msgId;
      if (key.indexOf('A:hunt:') === 0) {
        var m = /^A:hunt:(.+):\d+:\d+$/.exec(key);
        var h = m ? st.hunt[m[1]] : null;
        if (!isObj(h) || h.pendingKey !== key) return st;
        var hunt = clone(st.hunt), h2 = hunt[m[1]];
        h2.pendingKey = null; h2.pendingTs = null;
        if (id !== null) h2.msgId = id;
        else if (isObj(h2.ringed) && h2.pendingState && h2.ringed[h2.pendingState]) delete h2.ringed[h2.pendingState];   // gửi thất bại: chưa tính là đã kêu
        h2.pendingState = null;
        st.hunt = hunt;
      } else if (key.indexOf('G:sct:') === 0 && isObj(st.scoutMon) && isObj(st.scoutMon.incident) && st.scoutMon.incident.pendingKey === key) {
        var mon = clone(st.scoutMon);
        mon.incident.pendingKey = null;                      // thất bại (id null): giữ pendingTs làm mốc thử lại
        if (id !== null) { mon.incident.msgId = id; mon.incident.pendingTs = null; }
        st.scoutMon = mon;
      }
    } catch (e) { /* giữ nguyên */ }
    return st;
  }

  return {
    VERSION: VERSION, DEFAULTS: DEFAULTS, COMMANDS: COMMANDS,
    awParts: awParts, levelOfKey: levelOfKey, makeEntry: makeEntry, coalitionOf: coalitionOf, planOf: planOf,
    wantItems: wantItems, wantPlan: wantPlan, wantCfg: wantCfg, noteKnown: noteKnown, ringStep: ringStep,
    huntStep: huntStep, sweep: sweep, huntItems: huntItems, boardHunt: boardHunt,
    compactSnap: compactSnap, putSnap: putSnap,
    noteStrike: noteStrike, radar: radar, salvageOf: salvageOf, needForRank: needForRank,
    scoutArm: scoutArm, scoutStep: scoutStep,
    toggleWatch: toggleWatch, handleCommand: handleCommand, applyResult: applyResult
  };
});

/* ===== wish.js ===== */
/*!
 * AWWish — mô-đun THUẦN của wishlist theo NGƯỜI CHƠI (Monitor rc12, đặc tả docs\SPEC_WISHLIST.md bản 1.0, gói C37).
 * Hàm thuần: không sửa đầu vào (trả bản MỚI), không mạng, không lưu trữ, không đồng hồ (`now` do bên gọi đưa), không viết chữ hiển thị
 * (chữ ở src\format.js, thẻ WISH). Đầu vào hỏng -> trả giá trị rỗng, KHÔNG ném lỗi. UMD: module.exports trên Node, AWWish trên trình duyệt.
 *
 * Kho AWM2_wish = { v:1, seq, pl:{ "<o>": người }, block:{ "<o>": {n, at} }, hist:[{o, n, at, why}] }
 *   người = { o, w (số thứ tự W cố định), n (tên), g (tên hội), gr (hạng hội), gt (giờ của số liệu hội), addedAt, src,
 *            st: 'moi' | 'canh' | 'day' | 'tim', stSince,
 *            fav: { b, id, lvl, Q, T, own, ts } | null,   last: { b, lvl } | null (AW yêu thích gần nhất khi đang 'tim'),
 *            fp (dấu vân hoạt động của phiếu gần nhất), actAt (lần cuối dấu vân đổi), sweepAt (lần quét gần nhất, giờ Monitor), sAt (giờ máy trinh sát),
 *            sweeps: [giờ Monitor của ≤ 4 lần quét gần nhất], ask (mốc "quét ngay" đang chờ) | null,
 *            spd: [[ts, T] ≤ 12 mẫu cách nhau ≥ 5 phút], kp (KP còn thiếu tới lúc khóa chắc có lời) | null, open (đang vào được), near (sắp mở),
 *            pre: { Q, at } | null (đã gửi tin "sắp mở" cho cấp có Q này) }
 * Vòng đời (mục 5.2 đặc tả): moi -> (phiếu) -> canh | day | tim; bảng của AW đang canh mất cờ yêu thích hoặc hết pha nhận KP -> ask (quét ngay);
 *   Q đổi và T < Q -> canh; T >= Q -> day. Người đã duyệt KHÔNG tự bị loại vì hết tiềm năng; chỉ ra khi remove() hoặc sweepInactive().
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.AWWish = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var DAY = 86400000;
  var DEFAULTS = Object.freeze({
    budgetPerHour: 1200,      // ngân sách yêu cầu mỗi giờ cho các AW "còn xa" của wishlist
    eMin: 20, eMax: 3600,     // khoảng của nhịp riêng (giây)
    dayE: 600,                // AW yêu thích đã đầy: hỏi bảng mỗi 10 phút
    timSweepSec: 900,         // đang tìm AW yêu thích: quét người mỗi 15 phút
    liveSweepSec: 21600,      // đang canh / đã đầy: quét người mỗi 6 giờ (đo hoạt động)
    askHoldMs: 5 * 60000,     // không xin "quét ngay" dày hơn mức này cho cùng một người
    inactiveMs: 7 * DAY,      // không hoạt động quá ngần này thì ra khỏi wishlist
    minSweeps24h: 2,          // ...và phải có ít nhất ngần này lần quét trong 24 giờ gần nhất (trinh sát nghỉ không bị tính là người đó nghỉ)
    preKpMin: 15, preFrac: 0.02, preEtaMs: 30 * 60000,   // "sắp mở": còn <= max(15, 2% Q) KP tới lúc mở, hoặc ước tính <= 30 phút
    spdMax: 12, spdGapMs: 5 * 60000, spdMinSpanMs: 10 * 60000, spdMinN: 3,
    histMax: 100, maxPlayers: 1000, candShow: 8, nameMax: 5, candMax: 400
  });      // rc17: bỏ jumpWinMs (cửa sổ trượt) và jumpHoldMs (một tin mỗi 10 phút): nhắc lại gắn vào near, cộng dồn từ mốc, không giới hạn thời gian

  // rc14: trần của một mức nhắc và các mức định sẵn cho nút bấm (đặc tả mục 13)
  var OPT_MAX = 100000;
  var OPT_PRESETS = Object.freeze({ near: Object.freeze([30, 50, 100, 200]), jump: Object.freeze([20, 50, 100]) });
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function cfgOf(cfg) {
    var o = {}, k;
    for (k in DEFAULTS) o[k] = DEFAULTS[k];
    if (isObj(cfg)) for (k in DEFAULTS) if (isNum(cfg[k])) o[k] = cfg[k];
    return o;
  }
  function validId(o) { return isNum(o) && o > 0 && Math.floor(o) === o && o <= 9007199254740991; }
  function str(x, max) { return typeof x === 'string' ? x.slice(0, max || 80) : ''; }
  function foldName(s) {
    var t = typeof s === 'string' ? s : '';
    try { t = t.normalize('NFC'); } catch (e) { /* giữ nguyên */ }
    return t.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  // ---------------------------------------------------------------------------
  // Kho
  // ---------------------------------------------------------------------------
  function normPlayer(p) {
    if (!isObj(p) || !validId(p.o)) return null;
    var st = p.st === 'canh' || p.st === 'day' || p.st === 'tim' ? p.st : 'moi';
    var fav = isObj(p.fav) && typeof p.fav.b === 'string' && isNum(p.fav.Q) ? { b: p.fav.b, id: typeof p.fav.id === 'string' ? p.fav.id : null, lvl: isNum(p.fav.lvl) ? p.fav.lvl : null,
      Q: p.fav.Q, T: isNum(p.fav.T) ? p.fav.T : 0, own: isNum(p.fav.own) ? p.fav.own : null, ts: isNum(p.fav.ts) ? p.fav.ts : null } : null;
    if (!fav && (st === 'canh' || st === 'day')) st = 'tim';
    var spd = [];
    if (Array.isArray(p.spd)) for (var i = 0; i < p.spd.length; i++) if (Array.isArray(p.spd[i]) && isNum(p.spd[i][0]) && isNum(p.spd[i][1])) spd.push([p.spd[i][0], p.spd[i][1]]);
    var out = { o: p.o, w: isNum(p.w) ? p.w : 0, n: str(p.n), g: str(p.g), gr: isNum(p.gr) ? p.gr : null, gt: isNum(p.gt) ? p.gt : null,
      addedAt: isNum(p.addedAt) ? p.addedAt : null, src: str(p.src, 20), st: st, stSince: isNum(p.stSince) ? p.stSince : null,
      fav: fav, last: isObj(p.last) && typeof p.last.b === 'string' ? { b: p.last.b, lvl: isNum(p.last.lvl) ? p.last.lvl : null } : null,
      fp: typeof p.fp === 'string' ? p.fp : null, actAt: isNum(p.actAt) ? p.actAt : null, sweepAt: isNum(p.sweepAt) ? p.sweepAt : null, sAt: isNum(p.sAt) ? p.sAt : null,
      sweeps: Array.isArray(p.sweeps) ? p.sweeps.filter(isNum).slice(-4) : [], ask: isNum(p.ask) ? p.ask : null,
      spd: spd.slice(-DEFAULTS.spdMax), kp: isNum(p.kp) ? p.kp : null, open: p.open === true, near: p.near === true,
      pre: isObj(p.pre) && isNum(p.pre.Q) ? { Q: p.pre.Q, at: isNum(p.pre.at) ? p.pre.at : null } : null,
      // rc14: mức nhắc RIÊNG của người này (null = theo mức chung; 0 = tắt), và dấu vết để không nhắc trùng
      on: optVal(p.on), oj: optVal(p.oj),
      // rc19: ob = AW yêu thích (b) đang áp lúc đặt mức riêng; fav hiện tại có b khác ob thì mức riêng tự bỏ (onSheet). null = chưa gắn (gán ở lần đầu thấy fav).
      ob: typeof p.ob === 'string' && p.ob ? p.ob : null,
      nr: isObj(p.nr) && typeof p.nr.b === 'string' && isNum(p.nr.Q) ? { b: p.nr.b, Q: p.nr.Q } : null,
      jb: isObj(p.jb) && typeof p.jb.b === 'string' && isNum(p.jb.Q) && isNum(p.jb.T) && isNum(p.jb.ts) ? { b: p.jb.b, Q: p.jb.Q, T: p.jb.T, own: isNum(p.jb.own) ? p.jb.own : null, ts: p.jb.ts } : null,
      jAt: isNum(p.jAt) ? p.jAt : null,       // rc14 (jb, jAt) chỉ còn để nạp kho cũ: rc17 không dùng, noteNotify xóa ở lần gọi đầu
      // rc17: mk = mốc của «nhắc lại» (cấp b + Q, KP T và KP của chủ lúc đặt mốc, giờ ts); mu = đã bấm 🔕: tắt near và nhắc lại cho cấp (b, Q) này, cấp khác tự bật lại
      mk: isObj(p.mk) && typeof p.mk.b === 'string' && isNum(p.mk.Q) && isNum(p.mk.T) && isNum(p.mk.ts) ? { b: p.mk.b, Q: p.mk.Q, T: p.mk.T, own: isNum(p.mk.own) ? p.mk.own : null, ts: p.mk.ts } : null,
      mu: isObj(p.mu) && typeof p.mu.b === 'string' && isNum(p.mu.Q) ? { b: p.mu.b, Q: p.mu.Q } : null };
    // rc26 (C68): fl = cấp (b, Q) của AW fav vừa được biết là ĐẦY. R, rts = còn thiếu và giờ của lần biết gần nhất TRƯỚC khi đầy; at = lúc biết đầy;
    // done = đã báo tin «AW fav đã đầy» (hoặc đã quá hạn báo). Mỗi cấp chỉ ghi một lần (markFull), nên bảng «không còn nhận KP» về nhiều lần không báo lại.
    // Khóa này CHỈ có mặt khi có dữ liệu (hồ sơ chưa từng thấy AW fav đầy giữ đúng dạng của rc25).
    if (isObj(p.fl) && typeof p.fl.b === 'string' && isNum(p.fl.Q)) {
      out.fl = { b: p.fl.b, Q: p.fl.Q, lvl: isNum(p.fl.lvl) ? p.fl.lvl : null, R: isNum(p.fl.R) ? p.fl.R : null,
        rts: isNum(p.fl.rts) ? p.fl.rts : null, at: isNum(p.fl.at) ? p.fl.at : null, done: p.fl.done === true };
    }
    return out;
  }
  // rc26 (C68): AW fav đang canh (st 'canh', tức lần biết gần nhất còn thiếu KP) vừa được biết là ĐẦY: ghi p.fl, một lần cho mỗi cấp (b, Q). Trả true khi vừa ghi.
  var FULL_KEEP_MS = 6 * 3600000;       // biết đầy rồi mà quá hạn này mới có phiếu kế tiếp: không báo nữa (tin đã cũ)
  function markFull(p, now) {
    var f = p.fav;
    if (p.st !== 'canh' || !f || !isNum(f.Q) || !isNum(f.T) || !(f.T < f.Q)) return false;
    if (p.fl && p.fl.b === f.b && p.fl.Q === f.Q) return false;
    p.fl = { b: f.b, Q: f.Q, lvl: isNum(f.lvl) ? f.lvl : null, R: f.Q - f.T, rts: isNum(f.ts) ? f.ts : null, at: now, done: false };
    return true;
  }
  /** Giá trị một mức nhắc: số nguyên 0..OPT_MAX (0 = tắt), hoặc null (chưa đặt). */
  function optVal(x) { return isNum(x) && x >= 0 ? Math.min(OPT_MAX, Math.floor(x)) : null; }
  /** Chuẩn hóa kho (đầu vào bất kỳ) thành bản MỚI hợp lệ. */
  function norm(w) {
    var out = { v: 1, seq: 0, pl: {}, block: {}, hist: [], opt: { near: 0, jump: 0 } }, k;
    if (!isObj(w)) return out;
    if (isObj(w.opt)) { out.opt.near = optVal(w.opt.near) || 0; out.opt.jump = optVal(w.opt.jump) || 0; if (w.opt.notice === false) out.opt.notice = false; }       // rc14: mức nhắc CHUNG (0 = tắt). rc20: notice === false = đã tắt tin «đổi AW fav» (chỉ lưu khi tắt; thiếu = bật)
    if (isObj(w.pl)) for (k in w.pl) { var p = normPlayer(w.pl[k]); if (p) { out.pl[String(p.o)] = p; if (p.w > out.seq) out.seq = p.w; } }
    if (isNum(w.seq) && w.seq > out.seq) out.seq = Math.floor(w.seq);
    if (isObj(w.block)) for (k in w.block) { var b = w.block[k], o = Number(k); if (validId(o)) out.block[String(o)] = { n: isObj(b) ? str(b.n) : '', at: isObj(b) && isNum(b.at) ? b.at : null }; }
    if (Array.isArray(w.hist)) for (var i = 0; i < w.hist.length; i++) { var h = w.hist[i]; if (isObj(h) && validId(h.o)) out.hist.push({ o: h.o, n: str(h.n), at: isNum(h.at) ? h.at : null, why: str(h.why, 30) }); }
    out.hist = out.hist.slice(-DEFAULTS.histMax);
    return out;
  }
  function count(w) { return isObj(w) && isObj(w.pl) ? Object.keys(w.pl).length : 0; }
  function get(w, o) { return isObj(w) && isObj(w.pl) && isObj(w.pl[String(o)]) ? w.pl[String(o)] : null; }
  /** Danh sách người hợp lệ của một kho CHƯA chắc đã chuẩn hóa (phần tử hỏng bị bỏ, không ném lỗi). */
  function plList(w) {
    var out = [];
    if (isObj(w) && isObj(w.pl)) for (var k in w.pl) { var p = w.pl[k]; if (isObj(p) && validId(p.o)) out.push(p); }
    return out;
  }
  function setSt(p, st, now) { if (p.st !== st) { p.st = st; p.stSince = now; } }
  function resetAw(p) { p.spd = []; p.kp = null; p.open = false; p.near = false; }

  /** Thêm người. info = { o, n, g, gr, gt, src }. Trả { w, entry, existed, unblocked, full }. Đang bị chặn thì gỡ chặn (User chủ động thêm). */
  function add(w0, info, now, cfg) {
    var c = cfgOf(cfg), w = norm(w0);
    if (!isObj(info) || !validId(info.o)) return { w: w, entry: null, existed: false, unblocked: false, full: false };
    var k = String(info.o), unblocked = false;
    if (w.block[k]) { delete w.block[k]; unblocked = true; }
    if (w.pl[k]) {
      if (info.n && !w.pl[k].n) w.pl[k].n = str(info.n);
      return { w: w, entry: w.pl[k], existed: true, unblocked: unblocked, full: false };
    }
    if (count(w) >= c.maxPlayers) return { w: w, entry: null, existed: false, unblocked: unblocked, full: true };
    w.seq += 1;
    w.pl[k] = normPlayer({ o: info.o, w: w.seq, n: info.n, g: info.g, gr: info.gr, gt: info.gt, addedAt: now, src: info.src || 'user', st: 'moi', stSince: now, actAt: now, ask: now });
    return { w: w, entry: w.pl[k], existed: false, unblocked: unblocked, full: false };
  }
  /** Loại người. why: 'user' (vào danh sách chặn) | 'khong_hoat_dong' (không chặn). Trả { w, removed }. */
  function remove(w0, o, now, why) {
    var w = norm(w0), k = String(o), p = w.pl[k];
    if (!p) return { w: w, removed: null };
    delete w.pl[k];
    w.hist.push({ o: p.o, n: p.n, at: now, why: why === 'khong_hoat_dong' ? why : 'user' });
    w.hist = w.hist.slice(-DEFAULTS.histMax);
    if (why !== 'khong_hoat_dong') w.block[k] = { n: p.n, at: now };
    return { w: w, removed: p };
  }

  // ---------------------------------------------------------------------------
  // Danh bạ (nút `dir`) và đề xuất (nút `cand`)
  // ---------------------------------------------------------------------------
  /** Chuỗi `s` của nút dir -> { t, g:[[id,tên,hạng]], p:[[o,tên,chỉ số hội]] } hoặc null. Dòng hỏng bị bỏ. */
  function parseDir(s) {
    try {
      var d = typeof s === 'string' ? JSON.parse(s) : s;
      if (!isObj(d) || d.v !== 1 || !Array.isArray(d.g) || !Array.isArray(d.p)) return null;
      var g = [], p = [], i;
      for (i = 0; i < d.g.length && i < 500; i++) { var a = d.g[i]; g.push(Array.isArray(a) ? [isNum(a[0]) ? a[0] : null, str(a[1]), isNum(a[2]) ? a[2] : null] : [null, '', null]); }
      for (i = 0; i < d.p.length && i < 20000; i++) { var b = d.p[i]; if (Array.isArray(b) && validId(b[0]) && typeof b[1] === 'string') p.push([b[0], str(b[1]), isNum(b[2]) ? b[2] : -1]); }
      return { t: isNum(d.t) ? d.t : null, g: g, p: p };
    } catch (e) { return null; }
  }
  function dirRow(dir, row) {
    var gi = row[2], gg = isObj(dir) && Array.isArray(dir.g) && gi >= 0 && Array.isArray(dir.g[gi]) ? dir.g[gi] : null;
    return { o: row[0], n: row[1], g: gg ? gg[1] : '', gr: gg ? gg[2] : null, gt: isObj(dir) && isNum(dir.t) ? dir.t : null };
  }
  function dirById(dir, o) {
    if (!isObj(dir) || !Array.isArray(dir.p)) return null;
    for (var i = 0; i < dir.p.length; i++) if (Array.isArray(dir.p[i]) && dir.p[i][0] === o) return dirRow(dir, dir.p[i]);
    return null;
  }
  /** Chuỗi `s` của nút cand -> { t, src, items:[{o,n,g,gr,b,lvl,Q,T,own,k,kp,eta,sc}] } hoặc null. */
  function parseCand(s) {
    try {
      var d = typeof s === 'string' ? JSON.parse(s) : s;
      if (!isObj(d) || d.v !== 1 || !Array.isArray(d.items)) return null;
      var items = [];
      // rc13: đọc tới candMax (400) mục và giữ các trường của công thức bản 2 do AW Survey 0.2.0 / tools\wish_push.js ghi:
      // tier ('A' | 'B' | 'C'; nguồn cũ không có thì null), ns (số rương), gain và x (lời và KP phải nạp ở giữa cửa sổ), lv (số cấp đã thấy xong).
      for (var i = 0; i < d.items.length && items.length < DEFAULTS.candMax; i++) {
        var it = d.items[i];
        if (!isObj(it) || !validId(it.o)) continue;
        items.push({ o: it.o, n: str(it.n), g: str(it.g), gr: isNum(it.gr) ? it.gr : null, b: typeof it.b === 'string' ? it.b.slice(0, 44) : '', lvl: isNum(it.lvl) ? it.lvl : null,
          Q: isNum(it.Q) ? it.Q : null, T: isNum(it.T) ? it.T : null, own: isNum(it.own) ? it.own : null, k: isNum(it.k) ? it.k : null,
          kp: isNum(it.kp) ? it.kp : null, eta: isNum(it.eta) ? it.eta : null, sc: isNum(it.sc) ? it.sc : null,
          tier: it.tier === 'A' || it.tier === 'B' || it.tier === 'C' ? it.tier : null, ns: isNum(it.ns) ? it.ns : null,
          gain: isNum(it.gain) ? it.gain : null, x: isNum(it.x) ? it.x : null, lv: isNum(it.lv) ? it.lv : null });
      }
      return { t: isNum(d.t) ? d.t : null, src: str(d.src, 20), items: items };
    } catch (e) { return null; }
  }
  /** Đề xuất còn hiệu lực: bỏ người đã ở wishlist và người đang bị chặn. seen = { "<o>": true } những người đã từng được báo -> xếp tên MỚI trước. */
  function candRows(w, cand, seen) {
    var out = [], old = [];
    if (!isObj(cand) || !Array.isArray(cand.items)) return out;
    for (var i = 0; i < cand.items.length; i++) {
      var it = cand.items[i];
      if (!isObj(it) || !validId(it.o)) continue;
      var k = String(it.o);
      if (get(w, it.o) || (isObj(w) && isObj(w.block) && w.block[k])) continue;
      var row = clone(it); row.isNew = !(isObj(seen) && seen[k]);
      (row.isNew ? out : old).push(row);
    }
    return out.concat(old);
  }
  /** Làm mới tên hội / hạng hội của người trong wishlist theo danh bạ mới hơn. Trả { w, changed }. */
  function refreshDir(w0, dir) {
    var w = norm(w0), changed = false;
    if (!isObj(dir) || !Array.isArray(dir.p) || !isNum(dir.t)) return { w: w, changed: false };
    var idx = {}, i;
    for (i = 0; i < dir.p.length; i++) idx[dir.p[i][0]] = dir.p[i];
    for (var k in w.pl) {
      var p = w.pl[k], row = idx[p.o];
      if (!row || (isNum(p.gt) && p.gt >= dir.t)) continue;
      var r = dirRow(dir, row);
      if (p.g !== r.g || p.gr !== r.gr || p.gt !== r.gt) { p.g = r.g; p.gr = r.gr; p.gt = r.gt; changed = true; }
      if (!p.n && r.n) { p.n = r.n; changed = true; }
    }
    return { w: w, changed: changed };
  }

  /**
   * Tra người theo chuỗi User gõ. Trả { kind, matches:[{o,n,g,gr,gt,inWish,w}] }:
   *   kind 'one' (đúng một người), 'many' (nhiều, tối đa nameMax dòng), 'none'.
   * Thứ tự: "W12"/"w12" = số thứ tự trong wishlist; toàn chữ số từ 4 ký tự = mã người; còn lại = tên (khớp đúng trước, rồi tên bắt đầu bằng, rồi tên chứa).
   * extra = [{o, n}] tên chủ nhà Monitor đã biết từ bảng điểm (ngoài danh bạ).
   */
  function resolve(w, dir, query, extra, cfg) {
    var c = cfgOf(cfg), q = typeof query === 'string' ? query.trim() : '', out = { kind: 'none', matches: [] };
    if (!q) return out;
    function rowOf(o, n, g, gr, gt) { var p = get(w, o); return { o: o, n: p && p.n ? p.n : n, g: p && p.g ? p.g : (g || ''), gr: p && isNum(p.gr) ? p.gr : (isNum(gr) ? gr : null), gt: p && isNum(p.gt) ? p.gt : (isNum(gt) ? gt : null), inWish: !!p, w: p ? p.w : null }; }
    var m = /^w(\d{1,4})$/i.exec(q), k;
    if (m) {
      var wn = parseInt(m[1], 10);
      var wl = plList(w);
      for (k = 0; k < wl.length; k++) if (wl[k].w === wn) { out.kind = 'one'; out.matches = [rowOf(wl[k].o, wl[k].n)]; return out; }
      return out;
    }
    if (/^\d{4,16}$/.test(q)) {
      var id = Number(q);
      if (!validId(id)) return out;
      var dr = dirById(dir, id);
      out.kind = 'one'; out.matches = [dr ? rowOf(id, dr.n, dr.g, dr.gr, dr.gt) : rowOf(id, '')];
      return out;
    }
    var f = foldName(q), exact = [], pre = [], sub = [], seen = {};
    function consider(o, n, g, gr, gt) {
      if (seen[o]) return;
      var fn = foldName(n);
      if (!fn) return;
      var bucket = fn === f ? exact : (fn.indexOf(f) === 0 ? pre : (fn.indexOf(f) > 0 ? sub : null));
      if (!bucket) return;
      seen[o] = true; bucket.push(rowOf(o, n, g, gr, gt));
    }
    var wl2 = plList(w);
    for (k = 0; k < wl2.length; k++) consider(wl2[k].o, wl2[k].n, wl2[k].g, wl2[k].gr, wl2[k].gt);
    if (isObj(dir) && Array.isArray(dir.p)) for (var i = 0; i < dir.p.length; i++) { if (!Array.isArray(dir.p[i]) || !validId(dir.p[i][0])) continue; var r = dirRow(dir, dir.p[i]); consider(r.o, r.n, r.g, r.gr, r.gt); }
    if (Array.isArray(extra)) for (var j = 0; j < extra.length; j++) if (isObj(extra[j]) && validId(extra[j].o)) consider(extra[j].o, extra[j].n, '', null, null);
    if (exact.length === 1) { out.kind = 'one'; out.matches = exact; return out; }
    var all = exact.concat(pre, sub);
    if (all.length === 1) { out.kind = 'one'; out.matches = all; return out; }
    if (all.length > 1) { out.kind = 'many'; out.matches = all.slice(0, c.nameMax); out.total = all.length; out.exactN = exact.length; }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Vòng đời
  // ---------------------------------------------------------------------------
  function noteSweep(p, now, sAt) {
    p.sweepAt = now;
    if (isNum(sAt)) p.sAt = sAt;
    p.sweeps.push(now); p.sweeps = p.sweeps.slice(-4);
    if (isNum(p.ask) && now >= p.ask) p.ask = null;
  }
  /**
   * Phiếu người chơi tới (nút wl). Trả { w, known, changed, favChanged, board: { key, rd, ts } | null, dropKey: "<o>_<b>" | null }.
   * board = bảng gọn của AW yêu thích để bên gọi đưa vào đường bảng điểm thường; dropKey = AW yêu thích CŨ không còn cần canh.
   * rc19: optReset = { on, oj, from, to } (mức riêng vừa bị bỏ vì đổi AW yêu thích; from/to = mã AW b) hoặc không có khóa này.
   */
  function onSheet(w0, sheet, now, sheetTs) {
    var w = norm(w0), res = { w: w, known: false, changed: false, favChanged: false, board: null, dropKey: null, optReset: null };
    if (!isObj(sheet) || !validId(sheet.o)) return res;
    var p = w.pl[String(sheet.o)];
    if (!p) return res;
    res.known = true;
    if (sheet.bad === 1) return res;       // phiếu hỏng (trinh sát không đọc được phản hồi): bỏ qua hoàn toàn, KHÔNG tính là một lần quét (không được làm đồng hồ «không hoạt động» chạy)
    var sAt = isNum(sheetTs) ? sheetTs : (isNum(sheet.at) ? sheet.at : null);      // giờ máy trinh sát lúc quét: ts của nút phiếu (trinh sát không để giờ trong nội dung phiếu)
    var before = JSON.stringify([p.st, p.fav ? [p.fav.b, p.fav.Q, p.fav.T] : null, p.fp, p.n]);
    if (typeof sheet.n === 'string' && sheet.n) p.n = str(sheet.n);
    noteSweep(p, now, sAt);
    if (sheet.bad !== 1 && typeof sheet.fp === 'string' && sheet.fp) {
      if (p.fp === null) { p.fp = sheet.fp; if (!isNum(p.actAt)) p.actAt = isNum(p.addedAt) ? p.addedAt : now; }
      else if (p.fp !== sheet.fp) { p.fp = sheet.fp; p.actAt = now; }
    }
    var f = isObj(sheet.fav) ? sheet.fav : null, oldB = p.fav ? p.fav.b : null;
    if (f && f.k === 'R' && typeof f.b === 'string' && isNum(f.Q)) {
      var T = isNum(f.T) ? f.T : 0, pf = p.fav, lvBoth = !!pf && isNum(f.lvl) && isNum(pf.lvl);
      // rc15 (ghi nhận của gói C44b): phiếu CŨ hơn số đang giữ của CÙNG AW. Sau khi tải lại trang, kênh nối giao lại mọi phiếu; phiếu chỉ được ghi lại khi người đó được quét, còn bảng của AW thì mới hơn.
      // Cùng AW mà cấp thấp hơn, hoặc cùng cấp cùng Q mà T thấp hơn (KP trong một cấp không bao giờ giảm) => giữ số đang có: không lùi tiến độ, không tính lại tin «sắp mở».
      var older = !!pf && oldB === f.b && isNum(pf.Q) && isNum(pf.T) && ((lvBoth && f.lvl < pf.lvl) || (pf.Q === f.Q && !(lvBoth && f.lvl !== pf.lvl) && T < pf.T));
      if (older) {
        if (!pf.id && typeof f.id === 'string') pf.id = f.id;
      } else {
        if (pf && oldB === f.b && pf.Q === f.Q && T >= f.Q) markFull(p, now);       // rc26 (C68): phiếu cho thấy đúng cấp đang canh đã đủ KP
        if (oldB !== f.b || (p.fav && p.fav.Q !== f.Q)) { resetAw(p); p.pre = null; }      // AW khác hoặc cấp khác: tin «sắp mở» tính lại từ đầu
        if (oldB !== null && oldB !== f.b) { res.favChanged = true; res.dropKey = p.o + '_' + oldB; }
        p.fav = { b: f.b, id: typeof f.id === 'string' ? f.id : null, lvl: isNum(f.lvl) ? f.lvl : null, Q: f.Q, T: T, own: isNum(f.own) ? f.own : null, ts: now };
        p.last = { b: f.b, lvl: p.fav.lvl };
        setSt(p, T >= f.Q ? 'day' : 'canh', now);
      }
      if (isObj(sheet.rd)) res.board = { key: p.o + '_' + f.b, rd: sheet.rd, ts: sAt !== null ? sAt : now };
    } else {
      if (f && f.k !== 'R' && typeof f.b === 'string' && f.b === oldB) markFull(p, now);       // rc26 (C68): cờ fav vẫn ở AW đang canh nhưng AW đó không còn ở pha nhận KP (fav.k = 'X') = đã đầy
      if (oldB !== null) { res.dropKey = p.o + '_' + oldB; res.favChanged = true; }
      p.fav = null; resetAw(p); p.pre = null;
      setSt(p, 'tim', now);
    }
    res.changed = before !== JSON.stringify([p.st, p.fav ? [p.fav.b, p.fav.Q, p.fav.T] : null, p.fp, p.n]);
    // rc26 (C68, mẫu B1 / B2): AW fav đã ghi là đầy (p.fl) mà chưa báo: phiếu này là phiếu «sau khi đầy», trừ khi nó vẫn cho thấy ĐÚNG cấp đó còn thiếu KP
    // (phiếu cũ được kênh nối giao lại: chờ phiếu sau). res.full = dữ liệu cho MỘT tin; next = AW fav mới đang nhận KP (AW khác, hoặc cùng AW ở cấp khác), null = chưa có.
    if (p.fl && !p.fl.done) {
      var nf = p.fav, stale = !!nf && nf.b === p.fl.b && nf.Q === p.fl.Q && nf.T < nf.Q;
      if (!stale) {
        if (!(isNum(p.fl.at) && now - p.fl.at > FULL_KEEP_MS)) {
          res.full = { o: p.o, w: p.w, n: p.n, b: p.fl.b, lvl: p.fl.lvl, R: p.fl.R, rts: p.fl.rts, at: p.fl.at,
            next: nf && (nf.b !== p.fl.b || nf.Q !== p.fl.Q) && nf.T < nf.Q ? { b: nf.b, lvl: nf.lvl, R: nf.Q - nf.T } : null };
        }
        p.fl.done = true; res.changed = true;
      }
    }
    // rc19: mức riêng gắn với AW lúc đặt (ob). Đổi sang AW KHÁC (b khác) thì bỏ về mức chung; cùng AW lên cấp thì giữ; không có fav thì chưa bỏ; kho cũ chưa có ob thì gán, không bỏ.
    if (p.fav && (isNum(p.on) || isNum(p.oj))) {
      if (p.ob === null) { p.ob = p.fav.b; res.changed = true; }
      else if (p.ob !== p.fav.b) {
        res.optReset = { on: isNum(p.on) ? p.on : null, oj: isNum(p.oj) ? p.oj : null, from: p.ob, to: p.fav.b };
        p.on = null; p.oj = null; p.nr = null; p.mu = null; p.ob = null; res.changed = true;
      }
    }
    return res;
  }
  /** nút scout.seen: lần quét mà phiếu KHÔNG đổi chỉ hiện ở seen["P_<o>"] (giờ máy trinh sát). Ghi nhận là một lần quét. Trả { w, n }. */
  function touchSweeps(w0, seen, now) {
    var w = norm(w0), n = 0;
    if (!isObj(seen)) return { w: w, n: 0 };
    for (var k in w.pl) {
      var p = w.pl[k], v = seen['P_' + p.o];
      if (!isNum(v) || (isNum(p.sAt) && v <= p.sAt)) continue;
      noteSweep(p, now, v); n++;
    }
    return { w: w, n: n };
  }
  /**
   * Một bảng (hai tham số, hoặc rd của phiếu) của chủ nhà nằm trong wishlist. info = { b, Q, T, fav:boolean, noKp:boolean }.
   * Trả { w, isFav (đây là AW yêu thích đang canh), ask (cần quét người ngay), changed }.
   */
  function onBoard(w0, o, info, now, cfg) {
    var c = cfgOf(cfg), w = norm(w0), res = { w: w, isFav: false, ask: false, changed: false };
    var p = w.pl[String(o)];
    if (!p || !isObj(info) || !p.fav || p.fav.b !== info.b) return res;
    res.isFav = true;
    function ask() { if (!isNum(p.ask) || now - p.ask >= c.askHoldMs) { p.ask = now; res.ask = true; res.changed = true; } }
    if (info.noKp === true) { if (markFull(p, now)) res.changed = true; ask(); return res; }       // rc26 (C68): bảng không còn ở pha nhận KP = AW fav đã đầy
    if (!isNum(info.Q) || !isNum(info.T)) return res;
    if (info.fav !== true) { ask(); }
    var st0 = p.st;
    if (p.fav.Q === info.Q && info.T >= info.Q && markFull(p, now)) { res.changed = true; ask(); }       // rc26 (C68): cùng cấp, bảng mới đã đủ KP (ghi TRƯỚC khi số mới đè số cũ: fl giữ «còn thiếu» của lần trước); xin quét người ngay để biết AW fav mới
    if (p.fav.Q !== info.Q) { resetAw(p); p.pre = null; if (isNum(info.lvl)) p.fav.lvl = info.lvl; res.changed = true; }
    if (p.fav.T !== info.T) res.changed = true;
    p.fav.Q = info.Q; p.fav.T = info.T; p.fav.ts = now;
    if (isNum(info.lvl)) { p.fav.lvl = info.lvl; if (p.last) p.last.lvl = info.lvl; }
    if (isNum(info.own)) p.fav.own = info.own;
    setSt(p, info.T >= info.Q ? 'day' : 'canh', now);
    if (p.st !== st0) res.changed = true;
    if (p.st === 'day') { p.open = false; p.near = false; p.kp = null; }
    else {
      var last = p.spd.length ? p.spd[p.spd.length - 1] : null;
      if (!last || now - last[0] >= c.spdGapMs) { p.spd.push([now, info.T]); p.spd = p.spd.slice(-c.spdMax); }
    }
    return res;
  }
  /** Tốc độ nạp (KP mỗi giờ) từ chuỗi mẫu; null khi chưa đủ mẫu hoặc khoảng đo quá ngắn. */
  function rateOf(p, cfg) {
    var c = cfgOf(cfg), s = isObj(p) && Array.isArray(p.spd) ? p.spd.filter(function (x) { return Array.isArray(x) && isNum(x[0]) && isNum(x[1]); }) : [];
    if (s.length < c.spdMinN) return null;
    var a = s[0], b = s[s.length - 1], dt = b[0] - a[0];
    if (dt < c.spdMinSpanMs || b[1] < a[1]) return null;
    return (b[1] - a[1]) * 3600000 / dt;
  }
  /**
   * Kết quả tính điểm vào của AW yêu thích (tầng khóa chắc). info = { b, Q, R, open:boolean, entryR (mốc mở cửa khóa chắc) | null }.
   * Trả { w, pre (cần gửi tin "sắp mở" lần này), near, kp, etaMs, changed }.
   */
  function noteEntry(w0, o, info, now, cfg) {
    var c = cfgOf(cfg), w = norm(w0), res = { w: w, pre: false, near: false, kp: null, etaMs: null, changed: false };
    var p = w.pl[String(o)];
    if (!p || !isObj(info) || !p.fav || p.fav.b !== info.b || p.st !== 'canh' || !isNum(info.Q) || !isNum(info.R)) return res;
    var open = info.open === true, kp = !open && isNum(info.entryR) && info.entryR >= 0 ? Math.max(0, info.R - info.entryR) : null;
    var rate = rateOf(p, c), eta = kp !== null && rate !== null && rate > 0 ? kp * 3600000 / rate : null;
    var near = !open && kp !== null && (kp <= Math.max(c.preKpMin, Math.ceil(c.preFrac * info.Q)) || (eta !== null && eta <= c.preEtaMs));
    if (p.open !== open || p.near !== near || p.kp !== kp) res.changed = true;
    p.open = open; p.near = near; p.kp = kp;
    if (near && (!p.pre || p.pre.Q !== info.Q)) { p.pre = { Q: info.Q, at: now }; res.pre = true; res.changed = true; }
    res.near = near; res.kp = kp; res.etaMs = eta;
    return res;
  }

  /**
   * Phần wishlist của `want`. v13 = trinh sát đã là 0.1.3 trở lên (hiểu `e` và `pl`).
   * Trả { items:[{o,b,p,e?}], pl:[{o,e,a?}], e (nhịp của AW còn xa, giây), nFar, nCanh, nDay, nTim }.
   */
  function plan(w, now, cfg, v13) {
    var c = cfgOf(cfg), out = { items: [], pl: [], e: null, nFar: 0, nCanh: 0, nDay: 0, nTim: 0 };
    var ks = plList(w).sort(function (a, b) { return (isNum(a.w) ? a.w : 0) - (isNum(b.w) ? b.w : 0); }), far = [], i, p;
    if (!ks.length) return out;
    for (i = 0; i < ks.length; i++) {
      p = ks[i];
      if (!isObj(p.fav) || typeof p.fav.b !== 'string') { out.nTim++; continue; }
      if (p.st === 'canh' && p.fav) { out.nCanh++; if (!p.open && !p.near) far.push(p); }
      else if (p.st === 'day' && p.fav) out.nDay++;
      else out.nTim++;
    }
    out.nFar = far.length;
    out.e = far.length ? Math.min(c.eMax, Math.max(c.eMin, Math.ceil(far.length * 3600 / Math.max(1, c.budgetPerHour)))) : null;
    for (i = 0; i < ks.length; i++) {
      p = ks[i];
      if (isObj(p.fav) && typeof p.fav.b === 'string' && (p.st === 'canh' || p.st === 'day')) {
        var it = { o: p.o, b: p.fav.b, p: 0 };
        if (p.st === 'canh' && (p.open || p.near)) it.p = 1;
        else if (v13) it.e = p.st === 'day' ? c.dayE : out.e;
        out.items.push(it);
      }
      if (v13) {
        var q = { o: p.o, e: p.st === 'canh' || p.st === 'day' ? c.liveSweepSec : c.timSweepSec };
        if (isNum(p.ask)) q.a = p.ask;
        out.pl.push(q);
      }
    }
    return out;
  }

  /** Loại người không hoạt động quá inactiveMs (đo bằng dấu vân). Trả { w, removed:[người] }. */
  function sweepInactive(w0, now, cfg) {
    var c = cfgOf(cfg), w = norm(w0), removed = [];
    for (var k in w.pl) {
      var p = w.pl[k];
      if (!isNum(p.actAt) || !isNum(p.sweepAt) || p.sweepAt - p.actAt < c.inactiveMs) continue;
      var recent = 0;
      for (var i = 0; i < p.sweeps.length; i++) if (now - p.sweeps[i] <= DAY) recent++;
      if (recent < c.minSweeps24h) continue;
      removed.push(p);
    }
    for (var j = 0; j < removed.length; j++) w = remove(w, removed[j].o, now, 'khong_hoat_dong').w;
    return { w: w, removed: removed };
  }

  // ---------------------------------------------------------------------------
  // Dữ liệu cho thẻ (chữ do src\format.js viết)
  // ---------------------------------------------------------------------------
  /** Hàng của /wish, theo số W. nameOf(rawAwId|b) -> { name } tùy chọn. */
  function listRows(w, now, cfg, nameOf) {
    var out = [];
    var all = plList(w);
    for (var k = 0; k < all.length; k++) {
      var p = all[k], f = isObj(p.fav) ? p.fav : null, aw = f || (isObj(p.last) ? p.last : null), nm = null;
      try { nm = aw && typeof nameOf === 'function' ? nameOf(aw.b) : null; } catch (e) { nm = null; }
      var rate = rateOf(p, cfg);
      out.push({ w: p.w, o: p.o, n: p.n, g: p.g, gr: p.gr, st: p.st, awName: nm && nm.name ? nm.name : (aw ? aw.b : ''), lvl: aw ? aw.lvl : null, b: f ? f.b : null,       // rc15: b = base của AW yêu thích đang canh (để main tra phương án)
        Q: f ? f.Q : null, T: f ? f.T : null, R: f ? Math.max(0, f.Q - f.T) : null, kp: p.kp, open: p.open, near: p.near,
        on: isNum(p.on) ? p.on : null, oj: isNum(p.oj) ? p.oj : null,
        sinceSec: isNum(p.stSince) ? Math.max(0, Math.floor((now - p.stSince) / 1000)) : null, rate: rate === null ? null : Math.round(rate * 10) / 10,
        ageSec: f && isNum(f.ts) && isNum(now) ? Math.max(0, Math.floor((now - f.ts) / 1000)) : null });       // rc23: tuổi số KP của AW yêu thích («bảng X trước» trong /wish)
    }
    out.sort(function (a, b) { return a.w - b.w; });
    return out;
  }
  /** Khối `wish` gắn vào thẻ săn (HUNT) và thẻ "sắp mở". snap = bảng đã parse (AWParse.parseDetail). */
  function wishBlock(p, snap, cfg) {
    if (!isObj(p)) return null;
    var free = null;
    if (isObj(snap) && isNum(snap.S) && isNum(snap.emptySlots) && snap.emptySlots > 0 && snap.S >= snap.emptySlots) free = [snap.S - snap.emptySlots + 1, snap.S];
    var rate = rateOf(p, cfg);
    return { w: p.w, o: p.o, g: p.g, gr: p.gr, gt: p.gt, free: free, own: isObj(snap) && isObj(snap.owner) && isNum(snap.owner.kp) ? snap.owner.kp : (p.fav && isNum(p.fav.own) ? p.fav.own : null),
      rate: rate === null ? null : Math.round(rate * 10) / 10 };
  }

  var COMMANDS = Object.freeze([
    Object.freeze({ command: 'wish', description: 'Wishlist: xem, hoặc thêm người: /wish Tên' }),
    Object.freeze({ command: 'unwish', description: 'Loại khỏi wishlist: /unwish Tên hoặc /unwish W3' }),
    Object.freeze({ command: 'cand', description: 'Ứng viên mới cho wishlist' }),
    Object.freeze({ command: 'myaw', description: 'Bỏ AW của người ngoài wishlist: /myaw off hoặc /myaw on' }),      // rc24 (mẫu tin 5294)
    Object.freeze({ command: 'wishopt', description: 'Mức nhắc của wishlist: /wishopt near 100, /wishopt W3 jump 50' }),
    // rc18: note về người chơi và thông tin AW (mô tả theo mẫu User duyệt 26/11)
    Object.freeze({ command: 'note', description: 'Ghi chú về người chơi: /note W3 chữ (không chữ: xem)' }),
    Object.freeze({ command: 'unnote', description: 'Xóa note người chơi: /unnote W3' }),
    Object.freeze({ command: 'aw', description: 'Thông tin mới nhất của AW: /aw W3, /aw #12 hoặc /aw Tên' })
  ]);

  // ---------------------------------------------------------------------------
  // rc18: note về người chơi (lệnh /note, /unnote). Gắn theo MÃ NGƯỜI CHƠI (đổi tên vẫn giữ). Kho:
  //   { v:1, n:{ "<o>": { t: chữ, ts, nm } | { d:1, ts, nm } } }   (d:1 = DẤU XÓA, vẫn mang ts để hòa trộn giữa hai máy: bản có ts MỚI HƠN thắng)
  // Hàm thuần như phần còn lại: không mạng, không đồng hồ (now do bên gọi đưa), không sửa đầu vào.
  // ---------------------------------------------------------------------------
  var NOTE_MAX = 200;                    // số ký tự tối đa của một note (đếm theo điểm mã, sau khi gọn khoảng trắng)
  var NOTE_TOMB_MS = 60 * DAY;           // dấu xóa giữ ngần này thời gian rồi dọn (khi hòa trộn có now)
  var NOTE_NAME_MAX = 60;
  /** Gọn chữ note: NFC, ký tự điều khiển và mọi chuỗi khoảng trắng thành MỘT dấu cách, bỏ đầu cuối. */
  function noteClean(s) {
    var t = typeof s === 'string' ? s : '';
    try { t = t.normalize('NFC'); } catch (e) { /* giữ nguyên */ }
    return t.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
  }
  function noteLen(s) { return Array.from(typeof s === 'string' ? s : '').length; }
  function noteCut(s, max) { var a = Array.from(s); return a.length > max ? a.slice(0, max).join('') : s; }
  function noteRec(r) {
    if (!isObj(r) || !isNum(r.ts)) return null;
    var nm = typeof r.nm === 'string' ? noteCut(noteClean(r.nm), NOTE_NAME_MAX) : '';
    var t = noteCut(noteClean(r.t), NOTE_MAX);
    if (t) return { t: t, ts: r.ts, nm: nm };
    return r.d === 1 || r.d === true ? { d: 1, ts: r.ts, nm: nm } : null;
  }
  /** Chuẩn hóa kho note (đầu vào bất kỳ) thành bản MỚI hợp lệ; bản ghi hỏng bị bỏ. */
  function noteNorm(x) {
    var out = { v: 1, n: {} };
    if (isObj(x) && isObj(x.n)) for (var k in x.n) { var o = Number(k); if (!validId(o)) continue; var r = noteRec(x.n[k]); if (r) out.n[String(o)] = r; }
    return out;
  }
  /** Bản ghi note SỐNG của người o (không phải dấu xóa), hoặc null. */
  function noteGet(ns, o) { var r = isObj(ns) && isObj(ns.n) ? ns.n[String(o)] : null; return isObj(r) && typeof r.t === 'string' && r.t ? r : null; }
  function noteCount(ns) { var n = 0; if (isObj(ns) && isObj(ns.n)) for (var k in ns.n) if (noteGet(ns, k)) n++; return n; }
  /** Ghi hoặc thay note. Trả { ns, ok, err:'bad_id'|'empty'|'long', len, prev (chữ cũ hoặc null), changed }. ts luôn LỚN HƠN ts bản cũ (để thắng khi hòa trộn dù đồng hồ lệch ít). */
  function noteSet(ns0, o, text, name, now) {
    var ns = noteNorm(ns0), t = noteClean(text), len = noteLen(t);
    if (!validId(o) || !isNum(now)) return { ns: ns, ok: false, err: 'bad_id', len: len, prev: null, changed: false };
    if (!t) return { ns: ns, ok: false, err: 'empty', len: 0, prev: null, changed: false };
    if (len > NOTE_MAX) return { ns: ns, ok: false, err: 'long', len: len, prev: null, changed: false };
    var k = String(o), old = ns.n[k] || null, prev = old && old.t ? old.t : null, nm = noteCut(noteClean(name), NOTE_NAME_MAX) || (old ? old.nm : '');
    if (prev === t) return { ns: ns, ok: true, err: null, len: len, prev: prev, changed: false, same: true };
    ns.n[k] = { t: t, ts: Math.max(now, old ? old.ts + 1 : 0), nm: nm };
    return { ns: ns, ok: true, err: null, len: len, prev: prev, changed: true, same: false };
  }
  /** Xóa note: để lại DẤU XÓA (mang ts mới) để lần hòa trộn sau không làm note sống lại. Trả { ns, prev, changed }. */
  function noteDel(ns0, o, now) {
    var ns = noteNorm(ns0), k = String(o), old = ns.n[k] || null;
    if (!old || !old.t || !isNum(now)) return { ns: ns, prev: null, changed: false };
    ns.n[k] = { d: 1, ts: Math.max(now, old.ts + 1), nm: old.nm };
    return { ns: ns, prev: old.t, changed: true };
  }
  function noteWins(a, b) {      // a thắng b? (ts lớn hơn; hòa ts: dấu xóa thắng; hòa cả hai sống: chữ lớn hơn thắng; giống hệt: không ai thắng)
    if (a.ts !== b.ts) return a.ts > b.ts;
    var ad = !a.t, bd = !b.t;
    if (ad !== bd) return ad;
    if (!ad && a.t !== b.t) return a.t > b.t;
    return false;
  }
  /**
   * Hòa trộn hai kho: mỗi người lấy bản ghi có ts MỚI HƠN (dấu xóa cũng là một bản ghi). Giao hoán, lũy đẳng, kết hợp.
   * now (tùy chọn): dọn dấu xóa cũ hơn NOTE_TOMB_MS. Trả kho MỚI.
   */
  function noteMerge(a0, b0, now) {
    var a = noteNorm(a0), b = noteNorm(b0), out = { v: 1, n: {} }, k;
    for (k in a.n) out.n[k] = a.n[k];
    for (k in b.n) { var x = out.n[k]; if (!x || noteWins(b.n[k], x)) out.n[k] = b.n[k]; }
    if (isNum(now)) for (k in out.n) if (!out.n[k].t && now - out.n[k].ts > NOTE_TOMB_MS) delete out.n[k];
    return out;
  }
  function noteSame(a0, b0) {
    var a = noteNorm(a0), b = noteNorm(b0), ka = Object.keys(a.n), kb = Object.keys(b.n), i;
    if (ka.length !== kb.length) return false;
    for (i = 0; i < ka.length; i++) { var x = a.n[ka[i]], y = b.n[ka[i]]; if (!y || x.ts !== y.ts || (x.t || '') !== (y.t || '') || x.nm !== y.nm) return false; }
    return true;
  }
  /** Dạng ghi lên Firebase: { ts (lớn nhất), s (CHUỖI JSON của kho) }: cùng kiểu nút want / cand (RTDB bỏ null và mảng rỗng nếu để dạng cấu trúc). */
  function noteEncode(ns0) {
    var ns = noteNorm(ns0), ts = 0, k;
    for (k in ns.n) if (ns.n[k].ts > ts) ts = ns.n[k].ts;
    return { ts: ts, s: JSON.stringify(ns) };
  }
  /** Nút Firebase -> kho; null khi hỏng. Nút vắng (chưa ai ghi) = kho rỗng do bên gọi xử lý. */
  function noteDecode(node) {
    if (!isObj(node) || typeof node.s !== 'string' || node.s.length > 2000000) return null;
    try { var d = JSON.parse(node.s); return isObj(d) && d.v === 1 && isObj(d.n) ? noteNorm(d) : null; } catch (e) { return null; }
  }
  /** Danh sách note sống: [{ o, t, ts, nm }]. */
  function noteLive(ns) {
    var out = [];
    if (isObj(ns) && isObj(ns.n)) for (var k in ns.n) { var r = noteGet(ns, k); if (r) out.push({ o: Number(k), t: r.t, ts: r.ts, nm: r.nm }); }
    return out;
  }
  /** Thứ tự người trong danh sách: có W (theo số W) trước, rồi có # (theo số #), rồi chỉ tên (A–Z), cuối cùng mã. */
  function personOrder(a, b) {
    var ka = isNum(a.w) ? 0 : (isNum(a.idx) ? 1 : 2), kb = isNum(b.w) ? 0 : (isNum(b.idx) ? 1 : 2);
    if (ka !== kb) return ka - kb;
    if (ka === 0 && a.w !== b.w) return a.w - b.w;
    if (ka === 1 && a.idx !== b.idx) return a.idx - b.idx;
    var fa = foldName(a.n), fb = foldName(b.n);
    if (fa !== fb) return fa < fb ? -1 : 1;
    return a.o - b.o;
  }
  /**
   * Tìm người theo TÊN trong danh sách people = [{ o, n, g, gr, w, idx }] (bên gọi gom từ wishlist, danh sách săn, bảng đã thấy, danh bạ).
   * Khớp đúng (không phân biệt hoa thường, NFC) trước; không có thì tên bắt đầu bằng; rồi tên chứa. Hai người trùng đúng tên là 'many'.
   * Trả { kind:'one'|'many'|'none', matches (tối đa nameMax), total, exactN }.
   */
  function noteFind(query, people, cfg) {
    var c = cfgOf(cfg), f = foldName(query), exact = [], pre = [], sub = [], seen = {}, out = { kind: 'none', matches: [], total: 0, exactN: 0 };
    if (!f || !Array.isArray(people)) return out;
    for (var i = 0; i < people.length; i++) {
      var p = people[i];
      if (!isObj(p) || !validId(p.o) || seen[p.o]) continue;
      var fn = foldName(p.n);
      if (!fn) continue;
      var bucket = fn === f ? exact : (fn.indexOf(f) === 0 ? pre : (fn.indexOf(f) > 0 ? sub : null));
      if (!bucket) continue;
      seen[p.o] = true; bucket.push(p);
    }
    var all;
    if (!exact.length) { pre.sort(personOrder); sub.sort(personOrder); all = pre.concat(sub); } else all = exact.slice().sort(personOrder);       // khớp đúng thắng: không trộn với khớp một phần
    out.total = all.length; out.exactN = exact.length;
    if (all.length === 1) { out.kind = 'one'; out.matches = all; }
    else if (all.length > 1) { out.kind = 'many'; out.matches = all.slice(0, c.nameMax); }
    return out;
  }
  function editDist(a, b) {
    var x = Array.from(a).slice(0, 40), y = Array.from(b).slice(0, 40), prev = [], cur, i, j;
    for (j = 0; j <= y.length; j++) prev[j] = j;
    for (i = 1; i <= x.length; i++) {
      cur = [i];
      for (j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[y.length];
  }
  /**
   * «Gần giống»: tên cách tên gõ không quá max(1, ⌊độ dài / 3⌋) phép sửa (thêm, bớt, đổi một ký tự), không phân biệt hoa thường. Tối đa `max` người (mặc định 3),
   * gần nhất trước, hòa thì theo personOrder. Tên gõ dưới 3 ký tự: không gợi ý (quá nhiều kết quả vô nghĩa).
   */
  function noteSimilar(query, people, max) {
    var f = foldName(query), lim = Math.max(1, Math.floor(Array.from(f).length / 3)), rows = [], seen = {};
    if (Array.from(f).length < 3 || !Array.isArray(people)) return [];
    for (var i = 0; i < people.length; i++) {
      var p = people[i];
      if (!isObj(p) || !validId(p.o) || seen[p.o]) continue;
      var fn = foldName(p.n);
      if (!fn || fn === f) continue;
      var d = editDist(f, fn);
      if (d <= lim) { seen[p.o] = true; rows.push({ p: p, d: d }); }
    }
    rows.sort(function (a, b) { return (a.d - b.d) || personOrder(a.p, b.p); });
    return rows.slice(0, isNum(max) ? max : 3).map(function (r) { return r.p; });
  }

  // ---------------------------------------------------------------------------
  // rc14: mức nhắc (chung và riêng từng người) và hai loại tin nhắc
  // ---------------------------------------------------------------------------
  /** Mức đang áp dụng cho người o (o = null: mức chung). Trả { near, jump, nearOwn, jumpOwn } (0 = tắt; *Own = đang dùng mức riêng). */
  function optOf(w, o) {
    var g = isObj(w) && isObj(w.opt) ? w.opt : {}, p = o === null || o === undefined ? null : get(w, o);
    var gn = optVal(g.near) || 0, gj = optVal(g.jump) || 0;
    var nearOwn = !!p && isNum(p.on), jumpOwn = !!p && isNum(p.oj);
    return { near: nearOwn ? p.on : gn, jump: jumpOwn ? p.oj : gj, nearOwn: nearOwn, jumpOwn: jumpOwn };
  }
  /**
   * Đặt mức nhắc. o = null: mức chung; o = mã người: mức riêng. patch = { near?: số | null, jump?: số | null, clear?: true }
   * (số 0 = tắt; null = bỏ mức riêng, quay về mức chung; clear = bỏ cả hai mức riêng). Đổi mức «còn thiếu» thì cho phép nhắc lại trong cấp hiện tại.
   * Trả { w, ok, changed }.
   */
  function setOpt(w0, o, patch) {
    var w = norm(w0), changed = false, k, p;
    if (!isObj(patch)) return { w: w, ok: false, changed: false };
    if (o === null || o === undefined) {
      if (patch.notice !== undefined) { if (typeof patch.notice !== 'boolean') return { w: w, ok: false, changed: false }; if ((w.opt.notice !== false) !== patch.notice) { if (patch.notice) delete w.opt.notice; else w.opt.notice = false; changed = true; } }       // rc20: cờ toàn cục tin «đổi AW fav»
      if (patch.near !== undefined && patch.near !== null) { var gn = optVal(patch.near); if (gn === null) return { w: w, ok: false, changed: false }; if (w.opt.near !== gn) { w.opt.near = gn; changed = true; for (k in w.pl) if (!isNum(w.pl[k].on)) w.pl[k].nr = null; } }
      if (patch.jump !== undefined && patch.jump !== null) { var gj = optVal(patch.jump); if (gj === null) return { w: w, ok: false, changed: false }; if (w.opt.jump !== gj) { w.opt.jump = gj; changed = true; } }
      return { w: w, ok: true, changed: changed };
    }
    p = w.pl[String(o)];
    if (!p) return { w: w, ok: false, changed: false };
    if (patch.clear === true) { if (p.on !== null || p.oj !== null || p.mu || p.ob !== null) { p.on = null; p.oj = null; p.nr = null; p.mu = null; p.ob = null; changed = true; } return { w: w, ok: true, changed: changed }; }
    var nob = p.fav ? p.fav.b : null;      // rc19: mức riêng đặt lúc này áp cho AW yêu thích đang có (null nếu chưa có)
    if (patch.near !== undefined) { var pn = patch.near === null ? null : optVal(patch.near); if (patch.near !== null && pn === null) return { w: w, ok: false, changed: false }; if (p.on !== pn) { p.on = pn; p.nr = null; p.mu = null; changed = true; } if (pn !== null && p.ob !== nob) { p.ob = nob; changed = true; } }
    if (patch.jump !== undefined) { var pj = patch.jump === null ? null : optVal(patch.jump); if (patch.jump !== null && pj === null) return { w: w, ok: false, changed: false }; if (p.oj !== pj) { p.oj = pj; p.mu = null; changed = true; } if (pj !== null && p.ob !== nob) { p.ob = nob; changed = true; } }
    if (p.on === null && p.oj === null && p.ob !== null) { p.ob = null; changed = true; }
    return { w: w, ok: true, changed: changed };
  }
  /** rc20: tin «đổi AW fav» (opt_reset) đang BẬT? Kho cũ không có cờ = bật. */
  function noticeOn(w) { return !(isObj(w) && isObj(w.opt) && w.opt.notice === false); }
  /** Người đang có mức riêng (cho /wishopt): [{ w, o, n, on, oj }] theo số W. */
  function optList(w) {
    return plList(w).filter(function (p) { return isNum(p.on) || isNum(p.oj); }).map(function (p) { return { w: p.w, o: p.o, n: p.n, on: isNum(p.on) ? p.on : null, oj: isNum(p.oj) ? p.oj : null }; })
      .sort(function (a, b) { return a.w - b.w; });
  }
  /**
   * Một bảng mới của AW yêu thích của người o (d = { b, Q, T, own }). Trả { w, changed, near: null | { R, limit }, jump: null | { dT, dOwn, dtMs, T0, limit } }.
   * Luật rc17 (User duyệt 25/11): «nhắc lại» (jump) GẮN VÀO near.
   *  1. Ngoài vùng near (R > mức «còn thiếu», mức near = 0, hoặc R = 0): im, không near không jump.
   *  2. Lần đầu trong một cấp (b + Q) mà 0 < R <= near: tin near, đặt MỐC = T lúc đó (chỉ khi mức jump > 0).
   *  3. Sau đó cùng cấp: mỗi khi T - mốc >= mức jump thì báo jump (dT = T - mốc), dời mốc = T hiện tại. Cộng dồn; không cửa sổ, không giới hạn thời gian.
   *     Cùng một lần cập nhật vào near lần đầu thì CHỈ có near.
   *  4. jump = 0: chỉ có near một lần. near = 0: jump không chạy.
   *  5. Đổi cấp / đổi AW (b, Q khác): tính lại (nr, mk, mu khóa theo b + Q). T giảm so với mốc: bỏ nr và mk, chờ chạm near lần nữa.
   *  6. Người bấm 🔕 (mu = cấp này): im cho tới khi cấp (b, Q) đổi.
   *  Kho cũ: nr khớp cấp này mà chưa có mốc (kho rc14 – rc16, hoặc jump vừa được bật) = đã báo near, mốc = bảng đầu tiên sau đó, KHÔNG báo ngay. jb và jAt cũ bị xóa.
   */
  function noteNotify(w0, o, d, now, cfg) {
    var w = norm(w0), p = w.pl[String(o)], res = { w: w, changed: false, near: null, jump: null };
    if (!p || !isObj(d) || typeof d.b !== 'string' || !isNum(d.Q) || !isNum(d.T) || !isNum(now)) return res;
    if (p.jb !== null || p.jAt !== null) { p.jb = null; p.jAt = null; res.changed = true; }
    var op = optOf(w, o), R = Math.max(0, d.Q - d.T), own = isNum(d.own) ? d.own : null;
    function same(x) { return !!x && x.b === d.b && x.Q === d.Q; }
    if (same(p.mu)) return res;                                         // đã tắt tới cấp sau
    if (same(p.mk) && d.T < p.mk.T) { p.nr = null; p.mk = null; res.changed = true; }       // T giảm bất thường: tính lại từ đầu
    if (!(R > 0 && R <= op.near)) return res;                           // ngoài vùng near (kể cả near = 0 và đầy)
    var mark = { b: d.b, Q: d.Q, T: d.T, own: own, ts: now };
    if (!same(p.nr)) {
      p.nr = { b: d.b, Q: d.Q }; p.mk = op.jump > 0 ? mark : null; res.near = { R: R, limit: op.near }; res.changed = true;
      return res;
    }
    if (!(op.jump > 0)) { if (p.mk) { p.mk = null; res.changed = true; } return res; }
    if (!same(p.mk)) { p.mk = mark; res.changed = true; return res; }           // đã báo near (kho cũ) hoặc jump mới bật: mốc = bảng này, chưa báo
    var dT = d.T - p.mk.T;
    if (dT >= op.jump) {
      res.jump = { dT: dT, dOwn: own !== null && isNum(p.mk.own) ? Math.max(0, own - p.mk.own) : null, dtMs: Math.max(0, now - p.mk.ts), T0: p.mk.T, limit: op.jump };
      p.mk = mark; res.changed = true;
    }
    return res;
  }
  /** rc26 (C70): tin NEAR của cấp (b, Q) không tới được Telegram: bỏ dấu «đã nhắc near» và mốc của ĐÚNG cấp đó, để bảng kế tiếp trong vùng near nhắc lại. Trả { w, changed }. */
  function unNotify(w0, o, d) {
    var w = norm(w0), p = w.pl[String(o)], res = { w: w, changed: false };
    if (!p || !isObj(d) || typeof d.b !== 'string' || !isNum(d.Q)) return res;
    function same(x) { return !!x && x.b === d.b && x.Q === d.Q; }
    if (!same(p.nr)) return res;
    p.nr = null; if (same(p.mk)) p.mk = null;
    res.changed = true;
    return res;
  }
  /** rc26 (C70): tin «sắp mở» (PRE) của cấp Q không tới được Telegram: bỏ dấu «đã gửi» của đúng cấp đó, để lần tính điểm vào sau gửi lại. Trả { w, changed }. */
  function unPre(w0, o, Q) {
    var w = norm(w0), p = w.pl[String(o)], res = { w: w, changed: false };
    if (!p || !isNum(Q) || !p.pre || p.pre.Q !== Q) return res;
    p.pre = null; res.changed = true;
    return res;
  }
  /** rc17: nhãn ngắn (chữ số và chữ thường base 36, <= 7 ký tự) của base AW, để nút 🔕 nhận ra đúng AW trong callback_data (<= 64 ký tự). */
  function awTag(b) {
    var h = 5381, s = typeof b === 'string' ? b : '';
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  /**
   * rc17: nút 🔕 «Tắt nhắc AW này». Tắt near và nhắc lại của người o cho cấp (b, Q) đang là AW yêu thích của người đó, tới khi cấp đổi.
   * Q và tag = số và nhãn trong nút (cấp của tin lúc gửi). Trả { w, status, changed }: 'ok' | 'already' (đã tắt rồi) | 'old' (tin của cấp trước hoặc AW khác, không đổi gì) | 'none' (người không còn trong wishlist).
   */
  function muteTier(w0, o, Q, tag) {
    var w = norm(w0), p = w.pl[String(o)], res = { w: w, status: 'none', changed: false };
    if (!p) return res;
    var f = p.fav;
    if (!f || f.Q !== Q || awTag(f.b) !== tag) { res.status = 'old'; return res; }
    if (p.mu && p.mu.b === f.b && p.mu.Q === f.Q) { res.status = 'already'; return res; }
    p.mu = { b: f.b, Q: f.Q }; res.status = 'ok'; res.changed = true;
    return res;
  }

  /**
   * rc13: thêm cả loạt (lệnh /wish cand, nút «Thêm hết bậc A»). rows = hàng của candRows (đã bỏ người đang ở wishlist và người bị chặn).
   * Trả { w, added:[người mới], full (đã chạm trần kỹ thuật giữa chừng) }. Không ghi kho; nơi gọi lưu một lần.
   */
  function addMany(w0, rows, now, cfg, gt) {
    var w = norm(w0), added = [], full = false;
    for (var i = 0; i < (Array.isArray(rows) ? rows.length : 0); i++) {
      var r = rows[i];
      if (!isObj(r) || !validId(r.o)) continue;
      var a = add(w, { o: r.o, n: r.n, g: r.g, gr: r.gr, gt: isNum(gt) ? gt : null, src: 'cand' }, now, cfg);
      if (!a.entry) { full = true; break; }
      w = a.w;
      if (!a.existed) added.push(a.entry);
    }
    return { w: w, added: added, full: full };
  }
  /** rc13: số người trong đề xuất đang bị chặn (bạn đã loại tay), theo bậc. tierOnly = 'A' thì chỉ đếm bậc A; null = mọi bậc. */
  function candBlocked(w, cand, tierOnly) {
    var n = 0;
    if (!isObj(cand) || !Array.isArray(cand.items) || !isObj(w) || !isObj(w.block)) return 0;
    for (var i = 0; i < cand.items.length; i++) {
      var it = cand.items[i];
      if (isObj(it) && validId(it.o) && w.block[String(it.o)] && (!tierOnly || it.tier === tierOnly)) n++;
    }
    return n;
  }

  return {
    DEFAULTS: DEFAULTS, COMMANDS: COMMANDS,
    norm: norm, count: count, get: get, add: add, remove: remove,
    parseDir: parseDir, dirById: dirById, parseCand: parseCand, candRows: candRows, refreshDir: refreshDir, resolve: resolve,
    onSheet: onSheet, touchSweeps: touchSweeps, onBoard: onBoard, rateOf: rateOf, noteEntry: noteEntry, plan: plan, sweepInactive: sweepInactive,
    listRows: listRows, wishBlock: wishBlock, addMany: addMany, candBlocked: candBlocked,
    OPT_MAX: OPT_MAX, OPT_PRESETS: OPT_PRESETS, optOf: optOf, setOpt: setOpt, noticeOn: noticeOn, optList: optList, noteNotify: noteNotify, unNotify: unNotify, unPre: unPre, awTag: awTag, muteTier: muteTier,
    NOTE_MAX: NOTE_MAX, NOTE_TOMB_MS: NOTE_TOMB_MS, noteClean: noteClean, noteLen: noteLen, noteNorm: noteNorm, noteGet: noteGet, noteCount: noteCount, noteSet: noteSet, noteDel: noteDel,
    noteMerge: noteMerge, noteSame: noteSame, noteEncode: noteEncode, noteDecode: noteDecode, noteLive: noteLive, personOrder: personOrder, noteFind: noteFind, noteSimilar: noteSimilar
  };
});
} catch (e) {
  __awm2St.err = e;
}
/* ===== main.js ===== */
try {
if (__awm2St.err === null) {
/*!
 * AW Sniping Monitor — main.js (2.0.0-rc9). Phần duy nhất chạm trình duyệt (SPEC_POLICY mục 8).
 * rc9 (LGV-C27b Gói C): nối kênh nối (AWRelay), săn, ra-đa, tình trạng trinh sát. MỌI thứ mới chỉ chạy khi createApp nhận opts.relay (cờ relayOn);
 * không có thì hành vi GIỐNG HỆT rc8. Tài khoản chính KHÔNG gửi yêu cầu nào lên game; địa chỉ Firebase và mã phòng không nằm trong kho S, log, tin, thẻ.
 * Cấu trúc: createApp({...}) là lõi tiêm phụ thuộc (test được trong Node); boot(env) là lớp mỏng chạm trình duyệt
 * (hook XHR, GM_*, GM_xmlhttpRequest). Không bao giờ ghi token vào log/console. Không đọc/ghi khóa ELVENAR_AW_*.
 * UMD: module.exports trên Node, biến toàn cục AWMain trên trình duyệt.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.AWMain = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  var PREFIX = 'AWM2_';
  var VERSION = '2.0.0-rc27';
  var SAVE_MIN_MS = 15000;
  // Bản thử trên máy (tools\tm_real\run.js --chain) đổi dòng dưới thành true để kênh nối nhận 127.0.0.1; bản phát hành KHÔNG được có địa chỉ cục bộ.
  var ALLOW_LOCAL = false;
  // rc9: số liệu của kênh nối
  var RELAY_DEFAULTS = { bellMax: 3, bellWindowMs: 10 * 60000, bellSummaryDelayMs: 20000, wantDebounceMs: 10000, wantRefreshMs: 4 * 60000, wantRetryMs: 10000, skewMax: 9, hazardSampleMs: 5 * 60000, pollBoardsMs: 15000, heldMax: 150, seenSaveMs: 10 * 60000 };
  // C29b lượt 2: mặc định nhịp trinh sát phía Monitor theo số người dùng đang chạy (gần vùng 10 giây, thường 5 giây); các số khác lấy mặc định của AWHunt.wantCfg (hotSec 4, minGapSec 1,5, perHour 2400, maxP2 2, jitterMs 250).
  // Người dùng đặt bằng menu thì số của họ thắng; trường không phải số bị bỏ (rơi về mặc định này).
  var SCOUT_DEFAULTS = { watchSec: 10, baseSec: 5 };
  function scoutWantCfg(H, user) {
    var o = assign({}, SCOUT_DEFAULTS), k;
    if (isObj(user)) for (k in user) if (isNum(user[k])) o[k] = user[k];
    return H.wantCfg(o);
  }
  var APP_DEFAULTS = { pollMs: 4000, tzOffsetMin: null, probeMax: 20, probeMaxAgeMs: 24 * 3600000, slowWriteMs: 60000, evalMemoMax: 600, baselineRestartGapMs: 1800000 };

  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }

  function loadModules() {
    var m = {};
    var names = { Parse: ['./parse.js', 'AWParse'], Diff: ['./diff.js', 'AWDiff'], Hazard: ['./hazard.js', 'AWHazard'], Engine: ['./engine.js', 'AWEngine'],
      Policy: ['./policy.js', 'AWPolicy'], Format: ['./format.js', 'AWFormat'], Telegram: ['./telegram.js', 'AWTelegram'],
      Names: ['./aw_names.js', 'AWNames'] };
    for (var k in names) {
      var v = null;
      if (typeof module === 'object' && module && module.exports && typeof require === 'function') {
        try { v = require(names[k][0]); } catch (e) { v = null; }
      }
      if (!v) v = root[names[k][1]] || null;
      // RS1-13: parse.js và diff.js gắn vào `self`, mô-đun khác vào `globalThis`; trong hộp cát Tampermonkey hai đối tượng này có thể khác nhau
      if (!v && typeof self !== 'undefined' && self) v = self[names[k][1]] || null;
      if (!v && typeof window !== 'undefined' && window) v = window[names[k][1]] || null;
      if (!v) throw new Error('Thiếu mô-đun ' + names[k][1]);
      m[k] = v;
    }
    return m;
  }

  // Mô-đun tên kỳ quan (SPEC 12.1). Khi bộ mô-đun tiêm vào không có Names: nạp riêng; không nạp được thì dùng rawAwId nguyên văn.
  function loadNames() {
    var v = null;
    if (typeof module === 'object' && module && module.exports && typeof require === 'function') {
      try { v = require('./aw_names.js'); } catch (e) { v = null; }
    }
    if (!v && typeof AWNames !== 'undefined') v = AWNames;
    if (!v) v = { nameOf: function (raw) { var s = raw === null || raw === undefined ? '' : String(raw); return { name: s, short: s.slice(0, 12), level: null }; } };
    return v;
  }

  // rc9: mô-đun TÙY CHỌN (test cũ tiêm bộ mô-đun không có chúng): AWRelay, AWRival, AWHunt (và AWCoalition do chính chúng nạp)
  function loadOpt(file, glob) {
    var v = null;
    if (typeof module === 'object' && module && module.exports && typeof require === 'function') {
      try { v = require(file); } catch (e) { v = null; }
    }
    if (!v && typeof root !== 'undefined' && root) v = root[glob] || null;
    if (!v && typeof self !== 'undefined' && self) v = self[glob] || null;
    if (!v && typeof window !== 'undefined' && window) v = window[glob] || null;
    return v;
  }

  function redactor(M) {
    return function (s) {
      try { return M.Telegram.redact(String(s)); } catch (e) { return '[log]'; }
    };
  }

  // store: {get(key), set(key, value)} thô (giá trị tùy ý: chuỗi hoặc đối tượng). Bọc để luôn lưu chuỗi JSON.
  function wrapStore(raw) {
    return {
      get: function (key) {
        var v;
        try { v = raw.get(key); } catch (e) { return null; }
        if (v === undefined || v === null) return null;
        if (typeof v === 'string') { try { return JSON.parse(v); } catch (e2) { return null; } }
        return v;
      },
      set: function (key, value) {
        try { raw.set(key, JSON.stringify(value)); return true; } catch (e) { return false; }
      },
      setJson: function (key, json) {
        try { raw.set(key, json); return true; } catch (e) { return false; }
      }
    };
  }

  function assign(t) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i];
      if (s && typeof s === 'object') for (var k in s) if (s[k] !== undefined) t[k] = s[k];
    }
    return t;
  }

  /**
   * createApp(opts): opts = { now, setTimer, store:{get,set}, transport, log, cfg, tabId, modules }
   * Trả: { onXhr, onResponse, tick, pollOnce, start, stop, flush, getState, buildFacts, queue }
   */
  function createApp(opts) {
    var M = opts.modules || loadModules();
    var Parse = M.Parse, Diff = M.Diff, Hazard = M.Hazard, Engine = M.Engine, Policy = M.Policy, Telegram = M.Telegram;
    var Names = M.Names || loadNames();
    var now = opts.now, setTimer = opts.setTimer, transport = opts.transport;
    var red = redactor(M);
    var logRaw = typeof opts.log === 'function' ? opts.log : function () {};
    // rc9: lớp che thứ hai cho bí mật của kênh nối (opts.secrets = chuỗi cần che, do boot cấp; không bao giờ nằm trong S hay getState)
    var secretList = Array.isArray(opts.secrets) ? opts.secrets.filter(function (s) { return typeof s === 'string' && s.length >= 8; }) : [];
    function scrubSecrets(s) {
      for (var i = 0; i < secretList.length; i++) s = s.split(secretList[i]).join('[kênh nối]');
      return s;
    }
    function log(msg) { try { logRaw(scrubSecrets(red(msg))); } catch (e) { /* bỏ qua */ } }
    // rc9: client kênh nối (AWRelay) do boot tạo. Có client + đủ mô-đun mới là relayOn; không có thì rc8 nguyên vẹn.
    var relay = opts.relay !== null && typeof opts.relay === 'object' ? opts.relay : null;
    var Hunt = null, Rival = null, RelayLib = null;
    var relayOn = false;
    if (relay) {
      Hunt = M.Hunt || loadOpt('./hunt.js', 'AWHunt');
      Rival = M.Rival || loadOpt('./rival.js', 'AWRival');
      RelayLib = M.RelayLib || loadOpt('./relay.js', 'AWRelay');
      relayOn = !!(Hunt && Rival && RelayLib && typeof relay.listen === 'function' && typeof relay.put === 'function' && typeof relay.watchBoards === 'function');
      if (!relayOn) log('Kênh nối: thiếu mô-đun hoặc client không đủ hàm, chạy như rc8');
    }
    // rc12: wishlist theo người chơi (docs\SPEC_WISHLIST.md). Chỉ khi relayOn, có mô-đun AWWish và client có get(); không có thì y như rc11.
    var Wish = null, wishOn = false;
    if (relayOn) {
      Wish = M.Wish || loadOpt('./wish.js', 'AWWish');
      wishOn = !!(Wish && typeof Wish.norm === 'function' && typeof relay.get === 'function');
    }
    var raw = opts.store;
    var store = wrapStore(raw);
    var tabId = opts.tabId || ('t' + now() + '_' + Math.floor(Math.random() * 1e6));

    var saved = store.get(PREFIX + 'cfg');
    var cfg = assign({}, Policy.DEFAULTS, Telegram.DEFAULTS, APP_DEFAULTS, isObj(saved) ? saved : null, opts.cfg);
    if (relayOn) { cfg.relayOn = true; cfg.commandMenuVersion = 2; cfg.extraCommands = Hunt.COMMANDS; cfg.huntBoard = null; }
    if (wishOn) { cfg.commandMenuVersion = 6; cfg.extraCommands = Hunt.COMMANDS.concat(Wish.COMMANDS); }       // rc18: menu có thêm /note /unnote /aw (phiên bản 6)
    var hazCfg = isObj(cfg.hazard) ? cfg.hazard : {};
    var engCfg = isObj(cfg.engine) ? cfg.engine : {};
    // Đệm kết quả engine (SPEC 11.8): khóa theo nội dung đầu vào (m, R, V, opps), regime và cfg engine (gồm cờ windows).
    // Policy.strikePlan cũng gọi qua cfg.evaluateFn nên lời gọi atTrigger được đệm theo cùng khóa (gồm R của atTrigger).
    var memo = {}, memoKeys = [];
    function evaluateMemo(input, regime, ecfg) {
      var key = JSON.stringify([input.m, input.R, input.V, input.opps, regime, ecfg]);
      if (Object.prototype.hasOwnProperty.call(memo, key)) return memo[key];
      var r = Engine.evaluate(input, regime, ecfg);
      memo[key] = r; memoKeys.push(key);
      if (memoKeys.length > cfg.evalMemoMax) delete memo[memoKeys.shift()];
      return r;
    }
    cfg.evaluateFn = evaluateMemo;

    function load(name, dflt) { var v = store.get(PREFIX + name); return v === null ? dflt : v; }
    var S = {
      profile: load('profile', { playerId: null }),
      inventory: load('inventory', null),
      lists: load('lists', {}),
      snaps: load('snaps', {}),
      histories: load('histories', {}),
      states: load('states', {}),
      global: load('global', {}),
      awIndex: load('awIndex', { next: 1, map: {} }),
      runes: load('runes', null),                    // SPEC 13.4: {shards, broken, brokenCap, ts}
      probeSnaps: load('probeSnaps', {}),
      tgEverOk: load('tgEverOk', false) === true,     // cờ bền: Telegram đã từng nhận tin thành công (SPEC 12.8)
      botName: load('botName', null)                   // RS1-11: tên bot (học từ kết quả gửi tin)
    };
    // RS1-06: kho hỏng/dạng cũ: mỗi khóa phải đúng kiểu, phần tử hỏng bị bỏ thay vì làm hỏng mọi nhịp xử lý
    function cleanMap(m, pred) {
      if (!isObj(m)) return {};
      for (var mk0 in m) if (!pred(m[mk0])) delete m[mk0];
      return m;
    }
    S.lists = cleanMap(S.lists, isObj);
    S.snaps = cleanMap(S.snaps, isObj);
    S.states = cleanMap(S.states, isObj);
    S.histories = cleanMap(S.histories, Array.isArray);
    S.global = Policy.normGlobal(isObj(S.global) ? S.global : {});
    var pinned = null;                 // id bảng đang ghim trong phiên này (RS1-08: xóa bảng cũ khi có bảng mới)
    if (typeof S.botName !== 'string') S.botName = null;
    if (!isObj(S.probeSnaps)) S.probeSnaps = {};
    if (!isObj(S.profile)) S.profile = { playerId: null };
    if (!isObj(S.runes)) S.runes = null;
    if (!isObj(S.awIndex) || !isObj(S.awIndex.map)) S.awIndex = { next: 1, map: {} };
    S.global.inventory = S.inventory;
    // rc9: kho của săn / ra-đa / trinh sát (chỉ khi relayOn; không thêm khóa vào S của rc8)
    if (relayOn) {
      S.known = cleanMap(load('known', {}), isObj);
      S.watch = cleanMap(load('watch', {}), isObj);
      S.hunt = cleanMap(load('hunt', {}), isObj);
      S.huntSnaps = cleanMap(load('huntSnaps', {}), isObj);
      S.rival = load('rival', null);
      if (!isObj(S.rival) || !Array.isArray(S.rival.strikes)) S.rival = JSON.parse(JSON.stringify(Rival.SEED));
      S.bell = normBell(load('bell', null));
      S.scoutMon = load('scoutMon', null);
      if (!isObj(S.scoutMon)) S.scoutMon = null;
    }
    // rc12: kho wishlist (wish), danh bạ tên (wdir: bản mới nhất của nút `dir`), đề xuất (wcand: bản mới nhất của nút `cand` + những người đã báo)
    if (wishOn) {
      S.wish = Wish.norm(load('wish', null));
      S.wdir = load('wdir', null);
      if (!isObj(S.wdir) || !Array.isArray(S.wdir.p) || !Array.isArray(S.wdir.g)) S.wdir = null;
      S.wcand = load('wcand', null);
      if (!isObj(S.wcand) || !Array.isArray(S.wcand.items)) S.wcand = { ts: null, t: null, items: [], seen: {} };
      if (!isObj(S.wcand.seen)) S.wcand.seen = {};
      // rc18: kho note (theo mã người chơi) và việc đồng bộ Firebase còn chờ (pend = còn thay đổi chưa lên server)
      S.notes = Wish.noteNorm(load('notes', null));
      var nmeta = load('noteMeta', null);
      S.noteMeta = { pend: isObj(nmeta) && nmeta.pend === true, at: isObj(nmeta) && isNum(nmeta.at) ? nmeta.at : null };
    }
    // Giai đoạn dựng mốc bắt đầu lại khi khởi động (SPEC 12.8, HOPDONG 8b): (a) chưa từng có tin nào Telegram nhận thành công,
    // hoặc (b) gói danh sách gần nhất đã lưu cũ hơn cfg.baselineRestartGapMs. Phải xét TRƯỚC ân hạn bên dưới (nó đặt lại lastListTs).
    // Lần chạy đầu thật (!initialized) đã tự dựng mốc nên không cần cờ. Policy xóa cờ ở đầu decide.
    if (S.global.initialized === true) {
      var lastLt = S.global.lastListTs;
      var listOld = !isNum(lastLt) || now() - lastLt > cfg.baselineRestartGapMs;
      if (!S.tgEverOk || listOld) S.global.baselineRestart = true;
    }
    // Ân hạn khi khởi động: không báo "macro dừng" chỉ vì máy tắt lâu.
    if (S.global.lastListTs !== null && S.global.lastListTs !== undefined && S.global.lastListTs < now()) S.global.lastListTs = now();
    var prevLists = {};
    var lastSig = null;
    var dirty = false, lastSave = -Infinity;
    var dk = {}, lastWrite = {}, lastJson = {};
    function mk() { for (var i = 0; i < arguments.length; i++) dk[arguments[i]] = true; dirty = true; }
    var missCount = {};
    var evCache = {};
    var isFollower = false;            // RS1-04: tab không giữ khóa lãnh đạo thì không gửi và không ghi đè trạng thái gửi tin của tab lãnh đạo
    var timers = { tick: null, poll: null }, running = false;
    var pend = null, pendTimer = null;
    if (relayOn) dropOldLevels();       // rc21 (C58a): kho cũ có thể còn mục / bảng của cấp thấp hơn cấp đang giữ (bị touchSeen làm mới ts từ rc11): dọn ngay khi tải

    // ------------------------------------------------------------------ truyền tin
    // Trạng thái token sai/bị thu hồi (SPEC 12.9) dùng chung cho hàng đợi gửi và bộ nhận lệnh: một nhịp thử, một dòng console.
    var auth = Telegram.createAuth({ cfg: cfg, log: log });
    function noteTgOk() {
      if (S.tgEverOk) return;
      S.tgEverOk = true; mk('tgEverOk');
      flush(true);
    }
    var queue = Telegram.createQueue({
      transport: transport, now: now, setTimer: setTimer, cfg: cfg, log: log, auth: auth,
      render: opts.render || (M.Format && typeof M.Format.render === 'function' ? function (card, c) { return M.Format.render(agedCard(liveButtons(card)), c); } : undefined),
      canSend: function () { if (!running) return true; var l = poller.lead(); isFollower = !l; return l; },
      onResult: function (evt) {
        try {
          if (evt.kind === 'sent' || evt.kind === 'edited') noteTgOk();
          if (typeof evt.botUser === 'string' && evt.botUser !== S.botName) { S.botName = evt.botUser; mk('botName'); }
          // C18: ghi nhớ thẻ mà tin THẬT SỰ đang mang (chỉ khi Telegram đã nhận); lệnh sửa không tới được thì bỏ thẻ đang chờ
          if (isObj(evt.action) && (evt.action.type === 'SEND' || evt.action.type === 'EDIT')) {
            var ea = evt.action;
            if (evt.kind === 'sent') { rememberCard(evt.msgId, ea.card); if (ea.type === 'EDIT') dropPending(ea.msgId, ea.card, true); }
            else if (evt.kind === 'edited' && ea.type === 'EDIT') {
              if (evt.notFound === true) { delete cardOf[ea.msgId]; dropPending(ea.msgId, ea.card, true); }
              else { rememberCard(ea.msgId, ea.card); dropPending(ea.msgId, ea.card, false); }
            } else if (evt.kind === 'failed' && ea.type === 'EDIT') dropPending(ea.msgId, ea.card, false);
          }
          lostResult(evt);       // rc26 (C70 bước 6): kết quả của chính tin tổng «đã bỏ N tin»
          if (evt.kind === 'sent') {
            var oldBoard = S.global && S.global.board ? S.global.board.msgId : null;
            var r = Policy.applyResultAll(S.states, S.global, evt.key, evt.msgId);
            S.states = r.state; S.global = r.global; mk('states', 'global');
            // RS1-09: bàn phím chỉ được coi là đã gửi khi tin đã tới nơi
            if (typeof evt.key === 'string' && evt.key.indexOf('G:kbd:') === 0 && S.global.keyboardVersion !== cfg.keyboardVersion) S.global.keyboardVersion = cfg.keyboardVersion;
            if (typeof evt.key === 'string' && (evt.key === 'BOARD' || evt.key.indexOf('G:brd:') === 0) && evt.msgId !== pinned) pin(evt.msgId, oldBoard);
            flush(false, ['states', 'global', 'botName']);        // RS1-03: id tin vừa gửi phải vào kho ngay (tải lại trang không gửi trùng)
          } else if (evt.kind === 'failed' && evt.action && evt.action.type === 'SEND') {
            var r2 = Policy.applyResultAll(S.states, S.global, evt.action.key, null);
            S.states = r2.state; S.global = r2.global; mk('states', 'global');
            if (evt.reason !== 'overflow' && evt.reason !== 'stale') log('gửi thất bại: ' + (evt.reason || ''));
            if (evt.reason === 'expired' || evt.reason === 'overflow') lostSend(evt.action, evt.reason);       // rc26 (C70): hoàn dấu «đã nhắc» hoặc đếm tin đã bỏ
          }
          // rc9: kết quả gửi tin săn / ra-đa / sự cố trinh sát (msgId null = gửi thất bại)
          if (relayOn) {
            var rkey = evt.kind === 'sent' ? evt.key : (evt.kind === 'failed' && evt.action && evt.action.type === 'SEND' ? evt.action.key : null);
            if (typeof rkey === 'string' && /^(A:hunt:|A:rad:|G:sct:)/.test(rkey)) {
              var hr = Hunt.applyResult({ hunt: S.hunt, scoutMon: S.scoutMon }, rkey, evt.kind === 'sent' ? evt.msgId : null);
              S.hunt = hr.hunt; S.scoutMon = hr.scoutMon; mk('hunt', 'scoutMon');
              relayFlush(['hunt', 'scoutMon']);
            }
          }
          // rc26 (C70 bước 6): Telegram vừa nhận một lời gọi thật (gửi hoặc sửa) mà đang có tin đã bỏ chưa báo: xếp MỘT tin tổng
          if (evt.kind === 'sent' || (evt.kind === 'edited' && evt.unchanged !== true)) lostFlush();
        } catch (e) { log('onResult lỗi: ' + (e && e.message)); }
      },
      onError: function (evt) { log('telegram: ' + (evt && evt.kind) + (evt && evt.streak ? ' x' + evt.streak : '')); }
    });

    function pin(msgId, oldBoard) {
      var old = isNum(pinned) ? pinned : (isNum(oldBoard) ? oldBoard : null);
      pinned = msgId;
      try {
        var p = { chat_id: cfg.chatId, message_id: msgId, disable_notification: true };
        Promise.resolve(transport('pinChatMessage', p)).then(function (res) {
          if (res && res.ok === false) log('ghim lỗi: ' + (res.error_code || '?'));
        }, function () { log('ghim lỗi mạng'); });
      } catch (e) { /* bỏ qua */ }
      // RS1-08: bảng ghim cũ không còn ai sửa → xóa (xóa tin ghim cũng bỏ ghim)
      if (isNum(old) && old !== msgId) { try { queue.enqueue({ type: 'DELETE', msgId: old }); } catch (e2) { /* bỏ qua */ } }
    }
    // rc26 (C70, C1): một SEND bị hàng đợi bỏ vì Telegram không tới được quá hạn giữ ('expired') hoặc vì hàng đợi chạm trần ('overflow').
    //  - Hoàn được dấu «đã nhắc» thì hoàn, để lần đánh giá sau phát lại: NEAR (bỏ nr và mốc của ĐÚNG cấp đó), PRE (bỏ pre của đúng cấp đó).
    //    Thẻ mức, thẻ săn, bảng ghim, tin tổng hợp, sức khỏe, sự cố trinh sát: nơi phát tự soạn lại (Policy.applyResultAll / Hunt.applyResult ở onResult).
    //  - Không hoàn được (AW đầy, ra-đa, thẻ một lần của AW đang cọc, JUMP, GONE, ứng viên mới, tin tổng chuông, trả lời lệnh, tin chữ tự động): ghi log và đếm vào `lost`.
    // Tin bị Telegram từ chối (4xx) hoặc không dựng được KHÔNG đi qua đây: phát lại sẽ lại hỏng.
    // `lost` = các tin đã bỏ CHƯA báo cho User: n (tổng), replies (số trả lời lệnh, chỉ đếm), firstAt (lúc soạn tin cũ nhất), items (mỗi tin khác một mục { at, line },
    // line = dòng đầu của chính tin đó, bỏ thẻ định dạng, kèm tên AW và số thẻ; giữ tối đa LOST_KEEP mục cũ nhất). Chỉ trong bộ nhớ (hàng đợi cũng chỉ trong bộ nhớ).
    var LOST_KEEP = 40;
    var lost = { n: 0, replies: 0, firstAt: null, items: [] };
    function lostKindOf(key) {
      if (/^G:(?:cmd|note|slp):/.test(key)) return 'reply';       // G:kbd (bàn phím lệnh) không đếm: hàng đợi không cho nó hết hạn; nếu bị bỏ vì đầy hàng thì lần tải trang sau gửi lại
      if (/^A:(?:res|rad|brc|early|opp|open):/.test(key) || /^G:(?:wjump|wgone|wcand|bell|txt|hfull|wfull):/.test(key)) return 'once';       // rc26 (C68): hfull, wfull = tin «AW đã đầy»
      return null;       // khóa của nơi phát tự soạn lại, hoặc khóa lạ: không đếm
    }
    // Dòng của một tin đã bỏ trong tin tổng (HTML đã thoát, không còn thẻ): «<dòng đầu của tin> · <tên AW> · <#số hoặc W số>»; tin không gắn với AW thì chỉ có dòng đầu.
    function lostLine(card) {
      try {
        var L = String(M.Format.render(card, cfg).text).split('\n'), strip = function (s) { return String(s).replace(/<[^>]*>/g, '').trim(); };
        var line = strip(L[0]);
        if (!line) return null;
        if (isObj(card.aw)) {
          var l2 = L.length > 1 ? strip(L[1]) : '';
          if (l2.indexOf('🏛 ') === 0) { l2 = l2.slice(3).replace(/ · cấp \d+$/, '').trim(); if (l2) line += ' · ' + l2; }
          if (isNum(card.aw.w)) line += ' · W' + card.aw.w; else if (isNum(card.aw.idx)) line += ' · #' + card.aw.idx;
        }
        return line;
      } catch (e) { return null; }
    }
    function lostSend(action, reason) {
      var key = typeof action.key === 'string' ? action.key : '', card = isObj(action.card) ? action.card : {};
      try {
        if (wishOn && key.indexOf('G:wnear:') === 0) {
          var un = isObj(card.aw) && isObj(card.snap) ? Wish.unNotify(S.wish, card.kbOpt, { b: card.aw.b, Q: card.snap.Q }) : null;
          if (un && un.changed) { wishSave(un.w, true); log('wishlist: tin «còn thiếu» không gửi được (' + reason + '): đã bỏ dấu, bảng kế tiếp trong vùng sẽ nhắc lại'); }
          return;
        }
        if (wishOn && key.indexOf('G:wpre:') === 0) {
          var up = isObj(card.snap) ? Wish.unPre(S.wish, card.kbOpt, card.snap.Q) : null;
          if (up && up.changed) { wishSave(up.w, true); log('wishlist: tin «sắp mở» không gửi được (' + reason + '): đã bỏ dấu, lần tính sau sẽ gửi lại'); }
          return;
        }
      } catch (e) { log('hoàn dấu tin wishlist lỗi: ' + (e && e.message)); return; }
      var kind = lostKindOf(key);
      if (kind === null) return;
      var at = isNum(card.now) ? card.now : now();
      lost.n++;
      if (lost.firstAt === null || at < lost.firstAt) lost.firstAt = at;
      if (kind === 'reply') lost.replies++;
      else if (lost.items.length < LOST_KEEP) { var ln = lostLine(card); lost.items.push({ at: at, line: ln }); }
      log('tin đã bỏ (' + reason + '), không phát lại được: ' + key.split(':').slice(0, 2).join(':') + ' · tổng đã bỏ chưa báo: ' + lost.n);
    }
    // rc26 (C70 bước 6; User duyệt mẫu B 30/11): tin tổng «📭 Đã bỏ N tin vì mất kết nối Telegram» (chữ ở Format.lostSummary), không chuông, khóa G:lost:<t>.
    // Xếp khi Telegram vừa nhận một lời gọi thật (onResult) mà `lost` có tin; mỗi lúc chỉ MỘT tin tổng nằm hàng đợi (lostPending giữ số liệu của nó).
    // Tin tổng tới nơi: xong. Chính nó bị bỏ vì quá hạn / đầy hàng: gộp số liệu trở lại `lost`, lần Telegram nhận kế tiếp báo lại. Bị Telegram từ chối hoặc không dựng được: bỏ, có log.
    var lostPending = null;
    function lostFlush() {
      if (lost.n === 0 || lostPending !== null || !(M.Format && typeof M.Format.lostSummary === 'function')) return;
      var t = now(), d = lost;
      lost = { n: 0, replies: 0, firstAt: null, items: [] };
      var key = 'G:lost:' + t;
      lostPending = { key: key, d: d };
      queueText(M.Format.lostSummary({ n: d.n, from: d.firstAt, to: t, items: d.items, replies: d.replies }, cfg), true, key);
    }
    function lostResult(evt) {
      if (lostPending === null) return;
      var key = evt.kind === 'sent' ? evt.key : (evt.kind === 'failed' && isObj(evt.action) ? evt.action.key : null);
      if (key !== lostPending.key) return;
      var d = lostPending.d;
      lostPending = null;
      if (evt.kind === 'sent') return;
      if (evt.reason !== 'expired' && evt.reason !== 'overflow') { log('tin tổng «đã bỏ ' + d.n + ' tin» không gửi được (' + (evt.reason || '') + '): bỏ'); return; }
      var firstAt = lost.firstAt === null ? d.firstAt : (d.firstAt === null ? lost.firstAt : Math.min(d.firstAt, lost.firstAt));
      lost = { n: d.n + lost.n, replies: d.replies + lost.replies, firstAt: firstAt, items: d.items.concat(lost.items).slice(0, LOST_KEEP) };
    }
    // rc26 (C71, V1): chữ có sẵn đi qua hàng đợi như một thẻ TEXT (không nút, không chuông): có nhịp gửi, gặp 429 / lỗi mạng thì gửi lại, Telegram từ chối thì có log.
    // Dùng cho tin TỰ ĐỘNG (khóa G:txt:<t>:<n>, tin một lần) và tin tổng «đã bỏ N tin» (key cho sẵn). Trả lời lệnh KHÔNG đi đường này (sendText).
    var textSeq = 0;
    function queueText(text, html, key) {
      if (typeof text !== 'string' || text.trim() === '') { log('tin chữ rỗng, không gửi'); return; }
      var t = now();
      enqueue([{ type: 'SEND', key: typeof key === 'string' ? key : 'G:txt:' + t + ':' + (++textSeq), layer: 'L1', sound: false,
        card: { v: 1, type: 'TEXT', layer: 'L1', now: t, aw: null, buttons: [], text: String(text), html: html === true } }]);
    }
    // rc26 (C71 bước 3, V1): TRẢ LỜI LỆNH vẫn gửi thẳng, không qua hàng đợi (đo 30/11: đưa vào hàng đợi làm 32 ca test cũ phải đổi kỳ vọng, quá ngưỡng 30 của kế hoạch),
    // nhưng nay kiểm kết quả: 429 thì chờ retry_after rồi gửi lại, tối đa 3 lần; Telegram từ chối kiểu khác thì ghi log có mã lỗi; lỗi mạng ghi log như cũ.
    // Tin TỰ ĐỘNG không dùng hàm này nữa (queueText).
    function sendText(text, html, tryN) {
      try {
        var p = { chat_id: cfg.chatId, text: text, disable_notification: true };
        if (html === true) p.parse_mode = 'HTML';       // rc20: chỉ các câu trả lời wishlist có định dạng (opt_reset, opt_notice, opt_state); mọi tin khác vẫn chữ thường
        if (cfg.topicId !== undefined && cfg.topicId !== null && cfg.topicId !== '') p.message_thread_id = cfg.topicId;
        Promise.resolve(transport('sendMessage', p)).then(function (res) {
          if (isObj(res) && res.ok === true) return;
          var code = isObj(res) ? res.error_code : undefined, n = isNum(tryN) ? tryN : 0;
          if (code === 429 && n < 3) {
            var ra = isObj(res.parameters) && isNum(res.parameters.retry_after) ? res.parameters.retry_after : 1;
            ra = Math.min(Math.max(ra, 1), Math.floor(cfg.tgMaxWaitMs / 1000));
            setTimer(function () { sendText(text, html, n + 1); }, ra * 1000);
            return;
          }
          log('trả lời lệnh bị Telegram từ chối: ' + (code === undefined ? 'không có mã' : code) + (isObj(res) && typeof res.description === 'string' ? ' ' + Telegram.redact(res.description) : ''));
        }, function () { log('trả lời lệnh lỗi mạng'); });
      } catch (e) { log('trả lời lệnh lỗi: ' + (e && e.message)); }
    }
    // C18: script nhớ (chỉ trong bộ nhớ) thẻ mới nhất của từng tin có nút: cardOf[msgId]. Khi người dùng bấm nút, bàn phím mới của tin đó được dựng lại
    // từ thẻ này + trạng thái hiện hành, không dựa vào bản chụp bàn phím Telegram gửi kèm lượt bấm (bản chụp có thể đã cũ).
    // cardOf = thẻ Telegram đã nhận (qua onResult); pendingCard = thẻ của lệnh sửa (EDIT) đang trong hàng đợi, dùng trước cho tới khi biết kết quả.
    var cardOf = {}, pendingCard = {}, cardN = 0;
    function hasButtons(card) { return isObj(card) && isObj(card.aw) && Array.isArray(card.buttons) && card.buttons.length > 0; }
    function rememberCard(msgId, card) {
      if (msgId === undefined || msgId === null) return;
      if (!hasButtons(card)) { delete cardOf[msgId]; return; }
      if (++cardN > 600) { cardOf = {}; pendingCard = {}; cardN = 0; }
      cardOf[msgId] = card;
    }
    // bỏ thẻ đang chờ của một tin: chỉ khi đó đúng là thẻ của lệnh vừa có kết quả (lệnh sửa mới hơn có thể đã thay nó), hoặc force
    function dropPending(msgId, card, force) {
      if (msgId === undefined || msgId === null || !Object.prototype.hasOwnProperty.call(pendingCard, msgId)) return;
      if (force || pendingCard[msgId] === card) delete pendingCard[msgId];
    }
    // thẻ dùng để dựng nút cho một tin: lệnh sửa đang chờ (nếu có) rồi mới tới thẻ đã được nhận; null = không biết
    function cardFor(msgId) {
      if (Object.prototype.hasOwnProperty.call(pendingCard, msgId)) return hasButtons(pendingCard[msgId]) ? pendingCard[msgId] : null;
      return Object.prototype.hasOwnProperty.call(cardOf, msgId) ? cardOf[msgId] : null;
    }
    function enqueue(actions) {
      if (relayOn) { try { actions = capBells(actions); } catch (eCap) { log('trần chuông lỗi: ' + (eCap && eCap.message)); } }
      for (var i = 0; i < (actions || []).length; i++) {
        try {
          var a = actions[i];
          if (a && isObj(a.card)) { var cw = noteTagCard(wishTagCard(a.card)); if (cw !== a.card) a = assign({}, a, { card: cw }); }       // rc15: số W của người trong wishlist thay số # của AW
          if (a && a.type === 'EDIT' && a.msgId !== undefined && a.msgId !== null) {
            if (++cardN > 600) { cardOf = {}; pendingCard = {}; cardN = 0; }
            pendingCard[a.msgId] = a.card;
          }
          queue.enqueue(a);
        } catch (e) { log('enqueue lỗi: ' + (e && e.message)); }
      }
    }
    // rc26 (C70 bước 4, Q6): tuổi dữ liệu trên thẻ tính tới LÚC GỬI. Thẻ ghi dataAgeSec lúc soạn (card.now); mỗi lần hàng đợi dựng chữ (kể cả lần gửi lại)
    // cộng thêm thời gian thẻ đã nằm chờ. Không sửa thẻ gốc.
    function agedCard(card) {
      try {
        if (!isObj(card) || !isNum(card.dataAgeSec) || !isNum(card.now)) return card;
        var waited = Math.floor((now() - card.now) / 1000);
        if (!(waited > 0)) return card;
        return assign({}, card, { dataAgeSec: card.dataAgeSec + waited });
      } catch (e) { return card; }
    }
    // Bàn phím của một thẻ theo trạng thái hiện hành (null khi thẻ không có nút).
    function keyboardNow(card) {
      try {
        var r = M.Format.render(liveButtons(card), cfg);
        return r && isObj(r.keyboard) && Array.isArray(r.keyboard.inline_keyboard) && r.keyboard.inline_keyboard.length ? r.keyboard : null;
      } catch (e) { return null; }
    }
    // C18 (KL-C8 T1/T4): nút được dựng theo trạng thái của AW LÚC GỬI, không theo lúc thẻ được tạo (thẻ có thể nằm trong hàng đợi vài giây).
    // Chỉ thay các mục ack/mute/drop của card.btnState; không sửa thẻ gốc.
    function liveButtons(card) {
      try {
        if (!isObj(card) || !isObj(card.aw) || typeof card.aw.awKey !== 'string' || !Array.isArray(card.buttons) || !card.buttons.length) return card;
        var st = S.states[card.aw.awKey];
        if (!isObj(st)) return card;
        var t = now(), bs = {}, old = isObj(card.btnState) ? card.btnState : {}, c2 = {}, k;
        if (isNum(old.re)) bs.re = old.re;
        if (isNum(st.ackedAt)) bs.ack = st.ackedAt;
        if (isNum(st.mutedUntil) && st.mutedUntil > t) bs.mute = st.mutedUntil;
        if (st.conceded === true) bs.drop = true;
        for (k in card) if (Object.prototype.hasOwnProperty.call(card, k)) c2[k] = card[k];
        c2.btnState = bs;
        return c2;
      } catch (e) { return card; }
    }

    // ------------------------------------------------------------------ dữ liệu
    function idxOf(awKey) {
      var m = S.awIndex.map;
      if (!isNum(m[awKey])) { m[awKey] = S.awIndex.next; S.awIndex.next += 1; mk('awIndex'); }
      return m[awKey];
    }

    function buildFacts(transient, presence) {
      transient = transient || { listDiff: {}, snapNew: {}, boardDiff: {}, prevSnapTs: {} };
      var t = now();
      var pres = presence || S.global.presence;
      var gs = Hazard.globalStats(S.histories, hazCfg);
      var out = [];
      for (var k in S.lists) {
        var list = S.lists[k], snap = S.snaps[k] || null;
        var st = S.states[k];
        var awClass = Policy.classifyAw(snap, null, st ? st.override : null, cfg);
        var floor = awClass === 'QUIET' ? cfg.burstFloorQuietKp : cfg.burstFloorThreadKp;
        var hz = Hazard.assess(S.histories[k] || [], list.R, pres, t, assign({}, hazCfg, { burstFloorKp: floor }), gs);
        var nm = Names.nameOf(list.rawAwId);
        var fresh = !!(snap && snap.T === list.T && snap.me && snap.me.kp === list.m);
        var input = null, ev = null, engineCfg = null;
        if (snap) {
          // ev cho MỌI AW có snap (SPEC 11.8): bảng cũ vẫn cần ev để tính mức và `carry`; hazard tính từ danh sách hiện tại
          var windows = list.R <= cfg.windowsMaxR;
          var ek = snap.ts + '|' + hz.regime + '|' + windows;
          var ec = evCache[k];
          if (ec && ec.key === ek) { input = ec.input; engineCfg = ec.engineCfg; ev = ec.ev; }
          else {
            input = Parse.toEngineInput(snap);
            engineCfg = assign({}, engCfg, { windows: windows });
            ev = input ? evaluateMemo(input, hz.regime, engineCfg) : null;
            evCache[k] = { key: ek, input: input, engineCfg: engineCfg, ev: ev };
          }
        }
        var fx = {
          awKey: k, idx: idxOf(k), ownerName: list.ownerName, rawAwId: list.rawAwId,
          awName: nm.name, awShort: nm.short, level: isNum(snap && snap.level) ? snap.level : nm.level,
          list: list, listDiff: transient.listDiff[k] || null,
          snap: snap, snapIsNew: !!transient.snapNew[k], boardDiff: transient.boardDiff[k] || null,
          hazard: hz, ev: ev, fresh: fresh,
          prevList: prevLists[k] || null, prevSnapTs: isNum(transient.prevSnapTs[k]) ? transient.prevSnapTs[k] : null,
          inventory: S.inventory, awClass: awClass, input: input, engineCfg: engineCfg
        };
        if (relayOn && snap) relayFacts(fx, k, snap, input, fresh);
        out.push(fx);
      }
      return out;
    }
    // rc9 (Y5): facts thêm khi relayOn: f.src, f.watched; f.entry và f.coal chỉ khi bảng khớp danh sách (fresh). Đệm theo bảng + hồ sơ kẻ cướp.
    var entryCache = {}, entryStateMap = {}, entryGainMap = {};
    function rivalSig() { return S.rival && Array.isArray(S.rival.strikes) ? S.rival.strikes.length + ':' + (S.rival.strikes.length ? S.rival.strikes[S.rival.strikes.length - 1].ts : 0) : '0'; }
    function relayFacts(fx, k, snap, input, fresh) {
      try {
        fx.src = snap.src === 'scout' ? 'scout' : 'game';
        var pk = Hunt.awParts(k, fx.rawAwId);
        fx.watched = !!(pk && S.watch[pk.key] && S.watch[pk.key].p === 1);
        if (!fresh) { delete entryStateMap[k]; delete entryGainMap[k]; return; }
        var ck = [snap.ts, snap.T, snap.me ? snap.me.kp : 0, rivalSig(), cfg.tier || '', input ? 1 : 0].join('|');
        var ec = entryCache[k];
        if (!ec || ec.key !== ck) {
          ec = entryCache[k] = { key: ck, entry: Hunt.makeEntry(snap, snap.me ? snap.me.kp : 0, S.rival, hcfg()), coal: input ? Hunt.coalitionOf(input) : null };
        }
        if (ec.entry) {
          fx.entry = ec.entry; entryStateMap[k] = ec.entry.state;
          var epl = ec.entry.tier === 'lock' ? ec.entry.lockNow : ec.entry.shield;          // phương án của tầng đang chọn (như AWHunt.planOf)
          if (isObj(epl) && isNum(epl.gain)) entryGainMap[k] = epl.gain; else delete entryGainMap[k];
        } else { delete entryStateMap[k]; delete entryGainMap[k]; }
        if (ec.coal) fx.coal = ec.coal;
      } catch (e) { log('relayFacts lỗi: ' + (e && e.message)); }
    }

    function run(transient) {
      var t = now();
      var facts = buildFacts(transient);
      if (relayOn) cfg.huntBoard = Hunt.boardHunt(S.hunt, S.watch, t, hcfg(), nameFn);
      cfg.quietKeys = wishOn ? myOffQuietKeys() : null;        // rc24: /myaw off: im thẻ của AW bị bỏ
      var r = Policy.decide(S.states, facts, S.global, t, cfg);
      S.states = r.state; S.global = r.global;
      enqueue(r.actions);
      var b = Policy.board(S.states, facts, S.global, t, cfg);
      S.global = b.global;
      enqueue(b.actions);
      mk('states', 'global');
    }

    function emptyTransient() { return { listDiff: {}, snapNew: {}, boardDiff: {}, prevSnapTs: {} }; }

    // Gom các gói đến sát nhau (cfg.decideDebounceMs) vào MỘT lần decide, để quy tắc gộp DIGEST thấy nhiều AW cùng nhịp.
    // pend lưu trạng thái TRƯỚC gói đầu tiên của mỗi AW trong cửa sổ; khi chạy mới tính diff từ đó tới trạng thái hiện tại.
    function schedule() {
      if (pendTimer !== null) return;
      if (!(cfg.decideDebounceMs > 0)) { runPending(); return; }
      pendTimer = setTimer(function () { pendTimer = null; try { runPending(); } catch (e) { log('decide lỗi: ' + (e && e.message)); } }, cfg.decideDebounceMs);
    }
    function runPending() {
      if (!pend) return;
      var p = pend; pend = null;
      var tr = emptyTransient(), k;
      for (k in p.listPrev) {
        if (!S.lists[k]) continue;
        if (p.listPrev[k]) { prevLists[k] = p.listPrev[k]; var d = Diff.diffContrib(p.listPrev[k], S.lists[k]); if (d) tr.listDiff[k] = d; }
      }
      for (k in p.snapPrev) {
        if (!S.snaps[k]) continue;
        tr.snapNew[k] = true;
        var ps = p.snapPrev[k];
        if (ps) { tr.prevSnapTs[k] = ps.ts; var bd = Diff.diffDetail(ps, S.snaps[k], cfg); if (bd) tr.boardDiff[k] = bd; }
      }
      run(tr);
    }
    function notePending() { if (!pend) pend = { listPrev: {}, snapPrev: {} }; return pend; }

    function onList(rd) {
      var t = now();
      var items = Parse.parseContributions(rd, t, cfg);
      if (!Array.isArray(items)) return;
      S.global = Policy.noteListPacket(S.global, t);
      var same = false, sig = null;
      try { sig = JSON.stringify(rd); same = sig === lastSig; } catch (e) { same = false; }
      var i, k;
      for (i = 0; i < items.length; i++) {
        k = items[i].awKey;
        S.histories[k] = Hazard.appendSample(S.histories[k] || [], { ts: t, T: items[i].T, Q: items[i].Q, m: items[i].m }, hazCfg);
      }
      mk('histories', 'global');
      if (same) return;
      lastSig = sig;
      var pn = notePending();
      var next = {};
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        k = it.awKey;
        idxOf(k);
        if (!(k in pn.listPrev)) pn.listPrev[k] = S.lists[k] || null;
        next[k] = it;
        missCount[k] = 0;
      }
      // AW vắng ở gói này: chỉ coi là biến mất khi vắng ở cfg.vanishConfirmPackets gói KHÁC nội dung liên tiếp (SPEC 11.8);
      // trong lúc chờ giữ nguyên bản ghi cũ.
      for (k in S.lists) {
        if (next[k]) continue;
        if (isObj(S.lists[k]) && S.lists[k].tmp === true) { next[k] = S.lists[k]; continue; }       // rc22 (C59a): mục list TẠM dựng từ bảng có tài khoản chính: danh sách thật vắng nó không làm nó mất (xem snapStaked)
        missCount[k] = (missCount[k] || 0) + 1;
        if (missCount[k] < cfg.vanishConfirmPackets) next[k] = S.lists[k]; else delete missCount[k];
      }
      S.lists = next;
      mk('lists', 'histories', 'global');
      if (relayOn) { try { relayAfterList(t, items); } catch (eRl) { log('relayAfterList lỗi: ' + (eRl && eRl.message)); } }
      schedule();
    }

    function onSnap(rd, o) {
      if (relayOn) return onSnapRelay(rd, o);
      if (S.profile.playerId === null || S.profile.playerId === undefined) return;
      var t = now();
      var snap = Parse.parseDetail(rd, S.profile.playerId, t, cfg);
      if (!snap) return;
      var k = snap.awKey;
      // Bảng điểm của chính tôi (CHỦ NHÀ là tôi): bỏ hoàn toàn, không lưu, không facts, không thẻ.
      if (snap.ownerId === S.profile.playerId) return;
      // AW không có trong danh sách đóng góp mới nhất (tôi mở xem AW chưa cọc): chỉ lưu tạm cho chức năng dò sau này.
      if (!S.lists[k]) {
        S.probeSnaps[k] = snap;
        var pk = Object.keys(S.probeSnaps);
        if (pk.length > cfg.probeMax) {
          pk.sort(function (a, b) { return S.probeSnaps[a].ts - S.probeSnaps[b].ts; });
          for (var q = 0; q < pk.length - cfg.probeMax; q++) delete S.probeSnaps[pk[q]];
        }
        mk('probeSnaps');
        return;
      }
      var prev = S.snaps[k] || null;
      S.snaps[k] = snap;
      idxOf(k);
      var pn = notePending();
      if (!(k in pn.snapPrev)) pn.snapPrev[k] = prev;
      mk('snaps');
      schedule();
    }

    // SPEC 13.4: gộp gói mảnh rune vào S.runes (khóa thiếu giữ số cũ; broken/brokenCap mới nếu là số)
    function mergeRunes(parsed) {
      if (!parsed) return;
      var old = isObj(S.runes) ? S.runes : { shards: {}, broken: null, brokenCap: null };
      S.runes = {
        shards: assign({}, isObj(old.shards) ? old.shards : {}, parsed.shards),
        broken: isNum(parsed.broken) ? parsed.broken : (isNum(old.broken) ? old.broken : null),
        brokenCap: isNum(parsed.brokenCap) ? parsed.brokenCap : (isNum(old.brokenCap) ? old.brokenCap : null),
        ts: now()
      };
      mk('runes');
    }

    function onXhr(requestClass, requestMethod, responseData) {
      try {
        if (requestClass === 'StartupService' && requestMethod === 'getData') {
          var p = Parse.parseProfile(responseData);
          if (p && p.playerId !== S.profile.playerId) { S.profile = { playerId: p.playerId }; mk('profile'); }
          mergeRunes(Parse.parseResources(responseData, 'startup'));
          if (relayOn) { try { relayDrainHeld(); } catch (eHd) { log('relayDrainHeld lỗi: ' + (eHd && eHd.message)); } }
        } else if (requestClass === 'CityResourcesService' && requestMethod === 'getResources') {
          mergeRunes(Parse.parseResources(responseData, 'resources'));
        } else if (requestClass === 'InventoryService' && requestMethod === 'updateItems') {
          var inv = Parse.parseInventory(responseData);
          if (inv) {
            var merged = assign({}, S.inventory || {}, inv);
            S.inventory = merged; S.global.inventory = merged; mk('inventory', 'global');
          }
        } else if (requestClass === 'AncientWonderService' && requestMethod === 'getContributions') {
          onList(responseData);
        } else if (requestClass === 'AncientWonderService' && requestMethod === 'getOtherPlayerAncientWonders') {
          onSnap(responseData);
        }
        if (dirty && now() - lastSave >= SAVE_MIN_MS) flush();
      } catch (e) {
        log('lỗi xử lý ' + requestClass + '.' + requestMethod + ': ' + (e && e.message));
      }
    }
    // data = JSON đã parse của một phản hồi: mảng ServerResponseVO (hoặc một VO)
    function onResponse(data) {
      var list = Array.isArray(data) ? data : [data];
      for (var i = 0; i < list.length; i++) {
        var vo = list[i];
        if (!isObj(vo) || typeof vo.requestClass !== 'string') continue;
        onXhr(vo.requestClass, vo.requestMethod, vo.responseData);
      }
    }

    // ================================================================== rc9: nối kênh nối, săn, ra-đa, tình trạng trinh sát (chỉ khi relayOn)
    var radSeq = 0, everStarted = false;
    var heldBoards = {}, heldN = 0;                 // bảng trinh sát tới khi chưa có playerId: giữ bảng mới nhất mỗi tên
    var skewSamples = [];                           // (giờ cục bộ lúc nhận nút scout) - scout.ts; trung vị = độ lệch đồng hồ
    var scoutSampleAt = {};                         // hazard: mốc mẫu trinh sát gần nhất mỗi AW (bộ nhớ)
    var relayLead = false, relayListeners = null, relayWatchers = {}, pollMode = {}, lastH = {}, scoutNode = null, lastScoutTs = null;
    var wantSig = null, wantDirtyAt = null, lastWantAt = null, wantInFlight = false, wantRetryAt = 0, lastWantN = 0, lastItems = [], lastSc = null, lastPl = null, hotMap = {};
    var RELAY_KEYS = wishOn ? ['hunt', 'rival', 'scoutMon', 'watch', 'known', 'bell', 'wish', 'notes', 'noteMeta'] : ['hunt', 'rival', 'scoutMon', 'watch', 'known', 'bell'];
    var BRANCHES = ['boards', 'boards1'];

    function hcfg(extra) {
      var o = assign({}, isObj(cfg.hunt) ? cfg.hunt : null, { minSoundGapMs: cfg.minSoundGapMs });
      if (cfg.tier === 'lock' || cfg.tier === 'shield') o.tier = cfg.tier;
      if (wishOn && isObj(S.wish)) {      // rc12: wishlist không có trần cố định => các trần của phần săn nới theo số người (mỗi người tối đa một AW yêu thích)
        var wn = Wish.count(S.wish);
        if (wn > 0) { o.huntMax = 200 + wn; o.huntSnapsMax = 150 + wn; o.knownMax = 300 + wn; }
      }
      return extra ? assign(o, extra) : o;
    }
    function wcfg() { return isObj(cfg.wish) ? cfg.wish : null; }

    // ================================================================== rc12: wishlist theo người chơi (chỉ khi wishOn; tab dẫn đầu quyết định)
    var WISH_POLL_MS = 10 * 60000, WISH_BOARD_POLL_MS = 5000, WISH_SHEET_POLL_MS = 20000;
    // rc13: AW đang ở bậc sát / gần vùng / sắp mở mà NỘI DUNG bảng không đổi suốt IDLE_DEMOTE_MS thì chỉ hỏi mỗi IDLE_E_SEC giây (mục bậc 0 có nhịp riêng); bảng đổi là lên lại ngay.
    // boardChgAt["<o>_<b>"] = giờ nội dung bảng đổi lần cuối theo trinh sát (bảng chỉ được ghi lại khi đổi). Chỉ trong bộ nhớ; sau khi tải lại trang, kênh nối giao lại mọi bảng kèm giờ của nó.
    var IDLE_DEMOTE_MS = 30 * 60000, IDLE_E_SEC = 120, boardChgAt = {};
    var wishWatch = {}, wishPollAt = null, wishForce = false;
    function verGte(v, a) {
      var m = /^(\d+)\.(\d+)\.(\d+)/.exec(typeof v === 'string' ? v : '');
      if (!m) return false;
      for (var i = 0; i < 3; i++) { var x = parseInt(m[i + 1], 10); if (x !== a[i]) return x > a[i]; }
      return true;
    }
    function scoutV13() { return isObj(scoutNode) && verGte(scoutNode.ver, [0, 1, 3]); }
    function wishSave(w, hard) { S.wish = w; mk('wish'); if (hard) relayFlush(['wish']); }
    // Một bảng mới (không cũ hơn bản đang giữ) của chủ nhà nằm trong wishlist: cập nhật vòng đời. Trả true nếu đây là AW yêu thích đang canh.
    function wishBoard(rd, snap, t) {
      var pk = Hunt.awParts(snap.awKey, snap.rawAwId);
      if (!pk) return false;
      var ph = isObj(rd) && Array.isArray(rd.ancientWonderPhases) ? rd.ancientWonderPhases[0] : null;
      var r = Wish.onBoard(S.wish, snap.ownerId, { b: pk.b, Q: snap.Q, T: snap.T, lvl: snap.level, own: isObj(snap.owner) ? snap.owner.kp : null, fav: isObj(ph) && ph.isFavourite === true }, t, wcfg());
      if (r.changed) wishSave(r.w, r.ask);
      if (r.ask) wishForce = true;
      return r.isFav;
    }
    // Phiếu người chơi (nút wl): cập nhật vòng đời rồi đưa bảng gọn của AW yêu thích vào đường bảng điểm thường
    function wishSheet(sheet, t, sheetTs) {
      var r = Wish.onSheet(S.wish, sheet, t, sheetTs);
      if (!r.known) return;
      wishSave(r.w, r.changed || r.favChanged);
      if (r.full) { try { wishFull(r.full, t); } catch (eWf) { log('wishlist: tin «AW fav đã đầy» lỗi: ' + (eWf && eWf.message)); } }       // rc26 (C68)
      // same: bảng của phiếu có thể trùng T với bản đang giữ (AW đã nằm trong lịch sử săn từ trước); vẫn phải chạy lại đường săn để áp luật wishlist
      if (r.board) { try { onSnapRelay(r.board.rd, { src: 'scout', srcTs: r.board.ts, name: r.board.key, same: true }); } catch (e) { log('wishlist: bảng của phiếu lỗi: ' + (e && e.message)); } }
      if (r.optReset) {       // rc19: đổi AW yêu thích nên mức riêng tự bỏ → một tin im lặng (HTML từ rc20). rc20: /wishopt notice off thì mức riêng vẫn tự bỏ, chỉ không gửi tin (ghi log một dòng)
        try {
          var orp = Wish.get(S.wish, sheet.o), org = Wish.optOf(S.wish, null);
          if (orp && !Wish.noticeOn(S.wish)) log('wishlist: ' + (isNum(orp.w) ? 'W' + orp.w : String(orp.o)) + ' đổi AW yêu thích, mức riêng đã về mức chung (tin đổi AW fav đang tắt, không gửi)');
          else if (orp) wishReply('opt_reset', { w: orp.w, n: orp.n, o: orp.o, from: nameFn(r.optReset.from).name, to: nameFn(r.optReset.to).name, on: r.optReset.on, oj: r.optReset.oj, gn: org.near, gj: org.jump });
        } catch (eOr) { log('wishlist: tin bỏ mức riêng lỗi: ' + (eOr && eOr.message)); }
      }
      if (r.dropKey) {
        try { wishDrop(r.dropKey); } catch (e2) { log('wishlist: bỏ AW yêu thích cũ lỗi: ' + (e2 && e2.message)); }
        if (r.favChanged) { try { favChangeUnwatch(sheet.o, r.dropKey); } catch (eFu) { log('tự bỏ theo dõi sát (đổi AW fav) lỗi: ' + (eFu && eFu.message)); } }       // rc22 (C59a) L2: SAU wishDrop (wishDrop không đổi: AW đang /watch vẫn được nó giữ mục săn / known lúc này; chỉ khóa S.watch bị bỏ)
      }
      if (r.changed || r.favChanged) { wishForce = wishForce || r.favChanged; relayWant(false); }
    }
    // AW yêu thích CŨ của một người (cờ đã chuyển sang AW khác hoặc đã bỏ): thôi theo dõi nó, để nó không chiếm chỗ «gần vùng» của AW đang cọc.
    // Giữ lại khi: User đã đánh dấu theo dõi sát, đang có tin săn còn sống hoặc đang «vào được» (cơ hội vẫn còn), hoặc là AW đang cọc.
    function wishDrop(key) {
      if (S.watch[key]) return;
      for (var hk in S.hunt) {
        var h = S.hunt[hk];
        if (!isObj(h) || h.o + '_' + h.b !== key) continue;
        if (S.lists[hk] || h.state === 'strike' || (h.msgId !== null && h.msgId !== undefined) || h.pendingKey) return;
        delete S.hunt[hk];
        if (S.huntSnaps[hk]) { delete S.huntSnaps[hk]; mk('huntSnaps'); }
        mk('hunt');
      }
      if (S.known[key]) { delete S.known[key]; mk('known'); }
    }
    // ---- rc22 (C59a) việc 3: tự bỏ /watch (User duyệt luật và ba mẫu tin, work\C57\cards_v5.json; chữ ở Format.wishReply kind watch_off_full / watch_off_fav; HTML, im lặng, không nút).
    //  L1: AW đang /watch (S.watch["<chủ>_<base>"]) mà Monitor thấy CẤP CAO HƠN cấp đang giữ của base đó (bảng cấp mới đọc được, hoặc bảng no-KP của cấp mới) => bỏ khỏi S.watch + MỘT tin
    //      (mẫu A1 nếu AW này là AW fav HIỆN TẠI của một người trong wishlist, ngược lại mẫu A2). Cấp đang giữ = cao nhất trong kho bảng / săn / list / bảng no-KP, hoặc cấp ghi ở S.known; không biết cấp cũ thì KHÔNG bỏ gì.
    //  L2: AW đang /watch là AW fav của một người wishlist mà người đó đổi sang AW fav KHÁC (có AW mới) => bỏ /watch AW cũ + MỘT tin (mẫu B). Người đó mất AW fav mà không có AW mới: không đổi gì.
    //  Mỗi lần bỏ xóa khóa khỏi S.watch (ghi kho ngay, nên tải lại trang không gửi lại), nên L1 và L2 cùng lúc cho cùng AW chỉ ra MỘT tin: sự kiện xử lý trước thắng.
    function isWatching(base) { return isObj(S.watch) && isObj(S.watch[base]) && S.watch[base].p === 1; }
    function heldLevel(pk) {
      var best = baseLevels()[pk.key];
      best = isNum(best) ? best : null;
      var kn = isObj(S.known) ? S.known[pk.key] : null;
      if (isObj(kn)) { var kl = Hunt.levelOfKey(kn.awKey, kn.rawAwId, null); if (kl !== null && (best === null || kl > best)) best = kl; }
      return best;
    }
    function idxForBase(base, lvPref) {       // số thẻ của AW (khóa có cấp = lvPref nếu có, không thì khóa cấp cao nhất đã có số); null nếu AW chưa từng có số
      var m = S.awIndex.map, best = null, bl = -2, k, pk, lv;
      for (k in m) {
        if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
        pk = Hunt.awParts(k, null);
        if (!pk || pk.key !== base) continue;
        lv = Hunt.levelOfKey(k, null, null); lv = lv === null ? -1 : lv;
        if (lvPref !== null && lvPref !== undefined && lv === lvPref) return m[k];
        if (lv > bl || (lv === bl && m[k] > best)) { bl = lv; best = m[k]; }
      }
      return best;
    }
    function dropWatch(base) {
      var w2 = assign({}, S.watch); delete w2[base]; S.watch = w2;
      mk('watch'); relayFlush(['watch']); relayWant(true);       // như /unwatch: kho + ghi ngay + want
    }
    function levelUpWatch(snap) {
      var pk = Hunt.awParts(snap.awKey, snap.rawAwId);
      if (pk) levelUpCheck(pk, lvOfEntry(snap.awKey, snap), snap.rawAwId, snap.ownerName);
    }
    function levelUpCheck(pk, newLv, rawNew, ownerName) {
      if (!relayOn || !actingLeader() || newLv === null || !isWatching(pk.key)) return;
      var old = heldLevel(pk);
      if (old === null || !(newLv > old)) return;
      var idx = idxForBase(pk.key, old);
      if (idx === null) idx = idxForBase(pk.key, null);
      if (idx === null) idx = idxOf(pk.o + '_' + rawNew);
      var wp = wishOn && isObj(S.wish) ? Wish.get(S.wish, pk.o) : null;
      var fav = !!(wp && isObj(wp.fav) && wp.fav.b === pk.b && isNum(wp.w));
      dropWatch(pk.key);
      wishReply('watch_off_full', { w: fav ? wp.w : null, n: fav ? (wp.n || ownerName || '') : (ownerName || ''), idx: idx, aw: nameFn(rawNew).name, from: old, to: newLv });
    }
    function favChangeUnwatch(o, dropKey) {
      if (!wishOn || !actingLeader() || !isWatching(dropKey)) return;
      var p = Wish.get(S.wish, o);
      if (!p || !isObj(p.fav) || typeof p.fav.b !== 'string' || o + '_' + p.fav.b === dropKey) return;       // chưa có AW fav mới: giữ hành vi cũ
      var oldB = dropKey.slice(String(o).length + 1);
      var idx = idxForBase(dropKey, null);
      if (idx === null) idx = idxOf(dropKey);
      dropWatch(dropKey);
      if (!isNum(p.w)) { log('wishlist: người ' + o + ' đổi AW fav, đã bỏ theo dõi sát AW cũ (người này chưa có số W nên không gửi tin)'); return; }
      wishReply('watch_off_fav', { w: p.w, n: p.n || '', from: nameFn(oldB).name, to: nameFn(p.fav.b).name, idx: idx });
    }
    // ---- rc26 (C68): tin «AW đã đầy» (thẻ AWFULL, chữ ở Format buildAwFull; 5 mẫu User duyệt work\C68\cards.json, tin 5472–5476). Khóa G:hfull:<awKey>:<t> và G:wfull:<mã người>:<t>:
    // tin một lần, đi qua hàng đợi (giữ 30 phút khi Telegram không tới được; bị bỏ thì vào tin tổng «đã bỏ N tin»).
    // Bằng chứng ĐẦY là trực tiếp: bảng nhận KP đã đủ (R <= 0, còn bảng xếp hạng cuối) hoặc bảng không còn ở pha nhận KP (relayNoKp). Không đoán từ việc AW vắng khỏi danh sách.
    //  fullHunt  (mẫu A1–A3): AW có tin săn 🎯 còn sống vừa được chốt «gone» vì ĐẦY => thêm MỘT tin mới (tin 🎯 cũ vẫn được sửa tại chỗ như trước rc26).
    //     Bảng cuối (R <= 0) có hàng của tài khoản chính => A1 (hạng, lời, rương; chuông); bảng cuối không có hàng => A3 (im).
    //     Không có bảng cuối: theo bảng nhận KP gần nhất còn giữ: có hàng => A2 (chưa rõ hạng; chuông), không có => A3 (im; tuổi dữ liệu trên chân tin là tuổi của bảng đó).
    //     AW đó là AW fav vừa ghi «đầy» của một người trong wishlist và tài khoản chính không có hàng: KHÔNG gửi A3, tin «AW fav đã đầy» (wishFull) báo thay.
    //  fullStaked (mẫu A2): AW tài khoản chính ĐÃ có KP (đang ở S.lists, policy đang theo) có bảng không còn nhận KP, mà policy sẽ KHÔNG phát thẻ «AW đã đầy» khi nó rời danh sách
    //     (lần thấy gần nhất còn thiếu hơn completeGuessKp: trước rc26 trường hợp này im hẳn) => A2 có chuông, một lần (dấu st.fullTold trong trạng thái policy của AW). AW đang im vì /myaw off: im.
    //  wishFull  (mẫu B1, B2): AW fav của người trong wishlist vừa đầy (Wish.onBoard / onSheet ghi p.fl): MỘT tin có chuông ở phiếu đầu tiên sau đó, để nói được AW fav mới (B1) hay chưa có (B2).
    //     Tin «⚙️ đổi AW fav» (mức riêng tự bỏ) KHÔNG gộp vào đây: vẫn gửi riêng như trước.
    function mutedNow(t) { return isObj(S.global) && isNum(S.global.mutedUntil) && t < S.global.mutedUntil; }
    function fullSend(k, like, me, reward, ageTs, scout, t) {
      var bell = !!me;
      var card = { v: 1, type: 'AWFULL', kind: 'HUNT', layer: bell ? 'L1' : 'L3', now: t, aw: awBlockOf(like), buttons: [], me: me, reward: reward,
        dataAgeSec: isNum(ageTs) ? Math.max(0, Math.floor((t - ageTs) / 1000)) : null, src: scout ? 'scout' : 'macro' };
      enqueue([{ type: 'SEND', key: 'G:hfull:' + k + ':' + t, layer: card.layer, sound: bell && !mutedNow(t), card: card }]);
    }
    function fullHunt(k, h, fin, scout, t) {
      var last = isObj(fin) ? fin : (isObj(S.huntSnaps[k]) ? S.huntSnaps[k] : null);
      var exact = !!last && isNum(last.R) && last.R <= 0;       // bảng đã đủ KP: thứ hạng trên bảng là thứ hạng cuối
      var m0 = last && isObj(last.me) && isNum(last.me.kp) && last.me.kp > 0 ? last.me : null;
      var me = m0 ? (exact && isNum(m0.rank) ? { kp: m0.kp, rank: m0.rank } : { kp: m0.kp }) : null, reward = null;
      var pk = Hunt.awParts(k, h.rawAwId);
      if (!me && wishOn && pk) {
        var wp = Wish.get(S.wish, pk.o);
        if (wp && isObj(wp.fl) && wp.fl.b === pk.b && wp.fl.Q === h.lastQ) return;
      }
      if (me && isNum(me.rank)) {
        if (Array.isArray(last.chests)) { var lr = listRewardOf(last); reward = lr.hasChest ? lr.reward : null; }
        else if (Array.isArray(last.V) && isNum(last.V[me.rank]) && last.V[me.rank] > 0) reward = { value: last.V[me.rank] };
      }
      fullSend(k, { awKey: k, rawAwId: h.rawAwId, ownerName: h.ownerName, level: h.level }, me, reward, last && isNum(last.ts) ? last.ts : h.lastTs, scout, t);
    }
    function fullStaked(k, scout) {
      var st = S.states[k], li = S.lists[k];
      if (!isObj(st) || !isObj(li) || !(isNum(li.m) && li.m > 0) || isNum(st.fullTold) || st.quiet === true) return;
      if (st.completedAt !== null && st.completedAt !== undefined) return;       // policy đã phát thẻ «AW đã đầy»
      if (isObj(st.lastList) && isNum(st.minR) && st.minR <= cfg.completeGuessKp && isObj(st.aw)) return;       // policy sẽ phát thẻ «AW đã đầy (biến mất khỏi danh sách)» khi mục này rời danh sách
      var qk = wishOn ? myOffQuietKeys() : null;
      if (qk && qk[k] === true) return;
      var t = now(), sn = isObj(S.snaps[k]) ? S.snaps[k] : null;
      S.states[k] = assign({}, st, { fullTold: t }); mk('states');
      fullSend(k, { awKey: k, rawAwId: li.rawAwId, ownerName: li.ownerName, level: sn && isNum(sn.level) ? sn.level : Hunt.levelOfKey(k, li.rawAwId, null) }, { kp: li.m }, null,
        sn && isNum(sn.ts) ? sn.ts : li.ts, scout, t);
    }
    function wishFull(d, t) {
      if (!actingLeader()) return;
      var nmOld = nameFn(d.b), w = isNum(d.w) && d.w > 0 ? d.w : null, who = typeof d.n === 'string' ? d.n : '';
      var aw = { awKey: d.o + '_' + d.b, ownerName: who, awName: nmOld.name, awShort: nmOld.short, level: isNum(d.lvl) ? d.lvl : null, o: d.o, b: d.b };
      if (w !== null) aw.w = w;
      var card = { v: 1, type: 'AWFULL', kind: 'WISH', layer: 'L1', now: t, aw: aw, buttons: [], w: w, n: who, full: { R: d.R, rts: d.rts, at: d.at },
        next: isObj(d.next) ? { name: nameFn(d.next.b).name, R: d.next.R } : null };
      enqueue([{ type: 'SEND', key: 'G:wfull:' + d.o + ':' + t, layer: 'L1', sound: !mutedNow(t), card: card }]);
    }
    // Tin «sắp mở» (mẫu W2), không chuông, một lần mỗi cấp của AW
    function wishPre(snap, entry, ne, wish, scout) {
      var t = now(), rank = null;
      try {
        if (isNum(entry.lockEntryR)) {
          var e2 = Hunt.makeEntry(assign({}, snap, { R: entry.lockEntryR, T: snap.Q - entry.lockEntryR }), 0, S.rival, hcfg({ tier: 'lock' })), pl2 = Hunt.planOf(e2);
          if (pl2 && isNum(pl2.rank)) rank = pl2.rank;
        }
      } catch (e) { rank = null; }
      var card = { v: 1, type: 'WISH', kind: 'PRE', layer: 'L3', now: t, aw: awBlockOf(snap), buttons: [], snap: { Q: snap.Q, T: snap.T, R: snap.R }, wish: wish, kp: ne.kp, etaMs: ne.etaMs, rank: rank, kbOpt: snap.ownerId,
        dataAgeSec: isNum(snap.ts) ? Math.max(0, Math.floor((t - snap.ts) / 1000)) : null, src: scout ? 'scout' : 'macro' };
      enqueue([{ type: 'SEND', key: 'G:wpre:' + snap.awKey + ':' + t, layer: 'L3', sound: false, card: card }]);
    }
    function candCard(rows, fresh, t, page, newN) {
      var per = Wish.DEFAULTS.candShow, start = (page - 1) * per, part = rows.slice(start, start + per);
      // rc13: số người theo bậc (trên các hàng đưa vào), dấu bậc và lời dự kiến của từng người, nút «Thêm hết bậc A» khi còn người bậc A chưa ở wishlist
      var tiers = { A: 0, B: 0, C: 0 }, ti;
      for (ti = 0; ti < rows.length; ti++) if (tiers[rows[ti].tier] !== undefined) tiers[rows[ti].tier]++;
      return { v: 1, type: 'WISH', kind: 'CAND', layer: 'L1', now: t, aw: null, buttons: [], t: S.wcand.t, fresh: fresh === true, newN: newN, total: rows.length - start, page: page, tiers: tiers,
        items: part.map(function (r) { return { o: r.o, n: r.n, g: r.g, gr: r.gr, awName: r.b ? nameFn(r.b).name : '', lvl: r.lvl, Q: r.Q, T: r.T, R: isNum(r.Q) && isNum(r.T) ? Math.max(0, r.Q - r.T) : null, k: r.k, kp: r.kp, eta: r.eta,       // rc15: Q, T cho thanh tiến độ
          tier: r.tier, ns: r.ns, gain: r.gain }; }),
        kb: part.map(function (r, i) { return { t: '➕ ' + (i + 1), o: r.o }; }),
        kbAll: candRowsNow().some(function (r) { return r.tier === 'A'; }) };
    }
    // Đề xuất còn thêm được: bỏ người đã ở wishlist, người bị chặn (Wish.candRows) và tài khoản của chính mình.
    function candRowsNow() {
      var myId = S.profile.playerId;
      return Wish.candRows(S.wish, S.wcand, null).filter(function (r) { return r.o !== myId; });
    }
    // rc13: thêm cả loạt ứng viên (lệnh /wish cand [all], nút «Thêm hết bậc A»). Trả dữ liệu cho câu trả lời, hoặc null khi không có ai để thêm.
    function wishAddCand(all, t) {
      var rows = candRowsNow();
      var pick = rows.filter(function (r) { return all || r.tier === 'A'; });
      if (!pick.length) return { none: true, total: rows.length };
      var r = Wish.addMany(S.wish, pick, t, wcfg(), S.wcand.t);
      if (r.added.length) { wishSave(r.w, true); wishForce = true; relayWant(true); }
      var ws = r.added.map(function (p) { return p.w; }).filter(isNum);
      // nhịp của AW còn xa khi mọi người trong wishlist đều đang được canh (người vừa thêm còn đang tìm AW yêu thích nên Wish.plan chưa tính họ)
      var wdc = assign({}, Wish.DEFAULTS, wcfg()), nAll = Wish.count(S.wish);
      var wp = { e: Math.min(wdc.eMax, Math.max(wdc.eMin, Math.ceil(nAll * 3600 / Math.max(1, wdc.budgetPerHour)))) };
      return { none: false, count: r.added.length, w1: ws.length ? Math.min.apply(null, ws) : null, w2: ws.length ? Math.max.apply(null, ws) : null, tierA: !all, full: r.full,
        skipped: Wish.candBlocked(S.wish, S.wcand, all ? null : 'A'), total: Wish.count(S.wish), e: wp.e };
    }
    // rc13: công tắc /myaw. Mặc định (chưa đặt) = bật.
    // rc24 (User định nghĩa lại 29/11): TẮT = như bật, TRỪ người có AW trong tab list (S.lists) mà KHÔNG thuộc wishlist: bỏ MỌI AW của họ (đang cọc, săn, lịch sử)
    // khỏi want và im hẳn mọi thẻ của các AW đó (thẻ mức của policy, thẻ săn). Giữ: AW thêm tay (/watch), mọi AW của người trong wishlist,
    // AW săn / lịch sử của người không có trong tab list.
    function myAwOff() { return S.global.myAwOff === true; }
    function listParts(lk, li) {
      return Hunt.awParts(isNum(li.ownerId) && typeof li.rawAwId === 'string' ? li.ownerId + '_' + li.rawAwId : (typeof li.awKey === 'string' ? li.awKey : lk), li.rawAwId);
    }
    // { <mã người>: true } cho người sẽ bị bỏ khi tắt (tính cả khi đang bật, để đếm cho câu trả lời /myaw)
    function myOffDropCalc() {
      var d = {}, k, li, lp;
      for (k in S.lists) {
        li = S.lists[k];
        if (!isObj(li)) continue;
        lp = listParts(k, li);
        if (!lp || (wishOn && Wish.get(S.wish, lp.o))) continue;
        d[lp.o] = true;
      }
      return d;
    }
    function myOffDrop() { return myAwOff() ? myOffDropCalc() : null; }       // null khi /myaw đang bật
    function myOffQuiet(drop, o, key) { return !!drop && isNum(o) && drop[o] === true && !S.watch[key]; }
    // awKey -> true cho các AW trong S.lists bị im (cấp cho policy qua cfg.quietKeys); null khi /myaw đang bật
    function myOffQuietKeys() {
      var drop = myOffDrop();
      if (!drop) return null;
      var q = {}, k, lp;
      for (k in S.lists) { if (!isObj(S.lists[k])) continue; lp = listParts(k, S.lists[k]); if (lp && myOffQuiet(drop, lp.o, lp.key)) q[k] = true; }
      return q;
    }
    function myAwCommand(text, t) {
      var m = /^\/myaw(?:@\S+)?(?:\s+(\S+))?\s*$/i.exec(typeof text === 'string' ? text.trim() : '');
      if (!m) return false;
      var arg = (m[1] || '').toLowerCase(), sc = scoutCfgNow();
      // số AW bỏ khỏi want và số người của chúng (cùng một phép đếm cho cả bật lẫn tắt)
      var kept = {}, ppl = {}, nOwn = 0;
      wantBuild(t, sc, true).items.forEach(function (it) { kept[it.o + '_' + it.b] = true; });
      wantBuild(t, sc, false).items.forEach(function (it) { if (!kept[it.o + '_' + it.b]) { nOwn++; ppl[it.o] = true; } });
      var dd = { count: nOwn, people: Object.keys(ppl).length };
      if (arg === 'off' || arg === 'on') {
        var off = arg === 'off';
        if (myAwOff() !== off) {
          S.global.myAwOff = off; mk('global');
          // rc26 (C71, T1): đặt / gỡ cờ im của từng AW ngay lúc đổi công tắc (policy cũng tự làm ở mỗi lần decide), để AW rời danh sách trước lần decide kế tiếp vẫn im
          try {
            var qk = myOffQuietKeys();
            for (var sk in S.states) {
              if (!isObj(S.states[sk])) continue;
              if (qk && qk[sk] === true) S.states[sk].quiet = true; else if (S.lists[sk] && S.states[sk].quiet) delete S.states[sk].quiet;
            }
            mk('states');
          } catch (eQ) { log('/myaw: đặt cờ im lỗi: ' + (eQ && eQ.message)); }
          try { flush(); } catch (e) { /* bỏ qua */ } wishForce = true; relayWant(true);
        }
        wishReply(off ? 'myaw_off' : 'myaw_on', dd);
      } else wishReply('myaw_state', assign({ off: myAwOff() }, dd));
      return true;
    }
    function onDirNode(node) {
      if (!isObj(node) || !isNum(node.ts) || typeof node.s !== 'string') return;
      if (isObj(S.wdir) && S.wdir.ts === node.ts) return;
      var d = Wish.parseDir(node.s);
      if (!d) return;
      S.wdir = { ts: node.ts, t: d.t, g: d.g, p: d.p }; mk('wdir');
      var r = Wish.refreshDir(S.wish, S.wdir);
      if (r.changed) wishSave(r.w, false);
    }
    function onCandNode(node) {
      if (!isObj(node) || !isNum(node.ts) || typeof node.s !== 'string') return;
      if (S.wcand.ts === node.ts) return;
      var c = Wish.parseCand(node.s);
      if (!c) return;
      var seen = {}, old = S.wcand.seen, i;
      for (i = 0; i < c.items.length; i++) if (old[c.items[i].o]) seen[c.items[i].o] = true;      // chỉ nhớ người còn trong danh sách mới
      S.wcand = { ts: node.ts, t: c.t, items: c.items, seen: seen }; mk('wcand');
      var rows = Wish.candRows(S.wish, S.wcand, seen), fresh = rows.filter(function (r) { return r.isNew === true; });
      if (!fresh.length || !actingLeader()) return;
      var t = now();
      enqueue([{ type: 'SEND', key: 'G:wcand:' + t, layer: 'L1', sound: false, card: candCard(fresh, true, t, 1, fresh.length) }]);
      for (i = 0; i < fresh.length; i++) S.wcand.seen[fresh[i].o] = true;
      mk('wcand');
    }
    function wishPoll(t) {
      if (wishPollAt !== null && t - wishPollAt < WISH_POLL_MS) return;
      wishPollAt = t;
      ['cand', 'dir'].forEach(function (name) {
        try {
          Promise.resolve(relay.get(name)).then(function (r) {
            try { if (r && r.ok) { if (name === 'cand') onCandNode(r.value); else onDirNode(r.value); flush(false, ['wish', 'wdir', 'wcand']); } } catch (e) { log('wishlist: đọc ' + name + ' lỗi: ' + (e && e.message)); }
          }, function () { /* lần sau thử lại */ });
        } catch (e2) { /* bỏ qua */ }
      });
    }
    // Nhóm bảng thứ ba trở đi (boards2, …) và mọi nhóm phiếu (wl, wl1, …) được HỎI VÒNG nút tóm tắt, không mở thêm luồng nào
    function wishWatchSync() {
      if (!relayListeners) return;
      var need = {}, nB = Math.ceil(lastWantN / 100), nW = Math.ceil(Wish.count(S.wish) / 100), i, name;
      for (i = 2; i < nB; i++) need['boards' + i] = 'b';
      for (i = 0; i < nW; i++) need[i === 0 ? 'wl' : 'wl' + i] = 'w';
      for (name in wishWatch) if (!need[name]) { try { wishWatch[name].stop(); } catch (e) { /* bỏ qua */ } delete wishWatch[name]; }
      Object.keys(need).forEach(function (nm) {
        if (wishWatch[nm]) return;
        var kind = need[nm];
        wishWatch[nm] = relay.watchBoards(nm, function (boards, wi) {
          try {
            var ch = wi && Array.isArray(wi.changed) ? wi.changed : [], t = now();
            for (var j = 0; j < ch.length; j++) {
              var b = boards ? boards[ch[j]] : null;
              if (!b) continue;
              if (kind === 'w') wishSheet(b.rd, t, b.ts); else feedBoard(ch[j], b.rd, b.ts);
            }
          } catch (e) { log('wishlist: nhận ' + nm + ' lỗi: ' + (e && e.message)); }
        }, { pollMs: kind === 'w' ? WISH_SHEET_POLL_MS : WISH_BOARD_POLL_MS });
      });
    }
    function wishWatchStop() {
      for (var name in wishWatch) { try { wishWatch[name].stop(); } catch (e) { /* bỏ qua */ } }
      wishWatch = {};
    }
    function wishTick(t) {
      try { noteTick(t); } catch (eNt) { log('note: nhịp lỗi: ' + (eNt && eNt.message)); }       // rc18: đọc / hòa trộn / đẩy note lên Firebase
      wishWatchSync();
      wishPoll(t);
      var r = Wish.sweepInactive(S.wish, t, wcfg());
      if (!r.removed.length) return;
      wishSave(r.w, true);
      r.removed.forEach(function (p, i) {
        if (p.fav) { try { wishDrop(p.o + '_' + p.fav.b); } catch (eWd2) { /* bỏ qua */ } }
        enqueue([{ type: 'SEND', key: 'G:wgone:' + p.o + ':' + t + ':' + i, layer: 'L1', sound: false,
          card: { v: 1, type: 'WISH', kind: 'GONE', layer: 'L1', now: t, aw: null, buttons: [], n: p.n, g: p.g, gr: p.gr, gt: p.gt, days: Math.round(Wish.DEFAULTS.inactiveMs / 86400000) } }]);
      });
      wishForce = true;
    }
    function wishReply(kind, d) {
      try {
        var s = M.Format && typeof M.Format.wishReply === 'function' ? M.Format.wishReply(kind, d) : '';
        if (!s) return;
        var html = kind === 'opt_reset' || kind === 'opt_notice' || kind === 'opt_state' || kind === 'watch_off_full' || kind === 'watch_off_fav' ||
          kind === 'myaw_off' || kind === 'myaw_on' || kind === 'myaw_state';       // rc24: /myaw có dòng đầu in đậm
        // rc26 (C71, V1): ba tin TỰ ĐỘNG (không phải trả lời lệnh) đi qua hàng đợi; chữ không đổi
        if (kind === 'watch_off_full' || kind === 'watch_off_fav' || kind === 'opt_reset') queueText(s, html);
        else sendText(s, html);
      } catch (e) { log('wishlist: câu trả lời «' + kind + '» lỗi: ' + (e && e.message)); }       // rc26 (C71, T6)
    }
    function knownOwners() {
      var out = [], seen = {};
      for (var k in S.known) {
        var e = S.known[k], pk = isObj(e) ? Hunt.awParts(e.awKey, e.rawAwId) : null;
        if (pk && !seen[pk.o] && typeof e.ownerName === 'string' && e.ownerName) { seen[pk.o] = true; out.push({ o: pk.o, n: e.ownerName }); }
      }
      return out;
    }
    function wishAdd(info, t) {
      var r = Wish.add(S.wish, info, t, wcfg());
      if (!r.entry) return r;
      if (!r.entry.g && isObj(S.wdir)) { var d = Wish.dirById(S.wdir, info.o); if (d) { r.entry.g = d.g; r.entry.gr = d.gr; r.entry.gt = d.gt; if (!r.entry.n) r.entry.n = d.n; } }
      wishSave(r.w, true);
      wishForce = true; relayWant(true);
      return r;
    }
    // /wish, /wish <trang>, /wish <tên | mã người>, /unwish <tên | W3 | 3>, /cand, /cand <trang>. Trả true nếu đã xử lý.
    function wishCommand(text, t) {
      var m = /^\/(wish|unwish|cand)(?:@\S+)?(?:\s+([\s\S]*))?$/i.exec(typeof text === 'string' ? text.trim() : '');
      if (!m) return false;
      var cmd = m[1].toLowerCase(), arg = (m[2] || '').trim().replace(/\s+/g, ' '), per, page, rows;
      if (cmd === 'cand') {
        per = Wish.DEFAULTS.candShow; page = /^\d{1,3}$/.test(arg) ? Math.max(1, parseInt(arg, 10)) : 1;
        rows = Wish.candRows(S.wish, S.wcand, null);
        if (!rows.length || (page - 1) * per >= rows.length) { wishReply('nocand'); wishPollAt = null; }       // nhịp sau đọc lại nút cand/dir ngay (có thể vừa có bản mới)
        else enqueue([{ type: 'SEND', key: 'G:cmd:' + t, layer: 'L1', sound: false, card: candCard(rows, false, t, page) }]);
        return true;
      }
      if (cmd === 'wish' && /^cand(?:\s+all)?$/i.test(arg)) {       // rc13: /wish cand = thêm hết bậc A; /wish cand all = thêm hết
        var allC = /all$/i.test(arg), ac = wishAddCand(allC, t);
        if (ac.none) { wishReply(allC || ac.total === 0 ? 'nocand' : 'nocandA', { total: ac.total }); wishPollAt = null; }
        else wishReply('addedmany', ac);
        return true;
      }
      if (cmd === 'wish' && (arg === '' || /^\d{1,3}$/.test(arg))) {
        rows = Wish.listRows(S.wish, t, wcfg(), nameFn);
        if (!rows.length) { wishReply('empty'); return true; }
        per = 10; var pages = Math.ceil(rows.length / per);       // rc15: mỗi người một khối 4-6 dòng nên mỗi trang 10 người (trước 25)
        page = Math.min(pages, arg === '' ? 1 : Math.max(1, parseInt(arg, 10)));
        // rc15: người đang vào được: gắn phương án đang có của AW đó (mục săn; AW bạn đã cọc thì không có mục săn nên không có dòng «Vào»)
        // Khóa của S.hunt là awKey của bảng (có thể mang cấp ở cuối: «<chủ>_B_All_AW6_34»), nên tra theo «<chủ>_<base>» qua Hunt.awParts (lỗi L1 của gói C44a).
        var huntByBase = {}, huntLvByBase = {};
        for (var hkL in S.hunt) {
          if (!Object.prototype.hasOwnProperty.call(S.hunt, hkL) || !isObj(S.hunt[hkL])) continue;
          var pkL = Hunt.awParts(hkL, S.hunt[hkL].rawAwId);
          if (!pkL) continue;
          var lvL = lvOfEntry(hkL, S.hunt[hkL]), lvC = huntByBase[pkL.key] !== undefined ? huntLvByBase[pkL.key] : null;
          if (lvL !== null && lvC !== null && lvL < lvC) continue;       // rc21: AW qua nhiều cấp: lấy mục của cấp cao nhất (cùng cấp: khóa cuối như trước)
          huntByBase[pkL.key] = S.hunt[hkL]; huntLvByBase[pkL.key] = lvL;
        }
        // rc23 (C60, mẫu 2b User duyệt 28/11): AW yêu thích mà tài khoản chính ĐÃ CỌC (S.lists, cả mục tmp của rc22) ở đúng cấp đang canh: «ĐÃ CỌC» + hạng / KP của bạn,
        // thay cho «VÀO ĐƯỢC» / «Còn X KP nữa thì mở» (hai cờ đó chỉ được tính ở nhánh săn nên đứng yên từ lúc cọc). Cùng cấp: so cấp khi cả hai bên biết cấp, không thì so Q.
        var mineByBase = {};
        for (var lkM in S.lists) {
          if (!Object.prototype.hasOwnProperty.call(S.lists, lkM) || !isObj(S.lists[lkM])) continue;
          var leM = S.lists[lkM], pkM = Hunt.awParts(lkM, leM.rawAwId), snM = isObj(S.snaps[lkM]) ? S.snaps[lkM] : null;
          if (!pkM) continue;
          var meM = snM && isObj(snM.me) ? snM.me : null, kpM = meM && isNum(meM.kp) && meM.kp > 0 ? meM.kp : (isNum(leM.m) && leM.m > 0 ? leM.m : null);
          if (kpM === null) continue;
          (mineByBase[pkM.key] = mineByBase[pkM.key] || []).push({ lv: lvOfEntry(lkM, leM), Q: snM && isNum(snM.Q) ? snM.Q : (isNum(leM.Q) ? leM.Q : null),
            rank: meM && isNum(meM.rank) ? meM.rank : null, kp: kpM });
        }
        rows.forEach(function (r) {
          var mn = r.st === 'canh' && typeof r.b === 'string' ? mineByBase[r.o + '_' + r.b] : null;
          if (mn) {
            for (var mi = 0; mi < mn.length; mi++) {
              var e = mn[mi];
              if (e.lv !== null && isNum(r.lvl) ? e.lv === r.lvl : (e.Q !== null && e.Q === r.Q)) { r.mine = { rank: e.rank, kp: e.kp }; r.open = false; r.near = false; r.kp = null; break; }
            }
            if (r.mine) return;
          }
          var hh = r.open === true && typeof r.b === 'string' ? huntByBase[r.o + '_' + r.b] : null, hp = isObj(hh) && isObj(hh.plan) ? hh.plan : null;
          if (hp && isNum(hp.x) && hp.x > 0) r.plan = { tier: hp.tier, x: hp.x, rank: hp.rank, total: hp.total, net: hp.net };
        });
        rows.sort(function (a, b) { return ((b.open ? 2 : (b.near ? 1 : 0)) - (a.open ? 2 : (a.near ? 1 : 0))) || (a.w - b.w); });       // vào được và sắp mở lên đầu (rc23: sắp SAU khi gắn «đã cọc», người đã cọc không còn tính là vào được)
        var wp = Wish.plan(S.wish, t, wcfg(), scoutV13()), wd = assign({}, Wish.DEFAULTS, wcfg());
        enqueue([{ type: 'SEND', key: 'G:cmd:' + t, layer: 'L1', sound: false,
          card: { v: 1, type: 'WISH', kind: 'LIST', layer: 'L1', now: t, aw: null, buttons: [], items: rows.slice((page - 1) * per, page * per), total: rows.length, page: page, pages: pages,
            kbOptList: rows.slice((page - 1) * per, page * per).map(function (r) { return { w: r.w, o: r.o }; }),       // rc14: mỗi người một nút ⚙️ mở bảng chọn mức nhắc
            nCanh: wp.nCanh, e: wp.e, sweepsPerHour: Math.round(wp.nTim * 3600 / wd.timSweepSec + (wp.nCanh + wp.nDay) * 3600 / wd.liveSweepSec) || null } }]);
        return true;
      }
      if (arg === '') { wishReply('usage_unwish'); return true; }
      var res, m0;
      if (cmd === 'unwish') {
        res = Wish.resolve(S.wish, null, /^\d{1,3}$/.test(arg) ? 'W' + arg : arg, null, wcfg());
        var ins = res.matches.filter(function (x) { return x.inWish; });
        if (!ins.length) { wishReply('notin', { q: arg }); return true; }
        if (ins.length > 1) { wishReply('many', { q: arg, matches: ins, total: ins.length, cmd: 'unwish' }); return true; }
        m0 = ins[0];
        var rr = Wish.remove(S.wish, m0.o, t, 'user');
        wishSave(rr.w, true);
        if (rr.removed && rr.removed.fav) { try { wishDrop(rr.removed.o + '_' + rr.removed.fav.b); } catch (eWd) { /* bỏ qua */ } }      // thôi theo dõi AW yêu thích của người vừa bị loại (trừ khi đang có tin sống / đã /watch / đang cọc)
        wishForce = true; relayWant(true);
        wishReply('removed', { w: m0.w, n: m0.n, o: m0.o });
        return true;
      }
      res = Wish.resolve(S.wish, S.wdir, arg, knownOwners(), wcfg());
      if (res.kind === 'none') { wishReply('none', { q: arg }); wishPollAt = null; return true; }
      if (res.kind === 'many') { wishReply('many', { q: arg, matches: res.matches, total: res.total, exactN: res.exactN, cmd: 'wish' }); return true; }
      m0 = res.matches[0];
      if (m0.o === S.profile.playerId) { wishReply('mine'); return true; }
      var ra = wishAdd({ o: m0.o, n: m0.n, g: m0.g, gr: m0.gr, gt: m0.gt, src: 'user' }, t);
      if (!ra.entry) { wishReply('full', { max: Wish.DEFAULTS.maxPlayers }); return true; }
      wishReply(ra.existed ? 'exists' : 'added', { w: ra.entry.w, n: ra.entry.n, o: ra.entry.o, g: ra.entry.g, gr: ra.entry.gr });
      return true;
    }
    // Nút ➕ của thẻ đề xuất: u.idx = mã người
    function wishButton(u, t) {
      try {
        if (u.code === 'wall') {       // rc13: nút «Thêm hết bậc A»
          var ac = wishAddCand(false, t);
          if (ac.none) return 'Không còn ứng viên bậc A nào chưa ở wishlist';
          wishReply('addedmany', ac);
          return 'Đã thêm ' + ac.count + ' người bậc A';
        }
        var o = u.idx, src = null, items = S.wcand.items, i;
        if (o === S.profile.playerId) return 'Đó là tài khoản của bạn';
        for (i = 0; i < items.length; i++) if (items[i].o === o) { src = items[i]; break; }
        var r = wishAdd({ o: o, n: src ? src.n : '', g: src ? src.g : '', gr: src ? src.gr : null, gt: src ? S.wcand.t : null, src: 'cand' }, t);
        if (!r.entry) return 'Wishlist đã tới trần kỹ thuật';
        var said = r.existed ? 'Đã có trong wishlist: W' + r.entry.w : 'Đã thêm W' + r.entry.w + (r.entry.n ? ' · ' + r.entry.n : '');
        var kb = null;
        if (isObj(u.markup) && Array.isArray(u.markup.inline_keyboard)) {
          var rows = u.markup.inline_keyboard.map(function (row) { return (Array.isArray(row) ? row : []).filter(function (b) { return isObj(b) && b.callback_data !== 'a:wadd:' + o; }); }).filter(function (row) { return row.length > 0; });
          if (rows.length) kb = { inline_keyboard: rows };
        }
        return kb ? { text: said, markup: kb, edited: false } : said;
      } catch (e) { log('nút wishlist lỗi: ' + (e && e.message)); return 'Lỗi khi xử lý, thử lại'; }
    }
    function nameFn(raw) { var n = Names.nameOf(raw); return { name: n.name, short: n.short, level: isNum(n.level) ? n.level : null }; }
    function awBlockOf(snap) {
      var nm = Names.nameOf(snap.rawAwId), pk = Hunt.awParts(snap.awKey, snap.rawAwId);
      return { awKey: snap.awKey, idx: idxOf(snap.awKey), ownerName: snap.ownerName || '', awName: nm.name, awShort: nm.short, level: isNum(snap.level) ? snap.level : (isNum(nm.level) ? nm.level : null),
        rawAwId: snap.rawAwId, o: pk ? pk.o : null, b: pk ? pk.b : null };
    }
    // ---- rc15: MỘT kiểu số cho AW yêu thích của người trong wishlist. AW yêu thích ĐANG CANH của người W<n> hiện «W<n>» ở mọi thẻ (chân thẻ, /hunt, /status,
    // bảng tổng hợp, tin tổng chuông) thay cho số # của AW; các AW khác giữ số #. Số # vẫn nằm trong thẻ (nút bấm dùng idx), chỉ chữ hiển thị đổi.
    function wishTagOfKey(awKey, rawAwId) {
      if (!wishOn || typeof awKey !== 'string') return null;
      var pk = Hunt.awParts(awKey, rawAwId);
      if (!pk) return null;
      var p = Wish.get(S.wish, pk.o);
      return p && isObj(p.fav) && p.fav.b === pk.b && isNum(p.w) && p.w > 0 ? p.w : null;
    }
    // Trả thẻ đã gắn w (bản sao nông; không sửa thẻ gốc), hoặc chính thẻ gốc khi không có gì để gắn. Gắn ở card.aw và ở mọi hàng có idx (mảng ngay trong thẻ hoặc sâu một cấp).
    function wishTagCard(card) {
      try {
        if (!wishOn || !isObj(card) || card.type === 'WISH' && !isObj(card.aw)) return card;
        var c2 = card, rev = null;
        var wOfIdx = function (idx) {
          if (rev === null) { rev = {}; var m = S.awIndex.map; for (var mk2 in m) if (Object.prototype.hasOwnProperty.call(m, mk2)) rev[m[mk2]] = mk2; }
          var key = rev[idx];
          if (typeof key !== 'string') return null;
          var l = S.lists[key], h = S.hunt[key];
          return wishTagOfKey(key, isObj(l) ? l.rawAwId : (isObj(h) ? h.rawAwId : null));
        };
        var tagList = function (arr) {
          var ch = false, out = arr.map(function (it) {
            if (!isObj(it) || !isNum(it.idx) || isNum(it.w)) return it;
            var w2 = wOfIdx(it.idx);
            if (w2 === null) return it;
            ch = true; return assign({}, it, { w: w2 });
          });
          return ch ? out : arr;
        };
        var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
        if (isObj(card.aw) && typeof card.aw.awKey === 'string' && !isNum(card.aw.w)) {
          var w = wishTagOfKey(card.aw.awKey, card.aw.rawAwId);
          if (w !== null) c2 = assign({}, card, { aw: assign({}, card.aw, { w: w }) });
          else if (card.type === 'WISH') log('wishlist: thẻ WISH ' + (typeof card.kind === 'string' ? card.kind : '?') + ' của AW yêu thích không gắn được W (awKey ' + card.aw.awKey + ')');
        }
        for (var f in card) {
          if (!own(card, f) || f === 'aw') continue;
          var v = card[f];
          if (Array.isArray(v)) {
            var nv = tagList(v);
            if (nv !== v) { if (c2 === card) c2 = assign({}, card); c2[f] = nv; }
          } else if (isObj(v)) {
            var v2 = v;
            for (var g in v) {
              if (!own(v, g) || !Array.isArray(v[g])) continue;
              var ng = tagList(v[g]);
              if (ng !== v[g]) { if (v2 === v) v2 = assign({}, v); v2[g] = ng; }
            }
            if (v2 !== v) { if (c2 === card) c2 = assign({}, card); c2[f] = v2; }
          }
        }
        return c2;
      } catch (e) { log('wishlist: gắn W vào thẻ lỗi: ' + (e && e.message)); return isObj(c2) ? c2 : card; }       // c2 (var, nâng lên đầu hàm) = thẻ đã gắn dở nếu có; chưa dựng được thì thẻ gốc
    }
    // ================================================================== rc18: note về người chơi (/note, /unnote), dòng 📝 trên mọi thẻ AW của chủ có note, thẻ thông tin AW (/aw)
    // Note gắn theo MÃ NGƯỜI CHƠI (đổi tên vẫn giữ). Kho GM `notes` (S.notes, bản sao dùng khi mất mạng) + nút Firebase `note` = { ts, s: chuỗi JSON của kho } (cùng phòng, cùng khóa
    // của kênh nối). Hòa trộn khi khởi động và mỗi NOTE_PULL_MS: đọc nút, hòa trộn theo ts từng người (bản MỚI HƠN thắng, dấu xóa cũng là một bản ghi), ghi lại nếu bản hòa trộn khác nút
    // (có If-Match theo ETag khi server trả về; 412 thì đọc lại tối đa 3 lần). Chỉ ghi khi User ra lệnh /note, /unnote hoặc khi còn việc chờ đẩy (S.noteMeta.pend); lỗi thì thử lại sau 30 giây,
    // gấp đôi mỗi lần, tối đa 10 phút. Không bao giờ ghi theo nhịp.
    var NOTE_NODE = 'note', NOTE_PULL_MS = 10 * 60000, NOTE_BACKOFF0 = 30000, NOTE_BACKOFF_MAX = 10 * 60000, NOTE_REPLY_WAIT_MS = 8000;
    var AW_STALE_SURVEY_MS = 30 * 60000, AW_TABLE_PREFER_MS = 30000, AW_RANK_ROWS_MAX = 16;
    var noteFlight = null, noteAgain = false, noteRetryAt = 0, noteBackoff = NOTE_BACKOFF0, notePullAt = null, noteSeq = 0;
    // rc19: noteWhy = lý do lần thất bại gần nhất { kind, status } (kind của relay: network / timeout / abort / http / conflict / badjson / …), để thẻ ghi đúng lý do và log có kind + status (không lộ địa chỉ / phòng).
    var noteWhy = null;
    function noteFail(res) {
      var kd = res && typeof res.kind === 'string' ? res.kind : 'unknown', st = res && isNum(res.status) ? res.status : 0;
      noteWhy = { kind: kd, status: st };
      log('note: đồng bộ với server thất bại (' + kd + (st ? ' ' + st : '') + '), thử lại sau ' + Math.round(noteBackoff / 1000) + ' giây');
      noteRetryAt = now() + noteBackoff; noteBackoff = Math.min(NOTE_BACKOFF_MAX, noteBackoff * 2); return { ok: false };
    }
    // lý do để hiện trên thẻ: 'net' (mất mạng / quá giờ / chờ lâu), 'rej' (server trả mã lỗi, kèm status), 'unk' (còn lại)
    function noteReason(waited) {
      var w = noteWhy;
      if (!w) return { why: waited ? 'net' : 'unk', status: 0 };
      if (w.kind === 'network' || w.kind === 'timeout' || w.kind === 'abort' || w.kind === 'stopped') return { why: 'net', status: 0 };
      if ((w.kind === 'http' || w.kind === 'conflict') && w.status > 0) return { why: 'rej', status: w.status };
      return { why: 'unk', status: 0 };
    }
    function noteDone(sent) {
      noteBackoff = NOTE_BACKOFF0; noteRetryAt = 0; noteWhy = null;
      if (Wish.noteSame(S.notes, sent)) S.noteMeta.pend = false;
      S.noteMeta.at = now(); mk('notes', 'noteMeta'); relayFlush(['notes', 'noteMeta']);
    }
    function noteRun(tries) {
      noteAgain = false;
      var g;
      try { g = Promise.resolve(relay.get(NOTE_NODE)); } catch (e) { g = Promise.resolve({ ok: false }); }
      return g.then(function (res) {
        if (!res || res.ok !== true) return noteFail(res);
        var remote;
        if (res.value === null || res.value === undefined) remote = Wish.noteNorm(null);
        else { remote = Wish.noteDecode(res.value); if (!remote) { log('note: nút note trên server không đọc được, không ghi đè'); return noteFail({ kind: 'unreadable', status: 0 }); } }
        var t = now(), merged = Wish.noteMerge(S.notes, remote, t);
        if (!Wish.noteSame(merged, S.notes)) { S.notes = merged; mk('notes'); relayFlush(['notes']); }
        notePullAt = t;
        if (Wish.noteSame(merged, remote)) { noteDone(merged); return { ok: true }; }
        var pr;
        try { pr = Promise.resolve(relay.put(NOTE_NODE, Wish.noteEncode(merged), typeof res.etag === 'string' && res.etag ? { ifMatch: res.etag } : undefined)); } catch (e2) { pr = Promise.resolve({ ok: false }); }
        return pr.then(function (w) {
          if (w && w.ok === true) { noteDone(merged); return { ok: true }; }
          if (w && w.kind === 'conflict' && (tries || 0) < 3) return noteRun((tries || 0) + 1);
          return noteFail(w);
        });
      }, function () { return noteFail(); }).then(function (r) { return noteAgain && r.ok ? noteRun(0) : r; });
    }
    // Một lượt đồng bộ tại một thời điểm; lệnh tới giữa chừng đặt cờ noteAgain để chạy thêm một lượt ngay sau lượt hiện tại. Trả lời hứa { ok }.
    function noteSync() {
      if (noteFlight) { noteAgain = true; return noteFlight; }
      noteFlight = noteRun(0).then(function (r) { noteFlight = null; return r; }, function () { noteFlight = null; return noteFail(); });
      return noteFlight;
    }
    function noteTick(t) {
      if (noteFlight) return;
      var due = S.noteMeta.pend === true || notePullAt === null ? t >= noteRetryAt : t - notePullAt >= NOTE_PULL_MS;
      if (due) noteSync();
    }
    function noteLocalChanged() { S.noteMeta.pend = true; mk('notes', 'noteMeta'); relayFlush(['notes', 'noteMeta']); }
    // gọi cb('server' | 'local') đúng MỘT lần: ngay khi lượt đồng bộ xong (đã lên server), hoặc sau NOTE_REPLY_WAIT_MS chưa xong / thất bại (mới lưu trong máy)
    function noteAfterSync(cb) {
      var done = false;
      function fin(ok, waited) { if (done) return; done = true; try { var rs = ok ? { why: '', status: 0 } : noteReason(waited === true); cb(ok ? 'server' : 'local', rs); } catch (e) { log('note: trả lời lỗi: ' + (e && e.message)); } }
      try { noteSync().then(function (r) { fin(!!(r && r.ok) && S.noteMeta.pend !== true); }, function () { fin(false); }); } catch (e2) { fin(false); }
      try { setTimer(function () { fin(false, true); }, NOTE_REPLY_WAIT_MS); } catch (e3) { /* bỏ qua */ }
    }
    function noteSend(card) {
      var t = now();
      enqueue([{ type: 'SEND', key: 'G:note:' + t + ':' + (++noteSeq), layer: 'L1', sound: false, card: assign({ v: 1, layer: 'L1', now: t, aw: null, buttons: [] }, card) }]);
    }
    function ownerOfAw(aw) {
      if (!isObj(aw)) return null;
      if (isNum(aw.o) && aw.o > 0) return aw.o;
      var pk = typeof aw.awKey === 'string' ? Hunt.awParts(aw.awKey, aw.rawAwId) : null;
      return pk ? pk.o : null;
    }
    // MỘT chỗ chung gắn note vào thẻ (như wishTagCard): card.aw.note cho thẻ của MỘT AW (chủ AW = card.aw.o) và it.note cho từng hàng của thẻ danh sách (/hunt, /watch, /wish, /cand).
    // Chỉ CHỦ AW được gắn: người chỉ nạp vào AW của người khác không bao giờ mang note vào thẻ. Không sửa thẻ gốc (trả bản sao nông); lỗi thì trả thẻ gốc.
    var NOTE_LIST_TYPES = { HUNT_LIST: true, WATCH_LIST: true, WISH: true };
    function noteTagCard(card) {
      try {
        if (!wishOn || !isObj(card) || card.type === 'NOTE' || !isObj(S.notes) || Wish.noteCount(S.notes) === 0) return card;
        var c2 = card, rev = null;
        if (isObj(card.aw) && typeof card.aw.note !== 'string') {
          var o = ownerOfAw(card.aw), r = o === null ? null : Wish.noteGet(S.notes, o);
          if (r) c2 = assign({}, card, { aw: assign({}, card.aw, { note: r.t }) });
        }
        if (Array.isArray(card.items) && NOTE_LIST_TYPES[card.type] === true && !(card.type === 'HUNT_LIST' && isNum(card.bellN))) {
          var ch = false, items = card.items.map(function (it) {
            if (!isObj(it) || typeof it.note === 'string') return it;
            var o2 = isNum(it.o) && it.o > 0 ? it.o : null;
            if (o2 === null && isNum(it.idx)) {
              if (rev === null) rev = awKeyRev();
              var kk = rev[it.idx], pk = typeof kk === 'string' ? Hunt.awParts(kk, null) : null;
              o2 = pk ? pk.o : null;
            }
            var r2 = o2 === null ? null : Wish.noteGet(S.notes, o2);
            if (!r2) return it;
            ch = true; return assign({}, it, { note: r2.t });
          });
          if (ch) { if (c2 === card) c2 = assign({}, card); c2.items = items; }
        }
        return c2;
      } catch (e) { log('note: gắn note vào thẻ lỗi: ' + (e && e.message)); return card; }
    }
    function awKeyOfIdx(ix) { var m = S.awIndex.map; for (var k in m) if (Object.prototype.hasOwnProperty.call(m, k) && m[k] === ix) return k; return null; }
    function ownerIdxMap() {
      var out = {}, m = S.awIndex.map, k, pk;
      for (k in m) { if (!Object.prototype.hasOwnProperty.call(m, k) || !isNum(m[k])) continue; pk = Hunt.awParts(k, null); if (pk && (!isNum(out[pk.o]) || m[k] < out[pk.o])) out[pk.o] = m[k]; }
      return out;
    }
    // Mọi người Monitor biết (để tra tên, W, #): wishlist, danh sách săn, bảng và danh sách đã thấy, đề xuất Survey, danh bạ Survey, và tên đã ghi cùng note. Trả { "<o>": { o, n, g, gr, w, idx } }.
    function peopleNow() {
      var byO = {}, k, e, pk, i;
      function put(o, n, g, gr) {
        if (!(isNum(o) && o > 0 && Math.floor(o) === o)) return null;
        var x = byO[o];
        if (!x) x = byO[o] = { o: o, n: '', g: '', gr: null, w: null, idx: null };
        if (!x.n && typeof n === 'string' && n.trim()) x.n = n.trim();
        if (!x.g && typeof g === 'string' && g) { x.g = g; x.gr = isNum(gr) ? gr : null; }
        return x;
      }
      var pls = S.wish && isObj(S.wish.pl) ? S.wish.pl : {};
      for (k in pls) { e = pls[k]; if (!isObj(e)) continue; var xe = put(e.o, e.n, e.g, e.gr); if (xe && isNum(e.w) && e.w > 0) xe.w = e.w; }
      for (k in S.known) { e = S.known[k]; pk = isObj(e) ? Hunt.awParts(e.awKey, e.rawAwId) : null; if (pk) put(pk.o, e.ownerName); }
      for (k in S.hunt) { e = S.hunt[k]; pk = isObj(e) ? Hunt.awParts(k, e.rawAwId) : null; if (pk) put(pk.o, e.ownerName); }
      for (k in S.lists) { e = S.lists[k]; pk = isObj(e) ? Hunt.awParts(k, e.rawAwId) : null; if (pk) put(pk.o, e.ownerName); }
      for (k in S.snaps) { e = S.snaps[k]; if (isObj(e)) put(e.ownerId, e.ownerName); }
      for (k in S.huntSnaps) { e = S.huntSnaps[k]; if (isObj(e)) put(e.ownerId, e.ownerName); }
      if (isObj(S.wcand) && Array.isArray(S.wcand.items)) for (i = 0; i < S.wcand.items.length; i++) { e = S.wcand.items[i]; if (isObj(e)) put(e.o, e.n, e.g, e.gr); }
      if (isObj(S.wdir)) for (i = 0; i < S.wdir.p.length; i++) { e = S.wdir.p[i]; if (!Array.isArray(e)) continue; var gg = Array.isArray(S.wdir.g[e[2]]) ? S.wdir.g[e[2]] : null; put(e[0], e[1], gg ? gg[1] : '', gg ? gg[2] : null); }
      if (isObj(S.notes) && isObj(S.notes.n)) for (k in S.notes.n) { e = S.notes.n[k]; if (isObj(e)) put(Number(k), e.nm); }
      var ix = ownerIdxMap();
      for (k in byO) if (isNum(ix[k])) byO[k].idx = ix[k];
      return byO;
    }
    function personView(p) {
      var lab = isNum(p.w) ? 'W' + p.w : (isNum(p.idx) ? '#' + p.idx : '');
      return { o: p.o, label: lab, ref: lab || String(p.o), name: p.n || '', g: p.g || '', gr: isNum(p.gr) ? p.gr : null };
    }
    // Tách «người» và «chữ» ở đầu một lệnh. Chọn người: W3 | #12 (chủ của AW số 12) | mã người chơi (4-16 chữ số) | tên (không phân biệt hoa thường; nhiều từ chỉ khi khớp ĐÚNG cả tên).
    // aw = true: không có phần «chữ» (cả chuỗi là tên; không có tên đầy đủ thì thử từ đầu tiên). Trả { kind: 'one'|'many'|'none'|'bad', p, matches, total, q, text, key }.
    function parseTarget(arg, byO, aw) {
      var words = arg.split(' '), t0 = words[0], rest = words.slice(1).join(' '), m, list = null, k;
      function all() { if (!list) { list = []; for (var kk in byO) list.push(byO[kk]); } return list; }
      if ((m = /^[wW](\d{1,4})$/.exec(t0))) {
        var wn = parseInt(m[1], 10), pw = null;
        for (k in byO) if (byO[k].w === wn) { pw = byO[k]; break; }
        return pw ? { kind: 'one', p: pw, q: t0, text: rest } : { kind: 'none', q: t0, text: rest };
      }
      if ((m = /^#(\d{1,6})$/.exec(t0))) {
        var key = awKeyOfIdx(parseInt(m[1], 10)), pk = key ? Hunt.awParts(key, null) : null;
        if (!pk) return { kind: 'none', q: t0, text: rest };
        return { kind: 'one', p: byO[pk.o] || { o: pk.o, n: '', g: '', gr: null, w: null, idx: null }, q: t0, text: rest, key: key };
      }
      if (/^\d{4,16}$/.test(t0)) {
        var id = Number(t0);
        if (!(id > 0 && id <= 9007199254740991)) return { kind: 'none', q: t0, text: rest };
        return { kind: 'one', p: byO[id] || { o: id, n: '', g: '', gr: null, w: null, idx: null }, q: t0, text: rest };
      }
      if (/^\d{1,3}$/.test(t0)) return { kind: 'bad', q: t0, text: rest };
      var r;
      function named(q, text, x) { return assign({ q: q, text: text }, x, x.kind === 'one' ? { p: x.matches[0] } : null); }
      if (aw) {
        r = Wish.noteFind(arg, all());
        if (r.kind === 'none' && words.length > 1) return named(t0, '', Wish.noteFind(t0, all()));
        return named(arg, '', r);
      }
      for (var n = Math.min(4, words.length); n >= 2; n--) {       // tên nhiều từ: chỉ nhận khi khớp ĐÚNG cả tên, tên dài nhất trước
        var q2 = words.slice(0, n).join(' ');
        r = Wish.noteFind(q2, all());
        if (r.exactN > 0) return named(q2, words.slice(n).join(' '), r);
      }
      return named(t0, rest, Wish.noteFind(t0, all()));
    }
    function manyCard(cmd, tg) {
      return { type: 'NOTE', kind: 'MANY', cmd: cmd, q: tg.q, total: tg.total, text: tg.text || '', items: tg.matches.map(personView) };
    }
    function notFoundCard(cmd, tg, byO) {
      var list = []; for (var k in byO) list.push(byO[k]);
      return { type: 'NOTE', kind: 'NOTFOUND', cmd: cmd, q: tg.q, similar: Wish.noteSimilar(tg.q, list, 3).map(personView) };
    }
    function noteListCard(page, byO) {
      var items = Wish.noteLive(S.notes).map(function (r) {
        var p = byO[r.o] || { o: r.o, n: '', g: '', gr: null, w: null, idx: null }, v = personView(p);
        return { o: r.o, label: v.label, name: p.n || r.nm || '', text: r.t, ts: r.ts, w: p.w, idx: p.idx, n: p.n || r.nm || '' };
      });
      items.sort(Wish.personOrder);
      return { type: 'NOTE', kind: 'LIST', page: page, items: items.map(function (x) { return { o: x.o, label: x.label, name: x.name, text: x.text, ts: x.ts }; }) };
    }
    // /note, /unnote, /aw. Trả true nếu đã xử lý.
    function noteCommand(text, t) {
      var m = /^\/(note|unnote|aw)(?:@\S+)?(?:\s+([\s\S]*))?$/i.exec(typeof text === 'string' ? text.trim() : '');
      if (!m) return false;
      var cmd = m[1].toLowerCase(), arg = Wish.noteClean(m[2] || ''), byO = peopleNow(), tg, pv, rec;
      if (cmd === 'aw') { awCommand(arg, byO, t); return true; }
      if (cmd === 'note' && (arg === '' || /^\d{1,3}$/.test(arg))) { noteSend(noteListCard(arg === '' ? 1 : Math.max(1, parseInt(arg, 10)), byO)); return true; }
      if (arg === '') { noteSend({ type: 'NOTE', kind: 'USAGE', cmd: 'note', sub: 'unnote' }); return true; }
      tg = parseTarget(arg, byO, cmd === 'unnote');
      if (tg.kind === 'bad') { noteSend({ type: 'NOTE', kind: 'USAGE', cmd: 'note', sub: cmd }); return true; }
      if (tg.kind === 'none') { noteSend(notFoundCard(cmd === 'unnote' ? 'unnote' : 'note', tg, byO)); return true; }
      if (tg.kind === 'many') { noteSend(manyCard(cmd === 'unnote' ? 'unnote' : 'note', tg)); return true; }
      pv = personView(tg.p);
      rec = Wish.noteGet(S.notes, tg.p.o);
      if (cmd === 'unnote') {
        if (!rec) { noteSend({ type: 'NOTE', kind: 'UNSET_NONE', o: pv.o, label: pv.label, ref: pv.ref, name: pv.name }); return true; }
        var dr = Wish.noteDel(S.notes, tg.p.o, t);
        S.notes = dr.ns; noteLocalChanged();
        noteAfterSync(function (saved, rs) { noteSend({ type: 'NOTE', kind: 'UNSET', o: pv.o, label: pv.label, ref: pv.ref, name: pv.name, prev: dr.prev, saved: saved, why: rs.why, status: rs.status }); });
        return true;
      }
      if (tg.text === '') {
        if (rec) noteSend({ type: 'NOTE', kind: 'VIEW', o: pv.o, label: pv.label, ref: pv.ref, name: pv.name, text: rec.t, ts: rec.ts });
        else noteSend({ type: 'NOTE', kind: 'EMPTY', o: pv.o, label: pv.label, ref: pv.ref, name: pv.name });
        return true;
      }
      var sr = Wish.noteSet(S.notes, tg.p.o, tg.text, tg.p.n || '', t);
      if (!sr.ok) { noteSend({ type: 'NOTE', kind: sr.err === 'long' ? 'LONG' : 'USAGE', cmd: 'note', sub: 'note', len: sr.len }); return true; }
      if (sr.changed) { S.notes = sr.ns; noteLocalChanged(); }
      var shown = Wish.noteGet(S.notes, tg.p.o);
      noteAfterSync(function (saved, rs) { noteSend({ type: 'NOTE', kind: 'SET', o: pv.o, label: pv.label, ref: pv.ref, name: pv.name, text: shown ? shown.t : tg.text, prev: sr.prev, len: sr.len, saved: saved, why: rs.why, status: rs.status, ts: shown ? shown.ts : t }); });
      return true;
    }

    // ---- /aw: nguồn số liệu của một AW. Mỗi nguồn là một «ứng viên» { src, ts, T, Q, R, ... }; chọn ứng viên MỚI NHẤT (ts); hai nguồn cách nhau không quá AW_TABLE_PREFER_MS thì lấy nguồn CÓ bảng góp.
    //  scout  = bảng của trinh sát (S.snaps / S.huntSnaps với src 'scout', phiếu người chơi của wishlist)
    //  monitor = số liệu Monitor tự có: bảng do macro thấy (src 'game'), danh sách đóng góp (S.lists), mục săn (S.hunt)
    //  survey = đề xuất của AW Survey (S.wcand): chỉ có tổng KP của AW yêu thích của người đó, KHÔNG có bảng góp
    // Không gửi yêu cầu nào lên game (tài khoản chính không bao giờ), không gọi mạng: chỉ đọc kho.
    function awSlots(o) {
      var map = {}, k, e, s1, i;
      function slot(key, raw) {
        var q = Hunt.awParts(key, raw);
        if (!q || q.o !== o) return null;
        var s = map[q.b];
        if (!s) s = map[q.b] = { b: q.b, keys: [], raw: null, c: [], fav: false };
        if (typeof key === 'string' && s.keys.indexOf(key) < 0) s.keys.push(key);
        if (typeof raw === 'string' && raw && (!s.raw || (/_\d+$/.test(raw) && !(Hunt.levelOfKey(null, s.raw, null) !== null && Hunt.levelOfKey(null, raw, null) < Hunt.levelOfKey(null, s.raw, null))))) s.raw = raw;       // rc21: raw của cấp cao nhất
        return s;
      }
      function board(sn, key, full) {
        return { src: sn.src === 'scout' ? 'scout' : 'monitor', ts: isNum(sn.ts) ? sn.ts : null, T: sn.T, Q: sn.Q, R: isNum(sn.R) ? sn.R : sn.Q - sn.T, rows: Array.isArray(sn.rows) ? sn.rows : null,
          S: sn.S, V: sn.V, chests: sn.chests, owner: isObj(sn.owner) ? sn.owner : null, me: isObj(sn.me) ? sn.me : null, level: sn.level, key: key, snap: sn, full: full === true, noTable: !Array.isArray(sn.rows) };
      }
      for (k in S.snaps) { e = S.snaps[k]; s1 = isObj(e) ? slot(k, e.rawAwId) : null; if (s1 && isNum(e.T) && isNum(e.Q)) s1.c.push(board(e, k, true)); }
      for (k in S.huntSnaps) { e = S.huntSnaps[k]; s1 = isObj(e) ? slot(k, e.rawAwId) : null; if (s1 && isNum(e.T) && isNum(e.Q)) s1.c.push(board(e, k, false)); }
      for (k in S.lists) {
        e = S.lists[k]; s1 = isObj(e) ? slot(k, e.rawAwId) : null;
        if (s1 && isNum(e.T) && isNum(e.Q)) s1.c.push({ src: e.src === 'scout' ? 'scout' : 'monitor', ts: isNum(e.ts) ? e.ts : null, T: e.T, Q: e.Q, R: isNum(e.R) ? e.R : e.Q - e.T, me: isNum(e.m) && e.m > 0 ? { rank: null, kp: e.m } : null, key: k, noTable: true });
      }
      for (k in S.hunt) {
        e = S.hunt[k]; s1 = isObj(e) ? slot(k, e.rawAwId) : null;
        if (s1 && isNum(e.lastQ) && isNum(e.lastR)) s1.c.push({ src: 'monitor', ts: isNum(e.lastTs) ? e.lastTs : null, T: e.lastQ - e.lastR, Q: e.lastQ, R: e.lastR, level: e.level, key: k, noTable: true });
      }
      for (k in S.known) { e = S.known[k]; if (isObj(e)) slot(e.awKey, e.rawAwId); }
      var wp = wishOn ? Wish.get(S.wish, o) : null;
      if (wp && isObj(wp.fav) && typeof wp.fav.b === 'string') {
        s1 = slot(o + '_' + wp.fav.b + (isNum(wp.fav.lvl) ? '_' + wp.fav.lvl : ''), null);
        if (s1) {
          s1.fav = true;
          if (isNum(wp.fav.Q) && isNum(wp.fav.T) && isNum(wp.fav.ts)) s1.c.push({ src: 'scout', ts: wp.fav.ts, T: wp.fav.T, Q: wp.fav.Q, R: Math.max(0, wp.fav.Q - wp.fav.T), ownerKp: isNum(wp.fav.own) ? wp.fav.own : null, level: wp.fav.lvl, kp: isNum(wp.kp) ? wp.kp : null, noTable: true, wish: true });
        }
      }
      var sv = isObj(S.wcand) && Array.isArray(S.wcand.items) ? S.wcand.items : [], svTs = isObj(S.wcand) ? (isNum(S.wcand.t) ? S.wcand.t : (isNum(S.wcand.ts) ? S.wcand.ts : null)) : null;
      for (i = 0; i < sv.length; i++) {
        e = sv[i];
        if (!isObj(e) || e.o !== o || typeof e.b !== 'string' || !e.b) continue;
        s1 = slot(o + '_' + e.b + (isNum(e.lvl) ? '_' + e.lvl : ''), null);
        if (!s1) continue;
        s1.fav = true;
        if (isNum(e.Q) && isNum(e.T) && svTs !== null) s1.c.push({ src: 'survey', ts: svTs, T: e.T, Q: e.Q, R: Math.max(0, e.Q - e.T), ownerKp: isNum(e.own) ? e.own : null, level: e.lvl, kp: isNum(e.kp) ? e.kp : null, noTable: true });
      }
      // số liệu fav của wishlist là bản sao của bảng (giờ fav.ts = giờ máy nhận): đã có bảng góp của chính AW đó thì bỏ, để giờ bảng quyết định nguồn mới nhất
      for (var mb in map) if (map[mb].c.some(function (x) { return !x.noTable; })) map[mb].c = map[mb].c.filter(function (x) { return x.wish !== true; });
      return map;
    }
    // rc21 (C58a): chỉ xét ứng viên của cấp CAO NHẤT (ứng viên không biết cấp coi như ngang cấp cao nhất); cùng cấp thì luật cũ (mới nhất, ưu tiên nguồn có bảng góp)
    function bestCand(s) {
      var mxLv = -1;
      s.c.forEach(function (x) { var l = Hunt.levelOfKey(x.key, null, x.level); if (l !== null && l > mxLv) mxLv = l; });
      var pool = s.c.filter(function (x) { var l = Hunt.levelOfKey(x.key, null, x.level); return l === null || l === mxLv; });
      var c = pool.filter(function (x) { return isNum(x.ts); }).sort(function (a, b) { return b.ts - a.ts; });
      if (!c.length) return pool.length ? pool[0] : null;
      var top = c[0];
      if (top.noTable) for (var i = 1; i < c.length; i++) if (!c[i].noTable && top.ts - c[i].ts <= AW_TABLE_PREFER_MS) return c[i];
      return top;
    }
    function slotIdx(s, prefKey) {
      var m = S.awIndex.map, best = null, i;
      if (prefKey && isNum(m[prefKey])) return m[prefKey];
      for (i = 0; i < s.keys.length; i++) if (isNum(m[s.keys[i]]) && (best === null || m[s.keys[i]] > best)) best = m[s.keys[i]];
      if (best !== null) return best;
      return s.keys.length ? idxOf(s.keys[s.keys.length - 1]) : null;
    }
    function rivalMapNow() {
      var hc = hcfg(), arr = Array.isArray(hc.rivals) ? hc.rivals : Rival.DEFAULT_RIVALS, out = {};
      for (var i = 0; i < arr.length; i++) if (isObj(arr[i]) && isNum(arr[i].id)) out[arr[i].id] = { name: typeof arr[i].name === 'string' ? arr[i].name : '', lead: arr[i].lead === true };
      return out;
    }
    // bảng góp gọn của thẻ /aw: người chơi hạng 1..S, cộng dòng «bạn» và dòng đối thủ ngoài S (tối đa AW_RANK_ROWS_MAX dòng); more / moreMaxKp = những người còn lại ngoài S
    function awRanking(best, myId, rv) {
      if (!best || !Array.isArray(best.rows) || !isNum(best.S) || !Array.isArray(best.V)) return null;
      var Sx = best.S, rows = best.rows.filter(function (r) { return isObj(r) && isNum(r.rank) && isNum(r.kp); }).sort(function (a, b) { return a.rank - b.rank; });
      var inside = [], extra = [], more = 0, moreMax = null, all = [];
      rows.forEach(function (r) {
        var me = isNum(myId) && r.playerId === myId, e = { rank: r.rank, name: typeof r.name === 'string' ? r.name : '', kp: r.kp, me: me, rival: !me && isObj(rv[r.playerId]), pid: r.playerId };
        all.push(e);
        if (r.rank <= Sx) inside.push(e);
        else if (me || e.rival) extra.push(e);
        else { more++; if (moreMax === null || e.kp > moreMax) moreMax = e.kp; }
      });
      var shown = inside.concat(extra);
      if (shown.length > AW_RANK_ROWS_MAX) {
        var keep = shown.filter(function (e) { return e.me || e.rival; }), rest = shown.filter(function (e) { return !(e.me || e.rival); }).slice(0, Math.max(0, AW_RANK_ROWS_MAX - keep.length));
        shown = rest.concat(keep).sort(function (a, b) { return a.rank - b.rank; });
      }
      return { rows: shown, more: more, moreMaxKp: more > 0 ? moreMax : null, total: rows.length, all: all };
    }
    function awInfoCard(p, wantB, wantKey, t) {
      var o = p.o, slots = awSlots(o), bases = Object.keys(slots), i, s, mainS = null;
      if (!bases.length) return null;
      var ratio = function (x) { var b = bestCand(x); return b && isNum(b.Q) && b.Q > 0 ? b.T / b.Q : -1; }, wp = wishOn ? Wish.get(S.wish, o) : null;
      if (wantB && slots[wantB]) mainS = slots[wantB];
      else if (wp && isObj(wp.fav) && slots[wp.fav.b]) mainS = slots[wp.fav.b];
      else {
        for (i = 0; i < bases.length && !mainS; i++) if (slots[bases[i]].fav) mainS = slots[bases[i]];
        if (!mainS) { mainS = slots[bases[0]]; for (i = 1; i < bases.length; i++) if (ratio(slots[bases[i]]) > ratio(mainS)) mainS = slots[bases[i]]; }
      }
      var best = bestCand(mainS), myId = S.profile.playerId, rv = rivalMapNow();
      var raw = mainS.raw || mainS.b, nmz = nameFn(raw), lvl = best && isNum(best.level) ? best.level : (isNum(nmz.level) ? nmz.level : null);
      var key = best && typeof best.key === 'string' ? best.key : mainS.keys[mainS.keys.length - 1];
      var T = best && isNum(best.T) ? best.T : null, Q = best && isNum(best.Q) ? best.Q : null, R = best && isNum(best.R) ? best.R : null;
      var rk = awRanking(best, myId, rv), tableOn = !!rk;
      var me = null, ownerKp = null, ownerPos = null, free = null, rivals = [], plan = null;
      if (best && isObj(best.me) && isNum(best.me.kp) && best.me.kp > 0) me = { rank: isNum(best.me.rank) ? best.me.rank : null, kp: best.me.kp };
      if (best && isNum(best.ownerKp)) ownerKp = best.ownerKp;
      if (tableOn) {
        if (best.owner && isNum(best.owner.kp)) ownerKp = best.owner.kp;
        else if (best.full) ownerKp = 0;
        else if (isNum(T) && best.rows.length < Hunt.DEFAULTS.snapRowsMax) { var sum = 0; best.rows.forEach(function (r) { if (isObj(r) && isNum(r.kp)) sum += r.kp; }); ownerKp = T - sum >= 0 ? T - sum : null; }
        if (isNum(ownerKp) && ownerKp > 0) ownerPos = 1 + rk.all.filter(function (e) { return e.kp >= ownerKp; }).length;       // người bằng KP đứng trước chủ (cùng thứ tự dòng «chủ» trong bảng)
        var taken = {}, fr = [];
        rk.all.forEach(function (e) { taken[e.rank] = true; });
        for (i = 1; i <= best.S; i++) if (!taken[i]) fr.push(i);
        free = fr.length ? fr : null;
        rk.all.filter(function (e) { return e.rival; }).sort(function (a, b) { return ((rv[b.pid].lead ? 1 : 0) - (rv[a.pid].lead ? 1 : 0)) || (a.rank - b.rank); }).forEach(function (e) {
          rivals.push({ name: rv[e.pid].name || e.name, rank: e.rank, kp: e.kp, gap: me ? e.kp - me.kp : null });
        });
        var entry = Hunt.makeEntry(best.snap, me ? me.kp : 0, S.rival, hcfg({ tier: 'lock' })), lk = isObj(entry) && isObj(entry.lockNow) && isNum(entry.lockNow.x) && entry.lockNow.x > 0 ? entry.lockNow : null;
        if (isObj(entry) && entry.state !== 'gone') {
          if (me) {
            if (lk && entry.state !== 'locked') plan = { kind: 'staked', x: lk.x, rank: isNum(lk.rank) ? lk.rank : null, net: isNum(lk.net) ? lk.net : null };
            else if (entry.state === 'locked' || entry.state === 'shielded') plan = { kind: 'safe', state: entry.state };       // đang cọc và không cần nạp thêm
          } else if (entry.state === 'locked') plan = null;
          else if ((entry.state === 'strike' || entry.state === 'ready') && lk) plan = { kind: 'open', x: lk.x, rank: isNum(lk.rank) ? lk.rank : null, net: isNum(lk.net) ? lk.net : null };
          else plan = { kind: 'closed', kp: isNum(entry.lockEntryR) && isNum(R) ? Math.max(0, R - entry.lockEntryR) : null };       // chưa biết còn bao nhiêu KP nữa thì mở: kp = null
        }
      } else if (best && !me && isNum(best.kp) && best.kp > 0) plan = { kind: 'closed', kp: best.kp };
      var ageSec = best && isNum(best.ts) ? Math.max(0, Math.floor((t - best.ts) / 1000)) : null;
      var others = [];
      bases.forEach(function (b) {
        if (b === mainS.b) return;
        var sl = slots[b], bc = bestCand(sl), nm2 = nameFn(sl.raw || sl.b), lv2 = bc && isNum(bc.level) ? bc.level : (isNum(nm2.level) ? nm2.level : null);
        others.push({ idx: slotIdx(sl, null), awName: nm2.name, lvl: lv2, Q: bc ? bc.Q : null, T: bc ? bc.T : null, R: bc ? bc.R : null, rt: bc && isNum(bc.Q) && bc.Q > 0 && isNum(bc.R) ? bc.R / bc.Q : 2 });
      });
      others.sort(function (a, b) { return (a.rt - b.rt) || ((a.idx || 0) - (b.idx || 0)); });
      var card = { type: 'AWINFO', aw: { awKey: key, idx: slotIdx(mainS, wantKey || (best ? best.key : null)), ownerName: p.n || '', awName: nmz.name, awShort: nmz.short, level: lvl, rawAwId: mainS.raw || null, o: o, b: mainS.b },
        guild: { g: p.g || '', gr: isNum(p.gr) ? p.gr : null }, fav: mainS.fav || !!(wp && isObj(wp.fav) && wp.fav.b === mainS.b), multi: bases.length > 1, T: T, Q: Q, R: R,
        src: best ? best.src : 'monitor', ageSec: ageSec, ranking: rk ? { rows: rk.rows, more: rk.more, moreMaxKp: rk.moreMaxKp, total: rk.total + (isNum(ownerKp) && ownerKp > 0 ? 1 : 0) } : null,
        S: tableOn ? best.S : null, V: tableOn ? best.V : null, chests: tableOn && Array.isArray(best.chests) ? best.chests : null, noTable: !tableOn,
        ownerKp: ownerKp, ownerPos: ownerPos, free: free, me: me, rivals: rivals, plan: plan,
        survey: best && best.src === 'survey' ? { ageSec: ageSec, stale: ageSec !== null && ageSec * 1000 > AW_STALE_SURVEY_MS } : null,
        others: others.map(function (x) { return { idx: x.idx, awName: x.awName, lvl: x.lvl, Q: x.Q, T: x.T, R: x.R }; }) };
      if (!card.ownerName && !card.aw.ownerName) card.aw.ownerName = '';
      return card;
    }
    function awCommand(arg, byO, t) {
      if (arg === '') { noteSend({ type: 'NOTE', kind: 'USAGE', cmd: 'aw' }); return; }
      var tg = parseTarget(arg, byO, true);
      if (tg.kind === 'bad') { noteSend({ type: 'NOTE', kind: 'USAGE', cmd: 'aw' }); return; }
      if (tg.kind === 'none') { noteSend(notFoundCard('aw', tg, byO)); return; }
      if (tg.kind === 'many') { noteSend(manyCard('aw', tg)); return; }
      var pk = tg.key ? Hunt.awParts(tg.key, null) : null, card = awInfoCard(tg.p, pk ? pk.b : null, tg.key || null, t);
      if (!card) { var pv = personView(tg.p); noteSend({ type: 'NOTE', kind: 'NOAW', o: pv.o, label: pv.label, name: pv.name }); return; }
      noteSend(card);
    }

    // người ra quyết định gửi tin săn/ra-đa: tab dẫn đầu (hoặc app chưa start: test)
    function actingLeader() { return !running || relayLead; }
    function relayFlush(keys) { try { flush(false, keys || RELAY_KEYS); } catch (e) { /* bỏ qua */ } }

    // ---- độ lệch đồng hồ giữa máy trinh sát và máy này
    function pushSkew(d) {
      if (!isNum(d)) return;
      skewSamples.push(d);
      if (skewSamples.length > RELAY_DEFAULTS.skewMax) skewSamples.shift();
    }
    function skewMs() {
      if (!skewSamples.length) return 0;
      var a = skewSamples.slice().sort(function (x, y) { return x - y; });
      return a[Math.floor(a.length / 2)];
    }

    // ---- cũ/mới: cùng awKey và Q: T nhỏ hơn thì bỏ; T bằng nhau thì (nguồn trinh sát) srcTs không lớn hơn thì bỏ. Bảng macro T bằng nhau vẫn nhận như rc8.
    function snapOlder(cur, snap) {
      if (!cur || cur.Q !== snap.Q || !isNum(cur.T)) return false;
      if (snap.T < cur.T) return true;
      if (snap.T === cur.T && snap.src === 'scout') {
        if (cur.src === 'scout' && isNum(cur.sts) && isNum(snap.sts)) return snap.sts <= cur.sts;
        return isNum(cur.ts) && isNum(snap.ts) ? snap.ts <= cur.ts : false;
      }
      return false;
    }
    function tsRaw(s) { return s && s.src === 'scout' && isNum(s.sts) ? s.sts : (s ? s.ts : null); }

    // rc22 (C59a) việc 1: bảng có hàng của tài khoản chính với KP > 0 thì tài khoản chính ĐÃ CỌC. Mục list TẠM dựng từ bảng (cùng dạng một mục của getContributions + cờ tmp: true).
    // Vòng đời mục tạm: danh sách thật về (có khóa này) thì thay thế (không còn cờ tmp); danh sách thật KHÔNG có khóa này thì mục tạm VẪN GIỮ (danh sách của macro cập nhật chậm; bằng chứng là bảng, không đếm «vắng» ở onList,
    // nên không nhảy qua lại gây tin «mới cọc» giả); hết khi: bảng của cấp cao hơn về (dropOldLevels), bảng không còn ở pha nhận KP (relayNoKp: AW đã đầy / đổi pha), hoặc quá pruneAfterMs không có bảng nào làm mới (prune).
    // Chỉ khi AW còn thiếu KP (R > 0): bảng đã đầy (R = 0) mà Firebase còn giữ thì thường là AW xong từ lâu (danh sách của game đã bỏ), dựng mục tạm cho nó chỉ sinh tin thừa; AW đó đi nhánh cũ như rc21.
    function snapStaked(snap) { return isObj(snap.me) && isNum(snap.me.kp) && snap.me.kp > 0 && isNum(snap.R) && snap.R > 0; }
    function listRewardOf(snap) {
      var rank = snap.me ? snap.me.rank : null;
      var ch = rank !== null && Array.isArray(snap.chests) ? snap.chests[rank - 1] : null;
      var hasChest = !!(ch && ch.icon);
      return { hasChest: hasChest, reward: hasChest ? { kp: ch.kp, shards: ch.shards, value: ch.value, icon: ch.icon, unknown: [], books: ch.books || [] } : { kp: 0, shards: 0, value: 0, icon: null, unknown: [], books: [] } };
    }
    function tmpListOf(snap) {
      var rw = listRewardOf(snap);
      return { awKey: snap.awKey, ownerId: snap.ownerId, ownerName: snap.ownerName, rawAwId: snap.rawAwId, m: snap.me.kp, T: snap.T, Q: snap.Q, R: snap.R, reward: rw.reward, hasChest: rw.hasChest, ts: snap.ts, tmp: true };
    }

    function onSnapRelay(rd, o) {
      var scout = isObj(o) && o.src === 'scout';
      var pid = S.profile.playerId;
      if (pid === null || pid === undefined) {
        if (scout && typeof o.name === 'string') {                      // chưa có hồ sơ người chơi: giữ bảng mới nhất mỗi tên, xử lý khi hồ sơ tới
          if (!heldBoards[o.name]) { if (heldN >= RELAY_DEFAULTS.heldMax) return; heldN++; }
          heldBoards[o.name] = { rd: rd, srcTs: o.srcTs };
        }
        return;
      }
      var t = now();
      var pr = typeof Parse.parseDetailEx === 'function' ? Parse.parseDetailEx(rd, pid, t, cfg) : null;
      var snap = pr ? pr.value : Parse.parseDetail(rd, pid, t, cfg);
      if (!snap) { if (pr && pr.reason === 'no_required_kp') relayNoKp(rd, scout, o); return; }       // AW không ở giai đoạn nhận KP: bình thường, không log
      if (snap.ownerId === pid) return;                                // AW của chính tôi: bỏ hoàn toàn
      var k = snap.awKey;
      if (scout) {
        var sts = isNum(o.srcTs) ? o.srcTs : null; snap.sts = sts; snap.src = 'scout'; snap.ts = sts === null ? t : Math.min(sts + skewMs(), t);
        var pkC = Hunt.awParts(k, snap.rawAwId);       // rc13: ghi giờ nội dung bảng đổi lần cuối (cho luật hạ nhịp AW đứng im)
        if (pkC && !(isNum(boardChgAt[pkC.key]) && boardChgAt[pkC.key] >= snap.ts)) boardChgAt[pkC.key] = snap.ts;
      }
      else snap.src = 'game';
      var staked = !!S.lists[k];
      var prev = S.snaps[k] || S.huntSnaps[k] || null;
      if (snapOlder(prev, snap) && !(isObj(o) && o.same === true && !staked && prev && snap.T === prev.T)) return;
      if (lowerThanCurrent(k, snap)) return;       // rc21 (C58a): bảng của cấp THẤP hơn cấp Monitor đang giữ cho AW này: cũ, bỏ
      var lead = actingLeader();
      if (lead) { try { levelUpWatch(snap); } catch (eLu) { log('tự bỏ theo dõi sát (lên cấp) lỗi: ' + (eLu && eLu.message)); } }       // rc22 (C59a) L1: AW đang /watch lên cấp cao hơn cấp đang giữ
      // rc22 (C59a): bảng (trinh sát hoặc macro) đã có hàng của tài khoản chính với KP > 0 = tài khoản chính ĐÃ CỌC, dù danh sách đóng góp thật (S.lists) chưa về.
      // Dựng mục list TẠM từ bảng (tmp: true) để đi nhánh «đã cọc» như AW có trong S.lists: không đi nhánh săn (tin wishlist NEAR / JUMP «Đang vào được» chỉ dành cho AW tài khoản chính CHƯA có KP).
      var tmpNew = false;
      if (!staked && snapStaked(snap)) { S.lists[k] = tmpListOf(snap); mk('lists'); staked = true; tmpNew = true; }
      // rc12: chủ nhà nằm trong wishlist: cập nhật vòng đời; wfav = đây là AW yêu thích đang canh của người đó
      var wp = wishOn && lead ? Wish.get(S.wish, snap.ownerId) : null, wfav = false;
      if (wp) { try { wfav = wishBoard(rd, snap, t); } catch (eWb) { log('wishlist: bảng lỗi: ' + (eWb && eWb.message)); } }
      if (staked) {
        var prevS = S.snaps[k] || null;
        S.snaps[k] = snap;
        idxOf(k);
        var pn = notePending();
        if (!(k in pn.snapPrev)) pn.snapPrev[k] = prevS;
        if (tmpNew && !(k in pn.listPrev)) pn.listPrev[k] = null;
        mk('snaps');
        if (scout || S.lists[k].tmp === true) syncListFromSnap(k, snap);
        schedule();
      } else if (lead) huntIn(snap, scout, wfav ? snap.ownerId : null);
      if (tmpNew && lead) sweepHunt(t);       // rc22: mục săn / tin săn đang sống của AW này được chốt như khi AW vào danh sách cọc (luật sweep inLists), không còn tin wishlist NEAR / JUMP
      dropOldLevels();       // rc21 (C58a): bảng của cấp L về: bỏ mục săn / bảng săn (và bảng trinh sát không còn cọc) của cùng AW có cấp < L. Không sửa / xóa tin Telegram nào.
      S.known = Hunt.noteKnown(S.known, snap, t, hcfg()); mk('known');
      if (lead) radarCheck(prev, snap);
      relayWant(false);
    }

    // rc10: bảng của AW KHÔNG ở giai đoạn nhận KP (không có requiredKnowledgePoints; AW đã xong hoặc đang chuyển pha): trạng thái bình thường, không log lỗi.
    // AW đó coi như `gone` cho tới khi có bảng hợp lệ: tin săn đang sống được sửa thành bản cuối một lần, want không ưu tiên nó nữa.
    var noKpN = 0;
    function awKeyOfRd(rd) {
      var ph = isObj(rd) && Array.isArray(rd.ancientWonderPhases) ? rd.ancientWonderPhases[0] : null, ent = isObj(rd) && Array.isArray(rd.cityEntities) ? rd.cityEntities[0] : null;
      var pi = isObj(rd) && isObj(rd.playerInfo) ? rd.playerInfo : {}, oid = isNum(pi.player_id) ? pi.player_id : (isObj(ph) && isNum(ph.playerId) ? ph.playerId : null);
      return oid !== null && isObj(ent) && typeof ent.id === 'string' && ent.id ? oid + '_' + ent.id : null;
    }
    // rc22 (C59a) việc 2: bảng KHÔNG ở pha nhận KP (AW vừa lên cấp, cấp mới chưa nhận KP) vẫn cho biết CẤP của AW (hậu tố của ent.id). Ghi cấp đó theo base vào noKpLv; «cấp hiện tại» (baseLevels) tính cả nó,
    // nên dropOldLevels xóa mục săn / bảng săn của cấp thấp hơn (mục strike của cấp cũ hết kẹt ở bậc 2). noKpLv chỉ ở bộ nhớ: sau khi tải lại trang kênh nối giao lại mọi bảng (kể cả bảng no-KP) và relayNoKp ghi lại.
    // Đồng thời đặt boardChgAt (giờ nội dung bảng đổi lần cuối) cho bảng no-KP để luật hạ nhịp 30 phút (rc13) áp dụng, kể cả sau tải lại trang.
    var noKpLv = {};
    function noKpSeen(rd, k, scout, o) {
      var ent = isObj(rd) && Array.isArray(rd.cityEntities) ? rd.cityEntities[0] : null;
      var pk = isObj(ent) ? Hunt.awParts(k, ent.id) : null, lv = pk ? Hunt.levelOfKey(k, ent.id, ent.level) : null;
      if (!pk || lv === null) return;
      var cur = baseLevels()[pk.key];
      if (isNum(cur) && lv < cur) return;          // bảng no-KP của cấp THẤP hơn cấp đang giữ (về muộn): cũ, bỏ
      var pi = isObj(rd.playerInfo) ? rd.playerInfo : {};
      try { levelUpCheck(pk, lv, ent.id, typeof pi.name === 'string' ? pi.name : ''); } catch (eLu) { log('tự bỏ theo dõi sát (lên cấp) lỗi: ' + (eLu && eLu.message)); }
      if (!(noKpLv[pk.key] >= lv)) noKpLv[pk.key] = lv;
      if (scout) {
        var t = now(), sts = isObj(o) && isNum(o.srcTs) ? o.srcTs : null, ts = sts === null ? t : Math.min(sts + skewMs(), t);
        if (!(isNum(boardChgAt[pk.key]) && boardChgAt[pk.key] >= ts)) boardChgAt[pk.key] = ts;
      }
      dropOldLevels();
    }
    function relayNoKp(rd, scout, o) {
      noKpN++;
      if (!actingLeader()) return;
      var k = awKeyOfRd(rd), h = k ? S.hunt[k] : null;
      if (k) { try { noKpSeen(rd, k, scout, o); } catch (eNk) { log('bảng không nhận KP: ghi cấp lỗi: ' + (eNk && eNk.message)); } }
      if (k && isObj(S.lists[k])) { try { fullStaked(k, scout); } catch (eFs) { log('tin «AW đã đầy» (AW đã có KP) lỗi: ' + (eFs && eFs.message)); } }       // rc26 (C68): TRƯỚC khi mục tạm bị xóa (cần số KP đã nạp)
      if (k && isObj(S.lists[k]) && S.lists[k].tmp === true) { delete S.lists[k]; mk('lists'); }       // rc22 (việc 1): mục list TẠM của AW đã đầy / đổi pha thì hết (như mục thật vắng khỏi danh sách)
      if (wishOn && k) {                 // rc12: AW yêu thích đang canh không còn ở pha nhận KP => xin quét người ngay để tìm AW yêu thích hiện tại
        try {
          var wk = Hunt.awParts(k, null);
          if (wk && Wish.get(S.wish, wk.o)) {
            var wr = Wish.onBoard(S.wish, wk.o, { b: wk.b, noKp: true }, now(), wcfg());
            if (wr.changed) wishSave(wr.w, true);
            if (wr.ask) { wishForce = true; relayWant(true); }
          }
        } catch (eWn) { log('wishlist: bảng không nhận KP lỗi: ' + (eWn && eWn.message)); }
      }
      if (!isObj(h) || S.lists[k] || (h.state === 'gone' && h.final === true) || !isNum(h.lastQ) || !isNum(h.lastR)) return;
      var t = now(), pk = Hunt.awParts(k, h.rawAwId), w = pk ? S.watch[pk.key] : null;
      var gs = { awKey: k, rawAwId: h.rawAwId, ownerName: h.ownerName, level: h.level, Q: h.lastQ, R: h.lastR, T: h.lastQ - h.lastR, ts: t, V: [], me: null };
      var fin = { state: 'gone', tier: null, lockNow: null, shield: null, alt: null, zone: null, waitToZone: null, rivalName: null };
      var r = Hunt.huntStep(h, gs, fin, t, hcfg(), S.global, { idx: idxOf(k), watched: !!(w && w.p === 1), watchedAt: w && isNum(w.at) ? w.at : undefined, src: scout ? 'scout' : 'macro', nameOf: nameFn });
      if (r.err) log('thẻ săn: huntStep lỗi: ' + r.err);       // rc26 (C71, T6)
      if (r.h) S.hunt[k] = r.h;
      mk('hunt');
      if (r.actions && r.actions.length) { enqueue(r.actions); relayFlush(['hunt']); }
      if (h.final !== true && r.h && r.h.final === true) { try { fullHunt(k, r.h, null, scout, t); } catch (eFh) { log('tin «AW đã đầy» (AW đang săn) lỗi: ' + (eFh && eFh.message)); } }       // rc26 (C68): tin 🎯 còn sống vừa được chốt vì AW đầy
    }

    // ---- trần chuông chung (rc10): tối đa bellMax chuông loại strike (thẻ HUNT, thẻ hành động lý do ENTRY) mỗi bellWindowMs trượt; vượt trần thì gửi KHÔNG chuông,
    // và cứ mỗi bellWindowMs, nếu có tin bị hạ chuông, gửi MỘT tin tổng có chuông (thẻ HUNT_LIST với bellN). Trạng thái ở S.bell (kho, chỉ tab dẫn đầu ghi).
    function normBell(b) {
      var o = isObj(b) ? b : {};
      return { rings: Array.isArray(o.rings) ? o.rings.filter(isNum).slice(-50) : [], demoted: isObj(o.demoted) ? o.demoted : {}, firstAt: isNum(o.firstAt) ? o.firstAt : null, lastSummaryAt: isNum(o.lastSummaryAt) ? o.lastSummaryAt : null };
    }
    function bellCfg() {
      var c = isObj(cfg.bell) ? cfg.bell : {};
      return { max: isNum(c.max) && c.max >= 0 ? Math.floor(c.max) : RELAY_DEFAULTS.bellMax, windowMs: isNum(c.windowMs) && c.windowMs > 0 ? c.windowMs : RELAY_DEFAULTS.bellWindowMs,
        delayMs: isNum(c.summaryDelayMs) && c.summaryDelayMs >= 0 ? c.summaryDelayMs : RELAY_DEFAULTS.bellSummaryDelayMs };
    }
    function isStrikeBell(a) {
      return isObj(a) && a.type === 'SEND' && a.sound === true && isObj(a.card) && (a.card.type === 'HUNT' || (a.card.type === 'ARM' && isObj(a.card.entry) && a.card.entry.state === 'strike'));       // thẻ ARM (mức 2) chỉ kêu vì entry vào strike (lý do ENTRY, hoặc WINDOW/CREEP… cùng lúc); CRITICAL/EXPOSED có chuông riêng của engine: không bị hạ
    }
    function capBells(actions) {
      if (!relayOn || !Array.isArray(actions) || !actions.length || !actingLeader()) return actions;
      var any = false, i;
      for (i = 0; i < actions.length; i++) if (isStrikeBell(actions[i])) { any = true; break; }
      if (!any) return actions;
      var t = now(), bc = bellCfg(), b = S.bell = normBell(S.bell), out = actions.slice();
      b.rings = b.rings.filter(function (ts) { return t - ts < bc.windowMs && ts <= t; });
      for (i = 0; i < out.length; i++) {
        var a = out[i];
        if (!isStrikeBell(a)) continue;
        if (b.rings.length < bc.max) b.rings.push(t);
        else {
          out[i] = assign({}, a, { sound: false });
          var dk0 = isObj(a.card.aw) && typeof a.card.aw.awKey === 'string' ? a.card.aw.awKey : null;
          if (dk0 !== null) { b.demoted[dk0] = t; if (b.firstAt === null) b.firstAt = t; }
        }
      }
      mk('bell'); relayFlush(['bell']);
      return out;
    }
    // AW đang ở điểm ra tay (strike) trong số AW bị hạ chuông: hàng cho tin tổng
    function bellRows(keys, t) {
      var rows = [];
      keys.forEach(function (k) {
        var h = S.hunt[k], list = S.lists[k], sn = S.snaps[k], pk = Hunt.awParts(k, list ? list.rawAwId : (h ? h.rawAwId : null)), w = pk ? S.watch[pk.key] : null, nm;
        if (!list && isObj(h) && h.state === 'strike') {
          nm = nameFn(h.rawAwId);
          var pl = isObj(h.plan) ? h.plan : null;
          rows.push({ idx: isNum(h.idx) ? h.idx : idxOf(k), ownerName: h.ownerName || '', awName: nm.name, R: h.lastR, Q: h.lastQ, state: 'strike', p: w && w.p === 1 ? 1 : 0,
            lastBoardAgeSec: isNum(h.lastTs) ? Math.max(0, Math.floor((t - h.lastTs) / 1000)) : null, opt: pl && isNum(pl.x) ? { tier: pl.tier, x: pl.x, rank: pl.rank, total: pl.total, net: pl.net } : null });
        } else if (list && sn && entryStateMap[k] === 'strike') {
          nm = nameFn(list.rawAwId);
          rows.push({ idx: idxOf(k), ownerName: list.ownerName || '', awName: nm.name, R: sn.R, Q: sn.Q, state: 'strike', p: w && w.p === 1 ? 1 : 0, lastBoardAgeSec: isNum(sn.ts) ? Math.max(0, Math.floor((t - sn.ts) / 1000)) : null, opt: null });
        }
      });
      return rows;
    }
    function bellSummary(t) {
      var b = S.bell = normBell(S.bell), bc = bellCfg(), keys = Object.keys(b.demoted);
      if (!keys.length || b.firstAt === null) return;
      if (t - b.firstAt < bc.delayMs) return;
      if (b.lastSummaryAt !== null && t - b.lastSummaryAt < bc.windowMs) return;
      var rows = bellRows(keys, t);
      b.demoted = {}; b.firstAt = null; mk('bell');
      if (!rows.length) { relayFlush(['bell']); return; }          // các AW đó đã qua điểm ra tay: không còn gì để báo
      b.lastSummaryAt = t;
      var card = { v: 1, type: 'HUNT_LIST', layer: 'L3', now: t, aw: null, buttons: [], items: rows, total: rows.length, cap: isNum(hcfg().wantMax) ? hcfg().wantMax : 150, bellN: rows.length };
      var muted = isObj(S.global) && isNum(S.global.mutedUntil) && t < S.global.mutedUntil;
      queue.enqueue({ type: 'SEND', key: 'G:bell:' + t, layer: 'L3', sound: !muted, card: wishTagCard(card) });
      relayFlush(['bell']);
    }

    // bảng trinh sát mới hơn danh sách đóng góp (cùng Q): dựng bản list mới từ bảng để policy không im lặng (BEHIND). KHÔNG noteListPacket, KHÔNG đụng missCount.
    function syncListFromSnap(k, snap) {
      var list = S.lists[k];
      if (!list || !(snap.T > list.T) || snap.Q !== list.Q) return;
      var rw = listRewardOf(snap), reward = rw.reward, hasChest = rw.hasChest;
      var pn = notePending();
      if (!(k in pn.listPrev)) pn.listPrev[k] = list;
      var nl = assign({}, list, { T: snap.T, Q: snap.Q, R: snap.R, m: snap.me ? snap.me.kp : list.m, reward: reward, hasChest: hasChest, ts: snap.ts, src: 'scout' });
      S.lists[k] = nl;
      mk('lists');
      // mẫu cho hazard: tối đa một mẫu mỗi 5 phút mỗi AW từ nguồn trinh sát
      if (!isNum(scoutSampleAt[k]) || snap.ts - scoutSampleAt[k] >= RELAY_DEFAULTS.hazardSampleMs) {
        scoutSampleAt[k] = snap.ts;
        S.histories[k] = Hazard.appendSample(S.histories[k] || [], { ts: snap.ts, T: nl.T, Q: nl.Q, m: nl.m }, hazCfg);
        mk('histories');
      }
    }

    // AW chưa cọc: săn
    function huntIn(snap, scout, wishO) {
      var t = now(), k = snap.awKey;
      S.huntSnaps = Hunt.putSnap(S.huntSnaps, snap, hcfg());
      var hs = S.huntSnaps[k];
      if (hs) { hs.src = snap.src; hs.sts = isNum(snap.sts) ? snap.sts : null; }
      var pk = Hunt.awParts(k, snap.rawAwId), w = pk ? S.watch[pk.key] : null;
      if (pk && wishOn && myOffQuiet(myOffDrop(), pk.o, pk.key)) { mk('huntSnaps'); return; }     // rc24: /myaw off: AW của người bị bỏ: giữ bảng (huntSnaps), không săn, không phát thẻ
      var entry, wish = null;
      if (wishO !== null && wishO !== undefined && pk) {
        // rc12 (đặc tả mục 6): AW yêu thích của người trong wishlist: tính ở tầng KHÓA CHẮC; có phương án đáng (lời >= minGain) là kêu chuông ngay,
        // không chờ vào vùng kẻ cướp (trạng thái `ready` của tầng khóa chắc được coi là `strike`). Trước đó có một tin «sắp mở» không chuông.
        entry = Hunt.makeEntry(snap, 0, S.rival, hcfg({ tier: 'lock' }));
        try {
          if (entry) {
            var open = entry.state === 'strike' || entry.state === 'ready';
            if (entry.state === 'ready') entry.state = 'strike';
            var ne = Wish.noteEntry(S.wish, wishO, { b: pk.b, Q: snap.Q, R: snap.R, open: open, entryR: isNum(entry.lockEntryR) ? entry.lockEntryR : null }, t, wcfg());
            if (ne.changed) wishSave(ne.w, ne.pre);
            wish = Wish.wishBlock(Wish.get(S.wish, wishO), snap, wcfg());
            if (ne.pre) wishPre(snap, entry, ne, wish, scout);
          }
        } catch (eWe) { log('wishlist: điểm vào lỗi: ' + (eWe && eWe.message)); }
      } else entry = Hunt.makeEntry(snap, 0, S.rival, hcfg());
      var h0 = isObj(S.hunt[k]) ? S.hunt[k] : null, wasFinal = !h0 || h0.final === true || (h0.Q !== undefined && h0.Q !== snap.Q);       // rc26 (C68): h0.Q khác = pha mới, tin cũ không còn được chốt
      var r = Hunt.huntStep(S.hunt[k] || null, snap, entry, t, hcfg(), S.global,
        { idx: idxOf(k), watched: !!(w && w.p === 1), watchedAt: w && isNum(w.at) ? w.at : undefined, src: scout ? 'scout' : 'macro', nameOf: nameFn, wish: wish });
      if (r.err) log('thẻ săn: huntStep lỗi: ' + r.err);       // rc26 (C71, T6)
      if (r.h) S.hunt[k] = r.h;
      mk('hunt', 'huntSnaps');
      if (r.actions && r.actions.length) { enqueue(r.actions); relayFlush(['hunt']); }
      // rc26 (C68): bảng đã đủ KP (R <= 0) vừa làm tin 🎯 còn sống được chốt «gone» => tin «AW đã đầy» (A1 khi tài khoản chính có hàng trên bảng cuối, A3 khi không)
      if (!wasFinal && isNum(snap.R) && snap.R <= 0 && entry && entry.state === 'gone' && r.h && r.h.final === true) {
        try { fullHunt(k, r.h, snap, scout, t); } catch (eFh) { log('tin «AW đã đầy» (AW đang săn) lỗi: ' + (eFh && eFh.message)); }
      }
      if (wishO !== null && wishO !== undefined && pk) { try { wishNotify(snap, entry, wishO, pk, wish, scout, t); } catch (eWn) { log('wishlist: tin nhắc lỗi: ' + (eWn && eWn.message)); } }
    }
    // rc14: hai tin nhắc của wishlist cho AW yêu thích mà tài khoản chính CHƯA có KP trên bảng (đặc tả mục 13).
    // rc17: «nhắc lại» (JUMP) GẮN VÀO near. NEAR: lần đầu trong một cấp mà 0 < còn thiếu <= mức «còn thiếu» (đặt mốc). JUMP: sau đó, mỗi khi KP cộng dồn từ mốc >= mức «nhắc lại» (dời mốc).
    // Cả hai tin cùng luật chuông: có chuông (L1) khi AW đang mở cho tài khoản chính vào (strike có phương án); không thì L3 im lặng. Cả hai có nút 🔕 (tắt tới cấp sau).
    function wishNotify(snap, entry, wishO, pk, wish, scout, t) {
      var own = isObj(snap.owner) && isNum(snap.owner.kp) ? snap.owner.kp : null;
      var nn = Wish.noteNotify(S.wish, wishO, { b: pk.b, Q: snap.Q, T: snap.T, own: own }, isNum(snap.ts) ? snap.ts : t, wcfg());
      if (nn.changed) wishSave(nn.w, !!(nn.near || nn.jump));
      if (!nn.near && !nn.jump) return;
      var wp = Wish.get(S.wish, wishO), base = { v: 1, type: 'WISH', now: t, aw: awBlockOf(snap), buttons: [], snap: { Q: snap.Q, T: snap.T, R: snap.R }, wish: wish, kbOpt: wishO,
        kbMute: { o: wishO, Q: snap.Q, tag: Wish.awTag(pk.b) },
        dataAgeSec: isNum(snap.ts) ? Math.max(0, Math.floor((t - snap.ts) / 1000)) : null, src: scout ? 'scout' : 'macro' };
      var open = !!entry && entry.state === 'strike', plan = open ? Hunt.planOf(entry) : null, bell = open && !!plan, pl = plan ? { x: plan.x, rank: plan.rank, gain: plan.gain } : null;
      if (nn.near) {
        enqueue([{ type: 'SEND', key: 'G:wnear:' + snap.awKey + ':' + t, layer: bell ? 'L1' : 'L3', sound: bell,
          card: assign({}, base, { kind: 'NEAR', layer: bell ? 'L1' : 'L3', plan: pl, kp: wp && isNum(wp.kp) ? wp.kp : null }) }]);
      }
      if (nn.jump) {
        enqueue([{ type: 'SEND', key: 'G:wjump:' + snap.awKey + ':' + t, layer: bell ? 'L1' : 'L3', sound: bell,
          card: assign({}, base, { kind: 'JUMP', layer: bell ? 'L1' : 'L3', plan: pl, dT: nn.jump.dT, dOwn: nn.jump.dOwn, dtMs: nn.jump.dtMs, T0: nn.jump.T0 }) }]);
      }
    }
    // rc14: bảng chọn mức nhắc dưới một tin (nút wo / wx / wn / wj). Trả { text, markup } cho lớp Telegram (đổi bàn phím của chính tin vừa bấm).
    function wishOptButton(u, t) {
      var o = u.idx, p = Wish.get(S.wish, o);
      if (!p) return 'Người này không còn trong wishlist';
      var F = M.Format, said = '';
      if (u.code === 'wn' || u.code === 'wj') {
        var patch = u.code === 'wn' ? { near: u.val } : { jump: u.val };
        var so = Wish.setOpt(S.wish, o, patch);
        if (!so.ok) return 'Mức không hợp lệ';
        if (so.changed) wishSave(so.w, true);
        var sv = Wish.optOf(S.wish, o), svv = u.code === 'wn' ? sv.near : sv.jump;       // in mức ĐÃ LƯU (kho kẹp ở OPT_MAX), không in số của nút
        said = (u.code === 'wn' ? 'Nhắc khi còn thiếu: ' : 'Nhắc lại khi được cộng thêm: ') + (svv > 0 ? (u.code === 'wn' ? '≤ ' : '≥ ') + svv + ' KP' : 'tắt') + (p.n ? ' · ' + p.n : '');
      } else said = u.code === 'wx' ? 'Đã lưu' : 'Chọn mức nhắc' + (p.n ? ' cho ' + p.n : '');
      var op = Wish.optOf(S.wish, o);
      var menu = u.code === 'wx' ? null : F.wishOptRows(o, p.n, { near: op.near, jump: op.jump }, Wish.OPT_PRESETS);
      var kb = F.wishOptApply(u.markup, o, menu);
      return kb ? { text: said, markup: kb, edited: false } : said;
    }
    // rc17: nút «🔕 Tắt nhắc AW này» (a:wm:<mã người>:<Q>:<nhãn b>) dưới tin NEAR và JUMP. Tắt near + nhắc lại của người này cho cấp (b, Q) đang canh, tới khi cấp đổi (tự bật lại).
    // Nút trên tin của cấp trước / AW khác, hoặc bấm lại: vô hại (không đổi kho). Đã bấm được thì bỏ hàng nút 🔕 khỏi bàn phím của tin đó.
    function wishMuteButton(u, t) {
      var o = u.idx, p = Wish.get(S.wish, o);
      if (!p) return 'Người này không còn trong wishlist';
      var F = M.Format, mr = Wish.muteTier(S.wish, o, u.val, u.tag);
      if (mr.status === 'old') return 'Tin của cấp trước, không đổi gì';
      if (mr.status !== 'ok' && mr.status !== 'already') return 'Người này không còn trong wishlist';
      if (mr.changed) wishSave(mr.w, true);
      var said = F.wishReply(mr.status === 'ok' ? 'muted' : 'muted_again', { w: p.w, n: p.n, o: p.o });
      var kb = F.wishMuteApply(u.markup, o);
      return kb ? { text: said, markup: kb, edited: false } : said;
    }
    // rc14: /wishopt, /wishopt near N, /wishopt jump M, /wishopt <tên | W3> near N jump M, /wishopt <tên | W3> clear. Trả true nếu đã xử lý.
    function wishOptCommand(text, t) {
      var m = /^\/wishopt(?:@\S+)?(?:\s+([\s\S]*))?$/i.exec(typeof text === 'string' ? text.trim() : '');
      if (!m) return false;
      var arg = (m[1] || '').trim().replace(/\s+/g, ' ');
      if (arg === '') { var g0 = Wish.optOf(S.wish, null); wishReply('opt_state', { near: g0.near, jump: g0.jump, people: Wish.optList(S.wish), notice: Wish.noticeOn(S.wish) }); return true; }
      // rc20: /wishopt notice on|off = bật / tắt tin «đổi AW fav» (cờ toàn cục). «notice» không bao giờ là tên người; thiếu on/off hay thừa chữ → cách dùng
      if (/^notice(?:\s|$)/i.test(arg)) {
        var nm = /^notice (on|off)$/i.exec(arg);
        if (!nm) { wishReply('opt_usage'); return true; }
        var sn = Wish.setOpt(S.wish, null, { notice: nm[1].toLowerCase() === 'on' });
        if (!sn.ok) { wishReply('opt_usage'); return true; }
        if (sn.changed) wishSave(sn.w, true);
        wishReply('opt_notice', { on: Wish.noticeOn(S.wish) });
        return true;
      }
      var tail = /^(.*?)\s*((?:(?:^|\s)(?:near|jump)\s+\d{1,6})+|(?:^|\s)clear)$/i.exec(arg);
      if (!tail) { wishReply('opt_usage'); return true; }
      var who = tail[1].trim(), spec = tail[2].trim().toLowerCase(), patch = {}, mm, re = /(near|jump)\s+(\d{1,6})/g;
      if (spec === 'clear') patch.clear = true;
      else while ((mm = re.exec(spec)) !== null) patch[mm[1]] = parseInt(mm[2], 10);
      if ((isNum(patch.near) && patch.near > Wish.OPT_MAX) || (isNum(patch.jump) && patch.jump > Wish.OPT_MAX)) { wishReply('opt_usage'); return true; }
      var o = null, pe = null;
      if (who !== '') {
        var res = Wish.resolve(S.wish, null, /^\d{1,3}$/.test(who) ? 'W' + who : who, null, wcfg());
        var ins = res.matches.filter(function (x) { return x.inWish; });
        if (!ins.length) { wishReply('notin', { q: who }); return true; }
        if (ins.length > 1) { wishReply('many', { q: who, matches: ins, total: ins.length, cmd: 'wishopt' }); return true; }
        o = ins[0].o;
      } else if (patch.clear) { wishReply('opt_usage'); return true; }
      var so = Wish.setOpt(S.wish, o, patch);
      if (!so.ok) { wishReply('opt_usage'); return true; }
      if (so.changed) wishSave(so.w, true);
      var op = Wish.optOf(S.wish, o);
      pe = o === null ? null : Wish.get(S.wish, o);
      wishReply('opt_set', pe ? { w: pe.w, n: pe.n, o: pe.o, near: op.near, jump: op.jump, nearOwn: op.nearOwn, jumpOwn: op.jumpOwn } : { near: op.near, jump: op.jump });
      return true;
    }

    // ra-đa: so bảng trước với bảng mới; chỉ báo khi hồ sơ THẬT SỰ có thêm cú (rào chống báo trùng). Mốc thời gian so/dedupe dùng giờ THÔ của trinh sát khi cả hai bảng đều từ trinh sát.
    function radarCheck(prev, snap) {
      if (!prev || prev.awKey !== snap.awKey) return;
      var raw = prev.src === 'scout' && snap.src === 'scout' && isNum(prev.sts) && isNum(snap.sts);
      var a = assign({}, prev, { ts: raw ? prev.sts : prev.ts }), b = assign({}, snap, { ts: raw ? snap.sts : snap.ts });
      var hc = hcfg();
      var s = Rival.strikes(a, b, Array.isArray(hc.rivals) ? hc.rivals : Rival.DEFAULT_RIVALS);
      if (!s) return;
      var ns = Hunt.noteStrike(S.rival, s);
      if (!ns.added) return;
      S.rival = ns.profile; mk('rival');
      var t = now(), myKp = snap.me ? snap.me.kp : 0;
      var leadOnly = s.members.every(function (m) { return m.lead === true; });
      var entry = leadOnly ? Hunt.makeEntry(snap, myKp, S.rival, hc) : null;
      var r = Hunt.radar(s, { aw: awBlockOf(snap), myKp: myKp, entry: entry, snapNew: snap, now: t, seq: ++radSeq, global: S.global, src: snap.src === 'scout' ? 'scout' : 'macro' });
      enqueue(r.actions);
      relayFlush(['rival']);
    }

    function relayDrainHeld() {
      var names = Object.keys(heldBoards);
      if (!names.length) return;
      var arr = names.map(function (n) { return { n: n, rd: heldBoards[n].rd, srcTs: heldBoards[n].srcTs }; });
      heldBoards = {}; heldN = 0;
      arr.sort(function (x, y) { return (isNum(x.srcTs) ? x.srcTs : 0) - (isNum(y.srcTs) ? y.srcTs : 0); });
      for (var i = 0; i < arr.length; i++) onSnapRelay(arr[i].rd, { src: 'scout', srcTs: arr[i].srcTs, name: arr[i].n });
    }

    function relayAfterList(t, items) {
      var m = {};
      for (var i = 0; i < items.length; i++) m[items[i].awKey] = items[i];
      S.known = Hunt.noteKnown(S.known, m, t, hcfg()); mk('known');
      // gói danh sách macro có thể cũ hơn bảng trinh sát đã có: dựng lại bản list từ bảng
      for (var k in S.lists) { var sn = S.snaps[k]; if (sn && sn.src === 'scout') syncListFromSnap(k, sn); }
      if (actingLeader()) { sweepHunt(t); relayWant(false); }
    }
    function sweepHunt(t) {
      var r = Hunt.sweep(S.hunt, S.lists, t, hcfg(), { nameOf: nameFn });
      if (r.err) log('thẻ săn: sweep lỗi: ' + r.err);       // rc26 (C71, T6)
      S.hunt = r.hunt; mk('hunt');
      dropOldLevels();       // rc21 (C58a): sau khi sweep đã chốt tin của mục đã vào danh sách cọc
      if (r.actions && r.actions.length) { enqueue(r.actions); relayFlush(['hunt']); }
    }

    // ---- nghe kênh nối (chỉ tab dẫn đầu)
    function feedBoard(name, rd, srcTs) {
      try { onSnapRelay(rd, { src: 'scout', srcTs: srcTs, name: name }); } catch (e) { log('nhận bảng lỗi: ' + (e && e.message)); }
    }
    // tree = { b: {<tên>: nút}, sum: { ts, b: {<tên>: h} } }; sum là nguồn đúng về mục nào đang có, chỉ giải mã nút có h khớp sum và khác lần trước
    function onBranch(br, tree, info) {
      if (info && info.mode === 'poll' && !pollMode[br]) switchBranchToPoll(br);
      if (!isObj(tree) || !isObj(tree.b) || !isObj(tree.sum) || !isObj(tree.sum.b)) return;
      var names = Object.keys(tree.sum.b), todo = [], i;
      for (i = 0; i < names.length; i++) {
        var n = names[i], node = tree.b[n];
        if (!isObj(node) || node.h !== tree.sum.b[n] || lastH[br + '|' + n] === node.h) continue;
        todo.push({ n: n, node: node });
      }
      todo.sort(function (x, y) { return (isNum(x.node.ts) ? x.node.ts : 0) - (isNum(y.node.ts) ? y.node.ts : 0); });
      for (i = 0; i < todo.length; i++) {
        var dec = RelayLib.decodeBoard(todo[i].node);
        if (!dec) continue;                                            // hỏng: thử lại ở lần đổi sau
        lastH[br + '|' + todo[i].n] = todo[i].node.h;
        feedBoard(todo[i].n, dec.rd, dec.ts);
      }
    }
    function switchBranchToPoll(br) {
      pollMode[br] = true;
      if (relayListeners) relayListeners.forEach(function (x) { if (x.br === br) { x.poll = true; if (x.l) { try { x.l.stop(); } catch (e) { /* bỏ qua */ } } } });
      relayWatchers[br] = relay.watchBoards(br, function (boards, wi) {
        try {
          var ch = wi && Array.isArray(wi.changed) ? wi.changed : [];
          for (var i = 0; i < ch.length; i++) if (boards && boards[ch[i]]) feedBoard(ch[i], boards[ch[i]].rd, boards[ch[i]].ts);
        } catch (e) { log('nhận bảng (hỏi vòng) lỗi: ' + (e && e.message)); }
      }, { pollMs: RELAY_DEFAULTS.pollBoardsMs });
    }
    function onScoutNode(node, info) {
      var t = now();
      if (isObj(node) && isNum(node.ts)) {
        if (!(info && info.initial) && node.ts !== lastScoutTs) pushSkew(t - node.ts);
        lastScoutTs = node.ts; scoutNode = node;
        try { touchSeen(node, t); } catch (eTs) { log('độ mới theo trinh sát lỗi: ' + (eTs && eTs.message)); }
        if (wishOn) {                    // rc12: lần quét người mà phiếu không đổi chỉ hiện ở seen["P_<o>"]
          try { var wts = Wish.touchSweeps(S.wish, seenMapOf(node), t); if (wts.n > 0) wishSave(wts.w, false); } catch (eWs) { log('wishlist: seen lỗi: ' + (eWs && eWs.message)); }
        }
      } else scoutNode = null;
      scoutStepNow(t);
    }
    // rc11: trinh sát chỉ ghi lại nút bảng khi bảng ĐỔI; lần hỏi lại mà bảng y nguyên chỉ hiện ở scout.seen["<o>_<b>"] (giờ của máy trinh sát).
    // Lấy mốc đó làm ĐỘ MỚI của bảng nguồn trinh sát đang giữ: snap.ts (chữ "dữ liệu N giây trước", dòng "AW có bảng điểm cũ"), huntSnaps.ts và hunt.lastTs
    // ("bảng N trước" của /hunt, hạn dọn mục săn). KHÔNG đụng snap.sts (giờ thô của NỘI DUNG bảng, dùng cho cũ/mới và ra-đa), KHÔNG chạy lại decide.
    // Chỉ đẩy khi seen mới hơn sts (trinh sát hỏi lại SAU bản đang giữ). Ghi kho thưa: tối đa một lần mỗi seenSaveMs.
    var lastSeenSaveAt = 0;
    function seenMapOf(node) {
      try { var s = typeof node.seen === 'string' ? JSON.parse(node.seen) : node.seen; return isObj(s) ? s : null; } catch (e) { return null; }
    }
    // rc21 (C58a): «cấp hiện tại» của một AW (<chủ>_<base>) = cấp CAO NHẤT trong mọi bảng / mục Monitor đang giữ cho nó (S.snaps, S.huntSnaps, S.hunt, S.lists).
    // scout.seen chỉ có khóa KHÔNG cấp («<chủ>_<base>»), nên nó chỉ được làm mới mục của cấp hiện tại; mục của cấp thấp hơn (AW đã lên cấp) bị dọn (dropOldLevels),
    // không được giữ «trông như mới» và thắng ở /hunt, /aw, /watch, want.
    function lvOfEntry(k, e) { return isObj(e) ? Hunt.levelOfKey(k, e.rawAwId, e.level) : null; }
    function baseLevels() {
      var m = {}, maps = [S.snaps, S.huntSnaps, S.hunt, S.lists], i, k, e, pk, lv;
      for (i = 0; i < maps.length; i++) {
        if (!isObj(maps[i])) continue;
        for (k in maps[i]) {
          if (!Object.prototype.hasOwnProperty.call(maps[i], k)) continue;
          e = maps[i][k]; pk = isObj(e) ? Hunt.awParts(k, e.rawAwId) : null; lv = pk ? lvOfEntry(k, e) : null;
          if (pk && lv !== null && !(m[pk.key] >= lv)) m[pk.key] = lv;
        }
      }
      if (isObj(noKpLv)) for (k in noKpLv) if (Object.prototype.hasOwnProperty.call(noKpLv, k) && isNum(noKpLv[k]) && !(m[k] >= noKpLv[k])) m[k] = noKpLv[k];       // rc22 (C59a): cấp thấy được của bảng no-KP
      return m;
    }
    function lowerIn(lv, k, e) {
      var pk = isObj(e) ? Hunt.awParts(k, e.rawAwId) : null, l = pk ? lvOfEntry(k, e) : null;
      return !!pk && l !== null && lv[pk.key] > l;
    }
    function lowerThanCurrent(k, snap) { return lowerIn(baseLevels(), k, snap); }
    // Xóa mục săn (S.hunt), bảng săn (S.huntSnaps) và bảng trinh sát (S.snaps, src 'scout') có cấp thấp hơn cấp hiện tại của cùng AW.
    // S.snaps còn S.lists / S.states (danh sách đang cọc của tài khoản chính) thì GIỮ (chỉ không còn được làm mới; prune tự xử lý). Không đụng tin Telegram nào.
    function dropOldLevels() {
      if (!relayOn) return 0;
      var lv = baseLevels(), n = 0, k;
      for (k in S.hunt) if (Object.prototype.hasOwnProperty.call(S.hunt, k) && lowerIn(lv, k, S.hunt[k])) { delete S.hunt[k]; mk('hunt'); n++; }
      for (k in S.huntSnaps) if (Object.prototype.hasOwnProperty.call(S.huntSnaps, k) && lowerIn(lv, k, S.huntSnaps[k])) { delete S.huntSnaps[k]; mk('huntSnaps'); n++; }
      for (k in S.lists) if (Object.prototype.hasOwnProperty.call(S.lists, k) && isObj(S.lists[k]) && S.lists[k].tmp === true && lowerIn(lv, k, S.lists[k])) { delete S.lists[k]; mk('lists'); n++; }       // rc22 (C59a): mục list TẠM của cấp cũ (AW đã lên cấp) hết như mục thật khi AW đã đầy
      for (k in S.snaps) if (Object.prototype.hasOwnProperty.call(S.snaps, k) && isObj(S.snaps[k]) && S.snaps[k].src === 'scout' && !S.lists[k] && !S.states[k] && lowerIn(lv, k, S.snaps[k])) { delete S.snaps[k]; mk('snaps'); n++; }
      return n;
    }
    function touchSeen(node, t) {
      var seen = seenMapOf(node);
      if (!seen) return;
      var skew = skewMs(), n = 0, k, nt, curLv = baseLevels();
      function newer(sn, k0) {
        if (!isObj(sn) || sn.src !== 'scout' || !isNum(sn.sts) || !isNum(sn.ts)) return null;
        if (lowerIn(curLv, k0, sn)) return null;                // rc21: mục của cấp thấp hơn cấp hiện tại không được làm mới
        var pk = Hunt.awParts(k0, sn.rawAwId), sv = pk ? seen[pk.key] : null;
        if (!isNum(sv) || sv <= sn.sts) return null;
        var x = Math.min(sv + skew, t);
        return x > sn.ts ? x : null;
      }
      for (k in S.snaps) {
        nt = newer(S.snaps[k], k);
        if (nt !== null) { S.snaps[k] = assign({}, S.snaps[k], { ts: nt }); n++; }
      }
      for (k in S.huntSnaps) {
        nt = newer(S.huntSnaps[k], k);
        if (nt === null) continue;
        S.huntSnaps[k] = assign({}, S.huntSnaps[k], { ts: nt }); n++;
        var h = S.hunt[k];
        if (isObj(h) && isNum(h.lastTs) && nt > h.lastTs) S.hunt[k] = assign({}, h, { lastTs: nt });
      }
      if (n > 0 && t - lastSeenSaveAt >= RELAY_DEFAULTS.seenSaveMs) { lastSeenSaveAt = t; mk('snaps', 'huntSnaps', 'hunt'); }
    }
    function relayModeOf() {
      try { var m = relay.getState().mode; return m === 'stream' || m === 'poll' ? m : null; } catch (e) { return null; }
    }
    function scoutStepNow(t) {
      if (!relayListeners) return;
      var r = Hunt.scoutStep(S.scoutMon, scoutNode, t, hcfg(), S.global, { wantN: lastWantN, relayMode: relayModeOf() });
      S.scoutMon = r.mon; mk('scoutMon');
      if (r.actions && r.actions.length) { enqueue(r.actions); relayFlush(['scoutMon']); }
    }
    function startListening() {
      if (relayListeners) return;
      var t = now();
      relayListeners = []; lastH = {}; pollMode = {}; relayWatchers = {}; scoutNode = null; lastScoutTs = null;
      S.scoutMon = Hunt.scoutArm(S.scoutMon, t); mk('scoutMon');
      BRANCHES.forEach(function (br) {
        var entry = { br: br, l: null };
        relayListeners.push(entry);
        entry.l = relay.listen(br, function (tree, info) { try { onBranch(br, tree, info); } catch (e) { log('nghe bảng lỗi: ' + (e && e.message)); } });
        if (entry.poll && entry.l) { try { entry.l.stop(); } catch (e2) { /* bỏ qua */ } }      // thông báo đầu tới ngay trong lời gọi listen (trước khi gán entry.l)
      });
      relayListeners.push({ br: 'scout', l: relay.listen('scout', function (node, info) { try { onScoutNode(node, info); } catch (e) { log('nghe scout lỗi: ' + (e && e.message)); } }) });
    }
    function stopListening() {
      var ls = relayListeners; relayListeners = null;
      if (ls) ls.forEach(function (x) { try { if (x.l) x.l.stop(); } catch (e) { /* bỏ qua */ } });
      for (var b in relayWatchers) { try { relayWatchers[b].stop(); } catch (e2) { /* bỏ qua */ } }
      relayWatchers = {}; pollMode = {};
      if (wishOn) wishWatchStop();
    }
    function relayLeader() {
      if (!relayOn) return false;
      if (!running) return !everStarted;           // chưa start (test): coi là dẫn đầu; đã start rồi dừng: KHÔNG (tránh nghe lại sau stop/bye)
      try { return !!poller.lead(); } catch (e) { return false; }
    }
    function reloadShared() {
      if (!running) return;
      RELAY_KEYS.concat(['huntSnaps']).forEach(function (n) {
        var v = store.get(PREFIX + n);
        if (n === 'rival') { if (isObj(v) && Array.isArray(v.strikes)) S.rival = v; }
        else if (n === 'scoutMon') S.scoutMon = isObj(v) ? v : S.scoutMon;
        else if (isObj(v)) S[n] = v;
      });
      for (var k in S.hunt) if (!isObj(S.hunt[k])) delete S.hunt[k];
      dropOldLevels();
      if (wishOn) { S.notes = Wish.noteNorm(S.notes); if (!isObj(S.noteMeta)) S.noteMeta = { pend: false, at: null }; }
    }
    function relayLeaderSync() {
      if (!relayOn) return;
      var lead = relayLeader();
      if (lead && !relayLead) { relayLead = true; reloadShared(); startListening(); }
      else if (!lead && relayLead) { relayLead = false; stopListening(); relayFlush(); }
    }

    // ---- danh sách cần hỏi (want)
    function clampN(x, lo, hi, d) { x = typeof x === 'number' || (typeof x === 'string' && x.trim() !== '') ? Number(x) : NaN; if (!isFinite(x)) x = d; return Math.max(lo, Math.min(hi, x)); }
    function scoutCfgNow() {
      var sc = typeof opts.scoutCfg === 'function' ? opts.scoutCfg() : null;
      sc = isObj(sc) ? sc : (isObj(cfg.scout) ? cfg.scout : {});
      return scoutWantCfg(Hunt, sc);          // { hotSec, watchSec, baseSec, minGapSec, perHour, maxP2, jitterMs }, đã kẹp theo khoảng của AW Scout; mặc định watchSec 10, baseSec 5
    }
    // Dựng nội dung của `want` (không ghi gì, không đổi trạng thái): { items, pl, hot }. myOff = bỏ danh sách AW của tài khoản chính (công tắc /myaw off).
    function wantBuild(t, sc, myOff) {
      var pid = S.profile.playerId;
      var hs = S.hunt, hk, hh;
      if (wishOn && Wish.count(S.wish) > 0) {
        // rc12: AW yêu thích đang canh mà CHƯA vào được: nhịp do wishlist quyết định (mục 5.3 đặc tả), không chiếm chỗ «gần vùng kẻ cướp» của AW đang cọc
        hs = {};
        for (hk in S.hunt) {
          hh = S.hunt[hk];
          var hp = isObj(hh) && hh.state !== 'strike' ? Wish.get(S.wish, hh.o) : null;
          if (hp && hp.fav && hp.fav.b === hh.b) continue;
          hs[hk] = hh;
        }
      }
      var lists = S.lists, known = S.known, es = entryStateMap, eg = entryGainMap;
      if (myOff) {
        // rc24 (/myaw off): bỏ mọi AW (đang cọc, săn, lịch sử) của người có trong tab list mà không thuộc wishlist; AW thêm tay (/watch) ở lại. Còn lại như khi bật.
        var drop = myOffDropCalc(), hs2 = {}, l2 = {}, k2 = {}, lk, kk, lp, e0;
        for (hk in hs) {
          hh = hs[hk];
          if (!isObj(hh) || !myOffQuiet(drop, hh.o, hh.o + '_' + hh.b)) hs2[hk] = hh;
        }
        for (lk in S.lists) {
          lp = isObj(S.lists[lk]) ? listParts(lk, S.lists[lk]) : null;
          if (!lp || !myOffQuiet(drop, lp.o, lp.key)) l2[lk] = S.lists[lk];
        }
        for (kk in S.known) {
          e0 = S.known[kk];
          lp = (isObj(e0) ? Hunt.awParts(e0.awKey, e0.rawAwId) : null) || Hunt.awParts(kk);
          if (!lp || !myOffQuiet(drop, lp.o, lp.key)) k2[kk] = e0;
        }
        hs = hs2; lists = l2; known = k2;
      }
      var plan = Hunt.wantPlan(lists, known, S.watch, hs, S.rival, pid, hcfg({ entryStates: es, entryGains: eg, hot: hotMap, now: t, maxP2: sc.maxP2 }));
      if (plan.err) log('want: wantPlan lỗi, danh sách AW gửi Scout đang RỖNG: ' + plan.err);       // rc26 (C71, T6)
      var items = plan.items, pl = null;
      if (wishOn) {
        var wb = wantWish(items, t);
        items = wb.items; pl = wb.pl;
      }
      // rc13: AW đứng im thì hạ nhịp (chỉ khi trinh sát hiểu `e`). Không đụng AW mà User tự đánh dấu «theo dõi sát».
      if (scoutV13()) {
        items = items.map(function (it) {
          if (!(it.p >= 1)) return it;
          var kq = it.o + '_' + it.b, c = boardChgAt[kq];
          if (!isNum(c) || t - c < IDLE_DEMOTE_MS) return it;
          if (S.watch[kq] && S.watch[kq].p === 1) return it;
          return { o: it.o, b: it.b, p: 0, e: IDLE_E_SEC };
        });
      }
      return { items: items, pl: pl, hot: plan.hot };
    }
    function wantWish(items0, t) {
      var items = items0, pl = null;
      if (wishOn) {
        // rc12: phần wishlist của want: AW yêu thích đang canh (nhịp riêng `e` khi còn xa, bậc 1 khi sắp mở / vào được, 10 phút khi đã đầy) và người cần quét (`pl`).
        // Chỉ ghi `e` và `pl` khi trinh sát đã là 0.1.3; mục trùng với phần săn: bậc cao hơn thắng, `e` chỉ gắn khi mục còn ở bậc 0.
        var wpl = Wish.plan(S.wish, t, wcfg(), scoutV13());
        if (wpl.items.length) {
          var at = {}, wi, ex, mg;
          items = items.slice();
          for (wi = 0; wi < items.length; wi++) at[items[wi].o + '_' + items[wi].b] = wi;
          for (wi = 0; wi < wpl.items.length; wi++) {
            var wit = wpl.items[wi], wkey = wit.o + '_' + wit.b;
            if (at[wkey] === undefined) { at[wkey] = items.length; items.push(wit); continue; }
            ex = items[at[wkey]];
            mg = { o: ex.o, b: ex.b, p: Math.max(ex.p, wit.p) };
            if (mg.p === 0 && isNum(wit.e)) mg.e = wit.e;
            items[at[wkey]] = mg;
          }
        }
        if (wpl.pl.length) pl = wpl.pl;
      }
      return { items: items, pl: pl };
    }
    // rc19: chữ ký của want KHÔNG theo thứ tự trong cùng bậc 1 hoặc bậc 0 (thứ tự đó chỉ là tie-break, Scout không lấy nghĩa; phần đuôi bậc 0 xếp theo «lần thấy gần nhất»
    // nên đảo liên tục khi Scout hỏi luân phiên). Bậc 2 giữ thứ tự (phần dư vượt maxP2 bị hạ theo thứ tự). TẬP mục, bậc p, e, cfg, pl đổi thì chữ ký đổi.
    function wantSigOf(items, sc, pl) {
      var g2 = [], g1 = [], g0 = [], i, s;
      for (i = 0; i < items.length; i++) {
        s = JSON.stringify(items[i]);
        if (items[i] && items[i].p === 2) g2.push(s); else if (items[i] && items[i].p === 1) g1.push(s); else g0.push(s);
      }
      g1.sort(); g0.sort();
      return JSON.stringify([g2, g1, g0, sc, pl]);
    }
    function relayWant(force) {
      if (!relayOn || !actingLeader()) return;
      var pid = S.profile.playerId;
      if (pid === null || pid === undefined) return;
      var t = now();
      var sc = scoutCfgNow();
      var built = wantBuild(t, sc, myAwOff());
      hotMap = built.hot;
      var items = built.items, pl = built.pl;
      lastWantN = items.length;
      var sig = wantSigOf(items, sc, pl);
      if (sig !== wantSig) { wantSig = sig; if (wantDirtyAt === null) wantDirtyAt = t; lastItems = items; lastSc = sc; lastPl = pl; }
      var due = force === true || wishForce || (wantDirtyAt !== null && t - wantDirtyAt >= RELAY_DEFAULTS.wantDebounceMs) || (lastWantAt !== null && t - lastWantAt >= RELAY_DEFAULTS.wantRefreshMs);
      if (!due || wantInFlight || t < wantRetryAt) return;
      wantInFlight = true; wishForce = false;
      var sentSig = wantSig;
      var body = { v: 1, items: lastItems, cfg: lastSc };
      if (lastPl) body.pl = lastPl;
      var payload = { ts: t, s: JSON.stringify(body) };
      var pr;
      try { pr = Promise.resolve(relay.put('want', payload)); } catch (e) { pr = Promise.resolve({ ok: false }); }
      pr.then(function (r) {
        wantInFlight = false;
        if (r && r.ok) { lastWantAt = t; if (wantSig === sentSig) wantDirtyAt = null; }
        else wantRetryAt = now() + RELAY_DEFAULTS.wantRetryMs;
      }, function () { wantInFlight = false; wantRetryAt = now() + RELAY_DEFAULTS.wantRetryMs; });
    }

    function relayTick() {
      if (!relayOn) return;
      relayLeaderSync();
      if (!actingLeader()) return;
      var t = now();
      scoutStepNow(t);
      sweepHunt(t);
      try { bellSummary(t); } catch (eBs) { log('tin tổng chuông lỗi: ' + (eBs && eBs.message)); }
      if (wishOn) { try { wishTick(t); } catch (eWt) { log('wishlist: nhịp lỗi: ' + (eWt && eWt.message)); } }
      relayWant(false);
    }
    // ---- lệnh và nút của rc9
    // ---- rc16: thẻ /hunt (HUNT_LIST, kiểu C) và /watch (WATCH_LIST). Hai thẻ mang thêm tên AW, cấp, T (KP đã nạp) và cờ «sát» (AW nằm ở bậc sát của want hiện tại: dựng lại tại chỗ, không đổi trạng thái).
    function awKeyRev() { var rev = {}, m = S.awIndex.map; for (var k in m) if (Object.prototype.hasOwnProperty.call(m, k)) rev[m[k]] = k; return rev; }
    function satNow(t) {
      var s = {}, items = [];
      try { items = wantBuild(t, scoutCfgNow(), myAwOff()).items; } catch (eSat) { log('thẻ /hunt: dựng want lỗi: ' + (eSat && eSat.message)); }
      items.forEach(function (it) { if (isObj(it) && it.p === 2) s[it.o + '_' + it.b] = true; });
      return s;
    }
    // /hunt: thêm cấp, T, cờ sát vào từng hàng của Hunt.huntItems (hàng không tìm thấy trong S.hunt thì giữ nguyên); page = trang xin xem (mặc định 1)
    function huntEnrich(card, page, t) {
      var rev = awKeyRev(), sat = satNow(t);
      var items = (Array.isArray(card.items) ? card.items : []).map(function (r) {
        if (!isObj(r)) return r;
        var key = isNum(r.idx) ? rev[r.idx] : null, h = typeof key === 'string' ? S.hunt[key] : null;
        if (!isObj(h)) return r;
        var c = assign({}, r), lv = isNum(h.level) ? h.level : (typeof h.rawAwId === 'string' ? nameFn(h.rawAwId).level : null), pk = Hunt.awParts(key, h.rawAwId);
        if (isNum(lv)) c.lvl = lv;
        if (isNum(h.lastQ) && isNum(h.lastR)) c.T = h.lastQ - h.lastR;
        if (pk && sat[pk.key]) c.sat = true;
        return c;
      });
      return assign({}, card, { items: items, page: page });
    }
    // một hàng AW cho thẻ /watch từ khóa awKey (S.hunt cho AW chưa cọc; S.lists + S.snaps cho AW đang cọc)
    function watchRowOf(k, t) {
      var l = S.lists[k], h = S.hunt[k], sn = S.snaps[k], hasL = isObj(l), hasH = isObj(h), raw = hasL ? l.rawAwId : (hasH ? h.rawAwId : null);
      var pk = Hunt.awParts(k, raw), w = pk ? S.watch[pk.key] : null, rawS = typeof raw === 'string' ? raw : '', nmz = rawS ? nameFn(rawS) : { name: '', level: null };
      var row = { idx: idxOf(k), ownerName: (hasL ? l.ownerName : (hasH ? h.ownerName : '')) || '', awName: nmz.name, p: w && w.p === 1 ? 1 : 0, opt: null };
      var lv = hasH && isNum(h.level) ? h.level : (isObj(sn) && isNum(sn.level) ? sn.level : nmz.level);
      if (isNum(lv)) row.lvl = lv;
      if (hasH && !hasL && isNum(h.lastQ) && isNum(h.lastR)) {
        row.Q = h.lastQ; row.R = h.lastR; row.T = h.lastQ - h.lastR; row.state = h.state;
        if (isObj(h.plan) && isNum(h.plan.x)) row.opt = { tier: h.plan.tier, x: h.plan.x, rank: h.plan.rank, total: h.plan.total, net: h.plan.net };
        if (isNum(h.lastTs)) row.lastBoardAgeSec = Math.max(0, Math.floor((t - h.lastTs) / 1000));
      } else if (isObj(sn) && isNum(sn.Q) && isNum(sn.R)) {
        row.Q = sn.Q; row.R = sn.R; row.T = isNum(sn.T) ? sn.T : sn.Q - sn.R;
        if (typeof entryStateMap[k] === 'string') row.state = entryStateMap[k];
        if (isNum(sn.ts)) row.lastBoardAgeSec = Math.max(0, Math.floor((t - sn.ts) / 1000));
      }
      return row;
    }
    // /watch không đối số: các chỗ sát (theo thứ tự trong want) rồi AW User đánh dấu mà bị tràn (đánh dấu mới nhất trước)
    function watchCard(t) {
      var sc = scoutCfgNow(), want = [], byBase = {}, byBaseLv = {}, k, pk;
      try { want = wantBuild(t, sc, myAwOff()).items; } catch (eW) { log('thẻ /watch: dựng want lỗi: ' + (eW && eW.message)); }
      for (k in S.awIndex.map) {
        if (!Object.prototype.hasOwnProperty.call(S.awIndex.map, k)) continue;
        var l0 = S.lists[k], h0 = S.hunt[k];
        pk = Hunt.awParts(k, isObj(l0) ? l0.rawAwId : (isObj(h0) ? h0.rawAwId : null));
        if (!pk) continue;
        var cur = byBase[pk.key], lvN = Hunt.levelOfKey(k, isObj(l0) ? l0.rawAwId : (isObj(h0) ? h0.rawAwId : null), null), lvCur = cur === undefined ? null : byBaseLv[pk.key], take;
        // khóa của cùng một AW qua nhiều cấp: rc21: cấp CAO NHẤT trước; cùng cấp: ưu tiên khóa đang cọc, rồi khóa có bảng săn mới nhất
        if (cur === undefined) take = true;
        else if (lvN !== null && lvCur !== null && lvN !== lvCur) take = lvN > lvCur;
        else take = (isObj(l0) && !isObj(S.lists[cur])) || (!isObj(S.lists[cur]) && isObj(h0) && (!isObj(S.hunt[cur]) || (h0.lastTs || 0) > (S.hunt[cur].lastTs || 0)));
        if (take) { byBase[pk.key] = k; byBaseLv[pk.key] = lvN; }
      }
      var items = [], inSat = {};
      want.forEach(function (it) {
        if (!isObj(it) || it.p !== 2) return;
        var base = it.o + '_' + it.b, key = byBase[base], row = key !== undefined ? watchRowOf(key, t) : { idx: null, ownerName: '', awName: '', p: 0, opt: null };
        inSat[base] = true;
        row.p = isObj(S.watch[base]) && S.watch[base].p === 1 ? 1 : 0; row.sat = true;
        items.push(row);
      });
      var spill = [];
      for (k in S.watch) if (Object.prototype.hasOwnProperty.call(S.watch, k) && isObj(S.watch[k]) && S.watch[k].p === 1 && !inSat[k]) spill.push({ key: k, at: isNum(S.watch[k].at) ? S.watch[k].at : 0 });
      spill.sort(function (a, b) { return (b.at - a.at) || (a.key < b.key ? -1 : (a.key > b.key ? 1 : 0)); });
      spill.forEach(function (s) {
        var key = byBase[s.key], row = key !== undefined ? watchRowOf(key, t) : { idx: null, ownerName: '', awName: '', p: 1, opt: null };
        row.p = 1; row.sat = false;
        items.push(row);
      });
      return { v: 1, type: 'WATCH_LIST', layer: 'L1', now: t, aw: null, buttons: [], items: items, total: items.length, maxP2: sc.maxP2, hotSec: sc.hotSec, watchSec: sc.watchSec };
    }
    function relayCommand(text, t) {
      // rc16: /watch không đối số = thẻ danh sách theo dõi sát
      if (/^\/watch(?:@\S+)?\s*$/i.test(typeof text === 'string' ? text.trim() : '')) {
        enqueue([{ type: 'SEND', key: 'G:cmd:' + t, layer: 'L1', sound: false, card: watchCard(t) }]);
        return true;
      }
      // rc15: /watch W3 và /unwatch W3 = AW yêu thích đang canh của người W3 trong wishlist (đổi sang số # của AW đó rồi đi đường cũ; câu trả lời ghi W3)
      var wTag = null, mW = /^\/(watch|unwatch)(@\S+)?\s+[wW](\d{1,4})$/.exec(typeof text === 'string' ? text.trim() : '');
      if (mW && wishOn) {
        var wn = parseInt(mW[3], 10), ins = Wish.resolve(S.wish, null, 'W' + wn, null, wcfg()).matches.filter(function (x) { return x.inWish; });
        var pw = ins.length === 1 ? Wish.get(S.wish, ins[0].o) : null, pnm = pw && pw.n ? ' · ' + pw.n : '';
        if (!pw) { sendText('Không có người W' + wn + ' trong wishlist. Xem số W bằng /wish.'); return true; }
        if (!isObj(pw.fav) || typeof pw.fav.b !== 'string') { sendText('W' + wn + pnm + ': chưa có AW yêu thích đang nhận KP nên chưa theo dõi sát được.'); return true; }
        var ixW = null, mp = S.awIndex.map;
        for (var kW in mp) {
          if (!Object.prototype.hasOwnProperty.call(mp, kW)) continue;
          var lW = S.lists[kW], hW = S.hunt[kW], pkW = Hunt.awParts(kW, isObj(lW) ? lW.rawAwId : (isObj(hW) ? hW.rawAwId : null));
          if (pkW && pkW.o === pw.o && pkW.b === pw.fav.b) { ixW = mp[kW]; break; }
        }
        if (ixW === null) { sendText('W' + wn + pnm + ': chưa có bảng điểm của AW yêu thích, thử lại sau ít phút.'); return true; }
        wTag = { w: wn, idx: ixW, name: pnm };
        text = '/' + mW[1] + ' ' + ixW;
      }
      var hr = Hunt.handleCommand(text, { awIndex: S.awIndex, watch: S.watch, hunt: S.hunt, rival: S.rival, scoutMon: S.scoutMon, scoutNode: scoutNode, wantN: lastWantN, relayMode: relayModeOf(), now: t, cfg: hcfg(), nameOf: nameFn });
      if (!hr || hr.handled !== true) return false;
      if (isObj(scoutNode) && Array.isArray(hr.actions)) {
        hr.actions = hr.actions.map(function (a) {
          if (!(isObj(a) && a.type === 'SEND' && isObj(a.card) && a.card.type === 'SCOUT' && a.card.state === 'STATUS')) return a;
          var c2 = assign({}, a.card);
          ['tiers', 'lag', 'cfg'].forEach(function (f) { if (isObj(scoutNode[f])) c2[f] = scoutNode[f]; });
          if (isNum(scoutNode.rate)) c2.rate = scoutNode.rate;
          ['eN', 'plN'].forEach(function (f) { if (isNum(scoutNode[f])) c2[f] = scoutNode[f]; });       // rc16: AW Scout 0.1.3 gộp mục có nhịp riêng và người cần quét vào bậc p1; thẻ tách ra
          return assign({}, a, { card: c2 });
        });
      }
      if (Array.isArray(hr.actions)) {       // rc16: /hunt [trang]
        var mH = /^\/hunt(?:@\S+)?(?:\s+(\d{1,3}))?\s*$/i.exec(typeof text === 'string' ? text.trim() : '');
        hr.actions = hr.actions.map(function (a) {
          if (!(isObj(a) && a.type === 'SEND' && isObj(a.card) && a.card.type === 'HUNT_LIST' && !isNum(a.card.bellN))) return a;
          try { return assign({}, a, { card: huntEnrich(a.card, mH && mH[1] ? Math.max(1, parseInt(mH[1], 10)) : 1, t) }); } catch (eHe) { log('thẻ /hunt: làm giàu lỗi: ' + (eHe && eHe.message)); return a; }
        });
      }
      if (isObj(hr.watch) && JSON.stringify(hr.watch) !== JSON.stringify(S.watch)) { S.watch = hr.watch; mk('watch'); relayFlush(['watch']); relayWant(true); }
      enqueue(hr.actions);
      if (hr.reply) sendText(wTag && hr.reply.indexOf('#' + wTag.idx + ':') === 0 ? 'W' + wTag.w + wTag.name + hr.reply.slice(('#' + wTag.idx).length) : hr.reply);
      return true;
    }
    function swapWatch(card, watched, t) {
      var c2 = assign({}, card);
      c2.buttons = (Array.isArray(card.buttons) ? card.buttons : []).map(function (b) { return b === 'watch' || b === 'unwatch' ? (watched ? 'unwatch' : 'watch') : b; });
      c2.watched = watched;
      if (card.type === 'HUNT') { var bs = assign({}, isObj(card.btnState) ? card.btnState : null); if (watched) bs.watch = t; else delete bs.watch; c2.btnState = bs; }
      return c2;
    }
    function relayButton(u, t) {
      try {
        var key = null, m = S.awIndex.map;
        for (var k in m) if (m[k] === u.idx) { key = k; break; }
        if (key === null) return 'AW không còn trong danh sách';
        var r = Hunt.toggleWatch(S.watch, key, t, hcfg(), u.code);
        if (!r.ok) return 'Không theo dõi được AW này';
        S.watch = r.watch; mk('watch'); relayFlush(['watch']);
        var said = r.watched ? 'Đã theo dõi sát' : 'Đã bỏ theo dõi sát';
        var known = cardFor(u.msgId), newKb = null;
        if (known) {
          var c2 = swapWatch(known, r.watched, t);
          cardOf[u.msgId] = c2;
          if (Object.prototype.hasOwnProperty.call(pendingCard, u.msgId)) pendingCard[u.msgId] = c2;
          newKb = keyboardNow(c2);
        } else if (isObj(u.markup)) newKb = M.Format.pressedMarkup(u.markup, { code: u.code }, cfg);
        relayWant(true);
        return newKb ? { text: said, markup: newKb, edited: false } : said;
      } catch (e) { log('nút theo dõi lỗi: ' + (e && e.message)); return 'Lỗi khi xử lý, thử lại'; }
    }

    // không chứa địa chỉ hay mã phòng (chỉ số đếm, chế độ, trạng thái)
    function relayStatus() {
      var st = null;
      try { var rs = relay.getState(); st = { mode: rs.mode, streamKind: rs.streamKind, listeners: rs.listeners, reconnects: rs.reconnects, messages: rs.messages, lastErrorCode: rs.lastErrorCode, boardFetches: rs.boardFetches, sumPolls: rs.sumPolls, restBytes: rs.restBytes, bytes: rs.bytes, puts: rs.puts }; } catch (e) { st = null; }
      return { on: relayOn, leader: relayLead, wantN: lastWantN, noKpBoards: noKpN, bellRings: S.bell ? S.bell.rings.length : 0, bellDemoted: S.bell ? Object.keys(S.bell.demoted).length : 0, scoutState: scoutNode ? scoutNode.state : null, scoutIncident: S.scoutMon && S.scoutMon.incident ? S.scoutMon.incident.kind : null, skewMs: skewMs(), pollBranches: Object.keys(pollMode), relay: st };
    }

    // ------------------------------------------------------------------ lưu trữ và dọn
    function prune() {
      var t = now();
      var k;
      for (k in S.states) {
        var st = S.states[k];
        if (!S.lists[k] && st.missingSince !== null && st.missingSince !== undefined && t - st.missingSince > cfg.pruneAfterMs) delete S.states[k];
      }
      for (k in S.lists) {       // rc22 (C59a): mục list TẠM không còn bảng nào làm mới quá pruneAfterMs thì hết (AW không còn được trinh sát)
        var tl = S.lists[k];
        if (isObj(tl) && tl.tmp === true) { var tsn = S.snaps[k], tref = isObj(tsn) && isNum(tsn.ts) ? tsn.ts : tl.ts; if (!isNum(tref) || t - tref > cfg.pruneAfterMs) { delete S.lists[k]; mk('lists'); } }
      }
      for (k in S.probeSnaps) if (t - S.probeSnaps[k].ts > cfg.probeMaxAgeMs) { delete S.probeSnaps[k]; mk('probeSnaps'); }
      for (k in evCache) if (!S.snaps[k]) delete evCache[k];
      for (k in S.snaps) if (!S.lists[k] && (!S.states[k]) && t - S.snaps[k].ts > cfg.pruneAfterMs) delete S.snaps[k];
      for (k in S.histories) {
        var h = S.histories[k];
        if (!S.lists[k] && !S.states[k] && (!h.length || t - h[h.length - 1].ts > cfg.pruneAfterMs)) delete S.histories[k];
      }
      if (relayOn) {
        for (k in S.huntSnaps) if (!isObj(S.huntSnaps[k]) || !isNum(S.huntSnaps[k].ts) || t - S.huntSnaps[k].ts > cfg.pruneAfterMs) { delete S.huntSnaps[k]; mk('huntSnaps'); }
        for (k in entryCache) if (!S.snaps[k]) delete entryCache[k];
        for (k in entryStateMap) if (!S.lists[k]) { delete entryStateMap[k]; delete entryGainMap[k]; }
      }
    }
    // Chỉ ghi khóa có thay đổi; `histories` và `snaps` không ghi dày hơn cfg.slowWriteMs (60 giây) trừ khi force.
    var SLOW = { histories: true, snaps: true, huntSnaps: true, wdir: true };
    var FOLLOW_SKIP = { states: true, global: true, botName: true, hunt: true, huntSnaps: true, rival: true, watch: true, scoutMon: true, known: true, bell: true, wish: true, wdir: true, wcand: true, notes: true, noteMeta: true };
    var wFailed = {};
    function flush(force, only) {
      var t = now(), name, js;
      if (!only) lastSave = t;
      for (name in dk) {
        if (!dk[name]) continue;
        if (only && only.indexOf(name) < 0) continue;
        if (isFollower && FOLLOW_SKIP[name]) continue;     // RS1-04: tab không lãnh đạo không ghi đè trạng thái gửi tin
        if (!force && !only && SLOW[name] && lastWrite[name] !== undefined && t - lastWrite[name] < cfg.slowWriteMs) continue;
        js = JSON.stringify(S[name]);
        if (lastJson[name] === js) { dk[name] = false; continue; }            // không đổi so với lần ghi trước: bỏ qua
        if (store.setJson(PREFIX + name, js)) { dk[name] = false; lastJson[name] = js; lastWrite[name] = t; wFailed[name] = false; }
        else if (!wFailed[name]) { wFailed[name] = true; log('ghi kho lỗi: ' + name + ' (sẽ thử lại)'); }          // RS1-10: giữ cờ bẩn để thử lại
      }
      dirty = false;
      for (name in dk) if (dk[name]) dirty = true;
    }

    // ------------------------------------------------------------------ nhịp định kỳ
    function tick() {
      try {
        var t = now();
        var h = Policy.health(S.global, t, cfg);
        S.global = h.global;
        enqueue(h.actions);
        if (pend) runPending(); else run(emptyTransient());
        if (relayOn) relayTick();
        prune();
        flush();
      } catch (e) { log('tick lỗi: ' + (e && e.message)); }
    }

    // ------------------------------------------------------------------ lệnh và nút từ Telegram
    function onUpdate(u) {
      var said = '';
      try {
        var t = now();
        var facts = buildFacts(emptyTransient());
        if (relayOn) cfg.huntBoard = Hunt.boardHunt(S.hunt, S.watch, t, hcfg(), nameFn);
        if (u.kind === 'message' || u.kind === 'command_cb') {
          var text = u.text;
          if (u.kind === 'command_cb') { var cbCmd = Policy.commandOfCallback(u.data); if (!cbCmd) return; text = cbCmd; }
          // rc9: /watch /unwatch /hunt /rival /scout xử lý TRƯỚC Policy.handleCommand
          if (relayOn && u.kind === 'message') {
            if (wishOn && myAwCommand(text, t)) { mk('states', 'global'); return said; }       // rc13: /myaw [on|off]
            if (wishOn && wishOptCommand(text, t)) { mk('states', 'global'); return said; }    // rc14: /wishopt
            if (wishOn && noteCommand(text, t)) { mk('states', 'global'); return said; }       // rc18: /note /unnote /aw
            if (wishOn && wishCommand(text, t)) { mk('states', 'global'); return said; }       // rc12: /wish /unwish /cand; rc13: /wish cand [all]
            if (relayCommand(text, t)) { mk('states', 'global'); return said; }
          }
          var res = Policy.handleCommand(text, S.states, facts, S.global, t, cfg, {
            factsFor: function (presence) { return buildFacts(emptyTransient(), presence); },
            runes: function () { return S.runes; },
            nameOf: function (k) { return Names.nameOf(k).name; }
          });
          S.states = res.state; S.global = res.global;
          enqueue(res.actions);
          if (res.reply) sendText(res.reply);
          if (u.kind === 'command_cb') said = 'Đã nhận, đang gửi tin mới';
        } else if (u.kind === 'callback') {
          // C18: ghi trạng thái đã bấm lên nút của đúng tin vừa bấm (poller gọi editMessageReplyMarkup).
          // Tin script còn nhớ thẻ (cardOf): bàn phím dựng lại từ thẻ + trạng thái hiện hành, so trước/sau lượt bấm (KL-C8 V1, V2, V3, T4).
          // Tin script không còn nhớ (sau khi tải lại trang): sửa trên bản chụp bàn phím Telegram gửi kèm (pressedMarkup).
          if (relayOn && (u.code === 'watch' || u.code === 'unwatch')) return relayButton(u, t);
          if (u.code === 'wadd' || u.code === 'wall') return wishOn ? wishButton(u, t) : 'Nút không còn dùng được';       // rc12: nút ➕ của thẻ đề xuất; rc13: nút «Thêm hết bậc A»
          if (u.code === 'wm') {       // rc17: nút 🔕 Tắt nhắc AW này
            if (!wishOn) return 'Nút không còn dùng được';
            try { return wishMuteButton(u, t); } catch (eWm) { log('nút tắt nhắc lỗi: ' + (eWm && eWm.message)); return 'Lỗi khi xử lý, thử lại'; }
          }
          if (u.code === 'wo' || u.code === 'wx' || u.code === 'wn' || u.code === 'wj') {       // rc14: bảng chọn mức nhắc
            if (!wishOn) return 'Nút không còn dùng được';
            try { return wishOptButton(u, t); } catch (eWo) { log('nút mức nhắc lỗi: ' + (eWo && eWo.message)); return 'Lỗi khi xử lý, thử lại'; }
          }
          var known = cardFor(u.msgId);
          var kbBefore = known ? JSON.stringify(keyboardNow(known)) : null;
          var br = Policy.handleButton(S.states, facts, S.global, 'a:' + u.code + ':' + u.idx, t, cfg, u.msgId);
          S.states = br.state; S.global = br.global;
          enqueue(br.actions);
          said = typeof br.answer === 'string' ? br.answer : '';
          var editedNow = false;
          for (var bi = 0; bi < (br.actions || []).length; bi++) if (br.actions[bi] && br.actions[bi].type === 'EDIT' && br.actions[bi].msgId === u.msgId) editedNow = true;
          var newKb = null;
          if (!editedNow) {
            try {
              if (known) { var kbAfter = keyboardNow(cardFor(u.msgId) || known); if (kbAfter && JSON.stringify(kbAfter) !== kbBefore) newKb = kbAfter; }
              else if (isObj(br.mark) && isObj(u.markup)) newKb = M.Format.pressedMarkup(u.markup, br.mark, cfg);
            } catch (e2) { newKb = null; log('dựng nhãn nút lỗi: ' + (e2 && e2.message)); }
          }
          // edited = chính tin đó vừa có một EDIT (sửa cả chữ lẫn nút): poller bỏ lệnh đổi nhãn đang chờ của tin đó
          if (newKb || editedNow) said = { text: said, markup: newKb, edited: editedNow };
        }
        mk('states', 'global');
      } catch (e) { log('xử lý cập nhật lỗi: ' + (e && e.message)); said = 'Lỗi khi xử lý, thử lại'; }
      return said;      // C17: với nút bấm, chuỗi này là lời xác nhận hiện trên Telegram
    }

    var poller = Telegram.createPoller({
      transport: transport, now: now, cfg: cfg, tabId: tabId, log: log, auth: auth,
      store: { get: function (k) { return store.get(k); }, set: function (k, v) { store.set(k, v); } },
      onUpdate: onUpdate,
      onStale: function (n) { queueText('⏱ Bỏ qua ' + n + ' lệnh cũ gửi lúc script chưa chạy.', false); },       // RS1-15; rc26 (C71): tin tự động, đi qua hàng đợi
      botName: function () { return S.botName; },
      onError: function (e) { log('poll: ' + (e && e.kind)); }
    });
    function pollOnce() {
      try {
        return Promise.resolve(poller.poll()).then(function (r) { if (r && r.reason === 'not_leader') isFollower = true; else if (r && !r.skipped) isFollower = false; if (relayOn) { try { relayLeaderSync(); } catch (eLs) { log('relayLeaderSync lỗi: ' + (eLs && eLs.message)); } } return r; }, function () { return { error: 'poll' }; });
      } catch (e) { return Promise.resolve({ error: 'poll' }); }
    }

    // SPEC 13.2–13.3 (HỢP ĐỒNG C11 mục 8): tin bàn phím một lần cho mỗi keyboardVersion; setMyCommands một lần cho mỗi
    // commandMenuVersion, phạm vi chat. Thất bại: một dòng log, không lưu phiên bản, không thử lại trong phiên.
    var startupDone = false;
    function startupTelegram() {
      if (startupDone) return;
      startupDone = true;
      try {
        var kv0 = S.global.keyboardVersion;
        var ki = Policy.keyboardIntro(S.global, now(), cfg);
        S.global = ki.global; mk('global');
        if (ki.actions && ki.actions.length) S.global.keyboardVersion = kv0;     // RS1-09: ghi lại ở onResult khi tin tới nơi
        enqueue(ki.actions);
      } catch (e) { log('bàn phím khởi động lỗi: ' + (e && e.message)); }
      try {
        if (S.global.commandMenuVersion !== cfg.commandMenuVersion) {
          var cmds = JSON.parse(JSON.stringify(relayOn ? Policy.COMMANDS.concat(Hunt.COMMANDS, wishOn ? Wish.COMMANDS : []) : Policy.COMMANDS));
          var pr = Promise.resolve(transport('setMyCommands', { commands: cmds, scope: { type: 'chat', chat_id: cfg.chatId } }));
          pr.then(function (res) {
            if (res && res.ok === true) { S.global.commandMenuVersion = cfg.commandMenuVersion; mk('global'); try { flush(); } catch (e2) { /* bỏ qua */ } }
            else log('setMyCommands thất bại: ' + ((res && res.error_code) || '?'));
          }, function () { log('setMyCommands lỗi mạng'); });
        }
      } catch (e3) { log('setMyCommands lỗi: ' + (e3 && e3.message)); }
      try { flush(); } catch (e4) { /* bỏ qua */ }
    }

    function start() {
      if (running) return;
      running = true; everStarted = true;
      startupTelegram();
      if (relayOn) { try { relayTick(); } catch (eRt) { log('relayTick lỗi: ' + (eRt && eRt.message)); } }
      (function loopTick() { if (!running) return; timers.tick = setTimer(function () { tick(); loopTick(); }, cfg.tickMs); }());
      (function loopPoll() { if (!running) return; timers.poll = setTimer(function () { pollOnce().then(loopPoll, loopPoll); }, cfg.pollMs); }());
    }
    function stop() { running = false; if (relayOn) { relayLead = false; try { stopListening(); } catch (e) { /* bỏ qua */ } } }
    // TM-06: bản chưa cấu hình token không chạy tick/poll nhưng vẫn phải lưu dữ liệu đã thu (kể cả khi không còn gói nào đến)
    function startSaver() {
      if (running) return;
      running = true;
      (function loopSave() { if (!running) return; timers.tick = setTimer(function () { try { prune(); flush(); } catch (e) { log('lưu kho lỗi: ' + (e && e.message)); } loopSave(); }, cfg.tickMs); }());
    }
    // pagehide: ghi hết kho và nhả khóa lãnh đạo để tab mở sau nhận quyền ngay
    function bye() {
      try { flush(true); } catch (e) { /* bỏ qua */ }
      if (relayOn) { relayLead = false; try { stopListening(); } catch (eSl) { /* bỏ qua */ } }
      try { poller.release(); } catch (e2) { /* bỏ qua */ }
    }

    return {
      version: VERSION, cfg: cfg,
      onXhr: onXhr, onResponse: onResponse, tick: tick, pollOnce: pollOnce, start: start, stop: stop, flush: flush, startSaver: startSaver, bye: bye,
      getState: function () { return S; }, buildFacts: function (tr, pres) { return buildFacts(tr || emptyTransient(), pres); },
      queue: queue, onUpdate: onUpdate, startupTelegram: startupTelegram,
      relayStatus: relayStatus, relayOn: relayOn,
      wishOn: wishOn, wishState: function () { return wishOn ? { wish: S.wish, dir: S.wdir, cand: S.wcand, watch: Object.keys(wishWatch) } : null; },
      relayHalt: function () { relayLead = false; try { stopListening(); } catch (e) { /* bỏ qua */ } try { if (relay && typeof relay.stop === 'function') relay.stop(); } catch (e2) { /* bỏ qua */ } }
    };
  }

  // ---------------------------------------------------------------------- lớp trình duyệt (mỏng)
  /**
   * boot(env): env = { GM_getValue, GM_setValue, GM_xmlhttpRequest, win (unsafeWindow), token, chatId, topicId, log? }
   * Không bao giờ ghi token vào log; URL chứa token chỉ nằm trong lời gọi GM_xmlhttpRequest.
   */
  // Trong Node (test) hẹn giờ không được giữ tiến trình sống; trình duyệt trả số nên không có unref.
  function unrefTimer(h) { try { if (h && typeof h.unref === 'function') h.unref(); } catch (e) { /* bỏ qua */ } return h; }
  // rc9 (Y1): lệnh menu Tampermonkey. Không bao giờ hiện lại địa chỉ hay mã phòng; chỉ "đã đặt / chưa đặt". Không nằm trong danh sách "missing".
  function registerRelayMenu(env, app, RelayLib, st) {
    try {
      if (typeof env.GM_registerMenuCommand !== 'function') return;
      var ask = typeof env.prompt === 'function' ? env.prompt : null;
      var say = typeof env.alert === 'function' ? env.alert : function (m) { st.log(m); };
      var yes = typeof env.confirm === 'function' ? env.confirm : function () { return false; };
      var dummyReq = function () { return { abort: function () {} }; };
      function setKey(key, label, check) {
        if (!ask) { say('Trình duyệt không cho nhập. Không đặt được ' + label + '.'); return; }
        var v = ask('Dán ' + label + ' (sẽ không hiển thị lại):', '');
        if (v === null || v === undefined) return;
        v = String(v).trim();
        if (!v) { say('Không có gì để lưu.'); return; }
        var ok = false;
        try { ok = !!RelayLib && check(v); } catch (e) { ok = false; }
        if (!ok) { say('Giá trị không hợp lệ cho ' + label + ' (không lưu).'); return; }
        try { env.GM_setValue(key, v); say('Đã lưu ' + label + '. Tải lại trang game để áp dụng.'); } catch (e2) { say('Không lưu được.'); }
      }
      env.GM_registerMenuCommand('AW Monitor: Đặt địa chỉ Firebase', function () {
        setKey('AWM2_relayUrl', 'địa chỉ Firebase', function (v) { return RelayLib.validateConfig({ request: dummyReq, baseUrl: v, room: 'a'.repeat(32), allowLocal: ALLOW_LOCAL }).ok; });
      });
      env.GM_registerMenuCommand('AW Monitor: Đặt mã phòng', function () {
        setKey('AWM2_relayRoom', 'mã phòng', function (v) { return RelayLib.validateConfig({ request: dummyReq, baseUrl: 'https://x.firebaseio.com', room: v }).ok; });
      });
      env.GM_registerMenuCommand('AW Monitor: Trạng thái kênh nối', function () {
        var rs = null; try { rs = app.relayStatus(); } catch (e) { rs = null; }
        var lines = ['Địa chỉ Firebase: ' + (st.url ? 'đã đặt' : 'chưa đặt'), 'Mã phòng: ' + (st.room ? 'đã đặt' : 'chưa đặt'), 'Kênh nối: ' + (st.client ? 'đang bật' : 'không bật') + ' (' + st.why + ')'];
        if (rs && rs.on) lines.push('Tab dẫn đầu: ' + (rs.leader ? 'có' : 'không') + ' · mục cần hỏi: ' + rs.wantN + ' · trinh sát: ' + (rs.scoutState || 'chưa thấy') + (rs.scoutIncident ? ' (sự cố ' + rs.scoutIncident + ')' : ''));
        if (rs && rs.relay) lines.push('Luồng: ' + rs.relay.mode + ' · nối lại ' + rs.relay.reconnects + ' lần · tin ' + rs.relay.messages + ' · lỗi gần nhất ' + (rs.relay.lastErrorCode || 'không'));
        say(lines.join('\n'));
      });
      env.GM_registerMenuCommand('AW Monitor: Xóa cấu hình kênh nối', function () {
        if (!yes('Xóa địa chỉ Firebase và mã phòng đã lưu?')) return;
        try { env.GM_setValue('AWM2_relayUrl', ''); env.GM_setValue('AWM2_relayRoom', ''); say('Đã xóa. Tải lại trang game để áp dụng.'); } catch (e) { say('Không xóa được.'); }
      });
      env.GM_registerMenuCommand('AW Monitor: Đặt nhịp trinh sát', function () {
        // rc10: bảy số (thứ tự bên dưới), kẹp vào khoảng của AW Scout bằng AWHunt.wantCfg; cũng nhận kiểu cũ hai số «gần vùng thường»
        if (!ask) { say('Trình duyệt không cho nhập.'); return; }
        var H = st.hunt;
        if (!H || typeof H.wantCfg !== 'function') { say('Không đặt được nhịp trinh sát (thiếu mô-đun).'); return; }
        var saved = null;
        try { saved = JSON.parse(env.GM_getValue('AWM2_scoutCfg', '') || 'null'); } catch (e0) { saved = null; }
        var cur = scoutWantCfg(H, saved);
        var order = ['hotSec', 'watchSec', 'baseSec', 'minGapSec', 'perHour', 'maxP2', 'jitterMs'];
        var v = ask('Nhịp trinh sát, bảy số cách nhau bằng dấu cách, theo thứ tự: AW sát (giây, 2-600) · AW gần vùng (giây, 10-3600) · AW thường (giây, 3-3600) · cách nhau tối thiểu (giây, 1-10) · tối đa mỗi giờ (300-3600) · số AW sát tối đa (1-6) · xê dịch ngẫu nhiên (mili giây, 0-5000):', order.map(function (k) { return cur[k]; }).join(' '));
        if (v === null || v === undefined) return;
        var toks = String(v).trim().split(/[\s;]+/).filter(function (x) { return x !== ''; }), nums = toks.map(function (x) { return /^\d+(?:[.,]\d+)?$/.test(x) ? Number(x.replace(',', '.')) : NaN; });
        if ((nums.length !== 7 && nums.length !== 2) || nums.some(function (x) { return !isFinite(x); })) { say('Cần đúng bảy số (hoặc hai số: gần vùng và thường), ví dụ: 4 60 15 1.5 2400 2 250.'); return; }
        var o = {};
        if (nums.length === 2) { o = assign({}, saved); o.watchSec = nums[0]; o.baseSec = nums[1]; }
        else order.forEach(function (k, i) { o[k] = nums[i]; });
        var w = scoutWantCfg(H, o);
        try {
          env.GM_setValue('AWM2_scoutCfg', JSON.stringify(w));
          say('Đã lưu nhịp trinh sát: sát ' + w.hotSec + ' giây (tối đa ' + w.maxP2 + ' AW) · gần vùng ' + w.watchSec + ' giây · thường ' + w.baseSec + ' giây · cách nhau ≥ ' + w.minGapSec + ' giây · tối đa ' + w.perHour + ' lần mỗi giờ · xê dịch ±' + w.jitterMs + ' ms. Áp dụng ở lần ghi danh sách tiếp theo.');
        } catch (e1) { say('Không lưu được.'); }
      });
    } catch (e) { /* bỏ qua: menu không bao giờ làm hỏng script */ }
  }


  // rc25 (C62): cấu hình Telegram sống trong bộ nhớ Tampermonkey (khóa TG_KEY, chuỗi JSON { t, c, p }) để bản cập nhật tự động
  // (file KHÔNG mang bí mật, đăng công khai) vẫn chạy. Thứ tự: hằng trong file hợp lệ (bản cài mồi có bí mật) -> dùng và CHÉP vào bộ nhớ
  // nếu khác; không thì đọc bộ nhớ; không có gì thì chưa cấu hình (như trước). Không bao giờ ném.
  var TG_KEY = 'AWM2_tg';
  var TG_TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/, TG_CHAT_RE = /^(?:-?\d{1,20}|@[A-Za-z0-9_]{5,32})$/, TG_TOPIC_RE = /^\d{1,12}$/;
  function tgValid(t, c) { return typeof t === 'string' && t.indexOf('__') !== 0 && TG_TOKEN_RE.test(t) && (typeof c === 'string' || typeof c === 'number') && TG_CHAT_RE.test(String(c)); }
  function tgTopic(p) { return p === null || p === undefined || p === '' ? null : (TG_TOPIC_RE.test(String(p)) ? Number(p) : undefined); }
  function resolveTg(env) {
    var out = { token: env.token, chatId: env.chatId, topicId: env.topicId === undefined ? null : env.topicId, src: 'none' };
    var get = typeof env.GM_getValue === 'function' ? env.GM_getValue : null, set = typeof env.GM_setValue === 'function' ? env.GM_setValue : null;
    var stored = null;
    try { var raw = get ? get(TG_KEY, '') : ''; var j = typeof raw === 'string' && raw ? JSON.parse(raw) : null; if (isObj(j) && tgValid(j.t, j.c) && tgTopic(j.p) !== undefined) stored = { t: j.t, c: String(j.c), p: tgTopic(j.p) }; } catch (e) { stored = null; }
    if (tgValid(env.token, env.chatId) && tgTopic(env.topicId) !== undefined) {
      out.src = 'file';
      var mine = { t: env.token, c: String(env.chatId), p: tgTopic(env.topicId) };
      if (set && (!stored || stored.t !== mine.t || stored.c !== mine.c || stored.p !== mine.p)) { try { set(TG_KEY, JSON.stringify(mine)); out.saved = true; } catch (e2) { /* bỏ qua */ } }
      return out;
    }
    if (stored) { out.token = stored.t; out.chatId = stored.c; out.topicId = stored.p; out.src = 'store'; }
    return out;
  }
  function registerTgMenu(env, src) {
    try {
      if (typeof env.GM_registerMenuCommand !== 'function' || typeof env.GM_setValue !== 'function') return;
      var ask = typeof env.prompt === 'function' ? env.prompt : null;
      var say = typeof env.alert === 'function' ? env.alert : function () {};
      env.GM_registerMenuCommand('AW Monitor: Đặt Telegram (token, chat, topic)', function () {
        if (!ask) { say('Trình duyệt không cho nhập. Không đặt được Telegram.'); return; }
        var t = ask('Dán token bot Telegram (sẽ không hiển thị lại):', '');
        if (t === null || t === undefined) return;
        t = String(t).trim();
        var c = ask('Dán chat id (số, nhóm thì bắt đầu bằng -100):', '');
        if (c === null || c === undefined) return;
        c = String(c).trim();
        var p = ask('Dán topic id (để trống nếu không dùng topic):', '');
        if (p === null || p === undefined) return;
        p = String(p).trim();
        if (!tgValid(t, c) || tgTopic(p) === undefined) { say('Giá trị không hợp lệ (không lưu).'); return; }
        try {
          env.GM_setValue(TG_KEY, JSON.stringify({ t: t, c: c, p: tgTopic(p) }));
          say('Đã lưu Telegram. Tải lại trang game để áp dụng.' + (src === 'file' ? '\nLưu ý: bản đang cài có sẵn cấu hình trong file, cấu hình trong file sẽ được dùng và ghi đè lại.' : ''));
        } catch (e2) { say('Không lưu được.'); }
      });
    } catch (e) { /* bỏ qua: menu không bao giờ làm hỏng script */ }
  }

  // rc27 (C72, audit C2): ĐỊNH DANH (danh sách đối thủ, hồ sơ kẻ cướp mồi, máy chủ game) không còn nằm trong mã. Cùng khuôn với resolveTg:
  // hằng AW_IDENT của bản mồi hợp lệ -> dùng và CHÉP vào bộ nhớ Tampermonkey (khóa IDENT_KEY, chuỗi JSON { rivals, seed, world }) nếu khác; hằng là null (bản đăng công khai) -> đọc bộ nhớ;
  // không có gì -> chưa có định danh: ra-đa kẻ cướp không nhận ra ai, hồ sơ kẻ cướp rỗng. Không bao giờ ném.
  var IDENT_KEY = 'AWM2_ident';
  function identValid(x) { return isObj(x) && Array.isArray(x.rivals) && x.rivals.length > 0; }
  function identPick(x) { return { rivals: x.rivals, seed: isObj(x.seed) ? x.seed : null, world: typeof x.world === 'string' ? x.world : null }; }
  function resolveIdent(env) {
    var get = typeof env.GM_getValue === 'function' ? env.GM_getValue : null, set = typeof env.GM_setValue === 'function' ? env.GM_setValue : null;
    var stored = null;
    try { var raw = get ? get(IDENT_KEY, '') : ''; var j = typeof raw === 'string' && raw ? JSON.parse(raw) : null; if (identValid(j)) stored = identPick(j); } catch (e) { stored = null; }
    try {
      if (identValid(env.ident)) {
        var mine = JSON.parse(JSON.stringify(identPick(env.ident))), sm = JSON.stringify(mine);
        if (set && (!stored || JSON.stringify(stored) !== sm)) { try { set(IDENT_KEY, sm); } catch (e2) { /* bỏ qua */ } }
        return { ident: mine, src: 'file' };
      }
    } catch (e3) { /* hằng hỏng: coi như không có */ }
    return stored ? { ident: stored, src: 'store' } : { ident: null, src: 'none' };
  }
  // Máy chủ game theo tên máy của trang («xx1.elvenar.com» -> «xx1»); '' khi không đọc được (test, trang lạ).
  function worldOfHost(win) {
    try { var m = /^([a-z]{2,4}\d{1,3})\.elvenar\.com$/i.exec(String(win.location.hostname)); return m ? m[1].toLowerCase() : ''; } catch (e) { return ''; }
  }

  function boot(env) {
    var tgr = resolveTg(env);
    if (tgr.src === 'store') { var env2 = {}, k; for (k in env) if (Object.prototype.hasOwnProperty.call(env, k)) env2[k] = env[k]; env2.token = tgr.token; env2.chatId = tgr.chatId; env2.topicId = tgr.topicId; env = env2; }
    var M = loadModules();
    // rc27 (C72): nạp định danh TRƯỚC khi tạo ứng dụng (createApp gieo hồ sơ kẻ cướp từ AWRival.SEED). Chỉ gọi configure / setDefaultWorld khi CÓ giá trị:
    // trên Node các mô-đun đã tự nạp file riêng tư, không được xóa mất.
    var identNote = null;
    try {
      var idr = resolveIdent(env), RvB = loadOpt('./rival.js', 'AWRival');
      if (idr.ident && RvB && typeof RvB.configure === 'function') RvB.configure(idr.ident);
      var wld = worldOfHost(env.win) || (idr.ident && idr.ident.world ? idr.ident.world : '');
      if (wld && /^[A-Za-z0-9_-]{1,12}$/.test(wld) && M.Format && typeof M.Format.setDefaultWorld === 'function') M.Format.setDefaultWorld(wld);       // máy chủ sai dạng trong cấu hình: bỏ qua, KHÔNG xóa máy chủ đang có
      if (RvB && !(RvB.DEFAULT_RIVALS && RvB.DEFAULT_RIVALS.length)) identNote = 'Định danh: chưa có cấu hình (cài bản mồi một lần để nạp). Ra-đa kẻ cướp chưa nhận ra ai.';
      else if (idr.src === 'file' || idr.src === 'store') identNote = 'Định danh: đã nạp từ ' + (idr.src === 'file' ? 'bản cài (đã lưu vào bộ nhớ)' : 'bộ nhớ') + '.';
    } catch (eId) { identNote = 'Định danh: lỗi khi nạp (' + (eId && eId.message) + ').'; }
    var red = redactor(M);
    var secretsRef = [];
    function scrubRef(s) { for (var i = 0; i < secretsRef.length; i++) if (secretsRef[i].length >= 8) s = s.split(secretsRef[i]).join('[kênh nối]'); return s; }
    var log = function (m) { try { if (typeof console !== 'undefined') console.log('[AWM2] ' + scrubRef(red(m))); } catch (e) { /* bỏ qua */ } };
    if (identNote) log(identNote);
    var configured = typeof env.token === 'string' && env.token.indexOf('__') !== 0 && env.token.length > 10;
    var transport = function (method, params) {
      if (!configured) return Promise.resolve({ ok: false, error_code: 400, description: 'chưa cấu hình token' });
      return new Promise(function (resolve, reject) {
        // RS1-02: lời hứa LUÔN xong: có onabort và đồng hồ canh (nếu trình quản lý script không gọi callback nào thì sau 60 giây coi là timeout)
        var done = false, guard = null;
        function settle(fn, v) {
          if (done) return;
          done = true;
          if (guard !== null) { try { clearTimeout(guard); } catch (e0) { /* bỏ qua */ } }
          fn(v);
        }
        try {
          guard = unrefTimer(setTimeout(function () { settle(reject, new Error('timeout')); }, 60000));
          env.GM_xmlhttpRequest({
            method: 'POST', url: 'https://api.telegram.org/bot' + env.token + '/' + method,
            headers: { 'Content-Type': 'application/json' }, data: JSON.stringify(params), timeout: 40000,
            onload: function (r) {
              var j = null;
              try { j = JSON.parse(r.responseText); } catch (e) { j = null; }
              settle(resolve, j && typeof j === 'object' ? j : { ok: false, error_code: r.status || 0, description: 'bad json' });
            },
            onerror: function () { settle(reject, new Error('network')); },
            ontimeout: function () { settle(reject, new Error('timeout')); },
            onabort: function () { settle(reject, new Error('abort')); }
          });
        } catch (e) { settle(reject, new Error('network')); }
      });
    };
    var rawStore = { get: function (k) { return env.GM_getValue(k, null); }, set: function (k, v) { env.GM_setValue(k, v); } };
    // rc9 (Y1): địa chỉ Firebase và mã phòng nằm trong GM_setValue riêng, KHÔNG nằm trong kho S, không trong danh sách xóa kho hỏng
    var RelayLib = loadOpt('./relay.js', 'AWRelay');
    function readGm(k) { try { var v = env.GM_getValue(k, ''); return typeof v === 'string' ? v : ''; } catch (e) { return ''; } }
    var relayUrl = readGm('AWM2_relayUrl'), relayRoom = readGm('AWM2_relayRoom');
    var relayClient = null, relayWhy = relayUrl || relayRoom ? 'cấu hình chưa đủ hoặc chưa có token' : 'chưa cấu hình';
    var secrets = secretsRef;
    if (relayUrl) { secrets.push(relayUrl); secrets.push(relayUrl.replace(/^https?:\/\//i, '')); }
    if (relayRoom) secrets.push(relayRoom);
    if (configured && RelayLib && relayUrl && relayRoom && typeof env.GM_xmlhttpRequest === 'function') {
      try {
        relayClient = RelayLib.createClient({ request: env.GM_xmlhttpRequest, baseUrl: relayUrl, room: relayRoom, allowLocal: ALLOW_LOCAL, log: function (m) { log(m); } });
        relayWhy = 'đã tạo';
      } catch (eRl) { relayClient = null; relayWhy = 'cấu hình không hợp lệ (' + ((eRl && eRl.code) || 'lỗi') + ')'; log('Kênh nối: ' + relayWhy); }
    }
    function readScoutCfg() { try { var j = JSON.parse(readGm('AWM2_scoutCfg') || 'null'); return isObj(j) ? j : null; } catch (e) { return null; } }
    function make() {
      return createApp({
        relay: relayClient, secrets: secrets, scoutCfg: readScoutCfg,
        now: function () { return Date.now(); },
        setTimer: function (fn, ms) { return unrefTimer(setTimeout(fn, ms)); },
        store: rawStore,
        transport: transport, log: log,
        cfg: { chatId: env.chatId, topicId: env.topicId, tzOffsetMin: -new Date().getTimezoneOffset() }
      });
    }
    var app;
    try { app = make(); } catch (eApp) {
      // RS1-06: kho dữ liệu hỏng làm khởi động ném → xóa các khóa dữ liệu (giữ tgOffset) và thử lại MỘT lần
      log('Kho dữ liệu có thể hỏng (' + (eApp && eApp.message) + '), đặt lại và khởi động lại');
      ['profile', 'inventory', 'lists', 'snaps', 'histories', 'states', 'global', 'awIndex', 'runes', 'probeSnaps', 'tgEverOk', 'botName'].forEach(function (n) { try { rawStore.set(PREFIX + n, 'null'); } catch (e1) { /* bỏ qua */ } });
      app = make();
    }
    try {
      if (env.win && typeof env.win.addEventListener === 'function') env.win.addEventListener('pagehide', function () { app.bye(); });
    } catch (eHide) { /* bỏ qua */ }
    registerRelayMenu(env, app, RelayLib, { url: relayUrl, room: relayRoom, client: relayClient, why: relayWhy, log: log, hunt: loadOpt('./hunt.js', 'AWHunt') });
    registerTgMenu(env, tgr.src);
    log('Telegram: ' + (tgr.src === 'file' ? 'cấu hình trong file' + (tgr.saved ? ' (đã chép vào bộ nhớ Tampermonkey)' : '') : tgr.src === 'store' ? 'cấu hình trong bộ nhớ Tampermonkey' : 'chưa cấu hình (menu «AW Monitor: Đặt Telegram»)'));
    // hook XHR (như AW Recorder: không chặn request, mọi xử lý trong try/catch)
    var proto = env.win && env.win.XMLHttpRequest && env.win.XMLHttpRequest.prototype;
    if (proto && typeof proto.send === 'function') {
      var origSend = proto.send;
      var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
      proto.send = function () {
        try {
          var x = this;
          if (!seen || !seen.has(x)) {
            if (seen) seen.add(x);
            if (typeof x.addEventListener === 'function') {
              x.addEventListener('load', function () {
                try {
                  var rt = x.responseType, data = null;
                  if (rt === '' || rt === 'text') {
                    var text = x.responseText;
                    if (typeof text !== 'string') return;
                    if (text.indexOf('AncientWonderService') < 0 && text.indexOf('StartupService') < 0 && text.indexOf('InventoryService') < 0 && text.indexOf('CityResourcesService') < 0) return;
                    data = JSON.parse(text);
                  } else if (rt === 'json') { data = x.response; } else return;
                  app.onResponse(data);
                } catch (e) { log('hook lỗi: ' + (e && e.message)); }
              });
            }
          }
        } catch (e) { /* không bao giờ chặn request */ }
        return origSend.apply(this, arguments);
      };
    }
    if (configured) app.start();
    else app.startSaver();
    if (!configured) log('Chưa cấu hình token/chat ID (bản --no-secrets): chỉ thu dữ liệu, không gửi Telegram.');
    return app;
  }

  return { createApp: createApp, boot: boot, resolveTg: resolveTg, TG_KEY: TG_KEY, VERSION: VERSION, PREFIX: PREFIX };
});

(function () {
  'use strict';
  // RS1-05: mọi lỗi khởi động đều để lại MỘT dòng console (không làm hỏng trang). Trong Node (test) giữ im lặng như trước.
  var inNode = typeof module === 'object' && module && module.exports;
  function say(m) { try { if (!inNode && typeof console !== 'undefined') console.error(m); } catch (e) { /* bỏ qua */ } }
  try {
    var missing = [];
    if (typeof GM_xmlhttpRequest !== 'function') missing.push('GM_xmlhttpRequest');
    if (typeof GM_getValue !== 'function') missing.push('GM_getValue');
    if (typeof GM_setValue !== 'function') missing.push('GM_setValue');
    if (typeof unsafeWindow === 'undefined') missing.push('unsafeWindow');
    if (typeof TELEGRAM_BOT_TOKEN === 'undefined') missing.push('TELEGRAM_BOT_TOKEN');
    if (typeof TELEGRAM_CHAT_ID === 'undefined') missing.push('TELEGRAM_CHAT_ID');
    if (typeof AWMain === 'undefined') missing.push('AWMain');
    if (missing.length) { say('[AWM2] Không khởi động được: thiếu ' + missing.join(', ') + '. Bản cài có thể bị thiếu hoặc mất quyền @grant. Cài lại từ file gốc.'); return; }
    AWMain.instance = AWMain.boot({
      GM_getValue: GM_getValue, GM_setValue: GM_setValue, GM_xmlhttpRequest: GM_xmlhttpRequest, win: unsafeWindow,
      GM_registerMenuCommand: typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : null,
      prompt: typeof prompt === 'function' ? function (m, d) { return prompt(m, d); } : null,
      alert: typeof alert === 'function' ? function (m) { alert(m); } : null,
      confirm: typeof confirm === 'function' ? function (m) { return confirm(m); } : null,
      token: TELEGRAM_BOT_TOKEN, chatId: TELEGRAM_CHAT_ID,
      topicId: typeof TELEGRAM_TOPIC_ID !== 'undefined' ? TELEGRAM_TOPIC_ID : null,
      ident: typeof AW_IDENT !== 'undefined' ? AW_IDENT : null       // rc27 (C72): định danh của bản mồi; null ở bản đăng công khai (khi đó đọc bộ nhớ Tampermonkey)
    });
  } catch (e) { say('[AWM2] Khởi động lỗi: ' + (e && e.name ? e.name : 'Error') + ': ' + (e && e.message ? e.message : String(e)) + '. Script không chạy; trang game không bị ảnh hưởng.'); }
}());
}
} catch (e) {
  __awm2St.err = e;
}
__awm2Fin();
