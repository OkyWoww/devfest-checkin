import express from 'express';
import {
  adminUpdateParticipant,
  claimSwag,
  countAdmins,
  createStaffUser,
  getDashboardStats,
  getParticipantByIdOrEmail,
  getStaffByEmail,
  importParticipantsBatch,
  listParticipants,
  performCheckIn,
  processOfflineSyncBatch,
  registerWalkIn,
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
import type { OfflineAction, Participant, RoleCategory } from '../src/types.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toV1Participant(p: Participant) {
  return {
    id: p.participant_id,
    qr_code_data: p.participant_id,
    full_name: p.full_name,
    email: p.email,
    institution: p.institution || undefined,
    role: p.role_category,
    tshirt_size: p.shirt_size || undefined,
    is_checked_in: p.checkin_status,
    checked_in_at: p.checkin_timestamp ?? undefined,
    checked_in_by: p.checked_in_by ?? undefined,
    is_swag_claimed: p.swag_claimed,
    swag_claimed_at: p.swag_claimed_at ?? undefined,
    synced: true,
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const v1Router = express.Router();

// POST /api/v1/auth/login
v1Router.post('/auth/login', (req, res) => {
  const { pin, passcode, email } = req.body as {
    pin?: string;
    passcode?: string;
    email?: string;
  };
  const secretInput = (passcode ?? pin ?? '').trim();
  const normalizedEmail = (email ?? '').trim().toLowerCase();

  if (!secretInput) {
    res.status(400).json({ success: false, message: 'Email dan PIN/passcode wajib diisi.' });
    return;
  }

  const envSecret = (process.env.ADMIN_PASSCODE ?? process.env.ADMIN_PIN ?? '').trim();
  if (envSecret.length > 0 && safeEqualStrings(secretInput, envSecret)) {
    const loginEmail = EMAIL_RE.test(normalizedEmail) ? normalizedEmail : 'organizer@gdgbogor.org';
    const existing = getStaffByEmail(loginEmail);
    if (existing && existing.role === 'Staff') {
      res.status(401).json({ success: false, message: 'PIN panitia salah atau tidak memiliki akses!' });
      return;
    }
    const adminUser =
      existing ??
      createStaffUser({
        full_name: 'Lead Organizer',
        email: loginEmail,
        role: 'Admin',
        passcode_hash: hashSecret(envSecret),
      });
    const token = createSessionToken({
      id: adminUser.id,
      full_name: adminUser.full_name,
      email: adminUser.email,
      role: 'Admin',
      created_at: adminUser.created_at,
    });
    res.status(200).json({
      success: true,
      message: 'Autentikasi panitia berhasil',
      token,
      user: {
        id: adminUser.id,
        name: adminUser.full_name,
        email: adminUser.email,
        role: adminUser.role,
        permissions: ['SCAN', 'WALK_IN', 'SWAG_CLAIM', 'EXPORT', 'IMPORT'],
      },
    });
    return;
  }

  if (!EMAIL_RE.test(normalizedEmail)) {
    const hint =
      countAdmins() === 0 && envSecret.length === 0
        ? 'Akun Admin belum diklaim. Silakan klaim akun Admin terlebih dahulu.'
        : 'Email dan PIN panitia wajib diisi dengan benar.';
    res.status(401).json({ success: false, message: hint });
    return;
  }

  const staff = getStaffByEmail(normalizedEmail);
  if (!staff || !verifySecret(secretInput, staff.passcode_hash)) {
    res.status(401).json({
      success: false,
      message: 'PIN panitia salah atau tidak memiliki akses!',
    });
    return;
  }

  const token = createSessionToken({
    id: staff.id,
    full_name: staff.full_name,
    email: staff.email,
    role: staff.role,
    created_at: staff.created_at,
  });

  res.status(200).json({
    success: true,
    message: 'Autentikasi panitia berhasil',
    token,
    user: {
      id: staff.id,
      name: staff.full_name,
      email: staff.email,
      role: staff.role,
      permissions:
        staff.role === 'Admin'
          ? ['SCAN', 'WALK_IN', 'SWAG_CLAIM', 'EXPORT', 'IMPORT']
          : ['SCAN', 'WALK_IN', 'SWAG_CLAIM', 'EXPORT'],
    },
  });
});

// GET /api/v1/participants
v1Router.get('/participants', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
  const status =
    statusRaw === 'attended'
      ? 'checked_in'
      : statusRaw === 'not_attended'
        ? 'pending'
        : 'all';

  const pageNum = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limitNum = Math.min(500, Math.max(1, Number(req.query.limit ?? 50) || 50));

  const results = listParticipants({ q: search, status });
  const total = results.length;
  const paginated = results
    .slice((pageNum - 1) * limitNum, pageNum * limitNum)
    .map(toV1Participant);

  res.status(200).json({
    success: true,
    total,
    page: pageNum,
    limit: limitNum,
    attended_count: results.filter((p) => p.checkin_status).length,
    data: paginated,
  });
});

// POST /api/v1/participants/check-in
v1Router.post('/participants/check-in', requireAuth, (req: AuthenticatedRequest, res) => {
  const { qr_payload } = req.body as { qr_payload?: string };
  if (!qr_payload || !String(qr_payload).trim()) {
    res.status(400).json({ success: false, message: 'qr_payload wajib diisi!' });
    return;
  }

  let identifier = String(qr_payload).trim();
  if (identifier.startsWith('{')) {
    try {
      const parsed = JSON.parse(identifier) as { participant_id?: string; id?: string; email?: string };
      identifier = (parsed.participant_id ?? parsed.id ?? parsed.email ?? identifier).trim();
    } catch {
      // keep raw
    }
  }

  const result = performCheckIn({
    identifier,
    staffEmail: req.staffUser!.email,
    source: 'ONLINE',
  });

  if (result.outcome === 'NOT_FOUND' || !result.participant) {
    res.status(404).json({
      success: false,
      already_checked_in: false,
      message: 'Data tiket atau peserta tidak ditemukan dalam sistem.',
    });
    return;
  }

  if (result.outcome === 'ALREADY_CHECKED_IN') {
    res.status(409).json({
      success: false,
      already_checked_in: true,
      message: result.message,
      participant: toV1Participant(result.participant),
    });
    return;
  }

  res.status(200).json({
    success: true,
    already_checked_in: false,
    message: 'Check-in berhasil!',
    participant: toV1Participant(result.participant),
  });
});

// PATCH /api/v1/participants/swag-toggle
v1Router.patch('/participants/swag-toggle', requireAuth, (req: AuthenticatedRequest, res) => {
  const { participant_id, is_claimed } = req.body as {
    participant_id?: string;
    is_claimed?: boolean;
  };

  if (!participant_id) {
    res.status(400).json({ success: false, message: 'participant_id wajib diisi!' });
    return;
  }

  const existing = getParticipantByIdOrEmail(participant_id);
  if (!existing) {
    res.status(404).json({ success: false, message: 'Peserta tidak ditemukan!' });
    return;
  }

  const nextStatus = typeof is_claimed === 'boolean' ? is_claimed : !existing.swag_claimed;

  if (nextStatus) {
    const claimRes = claimSwag({
      participantId: existing.participant_id,
      staffEmail: req.staffUser!.email,
      source: 'ONLINE',
    });
    if (claimRes.outcome === 'ALREADY_CLAIMED' && claimRes.participant) {
      res.status(409).json({
        success: false,
        message: claimRes.message,
        participant_id: existing.participant_id,
        is_swag_claimed: true,
        participant: toV1Participant(claimRes.participant),
      });
      return;
    }
    res.status(200).json({
      success: true,
      participant_id: existing.participant_id,
      is_swag_claimed: true,
      participant: claimRes.participant ? toV1Participant(claimRes.participant) : null,
    });
    return;
  }

  if (req.staffUser!.role !== 'Admin') {
    res.status(403).json({
      success: false,
      message: 'Pembatalan status swag hanya dapat dilakukan oleh Lead Organizer / Admin.',
    });
    return;
  }

  const updated = adminUpdateParticipant({
    participantId: existing.participant_id,
    swag_claimed: false,
    staffEmail: req.staffUser!.email,
  });

  res.status(200).json({
    success: true,
    participant_id: existing.participant_id,
    is_swag_claimed: Boolean(updated?.swag_claimed),
    participant: updated ? toV1Participant(updated) : null,
  });
});

// POST /api/v1/participants/walk-in
v1Router.post('/participants/walk-in', requireAuth, (req: AuthenticatedRequest, res) => {
  const { full_name, email, institution, tshirt_size, auto_checkin } = req.body as {
    full_name?: string;
    email?: string;
    institution?: string;
    tshirt_size?: string;
    auto_checkin?: boolean;
  };

  if (!full_name || !email || !EMAIL_RE.test(email.trim())) {
    res.status(400).json({
      success: false,
      message: 'Nama lengkap dan format email valid wajib diisi untuk registrasi walk-in!',
    });
    return;
  }

  const result = registerWalkIn({
    full_name,
    email,
    institution,
    shirt_size: tshirt_size,
    auto_checkin: auto_checkin !== false,
    staffEmail: req.staffUser!.email,
    source: 'ONLINE',
  });

  if (!result.ok) {
    res.status(409).json({
      success: false,
      message: result.message,
      participant: result.existing ? toV1Participant(result.existing) : undefined,
    });
    return;
  }

  res.status(201).json({
    success: true,
    message: 'Peserta walk-in berhasil didaftarkan dan badge diterbitkan.',
    participant: toV1Participant(result.participant),
  });
});

// GET /api/v1/dashboard/metrics
v1Router.get('/dashboard/metrics', requireAuth, (_req, res) => {
  const stats = getDashboardStats();
  const maxHourCount = Math.max(1, ...stats.hourly_checkins.map((h) => h.count));

  const hourly_distribution = stats.hourly_checkins.map((h) => ({
    hour: h.hour,
    count: h.count,
    height: `${Math.max(10, Math.round((h.count / maxHourCount) * 100))}%`,
    highlight: h.count === maxHourCount && h.count > 0,
  }));

  const role_breakdown = stats.by_category
    .filter((c) => c.checked_in > 0)
    .map((c) => ({
      role: c.category,
      count: c.checked_in,
      percentage:
        stats.total_checked_in > 0
          ? Number(((c.checked_in / stats.total_checked_in) * 100).toFixed(1))
          : 0,
    }));

  res.status(200).json({
    success: true,
    server_time:
      new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
    data: {
      total_registered: stats.total_registered,
      total_attended: stats.total_checked_in,
      attendance_percentage: stats.checkin_percentage,
      swag_distributed: stats.total_swag_claimed,
      hourly_distribution,
      role_breakdown,
    },
  });
});

// POST /api/v1/sync/batch
v1Router.post('/sync/batch', requireAuth, (req: AuthenticatedRequest, res) => {
  const { transactions } = req.body as {
    transactions?: Array<{
      id: string;
      type: 'CHECK_IN' | 'SWAG_CLAIM' | 'WALK_IN';
      payload: Record<string, unknown>;
      timestamp: string;
    }>;
  };

  if (!Array.isArray(transactions) || transactions.length === 0) {
    res.status(400).json({ success: false, message: 'transactions array is required!' });
    return;
  }

  const actions: OfflineAction[] = transactions.slice(0, 500).map((tx) => {
    if (tx.type === 'CHECK_IN') {
      return {
        action_id: tx.id,
        type: 'CHECK_IN',
        participant_id: String(tx.payload.participant_id ?? tx.payload.qr_payload ?? ''),
        client_timestamp: tx.timestamp || new Date().toISOString(),
      };
    }
    if (tx.type === 'SWAG_CLAIM') {
      return {
        action_id: tx.id,
        type: 'CLAIM_SWAG',
        participant_id: String(tx.payload.participant_id ?? ''),
        client_timestamp: tx.timestamp || new Date().toISOString(),
      };
    }
    return {
      action_id: tx.id,
      type: 'WALK_IN',
      participant_id: String(tx.payload.id ?? ''),
      client_timestamp: tx.timestamp || new Date().toISOString(),
      payload: {
        full_name: String(tx.payload.full_name ?? ''),
        email: String(tx.payload.email ?? ''),
        institution: tx.payload.institution ? String(tx.payload.institution) : undefined,
        shirt_size: tx.payload.tshirt_size ? String(tx.payload.tshirt_size) : undefined,
        auto_checkin: tx.payload.is_checked_in !== false,
      },
    };
  });

  const results = processOfflineSyncBatch(actions, req.staffUser!.email);
  const syncedCount = results.filter((r) => r.status === 'APPLIED').length;
  const conflicts = results
    .filter((r) => r.status !== 'APPLIED' && r.status !== 'SKIPPED_DUPLICATE_ACTION')
    .map((r) => ({ id: r.participant_id, reason: r.message }));

  res.status(200).json({
    success: true,
    synced_count: syncedCount,
    conflicts_count: conflicts.length,
    conflicts,
    server_time: new Date().toISOString(),
  });
});

// GET /api/v1/export/report
v1Router.get('/export/report', requireAuth, (_req, res) => {
  const participants = listParticipants();

  const headers = [
    'ID Tiket',
    'Nama Lengkap',
    'Email',
    'Institusi',
    'Peran',
    'Ukuran Kaus',
    'Status Hadir',
    'Waktu Hadir',
    'Petugas Scan',
    'Status Swag',
    'Waktu Ambil Swag',
  ];

  const rows = participants.map((p) => [
    escapeCsvCell(p.participant_id),
    escapeCsvCell(p.full_name),
    escapeCsvCell(p.email),
    escapeCsvCell(p.institution || '-'),
    escapeCsvCell(p.role_category),
    escapeCsvCell(p.shirt_size || '-'),
    escapeCsvCell(p.checkin_status ? 'HADIR' : 'BELUM HADIR'),
    escapeCsvCell(p.checkin_timestamp || '-'),
    escapeCsvCell(p.checked_in_by || '-'),
    escapeCsvCell(p.swag_claimed ? 'SUDAH AMBIL' : 'BELUM'),
    escapeCsvCell(p.swag_claimed_at || '-'),
  ]);

  const csvContent = `\uFEFF${[headers.join(','), ...rows.map((r) => r.join(','))].join('\n')}`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="devfest-bogor-kehadiran-${Date.now()}.csv"`
  );
  res.status(200).send(csvContent);
});

// POST /api/v1/export/import-master
v1Router.post('/export/import-master', requireAuth, requireAdmin, (req, res) => {
  const { participants = [] } = req.body as {
    participants?: Array<{
      id?: string;
      participant_id?: string;
      full_name?: string;
      email?: string;
      institution?: string;
      role?: string;
      role_category?: string;
      tshirt_size?: string;
      shirt_size?: string;
    }>;
  };

  if (!Array.isArray(participants) || participants.length === 0) {
    res.status(400).json({
      success: false,
      message: 'Payload participants array wajib disertakan!',
    });
    return;
  }

  const sanitized: Array<{
    participant_id: string;
    full_name: string;
    email: string;
    role_category: RoleCategory;
    institution?: string;
    shirt_size?: string;
  }> = [];

  for (const item of participants.slice(0, 5000)) {
    const pid = String(item.participant_id ?? item.id ?? '').trim();
    const name = String(item.full_name ?? '').trim();
    const email = String(item.email ?? '').trim().toLowerCase();
    const roleRaw = String(item.role_category ?? item.role ?? 'Attendee').trim();
    const matchedRole =
      ROLE_CATEGORIES.find((r) => r.toLowerCase() === roleRaw.toLowerCase()) ?? 'Attendee';

    if (pid && name && EMAIL_RE.test(email)) {
      sanitized.push({
        participant_id: pid,
        full_name: name,
        email,
        role_category: matchedRole,
        institution: item.institution ? String(item.institution).trim() : '',
        shirt_size: String(item.shirt_size ?? item.tshirt_size ?? '').trim(),
      });
    }
  }

  if (sanitized.length === 0) {
    res.status(400).json({
      success: false,
      message: 'Tidak ada baris peserta valid (wajib id, full_name, dan email valid).',
    });
    return;
  }

  const batchRes = importParticipantsBatch({ rows: sanitized, mode: 'upsert' });
  res.status(201).json({
    success: true,
    message: `Berhasil mengimpor ${batchRes.inserted + batchRes.updated} data peserta master CSV!`,
    inserted: batchRes.inserted,
    updated: batchRes.updated,
    errors: batchRes.errors,
    total_in_db: listParticipants().length,
  });
});
