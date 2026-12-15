// prints the shader sources and the uniforms for the cases given on stdin: [{t, st}]
const Fog = require('/home/user/live/page2/fog.js');
let buf = ''; process.stdin.on('data', d => buf += d).on('end', () => {
  const cases = JSON.parse(buf);
  process.stdout.write(JSON.stringify({ VERT: Fog.VERT, FRAG: Fog.FRAG, PAL: Fog.PALETTE, U: cases.map(c => Fog.uniforms(c.t, c.st)) }));
});
