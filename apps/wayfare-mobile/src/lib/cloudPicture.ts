/**
 * A photo in the cloud is private: its address carries a pass that runs out after an hour, so the same photo has another
 * address the next time. Known by its place in the cloud instead, it is downloaded once and shown from the phone after that,
 * also without signal. Pure: unit-tested.
 */
const SIGNED = /^https:\/\/[^/]+\/storage\/v1\/object\/sign\/([^?#]+)/;

/** "entry-media/user/trip/photo.jpg" for a private address of ours, else null. */
export const cloudKey = (uri: string | null | undefined): string | null => SIGNED.exec(uri ?? '')?.[1] ?? null;

/** What to give an <Image>: with the name a phone keeps the download under. */
export function pictureSource(uri: string): { uri: string; cacheKey?: string } {
  const cacheKey = cloudKey(uri);
  return cacheKey ? { uri, cacheKey } : { uri };
}

/** The address without its pass: opens only what is kept here already (cacheKey above, public/sw.js). */
export const keptAddress = (server: string, bucket: string, path: string) =>
  `${server}/storage/v1/object/sign/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;

type Signed = { path: string | null; signedUrl: string | null; error?: string | null };

/**
 * Passes for many photos in one question. A page with ten photos asked ten times, one after the other, before it showed any.
 * Everything asked for in the same moment goes together; a photo asked for twice is asked for once.
 */
export function inOneQuestion(ask: (bucket: string, paths: string[]) => Promise<Signed[]>, wait: (go: () => void) => void = go => void setTimeout(go, 8), most = 100) {
  let open = new Map<string, Map<string, Promise<string | null>>>();
  let asked = new Map<string, Map<string, (url: string | null) => void>>();
  const go = () => {
    const now = asked;
    asked = new Map();
    open = new Map();
    for (const [bucket, answers] of now) {
      const paths = [...answers.keys()];
      for (let i = 0; i < paths.length; i += most) {
        const some = paths.slice(i, i + most);
        ask(bucket, some)
          .catch(() => [] as Signed[])
          .then(list => {
            const urls = new Map(list.map(s => [s.path, s.error ? null : s.signedUrl]));
            for (const p of some) answers.get(p)!(urls.get(p) || null);
          });
      }
    }
  };
  return (bucket: string, path: string): Promise<string | null> => {
    const known = open.get(bucket)?.get(path);
    if (known) return known;
    if (!asked.size) wait(go);
    const answers = asked.get(bucket) ?? new Map<string, (url: string | null) => void>();
    asked.set(bucket, answers);
    const answer = new Promise<string | null>(resolve => answers.set(path, resolve));
    open.set(bucket, (open.get(bucket) ?? new Map()).set(path, answer));
    return answer;
  };
}
