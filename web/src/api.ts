/** API client. The backend is Supabase: Auth for accounts, the `api` database function for everything else. */
import { createClient } from '@supabase/supabase-js';
import { TERMS_VERSION } from './terms';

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
  /** Own account only: whether a location is saved. */
  hasLocation?: boolean;
  /** Own account only: whether the current terms were accepted. */
  acceptedTerms?: boolean;
  /** Path in the public `avatars` bucket. */
  avatar?: string | null;
  /** Feedback summary, present once three different partners answered. */
  trust?: { partners: number; showedUpPct: number; feltSafePct: number | null } | null;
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

// Reset links may land on any page (Supabase falls back to the Site URL). Move them to the reset
// form, keeping the hash: the client below reads the session from it and then clears it.
const authHash = new URLSearchParams(window.location.hash.slice(1));
const recoveryLink = authHash.get('type') === 'recovery' && authHash.has('access_token');
/** True when the app was opened from a reset link that expired or was already used. */
export const expiredLink = authHash.get('error_code') === 'otp_expired';
if (recoveryLink) window.history.replaceState(null, '', `/reset-password${window.location.hash}`);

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
    // The Android app has no public address to return to: its users type the code from the e-mail.
    const redirectTo = import.meta.env.MODE === 'android' ? undefined : `${window.location.origin}/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(String(payload.email), { redirectTo });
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
  const { data, error, status } = await supabase.rpc('api', { method, path, body: payload });
  if (error) fail(error, status);
  return data as T;
}

/** Uploads a prepared JPEG into the user's own folder and returns its path. */
async function uploadPhoto(photo: Blob): Promise<string> {
  const uid = (await supabase.auth.getSession()).data.session?.user.id;
  // Not crypto.randomUUID(): older Android WebViews do not have it.
  const path = `${uid}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const { error } = await supabase.storage.from('avatars').upload(path, photo, { contentType: 'image/jpeg' });
  if (error) throw new ApiError(0, 'upload_failed', 'Could not upload the photo. Please try again.');
  return path;
}

async function me(): Promise<Fighter> {
  const { user, location } = await request<{ user: Fighter; location: { lat: number | null } }>('GET', '/auth/me');
  const accepted = (await supabase.auth.getSession()).data.session?.user.user_metadata.termsVersion as string | undefined;
  return { ...user, hasLocation: location.lat != null, acceptedTerms: accepted === TERMS_VERSION };
}

export function photoUrl(path: string): string {
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

async function removePhotoFile(path: string) {
  await supabase.storage.from('avatars').remove([path]).catch(() => {});
}

/** Stored with the account, as a record of what was accepted and when. */
const acceptance = () => ({ termsVersion: TERMS_VERSION, termsAcceptedAt: new Date().toISOString() });

export const api = {
  me,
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
      options: { data: { nickname: input.nickname, birthDate: input.birthDate, ...acceptance() } },
    });
    if (error) authFail(error);
    // Unverified accounts may sign in; sparring and event sign-up stay locked until verified.
    return api.login(input);
  },
  async acceptTerms() {
    const { error } = await supabase.auth.updateUser({ data: acceptance() });
    if (error) authFail(error);
  },
  async login(input: { email: string; password: string }) {
    const { error } = await supabase.auth.signInWithPassword({ email: input.email, password: input.password });
    if (error) authFail(error);
    return me();
  },
  /** True when a valid reset link signed the user in, so no code is needed. */
  async openedFromResetLink() {
    return recoveryLink && (await api.hasSession());
  },
  async verifyResetCode(email: string, code: string) {
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'recovery' });
    if (error) authFail(error);
  },
  /** Needs the session created by a reset link or code. */
  async setNewPassword(password: string) {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) authFail(error);
    // Sign out other devices, in case someone else knew the old password.
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
  },
  /** Uploads a prepared JPEG (or removes the photo when null) and deletes the previous file. */
  async setPhoto(photo: Blob | null, previous?: string | null) {
    const path = photo && (await uploadPhoto(photo));
    await request('PUT', '/fighters/me/avatar', { path });
    if (previous) await removePhotoFile(previous);
  },
  uploadPhoto,
  removePhotoFile,
  async logout() {
    await supabase.auth.signOut();
  },
};
