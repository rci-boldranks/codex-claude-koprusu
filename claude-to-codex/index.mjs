import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Reviewer } from './reviewer.mjs';

const reviewer = new Reviewer();
var server = new McpServer({ name: "claude-codex-koprusu", version: "1.0.0" }, {
  instructions: "When the user asks for Codex review, prepare a draft and use codex_incele. Poll codex_sonuc with its job_id until completed or failed. If revise, evaluate and apply the review, then send the updated draft with the SAME workflow_id, up to 3 rounds. A ready verdict can end early. Never claim Codex reviewed anything without a completed tool result. Send only relevant user-authorized context; files, attachments and other chat histories are not automatically shared. Codex reviews supplied text and does not inspect the project. On errors or cancelled jobs, report that review is incomplete."
});
var result = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });
var guarded = (fn) => async (args) => {
  try {
    return result(await fn(args));
  } catch (error2) {
    return { ...result({ error: error2.message }), isError: true };
  }
};
server.registerTool("codex_durum", {
  title: "Codex ba\u011Flant\u0131s\u0131n\u0131 kontrol et",
  description: "Check whether the local Codex CLI is installed and signed in. This does not call a model.",
  inputSchema: {},
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
}, guarded(() => reviewer.check()));
server.registerTool("codex_incele", {
  title: "Tasla\u011F\u0131 Codex\u2019e incelet",
  description: "Send the user goal and your draft text to Codex for an independent review via the signed-in local CLI. Uses OpenAI account quota. Returns job_id: call codex_sonuc until complete. For revisions reuse workflow_id. Maximum 3 calls per workflow. No automatic access to attachments, files, or existing chats.",
  inputSchema: {
    goal: z.string().min(1).max(12e3).describe("The user goal and non-negotiable requirements."),
    draft: z.string().min(1).max(12e4).describe("The complete relevant text of the draft; include facts needed for review."),
    criteria: z.string().max(12e3).optional().describe("Review criteria, evidence limits, and relevant previous feedback."),
    workflow_id: z.string().uuid().optional().describe("Omit for a new task; reuse the returned ID for all revisions of that task.")
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
}, guarded((args) => reviewer.start(args)));
server.registerTool("codex_sonuc", {
  title: "Codex inceleme sonucunu al",
  description: "Wait briefly for an existing review. Repeat while running. A running status is not a completed review. No extra model call is made by checking status.",
  inputSchema: {
    job_id: z.string().uuid(),
    wait_seconds: z.number().int().min(0).max(15).default(10)
  },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
}, guarded(({ job_id, wait_seconds }) => reviewer.get(job_id, wait_seconds)));
server.registerTool("codex_iptal", {
  title: "Codex incelemesini iptal et",
  description: "Cancel a running review at the user's request.",
  inputSchema: { job_id: z.string().uuid() },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
}, guarded(({ job_id }) => reviewer.cancel(job_id)));
await server.connect(new StdioServerTransport());
var closing = false;
var close = async () => {
  if (closing) return;
  closing = true;
  await reviewer.close();
  await server.close();
};
process.on("SIGTERM", () => {
  void close();
});
process.on("SIGINT", () => {
  void close();
});
process.stdin.on("end", () => {
  void close();
});
