import { spawn } from 'node:child_process';
import { locateClaude } from './claude.mjs';
try {
  const binary = await locateClaude();
  const child = spawn(binary, process.argv.slice(2), { stdio: 'inherit' });
  child.on('error', () => { console.error('Claude başlatılamadı.'); process.exitCode = 1; });
  child.on('exit', (code) => { process.exitCode = code ?? 1; });
} catch (error) { console.error(error.message); process.exitCode = 1; }
