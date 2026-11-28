import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, Terminal, UserCheck } from 'lucide-react';
import { fetchAuthStatus, loginStaff, setInMemoryAuthToken, setupFirstAdmin } from '../lib/api';
import type { StaffUser } from '../types';

interface AuthViewProps {
  onAuthenticated: (user: StaffUser) => void;
}

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [hasEnvAdminPasscode, setHasEnvAdminPasscode] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((res) => {
        if (!active) return;
        setNeedsAdminSetup(res.needsAdminSetup);
        setHasEnvAdminPasscode(res.hasEnvAdminPasscode);
      })
      .catch(() => {
        if (!active) return;
        setError('Tidak dapat terhubung ke server otentikasi. Pastikan server berjalan.');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSetupAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (passcode !== confirmPasscode) {
      setError('Konfirmasi passcode tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await setupFirstAdmin({
        full_name: fullName.trim(),
        email: email.trim(),
        passcode,
      });
      setInMemoryAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun Lead Organizer.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await loginStaff({
        email: email.trim(),
        passcode,
      });
      setInMemoryAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-slate-100 flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto">
        <div className="mb-6 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-surface-container-high border border-surface-border flex items-center justify-center shrink-0">
            <Terminal className="w-6 h-6 text-devfest-green" />
          </div>
          <div>
            <p className="font-mono text-[11px] text-devfest-green uppercase tracking-widest">
              GOOGLE LOUNGE · GDG BOGOR
            </p>
            <h1 className="font-display font-extrabold text-2xl tracking-tight text-white">
              DevFest Bogor
            </h1>
          </div>
        </div>

        <p className="text-sm text-slate-400 mb-6 leading-relaxed">
          {needsAdminSetup
            ? 'Inisialisasi akun Lead Organizer pertama untuk mengamankan data peserta sebelum meja registrasi dibuka.'
            : 'Masuk menggunakan email panitia terdaftar dan PIN/passcode sesi acara.'}
        </p>

        <div className="bg-surface-container border border-surface-border rounded-2xl p-6 sm:p-7">
          {loadingStatus ? (
            <div className="space-y-4 py-4">
              <div className="h-4 w-32 bg-surface-container-high rounded animate-pulse" />
              <div className="h-11 bg-surface-container-high rounded-xl animate-pulse" />
              <div className="h-11 bg-surface-container-high rounded-xl animate-pulse" />
              <div className="h-11 bg-surface-border rounded-xl animate-pulse" />
            </div>
          ) : needsAdminSetup ? (
            <form onSubmit={handleSetupAdmin} className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 bg-devfest-green/10 border border-devfest-green/30 rounded-xl text-xs text-slate-200">
                <ShieldCheck className="w-5 h-5 text-devfest-green shrink-0 mt-0.5" />
                <div>
                  <p className="font-mono font-bold text-devfest-green">KLAIM AKUN LEAD ORGANIZER</p>
                  <p className="text-slate-300 mt-1 leading-relaxed">
                    Formulir ini hanya tampil sekali saat sistem baru dijalankan dan belum memiliki Admin.
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="setup-name" className="block font-mono text-[11px] text-slate-300 uppercase mb-1.5">
                  Nama Lengkap Organizer
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nadia Kusuma"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-high border border-surface-border text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
                />
              </div>

              <div>
                <label htmlFor="setup-email" className="block font-mono text-[11px] text-slate-300 uppercase mb-1.5">
                  Email Panitia / GDG Bogor
                </label>
                <input
                  id="setup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="organizer@gdgbogor.org"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-high border border-surface-border text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
                />
              </div>

              <div>
                <label htmlFor="setup-passcode" className="block font-mono text-[11px] text-slate-300 uppercase mb-1.5">
                  Passcode Admin (min. 6 karakter)
                </label>
                <input
                  id="setup-passcode"
                  type="password"
                  required
                  minLength={6}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-high border border-surface-border text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
                />
              </div>

              <div>
                <label htmlFor="setup-confirm" className="block font-mono text-[11px] text-slate-300 uppercase mb-1.5">
                  Konfirmasi Passcode
                </label>
                <input
                  id="setup-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-high border border-surface-border text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
                />
              </div>

              {error && (
                <div role="alert" className="p-3 bg-devfest-red/10 border border-devfest-red/40 rounded-xl text-xs font-mono text-devfest-red">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 px-4 rounded-xl bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-60 text-black font-display font-extrabold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                {submitting ? 'MENYIMPAN...' : 'SIMPAN & MASUK TERMINAL'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block font-mono text-[11px] text-slate-300 uppercase mb-1.5">
                  Email Panitia
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="panitia@gdgbogor.org"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-high border border-surface-border text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
                />
              </div>

              <div>
                <label htmlFor="login-passcode" className="block font-mono text-[11px] text-slate-300 uppercase mb-1.5">
                  PIN / Passcode Sesi
                </label>
                <input
                  id="login-passcode"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Masukkan PIN atau passcode"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-high border border-surface-border text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
                />
              </div>

              {hasEnvAdminPasscode && (
                <p className="text-[11px] font-mono text-slate-400">
                  Mode ADMIN_PASSCODE aktif pada konfigurasi server.
                </p>
              )}

              {error && (
                <div role="alert" className="p-3 bg-devfest-red/10 border border-devfest-red/40 rounded-xl text-xs font-mono text-devfest-red">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 px-4 rounded-xl bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-60 text-black font-display font-extrabold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                {submitting ? 'MEMVERIFIKASI...' : 'MASUK MEJA REGISTRASI'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
