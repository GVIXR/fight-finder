/** API client. The backend is Supabase: Auth for accounts, the `api` database function for everything else. */
import { createClient } from '@supabase/supabase-js';

export interface Fighter {
  id: number;
  nickname: string;
  bio: string;
  city: string;
  region: string;
  country: string;
  isOrganizer: boolean;
  joinedAt: string;
  isAdmin?: boolean;
  emailVerified?: boolean;
  /** Distance band only — exact coordinates/never raw km are exposed by the API. */
  distanceBand?: string;
  fighter: {
    primaryDiscipline: string;
    disciplines: string[];
    skillLevel: string;
    experienceYears: number;
    weightKg: number | null;
    weightClass: string | null;
    heightCm: number | null;
    preferredStyles: string[];
    trainingTypes: string[];
    availability: Array<{ day: number; from: string; to: string }>;
    lookingForSparring: boolean;
    aboutSafety: string;
  } | null;
}

export interface MatchScore {
  total: number;
  breakdown: Record<string, number>;
  distanceKm?: number;
  flags: string[];
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

// Both values are public by design: access is enforced in the database.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://wtyrfguedysnuawqgnit.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_GPRGbQSPbSaIIPWCx9xbEQ_wx7fKDsl';
const REQUEST_TIMEOUT_MS = 15_000;
const OFFLINE = 'Cannot reach the Fight Finder server. Check your connection and try again.';

const timedFetch: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: timedFetch } });

function fail(error: { code?: string; message: string }, status: number): never {
  if (!status) throw new ApiError(0, 'network_error', OFFLINE);
  const code = error.code ?? 'error';
  // Database constraint violations: don't show raw SQL messages.
  if (/^(22|23)/.test(code)) throw new ApiError(status, 'invalid', 'Please check what you entered.');
  throw new ApiError(status, code, error.message);
}

function authFail(error: { code?: string; message: string; status?: number }): never {
  if (!error.status) throw new ApiError(0, 'network_error', OFFLINE);
  throw new ApiError(error.status, error.code ?? 'auth_error', error.message);
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const [path = '', query = ''] = url.split('?');
  const payload = { ...Object.fromEntries(new URLSearchParams(query)), ...(body as object | undefined) } as Record<string, unknown>;

  // Account e-mail flows belong to Supabase Auth.
  if (path === '/auth/forgot-password') {
    const { error } = await supabase.auth.resetPasswordForEmail(String(payload.email));
    if (error) authFail(error);
    return { ok: true } as T;
  }
  if (path === '/auth/resend-verification') {
    const email = (await supabase.auth.getUser()).data.user?.email;
    if (!email) throw new ApiError(401, 'unauthorized', 'Please log in again.');
    const { error } = await supabase.auth.resend({ type: 'signup', email });
    if (error) authFail(error);
    return { ok: true } as T;
  }
  if (path === '/auth/reset-password') {
    const { error } = await supabase.auth.updateUser({ password: String(payload.password) });
    if (error) authFail(error);
    return { ok: true } as T;
  }

  const { data, error, status } = await supabase.rpc('api', { method, path, body: payload });
  if (error) fail(error, status);
  return data as T;
}

async function me(): Promise<Fighter> {
  return (await request<{ user: Fighter }>('GET', '/auth/me')).user;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', path, body),

  async hasSession() {
    return (await supabase.auth.getSession()).data.session != null;
  },
  async register(input: { email: string; password: string; nickname: string; birthDate: string }) {
    const check = await supabase.rpc('register_check', { nickname: input.nickname, birth_date: input.birthDate });
    if (check.error) fail(check.error, check.status);
    const { error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { nickname: input.nickname, birthDate: input.birthDate } },
    });
    if (error) authFail(error);
    // Unverified accounts may sign in; sparring and event sign-up stay locked until verified.
    return api.login(input);
  },
  async login(input: { email: string; password: string }) {
    const { error } = await supabase.auth.signInWithPassword({ email: input.email, password: input.password });
    if (error) authFail(error);
    return me();
  },
  async logout() {
    await supabase.auth.signOut();
  },
};
