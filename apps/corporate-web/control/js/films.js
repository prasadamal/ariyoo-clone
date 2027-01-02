// TwoTickets' films: find, add, correct, choose the poster, hide, merge; and the day's ten.
import { ago, ask, button, card, chip, choose, day, el, facts, field, growing, icon, into, many, note, num, plainDate, picture, poster, searchBox, section, sheet, table, tiles, toast } from './ui.js';
import { tt } from './cloud.js';
import { form, list } from './words.js';

const GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Fantasy', 'Horror', 'Musical', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'War', 'Western'];
const LANGUAGES = ['Malayalam', 'Tamil', 'Telugu', 'Hindi', 'Kannada', 'Bengali', 'Marathi', 'Punjabi', 'Gujarati', 'English', 'Japanese', 'French', 'German', 'Spanish', 'Korean', 'Italian', 'Mandarin', 'Cantonese', 'Arabic', 'Portuguese', 'Swedish', 'Dutch', 'Indonesian', 'Czech', 'Danish', 'Russian', 'Turkish', 'Ukrainian', 'Persian', 'Norwegian', 'Thai', 'Malay', 'Vietnamese', 'Polish', 'Finnish', 'Silent'];
const FILTERS = [['all', 'All films'], ['added', 'Added later'], ['new', 'New here'], ['upcoming', 'Not out yet'], ['daily', 'In the daily ten'], ['edited', 'Changed by you'], ['hidden', 'Hidden']];

const findFilms = async (q, filter, page) => { const { films, total, more } = await tt(`/films?${new URLSearchParams({ q, filter, page })}`); return { items: films, total, more }; };
const named = film => `${film.title}${film.year ? ` (${film.year})` : ''}`;
const filmLine = film => [poster(film), el('span', { class: 'grow' }, el('b', { text: film.title }), el('small', { text: [film.year, film.language, film.genres?.slice(0, 2).join(', ')].filter(Boolean).join(' · ') }), film.outOn && film.outOn > new Date().toISOString().slice(0, 10) && el('small', { text: `Out ${plainDate(film.outOn)}` })),
  el('span', { class: 'end' }, film.hidden && chip('Hidden', 'bad'), film.edited && chip('Yours'))];
export const filmRow = film => el('a', { class: 'line', href: `#/film/${film.id}` }, filmLine(film), icon('next'));

export function filmsScreen(box, { query }) {
  let q = query.get('q') || '', filter = query.get('filter') || 'all';
  const shown = growing(page => findFilms(q, filter, page), filmRow, { empty: 'No film fits.' });
  const draw = () => { history.replaceState(null, '', `#/films?${new URLSearchParams({ ...(q && { q }), ...(filter !== 'all' && { filter }) })}`); return shown.again(); };
  box.append(el('div', { class: 'title' }, el('h1', { text: 'Films' }), button('Add a film', () => { location.hash = `#/films/add${q ? `?q=${encodeURIComponent(q)}` : ''}`; }, { glyph: 'plus', kind: 'primary' })),
    el('a', { class: 'line card', href: '#/day' }, icon('day'), el('span', { class: 'grow' }, el('b', { text: 'The day’s ten' }), el('small', { text: 'See and change the ten films of today and the next six days' })), icon('next')),
    searchBox('Title', now => { q = now; draw(); }, { value: q }),
    el('div', { class: 'scroller' }, choose(FILTERS, filter, now => { filter = now; draw(); }, 'Which films')), el('section', { class: 'card list-card' }, shown.node));
  draw();
}

// ---- One film --------------------------------------------------------------------------------------------------------------
const FIELDS = { title: 'Title', year: 'Year', language: 'Language', genres: 'Genres', directors: 'Director', actors: 'Actors', music: 'Music', names: 'Other names', out_on: 'Release date', daily: 'The daily ten' };
/** One film, large: its poster with a way to change it, its facts, and what people did with it. */
export function filmScreen(box, { parts: [id] }) {
  const place = el('div', { class: 'stack' }, note('Loading…'));
  box.append(el('a', { class: 'back', href: '#/films', on: { click: event => { if (history.state?.in) { event.preventDefault(); history.back(); } } } }, icon('back'), 'Films'), place);
  const draw = film => {
    const show = (now, said) => { place.replaceChildren(...draw(now)); if (said) toast(said); };
    const save = async (changes, said) => show((await tt(`/films/${film.id}`, { method: 'PATCH', body: changes })).film, said);
    const hide = async () => {
      if (!film.hidden && !await ask(`Hide ${named(film)}?`, 'Nobody finds it or gets it any more. What people did with it stays, and you can show it again.', { yes: 'Hide it', danger: true })) return;
      await save({ hidden: !film.hidden }, film.hidden ? 'The film is back.' : 'The film is hidden.');
    };
    const n = film.numbers || {}, answers = (n.liked || 0) + (n.disliked || 0) + (n.so_so || 0);
    return [
      el('header', { class: 'film' }, el('button', { type: 'button', class: 'plainbtn posterbtn', 'aria-label': 'Change the poster', on: { click: () => posterSheet(film, show) } }, poster(film, 'big'), el('span', { class: 'over' }, icon('picture'), 'Change')),
        el('div', { class: 'grow' }, el('h1', { text: film.title }), el('p', { class: 'muted', text: [film.year, film.language].filter(Boolean).join(' · ') }), el('div', { class: 'chips' }, film.genres.map(one => chip(one)), film.hidden && chip('Hidden', 'bad'), film.daily && chip('In the daily ten', 'good')),
          film.directors.length ? el('p', { text: `By ${film.directors.join(', ')}` }) : '')),
      el('div', { class: 'actions' }, button('Change details', () => editFilm(film, show), { glyph: 'pencil' }), button('Poster', () => posterSheet(film, show), { glyph: 'picture' }),
        button('In a day’s ten', () => intoDay(film), { glyph: 'day' }), film.canMerge && button('It’s here twice', () => mergeSheet(film), { glyph: 'join' }), button(film.hidden ? 'Show it again' : 'Hide it', hide, { glyph: film.hidden ? 'eye' : 'stop', kind: film.hidden ? '' : 'danger' })),
      film.edited.length ? section('Set by you', note('These stay as you set them, whatever the automatic updates find.'), el('div', { class: 'chips' }, film.edited.map(key => button(`${FIELDS[key] || key}: back to automatic`, () => save({ [key === 'out_on' ? 'outOn' : key]: null }, 'Back to automatic.'), { small: true, glyph: 'again' })))) : '',
      section('Details', facts([['Actors', film.actors.join(', ')], ['Music', film.music.join(', ')], ['Release', film.outOn && plainDate(film.outOn)], ['Other names', film.names.join(', ')], ['Poster', { automatic: film.poster ? 'Chosen automatically' : 'None found', chosen: 'Chosen by you', none: 'Drawn by the app, as you chose' }[film.posterKind]],
        ['Came from', { imdb: 'IMDb', wikidata: 'Wikidata', manual: 'Added by hand', tmdb: 'TMDB', catalog: 'The app’s own list' }[film.source] || film.source], ['IMDb', film.imdbId && el('a', { href: `https://www.imdb.com/title/${film.imdbId}/`, target: '_blank', rel: 'noopener noreferrer', text: film.imdbId })], ['Film number', String(film.id)]])),
      section('What people did with it', tiles([[answers, 'answered'], [n.liked || 0, 'loved it'], [n.so_so || 0, 'so-so'], [n.disliked || 0, 'not for them'], [n.not_seen || 0, 'not seen'], [n.diary || 0, 'in a diary'], [n.watchlist || 0, 'on a watchlist'], [n.favourite || 0, 'a favourite'], [n.added || 0, 'added it to a Top 10']])),
      film.yearLists.length ? section('In the Top 10 lists', note('A film somebody added is offered to others under its year. Take it out here if it doesn’t belong.'), el('ul', { class: 'plain' }, film.yearLists.map(one => el('li', { class: 'split' }, el('span', { text: `Top 10 of ${one.year}${one.hidden ? ' · taken out' : ` · chosen by ${many(one.times, 'person', 'people')}`}` }),
        button(one.hidden ? 'Put it back' : 'Take it out', async () => show((await tt(`/films/${film.id}/year-list`, { method: 'PATCH', body: { year: one.year, hidden: !one.hidden } })).film, one.hidden ? 'It is offered again.' : 'It isn’t offered any more.'), { small: true }))))) : ''
    ].filter(Boolean);
  };
  return into(place, () => tt(`/films/${id}`), ({ film }) => draw(film));
}

const inputs = (film = {}) => {
  const text = (value, attrs = {}) => el('input', { type: 'text', autocomplete: 'off', value: value || '', ...attrs });
  const daily = el('input', { type: 'checkbox', checked: Boolean(film.daily) });
  daily.checked = Boolean(film.daily);
  const picked = new Set(film.genres || []);
  const genres = el('div', { class: 'chips pick' }, [...new Set([...GENRES, ...picked])].map(one => { const box = el('input', { type: 'checkbox', value: one }); box.checked = picked.has(one); box.addEventListener('change', () => (box.checked ? picked.add(one) : picked.delete(one))); return el('label', { class: 'chip' }, box, one); }));
  return {
    title: text(film.title, { maxlength: '200' }), year: el('input', { type: 'number', inputmode: 'numeric', min: '1880', max: '2100', value: film.year ?? '' }), language: text(film.language, { list: 'languages', maxlength: '40' }), picked, genres, daily,
    directors: text(film.directors?.join(', ')), actors: text(film.actors?.join(', ')), music: text(film.music?.join(', ')), names: text(film.names?.join(', ')), outOn: text(film.outOn, { placeholder: '2027-04-14, 2027-04 or 2027', inputmode: 'numeric' })
  };
};
const languages = () => el('datalist', { id: 'languages' }, LANGUAGES.map(value => el('option', { value })));
const yearIn = input => { const year = Number(input.value); if (!Number.isInteger(year) || year < 1880 || year > 2100) throw new Error('The year has four numbers, like 2026.'); return year; };
const genresIn = at => { if (at.picked.size > 5) throw new Error('Up to five genres.'); return [...at.picked]; };
const dateIn = at => { const text = at.outOn.value.trim(); if (text && !/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.test(text)) throw new Error('Write the date as 2027-04-14, 2027-04 or 2027.'); return text; };
const commas = 'With commas between';

function editFilm(film, show) {
  const at = inputs(film);
  const read = () => {
    const out = {};
    if (!at.title.value.trim()) throw new Error('A title is needed.');
    if (at.title.value.trim() !== film.title) out.title = at.title.value.trim();
    if (at.year.value !== String(film.year ?? '')) out.year = yearIn(at.year);
    if (at.language.value.trim() !== film.language) out.language = at.language.value.trim();
    const genres = genresIn(at);
    if ([...genres].sort().join() !== [...film.genres].sort().join()) out.genres = genres;
    for (const key of ['directors', 'actors', 'music', 'names']) if (list(at[key].value).join() !== film[key].join()) out[key] = list(at[key].value);
    const date = dateIn(at);
    if (date !== (film.outOn || '')) out.outOn = date || null;
    if (at.daily.checked !== film.daily) out.daily = at.daily.checked;
    return out;
  };
  form(`Change ${film.title}`, [field('Title', at.title), el('div', { class: 'two' }, field('Year', at.year), field('Language', at.language)), languages(), el('fieldset', {}, el('legend', { text: 'Genres (up to five)' }), at.genres), field('Director', at.directors, commas), field('Actors', at.actors, commas), field('Music', at.music, commas),
    field('Release date', at.outOn, 'The day, or only the month or the year'), field('Other names', at.names, `So that people find it under these too. ${commas}`), el('label', { class: 'tick' }, at.daily, el('span', {}, el('b', { text: 'May come in the daily ten' }), el('small', { text: 'The app picks from these films every day.' })))], read,
  async changes => show((await tt(`/films/${film.id}`, { method: 'PATCH', body: changes })).film, 'Saved. Everybody sees it within five minutes.'));
}

// ---- The poster ------------------------------------------------------------------------------------------------------------
function posterSheet(film, show) {
  sheet('Choose the poster', (body, own) => {
    let from = 'all', got = null;
    const grid = el('div', { class: 'posters' }), top = el('div', { class: 'stack' }), number = el('input', { type: 'text', 'aria-label': 'TMDB number', placeholder: 'TMDB number or link', autocomplete: 'off', autocapitalize: 'none' });
    const set = async (link, said) => { const { film: now } = await tt(`/films/${film.id}/poster`, { method: 'PUT', body: { poster: link } }); own.close(); show(now, said); };
    const draw = () => {
      const all = got.choices.filter(one => from === 'all' || one.from === from);
      grid.replaceChildren(...(all.length ? all.map(one => {
        const now = got.chosen === one.link;
        return el('div', { class: now ? 'choice now' : 'choice' }, button('', () => set(one.link, 'This is the poster now.'), { title: `${one.from}${one.language ? `, ${one.language}` : ''}${now ? ', shown now' : ''}`, 'data-link': one.link }), el('span', { class: 'from', text: [one.from, one.language, one.width && `${one.width}×${one.height}`].filter(Boolean).join(' · ') }));
      }) : [note('No picture there.')]));
      [...grid.querySelectorAll('.choice .btn')].forEach((one, i) => one.replaceChildren(picture(all[i].preview, el('span', { class: 'noposter', text: 'The picture couldn’t be loaded' }), { width: '150', height: '225' })));
    };
    const load = tmdb => into(grid, () => tt(`/films/${film.id}/posters${tmdb ? `?tmdb=${tmdb}` : ''}`), answer => {
      got = answer;
      const kinds = [...new Set(got.choices.map(one => one.from))];
      top.replaceChildren(...[el('div', { class: 'actions' }, button('Automatic', () => set(null, 'The app chooses the poster again.'), { glyph: got.chosen ? 'again' : 'check', small: true }), button('No picture', () => set('none', 'The app draws a card with the title.'), { small: true })),
        got.failed.length && note(`${got.failed.join(' and ')} didn’t answer. Close this and try again in a minute.`), kinds.length > 1 && choose([['all', 'All'], ...kinds.map(one => [one, one])], from = 'all', now => { from = now; draw(); }, 'From where')].filter(Boolean));
      queueMicrotask(draw);
      return [];
    });
    const other = async () => { const id = /(\d{1,9})/.exec(number.value.replace(/^.*\/movie\//, ''))?.[1]; if (!id) throw new Error('Paste the film’s TMDB link or its number.'); await load(id); };
    body.append(el('div', { class: 'stack' }, top, grid, el('details', {}, el('summary', { text: 'Pictures of another film on TMDB' }), note('If the wrong film was found: open the right one on TMDB and paste its link here.'), el('div', { class: 'joined' }, number, button('Show', other))),
      el('p', { class: 'small muted', text: 'This product uses the TMDB API but is not endorsed or certified by TMDB.' })));
    load();
  }, { wide: true });
}

// ---- Adding ----------------------------------------------------------------------------------------------------------------
export function addFilmScreen(box, { query }) {
  const shown = el('div', {}), hand = el('div', {});
  const add = body => async () => {
    const { film, added } = await tt('/films', { method: 'POST', body, wait: 60000 });
    toast(added ? `${film.title} is added. People can find it within five minutes.` : 'We had it already. Here it is.');
    location.hash = `#/film/${film.id}`;
  };
  let asked = 0;
  const look = async q => {
    const mine = ++asked;
    if (!q) return shown.replaceChildren();
    shown.replaceChildren(note('Looking on TMDB…'));
    const year = /\b((?:18|19|20)\d\d)$/.exec(q)?.[1], title = year && q !== year ? q.slice(0, -4).trim() : q;
    try {
      const { films, ready } = await tt(`/films/lookup?${new URLSearchParams({ q: title, ...(year && q !== year && { year }) })}`);
      if (mine !== asked) return;
      shown.replaceChildren(!ready ? note('TMDB isn’t set up on the server. Add the film by hand below.') : films.length ? el('section', { class: 'card list-card' }, films.map(film => el('div', { class: 'line' }, poster({ title: film.title, poster: film.preview }), el('span', { class: 'grow' }, el('b', { text: film.title }), film.original && el('small', { text: film.original }), el('small', { text: [film.date ? plainDate(film.date) : 'No date yet', film.language].filter(Boolean).join(' · ') })),
        film.ours ? el('a', { class: 'btn small', href: `#/film/${film.ours.id}`, text: 'We have it' }) : button('Add', add({ tmdbId: film.tmdbId }), { kind: 'primary', small: true })))) : note('TMDB knows no film of that name. Add it by hand below.'));
    } catch (problem) { if (mine === asked) shown.replaceChildren(el('div', { class: 'wrong', role: 'alert' }, el('p', { text: problem.message }))); }
  };
  const byHand = () => {
    const at = inputs({ title: query.get('q') || '' });
    const read = () => {
      const title = at.title.value.trim();
      if (!title) throw new Error('A title is needed.');
      const date = dateIn(at);
      return { title, year: yearIn(at.year), language: at.language.value.trim(), genres: genresIn(at), directors: list(at.directors.value), actors: list(at.actors.value), music: list(at.music.value), ...(date && { outOn: date }) };
    };
    const send = async () => {
      const film = read();
      try { await add(film)(); }
      catch (problem) {
        if (problem.code !== 'FILM_EXISTS') throw problem;
        const ours = problem.details?.film;
        const then = await ask('It is there already', `We have ${ours ? named(ours) : 'a film like this'}. Is yours another one?`, { yes: 'Yes, add it', no: ours ? 'Show me ours' : 'Cancel', noMeans: ours ? 'ours' : false });
        if (then === true) await add({ ...film, anyway: true })();
        else if (then === 'ours') location.hash = `#/film/${ours.id}`;
      }
    };
    hand.replaceChildren(section('By hand', el('div', { class: 'stack' }, field('Title', at.title), el('div', { class: 'two' }, field('Year', at.year), field('Language', at.language)), languages(), el('fieldset', {}, el('legend', { text: 'Genres (up to five)' }), at.genres), field('Director', at.directors, commas), field('Actors', at.actors, commas), field('Music', at.music, commas), field('Release date', at.outOn, 'If you know it'), button('Add the film', send, { kind: 'primary full' }), note('You can choose the poster afterwards.'))));
    at.title.focus();
  };
  const q = query.get('q') || '';
  box.append(el('a', { class: 'back', href: '#/films' }, icon('back'), 'Films'), el('h1', { text: 'Add a film' }), note('Look for it on TMDB first: title, date, cast, crew and poster come with it.'), searchBox('Title, and the year if you like', look, { value: '', wait: 600 }), shown, hand);
  hand.append(button('It isn’t there? Add it by hand', byHand));
  const input = box.querySelector('.search input');
  if (q) { input.value = q; look(q); } else input.focus();
}

// ---- Choosing one film for something -----------------------------------------------------------------------------------------
/** A sheet with a search; resolves to the film that was tapped, or nothing. */
function pickFilm(title, { without = [], hint } = {}) {
  let picked = null;
  const me = sheet(title, (body, own) => {
    let q = '';
    const shown = growing(page => findFilms(q, 'all', page), film => { const off = without.includes(film.id) || film.hidden; const row = el('button', { type: 'button', class: 'line', disabled: off }, filmLine(film)); row.addEventListener('click', () => { picked = film; own.close(); }); return row; }, { empty: 'No film fits.' });
    body.append(el('div', { class: 'stack' }, hint && note(hint), searchBox('Title', now => { q = now; shown.again(); }), shown.node));
    shown.again();
  });
  return me.closed.then(() => picked);
}

async function mergeSheet(film) {
  const other = await pickFilm('Which one is the right one?', { without: [film.id], hint: `${named(film)} is taken out, and what people did with it goes to the film you tap.` });
  if (!other) return;
  if (!await ask('Make them one?', [`${named(film)} (number ${film.id}) goes into ${named(other)} (number ${other.id}).`, 'This can’t be undone. Ratings, diaries, watchlists and Top 10s move over.'], { yes: 'Make them one', danger: true })) return;
  const { moved } = await tt(`/films/${film.id}/merge`, { method: 'POST', body: { into: other.id }, wait: 90000 });
  toast(`Done. ${many((moved.ratings || 0) + (moved.diary || 0) + (moved.saved || 0), 'entry', 'entries')} moved over.`);
  location.hash = `#/film/${other.id}`;
}

// ---- The day's ten ---------------------------------------------------------------------------------------------------------
const dayName = one => (one.today ? 'Today' : new Date(`${one.day}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }));
async function swap(one, out, film, done) {
  const label = await ask(`${film.title} instead of ${out.title}?`, [one.today ? 'For today. Whoever opened today’s ten and hasn’t answered this film gets the new one.' : `For ${dayName(one)}. The day then stays as you made it.`, 'The line above the film is written by the app. Write your own if you like:'], { yes: 'Change it', field: 'Your own line (up to 40 letters)', must: text => text.trim().length <= 40 });
  if (label === false) return;
  const { days, people } = await tt(`/days/${one.day}/swap`, { method: 'POST', body: { out: out.id, in: film.id, ...(label && { label }) } });
  toast(one.today ? `Changed. ${people ? `${many(people, 'person', 'people')} who had opened it ${people === 1 ? 'gets' : 'get'} it too.` : 'Nobody had opened it yet.'}` : 'Changed.');
  done(days);
}
async function intoDay(film) {
  const { days } = await tt('/days');
  sheet(`${film.title}: which day?`, (body, own) => {
    const shown = el('div', { class: 'stack' });
    const draw = value => {
      const one = days.find(each => each.day === value);
      shown.replaceChildren(one.films.some(each => each.id === film.id) ? note('It is one of that day’s ten already.') : el('div', { class: 'stack' }, note('Tap the film it takes the place of.'), one.films.map(out => { const row = el('button', { type: 'button', class: 'line' }, poster(out), el('span', { class: 'grow' }, el('b', { text: named(out) }), el('small', { text: out.label }))); row.addEventListener('click', () => swap(one, out, film, () => own.close()).catch(problem => toast(problem.message, { bad: true }))); return row; })));
    };
    body.append(el('div', { class: 'stack' }, el('div', { class: 'scroller' }, choose(days.map(one => [one.day, dayName(one)]), days[0].day, draw, 'Day')), shown));
    draw(days[0].day);
  });
}

export function dayScreen(box) {
  let at = null;
  const place = el('div', { class: 'stack' }, note('Loading…'));
  box.append(el('a', { class: 'back', href: '#/films' }, icon('back'), 'Films'), el('h1', { text: 'The day’s ten' }), note('Everybody gets the same ten. Tap a film to put another in its place. A new day begins at half past five in the morning in India.'), place);
  const draw = days => {
    const one = days.find(each => each.day === at) || days[0];
    at = one.day;
    const again = now => place.replaceChildren(...draw(now));
    const reset = async () => { if (await ask(`Let the app choose ${dayName(one)}?`, 'Your changes for that day are gone.', { yes: 'Let the app choose' })) { again((await tt(`/days/${one.day}`, { method: 'DELETE' })).days); toast('The app chooses that day again.'); } };
    const change = out => async () => { const film = await pickFilm(`Instead of ${out.title}`, { without: one.films.map(each => each.id) }); if (film) await swap(one, out, film, again); };
    return [el('div', { class: 'scroller' }, choose(days.map(each => [each.day, dayName(each)]), at, value => { at = value; again(days); }, 'Day')),
      el('div', { class: 'split' }, el('p', { class: 'muted', text: `Day ${num(one.number)}${one.changed ? ' · changed by you' : one.today ? '' : ' · as the app would choose it now'}` }), one.changed && !one.today && button('Let the app choose', reset, { small: true })),
      el('ol', { class: 'card list-card ten' }, one.films.map((film, i) => el('li', { class: 'line' }, el('span', { class: 'place', text: String(i + 1) }), el('a', { href: `#/film/${film.id}`, 'aria-label': `Open ${film.title}` }, poster(film)), el('span', { class: 'grow' }, el('b', { text: named(film) }), el('small', { text: [film.label, film.language].filter(Boolean).join(' · ') }), film.byHand && chip('Yours')), button('Change', change(film), { small: true, glyph: 'swap', title: `Change ${film.title}` }))))];
  };
  return into(place, () => tt('/days'), ({ days }) => draw(days));
}
