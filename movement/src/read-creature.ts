/**
 * Owns: reading the measured creature from its two files, for whoever runs in Node. A browser fetches them itself and gives
 *   them to `unpack` (creature.ts), as ../live/page.ts does.
 * Does not own: what is in them (creature.ts), the measuring (../measure/measure-creature.ts).
 */
import { readFileSync } from 'node:fs';
import { unpack, type Creature } from './creature.ts';

export const HEAD_FILE = new URL('../data/shen.json', import.meta.url),
  BODY_FILE = new URL('../data/shen.bin', import.meta.url);

export function readCreature(): Creature {
  const bytes = readFileSync(BODY_FILE);
  return unpack(readFileSync(HEAD_FILE, 'utf8'), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer);
}
