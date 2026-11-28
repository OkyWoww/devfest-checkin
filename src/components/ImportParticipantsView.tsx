import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  downloadCsvTemplate,
  parseParticipantFile,
  SAMPLE_DEVFEST_ROWS,
} from '../lib/csvXlsx';
import type { ParsedImportRow } from '../lib/csvXlsx';

interface ImportParticipantsViewProps {
  totalExisting: number;
  onImportRows: (
    rows: ParsedImportRow[],
    mode: 'upsert' | 'skip_existing'
  ) => Promise<{
    inserted: number;
    updated: number;
    skipped: number;
    errors: Array<{ row: number; message: string }>;
  }>;
  onClearAll: () => Promise<void>;
}

export function ImportParticipantsView({
  totalExisting,
  onImportRows,
  onClearAll,
}: ImportParticipantsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [mode, setMode] = useState<'upsert' | 'skip_existing'>('upsert');
  const [importing, setImporting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [result, setResult] = useState<{
    inserted: number;
    updated: number;
    skipped: number;
    errors: Array<{ row: number; message: string }>;
  } | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setResult(null);

    try {
      const rows = await parseParticipantFile(file);
      if (rows.length === 0) {
        setParseError('Tidak ditemukan baris data peserta pada berkas yang dipilih.');
        setParsedRows([]);
        return;
      }
      setParsedRows(rows);
      setFileName(file.name);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal membaca berkas.');
      setParsedRows([]);
    }
  }

  async function handleConfirmImport() {
    if (parsedRows.length === 0) return;
    setImporting(true);
    setParseError(null);
    try {
      const res = await onImportRows(parsedRows, mode);
      setResult(res);
      if (res.errors.length === 0) {
        setParsedRows([]);
        setFileName('');
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal mengunggah data peserta.');
    } finally {
      setImporting(false);
    }
  }

  async function handleLoadSample() {
    setImporting(true);
    setParseError(null);
    try {
      const res = await onImportRows(SAMPLE_DEVFEST_ROWS, 'upsert');
      setResult(res);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal memuat data contoh.');
    } finally {
      setImporting(false);
    }
  }

  async function handleClearAll() {
    setImporting(true);
    try {
      await onClearAll();
      setConfirmClear(false);
      setResult(null);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-4">
      <div className="bg-surface-container border border-surface-border rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-mono text-devfest-green uppercase tracking-widest block">
              MASTER DATA PESERTA
            </span>
            <h2 className="font-display text-lg font-bold text-white mt-0.5">
              Impor CSV / XLSX
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Kolom wajib: <span className="font-mono text-devfest-green">participant_id</span>,{' '}
              <span className="font-mono text-devfest-green">full_name</span>,{' '}
              <span className="font-mono text-devfest-green">email</span>,{' '}
              <span className="font-mono text-devfest-green">role_category</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="h-9 px-3 rounded-lg border border-surface-border bg-surface-container-high hover:bg-surface-border text-slate-200 text-xs font-mono inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Templat CSV
            </button>
            <button
              type="button"
              onClick={() => void handleLoadSample()}
              disabled={importing}
              className="h-9 px-3 rounded-lg border border-surface-border bg-surface-container-high hover:bg-surface-border disabled:opacity-50 text-slate-200 text-xs font-mono inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-devfest-green" />
              Muat 8 Data Uji
            </button>
          </div>
        </div>

        <div className="border-2 border-dashed border-surface-border rounded-xl p-6 text-center bg-surface-dim">
          <Upload className="w-8 h-8 text-devfest-green mx-auto mb-2.5" />
          <p className="text-sm font-medium text-white">
            Pilih berkas <span className="font-mono text-devfest-green">.csv</span> atau{' '}
            <span className="font-mono text-devfest-green">.xlsx</span> dari perangkat Anda
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Maksimal 5.000 peserta per unggahan. Header Indonesia maupun Inggris dikenali otomatis.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
            id="csv-upload-input"
          />
          <label
            htmlFor="csv-upload-input"
            className="mt-4 inline-flex h-10 px-4 rounded-lg bg-devfest-green hover:bg-devfest-green/90 text-black text-xs font-mono font-bold items-center gap-2 cursor-pointer"
          >
            PILIH BERKAS PESERTA
          </label>
          {fileName && (
            <p className="text-xs text-slate-300 mt-3 font-mono">
              Terpilih: <span className="text-devfest-green">{fileName}</span> ({parsedRows.length} baris)
            </p>
          )}
        </div>

        {parseError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-devfest-red/10 border border-devfest-red/30 text-xs text-devfest-red flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {result && (
          <div className="p-4 rounded-lg bg-devfest-green/10 border border-devfest-green/30 text-sm text-slate-100 space-y-2">
            <div className="flex items-center gap-2 font-display font-bold text-devfest-green">
              <CheckCircle2 className="w-4 h-4" />
              <span>Impor Selesai</span>
            </div>
            <p className="text-xs font-mono text-slate-300">
              Ditambahkan: <strong className="text-white tabular-nums">{result.inserted}</strong> · Diperbarui:{' '}
              <strong className="text-white tabular-nums">{result.updated}</strong> · Dilewati:{' '}
              <strong className="text-white tabular-nums">{result.skipped}</strong> · Error:{' '}
              <strong className="text-devfest-amber tabular-nums">{result.errors.length}</strong>
            </p>
            {result.errors.length > 0 && (
              <ul className="text-xs font-mono text-devfest-red bg-surface-dim border border-devfest-red/30 rounded p-2.5 max-h-36 overflow-y-auto space-y-1">
                {result.errors.map((err, i) => (
                  <li key={i}>
                    Baris {err.row}: {err.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Preview & Confirm */}
        {parsedRows.length > 0 && (
          <div className="space-y-4 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    checked={mode === 'upsert'}
                    onChange={() => setMode('upsert')}
                    className="accent-devfest-green"
                  />
                  <span>Perbarui profil jika ID sudah ada</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    checked={mode === 'skip_existing'}
                    onChange={() => setMode('skip_existing')}
                    className="accent-devfest-green"
                  />
                  <span>Lewati ID yang sudah terdaftar</span>
                </label>
              </div>

              <button
                type="button"
                disabled={importing}
                onClick={() => void handleConfirmImport()}
                className="h-10 px-5 rounded-lg bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-50 text-black text-xs font-mono font-bold whitespace-nowrap cursor-pointer"
              >
                {importing ? 'MENGIMPOR...' : `IMPOR ${parsedRows.length} PESERTA`}
              </button>
            </div>

            <div className="border border-surface-border rounded-lg overflow-x-auto max-h-64 bg-surface-dim">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface-container-high border-b border-surface-border text-slate-400 font-mono text-[11px]">
                    <th className="py-2 px-3">ID Tiket</th>
                    <th className="py-2 px-3">Nama Lengkap</th>
                    <th className="py-2 px-3">Email</th>
                    <th className="py-2 px-3">Kategori</th>
                    <th className="py-2 px-3">Institusi</th>
                    <th className="py-2 px-3">Kaos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border text-slate-200">
                  {parsedRows.slice(0, 15).map((r, i) => (
                    <tr key={`${r.participant_id}-${i}`}>
                      <td className="py-2 px-3 font-mono text-devfest-green">
                        {r.participant_id || <span className="text-devfest-red">(Kosong)</span>}
                      </td>
                      <td className="py-2 px-3">
                        {r.full_name || <span className="text-devfest-red">(Kosong)</span>}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-400">
                        {r.email || <span className="text-devfest-red">(Kosong)</span>}
                      </td>
                      <td className="py-2 px-3 font-mono">{r.role_category}</td>
                      <td className="py-2 px-3 text-slate-400">{r.institution || '-'}</td>
                      <td className="py-2 px-3 font-mono">{r.shirt_size || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsedRows.length > 15 && (
                <p className="p-2.5 text-center text-xs font-mono text-slate-400 bg-surface-container-high border-t border-surface-border">
                  Menampilkan 15 baris pertama dari total {parsedRows.length} baris.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Danger Zone: Reset Master Data */}
      <div className="bg-surface-container border border-surface-border rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-display font-bold text-white">Bersihkan Basis Data Peserta</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Hapus seluruh <span className="font-mono tabular-nums text-white">{totalExisting}</span> peserta dan log check-in sebelum memulai acara baru.
          </p>
        </div>

        {confirmClear ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleClearAll()}
              className="h-9 px-4 rounded-lg bg-devfest-red hover:bg-devfest-red/90 text-white text-xs font-mono font-bold whitespace-nowrap cursor-pointer"
            >
              YA, HAPUS SEMUA
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="h-9 px-3 rounded-lg border border-surface-border bg-surface-container-high text-slate-200 text-xs font-mono whitespace-nowrap cursor-pointer"
            >
              BATAL
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={totalExisting === 0}
            onClick={() => setConfirmClear(true)}
            className="h-9 px-4 rounded-lg border border-devfest-red/30 bg-devfest-red/10 hover:bg-devfest-red/20 disabled:opacity-50 text-devfest-red text-xs font-mono font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            KOSONGKAN DATA
          </button>
        )}
      </div>
    </div>
  );
}
