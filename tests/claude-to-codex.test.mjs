import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Reviewer } from '../claude-to-codex/reviewer.mjs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'claude-codex-test-'));
  const binary = join(dir, 'codex');
  await writeFile(binary, `#!${process.execPath}
const fs = require('node:fs');
if (process.argv[2] === 'login') {
  console.log('Logged in using ChatGPT');
} else {
  const required = ['--ignore-user-config', '--ignore-rules', '--ephemeral', 'read-only', 'shell_tool', 'hooks', 'apps', 'multi_agent', 'project_doc_max_bytes=0'];
  if (required.some((option) => !process.argv.includes(option))) process.exit(5);
  const input = fs.readFileSync(0, 'utf8');
  if (input.includes('wait for cancellation')) setTimeout(() => {}, 15000);
  else {
    const file = process.argv[process.argv.indexOf('--output-last-message') + 1];
    const answer = { verdict: 'ready', summary: 'Sentetik çıktı.', issues: [], revision_prompt: '' };
    fs.writeFileSync(file, input.includes('invalid response') ? 'invalid response' : JSON.stringify(answer));
  }
}
`, { mode: 0o700 });
  const reviewer = new Reviewer({ binary });
  t.after(async () => {
    await reviewer.close();
    await rm(dir, { recursive: true, force: true });
  });
  return reviewer;
}

const goal = 'Test the review.';

test('reverse reviewer tracks completed rounds, failed attempts and the shared workflow cap', async (t) => {
  const reviewer = await fixture(t);
  const failed = await reviewer.start({ goal, draft: 'invalid response' });
  assert.equal(failed.status, 'running');
  const first = await reviewer.get(failed.job_id, 3);
  assert.equal(first.status, 'failed');
  assert.equal(first.completed_rounds, 0);
  const next = { goal, draft: 'synthetic sample', workflow_id: first.workflow_id };
  for (const completed of [1, 2]) {
    const job = await reviewer.start(next);
    const result = await reviewer.get(job.job_id, 3);
    assert.equal(result.status, 'completed');
    assert.equal(result.completed_rounds, completed);
    assert.equal(result.attempts, completed + 1);
  }
  await assert.rejects(reviewer.start(next), /üç inceleme denemesi/);
});

test('reverse reviewer cancels a running job and rejects parallel jobs and a probable secret', async (t) => {
  const reviewer = await fixture(t);
  const draft = 'sk-ant-' + 'A'.repeat(50);
  await assert.rejects(reviewer.start({ goal, draft }), /olası bir sır/);
  const pending = reviewer.start({ goal, draft: 'wait for cancellation' });
  await assert.rejects(reviewer.start({ goal, draft: 'another job' }), /inceleme devam ediyor/);
  const job = await pending;
  const cancelled = reviewer.cancel(job.job_id);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.completed_rounds, 0);
});

test('reverse MCP publishes the four review tools over stdio', async (t) => {
  const client = new Client({ name: 'bridge-test', version: '1.0.0' });
  const entry = fileURLToPath(new URL('../claude-to-codex/index.mjs', import.meta.url));
  const transport = new StdioClientTransport({ command: process.execPath, args: [entry] });
  t.after(() => client.close());
  await client.connect(transport);
  const response = await client.listTools();
  assert.deepEqual(response.tools.map((tool) => tool.name).sort(), [
    'codex_durum', 'codex_incele', 'codex_iptal', 'codex_sonuc',
  ]);
});
