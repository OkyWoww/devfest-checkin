import React, { useEffect, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { createStaffApi, deleteStaffApi, fetchStaffListApi } from '../lib/api';
import type { StaffRole, StaffUser } from '../types';

interface StaffManagementViewProps {
  currentUserId: string;
}

export function StaffManagementView({ currentUserId }: StaffManagementViewProps) {
  const [staffList, setStaffList] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>('Staff');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadStaff() {
    setLoading(true);
    try {
      const res = await fetchStaffListApi();
      setStaffList(res.staff);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar panitia.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStaff();
  }, []);

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await createStaffApi({
        full_name: fullName.trim(),
        email: email.trim(),
        role,
        passcode,
      });
      setStaffList((prev) => [...prev, res.staff]);
      setFullName('');
      setEmail('');
      setPasscode('');
      setRole('Staff');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan akun panitia.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteStaff(id: string) {
    setError(null);
    try {
      await deleteStaffApi(id);
      setStaffList((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus akun panitia.');
    }
  }

  return (
    <div className="max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <section className="lg:col-span-5 bg-surface-container border border-surface-border rounded-xl p-5">
        <span className="text-[10px] font-mono text-devfest-green uppercase tracking-widest block">
          OTORITAS PETUGAS
        </span>
        <h2 className="font-display text-base font-bold text-white mt-0.5">
          Tambah Akun Panitia
        </h2>
        <p className="text-xs text-slate-400 mt-1 mb-4">
          Buat kredensial login khusus untuk meja registrasi agar setiap check-in tercatat atas nama petugas.
        </p>

        <form onSubmit={handleAddStaff} className="space-y-3.5">
          <div>
            <label htmlFor="staff-name" className="block text-[11px] font-mono text-slate-300 uppercase mb-1">
              Nama Panitia
            </label>
            <input
              id="staff-name"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="w-full h-10 px-3 rounded-lg bg-surface-container-high border border-surface-border text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-devfest-green"
            />
          </div>

          <div>
            <label htmlFor="staff-email" className="block text-[11px] font-mono text-slate-300 uppercase mb-1">
              Email Panitia
            </label>
            <input
              id="staff-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="meja1@gdgbogor.org"
              className="w-full h-10 px-3 rounded-lg bg-surface-container-high border border-surface-border text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-devfest-green"
            />
          </div>

          <div>
            <label htmlFor="staff-role" className="block text-[11px] font-mono text-slate-300 uppercase mb-1">
              Hak Akses
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              className="w-full h-10 px-3 rounded-lg bg-surface-container-high border border-surface-border text-sm text-white focus:outline-none focus:border-devfest-green"
            >
              <option value="Staff">Panitia Meja Registrasi (Staff)</option>
              <option value="Admin">Lead Organizer (Admin)</option>
            </select>
          </div>

          <div>
            <label htmlFor="staff-pin" className="block text-[11px] font-mono text-slate-300 uppercase mb-1">
              PIN / Password Sesi (min. 4 karakter)
            </label>
            <input
              id="staff-pin"
              type="password"
              required
              minLength={4}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Masukkan PIN meja registrasi"
              className="w-full h-10 px-3 rounded-lg bg-surface-container-high border border-surface-border text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-devfest-green"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="p-2.5 bg-devfest-red/10 border border-devfest-red/30 rounded-lg text-xs text-devfest-red"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-10 px-4 rounded-lg bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-50 text-black text-xs font-mono font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            {submitting ? 'MENYIMPAN...' : 'SIMPAN AKUN PANITIA'}
          </button>
        </form>
      </section>

      <section className="lg:col-span-7 bg-surface-container border border-surface-border rounded-xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-surface-border flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-white">Daftar Akun Panitia Aktif</h3>
          <span className="font-mono text-xs text-devfest-green tabular-nums">{staffList.length} akun</span>
        </div>

        {loading ? (
          <div className="p-5 space-y-2.5">
            <div className="h-10 bg-surface-container-high rounded animate-pulse" />
            <div className="h-10 bg-surface-container-high rounded animate-pulse" />
          </div>
        ) : (
          <div className="divide-y divide-surface-border">
            {staffList.map((s) => (
              <div key={s.id} className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-white truncate">{s.full_name}</p>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded uppercase ${
                        s.role === 'Admin'
                          ? 'bg-devfest-amber/15 text-devfest-amber'
                          : 'bg-devfest-blue/15 text-devfest-blue'
                      }`}
                    >
                      {s.role}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-400 truncate mt-0.5">{s.email}</p>
                </div>
                {s.id !== currentUserId ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteStaff(s.id)}
                    aria-label={`Hapus akun ${s.full_name}`}
                    className="h-9 w-9 rounded-lg border border-surface-border bg-surface-container-high hover:bg-devfest-red/15 text-slate-400 hover:text-devfest-red inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                  <span className="text-[11px] font-mono text-devfest-green shrink-0">SESI AKTIF</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
