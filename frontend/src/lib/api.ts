export type UserRole = "STUDENT" | "TEACHER" | "HOD" | "PRINCIPAL" | "ADMIN";

export interface AuthUser {
  id: number;
  login_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  department_code?: string | null;
  department_name?: string | null;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
  expires_at?: string;
  duplicate_session_detected?: boolean;
  message?: string;
}

export interface ApiErrorPayload {
  detail?: string;
  message?: string;
  error?: string;
  code?: string;
  non_field_errors?: string[];
  [key: string]: unknown;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  payload?: ApiErrorPayload;

  constructor(message: string, status: number, code?: string, payload?: ApiErrorPayload) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

const TOKEN_STORAGE_KEY = "viit_mastery_token";
const USER_STORAGE_KEY = "viit_mastery_user";

export function getApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function setStoredUser(user: AuthUser): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getPortalPathForRole(role: UserRole): string {
  switch (role) {
    case "STUDENT":
      return "/portal/student";
    case "TEACHER":
      return "/portal/teacher";
    case "HOD":
      return "/portal/hod";
    case "PRINCIPAL":
      return "/portal/principal";
    case "ADMIN":
      return "/portal/admin";
  }
}

function extractErrorMessage(payload: ApiErrorPayload | null, fallback: string): string {
  if (!payload) return fallback;
  if (typeof payload.detail === "string" && payload.detail) return payload.detail;
  if (typeof payload.message === "string" && payload.message) return payload.message;
  if (typeof payload.error === "string" && payload.error) return payload.error;
  if (Array.isArray(payload.non_field_errors) && payload.non_field_errors.length > 0) {
    return String(payload.non_field_errors[0]);
  }
  for (const value of Object.values(payload)) {
    if (Array.isArray(value) && value.length > 0 && typeof value[0] === "string") {
      return value[0];
    }
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth = false, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  const isFormData = typeof FormData !== "undefined" && rest.body instanceof FormData;
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (!skipAuth) {
    const token = getAuthToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(getApiUrl(path), {
    ...rest,
    headers,
    credentials: "include",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") || "";
  let data: unknown = null;
  if (contentType.includes("application/json")) {
    data = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => "");
    data = text ? { detail: text } : null;
  }

  if (!response.ok) {
    const payload = (data && typeof data === "object" ? data : null) as ApiErrorPayload | null;
    const message = extractErrorMessage(
      payload,
      `Request failed with status ${response.status}`
    );
    const code = typeof payload?.code === "string" ? payload.code : undefined;
    throw new ApiError(message, response.status, code, payload ?? undefined);
  }

  return data as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return apiRequest<T>(path, { method: "GET" });
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: "POST",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: "PATCH",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: "PUT",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiDelete<T = void>(path: string): Promise<T> {
  return apiRequest<T>(path, { method: "DELETE" });
}

export function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  return apiRequest<T>(path, {
    method: "POST",
    body: formData,
  });
}

export async function login(params: {
  role: UserRole;
  login_id: string;
  password: string;
  force_login?: boolean;
}): Promise<LoginResponse> {
  const response = await apiRequest<LoginResponse>("/api/accounts/login/", {
    method: "POST",
    body: JSON.stringify(params),
    skipAuth: true,
  });
  if (response.token) {
    setAuthToken(response.token);
  }
  if (response.user) {
    setStoredUser(response.user);
  }
  return response;
}

export async function logout(): Promise<void> {
  try {
    await apiPost("/api/accounts/logout/");
  } catch {
    // Always clear local session even if backend session already expired
  } finally {
    clearAuthSession();
  }
}

export async function fetchMe(): Promise<AuthUser> {
  const user = await apiGet<AuthUser>("/api/accounts/me/");
  setStoredUser(user);
  return user;
}

export function changePassword(params: {
  current_password: string;
  new_password: string;
  confirm_password?: string;
}): Promise<{ detail?: string; message?: string }> {
  return apiPost("/api/accounts/change-password/", params);
}

export function requestPasswordReset(params: {
  login_id: string;
  email?: string;
}): Promise<{ detail?: string; message?: string; reset_token?: string }> {
  return apiRequest("/api/accounts/forgot-password/", {
    method: "POST",
    body: JSON.stringify(params),
    skipAuth: true,
  });
}

export function confirmPasswordReset(params: {
  token: string;
  new_password: string;
}): Promise<{ detail?: string; message?: string }> {
  return apiRequest("/api/accounts/reset-password/", {
    method: "POST",
    body: JSON.stringify(params),
    skipAuth: true,
  });
}

export function requestAccountRecovery(params: {
  login_id: string;
  role: UserRole;
  reason: string;
}): Promise<{ detail?: string; message?: string }> {
  return apiRequest("/api/accounts/recovery-request/", {
    method: "POST",
    body: JSON.stringify(params),
    skipAuth: true,
  });
}
