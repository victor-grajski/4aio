const P = require('./src/protocol.js'); const part = process.argv[2]; const d = P.SPEC.parts[part];
if (!d) { console.log('unknown part'); process.exit(0); }
console.log('PART ' + part + '\nSound: ' + d.hears + '\nPicture: ' + d.sees + '\nParameters (each nudge moves one of them one step):');
for (const k in d.params) console.log('  ' + k + ' [' + d.params[k].min + '..' + d.params[k].max + ']  ' + d.params[k].doc);
if (d.steps) console.log('  steps[0..15] (use the step command): ' + d.steps.doc);
console.log('Clock: ' + JSON.stringify(P.SPEC.clock) + '  Key: ' + P.SPEC.key);
console.log('What the other players hold: ' + P.PART_NAMES.filter(p => p !== part).map(p => p + ' = ' + P.SPEC.parts[p].hears).join(' | '));
