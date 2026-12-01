import { readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';

export const codexName = 'codex-claude-koprusu';
export const claudeName = 'claude-codex-koprusu';
const events = ['UserPromptSubmit', 'Stop'];

export const quote = (value) => "'" + value.replaceAll("'", "'\"'\"'") + "'";

export async function readJson(file) {
  try {
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error('Ayar dosyası okunamadı. Dosyayı kontrol et: ' + file);
  }
}

export async function writeJson(file, data) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

function objectOrEmpty(value, field) {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(field + ' alanı bir JSON nesnesi olmalı.');
  }
  return value;
}

export function updateHooks(data, { node, script, state }, install) {
  const hooks = { ...objectOrEmpty(data.hooks, 'hooks') };
  const scriptArg = ' ' + quote(script);
  const command = 'BRIDGE_STATE_DIR=' + quote(state) + ' ' + quote(node) + scriptArg;
  for (const event of events) {
    const groups = hooks[event] ?? [];
    if (!Array.isArray(groups) || groups.some((group) => !Array.isArray(group?.hooks))) {
      throw new Error(event + ' hook dizisini kontrol et.');
    }
    const owns = (handler) => typeof handler?.command === 'string'
      && handler.command.startsWith('BRIDGE_STATE_DIR=') && handler.command.endsWith(scriptArg);
    hooks[event] = groups.flatMap((group) => {
      const handlers = group.hooks.filter((handler) => !owns(handler));
      if (handlers.length === group.hooks.length) return [group];
      return handlers.length ? [{ ...group, hooks: handlers }] : [];
    });
    if (install) {
      hooks[event].push({
        hooks: [{
          type: 'command', command, timeout: 10, statusMessage: 'Claude incelemesi kontrol ediliyor',
        }],
      });
    } else if (!hooks[event].length && groups.length) {
      delete hooks[event];
    } else if (hooks[event].length === 0 && !(event in (data.hooks ?? {}))) {
      delete hooks[event];
    }
  }
  if (Object.keys(hooks).length === 0 && data.hooks === undefined) return data;
  return { ...data, hooks };
}

export function updateDesktop(data, { node, script }, install) {
  const servers = { ...objectOrEmpty(data.mcpServers, 'mcpServers') };
  const existing = servers[claudeName];
  if (existing && (existing.args?.length !== 1 || existing.args[0] !== script)) {
    throw new Error('Claude Desktop’ta bu isimle başka bir kurulum var. Önce mevcut kaydı yönet.');
  }
  if (install) servers[claudeName] = { command: node, args: [script] };
  else if (existing) delete servers[claudeName];
  else return data;
  return { ...data, mcpServers: servers };
}
