// BULLSEYE — encrypt player intro videos for a public site.
//
// Usage (the password is read from the environment, never from the command line):
//   CLIP_PASSWORD='your group password' node tools/encrypt-clips.mjs <out-dir> "<name>=<video.mp4>[@<cut>]" ...
//
// <cut> is the second at which the video stops, just before the dart reaches the
// board, so the game can show it landing in the real winning bed. Without it
// the whole video plays (it is also played in full when the winning dart is a bullseye).
//
// Writes <out-dir>/clips.json and <out-dir>/c1.bin, c2.bin, ... Every video is
// encrypted with AES-256-GCM under a key derived from the password (PBKDF2-SHA256).
// Even the list of names is encrypted, so the public files reveal nothing but
// their sizes. The app asks for the password once per device to unlock them.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { webcrypto as crypto } from 'node:crypto';

export const ITERATIONS = 600000;
const enc = new TextEncoder();
const b64 = (u8) => Buffer.from(u8).toString('base64');

export async function deriveKey(password, salt, iterations = ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

/** iv (12 bytes) followed by the AES-GCM ciphertext and tag. */
export async function seal(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

async function main() {
  const [outDir, ...pairs] = process.argv.slice(2);
  const password = process.env.CLIP_PASSWORD;
  if (!outDir || !pairs.length || !password) {
    console.error('Usage: CLIP_PASSWORD=... node tools/encrypt-clips.mjs <out-dir> "<name>=<video>" ...');
    process.exit(1);
  }
  if (password.length < 10) {
    console.error('Use a password of at least 10 characters.');
    process.exit(1);
  }
  mkdirSync(outDir, { recursive: true });
  // Re-use the existing salt when the password is unchanged, so the key stays the same and
  // devices that already unlocked the videos stay unlocked.
  let salt = crypto.getRandomValues(new Uint8Array(16));
  let oldIndex = {};
  const old = join(outDir, 'clips.json');
  if (existsSync(old)) {
    const m = JSON.parse(readFileSync(old, 'utf8'));
    const oldSalt = new Uint8Array(Buffer.from(m.kdf.salt, 'base64'));
    const oldKey = await deriveKey(password, oldSalt, m.kdf.iterations);
    const sealed = new Uint8Array(Buffer.from(m.index, 'base64'));
    try {
      oldIndex = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, 12) }, oldKey, sealed.slice(12))));
      salt = oldSalt;
      console.log('same password: keeping the key, unlocked devices stay unlocked');
    } catch {
      if (!process.env.NEW_PASSWORD) {
        console.error('This password does not match the existing videos. Set NEW_PASSWORD=1 to re-lock them with it (every device must unlock again).');
        process.exit(1);
      }
    }
  }
  const key = await deriveKey(password, salt);
  const index = {};
  let n = 0;
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    const name = pair.slice(0, at).trim();
    const [file, cutRaw] = pair.slice(at + 1).split('@');
    const cut = cutRaw ? Number(cutRaw) : null;
    const out = `c${++n}.bin`;
    writeFileSync(join(outDir, out), await seal(key, readFileSync(file)));
    // keep the announcer's recording of the name (tools/encrypt-names.mjs)
    index[name] = { file: out, type: file.endsWith('.webm') ? 'video/webm' : 'video/mp4', ...(cut > 0 ? { cut } : {}), ...(oldIndex[name]?.say ? { say: oldIndex[name].say } : {}) };
    console.log(`${name} -> ${out}${cut > 0 ? ` (cut at ${cut}s)` : ''}`);
  }
  const manifest = {
    v: 1,
    kdf: { name: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: b64(salt) },
    // the name list, encrypted too: { name: { file, type } }
    index: b64(await seal(key, enc.encode(JSON.stringify(index)))),
  };
  writeFileSync(join(outDir, 'clips.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`wrote ${join(outDir, 'clips.json')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
