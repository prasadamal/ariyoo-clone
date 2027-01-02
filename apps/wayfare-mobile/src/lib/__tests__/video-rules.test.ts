import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_VIDEO_MB_SHRUNK, MAX_VIDEO_SECONDS, sameClip, shrinkPlan, videoProblem, worthKeeping } from '../videoRules';

test('video clips: up to a minute and a sensible size', () => {
  assert.equal(videoProblem({ durationMs: 30_000, fileSize: 20 * 1024 * 1024 }), null);
  assert.equal(videoProblem({ durationMs: null, fileSize: null }), null);
  assert.match(videoProblem({ durationMs: (MAX_VIDEO_SECONDS + 5) * 1000 }) ?? '', /up to 60 seconds/);
  assert.match(videoProblem({ fileSize: 400 * 1024 * 1024 }) ?? '', /over 150 MB/);
});

test('where the phone makes clips smaller, a minute in 4K is welcome, and more is not', () => {
  assert.equal(videoProblem({ durationMs: 60_000, fileSize: 400 * 1024 * 1024 }, MAX_VIDEO_MB_SHRUNK), null);
  assert.match(videoProblem({ fileSize: 600 * 1024 * 1024 }, MAX_VIDEO_MB_SHRUNK) ?? '', /over 500 MB/);
});

test('what is made smaller, and how', () => {
  const clip = { width: 1080, height: 1920, durationMs: 10_000, bitrate: 17_000_000 };
  const MB = 1024 * 1024;
  assert.deepEqual(shrinkPlan(clip, 21 * MB), { shortSide: 0, bitrate: 6_000_000 });
  assert.deepEqual(shrinkPlan({ ...clip, width: 3840, height: 2160 }, 60 * MB), { shortSide: 1080, bitrate: 6_000_000 });
  assert.deepEqual(shrinkPlan({ ...clip, width: 1280, height: 720 }, 20 * MB), { shortSide: 0, bitrate: 3_500_000 });
  assert.equal(shrinkPlan({ ...clip, bitrate: 7_000_000 }, 9 * MB), null, 'small enough');
  assert.deepEqual(shrinkPlan({ ...clip, bitrate: 0 }, 21 * MB), { shortSide: 0, bitrate: 6_000_000 }, 'the phone doesn’t say: worked out from the file');
  assert.equal(shrinkPlan({ ...clip, width: 0 }, 21 * MB), null);
  assert.equal(shrinkPlan({ ...clip, durationMs: 0 }, 21 * MB), null);
  assert.deepEqual([worthKeeping(100, 79), worthKeeping(100, 80), worthKeeping(100, 0)], [true, false, false]);
  assert.deepEqual([sameClip(clip, { ...clip, durationMs: 10_400 }), sameClip(clip, { ...clip, durationMs: 8_000 }), sameClip(clip, { ...clip, width: 0 })], [true, false, false]);
});
