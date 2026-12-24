// Trip friends on the shared journey page (wayfare/story). Someone who was on the trip signs in with
// Google, asks the owner once, and once allowed adds their own moments and photos.
//
// Quiet by design: nothing shows unless the owner switched "Trip friends can add" on (the page then
// gets one small line at its end), the visitor is already signed in here, or the owner sent them the
// link with #add. Everyone else sees the page exactly as before.
//
// The database decides everything (story_access, request_trip_edit, row-level security on entries and
// entry_media); this file only shows where the visitor stands. No innerHTML with anyone's words.
(function () {
  'use strict';
  const cfg = window.WAYFARE_CONFIG;
  const el = window.wayfareEl;
  const KEY = 'wayfare_web_session_v1';
  const INTENT = 'wayfare_web_intent_v1';
  const MAX_PHOTOS = 10;
  const MAX_SIDE = 1600;

  // ---------- session (Supabase Auth, Google, implicit flow: the token comes back in the address) ----------
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } },
    set(s) { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch (e) { /* private mode */ } },
  };
  const intent = {
    get() { try { return sessionStorage.getItem(INTENT); } catch (e) { return null; } },
    set(v) { try { v ? sessionStorage.setItem(INTENT, v) : sessionStorage.removeItem(INTENT); } catch (e) { /* ignore */ } },
  };

  /** Reads a sign-in that just came back from Google, and clears it from the address bar. */
  function takeReturnedSession() {
    const h = new URLSearchParams(location.hash.replace(/^#/, ''));
    const q = new URLSearchParams(location.search);
    const err = h.get('error_description') || q.get('error_description');
    if (!h.get('access_token') && !err) return { error: null };
    const clean = new URL(location.href);
    clean.hash = '';
    ['error', 'error_code', 'error_description'].forEach(k => clean.searchParams.delete(k));
    history.replaceState(null, '', clean.pathname + clean.search);
    if (err) return { error: err };
    const s = {
      access_token: h.get('access_token'),
      refresh_token: h.get('refresh_token'),
      expires_at: Date.now() + Number(h.get('expires_in') || 3600) * 1000,
    };
    store.set(s);
    return { error: null, fresh: true };
  }

  async function refreshed() {
    const s = store.get();
    if (!s) return null;
    if (s.expires_at - Date.now() > 60000) return s;
    if (!s.refresh_token) { store.set(null); return null; }
    try {
      const res = await fetch(cfg.supabaseUrl + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey },
        body: JSON.stringify({ refresh_token: s.refresh_token }),
      });
      if (!res.ok) { store.set(null); return null; }
      const j = await res.json();
      const next = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000 };
      store.set(next);
      return next;
    } catch (e) {
      return s; // offline: try with what we have, the call will say so
    }
  }

  async function call(path, opts) {
    const s = await refreshed();
    if (!s) throw Object.assign(new Error('signed out'), { signedOut: true });
    const headers = Object.assign({ apikey: cfg.supabaseAnonKey, Authorization: 'Bearer ' + s.access_token }, opts && opts.headers);
    let res;
    try {
      res = await fetch(cfg.supabaseUrl + path, Object.assign({}, opts, { headers }));
    } catch (e) {
      throw Object.assign(new Error('offline'), { offline: true });
    }
    if (res.status === 401) { store.set(null); throw Object.assign(new Error('signed out'), { signedOut: true }); }
    if (!res.ok) {
      let detail = {};
      try { detail = await res.json(); } catch (e) { /* no body */ }
      throw Object.assign(new Error(detail.message || 'request failed'), { status: res.status, code: detail.code, detail });
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  const rpc = (fn, args) => call('/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const me = () => call('/auth/v1/user', {});

  /** Google refuses sign-in inside the browsers built into chat and social apps. */
  function inAppBrowser() {
    return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Snapchat|Twitter|LinkedInApp|; wv\)/i.test(navigator.userAgent || '');
  }

  function signIn(why) {
    intent.set(why);
    const back = location.origin + location.pathname + location.search;
    location.href = cfg.supabaseUrl + '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(back);
  }
  function signOut() {
    const s = store.get();
    store.set(null);
    intent.set(null);
    if (s) fetch(cfg.supabaseUrl + '/auth/v1/logout', { method: 'POST', headers: { apikey: cfg.supabaseAnonKey, Authorization: 'Bearer ' + s.access_token } }).catch(() => undefined);
    location.reload();
  }

  // ---------- photos: resized in the browser, which also drops the camera's location data ----------
  async function shrink(file) {
    let bmp;
    try {
      bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      bmp = await new Promise((ok, bad) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = () => bad(new Error('not a photo'));
        img.src = URL.createObjectURL(file);
      });
    }
    const w0 = bmp.width, h0 = bmp.height;
    const k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.82));
    if (!blob) throw new Error('not a photo');
    return { blob, width: w, height: h };
  }

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (crypto.getRandomValues(new Uint8Array(1))[0] & 15);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  }));

  // ---------- the page ----------
  const css = `
    .tf-line { text-align: center; font-size: .9rem; color: var(--muted); margin: 1.4rem 0 .2rem; }
    .tf-line button, .tf-link { background: none; border: 0; padding: .2rem .25rem; font: inherit; color: var(--accent); font-weight: 600; text-decoration: underline; cursor: pointer; border-radius: 6px; }
    .tf-line button:focus-visible, .tf-link:focus-visible, .tf-add:focus-visible, .tf-sheet button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
    .tf-small { display: block; font-size: .8rem; margin-top: .35rem; }
    .tf-add { position: fixed; right: max(16px, env(safe-area-inset-right)); bottom: max(18px, env(safe-area-inset-bottom)); z-index: 5;
      display: inline-flex; align-items: center; gap: .35rem; height: 44px; padding: 0 1.1rem; border-radius: 999px;
      background: var(--accent); color: #fff; border: 0; font: 700 .95rem/1 Inter, system-ui, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.18); cursor: pointer; }
    .tf-add span { font-size: 1.25rem; line-height: 1; margin-top: -2px; }
    .tf-by { font-size: .75rem; font-weight: 700; color: var(--accent); background: var(--soft); border-radius: 999px; padding: .05rem .5rem; margin-left: .35rem; }
    .tf-own { display: flex; gap: .2rem; margin-top: -.15rem; }
    .tf-own button { background: none; border: 0; padding: .3rem .4rem; font: 600 .8rem Inter, system-ui, sans-serif; color: var(--accent); cursor: pointer; border-radius: 6px; }
    .tf-wrap { position: fixed; inset: 0; z-index: 20; background: rgba(0,0,0,.4); display: flex; align-items: flex-end; justify-content: center; }
    .tf-wrap[hidden] { display: none; }
    .tf-sheet { width: 100%; max-width: 42rem; background: var(--bg); border-radius: 24px 24px 0 0; padding: 1rem 1rem max(1.2rem, env(safe-area-inset-bottom)); display: grid; gap: .7rem; max-height: 90vh; overflow: auto; }
    .tf-sheet h2 { margin: 0; font-size: 1.15rem; }
    .tf-sheet textarea { width: 100%; min-height: 7rem; font: 16px/1.5 Inter, system-ui, sans-serif; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: .7rem; resize: vertical; }
    .tf-thumbs { display: flex; gap: .4rem; flex-wrap: wrap; }
    .tf-thumbs img { width: 64px; height: 64px; object-fit: cover; border-radius: 10px; }
    .tf-row { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
    .tf-btn { border: 0; border-radius: 999px; padding: .7rem 1.2rem; min-height: 44px; font: 700 .95rem Inter, system-ui, sans-serif; background: var(--accent); color: #fff; cursor: pointer; }
    .tf-btn.alt { background: var(--soft); color: var(--ink); }
    .tf-btn[disabled] { opacity: .5; cursor: default; }
    .tf-err { color: #b91c1c; font-size: .9rem; margin: 0; }
    .tf-photo { font-size: .9rem; color: var(--accent); font-weight: 600; cursor: pointer; }
    .tf-photo input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  `;

  function mount(detail) {
    const { share, data } = detail;
    const owner = (data && data.author) || 'the traveller';
    const main = document.querySelector('main');
    const cta = document.querySelector('.cta');
    if (!main || !cta) return;
    document.head.append(el('style', {}, css));
    const box = el('div', { id: 'trip-friends', 'aria-live': 'polite' });
    main.insertBefore(box, cta);
    const say = (...nodes) => box.replaceChildren(el('p', { class: 'tf-line' }, ...nodes));

    const returned = takeReturnedSession();
    const wantsAdd = location.hash === '#add';
    const signedIn = Boolean(store.get());
    const switchOn = Boolean(data && data.friends_can_ask);

    // Friends' moments say whose they are, on everyone's page.
    document.querySelectorAll('article.moment[data-by]').forEach(a => {
      const t = a.querySelector('time');
      if (t) t.append(el('span', { class: 'tf-by', text: 'by ' + a.dataset.by }));
    });

    if (returned.error) {
      say('Signing in didn’t finish. ', el('button', { type: 'button', text: 'Try again' }), el('span', { class: 'tf-small', text: 'If it keeps failing, open this page in Chrome or Safari.' }));
      box.querySelector('button').addEventListener('click', () => signIn(intent.get() || 'ask'));
      return;
    }
    if (!signedIn) {
      if (!switchOn && !wantsAdd) return; // the page stays as it always was
      quietLine();
      return;
    }
    signedInView().catch(() => quietLine());

    function quietLine() {
      const b = el('button', { type: 'button', text: 'Add your moments' });
      say('Were you on this trip? ', b);
      b.addEventListener('click', () => {
        if (inAppBrowser()) return inAppNotice();
        signIn('ask');
      });
    }

    function inAppNotice() {
      const copy = el('button', { type: 'button', text: 'Copy the link' });
      say('Google doesn’t allow signing in inside this app. Open the link in Chrome or Safari. ', copy);
      copy.addEventListener('click', () => {
        const done = () => { copy.textContent = 'Copied'; };
        if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, () => undefined);
      });
    }

    function who(user) {
      const out = el('button', { type: 'button', class: 'tf-link', text: 'Sign out' });
      out.addEventListener('click', signOut);
      return el('span', { class: 'tf-small' }, 'Signed in as ' + ((user && user.email) || 'you') + ' · ', out);
    }

    async function signedInView() {
      let access, user;
      try {
        [access, user] = await Promise.all([rpc('story_access', { p_share_id: share }), me()]);
      } catch (e) {
        if (e.signedOut) return (switchOn || wantsAdd) ? quietLine() : undefined;
        if (e.offline) return say('You’re offline. Your moments can be added when you’re back online.');
        throw e;
      }
      if (!access) return; // link turned off: the story itself already says so
      const status = access.status;
      const why = intent.get();
      intent.set(null);

      if (status === 'owner') return say('This is your journey. ', el('span', { class: 'tf-small', text: 'Add moments in the Wayfare app.' }), who(user));
      if (status === 'member') return say('You’re in this journey in the Wayfare app.', who(user));
      if (status === 'pending') return say('Asked ' + owner + '. Add shows up here once ' + owner + ' says yes.', who(user));
      if (status === 'declined') return say(who(user));
      if (status === 'allowed') return allowed(access, user);

      // Not asked yet.
      if (!access.can_ask) {
        if (wantsAdd || why) say('Adding is switched off for this journey right now.', who(user));
        return;
      }
      const ask = el('button', { type: 'button', text: 'Ask ' + owner });
      say('Were you on this trip? ', ask, el('span', { class: 'tf-small', text: owner + ' sees your name and @' + (access.username || 'username') + '.' }), who(user));
      ask.addEventListener('click', async () => {
        ask.disabled = true;
        try {
          const r = await rpc('request_trip_edit', { p_share_id: share });
          if (r === 'pending') return say('Asked ' + owner + '. Add shows up here once ' + owner + ' says yes.', who(user));
          if (r === 'allowed') return location.reload();
          if (r === 'full') return say(owner + ' has a lot of requests waiting. Try again later.', who(user));
          if (r === 'declined') return say(who(user));
          return say('Adding is switched off for this journey right now.', who(user));
        } catch (e) {
          ask.disabled = false;
          say(e.offline ? 'You’re offline. Try again when you have signal.' : 'Couldn’t ask just now. Try again.', who(user));
        }
      });
    }

    async function allowed(access, user) {
      const tripId = access.trip_id;
      say(who(user));
      const add = el('button', { type: 'button', class: 'tf-add', 'aria-label': 'Add a moment' }, el('span', { 'aria-hidden': 'true', text: '+' }), 'Add');
      document.body.append(add);
      add.addEventListener('click', () => openSheet(null));

      // Your own moments get Edit and Delete.
      let mine = [];
      try { mine = await call('/rest/v1/entries?select=id,body&trip_id=eq.' + tripId + '&user_id=eq.' + user.id, {}); } catch (e) { mine = []; }
      const byId = new Map(mine.map(m => [m.id, m]));
      document.querySelectorAll('article.moment[data-id]').forEach(a => {
        const m = byId.get(a.dataset.id);
        if (!m) return;
        const edit = el('button', { type: 'button', text: 'Edit' });
        const del = el('button', { type: 'button', text: 'Delete' });
        edit.addEventListener('click', () => openSheet(m));
        del.addEventListener('click', () => remove(m, del));
        a.append(el('div', { class: 'tf-own' }, edit, del));
      });

      const wrap = el('div', { class: 'tf-wrap', hidden: '' });
      document.body.append(wrap);
      wrap.addEventListener('click', e => { if (e.target === wrap && !busy) close(); });
      let busy = false;
      const close = () => { wrap.hidden = true; add.focus(); };

      function openSheet(existing) {
        let files = [];
        // Made once per sheet, so tapping again after a failed save can't add the moment twice.
        const ids = { entry: uuid(), media: Array.from({ length: MAX_PHOTOS }, uuid) };
        const text = el('textarea', { 'aria-label': 'What happened?', placeholder: 'What happened? Sights, people, feelings…', maxlength: '4000' });
        text.value = existing ? existing.body || '' : '';
        const input = el('input', { type: 'file', accept: 'image/*', multiple: '' });
        const thumbs = el('div', { class: 'tf-thumbs' });
        const err = el('p', { class: 'tf-err', role: 'alert' });
        const save = el('button', { type: 'button', class: 'tf-btn', text: existing ? 'Save' : 'Add moment' });
        const cancel = el('button', { type: 'button', class: 'tf-btn alt', text: 'Cancel' });
        input.addEventListener('change', () => {
          files = [...input.files].filter(f => /^image\//.test(f.type)).slice(0, MAX_PHOTOS);
          thumbs.replaceChildren(...files.map(f => el('img', { src: URL.createObjectURL(f), alt: '' })));
          if (input.files.length > MAX_PHOTOS) err.textContent = 'Up to ' + MAX_PHOTOS + ' photos in one moment.';
        });
        cancel.addEventListener('click', close);
        save.addEventListener('click', async () => {
          if (busy) return;
          const body = text.value.trim();
          if (!body && !files.length) { err.textContent = 'Write something or add a photo.'; return; }
          busy = true; save.disabled = true; cancel.disabled = true; err.textContent = '';
          try {
            if (existing) {
              await call('/rest/v1/entries?id=eq.' + existing.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ body }) });
            } else {
              await addMoment(ids, tripId, user.id, body, files, n => { save.textContent = 'Adding photo ' + n + ' of ' + files.length + '…'; });
            }
            location.reload();
          } catch (e) {
            busy = false; save.disabled = false; cancel.disabled = false; save.textContent = existing ? 'Save' : 'Add moment';
            err.textContent = await explain(e);
          }
        });
        const kids = [el('h2', { text: existing ? 'Edit your moment' : 'Add a moment' }), text];
        if (!existing) kids.push(el('label', { class: 'tf-photo' }, input, '+ Add photos'), thumbs);
        kids.push(err, el('div', { class: 'tf-row' }, save, cancel));
        wrap.replaceChildren(el('div', { class: 'tf-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': existing ? 'Edit your moment' : 'Add a moment' }, ...kids));
        wrap.hidden = false;
        text.focus();
      }

      async function remove(m, btn) {
        if (!window.confirm('Delete this moment? Its photos are deleted too.')) return;
        btn.disabled = true;
        try {
          const media = await call('/rest/v1/entry_media?select=storage_path&entry_id=eq.' + m.id, {});
          await call('/rest/v1/entries?id=eq.' + m.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
          const paths = (media || []).map(x => x.storage_path).filter(Boolean);
          if (paths.length) {
            await call('/storage/v1/object/entry-media', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) }).catch(() => undefined);
          }
          location.reload();
        } catch (e) {
          btn.disabled = false;
          window.alert(await explain(e));
        }
      }

      async function explain(e) {
        if (e.offline) return 'Couldn’t save. Check your connection and try again.';
        if (e.signedOut) return 'You were signed out. Sign in again to add.';
        if (e.code === 'P0001' || e.code === '22023') return e.message;
        // Turned away by the database: check whether the owner removed access or turned the link off.
        try {
          const a = await rpc('story_access', { p_share_id: share });
          if (!a) return 'This journey isn’t shared any more.';
          if (a.status !== 'allowed') { add.remove(); return owner + ' no longer lets you add to this journey.'; }
        } catch (x) { /* fall through */ }
        return 'Couldn’t save just now. Try again.';
      }
    }
  }

  /** One moment with its photos. Ids come from the sheet, so a retry finds what was already saved. */
  async function addMoment(ids, tripId, userId, body, files, progress) {
    const id = ids.entry;
    try {
      await call('/rest/v1/entries', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ id, trip_id: tripId, user_id: userId, body: body || null, recorded_at: new Date().toISOString() }) });
    } catch (e) {
      if (e.status !== 409) throw e; // 409: it was already saved by an earlier try
    }
    for (let i = 0; i < files.length; i++) {
      progress(i + 1);
      const { blob, width, height } = await shrink(files[i]);
      const path = userId + '/' + tripId + '/' + id + '-' + i + '.jpg';
      await call('/storage/v1/object/entry-media/' + path, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: blob });
      try {
        await call('/rest/v1/entry_media', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ id: ids.media[i], trip_id: tripId, entry_id: id, user_id: userId, storage_path: path, mime_type: 'image/jpeg', width, height }) });
      } catch (e) {
        if (e.status !== 409) throw e;
      }
    }
  }

  window.addEventListener('wayfare:story', e => mount(e.detail));
  // For tests.
  window.wayfareFriends = { inAppBrowser, takeReturnedSession };
})();
