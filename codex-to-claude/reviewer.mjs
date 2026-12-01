import { readFile, stat, realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, basename } from 'node:path';
import { Store, MAX_ROUNDS, digest, deliveryDigest } from './store.mjs';
import { checkClaude, runReview, hasSecret, ClaudeLoginRequiredError } from './claude.mjs';

const loginRecovery = { status: 'login_required', command: 'claude auth login' };

function assertCanStart(task) {
  if (task.latest?.status === 'running' && task.latest.expires_at > Date.now()) {
    throw new Error('İnceleme zaten çalışıyor. Aynı job_id ile claude_sonuc çağır.');
  }
  if (task.attempts >= MAX_ROUNDS) throw new Error('Bu görevde üç inceleme denemesi yapıldı. Tamamlanan tur sayısını ve açık konuları kullanıcıya bildir.');
}

export async function snapshotFiles(paths = []) {
  if (paths.length > 80) throw new Error('Tek incelemede en fazla 80 dosya doğrulanabilir.');
  const snapshots = [];
  let total = 0;
  for (const path of [...new Set(paths)]) {
    if (!isAbsolute(path)) throw new Error('artifact_paths mutlak dosya yolları olmalı.');
    const resolved = await realpath(path);
    if (/(^\.env($|\.)|credential|^id_(rsa|ed25519)$|\.pem$|\.key$)/i.test(basename(resolved))) {
      throw new Error('Sır içerebilecek dosyalar inceleme kapsamına alınmaz.');
    }
    const info = await stat(resolved);
    if (!info.isFile() || info.size > 8_000_000 || (total += info.size) > 24_000_000) {
      throw new Error('Dosya doğrulama boyut sınırı aşıldı.');
    }
    snapshots.push({ path, real_path: resolved, hash: digest(await readFile(resolved)) });
  }
  return snapshots;
}
export async function filesMatch(snapshots) {
  try {
    const current = await snapshotFiles(snapshots.map((file) => file.path));
    return current.every((file, i) => file.hash === snapshots[i].hash && file.real_path === snapshots[i].real_path);
  } catch { return false; }
}

export class Reviewer {
  constructor({ store = new Store(), check = checkClaude, run = runReview } = {}) {
    this.store = store;
    this.check = check;
    this.run = run;
    this.children = new Map();
    this.pending = new Set();
  }
  snapshot(task) {
    return {
      session_id: task.session_id,
      task_id: task.task_id,
      rounds: task.rounds,
      completed_rounds: task.rounds,
      attempts: task.attempts,
      remaining_attempts: MAX_ROUNDS - task.attempts,
      ...(task.latest || { status: 'not_started' }),
      ...(task.last_error ? { message: task.last_error } : {}),
      ...(task.recovery ? { recovery: task.recovery } : {}),
    };
  }
  async start(input) {
    const { session_id, task_id, goal, draft, delivery, criteria = '', artifact_paths = [] } = input;
    assertCanStart(await this.store.requireActive(session_id, task_id));
    if (hasSecret([goal, draft, delivery, criteria].join('\n'))) {
      await this.store.update(task_id, (task) => {
        task.last_error = 'İnceleme isteği olası bir sır içerdiği için gönderilmedi.';
      });
      throw new Error('İstek olası bir sır içeriyor. Değerleri kaldırarak aynı görevde yeniden dene.');
    }
    let auth = await this.check();
    if (!auth.signed_in && auth.available !== false) auth = await this.check();
    if (!auth.signed_in) {
      assertCanStart(await this.store.requireActive(session_id, task_id));
      const recovery = auth.auth_status === 'login_required' ? loginRecovery : null;
      await this.store.update(task_id, (task) => {
        assertCanStart(task);
        task.last_error = auth.message;
        task.recovery = recovery;
      });
      if (recovery) return { ...this.snapshot(await this.store.task(task_id)), status: 'login_required' };
      throw new Error(auth.message);
    }
    const files = await snapshotFiles(artifact_paths);
    const jobId = randomUUID();
    // Codex removes complete memory citation blocks from the text passed to Stop.
    const visibleDelivery = delivery.replace(/<oai-mem-citation>[\s\S]*?<\/oai-mem-citation>/g, '');
    await this.store.requireActive(session_id, task_id);
    await this.store.update(task_id, (task) => {
      assertCanStart(task);
      task.attempts += 1;
      task.last_error = null;
      task.recovery = null;
      task.latest = {
        job_id: jobId,
        status: 'running',
        attempt: task.attempts,
        started_at: new Date().toISOString(),
        expires_at: Date.now() + 310_000,
        draft_hash: digest(draft),
        delivery_hash: deliveryDigest(delivery),
        visible_delivery_hash: deliveryDigest(visibleDelivery),
        files,
      };
    });
    // Never save the goal, draft, planned delivery, or chat transcript to disk.
    const work = this.run({
      user_goal: goal,
      draft_to_review: draft,
      planned_delivery: delivery,
      review_criteria: criteria,
      evidence_note: 'Artifact paths are checked locally for later changes. Only contents explicitly supplied in draft_to_review are visible to the reviewer.',
    }, (stop) => this.children.set(jobId, stop))
      .then(async ({ review, models }) => {
        const sameFiles = await filesMatch(files);
        await this.store.update(task_id, (task) => {
          if (task.latest?.job_id !== jobId || task.latest.status !== 'running') return;
          task.latest.status = sameFiles ? 'completed' : 'stale';
          if (sameFiles) {
            task.rounds += 1;
            task.latest.round = task.rounds;
          }
          task.latest.review = review;
          task.latest.models = models;
          task.latest.finished_at = new Date().toISOString();
        });
      })
      .catch(async (error) => {
        const activeJob = async () => {
          const task = await this.store.current(session_id);
          return task?.task_id === task_id && task.latest?.job_id === jobId
            && task.latest.status === 'running' && task.attempts < MAX_ROUNDS ? task : null;
        };
        let recovery = null;
        if (error instanceof ClaudeLoginRequiredError) {
          const active = await activeJob();
          if (active) {
            const auth = await this.check().catch(() => null);
            if (await activeJob()) {
              recovery = auth?.signed_in && !active.auth_retry_used
                ? { status: 'retry_review' }
                : loginRecovery;
            }
          }
        }
        await this.store.update(task_id, (task) => {
          if (task.latest?.job_id !== jobId || task.latest.status !== 'running') return;
          task.latest.status = 'failed';
          task.last_error = hasSecret(error.message) ? 'Claude incelemesi tamamlanamadı.' : error.message;
          task.recovery = recovery;
          if (recovery?.status === 'retry_review') task.auth_retry_used = true;
        });
      })
      .finally(() => { this.children.delete(jobId); this.pending.delete(work); });
    this.pending.add(work);
    return this.snapshot(await this.store.task(task_id));
  }
  async get({ session_id, task_id, job_id, wait_seconds = 10 }) {
    await this.store.requireActive(session_id, task_id);
    const deadline = Date.now() + Math.max(0, Math.min(wait_seconds, 15)) * 1000;
    let task;
    do {
      task = await this.store.task(task_id);
      if (task.latest?.job_id !== job_id) throw new Error('Bu görevin güncel job_id değeriyle kontrol et.');
      if (task.latest.status !== 'running') break;
      if (Date.now() > task.latest.expires_at) {
        await this.store.update(task_id, (current) => {
          current.latest.status = 'failed';
          current.last_error = 'İnceleme süresi doldu veya bağlantı kesildi.';
        });
        task = await this.store.task(task_id);
        break;
      }
      if (Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
    } while (Date.now() < deadline);
    return this.snapshot(task);
  }
  async cancel({ session_id, task_id, job_id }) {
    await this.store.requireActive(session_id, task_id);
    await this.store.update(task_id, (task) => {
      if (task.latest?.job_id !== job_id) throw new Error('İnceleme bulunamadı.');
      if (task.latest.status === 'running') {
        task.latest.status = 'cancelled';
        task.last_error = 'Claude incelemesi iptal edildi; tamamlanmış sayılmaz.';
        this.children.get(job_id)?.();
      }
    });
    return this.snapshot(await this.store.task(task_id));
  }
  async close() {
    for (const stop of this.children.values()) stop();
    await Promise.allSettled([...this.pending]);
  }
}
