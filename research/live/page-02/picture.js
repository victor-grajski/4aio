// The picture on the graphics chip: draws Light and fog with one shader, and shows the Liquid picture (still
// painted on the processor, at a low size) through the same shader so the two can dissolve into each other.
(function (root) {
  'use strict';
  var Fog = root.Fog, NOISE_N = 512;

  // noise: Float32Array, three values per point, 512 by 512, row by row
  function Picture(canvas, noise) {
    if (!noise || noise.length !== NOISE_N * NOISE_N * 3) throw new Error('the noise file is missing or the wrong size');
    var gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('this browser gave no WebGL2');
    this.gl = gl; this.canvas = canvas; this.lost = false; this.onLost = null; this.chip = '';
    var self = this;
    canvas.addEventListener('webglcontextlost', function (e) { if (e && e.preventDefault) e.preventDefault(); self.lost = true; if (self.onLost) self.onLost(); });

    function shader(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('the shader did not compile: ' + String(gl.getShaderInfoLog(s) || '').slice(0, 160));
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, Fog.VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, Fog.FRAG));
    gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('the shader did not link: ' + String(gl.getProgramInfoLog(prog) || '').slice(0, 160));
    gl.useProgram(prog); this.prog = prog;

    var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    var vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);   // one triangle that covers the canvas
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // the noise: three tileable fields in one half-float texture, linear and repeating
    gl.activeTexture(gl.TEXTURE0); this.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, NOISE_N, NOISE_N, 0, gl.RGB, gl.FLOAT, noise);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    // the liquid picture, uploaded each time the processor has painted a new one
    gl.activeTexture(gl.TEXTURE1); this.liquid = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.liquid);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.lw = 1; this.lh = 1;

    var names = ['uNoise', 'uLiquid', 'uRes', 'uAp', 'uLight', 'uFloor', 'uLamp', 'uWide', 'uTop', 'uBladeC', 'uBladeW', 'uBladeG', 'uSm1', 'uSm2', 'uSm3', 'uS1', 'uS2', 'uS3', 'uPal', 'uMix', 'uGrain'], loc = {};
    names.forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
    this.loc = loc;
    gl.uniform1i(loc.uNoise, 0); gl.uniform1i(loc.uLiquid, 1);
    var pal = []; Fog.PALETTE.forEach(function (c) { pal.push(c[0], c[1], c[2]); }); gl.uniform3fv(loc.uPal, new Float32Array(pal));
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    this.arr = { uS1: new Float32Array(24), uS2: new Float32Array(24), uS3: new Float32Array(24) };
    try { var ext = gl.getExtension('WEBGL_debug_renderer_info'); this.chip = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || ''); } catch (e) {}
    this.selfTest();
  }
  // One small frame of a known moment, read back. A chip that draws black, white or nonsense is caught here,
  // before the set starts, and the page goes back to painting on the processor.
  Picture.prototype.selfTest = function () {
    var gl = this.gl, w = 64, h = 36, px = new Uint8Array(w * h * 4), s = 0, i;
    var keepW = this.canvas.width, keepH = this.canvas.height;
    this.resize(w, h);
    this.draw(Fog.uniforms(24, { low: 0.83, top: 0.65, tex: 0.63, tension: 0.48, tslow: 0.48 }), [1, 0, 0, 1], [0, 0]);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2];
    s /= w * h * 3;
    this.resize(keepW, keepH);
    this.testMean = s;
    if (!(s > Picture.TEST_MEAN * 0.8 && s < Picture.TEST_MEAN * 1.2)) throw new Error('the graphics chip drew the test frame wrong (brightness ' + s.toFixed(0) + ', expected about ' + Picture.TEST_MEAN + ')');
  };
  Picture.TEST_MEAN = 78;
  Picture.prototype.resize = function (w, h) {
    if (this.canvas.width !== w) this.canvas.width = w; if (this.canvas.height !== h) this.canvas.height = h;
    this.gl.viewport(0, 0, w, h); this.gl.uniform2f(this.loc.uRes, w, h);
  };
  Picture.prototype.setLiquid = function (pixels, w, h) {
    var gl = this.gl; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.liquid);
    var view = new Uint8Array(pixels.buffer, pixels.byteOffset, w * h * 4);
    if (w !== this.lw || h !== this.lh) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, view); this.lw = w; this.lh = h; }
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, view);
  };
  // U: from Fog.uniforms. mix: [fog share 0..1, mask drift x, mask drift y, light 0..1]. grain: [amount in 1/255, seed]
  Picture.prototype.draw = function (U, mix, grain) {
    if (this.lost) return;
    var gl = this.gl, loc = this.loc, k, name, i, j, a;
    for (name in U) {
      var v = U[name];
      if (typeof v[0] === 'number') gl.uniform4f(loc[name], v[0], v[1], v[2], v[3]);
      else { a = this.arr[name]; for (i = 0, k = 0; i < v.length; i++) for (j = 0; j < 4; j++) a[k++] = v[i][j]; gl.uniform4fv(loc[name], a); }
    }
    gl.uniform4f(loc.uMix, mix[0], mix[1], mix[2], mix[3]); gl.uniform2f(loc.uGrain, grain[0], grain[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  root.Picture = Picture;
})(self.SW = self.SW || {});
