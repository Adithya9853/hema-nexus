import { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  Building2,
  ClipboardList,
  FlaskConical,
  Package,
  QrCode,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { KpiStatCard } from '../components/charts/KpiStatCard.tsx';
import {
  HemaCard,
  SectionHeader,
  SkeletonBlock,
  StatusBanner,
} from '../components/ui/HemaPrimitives.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import type { NavSection } from '../types/hema.ts';
import { formatDateTime } from '../utils/formatters.ts';
import { formatRoleLabel } from '../utils/rbac.ts';

interface SmallMedicalDashboardPageProps {
  onNavigate: (section: NavSection) => void;
  onStartTest: (slug: string, mode?: 'ble' | 'manual') => void;
  onStartTestForPatient?: (
    slug: string,
    patientRecordId?: number | null,
    sessionId?: number | null,
  ) => void;
}

export function SmallMedicalDashboardPage({
  onNavigate,
  onStartTest,
  onStartTestForPatient,
}: SmallMedicalDashboardPageProps) {
  const { profile } = useAuth();
  const {
    activeFacility,
    facilityOverview,
    facilityQueue,
    facilityConsumables,
    devices,
    loading,
  } = useHemaData();

  const activeQueue = useMemo(
    () =>
      facilityQueue
        .filter(
          (q) =>
            q.queueStatus === 'queued' ||
            q.queueStatus === 'in_progress' ||
            q.queueStatus === 'awaiting_review' ||
            q.queueStatus === 'flagged',
        )
        .slice(0, 6),
    [facilityQueue],
  );

  const lowStockItems = useMemo(
    () =>
      facilityConsumables.filter(
        (c) => c.quantityOnHand <= c.reorderLevel,
      ),
    [facilityConsumables],
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-28" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-24" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <HemaCard variant="clinical" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-sky-300">
              <Building2 className="w-3.5 h-3.5" />
              <span>
                {activeFacility?.name || 'Small Medical & Diagnostic Centre'}
              </span>
              <span>·</span>
              <span>{formatRoleLabel(profile?.role)}</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Diagnostic Centre Rapid Operations
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Streamlined walk-in intake, QR check-in, authorized diagnostic testing, queue tracking, PDF report delivery, and reagent consumables control.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('walk-in')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#005EB8] hover:bg-[#004A94] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              <span>Walk-In Intake</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('qr-scan')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <QrCode className="w-4 h-4" />
              <span>Scan Patient QR</span>
            </button>
            <button
              type="button"
              onClick={() => onStartTest('glucose')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FlaskConical className="w-4 h-4" />
              <span>Run Test</span>
            </button>
          </div>
        </div>
      </HemaCard>

      <StatusBanner
        variant="info"
        message={
          activeFacility && !activeFacility.staffQualificationVerified
            ? `${activeFacility.name} staff qualification verification is pending—diagnostic submissions are restricted until verified.`
            : 'Diagnostic Scope Guard Active: Testing is strictly limited to authorized diagnostic parameters. Medicine dispensing and prescriptions are disabled in Diagnostic Centre mode.'
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiStatCard
          label="Walk-Ins Today"
          value={facilityOverview?.walkInTodayCount ?? 0}
          icon={UserPlus}
          tone="brand"
        />
        <KpiStatCard
          label="Active Queue"
          value={facilityOverview?.queuedCount ?? activeQueue.length}
          icon={ClipboardList}
          tone="amber"
        />
        <KpiStatCard
          label="Tests Today"
          value={facilityOverview?.testsToday ?? 0}
          icon={Activity}
          tone="teal"
        />
        <KpiStatCard
          label="Flagged Results"
          value={facilityOverview?.flaggedResultsCount ?? 0}
          icon={AlertTriangle}
          tone="rose"
        />
        <KpiStatCard
          label="Connected Devices"
          value={
            facilityOverview?.connectedDevicesCount ??
            devices.filter((d) => d.status === 'connected').length
          }
          icon={Bluetooth}
          tone="brand"
        />
        <KpiStatCard
          label="Low Stock Items"
          value={facilityOverview?.lowStockConsumablesCount ?? lowStockItems.length}
          icon={Package}
          tone={lowStockItems.length > 0 ? 'amber' : 'neutral'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HemaCard className="p-4 sm:p-5 space-y-3">
          <SectionHeader
            title="Live Diagnostic Queue"
            subtitle="Active walk-in and scheduled patient tests"
            action={
              <button
                type="button"
                onClick={() => onNavigate('queue')}
                className="text-xs font-semibold text-[#005EB8] dark:text-sky-400 hover:underline"
              >
                Open Full Queue
              </button>
            }
          />
          {activeQueue.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No active patients waiting in the queue. Check in a walk-in or scan a Patient QR card.
            </div>
          ) : (
            <div className="space-y-2">
              {activeQueue.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      {item.patientName || 'Walk-in Patient'}{' '}
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        ({item.patientUhid || item.sessionCode})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.selectedParameters.join(', ')} ·{' '}
                      {formatDateTime(item.startedAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono uppercase text-[#005EB8] dark:text-sky-400">
                      {item.queueStatus.replace(/_/g, ' ')}
                    </span>
                    {onStartTestForPatient &&
                      item.selectedParameters[0] &&
                      item.queueStatus === 'queued' && (
                        <button
                          type="button"
                          onClick={() =>
                            onStartTestForPatient(
                              item.selectedParameters[0],
                              item.patientRecordId,
                              item.id,
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg hn-btn-primary text-xs font-semibold"
                        >
                          Run
                        </button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </HemaCard>

        <HemaCard className="p-4 sm:p-5 space-y-3">
          <SectionHeader
            title="Consumables & Stock Alerts"
            subtitle="Reagent strips, lancets, cuvettes, and diagnostic supplies"
            action={
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-semibold text-[#005EB8] dark:text-sky-400 hover:underline"
              >
                Manage Inventory
              </button>
            }
          />
          {lowStockItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-6 h-6 mx-auto mb-1.5 text-teal-600" />
              All diagnostic consumables are above reorder thresholds.
            </div>
          ) : (
            <div className="space-y-2">
              {lowStockItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/25 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-amber-950 dark:text-amber-100">
                      {item.itemName}
                    </div>
                    <div className="text-[11px] text-amber-800 dark:text-amber-300">
                      {item.category.replace(/_/g, ' ')}
                      {item.lotNumber ? ` · Lot ${item.lotNumber}` : ''}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-amber-900 dark:text-amber-200">
                    {item.quantityOnHand} {item.unit} left
                  </div>
                </div>
              ))}
            </div>
          )}
        </HemaCard>
      </div>
    </div>
  );
}
