import React, { useMemo, useState } from 'react';
import {
  CheckCircle,
  Clock,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { ROLE_CATEGORIES } from '../types';
import type { CheckInResult, Participant, StaffRole } from '../types';

interface ParticipantListViewProps {
  participants: Participant[];
  userRole: StaffRole;
  loading: boolean;
  onCheckIn: (identifier: string) => Promise<CheckInResult>;
  onClaimSwag: (participantId: string) => Promise<void>;
  onAdminUpdate: (
    participantId: string,
    payload: { checkin_status?: boolean; swag_claimed?: boolean }
  ) => Promise<void>;
  onAdminDelete: (participantId: string) => Promise<void>;
  onShowQrTicket: (participant: Participant) => void;
  onNavigate: (tab: 'import' | 'walkin') => void;
}

export function ParticipantListView({
  participants,
  userRole,
  loading,
  onCheckIn,
  onClaimSwag,
  onAdminUpdate,
  onAdminDelete,
  onShowQrTicket,
  onNavigate,
}: ParticipantListViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked_in' | 'pending'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const attendedCount = useMemo(
    () => participants.filter((p) => p.checkin_status).length,
    [participants]
  );
  const notAttendedCount = participants.length - attendedCount;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return participants.filter((p) => {
      if (statusFilter === 'checked_in' && !p.checkin_status) return false;
      if (statusFilter === 'pending' && p.checkin_status) return false;
      if (categoryFilter !== 'all' && p.role_category !== categoryFilter) return false;
      if (q) {
        return (
          p.full_name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          p.participant_id.toLowerCase().includes(q) ||
          p.institution.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [participants, query, statusFilter, categoryFilter]);

  async function handleQuickCheckIn(p: Participant) {
    setBusyId(p.participant_id);
    setFeedback(null);
    try {
      const res = await onCheckIn(p.participant_id);
      if (res.outcome === 'CHECKED_IN') {
        setFeedback({ type: 'ok', text: `${p.full_name} berhasil check-in.` });
      } else if (res.outcome === 'ALREADY_CHECKED_IN') {
        setFeedback({ type: 'warn', text: `${p.full_name} sudah check-in sebelumnya.` });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal check-in.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSwagToggle(p: Participant) {
    if (p.swag_claimed && userRole !== 'Admin') return;
    setBusyId(p.participant_id);
    setFeedback(null);
    try {
      if (!p.swag_claimed) {
        await onClaimSwag(p.participant_id);
        setFeedback({ type: 'ok', text: `Swag kit untuk ${p.full_name} dicatat.` });
      } else {
        await onAdminUpdate(p.participant_id, { swag_claimed: false });
        setFeedback({ type: 'ok', text: `Status swag ${p.full_name} dibatalkan.` });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal memperbarui swag.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleRevert(p: Participant) {
    setBusyId(p.participant_id);
    setFeedback(null);
    try {
      await onAdminUpdate(p.participant_id, { checkin_status: !p.checkin_status });
      setFeedback({ type: 'ok', text: `Status kehadiran ${p.full_name} diperbarui.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal memperbarui status.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(participantId: string) {
    setBusyId(participantId);
    setFeedback(null);
    try {
      await onAdminDelete(participantId);
      setConfirmDeleteId(null);
      setFeedback({ type: 'ok', text: 'Data peserta dihapus.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menghapus peserta.' });
    } finally {
      setBusyId(null);
    }
  }

  if (loading && participants.length === 0) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-24 bg-surface-container border border-surface-border rounded-xl animate-pulse" />
        ))}
      </div>
    );
  }

  if (participants.length === 0) {
    return (
      <div className="bg-surface-container border border-surface-border rounded-2xl p-8 text-center max-w-xl mx-auto">
        <h2 className="font-display font-bold text-lg text-white">Belum Ada Data Peserta</h2>
        <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
          {userRole === 'Admin'
            ? 'Unggah daftar peserta dari berkas CSV/XLSX untuk mulai memvalidasi kehadiran, atau tambahkan peserta walk-in.'
            : 'Master data peserta belum diunggah oleh Lead Organizer. Anda dapat mencatat peserta walk-in jika diperlukan.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {userRole === 'Admin' && (
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="h-10 px-4 rounded-xl bg-devfest-green text-black font-mono font-bold text-xs inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              IMPOR CSV / XLSX
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('walkin')}
            className="h-10 px-4 rounded-xl border border-surface-border bg-surface-container-high text-slate-200 font-mono text-xs inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            TAMBAH WALK-IN
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search + Horizontal Filter Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama, email, atau ID tiket (min. 3 karakter)..."
            aria-label="Cari daftar peserta"
            className="w-full h-11 bg-surface-container border border-surface-border rounded-xl pl-10 pr-4 text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-2 overflow-x-auto text-xs font-mono">
            {(
              [
                ['all', `SEMUA (${participants.length})`],
                ['checked_in', `HADIR (${attendedCount})`],
                ['pending', `BELUM HADIR (${notAttendedCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`h-10 px-3 rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                  statusFilter === key
                    ? 'bg-devfest-green text-black font-bold border-devfest-green'
                    : 'bg-surface-container text-slate-300 border-surface-border hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter kategori peserta"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 px-3 rounded-lg border border-surface-border bg-surface-container text-xs font-mono text-slate-200 focus:outline-none focus:border-devfest-green"
          >
            <option value="all">SEMUA PERAN</option>
            {ROLE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat.toUpperCase()}
              </option>
            ))}
          </select>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-xl border text-xs font-mono ${
            feedback.type === 'ok'
              ? 'bg-devfest-green/10 border-devfest-green/40 text-devfest-green'
              : feedback.type === 'warn'
                ? 'bg-devfest-amber/10 border-devfest-amber/40 text-devfest-amber'
                : 'bg-devfest-red/10 border-devfest-red/40 text-devfest-red'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex justify-between items-center text-[11px] font-mono text-slate-400 px-1">
        <span>MENAMPILKAN {filtered.length} PESERTA</span>
        <span className="text-devfest-green">TERSIMPAN · SQLITE & CACHE</span>
      </div>

      {/* Stitch Participant Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-surface-container border border-surface-border rounded-xl p-10 text-center text-sm font-mono text-slate-400">
          Tidak ada peserta yang cocok dengan filter saat ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((p) => {
            const isBusy = busyId === p.participant_id;
            const ts = p.checkin_timestamp
              ? new Date(p.checkin_timestamp).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                }) + ' WIB'
              : null;

            const roleColor =
              p.role_category === 'Speaker'
                ? 'text-devfest-blue'
                : p.role_category === 'Organizer'
                  ? 'text-devfest-green'
                  : p.role_category === 'Walk-In'
                    ? 'text-devfest-amber'
                    : 'text-slate-300';

            return (
              <div
                key={p.participant_id}
                className="bg-surface-container border border-surface-border rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onShowQrTicket(p)}
                      className="font-display font-bold text-white hover:text-devfest-green text-base leading-tight text-left truncate max-w-full cursor-pointer"
                    >
                      {p.full_name}
                    </button>
                    <p className="text-xs text-slate-400 mt-1 truncate">
                      {p.institution || 'Umum'} · <span className="font-mono text-[11px]">{p.email}</span>
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 mt-1 tabular-nums">
                      {p.participant_id}
                      {p.shirt_size ? ` · Kaus ${p.shirt_size}` : ''}
                    </p>
                  </div>

                  <span className={`font-mono text-[11px] font-bold uppercase shrink-0 ${roleColor}`}>
                    {p.role_category}
                  </span>
                </div>

                <div className="pt-2.5 border-t border-surface-border/70 flex items-center justify-between gap-2">
                  {p.checkin_status ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-devfest-green tabular-nums">
                      <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>HADIR · {ts}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>BELUM HADIR</span>
                    </span>
                  )}

                  <label
                    className={`flex items-center gap-2 text-xs font-mono select-none ${
                      p.swag_claimed && userRole !== 'Admin'
                        ? 'text-devfest-green cursor-default'
                        : 'text-slate-300 cursor-pointer'
                    }`}
                  >
                    <span>SWAG KIT</span>
                    <input
                      type="checkbox"
                      disabled={isBusy || (p.swag_claimed && userRole !== 'Admin')}
                      checked={p.swag_claimed}
                      onChange={() => void handleSwagToggle(p)}
                      className="w-4 h-4 rounded accent-devfest-green cursor-pointer bg-surface-container-high border-surface-border"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    {!p.checkin_status && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickCheckIn(p)}
                        className="h-8 px-3 rounded-lg bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-50 text-black font-mono font-bold text-[11px] whitespace-nowrap cursor-pointer"
                      >
                        CHECK-IN
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onShowQrTicket(p)}
                      className="h-8 px-2.5 rounded-lg bg-surface-container-high border border-surface-border hover:border-devfest-green text-slate-200 font-mono text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5 text-devfest-green" />
                      <span>QR / Bagikan</span>
                    </button>
                  </div>

                  {userRole === 'Admin' && (
                    <div className="flex items-center gap-1.5">
                      {p.checkin_status && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleRevert(p)}
                          title="Batalkan status check-in (Admin)"
                          aria-label={`Batalkan check-in ${p.full_name}`}
                          className="h-8 w-8 rounded-lg border border-surface-border bg-surface-container-high hover:border-devfest-amber text-slate-400 hover:text-devfest-amber inline-flex items-center justify-center cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {confirmDeleteId === p.participant_id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(p.participant_id)}
                            className="h-8 px-2 rounded-lg bg-devfest-red text-white font-mono text-[11px] font-bold cursor-pointer"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-8 px-2 rounded-lg border border-surface-border text-slate-300 font-mono text-[11px] cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.participant_id)}
                          title="Hapus peserta (Admin)"
                          aria-label={`Hapus ${p.full_name}`}
                          className="h-8 w-8 rounded-lg border border-surface-border bg-surface-container-high hover:border-devfest-red text-slate-400 hover:text-devfest-red inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
