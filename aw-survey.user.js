// ==UserScript==
// @name         AW Survey
// @namespace    aw-sniping-monitor
// @version      0.2.3
// @updateURL    https://phusi319.github.io/elvenar-aw-scripts/aw-survey.user.js
// @downloadURL  https://phusi319.github.io/elvenar-aw-scripts/aw-survey.user.js
// @description  KHẢO SÁT cho tài khoản PHỤ (mặc định TẮT): khi bạn bật bằng menu Tampermonkey, trang game ở trình duyệt này KHÔNG chạy game; khi bạn bấm lệnh quét (hoặc bật "Tự quét", mặc định tắt), script tự hỏi bảng xếp hạng hội, thông tin hội và bảng Ancient Wonder của người chơi (chỉ yêu cầu đọc, nhịp chậm) rồi lưu dữ liệu gọn để bạn xuất file (tự quét tự lưu file vào thư mục tải về). Từ 0.2.0: sau mỗi lượt quét đầy đủ, NẾU bạn đã nhập địa chỉ Firebase và mã phòng trong menu, script ghi danh sách đề xuất và danh bạ tên lên Firebase của chính bạn; chưa nhập thì không gửi gì ra ngoài. Không dùng cho tài khoản chính.
// @match        https://*.elvenar.com/game*
// @run-at       document-start
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      firebaseio.com
// @connect      firebasedatabase.app
// ==/UserScript==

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

/* ===== cầu nối tên toàn cục ===== */
(function () { try { var g = typeof globalThis !== 'undefined' ? globalThis : null, s = typeof self !== 'undefined' ? self : null; if (!g || !s || g === s) return; ['AWParse', 'AWRelay'].forEach(function (n) { try { if (!g[n] && s[n]) g[n] = s[n]; else if (!s[n] && g[n]) s[n] = g[n]; } catch (e) { /* bỏ qua */ } }); } catch (e) { /* bỏ qua */ } }());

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

/* ===== cand.js ===== */
/**
 * AWCand - phần TÍNH thuần của bộ công cụ khảo sát: chuẩn hóa và gộp dữ liệu Survey, xếp hạng khóa KP, dự báo "sắp tới lúc ra tay",
 * dựng hai nút Firebase `cand` (đề xuất wishlist) và `dir` (danh bạ), sổ nhớ hoạt động của Survey. docs\SPEC_SURVEY_PUSH.md.
 * MỘT nguồn công thức cho: tools\survey_filter.js, tools\survey_rank.js, tools\wish_push.js (Node) và AW Survey từ 0.2.0 (trình duyệt).
 * PHẦN 1 và PHẦN 2 được chuyển NGUYÊN VĂN từ hai công cụ (gói C38, 2026-11-23); kết quả của các công cụ không đổi một byte.
 * Thuần: không fs, không process, không mạng, không giờ máy (trừ tham số now do nơi gọi đưa vào). Cần AWEngine, AWParse, AWRival.
 */
(function (root, factory) {
  'use strict';
  var E = null, P = null, RV = null;
  if (typeof module === 'object' && module && module.exports && typeof require === 'function') {
    E = require('./engine.js'); P = require('./parse.js'); RV = require('./rival.js');
  } else {
    E = (root && root.AWEngine) || null; P = (root && root.AWParse) || null; RV = (root && root.AWRival) || null;
  }
  var api = factory(E, P, RV);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.AWCand = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (E, P, RV) {
  'use strict';

  // ====================================================================================================================
  // PHẦN 1 - chuẩn hóa, gộp, bậc hoạt động (nguyên văn từ tools\survey_filter.js)
  // ====================================================================================================================
  const SF = (function () {
    const DAY_MS = 86400000;

    class ToolError extends Error {
      // showUsage: có in kèm cách dùng không (mặc định: có với mã 2)
      constructor(message, exitCode, showUsage) { super(message); this.name = 'ToolError'; this.exitCode = exitCode; this.showUsage = showUsage === undefined ? exitCode === 2 : showUsage; }
    }
    const paramError = (m) => new ToolError(m, 2);
    const inputError = (m) => new ToolError(m, 1);

    const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
    const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

    function parseExportedAt(x, label) {
      if (isNum(x)) return x;
      if (typeof x === 'string' && x.trim() !== '') {
        const t = Date.parse(x);
        if (Number.isFinite(t)) return t;
      }
      throw inputError(label + ': thiếu hoặc sai exportedAt');
    }

    function normAw(a, where) {
      if (!Array.isArray(a) || a.length < 9) throw inputError(where + ': AW phải là mảng ít nhất 9 phần tử');
      const [base, level, Q, T, ownerKp, ownerPos, rows, chests, empty, others, favRaw, rwRaw, oidRaw] = a;
      const fav = favRaw === 1 || favRaw === true; // AW Survey 0.1.1: chủ nhà đánh dấu yêu thích; file của 0.1.0 không có phần tử này (coi như không)
      // AW Survey 0.1.2: rw = giá trị KP của rương từng hạng (hạng 1 trước), oid = id người chơi song song với others. File cũ không có: null.
      // rw, oid và favKnown (phần tử thứ 11 là 0/1 thật, không phải null/thiếu) chỉ được mang theo cho công cụ xếp hạng (tools\survey_rank.js); công cụ lọc không dùng, nên đầu ra của nó không đổi.
      const rw = Array.isArray(rwRaw) ? rwRaw.map((v) => (isNum(v) ? v : 0)) : null;
      const oid = Array.isArray(oidRaw) ? oidRaw.map((v) => (isNum(v) ? v : null)) : null;
      if (typeof base !== 'string' || base === '') throw inputError(where + ': base AW không hợp lệ');
      if (level !== null && !isNum(level)) throw inputError(where + ': level phải là số hoặc null');
      const nums = { Q, T, ownerKp, ownerPos, rows, chests, empty };
      for (const k of Object.keys(nums)) if (!isNum(nums[k])) throw inputError(where + ': ' + k + ' phải là số');
      // hasFlag: AW này có mang phần tử thứ 11 (file từ 0.1.1); 0.1.0 thì không
      return { base, level, Q, T, ownerKp, ownerPos, rows, chests, empty, others: Array.isArray(others) ? others.slice() : [], fav, hasFlag: a.length >= 11, favKnown: favRaw === 0 || favRaw === 1 || favRaw === true || favRaw === false, rw, oid };
    }

    // Kiểm và chuẩn hóa một file xuất đã đọc thành đối tượng. label = tên file để báo lỗi.
    function validateExport(obj, label) {
      if (!isObj(obj)) throw inputError(label + ': không phải đối tượng JSON');
      if (obj.tool !== 'AW Survey') throw inputError(label + ': không phải file của AW Survey (tool = ' + JSON.stringify(obj.tool) + ')');
      if (obj.v !== 1) throw inputError(label + ': sai phiên bản dữ liệu v = ' + JSON.stringify(obj.v) + ' (công cụ này chỉ đọc v = 1)');
      if (!isObj(obj.players)) throw inputError(label + ': thiếu players');
      const exportedAt = parseExportedAt(obj.exportedAt, label);
      const guilds = {};
      if (obj.guilds !== undefined && obj.guilds !== null) {
        if (!isObj(obj.guilds)) throw inputError(label + ': guilds phải là đối tượng');
        for (const gid of Object.keys(obj.guilds)) {
          const g = obj.guilds[gid];
          if (!isObj(g)) throw inputError(label + ': guilds[' + gid + '] không hợp lệ');
          guilds[gid] = { n: typeof g.n === 'string' ? g.n : '', r: isNum(g.r) ? g.r : null, p: isNum(g.p) ? g.p : null, m: isNum(g.m) ? g.m : null, ts: isNum(g.ts) ? g.ts : 0 };
        }
      }
      const players = {};
      for (const id of Object.keys(obj.players)) {
        const p = obj.players[id];
        const where = label + ': người ' + id;
        if (!isObj(p)) throw inputError(where + ' không hợp lệ');
        const g = p.g === undefined || p.g === null || p.g === false || p.g === '' ? '' : String(p.g);
        const pts = [];
        if (p.pts !== undefined && p.pts !== null) {
          if (!Array.isArray(p.pts)) throw inputError(where + ': pts phải là mảng');
          p.pts.forEach((r, i) => {
            if (!Array.isArray(r) || !isNum(r[0]) || !isNum(r[1])) throw inputError(where + ': pts[' + i + '] phải là mảng [ts, score, online, hạng] với ts, score là số');
            pts.push({ ts: r[0], score: r[1], online: r[2] === 1 || r[2] === true ? 1 : 0, rank: isNum(r[3]) ? r[3] : null });
          });
        }
        const aw = [];
        if (p.aw !== undefined && p.aw !== null) {
          if (!Array.isArray(p.aw)) throw inputError(where + ': aw phải là mảng');
          p.aw.forEach((im, i) => {
            if (!isObj(im) || !isNum(im.ts) || !Array.isArray(im.list)) throw inputError(where + ': aw[' + i + '] phải có ts (số) và list (mảng)');
            aw.push({ ts: im.ts, kl: im.kl === undefined ? null : im.kl, list: im.list.map((a, j) => normAw(a, where + ' aw[' + i + '].list[' + j + ']')) });
          });
        }
        players[id] = { n: typeof p.n === 'string' ? p.n : (p.n === undefined || p.n === null ? '' : String(p.n)), g, pts, aw };
      }
      return { exportedAt, guilds, players };
    }

    // ---------------------------------------------------------------- gộp

    const byTs = (a, b) => a.ts - b.ts;

    // exports: mảng kết quả của validateExport theo thứ tự đối số. File mới hơn (exportedAt lớn hơn; hòa thì đứng sau) thắng khi trùng ts / tên / hội.
    function mergeExports(exports) {
      const order = exports.map((e, i) => ({ e, i })).sort((a, b) => a.e.exportedAt - b.e.exportedAt || a.i - b.i).map((x) => x.e);
      const acc = {}; // id -> {n, g, pts: Map, aw: Map}
      const guilds = {};
      for (const ex of order) {
        for (const gid of Object.keys(ex.guilds)) {
          const g = ex.guilds[gid];
          if (!guilds[gid] || g.ts >= guilds[gid].ts) guilds[gid] = g;
        }
        for (const id of Object.keys(ex.players)) {
          const p = ex.players[id];
          const a = acc[id] || (acc[id] = { n: '', g: '', pts: new Map(), aw: new Map() });
          // file "slim" có thể không mang tên / hội: giá trị rỗng không được xóa giá trị đã có (file đầy đủ hơn)
          if (p.n !== '' || a.n === '') a.n = p.n;
          if (p.g !== '' || a.g === '') a.g = p.g;
          for (const r of p.pts) a.pts.set(r.ts, r);
          for (const im of p.aw) a.aw.set(im.ts, im);
        }
      }
      const players = {};
      for (const id of Object.keys(acc)) {
        const a = acc[id];
        players[id] = { id, n: a.n, g: a.g, pts: Array.from(a.pts.values()).sort(byTs), aw: Array.from(a.aw.values()).sort(byTs) };
      }
      const exportedAt = order.reduce((m, e) => Math.max(m, e.exportedAt), -Infinity);
      return { players, guilds, exportedAt, fileCount: exports.length };
    }

    // ---------------------------------------------------------------- AW ứng viên

    function latestImage(player) { return player.aw.length ? player.aw[player.aw.length - 1] : null; }

    // AW ứng viên trên ảnh mới nhất.
    // Chế độ thường: Q >= minq và 1 <= ownerPos <= maxpos (ownerPos = 0: chủ chưa nạp, không đạt).
    // Chế độ --fav (opts.fav): phải là AW yêu thích (fav = 1), Q >= minq, và chỉ xét vị trí khi maxpos được đặt (maxpos null = không giới hạn, kể cả ownerPos = 0).
    function findCandidateAws(player, opts) {
      const im = latestImage(player);
      if (!im) return [];
      if (opts.fav) {
        return im.list.filter((a) => a.fav && a.Q >= opts.minq && (opts.maxpos === null || opts.maxpos === undefined || (a.ownerPos >= 1 && a.ownerPos <= opts.maxpos)));
      }
      return im.list.filter((a) => a.Q >= opts.minq && a.ownerPos >= 1 && a.ownerPos <= opts.maxpos);
    }

    // ---------------------------------------------------------------- thống kê AW yêu thích (trên ảnh mới nhất của mỗi người)

    // Có AW nào ở BẤT KỲ ảnh nào mang cờ yêu thích (phần tử thứ 11) không? Không có = mọi file đầu vào là của 0.1.0.
    function hasAnyFlagData(merged) {
      for (const id of Object.keys(merged.players)) for (const im of merged.players[id].aw) for (const a of im.list) if (a.hasFlag) return true;
      return false;
    }

    // Người có "dữ liệu cờ" = ảnh mới nhất có ít nhất một AW mang phần tử thứ 11.
    function favStats(merged) {
      const s = { playersWithImg: 0, withFlag: 0, noFlag: 0, withFav: 0, nFav: 0, qLow: 0, qMid: 0, qHigh: 0, pos1: 0, pos2: 0, pos3: 0, pos0: 0 };
      for (const id of Object.keys(merged.players)) {
        const im = latestImage(merged.players[id]);
        if (!im) continue;
        s.playersWithImg++;
        if (!im.list.some((a) => a.hasFlag)) { s.noFlag++; continue; }
        s.withFlag++;
        const favs = im.list.filter((a) => a.fav);
        if (favs.length) s.withFav++;
        for (const a of favs) {
          s.nFav++;
          if (a.Q < 500) s.qLow++; else if (a.Q < 1000) s.qMid++; else s.qHigh++;
          if (a.ownerPos >= 3) s.pos3++; else if (a.ownerPos === 2) s.pos2++; else if (a.ownerPos === 1) s.pos1++; else s.pos0++;
        }
      }
      return s;
    }

    // ---------------------------------------------------------------- bậc hoạt động

    const sameAw = (a, b) => a.ownerKp === b.ownerKp && a.level === b.level && a.Q === b.Q && a.T === b.T;

    function awByBase(img) {
      const m = new Map();
      for (const a of img.list) if (!m.has(a.base)) m.set(a.base, a);
      return m;
    }

    // So hai ảnh liền nhau. Trả {nap: [chuỗi], la: [chuỗi]}.
    // nap: ownerKp tăng, hoặc level tăng, hoặc Q đổi (cùng base). Lên cấp thì bảng điểm về 0 nên ownerKp giảm KÈM level tăng / Q đổi vẫn là nap.
    // ownerKp giảm mà level, Q không đổi: dữ liệu lạ, không tính nap, ghi vào "la".
    function comparePair(prev, cur) {
      const nap = [], la = [];
      const pm = awByBase(prev);
      for (const [base, b] of awByBase(cur)) {
        const a = pm.get(base);
        if (!a) continue;
        let up = false;
        if (a.level !== null && b.level !== null && b.level > a.level) { nap.push(base + ' cap ' + a.level + '>' + b.level); up = true; }
        if (b.Q !== a.Q) { nap.push(base + ' Q ' + a.Q + '>' + b.Q); up = true; }
        if (b.ownerKp > a.ownerKp) { nap.push(base + ' kp ' + a.ownerKp + '>' + b.ownerKp); up = true; }
        else if (b.ownerKp < a.ownerKp && !up) la.push(base + ' kp giam ' + a.ownerKp + '>' + b.ownerKp + ' khong doi cap');
      }
      return { nap, la };
    }

    // Hai ảnh có "không gì đổi" (ownerKp, level, Q, T của mọi AW; AW mới hoặc mất cũng là đổi) không?
    function imagesUnchanged(a, b) {
      const am = awByBase(a), bm = awByBase(b);
      if (am.size !== bm.size) return false;
      for (const [base, x] of am) { const y = bm.get(base); if (!y || !sameAw(x, y)) return false; }
      return true;
    }

    const fmtDays = (ms) => (ms / DAY_MS).toFixed(1);
    const clip = (arr, n) => arr.slice(0, n).join(', ') + (arr.length > n ? ' +' + (arr.length - n) : '');

    // Xếp bậc hoạt động của một người. days: số ngày của cửa sổ, tính lùi từ ts của ảnh aw mới nhất (không có ảnh thì từ dòng pts mới nhất).
    // Dòng pts mới hơn mốc (do lượt quét nhanh sau lượt đầy đủ) vẫn được tính. Trả {tier, evidence}.
    function classifyActivity(player, days) {
      const im = latestImage(player);
      const lastPts = player.pts.length ? player.pts[player.pts.length - 1] : null;
      const anchor = im ? im.ts : (lastPts ? lastPts.ts : null);
      if (anchor === null) return { tier: 'chua_ro', evidence: 'chua ro: khong co anh AW va khong co dong diem' };
      const span = days * DAY_MS;
      const start = anchor - span;
      const imgsW = player.aw.filter((x) => x.ts >= start && x.ts <= anchor);
      const ptsW = player.pts.filter((r) => r.ts >= start);

      const nap = [], la = [];
      for (let i = 1; i < imgsW.length; i++) { const c = comparePair(imgsW[i - 1], imgsW[i]); nap.push(...c.nap); la.push(...c.la); }
      const lastNote = la.length ? '; la: ' + clip(la, 2) : '';
      if (nap.length) return { tier: 'nap', evidence: 'nap: ' + clip(nap, 3) + lastNote };

      let changes = 0;
      for (let i = 1; i < ptsW.length; i++) if (ptsW[i].score !== ptsW[i - 1].score) changes++;
      const onlineN = ptsW.filter((r) => r.online === 1).length;
      if (changes > 0 || onlineN > 0) {
        const parts = [];
        if (changes > 0) { const net = ptsW[ptsW.length - 1].score - ptsW[0].score; parts.push('diem doi ' + changes + ' lan (net ' + (net > 0 ? '+' : '') + net + ')'); }
        if (onlineN > 0) parts.push('online ' + onlineN + ' lan');
        return { tier: 'choi', evidence: 'choi: ' + parts.join(', ') + lastNote };
      }

      // dung: hai ảnh cách nhau từ days ngày trở lên mà không gì đổi; điểm đứng yên và không trực tuyến suốt khoảng đó.
      if (im) {
        let older = null;
        for (const x of player.aw) if (x.ts <= im.ts - span) older = x;
        if (older) {
          let same = true;
          const between = player.aw.filter((x) => x.ts >= older.ts && x.ts <= im.ts);
          for (let i = 1; i < between.length && same; i++) if (!imagesUnchanged(between[i - 1], between[i])) same = false;
          const ptsR = player.pts.filter((r) => r.ts >= older.ts);
          const flat = ptsR.length >= 2 && ptsR.every((r) => r.score === ptsR[0].score && r.online !== 1);
          if (same && flat) return { tier: 'dung', evidence: 'dung: ' + between.length + ' anh cach ' + fmtDays(im.ts - older.ts) + ' ngay, aw va diem khong doi, khong online' + lastNote };
        }
      }
      const why = ['anh=' + player.aw.length, 'diem trong cua so=' + ptsW.length];
      if (im && player.aw.length >= 2) why.push('anh xa nhat cach ' + fmtDays(im.ts - player.aw[0].ts) + ' ngay');
      return { tier: 'chua_ro', evidence: 'chua ro: ' + why.join(', ') + lastNote };
    }

    function stamp(ms) {
      const d = new Date(ms);
      const p = (n) => String(n).padStart(2, '0');
      return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + '_' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds());
    }

    return {
      DAY_MS, ToolError, paramError, inputError, isObj, isNum, parseExportedAt, normAw, validateExport, byTs, mergeExports, latestImage, findCandidateAws,
      hasAnyFlagData, favStats, sameAw, awByBase, comparePair, imagesUnchanged, fmtDays, clip, classifyActivity, stamp
    };
  })();

  // ====================================================================================================================
  // PHẦN 2 - bảng, khóa KP, tốc độ, xếp hạng, dự báo (nguyên văn từ tools\survey_rank.js)
  // ====================================================================================================================
  const SR = (function () {
    const ToolError = SF.ToolError;
    const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

    const DAY_MS = 86400000;
    // C72 (audit C2): mã tài khoản chính và danh sách đối thủ không còn nằm trong mã; lấy giá trị HIỆN HÀNH của AWRival (AWRival.configure; trên Node tự nạp từ file riêng tư).
    // Chưa có cấu hình: mã tài khoản chính = 0 (không trùng người chơi nào: không loại được bảng tài khoản chính đã có mặt), danh sách đối thủ rỗng (không gắn được cờ đối thủ).
    const mainIdNow = () => (isNum(RV.MAIN_ID) ? RV.MAIN_ID : 0);
    const rivalIdsNow = () => RV.DEFAULT_RIVALS.map((r) => r.id);
    const DEFAULTS = { minGain: 0, maxX: Infinity, sort: 'gain', top: 30, sniperMin: 5, get mainId() { return mainIdNow(); }, days: 7, minq: 1000, maxpos: 2, active: 'aw',
      winGain: 10, minSpan: 6, sortWindow: 'khoa' };
    const ACTIVES = ['aw', 'nap', 'choi', 'off'];
    const SORT_WINDOWS = ['khoa', 'chan'];
    const SORTS = ['gain', 'roi', 'kpday'];
    const MIN_DAYS = 0.25; // sàn của "ngày ước tính" khi tính kp_moi_ngay

    // ---------------------------------------------------------------- bảng của một AW và số KP khóa

    const sumOf = (arr) => arr.reduce((s, v) => s + v, 0);

    // Dựng đầu vào cho AWEngine từ một AW đã chuẩn hóa (SF.validateExport). Tài khoản chính CHƯA có trên bảng (m = 0).
    //  - Chủ nhà KHÔNG chiếm hạng rương (AWParse.parseDetail: hàng rank -1 chỉ cộng vào T, không vào rows), nên không là đối thủ; KP của chủ nằm trong T nên R = Q - T đã trừ.
    //  - others (từ 0.1.2 tối đa 20 số theo ĐÚNG thứ tự hạng của game: phần tử i = hạng rương i + 1; không giả định độ dài) là các đối thủ. Bảng bị cắt khi
    //    số người đóng góp khác chủ (rows - 1 nếu ownerKp > 0) lớn hơn others.length; khi đó, hoặc khi tổng KP không khớp T, thêm các đối thủ "ẩn" (xem bên dưới).
    //    Đối thủ thêm vào chỉ làm absFloor xấu đi (chi phí vượt <= chi phí của người ngoài), nên x tính ra >= x thật: bảo toàn (an toàn khi nạp),
    //    nhưng có thể cao hơn mức tối thiểu. Dòng gắn khong_chac (xem biến uncertain). Số người đóng góp bị cắt `cut` được trả để dựng cột hang_hien_tai.
    // Trả { input, R, hidden (số đối thủ ẩn đã thêm), cut (số người đóng góp bị cắt), hiddenKp, unexplained (= H), uncertain, nOthers }.
    function boardInput(a) {
      const others = (Array.isArray(a.others) ? a.others : []).map((v) => (isNum(v) ? v : 0));
      const oid = Array.isArray(a.oid) ? a.oid : [];
      const R = Math.max(0, a.Q - a.T);
      const ownerRows = a.ownerKp > 0 ? 1 : 0;
      const cut = Math.max(0, a.rows - ownerRows - others.length);       // số người đóng góp bị cắt khỏi others
      const H = a.T - a.ownerKp - sumOf(others);                         // KP thuộc người chưa liệt kê (đúng 0 khi bảng đầy đủ)
      let hidden = 0, hiddenKp = 0;
      if (cut > 0) {
        // người bị cắt xếp SAU người cuối cùng trong others nên KP <= KP thấp nhất trong others; mô hình: mỗi người min(KP thấp nhất, H) (cận trên vì tổng thật = H)
        hidden = cut;
        const cap = others.length ? Math.min.apply(null, others) : Math.max(0, H);
        hiddenKp = Math.max(0, Math.min(cap, Math.max(0, H)));
      } else if (H > 0) {
        // số hàng khớp nhưng còn KP không giải thích được: coi như một người ẩn giữ TOÀN BỘ phần đó (đe dọa lớn nhất có thể)
        hidden = 1;
        hiddenKp = H;
      }
      // Không chắc khi bảng bị cắt (cut > 0) hoặc tổng KP không khớp T (H != 0 khi không bị cắt). Ghi chú: chi phí vượt của đối thủ không tăng khi KP của họ tăng,
      // nên nếu số hạng rương S <= others.length thì người ẩn (KP thấp hơn) thật ra không đổi được x; cờ vẫn được đặt vì chỉ là cảnh báo.
      const uncertain = cut > 0 || H !== 0;
      const rows = [];
      others.forEach((kp, i) => rows.push({ rank: i + 1, playerId: isNum(oid[i]) ? oid[i] : -(i + 1), name: '', kp }));
      for (let j = 0; j < hidden; j++) rows.push({ rank: others.length + j + 1, playerId: -1000 - j, name: '', kp: hiddenKp });
      const V = [0].concat((Array.isArray(a.rw) ? a.rw : []).map((v) => (isNum(v) ? v : 0)));
      const input = P.toEngineInput({ rows, V, R, me: null });
      return { input, R, hidden, cut, hiddenKp, unexplained: H, uncertain, nOthers: others.length, rows, V };
    }

    // Với mỗi hạng k: x_k = AWEngine.lockKp(input, k) (x nhỏ nhất trong 0..R khiến absFloor(x) <= k; null = không với tới được trong R). gain_k = V[k] - x_k.
    // Chọn theo đúng luật của lockNowOf trong src\rival.js (hàm đó không xuất ra): gain lớn nhất, hòa thì x nhỏ, rồi k nhỏ; chưa cọc nên idle = 0.
    // opts: { minGain, maxX, full }. Chỉ xét phương án có gain > minGain và x <= maxX. Không full thì cắt tỉa: duyệt k theo V giảm dần và dừng khi V[k] - 1 (x >= 1 vì m = 0)
    // không thể vượt minGain hoặc gain tốt nhất đang có; full = true tính đủ mọi hạng (để kiểm thử và so với RV.entry).
    // Trả { best: {k, x, gain}|null, table: mảng theo k (chỉ hạng đã tính; null = không khóa được), anyProfit }.
    function lockPlan(input, opts) {
      const S = input.V.length - 1;
      const order = [];
      for (let k = 1; k <= S; k++) order.push(k);
      order.sort((p, q) => (input.V[q] - input.V[p]) || (p - q));
      const table = new Array(S + 1).fill(null);
      let best = null, anyProfit = false;
      for (const k of order) {
        const v = input.V[k];
        if (!opts.full) {
          if (v - 1 <= opts.minGain) break;
          if (best !== null && v - 1 < best.gain) break;
        }
        const x = E.lockKp(input, k);
        if (x === null || x === undefined) continue;
        const gain = v - x;
        table[k] = { x, gain };
        if (!(gain > opts.minGain)) continue;
        anyProfit = true;
        if (x > opts.maxX) continue;
        if (best === null || gain > best.gain || (gain === best.gain && (x < best.x || (x === best.x && k < best.k)))) best = { k, x, gain };
      }
      return { best, table, anyProfit };
    }

    // ---------------------------------------------------------------- tốc độ (các ảnh của cùng người và cùng base)

    // Ghép theo base. Hai ảnh liền nhau:
    //  - cùng cấp: total = max(0, T2 - T1), owner = max(0, ownerKp2 - ownerKp1);
    //  - cấp tăng (hoặc Q đổi) = đã hoàn thành cấp: total = (Q1 - T1) + T2 (phần còn lại của cấp cũ + phần đã nạp ở cấp mới; nhảy hơn một cấp thì thiếu các cấp giữa = cận dưới),
    //    owner = ownerKp2 (cận dưới: phần KP của chủ ở cấp cũ không biết). Cấp GIẢM: dữ liệu lạ, bỏ cặp đó.
    // Tốc độ chia cho tổng thời gian các cặp được dùng. Trả { images, spanHours, levels, ownerPerDay, totalPerDay, estDays, lowerBound }.
    function speedOf(player, base, R) {
      const imgs = [];
      for (const im of player.aw) { const a = im.list.find((x) => x.base === base); if (a) imgs.push({ ts: im.ts, a }); }
      const out = { images: imgs.length, spanHours: null, levels: 0, ownerPerDay: null, totalPerDay: null, estDays: null, lowerBound: false };
      if (imgs.length < 2) return out;
      out.spanHours = (imgs[imgs.length - 1].ts - imgs[0].ts) / 3600000;
      let dTot = 0, dOwn = 0, usedMs = 0;
      for (let i = 1; i < imgs.length; i++) {
        const a = imgs[i - 1].a, b = imgs[i].a;
        const dt = imgs[i].ts - imgs[i - 1].ts;
        if (!(dt > 0)) continue;
        const known = a.level !== null && b.level !== null;
        if (known && b.level < a.level) continue;
        const leveled = (known && b.level > a.level) || b.Q !== a.Q;
        if (leveled) {
          const n = known && b.level > a.level ? b.level - a.level : 1;
          out.levels += n;
          if (n > 1 || !known) out.lowerBound = true;
          dTot += Math.max(0, a.Q - a.T) + b.T;
          dOwn += b.ownerKp;
        } else {
          dTot += Math.max(0, b.T - a.T);
          dOwn += Math.max(0, b.ownerKp - a.ownerKp);
        }
        usedMs += dt;
      }
      if (usedMs > 0) {
        out.ownerPerDay = dOwn / (usedMs / DAY_MS);
        out.totalPerDay = dTot / (usedMs / DAY_MS);
        out.estDays = out.totalPerDay > 0 ? R / out.totalPerDay : null;
      }
      return out;
    }

    // Bằng chứng chặt hơn bậc hoạt động: KP của chủ TĂNG ngay trên AW NÀY trong `days` ngày (tính lùi từ ảnh mới nhất của chính người đó, như classifyActivity).
    // Cặp ảnh liền nhau trong cửa sổ, cùng base: cùng cấp thì ownerKp tăng; đã lên cấp (cấp tăng hoặc Q đổi) thì ownerKp ở cấp mới > 0 (chủ đã nạp sau khi xong cấp).
    // Các cặp ảnh liền nhau của AW `base` trong cửa sổ `days` ngày (lùi từ ảnh mới nhất của người đó, như classifyActivity). Mỗi phần tử { a, b, leveled }:
    // leveled = AW đã xong một cấp giữa hai ảnh (cấp tăng, hoặc Q đổi).
    function windowPairs(player, base, days) {
      const last = latestImage(player);
      if (!last) return [];
      const start = last.ts - days * DAY_MS;
      const imgs = [];
      for (const im of player.aw) { if (im.ts < start || im.ts > last.ts) continue; const a = im.list.find((x) => x.base === base); if (a) imgs.push(a); }
      const out = [];
      for (let i = 1; i < imgs.length; i++) {
        const a = imgs[i - 1], b = imgs[i];
        out.push({ a, b, leveled: (a.level !== null && b.level !== null && b.level > a.level) || b.Q !== a.Q });
      }
      return out;
    }
    function ownerRoseOn(player, base, days) {
      return windowPairs(player, base, days).some((p) => (p.leveled ? p.b.ownerKp > 0 : p.b.ownerKp > p.a.ownerKp));
    }
    // Luật `--active aw`: trên CHÍNH AW này, KP của chủ tăng giữa hai ảnh (cùng cấp), hoặc cấp của AW tăng / Q đổi (đã xong một cấp), trong cửa sổ.
    function awActive(player, base, days) {
      return windowPairs(player, base, days).some((p) => p.leveled || p.b.ownerKp > p.a.ownerKp);
    }

    // Cột hang_hien_tai: người đang giữ từng rương, theo thứ tự hạng (others[i] / oid[i] là hạng i + 1), "hạng:id:kp" cách nhau dấu cách, đủ S = số hạng rương.
    // Hạng có người nhưng đã bị cắt khỏi others (bảng bị cắt): "hạng:?:?"; id không biết: "?"; slot trống (chưa ai nhận): "hạng:-:-". Chủ nhà không giữ rương nên không có mặt.
    function holdersText(a, cut) {
      const S = Array.isArray(a.rw) ? a.rw.length : 0;
      const n = a.others.length, oid = Array.isArray(a.oid) ? a.oid : [];
      const parts = [];
      for (let k = 1; k <= S; k++) {
        if (k <= n) parts.push(k + ':' + (isNum(oid[k - 1]) ? oid[k - 1] : '?') + ':' + (isNum(a.others[k - 1]) ? a.others[k - 1] : 0));
        else if (k <= n + cut) parts.push(k + ':?:?');
        else parts.push(k + ':-:-');
      }
      return parts.join(' ');
    }

    // ---------------------------------------------------------------- người đóng góp trên nhiều bảng (thợ săn)

    const latestImage = (p) => (p.aw.length ? p.aw[p.aw.length - 1] : null);

    // Duyệt ảnh MỚI NHẤT của mọi người, mọi AW có oid. Trả Map id -> { owners: Set(id chủ), boards, kp }. Bỏ tài khoản chính (không là đối thủ của chính nó).
    function contributorStats(merged, mainId) {
      const map = new Map();
      for (const pid of Object.keys(merged.players)) {
        const im = latestImage(merged.players[pid]);
        if (!im) continue;
        for (const a of im.list) {
          if (!Array.isArray(a.oid)) continue;
          const n = Math.min(a.oid.length, a.others.length);
          for (let i = 0; i < n; i++) {
            const id = a.oid[i];
            if (!isNum(id) || id <= 0 || id === mainId) continue;
            let s = map.get(id);
            if (!s) { s = { owners: new Set(), boards: 0, kp: 0 }; map.set(id, s); }
            s.owners.add(pid);
            s.boards++;
            s.kp += isNum(a.others[i]) ? a.others[i] : 0;
          }
        }
      }
      return map;
    }

    // ---------------------------------------------------------------- xếp hạng

    const f = (v, d) => (v === null || v === undefined || !Number.isFinite(v) ? '' : v.toFixed(d));
    function idCmp(a, b) {
      const x = Number(a), y = Number(b);
      if (Number.isFinite(x) && Number.isFinite(y) && x !== y) return x - y;
      return a < b ? -1 : a > b ? 1 : 0;
    }

    function hasAnyRw(merged) {
      for (const id of Object.keys(merged.players)) for (const im of merged.players[id].aw) for (const a of im.list) if (Array.isArray(a.rw)) return true;
      return false;
    }

    // Có AW nào vừa có rw vừa mang cờ yêu thích thật (phần tử thứ 11 là 0/1) không? Không có = không thể biết AW nào là yêu thích.
    function hasAnyFavData(merged) {
      for (const id of Object.keys(merged.players)) for (const im of merged.players[id].aw) for (const a of im.list) if (Array.isArray(a.rw) && a.favKnown) return true;
      return false;
    }

    // Tính toàn bộ trong bộ nhớ từ các file đã đọc (kết quả của SF.validateExport). Không ghi gì.
    // Trả { merged, rows, skipped, counts, contributors, stamp }. Không có rw ở bất kỳ AW nào: ném ToolError mã 2.
    function rankExports(exports, opts) {
      const merged = SF.mergeExports(exports);
      if (!hasAnyRw(merged)) {
        throw new ToolError('Không có dữ liệu rương (rw) trong các file đầu vào: chúng đến từ AW Survey trước 0.1.2, nên chưa biết giá trị KP của từng hạng rương. ' +
          'Hãy quét lại bằng AW Survey 0.1.2 trở lên rồi xuất file mới. Chưa ghi kết quả nào.', 2, false);
      }
      if (!opts.all && !hasAnyFavData(merged)) {
        throw new ToolError('Có dữ liệu rương (rw) nhưng không AW nào mang cờ yêu thích (phần tử thứ 11), nên không biết AW nào là yêu thích. ' +
          'Công cụ mặc định chỉ xếp hạng AW yêu thích: hãy thêm --all để xếp cả AW không yêu thích. Chưa ghi kết quả nào.', 2, false);
      }
      const rivalSet = new Set(opts.rivals);
      const contrib = contributorStats(merged, opts.mainId);
      const snipers = new Set();
      for (const [id, s] of contrib) if (s.owners.size >= opts.sniperMin) snipers.add(id);

      const skipped = { noRw: 0, full: 0, main: 0, q: 0, pos: 0, act: 0, noProfit: 0, overMaxX: 0 };   // mỗi AW tính một lần, theo bước đầu tiên loại nó, trên MỌI AW (yêu thích hay không)
      const counts = { players: 0, playersWithImage: 0, aw: 0, evaluated: 0, uncertain: 0 };
      // Phễu: số AW của NHÓM đang xét (mặc định: AW yêu thích có rw; --all: mọi AW có rw) còn lại sau từng bước. mảng reach đếm số AW vượt qua từng bước.
      const STEP_KEYS = ['rw', 'open', 'notMain', 'q', 'pos', 'act', 'profit'];
      const reachFav = new Array(STEP_KEYS.length).fill(0), reachOther = new Array(STEP_KEYS.length).fill(0);
      // Số AW qua bước 5 sẽ qua luật hoạt động nếu đặt --active bằng từng giá trị (để tham khảo trong tóm tắt).
      const actFav = { aw: 0, nap: 0, choi: 0, off: 0 }, actOther = { aw: 0, nap: 0, choi: 0, off: 0 };
      const noteReach = (a, n) => { (a.fav ? reachFav : reachOther)[n - 1]++; };   // gọi một lần ở MỖI bước AW vượt qua: mảng[i] = số AW vượt qua bước i + 1
      const rows = [];
      const scope = [];   // C36a: AW qua bước 1-6 (xem buildForecast)
      const tierCache = new Map();
      const ids = Object.keys(merged.players).sort(idCmp);
      for (const pid of ids) {
        const p = merged.players[pid];
        counts.players++;
        const im = latestImage(p);
        if (!im) continue;
        counts.playersWithImage++;
        for (const a of im.list) {
          counts.aw++;
          if (!Array.isArray(a.rw) || (a.rw.length === 0 && !Array.isArray(a.oid))) { skipped.noRw++; continue; }
          noteReach(a, 1);
          if (!(a.Q - a.T > 0)) { skipped.full++; continue; }
          noteReach(a, 2);
          if (Number(pid) === opts.mainId || (Array.isArray(a.oid) && a.oid.indexOf(opts.mainId) >= 0)) { skipped.main++; continue; }
          noteReach(a, 3);
          if (!(a.Q >= opts.minq)) { skipped.q++; continue; }
          noteReach(a, 4);
          if (opts.maxpos > 0 && !(a.ownerPos >= 1 && a.ownerPos <= opts.maxpos)) { skipped.pos++; continue; }
          noteReach(a, 5);
          if (!tierCache.has(pid)) tierCache.set(pid, SF.classifyActivity(p, opts.days));
          const tier = tierCache.get(pid);
          const okAct = { aw: awActive(p, a.base, opts.days), nap: tier.tier === 'nap', choi: tier.tier === 'nap' || tier.tier === 'choi', off: true };
          const grp = a.fav ? actFav : actOther;
          for (const key of ACTIVES) if (okAct[key]) grp[key]++;
          if (!okAct[opts.active]) { skipped.act++; continue; }
          noteReach(a, 6);
          counts.evaluated++;
          const b = boardInput(a);
          // C36a: mọi AW qua bước 1-6 (nhóm đang xét) vào phạm vi DỰ BÁO, kể cả khi chưa có lời; tính dự báo muộn (buildForecast), không làm chậm xếp hạng.
          if (opts.all || a.fav) {
            const gg = merged.guilds[p.g];
            const oidsF = Array.isArray(a.oid) ? a.oid.slice(0, a.others.length) : [];
            scope.push({ pid, p, a, b, tier: tier.tier, guildName: gg && gg.n ? gg.n : p.g, guildRank: gg && gg.r !== null ? gg.r : '',
              rival: oidsF.some((id) => rivalSet.has(id)) ? 1 : 0, sniper: oidsF.filter((id) => snipers.has(id)).length,
              rose: ownerRoseOn(p, a.base, opts.days) ? 1 : 0, holders: holdersText(a, b.cut) });
          }
          const plan = lockPlan(b.input, { minGain: opts.minGain, maxX: opts.maxX, full: false });
          if (!plan.best) { if (plan.anyProfit) skipped.overMaxX++; else skipped.noProfit++; continue; }
          noteReach(a, 7);
          const sp = speedOf(p, a.base, b.R);
          const k = plan.best.k, x = plan.best.x, gain = plan.best.gain;
          const oids = Array.isArray(a.oid) ? a.oid.slice(0, a.others.length) : [];
          const nOthersTotal = b.nOthers + b.cut;
          const g = merged.guilds[p.g];
          if (b.uncertain) counts.uncertain++;
          rows.push({
            id: pid, name: p.n, guildName: g && g.n ? g.n : p.g, guildRank: g && g.r !== null ? g.r : '',
            base: a.base, level: a.level, Q: a.Q, T: a.T, R: b.R, ownerKp: a.ownerKp, ownerPos: a.ownerPos, fav: a.fav ? 1 : 0, empty: a.empty,
            rank: k, x, xInR: x <= b.R ? 1 : 0, value: b.input.V[k], gain, roi: x > 0 ? gain / x : null,
            estDays: sp.estDays, kpDay: sp.estDays !== null ? gain / Math.max(sp.estDays, MIN_DAYS) : null,
            ownerPerDay: sp.ownerPerDay, totalPerDay: sp.totalPerDay, spanHours: sp.spanHours, images: sp.images, levels: sp.levels, lowerBound: sp.lowerBound,
            alone: a.ownerKp > 0 && nOthersTotal === 0 ? 1 : 0, nContrib: nOthersTotal,
            rival: oids.some((id) => rivalSet.has(id)) ? 1 : 0,
            sniper: oids.filter((id) => snipers.has(id)).length,
            uncertain: b.uncertain ? 1 : 0, hidden: b.hidden,
            tier: tier.tier, evidence: tier.evidence, rose: ownerRoseOn(p, a.base, opts.days) ? 1 : 0,
            holders: holdersText(a, b.cut),
          });
        }
      }
      const cmpTail = (x, y) => y.gain - x.gain || x.x - y.x || idCmp(x.id, y.id) || (x.base < y.base ? -1 : x.base > y.base ? 1 : 0);
      if (opts.sort === 'roi') rows.sort((x, y) => (y.roi - x.roi) || cmpTail(x, y));
      else if (opts.sort === 'kpday') rows.sort((x, y) => ((x.kpDay === null) - (y.kpDay === null)) || ((y.kpDay || 0) - (x.kpDay || 0)) || cmpTail(x, y));
      else rows.sort(cmpTail);
      // So sánh hai nhóm trên MỌI AW có lời (trước khi lọc theo chế độ); chế độ mặc định chỉ giữ nhóm yêu thích trong kết quả.
      const compare = { fav: { n: 0, gain: 0 }, other: { n: 0, gain: 0 } };
      for (const r of rows) { const g = r.fav ? compare.fav : compare.other; g.n++; g.gain += r.gain; }
      const allProfitable = rows.length;
      if (!opts.all) { const kept = rows.filter((r) => r.fav === 1); rows.length = 0; kept.forEach((r) => rows.push(r)); }

      // bảng người đóng góp: nhiều chủ khác nhau nhất trước
      const list = [];
      for (const [id, s] of contrib) {
        const pl = merged.players[String(id)];
        list.push({ id, name: pl ? pl.n : '', owners: s.owners.size, boards: s.boards, kp: s.kp, rival: rivalSet.has(id), sniper: snipers.has(id) });
      }
      list.sort((x, y) => (y.owners - x.owners) || (y.boards - x.boards) || (y.kp - x.kp) || (x.id - y.id));
      const funnel = STEP_KEYS.map((key, i) => ({ key, count: opts.all ? reachFav[i] + reachOther[i] : reachFav[i] }));
      const activeCounts = {};
      for (const key of ACTIVES) activeCounts[key] = opts.all ? actFav[key] + actOther[key] : actFav[key];
      return { merged, rows, funnel, activeCounts, compare, allProfitable, skipped, counts, contributors: list, nContributors: contrib.size, nSnipers: snipers.size, stamp: SF.stamp(merged.exportedAt), scope };
    }

    // ---------------------------------------------------------------- DỰ BÁO "sắp tới lúc ra tay" (gói C36a)
    //
    // Ý tưởng: với luật khóa chắc tuyệt đối, một AW chỉ có lời khi phần còn lại R đã nhỏ. Với mỗi AW qua bước 1-6 của phễu (chưa cần đang có lời) tính
    // R_mo = phần còn lại LỚN NHẤT (<= R hiện tại) mà tại đó có hạng rương cho lời >= --win-gain, trên "bảng giả định": những người đóng góp khác giữ nguyên KP,
    // phần còn thiếu để R giảm xuống R_mo do CHỦ nạp (T tăng, KP chủ tăng cùng số; vì chủ không phải đối thủ nên bảng chỉ đổi ở R).
    // kp_con_thieu = R - R_mo; gio_uoc_tinh = kp_con_thieu / tốc độ tổng KP mỗi giờ quan sát được.

    const withR = (input, R) => ({ m: input.m, R, V: input.V, opps: input.opps });
    const FULL_PLAN = { minGain: -Infinity, maxX: Infinity, full: true };

    // Tốc độ nạp mỗi GIỜ của một AW, chỉ dùng các ảnh của CẤP HIỆN TẠI trong `days` ngày (lùi từ ảnh mới nhất của chính người đó, như windowPairs).
    // Ảnh của cấp khác (cấp / Q khác ảnh mới nhất) ở đầu cửa sổ bị bỏ và đặt levelChanged = 1. Cần >= 2 ảnh cùng cấp cách nhau > 0.
    // total = (T_cuối - T_đầu) / giờ, owner = (ownerKp_cuối - ownerKp_đầu) / giờ (mỗi số không âm). weak = 1 khi khoảng ảnh < minSpan giờ (tốc độ yếu), 0 khi đủ, null khi chưa có tốc độ.
    function speedWindowOf(player, base, days, minSpan) {
      const out = { images: 0, spanHours: null, ownerPerHour: null, totalPerHour: null, levelChanged: 0, weak: null };
      const last = latestImage(player);
      if (!last) return out;
      const start = last.ts - days * DAY_MS;
      const imgs = [];
      for (const im of player.aw) { if (im.ts < start || im.ts > last.ts) continue; const a = im.list.find((x) => x.base === base); if (a) imgs.push({ ts: im.ts, a }); }
      if (!imgs.length) return out;
      const cur = imgs[imgs.length - 1].a;
      let i0 = imgs.length - 1;
      while (i0 > 0 && imgs[i0 - 1].a.level === cur.level && imgs[i0 - 1].a.Q === cur.Q) i0--;
      out.levelChanged = i0 > 0 ? 1 : 0;
      const run = imgs.slice(i0);
      out.images = run.length;
      if (run.length < 2) return out;
      const first = run[0], lastRun = run[run.length - 1];
      const span = (lastRun.ts - first.ts) / 3600000;
      if (!(span > 0)) return out;
      out.spanHours = span;
      out.totalPerHour = Math.max(0, lastRun.a.T - first.a.T) / span;
      out.ownerPerHour = Math.max(0, lastRun.a.ownerKp - first.a.ownerKp) / span;
      out.weak = span < minSpan ? 1 : 0;
      return out;
    }

    // --- mức `khoa` (khóa chắc tuyệt đối) --------------------------------------------------------------------------------------------------------------------
    // R_open(k): R' lớn nhất trong 1..R (R = input.R) mà lời của hạng k >= winGain, lời(k, R') = V[k] - AWEngine.lockKp(input với R', k), trên bảng giả định (cùng đối thủ, chỉ R đổi).
    // Không có công thức riêng: chỉ gọi lockKp (lời) và absFloor (khả thi) của engine, tìm bằng chia đôi. Cơ sở chia đôi (đã kiểm bằng quét tuyến tính trong test):
    //  - lockKp(R', k) != null  <=>  absFloor(R' nạp hết R') <= k, vì absFloor không tăng theo x; điều kiện này chỉ ĐÚNG khi R' đủ lớn (R' nhỏ: chủ không đuổi kịp người đang giữ rương) -> tập khả thi là [R_lo, R];
    //  - trong tập khả thi, x_k(R') không giảm theo R' nên lời không tăng theo R' -> tập "lời >= winGain" là [R_lo, R_open].
    // Trả null nếu không có R' nào (hạng không bao giờ đạt lời winGain, hoặc không với tới được).
    function lockOpenR(input, k, winGain) {
      const S = input.V.length - 1, R = input.R;
      if (!(k >= 1 && k <= S) || !(R >= 1)) return null;
      const xMin = input.m > 0 ? 0 : 1;                       // m = 0: x >= 1 nên lời <= V[k] - 1
      if (!(input.V[k] - xMin >= winGain)) return null;
      const open = (r) => { const x = E.lockKp(withR(input, r), k); return x !== null && x !== undefined && input.V[k] - x >= winGain; };
      if (open(R)) return R;
      const feasible = (r) => E.absFloor(withR(input, r), r) <= k;
      if (!feasible(R)) return null;
      let lo = 1, hi = R;                                    // feasible(hi); tìm r khả thi nhỏ nhất
      while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (feasible(mid)) hi = mid; else lo = mid + 1; }
      if (!open(lo)) return null;
      const first = lo;
      hi = R;                                                // open(first) đúng, open(R) sai
      lo = first;
      while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (open(mid)) lo = mid; else hi = mid; }
      return lo;
    }

    // Cửa sổ ra tay của mức khoa cho một bảng. Trả { rMo, rank, now, half, byRank }:
    //  rMo = max_k R_open(k) (null nếu không hạng nào), rank = hạng tốt nhất tại rMo (lockPlan full: lời lớn nhất, hòa thì x nhỏ, rồi k nhỏ),
    //  now = phương án tốt nhất ở R hiện tại { k, x, gain } hoặc null, half = phương án tốt nhất khi phần còn lại còn một nửa rMo (max(1, floor(rMo / 2))): { R, k, x, gain } (k = null nếu không hạng nào với tới).
    function lockWindow(input, winGain) {
      const S = input.V.length - 1;
      const byRank = new Array(S + 1).fill(null);
      let rMo = null;
      for (let k = 1; k <= S; k++) { const r = lockOpenR(input, k, winGain); byRank[k] = r; if (r !== null && (rMo === null || r > rMo)) rMo = r; }
      const now = lockPlan(input, FULL_PLAN).best;
      let pick = null, half = null;
      if (rMo !== null) {
        pick = lockPlan(withR(input, rMo), FULL_PLAN).best;
        const Rh = Math.max(1, Math.floor(rMo / 2));
        const h = lockPlan(withR(input, Rh), FULL_PLAN).best;
        half = h ? { R: Rh, k: h.k, x: h.x, gain: h.gain } : { R: Rh, k: null, x: null, gain: null };
      }
      return { rMo, rank: pick ? pick.k : null, now, half, byRank };
    }

    // --- mức `chan` (tầng "chặn người mới" của AWRival.entry) -----------------------------------------------------------------------------------------------
    // Dùng NGUYÊN hàm của Monitor: AWRival.entry(bảng giả định, myKp = 0, SEED, { tier: 'shield', minGain: winGain, rivals }).
    //  - shieldEntryR = R lớn nhất trong 0..R mà phương án chặn tốt nhất có x > 0 và lời >= winGain  = rMo của mức này (max theo mọi hạng, vì hạng là hệ quả của x: sRank(x));
    //  - entryLock = phương án tại rMo (hạng, x, lời);  shield = phương án tốt nhất tại R hiện tại.
    //  - nửa cửa sổ: gọi entry lần nữa trên bảng giả định R' = max(1, floor(rMo / 2)) và lấy `shield`.
    // Chặn = sau khi nạp x, KHÔNG tài khoản mới nào (0 KP, số lượng bất kỳ) và KHÔNG rival (--rivals) nào đang đứng dưới mình dùng hết phần còn lại R - x mà vượt được mình;
    // những người đóng góp hiện có khác (không phải rival) KHÔNG được bảo đảm.
    function shieldBoard(b, Q, R) { return { awKey: 'survey_aw', ownerId: 0, ts: 0, Q, T: Math.max(0, Q - R), R, V: b.V, rows: b.rows, me: null }; }
    function shieldWindow(b, Q, opts) {
      const cfg = { tier: 'shield', minGain: opts.winGain, rivals: opts.rivals.map((id) => ({ id })) };
      const e = RV.entry(shieldBoard(b, Q, b.R), 0, RV.SEED, cfg);
      if (!e) return null;                                   // entry không tính được (đầu vào lạ): coi như không có dữ liệu cho mức này
      const plan = (p) => (p ? { k: p.rank, x: p.x, gain: p.gain } : null);
      const out = { rMo: e.shieldEntryR === undefined ? null : e.shieldEntryR, rank: null, now: plan(e.shield), half: null, byRank: null };
      if (out.rMo !== null) {
        out.rank = e.entryLock ? e.entryLock.rank : null;
        const Rh = Math.max(1, Math.floor(out.rMo / 2));
        const e2 = RV.entry(shieldBoard(b, Q, Rh), 0, RV.SEED, cfg);
        const h = e2 && e2.shield ? plan(e2.shield) : null;
        out.half = h ? { R: Rh, k: h.k, x: h.x, gain: h.gain } : { R: Rh, k: null, x: null, gain: null };
      }
      return out;
    }

    // Một mức -> các số của một dòng. w = kết quả lockWindow / shieldWindow (null = không tính được), R = phần còn lại hiện tại, totalPerHour = tốc độ tổng (KP/giờ) hoặc null.
    function levelView(w, R, totalPerHour) {
      const v = { rMo: null, rank: null, short: null, hours: null, halfGain: null, halfX: null, halfRank: null, nowGain: null, nowX: null };
      if (!w) return v;
      v.nowGain = w.now ? w.now.gain : null;
      v.nowX = w.now ? w.now.x : null;
      if (w.rMo === null) return v;
      v.rMo = w.rMo; v.rank = w.rank;
      v.short = Math.max(0, R - w.rMo);
      if (v.short === 0) v.hours = 0;
      else if (isNum(totalPerHour) && totalPerHour > 0) v.hours = v.short / totalPerHour;
      if (w.half && w.half.k !== null) { v.halfGain = w.half.gain; v.halfX = w.half.x; v.halfRank = w.half.k; }
      return v;
    }

    // Nhóm thời gian của một mức: 'mo' (mở ngay), 'h6', 'h24', 'd3' (<= 3 ngày), 'sau', 'chua_biet' (có R_mo nhưng chưa biết tốc độ hoặc tốc độ 0), 'khong' (không bao giờ đạt lời winGain / không với tới).
    const BUCKETS = ['mo', 'h6', 'h24', 'd3', 'sau', 'chua_biet', 'khong'];
    const BUCKET_TEXT = { mo: 'mở ngay (kp_con_thieu = 0)', h6: 'trong 6 giờ', h24: 'trong 24 giờ (6 - 24 giờ)', d3: 'trong 3 ngày (24 - 72 giờ)', sau: 'muộn hơn 3 ngày', chua_biet: 'chưa biết tốc độ (một ảnh, hoặc tốc độ 0)', khong: 'không với tới (không hạng nào đạt lời --win-gain)' };
    function bucketOf(v) {
      if (v.rMo === null) return 'khong';
      if (v.short === 0) return 'mo';
      if (v.hours === null) return 'chua_biet';
      if (v.hours <= 6) return 'h6';
      if (v.hours <= 24) return 'h24';
      if (v.hours <= 72) return 'd3';
      return 'sau';
    }

    // Thứ tự: mở ngay (lời hiện tại giảm dần) -> có giờ ước tính (tăng dần, hòa: ít KP thiếu) -> chưa biết tốc độ (ít KP thiếu trước) -> không với tới; hòa cuối: id, base.
    function forecastCmp(level) {
      const rank = (r) => { const b = r[level + 'B']; return b === 'mo' ? 0 : (b === 'chua_biet' ? 2 : (b === 'khong' ? 3 : 1)); };
      return (x, y) => {
        const gx = rank(x), gy = rank(y);
        if (gx !== gy) return gx - gy;
        const vx = x[level], vy = y[level];
        if (gx === 0) { const d = (vy.nowGain === null ? -Infinity : vy.nowGain) - (vx.nowGain === null ? -Infinity : vx.nowGain); if (d) return d; }
        else if (gx === 1) { const d = vx.hours - vy.hours || vx.short - vy.short; if (d) return d; }
        else if (gx === 2) { const d = vx.short - vy.short; if (d) return d; }
        return idCmp(x.id, y.id) || (x.base < y.base ? -1 : x.base > y.base ? 1 : 0);
      };
    }

    // Tính dự báo cho mọi AW trong res.scope (do rankExports thu: qua bước 1-6, chỉ AW yêu thích trừ khi --all). Trả { rows, buckets: {khoa: {...}, chan: {...}}, sortWindow }.
    function buildForecast(res, opts) {
      const rows = [];
      for (const it of res.scope) {
        const { p, a, b } = it;
        const sp = speedWindowOf(p, a.base, opts.days, opts.minSpan);
        const kw = lockWindow(b.input, opts.winGain);
        const cw = shieldWindow(b, a.Q, opts);
        const khoa = levelView(kw, b.R, sp.totalPerHour), chan = levelView(cw, b.R, sp.totalPerHour);
        rows.push({
          id: it.pid, name: p.n, guildName: it.guildName, guildRank: it.guildRank, base: a.base, level: a.level, Q: a.Q, T: a.T, R: b.R, ownerKp: a.ownerKp, ownerPos: a.ownerPos,
          fav: a.fav ? 1 : 0, nRanks: b.V.length - 1, empty: a.empty,
          ownerPerHour: sp.ownerPerHour, totalPerHour: sp.totalPerHour, spanHours: sp.spanHours, images: sp.images, weak: sp.weak, levelChanged: sp.levelChanged,
          khoa, chan, khoaB: bucketOf(khoa), chanB: bucketOf(chan), chanOk: cw ? 1 : 0,
          rival: it.rival, sniper: it.sniper, uncertain: b.uncertain ? 1 : 0, tier: it.tier, rose: it.rose, holders: it.holders,
        });
      }
      rows.sort(forecastCmp(opts.sortWindow));
      const buckets = { khoa: {}, chan: {} };
      for (const lv of ['khoa', 'chan']) { for (const k of BUCKETS) buckets[lv][k] = 0; }
      for (const r of rows) { buckets.khoa[r.khoaB]++; buckets.chan[r.chanB]++; }
      return { rows, buckets, sortWindow: opts.sortWindow, winGain: opts.winGain, minSpan: opts.minSpan };
    }

    // Phần TÍNH của chương trình (không đọc đĩa, không ghi, không đụng process): xếp hạng rồi dự báo "sắp tới lúc ra tay". Dùng chung với tools\wish_push.js (gói C37c).
    // exports: mảng kết quả của SF.validateExport / SF.loadExportFile; opts: kết quả của parseParams (hoặc DEFAULTS đã bổ sung files). Trả res như rankExports, thêm res.forecast.
    // Không có dữ liệu rw: ném ToolError mã 2 (như rankExports).
    function computeAll(exports, opts) {
      const res = rankExports(exports, opts);
      res.forecast = buildForecast(res, opts);
      return res;
    }

    return {
      DAY_MS, get MAIN_ID() { return mainIdNow(); }, get DEFAULT_RIVAL_IDS() { return rivalIdsNow(); }, DEFAULTS, ACTIVES, SORT_WINDOWS, SORTS, MIN_DAYS, sumOf, boardInput, lockPlan, speedOf, windowPairs, ownerRoseOn,
      awActive, holdersText, latestImage, contributorStats, f, idCmp, hasAnyRw, hasAnyFavData, rankExports, withR, FULL_PLAN, speedWindowOf, lockOpenR,
      lockWindow, shieldBoard, shieldWindow, levelView, BUCKETS, BUCKET_TEXT, bucketOf, forecastCmp, buildForecast, computeAll
    };
  })();

  // ====================================================================================================================
  // PHẦN 3 - đề xuất wishlist (nút `cand`), danh bạ (nút `dir`), sổ nhớ của Survey (docs\SPEC_SURVEY_PUSH.md mục 3 và 4)
  // ====================================================================================================================
  const isNum = SF.isNum, isObj = SF.isObj, DAY_MS = SF.DAY_MS;
  const round2 = (x) => Math.round(x * 100) / 100;
  const candError = (m) => new SF.ToolError(m, 1, false);

  // Ngưỡng của công thức đề xuất bản 3 (gói C42, 2026-11-25, User duyệt) và trần của hai nút. Đổi ngưỡng CHỈ ở đây.
  //  top: số đề xuất tối đa ghi lên Firebase (Monitor rc13 trở lên đọc đủ 400; danh sách đã xếp nên phần bị cắt là đuôi bậc C).
  //  othersQ: tổng KP của MỌI người khác chủ trên bảng không quá ngần này của Q (đo theo Q, không theo KP đã nạp, nên không phụ thuộc cấp đã chạy tới đâu).
  //  minHalfGain: lời giữa cửa sổ tối thiểu. minProgress: cấp đã chạy ít nhất ngần này (dưới mức đó bằng chứng còn mỏng: bậc B).
  // Bản 2 (0.2.0) dùng "chủ nạp >= 80% tổng KP đã có" và ">= nửa số rương còn trống". Đo trên ba file thật (work\C42): luật 80% tính trên KP ĐÃ NẠP nên đầu cấp vài khoản nhỏ
  // đã kéo chủ xuống dưới ngưỡng (43 bảng có lời >= 20 rơi xuống C), còn người giữ rương bằng khoản nhỏ gần như không làm tăng KP phải nạp (lời đã tính họ). Bản 3 bỏ cả hai.
  const CAND = { top: 400, maxTop: 400, othersQ: 0.1, minHalfGain: 20, minProgress: 0.3, maxChars: 350000 };
  const TIER_RANK = { A: 0, B: 1, C: 2 };

  // Bậc chất lượng của một dòng dự báo (kết quả của buildForecast, mức khoa). d: ngưỡng (mặc định CAND).
  //  A: chủ đứng ĐẦU bảng (ownerPos = 1), KP của người khác <= othersQ của Q, lời giữa cửa sổ đủ, không có ai của nhóm đối thủ (cột rival) trên bảng, cấp đã chạy đủ xa.
  //  B: như A nhưng cấp mới chạy.  C: còn lại (kể cả mọi bảng đang có người của nhóm đối thủ).
  function tierOf(r, d) {
    d = isObj(d) ? Object.assign({}, CAND, d) : CAND;   // ngưỡng đưa vào thiếu khóa nào thì lấy mặc định của khóa đó
    const hg = r.khoa ? r.khoa.halfGain : null;
    const others = isNum(r.T) && isNum(r.ownerKp) ? Math.max(0, r.T - r.ownerKp) : null;
    const ok = r.ownerPos === 1 && !r.rival && isNum(r.Q) && r.Q > 0 && others !== null && others / r.Q <= d.othersQ && isNum(hg) && hg >= d.minHalfGain;
    if (!ok) return 'C';
    return r.T / r.Q >= d.minProgress ? 'A' : 'B';
  }
  // Nhóm thời gian tới cửa sổ (mức khoa): 0 = trong 24 giờ (gồm đang mở), 1 = trong 3 ngày, 2 = muộn hơn, 3 = chưa biết tốc độ.
  // Từ bản 3 KHÔNG còn dùng để xếp thứ tự (giờ ước tính sai nhiều: docs\FACTS.md F15); giữ lại cho nơi khác cần nhóm theo giờ.
  function timeGroup(r) {
    const b = r.khoaB;
    return b === 'mo' || b === 'h6' || b === 'h24' ? 0 : (b === 'd3' ? 1 : (b === 'sau' ? 2 : 3));
  }
  // Thứ tự đề xuất (bản 3): bậc A -> B -> C; trong bậc: KP còn thiếu tới lúc mở cửa sổ (khoa.short), ÍT trước; rồi lời giữa cửa sổ giảm dần; rồi id, base (xác định).
  function candCmp(x, y) {
    const d = TIER_RANK[x.cTier] - TIER_RANK[y.cTier];
    if (d) return d;
    const sx = isNum(x.khoa.short) ? x.khoa.short : Infinity, sy = isNum(y.khoa.short) ? y.khoa.short : Infinity;
    if (sx !== sy) return sx - sy;
    const gx = isNum(x.khoa.halfGain) ? x.khoa.halfGain : -Infinity, gy = isNum(y.khoa.halfGain) ? y.khoa.halfGain : -Infinity;
    if (gx !== gy) return gy - gx;
    return SR.idCmp(x.id, y.id) || (x.base < y.base ? -1 : x.base > y.base ? 1 : 0);
  }

  // Số cấp đã thấy xong của AW trong dòng r, tính từ các ảnh đang có (dùng khi không có sổ nhớ: công cụ Node).
  function levelsFromImages(res) {
    const m = new Map();
    for (const it of res.scope) m.set(it.pid + '|' + it.a.base, it);
    return (r) => { const it = m.get(r.id + '|' + r.base); return it ? SR.speedOf(it.p, it.a.base, it.b.R).levels : 0; };
  }

  // res = SR.computeAll(...). o: { top, lvOf (hàm dòng -> số cấp đã thấy xong; mặc định tính từ ảnh), thresholds }.
  // Trả { items, total (số dòng với tới được, trước khi cắt), skippedFar (dòng không với tới), all (số dòng dự báo), tiers: {A, B, C} (trên total) }.
  // Mỗi mục: các trường cũ (o, n, g, gr, b, lvl, Q, T, own, k = số rương trống, kp = KP còn thiếu tới lúc mở, eta = giờ ước tính, sc) rồi các trường
  // của bản 2: tier, ns (số rương), gain và x (lời và KP phải nạp ở giữa cửa sổ), lv (số cấp đã thấy xong; chỉ ghi khi > 0). Bản 3 không đổi trường nào, chỉ đổi luật bậc và thứ tự.
  function buildCandItems(res, o) {
    o = o || {};
    const top = Math.min(isNum(o.top) && o.top >= 1 ? Math.floor(o.top) : CAND.top, CAND.maxTop);
    const lvOf = typeof o.lvOf === 'function' ? o.lvOf : levelsFromImages(res);
    const rows = res.forecast.rows.filter((r) => r.khoaB !== 'khong').map((r) => Object.assign({}, r, { cTier: tierOf(r, o.thresholds) }));
    rows.sort(candCmp);
    const tiers = { A: 0, B: 0, C: 0 };
    for (const r of rows) tiers[r.cTier]++;
    const items = [];
    rows.forEach((r, i) => {
      if (items.length >= top) return;
      const id = Number(r.id);
      if (!Number.isInteger(id) || id <= 0) return;
      const it = { o: id, n: r.name, g: r.guildName };
      if (isNum(r.guildRank)) it.gr = r.guildRank;
      it.b = r.base;
      if (isNum(r.level)) it.lvl = r.level;
      it.Q = r.Q; it.T = r.T; it.own = r.ownerKp; it.k = r.empty;
      it.kp = r.khoa.short;
      if (isNum(r.khoa.hours)) it.eta = round2(r.khoa.hours);
      it.sc = rows.length - i;
      it.tier = r.cTier;
      it.ns = r.nRanks;
      if (isNum(r.khoa.halfGain)) { it.gain = r.khoa.halfGain; it.x = r.khoa.halfX; }
      const lv = lvOf(r);
      if (isNum(lv) && lv > 0) it.lv = lv;
      items.push(it);
    });
    return { items, total: rows.length, skippedFar: res.forecast.rows.length - rows.length, all: res.forecast.rows.length, tiers };
  }

  // Lượt quét ĐẦY ĐỦ đã xong mới nhất (theo finishedAt) trong các mảng sweeps đưa vào (mỗi phần tử: mảng sweeps của một file / của kho Survey; thứ khác bị bỏ qua).
  function latestFullSweepOf(sweepLists) {
    let best = null;
    for (const list of sweepLists || []) {
      if (!Array.isArray(list)) continue;
      for (const s of list) {
        if (!s || s.kind !== 'full' || s.state !== 'done' || !isNum(s.startedAt) || !isNum(s.finishedAt) || s.finishedAt < s.startedAt) continue;
        if (!best || s.finishedAt > best.finishedAt || (s.finishedAt === best.finishedAt && s.startedAt > best.startedAt)) best = { startedAt: s.startedAt, finishedAt: s.finishedAt };
      }
    }
    return best;
  }

  // Nguồn: lượt quét đầy đủ mới nhất. t = giờ kết thúc của nó; không có thông tin lượt quét: ảnh AW mới nhất của mọi người, rồi exportedAt.
  function sourceTime(res, sweep) {
    if (sweep) return sweep.finishedAt;
    let t = -Infinity;
    for (const id of Object.keys(res.merged.players)) { const aw = res.merged.players[id].aw; if (aw.length) t = Math.max(t, aw[aw.length - 1].ts); }
    return Number.isFinite(t) ? t : res.merged.exportedAt;
  }

  // Danh bạ = mọi người có dữ liệu trong lượt quét ĐẦY ĐỦ mới nhất (có dòng điểm hoặc ảnh AW trong khoảng startedAt..finishedAt), mỗi người [mã, tên, chỉ số hội].
  function buildDirObject(res, sweep, t) {
    const m = res.merged;
    const inWin = (ts) => ts >= sweep.startedAt && ts <= sweep.finishedAt;
    const named = [];
    let noName = 0, badId = 0;
    for (const id of Object.keys(m.players)) {
      const p = m.players[id];
      if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) { badId++; continue; }
      if (typeof p.n !== 'string' || p.n.trim() === '') { noName++; continue; }
      named.push(p);
    }
    let scope = 'all', members = named;
    if (sweep) {
      const inSweep = named.filter((p) => p.pts.some((r) => inWin(r.ts)) || p.aw.some((im) => inWin(im.ts)));
      if (inSweep.length) { members = inSweep; scope = 'sweep'; }
    }
    // hội dùng đến, xếp theo hạng tăng dần (không hạng: cuối), rồi mã
    const used = new Set();
    for (const p of members) if (p.g !== '') used.add(p.g);
    const gidNum = (g) => { const n = Number(g); return Number.isFinite(n) ? n : null; };
    const gl = Array.from(used).map((gid) => { const g = m.guilds[gid]; return { gid, num: gidNum(gid), name: g && g.n ? g.n : '', rank: g && isNum(g.r) ? g.r : null }; });
    gl.sort((a, b) => ((a.rank === null) - (b.rank === null)) || ((a.rank || 0) - (b.rank || 0)) || ((a.num || 0) - (b.num || 0)) || (a.gid < b.gid ? -1 : a.gid > b.gid ? 1 : 0));
    const gIndex = new Map(gl.map((g, i) => [g.gid, i]));
    const people = members.map((p) => [Number(p.id), p.n, p.g !== '' ? gIndex.get(p.g) : -1]);
    people.sort((a, b) => (a[2] - b[2]) || (a[0] - b[0]));
    return { obj: { v: 1, t, g: gl.map((g) => [g.num, g.name, g.rank]), p: people }, scope, noName, badId, nGuilds: gl.length, nPeople: people.length };
  }

  // Dựng chuỗi `s` của hai nút. o: { top, src (tối đa 20 ký tự, mặc định 'tool'), lvOf, thresholds }. Ném ToolError mã 1 khi một chuỗi quá dài.
  // Trả { t, cand, dir, candS, dirS }. Nơi gọi tự bọc { ts, s } và tự kiểm đọc lại (công cụ dùng AWWish).
  function buildNodes(res, sweep, o) {
    o = o || {};
    const t = sourceTime(res, sweep);
    // o.candRes (chỉ surveyCompute truyền, gói C74): kết quả đã lọc dòng dự báo dùng riêng cho nút cand; các công cụ Node không truyền nên đường tính của chúng giữ nguyên từng byte
    const cand = buildCandItems(o.candRes || res, o);
    const candS = JSON.stringify({ v: 1, t, src: typeof o.src === 'string' && o.src ? o.src.slice(0, 20) : 'tool', items: cand.items });
    const dir = buildDirObject(res, sweep, t);
    const dirS = JSON.stringify(dir.obj);
    for (const [name, s] of [['cand', candS], ['dir', dirS]]) {
      if (s.length > CAND.maxChars) throw candError('Chuỗi của nút ' + name + ' dài ' + s.length + ' ký tự, quá trần ' + CAND.maxChars + '. Chưa ghi gì. Giảm --top hoặc rút gọn đầu vào.');
    }
    return { t, cand, dir, candS, dirS };
  }

  // Tham số mặc định của phần xếp hạng (đúng như parseParams của tools\survey_rank.js khi không có tùy chọn nào).
  function rankOpts() {
    const D = SR.DEFAULTS;
    return { files: [], out: null, all: false, help: false, minGain: D.minGain, maxX: D.maxX, sort: D.sort, top: D.top, sniperMin: D.sniperMin, mainId: D.mainId, days: D.days,
      rivals: SR.DEFAULT_RIVAL_IDS.slice(), minq: D.minq, maxpos: D.maxpos, active: D.active, winGain: D.winGain, minSpan: D.minSpan, sortWindow: D.sortWindow };
  }

  // ---------------------------------------------------------------- sổ nhớ của Survey
  //
  // Kho của Survey chỉ giữ 2 ảnh AW mỗi người, không đủ cho luật "hoạt động 7 ngày" và tốc độ của cấp hiện tại. Sổ nhớ giữ, cho MỖI lượt quét trong
  // keepMs gần nhất, đúng MỘT dòng của AW yêu thích lúc đó: [ts, base, cấp, Q, T, KP chủ]. Khi tính, các dòng cũ hơn ảnh thật được ghép lại thành "ảnh nhỏ"
  // (chỉ có AW đó) đứng trước các ảnh thật, nên các hàm của PHẦN 2 (windowPairs, speedWindowOf, speedOf) chạy nguyên như với nhiều file xuất.
  // Khác với chạy công cụ trên đủ file: AW vừa thành yêu thích chỉ có lịch sử từ MỘT lượt quét trước lúc cờ sang nó (xem memUpdate), không xa hơn.
  // Dạng: { v: 1, p: { "<mã người>": { h: [dòng...], w: [base, cấp, Q] | null, lv: số cấp AW yêu thích đã thấy xong, since: ts dòng đầu, u: ts ảnh mới nhất đã xét } } }
  const MEM = { keepMs: 8 * DAY_MS, maxPer: 60, dropAfterMs: 14 * DAY_MS };

  function memNorm(x) {
    const out = { v: 1, p: {} };
    if (!isObj(x) || x.v !== 1 || !isObj(x.p)) return out;
    for (const id of Object.keys(x.p)) {
      const m = x.p[id];
      if (!/^\d+$/.test(id) || !isObj(m) || !Array.isArray(m.h)) continue;
      const h = m.h.filter((e) => Array.isArray(e) && isNum(e[0]) && typeof e[1] === 'string' && e[1] !== '' && (e[2] === null || isNum(e[2])) && isNum(e[3]) && isNum(e[4]) && isNum(e[5]))
        .map((e) => [e[0], e[1], e[2], e[3], e[4], e[5]]).sort((a, b) => a[0] - b[0]);
      const w = Array.isArray(m.w) && typeof m.w[0] === 'string' && (m.w[1] === null || isNum(m.w[1])) && isNum(m.w[2]) ? [m.w[0], m.w[1], m.w[2]] : null;
      out.p[id] = { h, w, lv: isNum(m.lv) && m.lv >= 0 ? Math.floor(m.lv) : 0, since: isNum(m.since) ? m.since : (h.length ? h[0][0] : 0), u: isNum(m.u) ? m.u : (h.length ? h[h.length - 1][0] : 0) };
    }
    return out;
  }

  // Cập nhật sổ nhớ từ dữ liệu đã chuẩn hóa (SF.validateExport). Chỉ xét ảnh MỚI hơn ảnh đã xét (u). Sửa tại chỗ và trả chính mem.
  //  - đếm cấp: AW đang theo dõi (w = AW yêu thích gần nhất) có cấp tăng, hoặc Q đổi mà cấp không giảm -> lv += số cấp (như speedOf); AW đó tìm trong ảnh thật
  //    theo base nên vẫn đếm được khi cờ yêu thích vừa rời đi sau lúc AW đầy.
  //  - dòng mới: AW yêu thích của ảnh (không có cờ thì không thêm dòng).
  //  - dọn: dòng cũ hơn keepMs so với ảnh mới nhất của người đó; tối đa maxPer dòng; người không còn trong dữ liệu quá dropAfterMs (so với now) bị xóa.
  function memUpdate(mem, ex, now) {
    for (const id of Object.keys(ex.players)) {
      if (!/^\d+$/.test(id)) continue;
      const imgs = ex.players[id].aw.slice().sort((a, b) => a.ts - b.ts);
      if (!imgs.length) continue;
      let m = mem.p[id];
      for (const im of imgs) {
        if (m && im.ts <= m.u) continue;
        const fav = im.list.find((a) => a.fav) || null;
        if (!m) { if (!fav) continue; m = mem.p[id] = { h: [], w: null, lv: 0, since: im.ts, u: 0 }; }
        if (m.w) {
          const same = im.list.find((a) => a.base === m.w[0]);
          if (same) {
            const known = m.w[1] !== null && same.level !== null;
            if (known && same.level > m.w[1]) m.lv += same.level - m.w[1];
            else if (!(known && same.level < m.w[1]) && same.Q !== m.w[2]) m.lv += 1;
            m.w = [same.base, same.level, same.Q];
          }
        }
        if (fav) {
          // Cờ yêu thích vừa sang AW khác (hoặc dòng đầu tiên): chép thêm dòng của CHÍNH AW đó từ ảnh thật liền trước (kho còn giữ), để lịch sử của nó
          // bắt đầu sớm hơn một lượt quét, đúng như khi chạy công cụ trên các file của hai lượt đó.
          const lastE = m.h.length ? m.h[m.h.length - 1] : null;
          if (!lastE || lastE[1] !== fav.base) {
            let prev = null;
            for (const x of imgs) if (x.ts < im.ts && (!prev || x.ts > prev.ts)) prev = x;
            const old = prev ? prev.list.find((a) => a.base === fav.base) : null;
            if (old && !m.h.some((e) => e[0] === prev.ts && e[1] === fav.base)) m.h.push([prev.ts, old.base, old.level, old.Q, old.T, old.ownerKp]);
          }
          m.h.push([im.ts, fav.base, fav.level, fav.Q, fav.T, fav.ownerKp]);
          m.w = [fav.base, fav.level, fav.Q];
        }
        m.u = im.ts;
      }
      if (m) {
        const lo = m.u - MEM.keepMs;
        if (m.h.length && (m.h[0][0] < lo || m.h.length > MEM.maxPer)) m.h = m.h.filter((e) => e[0] >= lo).slice(-MEM.maxPer);
      }
    }
    if (isNum(now)) for (const id of Object.keys(mem.p)) if (now - mem.p[id].u > MEM.dropAfterMs) delete mem.p[id];
    return mem;
  }

  const miniAw = (e) => ({ base: e[1], level: e[2], Q: e[3], T: e[4], ownerKp: e[5], ownerPos: 0, rows: 0, chests: 0, empty: 0, others: [], fav: true, hasFlag: true, favKnown: true, rw: null, oid: null });

  // Dữ liệu đã chuẩn hóa + sổ nhớ -> dữ liệu có thêm các "ảnh nhỏ" cũ hơn ảnh thật cũ nhất của từng người. Không sửa ex.
  function withMemory(ex, mem) {
    const players = {};
    for (const id of Object.keys(ex.players)) {
      const p = ex.players[id], m = mem && mem.p ? mem.p[id] : null;
      if (!m || !m.h.length || !p.aw.length) { players[id] = p; continue; }
      let minTs = Infinity;
      for (const im of p.aw) if (im.ts < minTs) minTs = im.ts;
      // một "ảnh nhỏ" cho mỗi mốc giờ (một mốc có thể mang hai dòng khi cờ yêu thích vừa đổi AW)
      const byTs = new Map();
      for (const e of m.h) {
        if (!(e[0] < minTs)) continue;
        let im = byTs.get(e[0]);
        if (!im) { im = { ts: e[0], kl: null, list: [] }; byTs.set(e[0], im); }
        if (!im.list.some((a) => a.base === e[1])) im.list.push(miniAw(e));
      }
      const extra = Array.from(byTs.values()).sort((a, b) => a.ts - b.ts);
      players[id] = extra.length ? { n: p.n, g: p.g, pts: p.pts, aw: extra.concat(p.aw) } : p;
    }
    return { exportedAt: ex.exportedAt, guilds: ex.guilds, players };
  }

  // Toàn bộ phần tính của AW Survey sau một lượt quét. data: đối tượng core.exportData() (cùng dạng file xuất). mem: sổ nhớ đã lưu (hoặc null).
  // o: { src, top, rank (ghi đè tham số xếp hạng), thresholds }. Không ném: trả { ok, mem (đã cập nhật, kể cả khi ok = false và dữ liệu đọc được), nodes | null, error | null }.
  function surveyCompute(data, mem, o) {
    o = o || {};
    const m = memNorm(mem);
    let ex;
    try { ex = SF.validateExport(data, 'kho Survey'); } catch (e) { return { ok: false, mem: m, nodes: null, error: e && e.message ? String(e.message) : 'dữ liệu Survey không đọc được' }; }
    memUpdate(m, ex, ex.exportedAt);
    try {
      const res = SR.computeAll([withMemory(ex, m)], Object.assign(rankOpts(), o.rank || {}));
      const sweep = latestFullSweepOf([data.sweeps]);
      // 0.2.3 (C74, audit T15): ĐỀ XUẤT chỉ gồm người có ảnh AW chụp TRONG lượt quét đầy đủ mới nhất (startedAt..finishedAt). Kho giữ người rất lâu; trước đây người đã rời
      // các hội được quét vẫn ở lại nút cand vô thời hạn với số liệu của lần quét cuối. Cùng cửa sổ với danh bạ (buildDirObject) nên cand luôn nằm trong dir. Khi lượt mới nhất
      // không có ai (danh bạ cũng rơi về «mọi người») thì không lọc. Chỉ lọc DÒNG DỰ BÁO của nút cand: phần tính (computeAll) và nút dir không đổi.
      let candRes = null;
      if (sweep) {
        const inWin = (ts) => ts >= sweep.startedAt && ts <= sweep.finishedAt;
        const fresh = new Set(), anyone = Object.keys(ex.players).some((id) => { const p = ex.players[id]; return p.pts.some((r) => inWin(r.ts)) || p.aw.some((im) => inWin(im.ts)); });
        if (anyone) {
          for (const id of Object.keys(ex.players)) if (ex.players[id].aw.some((im) => inWin(im.ts))) fresh.add(String(id));
          candRes = Object.assign({}, res, { forecast: Object.assign({}, res.forecast, { rows: res.forecast.rows.filter((r) => fresh.has(String(r.id))) }) });
        }
      }
      const nodes = buildNodes(res, sweep, { top: o.top, src: o.src, thresholds: o.thresholds, candRes, lvOf: (r) => { const e = m.p[r.id]; return e ? e.lv : 0; } });
      return { ok: true, mem: m, nodes, error: null };
    } catch (e) {
      return { ok: false, mem: m, nodes: null, error: e && e.message ? String(e.message) : 'lỗi khi tính đề xuất' };
    }
  }

  return {
    filter: SF, rank: SR,
    CAND, MEM, tierOf, timeGroup, buildCandItems, latestFullSweepOf, sourceTime, buildDirObject, buildNodes, rankOpts,
    memNorm, memUpdate, withMemory, surveyCompute,
  };
});

/* ===== survey_core.js ===== */
/* survey_core.js — lõi thuần của AW Survey 0.1.2 (gói C31a + C35a, SPEC_SURVEY mục 3–5, 7, 10). UMD, tên toàn cục AWSurveyCore.
 * Thuần: không DOM, không mạng, không hẹn giờ, không đọc đồng hồ thật. Thời điểm `now` (ms) do bên ngoài truyền vào MỌI lời gọi cần thời gian; số ngẫu nhiên qua opts.random.
 * Gồm: (1) toán trang xếp hạng; (2) ba hàm đọc phản hồi thành dữ liệu gọn (readRankingPage, readGuild, readAwAll; không bao giờ ném lỗi, trả { ok:false, code });
 *       (3) máy trạng thái của MỘT lượt quét (create → start / next / done / pause / resume / exportRun / exportData …), cùng trần, khử trùng và cắt bớt dữ liệu.
 * Cách dùng: m = create({ random, selfId, data?, run?, testMode? }); m.start('full'|'guilds', { guilds, gapSec }, now);
 *   vòng lặp: d = m.next(now) => { type:'send', req:{ kind, cls, method, data, label, … }, token, retry } | { type:'wait', until, state } | { type:'idle', state, reason };
 *   gửi xong gọi m.done({ ok:true, rd } | { ok:false, kind }, now, token).
 * Chỉ ba loại yêu cầu được tạo ra (danh sách trắng cứng): RankingService.getRankingList, GuildService.getGuild, AncientWonderService.getOtherPlayerAncientWonders.
 * Bí mật (khóa phiên, chữ ký, địa chỉ cổng) KHÔNG BAO GIỜ đi qua lõi này. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AWSurveyCore = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '0.2.3';
  var PAGE_ROWS = 8;                       // requestData xếp hạng: [hạng mục, trang, 8, "", "name"]
  var GUILDS_MIN = 1, GUILDS_MAX = 100, GUILDS_DEF = 50;
  var GAP_MIN = 2, GAP_MAX = 30, GAP_DEF = 3, JITTER_MS = 500;
  var HARD_MIN_MS = 1500;                  // sàn cứng: hai lần GỬI cách nhau ít nhất ngần này
  var RETRY_WAIT_MS = 30000;               // chờ trước khi thử lại đúng yêu cầu lỗi
  var REQ_CAP = 3000;                      // trần số yêu cầu mỗi lượt
  var PTS_MAX = 40, AW_MAX = 2, SWEEPS_MAX = 20, OTHERS_MAX = 20, RW_MAX = 30;   // 0.1.2: tối đa 2 ảnh AW mỗi người (trước là 3); others / oid tối đa 20 người (trước là 8; ảnh cũ ≤ 8 vẫn nạp nguyên)
  // bản thử (opts.testMode, chỉ build_survey.js --test mới bật qua survey_main.js): nới nhịp để chạy thử nhanh. Bản thật không bao giờ truyền cờ này.
  var TEST_GAP_MIN = 0.2, TEST_HARD_MIN_MS = 200, TEST_RETRY_WAIT_MS = 2000;
  // tự quét (0.1.2): lịch, trần lỗi, chờ cổng
  var AUTO_PERDAY_MIN = 1, AUTO_PERDAY_MAX = 6, AUTO_PERDAY_DEF = 3;
  var AUTO_JITTER_MS = 10 * 60000;          // lệch ngẫu nhiên đều ±10 phút quanh mốc lý thuyết
  var AUTO_MIN_GAP_MS = 3 * 3600000;        // không bao giờ bắt đầu sớm hơn 3 giờ sau lúc lượt trước BẮT ĐẦU
  var AUTO_FIRST_MIN_MS = 60000, AUTO_FIRST_SPAN_MS = 120000;   // bật tự quét: lượt đầu sau 1–3 phút
  var AUTO_FAIL_OFF = 4;                    // 4 lượt lỗi liên tiếp thì tự tắt
  var AUTO_GATEWAY_WAIT_MS = 90000;         // sau khi tải lại: tối đa 90 giây để có cổng game
  var AUTO_STALE_MS = 10 * 60000;           // dấu hiệu "chờ tải lại" cũ hơn 10 phút bị coi là lỗi
  var AUTO_DEFER_MS = 5 * 60000;            // có lượt khác đang chạy / tạm dừng sau khi tải lại: dời 5 phút (không tính lỗi)
  var AUTO_RELOAD_MIN_GAP_MS = 10 * 60000;  // chốt chặn thứ hai: hai lần tải lại tự động cách nhau ít nhất 10 phút
  var ABSENT_KEEP_MS = 14 * 86400000;       // 0.2.3 (C74, audit T15): người vắng khỏi mọi lượt quét quá 14 ngày bị xóa khỏi kho (pruneAbsent)
  var ALLOWED = ['RankingService.getRankingList', 'GuildService.getGuild', 'AncientWonderService.getOtherPlayerAncientWonders'];

  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function fail(code) { return { ok: false, code: code }; }
  function str(x) { return typeof x === 'string' ? x : ''; }
  function num(x) { return isNum(x) ? x : 0; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }

  // ---------------------------------------------------------------- toán trang
  // Số trang cho N hội: ceil((N − 1) / 8) (N = 50 → 7). Riêng N = 1 công thức cho 0 trang nhưng vẫn cần trang 0 để biết hội hạng 1, nên tối thiểu 1.
  function pageCount(n) {
    n = Math.floor(Number(n));
    if (!isFinite(n) || n < 1) n = 1;
    return Math.max(1, Math.ceil((n - 1) / PAGE_ROWS));
  }
  function pageRequestData(p) { return ['guild', p, PAGE_ROWS, '', 'name']; }
  function planPages(n) { var out = []; for (var p = 0, c = pageCount(n); p < c; p++) out.push(pageRequestData(p)); return out; }
  // Gộp các trang (mỗi trang là mảng dòng { rank, id, … } từ readRankingPage): khử trùng theo id hội (giữ dòng gặp đầu), chỉ giữ hạng ≤ n, xếp theo hạng.
  function mergePages(pages, n) {
    var seen = {}, out = [];
    for (var i = 0; i < pages.length; i++) {
      var rows = pages[i] || [];
      for (var j = 0; j < rows.length; j++) {
        var r = rows[j];
        if (!r || !isNum(r.rank) || r.rank > n || r.rank < 1 || seen[r.id]) continue;
        seen[r.id] = 1; out.push(r);
      }
    }
    out.sort(function (a, b) { return a.rank - b.rank; });
    return out;
  }

  // ---------------------------------------------------------------- đọc phản hồi
  function readRankingPage(rd) {
    if (!isObj(rd)) return fail('not_object');
    if (!Array.isArray(rd.rankings)) return fail('no_rankings');
    var rows = [], bad = 0;
    for (var i = 0; i < rd.rankings.length; i++) {
      var r = rd.rankings[i];
      if (!isObj(r) || !isNum(r.rank) || !isObj(r.guild_info) || !isNum(r.guild_info.id)) { bad++; continue; }
      rows.push({ rank: r.rank, id: r.guild_info.id, name: str(r.guild_info.name), points: num(r.points), members: num(r.member_count) });
    }
    if (rows.length === 0) return fail(bad > 0 ? 'bad_rows' : 'empty_rankings');
    return { ok: true, rows: rows, bad: bad, total: isNum(rd.length) ? rd.length : null, pageIndex: isNum(rd.pageIndex) ? rd.pageIndex : null };
  }

  function readGuild(rd) {
    if (!isObj(rd)) return fail('not_object');
    if (!isNum(rd.id)) return fail('no_id');
    if (!Array.isArray(rd.members)) return fail('no_members');
    var members = [], bad = 0;
    for (var i = 0; i < rd.members.length; i++) {
      var m = rd.members[i];
      // 0.2.3 (C74, audit T17c): mã thành viên phải là số nguyên dương. Mã 0, âm hay lẻ bị bỏ NGAY ở đây (tính vào bad), nếu không lượt quét kẹt mãi ở người đó
      // vì phần gửi chỉ nhận tham số nguyên dương.
      if (!isObj(m) || !isObj(m.player) || !isNum(m.player.player_id) || m.player.player_id <= 0 || Math.floor(m.player.player_id) !== m.player.player_id) { bad++; continue; }
      members.push({ id: m.player.player_id, name: str(m.player.name), rank: num(m.rank), score: num(m.score), online: m.player.online === true, aw: m.hasAncientWonder === true });
    }
    if (rd.members.length > 0 && members.length === 0) return fail('bad_members');
    return { ok: true, id: rd.id, name: str(rd.name), rank: isNum(rd.rank) ? rd.rank : null, points: isNum(rd.points) ? rd.points : null, members: members, bad: bad };
  }

  function levelOf(entity) {
    if (!isObj(entity)) return null;
    if (isNum(entity.level)) return entity.level;
    if (typeof entity.id === 'string') { var m = /_(\d+)$/.exec(entity.id); if (m) return Number(m[1]); }
    return null;
  }
  // KP trong một rương: cùng nghĩa với parseReward của parse.js (INS_KP_AW_<n> × số lượng); phần thưởng khác KP (mảnh rune...) bị bỏ; rương không có biểu tượng = 0
  function rewardKp(reward) {
    if (!isObj(reward) || !reward.icon) return 0;
    var list = Array.isArray(reward.rewards) ? reward.rewards : [], kp = 0;
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!isObj(r) || typeof r.subType !== 'string') continue;
      var m = /^INS_KP_AW_(\d+)$/.exec(r.subType);
      if (m) kp += Number(m[1]) * num(r.amount);
    }
    return kp;
  }
  // Một phase nghiên cứu → mảng gọn [base, level, Q, T, ownerKp, ownerPos, rows, chests, empty, others, fav, rw, oid]
  function awOf(phase, entity) {
    var contribs = Array.isArray(phase.contributions) ? phase.contributions : [];
    var ownerKp = 0, ownerSeen = false, seq = [], chests = 0, empty = 0, norm = [], rwByRank = {}, rwS = 0;
    for (var i = 0; i < contribs.length; i++) {
      var c = contribs[i];
      if (!isObj(c)) continue;
      var kp = isNum(c.knowledgePoints) && c.knowledgePoints > 0 ? c.knowledgePoints : 0;
      var isOwner = c.rank === -1 && !ownerSeen;
      if (isOwner) { ownerSeen = true; ownerKp = kp; }
      if (kp > 0) seq.push({ kp: kp, owner: isOwner });
      if (isNum(c.rank) && c.rank > 0) {
        if (c.reward !== undefined && c.reward !== null && c.reward !== false) chests++;
        // rw (như V[k] của parse.js): mỗi hạng có rương (reward là đối tượng có icon) tính một lần; hạng trùng không làm S tăng đôi
        if (isObj(c.reward) && c.reward.icon && !Object.prototype.hasOwnProperty.call(rwByRank, c.rank)) { rwByRank[c.rank] = rewardKp(c.reward); rwS++; }
        if (isObj(c.player) && c.player.player_id === -3) empty++;
        else norm.push({ rank: c.rank, kp: kp, i: i, id: isObj(c.player) && isNum(c.player.player_id) ? c.player.player_id : 0 });
      }
    }
    seq.sort(function (a, b) { return b.kp - a.kp; });       // sắp ổn định: hòa thì giữ thứ tự mảng
    var ownerPos = 0;
    for (var k = 0; k < seq.length; k++) if (seq[k].owner) { ownerPos = k + 1; break; }
    norm.sort(function (a, b) { return a.rank - b.rank || a.i - b.i; });
    var top = norm.slice(0, OTHERS_MAX);
    var others = top.map(function (x) { return x.kp; });
    // 0.1.2: phần tử thứ 13 = oid: id người chơi của các hàng trong others, cùng thứ tự, cùng độ dài (id vắng = 0)
    var oid = top.map(function (x) { return x.id; });
    // 0.1.2: phần tử thứ 12 = rw: KP của rương từng hạng, hạng 1 trước, đúng một số cho mỗi hạng có rương (kể cả hạng còn trống); hạng không có rương KP = 0
    var rw = [];
    for (var q = 1; q <= rwS && q <= RW_MAX; q++) rw.push(Object.prototype.hasOwnProperty.call(rwByRank, q) ? rwByRank[q] : 0);
    // 0.1.1: phần tử thứ 11 = fav: 1 nếu CHỦ NHÀ đánh dấu AW này là yêu thích (phase.isFavourite === true; cờ vắng = không), 0 nếu không
    return [phase.entityBaseName, levelOf(entity), phase.requiredKnowledgePoints, num(phase.investedKnowledgePoints), ownerKp, ownerPos, seq.length, chests, empty, others,
      phase.isFavourite === true ? 1 : 0, rw, oid];
  }
  // Phản hồi getOtherPlayerAncientWonders [player_id] (mọi AW của người). Chỉ phase có requiredKnowledgePoints là số (ResearchPhaseVO); phase rune bị bỏ.
  // Không có phase nghiên cứu nào KHÔNG phải lỗi (list rỗng). Hỏng: không phải đối tượng; ancientWonderPhases / cityEntities không phải mảng; hoặc đối tượng rỗng không có khóa nào của gói.
  function readAwAll(rd) {
    if (!isObj(rd)) return fail('not_object');
    var phases = rd.ancientWonderPhases, ents = rd.cityEntities;
    if ((phases === undefined || phases === null) && (ents === undefined || ents === null)) {
      if (!isObj(rd.playerInfo) && !Array.isArray(rd.cityMapEntities)) return fail('no_keys');
    }
    if (phases === undefined || phases === null) phases = [];
    else if (!Array.isArray(phases)) return fail('bad_phases');
    if (ents === undefined || ents === null) ents = [];
    else if (!Array.isArray(ents)) return fail('bad_entities');
    var byBase = {}, i;
    for (i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (isObj(e) && typeof e.base_name === 'string' && !Object.prototype.hasOwnProperty.call(byBase, e.base_name)) byBase[e.base_name] = e;
    }
    var list = [], kl = null;
    for (i = 0; i < phases.length; i++) {
      var p = phases[i];
      if (!isObj(p) || !isNum(p.requiredKnowledgePoints) || typeof p.entityBaseName !== 'string') continue;
      if (kl === null && isNum(p.receiverKpLimit)) kl = p.receiverKpLimit;
      list.push(awOf(p, Object.prototype.hasOwnProperty.call(byBase, p.entityBaseName) ? byBase[p.entityBaseName] : null));
    }
    var pid = isObj(rd.playerInfo) && isNum(rd.playerInfo.player_id) ? rd.playerInfo.player_id : null;
    return { ok: true, kl: kl, list: list, playerId: pid, name: isObj(rd.playerInfo) ? str(rd.playerInfo.name) : '' };
  }

  // ---------------------------------------------------------------- dữ liệu lưu
  function emptyData() { return { v: 1, tool: 'AW Survey', ver: VERSION, exportedAt: 0, sweeps: [], guilds: {}, players: {} }; }
  function normData(x) {
    var d = emptyData();
    if (!isObj(x)) return d;
    if (Array.isArray(x.sweeps)) d.sweeps = x.sweeps.filter(isObj).slice(-SWEEPS_MAX);
    if (isObj(x.guilds)) d.guilds = x.guilds;
    if (isObj(x.players)) d.players = x.players;
    if (isNum(x.exportedAt)) d.exportedAt = x.exportedAt;
    trimAw(d);
    return d;
  }
  // 0.1.2: mỗi người giữ tối đa AW_MAX (2) ảnh AW mới nhất; dữ liệu cũ (0.1.0 / 0.1.1: AW 10 hoặc 11 phần tử) nạp nguyên, chỉ bị cắt bớt ảnh
  function trimAw(d) {
    for (var id in d.players) {
      if (!Object.prototype.hasOwnProperty.call(d.players, id)) continue;
      var p = d.players[id];
      if (isObj(p) && Array.isArray(p.aw) && p.aw.length > AW_MAX) p.aw.splice(0, p.aw.length - AW_MAX);
    }
  }
  var KINDS = { full: 1, guilds: 1 }, STATES = { running: 1, paused: 1, done: 1, failed: 1 }, PHASES = { pages: 1, guilds: 1, players: 1 };
  function normRun(x) {
    if (!isObj(x) || x.v !== 1 || !KINDS[x.kind] || !STATES[x.state] || !isObj(x.cfg) || !isNum(x.cfg.guilds) || !isNum(x.cfg.gapSec)) return null;
    if (!PHASES[x.phase] || !Array.isArray(x.pageRows) || !Array.isArray(x.queue) || !Array.isArray(x.pq) || !isObj(x.asked)) return null;
    if (!isNum(x.pageNext) || !isNum(x.pageCount) || !isNum(x.gi) || !isNum(x.sent) || !isNum(x.dueAt) || !isNum(x.lastSendAt)) return null;
    return clone(x);
  }
  var PUBLIC = ['id', 'kind', 'startedAt', 'finishedAt', 'state', 'reason', 'cfg', 'sent', 'ok', 'err', 'guildsDone', 'playersDone', 'playersTotal', 'auto'];

  function normCfg(cfg, testMode) {
    cfg = isObj(cfg) ? cfg : {};
    var gmin = testMode ? TEST_GAP_MIN : GAP_MIN;
    var g = isNum(cfg.guilds) ? Math.floor(cfg.guilds) : GUILDS_DEF, s = isNum(cfg.gapSec) ? cfg.gapSec : GAP_DEF;
    return { guilds: clamp(g, GUILDS_MIN, GUILDS_MAX), gapSec: clamp(s, gmin, GAP_MAX) };
  }

  // ---------------------------------------------------------------- máy trạng thái
  function create(opts) {
    opts = opts || {};
    var testMode = opts.testMode === true;
    var HARD = testMode ? TEST_HARD_MIN_MS : HARD_MIN_MS, RETRY = testMode ? TEST_RETRY_WAIT_MS : RETRY_WAIT_MS;
    var random = typeof opts.random === 'function' ? opts.random : Math.random;
    var selfId = isNum(opts.selfId) ? opts.selfId : null;
    var data = normData(opts.data);
    var run = normRun(opts.run);
    var inflight = null, tokenSeq = 0;
    // 0.2.3 (C74, audit T16): mốc lần GỬI gần nhất của lõi này, không gắn với một lượt: lượt mới (start) và lượt bắt đầu sau «Xóa dữ liệu» vẫn giữ sàn 1,5 giây với lần gửi trước
    var lastSendAny = run && isNum(run.lastSendAt) ? run.lastSendAt : 0;

    function sync() {
      if (!run) return;
      var pub = {}, k;
      for (k = 0; k < PUBLIC.length; k++) pub[PUBLIC[k]] = clone(run[PUBLIC[k]] === undefined ? null : run[PUBLIC[k]]);
      for (k = 0; k < data.sweeps.length; k++) if (data.sweeps[k].id === run.id) { data.sweeps[k] = pub; return; }
      data.sweeps.push(pub);
      if (data.sweeps.length > SWEEPS_MAX) data.sweeps.splice(0, data.sweeps.length - SWEEPS_MAX);
    }
    // Đóng một lượt cũ khi bị thay: trong data.sweeps chuyển running → paused kèm lý do
    function closeOld(now) {
      if (run && (run.state === 'running' || run.state === 'paused')) { run.state = 'paused'; run.reason = 'bị thay bằng lượt mới'; sync(); }
    }

    // o.auto === true: lượt tự quét. Lỗi làm tạm dừng thì lượt KẾT THÚC ở trạng thái 'failed' (giữ dữ liệu đã thu); người dùng bấm Tạm dừng vẫn là 'paused' như thường
    function start(kind, cfg, now, o) {
      if (!KINDS[kind]) return { ok: false, why: 'bad_kind' };
      closeOld(now);
      var c = normCfg(cfg, testMode);
      // 0.2.3 (C74, audit T16): mang mốc lần gửi gần nhất sang lượt mới (trước đây đặt lại 0 nên thay lượt ngay sau một phản hồi cho hai lần gửi cách nhau dưới 1,5 giây)
      var prevSend = Math.min(now, Math.max(lastSendAny, run && isNum(run.lastSendAt) ? run.lastSendAt : 0));
      run = { v: 1, id: 'S' + Math.floor(now).toString(36) + (++tokenSeq).toString(36), kind: kind, cfg: c, startedAt: now, finishedAt: null, state: 'running', reason: null,
        sent: 0, ok: 0, err: 0, guildsDone: 0, playersDone: 0, playersTotal: 0,
        phase: 'pages', pageCount: pageCount(c.guilds), pageNext: 0, pageRows: [], total: null, queue: [], gi: 0, pq: [], asked: {}, askedN: 0,
        lastSendAt: prevSend, dueAt: now, gapMs: Math.max(HARD, c.gapSec * 1000), attempt: 0, lastKind: null, auto: o && o.auto === true ? 1 : 0 };
      sync();
      return { ok: true, id: run.id };
    }

    // ---- yêu cầu hiện tại (suy ra từ vị trí; không lưu riêng)
    function curReq() {
      if (!run || run.state !== 'running') return null;
      if (run.phase === 'pages') return { kind: 'rank', cls: 'RankingService', method: 'getRankingList', data: pageRequestData(run.pageNext), label: 'trang xếp hạng ' + run.pageNext, page: run.pageNext };
      if (run.phase === 'guilds' && run.gi < run.queue.length) { var q = run.queue[run.gi]; return { kind: 'guild', cls: 'GuildService', method: 'getGuild', data: [q[0]], label: 'hội ' + q[0], id: q[0] }; }
      if (run.phase === 'players' && run.pq.length > 0) return { kind: 'aw', cls: 'AncientWonderService', method: 'getOtherPlayerAncientWonders', data: [run.pq[0]], label: 'AW của người ' + run.pq[0], id: run.pq[0] };
      return null;
    }
    function totals() {
      if (run.kind !== 'full') { run.playersTotal = 0; return; }
      var left = Math.max(0, run.queue.length - (run.gi + 1));
      var per = run.guildsDone > 0 ? run.askedN / run.guildsDone : 20;
      run.playersTotal = run.askedN + (run.phase === 'pages' ? 0 : Math.round(left * per));
    }
    // Đưa run về trạng thái "có yêu cầu kế" hoặc "xong"
    function settle(now) {
      if (run.phase === 'pages' && run.pageNext >= run.pageCount) {
        var rows = mergePages([run.pageRows.map(function (a) { return { rank: a[0], id: a[1], name: a[2], points: a[3], members: a[4] }; })], run.cfg.guilds);
        run.queue = rows.map(function (r) { return [r.id, r.rank, r.points, r.members, r.name]; });
        run.pageRows = [];
        run.phase = 'guilds'; run.gi = 0;
      }
      if (run.phase === 'players' && run.pq.length === 0) { run.phase = 'guilds'; run.gi++; }
      if (run.phase === 'guilds' && run.gi >= run.queue.length) {
        run.state = 'done'; run.finishedAt = now; run.reason = run.queue.length === 0 ? 'bảng xếp hạng không có hội nào' : null;
        run.playersTotal = run.kind === 'full' ? run.askedN : 0;
      } else if (run.phase !== 'pages') totals();
    }

    // isErr = tạm dừng vì LỖI (không phải lệnh của người dùng). Lượt tự quét gặp lỗi thì kết thúc 'failed' thay vì 'paused'.
    function pauseRun(reason, now, isErr) {
      if (!run || run.state !== 'running') return false;
      run.reason = String(reason || 'tạm dừng');
      if (isErr === true && run.auto === 1) { run.state = 'failed'; run.finishedAt = now; run.playersTotal = run.kind === 'full' ? run.askedN : 0; }
      else run.state = 'paused';
      sync();
      return true;
    }

    function drawGap() { return Math.max(HARD, run.cfg.gapSec * 1000 + (random() * 2 - 1) * JITTER_MS); }

    function next(now) {
      if (!run) return { type: 'idle', state: 'none', reason: null };
      if (run.state !== 'running') return { type: 'idle', state: run.state, reason: run.reason };
      if (inflight) return { type: 'wait', until: now + 250, state: 'inflight' };
      settle(now);
      if (run.state !== 'running') { sync(); return { type: 'idle', state: run.state, reason: run.reason }; }
      if (run.lastSendAt > now) run.lastSendAt = now;            // đồng hồ bị lùi: không chờ vô hạn
      var floor = run.lastSendAt + HARD;
      var until = Math.max(run.dueAt, floor);
      if (until > now) return { type: 'wait', until: until, state: run.attempt > 0 ? 'retry_wait' : 'gap' };
      if (run.sent >= REQ_CAP) { pauseRun('chạm trần ' + REQ_CAP + ' yêu cầu mỗi lượt', now, true); return { type: 'idle', state: run.state, reason: run.reason }; }
      var req = curReq();
      if (!req) { pauseRun('trạng thái lượt quét không hợp lệ', now, true); return { type: 'idle', state: run.state, reason: run.reason }; }
      run.sent++; run.lastSendAt = now; lastSendAny = now; run.gapMs = drawGap();
      inflight = { token: ++tokenSeq, runId: run.id, req: req };
      sync();
      return { type: 'send', req: clone(req), token: inflight.token, retry: run.attempt > 0, state: 'sending' };
    }

    function ensurePlayer(id) {
      var key = String(id);
      var p = data.players[key];
      if (!isObj(p)) { p = data.players[key] = { n: '', g: 0, pts: [], aw: [] }; }
      if (!Array.isArray(p.pts)) p.pts = [];
      if (!Array.isArray(p.aw)) p.aw = [];
      return p;
    }
    function apply(req, rd, now) {
      var i, r;
      if (req.kind === 'rank') {
        r = readRankingPage(rd);
        if (!r.ok) return { ok: false, kind: 'shape_' + r.code };
        if (r.pageIndex !== null && r.pageIndex !== req.page) return { ok: false, kind: 'shape_wrong_page' };
        for (i = 0; i < r.rows.length; i++) { var w = r.rows[i]; run.pageRows.push([w.rank, w.id, w.name, w.points, w.members]); }
        if (req.page === 0 && r.total !== null) run.total = r.total;
        if (req.page === 0 && r.total !== null) run.pageCount = Math.min(run.pageCount, pageCount(Math.min(run.cfg.guilds, r.total)));
        run.pageNext++;
        return { ok: true };
      }
      if (req.kind === 'guild') {
        r = readGuild(rd);
        if (!r.ok) return { ok: false, kind: 'shape_' + r.code };
        if (r.id !== req.id) return { ok: false, kind: 'shape_wrong_guild' };
        var q = run.queue[run.gi];
        data.guilds[String(r.id)] = { n: r.name || str(q[4]), r: isNum(q[1]) ? q[1] : (r.rank === null ? 0 : r.rank), p: isNum(q[2]) && q[2] > 0 ? q[2] : (r.points === null ? 0 : r.points), m: r.members.length, ts: now };
        var pq = [];
        for (i = 0; i < r.members.length; i++) {
          var m = r.members[i], pl = ensurePlayer(m.id);
          pl.n = m.name; pl.g = r.id;
          pl.pts.push([now, m.score, m.online ? 1 : 0, m.rank]);
          if (pl.pts.length > PTS_MAX) pl.pts.splice(0, pl.pts.length - PTS_MAX);
          if (run.kind === 'full' && m.aw && m.id !== selfId && !run.asked[String(m.id)]) { run.asked[String(m.id)] = 1; run.askedN++; pq.push(m.id); }
        }
        run.guildsDone++;
        run.pq = pq; run.phase = 'players';        // settle() chuyển sang hội kế nếu pq rỗng (kể cả lượt nhanh)
        return { ok: true };
      }
      if (req.kind === 'aw') {
        r = readAwAll(rd);
        if (!r.ok) return { ok: false, kind: 'shape_' + r.code };
        if (r.playerId !== null && r.playerId !== req.id) return { ok: false, kind: 'shape_wrong_player' };
        var pp = ensurePlayer(req.id);
        if (!pp.n && r.name) pp.n = r.name;
        pp.aw.push({ ts: now, kl: r.kl, list: r.list });
        if (pp.aw.length > AW_MAX) pp.aw.splice(0, pp.aw.length - AW_MAX);
        run.playersDone++;
        if (run.pq[0] === req.id) run.pq.shift();
        return { ok: true };
      }
      return { ok: false, kind: 'unknown_request' };
    }
    function reasonFor(req, kind) {
      if (req.kind === 'rank' && req.page === 0) return 'tab nhẹ không gọi được bảng xếp hạng (trang 0 lỗi ' + kind + ' hai lần liên tiếp)';
      return 'lỗi ' + kind + ' hai lần liên tiếp ở ' + req.label;
    }

    function done(res, now, token) {
      if (!inflight || (token !== undefined && token !== inflight.token)) return { ignored: true };
      var inf = inflight; inflight = null;
      if (!run || run.id !== inf.runId) return { ignored: true };   // lượt đã bị thay / xóa trong lúc yêu cầu bay
      var r2 = res && res.ok === true ? apply(inf.req, res.rd, now) : { ok: false, kind: res && typeof res.kind === 'string' && res.kind ? res.kind : 'unknown' };
      var willRetry = false;
      if (r2.ok) {
        run.ok++; run.attempt = 0; run.lastKind = null;
        run.dueAt = run.lastSendAt + run.gapMs;
        if (run.state === 'running') settle(now); else if (run.state === 'paused') { /* người dùng tạm dừng trong lúc bay: giữ vị trí mới */ }
      } else {
        run.err++; run.lastKind = r2.kind;
        if (run.state === 'running') {
          if (run.attempt === 0) { run.attempt = 1; run.dueAt = now + RETRY; willRetry = true; }
          else { run.attempt = 0; pauseRun(reasonFor(inf.req, r2.kind), now, true); }
        }
      }
      sync();
      return { ok: r2.ok, kind: r2.ok ? null : r2.kind, state: run.state, willRetry: willRetry };
    }

    // Hủy yêu cầu vừa được next() cấp mà bên gửi từ chối (ví dụ ngoài danh sách trắng): không tính là đã gửi, tạm dừng với lý do.
    function abort(token, reason, now) {
      if (!inflight || token !== inflight.token) return false;
      inflight = null;
      if (run) { run.sent = Math.max(0, run.sent - 1); pauseRun(reason, now, true); sync(); }
      return true;
    }
    function pause(reason, now) { var ok = pauseRun(reason || 'tạm dừng theo lệnh', now, false); return ok; }
    function resume(now) {
      if (!run || run.state !== 'paused') return { ok: false, why: 'not_paused' };
      if (run.sent >= REQ_CAP) return { ok: false, why: 'cap' };
      run.state = 'running'; run.reason = null; run.attempt = 0;
      run.dueAt = Math.max(now, Math.min(run.lastSendAt, now) + HARD);
      sync();
      return { ok: true };
    }
    function clearAll() { data = emptyData(); run = null; return true; }
    function setSelfId(id) { selfId = isNum(id) ? id : null; }
    // 0.2.3 (C74, audit T15): xóa khỏi kho người đã VẮNG: không có dòng điểm lẫn ảnh AW nào từ mốc (refTs − keepMs) trở đi. Nơi gọi: sau một lượt ĐẦY ĐỦ kết thúc tốt,
    // refTs = lúc lượt đó bắt đầu (không dùng đồng hồ: Survey nghỉ một tháng rồi mở lại thì chưa ai bị xóa cho tới khi có lượt mới chứng minh họ vắng).
    // Trả số người đã xóa. Không đụng danh sách hội, không đụng các lượt quét.
    function pruneAbsent(refTs, keepMs) {
      if (!isNum(refTs) || !isNum(keepMs) || keepMs <= 0) return 0;
      var lo = refTs - keepMs, n = 0;
      for (var id in data.players) {
        if (!Object.prototype.hasOwnProperty.call(data.players, id)) continue;
        var p = data.players[id], last = -Infinity, i;
        if (isObj(p)) {
          if (Array.isArray(p.pts)) for (i = 0; i < p.pts.length; i++) if (Array.isArray(p.pts[i]) && isNum(p.pts[i][0]) && p.pts[i][0] > last) last = p.pts[i][0];
          if (Array.isArray(p.aw)) for (i = 0; i < p.aw.length; i++) if (isObj(p.aw[i]) && isNum(p.aw[i].ts) && p.aw[i].ts > last) last = p.aw[i].ts;
        }
        if (last < lo) { delete data.players[id]; n++; }
      }
      return n;
    }

    function progress() {
      if (!run) return null;
      var guildsTotal = run.queue.length > 0 ? run.queue.length : Math.min(run.cfg.guilds, run.total === null ? run.cfg.guilds : run.total);
      var reqLeft = 0;
      if (run.state === 'running' || run.state === 'paused') {
        // số hội CHƯA hỏi getGuild (kể cả hội đang chờ hỏi)
        var unseen = run.phase === 'pages' ? guildsTotal : Math.max(0, run.queue.length - run.gi - (run.phase === 'players' ? 1 : 0));
        reqLeft = unseen + (run.phase === 'pages' ? Math.max(0, run.pageCount - run.pageNext) : 0);
        if (run.kind === 'full') {
          var per = run.guildsDone > 0 ? run.askedN / run.guildsDone : 20;
          reqLeft += run.pq.length + Math.round(unseen * per);
        }
      }
      return { id: run.id, kind: run.kind, state: run.state, reason: run.reason, phase: run.phase, attempt: run.attempt, guildsDone: run.guildsDone, guildsTotal: guildsTotal,
        playersDone: run.playersDone, playersTotal: run.playersTotal, err: run.err, sent: run.sent, ok: run.ok, reqLeft: reqLeft, etaMs: Math.round(reqLeft * run.cfg.gapSec * 1000), cfg: clone(run.cfg), auto: run.auto === 1, startedAt: run.startedAt, finishedAt: run.finishedAt };
    }
    function getRun() { if (!run) return null; var o = {}; for (var k in run) if (Object.prototype.hasOwnProperty.call(run, k) && k !== 'asked' && k !== 'pageRows') o[k] = clone(run[k]); return o; }
    function exportRun() { return run ? clone(run) : null; }
    function exportData(now) { data.exportedAt = now; data.ver = VERSION; trimAw(data); return data; }
    // Xuất GỌN (0.1.2): cùng dạng ngoài cùng, thêm slim:1; đủ hội, đủ danh sách lượt quét; mỗi người chỉ có dòng pts và ảnh AW lấy TRONG lượt quét sweepId (từ startedAt tới finishedAt, chưa xong thì tới now).
    // Người không có dòng nào trong lượt đó bị bỏ. Trả null nếu không có lượt đó.
    function exportSlim(sweepId, now) {
      var sw = null, i;
      for (i = 0; i < data.sweeps.length; i++) if (data.sweeps[i].id === sweepId) { sw = data.sweeps[i]; break; }
      if (!sw || !isNum(sw.startedAt)) return null;
      var t0 = sw.startedAt, t1 = isNum(sw.finishedAt) ? sw.finishedAt : now;
      var out = { v: 1, tool: 'AW Survey', ver: VERSION, slim: 1, exportedAt: now, sweeps: clone(data.sweeps), guilds: clone(data.guilds), players: {} };
      for (var id in data.players) {
        if (!Object.prototype.hasOwnProperty.call(data.players, id)) continue;
        var p = data.players[id];
        if (!isObj(p)) continue;
        var pts = (Array.isArray(p.pts) ? p.pts : []).filter(function (r) { return Array.isArray(r) && isNum(r[0]) && r[0] >= t0 && r[0] <= t1; });
        var aw = (Array.isArray(p.aw) ? p.aw : []).filter(function (im) { return isObj(im) && isNum(im.ts) && im.ts >= t0 && im.ts <= t1; });
        if (pts.length === 0 && aw.length === 0) continue;
        out.players[id] = { n: str(p.n), g: num(p.g), pts: clone(pts), aw: clone(aw) };
      }
      return out;
    }

    // run nạp từ kho: nếu thiếu mục trong data.sweeps thì thêm lại (không đổi gì khác)
    if (run) sync();
    return { start: start, next: next, done: done, abort: abort, pause: pause, resume: resume, clearAll: clearAll, setSelfId: setSelfId, pruneAbsent: pruneAbsent, progress: progress, getRun: getRun,
      exportRun: exportRun, exportData: exportData, exportSlim: exportSlim, getData: function () { return data; }, hasInflight: function () { return inflight !== null; } };
  }

  // ---------------------------------------------------------------- tự quét (0.1.2): bộ lập lịch THUẦN (không đồng hồ thật, không DOM, không kho GM)
  // Trạng thái lưu (khóa GM aw_survey_auto_v1):
  //   { v:1, on, perDay (1–6), nextAt|null, lastStartAt|null, lastReloadAt|null, pending: {markedAt, reloadedAt|null}|null, sweepId|null, fails, last: {at, ok, reason, sweepId, file, exportError}|null, offReason|null }
  // Dùng: a = createAuto({ random, state }); mỗi vài giây gọi act = a.poll(now, { mode, sweepBusy }) rồi làm theo act.type:
  //   'reload'  -> gọi a.reloaded(now), LƯU trạng thái, rồi mới tải lại trang (tối đa một lần cho mỗi lượt hẹn)
  //   'start'   -> bắt đầu lượt đầy đủ (core.start(..., { auto: true })) rồi a.started(id, now)
  //   'failed' / 'deferred' / 'none' -> không phải làm gì thêm (đã cập nhật trạng thái)
  // Lượt hẹn lỗi (không có cổng sau 90 giây, bị từ chối, lượt quét kết thúc lỗi...) tính một lần lỗi; 4 lần liên tiếp thì tự tắt; một lượt thành công đặt lại về 0.
  function autoPeriodMs(perDay) { return Math.round(86400000 / perDay); }
  // Mốc kế tiếp = mốc gốc + 24h/perDay + lệch ngẫu nhiên đều ±10 phút; không bao giờ sớm hơn 3 giờ sau lúc lượt quét trước BẮT ĐẦU (lastStart, nếu có).
  function autoNextSlot(anchor, perDay, rnd, lastStart) {
    var t = anchor + autoPeriodMs(perDay) + Math.round((rnd() * 2 - 1) * AUTO_JITTER_MS);
    var floor = Math.max(anchor, isNum(lastStart) ? lastStart : anchor) + AUTO_MIN_GAP_MS;
    return Math.max(t, floor);
  }
  function normAuto(x) {
    var s = { v: 1, on: false, perDay: AUTO_PERDAY_DEF, nextAt: null, lastStartAt: null, lastReloadAt: null, pending: null, sweepId: null, fails: 0, last: null, offReason: null, lastFullAt: null };
    if (!isObj(x)) return s;
    s.on = x.on === true;
    if (isNum(x.lastFullAt)) s.lastFullAt = x.lastFullAt;       // 0.2.3 (C74, audit T13): lúc bắt đầu của lượt ĐẦY ĐỦ gần nhất, tay hay tự động (trạng thái cũ không có: null)
    if (isNum(x.perDay) && Math.floor(x.perDay) === x.perDay && x.perDay >= AUTO_PERDAY_MIN && x.perDay <= AUTO_PERDAY_MAX) s.perDay = x.perDay;
    if (isNum(x.nextAt)) s.nextAt = x.nextAt;
    if (isNum(x.lastStartAt)) s.lastStartAt = x.lastStartAt;
    if (isNum(x.lastReloadAt)) s.lastReloadAt = x.lastReloadAt;
    if (isObj(x.pending) && isNum(x.pending.markedAt)) s.pending = { markedAt: x.pending.markedAt, reloadedAt: isNum(x.pending.reloadedAt) ? x.pending.reloadedAt : null };
    if (typeof x.sweepId === 'string' && x.sweepId) s.sweepId = x.sweepId;
    if (isNum(x.fails) && x.fails >= 0) s.fails = Math.floor(x.fails);
    if (isObj(x.last) && isNum(x.last.at)) s.last = { at: x.last.at, ok: x.last.ok === true, reason: typeof x.last.reason === 'string' ? x.last.reason : null, sweepId: typeof x.last.sweepId === 'string' ? x.last.sweepId : null,
      file: typeof x.last.file === 'string' ? x.last.file : null, exportError: typeof x.last.exportError === 'string' ? x.last.exportError : null };
    if (typeof x.offReason === 'string') s.offReason = x.offReason;
    if (!s.on) { s.nextAt = null; s.pending = null; s.sweepId = null; }
    return s;
  }
  function createAuto(opts) {
    opts = opts || {};
    var rnd = typeof opts.random === 'function' ? opts.random : Math.random;
    var S = normAuto(opts.state);

    // 0.2.3 (C74, audit T13): SÀN 3 GIỜ tính cả lượt đầy đủ BẤM TAY. lastFullAt = lúc bắt đầu của lượt đầy đủ gần nhất bất kể tay hay tự động; nơi gọi đưa vào ở MỖI nhịp
    // (poll: ctx.lastFull), khi bật và khi đổi lịch. Mốc nằm trong trạng thái tự quét nên còn nguyên sau «Xóa dữ liệu». Mốc ở tương lai (đồng hồ bị chỉnh) không được nhận.
    function noteFull(t, now) { if (isNum(t) && t <= now && (S.lastFullAt === null || t > S.lastFullAt)) S.lastFullAt = t; }
    // Mốc sớm nhất được phép TẢI LẠI TRANG / BẮT ĐẦU lượt tự quét kế; null khi chưa từng có lượt đầy đủ nào.
    // Đồng hồ bị chỉnh LÙI (mốc đã lưu nằm ở tương lai): kéo mốc về «bây giờ» ĐÚNG MỘT lần, từ đó sàn là now + 3 giờ CỐ ĐỊNH. (Worker tìm ra, ca FL.3b: bản đầu kẹp
    // min(mốc + 3 giờ, now + 3 giờ) ở MỖI nhịp nên sàn trượt theo đồng hồ và tự quét không bao giờ chạy cho tới khi đồng hồ vượt mốc cũ.)
    function floorAt(now) {
      if (isNum(S.lastStartAt) && S.lastStartAt > now) S.lastStartAt = now;
      if (isNum(S.lastFullAt) && S.lastFullAt > now) S.lastFullAt = now;
      var m = isNum(S.lastStartAt) ? S.lastStartAt : null;
      if (isNum(S.lastFullAt) && (m === null || S.lastFullAt > m)) m = S.lastFullAt;
      return m === null ? null : m + AUTO_MIN_GAP_MS;
    }
    function clampNext(now) { var fl = floorAt(now); if (S.on && isNum(S.nextAt) && fl !== null && S.nextAt < fl) S.nextAt = fl; }

    function failSlot(reason, now, anchor) {
      S.pending = null;
      S.fails++;
      S.last = { at: now, ok: false, reason: String(reason).slice(0, 200), sweepId: null, file: null, exportError: null };
      return afterFail(now, anchor, reason, true);
    }
    // reschedule: true khi chưa có mốc mới (lượt hẹn lỗi trước khi bắt đầu quét); lượt đã bắt đầu thì mốc kế đã đặt lúc started()
    function afterFail(now, anchor, reason, reschedule) {
      if (S.fails >= AUTO_FAIL_OFF) {
        S.on = false; S.nextAt = null; S.pending = null; S.sweepId = null;
        S.offReason = 'tự tắt sau ' + AUTO_FAIL_OFF + ' lượt tự quét lỗi liên tiếp (lỗi cuối: ' + String(reason).slice(0, 120) + ')';
        return { type: 'failed', reason: reason, off: true };
      }
      if (reschedule || !isNum(S.nextAt)) S.nextAt = Math.max(autoNextSlot(isNum(anchor) ? anchor : now, S.perDay, rnd, S.lastStartAt), now + 1000);
      else S.nextAt = Math.max(S.nextAt, now + AUTO_FIRST_MIN_MS);
      clampNext(now);
      return { type: 'failed', reason: reason, off: false };
    }

    // Bật tự quét. lastSweepStart: lúc bắt đầu của lượt quét ĐẦY ĐỦ gần nhất (bất kể tay hay tự động), hoặc null.
    // Lượt đầu sau 1–3 phút, trừ khi một lượt đầy đủ đã bắt đầu trong 3 giờ qua: khi đó đúng 3 giờ sau lượt ấy (cộng 1–3 phút).
    // 0.2.3 (C74, audit T13): «lượt đã bắt đầu trong 3 giờ qua» gồm cả mốc ĐÃ LƯU trong trạng thái tự quét (lastStartAt, lastFullAt), nên xóa dữ liệu rồi bật lại vẫn giữ sàn.
    function turnOn(now, lastSweepStart) {
      S.on = true; S.fails = 0; S.offReason = null; S.pending = null; S.sweepId = null;
      var delay = AUTO_FIRST_MIN_MS + Math.floor(rnd() * AUTO_FIRST_SPAN_MS);
      if (isNum(lastSweepStart)) S.lastStartAt = Math.max(isNum(S.lastStartAt) ? S.lastStartAt : lastSweepStart, lastSweepStart);
      noteFull(lastSweepStart, now);
      var base = now, fl = floorAt(now);
      if (fl !== null && fl > now) base = fl;
      S.nextAt = base + delay;
      return { nextAt: S.nextAt };
    }
    function turnOff() { S.on = false; S.nextAt = null; S.pending = null; S.sweepId = null; S.offReason = null; }
    function forceOff(reason) { S.on = false; S.nextAt = null; S.pending = null; S.sweepId = null; S.offReason = String(reason).slice(0, 200); }
    // lastFull (tùy chọn, 0.2.3): lúc bắt đầu của lượt đầy đủ gần nhất trong kho, để mốc mới không sớm hơn 3 giờ sau một lượt BẤM TAY
    function setPerDay(n, now, lastFull) {
      if (!isNum(n) || Math.floor(n) !== n || n < AUTO_PERDAY_MIN || n > AUTO_PERDAY_MAX) return { ok: false, why: 'bad_perday' };
      S.perDay = n;
      noteFull(lastFull, now);
      if (S.on && S.pending === null && S.sweepId === null && isNum(S.lastStartAt)) S.nextAt = Math.max(autoNextSlot(S.lastStartAt, n, rnd, S.lastStartAt), now + AUTO_FIRST_MIN_MS);
      if (S.pending === null && S.sweepId === null) clampNext(now);
      return { ok: true };
    }

    // ctx = { mode: 'running'|'starting'|'need_login'|'refused'|..., sweepBusy: có lượt quét đang chạy hoặc tạm dừng,
    //         lastFull (0.2.3): lúc bắt đầu của lượt ĐẦY ĐỦ gần nhất trong kho (tay hay tự động) hoặc null }
    function poll(now, ctx) {
      if (!S.on) return { type: 'none' };
      noteFull(ctx ? ctx.lastFull : null, now);
      var fl = floorAt(now);
      var pd = S.pending;
      if (pd) {
        // 0.2.3 (C74, audit T13): một lượt đầy đủ bấm tay đã chen vào sau khi hẹn (trước hoặc sau lần tải lại): hủy lượt hẹn này, dời tới đúng sàn 3 giờ (không tính lỗi)
        if (fl !== null && now < fl) { S.pending = null; S.nextAt = fl; return { type: 'deferred', why: 'floor', until: fl }; }
        if (pd.reloadedAt === null) {
          if (now - pd.markedAt > AUTO_STALE_MS) return failSlot('dấu hiệu chờ tự quét đã cũ hơn 10 phút (trang không tải lại được)', now, pd.markedAt);
          return { type: 'reload' };
        }
        if (now - pd.reloadedAt > AUTO_STALE_MS) return failSlot('trang không chạy lại sau khi tải lại (quá 10 phút)', now, pd.markedAt);
        if (ctx.sweepBusy) { S.pending = null; S.nextAt = now + AUTO_DEFER_MS; return { type: 'deferred' }; }
        if (ctx.mode === 'running') return { type: 'start' };
        if (ctx.mode === 'refused') return failSlot('script từ chối chạy (thấy id tài khoản chính hoặc không xác định được tài khoản)', now, pd.markedAt);
        if (ctx.mode === 'need_login') return failSlot('không lấy được cổng game sau khi tải lại trang (hết phiên?)', now, pd.markedAt);
        if (now - pd.reloadedAt > AUTO_GATEWAY_WAIT_MS) return failSlot('không lấy được cổng game trong ' + Math.round(AUTO_GATEWAY_WAIT_MS / 1000) + ' giây sau khi tải lại trang', now, pd.markedAt);
        return { type: 'none' };
      }
      if (S.sweepId !== null) return { type: 'none' };               // đang theo dõi một lượt tự quét (chạy hoặc tạm dừng): không hẹn lượt mới
      if (fl !== null && isNum(S.nextAt) && S.nextAt < fl) S.nextAt = fl;   // 0.2.3 (T13): mốc hẹn không bao giờ sớm hơn 3 giờ sau lượt đầy đủ gần nhất (kể cả lượt bấm tay)
      if (S.nextAt === null || now < S.nextAt) return { type: 'none' };
      if (ctx.sweepBusy) return { type: 'none' };                    // không bao giờ bắt đầu khi có lượt đang chạy hoặc tạm dừng
      if (ctx.mode !== 'running' && ctx.mode !== 'need_login') return { type: 'none' };
      if (isNum(S.lastReloadAt) && now - S.lastReloadAt < AUTO_RELOAD_MIN_GAP_MS && now >= S.lastReloadAt) return { type: 'none' };   // chốt chặn chống vòng lặp tải lại
      S.pending = { markedAt: now, reloadedAt: null };
      return { type: 'reload' };
    }
    function reloaded(now) { if (S.pending && S.pending.reloadedAt === null) { S.pending.reloadedAt = now; S.lastReloadAt = now; return true; } return false; }
    function started(sweepId, startedAt, now) {
      S.pending = null; S.sweepId = sweepId; S.lastStartAt = startedAt;
      if (isNum(startedAt) && (S.lastFullAt === null || startedAt > S.lastFullAt)) S.lastFullAt = startedAt;
      S.nextAt = autoNextSlot(startedAt, S.perDay, rnd, startedAt);
    }
    // Lượt tự quét sweepId đã kết thúc: ok = hoàn tất; ngược lại reason là lý do lỗi. info = { file, exportError }
    function ended(sweepId, ok, reason, now, info) {
      if (S.sweepId === null || S.sweepId !== sweepId) return { ignored: true };
      S.sweepId = null;
      info = info || {};
      if (ok) {
        S.fails = 0;
        S.last = { at: now, ok: true, reason: null, sweepId: sweepId, file: info.file || null, exportError: info.exportError || null };
        if (!isNum(S.nextAt)) S.nextAt = Math.max(autoNextSlot(S.lastStartAt, S.perDay, rnd, S.lastStartAt), now + AUTO_FIRST_MIN_MS);
        else S.nextAt = Math.max(S.nextAt, now + AUTO_FIRST_MIN_MS);
        clampNext(now);
        return { ok: true, off: false };
      }
      S.fails++;
      S.last = { at: now, ok: false, reason: String(reason || 'lỗi').slice(0, 200), sweepId: sweepId, file: info.file || null, exportError: info.exportError || null };
      var r = afterFail(now, S.lastStartAt, reason || 'lỗi', false);
      return { ok: false, off: r.off };
    }
    function abandon() { var had = S.sweepId !== null; S.sweepId = null; return had; }
    function getState() { return JSON.parse(JSON.stringify(S)); }
    function status(now) {
      return { on: S.on, perDay: S.perDay, nextAt: S.nextAt, fails: S.fails, last: S.last ? JSON.parse(JSON.stringify(S.last)) : null, offReason: S.offReason, pending: S.pending !== null, running: S.sweepId !== null };
    }
    return { turnOn: turnOn, turnOff: turnOff, forceOff: forceOff, setPerDay: setPerDay, poll: poll, reloaded: reloaded, started: started, ended: ended, abandon: abandon, getState: getState, status: status,
      exportState: function () { return JSON.stringify(S); } };
  }

  return {
    VERSION: VERSION, create: create, createAuto: createAuto, autoNextSlot: autoNextSlot, normAuto: normAuto, pageCount: pageCount, planPages: planPages, pageRequestData: pageRequestData, mergePages: mergePages,
    readRankingPage: readRankingPage, readGuild: readGuild, readAwAll: readAwAll, normCfg: normCfg,
    limits: { PAGE_ROWS: PAGE_ROWS, GUILDS_MIN: GUILDS_MIN, GUILDS_MAX: GUILDS_MAX, GUILDS_DEF: GUILDS_DEF, GAP_MIN: GAP_MIN, GAP_MAX: GAP_MAX, GAP_DEF: GAP_DEF, JITTER_MS: JITTER_MS,
      HARD_MIN_MS: HARD_MIN_MS, RETRY_WAIT_MS: RETRY_WAIT_MS, REQ_CAP: REQ_CAP, PTS_MAX: PTS_MAX, AW_MAX: AW_MAX, SWEEPS_MAX: SWEEPS_MAX, OTHERS_MAX: OTHERS_MAX,
      TEST_GAP_MIN: TEST_GAP_MIN, TEST_HARD_MIN_MS: TEST_HARD_MIN_MS, TEST_RETRY_WAIT_MS: TEST_RETRY_WAIT_MS, ALLOWED: ALLOWED.slice(),
      AUTO_PERDAY_MIN: AUTO_PERDAY_MIN, AUTO_PERDAY_MAX: AUTO_PERDAY_MAX, AUTO_PERDAY_DEF: AUTO_PERDAY_DEF, AUTO_JITTER_MS: AUTO_JITTER_MS, AUTO_MIN_GAP_MS: AUTO_MIN_GAP_MS,
      AUTO_FIRST_MIN_MS: AUTO_FIRST_MIN_MS, AUTO_FIRST_SPAN_MS: AUTO_FIRST_SPAN_MS, AUTO_FAIL_OFF: AUTO_FAIL_OFF, AUTO_GATEWAY_WAIT_MS: AUTO_GATEWAY_WAIT_MS, AUTO_STALE_MS: AUTO_STALE_MS,
      AUTO_DEFER_MS: AUTO_DEFER_MS, AUTO_RELOAD_MIN_GAP_MS: AUTO_RELOAD_MIN_GAP_MS, RW_MAX: RW_MAX, ABSENT_KEEP_MS: ABSENT_KEEP_MS }
  };
}));

/* ===== survey_main.js ===== */
/* survey_main.js — AW Survey 0.2.3: KHẢO SÁT tìm mục tiêu, chạy ở tab nhẹ của TÀI KHOẢN PHỤ (SPEC_SURVEY 1.0 mục 2–7, gói C31a).
 * Mặc định TẮT: mới cài thì không làm gì, không chặn gì, không băng, không gửi gì. Khi được BẬT bằng menu Tampermonkey: chặn mọi script ngoài của trang /game (game không chạy),
 * đọc cổng game từ gameVars, rồi (khi người dùng bấm lệnh quét) tự gửi tối đa ba loại yêu cầu ĐỌC (xếp hạng hội, thông tin hội, bảng AW của người chơi) theo nhịp chậm,
 * một yêu cầu một lúc, và lưu dữ liệu gọn vào kho GM để xuất file. Không Telegram, không kênh nối nào khác; yêu cầu game đi bằng XMLHttpRequest của trang.
 * Phụ thuộc: AWRecorderCore (chỉ md5hex, SALTS, keyFromUrl; bản đóng băng 0.1.4) và AWSurveyCore (survey_core.js). Các hàm chặn script / đọc cổng / rào tài khoản chính / dựng và ký yêu cầu
 * được CHÉP từ scout_main.js 0.1.2 (không sửa file đó).
 * 0.1.2: TỰ QUÉT (mặc định TẮT, cần script đang BẬT): theo lịch (1–6 lượt đầy đủ mỗi ngày) tự tải lại trang MỘT lần để làm mới phiên rồi tự quét đầy đủ; xong thì tự lưu file xuất gọn
 * aw_survey_<giờ máy>_auto.json không cần bấm gì. Lượt tự quét gặp lỗi thì KẾT THÚC (không tạm dừng); 4 lượt lỗi liên tiếp thì tự tắt. Lịch và logic nằm ở AWSurveyCore.createAuto (thuần).
 * 0.2.0 (docs\SPEC_SURVEY_PUSH.md): sau MỖI lượt quét đầy đủ kết thúc tốt (tự quét hay bấm tay), tự tính ĐỀ XUẤT wishlist và DANH BẠ bằng AWCand (src\cand.js, cùng công thức với
 * tools\wish_push.js) rồi ghi hai nút `cand` và `dir` lên Firebase qua AWRelay. Chỉ GHI, không đọc gì từ Firebase; không thêm yêu cầu nào tới game. Địa chỉ Firebase và mã phòng do người dùng
 * nhập qua menu (như AW Scout); chưa nhập thì chạy như 0.1.2. Sổ nhớ hoạt động (khóa aw_survey_mem_v1) được cập nhật cuối mỗi lượt đầy đủ dù có cấu hình Firebase hay không.
 * 0.2.3 (gói C74, audit C4, V5, V9, T13–T17): (1) NHẬN DIỆN DƯƠNG TÍNH như AW Scout 0.1.6: chỉ chạy khi mã người đăng nhập (khối «user: { id }» của script nội tuyến) nằm trong danh sách
 * tài khoản phụ được phép (khóa aw_survey_allow_v1, từ hằng AW_IDENT của bản mồi hoặc menu); mã đó cũng là «mã của chính mình» để không tự hỏi AW của mình. Danh sách cấm cũ đã bỏ.
 * (2) KHÓA MỘT TAB (khóa aw_survey_lock_v1): chỉ một tab gửi / tự quét / tải lại / ghi kho / đẩy Firebase; mỗi lần nhận khóa NẠP LẠI kho, mỗi lần ghi kho đọc lại bản đang lưu trước.
 * (3) Sàn 3 giờ của tự quét tính cả lượt quét tay (lõi), sàn 1,5 giây giữ qua lần thay lượt, bấm «Tự quét: Bật» khi đang bật thì từ chối, kho xóa người vắng quá 14 ngày sau mỗi lượt đầy đủ.
 * (4) Tự báo bị tiêm MUỘN trên dải băng và bảng tình trạng.
 * 0.2.2 (gói C62): chỉ đổi số bản và header (thêm hai dòng cập nhật tự động updateURL, downloadURL ở bản thật, tools\build_survey.js); không đổi mã của survey_main.js / survey_core.js (bản dựng nhúng relay.js hiện hành, đã có đổi rc19 ở hàm write: ghi có if-match không kèm print=silent).
 * 0.2.1 (gói C42): KHÔNG đổi dòng nào của file này ngoài số bản; luật bậc A / B / C và thứ tự đề xuất đổi trong src\cand.js (công thức bản 3, docs\SPEC_SURVEY_PUSH.md mục 9).
 * BÍ MẬT: khóa phiên h, chữ ký, URL có h, giá trị json_gateway_url chỉ sống trong bộ nhớ; địa chỉ Firebase và mã phòng chỉ nằm trong kho GM; mọi chuỗi ghi kho / xuất / hiện ra / in console đều qua scrub. */
var AWSurveyMain = (function () {
  'use strict';

  var VERSION = '0.2.3';
  var KEY_ON = 'aw_survey_on_v1', KEY_DATA = 'aw_survey_data_v1', KEY_RUN = 'aw_survey_run_v1', KEY_CFG = 'aw_survey_cfg_v1', KEY_AUTO = 'aw_survey_auto_v1';
  var KEY_FB = 'aw_survey_fb_v1', KEY_ROOM = 'aw_survey_room_v1', KEY_MEM = 'aw_survey_mem_v1', KEY_PUSH = 'aw_survey_push_v1';
  var KEY_IDENT = 'aw_survey_rivals_v1';   // 0.2.3 (C72): định danh { rivals, seed, main } chép từ hằng AW_IDENT của bản mồi
  var ROOM_RE = /^[A-Za-z0-9_-]{32,64}$/;
  var PUSH_TRIES = 3, PUSH_DELAY_MS = 2000;   // đẩy đề xuất: thử tối đa 3 lần; bắt đầu 2 giây sau khi lượt quét xong
  // Bản thử (build_survey.js --test) thay đúng một dòng này: cho phép cổng cục bộ và nhịp nhanh để chạy thử với máy chủ giả. Bản thật luôn như dưới đây.
  var TEST_MODE = false, TEST_HOSTS = [];
  // 0.2.3 (C74): KEY_ALLOW = danh sách tài khoản phụ được phép chạy AW Survey (JSON { allow: [mã…], main: mã tài khoản chính | null }); KEY_LOCK = khóa một-tab;
  // TAB_KEY = tên khóa sessionStorage giữ mã tab qua lần tải lại trang. Mã nguồn KHÔNG còn chứa mã tài khoản nào (danh sách cấm BLOCKED_PLAYER_IDS đã bỏ).
  var KEY_ALLOW = 'aw_survey_allow_v1', KEY_LOCK = 'aw_survey_lock_v1', TAB_KEY = 'aw_survey_tab_v1';
  var LOCK_MS = 90000, LOCK_POLL_MS = 10000, LOCK_CONFIRM_MS = 600, ALLOW_MAX = 8, TAB_SEQ = 0;   // khóa một-tab: còn sống nếu được làm mới trong 90 giây; làm mới / thử nhận mỗi 10 giây; vừa nhận khóa thì chờ 0,6 giây rồi đọc lại mới gửi
  // Khối «user: { id: N }» của script nội tuyến trang /game = mã người ĐANG ĐĂNG NHẬP (User kiểm trên trang thật của cả hai tài khoản phụ 30/11/2026). Chép từ scout_main.js 0.1.6.
  var LOGIN_RE = /\buser\s*:\s*\{\s*id\s*:\s*(\d+)(?![\w.])/g;
  var HINT_OFF = 'Tắt AW Survey trong menu Tampermonkey rồi tải lại trang.';
  var HINT_ALLOW = 'Nếu đây đúng là tài khoản phụ: cài bản mồi của AW Survey một lần, hoặc dùng menu «AW Survey: Đặt tài khoản phụ được phép», rồi tải lại trang.';
  var STANDBY_TEXT = 'một tab khác của trình duyệt này đang giữ quyền chạy AW Survey; tab này ĐỨNG YÊN (không gửi, không tự quét, không ghi kho, không đẩy Firebase)';
  var TIMEOUT_MS = 20000;
  var HEARTBEAT_MS = 10000;
  var AUTO_POLL_MS = 4000;                // tự quét: cứ ngần này ms xem đã tới giờ / đã xong lượt chưa
  var SAVE_EVERY = 20, SAVE_MS = 30000;   // ghi kho thưa: sau mỗi 20 yêu cầu hoặc 30 giây (và ngay khi tạm dừng / xong)
  var LOG_MAX = 300;
  var SCAN_TEXT_MAX = 4000000, RESP_MAX = 4000000;
  var BANNER_ID = 'aw-survey-banner';
  var GW_RE = /["']?json_gateway_url["']?\s*[:=]\s*(["'])((?:(?!\1)[^\\\r\n])*)\1/;
  // Danh sách trắng cứng: chỉ ba cặp (lớp, hàm), đều là yêu cầu ĐỌC. Không bao giờ gửi gì khác.
  var ALLOWED = { 'RankingService.getRankingList': 1, 'GuildService.getGuild': 1, 'AncientWonderService.getOtherPlayerAncientWonders': 1 };
  var MENU = {
    on: 'AW Survey: Bật', off: 'AW Survey: Tắt', full: 'AW Survey: Quét đầy đủ (hội + AW)', quick: 'AW Survey: Quét nhanh (chỉ hội)',
    pause: 'AW Survey: Tạm dừng', resume: 'AW Survey: Tiếp tục', status: 'AW Survey: Trạng thái', exp: 'AW Survey: Xuất kết quả',
    cfg: 'AW Survey: Đặt số hội và nhịp', clear: 'AW Survey: Xóa dữ liệu', allow: 'AW Survey: Đặt tài khoản phụ được phép',
    autoOn: 'AW Survey: Tự quét: Bật', autoOff: 'AW Survey: Tự quét: Tắt', autoSched: 'AW Survey: Đặt lịch tự quét',
    fb: 'AW Survey: Đặt địa chỉ Firebase', room: 'AW Survey: Đặt mã phòng', push: 'AW Survey: Đẩy đề xuất ngay'
  };

  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function isInt(x) { return isNum(x) && Math.floor(x) === x; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtLocal(ms) { var d = new Date(ms); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function stamp(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '_' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()); }
  function errText(e) { return String(e && e.message || e); }

  // Yêu cầu do lõi cấp phải đúng danh sách trắng VÀ đúng dạng tham số, nếu không script từ chối gửi.
  function allowedReq(req) {
    if (!isObj(req) || typeof req.cls !== 'string' || typeof req.method !== 'string' || !Array.isArray(req.data)) return false;
    var k = req.cls + '.' + req.method, d = req.data;
    if (!Object.prototype.hasOwnProperty.call(ALLOWED, k) || ALLOWED[k] !== 1) return false;
    if (k === 'RankingService.getRankingList') return d.length === 5 && d[0] === 'guild' && isInt(d[1]) && d[1] >= 0 && d[1] <= 12 && d[2] === 8 && d[3] === '' && d[4] === 'name';
    return d.length === 1 && isInt(d[0]) && d[0] > 0;
  }

  // ---------------------------------------------------------------- chép từ scout_main.js 0.1.2: cổng game và giải mã json_gateway_url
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
  // 0.2.3 (C74, audit C4, T14): NHẬN DIỆN DƯƠNG TÍNH (chép từ scout_main.js 0.1.6). Trả mảng các mã người đăng nhập KHÁC NHAU tìm thấy trong các script nội tuyến (chuỗi số, bỏ số 0 đầu), tối đa 9. Thuần.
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
  // Danh sách cho phép: { allow: [mã nguyên dương…] (tối đa ALLOW_MAX, không trùng), main: mã tài khoản chính | null }. Sai dạng => null. Mã tài khoản chính nằm trong allow => null. Thuần.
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
  // Cổng phải là https trên một máy *.elvenar.com. Bản thử còn nhận các máy trong TEST_HOSTS (http hoặc https).
  function gatewayHostOk(url) {
    var m = /^(https?):\/\/([^\/:?#@]+)(?::\d+)?(?:[\/?#]|$)/i.exec(String(url));
    if (!m) return false;
    var proto = m[1].toLowerCase(), host = m[2].toLowerCase();
    if (proto === 'https' && /(^|\.)elvenar\.com$/.test(host)) return true;
    if (TEST_MODE) for (var i = 0; i < TEST_HOSTS.length; i++) if (host === TEST_HOSTS[i]) return true;
    return false;
  }

  // env: { GM_getValue, GM_setValue, GM_registerMenuCommand, win, doc, now, setTimeout, clearTimeout, random, MutationObserver, Blob, URL,
  //        prompt, confirm, alert, console, reload (tải lại trang; mặc định win.location.reload), Core (AWRecorderCore), Survey (AWSurveyCore),
  //        GM_xmlhttpRequest, Relay (AWRelay), Cand (AWCand): ba thứ này chỉ cần cho việc đẩy đề xuất; thiếu thì Survey chạy như 0.1.2 }
  function start(env) {
    var Core = env.Core, Sv = env.Survey, Relay = env.Relay || null, Cand = env.Cand || null;
    // 0.2.3 (C72, audit C2): ĐỊNH DANH (mã tài khoản chính, danh sách đối thủ, hồ sơ mồi) không còn nằm trong mã. Hằng AW_IDENT của bản mồi hợp lệ -> dùng và CHÉP vào bộ nhớ (KEY_IDENT);
    // hằng là null (bản đăng công khai) -> đọc bộ nhớ. Có thì nạp vào AWRival (AWCand lấy mã tài khoản chính và đối thủ từ đó). Chưa có: đề xuất vẫn tính và đẩy,
    // nhưng không loại được AW mà tài khoản chính đã có mặt và không gắn được cờ đối thủ; dải băng và bảng tình trạng ghi rõ. Không bao giờ ném.
    function identOk(x) { return isObj(x) && Array.isArray(x.rivals) && x.rivals.length > 0 && isNum(x.main) && x.main > 0; }
    try {
      var idStored = null, idUse = null, idRaw = env.GM_getValue(KEY_IDENT, '');
      try { var idj = typeof idRaw === 'string' && idRaw ? JSON.parse(idRaw) : null; if (identOk(idj)) idStored = idj; } catch (eI0) { idStored = null; }
      if (identOk(env.ident)) {
        idUse = JSON.parse(JSON.stringify({ rivals: env.ident.rivals, seed: isObj(env.ident.seed) ? env.ident.seed : null, main: env.ident.main }));
        if (!idStored || JSON.stringify(idStored) !== JSON.stringify(idUse)) env.GM_setValue(KEY_IDENT, JSON.stringify(idUse));
      } else if (idStored) idUse = idStored;
      if (idUse && env.Rival && typeof env.Rival.configure === 'function') env.Rival.configure(idUse);
    } catch (eId) { /* không bao giờ làm hỏng Survey */ }
    // 0.2.3 (C74, audit C4): DANH SÁCH TÀI KHOẢN PHỤ ĐƯỢC PHÉP chạy AW Survey. Hằng AW_IDENT của bản mồi có `allow` hợp lệ (ít nhất một mã) => dùng và CHÉP vào bộ nhớ (KEY_ALLOW) nếu khác;
    // không thì đọc bộ nhớ (bản mồi cài trước đó, hoặc menu «Đặt tài khoản phụ được phép»). Chưa có danh sách => Survey TỪ CHỐI chạy. Mã tài khoản chính (nếu biết) luôn bị chặn.
    var allowCfg = { allow: [], main: null }, allowSrc = 'none';
    try {
      var alStored = null, alFile = isObj(env.ident) ? normAllow({ allow: env.ident.allow, main: env.ident.main }) : null;
      try { var alRaw = env.GM_getValue(KEY_ALLOW, ''); alStored = normAllow(typeof alRaw === 'string' && alRaw ? JSON.parse(alRaw) : (isObj(alRaw) ? alRaw : null)); } catch (eA0) { alStored = null; }
      if (alFile !== null && alFile.allow.length > 0) {
        allowCfg = alFile; allowSrc = 'file';
        if (alStored === null || JSON.stringify(alStored) !== JSON.stringify(alFile)) env.GM_setValue(KEY_ALLOW, JSON.stringify(alFile));
      } else if (alStored !== null) { allowCfg = alStored; allowSrc = 'store'; }
      // Mã tài khoản chính đã có trong định danh (KEY_IDENT) thì LUÔN dùng để chặn cứng, kể cả khi danh sách đã lưu (đặt tay lúc chưa biết mã chính) lỡ chứa chính mã đó:
      // gỡ nó khỏi danh sách. (Worker tìm ra, ca ID.7b: trước đó trường hợp này bị bỏ qua nên tài khoản chính vẫn được chạy.)
      if (idUse && isPosInt(idUse.main) && allowCfg.main !== idUse.main) allowCfg = { allow: allowCfg.allow.filter(function (x) { return x !== idUse.main; }), main: idUse.main };
    } catch (eAl) { /* không bao giờ làm hỏng Survey */ }
    function identReady() { try { return !!(Cand && Cand.rank && Cand.rank.MAIN_ID > 0 && Cand.rank.DEFAULT_RIVAL_IDS.length > 0); } catch (e) { return false; } }
    var pushRetryMs = TEST_MODE ? 2000 : 30000;
    var now = env.now || function () { return Date.now(); };
    var setT = env.setTimeout || (typeof setTimeout === 'function' ? setTimeout : function () { return 0; });
    var clearT = env.clearTimeout || (typeof clearTimeout === 'function' ? clearTimeout : function () { /* không có */ });
    var gapMin = TEST_MODE ? Sv.limits.TEST_GAP_MIN : Sv.limits.GAP_MIN;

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

    // ---- nhật ký trong bộ nhớ (chỉ số đếm, mốc thời gian, mã lỗi) ----
    var logBuf = [], lastError = null;
    function logEv(ev, data) {
      var o = { t: now(), ev: ev };
      if (data) for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) { var v = data[k]; o[k] = typeof v === 'string' ? scrub(v).slice(0, 80) : (isNum(v) || typeof v === 'boolean' || v === null ? v : undefined); }
      logBuf.push(o);
      if (logBuf.length > LOG_MAX) logBuf.splice(0, logBuf.length - LOG_MAX);
    }
    function conLog(msg) { try { if (env.console && typeof env.console.log === 'function') env.console.log('[AW Survey] ' + scrub(msg)); } catch (e) { /* bỏ qua */ } }

    // ---- kho GM ----
    function readJson(k) {
      var raw = null;
      try { raw = env.GM_getValue(k, null); } catch (e) { raw = null; }
      if (isObj(raw)) return raw;
      if (typeof raw !== 'string' || raw === '') return null;
      try { var o = JSON.parse(raw); return isObj(o) ? o : null; } catch (e2) { return null; }
    }
    function loadCfg() { return Sv.normCfg(readJson(KEY_CFG), TEST_MODE); }
    function readStr(k) { var v = null; try { v = env.GM_getValue(k, null); } catch (e) { v = null; } return typeof v === 'string' && v !== '' ? v : null; }
    // Địa chỉ Firebase và mã phòng là bí mật: đưa vào scrub ngay từ đầu (cả tên máy chủ) để không lọt ra nhật ký, băng, file xuất.
    function noteFbSecrets() {
      var fb = readStr(KEY_FB), room = readStr(KEY_ROOM);
      if (fb) { addSecret(fb); var hm = /^https?:\/\/([^\/:]+)/i.exec(fb); if (hm) addSecret(hm[1]); }
      if (room) addSecret(room);
    }
    noteFbSecrets();

    // Giá trị THÔ đang lưu của một khóa, ở dạng chuỗi (để so «kho có bị nơi khác ghi không»)
    function rawOf(k) { var v = null; try { v = env.GM_getValue(k, null); } catch (e) { v = null; } return typeof v === 'string' ? v : (v === null || v === undefined ? '' : JSON.stringify(v)); }
    var loginId = null;               // 0.2.3 (C74): mã tài khoản đang đăng nhập (đã qua rào danh sách cho phép); dùng để bỏ chính mình khỏi danh sách hỏi AW (audit T14)
    var epoch = 0;                    // tăng mỗi lần nạp lại kho: phản hồi của yêu cầu gửi trước lần nạp bị bỏ
    var core = null, auto = null, autoSaved = '', autoRaw = '', dataRaw = '';
    var sinceSave = 0, lastSaveAt = now(), dirty = false;
    // 0.2.3 (C74, audit V9): nạp (lại) lõi, bộ lập lịch tự quét và mốc «bản đang lưu» từ kho GM. Gọi lúc khởi động, MỖI lần tab này nhận được khóa một-tab, và khi thấy kho đã bị nơi khác ghi.
    function loadFromStore() {
      dataRaw = rawOf(KEY_DATA); autoRaw = rawOf(KEY_AUTO);
      var parseObj = function (s) { if (!s) return null; try { var o = JSON.parse(s); return isObj(o) ? o : null; } catch (e) { return null; } };
      core = Sv.create({ random: env.random, testMode: TEST_MODE, data: parseObj(dataRaw), run: readJson(KEY_RUN), selfId: loginId });
      // ---- tự quét: trạng thái nằm ở khóa riêng KEY_AUTO; chỉ ghi khi có thay đổi (mặc định tắt thì không ghi gì)
      auto = Sv.createAuto({ random: env.random, state: parseObj(autoRaw) });
      autoSaved = auto.exportState();
      epoch++; sinceSave = 0; lastSaveAt = now(); dirty = false;
    }
    loadFromStore();
    // Tab này có được GHI kho không: script đang bật ở tab này thì phải đang giữ khóa một-tab; script tắt ở tab này (không tham gia khóa) thì chỉ khi không tab nào khác đang giữ khóa.
    function canWriteStore() { return enabled && !stopped ? holdsLock() : !otherHolder(); }
    function saveAuto() {
      var s = auto.exportState();
      if (s === autoSaved) return true;
      if (!canWriteStore()) return false;
      if (rawOf(KEY_AUTO) !== autoRaw) { storeConflict('trạng thái tự quét'); return false; }      // nơi khác vừa ghi: không ghi đè
      try { env.GM_setValue(KEY_AUTO, s); autoSaved = s; autoRaw = s; return true; } catch (e) { lastError = scrub(errText(e)); return false; }
    }
    // 0.2.3 (C74, audit V9): chỉ tab GIỮ KHÓA mới ghi kho dữ liệu, và TRƯỚC MỖI LẦN GHI đọc lại bản đang lưu: nếu nó khác bản mà tab này đã nạp / đã ghi lần trước
    // (một tab khác hay một bản cũ vừa ghi) thì KHÔNG ghi đè: bỏ dữ liệu trong bộ nhớ, nạp lại từ kho. Tab mở từ trước không còn xóa được dữ liệu của lượt quét vừa xong.
    function persist() {
      if (!core) return;
      if (!canWriteStore()) { sinceSave = 0; dirty = false; return; }
      if (rawOf(KEY_DATA) !== dataRaw) { storeConflict('dữ liệu'); return; }
      var t = now();
      try {
        var s = JSON.stringify(core.exportData(t));
        env.GM_setValue(KEY_DATA, s); dataRaw = s;
        var r = core.exportRun();
        env.GM_setValue(KEY_RUN, r ? JSON.stringify(r) : '');
        sinceSave = 0; lastSaveAt = t; dirty = false;
      } catch (e) { lastError = scrub(errText(e)); }
    }
    function storeConflict(what) {
      logEv('store_conflict', null); conLog('kho ' + what + ' đã bị nơi khác ghi: không ghi đè, nạp lại từ kho');
      loadFromStore(); lastState = null;
      if (enabled && !stopped) { noteState(); refreshBanner(); kick(0); }
    }

    // ---- trạng thái ----
    var mode = 'off';                 // off | starting | running | need_login | refused | stopped
    var reason = null, refuseHint = null, lastState = null;
    var tickT = null, hbT = null, acqT = null, autoT = null;
    var reqId = 0, stopped = false;
    var hardMs = TEST_MODE ? Sv.limits.TEST_HARD_MIN_MS : Sv.limits.HARD_MIN_MS, lastSendWall = 0;   // 0.2.3: sàn cứng giữa hai lần gửi, giữ ở tầng này để còn đúng khi lõi được nạp lại từ kho
    // 0.2.3 (C74, audit V5): bị tiêm MUỘN? Đo MỘT lần lúc bật, TRƯỚC khi lớp chặn chạm vào trang (chép từ scout_main.js 0.1.6): trang đã qua «loading», hoặc đã có script ngoài nằm sẵn.
    var lateInfo = { late: false, rs: null, ext: 0 };
    function measureLate() {
      var rs = null, ext = 0, sc = null, i;
      try { rs = env.doc && env.doc.readyState; } catch (e) { rs = null; }
      try { sc = env.doc && env.doc.scripts; } catch (e1) { sc = null; }
      if (sc && typeof sc.length === 'number') for (i = 0; i < sc.length && i < 2000; i++) { try { if (sc[i] && typeof sc[i].src === 'string' && /^https?:/i.test(sc[i].src)) ext++; } catch (e2) { /* bỏ qua */ } }
      lateInfo = { late: (typeof rs === 'string' && rs !== 'loading') || ext > 0, rs: typeof rs === 'string' ? rs : null, ext: ext };
    }

    // ---------------------------------------------------------------- 0.2.3 (C74, audit V9): KHÓA MỘT TAB (cùng cách với scout_main.js 0.1.6)
    // Mỗi hồ sơ trình duyệt chỉ MỘT tab AW Survey được gửi yêu cầu game, tự quét, tải lại trang, ghi kho và đẩy Firebase; tab khác ĐỨNG YÊN, dải băng ghi rõ.
    // Khóa GM KEY_LOCK = { id: mã tab, gen: mã lần nạp trang, at: giờ làm mới }. Tab giữ khóa làm mới mỗi LOCK_POLL_MS; khóa không được làm mới quá LOCK_MS thì tab khác được nhận.
    // Mã tab nằm trong sessionStorage của trang nên SỐNG QUA lần tự tải lại trang trước mỗi lượt tự quét: trang vừa tải lại nhận lại khóa của chính nó ngay ở lần thử đầu.
    // Tab «nhân bản» (mang cùng mã tab) ghi gen mới: tab gốc thấy gen khác thì lấy mã tab mới và nhường. Trước MỖI lần gửi và MỖI lần ghi kho đều đọc lại khóa.
    var tabGen = 'V' + (++TAB_SEQ) + '_' + now().toString(36) + '_' + Math.floor(Math.random() * 1e9).toString(36), tabKey = tabGen;   // Math.random: không rút số của env.random (giữ nguyên dãy ngẫu nhiên của lõi)
    function initTabKey() {           // chỉ gọi lúc BẬT (boot): script đang tắt thì không đụng gì tới trang, kể cả sessionStorage
      var ss = null, k = null;
      try { ss = env.win && env.win.sessionStorage; } catch (e) { ss = null; }
      try { if (ss) { k = ss.getItem(TAB_KEY); if (typeof k !== 'string' || !/^[A-Za-z0-9_]{6,60}$/.test(k)) k = null; } } catch (e1) { k = null; }
      if (k === null) { k = tabGen; try { if (ss) ss.setItem(TAB_KEY, k); } catch (e2) { /* bỏ qua */ } }
      tabKey = k;
    }
    var lead = false, leadT = null, leadReadyAt = 0, leadTries = 0;
    function lockLive(lk, t) { return !!lk && typeof lk.id === 'string' && isNum(lk.at) && lk.at > 0 && t - lk.at < LOCK_MS && lk.at - t < LOCK_MS; }   // khóa tương lai do lệch giờ không giữ mãi
    function lockMine(lk) { return !!lk && lk.id === tabKey && lk.gen === tabGen; }
    function writeLock(t) { try { env.GM_setValue(KEY_LOCK, JSON.stringify({ id: tabKey, gen: tabGen, at: t })); return true; } catch (e) { lastError = scrub(errText(e)); return false; } }
    function otherHolder() { var lk = readJson(KEY_LOCK); return lockLive(lk, now()) && !lockMine(lk); }
    function loseLead(why) {
      if (!lead) return;
      lead = false;
      logEv('lock_lost', { why: why }); conLog('nhường quyền chạy cho tab khác (' + why + '): tab này đứng yên');
      refreshBanner();
    }
    // true khi tab này ĐANG giữ khóa (đọc lại kho GM mỗi lần hỏi). Thấy khóa không còn là của mình thì tự chuyển sang đứng yên.
    function holdsLock() {
      if (!lead) return false;
      var lk = readJson(KEY_LOCK);
      if (lockMine(lk)) return true;
      if (lk && lk.id === tabKey) { tabKey = 'D' + tabGen; try { var ss = env.win && env.win.sessionStorage; if (ss) ss.setItem(TAB_KEY, tabKey); } catch (e) { /* bỏ qua */ } }
      loseLead('khóa đã thuộc tab khác');
      return false;
    }
    // atBoot = lần thử ĐẦU TIÊN của trang vừa nạp: chỉ lúc này khóa mang đúng mã tab của mình (lần nạp trước của chính tab này, đã chết) mới được nhận lại ngay.
    function tryLead(atBoot) {
      var t = now(), lk = readJson(KEY_LOCK);
      if (lockLive(lk, t) && !(atBoot === true && lk.id === tabKey)) return false;        // tab khác đang giữ và còn sống
      if (!writeLock(t)) return false;
      lead = true; leadReadyAt = t + LOCK_CONFIRM_MS;
      logEv('lock_got', null);
      return true;
    }
    // Vừa nhận được khóa: bản trong bộ nhớ của tab này có thể đã cũ (tab khác vừa quét xong) => NẠP LẠI kho rồi mới chạy tiếp
    function onLead() {
      loadFromStore(); lastState = null; loadPushState();
      if (mode === 'running') { noteState(); kick(0); }
    }
    function leadTick() {
      leadT = null;
      if (stopped || mode === 'refused') return;          // tab bị từ chối không tham gia khóa
      try {
        if (lead) { if (holdsLock()) writeLock(now()); }
        else if (tryLead(leadTries === 0)) onLead();
        leadTries++;
      } catch (e) { lastError = scrub(errText(e)); }
      refreshBanner();
      leadT = setT(leadTick, LOCK_POLL_MS);
    }
    function releaseLock() {          // trả khóa ngay (at = 0) để tab khác nhận được liền, không phải chờ hết hạn
      if (!lead) return;
      lead = false;
      try { if (lockMine(readJson(KEY_LOCK))) env.GM_setValue(KEY_LOCK, JSON.stringify({ id: tabKey, gen: tabGen, at: 0 })); } catch (e) { /* bỏ qua */ }
    }
    var gatewaySource = null, identityScan = null, blocked = { event: 0, observer: 0, setter: 0, insertion: 0 }, bannerEl = null;

    // ---------------------------------------------------------------- chặn script ngoài (chép từ scout_main.js 0.1.2)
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

    // ---------------------------------------------------------------- băng trên trang (createElement + textContent)
    function etaText(ms) {
      if (!isNum(ms) || ms <= 0) return 'sắp xong';
      if (ms < 60000) return 'còn dưới 1 phút';
      return 'còn khoảng ' + Math.ceil(ms / 60000) + ' phút';
    }
    function stateWord(s) { return s === 'running' ? 'đang chạy' : (s === 'paused' ? 'tạm dừng' : (s === 'done' ? 'xong' : (s === 'failed' ? 'đã kết thúc vì lỗi' : s))); }
    function progressLine() {
      var p = core.progress();
      if (!p) return 'chưa có lượt quét';
      var t = (p.kind === 'full' ? 'quét đầy đủ' : 'quét nhanh') + ' ' + stateWord(p.state) + ' | hội ' + p.guildsDone + '/' + p.guildsTotal;
      if (p.kind === 'full') t += ' · người ' + p.playersDone + '/' + p.playersTotal;
      t += ' · lỗi ' + p.err;
      if (p.state === 'running') t += ' · ' + etaText(p.etaMs);
      if ((p.state === 'paused' || p.state === 'failed') && p.reason) t += ' | ' + p.reason;
      if (p.auto) t += ' | tự quét';
      return t;
    }
    // 0.2.3 (C74, audit V5): câu về game trên dải băng nói ĐÚNG tình trạng (trước đây luôn ghi «game KHÔNG chạy»)
    function gameLine() {
      if (!lateInfo.late) return 'game KHÔNG chạy ở trang này (chỉ dùng cho tài khoản phụ)';
      return 'CẢNH BÁO: script được nạp MUỘN (trang đã ở «' + (lateInfo.rs || '?') + '», ' + lateInfo.ext + ' script ngoài có sẵn) nên game CÓ THỂ ĐANG CHẠY ở trang này; hãy tải lại trang';
    }
    function bannerText() {
      if (mode === 'refused') return 'AW Survey ' + VERSION + ': TỪ CHỐI hoạt động — ' + (reason || 'đây là tài khoản chính') + '. ' + (refuseHint || HINT_OFF);
      if (mode === 'stopped') return 'AW Survey ' + VERSION + ' | đã TẮT (lệnh tắt từ một tab khác); tải lại trang để game chạy bình thường';
      // 0.2.3 (C74, audit V9): tab không giữ khóa một-tab chỉ hiện đúng một câu (số liệu trong bộ nhớ của nó có thể đã cũ)
      if (!lead) return 'AW Survey ' + VERSION + ' | ' + gameLine() + ' | ĐỨNG YÊN: ' + STANDBY_TEXT + '. Đóng tab kia thì tab này tự nhận việc trong khoảng 2 phút.';
      var t = 'AW Survey ' + VERSION + ' | ' + gameLine() + ' | ' + progressLine();
      if (mode === 'need_login') t += ' | không thấy cổng game: cần đăng nhập lại (lượt quét giữ nguyên chỗ dở)';
      var as = auto.status(now());
      if (as.on) t += ' | tự quét: ' + (as.pending ? 'đang tải lại trang' : (as.running ? 'đang theo dõi lượt tự quét' : (as.nextAt === null ? 'chưa hẹn' : 'lượt kế ' + fmtLocal(as.nextAt))));
      if (pushSupported()) t += ' | ' + pushLine();
      if (pushSupported() && !identReady()) t += ' | chưa có cấu hình định danh';       // 0.2.3 (C72)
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
        el.textContent = scrub(bannerText());
        host.appendChild(el);
        bannerEl = el;
        return true;
      }
      try {
        if (!put() && typeof d.addEventListener === 'function') d.addEventListener('DOMContentLoaded', function () { try { put(); refreshBanner(); } catch (e) { /* bỏ qua */ } });
      } catch (e2) { lastError = scrub(errText(e2)); }
    }
    function refreshBanner() {
      if (!enabled) return;
      if (bannerEl === null) { ensureBanner(); }
      if (bannerEl !== null) {
        try { bannerEl.textContent = scrub(bannerText()); if (mode === 'refused') bannerEl.style.background = '#7a1f1f'; } catch (e) { /* bỏ qua */ }
      }
    }

    // ---------------------------------------------------------------- cổng game và nhận diện tài khoản (chép từ scout_main.js 0.1.2)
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
      if (url !== null && !gatewayHostOk(url)) { lastError = 'cổng game không nằm trên máy *.elvenar.com: bỏ qua'; url = null; }
      var k = url === null ? null : Core.keyFromUrl(url);
      if (k === null) return false;
      key = k; gateway = gatewayOf(url); gatewaySource = src; addSecret(gateway); addSecret(k);
      return true;
    }
    // 0.2.3 (C74, audit C4, T14): NHẬN DIỆN DƯƠNG TÍNH thay cho danh sách cấm (cùng luật với scout_main.js 0.1.6). Chỉ chạy khi đọc được ĐÚNG MỘT mã người đăng nhập từ khối
    // «user: { id }» của script nội tuyến VÀ mã đó nằm trong danh sách tài khoản phụ được phép. Mọi trường hợp khác: TỪ CHỐI. Mã đọc được cũng là «mã của chính mình»
    // để lõi bỏ khỏi danh sách hỏi AW (trước đây đọc gameVars.player_id, thứ không có trên trang thật).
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

    // ---------------------------------------------------------------- vòng lặp
    function noteState() {
      var p = core.progress(), s = p ? p.state : 'none';
      if (lastState === null) { lastState = s; return; }       // lần đầu chỉ ghi nhận trạng thái đã nạp từ kho, chưa ghi lại gì
      if (s !== lastState) {
        logEv('state', { to: s });
        conLog('lượt quét: ' + s + (p && p.reason ? ' (' + p.reason + ')' : ''));
        lastState = s;
        // 0.2.3 (C74, audit T15): lượt ĐẦY ĐỦ vừa kết thúc tốt -> xóa khỏi kho người đã vắng mọi lượt quét quá 14 ngày (tính tới lúc lượt này bắt đầu), trước khi ghi kho và tính đề xuất
        if (s === 'done' && p && p.kind === 'full' && !p.reason) {
          try { var nGone = core.pruneAbsent(p.startedAt, Sv.limits.ABSENT_KEEP_MS); if (nGone > 0) { logEv('prune', { n: nGone }); conLog('đã xóa khỏi kho ' + nGone + ' người vắng quá 14 ngày'); } } catch (eP) { lastError = scrub(errText(eP)); }
        }
        persist();
        // 0.2.0: lượt ĐẦY ĐỦ vừa kết thúc tốt (tự quét hay bấm tay) -> tính và đẩy đề xuất. Lượt lỗi / dừng / chỉ quét hội: không đẩy.
        if (s === 'done' && p && p.kind === 'full' && !p.reason) schedulePush(p.id);
      }
    }
    function kick(delay) {
      if (stopped || mode !== 'running') return;
      if (tickT !== null) clearT(tickT);
      tickT = setT(function () { tickT = null; tick(); }, delay || 0);
    }
    function tick() {
      if (stopped || mode !== 'running') return;
      // 0.2.3 (C74, audit V9): TRƯỚC MỖI LẦN GỬI đọc lại khóa một-tab. Không giữ khóa: đứng yên (leadTick gọi lại khi nhận được khóa). Vừa nhận khóa: chờ hết LOCK_CONFIRM_MS rồi đọc lại.
      if (!holdsLock()) { refreshBanner(); return; }
      var tw = leadReadyAt - now();
      if (tw > 0) { kick(tw); return; }
      // sàn cứng giữa hai lần gửi ở tầng này (audit T16): còn đúng khi lõi vừa được nạp lại từ kho hoặc lượt vừa bị thay
      var fw = lastSendWall + hardMs - now();
      if (lastSendWall > 0 && fw > 0 && fw <= hardMs) { kick(fw); return; }
      var t = now(), d;
      try { d = core.next(t); } catch (e) { lastError = scrub(errText(e)); kick(5000); return; }
      if (d.type === 'send') {
        if (!allowedReq(d.req)) {
          core.abort(d.token, 'yêu cầu ngoài danh sách trắng bị từ chối', t);
          logEv('refuse_req', null); conLog('TỪ CHỐI gửi: yêu cầu ngoài danh sách trắng');
        } else sendOne(d);
      } else if (d.type === 'wait') kick(Math.min(30000, Math.max(50, d.until - t)));
      noteState();
      refreshBanner();
    }
    function onNow() { try { var v = env.GM_getValue(KEY_ON, false); return v === true || v === 'on' || v === 'true' || v === 1; } catch (e) { return true; } }
    function heartbeat() {
      hbT = null;
      if (stopped) return;
      // 0.2.3 (C74): lệnh «Tắt» bấm ở MỘT TAB KHÁC (tab đứng yên không được ghi kho) -> tab đang giữ khóa tự tạm dừng lượt quét, ghi kho, trả khóa và dừng
      if (lead && !onNow()) {
        logEv('off_elsewhere', null); conLog('AW Survey đã được TẮT ở một tab khác: dừng');
        try { core.pause('AW Survey đã tắt', now()); } catch (e0) { /* bỏ qua */ }
        persist(); stopAll(); mode = 'stopped'; refreshBanner();
        return;
      }
      if (dirty && now() - lastSaveAt >= SAVE_MS) persist();
      refreshBanner();
      hbT = setT(heartbeat, HEARTBEAT_MS);
    }
    function startHeartbeat() { if (hbT === null && !stopped) hbT = setT(heartbeat, HEARTBEAT_MS); }

    // ---------------------------------------------------------------- gửi một yêu cầu tới game (chép từ scout_main.js 0.1.2: thân, chữ ký, header, ArrayBuffer)
    // Nhận phản hồi: tìm trong mảng VO phần tử đúng requestClass + requestMethod và responseData là đối tượng; ưu tiên phần tử có requestId trùng, không có thì lấy phần tử đầu khớp tên.
    function interpret(x, cls, method, id) {
      var st = null; try { st = x.status; } catch (e) { st = null; }
      if (st !== 200) return { ok: false, kind: 'http_' + (isNum(st) ? st : 0) };
      var text = ''; try { text = x.responseText; } catch (e2) { text = ''; }
      if (typeof text !== 'string' || text === '') return { ok: false, kind: 'empty' };
      if (text.length > RESP_MAX) return { ok: false, kind: 'too_big' };
      var data; try { data = JSON.parse(text); } catch (e3) { return { ok: false, kind: 'badjson' }; }
      var list = Array.isArray(data) ? data : (isObj(data) ? [data] : []), exact = null, first = null;
      for (var i = 0; i < list.length; i++) {
        var vo = list[i];
        if (isObj(vo) && vo.requestClass === cls && vo.requestMethod === method && isObj(vo.responseData)) {
          if (first === null) first = vo.responseData;
          if (typeof vo.requestId === 'number' && vo.requestId === id) { exact = vo.responseData; break; }
        }
      }
      var rd = exact !== null ? exact : first;
      if (rd === null) return { ok: false, kind: 'no_vo' };
      return { ok: true, rd: rd };
    }
    function sendOne(d) {
      var req = d.req, id = ++reqId;
      var json = JSON.stringify([{ __class__: 'ServerRequestVO', requestData: req.data, requestClass: req.cls, requestMethod: req.method, requestId: id }]);
      var sig = Core.md5hex(key + Core.SALTS[0] + json).slice(0, 10);
      addSig(sig);
      var text = sig + json, n = text.length, codes = [], i;
      for (i = 0; i < n; i++) codes.push(text.charCodeAt(i) & 127); // toàn ASCII (tham số chỉ là số và chuỗi ASCII)
      var t0 = now(), finished = false, ep = epoch;
      lastSendWall = t0;
      logEv('send', { k: req.kind, id: id });
      function finish(outcome, x) {
        if (finished) return;
        finished = true;
        if (ep !== epoch) { logEv('stale_resp', null); kick(0); return; }      // 0.2.3: lõi đã được nạp lại từ kho sau khi gửi: phản hồi này không còn thuộc lõi hiện tại
        var res;
        if (outcome === 'load') res = interpret(x, req.cls, req.method, id);
        else res = { ok: false, kind: outcome === 'error' ? 'network' : outcome };
        var r;
        try { r = core.done(res, now(), d.token); } catch (e) { lastError = scrub(errText(e)); r = { ignored: true }; }
        if (!r.ignored) {
          sinceSave++; dirty = true;
          if (r.ok) logEv('ok', { k: req.kind, ms: now() - t0 });
          else { logEv('err', { k: req.kind, kind: r.kind }); conLog('lỗi ' + r.kind + ' (' + req.label + ')' + (r.willRetry ? ': thử lại sau ít giây' : '')); }
          if (sinceSave >= SAVE_EVERY || now() - lastSaveAt >= SAVE_MS) persist();
        }
        noteState();
        refreshBanner();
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

    // ---------------------------------------------------------------- khởi động
    function enterRunning() {
      mode = 'running';
      core.setSelfId(loginId);                            // 0.2.3 (C74, audit T14): mã đọc từ khối «user: { id }» (đã qua rào danh sách cho phép)
      logEv('running', { src: gatewaySource });
      conLog('đã khởi động (nguồn cổng: ' + gatewaySource + ')');
      noteState(); refreshBanner(); startHeartbeat(); kick(0);
    }
    function enterNeedLogin() {
      mode = 'need_login'; reason = 'không lấy được cổng game từ gameVars / script nội tuyến';
      logEv('need_login', null); conLog('không thấy cổng game: need_login');
      refreshBanner(); startHeartbeat();
    }
    function enterRefused(why, hint) {
      mode = 'refused'; reason = why; refuseHint = hint || HINT_OFF;
      // Tab bị TỪ CHỐI không được giữ khóa một-tab và thôi giành khóa: nếu không, nó chặn một tab hợp lệ khác của cùng hồ sơ trình duyệt. Trước khi trả khóa, nếu đang giữ khóa
      // thì xét tự quét ĐÚNG MỘT lần: lượt hẹn đang chờ (trang vừa tự tải lại) được ghi là lỗi «script từ chối chạy» như trước 0.2.3 (4 lượt lỗi liên tiếp thì tự quét tự tắt).
      try { if (holdsLock()) autoStep(); } catch (e0) { lastError = scrub(errText(e0)); }
      releaseLock();
      if (leadT !== null) { try { clearT(leadT); } catch (e1) { /* bỏ qua */ } leadT = null; }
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
        var who = identify();                             // 0.2.3 (C74): nhận diện dương tính; không chắc thì từ chối
        identityScan = who.src;
        if (!who.ok) return enterRefused(who.why, who.hint);
        loginId = who.id;
        return enterRunning();
      }
      if (parsed && (rs === 'complete' || rs === null || rs === undefined)) lateTries++;
      if (lateTries > 10 || now() - bootAt > 120000) return enterNeedLogin();
      acqT = setT(acquire, 200);
    }
    function boot() {
      mode = 'starting';
      measureLate();                                      // 0.2.3: đo TRƯỚC khi lớp chặn gỡ script khỏi trang
      installBlocker();
      initTabKey();
      // Trang ĐÓNG hoặc TẢI LẠI (pagehide): trả khóa một-tab ngay, để tab mở lại (mã tab mới) nhận việc liền thay vì chờ khóa cũ hết hạn 90 giây. Không trả kịp thì tab sau chờ hết hạn như thường.
      try { if (env.win && typeof env.win.addEventListener === 'function') env.win.addEventListener('pagehide', function () { try { releaseLock(); } catch (e) { /* bỏ qua */ } }); } catch (eH) { /* bỏ qua */ }
      leadTick();                                         // 0.2.3: thử nhận khóa một-tab ngay (đồng bộ), rồi làm mới / thử lại theo nhịp
      ensureBanner(); refreshBanner();
      logEv('boot', { ver: VERSION, late: lateInfo.late }); conLog(lateInfo.late ? 'bật MUỘN (trang đã ở «' + (lateInfo.rs || '?') + '», ' + lateInfo.ext + ' script ngoài có sẵn): game có thể đang chạy ở trang này' : 'bật (game bị chặn ở trang này)');
      acquire();
      if (autoT === null) autoT = setT(autoTick, 1000);
    }

    // ---------------------------------------------------------------- tự quét (0.1.2)
    function doReload() { if (typeof env.reload === 'function') env.reload(); else env.win.location.reload(); }
    function lastFullStart() {
      var best = null, sw = core.getData().sweeps;
      for (var i = 0; i < sw.length; i++) if (isObj(sw[i]) && sw[i].kind === 'full' && isNum(sw[i].startedAt) && (best === null || sw[i].startedAt > best)) best = sw[i].startedAt;
      return best;
    }
    function sweepBusy() { var p = core.progress(); return !!p && (p.state === 'running' || p.state === 'paused'); }
    // Lưu file JSON bằng neo <a download> (cách của "Xuất kết quả"); trả tên file. Ném lỗi nếu không làm được.
    function saveJsonFile(name, json) {
      var blob = new env.Blob([json], { type: 'application/json' });
      var url = env.URL.createObjectURL(blob);
      var a = env.doc.createElement('a');
      a.href = url; a.download = name;
      (env.doc.body || env.doc.documentElement).appendChild(a);
      a.click();
      if (a.parentNode) a.parentNode.removeChild(a);
      setT(function () { try { env.URL.revokeObjectURL(url); } catch (e) { /* bỏ qua */ } }, 10000);
      return a.download;
    }
    // Lượt tự quét kết thúc (xong hoặc lỗi): lưu kho, tự xuất file gọn nếu có dữ liệu, rồi báo cho bộ lập lịch
    function autoFinish(ok, why) {
      var id = auto.getState().sweepId, info = {};
      persist();
      try {
        var ex = core.exportSlim(id, now());
        if (ex && Object.keys(ex.players).length > 0) {
          var name = 'aw_survey_' + stamp(new Date(now())) + '_auto.json';
          try { info.file = saveJsonFile(name, scrub(JSON.stringify(ex))); } catch (e1) { info.exportError = scrub(errText(e1)).slice(0, 160); lastError = 'xuất tự động lỗi: ' + info.exportError; }
        }
      } catch (e2) { info.exportError = scrub(errText(e2)).slice(0, 160); }
      var r = auto.ended(id, ok, why, now(), info);
      logEv('auto_end', { ok: ok, off: !!(r && r.off), file: !!info.file });
      conLog('tự quét: lượt ' + (ok ? 'xong' : 'LỖI (' + why + ')') + (info.file ? ' | đã lưu file ' + info.file : '') + (info.exportError ? ' | xuất file LỖI: ' + info.exportError : '') + (r && r.off ? ' | TỰ TẮT tự quét' : ''));
      saveAuto(); refreshBanner();
    }
    function autoCheckSweep() {
      var st = auto.getState();
      if (!st.on || st.sweepId === null) return;
      var p = core.progress();
      if (!p || p.id !== st.sweepId) { auto.abandon(); saveAuto(); return; }      // lượt bị thay bằng lượt khác hoặc bị xóa: thôi theo dõi, không tính lỗi
      if (p.state === 'done' && !p.reason) autoFinish(true, null);
      else if (p.state === 'done' || p.state === 'failed') autoFinish(false, p.reason || 'lượt quét kết thúc không hoàn tất');
    }
    function startAutoSweep() {
      var cfg = loadCfg(), t = now();
      var r = core.start('full', cfg, t, { auto: true });
      auto.started(r.id, t, t);
      logEv('start', { k: 'full', n: cfg.guilds, gap: cfg.gapSec, auto: 1 });
      conLog('tự quét: bắt đầu lượt đầy đủ ' + cfg.guilds + ' hội');
      saveAuto(); noteState(); persist(); refreshBanner(); kick(0);
    }
    var reloadIssuedAt = null;     // đã gọi tải lại trang lúc này: trong 30 giây sau đó đứng yên chờ trang bị thay (nếu trang không đổi thì tự chạy tiếp ở trang này)
    function autoStep() {
      if (!enabled || stopped) return;
      if (!holdsLock()) return;      // 0.2.3 (C74, audit V9): tab không giữ khóa một-tab không tự quét, không tải lại trang, không ghi trạng thái tự quét
      if (reloadIssuedAt !== null && now() - reloadIssuedAt < 30000 && now() >= reloadIssuedAt) return;
      autoCheckSweep();
      var a = auto.poll(now(), { mode: mode, sweepBusy: sweepBusy(), lastFull: lastFullStart() });      // 0.2.3 (audit T13): mỗi nhịp đưa lúc bắt đầu của lượt đầy đủ gần nhất (tay hay tự động)
      if (a.type === 'reload') {
        auto.reloaded(now());
        if (!saveAuto()) { auto.forceOff('không ghi được kho GM nên không dám tải lại trang (tránh vòng lặp tải lại)'); saveAuto(); conLog('tự quét: TỰ TẮT vì không ghi được kho'); return; }
        logEv('auto_reload', null); conLog('tự quét: tới giờ, tải lại trang một lần để làm mới phiên');
        try { doReload(); reloadIssuedAt = now(); } catch (e) { lastError = scrub(errText(e)); }
      } else if (a.type === 'start') startAutoSweep();
      else if (a.type === 'failed') { logEv('auto_slot_fail', { off: !!a.off }); conLog('tự quét: lượt hẹn LỖI (' + a.reason + ')' + (a.off ? ' | TỰ TẮT tự quét' : '')); saveAuto(); refreshBanner(); }
      else if (a.type === 'deferred') { conLog(a.why === 'floor' ? 'tự quét: chưa đủ 3 giờ sau lượt quét đầy đủ gần nhất, dời tới ' + fmtLocal(a.until) : 'tự quét: đang có lượt quét khác, dời 5 phút'); saveAuto(); refreshBanner(); }
      else saveAuto();
    }
    function autoTick() {
      autoT = null;
      if (stopped) return;
      try { autoStep(); } catch (e) { lastError = scrub(errText(e)); }
      if (!stopped) autoT = setT(autoTick, AUTO_POLL_MS);
    }
    function autoStatusLines() {
      var s = auto.status(now()), L = [];
      L.push('Tự quét: ' + (s.on ? 'BẬT' : 'TẮT') + ' | lịch ' + s.perDay + ' lượt đầy đủ mỗi ngày' + (s.on && !enabled ? ' (nhưng AW Survey đang TẮT nên chưa chạy)' : ''));
      if (s.on) L.push('Lượt tự quét kế tiếp: ' + (s.pending ? 'đang tải lại trang để bắt đầu' : (s.running ? 'đang có lượt tự quét chạy' : (s.nextAt === null ? 'chưa hẹn' : fmtLocal(s.nextAt) + ' (giờ máy)'))));
      if (s.last) L.push('Lượt tự quét gần nhất (' + fmtLocal(s.last.at) + '): ' + (s.last.ok ? 'THÀNH CÔNG' : 'LỖI — ' + (s.last.reason || '?')) + (s.last.file ? ' | file ' + s.last.file : '') + (s.last.exportError ? ' | xuất file LỖI: ' + s.last.exportError : ''));
      else L.push('Lượt tự quét gần nhất: chưa có');
      L.push('Lượt tự quét lỗi liên tiếp: ' + s.fails + '/' + Sv.limits.AUTO_FAIL_OFF);
      if (s.offReason) L.push('Tự quét đã tự tắt: ' + s.offReason);
      return L;
    }

    // ---------------------------------------------------------------- đẩy đề xuất lên Firebase (0.2.0; docs\SPEC_SURVEY_PUSH.md mục 3)
    var pushBusy = false, pushT = null;
    // Kết quả lần đẩy gần nhất (khóa KEY_PUSH): chỉ số đếm và mốc giờ; không có bí mật.
    var pushState = null;
    function loadPushState() {       // 0.2.3: gọi lại mỗi lần tab này nhận khóa một-tab (kết quả đẩy gần nhất có thể do tab khác ghi)
      var x = readJson(KEY_PUSH), s = { v: 1, at: null, ok: false, n: 0, people: 0, a: 0, b: 0, c: 0, err: null, sweepId: null };
      pushState = s;
      if (!isObj(x) || x.v !== 1) return;
      if (isNum(x.at)) s.at = x.at;
      s.ok = x.ok === true;
      ['n', 'people', 'a', 'b', 'c'].forEach(function (k) { if (isNum(x[k]) && x[k] >= 0) s[k] = x[k]; });
      if (typeof x.err === 'string') s.err = x.err.slice(0, 160);
      if (typeof x.sweepId === 'string') s.sweepId = x.sweepId.slice(0, 40);
    }
    loadPushState();
    function savePush() { if (!canWriteStore()) return; try { env.GM_setValue(KEY_PUSH, JSON.stringify(pushState)); } catch (e) { lastError = scrub(errText(e)); } }
    function fbCfg() { var fb = readStr(KEY_FB), room = readStr(KEY_ROOM); return fb && room ? { fb: fb, room: room } : null; }
    function pushSupported() { return !!Relay && !!Cand && typeof env.GM_xmlhttpRequest === 'function'; }
    function pushLine() {
      if (!pushSupported()) return 'đẩy đề xuất: bản cài này không hỗ trợ';
      if (!fbCfg()) return 'đẩy đề xuất: chưa cấu hình';
      if (pushBusy) return 'đẩy đề xuất: đang ghi';
      if (pushState.at === null) return 'đẩy đề xuất: chưa có lần nào';
      var t = 'đẩy đề xuất: ' + fmtLocal(pushState.at) + ' · ' + pushState.n + ' đề xuất (bậc A ' + pushState.a + ') · ' + pushState.people + ' người';
      return t + (pushState.ok ? ' · ok' : ' · LỖI: ' + (pushState.err || '?'));
    }
    // Tính đề xuất + danh bạ từ kho hiện tại và cập nhật sổ nhớ hoạt động (ghi lại kho). Không ném.
    function computeCand() {
      var r;
      try { r = Cand.surveyCompute(core.exportData(now()), readJson(KEY_MEM), { src: 'survey ' + VERSION }); }
      catch (e) { return { ok: false, mem: null, nodes: null, error: errText(e) }; }
      if (r && r.mem) { try { env.GM_setValue(KEY_MEM, JSON.stringify(r.mem)); } catch (e2) { lastError = scrub(errText(e2)); } }
      return r || { ok: false, mem: null, nodes: null, error: 'không có kết quả' };
    }
    function pushEnd(ok, info, done) {
      pushBusy = false;
      pushState.at = now(); pushState.ok = ok;
      pushState.err = ok ? null : scrub(String(info.err || 'lỗi')).slice(0, 160);
      if (info.nodes) {
        var tr = info.nodes.cand.tiers || {};
        pushState.n = info.nodes.cand.items.length; pushState.people = info.nodes.dir.nPeople;
        pushState.a = isNum(tr.A) ? tr.A : 0; pushState.b = isNum(tr.B) ? tr.B : 0; pushState.c = isNum(tr.C) ? tr.C : 0;
      }
      if (typeof info.sweepId === 'string') pushState.sweepId = info.sweepId.slice(0, 40);
      savePush();
      logEv('push_end', { ok: ok, n: pushState.n, people: pushState.people });
      conLog(pushLine());
      refreshBanner();
      if (typeof done === 'function') { try { done({ ok: ok }); } catch (e) { /* bỏ qua */ } }
    }
    // Tính rồi ghi hai nút `cand`, `dir`. why: 'sweep' | 'menu'. done({ ok } | { skipped }) gọi khi xong hẳn. Trả { started: true } hoặc { refused: lý do }.
    // Luôn tính trước (để sổ nhớ được cập nhật sau mỗi lượt quét) rồi mới xét cấu hình Firebase. Ghi lỗi: thử lại cùng nội dung, tối đa PUSH_TRIES lần.
    function pushNow(why, sweepId, done) {
      if (!Cand) return { refused: 'unsupported' };
      if (!canWriteStore()) return { refused: 'standby' };       // 0.2.3 (C74, audit V9): tab không giữ khóa một-tab không tính lại sổ nhớ, không đẩy Firebase
      if (pushBusy) return { refused: 'busy' };
      pushBusy = true;
      var r = computeCand(), cfg = fbCfg();
      if (!pushSupported() || !cfg) {
        pushBusy = false;
        logEv('push_skip', { why: why, cfg: !!cfg });
        refreshBanner();
        if (typeof done === 'function') { try { done({ skipped: true }); } catch (e0) { /* bỏ qua */ } }
        return { refused: cfg ? 'unsupported' : 'no_cfg' };
      }
      if (!r.ok) { pushEnd(false, { err: 'không tính được đề xuất: ' + r.error, sweepId: sweepId }, done); return { started: true }; }
      refreshBanner();
      var t0 = now();
      var nodes = [['cand', { ts: t0, s: r.nodes.candS }], ['dir', { ts: t0, s: r.nodes.dirS }]];
      logEv('push_start', { why: why, n: r.nodes.cand.items.length, people: r.nodes.dir.nPeople });
      function attempt(k) {
        var client = null, bad = null;
        try { client = Relay.createClient({ request: env.GM_xmlhttpRequest, baseUrl: cfg.fb, room: cfg.room, allowLocal: TEST_MODE }); }
        catch (e) { pushEnd(false, { err: 'cấu hình Firebase không hợp lệ', nodes: r.nodes, sweepId: sweepId }, done); return; }
        function fin() {
          try { client.stop(); } catch (e1) { /* bỏ qua */ }
          if (bad === null) { pushEnd(true, { nodes: r.nodes, sweepId: sweepId }, done); return; }
          if (k < PUSH_TRIES && !stopped) {
            logEv('push_retry', { k: k, kind: bad });
            pushT = setT(function () { pushT = null; attempt(k + 1); }, pushRetryMs);
            return;
          }
          pushEnd(false, { err: 'ghi Firebase lỗi (' + bad + ') sau ' + k + ' lần thử', nodes: r.nodes, sweepId: sweepId }, done);
        }
        function one(i) {
          if (i >= nodes.length) { fin(); return; }
          var pr;
          try { pr = client.put(nodes[i][0], nodes[i][1]); } catch (e2) { bad = nodes[i][0] + ' lỗi gọi'; fin(); return; }
          pr.then(function (res) {
            if (res && res.ok) { one(i + 1); return; }
            bad = nodes[i][0] + ' ' + (res && res.kind ? res.kind : 'lạ') + (res && res.status ? ' ' + res.status : '');
            fin();
          }, function () { bad = nodes[i][0] + ' lỗi'; fin(); });
        }
        one(0);
      }
      attempt(1);
      return { started: true };
    }
    function schedulePush(sweepId) {
      if (!Cand || stopped || pushT !== null) return;
      pushT = setT(function () { pushT = null; try { pushNow('sweep', sweepId, null); } catch (e) { pushBusy = false; lastError = scrub(errText(e)); } }, PUSH_DELAY_MS);
    }

    // ---------------------------------------------------------------- dừng
    function stopAll() {
      stopped = true;
      releaseLock();                                      // 0.2.3: trả khóa một-tab
      [tickT, hbT, acqT, autoT, pushT, leadT].forEach(function (h) { if (h !== null) { try { clearT(h); } catch (e) { /* bỏ qua */ } } });
      tickT = hbT = acqT = autoT = pushT = leadT = null;
    }

    // ---------------------------------------------------------------- lệnh menu
    // 0.2.3 (C74, audit V9): tab KHÔNG giữ khóa (đứng yên, hoặc script đang tắt ở tab này) mà cần XEM số liệu thì nạp lại từ kho trước, để không hiện / xuất bản cũ trong bộ nhớ
    function syncView() { if (!(enabled && !stopped && lead) && !pushBusy) { try { loadFromStore(); lastState = null; loadPushState(); } catch (e) { lastError = scrub(errText(e)); } } }
    // Trước một lệnh menu có GHI kho. Tab đang giữ khóa: được. Tab đứng yên: từ chối, có thông báo. Script đang tắt ở tab này (không tham gia khóa): chỉ được khi không tab nào khác
    // đang giữ khóa, và nạp lại kho trước khi làm. Trả null khi được phép, hoặc { refused: 'standby' }.
    function writeGate(what) {
      if (enabled && !stopped) { if (holdsLock()) return null; }
      else if (!otherHolder()) { syncView(); return null; }
      env.alert('AW Survey: ' + STANDBY_TEXT + ', nên không thể ' + what + ' ở đây. Hãy dùng menu ở tab kia; hoặc đóng tab kia, khoảng 2 phút sau tab này tự nhận việc.');
      return { refused: 'standby' };
    }
    function statusText() {
      syncView();
      var d = core.getData(), nG = Object.keys(d.guilds).length, nP = Object.keys(d.players).length, p = core.progress();
      var lines = ['AW Survey ' + VERSION, 'Bật: ' + (enabled ? 'CÓ' : 'KHÔNG (mặc định tắt)') + ' | chế độ: ' + (enabled ? mode : 'off')];
      if (enabled) {
        lines.push('Nguồn cổng game: ' + (gatewaySource || 'chưa lấy được') + ' | nhận diện tài khoản: ' + (identityScan || 'chưa xác định'));
        lines.push('Script ngoài đã chặn: sự kiện ' + blocked.event + ', theo dõi DOM ' + blocked.observer + ', chặn đặt src ' + blocked.setter + ', chặn lúc chèn ' + blocked.insertion);
        // 0.2.3 (C74): ba dòng mới. Không in mã tài khoản nào (bảng này hay được chụp gửi đi).
        lines.push('Tài khoản phụ được phép: ' + (allowCfg.allow.length ? allowCfg.allow.length + ' mã (nguồn: ' + (allowSrc === 'file' ? 'bản mồi' : 'bộ nhớ Tampermonkey') + ')' : 'CHƯA có danh sách') + ' | tài khoản đang đăng nhập: ' + (loginId !== null ? 'nằm trong danh sách' : (identityScan === 'user-id' ? 'đọc được mã nhưng bị từ chối' : 'chưa đọc được mã')));
        lines.push('Nạp script: ' + (lateInfo.late ? 'MUỘN (trang đã ở «' + (lateInfo.rs || '?') + '», ' + lateInfo.ext + ' script ngoài có sẵn): game CÓ THỂ đang chạy ở trang này, hãy tải lại trang' : 'đúng lúc (trước khi trang tải script của game)'));
        lines.push('Khóa một tab: ' + (lead ? 'tab này đang giữ quyền chạy AW Survey' : 'tab này ĐỨNG YÊN (tab khác đang giữ quyền chạy, hoặc chưa nhận được); số liệu dưới đây đọc từ kho'));
        if (reason) lines.push('Lý do: ' + reason);
      }
      var c = loadCfg();
      lines.push('Cấu hình: ' + c.guilds + ' hội, nhịp ' + c.gapSec + ' giây');
      lines.push('Lượt quét: ' + progressLine());
      if (p) lines.push('Yêu cầu đã gửi ' + p.sent + ' (thành công ' + p.ok + ', lỗi ' + p.err + ') | trần mỗi lượt ' + Sv.limits.REQ_CAP);
      lines.push('Dữ liệu đã thu: ' + nG + ' hội, ' + nP + ' người chơi, ' + d.sweeps.length + ' lượt quét');
      autoStatusLines().forEach(function (l) { lines.push(l); });
      if (pushSupported()) lines.push('Firebase: ' + (fbCfg() ? 'đã đặt địa chỉ và mã phòng' : 'CHƯA đủ cấu hình (menu "' + MENU.fb + '" và "' + MENU.room + '")') + ' | ' + pushLine());
      if (pushSupported() && !identReady()) lines.push('Định danh: chưa có cấu hình định danh (cài bản mồi của AW Survey một lần). Đề xuất vẫn được tính, nhưng không loại được AW mà tài khoản chính đã có mặt và không gắn được cờ đối thủ.');       // 0.2.3 (C72)
      if (lastError) lines.push('Lỗi nội bộ gần nhất: ' + lastError);
      return scrub(lines.join('\n'));
    }
    function exportJson() { return scrub(JSON.stringify(core.exportData(now()))); }
    function doStatus() { var t = statusText(); env.alert(t); return t; }
    function doExport() {
      syncView();
      return saveJsonFile('aw_survey_' + stamp(new Date(now())) + '.json', exportJson());
    }
    function doEnable() {
      var msg = 'AW Survey ' + VERSION + ' — BẬT KHẢO SÁT\n\n' +
        'Khi bật, GAME SẼ KHÔNG CHẠY ở trang này (mọi script ngoài của trang bị chặn) cho tới khi bạn tắt.\n' +
        'Khi bạn bấm lệnh quét, script tự gửi các yêu cầu ĐỌC (bảng xếp hạng hội, thông tin hội, bảng Ancient Wonder của người chơi) theo nhịp chậm và lưu kết quả gọn để xuất file.\n' +
        'CHỈ dùng ở trình duyệt hoặc hồ sơ của TÀI KHOẢN PHỤ (script chỉ chạy khi tài khoản đang đăng nhập nằm trong danh sách tài khoản phụ được phép; mọi trường hợp khác đều từ chối).\n' +
        'Tài khoản phụ được phép: ' + (allowCfg.allow.length ? 'đã đặt ' + allowCfg.allow.length + ' mã' : 'CHƯA đặt (cài bản mồi của AW Survey, hoặc menu "' + MENU.allow + '")') + '\n' +
        'Áp dụng sau khi tải lại trang; từ đó mỗi lần tải trang tự chạy. Bật không?';
      if (!env.confirm(scrub(msg))) return { cancelled: 'confirm' };
      try { env.GM_setValue(KEY_ON, true); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Survey: không ghi được thiết lập.'); return { error: true }; }
      env.alert('AW Survey: đã BẬT. Hãy TẢI LẠI TRANG để áp dụng.');
      return { on: true };
    }
    // 0.2.3 (C74): đặt tay danh sách tài khoản phụ được phép (cho bản cài từ trang công khai, chưa từng cài bản mồi). Mã tài khoản chính (nếu đã biết) không bao giờ được nhận;
    // danh sách có chứa chính tài khoản đang đăng nhập ở trang này thì hỏi lại một lần. Chép từ scout_main.js 0.1.6.
    function doSetAllow() {
      var cur = loginIdsIn(inlineTexts());
      var raw = env.prompt('AW Survey: nhập mã (id) của TÀI KHOẢN PHỤ được phép chạy AW Survey; nhiều mã thì cách nhau bằng dấu phẩy (tối đa ' + ALLOW_MAX + ' mã). KHÔNG nhập mã tài khoản chính.\n' +
        (cur.length === 1 ? 'Tài khoản đang đăng nhập ở trang này có mã: ' + cur[0] : 'Không đọc được mã tài khoản ở trang này.'), '');
      if (raw === null || raw === undefined || String(raw).trim() === '') return { cancelled: 'prompt' };
      var parts = String(raw).split(/[\s,;]+/).filter(function (x) { return x !== ''; });
      var v = normAllow({ allow: parts, main: allowCfg.main });
      if (v === null || v.allow.length === 0) { env.alert('AW Survey: danh sách KHÔNG hợp lệ (cần 1–' + ALLOW_MAX + ' mã là số nguyên dương, không gồm mã tài khoản chính; không lưu).'); return { refused: 'bad_allow' }; }
      if (cur.length === 1 && v.allow.indexOf(Number(cur[0])) >= 0) {
        if (!env.confirm('AW Survey: bạn sắp cho phép tài khoản ĐANG ĐĂNG NHẬP ở trang này (mã ' + cur[0] + ') chạy AW Survey. Chỉ đồng ý nếu đây là TÀI KHOẢN PHỤ, không phải tài khoản chính. Tiếp tục không?')) return { cancelled: 'confirm' };
      }
      try { env.GM_setValue(KEY_ALLOW, JSON.stringify(v)); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Survey: không ghi được danh sách tài khoản phụ.'); return { error: true }; }
      env.alert('AW Survey: tài khoản phụ được phép: đã đặt ' + v.allow.length + ' mã. Tải lại trang để áp dụng.' + (allowSrc === 'file' ? ' Lưu ý: bản đang cài có sẵn danh sách trong file, danh sách đó sẽ được dùng và ghi đè lại.' : ''));
      return { set: v.allow.length };
    }
    function doDisable() {
      try { env.GM_setValue(KEY_ON, false); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Survey: không ghi được thiết lập.'); return { error: true }; }
      if (enabled && !stopped) {
        // 0.2.3 (C74, audit V9): chỉ tab đang giữ khóa mới tạm dừng lượt quét và ghi kho. Tab đứng yên chỉ đặt thiết lập TẮT rồi dừng: tab đang giữ khóa thấy thiết lập này ở
        // nhịp tim kế (tối đa 10 giây) và tự tạm dừng, ghi kho, dừng. Tab cũ không còn ghi đè kho bằng dữ liệu trong bộ nhớ của nó.
        if (holdsLock()) { try { core.pause('AW Survey đã tắt', now()); } catch (e2) { /* bỏ qua */ } persist(); }
        stopAll();
      }
      env.alert('AW Survey: đã TẮT. Tải lại trang để game chạy bình thường.');
      return { on: false };
    }
    function canSweep(what) {
      if (!enabled) { env.alert('AW Survey: đang TẮT. Hãy bật bằng menu "' + MENU.on + '" rồi tải lại trang.'); return { refused: 'off' }; }
      if (mode !== 'running') { env.alert('AW Survey: chưa sẵn sàng (chế độ: ' + mode + (reason ? ' — ' + scrub(reason) : '') + '), không thể ' + what + '.'); return { refused: mode }; }
      return writeGate(what);
    }
    function doStart(kind) {
      var no = canSweep('bắt đầu lượt quét');
      if (no) return no;
      var cur = core.progress();
      if (cur && (cur.state === 'running' || cur.state === 'paused')) {
        if (!env.confirm('AW Survey: lượt quét hiện tại còn ' + stateWord(cur.state) + ' (' + progressLine() + '). Bắt đầu lượt mới sẽ ĐÓNG lượt cũ (ghi "tạm dừng — bị thay bằng lượt mới"). Tiếp tục không?')) return { cancelled: 'confirm' };
      }
      var cfg = loadCfg();
      var r = core.start(kind, cfg, now());
      logEv('start', { k: kind, n: cfg.guilds, gap: cfg.gapSec });
      noteState(); persist(); refreshBanner(); kick(0);
      return { started: kind, cfg: cfg, id: r.id };
    }
    function doFull() { return doStart('full'); }
    function doQuick() { return doStart('guilds'); }
    function doPause() {
      var gate = writeGate('tạm dừng lượt quét');
      if (gate) return gate;
      var p = core.progress();
      if (!p || p.state !== 'running') { env.alert('AW Survey: không có lượt quét nào đang chạy.'); return { refused: 'not_running' }; }
      core.pause('tạm dừng theo lệnh', now());
      noteState(); persist(); refreshBanner();
      return { paused: true };
    }
    function doResume() {
      var no = canSweep('chạy tiếp');
      if (no) return no;
      var p = core.progress();
      if (!p || p.state !== 'paused') { env.alert('AW Survey: không có lượt quét nào đang tạm dừng.'); return { refused: 'not_paused' }; }
      var r = core.resume(now());
      if (!r.ok) {
        env.alert(r.why === 'cap' ? 'AW Survey: lượt quét đã chạm trần ' + Sv.limits.REQ_CAP + ' yêu cầu, không chạy tiếp được. Hãy xuất kết quả rồi bắt đầu lượt mới.' : 'AW Survey: không chạy tiếp được.');
        return { refused: r.why };
      }
      noteState(); persist(); refreshBanner(); kick(0);
      return { resumed: true };
    }
    function doSetCfg() {
      var cur = loadCfg();
      var g = env.prompt('AW Survey: số hội cần quét (số nguyên từ 1 đến 100).', String(cur.guilds));
      if (g === null || g === undefined) return { cancelled: 'prompt' };
      var s = env.prompt('AW Survey: nhịp giữa hai yêu cầu, tính bằng giây (từ ' + gapMin + ' đến ' + Sv.limits.GAP_MAX + ').', String(cur.gapSec));
      if (s === null || s === undefined) return { cancelled: 'prompt' };
      var gs = String(g).trim(), ss = String(s).trim().replace(',', '.');
      var gv = /^\d{1,4}$/.test(gs) ? Number(gs) : NaN, sv = /^\d{1,3}(\.\d{1,3})?$/.test(ss) ? Number(ss) : NaN;
      if (!(gv >= Sv.limits.GUILDS_MIN && gv <= Sv.limits.GUILDS_MAX)) { env.alert('AW Survey: số hội KHÔNG hợp lệ (cần số nguyên từ 1 đến 100; không lưu).'); return { refused: 'bad_guilds' }; }
      if (!(sv >= gapMin && sv <= Sv.limits.GAP_MAX)) { env.alert('AW Survey: nhịp KHÔNG hợp lệ (cần từ ' + gapMin + ' đến ' + Sv.limits.GAP_MAX + ' giây; không lưu).'); return { refused: 'bad_gap' }; }
      try { env.GM_setValue(KEY_CFG, JSON.stringify({ guilds: gv, gapSec: sv })); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Survey: không ghi được cấu hình.'); return { error: true }; }
      env.alert('AW Survey: đã đặt ' + gv + ' hội, nhịp ' + sv + ' giây (áp dụng cho lượt quét mới).');
      return { set: { guilds: gv, gapSec: sv } };
    }
    function doAutoOn() {
      if (!enabled) { env.alert('AW Survey: đang TẮT. Hãy bật bằng menu "' + MENU.on + '" rồi tải lại trang trước khi bật tự quét.'); return { refused: 'off' }; }
      if (mode === 'refused') { env.alert('AW Survey: đang TỪ CHỐI hoạt động (' + scrub(reason || 'tài khoản chính') + '), không bật tự quét được.'); return { refused: 'refused' }; }
      var gate = writeGate('bật tự quét');
      if (gate) return gate;
      var s0 = auto.status(now());
      // 0.2.3 (C74, audit T17d): tự quét ĐANG BẬT mà bấm «Bật» lần nữa thì từ chối, giữ nguyên lịch và lượt đang theo dõi (trước đây lượt tự quét đang chạy bị mất theo dõi, xong mà không tự lưu file)
      if (s0.on) {
        env.alert('AW Survey: tự quét đang BẬT rồi (' + (s0.pending ? 'đang tải lại trang để bắt đầu' : (s0.running ? 'đang có lượt tự quét chạy' : (s0.nextAt === null ? 'chưa hẹn' : 'lượt kế ' + fmtLocal(s0.nextAt) + ' giờ máy'))) + '). Không đổi gì. Muốn đổi lịch thì dùng "' + MENU.autoSched + '"; muốn bật lại từ đầu thì tắt tự quét trước.');
        return { refused: 'already_on' };
      }
      var msg = 'AW Survey ' + VERSION + ' — BẬT TỰ QUÉT\n\n' +
        'Theo lịch ' + s0.perDay + ' lượt mỗi ngày (đổi bằng "' + MENU.autoSched + '"), script tự TẢI LẠI TRANG một lần rồi tự chạy lượt quét đầy đủ ' + loadCfg().guilds + ' hội, mỗi lượt kéo dài vài chục phút tới hơn một giờ.\n' +
        'Mỗi lượt xong script tự lưu một file aw_survey_..._auto.json vào thư mục tải về của trình duyệt (không hỏi). Lượt lỗi thì kết thúc, không dừng chờ; sau 4 lượt lỗi liên tiếp tự tắt.\n' +
        'Cần để tab này mở. CHỈ dùng cho TÀI KHOẢN PHỤ. Bật tự quét không?';
      if (!env.confirm(scrub(msg))) return { cancelled: 'confirm' };
      var r = auto.turnOn(now(), lastFullStart());
      if (!saveAuto()) { auto.turnOff(); env.alert('AW Survey: không ghi được thiết lập tự quét.'); return { error: true }; }
      logEv('auto_on', null); refreshBanner();
      env.alert('AW Survey: đã BẬT tự quét. Lượt đầu lúc ' + fmtLocal(r.nextAt) + ' (giờ máy).');
      return { autoOn: true, nextAt: r.nextAt };
    }
    function doAutoOff() {
      var gate = writeGate('tắt tự quét');
      if (gate) return gate;
      auto.turnOff();
      if (!saveAuto()) { env.alert('AW Survey: không ghi được thiết lập tự quét.'); return { error: true }; }
      logEv('auto_off', null); refreshBanner();
      env.alert('AW Survey: đã TẮT tự quét.');
      return { autoOn: false };
    }
    function doAutoSched() {
      var gate = writeGate('đặt lịch tự quét');
      if (gate) return gate;
      var cur = auto.status(now());
      var v = env.prompt('AW Survey: số lượt quét đầy đủ tự động mỗi ngày (số nguyên từ ' + Sv.limits.AUTO_PERDAY_MIN + ' đến ' + Sv.limits.AUTO_PERDAY_MAX + ').', String(cur.perDay));
      if (v === null || v === undefined) return { cancelled: 'prompt' };
      var vs = String(v).trim();
      var n = /^\d{1,2}$/.test(vs) ? Number(vs) : NaN;
      if (!(n >= Sv.limits.AUTO_PERDAY_MIN && n <= Sv.limits.AUTO_PERDAY_MAX)) { env.alert('AW Survey: số lượt mỗi ngày KHÔNG hợp lệ (cần số nguyên từ ' + Sv.limits.AUTO_PERDAY_MIN + ' đến ' + Sv.limits.AUTO_PERDAY_MAX + '; không lưu).'); return { refused: 'bad_perday' }; }
      auto.setPerDay(n, now(), lastFullStart());          // 0.2.3 (audit T13): mốc mới không sớm hơn 3 giờ sau lượt đầy đủ gần nhất, kể cả lượt bấm tay
      if (!saveAuto()) { env.alert('AW Survey: không ghi được lịch tự quét.'); return { error: true }; }
      refreshBanner();
      var s = auto.status(now());
      env.alert('AW Survey: đã đặt ' + n + ' lượt tự quét mỗi ngày.' + (s.on && s.nextAt !== null ? ' Lượt kế tiếp lúc ' + fmtLocal(s.nextAt) + ' (giờ máy).' : ' (Tự quét đang TẮT.)'));
      return { perDay: n };
    }
    function doClear() {
      var gate = writeGate('xóa dữ liệu');
      if (gate) return gate;
      if (!env.confirm('AW Survey: XÓA TOÀN BỘ dữ liệu đã thu (hội, người chơi, ảnh AW, mọi lượt quét)? Không hoàn tác được. Nên xuất kết quả trước. Xóa không?')) return { cancelled: 'confirm' };
      core.clearAll();
      try { env.GM_setValue(KEY_DATA, ''); env.GM_setValue(KEY_RUN, ''); env.GM_setValue(KEY_MEM, ''); dataRaw = ''; } catch (e) { lastError = scrub(errText(e)); env.alert('AW Survey: không ghi được kho.'); return { error: true }; }
      lastState = null; sinceSave = 0; dirty = false;
      refreshBanner();
      env.alert('AW Survey: đã xóa dữ liệu.');
      return { cleared: true };
    }
    // ---- cấu hình Firebase (0.2.0; như AW Scout). Giá trị không bao giờ được hiện lại.
    function validFb(b) {
      try { return !!Relay && Relay.validateConfig({ request: function () { }, baseUrl: b, room: new Array(33).join('a'), allowLocal: TEST_MODE }).ok === true; } catch (e) { return false; }
    }
    function cfgDoneText() { return fbCfg() ? ' Đã đủ cấu hình: đề xuất sẽ tự được đẩy sau mỗi lượt quét đầy đủ; muốn đẩy ngay thì dùng "' + MENU.push + '".' : ''; }
    function doSetFb() {
      if (!pushSupported()) { env.alert('AW Survey: bản cài này không có phần đẩy đề xuất.'); return { refused: 'unsupported' }; }
      var raw = env.prompt('AW Survey: nhập địa chỉ Firebase Realtime Database (dạng https://…firebaseio.com hoặc …firebasedatabase.app; cùng địa chỉ đã nhập cho AW Scout). Giá trị sẽ không được hiện lại.', '');
      if (raw === null || raw === undefined || String(raw).trim() === '') return { cancelled: 'prompt' };
      var b = String(raw).trim().replace(/\/+$/, '');
      if (!validFb(b)) { env.alert('AW Survey: địa chỉ Firebase KHÔNG hợp lệ (không lưu).'); return { refused: 'bad_fb' }; }
      try { env.GM_setValue(KEY_FB, b); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Survey: không ghi được địa chỉ Firebase.'); return { error: true }; }
      noteFbSecrets(); refreshBanner();
      env.alert('AW Survey: địa chỉ Firebase: đã đặt.' + (fbCfg() ? cfgDoneText() : ' Còn thiếu mã phòng (menu "' + MENU.room + '").'));
      return { set: true };
    }
    function doSetRoom() {
      if (!pushSupported()) { env.alert('AW Survey: bản cài này không có phần đẩy đề xuất.'); return { refused: 'unsupported' }; }
      var raw = env.prompt('AW Survey: nhập mã phòng (chuỗi 32–64 ký tự chữ, số, gạch; cùng mã đã nhập cho AW Scout). Giá trị sẽ không được hiện lại.', '');
      if (raw === null || raw === undefined || String(raw).trim() === '') return { cancelled: 'prompt' };
      var r = String(raw).trim();
      if (!ROOM_RE.test(r)) { env.alert('AW Survey: mã phòng KHÔNG hợp lệ (cần 32–64 ký tự chữ, số, gạch; không lưu).'); return { refused: 'bad_room' }; }
      try { env.GM_setValue(KEY_ROOM, r); } catch (e) { lastError = scrub(errText(e)); env.alert('AW Survey: không ghi được mã phòng.'); return { error: true }; }
      noteFbSecrets(); refreshBanner();
      env.alert('AW Survey: mã phòng: đã đặt.' + (fbCfg() ? cfgDoneText() : ' Còn thiếu địa chỉ Firebase (menu "' + MENU.fb + '").'));
      return { set: true };
    }
    function doPushNow() {
      if (!pushSupported()) { env.alert('AW Survey: bản cài này không có phần đẩy đề xuất.'); return { refused: 'unsupported' }; }
      if (mode === 'refused') { env.alert('AW Survey: đang TỪ CHỐI hoạt động (' + scrub(reason || 'tài khoản chính') + '), không đẩy đề xuất.'); return { refused: 'refused' }; }
      if (!fbCfg()) { env.alert('AW Survey: chưa đặt đủ địa chỉ Firebase và mã phòng (menu "' + MENU.fb + '" và "' + MENU.room + '").'); return { refused: 'no_cfg' }; }
      var gate = writeGate('đẩy đề xuất');
      if (gate) return gate;
      if (sweepBusy()) { env.alert('AW Survey: đang có lượt quét chạy hoặc tạm dừng. Hãy chờ lượt quét xong (đề xuất sẽ tự được đẩy) rồi thử lại.'); return { refused: 'sweep_busy' }; }
      if (pushBusy || pushT !== null) { env.alert('AW Survey: đang đẩy đề xuất, chờ ít giây.'); return { refused: 'busy' }; }
      if (Object.keys(core.getData().players).length === 0) { env.alert('AW Survey: chưa có dữ liệu nào để tính đề xuất. Hãy chạy một lượt quét đầy đủ trước.'); return { refused: 'no_data' }; }
      return pushNow('menu', null, function () { env.alert(scrub('AW Survey: ' + pushLine())); });
    }

    try {
      env.GM_registerMenuCommand(enabled ? MENU.off : MENU.on, enabled ? doDisable : doEnable);
      env.GM_registerMenuCommand(MENU.full, doFull);
      env.GM_registerMenuCommand(MENU.quick, doQuick);
      env.GM_registerMenuCommand(MENU.pause, doPause);
      env.GM_registerMenuCommand(MENU.resume, doResume);
      env.GM_registerMenuCommand(MENU.status, doStatus);
      env.GM_registerMenuCommand(MENU.exp, doExport);
      env.GM_registerMenuCommand(MENU.cfg, doSetCfg);
      env.GM_registerMenuCommand(MENU.clear, doClear);
      env.GM_registerMenuCommand(MENU.autoOn, doAutoOn);
      env.GM_registerMenuCommand(MENU.autoOff, doAutoOff);
      env.GM_registerMenuCommand(MENU.autoSched, doAutoSched);
      env.GM_registerMenuCommand(MENU.allow, doSetAllow);
      if (pushSupported()) {
        env.GM_registerMenuCommand(MENU.fb, doSetFb);
        env.GM_registerMenuCommand(MENU.room, doSetRoom);
        env.GM_registerMenuCommand(MENU.push, doPushNow);
      }
    } catch (e) { lastError = scrub(errText(e)); }

    if (enabled) { try { boot(); } catch (eb) { lastError = scrub(errText(eb)); } }

    return {
      enabled: enabled, doEnable: doEnable, doDisable: doDisable, doFull: doFull, doQuick: doQuick, doPause: doPause, doResume: doResume, doStatus: doStatus, doExport: doExport,
      doSetCfg: doSetCfg, doClear: doClear, doAutoOn: doAutoOn, doAutoOff: doAutoOff, doAutoSched: doAutoSched, doSetAllow: doSetAllow, getAuto: function () { return auto.getState(); },
      doSetFb: doSetFb, doSetRoom: doSetRoom, doPushNow: doPushNow, pushNow: pushNow, pushLine: function () { return scrub(pushLine()); },
      getPush: function () { return { busy: pushBusy, pending: pushT !== null, supported: pushSupported(), configured: fbCfg() !== null, state: JSON.parse(JSON.stringify(pushState)) }; },
      statusText: statusText, exportJson: exportJson, bannerText: function () { return scrub(bannerText()); }, stop: stopAll,
      getCore: function () { return core; }, getLog: function () { return logBuf.slice(); },
      getMem: function () { return { mode: mode, enabled: enabled, hasGateway: gateway !== null, gatewaySource: gatewaySource, identity: identityScan, blocked: { event: blocked.event, observer: blocked.observer, setter: blocked.setter, insertion: blocked.insertion }, reqId: reqId, reason: reason,
        lead: lead, late: lateInfo.late, lateInfo: { rs: lateInfo.rs, ext: lateInfo.ext }, allowN: allowCfg.allow.length, allowSrc: allowSrc, hasMain: allowCfg.main !== null, loginOk: loginId !== null, epoch: epoch }; },
      getLastError: function () { return lastError; }
    };
  }

  return { start: start, VERSION: VERSION, KEY_ON: KEY_ON, KEY_DATA: KEY_DATA, KEY_RUN: KEY_RUN, KEY_CFG: KEY_CFG, KEY_AUTO: KEY_AUTO,
    KEY_FB: KEY_FB, KEY_ROOM: KEY_ROOM, KEY_MEM: KEY_MEM, KEY_PUSH: KEY_PUSH, KEY_IDENT: KEY_IDENT, BANNER_ID: BANNER_ID, MENU: MENU,
    KEY_ALLOW: KEY_ALLOW, KEY_LOCK: KEY_LOCK, TAB_KEY: TAB_KEY, LOCK_MS: LOCK_MS, LOCK_POLL_MS: LOCK_POLL_MS, LOCK_CONFIRM_MS: LOCK_CONFIRM_MS, ALLOW_MAX: ALLOW_MAX, loginIdsIn: loginIdsIn, normAllow: normAllow,
    TEST_MODE: TEST_MODE, ALLOWED: ALLOWED, allowedReq: allowedReq, gatewayOf: gatewayOf, b64decode: b64decode, resolveGateway: resolveGateway, gatewayValueIn: gatewayValueIn,
    gatewayHostOk: gatewayHostOk };
}());

(function () {
  try {
    if (typeof GM_setValue === 'function' && typeof GM_getValue === 'function' && typeof GM_registerMenuCommand === 'function' && typeof unsafeWindow !== 'undefined') {
      AWSurveyMain.instance = AWSurveyMain.start({
        GM_getValue: GM_getValue, GM_setValue: GM_setValue, GM_registerMenuCommand: GM_registerMenuCommand,
        win: unsafeWindow, doc: document, Blob: Blob, URL: URL, console: console,
        MutationObserver: typeof MutationObserver === 'function' ? MutationObserver : undefined,
        reload: function () { location.reload(); },
        prompt: function (m, d) { return prompt(m, d); }, confirm: function (m) { return confirm(m); }, alert: function (m) { alert(m); },
        Core: AWRecorderCore, Survey: AWSurveyCore,
        GM_xmlhttpRequest: typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : undefined,
        Relay: typeof AWRelay !== 'undefined' ? AWRelay : null, Cand: typeof AWCand !== 'undefined' ? AWCand : null,
        Rival: typeof AWRival !== 'undefined' ? AWRival : null, ident: typeof AW_IDENT !== 'undefined' ? AW_IDENT : null       // 0.2.3 (C72)
      });
    }
  } catch (e) { /* Survey không được làm hỏng trang */ }
}());
