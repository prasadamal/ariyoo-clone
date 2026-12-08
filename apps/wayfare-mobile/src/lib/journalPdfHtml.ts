/**
 * The journey as a printable book: a full-page cover photo with the title, then one page per day
 * ("Day 2 · Sat 15 Aug") with its moments, words, voice notes and photos, then a closing page.
 * Never money: a journal is for memories, and people pass it around. Pure HTML building,
 * unit-tested; tripPdf.ts gathers the journey and prints it.
 */
export type JournalMoment = {
  /** The local day it happened, YYYY-MM-DD. */
  day: string;
  /** "7:12 am" */
  time: string;
  place: string | null;
  /** What was typed. */
  text: string;
  /** Voice notes written out. */
  said: string[];
  /** "😊 Happy", "Sunny" and the like, already worded. */
  meta: string[];
  /** Print-ready image sources (data:image/… or https://). */
  photos: string[];
};

export type JournalDoc = {
  title: string;
  /** "Munnar · 12–15 Aug 2026" */
  subtitle: string;
  /** "4 days", "12 moments", "30 photos", "42 km travelled": never money. */
  stats: string[];
  cover: string | null;
  /** The journey's first day (YYYY-MM-DD), to number the days; null numbers them in order. */
  startsOn: string | null;
  /** Oldest first. */
  moments: JournalMoment[];
};

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Only image data or https addresses go into the page (never anything that could run or read files). */
export const safeSrc = (src: string) => (/^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(src) ? src.replace(/"/g, '%22') : '');

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayMs = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** "Day 3 · Fri 14 Aug", or "Before the journey · Wed 12 Aug" for a day before it started. */
export function dayHeading(day: string, startsOn: string | null, order: number): string {
  const d = new Date(dayMs(day));
  const date = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  if (!startsOn) return `Day ${order} · ${date}`;
  const n = Math.round((dayMs(day) - dayMs(startsOn)) / 86_400_000) + 1;
  return n < 1 ? `Before the journey · ${date}` : `Day ${n} · ${date}`;
}

/** Photos laid out by how many there are: one fills the width, two side by side, three as one large and two small. */
export function photosHtml(photos: string[]) {
  const srcs = photos.map(safeSrc).filter(Boolean);
  if (!srcs.length) return '';
  const imgs = srcs.map(s => `<img src="${s}"/>`).join('');
  const layout = srcs.length === 1 ? 'one' : srcs.length === 2 ? 'two' : srcs.length === 3 ? 'three' : 'grid';
  return `<div class="photos ${layout}">${imgs}</div>`;
}

function momentHtml(m: JournalMoment) {
  const top = [m.time, ...m.meta].filter(Boolean).map(esc).join(' · ');
  return `<section class="moment">
    <div class="top">${top}</div>
    ${m.place ? `<div class="place">${esc(m.place)}</div>` : ''}
    ${m.text ? `<p>${esc(m.text).replace(/\n/g, '<br/>')}</p>` : ''}
    ${m.said.map(s => `<p class="said">“${esc(s)}”</p>`).join('')}
    ${photosHtml(m.photos)}
  </section>`;
}

export function buildJournalHtml(doc: JournalDoc): string {
  const coverSrc = doc.cover ? safeSrc(doc.cover) : '';
  const cover = coverSrc ? `<img class="coverimg" src="${coverSrc}"/>` : '<div class="coverimg plain"></div>';

  // One page per day, in order.
  const days: { day: string; moments: JournalMoment[] }[] = [];
  for (const m of doc.moments) {
    const last = days[days.length - 1];
    if (last && last.day === m.day) last.moments.push(m);
    else days.push({ day: m.day, moments: [m] });
  }
  let order = 0;
  const pages = days
    .map(d => {
      if (!doc.startsOn || d.day >= doc.startsOn) order += 1;
      return `<article class="day"><h2>${esc(dayHeading(d.day, doc.startsOn, order))}</h2>${d.moments.map(momentHtml).join('')}</article>`;
    })
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"/><style>
    @page { size: A4; margin: 18mm 18mm 20mm; @bottom-center { content: counter(page); font-family: system-ui, sans-serif; font-size: 8.5pt; color: #9a8ca6; } }
    @page :first { margin: 0; @bottom-center { content: none; } }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font-family: Georgia, 'Times New Roman', serif; color: #2b2230; font-size: 11.5pt; line-height: 1.6; }
    .cover { position: relative; width: 210mm; height: 296mm; overflow: hidden; page-break-after: always; background: #1b1218; }
    .coverimg { position: absolute; top: 0; left: 0; width: 210mm; height: 296mm; max-width: none; object-fit: cover; display: block; }
    .coverimg.plain { background: linear-gradient(150deg, #7a14b8, #fe9f41); }
    .shade { position: absolute; left: 0; right: 0; bottom: 0; height: 55%; background: linear-gradient(to bottom, rgba(20,10,20,0), rgba(20,10,20,.78)); }
    .covertext { position: absolute; left: 18mm; right: 18mm; bottom: 22mm; color: #fff; }
    .covertext h1 { font-size: 44pt; line-height: 1.05; margin: 0 0 4mm; font-weight: 700; }
    .covertext .sub { font-family: system-ui, sans-serif; font-size: 13pt; margin: 0; opacity: .92; }
    .covertext .stats { font-family: system-ui, sans-serif; font-size: 10pt; margin-top: 5mm; opacity: .85; letter-spacing: .02em; }
    .brand { font-family: system-ui, sans-serif; font-weight: 700; font-size: 8.5pt; letter-spacing: .18em; }
    .covertext .brand { margin-top: 12mm; opacity: .8; }
    .day { page-break-before: always; }
    .day:first-of-type { page-break-before: auto; }
    h2 { font-size: 22pt; font-weight: 700; color: #3f0263; margin: 0 0 7mm; padding-bottom: 3mm; border-bottom: 2px solid #f0e8f5; }
    .moment { margin: 0 0 9mm; }
    .top { font-family: system-ui, sans-serif; font-size: 8.5pt; letter-spacing: .06em; color: #8a7a96; text-transform: uppercase; }
    .place { font-family: system-ui, sans-serif; color: #6a01a3; font-weight: 600; font-size: 10pt; margin-top: 1mm; }
    .moment p { margin: 2.5mm 0 0; }
    .moment p.said { font-style: italic; color: #4b3d57; padding-left: 4mm; border-left: 2px solid #e4d6ee; }
    .photos { margin-top: 4mm; display: grid; gap: 3mm; page-break-inside: avoid; }
    .photos img { display: block; width: 100%; object-fit: cover; border-radius: 3mm; }
    .photos.one img { max-height: 130mm; height: auto; }
    .photos.two { grid-template-columns: 1fr 1fr; }
    .photos.two img { height: 78mm; }
    .photos.three { grid-template-columns: 2fr 1fr; grid-template-rows: 48mm 48mm; }
    .photos.three img { height: 100%; }
    .photos.three img:first-child { grid-row: 1 / 3; }
    .photos.grid { grid-template-columns: 1fr 1fr; }
    .photos.grid img { height: 62mm; }
    .end { page-break-before: always; text-align: center; padding-top: 80mm; }
    .end h2 { border: 0; font-size: 26pt; margin-bottom: 3mm; }
    .end .stats { font-family: system-ui, sans-serif; color: #6b5a78; font-size: 11pt; }
    .end .brand { margin-top: 16mm; color: #6a01a3; }
    .empty { color: #8a7a96; text-align: center; padding-top: 40mm; }
  </style></head><body>
    <section class="cover">${cover}<div class="shade"></div>
      <div class="covertext">
        <h1>${esc(doc.title)}</h1>
        ${doc.subtitle ? `<p class="sub">${esc(doc.subtitle)}</p>` : ''}
        ${doc.stats.length ? `<div class="stats">${doc.stats.map(esc).join('  ·  ')}</div>` : ''}
        <div class="brand">WAYFARE JOURNAL</div>
      </div>
    </section>
    ${pages || '<p class="empty">No moments yet.</p>'}
    <section class="end">
      <h2>${esc(doc.title)}</h2>
      ${doc.stats.length ? `<div class="stats">${doc.stats.map(esc).join('  ·  ')}</div>` : ''}
      <div class="brand">JOURNALED ON WAYFARE</div>
    </section>
  </body></html>`;
}
