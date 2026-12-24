/**
 * What every request to Wayfare's server goes through, besides its time limit (timeLimit.ts), so that
 * a phone whose clock is wrong still works. Pure, tested in __tests__/phone-clock.test.ts.
 */
import { noteServerTime } from './phoneClock';

type Fetch = typeof fetch;

/**
 * Answers come from the server itself, never from a copy on the phone. Android keeps a copy of every
 * answer, and once the phone's clock has been set back it takes old copies for new ones, for as many
 * hours as the clock went back. The backup then got an old list of moments and took the newer ones off
 * the phone. (`no-store` also keeps the journal out of that folder. Only for reading: on an upload the
 * same header says how the file is kept in the cloud. A browser has a setting of its own for this.)
 */
export function straightFromServer(request: Fetch, inBrowser = false): Fetch {
  return async (input, init) => {
    let asked = init;
    if (/^(GET|HEAD)$/i.test(init?.method ?? 'GET')) {
      const headers = new Headers(init?.headers);
      if (!inBrowser) headers.set('Cache-Control', 'no-store');
      asked = { ...init, headers, ...(inBrowser ? { cache: 'no-store' as const } : {}) };
    }
    const answer = await request(input, asked);
    noteServerTime(answer.headers.get('date'));
    if (String(input).includes('/auth/v1/token')) hourFromNow(answer);
    return answer;
  };
}

/**
 * A new sign-in token lasts an hour from now, whatever the phone's clock says. The server also names
 * the end by its own clock. On a phone more than an hour ahead every token then looked used up, and a
 * new one was asked for before each request, until the server had enough of it and signed the person out.
 * Without that end, the sign-in client counts the hour itself.
 */
function hourFromNow(answer: Response) {
  const read = answer.json.bind(answer);
  answer.json = async () => ({ ...(await read()), expires_at: undefined });
}

/**
 * A phone whose clock is behind thinks a token is still good when the server has already closed it, and
 * everything failed with "You were signed out" for those hours. The token is then renewed, and the
 * request sent once more. `renew` gets the refused token and gives one that works, or null. (Several
 * requests refused at the same time make one new token: the sign-in client sees to that.)
 */
export function withTokenRenewed(p: { fetch: Fetch; renew: (refused: string) => Promise<string | null> }): Fetch {
  return async (input, init) => {
    const answer = await p.fetch(input, init);
    // Signing in and renewing have answers of their own.
    if (answer.status !== 401 || String(input).includes('/auth/v1/')) return answer;
    const headers = new Headers(init?.headers);
    const refused = headers.get('Authorization')?.replace(/^Bearer /, '');
    const token = refused ? await p.renew(refused) : null;
    if (!token || token === refused) return answer;
    headers.set('Authorization', `Bearer ${token}`);
    return p.fetch(input, { ...init, headers });
  };
}
