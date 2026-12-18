// node --test services/story-preview/worker.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { dateRange, previewTags } from './worker.js';

test('dates read like the app', () => {
  assert.equal(dateRange('2026-12-05', '2026-12-06'), '5–6 Dec 2026');
  assert.equal(dateRange('2026-12-05', null), '5 Dec 2026');
  assert.equal(dateRange('2026-12-28', '2027-01-02'), '28 Dec 2026 – 2 Jan 2027');
  assert.equal(dateRange('2026-11-28', '2026-12-02'), '28 Nov – 2 Dec 2026');
  assert.equal(dateRange(null, null), '');
});

test('a journey with a card shows its card; without one, Wayfare’s picture', () => {
  const meta = { title: 'Canada trip2', destination: 'Canada', starts_on: '2026-12-05', ends_on: '2026-12-06', author: 'Divya', moments: 3, photos: 10, card: '51069644-d171-4e19-939d-e987ca7a84b4.jpg?v=1797580490' };
  const t = previewTags(meta, 'https://ariyoo.app/wayfare/story/?s=x');
  assert.equal(t.title, 'Canada trip2 · Wayfare');
  assert.equal(t.description, 'Divya’s journey · Canada · 5–6 Dec 2026 · 3 moments, 10 photos');
  assert.equal(t.image, 'https://ujtylwimukufmbungnju.supabase.co/storage/v1/object/public/story-cards/51069644-d171-4e19-939d-e987ca7a84b4.jpg?v=1797580490');
  assert.equal(previewTags({ ...meta, card: null }, '').image, 'https://ariyoo.app/assets/og-image.png');
  // Only a card name of the expected shape is used.
  assert.equal(previewTags({ ...meta, card: '../x.jpg' }, '').image, 'https://ariyoo.app/assets/og-image.png');
});
