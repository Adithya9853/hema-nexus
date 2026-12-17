import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  Building2,
  CheckCircle2,
  Clock,
  FlaskConical,
  QrCode,
  ShieldCheck,
  Users,
  Wrench,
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
import { formatDateTime, formatMeasurementValue } from '../utils/formatters.ts';
import { canReviewClinicalResults, formatRoleLabel } from '../utils/rbac.ts';

interface HospitalOverviewPageProps {
  onNavigate: (section: NavSection) => void;
  onStartTest: (slug: string, mode?: 'ble' | 'manual') => void;
}

export function HospitalOverviewPage({
  onNavigate,
  onStartTest,
}: HospitalOverviewPageProps) {
  const { profile } = useAuth();
  const {
    activeFacility,
    facilityOverview,
    facilityQueue,
    patients,
    measurements,
    devices,
    calibrations,
    loading,
    updateTestSession,
    registerHospital,
  } = useHemaData();

  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const [newHospName, setNewHospName] = useState('');
  const [creatingFacility, setCreatingFacility] = useState(false);

  const canReview = canReviewClinicalResults(profile?.role);

  const reviewQueue = useMemo(() => {
    return facilityQueue
      .filter(
        (s) => s.queueStatus === 'awaiting_review' || s.queueStatus === 'flagged',
      )
      .slice(0, 8);
  }, [facilityQueue]);

  const flaggedMeasurements = useMemo(() => {
    return measurements
      .filter((m) => m.status !== 'normal' || m.verificationStatus === 'FLAGGED')
      .slice(0, 6);
  }, [measurements]);

  const maintenanceDevices = useMemo(() => {
    return devices.filter(
      (d) =>
        d.calibrationStatus === 'due' ||
        d.calibrationStatus === 'overdue' ||
        d.calibrationStatus === 'uncalibrated',
    );
  }, [devices]);

  const patientNameById = useMemo(
    () => new Map(patients.map((p) => [p.id, p])),
    [patients],
  );

  const handleMarkReviewed = async (sessionId: number) => {
    setReviewingId(sessionId);
    setActionErr(null);
    setActionMsg(null);
    try {
      await updateTestSession(sessionId, {
        queueStatus: 'completed',
        sessionStatus: 'completed',
        completionStatus: 'complete',
        markReviewed: true,
      });
      setActionMsg('Diagnostic session verified and marked as completed.');
    } catch (err) {
      setActionErr(
        err instanceof Error
          ? err.message
          : 'Unable to verify diagnostic session.',
      );
    } finally {
      setReviewingId(null);
    }
  };

  const handleCreateFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHospName.trim()) return;
    setCreatingFacility(true);
    setActionErr(null);
    try {
      await registerHospital({
        name: newHospName.trim(),
        facilityType: 'hospital',
      });
      setNewHospName('');
      setActionMsg('Hospital facility profile registered and linked.');
    } catch (err) {
      setActionErr(
        err instanceof Error ? err.message : 'Unable to register facility.',
      );
    } finally {
      setCreatingFacility(false);
    }
  };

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
            <div className="flex flex-wrap items-center gap-2 text-xs text-sky-300 font-mono">
              <Building2 className="w-3.5 h-3.5" />
              <span>
                {activeFacility?.name || 'Hema Nexus Clinical Facility'}
              </span>
              <span>·</span>
              <span>{formatRoleLabel(profile?.role)}</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Hospital Clinical Operations
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Manage patient admissions, QR identity verification, multi-parameter diagnostics, clinician review queues, and analyzer readiness from one clinical command view.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('qr-scan')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#005EB8] hover:bg-[#004A94] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <QrCode className="w-4 h-4" />
              <span>Scan Patient QR</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('patients')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Users className="w-4 h-4" />
              <span>Patients</span>
            </button>
            <button
              type="button"
              onClick={() => onStartTest('glucose')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FlaskConical className="w-4 h-4" />
              <span>Run Diagnostic</span>
            </button>
          </div>
        </div>
      </HemaCard>

      {actionMsg && (
        <StatusBanner
          variant="success"
          message={actionMsg}
          onDismiss={() => setActionMsg(null)}
        />
      )}
      {actionErr && (
        <StatusBanner
          variant="error"
          message={actionErr}
          onDismiss={() => setActionErr(null)}
        />
      )}

      {!activeFacility && (
        <HemaCard className="p-4 sm:p-5">
          <form
            onSubmit={handleCreateFacility}
            className="flex flex-col sm:flex-row sm:items-end gap-3"
          >
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Link Your Hospital Facility
              </label>
              <input
                type="text"
                required
                value={newHospName}
                onChange={(e) => setNewHospName(e.target.value)}
                placeholder="Enter Hospital Name (e.g., St. Jude General Hospital)"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={creatingFacility}
              className="min-h-[40px] px-4 rounded-lg hn-btn-primary text-xs font-semibold shrink-0"
            >
              {creatingFacility ? 'Linking...' : 'Register Facility'}
            </button>
          </form>
        </HemaCard>
      )}

      {/* 8 Hospital Overview Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiStatCard
          label="Total Patients"
          value={facilityOverview?.totalPatients ?? patients.length}
          hint="Registered & consented charts"
          icon={Users}
          tone="brand"
        />
        <KpiStatCard
          label="Tests Today"
          value={facilityOverview?.testsToday ?? 0}
          hint="Recorded since 00:00 UTC"
          icon={Activity}
          tone="teal"
        />
        <KpiStatCard
          label="Awaiting Review"
          value={facilityOverview?.awaitingReviewCount ?? reviewQueue.length}
          hint="Pending clinician sign-off"
          icon={Clock}
          tone="amber"
        />
        <KpiStatCard
          label="Completed Tests"
          value={facilityOverview?.completedTestsCount ?? 0}
          hint="Verified diagnostic sessions"
          icon={CheckCircle2}
          tone="teal"
        />
        <KpiStatCard
          label="Flagged Results"
          value={
            facilityOverview?.flaggedResultsCount ?? flaggedMeasurements.length
          }
          hint="Outside clinical bounds"
          icon={AlertTriangle}
          tone="rose"
        />
        <KpiStatCard
          label="Connected Devices"
          value={
            facilityOverview?.connectedDevicesCount ??
            devices.filter((d) => d.status === 'connected').length
          }
          hint={`${devices.length} total facility analyzers`}
          icon={Bluetooth}
          tone="brand"
        />
        <KpiStatCard
          label="Maintenance Alerts"
          value={
            facilityOverview?.maintenanceAlertsCount ?? maintenanceDevices.length
          }
          hint={`${calibrations.length} calibration logs`}
          icon={Wrench}
          tone={
            (facilityOverview?.maintenanceAlertsCount ?? 0) > 0
              ? 'amber'
              : 'neutral'
          }
        />
        <KpiStatCard
          label="Facility Staff"
          value={facilityOverview?.staffCount ?? 1}
          hint="Active clinicians & operators"
          icon={ShieldCheck}
          tone="neutral"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HemaCard className="p-4 sm:p-5 space-y-3">
          <SectionHeader
            title="Clinical Review Queue"
            subtitle="Sessions awaiting physician review or flagged for follow-up"
            action={
              <button
                type="button"
                onClick={() => onNavigate('tests')}
                className="text-xs font-semibold text-[#005EB8] dark:text-sky-400 hover:underline"
              >
                New Diagnostic Test
              </button>
            }
          />
          {reviewQueue.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              All completed hospital sessions have been reviewed.
            </div>
          ) : (
            <div className="space-y-2">
              {reviewQueue.map((sess) => (
                <div
                  key={sess.id}
                  className="p-3 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold">
                        {sess.sessionCode}
                      </span>
                      <span
                        className={`font-semibold uppercase text-[11px] ${
                          sess.queueStatus === 'flagged'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {sess.queueStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                      {sess.patientName || 'Unassigned Patient'} ·{' '}
                      {sess.selectedParameters.join(', ')}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDateTime(sess.startedAt)}
                    </div>
                  </div>
                  {canReview && (
                    <button
                      type="button"
                      disabled={reviewingId === sess.id}
                      onClick={() => void handleMarkReviewed(sess.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg hn-btn-primary text-xs font-semibold shrink-0 disabled:opacity-50"
                    >
                      {reviewingId === sess.id ? 'Verifying...' : 'Mark Reviewed'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </HemaCard>

        <HemaCard className="p-4 sm:p-5 space-y-3">
          <SectionHeader
            title="Recent Patient Activity & Flagged Results"
            subtitle="Latest clinical measurements across assigned charts"
            action={
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-semibold text-[#005EB8] dark:text-sky-400 hover:underline"
              >
                Full History
              </button>
            }
          />
          {measurements.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No diagnostic measurements recorded for this hospital yet.
            </div>
          ) : (
            <div className="space-y-2">
              {measurements.slice(0, 6).map((m) => {
                const pat = m.patientRecordId
                  ? patientNameById.get(m.patientRecordId)
                  : null;
                return (
                  <div
                    key={m.id}
                    className="px-3 py-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        {m.testName}
                        {pat ? ` · ${pat.fullName}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateTime(m.measuredAt)} · {m.verificationStatus}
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
                );
              })}
            </div>
          )}
        </HemaCard>
      </div>
    </div>
  );
}
