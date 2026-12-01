import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Reviewer } from './reviewer.mjs';
import { checkClaude } from './claude.mjs';

const reviewer = new Reviewer();
const server = new McpServer({ name: 'codex-claude-koprusu', version: '1.0.0' }, {
  instructions: [
    'Review only CURRENT user work, never historical tasks.',
    'Use task_id and session_id from the UserPromptSubmit hook context.',
    'Call claude_incele with the user goal, relevant draft/diff/evidence, and the exact planned final message as delivery.',
    'Files listed in artifact_paths are hashed locally only; include their relevant contents or diff in draft.',
    'Poll claude_sonuc with the same job_id until completed or failed. Do not start duplicate jobs.',
    'Apply justified revisions yourself and re-review with the SAME task_id, at most three model calls. Report completed_rounds separately from attempts.',
    'A completed ready verdict covers only the exact supplied delivery and file snapshot.',
    'Disclose review failures or unresolved issues. Never count running or failed jobs as completed review.',
    'Send only necessary user-authorized material. No credentials, unnecessary personal data, past transcripts, or automatic project scans.',
  ].join(' '),
});
const identity = {
  session_id: z.string().min(1).max(240).describe('Current Codex session_id from hook context.'),
  task_id: z.string().uuid().describe('Current task_id from hook context. Reuse for all revision rounds.'),
};
const response = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
const guarded = (fn) => async (args) => {
  try { return response(await fn(args)); }
  catch (error) { return { ...response({ error: error.message }), isError: true }; }
};
server.registerTool('claude_durum', {
  title: 'Claude bağlantısını kontrol et',
  description: 'Check the installed Claude CLI and subscription login, without calling a model. Optionally read the current task status.',
  inputSchema: { session_id: identity.session_id.optional() },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
}, guarded(async ({ session_id }) => {
  const result = await checkClaude();
  if (session_id) {
    const task = await reviewer.store.current(session_id);
    result.task = task ? reviewer.snapshot(task) : null;
  }
  return result;
}));
server.registerTool('claude_incele', {
  title: 'Güncel çalışmayı Claude’a incelet',
  description: 'Send the current goal, relevant draft and exact planned final delivery to Claude for independent review. Uses the signed-in Claude subscription. Returns job_id; poll claude_sonuc. Maximum three model calls per current user task; failed attempts are separate from completed rounds. No tools, project access, other agents, past chats, or persistent Claude session.',
  inputSchema: {
    ...identity,
    goal: z.string().min(1).max(12000),
    draft: z.string().min(1).max(120000).describe('Relevant complete content, code/diff, sources and actual test evidence. Paths alone are not content.'),
    delivery: z.string().min(1).max(24000).describe('Exact planned final user-facing message, including proposed review status and round count.'),
    criteria: z.string().max(12000).optional(),
    artifact_paths: z.array(z.string().min(1).max(2048)).max(80).optional().describe('Absolute paths of current-task artifacts. Hashed locally to invalidate review if files change; not read by Claude.'),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
}, guarded((args) => reviewer.start(args)));
server.registerTool('claude_sonuc', {
  title: 'Claude inceleme sonucunu al',
  description: 'Wait up to 15 seconds for the existing job. Repeat while running. Polling makes no extra model call.',
  inputSchema: { ...identity, job_id: z.string().uuid(), wait_seconds: z.number().int().min(0).max(15).default(10) },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
}, guarded((args) => reviewer.get(args)));
server.registerTool('claude_iptal', {
  title: 'Claude incelemesini iptal et',
  description: 'Cancel an existing review only when the user requests cancellation.',
  inputSchema: { ...identity, job_id: z.string().uuid() },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}, guarded((args) => reviewer.cancel(args)));
await server.connect(new StdioServerTransport());
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await reviewer.close();
  await server.close();
}
process.on('SIGTERM', () => { void close(); });
process.on('SIGINT', () => { void close(); });
process.stdin.on('end', () => { void close(); });
