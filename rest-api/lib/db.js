// Opens the bundled database read-only. It ships gzipped, so the first request unpacks it.
import { DatabaseSync } from 'node:sqlite';
import { createReadStream, createWriteStream, existsSync, renameSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packed = fileURLToPath(new URL('../data/tanach.db.gz', import.meta.url));

async function open() {
  const { size, mtimeMs } = statSync(packed);
  const file = join(tmpdir(), `tanach-${size}-${Math.round(mtimeMs)}.db`);
  if (!existsSync(file)) {
    // Unpack under a private name and rename, so a half-written file is never opened.
    const partial = `${file}.${process.pid}.${Date.now()}`;
    await pipeline(createReadStream(packed), createGunzip(), createWriteStream(partial));
    renameSync(partial, file);
  }
  const db = new DatabaseSync(file, { readOnly: true });
  const cache = new Map();
  return {
    all(sql, ...args) {
      if (!cache.has(sql)) cache.set(sql, db.prepare(sql));
      return cache.get(sql).all(...args);
    },
  };
}

let opening;
export function getDb() {
  opening ??= open().catch((e) => { opening = undefined; throw e; });
  return opening;
}
