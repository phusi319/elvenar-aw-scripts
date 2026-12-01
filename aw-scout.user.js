// ==UserScript==
// @name         AW Scout
// @namespace    aw-sniping-monitor
// @version      0.1.6
// @updateURL    https://phusi319.github.io/elvenar-aw-scripts/aw-scout.user.js
// @downloadURL  https://phusi319.github.io/elvenar-aw-scripts/aw-scout.user.js
// @description  TRINH SÁT cho tài khoản PHỤ (mặc định TẮT): khi bạn bật bằng menu Tampermonkey, trang game ở trình duyệt này KHÔNG chạy game; script tự hỏi bảng điểm Ancient Wonder theo danh sách do Monitor yêu cầu và ghi lên Firebase Realtime Database của bạn. Từ 0.1.4 quét tiếp khi Monitor im lặng (tối đa 12 giờ) và gửi MỘT loại tin Telegram: cảnh báo Monitor ngừng gửi việc (chỉ khi bản cài có cấu hình). Không dùng cho tài khoản chính.
// @match        https://*.elvenar.com/game*
// @run-at       document-start
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      api.telegram.org
// @connect      firebaseio.com
// @connect      firebasedatabase.app
// ==/UserScript==

/* ===== cấu hình Telegram (giữ chỗ; bản để cài do tools\build_scout_token.js dựng) ===== */
const TELEGRAM_BOT_TOKEN = "__TELEGRAM_BOT_TOKEN__";
const TELEGRAM_CHAT_ID = "__TELEGRAM_CHAT_ID__";
const TELEGRAM_TOPIC_ID = null;
/* ===== định danh (giữ chỗ; bản mồi chèn tại máy) ===== */
const AW_IDENT = null;
/* ===== recorder_core.js ===== */
/* recorder_core.js — lõi thuần của AW Recorder (SPEC_DATA 1.0 mục 3.2, 3.3). UMD, không thư viện, không ném lỗi.
 * Nhận gói ĐÃ parse (parse.js), trả TRẠNG THÁI MỚI (sao chép khi ghi: chỉ mảng bị chạm được sao, không sửa đối tượng cũ).
 * Bản 1.1: thêm lastSeenList/lastSeenBoard {awKey: ts} (cập nhật ở MỌI gói), prevSeenTs trong mỗi bản ghi mới (lists: phần tử thứ 6; boards: trường), meta.owners.
 * Trạng thái: { lists:{awKey:[[ts,m,T,Q,chestValue],...]}, boards:{awKey:[{ts,Q,T,V,rows:[[pid,name,kp,rank]],owner}]},
 *               scans:[[phút_epoch,số_gói_danh_sách,số_gói_chi_tiết],...], meta:{version,playerId,startedAt,droppedBefore} }
 * ts luôn là mili-giây epoch (số).
 * Bản 0.1.2: ghi thêm YÊU CẦU GỬI ĐI (để biết dạng yêu cầu của game, không gửi gì):
 *   reqs:[{ts,tsLoad,status,url,headers,sig,body,bodyLen,calls,respIds}] chỉ cho yêu cầu có AncientWonderService, tối đa REQ_MAX bản mới nhất;
 *   reqSeq:[[ts,sigLen,bodyLen,"Lớp.hàm",requestId,số_lời_gọi]] cho mọi yêu cầu dịch vụ, tối đa SEQ_MAX dòng mới nhất;
 *   meta.reqTypes:{kiểu_thân: số_lần}. KHÔNG BAO GIỜ lưu giá trị tham số URL; chuỗi dài trông như khóa phiên bị thay bằng mô tả <loại:độ_dài>.
 * Bản 0.1.4: tự tính chữ ký md5hex(h + muối + json).slice(0,10) của yêu cầu và so với chữ ký thật (meta.sigCheck, reqs[].sigOk);
 *   meta.scripts = địa chỉ script của trang (đã bỏ query). Khóa phiên h và JSON thô KHÔNG BAO GIỜ vào state. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AWRecorderCore = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '0.1.4';
  var MAX_BYTES = 8 * 1024 * 1024;
  var REQ_MAX = 150, SEQ_MAX = 600, BODY_MAX = 4000, SCAN_MAX = 200000, SIG_MAX = 16, HDR_MAX = 30, UNK_MAX = 6, UNK_TEXT = 600, SHAPE_MAX = 40;
  var SCRIPT_MAX = 30, SCRIPT_LEN = 300;

  // 0.1.4: muối của chữ ký yêu cầu. SALTS[0] = hằng số trả về bởi get_key của lớp
  // de.innogames.shared.networking.protection.SaltGenerator trong mã game (chép bằng script, không gõ tay).
  var SALTS = ["MAW#YB*y06wqz$kTOE"];

  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  function newSigCheck() { return { ok: 0, bad: 0, noKey: 0, salt: null, firstBad: null }; }

  function newState(ts) {
    return { lists: {}, boards: {}, scans: [], lastSeenList: {}, lastSeenBoard: {}, reqs: [], reqSeq: [], reqUnk: [],
      meta: { version: VERSION, playerId: null, startedAt: isNum(ts) ? ts : null, droppedBefore: null, owners: {}, reqTypes: {}, reqShapes: {},
              sigCheck: newSigCheck(), scripts: [] } };
  }

  function reviveSigCheck(x) {
    var o = newSigCheck();
    if (!isObj(x)) return o;
    if (isNum(x.ok) && x.ok >= 0) o.ok = x.ok;
    if (isNum(x.bad) && x.bad >= 0) o.bad = x.bad;
    if (isNum(x.noKey) && x.noKey >= 0) o.noKey = x.noKey;
    if (isNum(x.salt)) o.salt = x.salt;
    if (isObj(x.firstBad)) o.firstBad = x.firstBad;
    return o;
  }
  function reviveScripts(x) {
    var out = [];
    if (!Array.isArray(x)) return out;
    for (var i = 0; i < x.length && out.length < SCRIPT_MAX; i++) if (typeof x[i] === 'string') out.push(x[i].slice(0, SCRIPT_LEN));
    return out;
  }

  // KL-C21 V1: log do 0.1.2 / 0.1.3 ghi còn chữ ký thật trong reqs; khi nạp lại thì xóa (đặt null), giữ các trường khác.
  function dropSigs(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      if (isObj(q) && q.sig !== null && q.sig !== undefined) {
        var c = {}, k;
        for (k in q) c[k] = q[k];
        c.sig = null;
        out.push(c);
      } else out.push(q);
    }
    return out;
  }

  // Kiểm hình dạng trạng thái đọc từ kho; trả trạng thái dùng được hoặc null.
  function revive(x) {
    if (!isObj(x) || !isObj(x.lists) || !isObj(x.boards) || !Array.isArray(x.scans) || !isObj(x.meta)) return null;
    var m = x.meta;
    return {
      lists: x.lists, boards: x.boards, scans: x.scans,
      lastSeenList: isObj(x.lastSeenList) ? x.lastSeenList : {}, lastSeenBoard: isObj(x.lastSeenBoard) ? x.lastSeenBoard : {},
      reqs: dropSigs(x.reqs), reqSeq: Array.isArray(x.reqSeq) ? x.reqSeq : [], reqUnk: Array.isArray(x.reqUnk) ? x.reqUnk : [],
      meta: { version: VERSION, playerId: isNum(m.playerId) ? m.playerId : null,
              startedAt: isNum(m.startedAt) ? m.startedAt : null, droppedBefore: isNum(m.droppedBefore) ? m.droppedBefore : null,
              owners: isObj(m.owners) ? m.owners : {}, reqTypes: isObj(m.reqTypes) ? m.reqTypes : {}, reqShapes: isObj(m.reqShapes) ? m.reqShapes : {},
              sigCheck: reviveSigCheck(m.sigCheck), scripts: reviveScripts(m.scripts) }
    };
  }

  // ---------------------------------------------------------------- 0.1.4: tự tính chữ ký yêu cầu và so với chữ ký thật của game
  // MD5 chuẩn trên byte UTF-8 (ký tự lẻ của cặp thay thế thành U+FFFD, giống TextEncoder / Node), trả 32 hex thường. Thuần JS.
  var MD5_K = [
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee,
    0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be,
    0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa,
    0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed,
    0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c,
    0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05,
    0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039,
    0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1,
    0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391
  ];
  var MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  function utf8Bytes(str) {
    var out = [], i = 0, n = str.length;
    while (i < n) {
      var c = str.charCodeAt(i++);
      if (c >= 0xd800 && c <= 0xdbff && i < n) {
        var d = str.charCodeAt(i);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; } else c = 0xfffd;
      } else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function md5hex(str) {
    var b = utf8Bytes(String(str)), n = b.length, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var lo = (n * 8) >>> 0, hi = Math.floor(n / 536870912) >>> 0;
    for (i = 0; i < 4; i++) b.push((lo >>> (8 * i)) & 255);
    for (i = 0; i < 4; i++) b.push((hi >>> (8 * i)) & 255);
    var a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476, M = new Array(16);
    for (var off = 0; off < b.length; off += 64) {
      for (j = 0; j < 16; j++) M[j] = (b[off + 4 * j] | (b[off + 4 * j + 1] << 8) | (b[off + 4 * j + 2] << 16) | (b[off + 4 * j + 3] << 24)) | 0;
      var A = a0, B = b0, C = c0, D = d0;
      for (i = 0; i < 64; i++) {
        var F, g, r = i >> 4;
        if (r === 0) { F = (B & C) | (~B & D); g = i; }
        else if (r === 1) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (r === 2) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + MD5_K[i] + M[g]) | 0;
        A = D; D = C; C = B;
        var s = MD5_S[(r << 2) | (i & 3)];
        B = (B + ((F << s) | (F >>> (32 - s)))) | 0;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    var hex = '', words = [a0, b0, c0, d0];
    for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) hex += ('0' + ((words[i] >>> (8 * j)) & 255).toString(16)).slice(-2);
    return hex;
  }

  // Khóa phiên h: phần sau "?h=" CUỐI CÙNG của URL, cắt tại "&" hoặc "#" đầu tiên sau đó. Không có hoặc rỗng thì null.
  function keyFromUrl(url) {
    if (typeof url !== 'string') return null;
    var p = url.lastIndexOf('?h=');
    if (p < 0) return null;
    var s = url.slice(p + 3), e = s.search(/[&#]/);
    if (e >= 0) s = s.slice(0, e);
    return s === '' ? null : s;
  }

  // Chỉ số của muối trong SALTS cho ra md5hex(key + muối + json).slice(0, 10) === sig; -1 nếu không muối nào khớp; null nếu tham số hỏng.
  function checkSig(key, sig, jsonText) {
    try {
      if (typeof key !== 'string' || key === '' || typeof jsonText !== 'string' || typeof sig !== 'string' || !/^[0-9a-f]{10}$/.test(sig)) return null;
      for (var i = 0; i < SALTS.length; i++) if (md5hex(key + SALTS[i] + jsonText).slice(0, 10) === sig) return i;
      return -1;
    } catch (e) { return null; }
  }

  // result: số >= 0 (khớp, chỉ số muối) | -1 (lệch) | null (không có khóa hoặc tham số hỏng). Không lưu thân, không lưu chữ ký tính được.
  function noteSig(state, result, info, ts) {
    var old = state.meta && isObj(state.meta.sigCheck) ? state.meta.sigCheck : newSigCheck();
    var sc = { ok: old.ok, bad: old.bad, noKey: old.noKey, salt: old.salt, firstBad: old.firstBad };
    if (isNum(result) && result >= 0) { sc.ok++; sc.salt = result; }
    else if (result === -1) {
      sc.bad++;
      if (!sc.firstBad) {
        var c0 = isObj(info) && Array.isArray(info.calls) && info.calls[0] ? info.calls[0] : null;
        sc.firstBad = { ts: isNum(ts) ? ts : null, call: c0 ? c0[0] + '.' + c0[1] : null,
          bodyLen: isObj(info) && isNum(info.len) ? info.len : null, sigLen: isObj(info) && isNum(info.sigLen) ? info.sigLen : null };
      }
    } else sc.noKey++;
    return { state: withMeta(state, { sigCheck: sc }), changed: true };
  }

  // Danh sách script của trang: chỉ địa chỉ có "elvenar" hoặc "innogames", bỏ ?… và #…, tối đa SCRIPT_LEN ký tự, bỏ trùng, tối đa SCRIPT_MAX.
  function setScripts(state, list) {
    var out = [], seen = {};
    if (Array.isArray(list)) {
      for (var i = 0; i < list.length && out.length < SCRIPT_MAX; i++) {
        var u = list[i];
        if (typeof u !== 'string') continue;
        var q = u.search(/[?#]/);
        if (q >= 0) u = u.slice(0, q);
        if (!/elvenar|innogames/i.test(u)) continue;
        u = u.slice(0, SCRIPT_LEN);
        if (seen[u] === true) continue;
        seen[u] = true; out.push(u);
      }
    }
    var cur = state.meta && Array.isArray(state.meta.scripts) ? state.meta.scripts : [];
    if (cur.length === out.length) {
      var same = true;
      for (var k = 0; k < out.length; k++) if (cur[k] !== out[k]) { same = false; break; }
      if (same) return { state: state, changed: false };
    }
    return { state: withMeta(state, { scripts: out }), changed: true };
  }

  // ---------------------------------------------------------------- 0.1.2: yêu cầu gửi đi
  // Mô tả một chuỗi mà KHÔNG lộ nội dung: độ dài và loại ký tự.
  function shape(v) {
    var s = String(v);
    var kind = s === '' ? 'rong' : /^[0-9]+$/.test(s) ? 'so' : /^[0-9a-f]+$/.test(s) ? 'hex' : /^[0-9A-F]+$/.test(s) ? 'HEX'
      : /^[A-Za-z0-9]+$/.test(s) ? 'chu_so' : /^[A-Za-z0-9+\/=_.-]+$/.test(s) ? 'base64' : 'khac';
    return { len: s.length, kind: kind };
  }
  function tag(v) { var sh = shape(v); return '<' + sh.kind + ':' + sh.len + '>'; }
  // Thay mọi dãy chữ-số liền nhau dài từ 32 ký tự (dạng khóa phiên, mã băm) bằng mô tả. Tên lớp/hàm của game ngắn hơn 32.
  function maskLong(s) { return String(s).replace(/[A-Za-z0-9]{32,}/g, function (m) { return tag(m); }); }

  // URL: giữ gốc và đường dẫn (đoạn trông như khóa bị che), tham số chỉ giữ TÊN + độ dài + loại của giá trị.
  function describeUrl(url) {
    if (typeof url !== 'string' || url === '') return null;
    var h = url.indexOf('#'); if (h >= 0) url = url.slice(0, h);
    var q = url.indexOf('?');
    var base = q >= 0 ? url.slice(0, q) : url;
    var segs = base.split('/');
    for (var i = 0; i < segs.length; i++) if (/[A-Za-z0-9]{16,}/.test(segs[i]) && segs[i].indexOf('.') < 0) segs[i] = tag(segs[i]);
    var params = [];
    if (q >= 0) {
      var parts = url.slice(q + 1).split('&');
      for (var j = 0; j < parts.length && j < 20; j++) {
        if (parts[j] === '') continue;
        var e = parts[j].indexOf('=');
        var name = e >= 0 ? parts[j].slice(0, e) : parts[j];
        var sh = shape(e >= 0 ? parts[j].slice(e + 1) : '');
        params.push([maskLong(name).slice(0, 40), sh.len, sh.kind]);
      }
    }
    return { path: segs.join('/').slice(0, 200), params: params };
  }

  // Header: [tên, giá trị hoặc null, độ dài, loại]. Giá trị chỉ hiện khi ngắn và không có dãy chữ-số dài từ 16 ký tự.
  function maskHeader(name, value) {
    var v = String(value), sh = shape(v);
    var show = v.length <= 80 && !/[A-Za-z0-9]{16,}/.test(v);
    return [String(name).slice(0, 60), show ? v : null, sh.len, sh.kind];
  }
  function maskHeaders(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length && i < HDR_MAX; i++) if (Array.isArray(list[i])) out.push(maskHeader(list[i][0], list[i][1]));
    return out;
  }

  function typeName(x) {
    if (x === null || x === undefined) return 'khong_co';
    if (typeof x === 'string') return 'string';
    var n = Object.prototype.toString.call(x); // [object ArrayBuffer]
    return n.slice(8, -1);
  }
  function allMatches(re, s, max) {
    var out = [], m;
    re.lastIndex = 0;
    while ((m = re.exec(s)) !== null && out.length < max) out.push(m[1]);
    return out;
  }
  // Rút id các lời gọi trong một chuỗi JSON (yêu cầu hoặc phản hồi) mà không parse.
  function idsOf(text) {
    if (typeof text !== 'string' || text.length > SCAN_MAX) return [];
    var ids = allMatches(/"requestId":\s*(\d+)/g, text, 50), out = [];
    for (var i = 0; i < ids.length; i++) out.push(Number(ids[i]));
    return out;
  }

  // 0.1.3: game gửi thân dạng nhị phân (ArrayBuffer). Đọc nó như văn bản UTF-8; không đọc được thì trả null.
  var BIN_TYPES = { ArrayBuffer: 1, Uint8Array: 1, Int8Array: 1, Uint8ClampedArray: 1, DataView: 1 };
  function binText(body) {
    try {
      if (typeof TextDecoder !== 'function' || !isNum(body.byteLength) || body.byteLength > SCAN_MAX) return null;
      return new TextDecoder('utf-8').decode(body);
    } catch (e) { return null; }
  }
  // Chuỗi an toàn để xem dạng của một thân lạ: ký tự in được giữ nguyên, byte khác thành \xHH, dãy chữ-số dài bị che, tối đa UNK_TEXT ký tự.
  function esc(s) {
    return s.replace(/[^\x20-\x7e]/g, function (c) { var n = c.charCodeAt(0); return n < 256 ? '\\x' + (n < 16 ? '0' : '') + n.toString(16) : '\\u' + n.toString(16); });
  }
  function safeText(body) {
    var type = typeName(body), s = null;
    try {
      if (type === 'string') s = body.slice(0, UNK_TEXT);
      else if (BIN_TYPES[type]) {
        var bytes = null;
        try { bytes = type === 'ArrayBuffer' ? new Uint8Array(body) : new Uint8Array(body.buffer, body.byteOffset, body.byteLength); } catch (e) { bytes = null; }
        if (bytes) { s = ''; for (var i = 0; i < bytes.length && i < UNK_TEXT; i++) s += String.fromCharCode(bytes[i]); }
        else { s = binText(body); if (s !== null) s = s.slice(0, UNK_TEXT); }
      }
    } catch (e2) { s = null; }
    return s === null ? null : maskLong(esc(s));
  }
  // Khuôn của một thân không phải lời gọi dịch vụ: kiểu + 16 ký tự đầu, chữ thành a, số thành 9 (không lộ nội dung).
  function shapeKey(info, body) {
    if (!info.len) return info.type + ':rong';
    var s = info.type === 'string' ? body : (BIN_TYPES[info.type] ? safeText(body) : null);
    if (typeof s !== 'string') return info.type + ':?';
    return info.type + ':' + esc(s.slice(0, 16)).slice(0, 24).replace(/[A-Za-z]/g, 'a').replace(/[0-9]/g, '9');
  }

  // Phân tích thân yêu cầu. Trả {type, len, bin, service, aw, sig, sigLen, json, calls:[[lớp, hàm, requestId]]}.
  // sig = phần đứng trước JSON (chữ ký của game nếu có): giữ nguyên khi <= SIG_MAX ký tự, dài hơn thì chỉ mô tả.
  function requestInfo(body) {
    var type = typeName(body);
    var info = { type: type, len: 0, bin: false, service: false, aw: false, sig: null, sigLen: 0, json: null, calls: [], raw: null };
    if (type !== 'string') {
      if (body && isNum(body.byteLength)) info.len = body.byteLength; else if (body && isNum(body.size)) info.len = body.size;
      if (!BIN_TYPES[type]) return info;
      var t = binText(body);
      if (t === null) return info;
      info.bin = true;
      body = t;
    } else info.len = body.length;
    if (body.length > SCAN_MAX) return info;
    if (body.indexOf('"requestClass"') < 0 && body.indexOf('requestClass') >= 0) {
      // thân mã hóa kiểu biểu mẫu (json=%5B%7B...): giải mã để đọc, ghi chú lại
      try { body = decodeURIComponent(body.replace(/\+/g, ' ')); info.encoded = true; } catch (e) { return info; }
    }
    if (body.indexOf('"requestClass"') < 0) return info;
    var cls = allMatches(/"requestClass":\s*"([A-Za-z0-9_]+)"/g, body, 50);
    var mth = allMatches(/"requestMethod":\s*"([A-Za-z0-9_]+)"/g, body, 50);
    var ids = idsOf(body);
    for (var i = 0; i < cls.length; i++) info.calls.push([cls[i], i < mth.length ? mth[i] : null, i < ids.length ? ids[i] : null]);
    info.service = info.calls.length > 0;
    var p = body.search(/[\[{]/);
    if (p < 0) p = 0;
    var pre = body.slice(0, p);
    info.sigLen = pre.length;
    info.sig = pre.length <= SIG_MAX ? pre : tag(pre);
    // 0.1.4: phần sau chữ ký, nguyên văn (để tự tính chữ ký). Chỉ sống trong info, KHÔNG BAO GIỜ chép vào state. Thân kiểu biểu mẫu: không có.
    info.raw = info.encoded ? null : body.slice(p);
    for (var j = 0; j < cls.length; j++) if (cls[j] === 'AncientWonderService') info.aw = true;
    if (info.aw) info.json = maskLong(body.slice(p, p + BODY_MAX));
    return info;
  }

  function tail(arr, max) { return arr.length > max ? arr.slice(arr.length - max) : arr; }

  // Đếm kiểu thân của một lần gửi; nếu là lời gọi dịch vụ thì thêm một dòng nhịp.
  // 0.1.3: thân KHÔNG phải lời gọi dịch vụ thì đếm theo khuôn (meta.reqShapes: {khuôn: [số lần, độ dài nhỏ nhất, lớn nhất]}, tối đa SHAPE_MAX khuôn).
  function noteSend(state, info, ts, body) {
    if (!isObj(info)) return { state: state, changed: false };
    var types = {}, k, src = state.meta.reqTypes || {};
    for (k in src) types[k] = src[k];
    types[info.type] = (isNum(types[info.type]) ? types[info.type] : 0) + 1;
    var patch = { reqTypes: types };
    if (!info.service) {
      var key = 'loi';
      try { key = shapeKey(info, body); } catch (e) { key = info.type + ':loi'; }
      var shapes = {}, n = 0, old = state.meta.reqShapes || {};
      for (k in old) { shapes[k] = old[k]; n++; }
      var cur = shapes[key];
      if (Array.isArray(cur)) shapes[key] = [cur[0] + 1, Math.min(cur[1], info.len), Math.max(cur[2], info.len)];
      else if (n < SHAPE_MAX) shapes[key] = [1, info.len, info.len];
      else { var o = shapes['khac']; shapes['khac'] = Array.isArray(o) ? [o[0] + 1, Math.min(o[1], info.len), Math.max(o[2], info.len)] : [1, info.len, info.len]; }
      patch.reqShapes = shapes;
    }
    var s = withMeta(state, patch);
    if (!info.service) return { state: s, changed: false };
    var c0 = info.calls[0];
    var line = [ts, info.sigLen, info.len, c0[0] + '.' + c0[1], c0[2], info.calls.length];
    return { state: mk(s, { reqSeq: tail((s.reqSeq || []).concat([line]), SEQ_MAX) }), changed: true };
  }

  // Ghi một yêu cầu AncientWonderService đã có phản hồi. extra: {tsLoad, status, url, headers:[[tên, giá trị]], respText hoặc respIds}.
  function ingestRequest(state, info, ts, extra) {
    if (!isObj(info) || !info.aw) return { state: state, added: 0 };
    var x = isObj(extra) ? extra : {};
    var rec = {
      ts: ts, tsLoad: isNum(x.tsLoad) ? x.tsLoad : null, status: isNum(x.status) ? x.status : null,
      url: describeUrl(x.url), headers: maskHeaders(x.headers),
      // KL-C21 V1: KHÔNG lưu chữ ký thật vào log (chỉ độ dài và kết quả so); chữ ký + thân đủ để người có file log dò ngược khóa phiên.
      sig: null, sigLen: info.sigLen, sigOk: x.sigOk === true ? true : (x.sigOk === false ? false : null),
      body: info.json, bodyLen: info.len, encoded: info.encoded === true, bin: info.bin === true,
      type: info.type, calls: info.calls,
      respIds: Array.isArray(x.respIds) ? x.respIds.slice(0, 50) : idsOf(x.respText)
    };
    return { state: mk(state, { reqs: tail((state.reqs || []).concat([rec]), REQ_MAX) }), added: 1 };
  }

  // 0.1.3: yêu cầu có thân KHÔNG đọc được nhưng phản hồi lại là của AncientWonderService: giữ tối đa UNK_MAX mẫu ĐẦU TIÊN để biết dạng.
  // sample: {type, len, text (đã qua safeText), url, headers:[[tên, giá trị]], status, tsLoad, respCalls:["Lớp.hàm", ...]}
  function ingestUnknown(state, sample, ts) {
    var list = state.reqUnk || [];
    if (!isObj(sample) || list.length >= UNK_MAX) return { state: state, added: 0 };
    var rec = {
      ts: ts, tsLoad: isNum(sample.tsLoad) ? sample.tsLoad : null, status: isNum(sample.status) ? sample.status : null,
      type: String(sample.type), len: isNum(sample.len) ? sample.len : 0, text: typeof sample.text === 'string' ? sample.text : null,
      url: describeUrl(sample.url), headers: maskHeaders(sample.headers),
      respCalls: Array.isArray(sample.respCalls) ? sample.respCalls.slice(0, 10) : []
    };
    return { state: mk(state, { reqUnk: list.concat([rec]) }), added: 1 };
  }
  // Tên "Lớp.hàm" của các lời gọi trong một phản hồi dạng chuỗi (không parse).
  function respCallsOf(text) {
    if (typeof text !== 'string' || text.length > 4000000) return [];
    var cls = allMatches(/"requestClass":\s*"([A-Za-z0-9_]+)"/g, text, 10), mth = allMatches(/"requestMethod":\s*"([A-Za-z0-9_]+)"/g, text, 10), out = [];
    for (var i = 0; i < cls.length; i++) out.push(cls[i] + '.' + (i < mth.length ? mth[i] : '?'));
    return out;
  }

  function mk(state, patch) { // sao nông mọi khóa cấp cao, áp patch
    var o = {}, k;
    for (k in state) o[k] = state[k];
    for (k in patch) o[k] = patch[k];
    return o;
  }
  function withMeta(state, patch) {
    var meta = {}, k;
    for (k in state.meta) meta[k] = state.meta[k];
    for (k in patch) meta[k] = patch[k];
    return mk(state, { meta: meta });
  }

  function setPlayerId(state, playerId) {
    if (!isNum(playerId) || state.meta.playerId === playerId) return { state: state, changed: false };
    return { state: withMeta(state, { playerId: playerId }), changed: true };
  }

  function bumpScan(state, ts, which) { // which: 1 = danh sách, 2 = chi tiết
    var min = Math.floor(ts / 60000);
    var scans = state.scans.slice();
    var last = scans.length ? scans[scans.length - 1] : null;
    if (last && last[0] === min) { var c = last.slice(); c[which] += 1; scans[scans.length - 1] = c; }
    else { var e = [min, 0, 0]; e[which] = 1; scans.push(e); }
    return mk(state, { scans: scans });
  }

  function withKey(state, field, key, arr) {
    var copy = {}, k, src = state[field];
    for (k in src) copy[k] = src[k];
    copy[key] = arr;
    var patch = {}; patch[field] = copy;
    return mk(state, patch);
  }

  function setOwner(s, awKey, name, rawAwId, ownersRef) {
    if (typeof name !== 'string' || typeof rawAwId !== 'string') return;
    var o = ownersRef.map[awKey];
    if (o && o.ownerName === name && o.rawAwId === rawAwId) return;
    if (!ownersRef.copied) { var c = {}, k; for (k in ownersRef.map) c[k] = ownersRef.map[k]; ownersRef.map = c; ownersRef.copied = true; }
    ownersRef.map[awKey] = { ownerName: name, rawAwId: rawAwId };
  }
  function lastTsOf(arr, isList) {
    if (!arr.length) return null;
    var l = arr[arr.length - 1];
    return isList ? l[0] : l.ts;
  }

  // items = mảng của parseContributions (hoặc null nếu gói hỏng). Luôn đếm một gói danh sách.
  // Mọi AW trong gói đều cập nhật lastSeenList; dòng mới có thêm phần tử thứ 6 prevSeenTs (null nếu chưa từng thấy).
  function ingestContribs(state, items, ts) {
    var s = bumpScan(state, ts, 1), added = 0;
    if (!Array.isArray(items)) return { state: s, added: 0 };
    var seen = mk(s.lastSeenList || {}, {}), ow = { map: s.meta.owners || {}, copied: false };
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!isObj(it) || typeof it.awKey !== 'string') continue;
      setOwner(s, it.awKey, it.ownerName, it.rawAwId, ow);
      var chest = isObj(it.reward) && isNum(it.reward.value) ? it.reward.value : 0;
      var arr = s.lists[it.awKey] || [];
      var last = arr.length ? arr[arr.length - 1] : null;
      var prevSeen = isNum(seen[it.awKey]) ? seen[it.awKey] : lastTsOf(arr, true);
      seen[it.awKey] = ts;
      if (last && last[1] === it.m && last[2] === it.T && last[3] === it.Q && last[4] === chest) continue;
      s = withKey(s, 'lists', it.awKey, arr.concat([[ts, it.m, it.T, it.Q, chest, prevSeen]]));
      added++;
    }
    s = mk(s, { lastSeenList: seen });
    if (ow.copied) s = withMeta(s, { owners: ow.map });
    return { state: s, added: added };
  }

  function sameRows(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      var x = a[i], y = b[i];
      if (x[0] !== y[0] || x[1] !== y[1] || x[2] !== y[2] || x[3] !== y[3]) return false;
    }
    return true;
  }
  function ownerKp(o) { return isObj(o) && isNum(o.kp) ? o.kp : null; }

  // snap = snapshot của parseDetail (hoặc null nếu gói hỏng). Luôn đếm một gói chi tiết.
  // Cập nhật lastSeenBoard ở MỌI gói hợp lệ; bản mới có thêm prevSeenTs.
  function ingestDetail(state, snap, ts) {
    var s = bumpScan(state, ts, 2);
    if (!isObj(snap) || typeof snap.awKey !== 'string' || !Array.isArray(snap.rows)) return { state: s, added: 0 };
    var rows = [];
    for (var i = 0; i < snap.rows.length; i++) {
      var r = snap.rows[i];
      rows.push([r.playerId, r.name, r.kp, r.rank]);
    }
    var arr = s.boards[snap.awKey] || [];
    var last = arr.length ? arr[arr.length - 1] : null;
    var ls = s.lastSeenBoard || {};
    var prevSeen = isNum(ls[snap.awKey]) ? ls[snap.awKey] : lastTsOf(arr, false);
    var seen = mk(ls, {}); seen[snap.awKey] = ts;
    s = mk(s, { lastSeenBoard: seen });
    var ow = { map: s.meta.owners || {}, copied: false };
    setOwner(s, snap.awKey, snap.ownerName, snap.rawAwId, ow);
    if (ow.copied) s = withMeta(s, { owners: ow.map });
    var board = { ts: ts, prevSeenTs: prevSeen, Q: snap.Q, T: snap.T, V: Array.isArray(snap.V) ? snap.V.slice() : [0],
                  rows: rows, owner: isObj(snap.owner) ? { kp: snap.owner.kp } : null };
    if (last && last.Q === board.Q && last.T === board.T && ownerKp(last.owner) === ownerKp(board.owner) && sameRows(last.rows, rows)) {
      return { state: s, added: 0 };
    }
    return { state: withKey(s, 'boards', snap.awKey, arr.concat([board])), added: 1 };
  }

  function byteLen(str) {
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(str).length;
    return str.length;
  }

  function countRecords(state) {
    var l = 0, b = 0, k;
    for (k in state.lists) l += state.lists[k].length;
    for (k in state.boards) b += state.boards[k].length;
    return { lists: l, boards: b, scans: state.scans.length, total: l + b + state.scans.length,
      reqs: Array.isArray(state.reqs) ? state.reqs.length : 0, reqSeq: Array.isArray(state.reqSeq) ? state.reqSeq.length : 0,
      reqUnk: Array.isArray(state.reqUnk) ? state.reqUnk.length : 0 };
  }

  // Cắt theo trần dung lượng: bỏ bản ghi CŨ NHẤT (theo ts, gộp lists/boards/scans), luôn giữ bản mới nhất của mỗi awKey
  // (làm mốc so sánh). Trả {state, json, size, dropped}. json = chuỗi đã stringify để nơi gọi ghi thẳng, khỏi stringify lại.
  function applyCap(state, maxBytes) {
    var max = isNum(maxBytes) ? maxBytes : MAX_BYTES;
    var json = JSON.stringify(state), size = byteLen(json), dropped = 0, cur = state;
    var frac = 0, guard = 0;
    while (size > max && guard++ < 60) {
      var cands = [], k, j;
      for (k in cur.lists) for (j = 0; j < cur.lists[k].length - 1; j++) cands.push({ t: cur.lists[k][j][0], f: 'lists', k: k, j: j });
      for (k in cur.boards) for (j = 0; j < cur.boards[k].length - 1; j++) cands.push({ t: cur.boards[k][j].ts, f: 'boards', k: k, j: j });
      for (j = 0; j < cur.scans.length; j++) cands.push({ t: cur.scans[j][0] * 60000, f: 'scans', k: null, j: j });
      if (!cands.length) break;
      cands.sort(function (a, b) { return a.t - b.t; });
      frac = frac ? Math.min(1, frac * 2) : Math.min(1, (size - max) / size * 1.2 + 0.01);
      var n = Math.min(cands.length, Math.max(1, Math.ceil(cands.length * frac)));
      var cutoff = n < cands.length ? cands[n].t : cands[n - 1].t + 1;
      var drop = { lists: {}, boards: {}, scans: {} };
      for (j = 0; j < n; j++) {
        var c = cands[j];
        if (c.f === 'scans') drop.scans[c.j] = 1;
        else { drop[c.f][c.k] = drop[c.f][c.k] || {}; drop[c.f][c.k][c.j] = 1; }
      }
      var nl = {}, nb = {};
      for (k in cur.lists) nl[k] = drop.lists[k] ? filterIdx(cur.lists[k], drop.lists[k]) : cur.lists[k];
      for (k in cur.boards) nb[k] = drop.boards[k] ? filterIdx(cur.boards[k], drop.boards[k]) : cur.boards[k];
      var ns = filterIdx(cur.scans, drop.scans);
      var prevDb = cur.meta.droppedBefore;
      cur = withMeta(mk(cur, { lists: nl, boards: nb, scans: ns }), { droppedBefore: isNum(prevDb) && prevDb > cutoff ? prevDb : cutoff });
      dropped += n;
      json = JSON.stringify(cur); size = byteLen(json);
    }
    return { state: cur, json: json, size: size, dropped: dropped };
  }
  function filterIdx(arr, set) {
    var out = [];
    for (var i = 0; i < arr.length; i++) if (!set[i]) out.push(arr[i]);
    return out;
  }

  return {
    VERSION: VERSION, MAX_BYTES: MAX_BYTES,
    newState: newState, revive: revive, setPlayerId: setPlayerId,
    ingestContribs: ingestContribs, ingestDetail: ingestDetail,
    applyCap: applyCap, countRecords: countRecords, byteLen: byteLen,
    REQ_MAX: REQ_MAX, SEQ_MAX: SEQ_MAX,
    shape: shape, maskLong: maskLong, describeUrl: describeUrl, maskHeader: maskHeader, maskHeaders: maskHeaders,
    idsOf: idsOf, requestInfo: requestInfo, noteSend: noteSend, ingestRequest: ingestRequest,
    UNK_MAX: UNK_MAX, safeText: safeText, shapeKey: shapeKey, ingestUnknown: ingestUnknown, respCallsOf: respCallsOf,
    SALTS: SALTS, md5hex: md5hex, keyFromUrl: keyFromUrl, checkSig: checkSig, noteSig: noteSig, setScripts: setScripts
  };
}));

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

/* ===== scout_core.js ===== */
/* scout_core.js — lõi thuần của AW Scout (gói C26, nâng ở gói C28a lên 0.1.2, gói C37 lên 0.1.3: nhịp riêng items[].e, quét người want.pl, bảng gọn, phiếu người chơi; gói C53a lên 0.1.4: chế độ «want cũ» + máy cảnh báo Monitor im lặng): bộ hẹn giờ "bây giờ gửi gì". UMD, tên toàn cục AWScoutCore.
 * 0.1.4 CHẾ ĐỘ WANT CŨ: want cũ hơn staleMin (30 phút) KHÔNG còn làm Scout nghỉ. Scout quét tiếp theo want cuối tới tối đa maxHours (12 giờ) kể từ want.ts, trạng thái báo là `stale`;
 *   trong chế độ này bậc sát (p2) hỏi theo nhịp «gần vùng» max(hotSec, watchSec) thay vì hotSec (giảm tải); các bậc khác giữ nguyên. Quá maxHours => `idle` như cũ (getState().wantMode = `expired`). Want mới tới => `ok` ngay.
 *   MỌI HẰNG (30 phút, 12 giờ, 10 phút, 3 giờ) nằm ở MỘT chỗ: STALE_DEF / STALE_RANGE; chỉnh qua opts.stale (create / createWatch), scout_main đọc khóa GM aw_scout_stale_v1.
 * Thuần: không đụng DOM, không mạng, không hẹn giờ thật. Đồng hồ (opts.now) và số ngẫu nhiên (opts.random) do bên ngoài tiêm vào.
 * Cách dùng: core.setWant(node) khi danh sách `want` đổi; vòng lặp gọi core.next() => { type:'send', target } | { type:'wait', until, state } | { type:'reload' };
 *            gửi xong gọi core.done(key, { ok:true } | { ok:false, kind }). next() trả 'send' là ĐÃ ghi nhận lần gửi (mốc thời gian, xô thẻ, trần giờ, đang bay).
 *
 * BA BẬC (items[].p): 2 = sát (mỗi hotSec), 1 = gần vùng (mỗi watchSec), 0 = xoay vòng (một yêu cầu mỗi baseSec). Giá trị khác coi là 0.
 *   Mỗi mục có đồng hồ (hạn) riêng; trong bậc, mục tới hạn lâu nhất đi trước. Bậc 2 đi trước; quá maxP2 mục (theo thứ tự trong want) thì phần dư hạ xuống bậc 1.
 *   Chia việc: cfg.shards = N > 1 => trinh sát số k (opts.index, 0..7) chỉ nhận mục có vị trí chia N dư k; N = 1 => chỉ trinh sát số 0 nhận.
 * MẶC ĐỊNH (cfg tùy chọn, mọi trường kẹp vào khoảng): hotSec 4 (2–600), watchSec 60 (10–3600), baseSec 15 (3–3600), minGapSec 1,5 (1–10, nhận số lẻ),
 *   perHour 2400 (300–3600), maxP2 2 (1–6), shards 1 (1–8), jitterMs 250 (0–5000).
 * NHỊP THEO NGÂN SÁCH (không dồn rồi nghẽn): xô thẻ nạp perHour/3600 thẻ mỗi giây, sức chứa 30 (bắt đầu 3 thẻ), mỗi yêu cầu một thẻ, cộng khoảng cách tối thiểu minGapSec.
 *   Bậc 2 được giữ chỗ: bậc dưới chỉ gửi khi xô còn thẻ dư và việc gửi không làm mục bậc 2 nào trễ quá hạn chót (hotSec + jitter + 0,75 × minGapSec).
 *   Quá tải bậc 2 (bậc 2 phải chờ thẻ / trễ nhiều): KHÔNG nới giới hạn; bậc 2 giãn đều (lag.p2 báo độ trễ), sau 4 yêu cầu bậc 2 liên tiếp nhường 1 yêu cầu cho bậc dưới,
 *   xoay vòng tối thiểu 1 trong 6 yêu cầu, tối đa 2 yêu cầu bậc 1 liên tiếp rồi 1 xoay vòng (nếu có).
 * XÊ DỊCH NGẪU NHIÊN (cộng, KHÔNG phải ±%): MỌI mốc hẹn giờ (hạn từng mục ở cả ba bậc, nhịp xoay vòng, khoảng cách giữa hai yêu cầu liên tiếp) = giá trị danh nghĩa
 *   + số ngẫu nhiên đều trong [-jitterMs, +jitterMs], RÚT LẠI ở MỖI lần hẹn (không có độ lệch cố định cho cả phiên) qua opts.random. Khoảng cách thực giữa hai yêu cầu liên tiếp
 *   nằm trong [minGapSec - jitter, minGapSec + jitter] nhưng không bao giờ dưới sàn cứng 1 giây (kẹp lại sau khi cộng); xô thẻ vẫn giới hạn tổng số yêu cầu.
 * SÀN VÀ TRẦN CỨNG (không cấu hình vượt được): hai yêu cầu cách nhau >= 1 giây; <= 3600 yêu cầu trong 60 phút trượt; mỗi lúc một yêu cầu đang bay. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AWScoutCore = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HARD_MIN_GAP_MS = 1000;          // sàn cứng: hai yêu cầu bất kỳ cách nhau ít nhất ngần này (tính từ lúc gửi tới lúc gửi); cfg.minGapSec không xuống dưới đây
  var HARD_HOUR_CAP = 3600, HOUR_MS = 3600000; // trần cứng: tối đa 3600 yêu cầu trong 60 phút trượt; cfg.perHour không vượt quá đây
  var BUCKET_CAP = 30;                 // sức chứa xô thẻ
  var RESERVE_TOK = 1;                 // bậc dưới chỉ gửi khi sau khi gửi xô còn >= ngần này thẻ (giữ chỗ cho bậc 2)
  var SLIDE_RESERVE = 6;               // bậc dưới không dùng 6 chỗ cuối của trần giờ (giữ chỗ cho bậc 2, tránh nghẽn khi chạm trần)
  var INIT_TOK = 3;                    // xô bắt đầu gần mức ổn định (không phải đầy) để không vay trước của cửa sổ giờ rồi nghẽn khi trả
  var STREAK2_MAX = 4;                 // sau ngần này yêu cầu bậc 2 liên tiếp mà bậc dưới đang chờ thì nhường 1 yêu cầu (khi bậc 2 quá tải)
  var P1_STREAK_MAX = 2;               // tối đa ngần này yêu cầu bậc 1 liên tiếp rồi 1 yêu cầu xoay vòng (nếu có)
  var NEAR_STREAK_MAX = 2;             // 0.1.3: tối đa ngần này yêu cầu «gần vùng» liên tiếp rồi 1 yêu cầu cho mục có nhịp riêng / quét người đang tới hạn
  var P0_EVERY = 6;                    // xoay vòng tối thiểu 1 trong ngần này yêu cầu (khi quá tải)
  var SLACK_GAP = 0.75;                 // bậc 2 được phép trễ tối đa ngần này × sàn vì nhường chỗ cho bậc dưới (ngoài xê dịch)
  var STARVE_MS = 45000;               // bậc dưới không được gửi quá ngần này khi bậc 2 chiếm hết khoảng trống => coi là quá tải
  var SATURATED = 0.9;                 // bậc 2 "chiếm hết" khi nhu cầu danh nghĩa (số mục / hotSec) >= 90% sức gửi (min của nhịp xô thẻ và 1 / minGapSec)
  var LAG_WIN_MS = 5 * 60000;          // cửa sổ đo độ trễ (nút scout.lag)
  var MAX_ITEMS = 1000, SCAN_MAX = 3000, S_MAX = 400000;   // 0.1.3: trần kỹ thuật (trước là 150 / 1000 / 100000); số yêu cầu mỗi giờ vẫn do xô thẻ và trần giờ quyết định
  var PL_MAX = 1000;                   // 0.1.3: trần số người cần quét (want.pl)
  var E_RANGE = [10, 3600], PL_E_RANGE = [300, 86400], PL_E_DEF = 3600;   // 0.1.3: nhịp riêng của mục (items[].e) và nhịp quét người (pl[].e), giây
  var PL_NOW_MS = 120000;              // người mới có `a` cách giờ của want dưới ngần này => quét ngay
  var PL_SPREAD_MS = 600000;           // người mới khác: rải ngẫu nhiên lần quét đầu trong ngần này (không quá nhịp của chính nó)
  // 0.1.4 — MỘT CHỖ cho mọi hằng của chế độ «want cũ» và cảnh báo (đơn vị ghi ngay trong tên; chỉnh qua opts.stale, kẹp trong STALE_RANGE):
  //   staleMin    want cũ hơn ngần này (phút) => trạng thái `stale` (vẫn quét theo want cuối, p2 giảm nhịp)          (trước 0.1.4: => idle)
  //   maxHours    want cũ hơn ngần này (giờ) kể từ want.ts => `idle` (dừng quét) và cảnh báo «Scout đã dừng quét»
  //   alertMin    want cũ hơn ngần này (phút) => MỘT tin Telegram có chuông «Monitor ngừng gửi việc»
  //   repeatHours nhắc lại im lặng mỗi ngần này (giờ) khi Monitor vẫn im
  var STALE_DEF = { staleMin: 30, maxHours: 12, alertMin: 10, repeatHours: 3 };
  var STALE_RANGE = { staleMin: [5, 240], maxHours: [1, 72], alertMin: [2, 240], repeatHours: [1, 24] };
  var STALE_MS = STALE_DEF.staleMin * 60000;   // giữ tên cũ cho limits.STALE_MS (mặc định)
  var W_BACKOFF_BASE_MS = 60000, W_BACKOFF_MAX_MS = 30 * 60000, W_GIVE_UP = 8, W_WINDOW_MS = 90000;   // cảnh báo gửi lỗi: thử lại sau 1, 2, 4… phút (tối đa 30), bỏ sau 8 lần; W_WINDOW_MS = một lần gửi được coi là «đang bay» trong ngần này
  var ERR_LIMIT = 3, PAUSE_MS = 300000, PAUSE_LONG_MS = 3600000;
  var RELOAD_GAP_MS = 900000, RELOAD_MAX = 4, DAY_MS = 86400000;
  var INFLIGHT_MAX_MS = 60000;         // yêu cầu "đang bay" quá lâu mà bên ngoài không báo xong => coi là lỗi
  var IDLE_RECHECK_MS = 30000;
  var EPS = 1e-6, TOK_EDGE = 0.01;
  var B_RE = /^B_[A-Za-z0-9_]{1,40}$/;
  var DEF = { hotSec: 4, watchSec: 60, baseSec: 15, minGapSec: 1.5, perHour: 2400, maxP2: 2, shards: 1, jitterMs: 250 };
  var RANGE = { hotSec: [2, 600], watchSec: [10, 3600], baseSec: [3, 3600], minGapSec: [HARD_MIN_GAP_MS / 1000, 10], perHour: [300, HARD_HOUR_CAP], maxP2: [1, 6], shards: [1, 8], jitterMs: [0, 5000] };

  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function clampN(v, key, int) {
    var r = RANGE[key];
    if (!isNum(v)) return DEF[key];
    if (int) v = Math.floor(v);
    return Math.min(r[1], Math.max(r[0], v));
  }
  // cfg tùy chọn, mọi trường kẹp vào khoảng cho phép; trường lạ / không phải số => mặc định
  function normCfg(c) {
    c = isObj(c) ? c : {};
    return { hotSec: clampN(c.hotSec, 'hotSec', false), watchSec: clampN(c.watchSec, 'watchSec', false), baseSec: clampN(c.baseSec, 'baseSec', false),
      minGapSec: clampN(c.minGapSec, 'minGapSec', false), perHour: clampN(c.perHour, 'perHour', true), maxP2: clampN(c.maxP2, 'maxP2', true), shards: clampN(c.shards, 'shards', true), jitterMs: clampN(c.jitterMs, 'jitterMs', false) };
  }
  // 0.1.4: hằng của chế độ want cũ / cảnh báo; trường lạ hoặc không phải số => mặc định, ngoài khoảng => kẹp. staleMin luôn nhỏ hơn maxHours.
  function normStale(o) {
    o = isObj(o) ? o : {};
    var r = {}, k;
    for (k in STALE_DEF) {
      var v = o[k];
      r[k] = isNum(v) ? Math.min(STALE_RANGE[k][1], Math.max(STALE_RANGE[k][0], v)) : STALE_DEF[k];
    }
    if (r.staleMin >= r.maxHours * 60) r.staleMin = Math.max(1, r.maxHours * 60 - 1);
    return r;
  }

  // node = { ts, s } như `want` trên kênh nối; s là CHUỖI JSON của { v:1, items:[{o,b,p}], cfg:{...} }.
  // Trả { ok:true, ts, items:[{o,b,key,p}], cfg, dropped, truncated } hoặc { ok:false, reason }.  p: 2 | 1 | 0 (giá trị khác => 0)
  function parseWant(node) {
    if (!isObj(node)) return { ok: false, reason: 'absent' };
    if (!isNum(node.ts)) return { ok: false, reason: 'bad_ts' };
    if (typeof node.s !== 'string' || node.s.length > S_MAX) return { ok: false, reason: 'bad_s' };
    var d;
    try { d = JSON.parse(node.s); } catch (e) { return { ok: false, reason: 'bad_json' }; }
    if (!isObj(d) || d.v !== 1 || !Array.isArray(d.items)) return { ok: false, reason: 'bad_format' };
    var items = [], byKey = {}, dropped = 0, truncated = false, n = Math.min(d.items.length, SCAN_MAX);
    for (var i = 0; i < n; i++) {
      var it = d.items[i];
      if (!isObj(it) || typeof it.o !== 'number' || !isFinite(it.o) || Math.floor(it.o) !== it.o || it.o <= 0 || it.o > 9007199254740991 ||
          typeof it.b !== 'string' || !B_RE.test(it.b)) { dropped++; continue; }
      var key = it.o + '_' + it.b, p = it.p === 2 ? 2 : (it.p === 1 ? 1 : 0);
      var e = isNum(it.e) ? Math.min(E_RANGE[1], Math.max(E_RANGE[0], it.e)) : null;   // 0.1.3: nhịp riêng (giây); không có => theo bậc như 0.1.2
      if (byKey[key] !== undefined) {                                                   // trùng: gộp, bậc cao hơn thắng, nhịp riêng nhỏ hơn thắng
        var ex = items[byKey[key]];
        if (p > ex.p) ex.p = p;
        if (e !== null && (ex.e === undefined || e < ex.e)) ex.e = e;
        continue;
      }
      if (items.length >= MAX_ITEMS) { truncated = true; dropped++; continue; }
      byKey[key] = items.length;
      var rec = { o: it.o, b: it.b, key: key, p: p };
      if (e !== null) rec.e = e;
      items.push(rec);
    }
    if (d.items.length > SCAN_MAX) truncated = true;
    // 0.1.3: pl = người cần quét bằng yêu cầu MỘT tham số: [{ o, e (giây, 300–86400, mặc định 3600), a (mốc "quét ngay", tùy chọn) }]. Sai dạng thì bỏ mục đó; pl không phải mảng thì coi như rỗng.
    var players = [], byO = {}, pl = Array.isArray(d.pl) ? d.pl : [], pn = Math.min(pl.length, SCAN_MAX);
    for (var j = 0; j < pn; j++) {
      var q = pl[j];
      if (!isObj(q) || typeof q.o !== 'number' || !isFinite(q.o) || Math.floor(q.o) !== q.o || q.o <= 0 || q.o > 9007199254740991) { dropped++; continue; }
      if (byO[q.o] !== undefined) continue;
      if (players.length >= PL_MAX) { truncated = true; dropped++; continue; }
      byO[q.o] = players.length;
      var pr = { o: q.o, key: 'P_' + q.o, e: isNum(q.e) ? Math.min(PL_E_RANGE[1], Math.max(PL_E_RANGE[0], q.e)) : PL_E_DEF };
      if (isNum(q.a)) pr.a = q.a;
      players.push(pr);
    }
    if (pl.length > SCAN_MAX) truncated = true;
    return { ok: true, ts: node.ts, items: items, players: players, cfg: normCfg(d.cfg), dropped: dropped, truncated: truncated };
  }

  // ---------------------------------------------------------------- 0.1.3: bảng GỌN và phiếu người chơi (hàm thuần; fnv = hàm băm chuỗi, ví dụ AWRelay.fnv1a)
  function slimPhase(p) {
    var o = {}, i;
    if (typeof p.__class__ === 'string') o.__class__ = p.__class__;
    if (isNum(p.playerId)) o.playerId = p.playerId;
    if (typeof p.entityBaseName === 'string') o.entityBaseName = p.entityBaseName;
    if (p.isFavourite === true) o.isFavourite = true;
    if (isNum(p.requiredKnowledgePoints)) o.requiredKnowledgePoints = p.requiredKnowledgePoints;
    if (isNum(p.investedKnowledgePoints)) o.investedKnowledgePoints = p.investedKnowledgePoints;
    if (Array.isArray(p.contributions)) {
      o.contributions = [];
      for (i = 0; i < p.contributions.length; i++) {
        var r = p.contributions[i];
        if (!isObj(r)) continue;
        var row = {};
        if (isNum(r.rank)) row.rank = r.rank;
        if (isNum(r.knowledgePoints)) row.knowledgePoints = r.knowledgePoints;
        if (isObj(r.player)) { row.player = {}; if (isNum(r.player.player_id)) row.player.player_id = r.player.player_id; if (typeof r.player.name === 'string') row.player.name = r.player.name; }
        if (isObj(r.reward)) {
          row.reward = {};
          if (r.reward.icon !== undefined && r.reward.icon !== null) row.reward.icon = r.reward.icon;
          if (Array.isArray(r.reward.rewards)) {
            row.reward.rewards = [];
            for (var k = 0; k < r.reward.rewards.length; k++) {
              var w = r.reward.rewards[k];
              if (isObj(w)) row.reward.rewards.push({ subType: w.subType, amount: w.amount });
            }
          }
        }
        o.contributions.push(row);
      }
    }
    return o;
  }
  // Dựng bảng gọn MỘT AW từ pha + công trình + thông tin chủ: chỉ giữ thứ AWParse.parseDetail đọc (kết quả parse giống hệt bảng đủ).
  function slimOf(playerInfo, phase, entity) {
    var pi = {};
    if (isObj(playerInfo)) { if (isNum(playerInfo.player_id)) pi.player_id = playerInfo.player_id; if (typeof playerInfo.name === 'string') pi.name = playerInfo.name; }
    var ents = [];
    if (isObj(entity)) { var en = {}; if (typeof entity.id === 'string') en.id = entity.id; if (isNum(entity.level)) en.level = entity.level; ents.push(en); }
    return { playerInfo: pi, cityEntities: ents, ancientWonderPhases: isObj(phase) ? [slimPhase(phase)] : [] };
  }
  // Phản hồi HAI tham số (một AW): pha đầu + công trình đầu, đúng như parseDetail. Trả null nếu không phải đối tượng.
  function slimBoard(rd) {
    if (!isObj(rd)) return null;
    var ph = Array.isArray(rd.ancientWonderPhases) ? rd.ancientWonderPhases[0] : null;
    var ent = Array.isArray(rd.cityEntities) ? rd.cityEntities[0] : null;
    return slimOf(rd.playerInfo, isObj(ph) ? ph : null, isObj(ent) ? ent : null);
  }
  function ownerKpOf(phase) {
    var s = 0, c = Array.isArray(phase.contributions) ? phase.contributions : [];
    for (var i = 0; i < c.length; i++) if (isObj(c[i]) && isNum(c[i].rank) && c[i].rank < 0 && isNum(c[i].knowledgePoints)) s += c[i].knowledgePoints;
    return s;
  }
  // Phản hồi MỘT tham số (mọi AW của một người) -> phiếu { v, o, n, at, na, fp, fav, rd? }.
  //   na = số pha nhận KP (có requiredKnowledgePoints là số); fp = băm của danh sách "tên AW:cấp:KP chủ" đã sắp xếp (đổi = người đó có hoạt động);
  //   fav = null | { b, id, lvl, k:'R'|'X', Q, T, own, multi? } (pha có isFavourite === true; nhiều pha có cờ: lấy pha nhận KP có T lớn nhất, multi = 1);
  //   rd = bảng gọn của AW yêu thích, CHỈ khi fav.k === 'R'. rd không phải đối tượng => phiếu rỗng có bad = 1 (không phải lỗi mạng).
  function playerSheet(rd, o, at, fnv) {
    var sheet = { v: 1, o: o, n: '', at: at, na: 0, fp: '', fav: null };
    if (!isObj(rd)) { sheet.bad = 1; return sheet; }
    if (isObj(rd.playerInfo) && typeof rd.playerInfo.name === 'string') sheet.n = rd.playerInfo.name;
    var phases = Array.isArray(rd.ancientWonderPhases) ? rd.ancientWonderPhases : [];
    var ents = Array.isArray(rd.cityEntities) ? rd.cityEntities : [], byBase = {}, i;
    for (i = 0; i < ents.length; i++) if (isObj(ents[i]) && typeof ents[i].base_name === 'string' && byBase[ents[i].base_name] === undefined) byBase[ents[i].base_name] = ents[i];
    var parts = [], favs = [];
    for (i = 0; i < phases.length; i++) {
      var p = phases[i];
      if (!isObj(p) || typeof p.entityBaseName !== 'string') continue;
      var research = isNum(p.requiredKnowledgePoints), ent = byBase[p.entityBaseName] || null;
      if (research) {
        sheet.na++;
        parts.push(p.entityBaseName + ':' + (ent && isNum(ent.level) ? ent.level : '?') + ':' + ownerKpOf(p));
      }
      if (p.isFavourite === true) favs.push({ p: p, ent: ent, research: research, T: isNum(p.investedKnowledgePoints) ? p.investedKnowledgePoints : 0 });
    }
    parts.sort();
    sheet.fp = typeof fnv === 'function' ? String(fnv(parts.join('|'))) : String(parts.length);
    if (favs.length) {
      favs.sort(function (x, y) { return (x.research === y.research ? 0 : (x.research ? -1 : 1)) || (y.T - x.T); });
      var f = favs[0];
      sheet.fav = { b: f.p.entityBaseName, id: f.ent && typeof f.ent.id === 'string' ? f.ent.id : null, lvl: f.ent && isNum(f.ent.level) ? f.ent.level : null,
        k: f.research ? 'R' : 'X', Q: f.research ? f.p.requiredKnowledgePoints : null, T: f.research ? f.T : null, own: f.research ? ownerKpOf(f.p) : null };
      if (favs.length > 1) sheet.fav.multi = 1;
      if (f.research && f.ent) sheet.rd = slimOf(rd.playerInfo, f.p, f.ent);
    }
    return sheet;
  }

  // opts: { now, random, index (số thứ tự trinh sát 0..7, mặc định 0), reloads:[ts...] (các lần tải lại đã làm, đọc từ kho), persistReloads(arr) }
  function create(opts) {
    opts = opts || {};
    var now = typeof opts.now === 'function' ? opts.now : function () { return Date.now(); };
    var rnd = typeof opts.random === 'function' ? opts.random : Math.random;
    var persistFn = typeof opts.persistReloads === 'function' ? opts.persistReloads : function () { };
    var idx = isNum(opts.index) ? Math.min(7, Math.max(0, Math.floor(opts.index))) : 0;
    var reloads = [];
    if (Array.isArray(opts.reloads)) for (var ri = 0; ri < opts.reloads.length; ri++) if (isNum(opts.reloads[ri])) reloads.push(opts.reloads[ri]);
    reloads.sort(function (a, b) { return a - b; });

    var items = {}, order = [], wantTs = null, wantInfo = { ok: false, reason: 'absent' };
    var cfg = normCfg(null);
    var tierN = { p2: 0, p1: 0, p0: 0 }, eN = 0, plN = 0;   // eN: số mục bậc 1 có nhịp riêng; plN: số người cần quét (cả hai đã tính trong tierN.p1)
    var tok = INIT_TOK, tokAt = null;               // xô thẻ
    var baseDue = 0, streak2 = 0, p1Streak = 0, sinceP0 = 0, lastLowerAt = null, lastP0At = null, nearStreak = 0;
    var sent = [], lastSend = null, inflight = null, lagLog = [], curGap = HARD_MIN_GAP_MS;
    var phase = 'normal';              // normal | paused | retry | reload
    var pauseUntil = 0, pauseReason = null;
    var consec = 0, okN = 0, errN = 0, errKind = null, lastAskAt = null, lastOkAt = null;
    var seenTs = {};
    var ext = null;                    // 'need_login' | 'off' do bên ngoài đặt
    var stale = normStale(opts.stale), staleMs = stale.staleMin * 60000, maxStaleMs = stale.maxHours * 3600000;   // 0.1.4
    var staleOn = false;               // 0.1.4: want cũ hơn staleMs nhưng chưa quá maxStaleMs (syncMode cập nhật mỗi lần next / setWant / getState)

    // XÊ DỊCH: mọi mốc hẹn giờ = khoảng danh nghĩa + số ngẫu nhiên đều trong [-jitterMs, +jitterMs], RÚT LẠI ở mỗi lần hẹn (không có độ lệch cố định cho cả phiên)
    function off() { return (2 * rnd() - 1) * cfg.jitterMs; }
    function dueIn(sec) { return Math.max(HARD_MIN_GAP_MS, sec * 1000 + off()); }   // hạn kế tiếp của một mục / nhịp xoay vòng; một mục không bao giờ được hỏi lại trong < 1 giây
    function gapNom() { return Math.max(HARD_MIN_GAP_MS, cfg.minGapSec * 1000); }
    function drawGap() { return Math.max(HARD_MIN_GAP_MS, cfg.minGapSec * 1000 + off()); }   // khoảng cách tới yêu cầu kế tiếp: [minGap - jitter, minGap + jitter], KHÔNG dưới sàn cứng 1 giây
    function gapMs() { return curGap; }
    function effCap() { return Math.min(HARD_HOUR_CAP, cfg.perHour); }
    function pruneReloads(t) {
      var keep = reloads.filter(function (x) { return t - x < DAY_MS; });
      if (keep.length !== reloads.length) { reloads = keep; try { persistFn(reloads.slice()); } catch (e) { /* bỏ qua */ } }
    }
    // 0.1.4: chế độ của want: 'none' (chưa có want hợp lệ) | 'fresh' (tuổi <= staleMin) | 'stale' (tới maxHours, vẫn quét) | 'expired' (quá maxHours: nghỉ)
    function wantMode(t) {
      if (!wantInfo.ok || wantTs === null) return 'none';
      var age = t - wantTs;
      if (age > maxStaleMs) return 'expired';
      if (age > staleMs) return 'stale';
      return 'fresh';
    }
    function wantUsable(t) { var m = wantMode(t); return order.length > 0 && (m === 'fresh' || m === 'stale'); }
    function syncMode(t) { staleOn = wantMode(t) === 'stale'; }
    // nhịp bậc 2: bình thường hotSec; chế độ want cũ: nhịp «gần vùng» watchSec (không bao giờ nhanh hơn hotSec) để giảm tải khi không còn ai xem
    function hotS() { return staleOn ? Math.max(cfg.hotSec, cfg.watchSec) : cfg.hotSec; }
    function ivSec(it) { return it.p === 2 ? hotS() : (isNum(it.iv) ? it.iv : cfg.watchSec); }   // 0.1.3: bậc 2 luôn hotSec (0.1.4: hotS()); bậc 1 theo nhịp riêng nếu có

    // 0.1.6 (C74, audit T9): { reason, at, n } khi nút want mới KHÔNG hợp lệ hoặc bị xóa trong lúc đang giữ một want hợp lệ; null khi want đang giữ là bản mới nhất nhận được
    var wantBad = null;
    function setWant(node) {
      var t = now();
      var p = parseWant(node);
      // 0.1.6 (C74, audit T9): want mới hỏng / nút bị xóa mà đang có want hợp lệ -> GIỮ want cuối (không xóa mục, không về idle, không xóa nút tóm tắt bảng).
      // wantTs đứng yên, nên đúng đường «Monitor im lặng» sẵn có tự chạy: stale sau staleMin, cảnh báo Telegram sau alertMin, nghỉ sau maxHours. Chưa từng có want hợp lệ thì như cũ.
      if (!p.ok && wantInfo.ok && wantTs !== null) {
        wantBad = { reason: p.reason, at: t, n: (wantBad ? wantBad.n : 0) + 1 };
        return { ok: false, reason: p.reason, kept: true };
      }
      wantInfo = p.ok ? { ok: true, dropped: p.dropped, truncated: p.truncated } : { ok: false, reason: p.reason };
      if (!p.ok) { items = {}; order = []; wantTs = null; seenTs = {}; tierN = { p2: 0, p1: 0, p0: 0 }; eN = 0; plN = 0; return wantInfo; }
      wantBad = null;
      wantTs = p.ts;
      cfg = p.cfg;
      syncMode(t);                              // 0.1.4: want mới (hay đã cũ khi nạp lại từ kho) quyết định chế độ NGAY, trước khi tính hạn từng mục
      if (lastLowerAt === null) { lastLowerAt = t; lastP0At = t; }
      var nShard = cfg.shards, next = {}, nextOrder = [], n2 = 0, cnt = { p2: 0, p1: 0, p0: 0 }, nE = 0, nPl = 0;
      for (var i = 0; i < p.items.length; i++) {
        if (i % nShard !== idx) continue;       // chia việc: trinh sát số k chỉ nhận mục có vị trí chia N dư k
        var it = p.items[i], tier = it.p, iv = isNum(it.e) ? it.e : null;
        if (tier === 2) { if (n2 < cfg.maxP2) n2++; else tier = 1; } // phần dư của bậc 2 (theo thứ tự trong want) hạ xuống bậc 1
        else if (tier === 0 && iv !== null) tier = 1;                // 0.1.3: mục có nhịp riêng xếp cùng hàng với bậc 1
        var ex = items[it.key];
        if (!ex) {
          ex = { o: it.o, b: it.b, key: it.key, p: tier, iv: iv, lastAsk: null, due: t }; // mục mới: hỏi sớm
        } else {
          ex.iv = iv;
          if (ex.p !== tier) {
            ex.p = tier;
            if (tier === 2) ex.due = ex.lastAsk === null ? t : Math.min(ex.due, ex.lastAsk + dueIn(hotS()));
            else if (tier === 1) ex.due = ex.lastAsk === null ? t : ex.lastAsk + dueIn(ivSec(ex));
          }
        }
        if (ex.p !== 0 && ex.due > t + ivSec(ex) * 1000 + cfg.jitterMs) ex.due = t + dueIn(ivSec(ex)); // cfg hoặc nhịp riêng đổi nhanh hơn: không chờ hạn cũ
        cnt['p' + tier]++;
        if (tier === 1 && iv !== null) nE++;
        next[it.key] = ex; nextOrder.push(it.key);
      }
      // 0.1.3: người cần quét (yêu cầu MỘT tham số), khóa "P_<o>", xếp cùng hàng với bậc 1, nhịp riêng q.e giây
      for (var j = 0; j < p.players.length; j++) {
        if (j % nShard !== idx) continue;
        var q = p.players[j], px = items[q.key], qa = isNum(q.a) ? q.a : null;
        if (!px) {
          var soon = qa !== null && Math.abs(p.ts - qa) < PL_NOW_MS;       // a và want.ts cùng đồng hồ Monitor: không phụ thuộc lệch giờ hai máy
          px = { o: q.o, b: null, key: q.key, p: 1, iv: q.e, pl: true, a: qa, lastAsk: null, due: soon ? t : t + Math.floor(rnd() * Math.min(q.e * 1000, PL_SPREAD_MS)) };
        } else {
          px.iv = q.e;
          if (qa !== null && (px.a === null || qa > px.a)) { px.a = qa; px.due = t; }     // Monitor yêu cầu quét ngay
          else if (px.due > t + q.e * 1000 + cfg.jitterMs) px.due = t + dueIn(q.e);
        }
        cnt.p1++; nPl++;
        next[q.key] = px; nextOrder.push(q.key);
      }
      if (baseDue > t + cfg.baseSec * 1000 + cfg.jitterMs) baseDue = t + dueIn(cfg.baseSec);
      for (var k in seenTs) if (!next[k]) delete seenTs[k];
      items = next; order = nextOrder; tierN = cnt; eN = nE; plN = nPl;
      return wantInfo;
    }

    // ---------------------------------------------------------------- xô thẻ, sàn giữa hai yêu cầu, trần giờ
    function refill(t) {
      if (tokAt === null || t < tokAt) { tokAt = t; return; }
      tok = Math.min(BUCKET_CAP, tok + (t - tokAt) * cfg.perHour / HOUR_MS);
      tokAt = t;
    }
    function tokenAtTime(t, thr) {          // thời điểm sớm nhất xô có >= thr thẻ (đã refill(t))
      var need = thr - tok;
      if (need <= EPS) return t;
      return t + Math.ceil(need / (cfg.perHour / HOUR_MS) - EPS);
    }
    function hourAt(t, capN) {              // thời điểm sớm nhất còn chỗ trong cửa sổ 60 phút trượt (tối đa capN yêu cầu)
      while (sent.length && t - sent[0] >= HOUR_MS) sent.shift();
      if (sent.length >= capN) return sent[sent.length - capN] + HOUR_MS;
      return 0;
    }
    // thời điểm sớm nhất gửi được một yêu cầu cần xô có >= thr thẻ và trần giờ capN
    function slotAt(t, thr, capN) {
      var at = t;
      if (lastSend !== null) at = Math.max(at, lastSend + gapMs());
      at = Math.max(at, hourAt(t, capN));
      return Math.max(at, tokenAtTime(t, thr));
    }

    // ---------------------------------------------------------------- chọn mục
    // 0.1.3: trong bậc 1 có hai loại: mục «gần vùng» (không có nhịp riêng, hỏi mỗi watchSec) và mục có nhịp riêng / quét người (iv là số).
    // Khi quá tải, mục gần vùng ĐÃ tới hạn đi trước mục có nhịp riêng dù hạn của nó muộn hơn (không để hàng dài mục wishlist quá hạn chặn AW gần vùng);
    // nhưng sau NEAR_STREAK_MAX lần gần vùng liên tiếp mà có mục nhịp riêng đang tới hạn thì nhường một lần (mục wishlist và quét người không bị bỏ đói).
    // Chỉ có một loại (want kiểu 0.1.2) thì kết quả y như trước: mục có hạn sớm nhất.
    function bestDue(tier, t) {             // mục tới hạn lâu nhất (hạn sớm nhất) trong bậc; hòa thì theo thứ tự trong want
      var b = null, near = null, own = null;
      for (var i = 0; i < order.length; i++) {
        var it = items[order[i]];
        if (it.p !== tier) continue;
        if (b === null || it.due < b.due) b = it;
        if (tier === 1 && isNum(t) && it.due <= t) {
          if (isNum(it.iv)) { if (own === null || it.due < own.due) own = it; }
          else if (near === null || it.due < near.due) near = it;
        }
      }
      if (near !== null && own !== null) b = nearStreak >= NEAR_STREAK_MAX ? own : near;
      else if (near !== null) b = near;
      return b === null ? null : { it: b, due: b.due, tier: tier, kind: tier === 2 ? 'hot' : (b.pl === true ? 'pl' : 'watch') };
    }
    function pick0() {                      // bậc 0: mục mới (chưa hỏi lần nào) trước, rồi xoay vòng theo lần hỏi cũ nhất
      var fresh = null, rot = null;
      for (var i = 0; i < order.length; i++) {
        var it = items[order[i]];
        if (it.p !== 0) continue;
        if (it.lastAsk === null) { if (fresh === null) fresh = it; }
        else if (rot === null || it.lastAsk < rot.lastAsk) rot = it;
      }
      if (fresh !== null) return { it: fresh, due: fresh.due, tier: 0, kind: 'fresh' };
      if (rot !== null) return { it: rot, due: baseDue, tier: 0, kind: 'base' };
      return null;
    }
    // Nếu gửi một yêu cầu bậc dưới lúc tL thì MỌI mục bậc 2 vẫn được gửi trước hạn chót của nó không? (mô phỏng một vòng, có tính khoảng cách xấu nhất và xô thẻ)
    // hạn chót = lần hỏi trước + hotSec + jitter + SLACK_GAP × sàn (độ trễ do bậc dưới cho phép, nhỏ hơn một khoảng sàn); mục mới: hạn + 1,5 × khoảng cách.
    function p2Feasible(t, tL) {
      var list = [], i, gw = gapNom() + cfg.jitterMs, rate = cfg.perHour / HOUR_MS;
      for (i = 0; i < order.length; i++) if (items[order[i]].p === 2) list.push(items[order[i]]);
      list.sort(function (a, b) { return a.due - b.due; });
      var cur = t, lvl = tok, prev = lastSend, prevGap = curGap;
      var s0 = Math.max(tL, prev === null ? tL : prev + prevGap);
      lvl = Math.min(BUCKET_CAP, lvl + (s0 - cur) * rate) - 1; cur = s0; prev = s0;
      for (i = 0; i < list.length; i++) {
        var it = list[i], s = Math.max(it.due, cur, prev + gw);
        var lv = Math.min(BUCKET_CAP, lvl + (s - cur) * rate);
        if (lv < 1 - EPS) { s += (1 - lv) / rate; lv = 1; }
        var dl = it.lastAsk === null ? it.due + 1.5 * gw : it.lastAsk + hotS() * 1000 + cfg.jitterMs + SLACK_GAP * gapNom();
        if (s > dl + EPS) return false;
        lvl = lv - 1; cur = s; prev = s;
      }
      return true;
    }
    // lựa chọn giữa bậc 1 và bậc 0 khi cả hai có thể gửi vào lúc `ready`: tối đa 2 yêu cầu bậc 1 liên tiếp rồi 1 xoay vòng; xoay vòng tối thiểu 1 trong 6
    function lowerChoice(c1, c0, ready) {
      var p1r = c1 !== null && c1.due <= ready;
      if (p1r && c0 !== null && (p1Streak >= P1_STREAK_MAX || sinceP0 >= P0_EVERY - 1)) return c0;
      if (p1r) return c1;
      return c0;
    }
    // Quyết định yêu cầu kế tiếp: trả { c, at } (c = ứng viên, at = lúc gửi sớm nhất) hoặc null
    function decide(t, retry) {
      var c2 = bestDue(2, t), c1 = bestDue(1, t), c0 = pick0();
      var cap = effCap(), gap = gapNom();
      if (retry) {                          // thử lại sau nghỉ: MỘT yêu cầu, bỏ qua hạn, theo bậc
        var rc = c2 || c1 || c0;
        return rc === null ? null : { c: rc, at: slotAt(t, 1, cap) };
      }
      var hasP2 = tierN.p2 > 0;
      var sLow = slotAt(t, 1 + (hasP2 ? RESERVE_TOK : 0), cap - (hasP2 ? SLIDE_RESERVE : 0));   // bậc dưới: chừa thẻ và chỗ cho bậc 2
      var sFull = slotAt(t, 1, cap);                                                             // bậc 2 và yêu cầu nhường ép buộc: chỉ cần 1 thẻ
      var s2 = c2 === null ? Infinity : Math.max(c2.due, sFull);
      if (c2 !== null) {
        // Quá tải bậc 2: bậc 2 trễ hạn từ 2 × sàn + 1 giây, hoặc bậc dưới đã bị bỏ đói quá lâu => nhường ép buộc, suy giảm đều
        var ref = Math.max(t, s2);
        var tokenBound = c2.due <= t && tok < 1 + TOK_EDGE;   // bậc 2 đã tới hạn mà xô vừa đủ 1 thẻ = bậc 2 đang phải chờ thẻ (ngân sách cạn)
        var saturated = tierN.p2 / hotS() >= SATURATED * Math.min(cfg.perHour / 3600, 1000 / gap);   // nhu cầu bậc 2 (mục/giây) so với sức gửi (yêu cầu/giây)
        var overload = tokenBound || ref - c2.due >= 2 * gap + 1000;   // hoặc trễ hạn nhiều
        var lowerWaiting = (c1 !== null && c1.due <= ref) || c0 !== null;
        var forceLow = streak2 >= STREAK2_MAX && lowerWaiting && (overload || saturated || t - lastLowerAt >= STARVE_MS);
        var forceP0 = c0 !== null && sinceP0 >= P0_EVERY - 1 && (overload || saturated || t - lastP0At >= STARVE_MS);
        if (forceLow || forceP0) {
          var fc = forceP0 ? c0 : lowerChoice(c1, c0, ref);
          if (fc !== null) return { c: fc, at: sFull };
        }
      }
      // bậc dưới (bậc 1 và xoay vòng): chọn theo hạn và quy tắc chuỗi
      var lc = null, tL = Infinity;
      var p1ready = c1 !== null && c1.due <= Math.max(t, sLow);
      if (c0 !== null && p1ready && (p1Streak >= P1_STREAK_MAX || sinceP0 >= P0_EVERY - 1)) { lc = c0; tL = sLow; }
      else {
        var s1 = c1 === null ? Infinity : Math.max(c1.due, sLow), s0 = c0 === null ? Infinity : Math.max(c0.due, sLow);
        if (s1 !== Infinity && s1 <= s0) { lc = c1; tL = s1; } else if (s0 !== Infinity) { lc = c0; tL = s0; }
      }
      if (c2 === null) return lc === null ? null : { c: lc, at: tL };
      if (lc !== null && p2Feasible(t, tL)) return { c: lc, at: tL };  // gửi bậc dưới trước khi không làm mục bậc 2 nào lỡ hạn chót
      return { c: c2, at: s2 };
    }

    function reportState(t) {
      if (ext) return ext;
      if (!wantUsable(t)) return 'idle';
      if (phase !== 'normal') return 'paused';
      return staleOn ? 'stale' : 'ok';          // 0.1.4: want cũ nhưng còn trong hạn => 'stale' (vẫn quét)
    }
    function wait(t, until, why) { return { type: 'wait', until: Math.max(until, t), state: reportState(t), why: why }; }

    function next() {
      var t = now();
      syncMode(t);
      if (inflight && t - inflight.at > INFLIGHT_MAX_MS) done(inflight.key, { ok: false, kind: 'stuck' });
      if (ext) return wait(t, t + IDLE_RECHECK_MS, ext);
      if (phase === 'reload') { // đã quyết định tải lại trang (sau lần thử lại thất bại)
        reloads.push(t); try { persistFn(reloads.slice()); } catch (e) { /* bỏ qua */ }
        phase = 'paused'; pauseUntil = t + RELOAD_GAP_MS; pauseReason = 'reloading'; // nếu trang không thật sự tải lại thì nghỉ rồi thử lại
        return { type: 'reload', state: 'paused', until: pauseUntil };
      }
      if (inflight) return wait(t, t + 1000, 'inflight');
      if (!wantUsable(t)) return wait(t, t + IDLE_RECHECK_MS, wantMode(t) === 'expired' ? 'expired' : 'idle');
      if (phase === 'paused') {
        if (t < pauseUntil) return wait(t, pauseUntil, 'paused');
        phase = 'retry'; pauseReason = null; // hết nghỉ: thử lại MỘT yêu cầu
      }
      refill(t);
      var d = decide(t, phase === 'retry');
      if (d === null) return wait(t, t + IDLE_RECHECK_MS, 'none');
      if (d.at > t) return wait(t, d.at, phase === 'retry' ? 'retry_floor' : 'due');
      // gửi
      var c = d.c, it = c.it;
      if (c.tier !== 0) { lagLog.push({ t: t, tier: c.tier, late: Math.max(0, t - c.due) }); }
      it.lastAsk = t; lastAskAt = t;
      if (c.tier !== 0) it.due = t + dueIn(ivSec(it));
      else baseDue = t + dueIn(cfg.baseSec);
      curGap = drawGap();
      if (c.tier === 2) { streak2++; sinceP0++; }
      else if (c.tier === 1) { streak2 = 0; sinceP0++; lastLowerAt = t; if (tierN.p0 > 0) p1Streak++; else p1Streak = 0; if (isNum(it.iv)) nearStreak = 0; else nearStreak++; }
      else { streak2 = 0; sinceP0 = 0; p1Streak = 0; lastLowerAt = t; lastP0At = t; }
      tok = Math.max(0, tok - 1);
      sent.push(t); lastSend = t;
      inflight = { key: it.key, at: t, kind: c.kind };
      var target = { o: it.o, b: it.b, key: it.key };
      if (it.pl === true) target.pl = true;      // 0.1.3: quét người => yêu cầu MỘT tham số [o]
      return { type: 'send', target: target, kind: c.kind, tier: c.tier, retry: phase === 'retry', state: reportState(t) };
    }

    function decideAfterRetryFail(t) {
      pruneReloads(t);
      var last = reloads.length ? reloads[reloads.length - 1] : null;
      if (reloads.length >= RELOAD_MAX) { phase = 'paused'; pauseUntil = t + PAUSE_LONG_MS; pauseReason = 'reload_quota'; }
      else if (last !== null && t - last < RELOAD_GAP_MS) { phase = 'paused'; pauseUntil = last + RELOAD_GAP_MS; pauseReason = 'reload_spacing'; }
      else { phase = 'reload'; pauseReason = 'reload'; }
    }
    function done(key, res) {
      var t = now();
      if (inflight && inflight.key === key) inflight = null;
      var ok = !!(res && res.ok === true);
      if (ok) {
        okN++; consec = 0; lastOkAt = t;
        if (items[key]) seenTs[key] = t;
        if (phase === 'retry' || phase === 'paused') { phase = 'normal'; pauseReason = null; pauseUntil = 0; }
        return;
      }
      errN++; consec++;
      errKind = res && typeof res.kind === 'string' ? res.kind.slice(0, 40) : 'unknown';
      if (phase === 'retry') decideAfterRetryFail(t);
      else if (phase === 'normal' && consec >= ERR_LIMIT) { phase = 'paused'; pauseUntil = t + PAUSE_MS; pauseReason = 'errors'; }
    }

    // độ trễ lớn nhất (giây) so với hạn của mục trong bậc, đo trong 5 phút gần nhất (kể cả mục đang quá hạn lúc này)
    function lagOf(tier, t) {
      while (lagLog.length && t - lagLog[0].t > LAG_WIN_MS) lagLog.shift();
      var m = 0, i;
      for (i = 0; i < lagLog.length; i++) if (lagLog[i].tier === tier && lagLog[i].late > m) m = lagLog[i].late;
      for (i = 0; i < order.length; i++) { var it = items[order[i]]; if (it.p === tier && t - it.due > m) m = t - it.due; }
      return Math.round(m / 100) / 10;
    }
    function getState() {
      var t = now(), seen = {};
      syncMode(t);
      for (var k in seenTs) seen[k] = seenTs[k];
      pruneReloads(t);
      while (sent.length && t - sent[0] >= HOUR_MS) sent.shift();
      return { state: reportState(t), ok: okN, err: errN, errKind: errKind, consecutiveErrors: consec, seen: seen, items: order.length,
        lastAskAt: lastAskAt, lastOkAt: lastOkAt, pauseUntil: phase === 'paused' ? pauseUntil : null, pauseReason: phase === 'normal' ? null : pauseReason,
        phase: phase, wantTs: wantTs, wantInfo: wantInfo, cfg: JSON.parse(JSON.stringify(cfg)), reloads24h: reloads.length, inflight: inflight !== null,
        sentLastHour: sent.length, rate: sent.length,
        tiers: { p2: tierN.p2, p1: tierN.p1, p0: tierN.p0 }, eN: eN, plN: plN, lag: { p2: lagOf(2, t), p1: lagOf(1, t) },
        shard: { index: idx, count: cfg.shards }, tokens: Math.round(tok * 100) / 100,
        wantMode: wantMode(t), stale: staleOn, wantAge: wantTs === null ? null : Math.max(0, Math.round((t - wantTs) / 1000)), staleUntil: wantTs === null ? null : wantTs + maxStaleMs,
        wantBad: wantBad ? { reason: wantBad.reason, at: wantBad.at, n: wantBad.n } : null,
        staleCfg: { staleMin: stale.staleMin, maxHours: stale.maxHours, alertMin: stale.alertMin, repeatHours: stale.repeatHours } };
    }
    function hasItem(key) { return !!items[key]; }
    function keys() { return order.slice(); }
    function setExternal(s) { ext = s === 'need_login' || s === 'off' ? s : null; }

    return { setWant: setWant, next: next, done: done, getState: getState, hasItem: hasItem, keys: keys, setExternal: setExternal };
  }

  // ---------------------------------------------------------------- 0.1.4: cảnh báo «Monitor im lặng» (máy trạng thái THUẦN; bên ngoài lo gửi Telegram, khóa giữa các tab, lưu trạng thái)
  // Dùng: w = createWatch({ stale }); w.load(trạngThái đã lưu); m = w.step(now, wantTs) => null | { kind, text, sound };
  //   gửi xong: w.sent(kind, now); gửi lỗi: w.failed(kind, now, waitMsTùyChọn) => 'retry' | 'gave_up'; w.snapshot() => đối tượng JSON để lưu.
  // Luật (wantTs = ts của want cuối Scout đang giữ, giờ máy Monitor = giờ máy này):
  //   tuổi > alertMin                  => 'silent'  (có chuông, MỘT tin cho mỗi đợt im lặng);
  //   còn im và cách tin trước >= repeatHours => 'repeat' (im lặng, không chuông);
  //   tuổi > maxHours                  => 'dead'    (có chuông, một lần; nếu lần đầu thấy đã quá hạn thì chỉ gửi 'dead', không gửi 'silent' trước);
  //   want mới (ts lớn hơn) sau khi đã gửi ít nhất một tin của đợt đó => 'back' (im lặng) kèm số phút im lặng = ts mới - ts cũ.
  // Gửi lỗi: thử lại sau 1, 2, 4, … phút (tối đa 30 phút); sau W_GIVE_UP lần thì bỏ tin đó (coi như đã gửi để không lặp mãi). step() đặt cửa sổ «đang bay» W_WINDOW_MS để hai lần gọi liên tiếp không gửi trùng.
  function pad2c(n) { return (n < 10 ? '0' : '') + n; }
  function clockOf(ms, ref) {
    var d = new Date(ms), r = new Date(ref), c = pad2c(d.getHours()) + ':' + pad2c(d.getMinutes());
    if (d.getFullYear() !== r.getFullYear() || d.getMonth() !== r.getMonth() || d.getDate() !== r.getDate()) c = pad2c(d.getDate()) + '/' + pad2c(d.getMonth() + 1) + ' ' + c;
    return c;
  }
  var W_HINT = 'Mở lại tab game tài khoản chính, đợi vào thành phố.';
  function createWatch(opts) {
    opts = opts || {};
    var S = normStale(opts.stale), alertMs = S.alertMin * 60000, repeatMs = S.repeatHours * 3600000, deadMs = S.maxHours * 3600000;
    var st = { ep: null, lvl: 0, last: 0, back: null, pend: null };   // ep: ts của want cuối ở đợt im lặng; lvl 0/1/2 = chưa/đã gửi silent/đã gửi dead; last: lúc gửi tin gần nhất; back: {from,to}; pend: {kind,fails,nextAt}
    var KINDS = { silent: 1, repeat: 1, dead: 1, back: 1 };
    function snapshot() { return JSON.parse(JSON.stringify(st)); }
    function load(x) {
      var n = { ep: null, lvl: 0, last: 0, back: null, pend: null };
      if (isObj(x)) {
        if (isNum(x.ep)) n.ep = x.ep;
        if (x.lvl === 1 || x.lvl === 2) n.lvl = x.lvl;
        if (isNum(x.last)) n.last = x.last;
        if (isObj(x.back) && isNum(x.back.from) && isNum(x.back.to)) n.back = { from: x.back.from, to: x.back.to };
        if (isObj(x.pend) && KINDS[x.pend.kind] === 1 && isNum(x.pend.nextAt)) n.pend = { kind: x.pend.kind, fails: isNum(x.pend.fails) ? Math.max(0, Math.floor(x.pend.fails)) : 0, nextAt: x.pend.nextAt };
      }
      st = n;
    }
    function build(kind, t, wt) {
      if (kind === 'back') return { kind: kind, sound: false, text: '✅ <b>Monitor gửi việc lại</b> · im lặng ' + Math.max(0, Math.round((st.back.to - st.back.from) / 60000)) + ' phút' };
      var mins = Math.max(0, Math.floor((t - wt) / 60000));
      if (kind === 'dead') return { kind: kind, sound: true, text: '🛑 <b>Scout đã dừng quét: danh sách việc quá cũ</b> (Monitor im lặng từ ' + clockOf(wt, t) + ')\n' + W_HINT };
      return { kind: kind, sound: kind === 'silent', text: '⚠️ <b>Monitor ngừng gửi việc từ ' + clockOf(wt, t) + ' (' + mins + ' phút)</b> · Scout đang quét tiếp theo danh sách cuối\n' + W_HINT };
    }
    function step(t, wt) {
      if (isNum(wt) && st.ep !== null && wt > st.ep) {          // Monitor gửi want mới sau một đợt im lặng
        if (st.lvl > 0) st.back = { from: st.ep, to: wt };
        st.ep = null; st.lvl = 0; st.last = 0;
        if (st.pend && st.pend.kind !== 'back') st.pend = null;
      }
      var kind = null;
      if (st.back) kind = 'back';
      else if (isNum(wt) && (st.ep === null || st.ep === wt)) {   // want cũ hơn đợt đang theo: không cảnh báo; want ở tương lai (đồng hồ lệch) có tuổi ÂM nên không vượt ngưỡng nào
        var age = t - wt;
        if (age > alertMs) {
          if (age > deadMs) { if (st.lvl < 2) kind = 'dead'; }
          else if (st.lvl === 0) kind = 'silent';
          else if (t - st.last >= repeatMs) kind = 'repeat';
        }
      }
      if (kind === null) { st.pend = null; return null; }
      if (st.pend && st.pend.kind === kind && t < st.pend.nextAt) return null;
      if (kind !== 'back' && st.ep === null) st.ep = wt;
      var m = build(kind, t, wt);
      st.pend = { kind: kind, fails: st.pend && st.pend.kind === kind ? st.pend.fails : 0, nextAt: t + W_WINDOW_MS };
      return m;
    }
    function markDone(kind, t) {
      if (kind === 'back') st.back = null;
      else if (kind === 'dead') { st.lvl = 2; st.last = t; }
      else { if (kind === 'silent' && st.lvl < 1) st.lvl = 1; st.last = t; }
    }
    function sent(kind, t) { markDone(kind, t); st.pend = null; }
    function failed(kind, t, waitMs) {
      var p = st.pend && st.pend.kind === kind ? st.pend : { kind: kind, fails: 0, nextAt: 0 };
      p.fails++;
      if (p.fails >= W_GIVE_UP) { markDone(kind, t); st.pend = null; return 'gave_up'; }
      p.nextAt = t + Math.max(isNum(waitMs) ? waitMs : 0, Math.min(W_BACKOFF_MAX_MS, W_BACKOFF_BASE_MS * Math.pow(2, p.fails - 1)));
      st.pend = p;
      return 'retry';
    }
    return { step: step, sent: sent, failed: failed, snapshot: snapshot, load: load, getState: snapshot };
  }

  return {
    create: create, createWatch: createWatch, normStale: normStale, parseWant: parseWant, normCfg: normCfg, slimBoard: slimBoard, slimOf: slimOf, playerSheet: playerSheet,
    limits: { HARD_MIN_GAP_MS: HARD_MIN_GAP_MS, HARD_HOUR_CAP: HARD_HOUR_CAP, HOUR_MS: HOUR_MS, BUCKET_CAP: BUCKET_CAP, DEF: DEF, RANGE: RANGE, MAX_ITEMS: MAX_ITEMS, PL_MAX: PL_MAX, E_RANGE: E_RANGE, PL_E_RANGE: PL_E_RANGE, PL_NOW_MS: PL_NOW_MS, PL_SPREAD_MS: PL_SPREAD_MS, STALE_MS: STALE_MS, STALE_DEF: STALE_DEF, STALE_RANGE: STALE_RANGE,
      W_BACKOFF_BASE_MS: W_BACKOFF_BASE_MS, W_BACKOFF_MAX_MS: W_BACKOFF_MAX_MS, W_GIVE_UP: W_GIVE_UP, W_WINDOW_MS: W_WINDOW_MS,
      ERR_LIMIT: ERR_LIMIT, PAUSE_MS: PAUSE_MS, PAUSE_LONG_MS: PAUSE_LONG_MS, RELOAD_GAP_MS: RELOAD_GAP_MS, RELOAD_MAX: RELOAD_MAX, DAY_MS: DAY_MS }
  };
}));

/* ===== scout_main.js ===== */
/* scout_main.js — AW Scout 0.1.6: TRINH SÁT chạy ở tab nhẹ của TÀI KHOẢN PHỤ.
 * Khi được BẬT (mặc định TẮT: mới cài thì không làm gì): chặn mọi script ngoài của trang /game (game không chạy), đọc cổng game từ gameVars, rồi tự gửi yêu cầu
 * AncientWonderService.getOtherPlayerAncientWonders (đã ký như Probe 0.2.0) theo danh sách `want` mà Monitor ghi lên kênh nối (Firebase RTDB, mô-đun AWRelay),
 * và ghi bảng điểm nhận được lên kênh nối (`boards`) cùng nhịp tim `scout`. Yêu cầu game đi bằng XMLHttpRequest của trang; GM_xmlhttpRequest chỉ dùng cho kênh nối (Firebase) và, từ 0.1.4, cho MỘT việc Telegram duy nhất:
 * tin cảnh báo «Monitor im lặng» (cấu hình bot / chat / topic do công cụ dựng bản cài nhúng vào ba hằng TELEGRAM_*; file candidate KHÔNG mang bí mật). Không có cấu hình thì bỏ qua cảnh báo, vẫn quét.
 * 0.1.6 (C74, audit C4, V4, V5, T9): (1) NHẬN DIỆN DƯƠNG TÍNH: chỉ chạy khi mã người đăng nhập đọc được từ khối «user: { id }» của script nội tuyến nằm trong danh sách tài khoản phụ được phép
 * (khóa aw_scout_allow_v1, nạp từ hằng AW_IDENT của bản mồi hoặc menu «Đặt tài khoản phụ được phép»); không đọc được, mã lạ, hay là tài khoản chính thì TỪ CHỐI. Danh sách cấm cũ đã bỏ,
 * mã nguồn không còn chứa mã tài khoản nào. (2) KHÓA MỘT TAB (khóa aw_scout_reqlock_v1): mỗi hồ sơ trình duyệt chỉ một tab gửi yêu cầu game, tab khác đứng yên. (3) Tự báo bị tiêm MUỘN
 * (dải báo, bảng trạng thái, trường late của nút `scout`). (4) Nút `want` hỏng hoặc bị xóa: giữ want cuối, coi như Monitor im lặng (scout_core.js).
 * 0.1.5 (C62): cấu hình Telegram sống trong bộ nhớ Tampermonkey (khóa aw_scout_tg_v1) để bản cập nhật tự động công khai (không bí mật) vẫn gửi được; menu «Đặt Telegram». Header bản thật có hai dòng cập nhật tự động (updateURL, downloadURL).
 * 0.1.4: (1) want cũ > 30 phút không còn làm Scout nghỉ: quét tiếp theo want cuối tới 12 giờ (trạng thái `stale`, p2 giảm nhịp; want cuối lưu GM để sống qua tải lại trang);
 * (2) cảnh báo Telegram khi Monitor ngừng ghi want (10 phút; nhắc 3 giờ; dừng 12 giờ; «gửi việc lại»), chỉ trinh sát số 0, một tab giữ khóa GM, trạng thái đã gửi lưu GM.
 * Phụ thuộc: AWRecorderCore (md5hex, SALTS, keyFromUrl), AWRelay (relay.js), AWScoutCore (scout_core.js). Các hàm chặn script / đọc cổng / rào tài khoản chính / dựng yêu cầu được CHÉP từ probe_main.js 0.2.0.
 * BÍ MẬT: khóa phiên h, chữ ký, URL có h, địa chỉ Firebase, mã phòng chỉ sống trong bộ nhớ (riêng địa chỉ Firebase và mã phòng nằm trong KHO GM ở khóa cấu hình của chúng);
 * mọi chuỗi xuất / nhật ký / thông báo / dòng console / dữ liệu đưa lên kênh nối đều không chứa chúng (scrub). */
var AWScoutMain = (function () {
  'use strict';

  // 0.1.3 (đặc tả docs\SPEC_WISHLIST.md): (1) yêu cầu "quét người" MỘT tham số [o] cho mục want.pl, kết quả là PHIẾU người chơi ghi lên nhánh `wl` (wl, wl1, …);
  // (2) bảng điểm ghi lên kênh nối là bảng GỌN (AWScoutCore.slimBoard: chỉ giữ thứ AWParse.parseDetail đọc); (3) scout.seen chỉ ghi khóa vừa hỏi khi có trên 150 khóa.
  var VERSION = '0.1.6';
  var SEEN_FULL_MAX = 150, SEEN_WINDOW_MS = 5 * 60000;
  var KEY_ON = 'aw_scout_on_v1', KEY_FB = 'aw_scout_fb_v1', KEY_ROOM = 'aw_scout_room_v1', KEY_RELOADS = 'aw_scout_reloads_v1', KEY_IDX = 'aw_scout_idx_v1', KEY_TG = 'aw_scout_tg_v1';   // 0.1.5: cấu hình Telegram trong bộ nhớ (JSON { token, chatId, topicId })
  var KEY_LASTWANT = 'aw_scout_lastwant_v1', KEY_STALE = 'aw_scout_stale_v1', KEY_TGSTATE = 'aw_scout_tgstate_v1', KEY_TGLOCK = 'aw_scout_tglock_v1';   // 0.1.4: want cuối; hằng want cũ (JSON tùy chọn); trạng thái cảnh báo đã gửi; khóa tab gửi
  var ALLOW_LOCAL = false;                // bản thử (build_scout.js --test) đổi thành true để nối máy chủ giả cục bộ; bản thật luôn false
  // 0.1.6 (C74): KEY_ALLOW = danh sách tài khoản phụ được phép (JSON { allow: [mã…], main: mã tài khoản chính | null }); KEY_REQLOCK = khóa một-tab cho việc gửi yêu cầu game;
  // TAB_KEY = tên khóa sessionStorage giữ mã tab qua lần tải lại trang. Mã nguồn KHÔNG còn chứa mã tài khoản nào (danh sách cấm BLOCKED_PLAYER_IDS đã bỏ).
  var KEY_ALLOW = 'aw_scout_allow_v1', KEY_REQLOCK = 'aw_scout_reqlock_v1', TAB_KEY = 'aw_scout_tab_v1';
  var REQ_LOCK_MS = 90000, REQ_POLL_MS = 10000, REQ_CONFIRM_MS = 600, ALLOW_MAX = 8;   // khóa một-tab: còn sống nếu được làm mới trong 90 giây; làm mới / thử nhận mỗi 10 giây; vừa nhận khóa thì chờ 0,6 giây rồi đọc lại mới gửi
  // Khối «user: { id: N }» của script nội tuyến trang /game = mã người ĐANG ĐĂNG NHẬP (User kiểm trên trang thật 30/11/2026: KE_HOACH_RC26 mục 7 bước 0). Số phải kết thúc gọn (không dính chữ, dấu chấm).
  var LOGIN_RE = /\buser\s*:\s*\{\s*id\s*:\s*(\d+)(?![\w.])/g;
  var HINT_OFF = 'Tắt trinh sát trong menu Tampermonkey rồi tải lại trang.';
  var HINT_ALLOW = 'Nếu đây đúng là tài khoản phụ: cài bản mồi của AW Scout một lần, hoặc dùng menu «Đặt tài khoản phụ được phép», rồi tải lại trang.';
  var TIMEOUT_MS = 20000;
  var HEARTBEAT_MS = 30000;
  var WATCH_MS = 20000, TG_LOCK_MS = 120000, TG_CONFIRM_MS = 400, TG_TIMEOUT_MS = 30000, TAB_SEQ = 0;   // 0.1.4: nhịp xét cảnh báo; khóa tab hết hạn sau 2 phút; chờ xác nhận khóa; hạn mỗi lần gửi Telegram
  var LOG_MAX = 400;
  var GROUP_MAX = 100;                    // relay.publishBoards từ chối quá 100 bảng mỗi lần gọi
  var SCAN_TEXT_MAX = 4000000, RESP_MAX = 4000000;
  var SENT_CLASS = 'AncientWonderService', SENT_METHOD = 'getOtherPlayerAncientWonders';
  var BANNER_ID = 'aw-scout-banner';
  var GW_RE = /["']?json_gateway_url["']?\s*[:=]\s*(["'])((?:(?!\1)[^\\\r\n])*)\1/;
  var ROOM_RE = /^[A-Za-z0-9_-]{32,64}$/;

  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function stamp(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '_' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()); }
  function clock(ms) { var d = new Date(ms); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
  function errText(e) { return String(e && e.message || e); }

  // ---------------------------------------------------------------- chép từ probe_main.js 0.2.0: cổng game và giải mã json_gateway_url
  function gatewayOf(url) {
    if (typeof url !== 'string') return null;
    var p = url.lastIndexOf('?h=');
    if (p < 0) return null;
    var rest = url.slice(p + 3), e = rest.search(/[&#]/);
    return url.slice(0, p + 3 + (e < 0 ? rest.length : e));
  }
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function b64decode(s) {
    if (typeof s !== 'string') return null;
    s = s.replace(/-/g, '+').replace(/_/g, '/').replace(/[\r\n\s]/g, '').replace(/=+$/, '');
    if (s === '' || s.length % 4 === 1 || !/^[A-Za-z0-9+\/]+$/.test(s)) return null;
    var out = '', bits = 0, acc = 0;
    for (var i = 0; i < s.length; i++) {
      acc = (acc << 6) | B64.indexOf(s.charAt(i)); bits += 6;
      if (bits >= 8) { bits -= 8; out += String.fromCharCode((acc >> bits) & 255); acc &= (1 << bits) - 1; }
    }
    return out;
  }
  function resolveGateway(value, loc) {
    if (typeof value !== 'string') return null;
    var raw = value.trim(), cand = b64decode(raw);
    var looks = function (u) { return typeof u === 'string' && (/^https?:\/\//i.test(u) || u.slice(0, 1) === '/'); };
    if (!looks(cand)) cand = looks(raw) ? raw : null;
    if (cand === null || /[\x00-\x20\x7f-\xff]/.test(cand)) return null;
    var proto = loc && typeof loc.protocol === 'string' && loc.protocol ? loc.protocol : 'https:';
    var url = null;
    if (/^https?:\/\//i.test(cand)) url = cand;
    else if (cand.slice(0, 2) === '//') url = proto + cand;
    else if (loc && typeof loc.origin === 'string' && /^https?:\/\//i.test(loc.origin)) url = loc.origin + cand;
    else if (loc && typeof loc.host === 'string' && loc.host) url = proto + '//' + loc.host + cand;
    var gw = url === null ? null : gatewayOf(url);
    if (gw === null || gw.length <= gw.lastIndexOf('?h=') + 3) return null;
    return url;
  }
  function gatewayValueIn(text) {
    if (typeof text !== 'string') return null;
    var m = GW_RE.exec(text);
    return m ? m[2] : null;
  }
  // 0.1.6 (C74, audit C4): NHẬN DIỆN DƯƠNG TÍNH. Trả mảng các mã người đăng nhập KHÁC NHAU tìm thấy trong các script nội tuyến (chuỗi số, đã bỏ số 0 đầu), tối đa 9. Thuần.
  function loginIdsIn(texts) {
    var out = [], seen = {};
    for (var i = 0; texts && i < texts.length; i++) {
      var t = texts[i];
      if (typeof t !== 'string' || t.indexOf('user') < 0) continue;
      LOGIN_RE.lastIndex = 0;
      for (var m = LOGIN_RE.exec(t), n = 0; m !== null && n < 200; m = LOGIN_RE.exec(t), n++) {
        var s = m[1].replace(/^0+(?=\d)/, '');
        if (!seen[s]) { seen[s] = 1; out.push(s); if (out.length > 8) return out; }
      }
    }
    return out;
  }
  function isPosInt(x) { return isNum(x) && Math.floor(x) === x && x > 0 && x <= 9007199254740991; }
  // Danh sách cho phép: { allow: [mã nguyên dương…] (tối đa ALLOW_MAX, không trùng), main: mã tài khoản chính | null }. Sai dạng => null.
  // Mã tài khoản chính nằm trong allow => null: tài khoản chính không bao giờ được phép. Thuần.
  function normAllow(x) {
    if (!isObj(x) || !Array.isArray(x.allow) || x.allow.length > ALLOW_MAX) return null;
    var out = [], i, v;
    for (i = 0; i < x.allow.length; i++) {
      v = x.allow[i];
      if (typeof v === 'string' && /^\d{1,15}$/.test(v)) v = Number(v);
      if (!isPosInt(v)) return null;
      if (out.indexOf(v) < 0) out.push(v);
    }
    var m = x.main;
    if (typeof m === 'string' && /^\d{1,15}$/.test(m)) m = Number(m);
    if (m === undefined || m === null) m = null;
    else if (!isPosInt(m)) return null;
    if (m !== null && out.indexOf(m) >= 0) return null;
    return { allow: out, main: m };
  }

  // 0.1.4: cấu hình Telegram do công cụ dựng bản cài nhúng ({ token, chatId, topicId }). Giữ chỗ (chuỗi bắt đầu bằng hai gạch dưới), thiếu hoặc sai dạng => null (bỏ qua cảnh báo). Thuần, không lộ giá trị.
  function normTg(x) {
    if (!isObj(x)) return null;
    var token = typeof x.token === 'string' ? x.token.trim() : '', chat = x.chatId === undefined || x.chatId === null ? '' : String(x.chatId).trim();
    if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token) || !/^-?\d+$/.test(chat)) return null;
    var topic = x.topicId;
    if (typeof topic === 'string' && /^\d+$/.test(topic)) topic = Number(topic);
    if (topic === undefined) topic = null;
    if (!(topic === null || (isNum(topic) && Math.floor(topic) === topic && topic >= 0))) return null;     // topic có mà sai dạng: không đoán, coi như chưa cấu hình
    return { token: token, chatId: chat, topicId: topic };
  }
  // env: { GM_getValue, GM_setValue, GM_registerMenuCommand, GM_xmlhttpRequest, win, doc, now, setTimeout, clearTimeout, random, MutationObserver, Blob, URL, telegram?: { token, chatId, topicId },
  //        prompt, confirm, alert, console, reload, Core, Relay, Sched, allowLocal? }
  function start(env) {
    var Core = env.Core, Relay = env.Relay, Sched = env.Sched;
    var now = env.now || function () { return Date.now(); };
    var setT = env.setTimeout || (typeof setTimeout === 'function' ? setTimeout : function () { return 0; });
    var clearT = env.clearTimeout || (typeof clearTimeout === 'function' ? clearTimeout : function () { /* không có */ });
    var allowLocal = env.allowLocal === true || ALLOW_LOCAL === true;

    var enabled = false;
    try { var ev0 = env.GM_getValue(KEY_ON, false); enabled = ev0 === true || ev0 === 'on' || ev0 === 'true' || ev0 === 1; } catch (e) { enabled = false; }

    // ---- bí mật (chỉ trong bộ nhớ) ----
    var key = null, gateway = null, secrets = [], sigs = [];
    function addSecret(s) { if (typeof s === 'string' && s.length >= 6 && secrets.indexOf(s) < 0) secrets.push(s); }
    function addSig(s) { sigs.push(s); if (sigs.length > 30) sigs.shift(); }
    function scrub(t) {
      var s = String(t), i;
      if (typeof key === 'string' && key.length >= 4) s = s.split(key).join('<h>');
      for (i = 0; i < secrets.length; i++) s = s.split(secrets[i]).join('<che>');
      for (i = 0; i < sigs.length; i++) s = s.split(sigs[i]).join('<che>');
      return s.replace(/([?&]h=)[^&#\s"'\\]*/g, '$1<h>');
    }
    function readStr(k) { try { var v = env.GM_getValue(k, ''); return typeof v === 'string' ? v : ''; } catch (e) { return ''; } }
    function loadConfigSecrets() {
      var fb = readStr(KEY_FB), room = readStr(KEY_ROOM);
      if (fb) { addSecret(fb); var hm = /^https?:\/\/([^\/:]+)/i.exec(fb); if (hm) addSecret(hm[1]); }
      if (room) addSecret(room);
    }
    loadConfigSecrets();
    var tg = normTg(env.telegram);          // 0.1.4: null = chưa có cấu hình (giữ chỗ / thiếu / sai dạng) => bỏ qua cảnh báo
    // 0.1.5 (C62): bản cập nhật công khai không mang bí mật. Hằng trong file hợp lệ (bản cài mồi) => dùng và CHÉP vào bộ nhớ (KEY_TG) nếu khác;
    // không thì đọc bộ nhớ. Đặt tay bằng menu «Đặt Telegram».
    var tgSrc = 'none';
    (function () {
      var st = null;
      try { var raw = env.GM_getValue(KEY_TG, ''); st = normTg(typeof raw === 'string' && raw ? JSON.parse(raw) : null); } catch (eTg) { st = null; }
      if (tg !== null) {
        tgSrc = 'file';
        if (st === null || st.token !== tg.token || st.chatId !== tg.chatId || st.topicId !== tg.topicId) { try { env.GM_setValue(KEY_TG, JSON.stringify(tg)); } catch (eTg2) { /* bỏ qua */ } }
      } else if (st !== null) { tg = st; tgSrc = 'store'; }
    }());
    if (tg !== null) { addSecret(tg.token); addSecret(tg.chatId); }
    // 0.1.6 (C74, audit C4): DANH SÁCH TÀI KHOẢN PHỤ ĐƯỢC PHÉP. Hằng AW_IDENT của bản mồi ({ allow, main }) hợp lệ và có ít nhất một mã => dùng và CHÉP vào bộ nhớ (KEY_ALLOW) nếu khác;
    // hằng là null (bản đăng công khai) => đọc bộ nhớ (bản mồi cài trước đó, hoặc menu «Đặt tài khoản phụ được phép»). Chưa có danh sách => Scout TỪ CHỐI chạy (đóng khi không chắc).
    var allowCfg = { allow: [], main: null }, allowSrc = 'none';
    (function () {
      var st = null, f = normAllow(env.ident);
      try { var rawA = env.GM_getValue(KEY_ALLOW, ''); st = normAllow(typeof rawA === 'string' && rawA ? JSON.parse(rawA) : (isObj(rawA) ? rawA : null)); } catch (eA) { st = null; }
      if (f !== null && f.allow.length > 0) {
        allowCfg = f; allowSrc = 'file';
        if (st === null || JSON.stringify(st) !== JSON.stringify(f)) { try { env.GM_setValue(KEY_ALLOW, JSON.stringify(f)); } catch (eA2) { /* bỏ qua */ } }
      } else if (st !== null) { allowCfg = st; allowSrc = 'store'; }
    }());
    var staleOpt = null;
    try { var sv0 = env.GM_getValue(KEY_STALE, null); if (typeof sv0 === 'string') sv0 = JSON.parse(sv0); staleOpt = isObj(sv0) ? sv0 : null; } catch (eSt) { staleOpt = null; }

    // số thứ tự trinh sát (0–7, mặc định 0): chỗ sẵn để chia việc cho nhiều trinh sát (cfg.shards); 0 = tên nút như 0.1.1, k > 0 = `scout<k>` và `boards_s<k>`
    function readIdx() { try { var v = env.GM_getValue(KEY_IDX, 0); v = typeof v === 'string' ? Number(v) : v; return isNum(v) && Math.floor(v) === v && v >= 0 && v <= 7 ? v : 0; } catch (e) { return 0; } }
    var scoutIdx = readIdx();
    var scoutNode = scoutIdx === 0 ? 'scout' : 'scout' + scoutIdx;

    // ---- nhật ký (chỉ số đếm, mốc thời gian, mã lỗi, khóa AW) ----
    var logBuf = [], lastError = null;
    function logEv(ev, data) {
      var o = { t: now(), ev: ev };
      if (data) for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) { var v = data[k]; o[k] = typeof v === 'string' ? scrub(v).slice(0, 80) : (isNum(v) || typeof v === 'boolean' || v === null ? v : undefined); }
      logBuf.push(o);
      if (logBuf.length > LOG_MAX) logBuf.splice(0, logBuf.length - LOG_MAX);
    }
    function conLog(msg) { try { if (env.console && typeof env.console.log === 'function') env.console.log('[AW Scout] ' + scrub(msg)); } catch (e) { /* bỏ qua */ } }

    // ---- trạng thái ----
    var mode = 'off';                 // off | starting | standby (0.1.6: chờ khóa một-tab) | running | need_login | need_config | refused | stopped
    var reason = null, refuseHint = null, loginId = null;
    // 0.1.6 (C74, audit V5): bị tiêm MUỘN? Đo MỘT lần lúc bật, TRƯỚC khi lớp chặn chạm vào trang: trang đã qua «loading», hoặc đã có script ngoài (http/https) nằm sẵn trong trang
    // (tức đã chạy trước khi lớp chặn kịp dựng) => game CÓ THỂ đang chạy ở trang này. Dải báo, bảng trạng thái và nút `scout` (trường late) ghi đúng tình trạng.
    var lateInfo = { late: false, rs: null, ext: 0 };
    function measureLate() {
      var rs = null, ext = 0, sc = null, i;
      try { rs = env.doc && env.doc.readyState; } catch (e) { rs = null; }
      try { sc = env.doc && env.doc.scripts; } catch (e1) { sc = null; }
      if (sc && typeof sc.length === 'number') for (i = 0; i < sc.length && i < 2000; i++) { try { if (sc[i] && typeof sc[i].src === 'string' && /^https?:/i.test(sc[i].src)) ext++; } catch (e2) { /* bỏ qua */ } }
      lateInfo = { late: (typeof rs === 'string' && rs !== 'loading') || ext > 0, rs: typeof rs === 'string' ? rs : null, ext: ext };
    }
    var core = null, client = null, wantLst = null;
    var tickT = null, hbT = null, retryT = null, acqT = null;
    var reqId = 0, boards = {}, lastPubState = null, stopped = false;
    var gatewaySource = null, identityScan = null, blocked = { event: 0, observer: 0, setter: 0, insertion: 0 }, bannerEl = null;
    var scoutBusy = false, scoutAgain = false, flushBusy = false, flushAgain = false;
    var groupOf = {}, publishedGroups = {}, forceGroup = {};
    var pubStats = { scoutOk: 0, scoutFail: 0, boardOk: 0, boardFail: 0 };

    function loadReloads() {
      var raw = null;
      try { raw = env.GM_getValue(KEY_RELOADS, null); } catch (e) { raw = null; }
      try { var a = typeof raw === 'string' ? JSON.parse(raw) : raw; return Array.isArray(a) ? a.filter(isNum).slice(-20) : []; } catch (e2) { return []; }
    }
    function persistReloads(arr) { try { env.GM_setValue(KEY_RELOADS, JSON.stringify(arr.slice(-20))); } catch (e) { lastError = scrub(errText(e)); } }

    // ---------------------------------------------------------------- chặn script ngoài (chép từ Probe 0.2.0, bỏ lớp theo dõi XHR của game)
    function isExtScript(n) {
      try { return !!n && n.nodeType === 1 && String(n.tagName).toUpperCase() === 'SCRIPT' && n.hasAttribute('src'); } catch (e) { return false; }
    }
    function installBlocker() {
      var d = env.doc, w = env.win;
      try {
        d.addEventListener('beforescriptexecute', function (e) {
          try { if (isExtScript(e.target)) { e.preventDefault(); blocked.event++; } } catch (e1) { /* không bao giờ làm hỏng trang */ }
        }, true);
      } catch (e2) { lastError = scrub(errText(e2)); }
      function block(n) {
        try { n.type = 'javascript/blocked'; } catch (e3) { /* bỏ qua */ }
        try { if (n.parentNode) n.parentNode.removeChild(n); } catch (e4) { /* bỏ qua */ }
        blocked.observer++;
      }
      function handle(n) {
        if (isExtScript(n)) { block(n); return; }
        try {
          if (n && n.nodeType === 1 && typeof n.querySelectorAll === 'function') {
            var list = n.querySelectorAll('script[src]');
            for (var i = 0; i < list.length; i++) if (isExtScript(list[i])) block(list[i]);
          }
        } catch (e5) { /* bỏ qua */ }
      }
      try {
        var MO = env.MutationObserver;
        if (typeof MO === 'function') {
          var obs = new MO(function (records) {
            for (var i = 0; i < records.length; i++) { var a = records[i].addedNodes; for (var j = 0; a && j < a.length; j++) handle(a[j]); }
          });
          obs.observe(d, { childList: true, subtree: true });
        }
      } catch (e6) { lastError = scrub(errText(e6)); }
      try {
        var HS = w && w.HTMLScriptElement && w.HTMLScriptElement.prototype;
        var desc = HS ? Object.getOwnPropertyDescriptor(HS, 'src') : null;
        if (desc && desc.configurable !== false) {
          Object.defineProperty(HS, 'src', { configurable: true, enumerable: desc.enumerable, get: desc.get, set: function () { blocked.setter++; } });
        }
        var EP = w && w.Element && w.Element.prototype;
        if (EP && typeof EP.setAttribute === 'function') {
          var origSet = EP.setAttribute;
          EP.setAttribute = function (name) {
            try { if (String(name).toLowerCase() === 'src' && String(this.tagName).toUpperCase() === 'SCRIPT') { blocked.setter++; return undefined; } } catch (e7) { /* bỏ qua */ }
            return origSet.apply(this, arguments);
          };
        }
      } catch (e8) { lastError = scrub(errText(e8)); }
      try { guardInsertion(w); } catch (e9) { lastError = scrub(errText(e9)); }
    }
    function admit(n) {
      if (isExtScript(n)) { blocked.insertion++; return false; }
      try {
        if (n && typeof n === 'object' && n.nodeType !== 3 && typeof n.querySelectorAll === 'function') {
          var list = n.querySelectorAll('script[src]');
          for (var i = 0; i < list.length; i++) {
            if (isExtScript(list[i])) { blocked.insertion++; try { if (list[i].parentNode) list[i].parentNode.removeChild(list[i]); } catch (e) { /* bỏ qua */ } }
          }
        }
      } catch (e2) { /* bỏ qua */ }
      return true;
    }
    function guardInsertion(w) {
      if (!w) return;
      var NP = w.Node && w.Node.prototype;
      function wrapOne(proto, name, kind) {
        if (!proto || !Object.prototype.hasOwnProperty.call(proto, name) || typeof proto[name] !== 'function') return;
        var orig = proto[name];
        proto[name] = function (a, b) {
          var ok = true;
          try { ok = admit(kind === 'insertAdjacent' ? b : a); } catch (e) { ok = true; }
          if (!ok) return kind === 'replace' ? b : (kind === 'insertAdjacent' ? null : a);
          return orig.apply(this, arguments);
        };
      }
      wrapOne(NP, 'appendChild', 'one'); wrapOne(NP, 'insertBefore', 'one'); wrapOne(NP, 'replaceChild', 'replace');
      var EP = w.Element && w.Element.prototype;
      wrapOne(EP, 'insertAdjacentElement', 'insertAdjacent');
      function wrapMany(proto, name) {
        if (!proto || !Object.prototype.hasOwnProperty.call(proto, name) || typeof proto[name] !== 'function') return;
        var orig = proto[name];
        proto[name] = function () {
          var args = [];
          for (var i = 0; i < arguments.length; i++) {
            var ok = true;
            try { ok = typeof arguments[i] === 'object' && arguments[i] !== null ? admit(arguments[i]) : true; } catch (e) { ok = true; }
            if (ok) args.push(arguments[i]);
          }
          return orig.apply(this, args);
        };
      }
      var names = ['append', 'prepend', 'before', 'after', 'replaceWith', 'replaceChildren'];
      var protos = [EP, w.Document && w.Document.prototype, w.DocumentFragment && w.DocumentFragment.prototype, w.CharacterData && w.CharacterData.prototype];
      for (var pi = 0; pi < protos.length; pi++) for (var ni = 0; ni < names.length; ni++) wrapMany(protos[pi], names[ni]);
    }

    // ---------------------------------------------------------------- dải thông báo (createElement + textContent)
    function stateLabel() {
      if (mode === 'running' || mode === 'need_login') { var s = core ? core.getState() : null; return s ? s.state : mode; }
      return mode;
    }
    // 0.1.6 (C74, audit V5): câu về game trên dải báo nói ĐÚNG tình trạng (trước đây luôn ghi «game KHÔNG chạy»)
    function gameLine() {
      if (!lateInfo.late) return 'game KHÔNG chạy ở trang này (chỉ dùng cho tài khoản phụ)';
      return 'CẢNH BÁO: script được nạp MUỘN (trang đã ở «' + (lateInfo.rs || '?') + '», ' + lateInfo.ext + ' script ngoài có sẵn) nên game CÓ THỂ ĐANG CHẠY ở trang này; hãy tải lại trang';
    }
    function bannerText() {
      if (mode === 'refused') return 'AW Scout ' + VERSION + ': TỪ CHỐI hoạt động — ' + (reason || 'đây là tài khoản chính') + '. ' + (refuseHint || HINT_OFF);
      var st = core ? core.getState() : null, t = 'AW Scout ' + VERSION + ' | ' + gameLine() + ' | trạng thái: ' + stateLabel();
      if (!lead && (mode === 'standby' || mode === 'running' || mode === 'need_login')) t += ' | ĐỨNG YÊN: một tab khác của trình duyệt này đang giữ quyền gửi yêu cầu game (tab này không gửi gì); đóng tab kia thì tab này tự nhận việc trong khoảng 2 phút';
      if (st && st.wantBad) t += ' | nút want mới KHÔNG hợp lệ (' + st.wantBad.reason + ', ' + st.wantBad.n + ' lần): đang giữ danh sách cuối';
      if (st) {
        t += ' | thành công ' + st.ok + ' / lỗi ' + st.err + ' | lần hỏi gần nhất: ' + (st.lastAskAt ? clock(st.lastAskAt) : '-');
        t += ' | bậc 2/1/0: ' + st.tiers.p2 + '/' + st.tiers.p1 + '/' + st.tiers.p0 + ' | ' + st.rate + ' yêu cầu/60 phút | trễ bậc 2: ' + st.lag.p2 + ' s, bậc 1: ' + st.lag.p1 + ' s';
        if (st.pauseReason && st.state === 'paused') t += ' | nghỉ: ' + st.pauseReason + (st.pauseUntil ? ' tới ' + clock(st.pauseUntil) : '');
        if (st.errKind && st.consecutiveErrors > 0) t += ' | lỗi gần nhất: ' + st.errKind;
      }
      if (st && st.state === 'stale') t += ' | WANT CŨ ' + Math.round(st.wantAge / 60) + ' phút (Monitor im lặng?): quét tiếp theo danh sách cuối, tối đa tới ' + clock(st.staleUntil);
      if (st && st.wantMode === 'expired') t += ' | want quá cũ (' + st.staleCfg.maxHours + ' giờ): đã dừng quét';
      if (mode === 'running' && tg === null) t += ' | cảnh báo Telegram: chưa có cấu hình (bỏ qua)';
      if (mode === 'need_config') t += ' | chưa đặt đủ địa chỉ Firebase / mã phòng (menu Tampermonkey)';
      if (mode === 'need_login') t += ' | không thấy cổng game: cần đăng nhập lại';
      return t;
    }
    function ensureBanner() {
      var d = env.doc;
      if (!d || typeof d.createElement !== 'function') return;
      function put() {
        if (bannerEl !== null) return true;
        var host = d.body;
        if (!host) return false;
        var el = d.createElement('div');
        el.id = BANNER_ID;
        try { el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#1f4e7a;color:#fff;font:14px/1.4 sans-serif;padding:6px 12px;text-align:center;'; } catch (e) { /* bỏ qua */ }
        el.textContent = bannerText();
        host.appendChild(el);
        bannerEl = el;
        return true;
      }
      try {
        if (!put() && typeof d.addEventListener === 'function') d.addEventListener('DOMContentLoaded', function () { try { put(); refreshBanner(); } catch (e) { /* bỏ qua */ } });
      } catch (e2) { lastError = scrub(errText(e2)); }
    }
    function refreshBanner() {
      if (bannerEl === null) { ensureBanner(); }
      if (bannerEl !== null) {
        try { bannerEl.textContent = scrub(bannerText()); if (mode === 'refused') bannerEl.style.background = '#7a1f1f'; } catch (e) { /* bỏ qua */ }
      }
    }

    // ---------------------------------------------------------------- cổng game và nhận diện tài khoản (chép từ Probe 0.2.0)
    function inlineTexts() {
      var out = [], sc = null;
      try { sc = env.doc && env.doc.scripts; } catch (e) { sc = null; }
      if (!sc || typeof sc.length !== 'number') return out;
      for (var i = 0; i < sc.length && i < 2000; i++) {
        try {
          var s = sc[i];
          if (!s || s.src) continue;
          var t = s.textContent || s.text || '';
          if (typeof t === 'string' && t.length <= SCAN_TEXT_MAX) out.push(t);
        } catch (e2) { /* bỏ qua */ }
      }
      return out;
    }
    function gameVarsObj() {
      try { var g = env.win && env.win.gameVars; return g !== null && typeof g === 'object' ? g : null; } catch (e) { return null; }
    }
    // true nếu đã có cổng + khóa trong bộ nhớ
    function resolveNow() {
      if (gateway !== null && key !== null) return true;
      var gv = gameVarsObj(), raw = null, src = null, i;
      if (gv) { try { var v = gv.json_gateway_url; if (typeof v === 'string' && v !== '') { raw = v; src = 'gameVars'; } } catch (e) { raw = null; } }
      if (raw === null) {
        var texts = inlineTexts();
        for (i = 0; i < texts.length && raw === null; i++) { var t = gatewayValueIn(texts[i]); if (t) { raw = t; src = 'script-noi-tuyen'; } }
      }
      if (raw === null) return false;
      addSecret(raw);
      var loc = null; try { loc = env.win && env.win.location; } catch (e2) { loc = null; }
      var url = null;
      try { url = resolveGateway(raw, loc ? { protocol: loc.protocol, host: loc.host, origin: loc.origin } : null); } catch (e3) { url = null; }
      var k = url === null ? null : Core.keyFromUrl(url);
      if (k === null) return false;
      key = k; gateway = gatewayOf(url); gatewaySource = src; addSecret(gateway); addSecret(k);
      return true;
    }
    // 0.1.6 (C74, audit C4): NHẬN DIỆN DƯƠNG TÍNH thay cho danh sách cấm. Chỉ chạy khi đọc được ĐÚNG MỘT mã người đăng nhập từ khối «user: { id }» của script nội tuyến
    // VÀ mã đó nằm trong danh sách tài khoản phụ được phép. Không đọc được, đọc ra nhiều mã, là tài khoản chính, chưa có danh sách, hay mã ngoài danh sách: TỪ CHỐI.
    // Trả { ok: true, id } hoặc { ok: false, why, hint }; src = 'user-id' khi đọc được mã (kể cả khi bị từ chối), null khi không đọc được.
    function identify() {
      var ids = loginIdsIn(inlineTexts());
      if (ids.length === 0) return { ok: false, src: null, why: 'không đọc được mã tài khoản đang đăng nhập (trang không có khối «user: { id }» trong script nội tuyến)', hint: HINT_OFF };
      if (ids.length > 1) return { ok: false, src: null, why: 'trang có nhiều hơn một mã tài khoản trong khối «user: { id }»', hint: HINT_OFF };
      var id = ids[0].length <= 15 ? Number(ids[0]) : NaN;
      if (!isPosInt(id)) return { ok: false, src: null, why: 'mã tài khoản đọc được không hợp lệ', hint: HINT_OFF };
      if (allowCfg.main !== null && id === allowCfg.main) return { ok: false, src: 'user-id', why: 'đây là tài khoản chính', hint: HINT_OFF };
      if (allowCfg.allow.length === 0) return { ok: false, src: 'user-id', why: 'chưa có danh sách tài khoản phụ được phép', hint: HINT_ALLOW };
      if (allowCfg.allow.indexOf(id) < 0) return { ok: false, src: 'user-id', why: 'tài khoản đang đăng nhập không nằm trong danh sách tài khoản phụ được phép', hint: HINT_ALLOW };
      return { ok: true, src: 'user-id', id: id };
    }

    // ---------------------------------------------------------------- kênh nối
    function connectRelay() {
      var fb = readStr(KEY_FB), room = readStr(KEY_ROOM);
      if (!fb || !room) return 'chưa đặt địa chỉ Firebase hoặc mã phòng';
      if (typeof env.GM_xmlhttpRequest !== 'function') return 'không có GM_xmlhttpRequest';
      try {
        client = Relay.createClient({ request: env.GM_xmlhttpRequest, baseUrl: fb, room: room, allowLocal: allowLocal, log: function (m) { logEv('relay', { m: String(m).slice(0, 60) }); } });
      } catch (e) { client = null; return 'cấu hình kênh nối không hợp lệ (' + (e && e.code ? e.code : 'lỗi') + ')'; }
      return null;
    }
    function scoutObj() {
      var st = core.getState(), t = now(), seen = st.seen, ks = Object.keys(seen);
      if (ks.length > SEEN_FULL_MAX) {          // 0.1.3: danh sách lớn => chỉ ghi khóa vừa hỏi (nhịp tim 30 giây không phình theo wishlist); Monitor chỉ dùng seen để đẩy độ mới lên
        var s2 = {};
        for (var i = 0; i < ks.length; i++) if (seen[ks[i]] >= t - SEEN_WINDOW_MS) s2[ks[i]] = seen[ks[i]];
        seen = s2;
      }
      var o = { ts: t, state: st.state, ok: st.ok, err: st.err, errKind: st.errKind || '', ver: VERSION, seen: JSON.stringify(seen),
        tiers: st.tiers, lag: st.lag, rate: st.rate, cfg: st.cfg, plN: st.plN, eN: st.eN, stale: st.stale ? 1 : 0, late: lateInfo.late ? 1 : 0 };   // 0.1.6: late = script bị tiêm muộn (trường MỚI; Monitor chưa đọc)
      if (isNum(st.wantTs)) { o.wantTs = st.wantTs; o.wantAge = st.wantAge; }      // 0.1.4: trường MỚI riêng (Monitor rc15–rc17 không đọc); các trường cũ giữ nghĩa
      return o;
    }
    function publishScout() {
      if (!client || stopped || !core || !lead) return;       // 0.1.6: tab không giữ khóa một-tab không ghi nút `scout`
      if (scoutBusy) { scoutAgain = true; return; }
      scoutBusy = true;
      var p;
      try { p = client.put(scoutNode, scoutObj()); } catch (e) { scoutBusy = false; return; }
      p.then(function (r) {
        scoutBusy = false;
        if (r && r.ok) pubStats.scoutOk++; else { pubStats.scoutFail++; logEv('scout_put_err', { kind: r && r.kind || 'unknown' }); }
        if (scoutAgain) { scoutAgain = false; publishScout(); }
      });
    }
    // ---- bảng điểm chia nhóm: relay.publishBoards nhận tối đa 100 bảng mỗi lần gọi => nhóm 0 = `boards`, nhóm 1 = `boards1`, ... (mỗi nhóm <= 100).
    // Gán nhóm BỀN VỮNG: mục đã có nhóm giữ nguyên nhóm; mục mới (theo thứ tự trong want) vào nhóm đầu tiên còn chỗ.
    // 0.1.3: hai HỌ nhóm, mã nhóm là chuỗi: 'b<g>' = bảng điểm (boards, boards1, …), 'w<g>' = phiếu người chơi (wl, wl1, …; khóa trong bộ nhớ "P_<o>", tên nút "<o>").
    function famOf(k) { return k.slice(0, 2) === 'P_' ? 'w' : 'b'; }
    function nodeNameOf(k) { return famOf(k) === 'w' ? k.slice(2) : k; }
    function groupName(gid) {
      var base = String(gid).charAt(0) === 'w' ? 'wl' : 'boards', g = Number(String(gid).slice(1));
      return scoutIdx === 0 ? (g === 0 ? base : base + g) : (g === 0 ? base + '_s' + scoutIdx : base + '_s' + scoutIdx + '_' + g);
    }
    function assignGroups() {
      var keys = core.keys(), live = {}, counts = {}, k, i, g, fam;
      for (i = 0; i < keys.length; i++) live[keys[i]] = 1;
      for (k in groupOf) if (!live[k]) delete groupOf[k];
      for (k in groupOf) counts[groupOf[k]] = (counts[groupOf[k]] || 0) + 1;
      for (i = 0; i < keys.length; i++) {
        k = keys[i];
        if (groupOf[k] === undefined) { fam = famOf(k); g = 0; while ((counts[fam + g] || 0) >= GROUP_MAX) g++; groupOf[k] = fam + g; counts[fam + g] = (counts[fam + g] || 0) + 1; }
      }
    }
    function flushBoards() {
      if (!client || stopped || !lead) return;                // 0.1.6: tab không giữ khóa một-tab không ghi bảng
      if (flushBusy) { flushAgain = true; return; }
      var maps = {}, k, g, todo = [];
      for (k in boards) { g = groupOf[k]; if (g === undefined) continue; (maps[g] = maps[g] || {})[nodeNameOf(k)] = boards[k]; }
      for (g in maps) todo.push({ g: g, map: maps[g] });
      for (g in publishedGroups) if (publishedGroups[g] && !maps[g]) todo.push({ g: g, map: null }); // nhóm từng ghi mà nay rỗng: xóa nút tóm tắt
      if (todo.length === 0) return;
      todo.sort(function (a, b) { return a.g.charAt(0) === b.g.charAt(0) ? Number(a.g.slice(1)) - Number(b.g.slice(1)) : (a.g < b.g ? -1 : 1); });
      flushBusy = true;
      var failed = null;
      todo.reduce(function (p, w) {
        return p.then(function () {
          if (failed) return null;
          var call;
          try {
            call = w.map ? client.publishBoards(groupName(w.g), w.map, forceGroup[w.g] ? { force: true } : undefined) : client.remove(groupName(w.g) + '/sum');
          } catch (e) { failed = { kind: 'throw' }; return null; }
          return call.then(function (r) {
            if (!r || !r.ok) { failed = { kind: r && r.kind || 'unknown' }; return null; }
            if (w.map) { publishedGroups[w.g] = true; forceGroup[w.g] = false; if (r.wrote && r.wrote.length) { pubStats.boardOk += r.wrote.length; logEv('boards_put', { n: r.wrote.length, g: w.g }); } }
            else { publishedGroups[w.g] = false; forceGroup[w.g] = true; logEv('boards_clear', { g: w.g }); } // relay nhớ "đã ghi": lần ghi lại sau khi xóa phải ép ghi
            return null;
          });
        });
      }, Promise.resolve(null)).then(function () {
        flushBusy = false;
        if (failed) {
          pubStats.boardFail++; logEv('boards_put_err', { kind: failed.kind });
          if (retryT) clearT(retryT);
          retryT = setT(function () { retryT = null; flushBoards(); }, 15000);
        }
        if (flushAgain) { flushAgain = false; flushBoards(); }
      });
    }
    function pruneBoards() {
      for (var k in boards) if (!core.hasItem(k)) delete boards[k];
      flushBoards();
    }
    function afterState() {
      refreshBanner();
      if (!core || !client || (mode !== 'running' && mode !== 'need_login')) return;
      var s = core.getState().state;
      if (s !== lastPubState) { logEv('state', { from: lastPubState, to: s }); conLog('trạng thái: ' + s); lastPubState = s; publishScout(); }
    }

    // ---------------------------------------------------------------- vòng lặp
    function kick(delay) {
      if (stopped || mode !== 'running') return;
      if (tickT !== null) clearT(tickT);
      tickT = setT(function () { tickT = null; tick(); }, delay || 0);
    }
    function tick() {
      if (stopped || mode !== 'running') return;
      // 0.1.6 (C74, audit V4): TRƯỚC MỖI LẦN GỬI đọc lại khóa một-tab. Không giữ khóa: đứng yên (leadTick gọi lại khi nhận được khóa). Vừa nhận khóa: chờ hết REQ_CONFIRM_MS rồi đọc lại.
      if (!holdsLock()) { afterState(); return; }
      var tw = leadReadyAt - now();
      if (tw > 0) { kick(tw); return; }
      var d;
      try { d = core.next(); } catch (e) { lastError = scrub(errText(e)); kick(5000); return; }
      if (d.type === 'send') sendOne(d.target);
      else if (d.type === 'reload') doReload();
      else kick(Math.min(30000, Math.max(50, d.until - now())));
      afterState();
    }
    function doReload() {
      logEv('reload', null); conLog('tải lại trang (hết lỗi liên tiếp, thử lại vẫn lỗi)');
      afterState();
      try { if (typeof env.reload === 'function') env.reload(); else env.win.location.reload(); } catch (e) { lastError = scrub(errText(e)); }
      kick(5000);
    }
    function heartbeat() {
      hbT = null;
      if (stopped) return;
      publishScout();
      refreshBanner();
      hbT = setT(heartbeat, HEARTBEAT_MS);
    }
    function startHeartbeat() { if (hbT === null && !stopped) hbT = setT(heartbeat, HEARTBEAT_MS); } // lần ghi đầu do afterState() làm ngay khi đổi trạng thái

    // ---------------------------------------------------------------- gửi một yêu cầu tới game (chép từ Probe 0.2.0: thân, chữ ký, header, ArrayBuffer)
    function interpret(x, id, t, target) {
      var st = null; try { st = x.status; } catch (e) { st = null; }
      if (st !== 200) return { ok: false, kind: 'http_' + (isNum(st) ? st : 0) };
      var text = ''; try { text = x.responseText; } catch (e2) { text = ''; }
      if (typeof text !== 'string' || text === '') return { ok: false, kind: 'empty' };
      if (text.length > RESP_MAX) return { ok: false, kind: 'too_big' };
      var data; try { data = JSON.parse(text); } catch (e3) { return { ok: false, kind: 'badjson' }; }
      var list = Array.isArray(data) ? data : (isObj(data) ? [data] : []), rd = null;
      for (var i = 0; i < list.length; i++) {
        var vo = list[i];
        if (isObj(vo) && vo.requestClass === SENT_CLASS && vo.requestMethod === SENT_METHOD && (typeof vo.requestId !== 'number' || vo.requestId === id) && isObj(vo.responseData)) { rd = vo.responseData; break; }
      }
      var out;
      // Không có phản hồi của đúng lời gọi (rd null): LỖI cho cả hai loại yêu cầu. Phiên chết thường trả 200 kèm phản hồi khác: nếu coi đó là «người không có AW»
      // thì mọi phiếu thành rỗng, trinh sát không bao giờ nghỉ / tải lại trang, và Monitor sẽ hiểu sai là mọi người ngừng hoạt động.
      if (rd === null) return { ok: false, kind: 'no_aw' };
      if (target && target.pl === true) {
        out = Sched.playerSheet(rd, target.o, t, Relay.fnv1a);       // có phản hồi nhưng không pha nào nhận KP => phiếu na 0 (người không có AW): bình thường
        delete out.at;                          // giờ quét đi ở nút bảng (ts), KHÔNG nằm trong nội dung: phiếu không đổi thì mã băm không đổi và không bị ghi lại
      } else {
        out = Sched.slimBoard(rd);              // 0.1.3: bảng gọn (AWParse.parseDetail cho kết quả giống hệt bảng đủ)
        if (out === null) return { ok: false, kind: 'bad_board' };
      }
      var enc = Relay.encodeBoard({ ts: t, rd: out });
      if (enc === null) return { ok: false, kind: 'bad_board' };
      return { ok: true, rd: out };
    }
    function sendOne(target) {
      var id = ++reqId;
      var json = JSON.stringify([{ __class__: 'ServerRequestVO', requestData: target.pl === true ? [target.o] : [target.o, target.b], requestClass: SENT_CLASS, requestMethod: SENT_METHOD, requestId: id }]);
      var sig = Core.md5hex(key + Core.SALTS[0] + json).slice(0, 10);
      addSig(sig);
      var text = sig + json, n = text.length, codes = [], i;
      for (i = 0; i < n; i++) codes.push(text.charCodeAt(i) & 127); // toàn ASCII
      var t0 = now(), done = false;
      logEv('send', { key: target.key, id: id });
      function finish(outcome, x) {
        if (done) return;
        done = true;
        var res;
        if (outcome === 'load') res = interpret(x, id, now(), target);
        else res = { ok: false, kind: outcome === 'error' ? 'network' : outcome };
        core.done(target.key, res);
        if (res.ok) {
          if (core.hasItem(target.key)) boards[target.key] = { ts: now(), rd: res.rd }; // mục đã rời want trong lúc yêu cầu bay thì bỏ
          logEv('ok', { key: target.key, ms: now() - t0 });
          flushBoards();
        } else { logEv('err', { key: target.key, kind: res.kind }); conLog('lỗi ' + res.kind + ' (' + target.key + ')'); }
        afterState();
        kick(0);
      }
      var xhr;
      try {
        xhr = new env.win.XMLHttpRequest();
        xhr.open('POST', gateway);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.setRequestHeader('X-Requested-With', 'ElvenarHaxeClient');
        xhr.setRequestHeader('Os-Type', 'browser');
        try { xhr.timeout = TIMEOUT_MS; } catch (e) { /* bỏ qua */ }
        xhr.addEventListener('load', function () { finish('load', xhr); });
        xhr.addEventListener('error', function () { finish('error', xhr); });
        xhr.addEventListener('abort', function () { finish('abort', xhr); });
        xhr.addEventListener('timeout', function () { finish('timeout', xhr); });
      } catch (e0) { finish('error', null); return; }
      var makers = [
        function () { var u = new Uint8Array(n); for (var j = 0; j < n; j++) u[j] = codes[j]; return u.buffer; },
        function () { var u = new env.win.Uint8Array(n); for (var j = 0; j < n; j++) u[j] = codes[j]; return u.buffer; }
      ];
      var ok = false;
      for (i = 0; i < makers.length && !ok; i++) {
        try { xhr.send(makers[i]()); ok = true; } catch (e5) { /* thử cách sau; chỉ khi send NÉM LỖI ĐỒNG BỘ (chưa gửi gì) */ }
      }
      if (!ok) finish('error', xhr);
    }

    // ---------------------------------------------------------------- 0.1.4: want cuối sống qua tải lại trang + cảnh báo Telegram «Monitor im lặng»
    // Want cuối (ts + chuỗi s + mã băm mã phòng) lưu ở khóa GM KEY_LASTWANT mỗi khi nhận want hợp lệ; lần khởi động sau (kênh nối chưa trả lời, hoặc Monitor im nên want vẫn là bản cũ) nạp lại ngay để QUÉT TIẾP.
    function readJson(k) { try { var v = env.GM_getValue(k, null); if (typeof v === 'string') v = JSON.parse(v); return isObj(v) ? v : null; } catch (e) { return null; } }
    function writeJson(k, o) { try { env.GM_setValue(k, JSON.stringify(o)); return true; } catch (e) { lastError = scrub(errText(e)); return false; } }
    function roomTag() { var r = readStr(KEY_ROOM); return r ? String(Relay.fnv1a(r)) : ''; }
    function saveWant(v) {
      if (!isObj(v) || !isNum(v.ts) || typeof v.s !== 'string') return;
      var cur = readJson(KEY_LASTWANT), tag = roomTag();
      if (cur && cur.ts === v.ts && cur.r === tag && cur.s === v.s) return;
      writeJson(KEY_LASTWANT, { ts: v.ts, s: v.s, r: tag });
    }
    function restoreWant() {
      var o = readJson(KEY_LASTWANT);
      if (!o || !isNum(o.ts) || typeof o.s !== 'string' || o.r !== roomTag()) return false;
      var node = { ts: o.ts, s: o.s };
      if (now() - o.ts > core.getState().staleCfg.maxHours * 3600000) return false;     // quá hạn quét tiếp: bỏ
      if (!Sched.parseWant(node).ok) return false;
      logEv('want_restore', { age: Math.round((now() - o.ts) / 1000) });
      handleWant(node, true);
      return true;
    }

    // ---- cảnh báo Telegram (chỉ trinh sát số 0; một tab giữ khóa GM; trạng thái đã gửi lưu GM; máy trạng thái thuần ở AWScoutCore.createWatch)
    var wdog = null, tgBusy = false, tgBusySince = 0, tgT = null, tgConfT = null, tgStats = { sent: 0, fail: 0, last: null, lastKind: null, lastErr: null };
    var tabId = 'T' + (++TAB_SEQ) + '_' + now().toString(36) + '_' + Math.floor(((typeof env.random === 'function' ? env.random : Math.random)()) * 1e9).toString(36);
    function tgActive() { return tg !== null && wdog !== null && scoutIdx === 0 && mode === 'running' && !stopped && core !== null && lead; }   // 0.1.6: chỉ tab giữ khóa một-tab mới xét cảnh báo

    // ---------------------------------------------------------------- 0.1.6 (C74, audit V4): KHÓA MỘT TAB cho việc gửi yêu cầu game
    // Mỗi hồ sơ trình duyệt chỉ MỘT tab Scout được gửi yêu cầu game, ghi nút `scout` / bảng lên kênh nối và gửi cảnh báo Telegram; tab khác ĐỨNG YÊN và ghi rõ trên dải báo.
    // Khóa GM KEY_REQLOCK = { id: mã tab, gen: mã lần nạp trang, at: giờ làm mới }. Tab giữ khóa làm mới mỗi REQ_POLL_MS; khóa không được làm mới quá REQ_LOCK_MS thì tab khác được nhận.
    // Mã tab nằm trong sessionStorage của trang nên sống qua lần tải lại: trang vừa tải lại nhận lại khóa của chính nó ngay. Tab «nhân bản» (mang cùng mã tab) ghi gen mới:
    // tab gốc thấy gen khác thì nhường. TRƯỚC MỖI LẦN GỬI đều đọc lại khóa (holdsLock), nên hai tab giành khóa cùng lúc cũng chỉ chồng nhau tối đa một yêu cầu.
    // Trần yêu cầu mỗi giờ vẫn đếm trong bộ nhớ của từng tab: ngay sau khi đổi tab giữ khóa, tab mới đếm lại từ 0 (chỉ một tab gửi tại một thời điểm nên sàn 1 giây vẫn giữ).
    var reqGen = tabId, reqTab = tabId;
    // Chỉ gọi lúc BẬT (boot): script đang tắt thì không đụng gì tới trang, kể cả sessionStorage
    function initTabKey() {
      var ss = null, k = null;
      try { ss = env.win && env.win.sessionStorage; } catch (e) { ss = null; }
      try { if (ss) { k = ss.getItem(TAB_KEY); if (typeof k !== 'string' || !/^[A-Za-z0-9_]{6,60}$/.test(k)) k = null; } } catch (e1) { k = null; }
      if (k === null) { k = tabId; try { if (ss) ss.setItem(TAB_KEY, k); } catch (e2) { /* bỏ qua */ } }
      reqTab = k;
    }
    var lead = false, leadT = null, leadReadyAt = 0, pendingEnter = null;
    function lockLive(lk, t) { return !!lk && typeof lk.id === 'string' && isNum(lk.at) && lk.at > 0 && t - lk.at < REQ_LOCK_MS && lk.at - t < REQ_LOCK_MS; }   // khóa tương lai do lệch giờ không giữ mãi
    function lockMine(lk) { return !!lk && lk.id === reqTab && lk.gen === reqGen; }
    function writeLock(t) { return writeJson(KEY_REQLOCK, { id: reqTab, gen: reqGen, at: t }); }
    function loseLead(why) {
      if (!lead) return;
      lead = false;
      logEv('lock_lost', { why: why }); conLog('nhường quyền gửi yêu cầu game cho tab khác (' + why + '): tab này đứng yên');
      refreshBanner();
    }
    // true khi tab này ĐANG giữ khóa (đọc lại kho GM mỗi lần hỏi). Thấy khóa không còn là của mình thì tự chuyển sang đứng yên.
    function holdsLock() {
      if (!lead) return false;
      var lk = readJson(KEY_REQLOCK);
      if (lockMine(lk)) return true;
      // Cùng mã tab nhưng khác gen: một tab NHÂN BẢN (chép cả sessionStorage) đã nhận khóa. Tab này lấy mã tab mới để từ nay hai tab không còn trùng mã, rồi nhường.
      if (lk && lk.id === reqTab) { reqTab = 'D' + reqGen; try { var ss = env.win && env.win.sessionStorage; if (ss) ss.setItem(TAB_KEY, reqTab); } catch (e) { /* bỏ qua */ } }
      loseLead('khóa đã thuộc tab khác');
      return false;
    }
    // atBoot = lần thử ĐẦU TIÊN của trang vừa nạp: chỉ lúc này khóa mang đúng mã tab của mình (lần nạp trước của chính tab này, đã chết) mới được nhận lại ngay.
    // Các lần thử sau, khóa còn sống của bất kỳ ai (kể cả tab nhân bản cùng mã) đều phải chờ hết hạn.
    function tryLead(atBoot) {
      var t = now(), lk = readJson(KEY_REQLOCK);
      if (lockLive(lk, t) && !(atBoot === true && lk.id === reqTab)) return false;        // tab khác đang giữ và còn sống
      if (!writeLock(t)) return false;
      lead = true; leadReadyAt = t + REQ_CONFIRM_MS;
      logEv('lock_got', null);
      return true;
    }
    // Vừa nhận được khóa: chạy bước khởi động đang chờ (nếu có); đang chạy dở thì ghi lại nhịp tim, bảng và quét tiếp.
    function onLead() {
      if (pendingEnter !== null) { var f = pendingEnter; pendingEnter = null; f(); return; }
      if (mode === 'running' || mode === 'need_login') { publishScout(); flushBoards(); kick(0); scheduleWatch(WATCH_MS); }
    }
    function whenLead(fn) {
      if (lead && holdsLock()) { fn(); return; }
      pendingEnter = fn; mode = 'standby';
      logEv('standby', null); conLog('một tab khác đang giữ quyền gửi yêu cầu game: tab này đứng yên');
      refreshBanner();
    }
    var leadTries = 0;
    function leadTick() {
      leadT = null;
      if (stopped || mode === 'refused') return;          // tab bị từ chối không tham gia khóa
      try {
        if (lead) { if (holdsLock()) writeLock(now()); }
        else if (tryLead(leadTries === 0)) onLead();
        leadTries++;
      } catch (e) { lastError = scrub(errText(e)); }
      refreshBanner();
      leadT = setT(leadTick, REQ_POLL_MS);
    }
    // Tắt trinh sát: trả khóa ngay (at = 0) để tab khác nhận được liền, không phải chờ hết hạn
    function releaseLock() {
      if (!lead) return;
      lead = false;
      try { if (lockMine(readJson(KEY_REQLOCK))) writeJson(KEY_REQLOCK, { id: reqTab, gen: reqGen, at: 0 }); } catch (e) { /* bỏ qua */ }
    }
    function tgStatusText() {
      if (tg === null) return 'chưa có cấu hình Telegram (bản này chưa nhúng token / chat): BỎ QUA cảnh báo «Monitor im lặng», vẫn quét bình thường';
      if (scoutIdx !== 0) return 'có cấu hình, nhưng đây là trinh sát số ' + scoutIdx + ': chỉ trinh sát số 0 gửi cảnh báo';
      return 'bật | đã gửi ' + tgStats.sent + ', lỗi ' + tgStats.fail + (tgStats.last ? ' | tin gần nhất: ' + tgStats.lastKind + ' lúc ' + clock(tgStats.last) : '') + (tgStats.lastErr ? ' | lỗi gần nhất: ' + tgStats.lastErr : '');
    }
    function tgInfo() { return { configured: tg !== null, active: tgActive(), sent: tgStats.sent, fail: tgStats.fail, last: tgStats.last, lastKind: tgStats.lastKind, lastErr: tgStats.lastErr, tab: tabId }; }
    function loadWatchState() { wdog.load(readJson(KEY_TGSTATE)); }
    function saveWatchState() { writeJson(KEY_TGSTATE, wdog.snapshot()); }
    function claimLock() {
      var t = now(), lk = readJson(KEY_TGLOCK);
      if (lk && lk.id !== tabId && isNum(lk.at) && t - lk.at < TG_LOCK_MS && lk.at - t < TG_LOCK_MS) return false;     // tab khác đang giữ (khóa tương lai do lệch giờ không giữ mãi)
      return writeJson(KEY_TGLOCK, { id: tabId, at: t });
    }
    function scheduleWatch(ms) {
      if (stopped || tg === null || wdog === null) return;
      if (tgT !== null) clearT(tgT);
      tgT = setT(watchTick, ms);
    }
    function watchTick() {
      tgT = null;
      if (stopped) return;
      try { watchStep(); } catch (e) { lastError = scrub(errText(e)); tgBusy = false; }
      scheduleWatch(WATCH_MS);
    }
    function watchStep() {
      if (!tgActive()) return;
      var t = now();
      if (tgBusy && t - tgBusySince > 2 * TG_TIMEOUT_MS) tgBusy = false;       // chống kẹt nếu GM không bao giờ gọi lại
      if (tgBusy) return;
      var st = core.getState();
      if (!isNum(st.wantTs)) return;
      loadWatchState();
      var before = JSON.stringify(wdog.snapshot()), m = wdog.step(t, st.wantTs);
      if (!m) { if (JSON.stringify(wdog.snapshot()) !== before) saveWatchState(); return; }
      if (!claimLock()) return;                            // có tin cần gửi: CHƯA ghi gì (mỗi lần xét đều nạp lại trạng thái từ GM) cho tới khi giữ được khóa tab
      tgBusy = true; tgBusySince = t;
      if (tgConfT !== null) clearT(tgConfT);
      tgConfT = setT(confirmSend, TG_CONFIRM_MS + Math.floor(((typeof env.random === 'function' ? env.random : Math.random)()) * TG_CONFIRM_MS));
    }
    function confirmSend() {
      tgConfT = null;
      try {
        var lk = readJson(KEY_TGLOCK);
        if (stopped || !tgActive() || !lk || lk.id !== tabId) { tgBusy = false; return; }      // tab khác giành được khóa sau tab này: nhường
        loadWatchState();
        var m = wdog.step(now(), core.getState().wantTs);
        if (!m) { saveWatchState(); tgBusy = false; return; }
        saveWatchState();                                   // pend.nextAt = «đang bay»: tab khác đọc thấy sẽ không gửi trùng
        tgSend(m);
      } catch (e) { tgBusy = false; lastError = scrub(errText(e)); }
    }
    function tgSend(m) {
      var p = { chat_id: tg.chatId, text: m.text, parse_mode: 'HTML', disable_web_page_preview: true, disable_notification: m.sound !== true };
      if (tg.topicId !== null && tg.topicId !== undefined && tg.topicId !== '') p.message_thread_id = tg.topicId;
      var done = false, t0 = now();
      function fin(ok, why, waitMs) {
        if (done) return;
        done = true; tgBusy = false;
        try {
          loadWatchState();
          var t = now();
          if (ok) { wdog.sent(m.kind, t); tgStats.sent++; tgStats.last = t; tgStats.lastKind = m.kind; tgStats.lastErr = null; logEv('tg_sent', { kind: m.kind, ms: t - t0 }); }
          else { var r = wdog.failed(m.kind, t, waitMs); tgStats.fail++; tgStats.lastErr = why; logEv('tg_err', { kind: m.kind, why: why, r: r }); conLog('cảnh báo Telegram lỗi: ' + why + ' (' + m.kind + ')'); }
          saveWatchState();
        } catch (e) { lastError = scrub(errText(e)); }
      }
      try {
        env.GM_xmlhttpRequest({
          method: 'POST', url: 'https://api.telegram.org/bot' + tg.token + '/sendMessage', headers: { 'Content-Type': 'application/json' }, data: JSON.stringify(p), timeout: TG_TIMEOUT_MS,
          onload: function (r) {
            var j = null;
            try { j = JSON.parse(r && r.responseText); } catch (e) { j = null; }
            if (r && r.status === 200 && j && j.ok === true) fin(true);
            else fin(false, 'http_' + (r && isNum(r.status) ? r.status : 0), j && j.parameters && isNum(j.parameters.retry_after) ? Math.min(3600000, j.parameters.retry_after * 1000) : 0);
          },
          onerror: function () { fin(false, 'network'); }, ontimeout: function () { fin(false, 'timeout'); }, onabort: function () { fin(false, 'abort'); }
        });
      } catch (e2) { fin(false, 'throw'); }
    }

    // ---------------------------------------------------------------- khởi động
    function handleWant(v, fromStore) {
      if (stopped || !core) return;
      var info = core.setWant(v);
      if (info.ok && fromStore !== true) { try { saveWant(v); } catch (e) { lastError = scrub(errText(e)); } }
      assignGroups();
      pruneBoards();
      logEv('want', { ok: !!info.ok, reason: info.reason || null, n: core.keys().length, dropped: info.dropped || 0, store: fromStore === true });
      afterState();
      kick(0);
      if (fromStore !== true) scheduleWatch(0);             // want mới (kể cả «Monitor gửi việc lại»): xét cảnh báo ngay
    }
    function onWant(v) { handleWant(v, false); }
    function enterRunning() {
      mode = 'running';
      var err = connectRelay();
      if (err) { mode = 'need_config'; reason = err; logEv('need_config', null); conLog('chưa chạy: ' + err); refreshBanner(); return; }
      restoreWant();                                   // 0.1.4: want cuối đã lưu (nếu còn trong hạn) quét tiếp ngay, không chờ kênh nối
      wantLst = client.listen('want', onWant);
      logEv('running', { src: gatewaySource });
      conLog('đã khởi động (nguồn cổng: ' + gatewaySource + ')');
      afterState(); startHeartbeat(); kick(0); scheduleWatch(WATCH_MS);
    }
    function enterNeedLogin() {
      mode = 'need_login'; reason = 'không lấy được cổng game từ gameVars / script nội tuyến';
      core.setExternal('need_login');
      logEv('need_login', null); conLog('không thấy cổng game: need_login');
      var err = connectRelay();
      if (!err) { afterState(); startHeartbeat(); } else refreshBanner();
    }
    function enterRefused(why, hint) {
      mode = 'refused'; reason = why; refuseHint = hint || HINT_OFF;
      // Tab bị TỪ CHỐI không được giữ khóa một-tab và thôi giành khóa: nếu không, nó chặn một tab hợp lệ khác của cùng hồ sơ trình duyệt (tab đó đứng yên mãi). Worker tìm ra, ca K13.
      releaseLock(); pendingEnter = null;
      if (leadT !== null) { try { clearT(leadT); } catch (e) { /* bỏ qua */ } leadT = null; }
      logEv('refused', null); conLog('TỪ CHỐI: ' + why);
      refreshBanner();
    }
    var bootAt = now(), lateTries = 0;
    function acquire() {
      acqT = null;
      if (stopped) return;
      var rs = null; try { rs = env.doc && env.doc.readyState; } catch (e) { rs = null; }
      var parsed = rs === null || rs === undefined || rs === 'interactive' || rs === 'complete';
      if (parsed && resolveNow()) {
        var who = identify();                             // 0.1.6 (C74): nhận diện dương tính; không chắc thì từ chối
        identityScan = who.src;
        if (!who.ok) return enterRefused(who.why, who.hint);
        loginId = who.id;
        return whenLead(enterRunning);
      }
      if (parsed && (rs === 'complete' || rs === null || rs === undefined)) lateTries++;
      if (lateTries > 10 || now() - bootAt > 120000) return whenLead(enterNeedLogin);
      acqT = setT(acquire, 200);
    }
    function boot() {
      mode = 'starting';
      core = Sched.create({ now: now, random: env.random, index: scoutIdx, reloads: loadReloads(), persistReloads: persistReloads, stale: staleOpt });
      if (tg !== null) wdog = Sched.createWatch({ stale: staleOpt });
      measureLate();                                      // 0.1.6: đo TRƯỚC khi lớp chặn gỡ script khỏi trang
      installBlocker();
      initTabKey();
      // Trang ĐÓNG hoặc TẢI LẠI (pagehide): trả khóa một-tab ngay, để tab mở lại (mã tab mới) nhận việc liền thay vì chờ khóa cũ hết hạn 90 giây (bộ thử Tampermonkey thật bắt được:
      // đóng cửa sổ Scout rồi mở lại thì 50 giây đầu không quét). Không trả kịp (trình duyệt bị tắt đột ngột) thì tab sau chờ hết hạn như thường.
      try { if (env.win && typeof env.win.addEventListener === 'function') env.win.addEventListener('pagehide', function () { try { releaseLock(); } catch (e) { /* bỏ qua */ } }); } catch (eH) { /* bỏ qua */ }
      leadTick();                                         // 0.1.6: thử nhận khóa một-tab ngay (đồng bộ), rồi làm mới / thử lại theo nhịp
      ensureBanner(); refreshBanner();
      logEv('boot', { ver: VERSION, late: lateInfo.late }); conLog(lateInfo.late ? 'bật MUỘN (trang đã ở «' + (lateInfo.rs || '?') + '», ' + lateInfo.ext + ' script ngoài có sẵn): game có thể đang chạy ở trang này' : 'bật (game bị chặn ở trang này)');
      acquire();
    }

    // ---------------------------------------------------------------- dừng
    function stopAll(keepClient) {
      stopped = true;
      releaseLock();                                      // 0.1.6: trả khóa một-tab
      [tickT, hbT, retryT, acqT, leadT].forEach(function (h) { if (h !== null) { try { clearT(h); } catch (e) { /* bỏ qua */ } } });
      tickT = hbT = retryT = acqT = leadT = null;
      [tgT, tgConfT].forEach(function (h) { if (h !== null) { try { clearT(h); } catch (e) { /* bỏ qua */ } } });
      tgT = tgConfT = null;
      try { if (wantLst) wantLst.stop(); } catch (e2) { /* bỏ qua */ }
      try { if (client && keepClient !== true) client.stop(); } catch (e3) { /* bỏ qua */ }
    }

    // ---------------------------------------------------------------- menu
    function setupLine(k) { return readStr(k) ? 'đã đặt' : 'chưa đặt'; }
    function statusText() {
      var st = core ? core.getState() : null;
      var lines = ['AW Scout ' + VERSION, 'Bật: ' + (enabled ? 'CÓ' : 'KHÔNG (mặc định tắt)') + ' | chế độ: ' + (enabled ? mode : 'off'),
        'Địa chỉ Firebase: ' + setupLine(KEY_FB) + ' | mã phòng: ' + setupLine(KEY_ROOM)];
      if (enabled) {
        lines.push('Nguồn cổng game: ' + (gatewaySource || 'chưa lấy được') + ' | nhận diện tài khoản: ' + (identityScan || 'chưa xác định'));
        lines.push('Script ngoài đã chặn: sự kiện ' + blocked.event + ', theo dõi DOM ' + blocked.observer + ', chặn đặt src ' + blocked.setter + ', chặn lúc chèn ' + blocked.insertion);
        // 0.1.6 (C74): ba dòng mới. Không in mã tài khoản nào (bảng này hay được chụp gửi đi).
        lines.push('Tài khoản phụ được phép: ' + (allowCfg.allow.length ? allowCfg.allow.length + ' mã (nguồn: ' + (allowSrc === 'file' ? 'bản mồi' : 'bộ nhớ Tampermonkey') + ')' : 'CHƯA có danh sách') + ' | tài khoản đang đăng nhập: ' + (loginId !== null ? 'nằm trong danh sách' : (identityScan === 'user-id' ? 'đọc được mã nhưng bị từ chối' : 'chưa đọc được mã')));
        lines.push('Nạp script: ' + (lateInfo.late ? 'MUỘN (trang đã ở «' + (lateInfo.rs || '?') + '», ' + lateInfo.ext + ' script ngoài có sẵn): game CÓ THỂ đang chạy ở trang này, hãy tải lại trang' : 'đúng lúc (trước khi trang tải script của game)'));
        lines.push('Khóa một tab: ' + (lead ? 'tab này đang giữ quyền gửi yêu cầu game' : 'tab này KHÔNG giữ quyền gửi (tab khác đang giữ, hoặc chưa nhận được)'));
        if (reason) lines.push('Lý do: ' + reason);
      }
      if (st) {
        if (st.wantBad) lines.push('Nút want mới KHÔNG hợp lệ (' + st.wantBad.reason + ', ' + st.wantBad.n + ' lần, gần nhất ' + clock(st.wantBad.at) + '): đang giữ danh sách cuối và coi như Monitor im lặng');
        lines.push('Trạng thái: ' + st.state + ' | yêu cầu thành công ' + st.ok + ', lỗi ' + st.err + (st.errKind ? ' (gần nhất ' + st.errKind + ')' : '') + ' | số mục: ' + st.items);
        lines.push('Lần hỏi gần nhất: ' + (st.lastAskAt ? clock(st.lastAskAt) : '-') + (st.pauseUntil ? ' | nghỉ tới ' + clock(st.pauseUntil) + ' (' + st.pauseReason + ')' : '') + ' | tải lại trong 24 giờ: ' + st.reloads24h);
        lines.push('Số thứ tự trinh sát: ' + scoutIdx + ' (chia việc ' + st.shard.count + ') | bậc 2/1/0: ' + st.tiers.p2 + '/' + st.tiers.p1 + '/' + st.tiers.p0 + ' | yêu cầu 60 phút gần nhất: ' + st.rate + ' | trễ bậc 2: ' + st.lag.p2 + ' s, bậc 1: ' + st.lag.p1 + ' s');
        lines.push('Người cần quét: ' + st.plN + ' | mục có nhịp riêng: ' + st.eN);
        lines.push('Want: ' + st.wantMode + (isNum(st.wantAge) ? ' | tuổi ' + Math.round(st.wantAge / 60) + ' phút (ts ' + clock(st.wantTs) + ')' : '') + ' | want cũ hơn ' + st.staleCfg.staleMin + ' phút => stale (quét tiếp, bậc sát theo nhịp gần vùng), quá ' + st.staleCfg.maxHours + ' giờ => idle' + (st.state === 'stale' ? ' | ĐANG STALE: Monitor ngừng ghi want, quét tới ' + clock(st.staleUntil) : ''));
        lines.push('Cấu hình đang áp dụng: ' + JSON.stringify(st.cfg));
        lines.push('Đã ghi lên kênh nối: scout ' + pubStats.scoutOk + ' lần (lỗi ' + pubStats.scoutFail + '), bảng ' + pubStats.boardOk + ' (lỗi ' + pubStats.boardFail + ')');
      }
      if (enabled) lines.push('Cảnh báo Telegram (Monitor im lặng): ' + tgStatusText());
      if (lastError) lines.push('Lỗi nội bộ gần nhất: ' + lastError);
      return scrub(lines.join('\n'));
    }
    function exportLogJson() {
      var st = core ? core.getState() : null;
      return scrub(JSON.stringify({ ver: VERSION, exportedAt: now(), enabled: enabled, mode: enabled ? mode : 'off',
        counts: st ? { ok: st.ok, err: st.err, errKind: st.errKind, items: st.items, reloads24h: st.reloads24h } : null, blocked: blocked, pub: pubStats, events: logBuf }));
    }
    function doStatus() { var t = statusText(); env.alert(t); return t; }
    function doExport() {
      var json = exportLogJson();
      var blob = new env.Blob([json], { type: 'application/json' });
      var url = env.URL.createObjectURL(blob);
      var a = env.doc.createElement('a');
      a.href = url; a.download = 'aw_scout_' + stamp(new Date(now())) + '.json';
      (env.doc.body || env.doc.documentElement).appendChild(a);
      a.click();
      if (a.parentNode) a.parentNode.removeChild(a);
      setT(function () { try { env.URL.revokeObjectURL(url); } catch (e) { /* bỏ qua */ } }, 10000);
      return a.download;
    }
    function validFb(b) {
      try { return Relay.validateConfig({ request: function () { }, baseUrl: b, room: new Array(33).join('a'), allowLocal: allowLocal }).ok === true; } catch (e) { return false; }
    }
    function doSetFb() {
      var raw = env.prompt('AW Scout: nhập địa chỉ Firebase Realtime Database (dạng https://…firebaseio.com hoặc …firebasedatabase.app). Giá trị sẽ không được hiện lại.', '');
      if (raw === null || raw === undefined || String(raw).trim() === '') return { cancelled: 'prompt' };
      var b = String(raw).trim().replace(/\/+$/, '');
      if (!validFb(b)) { env.alert('AW Scout: địa chỉ Firebase KHÔNG hợp lệ (không lưu).'); return { refused: 'bad_fb' }; }
      try { env.GM_setValue(KEY_FB, b); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Scout: không ghi được địa chỉ Firebase.'); return { error: true }; }
      addSecret(b); var hm = /^https?:\/\/([^\/:]+)/i.exec(b); if (hm) addSecret(hm[1]);
      env.alert('AW Scout: địa chỉ Firebase: đã đặt. Tải lại trang để áp dụng.');
      return { set: true };
    }
    function doSetRoom() {
      var raw = env.prompt('AW Scout: nhập mã phòng (chuỗi 32–64 ký tự chữ, số, gạch). Giá trị sẽ không được hiện lại.', '');
      if (raw === null || raw === undefined || String(raw).trim() === '') return { cancelled: 'prompt' };
      var r = String(raw).trim();
      if (!ROOM_RE.test(r)) { env.alert('AW Scout: mã phòng KHÔNG hợp lệ (cần 32–64 ký tự chữ, số, gạch; không lưu).'); return { refused: 'bad_room' }; }
      try { env.GM_setValue(KEY_ROOM, r); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Scout: không ghi được mã phòng.'); return { error: true }; }
      addSecret(r);
      env.alert('AW Scout: mã phòng: đã đặt. Tải lại trang để áp dụng.');
      return { set: true };
    }
    function doSetTg() {
      var t = env.prompt('AW Scout: dán token bot Telegram (dùng chung bot với Monitor). Giá trị sẽ không được hiện lại.', '');
      if (t === null || t === undefined || String(t).trim() === '') return { cancelled: 'prompt' };
      var c = env.prompt('AW Scout: dán chat id (số, nhóm thì bắt đầu bằng -100).', '');
      if (c === null || c === undefined || String(c).trim() === '') return { cancelled: 'prompt' };
      var p = env.prompt('AW Scout: dán topic id (để trống nếu không dùng topic).', '');
      if (p === null || p === undefined) return { cancelled: 'prompt' };
      p = String(p).trim();
      var v = normTg({ token: String(t).trim(), chatId: String(c).trim(), topicId: p === '' ? null : p });
      if (v === null) { env.alert('AW Scout: cấu hình Telegram KHÔNG hợp lệ (không lưu).'); return { refused: 'bad_tg' }; }
      try { env.GM_setValue(KEY_TG, JSON.stringify(v)); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Scout: không ghi được cấu hình Telegram.'); return { error: true }; }
      addSecret(v.token); addSecret(v.chatId);
      env.alert('AW Scout: Telegram: đã đặt. Tải lại trang để áp dụng.' + (tgSrc === 'file' ? ' Lưu ý: bản đang cài có sẵn cấu hình trong file, cấu hình đó sẽ được dùng và ghi đè lại.' : ''));
      return { set: true };
    }
    function doSetIdx() {
      var raw = env.prompt('AW Scout: nhập SỐ THỨ TỰ trinh sát (0–7, mặc định 0). Chỉ cần khác 0 khi bạn chạy nhiều trinh sát chia việc (Monitor đặt cfg.shards > 1); mỗi trinh sát một số khác nhau.', '');
      if (raw === null || raw === undefined || String(raw).trim() === '') return { cancelled: 'prompt' };
      var r = String(raw).trim();
      if (!/^[0-7]$/.test(r)) { env.alert('AW Scout: số thứ tự KHÔNG hợp lệ (cần một số nguyên từ 0 tới 7; không lưu).'); return { refused: 'bad_idx' }; }
      try { env.GM_setValue(KEY_IDX, Number(r)); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Scout: không ghi được số thứ tự.'); return { error: true }; }
      env.alert('AW Scout: số thứ tự trinh sát: ' + r + '. Tải lại trang để áp dụng.');
      return { set: Number(r) };
    }
    // 0.1.6 (C74): đặt tay danh sách tài khoản phụ được phép (cho bản cài từ trang công khai, chưa từng cài bản mồi). Mã tài khoản chính (nếu đã biết từ bản mồi) không bao giờ được nhận;
    // danh sách có chứa chính tài khoản đang đăng nhập ở trang này thì hỏi lại một lần.
    function doSetAllow() {
      var cur = loginIdsIn(inlineTexts());
      var raw = env.prompt('AW Scout: nhập mã (id) của TÀI KHOẢN PHỤ được phép chạy trinh sát; nhiều mã thì cách nhau bằng dấu phẩy (tối đa ' + ALLOW_MAX + ' mã). KHÔNG nhập mã tài khoản chính.\n' +
        (cur.length === 1 ? 'Tài khoản đang đăng nhập ở trang này có mã: ' + cur[0] : 'Không đọc được mã tài khoản ở trang này.'), '');
      if (raw === null || raw === undefined || String(raw).trim() === '') return { cancelled: 'prompt' };
      var parts = String(raw).split(/[\s,;]+/).filter(function (x) { return x !== ''; });
      var v = normAllow({ allow: parts, main: allowCfg.main });
      if (v === null || v.allow.length === 0) { env.alert('AW Scout: danh sách KHÔNG hợp lệ (cần 1–' + ALLOW_MAX + ' mã là số nguyên dương, không gồm mã tài khoản chính; không lưu).'); return { refused: 'bad_allow' }; }
      if (cur.length === 1 && v.allow.indexOf(Number(cur[0])) >= 0) {
        if (!env.confirm('AW Scout: bạn sắp cho phép tài khoản ĐANG ĐĂNG NHẬP ở trang này (mã ' + cur[0] + ') chạy trinh sát. Chỉ đồng ý nếu đây là TÀI KHOẢN PHỤ, không phải tài khoản chính. Tiếp tục không?')) return { cancelled: 'confirm' };
      }
      try { env.GM_setValue(KEY_ALLOW, JSON.stringify(v)); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Scout: không ghi được danh sách tài khoản phụ.'); return { error: true }; }
      env.alert('AW Scout: tài khoản phụ được phép: đã đặt ' + v.allow.length + ' mã. Tải lại trang để áp dụng.' + (allowSrc === 'file' ? ' Lưu ý: bản đang cài có sẵn danh sách trong file, danh sách đó sẽ được dùng và ghi đè lại.' : ''));
      return { set: v.allow.length };
    }
    function doEnable() {
      var msg = 'AW Scout ' + VERSION + ' — BẬT TRINH SÁT\n\n' +
        'Khi bật, GAME SẼ KHÔNG CHẠY ở trang này (mọi script ngoài của trang bị chặn) cho tới khi bạn tắt.\n' +
        'Script sẽ tự gửi yêu cầu xem bảng đóng góp Ancient Wonder theo danh sách mà Monitor yêu cầu và ghi lên kênh nối.\n' +
        'CHỈ dùng ở trình duyệt hoặc hồ sơ của TÀI KHOẢN PHỤ (script chỉ chạy khi tài khoản đang đăng nhập nằm trong danh sách tài khoản phụ được phép; mọi trường hợp khác đều từ chối).\n' +
        'Tài khoản phụ được phép: ' + (allowCfg.allow.length ? 'đã đặt ' + allowCfg.allow.length + ' mã' : 'CHƯA đặt (cài bản mồi của AW Scout, hoặc menu «Đặt tài khoản phụ được phép»)') + '\n' +
        'Địa chỉ Firebase: ' + setupLine(KEY_FB) + ' | mã phòng: ' + setupLine(KEY_ROOM) + '\n' +
        'Áp dụng sau khi tải lại trang; từ đó mỗi lần tải trang tự chạy. Bật không?';
      if (!env.confirm(scrub(msg))) return { cancelled: 'confirm' };
      try { env.GM_setValue(KEY_ON, true); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Scout: không ghi được thiết lập.'); return { error: true }; }
      env.alert('AW Scout: đã BẬT. Hãy TẢI LẠI TRANG để áp dụng.');
      return { on: true };
    }
    function doDisable() {
      try { env.GM_setValue(KEY_ON, false); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Scout: không ghi được thiết lập.'); return { error: true }; }
      var obj = { ts: now(), state: 'off', ok: 0, err: 0, errKind: '', ver: VERSION, seen: '{}', tiers: { p2: 0, p1: 0, p0: 0 }, lag: { p2: 0, p1: 0 }, rate: 0, cfg: core ? core.getState().cfg : Sched.normCfg(null) };
      var c = null;
      if (enabled && !stopped && client) { c = client; stopAll(true); } // dừng hỏi game ngay, giữ kênh nối đủ lâu để ghi `off`
      else {
        if (enabled && !stopped) stopAll();
        var fb = readStr(KEY_FB), room = readStr(KEY_ROOM);
        if (fb && room && typeof env.GM_xmlhttpRequest === 'function') {
          try { c = Relay.createClient({ request: env.GM_xmlhttpRequest, baseUrl: fb, room: room, allowLocal: allowLocal }); } catch (e2) { c = null; }
        }
      }
      if (c) { try { c.put(scoutNode, obj).then(function () { c.stop(); }, function () { c.stop(); }); } catch (e3) { try { c.stop(); } catch (e4) { /* bỏ qua */ } } }
      env.alert('AW Scout: đã TẮT. Tải lại trang để game chạy bình thường.');
      return { on: false, wroteOff: !!c };
    }

    try {
      env.GM_registerMenuCommand('Bật trinh sát', doEnable);
      env.GM_registerMenuCommand('Tắt trinh sát', doDisable);
      env.GM_registerMenuCommand('Đặt địa chỉ Firebase', doSetFb);
      env.GM_registerMenuCommand('Đặt mã phòng', doSetRoom);
      env.GM_registerMenuCommand('Đặt số thứ tự trinh sát', doSetIdx);
      env.GM_registerMenuCommand('Đặt Telegram (token, chat, topic)', doSetTg);
      env.GM_registerMenuCommand('Đặt tài khoản phụ được phép', doSetAllow);
      env.GM_registerMenuCommand('Trạng thái trinh sát', doStatus);
      env.GM_registerMenuCommand('Xuất nhật ký trinh sát', doExport);
    } catch (e) { lastError = scrub(errText(e)); }

    if (enabled) { try { boot(); } catch (eb) { lastError = scrub(errText(eb)); } }

    return {
      enabled: enabled, doEnable: doEnable, doDisable: doDisable, doSetFb: doSetFb, doSetRoom: doSetRoom, doSetIdx: doSetIdx, doSetTg: doSetTg, doSetAllow: doSetAllow, doStatus: doStatus, doExport: doExport,
      statusText: statusText, exportLog: exportLogJson, bannerText: function () { return scrub(bannerText()); }, stop: stopAll,
      getCoreState: function () { return core ? core.getState() : null; },
      getRelayState: function () { return client ? client.getState() : null; },
      getMem: function () { return { mode: mode, enabled: enabled, index: scoutIdx, node: scoutNode, hasGateway: gateway !== null, gatewaySource: gatewaySource, identity: identityScan, blocked: { event: blocked.event, observer: blocked.observer, setter: blocked.setter, insertion: blocked.insertion }, reqId: reqId, boards: Object.keys(boards).length, hasClient: client !== null, pub: pubStats, tg: tgInfo(),
        lead: lead, late: lateInfo.late, lateInfo: { rs: lateInfo.rs, ext: lateInfo.ext }, allowN: allowCfg.allow.length, allowSrc: allowSrc, hasMain: allowCfg.main !== null, loginOk: loginId !== null, reason: reason }; },
      getLastError: function () { return lastError; }
    };
  }

  return { start: start, VERSION: VERSION, KEY_ON: KEY_ON, KEY_FB: KEY_FB, KEY_ROOM: KEY_ROOM, KEY_RELOADS: KEY_RELOADS, KEY_IDX: KEY_IDX, KEY_TG: KEY_TG, KEY_LASTWANT: KEY_LASTWANT, KEY_STALE: KEY_STALE, KEY_TGSTATE: KEY_TGSTATE, KEY_TGLOCK: KEY_TGLOCK, normTg: normTg, BANNER_ID: BANNER_ID, ALLOW_LOCAL: ALLOW_LOCAL,
    KEY_ALLOW: KEY_ALLOW, KEY_REQLOCK: KEY_REQLOCK, TAB_KEY: TAB_KEY, REQ_LOCK_MS: REQ_LOCK_MS, REQ_POLL_MS: REQ_POLL_MS, REQ_CONFIRM_MS: REQ_CONFIRM_MS, ALLOW_MAX: ALLOW_MAX, loginIdsIn: loginIdsIn, normAllow: normAllow,
    gatewayOf: gatewayOf, b64decode: b64decode, resolveGateway: resolveGateway, gatewayValueIn: gatewayValueIn };
}());

(function () {
  try {
    if (typeof GM_setValue === 'function' && typeof GM_getValue === 'function' && typeof GM_registerMenuCommand === 'function' && typeof unsafeWindow !== 'undefined') {
      AWScoutMain.instance = AWScoutMain.start({
        GM_getValue: GM_getValue, GM_setValue: GM_setValue, GM_registerMenuCommand: GM_registerMenuCommand,
        GM_xmlhttpRequest: typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : undefined,
        win: unsafeWindow, doc: document, Blob: Blob, URL: URL, console: console,
        MutationObserver: typeof MutationObserver === 'function' ? MutationObserver : undefined,
        prompt: function (m, d) { return prompt(m, d); }, confirm: function (m) { return confirm(m); }, alert: function (m) { alert(m); },
        Core: AWRecorderCore, Relay: AWRelay, Sched: AWScoutCore,
        telegram: { token: typeof TELEGRAM_BOT_TOKEN !== 'undefined' ? TELEGRAM_BOT_TOKEN : null, chatId: typeof TELEGRAM_CHAT_ID !== 'undefined' ? TELEGRAM_CHAT_ID : null, topicId: typeof TELEGRAM_TOPIC_ID !== 'undefined' ? TELEGRAM_TOPIC_ID : null },   // 0.1.4: ba hằng do công cụ dựng bản cài nhúng; candidate để giữ chỗ
        ident: typeof AW_IDENT !== 'undefined' ? AW_IDENT : null       // 0.1.6 (C74): { allow, main } do bản mồi nhúng; candidate để null
      });
    }
  } catch (e) { /* Scout không được làm hỏng trang */ }
}());
