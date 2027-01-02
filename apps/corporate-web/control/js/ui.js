// The small pieces every screen is made of. Whatever people wrote goes in as text, never as HTML.

/** An element. Nothing, false and 0 among the children are left out. Attributes by name; `class`, `text`, `on` ({ click: … }) and `css` (one style each) are special. */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'text') node.textContent = value;
    else if (key === 'on') for (const [event, run] of Object.entries(value)) node.addEventListener(event, run);
    else if (key === 'css') for (const [name, one] of Object.entries(value)) node.style.setProperty(name, one);
    else if (key === 'value') node.value = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(3).filter(child => child !== null && child !== undefined && child !== false && child !== '' && child !== 0));
  return node;
}

const ICONS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6.5 9c.4-3.6 3-5.5 6.5-5.5s6.1 1.9 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.9c2 .8 3.2 2.5 3.5 5.1',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.7h4M4 14.3h4M16 9.7h4M16 14.3h4', flag: 'M5 21V4h12l-2 4 2 4H5', more: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.8-1.7L20 20', plus: 'M12 5v14M5 12h14', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6 6 18',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4', chat: 'M4 5h16v11H9l-5 4z', chart: 'M4 20h16M7 16v-5M12 16V6M17 16v-8', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3.5 2', day: 'M4 6h16v14H4zM4 10.5h16M8 3.5V7M16 3.5V7', pencil: 'M5 19l1-4L16.5 4.5l3 3L9 18zM14.5 6.5l3 3', picture: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9h.01',
  out: 'M14 4h5v16h-5M4 12h10M10 8l4 4-4 4', check: 'M5 12.5 10 17 19 7', bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', stop: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM5.8 5.8l12.4 12.4', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  swap: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4', star: 'M12 4l2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z', join: 'M6 4v5c0 3 6 3 6 7v4M18 4v5c0 3-6 3-6 7', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17', key: 'M8 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm4-4h9M17.5 11v3.5M21 11v2.5', again: 'M19 12a7 7 0 1 1-2-4.9L19 9M19 4v5h-5',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', name === 'more' ? 'icon three' : 'icon');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICONS[name] || '');
  svg.append(path);
  return svg;
}

/** Runs `work` once at a time: a second tap in the same moment does nothing. What goes wrong is told. */
async function once(button, work) {
  if (button.dataset.busy) return;
  button.dataset.busy = '1'; button.setAttribute('aria-busy', 'true'); button.disabled = true;
  try { await work(); }
  catch (problem) { toast(problem.message, { bad: true }); }
  finally { delete button.dataset.busy; button.removeAttribute('aria-busy'); button.disabled = false; }
}
/** A button. `kind`: primary, danger, quiet, or nothing. */
export function button(label, work, { kind = '', glyph, title, small, ...attrs } = {}) {
  const node = el('button', { type: 'button', class: ['btn', kind, small && 'small', glyph && !label && 'only'].filter(Boolean).join(' '), 'aria-label': title, title, ...attrs }, glyph && icon(glyph), label && el('span', { text: label }));
  node.addEventListener('click', () => once(node, work));
  return node;
}

const toasts = () => document.getElementById('toasts');
export function toast(text, { bad = false } = {}) {
  const node = el('div', { class: bad ? 'toast bad' : 'toast' }, el('span', { text }), el('button', { type: 'button', 'aria-label': 'Close', on: { click: () => node.remove() } }, icon('close')));
  // An open sheet covers the page, and its toasts.
  const open = [...document.querySelectorAll('dialog[open]')].pop();
  (open ? open.querySelector('.toasts-in') : toasts()).replaceChildren(node);
  setTimeout(() => node.remove(), bad ? 12000 : 5000);
}

/**
 * A sheet from the bottom of a phone, a window in the middle of a computer. `fill(body, sheet)` puts things into it.
 * `dirty`: says whether something typed would be lost. Returns { close, node }; resolves `closed` when it is gone.
 */
export function sheet(title, fill, { dirty = () => false, wide = false } = {}) {
  const before = document.activeElement;
  const body = el('div', { class: 'sheet-body' });
  let done;
  const closed = new Promise(resolve => { done = resolve; });
  const close = result => { if (!node.isConnected) return; node.close(); node.remove(); if (before?.isConnected) before.focus({ preventScroll: true }); done(result); };
  const leave = async () => { if (!dirty() || await ask('Leave without saving?', 'What you typed here is lost.', { yes: 'Leave', no: 'Keep writing', danger: true })) close(); };
  const node = el('dialog', { class: wide ? 'sheet wide' : 'sheet', 'aria-label': title },
    el('header', {}, el('h2', { text: title, tabindex: '-1' }), el('button', { type: 'button', class: 'btn only quiet', 'aria-label': 'Close', on: { click: leave } }, icon('close'))), body, el('div', { class: 'toasts-in', role: 'status' }));
  node.addEventListener('cancel', event => { event.preventDefault(); leave(); });
  node.addEventListener('click', event => { if (event.target === node) leave(); });
  document.body.append(node);
  const me = { node, body, close, closed };
  fill(body, me);
  node.showModal();
  return me;
}

/** A question before something that matters. Resolves to true, or (with `field`) to what was typed; false when they think better of it, and `noMeans` when they press the other button. */
export function ask(title, text, { yes = 'Yes', no = 'Cancel', noMeans = false, danger = false, field = null, must = null } = {}) {
  let answer = false;
  const input = field && el('input', { type: 'text', 'aria-label': field, placeholder: field, autocomplete: 'off', autocapitalize: 'none', maxlength: '300' });
  const me = sheet(title, (body, own) => {
    const go = el('button', { type: 'submit', class: danger ? 'btn danger full' : 'btn primary full', text: yes });
    const check = () => { go.disabled = Boolean(must) && !must(input.value); };
    if (input) input.addEventListener('input', check);
    check();
    body.append(el('form', { class: 'stack', on: { submit: event => { event.preventDefault(); if (go.disabled) return; answer = input ? input.value.trim() : true; own.close(); } } },
      ...(Array.isArray(text) ? text : [text]).filter(Boolean).map(one => el('p', { text: one })), input, el('div', { class: 'two' }, el('button', { type: 'button', class: 'btn full', text: no, on: { click: () => { answer = noMeans; own.close(); } } }), go)));
  });
  (input || me.node.querySelector('.two .btn')).focus();
  return me.closed.then(() => answer);
}

// ---- Words ---------------------------------------------------------------------------------------------------------------
export const num = n => Number(n || 0).toLocaleString('en-IN');
export const many = (n, one, more = `${one}s`) => `${num(n)} ${Number(n) === 1 ? one : more}`;
const dated = (iso, how) => (iso ? new Date(iso).toLocaleString('en-IN', how) : '');
export const day = iso => dated(iso, { day: 'numeric', month: 'short', year: 'numeric' });
export const moment = iso => dated(iso, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** A date without a time of day, as it is written ("2027-04-14", "2027-04", "2027"). */
export const plainDate = text => (/^\d{4}-\d\d-\d\d$/.test(text) ? new Date(`${text}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : /^\d{4}-\d\d$/.test(text) ? new Date(`${text}-15T12:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : text || '');
export function ago(iso) {
  if (!iso) return 'never';
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (minutes < 2) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 36 * 60) return `${Math.round(minutes / 60)} h ago`;
  return minutes < 45 * 1440 ? `${Math.round(minutes / 1440)} days ago` : day(iso);
}

// ---- Pieces --------------------------------------------------------------------------------------------------------------
export const APPS = { tt: 'TwoTickets', wf: 'Wayfare' };
/** Which app something is from: a dot in its colour and the name beside it. */
export const appTag = app => el('span', { class: `app ${app}` }, APPS[app]);
export const chip = (text, kind = '') => el('span', { class: `chip ${kind}`, text });
export const card = (...children) => el('section', { class: 'card' }, ...children);
export const section = (title, ...children) => el('section', { class: 'card' }, title && el('h2', { text: title }), ...children);
export const note = text => el('p', { class: 'muted', text });
export const facts = rows => el('dl', { class: 'facts' }, rows.filter(([, value]) => value !== null && value !== undefined && value !== '').map(([name, value]) => [el('dt', { text: name }), el('dd', {}, value)]));
// "1 journey", not "1 journeys".
const SINGLE = { people: 'person', journeys: 'journey', moments: 'moment', photos: 'photo', notes: 'note', links: 'link', places: 'place', phones: 'phone', films: 'film', friends: 'friend', matches: 'match', challenges: 'challenge', days: 'day', errors: 'error' };
export const tiles = rows => el('div', { class: 'tiles' }, rows.map(([value, label]) => el('div', { class: 'tile' }, el('b', { text: typeof value === 'number' ? num(value) : value }), el('span', { text: value === 1 ? label.replace(/^(film |shared |voice )?(\w+)/, (all, kind = '', word) => kind + (Object.hasOwn(SINGLE, word) ? SINGLE[word] : word)) : label }))));
export const field = (label, control, hint) => el('label', { class: 'field' }, el('span', { text: label }), control, hint && el('small', { text: hint }));
export const pair = (...children) => el('div', { class: 'row' }, ...children);

/** One of a few. `options`: [[value, label]]. */
export function choose(options, now, pick, label) {
  const group = el('div', { class: 'segments', role: 'radiogroup', 'aria-label': label });
  const buttons = options.map(([value, text]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(value === now), tabindex: value === now ? '0' : '-1', 'data-value': value, text }));
  const set = (button, tell) => {
    for (const one of buttons) { one.setAttribute('aria-checked', String(one === button)); one.tabIndex = one === button ? 0 : -1; }
    if (tell) pick(button.dataset.value);
  };
  buttons.forEach((button, i) => {
    button.addEventListener('click', () => { if (button.getAttribute('aria-checked') !== 'true') set(button, true); });
    button.addEventListener('keydown', event => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = buttons[(i + step + buttons.length) % buttons.length];
      next.focus(); set(next, true);
    });
  });
  group.append(...buttons);
  return group;
}

/** A search box that asks a moment after the last letter, and right away on Enter; not any more once its page has been left. */
export function searchBox(label, run, { value = '', wait = 350 } = {}) {
  const input = el('input', { type: 'search', placeholder: label, 'aria-label': label, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'search', value });
  const pageNow = () => location.hash.split('?')[0], page = pageNow() || '#/home';
  let timer, last = value.trim();
  const go = () => { clearTimeout(timer); if ((pageNow() || '#/home') !== page) return; const now = input.value.trim(); if (now !== last) { last = now; run(now); } };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(go, wait); });
  return Object.assign(el('form', { class: 'search', role: 'search', on: { submit: event => { event.preventDefault(); go(); input.blur(); } } }, icon('search'), input), { input });
}

/** A picture that turns into `instead` when it can't be loaded. */
export function picture(src, instead, attrs = {}) {
  if (!src) return instead;
  const img = el('img', { src, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', ...attrs });
  img.addEventListener('error', () => img.replaceWith(instead), { once: true });
  return img;
}
export const face = (src, name, size = '') => el('span', { class: `face ${size}` }, picture(src, el('span', { class: 'letter', 'aria-hidden': 'true', text: (name || '?').trim().slice(0, 1).toUpperCase() || '?' })));
export const poster = (film, size = '') => el('span', { class: `poster ${size}` }, picture(film.poster, el('span', { class: 'noposter', text: film.title || '' })));

/** A list that grows with "Show more". `load(page)` → { items, more }; `draw(item)` → node. */
export function growing(load, draw, { empty = 'Nothing here.', kind = 'list' } = {}) {
  const list = el('div', { class: kind }), foot = el('div', { class: 'foot' });
  let page = 0, turn = 0;
  async function next(mine) {
    foot.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
    try {
      const { items, more, total } = await load(page);
      if (mine !== turn) return;
      if (!page) list.replaceChildren();
      list.append(...items.map(draw));
      page += 1;
      foot.replaceChildren(!list.children.length ? el('p', { class: 'muted', text: empty }) : more ? button('Show more', () => next(mine), { kind: 'full' }) : total > 8 ? el('p', { class: 'muted', text: `${num(total)} in all` }) : '');
    } catch (problem) {
      if (mine === turn) foot.replaceChildren(wrong(problem, () => next(mine)));
    } finally { if (mine === turn) list.classList.remove('stale'); }
  }
  const again = () => { page = 0; list.classList.add('stale'); return next(++turn); };
  return { node: el('div', {}, list, foot), again };
}

/** What went wrong, and a way to try again. */
export const wrong = (problem, again) => el('div', { class: 'wrong', role: 'alert' }, el('p', { text: problem.message || String(problem) }), again && button('Try again', again, { glyph: 'again' }));

/** Fills `box` with what `load` brings; the place stays as it is until then. */
export async function into(box, load, draw) {
  try { const got = await load(); box.replaceChildren(...[draw(got)].flat()); }
  catch (problem) { box.replaceChildren(wrong(problem, () => into(box, load, draw))); }
  return box;
}

export function table(columns, rows, empty = 'Nothing yet.') {
  if (!rows.length) return note(empty);
  return el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, columns.map(([label, , number]) => el('th', { class: number ? 'n' : '', scope: 'col', text: label })))),
    el('tbody', {}, rows.map(row => el('tr', {}, columns.map(([, value, number]) => { const v = value(row); return el('td', { class: number ? 'n' : '' }, v instanceof Node ? v : String(v ?? '–')); }))))));
}

/** The top of the scale: 1, 2, 5, 10, 20, 50 … so that its half is a whole number from 2 up. */
export function roundTop(max) {
  if (max <= 2) return 2;
  const ten = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map(step => step * ten).find(top => top >= max && top % 2 === 0);
}

/** Days as bars, in the app's colour. The line above says the day under the finger, and everything is in the table below. */
export function dayChart(title, app, rows) {
  const top = roundTop(Math.max(...rows.map(row => row.count), 0));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const name = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const rest = `${num(total)} in ${rows.length} days`;
  const says = el('span', { class: 'says', text: rest });
  const bars = rows.map(row => el('i', { class: 'bar', css: { '--h': String(row.count / top) } }));
  const plot = el('div', { class: `plot ${app}`, tabindex: '0', role: 'img', 'aria-label': `${title}: ${rest}. The table below has every day.` }, el('span', { class: 'tick top', text: num(top) }), el('span', { class: 'tick half', text: num(top / 2) }), el('div', { class: 'bars' }, bars));
  let at = -1;
  const show = i => {
    at = i;
    bars.forEach((bar, one) => bar.classList.toggle('on', one === i));
    says.textContent = i < 0 ? rest : `${name(rows[i].day)}: ${num(rows[i].count)}`;
  };
  const under = event => { const box = plot.querySelector('.bars').getBoundingClientRect(); show(Math.max(0, Math.min(rows.length - 1, Math.floor((event.clientX - box.left) / box.width * rows.length)))); };
  plot.addEventListener('pointermove', under); plot.addEventListener('pointerdown', under);
  plot.addEventListener('pointerleave', () => show(-1)); plot.addEventListener('blur', () => show(-1));
  plot.addEventListener('keydown', event => { const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]; if (step) { event.preventDefault(); show(Math.max(0, Math.min(rows.length - 1, (at < 0 ? rows.length : at) + step))); } });
  if (!rows.length) return el('div', { class: 'chart' }, el('h3', { text: title }), note('No numbers yet.'));
  return el('div', { class: 'chart' }, el('div', { class: 'chart-head' }, el('h3', { text: title }), says), plot,
    el('div', { class: 'ends' }, el('span', { text: name(rows[0].day) }), el('span', { text: name(rows[rows.length - 1].day) })),
    el('details', {}, el('summary', { text: 'As a table' }), table([['Day', row => name(row.day)], ['Number', row => num(row.count), true]], [...rows].reverse())));
}
