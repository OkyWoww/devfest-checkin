import type {
  CheckInResult,
  DashboardStats,
  OfflineAction,
  Participant,
  RoleCategory,
  StaffRole,
  StaffUser,
  SwagClaimResult,
  SyncActionResult,
} from '../types';
import type { ParsedImportRow } from './csvXlsx';

let authToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  authToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let parsed: unknown = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed === 'object' && parsed !== null && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : typeof parsed === 'object' && parsed !== null && 'message' in parsed
          ? String((parsed as { message: unknown }).message)
          : `Permintaan gagal (${res.status})`;
    throw new ApiError(errMsg, res.status, parsed);
  }

  return parsed as T;
}

export function fetchAuthStatus(): Promise<{ needsAdminSetup: boolean; hasEnvAdminPasscode: boolean }> {
  return request('/api/auth/status');
}

export function setupFirstAdmin(payload: {
  full_name: string;
  email: string;
  passcode: string;
}): Promise<{ token: string; user: StaffUser }> {
  return request('/api/auth/setup-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginStaff(payload: {
  email: string;
  passcode: string;
}): Promise<{ token: string; user: StaffUser }> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchParticipants(params?: {
  q?: string;
  status?: 'all' | 'checked_in' | 'pending';
  category?: string;
}): Promise<{ participants: Participant[] }> {
  const sp = new URLSearchParams();
  if (params?.q) sp.set('q', params.q);
  if (params?.status && params.status !== 'all') sp.set('status', params.status);
  if (params?.category && params.category !== 'all') sp.set('category', params.category);
  const qs = sp.toString();
  return request(`/api/participants${qs ? `?${qs}` : ''}`);
}

export function checkInParticipantApi(identifier: string): Promise<CheckInResult> {
  return request('/api/checkin', {
    method: 'POST',
    body: JSON.stringify({ identifier }),
  });
}

export function claimSwagApi(participantId: string): Promise<SwagClaimResult> {
  return request(`/api/participants/${encodeURIComponent(participantId)}/swag`, {
    method: 'POST',
  });
}

export function registerWalkInApi(payload: {
  full_name: string;
  email: string;
  institution?: string;
  shirt_size?: string;
  auto_checkin?: boolean;
}): Promise<{ participant: Participant }> {
  return request('/api/participants/walkin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function importParticipantsApi(
  rows: ParsedImportRow[],
  mode: 'upsert' | 'skip_existing'
): Promise<{
  inserted: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; message: string }>;
}> {
  return request('/api/participants/import', {
    method: 'POST',
    body: JSON.stringify({ rows, mode }),
  });
}

export function adminUpdateParticipantApi(
  participantId: string,
  payload: {
    checkin_status?: boolean;
    swag_claimed?: boolean;
    role_category?: RoleCategory;
    full_name?: string;
    institution?: string;
    shirt_size?: string;
  }
): Promise<{ participant: Participant }> {
  return request(`/api/admin/participants/${encodeURIComponent(participantId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function adminDeleteParticipantApi(participantId: string): Promise<{ ok: boolean }> {
  return request(`/api/admin/participants/${encodeURIComponent(participantId)}`, {
    method: 'DELETE',
  });
}

export function adminClearParticipantsApi(): Promise<{ ok: boolean; deleted_count: number }> {
  return request('/api/admin/participants', {
    method: 'DELETE',
  });
}

export function fetchStatsApi(): Promise<{ stats: DashboardStats }> {
  return request('/api/stats');
}

export function syncOfflineActionsApi(actions: OfflineAction[]): Promise<{ results: SyncActionResult[] }> {
  return request('/api/sync', {
    method: 'POST',
    body: JSON.stringify({ actions }),
  });
}

export function fetchStaffListApi(): Promise<{ staff: StaffUser[] }> {
  return request('/api/staff');
}

export function createStaffApi(payload: {
  full_name: string;
  email: string;
  role: StaffRole;
  passcode: string;
}): Promise<{ staff: StaffUser }> {
  return request('/api/staff', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteStaffApi(id: string): Promise<{ ok: boolean }> {
  return request(`/api/staff/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
