export type RefusedRequest = {
  status?: number;
  method?: string;
  url?: string;
  /** The Authorization header the request was sent with. */
  sent?: string | null;
};

/**
 * Does this refusal mean the sign-in is over (account deleted or suspended, password changed on another phone, or
 * seven days passed)? A wrong password on "Change password" or "Delete account" is answered with 401 too, and so is
 * a late reply to a request sent before this sign-in; neither may throw anyone out.
 */
export function endsSession({ status, method, url = '', sent }: RefusedRequest, currentToken: string | null): boolean {
  if (status !== 401 || !currentToken) return false;
  if (url.startsWith('/auth/') || url.startsWith('/api/user/updatepassword') || method?.toLowerCase() === 'delete') return false;
  return sent === `Bearer ${currentToken}`;
}
