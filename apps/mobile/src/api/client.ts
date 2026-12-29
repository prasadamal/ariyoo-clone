import axios, { AxiosError } from 'axios';
import { getApiBaseUrl } from '../config';
import { endsSession } from '../lib/session';
import { getItem } from '../storage';

export const api = axios.create({
  baseURL: getApiBaseUrl(),
  // A sleeping free-tier host can need about a minute to wake, so requests wait longer than usual.
  timeout: 70000,
});

/**
 * Wakes the server in the background when the app opens, so a host that sleeps when idle is already
 * starting while the person reads the first screen. Never throws and never blocks anything.
 */
export function wakeServer(): void {
  const base = getApiBaseUrl();
  if (!base) return;
  axios.get(`${base}/health`, { timeout: 90000 }).catch(() => undefined);
}

api.interceptors.request.use(async config => {
  // Signing out sends its last request with the sign-in it is about to forget (notifications.ts).
  if (config.headers.Authorization) return config;
  const token = await getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// The sign-in is over (see lib/session.ts): AuthContext signs the app out.
let onSessionEnded: (() => void) | null = null;
export function setSessionEndedHandler(handler: (() => void) | null) {
  onSessionEnded = handler;
}
api.interceptors.response.use(
  response => response,
  async (error: AxiosError) => {
    if (error.response?.status === 401) {
      const { method, url, headers } = error.config ?? {};
      const sent = headers?.Authorization;
      if (endsSession({ status: 401, method, url, sent: typeof sent === 'string' ? sent : null }, await getItem('token'))) onSessionEnded?.();
    }
    return Promise.reject(error);
  },
);

/** The server's own words when it sent some, otherwise `fallback`. */
export function errorMessage(e: unknown, fallback: string): string {
  const { response, code } = (e ?? {}) as AxiosError<{ message?: string }>;
  if (response?.data?.message) return response.data.message;
  // The host's own page while the server starts or is being updated. Not the person's fault, nor their password's.
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || (response && [502, 503, 504].includes(response.status))) {
    return 'The server is still starting up. Please try again in a minute.';
  }
  if (code === 'ERR_NETWORK') return 'No connection. Check your internet and try again.';
  return fallback;
}

export function errorCode(e: unknown): string | undefined {
  return (e as AxiosError<{ code?: string }>)?.response?.data?.code;
}

export type Profile = {
  userId: number;
  email: string;
  fullName: string;
  userName?: string | null;
  isSolver?: boolean;
  isSeeker?: boolean;
};
export type AuthUser = Profile & { token: string };

export async function login(email: string, password: string): Promise<AuthUser> {
  const { data } = await api.post<AuthUser>('/auth/login', { email, password });
  return data;
}

export async function register(payload: {
  email: string;
  password: string;
  flname: string;
  isSeeker: boolean;
  isSolver: boolean;
  acceptedTerms: true;
}): Promise<AuthUser> {
  const { data } = await api.post<AuthUser>('/auth/register', payload);
  return data;
}

export async function fetchProfile(): Promise<Profile> {
  const { data } = await api.get<Profile>('/api/user/me');
  return data;
}
