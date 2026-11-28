import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, QrCode, UserPlus } from 'lucide-react';
import type { Participant } from '../types';

interface WalkInFormViewProps {
  initialEmailOrQuery?: string;
  onRegisterWalkIn: (payload: {
    full_name: string;
    email: string;
    institution: string;
    shirt_size: string;
    auto_checkin: boolean;
  }) => Promise<Participant>;
  onShowQrTicket: (participant: Participant) => void;
}

const SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;

export function WalkInFormView({
  initialEmailOrQuery = '',
  onRegisterWalkIn,
  onShowQrTicket,
}: WalkInFormViewProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [institution, setInstitution] = useState('');
  const [shirtSize, setShirtSize] = useState<string>('L');
  const [autoCheckin, setAutoCheckin] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdParticipant, setCreatedParticipant] = useState<Participant | null>(null);
  const [badgeQrUrl, setBadgeQrUrl] = useState<string>('');

  useEffect(() => {
    if (!initialEmailOrQuery) return;
    if (initialEmailOrQuery.includes('@')) {
      setEmail(initialEmailOrQuery);
    } else {
      setFullName(initialEmailOrQuery);
    }
  }, [initialEmailOrQuery]);

  useEffect(() => {
    if (!createdParticipant) {
      setBadgeQrUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(createdParticipant.participant_id, {
      width: 160,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setBadgeQrUrl(url);
      })
      .catch(() => {
        if (active) setBadgeQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [createdParticipant]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await onRegisterWalkIn({
        full_name: fullName.trim(),
        email: email.trim(),
        institution: institution.trim(),
        shirt_size: shirtSize,
        auto_checkin: autoCheckin,
      });
      setCreatedParticipant(created);
      setFullName('');
      setEmail('');
      setInstitution('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan peserta walk-in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-devfest-green uppercase tracking-widest block">
            REGISTRASI KILAT
          </span>
          <h2 className="font-display font-bold text-xl text-white">Peserta Walk-In</h2>
        </div>
        <span className="text-xs font-mono text-devfest-amber">ON-SITE / WALK-IN</span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 bg-surface-container border border-surface-border p-5 rounded-2xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="walkin-name" className="text-[11px] font-mono text-slate-300 uppercase block mb-1.5">
              NAMA LENGKAP <span className="text-devfest-red">*</span>
            </label>
            <input
              id="walkin-name"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="cth. Budi Santoso"
              className="w-full h-11 bg-surface-container-high border border-surface-border rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
            />
          </div>

          <div>
            <label htmlFor="walkin-email" className="text-[11px] font-mono text-slate-300 uppercase block mb-1.5">
              ALAMAT EMAIL <span className="text-devfest-red">*</span>
            </label>
            <input
              id="walkin-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="budi@komunitas.id"
              className="w-full h-11 bg-surface-container-high border border-surface-border rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
            />
          </div>
        </div>

        <div>
          <label htmlFor="walkin-inst" className="text-[11px] font-mono text-slate-300 uppercase block mb-1.5">
            INSTITUSI / KOMUNITAS (OPSIONAL)
          </label>
          <input
            id="walkin-inst"
            type="text"
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            placeholder="cth. GDG Bogor / IPB University"
            className="w-full h-11 bg-surface-container-high border border-surface-border rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green"
          />
        </div>

        <div>
          <div className="flex justify-between items-center mb-2">
            <span className="text-[11px] font-mono text-slate-300 uppercase">UKURAN KAUS / SWAG</span>
            <span className="text-[11px] font-mono text-devfest-green">TERPILIH: {shirtSize}</span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {SIZES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setShirtSize(s)}
                className={`h-10 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer ${
                  shirtSize === s
                    ? 'bg-devfest-green text-black border-devfest-green'
                    : 'bg-surface-container-high text-slate-300 border-surface-border hover:text-white'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between p-3 bg-surface-container-high rounded-xl border border-surface-border">
          <div>
            <p className="text-xs font-semibold text-white">Langsung Tandai Hadir</p>
            <p className="text-[10px] font-mono text-devfest-green mt-0.5">AUTO CHECK-IN SAAT DAFTAR</p>
          </div>
          <button
            type="button"
            onClick={() => setAutoCheckin(!autoCheckin)}
            aria-label="Toggle langsung check-in"
            className={`w-12 h-6 rounded-full transition-colors relative p-0.5 cursor-pointer ${
              autoCheckin ? 'bg-devfest-green' : 'bg-surface-border'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                autoCheckin ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {error && (
          <div role="alert" className="p-3 bg-devfest-red/10 border border-devfest-red/40 rounded-xl text-xs font-mono text-devfest-red">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-12 bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-60 text-black font-display font-extrabold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>{submitting ? 'MENDAFTARKAN...' : 'DAFTARKAN & TERBITKAN QR BADGE'}</span>
        </button>
      </form>

      {createdParticipant && (
        <div className="bg-surface-container border border-devfest-green/50 p-4 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-devfest-green flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> BADGE DITERBITKAN
            </span>
            <span className="text-[11px] font-mono text-devfest-green">
              {createdParticipant.checkin_status ? 'HADIR' : 'TERDAFTAR'}
            </span>
          </div>

          <div className="p-3.5 bg-surface-dim rounded-xl border border-surface-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="p-1.5 bg-white rounded-lg shrink-0">
                {badgeQrUrl ? (
                  <img
                    src={badgeQrUrl}
                    alt={`QR ${createdParticipant.participant_id}`}
                    className="w-16 h-16"
                  />
                ) : (
                  <div className="w-16 h-16 bg-slate-200 animate-pulse" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-mono text-slate-400">DEVFEST GDG BOGOR · WALK-IN</p>
                <h4 className="font-display font-bold text-white text-base truncate">
                  {createdParticipant.full_name}
                </h4>
                <p className="font-mono text-xs text-devfest-green font-bold mt-0.5 tabular-nums">
                  {createdParticipant.participant_id}
                </p>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                  KAUS: {createdParticipant.shirt_size || 'L'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onShowQrTicket(createdParticipant)}
              className="h-10 px-3.5 rounded-lg bg-surface-container-high border border-surface-border hover:border-devfest-green text-xs font-mono text-slate-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-devfest-green" />
              <span>Detail & Bagikan QR</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
