// The founders' board. node claim.js            shows every claim
//                      node claim.js <id> "one line saying what kind of picture you will make"
const fs = require('fs'), f = __dirname + '/runs/claims.txt';
const [id, line] = process.argv.slice(2);
if (id && line) fs.appendFileSync(f, new Date().toISOString().slice(11, 19) + ' ' + id + ': ' + String(line).replace(/\s+/g, ' ').slice(0, 300) + '\n');
console.log(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '(no claims yet)');
