// BULLSEYE — add the announcer saying each player's name to the encrypted player bundle.
//
// Usage (the password is read from the environment, as for encrypt-clips.mjs):
//   CLIP_PASSWORD='group password' node tools/encrypt-names.mjs players "<name>=<called.mp3>,<passing.mp3>" ...
//
// <called> is the name called out ("Gabby!!!"), <passing> the name said in passing
// ("Gabby… you require 40"). Each is encrypted with the same key as the videos into
// players/n<k>.bin, and the encrypted name list gets { say: { a, b } } for that player.
// The names stay private: the public files show only their sizes.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { webcrypto as crypto } from 'node:crypto';
import { deriveKey, seal } from './encrypt-clips.mjs';

const [dir, ...pairs] = process.argv.slice(2);
const password = process.env.CLIP_PASSWORD;
if (!dir || !pairs.length || !password) {
  console.error('Usage: CLIP_PASSWORD=... node tools/encrypt-names.mjs <players-dir> "<name>=<a.mp3>,<b.mp3>" ...');
  process.exit(1);
}
const manifestPath = join(dir, 'clips.json');
const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
const key = await deriveKey(password, new Uint8Array(Buffer.from(m.kdf.salt, 'base64')), m.kdf.iterations);
const sealed = new Uint8Array(Buffer.from(m.index, 'base64'));
let index;
try {
  index = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, 12) }, key, sealed.slice(12))));
} catch {
  console.error('This password does not open players/clips.json.');
  process.exit(1);
}
let n = Math.max(0, ...readdirSync(dir).map((f) => +(/^n(\d+)\.bin$/.exec(f)?.[1] ?? 0)));
for (const pair of pairs) {
  const at = pair.indexOf('=');
  const name = pair.slice(0, at).trim();
  const [a, b] = pair.slice(at + 1).split(',');
  const say = {};
  for (const [kind, file] of [['a', a], ['b', b ?? a]]) {
    const out = index[name]?.say?.[kind] ?? `n${++n}.bin`;
    writeFileSync(join(dir, out), await seal(key, readFileSync(file)));
    say[kind] = out;
  }
  index[name] = { ...(index[name] ?? {}), say };
  console.log(`${name}: ${say.a}, ${say.b}`);
}
m.index = Buffer.from(await seal(key, new TextEncoder().encode(JSON.stringify(index)))).toString('base64');
writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n');
console.log(`updated ${manifestPath}`);
