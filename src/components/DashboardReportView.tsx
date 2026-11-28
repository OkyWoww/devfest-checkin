import React, { useMemo, useState } from 'react';
import {
  CheckCircle,
  Download,
  FileSpreadsheet,
  Gift,
  PieChart,
  RefreshCw,
  Shield,
  Upload,
  Users,
} from 'lucide-react';
import { exportParticipantsCsv, exportParticipantsXlsx } from '../lib/csvXlsx';
import type { DashboardStats, Participant, StaffRole } from '../types';
import { ROLE_CATEGORIES } from '../types';

interface DashboardReportViewProps {
  participants: Participant[];
  stats: DashboardStats | null;
  userRole: StaffRole;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: 'import' | 'staff') => void;
}

export function DashboardReportView({
  participants,
  stats,
  userRole,
  onRefresh,
  onNavigate,
}: DashboardReportViewProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);

  const computed = useMemo(() => {
    const total = participants.length;
    const checkedIn = participants.filter((p) => p.checkin_status).length;
    const swagClaimed = participants.filter((p) => p.swag_claimed).length;
    const walkIn = participants.filter((p) => p.role_category === 'Walk-In').length;
    const pct = total > 0 ? Math.round((checkedIn / total) * 1000) / 10 : 0;

    const byCategory = ROLE_CATEGORIES.map((category) => {
      const list = participants.filter((p) => p.role_category === category);
      return {
        category,
        total: list.length,
        checked_in: list.filter((p) => p.checkin_status).length,
      };
    });

    const hourCounts = new Map<string, number>();
    for (const p of participants) {
      if (p.checkin_status && p.checkin_timestamp) {
        const d = new Date(p.checkin_timestamp);
        if (!Number.isNaN(d.getTime())) {
          const label = `${String(d.getHours()).padStart(2, '0')}:00`;
          hourCounts.set(label, (hourCounts.get(label) ?? 0) + 1);
        }
      }
    }
    const hourly = Array.from(hourCounts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([hour, count]) => ({ hour, count }));

    return {
      total_registered: stats?.total_registered ?? total,
      total_checked_in: stats?.total_checked_in ?? checkedIn,
      checkin_percentage: stats?.checkin_percentage ?? pct,
      total_swag_claimed: stats?.total_swag_claimed ?? swagClaimed,
      total_walkin: stats?.total_walkin ?? walkIn,
      by_category: stats?.by_category ?? byCategory,
      hourly_checkins: stats?.hourly_checkins ?? hourly,
      recent_logs: stats?.recent_logs ?? [],
    };
  }, [participants, stats]);

  const peakHourly = useMemo(() => {
    if (computed.hourly_checkins.length === 0) return null;
    return computed.hourly_checkins.reduce((best, cur) =>
      cur.count > best.count ? cur : best
    );
  }, [computed.hourly_checkins]);

  const maxHourly = useMemo(
    () => Math.max(1, ...computed.hourly_checkins.map((h) => h.count)),
    [computed.hourly_checkins]
  );

  const swagPct = useMemo(() => {
    if (computed.total_checked_in === 0) return '0.0';
    return ((computed.total_swag_claimed / computed.total_checked_in) * 100).toFixed(1);
  }, [computed.total_checked_in, computed.total_swag_claimed]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleExportXlsx() {
    setExportingXlsx(true);
    try {
      await exportParticipantsXlsx(participants);
    } finally {
      setExportingXlsx(false);
    }
  }

  const nowWib = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-4">
      {/* Status strip */}
      <div className="text-xs font-mono text-devfest-green flex flex-wrap items-center justify-between gap-2 border-b border-surface-border pb-2.5">
        <span>REKAP KEHADIRAN LANGSUNG · DEVFEST GDG BOGOR</span>
        <div className="flex items-center gap-3">
          <span className="text-slate-400 tabular-nums">{nowWib} WIB</span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="h-8 px-2.5 rounded-lg border border-surface-border bg-surface-container-high hover:bg-surface-border text-slate-200 text-[11px] font-mono inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>SEGARKAN</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface-container border border-surface-border p-4 rounded-xl">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-mono">
            <span>TOTAL TERDAFTAR</span>
            <Users className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="mt-2 font-display font-extrabold text-2xl sm:text-3xl text-white tabular-nums">
            {computed.total_registered}{' '}
            <span className="text-xs font-mono font-normal text-slate-400">pax</span>
          </div>
          <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
            Walk-In: {computed.total_walkin}
          </p>
        </div>

        <div className="bg-surface-container border border-surface-border p-4 rounded-xl">
          <div className="flex items-center justify-between text-devfest-green text-[11px] font-mono">
            <span>TOTAL HADIR</span>
            <CheckCircle className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="mt-2 font-display font-extrabold text-2xl sm:text-3xl text-devfest-green tabular-nums">
            {computed.total_checked_in}
          </div>
          <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
            Belum hadir: {Math.max(0, computed.total_registered - computed.total_checked_in)}
          </p>
        </div>

        <div className="bg-surface-container border border-surface-border p-4 rounded-xl">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-mono">
            <span>PERSENTASE</span>
            <PieChart className="w-3.5 h-3.5 text-devfest-blue shrink-0" />
          </div>
          <div className="mt-2 font-display font-extrabold text-2xl sm:text-3xl text-white tabular-nums">
            {computed.checkin_percentage}%
          </div>
          <p className="text-[11px] font-mono text-slate-500 mt-1">Rasio check-in</p>
        </div>

        <div className="bg-surface-container border border-surface-border p-4 rounded-xl">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-mono">
            <span>SWAG KITS</span>
            <Gift className="w-3.5 h-3.5 text-devfest-amber shrink-0" />
          </div>
          <div className="mt-2 font-display font-extrabold text-2xl sm:text-3xl text-devfest-amber tabular-nums">
            {computed.total_swag_claimed}{' '}
            <span className="text-xs font-mono text-slate-400">{swagPct}%</span>
          </div>
          <p className="text-[11px] font-mono text-slate-500 mt-1">Starter kit terambil</p>
        </div>
      </div>

      {/* Hourly Distribution + Role Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-surface-container border border-surface-border p-4 rounded-xl space-y-3">
          <div className="flex justify-between items-center gap-2">
            <div>
              <h3 className="font-display font-bold text-white text-sm">Distribusi Kedatangan</h3>
              <p className="text-[11px] font-mono text-slate-400">Kepadatan check-in per jam (WIB)</p>
            </div>
            {peakHourly && (
              <span className="font-mono text-[11px] text-devfest-green bg-devfest-green/10 border border-devfest-green/25 px-2 py-0.5 rounded tabular-nums whitespace-nowrap">
                PUNCAK {peakHourly.hour}: {peakHourly.count} PAX
              </span>
            )}
          </div>

          {computed.hourly_checkins.length === 0 ? (
            <div className="h-40 flex items-center justify-center text-xs font-mono text-slate-500 border border-dashed border-surface-border rounded-lg">
              Belum ada peserta yang melakukan check-in.
            </div>
          ) : (
            <div className="h-40 flex items-end justify-between pt-6 px-2 gap-2 border-b border-surface-border pb-2">
              {computed.hourly_checkins.map((item) => {
                const heightPct = Math.max(10, Math.round((item.count / maxHourly) * 100));
                const isPeak = peakHourly?.hour === item.hour;
                return (
                  <div
                    key={item.hour}
                    className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end min-w-[34px]"
                  >
                    <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                      {item.count}
                    </span>
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full max-w-[40px] rounded-t transition-all ${
                        isPeak ? 'bg-devfest-green' : 'bg-devfest-green/45 hover:bg-devfest-green/70'
                      }`}
                    />
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {item.hour}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-surface-container border border-surface-border p-4 rounded-xl space-y-3">
          <div>
            <h3 className="font-display font-bold text-white text-sm">Distribusi per Kategori</h3>
            <p className="text-[11px] font-mono text-slate-400">Rasio hadir berdasarkan peran tiket</p>
          </div>
          <div className="space-y-3">
            {computed.by_category.map((row) => {
              const pct = row.total > 0 ? Math.round((row.checked_in / row.total) * 100) : 0;
              return (
                <div key={row.category}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-mono text-slate-200">{row.category}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {row.checked_in} / {row.total} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden border border-surface-border/60">
                    <div
                      className="h-full bg-devfest-green rounded-full transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Export & Admin Actions */}
      <div className="bg-surface-container border border-surface-border p-4 rounded-xl space-y-3">
        <div className="flex justify-between text-[11px] font-mono text-slate-400">
          <span>EKSPOR & PENGELOLAAN DATA</span>
          <span>LAPORAN PANITIA</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => exportParticipantsCsv(participants)}
            disabled={participants.length === 0}
            className="h-10 px-4 bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-50 text-black font-mono font-bold text-xs rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>EKSPOR LAPORAN (.CSV)</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportXlsx()}
            disabled={participants.length === 0 || exportingXlsx}
            className="h-10 px-4 bg-devfest-blue hover:bg-devfest-blue/90 disabled:opacity-50 text-white font-mono font-bold text-xs rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>{exportingXlsx ? 'MENYIAPKAN XLSX...' : 'EKSPOR EXCEL (.XLSX)'}</span>
          </button>
        </div>

        {userRole === 'Admin' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="h-10 px-4 bg-surface-container-high border border-surface-border text-slate-200 font-mono text-xs rounded-lg inline-flex items-center justify-center gap-2 hover:bg-surface-border transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0 text-devfest-green" />
              <span>IMPOR MASTER CSV / XLSX</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="h-10 px-4 bg-surface-container-high border border-surface-border text-slate-200 font-mono text-xs rounded-lg inline-flex items-center justify-center gap-2 hover:bg-surface-border transition-colors whitespace-nowrap cursor-pointer"
            >
              <Shield className="w-4 h-4 shrink-0 text-devfest-amber" />
              <span>KELOLA AKUN PANITIA</span>
            </button>
          </div>
        )}
      </div>

      {/* Audit Log */}
      <section className="bg-surface-container border border-surface-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between">
          <h3 className="font-display font-bold text-sm text-white">Jejak Aktivitas Panitia Terbaru</h3>
          <span className="text-[11px] font-mono text-slate-400">25 entri terakhir</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-surface-border bg-surface-dim text-[11px] font-mono text-slate-400 uppercase">
                <th className="py-2.5 px-4 whitespace-nowrap">Waktu</th>
                <th className="py-2.5 px-4">Peserta</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Aktivitas</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Petugas</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Sumber</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border text-xs">
              {computed.recent_logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center font-mono text-slate-500">
                    Belum ada log aktivitas tercatat.
                  </td>
                </tr>
              ) : (
                computed.recent_logs.map((log) => (
                  <tr key={log.id} className="hover:bg-surface-container-high/50">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-semibold text-white">{log.participant_name}</span>
                      <span className="text-devfest-green font-mono ml-2 text-[11px]">
                        {log.participant_id}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-300 whitespace-nowrap">
                      {log.action}
                      {log.note ? ` · ${log.note}` : ''}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                      {log.staff_email}
                    </td>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] ${
                          log.source === 'OFFLINE_SYNC'
                            ? 'bg-devfest-amber/15 text-devfest-amber'
                            : 'bg-devfest-green/10 text-devfest-green'
                        }`}
                      >
                        {log.source === 'OFFLINE_SYNC' ? 'SYNC OFFLINE' : 'LANGSUNG'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
