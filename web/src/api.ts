/** API client with token storage + refresh handling. */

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

interface AuthPayload {
  user: Fighter;
  accessToken: string;
  refreshToken: string;
}

const TOKEN_KEY = 'ff.accessToken';
const REFRESH_KEY = 'ff.refreshToken';
const USER_KEY = 'ff.userId';

export const tokens = {
  get access() {
    return localStorage.getItem(TOKEN_KEY);
  },
  get refresh() {
    return localStorage.getItem(REFRESH_KEY);
  },
  get userId() {
    const v = Number(localStorage.getItem(USER_KEY));
    return Number.isInteger(v) && v > 0 ? v : null;
  },
  save(p: { accessToken: string; refreshToken: string; userId: number }) {
    localStorage.setItem(TOKEN_KEY, p.accessToken);
    localStorage.setItem(REFRESH_KEY, p.refreshToken);
    localStorage.setItem(USER_KEY, String(p.userId));
  },
  clear() {
    [TOKEN_KEY, REFRESH_KEY, USER_KEY].forEach((k) => localStorage.removeItem(k));
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Empty on the web (same origin); the Android build sets it because its UI is served from the APK. */
const API_BASE = String(import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '');
const REQUEST_TIMEOUT_MS = 15_000;

async function apiFetch(path: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(`${API_BASE}/api/v1${path}`, { ...init, signal: controller.signal });
  } catch {
    throw new ApiError(0, 'network_error', 'Cannot reach the Fight Finder server. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }
}

async function rawRequest(method: string, path: string, body?: unknown, token?: string): Promise<Response> {
  return apiFetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
}

async function request<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
  const res = await rawRequest(method, path, body, tokens.access ?? undefined);
  if (res.status === 401 && retry && tokens.refresh && tokens.userId) {
    const refreshed = await apiFetch('/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: tokens.userId, refreshToken: tokens.refresh }),
    });
    if (refreshed.ok) {
      const pair = (await refreshed.json()) as { accessToken: string; refreshToken: string };
      tokens.save({ ...pair, userId: tokens.userId });
      return request<T>(method, path, body, false);
    }
    tokens.clear();
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(res.status, String(data.error ?? 'error'), String(data.message ?? 'Request failed.'));
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', path, body),

  async register(input: { email: string; password: string; nickname: string; birthDate: string }) {
    const p = await request<AuthPayload>('POST', '/auth/register', input);
    tokens.save({ accessToken: p.accessToken, refreshToken: p.refreshToken, userId: p.user.id });
    return p.user;
  },
  async login(input: { email: string; password: string }) {
    const p = await request<AuthPayload>('POST', '/auth/login', input);
    tokens.save({ accessToken: p.accessToken, refreshToken: p.refreshToken, userId: p.user.id });
    return p.user;
  },
  logout() {
    tokens.clear();
  },
};