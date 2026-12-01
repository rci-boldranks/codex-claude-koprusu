import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir, rm, symlink, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../codex-to-claude/store.mjs';
import { Reviewer } from '../codex-to-claude/reviewer.mjs';
import { handleHook } from '../codex-to-claude/hook.mjs';
import { reviewerEnvironment, hasSecret, reviewArgs, Review, decodeReview } from '../codex-to-claude/claude.mjs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ready = { verdict: 'ready', summary: 'Verilen içerikte önemli sorun yok.', issues: [], revision_prompt: '', limitations: ['Yalnız sağlanan metin incelendi.'] };
const revise = { verdict: 'revise', summary: 'Kanıt eksik.', issues: ['Test sonucu yok.'], revision_prompt: 'Gerçek test çıktısını ekle.', limitations: [] };
const delivery = 'Sentetik görev tamamlandı.\nClaude incelemesi: tamamlandı (1 tur).';

async function fixture(t, overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'codex-claude-test-'));
  const store = new Store(join(dir, 'state'));
  const reviewer = new Reviewer({
    store,
    check: async () => ({ signed_in: true }),
    run: async () => ({ review: ready, models: ['synthetic-model'] }),
    ...overrides,
  });
  t.after(async () => { await reviewer.close(); await rm(dir, { recursive: true, force: true }); });
  const task = await store.begin({ session_id: 'synthetic-session', turn_id: 'turn-1', prompt: 'Yeni sentetik görev' });
  const input = { session_id: task.session_id, task_id: task.task_id, goal: 'Sentetik inceleme', draft: 'Gerekli sonuç ve kanıt.', delivery };
  const stop = (text = delivery, extra = {}) => handleHook({
    hook_event_name: 'Stop', session_id: task.session_id, turn_id: task.turn_id,
    last_assistant_message: text, stop_hook_active: false, ...extra,
  }, { store });
  return { dir, store, reviewer, task, input, stop };
}
async function completed(f, changes = {}) {
  const job = await f.reviewer.start({ ...f.input, ...changes });
  return f.reviewer.get({ ...f.input, job_id: job.job_id, wait_seconds: 1 });
}

test('new prompts create fresh tasks; original prompt text is not saved', async (t) => {
  const f = await fixture(t);
  const next = await f.store.begin({ session_id: f.task.session_id, turn_id: 'turn-2', prompt: 'PRIVATE SENTINEL CURRENT PROMPT' });
  assert.notEqual(next.task_id, f.task.task_id);
  assert.equal(next.rounds, 0);
  await assert.rejects(f.store.requireActive(f.task.session_id, f.task.task_id), /etkin değil/);
  const saved = await readFile(f.store.taskPath(next.task_id), 'utf8');
  assert.equal(saved.includes('PRIVATE SENTINEL'), false);
});

test('Stop never reads history or creates a task for an old chat', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'old-chat-hook-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new Store(join(dir, 'state'));
  assert.deepEqual(await handleHook({
    hook_event_name: 'Stop', session_id: 'old-chat', turn_id: 'old-turn',
    transcript_path: '/not-readable-do-not-open', last_assistant_message: 'Old output',
  }, { store }), {});
  assert.deepEqual(await readdir(dir), []);
});

test('completed ready review accepts only the exact delivery', async (t) => {
  const f = await fixture(t);
  const job = await completed(f);
  assert.equal(job.status, 'completed');
  assert.equal(job.review.verdict, 'ready');
  assert.deepEqual(await f.stop(), {});
  assert.equal((await f.stop(delivery + '\nYeni doğrulanmamış iddia.')).decision, 'block');
});

test('Stop accepts the reviewed delivery after Codex strips memory citations', async (t) => {
  const f = await fixture(t);
  const citation = '<oai-mem-citation>sentetik kaynak</oai-mem-citation>';
  const citedDelivery = `${delivery}\n\n${citation}`;
  const job = await completed(f, { delivery: citedDelivery });
  assert.equal(job.status, 'completed');
  assert.deepEqual(await f.stop(citedDelivery), {});
  assert.deepEqual(await f.stop(delivery + '\n\n'), {});
  assert.equal((await f.stop(delivery + '\nYeni doğrulanmamış iddia.')).decision, 'block');
  assert.equal((await f.stop(citedDelivery.replace('sentetik kaynak', 'başka kaynak'))).decision, 'block');
});

test('Stop requires a nonempty assistant message to accept a review', async (t) => {
  const f = await fixture(t);
  await completed(f, { delivery: '<oai-mem-citation>sentetik kaynak</oai-mem-citation>' });
  assert.equal((await f.stop(null)).decision, 'block');
});

test('a listed artifact changed after review invalidates approval', async (t) => {
  const f = await fixture(t);
  const path = join(f.dir, 'current-task.txt');
  await writeFile(path, 'Original current-task content');
  const job = await completed(f, { artifact_paths: [path] });
  assert.equal(job.status, 'completed');
  assert.deepEqual(await f.stop(), {});
  await writeFile(path, 'Changed after review');
  assert.equal((await f.stop()).decision, 'block');
});

test('artifact changed during provider call produces stale status', async (t) => {
  let finish;
  const f = await fixture(t, { run: () => new Promise((resolve) => { finish = resolve; }) });
  const path = join(f.dir, 'current-task.txt');
  await writeFile(path, 'Before');
  const job = await f.reviewer.start({ ...f.input, artifact_paths: [path] });
  await writeFile(path, 'After');
  finish({ review: ready, models: [] });
  const result = await f.reviewer.get({ ...f.input, job_id: job.job_id, wait_seconds: 1 });
  assert.equal(result.status, 'stale');
  assert.equal((await f.stop()).decision, 'block');
});

test('retargeting a delivered symlink invalidates the file snapshot', async (t) => {
  const f = await fixture(t);
  const first = join(f.dir, 'first.txt'), second = join(f.dir, 'second.txt'), link = join(f.dir, 'artifact.txt');
  await writeFile(first, 'Same contents');
  await writeFile(second, 'Same contents');
  await symlink(first, link);
  await completed(f, { artifact_paths: [link] });
  assert.deepEqual(await f.stop(), {});
  await unlink(link);
  await symlink(second, link);
  assert.equal((await f.stop()).decision, 'block');
});

test('running jobs cannot approve or start duplicate reviews', async (t) => {
  let finish;
  const f = await fixture(t, { run: () => new Promise((resolve) => { finish = resolve; }) });
  const job = await f.reviewer.start(f.input);
  assert.equal(job.status, 'running');
  assert.equal((await f.stop()).decision, 'block');
  await assert.rejects(f.reviewer.start(f.input), /zaten çalışıyor/);
  finish({ review: ready, models: [] });
  await f.reviewer.get({ ...f.input, job_id: job.job_id, wait_seconds: 1 });
  assert.equal((await f.store.task(f.task.task_id)).rounds, 1);
});

test('three rounds are enforced and unresolved issues are disclosed', async (t) => {
  const f = await fixture(t, { run: async () => ({ review: revise, models: [] }) });
  for (let i = 0; i < 3; i += 1) assert.equal((await completed(f)).review.verdict, 'revise');
  await assert.rejects(f.reviewer.start(f.input), /üç inceleme/);
  assert.equal((await f.stop()).decision, 'block');
  const result = await f.stop('İş teslim edildi; kanıt eksik.\nClaude incelemesi: tamamlanamadı. Üç tur sonunda açık konu var.');
  assert.equal(result.decision, undefined);
  assert.match(result.systemMessage, /başarılı inceleme sayılmadı/);
});

test('authentication failure calls no model and consumes no round', async (t) => {
  let calls = 0;
  const f = await fixture(t, {
    check: async () => ({ signed_in: false, message: 'Claude girişi gerekiyor.' }),
    run: async () => { calls += 1; return { review: ready, models: [] }; },
  });
  await assert.rejects(f.reviewer.start(f.input), /girişi gerekiyor/);
  assert.equal(calls, 0);
  assert.equal((await f.store.task(f.task.task_id)).rounds, 0);
  assert.equal((await f.store.task(f.task.task_id)).attempts, 0);
  assert.equal((await f.stop()).decision, 'block');
  assert.equal((await f.stop('Claude incelemesi: tamamlanamadı. Giriş gerekiyor.')).decision, undefined);
});

test('provider failure stays failed and is never approval', async (t) => {
  const f = await fixture(t, { run: async () => { throw new Error('Sentetik sağlayıcı hatası.'); } });
  const job = await completed(f);
  assert.equal(job.status, 'failed');
  assert.equal(job.rounds, 0);
  assert.equal(job.attempts, 1);
  assert.equal((await f.stop()).decision, 'block');
  assert.equal((await f.stop('Claude incelemesi: tamamlanamadı. Sağlayıcı hatası.')).decision, undefined);
});

test('failed calls are separate from completed rounds and still have a bounded retry budget', async (t) => {
  const f = await fixture(t, { run: async () => { throw new Error('Synthetic transient failure.'); } });
  for (let i = 0; i < 3; i += 1) {
    const job = await completed(f);
    assert.equal(job.status, 'failed');
    assert.equal(job.rounds, 0);
    assert.equal(job.attempts, i + 1);
  }
  await assert.rejects(f.reviewer.start(f.input), /üç inceleme denemesi/);
});

test('old task results cannot satisfy a new prompt', async (t) => {
  const f = await fixture(t);
  const old = await completed(f);
  const next = await f.store.begin({ session_id: f.task.session_id, turn_id: 'turn-2', prompt: 'Yeni iş' });
  await assert.rejects(f.reviewer.get({ ...f.input, job_id: old.job_id, wait_seconds: 0 }), /etkin değil/);
  const result = await handleHook({
    hook_event_name: 'Stop', session_id: next.session_id, turn_id: next.turn_id, last_assistant_message: delivery,
  }, { store: f.store });
  assert.equal(result.decision, 'block');
  assert.equal((await f.store.task(next.task_id)).rounds, 0);
});

test('exact hook continuation preserves task and review rounds', async (t) => {
  const f = await fixture(t);
  await completed(f);
  const nudge = await f.stop('Different proposed delivery');
  const same = await f.store.begin({ session_id: f.task.session_id, turn_id: 'continued-turn', prompt: nudge.reason });
  assert.equal(same.task_id, f.task.task_id);
  assert.equal(same.rounds, 1);
  const next = await f.store.begin({ session_id: f.task.session_id, turn_id: 'real-new-turn', prompt: 'A new user instruction' });
  assert.notEqual(next.task_id, same.task_id);
});

test('continuations are bounded and warn without claiming approval', async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 5; i += 1) assert.equal((await f.stop()).decision, 'block');
  const result = await f.stop();
  assert.equal(result.decision, undefined);
  assert.match(result.systemMessage, /denetlenmiş sayılmaz/);
});

test('reviewer mode skips hooks and prevents reciprocal review', async (t) => {
  const f = await fixture(t);
  assert.deepEqual(await handleHook({
    hook_event_name: 'UserPromptSubmit', session_id: 'reviewer', turn_id: 'r', prompt: 'Review',
  }, { store: f.store, reviewer: true }), {});
  assert.equal(await f.store.current('reviewer'), null);
});

test('known secrets are blocked before a provider call', async (t) => {
  let calls = 0;
  const f = await fixture(t, { run: async () => { calls += 1; return { review: ready, models: [] }; } });
  const fake = 'sk-ant-' + 'A'.repeat(50);
  assert.equal(hasSecret(fake), true);
  await assert.rejects(f.reviewer.start({ ...f.input, draft: fake }), /olası bir sır/);
  assert.equal(calls, 0);
  assert.equal((await readFile(f.store.taskPath(f.task.task_id), 'utf8')).includes(fake), false);
});

test('quoted and dotenv-style secret assignments are blocked without JSON escaping bypass', async (t) => {
  let calls = 0;
  const f = await fixture(t, { run: async () => { calls += 1; return { review: ready, models: [] }; } });
  for (const text of ['password="' + 'A'.repeat(24) + '"', 'CUSTOM_API_KEY=' + 'B'.repeat(24)]) {
    await assert.rejects(f.reviewer.start({ ...f.input, draft: text }), /olası bir sır/);
  }
  assert.equal(calls, 0);
});

test('provider credentials are not inherited; all reviewer tools are disabled', () => {
  const env = reviewerEnvironment({
    HOME: '/test', PATH: '/usr/bin', ANTHROPIC_API_KEY: 'do-not-forward',
    OPENAI_API_KEY: 'do-not-forward', CLAUDE_CODE_OAUTH_TOKEN: 'do-not-forward',
    CLAUDECODE: 'nested-session', AWS_SECRET_ACCESS_KEY: 'do-not-forward',
  });
  assert.equal(env.ANTHROPIC_API_KEY, undefined);
  assert.equal(env.OPENAI_API_KEY, undefined);
  assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, undefined);
  assert.equal(env.CLAUDECODE, undefined);
  assert.equal(env.CODEX_CLAUDE_REVIEWER, '1');
  const args = reviewArgs();
  assert.equal(args[args.indexOf('--tools') + 1], '');
  assert.equal(args[args.indexOf('--disallowedTools') + 1], '*');
  assert.ok(args.includes('--safe-mode'));
  assert.ok(args.includes('--strict-mcp-config'));
  assert.ok(args.includes('--no-session-persistence'));
  // Claude's --json-schema adds a StructuredOutput tool, incompatible with
  // a reviewer whose entire tool set is disabled. Validate plain JSON locally.
  assert.equal(args.includes('--json-schema'), false);
});

test('tool-free Claude JSON results are validated; CLI error envelopes are not approval', () => {
  const result = decodeReview(JSON.stringify({ is_error: false, result: JSON.stringify(ready), modelUsage: { 'synthetic-model': {} } }));
  assert.deepEqual(result.review, ready);
  assert.deepEqual(result.models, ['synthetic-model']);
  assert.throws(() => decodeReview(JSON.stringify({ is_error: true, subtype: 'error_max_turns' })), /tur sınırına/);
  assert.throws(() => decodeReview(JSON.stringify({ result: 'Unstructured response' })), /geçerli JSON değil/);
  assert.throws(() => decodeReview(JSON.stringify({ result: JSON.stringify({ ...ready, issues: ['Contradiction'] }) })), /şemasını/);
});

test('draft and planned delivery bodies are absent from state files', async (t) => {
  const f = await fixture(t);
  await completed(f, { draft: 'PRIVATE_DRAFT_SENTINEL', delivery: 'PRIVATE_DELIVERY_SENTINEL' });
  const saved = await readFile(f.store.taskPath(f.task.task_id), 'utf8');
  assert.equal(saved.includes('PRIVATE_DRAFT_SENTINEL'), false);
  assert.equal(saved.includes('PRIVATE_DELIVERY_SENTINEL'), false);
});

test('review schema rejects contradictory approval and missing revision instructions', () => {
  assert.equal(Review.safeParse({ ...ready, issues: ['Material problem'] }).success, false);
  assert.equal(Review.safeParse({ ...revise, revision_prompt: '' }).success, false);
});

test('MCP handshake, tool catalog and failed old-task lookup work over stdio', async () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const transport = new StdioClientTransport({ command: process.execPath, args: [join(root, 'codex-to-claude', 'index.mjs')], stderr: 'pipe' });
  const client = new Client({ name: 'bridge-offline-test', version: '1.0.0' });
  try {
    await client.connect(transport);
    const catalog = await client.listTools();
    assert.deepEqual(catalog.tools.map((tool) => tool.name).sort(), ['claude_durum', 'claude_incele', 'claude_iptal', 'claude_sonuc']);
    const result = await client.callTool({
      name: 'claude_sonuc',
      arguments: { session_id: 'not-a-real-session', task_id: '00000000-0000-4000-8000-000000000000', job_id: '00000000-0000-4000-8000-000000000001', wait_seconds: 0 },
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /etkin değil/);
  } finally { await client.close(); }
});

test('a user can skip review for the current prompt without reusing the previous task', async (t) => {
  const f = await fixture(t);
  const event = {
    hook_event_name: 'UserPromptSubmit',
    session_id: f.input.session_id,
    turn_id: 'skip-turn',
    prompt: '[inceleme-yok] Sentetik görev.',
  };
  const context = await handleHook(event, { store: f.store });
  assert.match(context.hookSpecificOutput.additionalContext, /incelemesini kapattı/);
  const current = await f.store.current(event.session_id);
  assert.notEqual(current.task_id, f.input.task_id);
  await assert.rejects(f.reviewer.start({ ...f.input, task_id: current.task_id }), /inceleme kapalı/);
  const stopped = await handleHook({ ...event, hook_event_name: 'Stop' }, { store: f.store });
  assert.deepEqual(stopped, {});
});

test('an expired Claude login returns a manual command without starting a review', async (t) => {
  const f = await fixture(t, {
    check: async () => ({
      available: true,
      signed_in: false,
      auth_status: 'login_required',
      message: 'Terminal’de claude auth login ile giriş yap.',
    }),
    run: async () => assert.fail('Expired login must not invoke a model.'),
  });
  const result = await f.reviewer.start(f.input);
  assert.equal(result.status, 'login_required');
  assert.equal(result.attempts, 0);
  assert.equal(result.recovery.command, 'claude auth login');
});
