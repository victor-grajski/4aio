// The only thing on the audio thread: play the blocks the page sends, in order, and say how far it has got.
// The synthesis itself runs in the page (live.js driving audio.js) a little ahead of this.
class SwOut extends AudioWorkletProcessor {
  constructor() {
    super();
    this.q = []; this.off = 0; this.pos = 0; this.buf = 0; this.under = 0; this.gaps = 0; this.k = 0;
    this.started = false; this.fin = false; this.inGap = false;
    var self = this;
    this.port.onmessage = function (e) {
      var d = e.data;
      if (d.L) { self.q.push(d); self.buf += d.L.length; }
      else if (d.fin) self.fin = true;
    };
  }
  process(inputs, outputs) {
    var o = outputs[0], L = o[0], R = o[1] || o[0], n = L.length, i = 0;
    while (i < n && this.q.length) {
      var c = this.q[0], m = Math.min(n - i, c.L.length - this.off);
      L.set(c.L.subarray(this.off, this.off + m), i);
      if (R !== L) R.set(c.R.subarray(this.off, this.off + m), i);
      i += m; this.off += m;
      if (this.off >= c.L.length) { this.q.shift(); this.off = 0; }
    }
    this.pos += i; this.buf -= i;
    if (i > 0) this.started = true;
    var gap = i < n && this.started && !this.fin;
    if (gap) { this.under += n - i; if (!this.inGap) this.gaps++; }
    this.inGap = gap;
    if (++this.k % 4 === 0 || gap) this.port.postMessage({ pos: this.pos, frame: currentFrame + n, buf: this.buf, under: this.under, gaps: this.gaps });
    return true;
  }
}
registerProcessor('sw-out', SwOut);
