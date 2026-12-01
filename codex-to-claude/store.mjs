import { mkdir, readFile, writeFile, rename, open, unlink, stat } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const ROOT = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'tools/codex-claude-koprusu');
export const MAX_ROUNDS = 3;
export const digest = (text) => createHash('sha256').update(text).digest('hex');
export const deliveryDigest = (text) => digest(text.replace(/\r\n/g, '\n').trim());

export class Store {
  constructor(root = process.env.BRIDGE_STATE_DIR || join(ROOT, 'state')) { this.root = root; }
  async init() {
    for (const dir of ['sessions', 'tasks', 'locks']) {
      await mkdir(join(this.root, dir), { recursive: true, mode: 0o700 });
    }
  }
  taskPath(id) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Geçersiz task_id.');
    return join(this.root, 'tasks', id + '.json');
  }
  sessionPath(id) {
    if (typeof id !== 'string' || !id || id.length > 240) throw new Error('Geçersiz session_id.');
    return join(this.root, 'sessions', digest(id) + '.json');
  }
  async read(path) {
    try { return JSON.parse(await readFile(path, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  async write(path, value) {
    const tmp = path + '.' + randomUUID() + '.tmp';
    await writeFile(tmp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    await rename(tmp, path);
  }
  async current(sessionId) {
    const pointer = await this.read(this.sessionPath(sessionId));
    return pointer ? this.read(this.taskPath(pointer.task_id)) : null;
  }
  async task(taskId) { return this.read(this.taskPath(taskId)); }
  async requireActive(sessionId, taskId) {
    const task = await this.current(sessionId);
    if (!task || task.task_id !== taskId) {
      throw new Error('Bu görev etkin değil. Yeni görev kimliğini UserPromptSubmit hook bağlamından al. Geçmiş görevler yeniden incelenmez.');
    }
    if (task.skip_review) throw new Error('Bu görevde inceleme kapalı.');
    return task;
  }
  async update(taskId, fn) {
    await this.init();
    const lock = join(this.root, 'locks', taskId + '.lock');
    const deadline = Date.now() + 4000;
    let handle;
    while (!handle) {
      try { handle = await open(lock, 'wx', 0o600); }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        const info = await stat(lock).catch(() => null);
        if (info && Date.now() - info.mtimeMs > 30_000) await unlink(lock).catch(() => {});
        if (Date.now() >= deadline) throw new Error('İnceleme durumu meşgul; aynı isteği kısa süre sonra kontrol et.');
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
    }
    try {
      const task = await this.task(taskId);
      if (!task) throw new Error('Görev bulunamadı.');
      const value = await fn(task);
      await this.write(this.taskPath(taskId), task);
      return value;
    } finally {
      await handle.close();
      await unlink(lock).catch(() => {});
    }
  }
  async begin(event) {
    await this.init();
    if (!event.session_id || !event.turn_id) throw new Error('Hook görev kimlikleri eksik.');
    const previous = await this.current(event.session_id);
    // A Stop continuation may fire UserPromptSubmit again. Preserve its task
    // only for the exact continuation that this hook previously generated.
    if (previous?.continuation_reason && event.prompt === previous.continuation_reason) {
      await this.update(previous.task_id, (task) => {
        task.turn_id = event.turn_id;
        task.continuation_reason = null;
      });
      return this.task(previous.task_id);
    }
    const task = {
      session_id: event.session_id,
      task_id: randomUUID(),
      turn_id: event.turn_id,
      skip_review: typeof event.prompt === 'string' && /^\[inceleme-yok\](?:\s|$)/i.test(event.prompt.trimStart()),
      started_at: new Date().toISOString(),
      rounds: 0,
      attempts: 0,
      nudges: 0,
      latest: null,
      last_error: null,
      continuation_reason: null,
    };
    await this.write(this.taskPath(task.task_id), task);
    await this.write(this.sessionPath(event.session_id), { task_id: task.task_id });
    return task;
  }
}
