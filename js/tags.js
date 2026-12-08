'use strict';

/* Reads title, artist, album, genre and year straight from an MP3 file. Only the ID3v2 tag at the
   start is fetched, in 16 KB pieces, skipping over cover art unless it is wanted; if that has no
   year, the 128-byte ID3v1 tag at the end is tried. An original-release year (TDOR/TORY) wins
   over the plain year. */
/* Song length from the first MP3 frame after the tag: VBR files carry a frame count in a
   Xing/Info or VBRI header; for constant bitrate, length = audio bytes / bitrate. One 4 KB read. */
async function mp3Duration(range, start, size) {
  const b = await range(start, Math.min(size, start + 4096) - 1);
  const L3_BITRATES = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
  for (let i = 0; i + 4 < b.length; i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const verBits = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, brIdx = b[i + 2] >> 4, srIdx = (b[i + 2] >> 2) & 3;
    if (verBits === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;   // not a Layer III frame
    const mpeg1 = verBits === 3, mono = (b[i + 3] >> 6) === 3;
    const sampleRate = [44100, 48000, 32000][srIdx] / (mpeg1 ? 1 : verBits === 2 ? 2 : 4);
    const samplesPerFrame = mpeg1 ? 1152 : 576;
    const u32 = j => ((b[j] << 24) | (b[j + 1] << 16) | (b[j + 2] << 8) | b[j + 3]) >>> 0;
    const tag = j => String.fromCharCode(b[j], b[j + 1], b[j + 2], b[j + 3]);
    const xing = i + 4 + (mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    if (xing + 12 <= b.length && /^(Xing|Info)$/.test(tag(xing)) && u32(xing + 4) & 1) return Math.round(u32(xing + 8) * samplesPerFrame / sampleRate);
    if (i + 50 <= b.length && tag(i + 36) === 'VBRI') return Math.round(u32(i + 50) * samplesPerFrame / sampleRate);
    const kbps = L3_BITRATES[mpeg1 ? 1 : 2][brIdx];
    return Math.round((size - start - i) * 8 / (kbps * 1000));
  }
  return 0;
}

/* Byte-range reader for one file. Each read is retried a few times with growing pauses, since
   OneDrive throttles bursts. */
function fileRange(src, size) {
  return async (from, to) => {
    to = Math.min(to, size - 1);                               // a broken tag can point past the end of the file
    if (from > to) return new Uint8Array(0);
    for (let attempt = 0; ; attempt++) {
      let err;
      try {
        const ctrl = new AbortController();
        const r = await fetch(src, { headers: { Range: 'bytes=' + from + '-' + to }, signal: ctrl.signal });
        if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
        ctrl.abort();
        err = new Error('File read failed (' + r.status + ')');
        err.retryAfter = Number(r.headers.get('Retry-After')) || 0;
        if (r.status !== 429 && r.status < 500) throw err;     // not a temporary problem
      } catch (e) {
        if (e === err && e.message.includes('(4')) throw e;
        err = err || e;                                         // network error, e.g. a throttled reply without CORS headers
      }
      if (attempt >= 3) throw err;
      await new Promise(res => setTimeout(res, (err.retryAfter || 2 ** attempt * 2) * 1000));
    }
  };
}

const V22 = { TT2: 'TIT2', TP1: 'TPE1', TP2: 'TPE2', TAL: 'TALB', TYE: 'TYER', TOR: 'TORY', TCO: 'TCON', PIC: 'APIC' };

async function readMp3Tags(range, size, { cover: wantCover = true, duration: wantDuration = false } = {}) {
  const latin1 = b => new TextDecoder('latin1').decode(b).replace(/\0+$/, '').trim();
  const text = b => {
    const enc = b[0], body = b.subarray(1);
    let str;
    if (enc === 1 || enc === 2) {
      const be = enc === 2 || (body[0] === 0xfe && body[1] === 0xff);
      str = new TextDecoder(be ? 'utf-16be' : 'utf-16le').decode(body);
    } else str = new TextDecoder(enc === 3 ? 'utf-8' : 'latin1').decode(body);
    return str.replace(/^﻿/, '').split('\0')[0].trim();
  };
  // Cover art frame: encoding, image type, picture kind, description, then the image bytes.
  const picture = (b, v22) => {
    const enc = b[0];
    let i, mime;
    if (v22) { mime = latin1(b.subarray(1, 4)).toLowerCase() === 'png' ? 'image/png' : 'image/jpeg'; i = 4; }
    else { const e = b.indexOf(0, 1); mime = latin1(b.subarray(1, e)) || 'image/jpeg'; i = e + 1; }
    i++; // picture kind
    if (enc === 1 || enc === 2) { while (i + 1 < b.length && (b[i] || b[i + 1])) i += 2; i += 2; }
    else { while (i < b.length && b[i]) i++; i++; }
    if (!mime.includes('/')) mime = 'image/' + mime.toLowerCase();
    return i < b.length ? new Blob([b.slice(i)], { type: mime }) : undefined;
  };

  const out = {}, frames = {};
  let audioStart = 0;
  {
    const head = await range(0, 9);
    if (latin1(head.subarray(0, 3)) === 'ID3') {
      const ver = head[3], flags = head[5];
      const tagEnd = 10 + ((head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9]);
      audioStart = tagEnd + (ver === 4 && flags & 0x10 ? 10 : 0);
      let buf = new Uint8Array(0), base = 0;
      const need = async (pos, len) => {
        if (pos >= base && pos + len <= base + buf.length) return true;
        if (pos + len > tagEnd) return false;
        buf = await range(pos, Math.min(tagEnd, pos + Math.max(len, 16384)) - 1); base = pos;
        return true;
      };
      const at = (pos, len) => buf.subarray(pos - base, pos - base + len);
      const u32 = (b, i, syncsafe) => syncsafe ? (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3] : ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

      let p = 10;
      if (ver >= 3 && flags & 0x40 && await need(10, 4)) p += ver === 4 ? u32(at(10, 4), 0, true) : 4 + u32(at(10, 4), 0);
      const idLen = ver === 2 ? 3 : 4, hdrLen = ver === 2 ? 6 : 10;
      while (await need(p, hdrLen)) {
        const h = at(p, hdrLen), raw = latin1(h.subarray(0, idLen));
        if (!/^[A-Z0-9]{3,4}$/.test(raw)) break;               // reached the padding
        const id = V22[raw] || raw;
        const n = ver === 2 ? (h[3] << 16) | (h[4] << 8) | h[5] : u32(h, 4, ver === 4);
        if (id[0] === 'T' && n < 4096 && await need(p + hdrLen, n)) frames[id] = text(at(p + hdrLen, n));
        else if (id === 'APIC' && wantCover && !out.cover && await need(p + hdrLen, n)) out.cover = picture(at(p + hdrLen, n), ver === 2);
        p += hdrLen + n;
        if (!wantCover && frames.TIT2 && frames.TPE1 && frames.TALB && frames.TCON && (frames.TYER || frames.TDRC)) break;
      }
      const pick = (...ids) => ids.map(i => frames[i]).find(Boolean) || '';
      const year = parseInt((pick('TDOR', 'TORY') + ' ' + pick('TYER', 'TDRC')).match(/\d{4}/) || '', 10);
      const tcon = pick('TCON'), genre = /^\(\d+\)./.test(tcon) ? tcon.replace(/^\(\d+\)/, '') : genreName(tcon);
      Object.assign(out, { title: pick('TIT2'), artist: pick('TPE1', 'TPE2'), album: pick('TALB'), genre });
      if (validYear(year)) out.year = year;
    }
    if (wantDuration) out.duration = await mp3Duration(range, audioStart, size);
    if (!out.year && size > 128) {
      const t = await range(size - 128, size - 1);
      if (latin1(t.subarray(0, 3)) === 'TAG') {
        const year = parseInt(latin1(t.subarray(93, 97)), 10);
        if (validYear(year)) out.year = year;
        out.title ||= latin1(t.subarray(3, 33)); out.artist ||= latin1(t.subarray(33, 63)); out.album ||= latin1(t.subarray(63, 93));
      }
    }
  }
  return out;
}

/* Tags of an .m4a/.mp4 file live in the "moov" box, which can sit at the start or the end of the
   file. Top-level boxes are walked with 16-byte reads until moov is found, then moov is read whole.
   Year from ©day, genre from ©gen or the numeric gnre, length from mvhd, cover from covr. */
async function readM4aTags(range, size, { cover: wantCover = true } = {}) {
  const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const type = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  let pos = 0, moov = null;
  while (pos + 8 <= size) {
    const h = await range(pos, pos + 15);
    if (h.length < 8) break;
    let n = u32(h, 0);
    if (n === 1) n = u32(h, 8) * 2 ** 32 + u32(h, 12); else if (n === 0) n = size - pos;
    if (type(h, 4) === 'moov') { if (n > 16e6) break; moov = await range(pos, pos + n - 1); break; }
    if (n < 8) break;
    pos += n;
  }
  const out = {};
  if (!moov) return out;
  const children = (s, e) => {
    const list = [];
    for (let i = s; i + 8 <= e;) { const n = u32(moov, i); if (n < 8 || i + n > e) break; list.push({ t: type(moov, i + 4), s: i + 8, e: i + n }); i += n; }
    return list;
  };
  const child = (box, name) => box && children(box.s, box.e).find(c => c.t === name);
  const root = { s: 8, e: moov.length };
  const mvhd = child(root, 'mvhd');
  if (mvhd) {
    const v1 = moov[mvhd.s] === 1, scale = u32(moov, mvhd.s + (v1 ? 20 : 12));
    const dur = v1 ? u32(moov, mvhd.s + 24) * 2 ** 32 + u32(moov, mvhd.s + 28) : u32(moov, mvhd.s + 16);
    if (scale) out.duration = Math.round(dur / scale);
  }
  const meta = child(child(root, 'udta'), 'meta');
  if (meta && type(moov, meta.s + 4) !== 'hdlr') meta.s += 4;   // "meta" is usually a full box with 4 extra bytes
  const items = {};
  const ilst = child(meta, 'ilst');
  for (const it of ilst ? children(ilst.s, ilst.e) : []) {
    const d = child(it, 'data');
    if (d) items[it.t] = { kind: u32(moov, d.s) & 0xffffff, bytes: moov.subarray(d.s + 8, d.e) };
  }
  const str = k => items[k] ? new TextDecoder().decode(items[k].bytes).trim() : '';
  const year = parseInt((str('\xa9day').match(/\d{4}/) || [''])[0], 10);
  if (validYear(year)) out.year = year;
  Object.assign(out, { title: str('\xa9nam'), artist: str('\xa9ART') || str('aART'), album: str('\xa9alb') });
  out.genre = str('\xa9gen') || (items.gnre && items.gnre.bytes.length >= 2 ? GENRES[((items.gnre.bytes[0] << 8) | items.gnre.bytes[1]) - 1] || '' : '');
  if (wantCover && items.covr) out.cover = new Blob([items.covr.bytes.slice()], { type: items.covr.kind === 14 ? 'image/png' : 'image/jpeg' });
  return out;
}

/* WAV: walk the RIFF chunks. Tags are either an embedded ID3 chunk or a LIST/INFO chunk;
   length = data bytes / bytes per second from the fmt chunk. */
async function readWavTags(range, size, opts = {}) {
  const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  const type = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  const out = {};
  const head = await range(0, 11);
  if (head.length < 12 || type(head, 0) !== 'RIFF' || type(head, 8) !== 'WAVE') return out;
  let pos = 12, byteRate = 0, dataSize = 0;
  while (pos + 8 <= size) {
    const h = await range(pos, pos + 7), id = type(h, 0), n = u32le(h, 4), start = pos + 8;
    if (id === 'fmt ') byteRate = u32le(await range(start, start + 15), 8);
    else if (id === 'data') dataSize = Math.min(n, size - start);
    else if (/^id3 $/i.test(id)) Object.assign(out, await readMp3Tags((a, b) => range(start + a, start + Math.min(b, n - 1)), n, { ...opts, duration: false }));
    else if (id === 'LIST' && n < 65536) {
      const b = await range(start, start + n - 1);
      if (type(b, 0) === 'INFO') {
        const info = {};
        for (let i = 4; i + 8 <= b.length;) { const m = u32le(b, i + 4); info[type(b, i)] = new TextDecoder().decode(b.subarray(i + 8, i + 8 + m)).replace(/\0+$/, '').trim(); i += 8 + m + (m & 1); }
        const year = parseInt(((info.ICRD || '').match(/\d{4}/) || [''])[0], 10);
        if (!out.year && validYear(year)) out.year = year;
        out.title ||= info.INAM; out.artist ||= info.IART; out.album ||= info.IPRD; out.genre ||= info.IGNR;
      }
    }
    pos = start + n + (n & 1);
  }
  if (byteRate && dataSize) out.duration = Math.round(dataSize / byteRate);
  return out;
}

/* Reads a song's tags (and length) from the file itself, picking the reader by file type.
   strict: throw on read errors (used by the bulk read, which retries); otherwise return what it can. */
async function readTags(src, size, name, { strict = false, ...opts } = {}) {
  const range = fileRange(src, size);
  let out = {};
  try {
    if (/\.mp3$/i.test(name)) out = await readMp3Tags(range, size, opts);
    else if (/\.(m4a|mp4|aac)$/i.test(name)) out = await readM4aTags(range, size, opts);
    else if (/\.wav$/i.test(name)) out = await readWavTags(range, size, opts);
  } catch (e) {
    if (strict) throw e;
    console.warn('Could not read tags', e);
  }
  if (out.genre) out.genre = genreName(out.genre);
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];
  return out;
}
