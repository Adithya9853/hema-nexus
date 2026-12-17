import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  ClipboardList,
  FileBadge2,
  FileText,
  Globe,
  MessageSquarePlus,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { HemaCard, StatusBanner } from '../components/ui/HemaPrimitives.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { apiRequest } from '../services/api/client.ts';
import type {
  ClinicalAnnotationRecord,
  DiagnosticVerificationEventRecord,
  HospitalRecord,
  MeasurementRecord,
  NavSection,
  PatientRecord,
  ReportRecord,
  ResultPassportRecord,
  TestSessionRecord,
} from '../types/hema.ts';
import {
  formatDateTime,
  formatMeasurementValue,
  getStatusDisplay,
  getVerificationStatusDisplay,
} from '../utils/formatters.ts';

interface ClinicalBridgePageProps {
  onNavigate?: (section: NavSection) => void;
  onOpenPassport?: (passportCode: string) => void;
}

interface ClinicalBridgeResponse {
  patient: PatientRecord;
  hospital: HospitalRecord | null;
  measurements: MeasurementRecord[];
  reports: ReportRecord[];
  passports: ResultPassportRecord[];
  sessions: TestSessionRecord[];
  verificationEvents: DiagnosticVerificationEventRecord[];
  annotations: ClinicalAnnotationRecord[];
  interoperability: {
    abdmSchemaReady: boolean;
    abdmCertifiedIntegration: boolean;
    abhaAddress: string | null;
    notice: string;
  };
}

export function ClinicalBridgePage({
  onNavigate,
  onOpenPassport,
}: ClinicalBridgePageProps) {
  const { profile } = useAuth();
  const { patients, refreshAll } = useHemaData();

  const [selectedPatientId, setSelectedPatientId] = useState<string>(() =>
    patients[0] ? String(patients[0].id) : '',
  );
  const [data, setData] = useState<ClinicalBridgeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Clinician Annotation + ABHA-ready form
  const [noteType, setNoteType] = useState<
    'clinician_note' | 'followup' | 'quality_review' | 'abdm_metadata'
  >('clinician_note');
  const [content, setContent] = useState('');
  const [followupDate, setFollowupDate] = useState('');
  const [abhaReadyRef, setAbhaReadyRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canWriteNotes =
    profile?.role === 'clinician' ||
    profile?.role === 'hospital_operator' ||
    profile?.role === 'admin';

  useEffect(() => {
    if (!selectedPatientId && patients[0]) {
      setSelectedPatientId(String(patients[0].id));
    }
  }, [patients, selectedPatientId]);

  const loadBridge = useCallback(async (patientId: string) => {
    if (!patientId) {
      setData(null);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<ClinicalBridgeResponse>(
        `/api/clinical-bridge/patient/${patientId}`,
      );
      setData(res);
      setAbhaReadyRef(res.patient.abhaReadyRef || '');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to load Clinical Bridge record.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBridge(selectedPatientId);
  }, [selectedPatientId, loadBridge]);

  const handleSaveAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatientId || !content.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(
        `/api/clinical-bridge/patient/${selectedPatientId}/annotations`,
        {
          method: 'POST',
          body: {
            noteType,
            content: content.trim(),
            followupDate: followupDate || null,
            abhaReadyRef: abhaReadyRef.trim() || undefined,
          },
        },
      );
      setContent('');
      setFollowupDate('');
      setStatusMsg('Clinician note and follow-up metadata saved.');
      await loadBridge(selectedPatientId);
      await refreshAll();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save clinical note.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <HemaCard variant="clinical" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-mono uppercase tracking-wider text-[#005EB8] dark:text-sky-300 font-semibold">
              Longitudinal Clinical Continuity & ABDM-Ready Bridge
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              Advanced Clinical Bridge
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
              Unified patient diagnostic record combining longitudinal measurements, SHA-256 Result Passports, verified reports, integrity retest history, clinician annotations, and ABDM/ABHA-ready identifier structure.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('tests')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg hn-btn-primary text-xs font-semibold shrink-0"
            >
              Start Patient Diagnostic
            </button>
          )}
        </div>
      </HemaCard>

      {statusMsg && (
        <StatusBanner
          variant="success"
          message={statusMsg}
          onDismiss={() => setStatusMsg(null)}
        />
      )}
      {errorMsg && (
        <StatusBanner
          variant="error"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      {/* Patient Selector */}
      <HemaCard className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <UserCheck className="w-4 h-4 text-[#005EB8] dark:text-sky-300 shrink-0" />
          <select
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            className="w-full sm:max-w-md min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs sm:text-sm"
          >
            {patients.length === 0 ? (
              <option value="">No patient records registered</option>
            ) : (
              patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.uhid})
                </option>
              ))
            )}
          </select>
        </div>
        <button
          type="button"
          disabled={!selectedPatientId || loading}
          onClick={() => void loadBridge(selectedPatientId)}
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] text-xs font-medium flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Record</span>
        </button>
      </HemaCard>

      {patients.length === 0 && (
        <HemaCard className="p-8 text-center space-y-3">
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            No hospital patient UHID records exist yet. Register a patient inside the Test Center or Guided Measurement Workflow to inspect their longitudinal Clinical Bridge timeline.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('tests')}
              className="min-h-[40px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold"
            >
              Open Test Center
            </button>
          )}
        </HemaCard>
      )}

      {data && (
        <>
          {/* Patient + ABDM Interoperability Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <HemaCard className="lg:col-span-7 p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-xs font-bold text-[#005EB8] dark:text-sky-300">
                    {data.patient.uhid}
                  </div>
                  <h2 className="font-display text-lg font-bold">
                    {data.patient.fullName}
                  </h2>
                </div>
                {data.hospital && (
                  <span className="px-2.5 py-1 rounded border border-[#D5E0EC] dark:border-[#1E2E42] text-xs font-medium">
                    {data.hospital.name}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Measurements
                  </div>
                  <div className="font-mono font-bold text-base">
                    {data.measurements.length}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Result Passports
                  </div>
                  <div className="font-mono font-bold text-base">
                    {data.passports.length}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Clinical Reports
                  </div>
                  <div className="font-mono font-bold text-base">
                    {data.reports.length}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Quality Audits
                  </div>
                  <div className="font-mono font-bold text-base">
                    {data.verificationEvents.length}
                  </div>
                </div>
              </div>
            </HemaCard>

            <HemaCard className="lg:col-span-5 p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
                  <span className="font-display text-sm font-semibold">
                    ABDM / ABHA Interoperability
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-[10px] font-mono text-amber-800 dark:text-amber-300">
                  Schema Ready · Gateway Disconnected
                </span>
              </div>
              <div className="text-xs font-mono">
                ABHA Address / Health ID:{' '}
                <span className="font-semibold">
                  {data.interoperability.abhaAddress || 'Not linked'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {data.interoperability.notice}
              </p>
            </HemaCard>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Left: Measurements & Result Passports */}
            <div className="xl:col-span-7 space-y-5">
              <HemaCard className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
                  <h2 className="font-display text-base font-semibold">
                    Longitudinal Diagnostic History ({data.measurements.length})
                  </h2>
                </div>
                {data.measurements.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No measurements recorded for this patient yet.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {data.measurements.map((m) => {
                      const st = getStatusDisplay(m.status);
                      const verif = getVerificationStatusDisplay(
                        m.verificationStatus,
                      );
                      const passport = data.passports.find(
                        (p) => p.measurementId === m.id,
                      );
                      return (
                        <div
                          key={m.id}
                          className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">{m.testName}</span>
                              <span className="font-mono font-bold tabular-nums-mono">
                                {formatMeasurementValue(m)} {m.unit}
                              </span>
                              <span className={`font-semibold ${st.textClass}`}>
                                {st.glyph} {st.label}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${verif.borderClass} ${verif.textClass}`}
                              >
                                {verif.label}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {formatDateTime(m.measuredAt)}
                            </div>
                          </div>
                          {passport && onOpenPassport && (
                            <button
                              type="button"
                              onClick={() => onOpenPassport(passport.passportCode)}
                              className="px-2.5 py-1 rounded border border-sky-300 dark:border-sky-500/40 text-[11px] font-mono font-semibold text-[#005EB8] dark:text-sky-300 flex items-center gap-1 shrink-0"
                            >
                              <FileBadge2 className="w-3.5 h-3.5" />
                              <span>{passport.passportCode}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </HemaCard>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <HemaCard className="p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
                    <h2 className="font-display text-sm font-semibold">
                      Clinical Reports ({data.reports.length})
                    </h2>
                  </div>
                  {data.reports.length === 0 ? (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      No reports issued yet.
                    </div>
                  ) : (
                    <div className="space-y-2 text-xs max-h-56 overflow-y-auto">
                      {data.reports.map((r) => (
                        <div
                          key={r.id}
                          className="p-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]"
                        >
                          <div className="font-mono text-[11px] font-bold">
                            {r.reportCode}
                          </div>
                          <div className="font-medium truncate">{r.title}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatDateTime(r.generatedAt)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </HemaCard>

                <HemaCard className="p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
                    <h2 className="font-display text-sm font-semibold">
                      Repeat & Quality Audit ({data.verificationEvents.length})
                    </h2>
                  </div>
                  {data.verificationEvents.length === 0 ? (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      No session integrity events logged for this patient.
                    </div>
                  ) : (
                    <div className="space-y-2 text-xs max-h-56 overflow-y-auto">
                      {data.verificationEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold">
                              {ev.verificationCode}
                            </span>
                            <span className="font-mono text-[10px]">
                              {ev.overallStatus}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {ev.testSlug.toUpperCase()} · {formatDateTime(ev.createdAt)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </HemaCard>
              </div>
            </div>

            {/* Right: Clinician Annotations & Follow-Up Scheduler */}
            <HemaCard className="xl:col-span-5 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
                <h2 className="font-display text-base font-semibold">
                  Clinician Notes & Follow-Up Schedule
                </h2>
              </div>

              {canWriteNotes ? (
                <form
                  onSubmit={(e) => void handleSaveAnnotation(e)}
                  className="space-y-3 pb-4 border-b border-[#E2E8F0] dark:border-[#1E2E42]"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Annotation Type
                      </label>
                      <select
                        value={noteType}
                        onChange={(e) => setNoteType(e.target.value as any)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
                      >
                        <option value="clinician_note">Clinician Note</option>
                        <option value="followup">Follow-Up Review</option>
                        <option value="quality_review">Quality Review</option>
                        <option value="abdm_metadata">ABDM Metadata Link</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Follow-Up Date (Opt)
                      </label>
                      <input
                        type="date"
                        value={followupDate}
                        onChange={(e) => setFollowupDate(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      ABHA-Ready Health Address (Schema Placeholder)
                    </label>
                    <input
                      type="text"
                      value={abhaReadyRef}
                      onChange={(e) => setAbhaReadyRef(e.target.value)}
                      placeholder="e.g., patient@abdm (stored locally; not synced live)"
                      className="w-full min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Clinical / Follow-Up Observation
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Document follow-up guidance, specimen note, or quality review observation..."
                      className="w-full p-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[40px] px-4 rounded-lg hn-btn-primary text-xs font-semibold disabled:opacity-50"
                  >
                    {submitting ? 'Saving Note...' : 'Add Clinical Note'}
                  </button>
                </form>
              ) : (
                <div className="p-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs text-slate-600 dark:text-slate-300">
                  Read-only patient view. Only clinician, hospital operator, or admin accounts can append clinical annotations.
                </div>
              )}

              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {data.annotations.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No clinician annotations logged for this patient yet.
                  </div>
                ) : (
                  data.annotations.map((ann) => (
                    <div
                      key={ann.id}
                      className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase font-bold text-[#005EB8] dark:text-sky-300">
                          {ann.noteType.replace('_', ' ')}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(ann.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                        {ann.content}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                        <span>By {ann.authorName || 'Clinician'}</span>
                        {ann.followupDate && (
                          <span className="flex items-center gap-1 text-teal-700 dark:text-teal-300 font-medium">
                            <CalendarClock className="w-3.5 h-3.5" />
                            Follow-up: {new Date(ann.followupDate).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </HemaCard>
          </div>
        </>
      )}
    </div>
  );
}
