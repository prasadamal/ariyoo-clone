import assert from 'node:assert/strict';
import test from 'node:test';
import { bodyWithTranscripts, splitTranscripts, transcriptFrom, wordsForLink } from '../transcript';

test('transcript joins finished phrases and the one still being heard', () => {
  assert.equal(transcriptFrom(['Mist everywhere this morning.', ' The manager made us chai '], 'on a wood'), 'Mist everywhere this morning. The manager made us chai on a wood');
  assert.equal(transcriptFrom([], ''), '');
});

test('a moment keeps what you typed, then each voice note on a 🎙 line', () => {
  assert.equal(bodyWithTranscripts('Top Station', ['Mist everywhere', 'Chai on a wood stove']), 'Top Station\n🎙 Mist everywhere\n🎙 Chai on a wood stove');
  assert.equal(bodyWithTranscripts('', ['Chai']), '🎙 Chai');
  assert.equal(bodyWithTranscripts('Just text', [undefined, '  ']), 'Just text');
  assert.equal(bodyWithTranscripts('', []), null, 'nothing: the caller picks a placeholder');
  assert.deepEqual(splitTranscripts('Top Station\n🎙 Mist everywhere\n🎙 Chai'), { typed: 'Top Station', said: ['Mist everywhere', 'Chai'] });
});

test('a journey opened by its link shows no voice note, written out or not, and nothing about money', () => {
  assert.equal(wordsForLink('Rain again\n🎙 what I said out loud', null), 'Rain again');
  assert.equal(wordsForLink('🎙 what I said out loud', null), '');
  for (const body of ['📷', '🎬', '🎙 Voice note', '💰', null]) assert.equal(wordsForLink(body, 'Fort Kochi'), '');
  assert.equal(wordsForLink('📍 Fort Kochi', 'Fort Kochi'), '', 'the place already shows on its own line');
  assert.equal(wordsForLink('📍 Fort Kochi', null), '📍 Fort Kochi');
  assert.equal(wordsForLink('Chai 💰 20', null), 'Chai 💰 20');
});
