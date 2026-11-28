import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CheckInLog,
  CheckInResult,
  DashboardStats,
  OfflineAction,
  Participant,
  RoleCategory,
  StaffRole,
  StaffUser,
  SwagClaimResult,
  SyncActionResult,
} from '../src/types.ts';
import { ROLE_CATEGORIES } from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'devfest.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS staff_users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('Admin', 'Staff')),
    passcode_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS participants (
    participant_id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role_category TEXT NOT NULL CHECK (role_category IN ('Attendee', 'Speaker', 'Organizer', 'Volunteer', 'Walk-In')),
    institution TEXT NOT NULL DEFAULT '',
    shirt_size TEXT NOT NULL DEFAULT '',
    checkin_status INTEGER NOT NULL DEFAULT 0 CHECK (checkin_status IN (0, 1)),
    checkin_timestamp TEXT,
    checked_in_by TEXT,
    swag_claimed INTEGER NOT NULL DEFAULT 0 CHECK (swag_claimed IN (0, 1)),
    swag_claimed_at TEXT,
    swag_claimed_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_participants_email ON participants(email);
  CREATE INDEX IF NOT EXISTS idx_participants_name ON participants(full_name);
  CREATE INDEX IF NOT EXISTS idx_participants_checkin ON participants(checkin_status);

  CREATE TABLE IF NOT EXISTS checkin_logs (
    id TEXT PRIMARY KEY,
    participant_id TEXT NOT NULL,
    participant_name TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('CHECK_IN', 'SWAG_CLAIM', 'WALK_IN', 'ADMIN_UPDATE')),
    staff_email TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('ONLINE', 'OFFLINE_SYNC')),
    note TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_checkin_logs_created ON checkin_logs(created_at DESC);

  CREATE TABLE IF NOT EXISTS processed_sync_actions (
    action_id TEXT PRIMARY KEY,
    result_json TEXT NOT NULL,
    processed_at TEXT NOT NULL
  );
`);

interface ParticipantRow {
  participant_id: string;
  full_name: string;
  email: string;
  role_category: RoleCategory;
  institution: string;
  shirt_size: string;
  checkin_status: number;
  checkin_timestamp: string | null;
  checked_in_by: string | null;
  swag_claimed: number;
  swag_claimed_at: string | null;
  swag_claimed_by: string | null;
  created_at: string;
  updated_at: string;
}

function mapParticipant(row: ParticipantRow | undefined): Participant | null {
  if (!row) return null;
  return {
    participant_id: row.participant_id,
    full_name: row.full_name,
    email: row.email,
    role_category: row.role_category,
    institution: row.institution,
    shirt_size: row.shirt_size,
    checkin_status: row.checkin_status === 1,
    checkin_timestamp: row.checkin_timestamp,
    checked_in_by: row.checked_in_by,
    swag_claimed: row.swag_claimed === 1,
    swag_claimed_at: row.swag_claimed_at,
    swag_claimed_by: row.swag_claimed_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors if already rolled back
    }
    throw err;
  }
}

export function countAdmins(): number {
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM staff_users WHERE role = 'Admin'")
    .get() as { cnt: number };
  return row.cnt;
}

export function getStaffByEmail(email: string): (StaffUser & { passcode_hash: string }) | null {
  const normalized = email.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, full_name, email, role, passcode_hash, created_at FROM staff_users WHERE email = ?')
    .get(normalized) as (StaffUser & { passcode_hash: string }) | undefined;
  return row ?? null;
}

export function getStaffById(id: string): StaffUser | null {
  const row = db
    .prepare('SELECT id, full_name, email, role, created_at FROM staff_users WHERE id = ?')
    .get(id) as StaffUser | undefined;
  return row ?? null;
}

export function listStaff(): StaffUser[] {
  return db
    .prepare('SELECT id, full_name, email, role, created_at FROM staff_users ORDER BY role ASC, created_at ASC')
    .all() as unknown as StaffUser[];
}

export function createStaffUser(params: {
  full_name: string;
  email: string;
  role: StaffRole;
  passcode_hash: string;
}): StaffUser {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const normalizedEmail = params.email.trim().toLowerCase();
  db.prepare(
    'INSERT INTO staff_users (id, full_name, email, role, passcode_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, params.full_name.trim(), normalizedEmail, params.role, params.passcode_hash, now);

  return {
    id,
    full_name: params.full_name.trim(),
    email: normalizedEmail,
    role: params.role,
    created_at: now,
  };
}

export function deleteStaffUser(id: string): boolean {
  const res = db.prepare('DELETE FROM staff_users WHERE id = ?').run(id);
  return res.changes > 0;
}

export function listParticipants(filters?: {
  q?: string;
  status?: 'all' | 'checked_in' | 'pending';
  category?: string;
}): Participant[] {
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.q && filters.q.trim().length > 0) {
    const pattern = `%${filters.q.trim()}%`;
    clauses.push('(participant_id LIKE ? OR full_name LIKE ? OR email LIKE ? OR institution LIKE ?)');
    params.push(pattern, pattern, pattern, pattern);
  }

  if (filters?.status === 'checked_in') {
    clauses.push('checkin_status = 1');
  } else if (filters?.status === 'pending') {
    clauses.push('checkin_status = 0');
  }

  if (filters?.category && filters.category !== 'all') {
    clauses.push('role_category = ?');
    params.push(filters.category);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM participants ${where} ORDER BY checkin_status DESC, checkin_timestamp DESC, full_name ASC`)
    .all(...params) as unknown as ParticipantRow[];

  return rows.map((r) => mapParticipant(r)!);
}

export function getParticipantByIdOrEmail(identifier: string): Participant | null {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  const row = db
    .prepare('SELECT * FROM participants WHERE LOWER(participant_id) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1')
    .get(trimmed, trimmed) as ParticipantRow | undefined;
  return mapParticipant(row);
}

function insertLog(params: {
  participant_id: string;
  participant_name: string;
  action: CheckInLog['action'];
  staff_email: string;
  source: CheckInLog['source'];
  note?: string | null;
  timestamp?: string;
}) {
  db.prepare(
    'INSERT INTO checkin_logs (id, participant_id, participant_name, action, staff_email, source, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    params.participant_id,
    params.participant_name,
    params.action,
    params.staff_email,
    params.source,
    params.note ?? null,
    params.timestamp ?? new Date().toISOString()
  );
}

export function performCheckIn(params: {
  identifier: string;
  staffEmail: string;
  source?: 'ONLINE' | 'OFFLINE_SYNC';
  timestamp?: string;
}): CheckInResult {
  const source = params.source ?? 'ONLINE';
  const now = params.timestamp ?? new Date().toISOString();

  return withTransaction(() => {
    const existing = getParticipantByIdOrEmail(params.identifier);
    if (!existing) {
      return {
        outcome: 'NOT_FOUND',
        message: 'Data peserta tidak ditemukan dalam sistem.',
        participant: null,
      };
    }

    if (existing.checkin_status) {
      return {
        outcome: 'ALREADY_CHECKED_IN',
        message: `Peserta sudah melakukan check-in sebelumnya pada ${existing.checkin_timestamp ?? '-'}.`,
        participant: existing,
      };
    }

    const updateRes = db
      .prepare(
        'UPDATE participants SET checkin_status = 1, checkin_timestamp = ?, checked_in_by = ?, updated_at = ? WHERE participant_id = ? AND checkin_status = 0'
      )
      .run(now, params.staffEmail, now, existing.participant_id);

    if (updateRes.changes === 0) {
      const reloaded = getParticipantByIdOrEmail(existing.participant_id);
      return {
        outcome: 'ALREADY_CHECKED_IN',
        message: 'Peserta sudah melakukan check-in sebelumnya.',
        participant: reloaded,
      };
    }

    insertLog({
      participant_id: existing.participant_id,
      participant_name: existing.full_name,
      action: 'CHECK_IN',
      staff_email: params.staffEmail,
      source,
      timestamp: now,
    });

    const updated = getParticipantByIdOrEmail(existing.participant_id)!;
    return {
      outcome: 'CHECKED_IN',
      message: 'Check-in berhasil dicatat.',
      participant: updated,
    };
  });
}

export function claimSwag(params: {
  participantId: string;
  staffEmail: string;
  source?: 'ONLINE' | 'OFFLINE_SYNC';
  timestamp?: string;
}): SwagClaimResult {
  const source = params.source ?? 'ONLINE';
  const now = params.timestamp ?? new Date().toISOString();

  return withTransaction(() => {
    const existing = getParticipantByIdOrEmail(params.participantId);
    if (!existing) {
      return {
        outcome: 'NOT_FOUND',
        message: 'Peserta tidak ditemukan.',
        participant: null,
      };
    }

    if (existing.swag_claimed) {
      return {
        outcome: 'ALREADY_CLAIMED',
        message: `Starter kit/merchandise sudah diambil pada ${existing.swag_claimed_at ?? '-'}.`,
        participant: existing,
      };
    }

    db.prepare(
      'UPDATE participants SET swag_claimed = 1, swag_claimed_at = ?, swag_claimed_by = ?, updated_at = ? WHERE participant_id = ? AND swag_claimed = 0'
    ).run(now, params.staffEmail, now, existing.participant_id);

    insertLog({
      participant_id: existing.participant_id,
      participant_name: existing.full_name,
      action: 'SWAG_CLAIM',
      staff_email: params.staffEmail,
      source,
      timestamp: now,
    });

    const updated = getParticipantByIdOrEmail(existing.participant_id)!;
    return {
      outcome: 'CLAIMED',
      message: 'Pengambilan starter kit berhasil dicatat.',
      participant: updated,
    };
  });
}

export function registerWalkIn(params: {
  participant_id?: string;
  full_name: string;
  email: string;
  institution?: string;
  shirt_size?: string;
  auto_checkin: boolean;
  staffEmail: string;
  source?: 'ONLINE' | 'OFFLINE_SYNC';
  timestamp?: string;
}): { ok: true; participant: Participant } | { ok: false; code: 'DUPLICATE_EMAIL' | 'DUPLICATE_ID'; message: string; existing?: Participant } {
  const now = params.timestamp ?? new Date().toISOString();
  const source = params.source ?? 'ONLINE';
  const normalizedEmail = params.email.trim().toLowerCase();
  const pid = (params.participant_id?.trim() || `WALKIN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`);

  return withTransaction(() => {
    const byEmail = db
      .prepare('SELECT * FROM participants WHERE LOWER(email) = LOWER(?)')
      .get(normalizedEmail) as ParticipantRow | undefined;

    if (byEmail) {
      return {
        ok: false,
        code: 'DUPLICATE_EMAIL',
        message: 'Email ini sudah terdaftar pada daftar peserta.',
        existing: mapParticipant(byEmail)!,
      };
    }

    const byId = db
      .prepare('SELECT * FROM participants WHERE LOWER(participant_id) = LOWER(?)')
      .get(pid) as ParticipantRow | undefined;

    if (byId) {
      return {
        ok: false,
        code: 'DUPLICATE_ID',
        message: 'ID peserta bentrok dengan data yang sudah ada.',
        existing: mapParticipant(byId)!,
      };
    }

    const checkedIn = params.auto_checkin ? 1 : 0;
    db.prepare(
      `INSERT INTO participants (
        participant_id, full_name, email, role_category, institution, shirt_size,
        checkin_status, checkin_timestamp, checked_in_by,
        swag_claimed, swag_claimed_at, swag_claimed_by,
        created_at, updated_at
      ) VALUES (?, ?, ?, 'Walk-In', ?, ?, ?, ?, ?, 0, NULL, NULL, ?, ?)`
    ).run(
      pid,
      params.full_name.trim(),
      normalizedEmail,
      (params.institution ?? '').trim(),
      (params.shirt_size ?? '').trim(),
      checkedIn,
      checkedIn ? now : null,
      checkedIn ? params.staffEmail : null,
      now,
      now
    );

    insertLog({
      participant_id: pid,
      participant_name: params.full_name.trim(),
      action: 'WALK_IN',
      staff_email: params.staffEmail,
      source,
      note: checkedIn ? 'Walk-In & langsung check-in' : 'Walk-In terdaftar',
      timestamp: now,
    });

    const created = getParticipantByIdOrEmail(pid)!;
    return { ok: true, participant: created };
  });
}

export function importParticipantsBatch(params: {
  rows: Array<{
    participant_id: string;
    full_name: string;
    email: string;
    role_category: RoleCategory;
    institution?: string;
    shirt_size?: string;
  }>;
  mode: 'upsert' | 'skip_existing';
}): { inserted: number; updated: number; skipped: number; errors: Array<{ row: number; message: string }> } {
  const now = new Date().toISOString();
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  const errors: Array<{ row: number; message: string }> = [];

  withTransaction(() => {
    const selectById = db.prepare('SELECT participant_id FROM participants WHERE LOWER(participant_id) = LOWER(?)');
    const selectByEmail = db.prepare('SELECT participant_id FROM participants WHERE LOWER(email) = LOWER(?)');
    const insertStmt = db.prepare(
      `INSERT INTO participants (
        participant_id, full_name, email, role_category, institution, shirt_size,
        checkin_status, swag_claimed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
    );
    const updateStmt = db.prepare(
      `UPDATE participants
       SET full_name = ?, email = ?, role_category = ?, institution = ?, shirt_size = ?, updated_at = ?
       WHERE participant_id = ?`
    );

    params.rows.forEach((item, index) => {
      const pid = item.participant_id.trim();
      const name = item.full_name.trim();
      const email = item.email.trim().toLowerCase();
      const category = item.role_category;
      const inst = (item.institution ?? '').trim();
      const shirt = (item.shirt_size ?? '').trim();

      if (!pid || !name || !email || !ROLE_CATEGORIES.includes(category)) {
        errors.push({ row: index + 1, message: 'Kolom wajib tidak valid atau kosong.' });
        return;
      }

      const existingById = selectById.get(pid) as { participant_id: string } | undefined;
      const existingByEmail = selectByEmail.get(email) as { participant_id: string } | undefined;

      if (existingByEmail && (!existingById || existingByEmail.participant_id !== existingById.participant_id)) {
        if (params.mode === 'skip_existing') {
          skipped++;
          return;
        }
        errors.push({
          row: index + 1,
          message: `Email ${email} sudah digunakan oleh ID ${existingByEmail.participant_id}.`,
        });
        return;
      }

      if (existingById) {
        if (params.mode === 'skip_existing') {
          skipped++;
        } else {
          updateStmt.run(name, email, category, inst, shirt, now, existingById.participant_id);
          updated++;
        }
      } else {
        insertStmt.run(pid, name, email, category, inst, shirt, now, now);
        inserted++;
      }
    });
  });

  return { inserted, updated, skipped, errors };
}

export function adminUpdateParticipant(params: {
  participantId: string;
  checkin_status?: boolean;
  swag_claimed?: boolean;
  role_category?: RoleCategory;
  full_name?: string;
  institution?: string;
  shirt_size?: string;
  staffEmail: string;
}): Participant | null {
  const now = new Date().toISOString();

  return withTransaction(() => {
    const existing = getParticipantByIdOrEmail(params.participantId);
    if (!existing) return null;

    const nextCheckin = params.checkin_status ?? existing.checkin_status;
    const nextCheckinTs =
      nextCheckin === existing.checkin_status
        ? existing.checkin_timestamp
        : nextCheckin
          ? now
          : null;
    const nextCheckedInBy =
      nextCheckin === existing.checkin_status
        ? existing.checked_in_by
        : nextCheckin
          ? params.staffEmail
          : null;

    const nextSwag = params.swag_claimed ?? existing.swag_claimed;
    const nextSwagTs =
      nextSwag === existing.swag_claimed
        ? existing.swag_claimed_at
        : nextSwag
          ? now
          : null;
    const nextSwagBy =
      nextSwag === existing.swag_claimed
        ? existing.swag_claimed_by
        : nextSwag
          ? params.staffEmail
          : null;

    const nextName = params.full_name !== undefined ? params.full_name.trim() : existing.full_name;
    const nextCat = params.role_category ?? existing.role_category;
    const nextInst = params.institution !== undefined ? params.institution.trim() : existing.institution;
    const nextShirt = params.shirt_size !== undefined ? params.shirt_size.trim() : existing.shirt_size;

    db.prepare(
      `UPDATE participants
       SET full_name = ?, role_category = ?, institution = ?, shirt_size = ?,
           checkin_status = ?, checkin_timestamp = ?, checked_in_by = ?,
           swag_claimed = ?, swag_claimed_at = ?, swag_claimed_by = ?,
           updated_at = ?
       WHERE participant_id = ?`
    ).run(
      nextName,
      nextCat,
      nextInst,
      nextShirt,
      nextCheckin ? 1 : 0,
      nextCheckinTs,
      nextCheckedInBy,
      nextSwag ? 1 : 0,
      nextSwagTs,
      nextSwagBy,
      now,
      existing.participant_id
    );

    insertLog({
      participant_id: existing.participant_id,
      participant_name: nextName,
      action: 'ADMIN_UPDATE',
      staff_email: params.staffEmail,
      source: 'ONLINE',
      note: `Status: ${nextCheckin ? 'Hadir' : 'Belum Hadir'}, Swag: ${nextSwag ? 'Diambil' : 'Belum'}`,
      timestamp: now,
    });

    return getParticipantByIdOrEmail(existing.participant_id);
  });
}

export function deleteParticipantById(participantId: string): boolean {
  const res = db.prepare('DELETE FROM participants WHERE participant_id = ?').run(participantId);
  return res.changes > 0;
}

export function clearAllParticipants(): number {
  return withTransaction(() => {
    const res = db.prepare('DELETE FROM participants').run();
    db.prepare('DELETE FROM checkin_logs').run();
    db.prepare('DELETE FROM processed_sync_actions').run();
    return Number(res.changes);
  });
}

export function getDashboardStats(): DashboardStats {
  const totals = db
    .prepare(
      `SELECT
        COUNT(*) AS total_registered,
        COALESCE(SUM(CASE WHEN checkin_status = 1 THEN 1 ELSE 0 END), 0) AS total_checked_in,
        COALESCE(SUM(CASE WHEN swag_claimed = 1 THEN 1 ELSE 0 END), 0) AS total_swag_claimed,
        COALESCE(SUM(CASE WHEN role_category = 'Walk-In' THEN 1 ELSE 0 END), 0) AS total_walkin
       FROM participants`
    )
    .get() as {
      total_registered: number;
      total_checked_in: number;
      total_swag_claimed: number;
      total_walkin: number;
    };

  const catRows = db
    .prepare(
      `SELECT role_category AS category, COUNT(*) AS total,
       COALESCE(SUM(CASE WHEN checkin_status = 1 THEN 1 ELSE 0 END), 0) AS checked_in
       FROM participants
       GROUP BY role_category`
    )
    .all() as Array<{ category: RoleCategory; total: number; checked_in: number }>;

  const catMap = new Map(catRows.map((c) => [c.category, c]));
  const by_category = ROLE_CATEGORIES.map((category) => {
    const entry = catMap.get(category);
    return {
      category,
      total: entry?.total ?? 0,
      checked_in: entry?.checked_in ?? 0,
    };
  });

  const checkinTimestamps = db
    .prepare('SELECT checkin_timestamp FROM participants WHERE checkin_status = 1 AND checkin_timestamp IS NOT NULL')
    .all() as Array<{ checkin_timestamp: string }>;

  const hourCounts = new Map<string, number>();
  for (const row of checkinTimestamps) {
    const d = new Date(row.checkin_timestamp);
    if (!Number.isNaN(d.getTime())) {
      const hh = String(d.getHours()).padStart(2, '0');
      const label = `${hh}:00`;
      hourCounts.set(label, (hourCounts.get(label) ?? 0) + 1);
    }
  }

  const hourly_checkins = Array.from(hourCounts.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([hour, count]) => ({ hour, count }));

  const recent_logs = db
    .prepare('SELECT * FROM checkin_logs ORDER BY created_at DESC LIMIT 25')
    .all() as unknown as CheckInLog[];

  const pct =
    totals.total_registered > 0
      ? Math.round((totals.total_checked_in / totals.total_registered) * 1000) / 10
      : 0;

  return {
    total_registered: totals.total_registered,
    total_checked_in: totals.total_checked_in,
    checkin_percentage: pct,
    total_swag_claimed: totals.total_swag_claimed,
    total_walkin: totals.total_walkin,
    by_category,
    hourly_checkins,
    recent_logs,
  };
}

export function processOfflineSyncBatch(
  actions: OfflineAction[],
  staffEmail: string
): SyncActionResult[] {
  const results: SyncActionResult[] = [];
  const checkProcessed = db.prepare('SELECT result_json FROM processed_sync_actions WHERE action_id = ?');
  const markProcessed = db.prepare(
    'INSERT OR IGNORE INTO processed_sync_actions (action_id, result_json, processed_at) VALUES (?, ?, ?)'
  );

  for (const action of actions) {
    const existingProcessed = checkProcessed.get(action.action_id) as { result_json: string } | undefined;
    if (existingProcessed) {
      results.push({
        ...(JSON.parse(existingProcessed.result_json) as SyncActionResult),
        status: 'SKIPPED_DUPLICATE_ACTION',
      });
      continue;
    }

    let result: SyncActionResult;
    if (action.type === 'WALK_IN' && action.payload) {
      const res = registerWalkIn({
        participant_id: action.participant_id,
        full_name: action.payload.full_name ?? 'Peserta Walk-In',
        email: action.payload.email ?? `${action.participant_id.toLowerCase()}@walkin.local`,
        institution: action.payload.institution,
        shirt_size: action.payload.shirt_size,
        auto_checkin: action.payload.auto_checkin ?? true,
        staffEmail,
        source: 'OFFLINE_SYNC',
        timestamp: action.client_timestamp,
      });
      if (res.ok) {
        result = {
          action_id: action.action_id,
          type: action.type,
          participant_id: res.participant.participant_id,
          status: 'APPLIED',
          message: 'Walk-In offline berhasil disinkronkan.',
          participant: res.participant,
        };
      } else {
        result = {
          action_id: action.action_id,
          type: action.type,
          participant_id: action.participant_id,
          status: 'DUPLICATE_EMAIL',
          message: res.message,
          participant: res.existing ?? null,
        };
      }
    } else if (action.type === 'CHECK_IN') {
      const res = performCheckIn({
        identifier: action.participant_id,
        staffEmail,
        source: 'OFFLINE_SYNC',
        timestamp: action.client_timestamp,
      });
      result = {
        action_id: action.action_id,
        type: action.type,
        participant_id: action.participant_id,
        status:
          res.outcome === 'CHECKED_IN'
            ? 'APPLIED'
            : res.outcome === 'ALREADY_CHECKED_IN'
              ? 'ALREADY_CHECKED_IN'
              : 'NOT_FOUND',
        message: res.message,
        participant: res.participant,
      };
    } else if (action.type === 'CLAIM_SWAG') {
      const res = claimSwag({
        participantId: action.participant_id,
        staffEmail,
        source: 'OFFLINE_SYNC',
        timestamp: action.client_timestamp,
      });
      result = {
        action_id: action.action_id,
        type: action.type,
        participant_id: action.participant_id,
        status:
          res.outcome === 'CLAIMED'
            ? 'APPLIED'
            : res.outcome === 'ALREADY_CLAIMED'
              ? 'ALREADY_CLAIMED'
              : 'NOT_FOUND',
        message: res.message,
        participant: res.participant,
      };
    } else {
      result = {
        action_id: action.action_id,
        type: action.type,
        participant_id: action.participant_id,
        status: 'NOT_FOUND',
        message: 'Tipe aksi sinkronisasi tidak dikenali.',
      };
    }

    markProcessed.run(action.action_id, JSON.stringify(result), new Date().toISOString());
    results.push(result);
  }

  return results;
}
