import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  Gift,
  QrCode,
  Search,
  UserPlus,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { playFeedbackSound } from '../lib/sound';
import type { CheckInResult, Participant } from '../types';

interface ScannerCheckInViewProps {
  participants: Participant[];
  isOnline: boolean;
  onCheckIn: (identifier: string) => Promise<CheckInResult>;
  onClaimSwag: (participantId: string) => Promise<void>;
  onGoToWalkIn: (prefillQuery?: string) => void;
  onShowQrTicket: (participant: Participant) => void;
}

function formatWibTime(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB'
  );
}

export function ScannerCheckInView({
  participants,
  isOnline,
  onCheckIn,
  onClaimSwag,
  onGoToWalkIn,
  onShowQrTicket,
}: ScannerCheckInViewProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [processing, setProcessing] = useState(false);
  const [swagBusy, setSwagBusy] = useState(false);
  const [lastResult, setLastResult] = useState<{
    result: CheckInResult;
    scannedText: string;
    at: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const processingRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setFlashActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const executeCheckIn = useCallback(
    async (identifier: string) => {
      const clean = identifier.trim();
      if (!clean || processingRef.current) return;
      processingRef.current = true;
      setProcessing(true);

      try {
        const res = await onCheckIn(clean);
        if (res.outcome === 'CHECKED_IN') {
          playFeedbackSound('success', muted);
        } else if (res.outcome === 'ALREADY_CHECKED_IN') {
          playFeedbackSound('duplicate', muted);
        } else {
          playFeedbackSound('error', muted);
        }
        setLastResult({
          result: res,
          scannedText: clean,
          at:
            new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            }) + ' WIB',
        });
      } finally {
        processingRef.current = false;
        setProcessing(false);
      }
    },
    [muted, onCheckIn]
  );

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });

        if (code && code.data) {
          const now = Date.now();
          const prev = lastScannedRef.current;
          if (code.data !== prev.value || now - prev.time > 2500) {
            lastScannedRef.current = { value: code.data, time: now };
            void executeCheckIn(code.data);
          }
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame);
  }, [executeCheckIn]);

  async function startCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Kamera tidak tersedia atau memerlukan HTTPS.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch {
      setCameraError('Izin kamera ditolak. Gunakan kotak pencarian atau input ID tiket di atas.');
      stopCamera();
    }
  }

  async function toggleFlash() {
    const next = !flashActive;
    setFlashActive(next);
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (track && 'applyConstraints' in track) {
      try {
        await track.applyConstraints({
          advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
        });
      } catch {
        // Torch not supported on this device camera
      }
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    void executeCheckIn(searchQuery);
    setSearchQuery('');
  }

  const quickMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return participants
      .filter(
        (p) =>
          p.full_name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          p.participant_id.toLowerCase().includes(q) ||
          p.institution.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [participants, searchQuery]);

  const activeParticipant = useMemo(() => {
    if (!lastResult?.result.participant) return null;
    const live = participants.find(
      (p) => p.participant_id === lastResult.result.participant?.participant_id
    );
    return live ?? lastResult.result.participant;
  }, [lastResult, participants]);

  async function handleSwagClick(participantId: string) {
    setSwagBusy(true);
    try {
      await onClaimSwag(participantId);
      playFeedbackSound('success', muted);
    } finally {
      setSwagBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Status Bar, Quick Search & QR Viewfinder */}
      <div className="lg:col-span-6 space-y-4">
        <div className="bg-surface-container border border-surface-border rounded-lg px-3 py-2.5 flex items-center justify-between text-xs font-mono">
          <div className={`flex items-center gap-2 ${isOnline ? 'text-devfest-green' : 'text-devfest-amber'}`}>
            <span>{isOnline ? 'ONLINE · TERSINKRONISASI' : 'OFFLINE · CACHE LOKAL'}</span>
          </div>
          <span className="text-slate-400 text-[11px]">
            {processing ? 'MEMVALIDASI...' : 'SIAP PINDAI'}
          </span>
        </div>

        {/* Quick Search / Direct ID Input */}
        <div className="space-y-2">
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, email, atau ID tiket..."
                aria-label="Cari nama, email, atau scan ID tiket"
                className="w-full h-11 bg-surface-container border border-surface-border rounded-xl pl-10 pr-4 text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:border-devfest-green transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={processing || !searchQuery.trim()}
              className="h-11 px-4 rounded-xl bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-50 text-black font-mono font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              CHECK-IN
            </button>
          </form>

          {searchQuery.trim().length >= 2 && (
            <div className="bg-surface-container border border-surface-border rounded-xl divide-y divide-surface-border max-h-64 overflow-y-auto">
              {quickMatches.length === 0 ? (
                <div className="p-4 text-center">
                  <p className="text-xs font-mono text-slate-400">
                    Tidak ada peserta cocok untuk &ldquo;{searchQuery.trim()}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => onGoToWalkIn(searchQuery.trim())}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-mono text-devfest-green hover:underline cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Buka Registrasi Walk-In
                  </button>
                </div>
              ) : (
                quickMatches.map((p) => (
                  <div
                    key={p.participant_id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-surface-container-high"
                  >
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm text-white truncate">
                        {p.full_name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 truncate mt-0.5">
                        {p.participant_id} · {p.role_category}
                        {p.institution ? ` · ${p.institution}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void executeCheckIn(p.participant_id);
                        setSearchQuery('');
                      }}
                      className={`h-8 px-3 rounded-lg font-mono text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                        p.checkin_status
                          ? 'bg-surface-container-high border border-surface-border text-slate-300'
                          : 'bg-devfest-green text-black'
                      }`}
                    >
                      {p.checkin_status ? 'LIHAT' : 'CHECK-IN'}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Camera Viewfinder */}
        <div className="relative rounded-2xl overflow-hidden aspect-[4/3] bg-surface-container-high border border-surface-border flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`absolute inset-0 w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {!cameraActive && (
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#2d352f20_1px,transparent_1px),linear-gradient(to_bottom,#2d352f20_1px,transparent_1px)] bg-[size:16px_16px]" />
          )}

          <div className="relative z-10 w-44 h-44 border-2 border-devfest-green/80 rounded-xl flex items-center justify-center pointer-events-none">
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-surface px-2 py-0.5 text-[10px] font-mono text-devfest-green uppercase tracking-widest border border-devfest-green/40 rounded whitespace-nowrap">
              {cameraActive ? 'MEMINDAI QR' : 'ARAHKAN KE QR'}
            </div>
            <div className="w-full h-0.5 bg-devfest-green shadow-[0_0_8px_#00e676]" />
          </div>

          <div className="absolute bottom-3 left-0 right-0 px-3 flex items-center justify-between gap-2 z-10">
            <button
              type="button"
              onClick={() => void toggleFlash()}
              disabled={!cameraActive}
              className={`h-9 px-3 rounded-lg text-xs font-mono border backdrop-blur-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                flashActive
                  ? 'bg-devfest-amber text-black border-devfest-amber font-bold'
                  : 'bg-black/70 text-slate-200 border-white/15'
              }`}
            >
              <Flashlight className="w-3.5 h-3.5" />
              <span>{flashActive ? 'FLASH ON' : 'FLASH'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
                className="h-9 w-9 rounded-lg bg-black/70 text-slate-200 border border-white/15 backdrop-blur-md inline-flex items-center justify-center cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => (cameraActive ? stopCamera() : void startCamera())}
                className={`h-9 px-3.5 rounded-lg text-xs font-mono font-bold border backdrop-blur-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  cameraActive
                    ? 'bg-devfest-red text-white border-devfest-red'
                    : 'bg-devfest-green text-black border-devfest-green'
                }`}
              >
                {cameraActive ? (
                  <>
                    <CameraOff className="w-3.5 h-3.5" />
                    <span>MATIKAN</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-3.5 h-3.5" />
                    <span>BUKA KAMERA</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {cameraError && (
          <p role="alert" className="text-xs font-mono text-devfest-red bg-devfest-red/10 border border-devfest-red/40 rounded-xl p-3">
            {cameraError}
          </p>
        )}
      </div>

      {/* Right Column: Verification Result Card */}
      <div className="lg:col-span-6">
        {!lastResult ? (
          <div className="bg-surface-container border border-dashed border-surface-border rounded-2xl p-8 text-center min-h-[340px] flex flex-col items-center justify-center">
            <QrCode className="w-10 h-10 text-slate-500 mb-3" />
            <h3 className="font-display font-bold text-lg text-white">Siap Memvalidasi Tiket</h3>
            <p className="text-xs font-mono text-slate-400 mt-1.5 max-w-sm leading-relaxed">
              Buka kamera untuk memindai QR peserta atau ketik nama, email, dan ID tiket di kotak pencarian.
            </p>
            <button
              type="button"
              onClick={() => onGoToWalkIn()}
              className="mt-5 h-10 px-4 rounded-xl border border-surface-border bg-surface-container-high hover:border-devfest-green text-xs font-mono text-devfest-green inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              BUKA REGISTRASI WALK-IN
            </button>
          </div>
        ) : lastResult.result.outcome === 'NOT_FOUND' ? (
          <div className="bg-surface-container border border-devfest-red/60 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-devfest-red uppercase">
                <XCircle className="w-4 h-4" />
                DATA TIDAK DITEMUKAN
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">{lastResult.at}</span>
            </div>
            <p className="text-sm text-slate-200">
              Kode <span className="font-mono text-white font-bold">{lastResult.scannedText}</span> tidak ditemukan dalam basis data peserta.
            </p>
            <button
              type="button"
              onClick={() =>
                onGoToWalkIn(lastResult.scannedText.includes('@') ? lastResult.scannedText : '')
              }
              className="h-11 px-4 rounded-xl bg-devfest-green text-black font-display font-extrabold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              DAFTARKAN SEBAGAI WALK-IN
            </button>
          </div>
        ) : activeParticipant ? (
          <div
            className={`bg-surface-container border rounded-2xl p-5 space-y-4 transition-all ${
              lastResult.result.outcome === 'ALREADY_CHECKED_IN'
                ? 'border-devfest-amber/70'
                : 'border-devfest-green/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {lastResult.result.outcome === 'ALREADY_CHECKED_IN' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-devfest-amber uppercase">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>SUDAH CHECK-IN · {formatWibTime(activeParticipant.checkin_timestamp)}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-devfest-green uppercase">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>CHECK-IN BERHASIL · {formatWibTime(activeParticipant.checkin_timestamp)}</span>
                </span>
              )}

              <span className="font-mono text-xs text-devfest-blue font-bold">
                {activeParticipant.role_category}
              </span>
            </div>

            {lastResult.result.outcome === 'ALREADY_CHECKED_IN' && (
              <p className="text-xs font-mono text-devfest-amber/90 bg-devfest-amber/10 border border-devfest-amber/30 rounded-lg px-3 py-2">
                Tiket sudah divalidasi sebelumnya
                {activeParticipant.checked_in_by ? ` oleh ${activeParticipant.checked_in_by}` : ''}. Kehadiran tidak digandakan.
              </p>
            )}

            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-xl text-white truncate">
                  {activeParticipant.full_name}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  {activeParticipant.email}
                  {activeParticipant.institution ? ` · ${activeParticipant.institution}` : ''}
                </p>
                <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                  {activeParticipant.participant_id}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] font-mono text-slate-400 block">KAUS</span>
                <span className="font-mono font-bold text-devfest-green text-lg">
                  {activeParticipant.shirt_size || '-'}
                </span>
              </div>
            </div>

            {/* Swag Kit Switch */}
            <div className="pt-3.5 border-t border-surface-border flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-mono text-slate-200">
                <Gift className="w-4 h-4 text-devfest-green shrink-0" />
                <span>
                  {activeParticipant.swag_claimed ? 'Swag Kit Sudah Diambil' : 'Serahkan Swag Kit'}
                </span>
              </div>

              <button
                type="button"
                disabled={activeParticipant.swag_claimed || swagBusy}
                onClick={() => void handleSwagClick(activeParticipant.participant_id)}
                aria-label="Tandai Swag Kit Diambil"
                className={`w-12 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
                  activeParticipant.swag_claimed
                    ? 'bg-devfest-green cursor-default'
                    : 'bg-surface-border hover:bg-slate-600 cursor-pointer'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    activeParticipant.swag_claimed ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onShowQrTicket(activeParticipant)}
                className="h-9 px-3 rounded-lg bg-surface-container-high border border-surface-border hover:border-devfest-green text-xs font-mono text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-devfest-green" />
                <span>Detail & Bagikan QR</span>
              </button>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {participants.length} data tersinkron
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
