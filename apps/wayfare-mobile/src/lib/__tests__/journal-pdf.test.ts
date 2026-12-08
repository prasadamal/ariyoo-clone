import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildJournalHtml, dayHeading, photosHtml, type JournalDoc, type JournalMoment } from '../journalPdfHtml';

const img = 'data:image/jpeg;base64,AAAA';
const base: JournalDoc = { title: 'Goa', subtitle: '22–26 Nov', stats: ['5 days', '3 moments'], cover: img, startsOn: '2026-11-22', moments: [] };
const moment = (over: Partial<JournalMoment>): JournalMoment => ({ day: '2026-11-22', time: '7:12 am', place: null, text: '', said: [], meta: [], photos: [], ...over });

test('a full-page cover, then one page per day with its moments, then a closing page', () => {
  const html = buildJournalHtml({
    ...base,
    moments: [
      moment({ place: 'Baga', text: 'Beach day', meta: ['😊 Happy'], photos: [img, img] }),
      moment({ time: '9:00 pm', text: 'Just words' }),
      moment({ day: '2026-11-24', said: ['The waves are loud tonight'], photos: [img] }),
    ],
  });
  assert.match(html, /class="coverimg" src="data:image/);
  assert.equal((html.match(/<article class="day">/g) ?? []).length, 2);
  assert.match(html, /Day 1 · Sun 22 Nov[\s\S]*Beach day[\s\S]*photos two[\s\S]*Just words[\s\S]*Day 3 · Tue 24 Nov[\s\S]*class="said">“The waves are loud tonight”[\s\S]*photos one/);
  assert.match(html, /<section class="end">[\s\S]*JOURNALED ON WAYFARE/);
  assert.match(html, /counter\(page\)/);
});

test('days before the journey started are named so, and without a start date days count in order', () => {
  assert.equal(dayHeading('2026-11-20', '2026-11-22', 0), 'Before the journey · Fri 20 Nov');
  assert.equal(dayHeading('2026-11-22', '2026-11-22', 1), 'Day 1 · Sun 22 Nov');
  assert.equal(dayHeading('2026-12-03', null, 4), 'Day 4 · Thu 3 Dec');
});

test('photos are laid out by how many there are', () => {
  assert.match(photosHtml([img]), /photos one/);
  assert.match(photosHtml([img, img]), /photos two/);
  assert.match(photosHtml([img, img, img]), /photos three/);
  assert.match(photosHtml([img, img, img, img, img]), /photos grid/);
  assert.equal(photosHtml([]), '');
});

test('text is escaped and only image data or https photos are used', () => {
  const html = buildJournalHtml({
    ...base,
    title: 'Goa <script>',
    cover: 'javascript:alert(1)',
    moments: [moment({ text: 'Fish & chips "here"', photos: [img, 'file:///secret.jpg'] })],
  });
  assert.match(html, /Goa &lt;script&gt;/);
  assert.match(html, /Fish &amp; chips &quot;here&quot;/);
  assert.doesNotMatch(html, /javascript:|file:\/\//);
  assert.match(html, /coverimg plain/);
  assert.equal((html.match(/<img src=/g) ?? []).length, 1);
});

test('an empty journey still makes a tidy PDF', () => {
  const html = buildJournalHtml({ ...base, cover: null, stats: [] });
  assert.match(html, /No moments yet/);
});

test('the journal never carries money', () => {
  const html = buildJournalHtml({ ...base, moments: [moment({ text: 'Lunch' })] });
  assert.doesNotMatch(html, /Money|Settle up|spent|₹/);
  const src = fs.readFileSync(path.join(__dirname, '../tripPdf.ts'), 'utf8');
  assert.doesNotMatch(src, /listExpenses|formatMoney|formatSpend|settleUp/);
});
