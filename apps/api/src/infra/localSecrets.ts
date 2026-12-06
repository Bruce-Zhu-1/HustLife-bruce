import { randomBytes } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Per-installation credentials for local demos; never included in the repository. */
export function readLocalSecrets<K extends string>(directory: string, keys: readonly K[]): Record<K, string> {
  const file = path.join(directory, 'local-secrets.json');
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    mkdirSync(directory, { recursive: true });
    const temporary = file + '.' + randomBytes(8).toString('hex');
    const values = Object.fromEntries(keys.map((key) => [key, randomBytes(32).toString('hex')]));
    writeFileSync(temporary, JSON.stringify(values), { flag: 'wx', mode: 0o600 });
    try {
      linkSync(temporary, file);
    } catch (linkError) {
      if ((linkError as NodeJS.ErrnoException).code !== 'EEXIST') throw linkError;
    } finally {
      unlinkSync(temporary);
    }
    raw = readFileSync(file, 'utf8');
  }
  const values = JSON.parse(raw);
  if (!keys.every((key) => typeof values?.[key] === 'string' && values[key].length > 0)) {
    throw new Error('Invalid local signing configuration.');
  }
  return values;
}
