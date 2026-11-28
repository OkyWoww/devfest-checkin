import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  LogOut,
  QrCode,
  RefreshCw,
  Shield,
  Terminal,
  Upload,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AuthView } from './components/AuthView';
import { DashboardReportView } from './components/DashboardReportView';
import { ImportParticipantsView } from './components/ImportParticipantsView';
import { ParticipantListView } from './components/ParticipantListView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QrTicketModal } from './components/QrTicketModal';
import { ScannerCheckInView } from './components/ScannerCheckInView';
import { StaffManagementView } from './components/StaffManagementView';
import { WalkInFormView } from './components/WalkInFormView';
import {
  adminClearParticipantsApi,
  adminDeleteParticipantApi,
  adminUpdateParticipantApi,
  ApiError,
  checkInParticipantApi,
  claimSwagApi,
  fetchParticipants,
  fetchStatsApi,
  importParticipantsApi,
  registerWalkInApi,
  setInMemoryAuthToken,
  syncOfflineActionsApi,
} from './lib/api';
import type { ParsedImportRow } from './lib/csvXlsx';
import {
  cacheParticipantsLocally,
  enqueueOfflineAction,
  findLocalParticipant,
  getLocalParticipants,
  getPendingOfflineActions,
  removeOfflineActions,
  upsertLocalParticipant,
} from './lib/offlineDb';
import type {
  CheckInResult,
  DashboardStats,
  OfflineAction,
  Participant,
  StaffUser,
} from './types';

type ActiveTab = 'scanner' | 'participants' | 'walkin' | 'dashboard' | 'import' | 'staff';

const TAB_SUBTITLES: Record<ActiveTab, string> = {
  scanner: 'SCAN QR',
  participants: 'PESERTA',
  walkin: 'WALK-IN',
  dashboard: 'DASBOR',
  import: 'IMPOR CSV',
  staff: 'PANITIA',
};

export default function App() {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');
  const [walkInPrefill, setWalkInPrefill] = useState<string>('');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [networkOnline, setNetworkOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [manualOffline, setManualOffline] = useState(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [qrModalParticipant, setQrModalParticipant] = useState<Participant | null>(null);

  const effectiveOnline = networkOnline && !manualOffline;

  const refreshQueueCount = useCallback(async () => {
    const queue = await getPendingOfflineActions();
    setPendingCount(queue.length);
  }, []);

  const refreshAllData = useCallback(async () => {
    if (!user) return;
    setLoadingData(true);
    try {
      const [pRes, sRes] = await Promise.all([fetchParticipants(), fetchStatsApi()]);
      setParticipants(pRes.participants);
      setStats(sRes.stats);
      await cacheParticipantsLocally(pRes.participants);
    } catch {
      const cached = await getLocalParticipants();
      if (cached.length > 0) {
        setParticipants(cached);
      }
    } finally {
      setLoadingData(false);
    }
  }, [user]);

  const flushOfflineQueue = useCallback(async () => {
    if (!user || syncing || !effectiveOnline) return;
    const queue = await getPendingOfflineActions();
    if (queue.length === 0) {
      setPendingCount(0);
      return;
    }

    setSyncing(true);
    try {
      const res = await syncOfflineActionsApi(queue);
      const syncedIds = res.results.map((r) => r.action_id);
      await removeOfflineActions(syncedIds);
      await refreshQueueCount();
      await refreshAllData();
      setSyncNotice(`${syncedIds.length} catatan offline berhasil disinkronkan ke server.`);
      setTimeout(() => setSyncNotice(null), 5000);
    } catch {
      // Keep items in IndexedDB until network stabilizes
    } finally {
      setSyncing(false);
    }
  }, [effectiveOnline, refreshAllData, refreshQueueCount, syncing, user]);

  useEffect(() => {
    function handleOnline() {
      setNetworkOnline(true);
    }
    function handleOffline() {
      setNetworkOnline(false);
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (effectiveOnline && user) {
      void flushOfflineQueue();
    }
  }, [effectiveOnline, user, flushOfflineQueue]);

  useEffect(() => {
    if (!user) return;
    void refreshQueueCount();
    void refreshAllData();
  }, [user, refreshAllData, refreshQueueCount]);

  function handleLogout() {
    setInMemoryAuthToken(null);
    setUser(null);
    setParticipants([]);
    setStats(null);
    setActiveTab('scanner');
    setManualOffline(false);
  }

  function handleToggleOnlineMode() {
    if (!networkOnline) return;
    setManualOffline((prev) => !prev);
  }

  async function handleCheckIn(identifier: string): Promise<CheckInResult> {
    if (effectiveOnline) {
      try {
        const res = await checkInParticipantApi(identifier);
        if (res.participant) {
          await upsertLocalParticipant(res.participant);
          setParticipants((prev) => {
            const exists = prev.some((p) => p.participant_id === res.participant!.participant_id);
            return exists
              ? prev.map((p) =>
                  p.participant_id === res.participant!.participant_id ? res.participant! : p
                )
              : [res.participant!, ...prev];
          });
        }
        void fetchStatsApi()
          .then((s) => setStats(s.stats))
          .catch(() => {});
        return res;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
          const payload = err.data as CheckInResult;
          if (payload.participant) {
            await upsertLocalParticipant(payload.participant);
            setParticipants((prev) =>
              prev.map((p) =>
                p.participant_id === payload.participant!.participant_id ? payload.participant! : p
              )
            );
          }
          return payload;
        }
      }
    }

    let cleanId = identifier.trim();
    if (cleanId.startsWith('{')) {
      try {
        const parsed = JSON.parse(cleanId) as { participant_id?: string; id?: string; email?: string };
        cleanId = (parsed.participant_id ?? parsed.id ?? parsed.email ?? cleanId).trim();
      } catch {
        // keep raw
      }
    }

    const local = await findLocalParticipant(cleanId);
    if (!local) {
      return {
        outcome: 'NOT_FOUND',
        message: 'Data peserta tidak ditemukan pada cache lokal (mode offline).',
        participant: null,
      };
    }

    if (local.checkin_status) {
      return {
        outcome: 'ALREADY_CHECKED_IN',
        message: `Peserta sudah melakukan check-in sebelumnya pada ${local.checkin_timestamp ?? '-'}.`,
        participant: local,
      };
    }

    const now = new Date().toISOString();
    const updated: Participant = {
      ...local,
      checkin_status: true,
      checkin_timestamp: now,
      checked_in_by: user?.email ?? 'offline-staff',
      updated_at: now,
    };

    const action: OfflineAction = {
      action_id: crypto.randomUUID(),
      type: 'CHECK_IN',
      participant_id: local.participant_id,
      client_timestamp: now,
    };

    await upsertLocalParticipant(updated);
    await enqueueOfflineAction(action);
    await refreshQueueCount();
    setParticipants((prev) =>
      prev.map((p) => (p.participant_id === updated.participant_id ? updated : p))
    );

    return {
      outcome: 'CHECKED_IN',
      message: 'Check-in dicatat lokal (menunggu koneksi untuk sinkronisasi).',
      participant: updated,
    };
  }

  async function handleClaimSwag(participantId: string): Promise<void> {
    if (effectiveOnline) {
      try {
        const res = await claimSwagApi(participantId);
        if (res.participant) {
          await upsertLocalParticipant(res.participant);
          setParticipants((prev) =>
            prev.map((p) =>
              p.participant_id === res.participant!.participant_id ? res.participant! : p
            )
          );
        }
        void fetchStatsApi()
          .then((s) => setStats(s.stats))
          .catch(() => {});
        return;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const payload = err.data as { participant?: Participant };
          if (payload.participant) {
            await upsertLocalParticipant(payload.participant);
            setParticipants((prev) =>
              prev.map((p) =>
                p.participant_id === payload.participant!.participant_id ? payload.participant! : p
              )
            );
          }
          return;
        }
        if (err instanceof ApiError) {
          throw err;
        }
      }
    }

    const local = await findLocalParticipant(participantId);
    if (!local || local.swag_claimed) return;
    const now = new Date().toISOString();
    const updated: Participant = {
      ...local,
      swag_claimed: true,
      swag_claimed_at: now,
      swag_claimed_by: user?.email ?? 'offline-staff',
      updated_at: now,
    };
    await upsertLocalParticipant(updated);
    await enqueueOfflineAction({
      action_id: crypto.randomUUID(),
      type: 'CLAIM_SWAG',
      participant_id: local.participant_id,
      client_timestamp: now,
    });
    await refreshQueueCount();
    setParticipants((prev) =>
      prev.map((p) => (p.participant_id === updated.participant_id ? updated : p))
    );
  }

  async function handleRegisterWalkIn(payload: {
    full_name: string;
    email: string;
    institution: string;
    shirt_size: string;
    auto_checkin: boolean;
  }): Promise<Participant> {
    if (effectiveOnline) {
      try {
        const res = await registerWalkInApi(payload);
        await upsertLocalParticipant(res.participant);
        setParticipants((prev) => [res.participant, ...prev]);
        void fetchStatsApi()
          .then((s) => setStats(s.stats))
          .catch(() => {});
        return res.participant;
      } catch (err) {
        if (err instanceof ApiError) {
          throw err;
        }
      }
    }

    const existingLocal = await findLocalParticipant(payload.email);
    if (existingLocal) {
      throw new Error('Email ini sudah terdaftar pada cache peserta.');
    }

    const now = new Date().toISOString();
    const pid = `WALKIN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const offlineParticipant: Participant = {
      participant_id: pid,
      full_name: payload.full_name,
      email: payload.email.toLowerCase(),
      role_category: 'Walk-In',
      institution: payload.institution,
      shirt_size: payload.shirt_size,
      checkin_status: payload.auto_checkin,
      checkin_timestamp: payload.auto_checkin ? now : null,
      checked_in_by: payload.auto_checkin ? user?.email ?? 'offline-staff' : null,
      swag_claimed: false,
      swag_claimed_at: null,
      swag_claimed_by: null,
      created_at: now,
      updated_at: now,
    };

    await upsertLocalParticipant(offlineParticipant);
    await enqueueOfflineAction({
      action_id: crypto.randomUUID(),
      type: 'WALK_IN',
      participant_id: pid,
      client_timestamp: now,
      payload: {
        full_name: payload.full_name,
        email: payload.email.toLowerCase(),
        role_category: 'Walk-In',
        institution: payload.institution,
        shirt_size: payload.shirt_size,
        auto_checkin: payload.auto_checkin,
      },
    });
    await refreshQueueCount();
    setParticipants((prev) => [offlineParticipant, ...prev]);
    return offlineParticipant;
  }

  async function handleImportRows(rows: ParsedImportRow[], mode: 'upsert' | 'skip_existing') {
    const res = await importParticipantsApi(rows, mode);
    await refreshAllData();
    return res;
  }

  async function handleAdminUpdate(
    participantId: string,
    payload: { checkin_status?: boolean; swag_claimed?: boolean }
  ) {
    const res = await adminUpdateParticipantApi(participantId, payload);
    await upsertLocalParticipant(res.participant);
    setParticipants((prev) =>
      prev.map((p) => (p.participant_id === res.participant.participant_id ? res.participant : p))
    );
    void fetchStatsApi()
      .then((s) => setStats(s.stats))
      .catch(() => {});
  }

  async function handleAdminDelete(participantId: string) {
    await adminDeleteParticipantApi(participantId);
    const remaining = participants.filter((p) => p.participant_id !== participantId);
    setParticipants(remaining);
    await cacheParticipantsLocally(remaining);
    void fetchStatsApi()
      .then((s) => setStats(s.stats))
      .catch(() => {});
  }

  async function handleClearAll() {
    await adminClearParticipantsApi();
    setParticipants([]);
    await cacheParticipantsLocally([]);
    void fetchStatsApi()
      .then((s) => setStats(s.stats))
      .catch(() => {});
  }

  if (!user) {
    return <AuthView onAuthenticated={(loggedInUser) => setUser(loggedInUser)} />;
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { id: 'scanner', label: 'Scan QR Check-In', shortLabel: 'Scan QR', icon: QrCode },
    { id: 'participants', label: 'Daftar Peserta', shortLabel: 'Peserta', icon: Users },
    { id: 'walkin', label: 'Registrasi Walk-In', shortLabel: 'Walk-In', icon: UserPlus },
    { id: 'dashboard', label: 'Dasbor & Laporan', shortLabel: 'Dasbor', icon: BarChart3 },
    { id: 'import', label: 'Impor CSV / XLSX', shortLabel: 'Impor', icon: Upload, adminOnly: true },
    { id: 'staff', label: 'Akun Panitia', shortLabel: 'Panitia', icon: Shield, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || user.role === 'Admin');
  const bottomNavItems = navItems.slice(0, 4);
  const checkedInCount = participants.filter((p) => p.checkin_status).length;

  return (
    <div className="min-h-screen bg-surface text-slate-100 flex flex-col">
      {/* Stitch Terminal Sticky Header */}
      <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-surface-border px-4 lg:px-6 h-14 flex items-center justify-between gap-4 shrink-0">
        <a
          href="#scanner"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('scanner');
          }}
          className="flex items-center gap-3 shrink-0"
        >
          <div className="w-9 h-9 rounded-lg bg-surface-container-high border border-surface-border flex items-center justify-center p-1.5 shadow-inner">
            <Terminal className="w-5 h-5 text-devfest-green" />
          </div>
          <div>
            <span className="font-display font-extrabold text-base tracking-tight text-white leading-none block">
              DevFest Bogor
            </span>
            <span className="font-mono text-[10px] text-devfest-green uppercase tracking-widest block mt-0.5">
              {TAB_SUBTITLES[activeTab]}
            </span>
          </div>
        </a>

        {/* Desktop quick tab links */}
        <nav
          className="hidden md:flex lg:hidden items-center gap-5 text-xs font-mono"
          aria-label="Navigasi tablet"
        >
          {visibleNav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === item.id
                  ? 'text-devfest-green font-bold underline underline-offset-8 decoration-2'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.shortLabel}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleOnlineMode}
            title={
              networkOnline
                ? 'Klik untuk beralih antara mode Online dan Simulasi Offline'
                : 'Koneksi perangkat sedang terputus'
            }
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono transition-colors border whitespace-nowrap cursor-pointer ${
              effectiveOnline
                ? 'bg-devfest-green/10 text-devfest-green border-devfest-green/30'
                : 'bg-devfest-amber/10 text-devfest-amber border-devfest-amber/30'
            }`}
          >
            {effectiveOnline ? (
              <>
                <Wifi className="w-3 h-3 shrink-0" />
                <span>ONLINE</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3 shrink-0" />
                <span>OFFLINE</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar sesi panitia"
            className="h-8 px-2.5 rounded-lg border border-surface-border bg-surface-container-high hover:bg-surface-border text-slate-300 hover:text-white text-xs font-mono inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 bg-surface-container border-r border-surface-border flex-col justify-between p-4 shrink-0">
          <div className="space-y-1.5">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full h-10 px-3 rounded-lg text-xs font-mono flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer border ${
                    isActive
                      ? 'bg-devfest-green/15 text-devfest-green border-devfest-green/35 font-bold'
                      : 'text-slate-300 border-transparent hover:bg-surface-container-high hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-surface-border space-y-3 text-xs">
            <div className="bg-surface-dim border border-surface-border rounded-lg p-3">
              <p className="font-display font-bold text-white truncate">{user.full_name}</p>
              <p className="font-mono text-[11px] text-slate-400 truncate mt-0.5">
                {user.role === 'Admin' ? 'Lead Organizer' : 'Panitia Registrasi'}
              </p>
              <p className="font-mono text-[11px] text-slate-500 truncate">{user.email}</p>
            </div>

            <div className="flex items-center justify-between font-mono text-[11px] text-slate-400 px-1">
              <span>KEHADIRAN</span>
              <span className="text-devfest-green font-bold tabular-nums">
                {checkedInCount} / {participants.length}
              </span>
            </div>

            <PWAInstallButton />
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8">
          <div className="max-w-5xl mx-auto space-y-4">
            {/* Offline & Sync Banner */}
            {(!effectiveOnline || pendingCount > 0 || syncNotice) && (
              <div
                role="status"
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono ${
                  !effectiveOnline
                    ? 'bg-devfest-amber/10 border-devfest-amber/35 text-devfest-amber'
                    : pendingCount > 0
                      ? 'bg-devfest-blue/10 border-devfest-blue/35 text-blue-200'
                      : 'bg-devfest-green/10 border-devfest-green/35 text-devfest-green'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {!effectiveOnline && <WifiOff className="w-4 h-4 shrink-0" />}
                  <span>
                    {!effectiveOnline
                      ? `MODE OFFLINE AKTIF — pencatatan check-in disimpan di perangkat (${pendingCount} antrean).`
                      : pendingCount > 0
                        ? `Koneksi pulih. Terdapat ${pendingCount} catatan offline siap disinkronkan.`
                        : syncNotice}
                  </span>
                </div>
                {effectiveOnline && pendingCount > 0 && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void flushOfflineQueue()}
                    className="h-9 px-3.5 rounded-lg bg-devfest-green hover:bg-devfest-green/90 disabled:opacity-50 text-black text-xs font-mono font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    {syncing ? 'MENYINKRONKAN...' : 'SINKRONKAN SEKARANG'}
                  </button>
                )}
              </div>
            )}

            {/* Compact Context Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
              <span>
                GOOGLE LOUNGE · GDG BOGOR · {user.full_name.toUpperCase()} ({user.role.toUpperCase()})
              </span>
              <div className="flex items-center gap-3">
                <span className="tabular-nums text-slate-300">
                  HADIR: <strong className="text-devfest-green">{checkedInCount}</strong> / {participants.length}
                </span>
                <div className="lg:hidden">
                  <PWAInstallButton />
                </div>
              </div>
            </div>

            {activeTab === 'scanner' && (
              <ScannerCheckInView
                participants={participants}
                isOnline={effectiveOnline}
                onCheckIn={handleCheckIn}
                onClaimSwag={handleClaimSwag}
                onGoToWalkIn={(prefill) => {
                  setWalkInPrefill(prefill ?? '');
                  setActiveTab('walkin');
                }}
                onShowQrTicket={(p) => setQrModalParticipant(p)}
              />
            )}

            {activeTab === 'participants' && (
              <ParticipantListView
                participants={participants}
                userRole={user.role}
                loading={loadingData}
                onCheckIn={handleCheckIn}
                onClaimSwag={handleClaimSwag}
                onAdminUpdate={handleAdminUpdate}
                onAdminDelete={handleAdminDelete}
                onShowQrTicket={(p) => setQrModalParticipant(p)}
                onNavigate={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'walkin' && (
              <WalkInFormView
                initialEmailOrQuery={walkInPrefill}
                onRegisterWalkIn={handleRegisterWalkIn}
                onShowQrTicket={(p) => setQrModalParticipant(p)}
              />
            )}

            {activeTab === 'dashboard' && (
              <DashboardReportView
                participants={participants}
                stats={stats}
                userRole={user.role}
                onRefresh={refreshAllData}
                onNavigate={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'import' && user.role === 'Admin' && (
              <ImportParticipantsView
                totalExisting={participants.length}
                onImportRows={handleImportRows}
                onClearAll={handleClearAll}
              />
            )}

            {activeTab === 'staff' && user.role === 'Admin' && (
              <StaffManagementView currentUserId={user.id} />
            )}
          </div>
        </main>
      </div>

      {/* Stitch Mobile Bottom Navigation (4 core tabs; Admin import & staff also reachable via Dasbor or tablet/desktop nav) */}
      <nav
        aria-label="Navigasi seluler"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container/95 backdrop-blur-lg border-t border-surface-border h-14 px-2 flex items-center justify-around"
      >
        {bottomNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex-1 h-11 flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                isActive ? 'text-devfest-green font-bold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[11px] font-mono tracking-tight">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <QrTicketModal
        participant={qrModalParticipant}
        onClose={() => setQrModalParticipant(null)}
      />
    </div>
  );
}
