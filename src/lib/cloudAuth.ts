import {
  buildCloudApiUrl,
  isStaticGithubPagesHost,
  normalizeCloudApiBaseUrl,
} from '../core/cloudApiUrl';

export interface CloudAuthUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
}

export interface CloudAuthResult {
  ok: boolean;
  user?: CloudAuthUser;
  error?: string;
}

// Keep session bearer token strictly in JS memory (never localStorage/sessionStorage).
let sessionToken: string | null = null;
let currentUser: CloudAuthUser | null = null;
const authListeners = new Set<(user: CloudAuthUser | null) => void>();

function notifyListeners(): void {
  for (const listener of authListeners) {
    listener(currentUser);
  }
}

export function getCloudApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_CLOUD_API_BASE_URL as string | undefined;
  return normalizeCloudApiBaseUrl(envUrl);
}

export function isCloudApiAvailable(): boolean {
  const baseUrl = getCloudApiBaseUrl();
  if (baseUrl) return true;
  if (typeof window === 'undefined') return false;
  return !isStaticGithubPagesHost(window.location.hostname);
}

export function getCloudAuthUser(): CloudAuthUser | null {
  return currentUser;
}

export function subscribeCloudAuth(cb: (user: CloudAuthUser | null) => void): () => void {
  authListeners.add(cb);
  cb(currentUser);
  return () => {
    authListeners.delete(cb);
  };
}

function clearSession(): void {
  sessionToken = null;
  currentUser = null;
  notifyListeners();
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: unknown } | null;
    if (payload && typeof payload.error === 'string' && payload.error.trim()) {
      return payload.error;
    }
  } catch {
    // non-JSON response
  }
  return fallback;
}

export function resolveCloudApiUrl(apiPath: string): string {
  return buildCloudApiUrl(apiPath, getCloudApiBaseUrl());
}

export async function authFetch(apiPath: string, init: RequestInit = {}): Promise<Response> {
  if (!sessionToken) {
    throw new Error('Sign in to access Kosh Cloud backup.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${sessionToken}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(resolveCloudApiUrl(apiPath), { ...init, headers });
  if (res.status === 401 && !apiPath.includes('/auth/password')) {
    clearSession();
  }
  return res;
}

export async function registerCloudAccount(input: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<CloudAuthResult> {
  if (!isCloudApiAvailable()) {
    return {
      ok: false,
      error: 'Cloud API is not configured for this static deployment. Set VITE_CLOUD_API_BASE_URL to connect.',
    };
  }
  try {
    const res = await fetch(resolveCloudApiUrl('/api/cloud/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: input.email.trim(),
        password: input.password,
        ...(input.displayName?.trim() ? { displayName: input.displayName.trim() } : {}),
      }),
    });
    if (!res.ok) {
      return { ok: false, error: await readErrorMessage(res, `Account creation failed (HTTP ${res.status}).`) };
    }
    const data = (await res.json()) as { token: string; user: CloudAuthUser };
    sessionToken = data.token;
    currentUser = data.user;
    notifyListeners();
    return { ok: true, user: data.user };
  } catch {
    return { ok: false, error: 'Unable to reach the Kosh Cloud server. Check your network connection.' };
  }
}

export async function loginCloudAccount(input: {
  email: string;
  password: string;
}): Promise<CloudAuthResult> {
  if (!isCloudApiAvailable()) {
    return {
      ok: false,
      error: 'Cloud API is not configured for this static deployment. Set VITE_CLOUD_API_BASE_URL to connect.',
    };
  }
  try {
    const res = await fetch(resolveCloudApiUrl('/api/cloud/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: input.email.trim(),
        password: input.password,
      }),
    });
    if (!res.ok) {
      return { ok: false, error: await readErrorMessage(res, `Sign in failed (HTTP ${res.status}).`) };
    }
    const data = (await res.json()) as { token: string; user: CloudAuthUser };
    sessionToken = data.token;
    currentUser = data.user;
    notifyListeners();
    return { ok: true, user: data.user };
  } catch {
    return { ok: false, error: 'Unable to reach the Kosh Cloud server. Check your network connection.' };
  }
}

export async function logoutCloudAccount(): Promise<void> {
  const token = sessionToken;
  clearSession();
  if (!token) return;
  try {
    await fetch(resolveCloudApiUrl('/api/cloud/auth/logout'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Session already cleared locally even when offline.
  }
}
