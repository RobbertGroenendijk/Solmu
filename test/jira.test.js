import test from 'node:test';
import assert from 'node:assert/strict';
import { find } from '../src/lib/graph.js';
import { issueKey, readIssue, siteOf } from '../src/lib/jira.js';
import { graph, levelOf, t } from './helpers.js';

const site = 'https://studio.atlassian.net';

test('reads the ways an issue gets pasted', () => {
  assert.equal(readIssue(` ${site}/browse/GAME-12?focusedId=3 `), `${site}/browse/GAME-12`);
  assert.equal(readIssue(`${site}/jira/software/projects/GAME/boards/1?selectedIssue=GAME-12`), `${site}/browse/GAME-12`);
  assert.equal(readIssue('https://studio.example/jira/browse/GAME-12'), 'https://studio.example/jira/browse/GAME-12');
  assert.equal(readIssue('game-12', site), `${site}/browse/GAME-12`);
  assert.equal(issueKey(`${site}/browse/GAME-12`), 'GAME-12');
});

test('refuses everything else', () => {
  for (const bad of ['', null, 'GAME-12', 'hello', site, 'javascript:alert(1)//browse/GAME-12', `${site}/browse/<b>-1`]) {
    assert.equal(readIssue(bad), null, String(bad));
  }
});

test('links survive saving, and unsafe ones in a file are dropped', () => {
  const link = (jira) => ({ ...t('x'), jira });
  const top = graph([{ ...t('a', [t('deep')]), jira: 'javascript:alert(1)' }, t('b', [link(`${site}/browse/GAME-1`)])]);
  assert.equal(find(top, 'a').jira, null);
  assert.equal(find(top, 'b/x').jira, `${site}/browse/GAME-1`);
  assert.equal(siteOf(top), site);
  assert.equal(siteOf(levelOf(top, 'a/deep')), site); // Known everywhere in the request.
});
