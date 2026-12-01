import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';

export function findBinary(name, fallback = []) {
  const shellPaths = (process.env.PATH || '').split(delimiter).filter(isAbsolute);
  const dirs = [...shellPaths, join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  for (const path of [...new Set([...dirs.map((dir) => join(dir, name)), ...fallback])]) {
    try {
      accessSync(path, constants.X_OK);
      return path;
    } catch {}
  }
  throw new Error(name + ' bulunamadı. README adım 1’deki kurulumu tamamla.');
}
