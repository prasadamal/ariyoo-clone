// The owner's own notification to everyone with "News from Wayfare" on (Supabase Edge Function, Deno).
//
// Called by the admin console (apps/corporate-web/wayfare/admin) with the admin's own sign-in. Every rule is in the
// database (20261231150000_push_announcements.sql): admin_push_note runs as the caller and refuses anyone who isn't an
// admin, words that weren't tried on the admin's own phone, a changed number of people, and the same words twice. This
// function only sends what was noted there, and notes what became of it.
//
//   { action: 'test', title, body }              → the caller's own devices
//   { action: 'everyone', title, body, people }  → everyone; `people` is the number that was confirmed
//   { action: 'check', id }                      → asks Expo whether Google and Apple took it
//   { action: 'key' }                            → the public key a browser signs up with (public by design)
//
// Deploy: supabase functions deploy announce --no-verify-jwt   (it checks the caller itself; browsers ask without a sign-in)
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { isWebPush, sendWebPush, signingKeys } from './webPush.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const EXPO = 'https://exp.host/--/api/v2/push';
const TIMEOUT_MS = 10_000;
/** Expo's most in one request. */
const BATCH = 100;
const AT_ONCE = 3;

const admin = createClient(URL_, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

type Outcome = { accepted: number; refused: number; errors: Record<string, number>; tickets: string[]; dead: string[] };
type Ticket = { status?: string; id?: string; details?: { error?: string } };

const chunks = <T>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

async function expo(path: 'send' | 'getReceipts', body: unknown) {
  const res = await fetch(`${EXPO}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Http${res.status}`);
  return await res.json();
}

/** To phones, through Expo. One failed batch doesn't stop the rest. */
async function toPhones(tokens: string[], title: string, body: string): Promise<Outcome> {
  const out: Outcome = { accepted: 0, refused: 0, errors: {}, tickets: [], dead: [] };
  const refuse = (code: string, n = 1) => {
    out.refused += n;
    out.errors[code] = (out.errors[code] ?? 0) + n;
  };
  const batches = chunks(tokens, BATCH);
  const worker = async () => {
    for (let batch = batches.shift(); batch; batch = batches.shift()) {
      try {
        const answer = await expo('send', batch.map(to => ({ to, title, body, sound: 'default', channelId: 'news', data: { kind: 'news' } })));
        if (Array.isArray(answer?.errors) && answer.errors.length) {
          refuse(String(answer.errors[0]?.code ?? 'RequestError'), batch.length);
          continue;
        }
        batch.forEach((token, i) => {
          const ticket: Ticket | undefined = answer?.data?.[i];
          if (ticket?.status === 'ok') {
            out.accepted += 1;
            if (ticket.id) out.tickets.push(ticket.id);
            return;
          }
          const code = ticket?.details?.error ?? (ticket ? 'Error' : 'NoTicket');
          refuse(code);
          if (code === 'DeviceNotRegistered') out.dead.push(token);
        });
      } catch (error) {
        const said = error instanceof Error ? error.message : '';
        refuse(/^Http\d+$/.test(said) ? said : 'RequestFailed', batch.length);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, batches.length) }, worker));
  return out;
}

// It may have arrived although no answer came back. Such a send is never repeated.
const UNSURE = /^(RequestFailed|WebPushRequestFailed|NoTicket|Http5|WebPush5)/;

async function send(id: number) {
  const { data: noted, error } = await admin.rpc('_push_start', { p_id: id });
  if (error) throw new Error(error.message);
  const { title, body, tokens } = noted as { title: string; body: string; tokens: string[] };
  const [phones, browsers] = await Promise.all([
    toPhones(tokens.filter(t => !isWebPush(t)), title, body),
    sendWebPush(tokens.filter(isWebPush), { title, body }, SERVICE_KEY),
  ]);
  const errors = { ...phones.errors, ...browsers.errors };
  const accepted = phones.accepted + browsers.accepted;
  const done = {
    status: accepted === 0 && !Object.keys(errors).some(code => UNSURE.test(code)) ? 'failed' : 'sent',
    accepted,
    refused: phones.refused + browsers.refused,
    errors,
    tickets: phones.tickets,
    finished_at: new Date().toISOString(),
  };
  const { error: closing } = await admin.from('push_announcements').update(done).eq('id', id);
  // It has gone out: the row stays "sending", which nothing sends again.
  if (closing) console.warn('result not noted', id, closing.message);
  // A few at a time: they go in the address of the request, and a browser's is long.
  for (const some of chunks([...phones.dead, ...browsers.dead], 5)) await admin.from('push_tokens').delete().in('token', some);
  return { id, status: done.status, accepted, refused: done.refused, errors, tickets: phones.tickets.length, receipts: null };
}

async function check(id: number) {
  const { data: row, error } = await admin.from('push_announcements').select('id, status, accepted, refused, errors, tickets, receipts').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return null;
  const tickets = row.tickets as string[];
  const receipts = { ok: 0, refused: 0, waiting: 0, errors: {} as Record<string, number> };
  for (const ids of chunks(tickets, 1000)) {
    const answers = ((await expo('getReceipts', { ids }))?.data ?? {}) as Record<string, Ticket>;
    for (const ticket of ids) {
      const answer = answers[ticket];
      if (!answer) receipts.waiting += 1;
      else if (answer.status === 'ok') receipts.ok += 1;
      else {
        const code = answer.details?.error ?? 'Error';
        receipts.refused += 1;
        receipts.errors[code] = (receipts.errors[code] ?? 0) + 1;
      }
    }
  }
  // Expo forgets its receipts after a day: an answer it gave before stays.
  const before = row.receipts as typeof receipts | null;
  const kept = before && before.waiting < receipts.waiting ? before : receipts;
  if (kept === receipts) await admin.from('push_announcements').update({ receipts }).eq('id', id);
  return { ...row, tickets: tickets.length, receipts: kept };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  let ask: Record<string, unknown>;
  try {
    ask = (await req.json()) ?? {};
  } catch {
    return json(400, { error: 'Send JSON' });
  }
  if (ask.action === 'key') return json(200, { key: signingKeys(SERVICE_KEY).publicKey.toString('base64url') });

  // From here on as the person who is signed in: the database decides whether they are an admin.
  const authorization = req.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(authorization)) return json(401, { error: 'Sign in first' });
  const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  try {
    if (ask.action === 'test' || ask.action === 'everyone') {
      const { data: id, error, status } = await caller.rpc('admin_push_note', {
        p_audience: ask.action,
        p_title: String(ask.title ?? ''),
        p_body: String(ask.body ?? ''),
        p_people: Number.isInteger(ask.people) ? ask.people : null,
      });
      if (error) return json(status === 401 || error.code === '42501' ? (status === 401 ? 401 : 403) : 400, { error: error.message });
      return json(200, { sent: await send(id as number) });
    }
    if (ask.action === 'check') {
      const { data: ok, error, status } = await caller.rpc('is_admin');
      if (error) return json(status === 401 ? 401 : 403, { error: error.message });
      if (!ok) return json(403, { error: 'Admins only' });
      if (!Number.isInteger(ask.id)) return json(400, { error: 'Which one?' });
      const sent = await check(ask.id as number);
      return sent ? json(200, { sent }) : json(404, { error: 'Not found' });
    }
  } catch (error) {
    console.error('announce', ask.action, error instanceof Error ? error.message : String(error));
    return json(502, { error: 'That didn’t work. Look at "Sent before" to see whether it went out.' });
  }
  return json(400, { error: 'Unknown action' });
});
