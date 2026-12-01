import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { claudeName, quote, updateDesktop, updateHooks } from '../scripts/config.mjs';

const paths = {
  node: '/a folder/node',
  state: "/a folder/team's state",
  script: "/a folder/team's bridge/hook.mjs",
};
const unrelated = { type: 'command', command: '/other/node /other/hook.mjs' };

test('hooks are added once and removed without disturbing other handlers', () => {
  const original = {
    description: 'personal setup',
    hooks: { Stop: [{ hooks: [unrelated] }], SessionStart: [{ hooks: [unrelated] }] },
  };
  const configured = updateHooks(original, paths, true);
  assert.deepEqual(updateHooks(configured, paths, true), configured);
  assert.equal(configured.hooks.Stop.length, 2);
  assert.equal(configured.hooks.UserPromptSubmit.length, 1);
  assert.deepEqual(updateHooks(configured, paths, false), original);
});

test('hook paths and state are safely passed through a shell', () => {
  const bridgePath = "/a folder/team's bridge/\$(printf injected)";
  const args = ["-c", 'printf "%s" ' + quote(bridgePath)];
  assert.equal(spawnSync('/bin/sh', args, { encoding: 'utf8' }).stdout, bridgePath);
});

test('Desktop config preserves other servers and refuses an unrelated same-name entry', () => {
  const original = { anotherSetting: true, mcpServers: { another: { command: 'foo' } } };
  const configured = updateDesktop(original, paths, true);
  assert.equal(configured.mcpServers[claudeName].args[0], paths.script);
  assert.deepEqual(updateDesktop(configured, paths, false), original);
  assert.throws(() => updateDesktop(configured, { ...paths, script: '/different.mjs' }, true), /başka bir kurulum/);
  assert.throws(() => updateDesktop(configured, { ...paths, script: '/different.mjs' }, false), /başka bir kurulum/);
});
