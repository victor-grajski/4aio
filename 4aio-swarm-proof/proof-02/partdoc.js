const P = require('./src/protocol.js'); const part = process.argv[2]; const d = P.SPEC.parts[part];
if (!d) { console.log('unknown part'); process.exit(0); }
console.log('PART ' + part + '\nSound: ' + d.hears + '\nPicture: ' + d.sees + '\nParameters (sound / picture):');
for (const k in d.params) console.log('  ' + k + ' [' + d.params[k].min + '..' + d.params[k].max + ', starts at ' + d.params[k].init + ']  ' + d.params[k].doc);
if (d.steps) console.log('  steps[0..15] (use the step command): ' + d.steps.doc);
console.log('Clock: ' + JSON.stringify(P.SPEC.clock) + ' (one phrase = 8 bars = 14.5 seconds)  Key: ' + P.SPEC.key);
console.log('What the other players hold: ' + P.PART_NAMES.filter(p => p !== part).map(p => p + ' = ' + P.SPEC.parts[p].hears).join(' | '));
