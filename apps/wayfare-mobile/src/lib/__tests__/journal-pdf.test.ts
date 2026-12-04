import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildJournalHtml, type JournalDoc } from '../journalPdfHtml';

const img = 'data:image/jpeg;base64,AAAA';
const base: JournalDoc = { title: 'Goa', subtitle: '22–26 Nov', stats: ['3 moments'], cover: img, moments: [], plan: [], expenses: [], settle: [] };

test('one PDF holds the cover, every moment with its words and photos, the plan and the money', () => {
  const html = buildJournalHtml({
    ...base,
    moments: [
      { when: 'Sat 22 Nov', place: 'Baga', text: 'Beach day', meta: ['😊'], photos: [img, img] },
      { when: 'Sun 23 Nov', place: null, text: 'Just words', meta: [], photos: [] },
      { when: 'Mon 24 Nov', place: null, text: '', meta: [], photos: [img] },
    ],
    plan: ['Day 1 — Fort walk ✓'],
    expenses: ['Food: ₹450'],
  });
  assert.match(html, /class="coverimg" src="data:image/);
  assert.match(html, /Beach day[\s\S]*photos many[\s\S]*Just words[\s\S]*photos one/);
  assert.equal((html.match(/<img src=/g) ?? []).length, 3);
  assert.match(html, /Plan[\s\S]*Fort walk[\s\S]*Money[\s\S]*Food: ₹450/);
});

test('text is escaped and only image data or https photos are used', () => {
  const html = buildJournalHtml({
    ...base,
    title: 'Goa <script>',
    cover: 'javascript:alert(1)',
    moments: [{ when: 'x', place: null, text: 'Fish & chips "here"', meta: [], photos: [img, 'file:///secret.jpg'] }],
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
  assert.match(html, /No expenses logged/);
  assert.doesNotMatch(html, /<h2 class="later">Plan/);
});
