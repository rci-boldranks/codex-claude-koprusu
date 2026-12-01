import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBinary } from '../lib/binaries.mjs';
import { checkClaude, locateClaude } from '../codex-to-claude/claude.mjs';
import { Reviewer } from '../claude-to-codex/reviewer.mjs';
import { claudeName, codexName, readJson, updateDesktop, updateHooks, writeJson } from './config.mjs';

const [action, mode] = process.argv.slice(2);
const node = process.execPath;
const local = (path) => fileURLToPath(new URL('../' + path, import.meta.url));
const codexDir = process.env.CODEX_HOME || join(homedir(), '.codex');
const state = join(codexDir, 'tools', codexName, 'state');
const codexEntry = local('codex-to-claude/index.mjs');
const claudeEntry = local('claude-to-codex/index.mjs');
const hook = local('codex-to-claude/hook.mjs');

function run(binary, args) {
  const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 30_000, maxBuffer: 512000 });
  return {
    ok: result.status === 0,
    out: result.stdout || '',
    err: result.stderr || '',
  };
}

function change(binary, args) {
  const result = run(binary, args);
  if (!result.ok) throw new Error(args.slice(0, 3).join(' ') + ' işlemi başarısız. README’deki sorun giderme bölümüne bak.');
}

function inspectCodex(binary) {
  const result = run(binary, ['mcp', 'get', '--json', codexName]);
  if (!result.ok && result.err.includes('No MCP server named')) return null;
  if (!result.ok) throw new Error('Codex MCP kaydı okunamadı. Terminalde codex mcp get --json ' + codexName + ' çalıştır.');
  const { transport, enabled } = JSON.parse(result.out);
  if (transport?.type !== 'stdio' || transport.args?.length !== 1 || transport.args[0] !== codexEntry) {
    throw new Error('Codex’te aynı isimle başka kurulum var. Önce mevcut kaydı yönet.');
  }
  return { enabled };
}

function inspectClaude(binary) {
  const result = run(binary, ['mcp', 'get', claudeName]);
  if (!result.ok && (result.out + result.err).includes('No MCP server named')) return null;
  if (!result.ok) throw new Error('Claude Code MCP kaydı okunamadı. Terminalde claude mcp get ' + claudeName + ' çalıştır.');
  const userScope = /^\s*Scope: User config\b/m.test(result.out);
  const args = result.out.match(/^\s*Args: (.*)$/m)?.[1];
  if (!userScope || args !== claudeEntry) {
    throw new Error('Claude Code’da aynı isimle başka kurulum var. Önce mevcut kaydı yönet.');
  }
  return true;
}

async function changeConfig(install) {
  if (mode === 'desktop') {
    const file = join(homedir(), 'Library/Application Support/Claude/claude_desktop_config.json');
    const current = await readJson(file);
    const updated = updateDesktop(current, { node, script: claudeEntry }, install);
    if (JSON.stringify(current) !== JSON.stringify(updated)) await writeJson(file, updated);
    console.log(install ? 'Claude Desktop kaydı eklendi. Uygulamayı yeniden aç.' : 'Claude Desktop kaydı kaldırıldı.');
    return;
  }
  const codex = findBinary('codex');
  const claude = await locateClaude();
  const file = join(codexDir, 'hooks.json');
  const current = await readJson(file);
  const updated = updateHooks(current, { node, script: hook, state }, install);
  const registeredCodex = inspectCodex(codex);
  const registeredClaude = inspectClaude(claude);
  const removeCodex = ['mcp', 'remove', codexName];
  const removeClaude = ['mcp', 'remove', claudeName, '-s', 'user'];

  if (install) {
    const rollback = [];
    try {
      if (!registeredCodex) {
        change(codex, ['mcp', 'add', codexName, '--env', 'BRIDGE_STATE_DIR=' + state, '--', node, codexEntry]);
        rollback.push([codex, removeCodex]);
      }
      if (!registeredClaude) {
        change(claude, ['mcp', 'add', '--scope', 'user', claudeName, '--', node, claudeEntry]);
        rollback.push([claude, removeClaude]);
      }
      if (JSON.stringify(current) !== JSON.stringify(updated)) await writeJson(file, updated);
    } catch (error) {
      if (rollback.reverse().map(([binary, args]) => run(binary, args)).some((result) => !result.ok)) {
        throw new Error(error.message + ' Bir MCP kaydının geri alımı başarısız. README’deki kaldırma adımlarına bak.');
      }
      throw error;
    }
    console.log('İki MCP kaydı ve iki Codex hook’u hazır. Codex’te hook’ları inceleyip etkinleştir.');
    if (registeredCodex?.enabled === false) console.log('Codex MCP kaydı kapalı. Settings > MCP servers içinden etkinleştir.');
  } else {
    if (JSON.stringify(current) !== JSON.stringify(updated)) await writeJson(file, updated);
    if (registeredClaude) change(claude, removeClaude);
    if (registeredCodex) change(codex, removeCodex);
    console.log('Bu klasöre ait iki MCP kaydı ve Codex hook’ları kaldırıldı.');
  }
}

async function check() {
  const codex = new Reviewer().check();
  const claude = await checkClaude();
  console.log('Codex → Claude: ' + claude.message);
  console.log('Claude → Codex: ' + codex.message);
  if (!codex.signed_in || !claude.signed_in) process.exitCode = 1;
}

try {
  if (action === 'check' && !mode) await check();
  else if (['install', 'remove'].includes(action) && (!mode || mode === 'desktop')) await changeConfig(action === 'install');
  else throw new Error('Kullanım: npm run setup | npm run check | npm run remove. Masaüstü için -- desktop ekle.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
