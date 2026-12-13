// Minimal OSC 1.0 encoder/decoder, no dependencies. Enough for scsynth.
'use strict';
const NTP_OFFSET = 2208988800; // seconds between 1900 and 1970

function pad4(n) { return (n + 3) & ~3; }
function encString(s) {
  const b = Buffer.from(s, 'utf8');
  const out = Buffer.alloc(pad4(b.length + 1)); // at least one NUL, padded to 4
  b.copy(out);
  return out;
}
function encBlob(buf) {
  const out = Buffer.alloc(4 + pad4(buf.length));
  out.writeInt32BE(buf.length, 0);
  buf.copy(out, 4);
  return out;
}
// args: numbers -> int32 if integer else float32; {f:x} forces float; {i:x} forces int; strings; Buffers -> blob
function message(addr, ...args) {
  let tags = ',';
  const parts = [];
  for (const a of args) {
    if (typeof a === 'string') { tags += 's'; parts.push(encString(a)); }
    else if (Buffer.isBuffer(a)) { tags += 'b'; parts.push(encBlob(a)); }
    else if (typeof a === 'object' && a !== null && 'f' in a) { tags += 'f'; const b = Buffer.alloc(4); b.writeFloatBE(a.f); parts.push(b); }
    else if (typeof a === 'object' && a !== null && 'i' in a) { tags += 'i'; const b = Buffer.alloc(4); b.writeInt32BE(a.i); parts.push(b); }
    else if (Number.isInteger(a)) { tags += 'i'; const b = Buffer.alloc(4); b.writeInt32BE(a); parts.push(b); }
    else if (typeof a === 'number') { tags += 'f'; const b = Buffer.alloc(4); b.writeFloatBE(a); parts.push(b); }
    else throw new Error('bad osc arg ' + a);
  }
  return Buffer.concat([encString(addr), encString(tags), ...parts]);
}
// 64-bit NTP tag from seconds (float) -> 8 bytes. For NRT scores pass score seconds directly (raw=true).
function timeTag(seconds, raw) {
  const t = raw ? seconds : seconds + NTP_OFFSET;
  let sec = Math.floor(t);
  let frac = Math.round((t - sec) * 4294967296);
  if (frac >= 4294967296) { sec += 1; frac = 0; }
  const b = Buffer.alloc(8);
  b.writeUInt32BE(sec >>> 0, 0);
  b.writeUInt32BE(frac >>> 0, 4);
  return b;
}
// exact tag from integer seconds + integer sample index at a sample rate (avoids float rounding of big unix times)
function timeTagParts(sec, fracSeconds) {
  let s = sec + Math.floor(fracSeconds);
  let f = fracSeconds - Math.floor(fracSeconds);
  let frac = Math.round(f * 4294967296);
  if (frac >= 4294967296) { s += 1; frac = 0; }
  const b = Buffer.alloc(8);
  b.writeUInt32BE(s >>> 0, 0);
  b.writeUInt32BE(frac >>> 0, 4);
  return b;
}
function bundleRaw(tagBuf, msgs) {
  const parts = [encString('#bundle'), tagBuf];
  for (const m of msgs) { const l = Buffer.alloc(4); l.writeInt32BE(m.length); parts.push(l, m); }
  return Buffer.concat(parts);
}
function bundle(unixSeconds, msgs) { return bundleRaw(timeTag(unixSeconds, false), msgs); }
function scoreBundle(scoreSeconds, msgs) { // length-prefixed, for scsynth -N command files
  const b = bundleRaw(timeTag(scoreSeconds, true), msgs);
  const l = Buffer.alloc(4); l.writeInt32BE(b.length);
  return Buffer.concat([l, b]);
}
function decode(buf) {
  let p = 0;
  function str() { let e = p; while (buf[e] !== 0) e++; const s = buf.toString('utf8', p, e); p = pad4(e + 1); return s; }
  const addr = str();
  if (addr === '#bundle') {
    p += 8; const msgs = [];
    while (p < buf.length) { const l = buf.readInt32BE(p); p += 4; msgs.push(decode(buf.subarray(p, p + l))); p += l; }
    return { bundle: msgs };
  }
  const tags = str(); const args = [];
  for (const t of tags.slice(1)) {
    if (t === 'i') { args.push(buf.readInt32BE(p)); p += 4; }
    else if (t === 'f') { args.push(buf.readFloatBE(p)); p += 4; }
    else if (t === 'd') { args.push(buf.readDoubleBE(p)); p += 8; }
    else if (t === 's') { args.push(str()); }
    else if (t === 'b') { const l = buf.readInt32BE(p); p += 4; args.push(buf.subarray(p, p + l)); p += pad4(l); }
  }
  return { addr, args };
}
module.exports = { message, bundle, bundleRaw, scoreBundle, timeTag, timeTagParts, decode, NTP_OFFSET };
