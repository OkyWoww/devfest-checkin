import express from 'express';
import {
  adminUpdateParticipant,
  claimSwag,
  clearAllParticipants,
  countAdmins,
  createStaffUser,
  deleteParticipantById,
  deleteStaffUser,
  getDashboardStats,
  getParticipantByIdOrEmail,
  getStaffByEmail,
  getStaffById,
  importParticipantsBatch,
  listParticipants,
  listStaff,
  performCheckIn,
  processOfflineSyncBatch,
  registerWalkIn,
  withTransaction,
} from './db.ts';
import {
  createSessionToken,
  hashSecret,
  requireAdmin,
  requireAuth,
  safeEqualStrings,
  verifySecret,
} from './auth.ts';
import type { AuthenticatedRequest } from './auth.ts';
import { ROLE_CATEGORIES } from '../src/types.ts';
import type { OfflineAction, RoleCategory, StaffRole } from '../src/types.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getEnvAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() ?? '';
}

export const apiRouter = express.Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

apiRouter.get('/auth/status', (_req, res) => {
  const hasEnvAdminPasscode = getEnvAdminPasscode().length > 0;
  const adminCount = countAdmins();
  res.json({
    needsAdminSetup: !hasEnvAdminPasscode && adminCount === 0,
    hasEnvAdminPasscode,
  });
});

apiRouter.post('/auth/setup-admin', (req, res) => {
  const { full_name, email, passcode } = req.body as {
    full_name?: string;
    email?: string;
    passcode?: string;
  };

  if (!full_name || full_name.trim().length < 2) {
    res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    return;
  }
  if (!email || !EMAIL_RE.test(email.trim())) {
    res.status(400).json({ error: 'Format alamat email tidak valid.' });
    return;
  }
  if (!passcode || passcode.length < 6) {
    res.status(400).json({ error: 'Passcode Admin minimal 6 karakter.' });
    return;
  }

  try {
    const created = withTransaction(() => {
      if (getEnvAdminPasscode().length > 0 || countAdmins() > 0) {
        return null;
      }
      const existing = getStaffByEmail(email);
      if (existing) {
        return null;
      }
      return createStaffUser({
        full_name,
        email,
        role: 'Admin',
        passcode_hash: hashSecret(passcode),
      });
    });

    if (!created) {
      res.status(409).json({ error: 'Akun Admin sudah dikonfigurasi sebelumnya.' });
      return;
    }

    const token = createSessionToken(created);
    res.status(201).json({ token, user: created });
  } catch (err) {
    console.error('setup-admin error:', err);
    res.status(500).json({ error: 'Gagal menyimpan akun Admin.' });
  }
});

apiRouter.post('/auth/login', (req, res) => {
  const { email, passcode } = req.body as { email?: string; passcode?: string };
  if (!email || !EMAIL_RE.test(email.trim()) || !passcode) {
    res.status(400).json({ error: 'Email dan PIN/passcode wajib diisi.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const envPasscode = getEnvAdminPasscode();

  if (envPasscode.length > 0 && safeEqualStrings(passcode, envPasscode)) {
    const existing = getStaffByEmail(normalizedEmail);
    if (existing && existing.role === 'Staff') {
      res.status(401).json({ error: 'Email atau PIN/password salah.' });
      return;
    }
    const adminUser =
      existing ??
      createStaffUser({
        full_name: 'Lead Organizer',
        email: normalizedEmail,
        role: 'Admin',
        passcode_hash: hashSecret(envPasscode),
      });
    const token = createSessionToken({
      id: adminUser.id,
      full_name: adminUser.full_name,
      email: adminUser.email,
      role: 'Admin',
      created_at: adminUser.created_at,
    });
    res.json({
      token,
      user: {
        id: adminUser.id,
        full_name: adminUser.full_name,
        email: adminUser.email,
        role: 'Admin',
        created_at: adminUser.created_at,
      },
    });
    return;
  }

  const staff = getStaffByEmail(normalizedEmail);
  if (!staff || !verifySecret(passcode, staff.passcode_hash)) {
    res.status(401).json({ error: 'Email atau PIN/password salah.' });
    return;
  }

  const safeUser = {
    id: staff.id,
    full_name: staff.full_name,
    email: staff.email,
    role: staff.role,
    created_at: staff.created_at,
  };
  const token = createSessionToken(safeUser);
  res.json({ token, user: safeUser });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.staffUser!;
  res.json({
    user: {
      id: user.sub,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
    },
  });
});

// Staff management (Admin only)
apiRouter.get('/staff', requireAuth, requireAdmin, (_req, res) => {
  res.json({ staff: listStaff() });
});

apiRouter.post('/staff', requireAuth, requireAdmin, (req, res) => {
  const { full_name, email, role, passcode } = req.body as {
    full_name?: string;
    email?: string;
    role?: StaffRole;
    passcode?: string;
  };

  if (!full_name || full_name.trim().length < 2) {
    res.status(400).json({ error: 'Nama panitia minimal 2 karakter.' });
    return;
  }
  if (!email || !EMAIL_RE.test(email.trim())) {
    res.status(400).json({ error: 'Format email panitia tidak valid.' });
    return;
  }
  if (role !== 'Admin' && role !== 'Staff') {
    res.status(400).json({ error: 'Peran harus Admin atau Staff.' });
    return;
  }
  if (!passcode || passcode.length < 4) {
    res.status(400).json({ error: 'PIN/password panitia minimal 4 karakter.' });
    return;
  }

  const existing = getStaffByEmail(email);
  if (existing) {
    res.status(409).json({ error: 'Email panitia sudah terdaftar.' });
    return;
  }

  const created = createStaffUser({
    full_name,
    email,
    role,
    passcode_hash: hashSecret(passcode),
  });
  res.status(201).json({ staff: created });
});

apiRouter.delete('/staff/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const targetId = String(req.params.id ?? '');
  if (targetId === req.staffUser?.sub) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang aktif digunakan.' });
    return;
  }
  const target = getStaffById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Akun panitia tidak ditemukan.' });
    return;
  }
  if (target.role === 'Admin' && countAdmins() <= 1) {
    res.status(400).json({ error: 'Minimal harus terdapat satu akun Admin.' });
    return;
  }
  deleteStaffUser(targetId);
  res.json({ ok: true });
});

// Participants list & search
apiRouter.get('/participants', requireAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
  const status =
    statusRaw === 'checked_in' || statusRaw === 'pending' ? statusRaw : 'all';
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';

  const participants = listParticipants({ q, status, category });
  res.json({ participants });
});

apiRouter.get('/participants/:identifier', requireAuth, (req, res) => {
  const identifier = String(req.params.identifier ?? '');
  const participant = getParticipantByIdOrEmail(identifier);
  if (!participant) {
    res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    return;
  }
  res.json({ participant });
});

// Import master CSV/XLSX rows (Admin only)
apiRouter.post('/participants/import', requireAuth, requireAdmin, (req, res) => {
  const { rows, mode } = req.body as {
    rows?: Array<{
      participant_id?: string;
      full_name?: string;
      email?: string;
      role_category?: string;
      institution?: string;
      shirt_size?: string;
    }>;
    mode?: 'upsert' | 'skip_existing';
  };

  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'Daftar baris peserta kosong.' });
    return;
  }
  if (rows.length > 5000) {
    res.status(400).json({ error: 'Maksimal 5.000 baris per unggahan.' });
    return;
  }

  const sanitizedRows: Array<{
    participant_id: string;
    full_name: string;
    email: string;
    role_category: RoleCategory;
    institution?: string;
    shirt_size?: string;
  }> = [];
  const validationErrors: Array<{ row: number; message: string }> = [];

  rows.forEach((raw, idx) => {
    const pid = String(raw.participant_id ?? '').trim();
    const name = String(raw.full_name ?? '').trim();
    const email = String(raw.email ?? '').trim().toLowerCase();
    const catRaw = String(raw.role_category ?? 'Attendee').trim();
    const matchedCat = ROLE_CATEGORIES.find((c) => c.toLowerCase() === catRaw.toLowerCase());

    if (!pid) {
      validationErrors.push({ row: idx + 1, message: 'ID Tiket / participant_id wajib diisi.' });
      return;
    }
    if (!name) {
      validationErrors.push({ row: idx + 1, message: 'Nama lengkap wajib diisi.' });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      validationErrors.push({ row: idx + 1, message: `Email tidak valid: "${email}".` });
      return;
    }
    if (!matchedCat) {
      validationErrors.push({
        row: idx + 1,
        message: `Kategori "${catRaw}" tidak valid. Gunakan: ${ROLE_CATEGORIES.join(', ')}.`,
      });
      return;
    }

    sanitizedRows.push({
      participant_id: pid,
      full_name: name,
      email,
      role_category: matchedCat,
      institution: String(raw.institution ?? '').trim(),
      shirt_size: String(raw.shirt_size ?? '').trim(),
    });
  });

  const batchResult = importParticipantsBatch({
    rows: sanitizedRows,
    mode: mode === 'skip_existing' ? 'skip_existing' : 'upsert',
  });

  res.json({
    inserted: batchResult.inserted,
    updated: batchResult.updated,
    skipped: batchResult.skipped,
    errors: [...validationErrors, ...batchResult.errors],
  });
});

// Walk-in registration (Staff & Admin)
apiRouter.post('/participants/walkin', requireAuth, (req: AuthenticatedRequest, res) => {
  const { full_name, email, institution, shirt_size, auto_checkin, participant_id } = req.body as {
    full_name?: string;
    email?: string;
    institution?: string;
    shirt_size?: string;
    auto_checkin?: boolean;
    participant_id?: string;
  };

  if (!full_name || full_name.trim().length < 2) {
    res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    return;
  }
  if (!email || !EMAIL_RE.test(email.trim())) {
    res.status(400).json({ error: 'Format email tidak valid.' });
    return;
  }

  const result = registerWalkIn({
    participant_id,
    full_name,
    email,
    institution,
    shirt_size,
    auto_checkin: auto_checkin !== false,
    staffEmail: req.staffUser!.email,
    source: 'ONLINE',
  });

  if (!result.ok) {
    res.status(409).json({
      error: result.message,
      code: result.code,
      existing: result.existing,
    });
    return;
  }

  res.status(201).json({ participant: result.participant });
});

// Atomic Check-In endpoint (Staff & Admin)
apiRouter.post('/checkin', requireAuth, (req: AuthenticatedRequest, res) => {
  const { identifier } = req.body as { identifier?: string };
  if (!identifier || !identifier.trim()) {
    res.status(400).json({ error: 'ID peserta atau email wajib diisi.' });
    return;
  }

  // Support either raw participant_id string or JSON payload {"participant_id":"..."} from external QR generators
  let resolvedIdentifier = identifier.trim();
  if (resolvedIdentifier.startsWith('{')) {
    try {
      const parsed = JSON.parse(resolvedIdentifier) as { participant_id?: string; id?: string; email?: string };
      resolvedIdentifier = (parsed.participant_id ?? parsed.id ?? parsed.email ?? resolvedIdentifier).trim();
    } catch {
      // keep raw string
    }
  }

  const result = performCheckIn({
    identifier: resolvedIdentifier,
    staffEmail: req.staffUser!.email,
    source: 'ONLINE',
  });

  if (result.outcome === 'NOT_FOUND') {
    res.status(404).json(result);
    return;
  }
  if (result.outcome === 'ALREADY_CHECKED_IN') {
    res.status(409).json(result);
    return;
  }
  res.json(result);
});

// Atomic Swag/Starter Kit Claim (Staff & Admin)
apiRouter.post('/participants/:id/swag', requireAuth, (req: AuthenticatedRequest, res) => {
  const participantId = String(req.params.id ?? '');
  const result = claimSwag({
    participantId,
    staffEmail: req.staffUser!.email,
    source: 'ONLINE',
  });

  if (result.outcome === 'NOT_FOUND') {
    res.status(404).json(result);
    return;
  }
  if (result.outcome === 'ALREADY_CLAIMED') {
    res.status(409).json(result);
    return;
  }
  res.json(result);
});

// Admin participant edit/override/delete
apiRouter.patch('/admin/participants/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const participantId = String(req.params.id ?? '');
  const { checkin_status, swag_claimed, role_category, full_name, institution, shirt_size } = req.body as {
    checkin_status?: boolean;
    swag_claimed?: boolean;
    role_category?: RoleCategory;
    full_name?: string;
    institution?: string;
    shirt_size?: string;
  };

  if (role_category !== undefined && !ROLE_CATEGORIES.includes(role_category)) {
    res.status(400).json({ error: 'Kategori peserta tidak valid.' });
    return;
  }

  const updated = adminUpdateParticipant({
    participantId,
    checkin_status,
    swag_claimed,
    role_category,
    full_name,
    institution,
    shirt_size,
    staffEmail: req.staffUser!.email,
  });

  if (!updated) {
    res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    return;
  }
  res.json({ participant: updated });
});

apiRouter.delete('/admin/participants/:id', requireAuth, requireAdmin, (req, res) => {
  const deleted = deleteParticipantById(String(req.params.id ?? ''));
  if (!deleted) {
    res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

apiRouter.delete('/admin/participants', requireAuth, requireAdmin, (_req, res) => {
  const count = clearAllParticipants();
  res.json({ ok: true, deleted_count: count });
});

// Offline queue sync endpoint
apiRouter.post('/sync', requireAuth, (req: AuthenticatedRequest, res) => {
  const { actions } = req.body as { actions?: OfflineAction[] };
  if (!Array.isArray(actions)) {
    res.status(400).json({ error: 'Payload actions harus berupa array.' });
    return;
  }
  if (actions.length > 500) {
    res.status(400).json({ error: 'Maksimal 500 aksi per batch sinkronisasi.' });
    return;
  }
  const results = processOfflineSyncBatch(actions, req.staffUser!.email);
  res.json({ results });
});

// Dashboard stats & report data
apiRouter.get('/stats', requireAuth, (_req, res) => {
  res.json({ stats: getDashboardStats() });
});

apiRouter.get('/export', requireAuth, (_req, res) => {
  const participants = listParticipants();
  res.json({
    exported_at: new Date().toISOString(),
    participants,
  });
});
