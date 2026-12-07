const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
let shell = 0;
let optional = 0;
for (const file of fs.readdirSync('public', { recursive: true })) {
  const name = path.join('public', file);
  if (!/\.(js|css|html|json)$/.test(file)) continue;
  const code = fs.readFileSync(name, 'utf8');
  if (/^optional[\\/]/.test(file) || file === 'transport-check.html') optional += Buffer.byteLength(code);
  else shell += Buffer.byteLength(code);
  const scripts = file.endsWith('.js') ? [code] :
    [...code.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]);
  for (const script of scripts) {
    try { acorn.parse(script, { ecmaVersion: 5 }); }
    catch (error) { throw new Error(name + ': ' + error.message); }
  }
}
if (shell >= 150000) throw new Error('Shell exceeds budget: ' + shell);
console.log('ES5 parser passed. Shell: ' + shell + ' bytes. Optional modules: ' + optional + ' bytes.');
