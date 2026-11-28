import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_VIDEO_SECONDS, videoProblem } from '../videoRules';

test('video clips: up to a minute and a sensible size', () => {
  assert.equal(videoProblem({ durationMs: 30_000, fileSize: 20 * 1024 * 1024 }), null);
  assert.equal(videoProblem({ durationMs: null, fileSize: null }), null);
  assert.match(videoProblem({ durationMs: (MAX_VIDEO_SECONDS + 5) * 1000 }) ?? '', /up to 60 seconds/);
  assert.match(videoProblem({ fileSize: 400 * 1024 * 1024 }) ?? '', /over 150 MB/);
});
