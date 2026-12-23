// A small first line of defence for the stores' "filter objectionable content" rule.
// Reports and blocks do the real work; extend the list with CONTENT_BLOCKLIST (comma-separated).
const BASE = ['nigger', 'faggot', 'kill yourself', 'kys', 'rape you', 'child porn'];

function words(): string[] {
  // An entry with no letters in it ("***") would match everything once cleaned up, so it is left out.
  return [...BASE, ...(process.env.CONTENT_BLOCKLIST || '').split(',')].map(normalize).filter(Boolean);
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u200b-\u200d\ufeff]/g, '')
    .replace(/[0@]/g, 'o').replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/[4]/g, 'a').replace(/[5$]/g, 's')
    // Letters and vowel signs of every script stay: questions, and blocked words, may be in Malayalam or Hindi.
    .replace(/[^\p{L}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when the text contains a blocked word or phrase as whole words. */
export function containsBlockedContent(text: string | null | undefined): boolean {
  if (!text) return false;
  const haystack = ` ${normalize(text)} `;
  return words().some(w => haystack.includes(` ${w} `));
}
