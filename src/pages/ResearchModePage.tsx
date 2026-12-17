import { useCallback, useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Download,
  FileDown,
  Filter,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { HemaCard, StatusBanner } from '../components/ui/HemaPrimitives.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { apiRequest, apiRequestText } from '../services/api/client.ts';
import type { NavSection } from '../types/hema.ts';

interface ResearchModePageProps {
  onNavigate?: (section: NavSection) => void;
}

interface ResearchAnalyticsResponse {
  scope: {
    hospitalId: number | null;
    role: string;
    includeSimulated: boolean;
    deidentifiedNotice: string;
  };
  kpis: {
    totalSessions: number;
    completedSessions: number;
    failedSessions: number;
    completionRatePct: number;
    failedTestRatePct: number;
    totalMeasurements: number;
    simulatedMeasurementsCount: number;
    realMeasurementsCount: number;
    repeatTestsCount: number;
    repeatTestFrequencyPct: number;
    calibrationFailuresCount: number;
    totalCalibrationsCount: number;
    deviceErrorCount: number;
  };
  rejectionReasons: { reason: string; count: number }[];
  deviceErrorsByCode: { errorCode: string; count: number }[];
  parameterBreakdown: {
    testType: string;
    total: number;
    simulated: number;
    real: number;
    abnormal: number;
  }[];
  stripBatchPatterns: {
    lotNumber: string;
    stripCode: string;
    testSlug: string;
    qcStatus: string;
    damageReported: boolean;
    usageCount: number;
    measurementsLinked: number;
    rejectedCount: number;
  }[];
  operatorWorkflowMetrics: {
    operatorLabel: string;
    sessionsRun: number;
    failedSessions: number;
  }[];
}

export function ResearchModePage({ onNavigate }: ResearchModePageProps) {
  const { profile } = useAuth();
  const { testCatalog, hospitals, devices } = useHemaData();

  const isAuthorized =
    profile?.role === 'admin' ||
    profile?.role === 'hospital_operator' ||
    profile?.role === 'clinician';

  const [testFilter, setTestFilter] = useState('all');
  const [hospitalFilter, setHospitalFilter] = useState('');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [includeSimulated, setIncludeSimulated] = useState(true);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [data, setData] = useState<ResearchAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (testFilter !== 'all') params.set('testType', testFilter);
    if (profile?.role === 'admin' && hospitalFilter) {
      params.set('hospitalId', hospitalFilter);
    }
    if (deviceFilter) params.set('deviceId', deviceFilter);
    params.set('includeSimulated', includeSimulated ? 'true' : 'false');
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    return params.toString();
  }, [
    testFilter,
    profile?.role,
    hospitalFilter,
    deviceFilter,
    includeSimulated,
    fromDate,
    toDate,
  ]);

  const loadAnalytics = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = buildQueryString();
      const res = await apiRequest<ResearchAnalyticsResponse>(
        `/api/research/analytics?${qs}`,
      );
      setData(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to load de-identified research analytics.',
      );
    } finally {
      setLoading(false);
    }
  }, [isAuthorized, buildQueryString]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setErrorMsg(null);
    try {
      const qs = buildQueryString();
      const csvText = await apiRequestText(`/api/research/export.csv?${qs}`);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hema-nexus-research-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to export CSV.',
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();

    doc.setFillColor(11, 34, 57);
    doc.rect(0, 0, pageW, 78, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('HEMA NEXUS · DE-IDENTIFIED RESEARCH & QUALITY SUMMARY', 36, 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(
      `Generated ${new Date().toLocaleString()} | Role: ${data.scope.role} | Simulated Included: ${
        data.scope.includeSimulated ? 'Yes' : 'No'
      }`,
      36,
      56,
    );

    let y = 104;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('De-Identified Operational & Quality KPIs', 36, y);
    y += 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);

    const kpiLines = [
      `Total Test Sessions: ${data.kpis.totalSessions} (Completed ${data.kpis.completedSessions} · Completion ${data.kpis.completionRatePct}%)`,
      `Failed Sessions: ${data.kpis.failedSessions} (${data.kpis.failedTestRatePct}%)`,
      `Measurements Analyzed: ${data.kpis.totalMeasurements} (Real ${data.kpis.realMeasurementsCount} · Simulated ${data.kpis.simulatedMeasurementsCount})`,
      `Repeat Test Attempts: ${data.kpis.repeatTestsCount} (${data.kpis.repeatTestFrequencyPct}% of integrity events)`,
      `Calibration Failures / Expiries: ${data.kpis.calibrationFailuresCount} of ${data.kpis.totalCalibrationsCount}`,
      `Device Error Events: ${data.kpis.deviceErrorCount}`,
    ];
    for (const line of kpiLines) {
      doc.text(`• ${line}`, 42, y);
      y += 16;
    }

    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Biomarker Volume Breakdown (De-Identified)', 36, y);
    y += 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const row of data.parameterBreakdown.slice(0, 12)) {
      doc.text(
        `${row.testType}: Total ${row.total} | Real ${row.real} | Simulated ${row.simulated} | Out-of-range ${row.abnormal}`,
        42,
        y,
      );
      y += 15;
    }

    doc.save(`hema-nexus-research-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  if (!isAuthorized) {
    return (
      <HemaCard className="p-8 text-center max-w-xl mx-auto my-8 space-y-3">
        <div className="h-11 w-11 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="font-display text-xl font-bold">
          Clinical / Research Role Required
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          Hema Research Mode exposes aggregated facility quality indicators strictly to <span className="font-mono">clinician</span>, <span className="font-mono">hospital_operator</span>, and <span className="font-mono">admin</span> accounts isolated to their authorized facility scope.
        </p>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="min-h-[40px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold"
          >
            Return to Clinical Overview
          </button>
        )}
      </HemaCard>
    );
  }

  return (
    <div className="space-y-6">
      <HemaCard variant="clinical" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-mono uppercase tracking-wider text-[#005EB8] dark:text-sky-300 font-semibold">
              Role-Gated · Hospital-Isolated · Strictly De-Identified
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              Hema Research Mode
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
              Operational reliability, strip batch defect trends, repeat-test frequency, calibration failure rates, and de-identified biomarker distributions. Patient names, emails, and UHIDs are never exposed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!data}
              onClick={handleExportPdf}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#0D1622] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <FileDown className="w-4 h-4" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              disabled={exportingCsv}
              onClick={() => void handleExportCsv()}
              className="min-h-[40px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {exportingCsv ? 'Exporting...' : 'Export De-Identified CSV'}
              </span>
            </button>
          </div>
        </div>
      </HemaCard>

      {errorMsg && (
        <StatusBanner
          variant="error"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      {data && (
        <StatusBanner variant="info" message={data.scope.deidentifiedNotice} />
      )}

      {/* Filters */}
      <HemaCard className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Filter className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
          <span>Cohort & Quality Filters</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <select
            value={testFilter}
            onChange={(e) => setTestFilter(e.target.value)}
            className="min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
          >
            <option value="all">All Biomarkers</option>
            {testCatalog.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.testName}
              </option>
            ))}
          </select>

          {profile?.role === 'admin' && (
            <select
              value={hospitalFilter}
              onChange={(e) => setHospitalFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
            >
              <option value="">All Facilities (Admin Scope)</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.hospitalCode})
                </option>
              ))}
            </select>
          )}

          <select
            value={deviceFilter}
            onChange={(e) => setDeviceFilter(e.target.value)}
            className="min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
          >
            <option value="">All Readers</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.deviceName}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="Start date"
            className="min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="End date"
            className="min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
          />

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={includeSimulated}
                onChange={(e) => setIncludeSimulated(e.target.checked)}
              />
              <span>Include Simulated</span>
            </label>
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              disabled={loading}
              aria-label="Refresh research metrics"
              className="h-9 w-9 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] flex items-center justify-center"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        </div>
      </HemaCard>

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Session Completion
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono">
                {data.kpis.completionRatePct}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {data.kpis.completedSessions} / {data.kpis.totalSessions} sessions
              </div>
            </HemaCard>

            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Failed Test Rate
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono text-rose-700 dark:text-rose-400">
                {data.kpis.failedTestRatePct}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {data.kpis.failedSessions} failed sessions
              </div>
            </HemaCard>

            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Repeat-Test Rate
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono">
                {data.kpis.repeatTestFrequencyPct}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {data.kpis.repeatTestsCount} controlled retests
              </div>
            </HemaCard>

            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Calibration Failures
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono">
                {data.kpis.calibrationFailuresCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Of {data.kpis.totalCalibrationsCount} calibrations
              </div>
            </HemaCard>

            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Real vs Simulated
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono">
                {data.kpis.realMeasurementsCount}
                <span className="text-sm font-normal text-amber-700 dark:text-amber-300">
                  {' '}
                  / {data.kpis.simulatedMeasurementsCount} sim
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Total {data.kpis.totalMeasurements} readings
              </div>
            </HemaCard>
          </div>

          {/* Biomarker Distribution Chart */}
          <HemaCard className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
              <h2 className="font-display text-base font-semibold">
                De-Identified Biomarker Volume (Real vs Simulated vs Abnormal)
              </h2>
            </div>

            {data.parameterBreakdown.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#D5E0EC] dark:border-[#1E2E42] rounded-xl">
                No measurement volume matches the active filter cohort.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.parameterBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="testType" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="real" name="Clinical / Real" fill="#005EB8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="simulated" name="Simulated" fill="#D97706" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="abnormal" name="Out-of-Range" fill="#E11D48" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </HemaCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <HemaCard className="p-5 space-y-3">
              <h2 className="font-display text-base font-semibold">
                Integrity Engine Rejection Reasons
              </h2>
              {data.rejectionReasons.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Zero Integrity Engine rejections in this cohort.
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.rejectionReasons.map((r) => (
                    <div
                      key={r.reason}
                      className="p-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] flex items-center justify-between gap-2"
                    >
                      <span>{r.reason}</span>
                      <span className="font-mono font-bold">{r.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </HemaCard>

            <HemaCard className="p-5 space-y-3">
              <h2 className="font-display text-base font-semibold">
                De-Identified Operator Workflow Volume
              </h2>
              {data.operatorWorkflowMetrics.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No operator session activity recorded in this cohort.
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.operatorWorkflowMetrics.map((op) => (
                    <div
                      key={op.operatorLabel}
                      className="p-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] flex items-center justify-between gap-2 font-mono"
                    >
                      <span>{op.operatorLabel}</span>
                      <span>
                        {op.sessionsRun} sessions · {op.failedSessions} failed
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </HemaCard>
          </div>
        </>
      )}
    </div>
  );
}
