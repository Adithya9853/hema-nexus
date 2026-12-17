import { useMemo } from 'react';
import {
  Activity,
  Bell,
  Bluetooth,
  FileText,
  QrCode,
  Share2,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { KpiStatCard } from '../components/charts/KpiStatCard.tsx';
import {
  HemaCard,
  SectionHeader,
  SkeletonBlock,
  StatusBanner,
} from '../components/ui/HemaPrimitives.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useBle } from '../contexts/BleContext.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import type { NavSection } from '../types/hema.ts';
import { formatDateTime, formatMeasurementValue } from '../utils/formatters.ts';

interface PatientDashboardPageProps {
  onNavigate: (section: NavSection) => void;
  onStartTest: (slug: string, mode?: 'ble' | 'manual') => void;
}

export function PatientDashboardPage({
  onNavigate,
  onStartTest,
}: PatientDashboardPageProps) {
  const { profile } = useAuth();
  const { state: bleState } = useBle();
  const {
    measurements,
    reports,
    patientShares,
    notifications,
    qrToken,
    loading,
  } = useHemaData();

  const activeShareCount = useMemo(
    () => patientShares.filter((s) => s.consentStatus === 'active').length,
    [patientShares],
  );

  const unreadAlerts = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  );

  const facilityVerifiedCount = useMemo(
    () => measurements.filter((m) => m.hospitalId !== null).length,
    [measurements],
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-32" />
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
            <div className="text-xs font-mono text-sky-300">
              PATIENT PORTAL · {profile?.patientCode}
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Welcome, {profile?.fullName || profile?.email}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              View your laboratory readings, download clinical PDF reports, present your encrypted Health QR at check-in, and control who can access your records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('my-qr')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#005EB8] hover:bg-[#004A94] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <QrCode className="w-4 h-4" />
              <span>Show My QR Code</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('share-records')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Share2 className="w-4 h-4" />
              <span>Share Records</span>
            </button>
            <button
              type="button"
              onClick={() => onStartTest('glucose')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Bluetooth className="w-4 h-4" />
              <span>
                {bleState === 'connected' ? 'Self-Check (BLE)' : 'Self-Check'}
              </span>
            </button>
          </div>
        </div>
      </HemaCard>

      {facilityVerifiedCount > 0 && (
        <StatusBanner
          variant="info"
          message={`${facilityVerifiedCount} clinical measurement(s) in your history were issued by an authorized Hospital or Diagnostic Centre and are preserved read-only for medical record integrity.`}
        />
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiStatCard
          label="My Biomarker Tests"
          value={measurements.length}
          hint="Personal & facility records"
          icon={Activity}
          tone="brand"
        />
        <KpiStatCard
          label="Diagnostic Reports"
          value={reports.length}
          hint="Available for PDF download"
          icon={FileText}
          tone="teal"
        />
        <KpiStatCard
          label="Active Record Shares"
          value={activeShareCount}
          hint="Consent-controlled access"
          icon={Share2}
          tone="neutral"
        />
        <KpiStatCard
          label="QR Check-In Status"
          value={qrToken?.status === 'active' ? 'Active' : 'Inactive'}
          hint={
            qrToken?.scanCount
              ? `${qrToken.scanCount} check-in scan(s)`
              : 'Ready for clinic check-in'
          }
          icon={QrCode}
          tone={qrToken?.status === 'active' ? 'teal' : 'amber'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HemaCard className="p-4 sm:p-5 space-y-3">
          <SectionHeader
            title="Latest Biomarkers & Vitals"
            subtitle="Read-only clinical records and personal self-checks"
            action={
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-semibold text-[#005EB8] dark:text-sky-400 hover:underline"
              >
                All Tests
              </button>
            }
          />
          {measurements.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No diagnostic readings recorded yet. Show your Health QR at an authorized clinic or record a personal self-check.
            </div>
          ) : (
            <div className="space-y-2">
              {measurements.slice(0, 6).map((m) => (
                <div
                  key={m.id}
                  className="px-3 py-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {m.testName}
                      {m.hospitalId !== null && (
                        <span className="ml-2 text-[11px] font-mono text-[#005EB8] dark:text-sky-400">
                          Facility Verified
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDateTime(m.measuredAt)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-semibold">
                      {formatMeasurementValue(m)} {m.unit}
                    </div>
                    <div
                      className={`text-[11px] font-semibold uppercase ${
                        m.status === 'normal'
                          ? 'text-teal-700 dark:text-teal-400'
                          : m.status === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {m.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </HemaCard>

        <HemaCard className="p-4 sm:p-5 space-y-3">
          <SectionHeader
            title="Verified Reports & Trends"
            subtitle="Download PDF summaries or inspect health trajectory"
            action={
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-semibold text-[#005EB8] dark:text-sky-400 hover:underline"
              >
                Open Reports
              </button>
            }
          />
          {reports.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No diagnostic PDF reports available yet.
            </div>
          ) : (
            <div className="space-y-2">
              {reports.slice(0, 4).map((r) => (
                <div
                  key={r.id}
                  className="px-3 py-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{r.title}</div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {r.reportCode} · {formatDateTime(r.generatedAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('reports')}
                    className="text-xs font-semibold text-[#005EB8] dark:text-sky-400 hover:underline shrink-0"
                  >
                    View PDF
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E2E42] grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('trends')}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
            >
              <TrendingUp className="w-3.5 h-3.5 text-[#005EB8] dark:text-sky-400" />
              <span>Health Trends</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
            >
              <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Alerts ({unreadAlerts})</span>
            </button>
          </div>
        </HemaCard>
      </div>

      <HemaCard className="p-4 sm:p-5 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
        <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Educational Health Notice: Insights and trend summaries in your Patient Portal are informational only and do not alter laboratory measurements, clinical reference ranges, or replace evaluation by a licensed physician.
        </p>
      </HemaCard>
    </div>
  );
}
