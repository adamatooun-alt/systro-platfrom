// In-memory auth token store (never persisted to localStorage or sessionStorage)
let adminToken: string | null = null;
let userToken: string | null = null;

export function setAdminToken(token: string | null): void {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export function clearAdminToken(): void {
  adminToken = null;
}

export function setUserToken(token: string | null): void {
  userToken = token;
}

export function getUserToken(): string | null {
  return userToken;
}

export function clearUserToken(): void {
  userToken = null;
}

export function getAdminHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (adminToken) {
    headers['Authorization'] = `Bearer ${adminToken}`;
  }
  return headers;
}

export function getSessionHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const token = userToken || adminToken;
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export function getAuthHeaders(preferAdmin = false, extra?: Record<string, string>): Record<string, string> {
  return preferAdmin ? getAdminHeaders(extra) : getSessionHeaders(extra);
}
