// "Light and fog" on the graphics chip. A port of the direction map's first draft of that picture
// (research/map-of-directions/directions/v4_lightfog/direction.py) to one fragment shader, so it can be drawn
// live at full size. The picture reads four slow curves, 0..1: low, top, tex, tension. Here they come from
// the running set (see curvesFromState). Everything that depends on the clock is worked out in JavaScript in
// double precision and handed over as small numbers, so the picture is as smooth after three hours as at the start.
(function (root) {
  'use strict';
  var TAU = 6.2831853, K = 6;
  // the palette roles of the draft: ground, shadow, body, accent, light
  var PALETTE = [[0.004, 0.010, 0.030], [0.030, 0.100, 0.620], [0.300, 1.000, 0.100], [0.000, 0.850, 0.750], [0.920, 1.000, 0.800]];
  // offsets into the noise for the six slabs and the veil, as the draft's seed 1 drew them
  var OFF = [[0.0801737, 0.0235627, 0.0832176, 0.0206233], [0.7250578, 0.9622536, 0.5953927, 0.7626386], [0.8610777, 0.6873757, 0.0585692, 0.382964],
    [0.8937194, 0.43665, 0.5030026, 0.4082978], [0.0201586, 0.7969111, 0.8262442, 0.1941762], [0.2498517, 0.7957012, 0.212457, 0.4811893],
    [0.2233455, 0.3918702, 0.299162, 0.4346963]];
  var BLADES = [[0.2, 0.105, 0.050, 1.0], [2.2, -0.082, 0.070, 0.9], [4.4, 0.067, 0.040, 1.0]];

  function ss(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  function fr(x) { return x - Math.floor(x); }
  function md(x) { return x - TAU * Math.floor(x / TAU); }

  // the draft's own smoothing of the four curves: 0.7 s followers, and a slow one behind tension for the afterglow
  function follow(st, s, dt) {
    if (!st) return { low: s.low, top: s.top, tex: s.tex, tension: s.tension, tslow: s.tension };
    var k = 1 - Math.exp(-dt / 0.7), names = ['low', 'top', 'tex', 'tension'];
    for (var i = 0; i < 4; i++) st[names[i]] += (s[names[i]] - st[names[i]]) * k;
    st.tslow += (st.tension - st.tslow) * (1 - Math.exp(-dt / 8.0));
    return st;
  }

  // every number the shader needs for the frame at time t (seconds) with the followed curves st
  function uniforms(t, st, off) {
    off = off || OFF;
    var low = st.low, top = st.top, tex = st.tex, ten = st.tension;
    var tn = ss((ten - 0.2) / 0.8), flood = Math.max(0, Math.min(1, (st.tslow - ten) * 1.6)); flood = flood * flood * (3 - 2 * flood);
    var br1 = Math.sin(TAU * t / 9.0), br2 = Math.sin(TAU * t / 13.7 + 1.0);
    var a = (1.22 * Math.pow(1 - tn, 1.5) + 0.045) * (1 + 0.04 * br1) + 0.40 * flood;
    var b = (0.36 + 0.22 * tn) * (1 + 0.05 * br2) + 0.05 * flood;
    var cx = 0.12 * Math.sin(TAU * t / 41.0), cy = 0.24 + 0.24 * (1 - low) + 0.025 * br2;
    var lum = (0.62 + 0.22 * low + 0.07 * br1) * (1 + 2.0 * tn) + 0.22 * flood;
    var choke = 1 - 0.60 * tn + 0.45 * flood, amb = (0.13 + 0.07 * low) * (1 - 0.65 * tn) + 0.10 * flood;
    var ph = 0.30 * Math.sin(TAU * t / 29.0) - 0.10;
    var flH = 0.30 + 0.30 * low, flGain = 0.85 * low * low * (1 - 0.5 * tn) + 0.20 * flood;
    var px = cx + (0.95 * Math.sin(TAU * t / 17.0) + 0.30 * Math.sin(TAU * t / 7.3 + 2.0)) * (1 - 0.75 * tn), py = cy + b + 1.15;
    var th0 = Infinity, th1 = -Infinity, sx, sy;
    for (sx = -1; sx <= 1; sx += 2) for (sy = -1; sy <= 1; sy += 2) { var c = Math.atan2(cx + sx * a - px, py - (cy + sy * b)); if (c < th0) th0 = c; if (c > th1) th1 = c; }
    var U = {
      uAp: [a, b, cx, cy], uLight: [lum, choke, amb, ph], uFloor: [flH, flGain, low, tn], uLamp: [px, py, th0, th1],
      uWide: [fr(0.045 * t), fr(0.070 * t), 1 - 0.7 * tn, 0.15 + 0.25 * Math.sin(TAU * t / 29.0)],
      uTop: [top, tex, flood, 2.1 * choke],
      uBladeC: [0, 0, 0, 0], uBladeW: [BLADES[0][2], BLADES[1][2], BLADES[2][2], 0], uBladeG: [BLADES[0][3], BLADES[1][3], BLADES[2][3], 0],
      uS1: [], uS2: [], uS3: []
    };
    for (var i = 0; i < 3; i++) U.uBladeC[i] = 0.5 + 0.48 * Math.sin(BLADES[i][0] + BLADES[i][1] * 2.2 * t);
    for (var k = 0; k < K; k++) {
      var d = (k + 0.5) / K, o = off[k], sc = 0.42 - 0.26 * d, vx = 0.070 + 0.200 * d, vy = 0.015 + 0.035 * d;
      U.uS1.push([fr(o[2] + 0.026 * t), fr(o[3] - 0.042 * t), fr(o[3] - 0.034 * t), fr(o[2] + 0.5 + 0.030 * t)]);
      U.uS2.push([fr(vx * t * sc + o[0]), fr(-vy * t * sc + o[1]), fr(1.30 * vx * t * sc * 2.3 + o[1]), fr(-1.6 * vy * t * sc * 2.3 + o[2])]);
      U.uS3.push([fr(1.15 * vx * t * sc * 5.0 + o[3]), fr(-vy * t * sc * 5.0 + o[0]), d, sc]);
    }
    var q = off[K];
    U.uSm1 = [fr(q[0] + 0.009 * t), fr(q[1] - 0.016 * t), fr(q[2] - 0.007 * t), fr(q[3] - 0.022 * t)];
    U.uSm2 = [md(0.23 * t + TAU * q[0]), md(-0.37 * t + TAU * q[1]), md(0.52 * t + TAU * q[2]), md(0.21 * t)];
    U.uSm3 = [0.16 * Math.sin(0.13 * t + 1.0), 0, 0, 0];
    return U;
  }

  // From the running set to the four curves. v: the eased settings of each part at the moment being heard, so
  // every change in the picture glides exactly as long as the move does. Every setting a player can move shows
  // somewhere, mostly gently. This mapping is this page's own first guess; the direction map only fixed what
  // each curve does to the picture.
  function curvesFromState(v) {
    function g(p, k, d) { var s = v[p]; return s && typeof s[k] === 'number' ? s[k] : d; }
    function amt(p) { return g(p, 'on', 0) * (0.35 + 0.65 * g(p, 'level', 4) / 8); }
    function c01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
    var kick = amt('kick'), bass = amt('bass'), hats = amt('hats'), perc = amt('perc'), line = amt('line');
    var filter = g('space', 'filter', 3), thin = Math.max(0, filter - 3) / 3, closed = Math.max(0, 3 - filter) / 3;
    // weight: kick and bass present and heavy; a raised high-pass takes the floor away
    var low = (0.50 * kick * (0.8 + 0.1 * g('kick', 'weight', 2)) + 0.40 * bass * (0.8 + 0.1 * g('bass', 'depth', 1) + 0.05 * g('bass', 'tail', 2))) * (1 - 0.8 * thin) * 1.3;
    // fine: hats (busier and more open is more), a little from the line as it opens; a closed filter dulls it
    var top = hats * (0.45 + 0.12 * g('hats', 'density', 1) + 0.08 * g('hats', 'open', 0)) * (1 - 0.6 * closed) + line * (0.12 + 0.035 * g('line', 'cutoff', 2));
    // sauce: percussion, the room's noise and the echoes
    var tex = perc * (0.35 + 0.05 * g('perc', 'hits', 3) + 0.04 * g('perc', 'length', 0)) + 0.08 * g('space', 'noise', 1) + 0.04 * g('space', 'delay', 2);
    // closing: the filter either way, the kick gone while others play, and a little from drive, resonance and grit
    var others = Math.min(1, (bass + hats + perc + line) * 2), kickOut = (1 - Math.min(1, kick * 1.6)) * others;
    var tension = 0.22 + 0.55 * closed + 0.45 * thin + 0.30 * kickOut + 0.05 * (g('kick', 'drive', 1) - 1) * g('kick', 'on', 0)
      + 0.04 * (g('line', 'reso', 1) - 1) * g('line', 'on', 0) + 0.04 * (g('bass', 'grit', 1) - 1) * g('bass', 'on', 0);
    return { low: c01(low), top: c01(top), tex: c01(tex), tension: c01(tension) };
  }

  var VERT = '#version 300 es\nin vec2 p;\nvoid main() { gl_Position = vec4(p, 0.0, 1.0); }\n';
  var FRAG = [
    '#version 300 es',
    'precision highp float;',
    'precision highp sampler2D;',
    'uniform sampler2D uNoise;   // r: billows, g: smooth warp field, b: finer threads. Tileable, linear, repeat.',
    'uniform sampler2D uLiquid;  // the other picture, painted on the processor at a low size',
    'uniform vec2 uRes;',
    'uniform vec4 uAp, uLight, uFloor, uLamp, uWide, uTop, uBladeC, uBladeW, uBladeG, uSm1, uSm2, uSm3;',
    'uniform vec4 uS1[6], uS2[6], uS3[6];',
    'uniform vec3 uPal[5];',
    'uniform vec4 uMix;          // x: 0 all liquid .. 1 all fog, y z: drift of the dissolve mask, w: light 0..1 (fade)',
    'uniform vec2 uGrain;        // x: amount in 1/255, y: seed',
    'out vec4 o;',
    'const float TAU = 6.2831853;',
    'float ss(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }',
    '// tanh written out and clamped: some graphics chips return nonsense from the built-in one for large inputs',
    'float tnh(float x) { float e = exp(2.0 * clamp(x, -9.0, 9.0)); return (e - 1.0) / (e + 1.0); }',
    'float box(float x, float a, float s) { return 0.5 * (tnh((x + a) / s) - tnh((x - a) / s)); }',
    'vec3 nz(vec2 uv) { return texture(uNoise, uv + 0.5 / 512.0).rgb; }',
    'float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
    'vec3 fog(float X, float Y) {',
    '  vec3 ground = uPal[0], shadow = uPal[1], body = uPal[2], accent = uPal[3], light = uPal[4];',
    '  float a = uAp.x, b = uAp.y, cx = uAp.z, cy = uAp.w, lum = uLight.x, choke = uLight.y, amb = uLight.z, ph = uLight.w;',
    '  float flH = uFloor.x, flGain = uFloor.y, low = uFloor.z, tn = uFloor.w, top = uTop.x, tex = uTop.y, flood = uTop.z, R = uTop.w;',
    '  float th = atan(X - uLamp.x, uLamp.y - Y), th0 = uLamp.z, th1 = uLamp.w, hw = 0.5 * (th1 - th0);',
    '  float wn = (th - th0) / (th1 - th0);',
    '  float fan = box(th - 0.5 * (th0 + th1), hw, 0.035 + 0.25 * hw);',
    '  float below = 1.0 / (1.0 + exp(-(cy + 0.3 * b - Y) / 0.10));',
    '  float dx = X - cx, dy = Y - cy;',
    '  float q = length(vec2(max(abs(dx) - a, 0.0), max(abs(dy) - b, 0.0)));',
    '  float wide = 0.60 + (0.26 * sin(TAU * (1.2 * wn + uWide.x)) + 0.14 * sin(TAU * (2.3 * wn - uWide.y) + 1.0)) * uWide.z;',
    '  float fine = 0.0;',
    '  if (top > 1e-3) { for (int i = 0; i < 3; i++) { float e = (wn - uBladeC[i]) / uBladeW[i]; fine += uBladeG[i] * exp(-e * e); } }',
    '  vec3 shaftCol = mix(accent, body, ss(uWide.w + 0.7 * wn));',
    '  vec3 bladeCol = 0.55 * light + 0.45 * accent;',
    '  float e1 = (Y + 1.0) / 0.60, bank = exp(-e1 * e1) * (0.25 + 0.75 * low);',
    '  float e2 = (Y + 1.08) / flH, floorY = exp(-e2 * e2);',
    '  vec3 floorCol = mix(body, shadow, ss((Y + 1.0) / (1.6 * flH)));',
    '  float room = 0.25 + 0.75 * exp(-(dx * dx * 0.35 + (Y + 0.2) * (Y + 0.2) * 0.8));',
    '  vec3 S = vec3(0.0); float T = 1.0;',
    '  for (int k = 0; k < 6; k++) {',
    '    float d = uS3[k].z, sc = uS3[k].w;',
    '    float wu = nz(vec2(X * 0.21, Y * 0.21) + uS1[k].xy).g;',
    '    float wv = nz(vec2(X * 0.21, Y * 0.21) + uS1[k].zw).g;',
    '    float n = nz(vec2(X, Y * 1.25) * sc + uS2[k].xy + 0.050 * vec2(wu, wv)).r;',
    '    n += 0.55 * nz(vec2(X, Y * 1.25) * sc * 2.3 + uS2[k].zw + 0.07 * vec2(wv, wu)).r;',
    '    n += 0.12 * nz(vec2(X, Y * 1.25) * sc * 5.0 + uS3[k].xy + 0.10 * vec2(wv, wu)).b;',
    '    float dens = 1.0 / (1.0 + exp(-(n - 0.30 + 1.3 * bank) * 3.0));',
    '    float alpha = (0.54 - 0.10 * d) * dens;',
    '    float sig = 0.10 + (0.22 + 1.00 * d) * choke;',
    '    float I = box(dx, a, sig) * box(dy, b, sig * 0.85) * lum * (2.9 - 1.0 * d);',
    '    float far = 1.0 - exp(-q / (0.9 * choke + 0.2));',
    '    vec3 apc = mix(body, accent, 0.5 + 0.5 * tnh((Y - cy - ph * b) / (0.75 * b + sig)));',
    '    vec3 L = mix(0.6 * apc + 0.4 * body, shadow * 2.0, far * 0.9) * I;',
    '    float e3 = (q - d * R) / (0.30 * R), sect = exp(-e3 * e3) * fan * below * lum / (1.0 + 0.9 * q);',
    '    L += shaftCol * (sect * wide * 1.9);',
    '    if (top > 1e-3) L += bladeCol * (sect * fine * top * (1.0 - 0.8 * tn) * 2.6);',
    '    L += floorCol * (floorY * flGain * (0.55 + 0.6 * d));',
    '    L += shadow * (amb * room);',
    '    S = S * (1.0 - alpha) + L * alpha;',
    '    T *= 1.0 - alpha;',
    '  }',
    '  float soft = 0.016 + 0.03 * flood;',
    '  float ap = box(dx, a, soft) * box(dy, b, soft);',
    '  float core = box(dx, a, 0.6 * a + 0.1) * box(dy, b, 0.6 * b + 0.1);',
    '  float e4 = (dy - ph * b) / (0.02 + 0.05 * b), seam = exp(-e4 * e4) * box(dx, 0.8 * a, 0.3 * a + 0.02);',
    '  vec3 apc0 = mix(body, accent, 0.5 + 0.5 * tnh((Y - cy - ph * b) / (0.75 * b)));',
    '  vec3 wallCol = apc0 * (0.55 + 0.75 * core) + light * (0.35 * seam * top + 0.5 * tn * core);',
    '  vec3 wall = ground + wallCol * (ap * lum * (2.6 + 1.6 * tn));',
    '  wall += floorCol * (floorY * flGain * 0.10);',
    '  vec3 img = wall * T + S;',
    '  if (tex > 1e-3) {',
    '    float w1 = nz(vec2(X * 0.05, Y * 0.035) + uSm1.xy).g, w2 = nz(vec2(X * 0.04, Y * 0.050) + uSm1.zw).g;',
    '    float xs = X + 0.15 * w1 + Y * uSm3.x;',
    '    float der = 1.0 + 0.80 * cos(2.3 * xs + uSm2.x + 1.2 * w2) + 0.60 * cos(5.3 * xs + uSm2.y - 1.6 * w1) + 0.28 * cos(9.0 * xs + uSm2.z + 2.0 * w2);',
    '    float rho = (1.0 / 6.0) / sqrt(der * der + 0.028);',
    '    float back = 1.0 / (1.0 + exp(der * 7.0));',
    '    float hem = ss((Y + 0.85 + 0.20 * w1 + 0.20 * sin(1.7 * xs + uSm2.w)) / 0.6);',
    '    float dens = (0.10 + 0.62 * pow(rho, 0.8) + 0.22 * back) * hem * tex;',
    '    float sig = 0.10 + 0.85 * choke;',
    '    float I = box(dx, a, sig) * box(dy, b, sig) * lum * 1.6;',
    '    vec3 col = mix(body, accent, 0.5 + 0.5 * tnh((Y - cy) / (0.75 * b + sig)));',
    '    col += (light - col) * 0.22;',
    '    vec3 L = col * I + floorCol * (floorY * flGain * 0.8) + (0.8 * shadow + 0.2 * light) * (0.15 + 0.70 * tex * tex);',
    '    float al = clamp(dens, 0.0, 0.85);',
    '    img = img * (1.0 - 0.6 * al) + L * al * 1.15;',
    '  }',
    '  return 1.0 - exp(-1.05 * img);',
    '}',
    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / uRes;',
    '  float X = (uv.x * 2.0 - 1.0) * uRes.x / uRes.y, Y = uv.y * 2.0 - 1.0;',
    '  // the dissolve: one picture seeps through the other in soft patches, spread over the whole turn',
    '  float m = uMix.x >= 0.999 ? 1.0 : uMix.x <= 0.001 ? 0.0 : 1.0;',
    '  if (uMix.x > 0.001 && uMix.x < 0.999) {',
    '    float nm = 0.75 * nz(vec2(X, Y) * 0.085 + uMix.yz).g + 0.45 * nz(vec2(X, Y) * 0.23 - uMix.zy).r;',
    '    m = smoothstep(-0.5, 0.5, clamp(nm, -2.4, 2.4) * 0.5 + (uMix.x * 2.0 - 1.0) * 1.7);',
    '  }',
    '  vec3 c = vec3(0.0);',
    '  if (m > 0.0) c += m * fog(X, Y);',
    '  if (m < 1.0) c += (1.0 - m) * texture(uLiquid, vec2(uv.x, 1.0 - uv.y)).rgb;',
    '  c *= uMix.w;',
    '  c += (hash(gl_FragCoord.xy + uGrain.y) + hash(gl_FragCoord.yx + uGrain.y + 17.0) - 1.0) * uGrain.x / 255.0;',
    '  o = vec4(clamp(c, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n') + '\n';

  var Fog = { K: K, PALETTE: PALETTE, VERT: VERT, FRAG: FRAG, follow: follow, uniforms: uniforms, curvesFromState: curvesFromState, OFF: OFF };
  if (typeof module !== 'undefined' && module.exports) module.exports = Fog; else (self.SW = self.SW || {}).Fog = Fog;
})(this);
