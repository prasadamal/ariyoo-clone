/**
 * The journey as one PDF: a cover (photo, title, dates, a line of numbers), then every moment in
 * order with its words and its photos, then the plan and the money. Pure HTML building, unit-tested;
 * tripPdf.ts gathers the journey and prints it.
 */
export type JournalMoment = {
  /** "Fri 14 Aug 2026, 7:12 am" */
  when: string;
  place: string | null;
  text: string;
  /** "😊 Happy · Sunny" and the like, already worded. */
  meta: string[];
  /** Print-ready image sources (data:image/… or https://). */
  photos: string[];
};

export type JournalDoc = {
  title: string;
  subtitle: string;
  stats: string[];
  cover: string | null;
  moments: JournalMoment[];
  /** "Day 2 · 09:00 — Fort walk ✓" */
  plan: string[];
  /** "Transport (Taxi to the fort): ₹450" */
  expenses: string[];
  /** "Asha → Ravi: ₹300" */
  settle: string[];
};

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Only image data or https addresses go into the page (never anything that could run or read files). */
export const safeSrc = (src: string) => (/^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(src) ? src.replace(/"/g, '%22') : '');

function photosHtml(photos: string[]) {
  const srcs = photos.map(safeSrc).filter(Boolean);
  if (!srcs.length) return '';
  // One photo fills the width; more sit two to a row so prints stay large.
  return `<div class="photos ${srcs.length === 1 ? 'one' : 'many'}">${srcs.map(s => `<img src="${s}"/>`).join('')}</div>`;
}

export function buildJournalHtml(doc: JournalDoc): string {
  const cover = doc.cover && safeSrc(doc.cover) ? `<img class="coverimg" src="${safeSrc(doc.cover)}"/>` : '<div class="coverimg plain"></div>';
  const moments = doc.moments
    .map(
      m => `<section class="moment">
        <time>${esc(m.when)}</time>
        ${m.place ? `<div class="place">${esc(m.place)}</div>` : ''}
        ${m.text ? `<p>${esc(m.text).replace(/\n/g, '<br/>')}</p>` : ''}
        ${photosHtml(m.photos)}
        ${m.meta.length ? `<div class="meta">${m.meta.map(esc).join(' · ')}</div>` : ''}
      </section>`
    )
    .join('');
  const list = (items: string[]) => `<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
    @page { size: A4; margin: 16mm 16mm 18mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Georgia, 'Times New Roman', serif; color: #2b2230; font-size: 11.5pt; line-height: 1.55; }
    .cover { height: 263mm; page-break-after: always; display: flex; flex-direction: column; }
    .coverimg { width: 100%; height: 165mm; object-fit: cover; border-radius: 4mm; display: block; }
    .coverimg.plain { background: linear-gradient(135deg, #7a14b8, #fe9f41); }
    .cover h1 { font-size: 32pt; line-height: 1.1; margin: 10mm 0 3mm; }
    .cover .sub { font-size: 13pt; color: #6b5a78; margin: 0; }
    .cover .stats { margin-top: 6mm; font-family: system-ui, sans-serif; font-size: 10pt; color: #4b3d57; }
    .brand { margin-top: auto; font-family: system-ui, sans-serif; color: #6a01a3; font-weight: 700; font-size: 9pt; letter-spacing: .1em; }
    h2 { font-family: system-ui, sans-serif; font-size: 13pt; color: #6a01a3; letter-spacing: .04em; margin: 0 0 5mm; }
    h2.later { margin-top: 10mm; }
    .moment { margin: 0 0 8mm; padding-bottom: 6mm; border-bottom: 1px solid #ece6f0; }
    .moment time { font-family: system-ui, sans-serif; font-size: 8.5pt; letter-spacing: .06em; color: #8a7a96; text-transform: uppercase; }
    .place { font-family: system-ui, sans-serif; color: #6a01a3; font-weight: 600; font-size: 10pt; margin-top: 1mm; }
    .moment p { margin: 2mm 0 0; }
    .photos { margin-top: 3mm; display: flex; flex-wrap: wrap; gap: 3mm; }
    .photos img { display: block; object-fit: cover; border-radius: 2.5mm; page-break-inside: avoid; }
    .photos.one img { width: 100%; max-height: 150mm; }
    .photos.many img { width: calc(50% - 1.5mm); height: 70mm; }
    .meta { font-family: system-ui, sans-serif; font-size: 9pt; color: #6b5a78; margin-top: 2mm; }
    ul { margin: 0; padding-left: 5mm; }
    li { margin-bottom: 1.5mm; }
  </style></head><body>
    <section class="cover">${cover}
      <h1>${esc(doc.title)}</h1>
      ${doc.subtitle ? `<p class="sub">${esc(doc.subtitle)}</p>` : ''}
      ${doc.stats.length ? `<div class="stats">${doc.stats.map(esc).join(' · ')}</div>` : ''}
      <div class="brand">WAYFARE JOURNAL</div>
    </section>
    <h2>Journal</h2>
    ${moments || '<p>No moments yet.</p>'}
    ${doc.plan.length ? `<h2 class="later">Plan</h2>${list(doc.plan)}` : ''}
    <h2 class="later">Money</h2>
    ${doc.expenses.length ? list(doc.expenses) : '<p>No expenses logged.</p>'}
    ${doc.settle.length ? `<h2 class="later">Settle up</h2>${list(doc.settle)}` : ''}
  </body></html>`;
}
