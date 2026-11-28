import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, MessageSquare, Share2, X } from 'lucide-react';
import { generateSharableQrTicketImage } from '../lib/qrTicketImage';
import type { SharableTicketAsset } from '../lib/qrTicketImage';
import type { Participant } from '../types';

interface QrTicketModalProps {
  participant: Participant | null;
  onClose: () => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function QrTicketModal({ participant, onClose }: QrTicketModalProps) {
  const [ticketAsset, setTicketAsset] = useState<SharableTicketAsset | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [canShareFile, setCanShareFile] = useState(false);

  useEffect(() => {
    setStatusNote(null);
    setRenderError(null);
    if (!participant) {
      setTicketAsset(null);
      setCanShareFile(false);
      return;
    }

    let active = true;
    generateSharableQrTicketImage(participant)
      .then((asset) => {
        if (!active) return;
        setTicketAsset(asset);
        const testFile = new File([asset.blob], asset.fileName, { type: 'image/png' });
        const supported =
          typeof navigator !== 'undefined' &&
          typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [testFile] });
        setCanShareFile(supported);
      })
      .catch((err) => {
        if (!active) return;
        setRenderError(err instanceof Error ? err.message : 'Gagal membuat gambar tiket.');
      });

    return () => {
      active = false;
    };
  }, [participant]);

  if (!participant) return null;

  function showTransientStatus(msg: string) {
    setStatusNote(msg);
    setTimeout(() => setStatusNote(null), 3500);
  }

  function handleDownload() {
    if (!ticketAsset) return;
    const a = document.createElement('a');
    a.href = ticketAsset.dataUrl;
    a.download = ticketAsset.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showTransientStatus(`Berkas ${ticketAsset.fileName} diunduh.`);
  }

  async function handleNativeShare() {
    if (!ticketAsset || !participant) return;
    const file = new File([ticketAsset.blob], ticketAsset.fileName, { type: 'image/png' });
    try {
      await navigator.share({
        files: [file],
        title: `Tiket DevFest GDG Bogor — ${participant.full_name}`,
        text: `Halo ${participant.full_name}, ini tiket QR DevFest GDG Bogor Anda (${participant.participant_id}). Tunjukkan di meja registrasi Google Lounge.`,
      });
      showTransientStatus('Gambar tiket siap dibagikan.');
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        showTransientStatus('Gagal membuka menu berbagi. Gunakan Salin atau Unduh PNG.');
      }
    }
  }

  async function handleCopyImage() {
    if (!ticketAsset) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof ClipboardItem === 'undefined'
    ) {
      showTransientStatus('Salin gambar otomatis tidak didukung peramban ini. Gunakan Unduh PNG.');
      return;
    }

    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': ticketAsset.blob }),
      ]);
      showTransientStatus('Gambar tiket disalin — tempel (Ctrl+V) ke WhatsApp atau Email.');
    } catch {
      showTransientStatus('Izin clipboard ditolak. Gunakan Unduh PNG untuk mengirim gambar.');
    }
  }

  async function handleCopyMessage() {
    if (!participant) return;
    const message = [
      `Halo ${participant.full_name},`,
      '',
      `Berikut informasi tiket DevFest GDG Bogor Anda di Google Lounge:`,
      `• ID Tiket: ${participant.participant_id}`,
      `• Kategori: ${participant.role_category}`,
      participant.institution ? `• Institusi: ${participant.institution}` : null,
      '',
      'Silakan tunjukkan gambar QR Code terlampir kepada panitia di meja registrasi saat tiba di lokasi.',
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    try {
      await navigator.clipboard.writeText(message);
      showTransientStatus('Teks pesan undangan WhatsApp/Email disalin.');
    } catch {
      showTransientStatus('Gagal menyalin teks ke clipboard.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="bg-surface-container border border-surface-border rounded-xl max-w-2xl w-full p-5 sm:p-6 my-auto shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-surface-border">
          <div className="min-w-0">
            <p className="text-[11px] font-mono text-devfest-green uppercase tracking-wider">
              DETAIL PESERTA & TIKET QR · {participant.role_category}
            </p>
            <h2 id="qr-modal-title" className="font-display text-xl font-bold text-white mt-0.5 truncate">
              {participant.full_name}
            </h2>
            <p className="text-xs font-mono text-slate-400 mt-0.5 truncate">
              {participant.email}
              {participant.institution ? ` · ${participant.institution}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela detail peserta"
            className="w-9 h-9 rounded-lg border border-surface-border bg-surface-container-high flex items-center justify-center text-slate-400 hover:text-white hover:bg-surface-border shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 pt-5 items-start">
          {/* Sharable QR Card Preview */}
          <div className="sm:col-span-6 flex flex-col items-center">
            <div className="w-full max-w-[260px] rounded-xl border border-surface-border bg-surface-dim p-2">
              {ticketAsset ? (
                <img
                  src={ticketAsset.dataUrl}
                  alt={`Kartu tiket QR DevFest untuk ${participant.full_name}`}
                  className="w-full h-auto rounded-lg"
                />
              ) : renderError ? (
                <div className="aspect-[760/980] flex items-center justify-center p-4 text-center text-xs text-devfest-red">
                  {renderError}
                </div>
              ) : (
                <div className="aspect-[760/980] rounded-lg bg-surface-container-high animate-pulse" />
              )}
            </div>
          </div>

          {/* Participant Detail Metadata & Share Actions */}
          <div className="sm:col-span-6 space-y-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm bg-surface-dim border border-surface-border rounded-xl p-4">
              <div className="col-span-2">
                <dt className="text-[11px] font-mono text-slate-400 uppercase">ID Tiket</dt>
                <dd className="font-mono font-bold text-devfest-green mt-0.5 tabular-nums">
                  {participant.participant_id}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-mono text-slate-400 uppercase">Status Hadir</dt>
                <dd
                  className={`font-mono text-xs font-semibold mt-0.5 ${
                    participant.checkin_status ? 'text-devfest-green' : 'text-slate-300'
                  }`}
                >
                  {participant.checkin_status ? 'SUDAH CHECK-IN' : 'BELUM HADIR'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-mono text-slate-400 uppercase">Waktu Check-In</dt>
                <dd className="font-mono text-xs text-slate-200 mt-0.5 tabular-nums">
                  {formatDateTime(participant.checkin_timestamp)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-mono text-slate-400 uppercase">Ukuran Kaos</dt>
                <dd className="font-mono text-xs text-white mt-0.5">
                  {participant.shirt_size || 'Standar'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-mono text-slate-400 uppercase">Starter Kit</dt>
                <dd
                  className={`font-mono text-xs font-semibold mt-0.5 ${
                    participant.swag_claimed ? 'text-devfest-amber' : 'text-slate-400'
                  }`}
                >
                  {participant.swag_claimed ? 'SUDAH DIAMBIL' : 'BELUM DIAMBIL'}
                </dd>
              </div>
            </dl>

            <div className="space-y-2.5">
              <p className="text-[11px] font-mono text-slate-300 uppercase">
                Bagikan Tiket QR via WhatsApp / Email
              </p>

              {canShareFile && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  disabled={!ticketAsset}
                  className="w-full h-10 px-4 rounded-lg bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-50 text-black text-xs font-mono font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  BAGIKAN GAMBAR TIKET
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyImage()}
                  disabled={!ticketAsset}
                  className={`h-10 px-3 rounded-lg text-xs font-mono font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    canShareFile
                      ? 'border border-surface-border bg-surface-container-high hover:bg-surface-border text-slate-200'
                      : 'bg-devfest-green hover:bg-devfest-green/90 text-black'
                  } disabled:opacity-50`}
                >
                  <Copy className="w-3.5 h-3.5" />
                  SALIN PNG
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={!ticketAsset}
                  className="h-10 px-3 rounded-lg border border-surface-border bg-surface-container-high hover:bg-surface-border disabled:opacity-50 text-slate-200 text-xs font-mono font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  UNDUH PNG
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyMessage()}
                className="w-full h-9 px-3 rounded-lg border border-surface-border bg-surface-dim hover:bg-surface-container-high text-slate-300 text-xs font-mono inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-devfest-green" />
                Salin Teks Pesan WhatsApp / Email
              </button>

              {statusNote && (
                <p
                  role="status"
                  className="text-xs font-mono text-devfest-green bg-devfest-green/10 border border-devfest-green/30 rounded-lg px-3 py-2 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{statusNote}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
