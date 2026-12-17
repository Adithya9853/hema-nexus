import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  QrCode,
  UserPlus,
} from 'lucide-react';
import {
  HemaCard,
  SectionHeader,
  StatusBanner,
} from '../components/ui/HemaPrimitives.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import type { NavSection } from '../types/hema.ts';
import { formatDateTime } from '../utils/formatters.ts';
import { canReviewClinicalResults } from '../utils/rbac.ts';

interface SmallMedicalQueuePageProps {
  initialFocus?: 'queue' | 'walk-in';
  onNavigate: (section: NavSection) => void;
  onStartTestForPatient: (
    slug: string,
    patientRecordId?: number | null,
    sessionId?: number | null,
  ) => void;
}

export function SmallMedicalQueuePage({
  initialFocus = 'queue',
  onNavigate,
  onStartTestForPatient,
}: SmallMedicalQueuePageProps) {
  const { profile } = useAuth();
  const {
    patients,
    testCatalog,
    facilityQueue,
    isTestAuthorizedForFacility,
    registerWalkInPatient,
    updateTestSession,
  } = useHemaData();

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [intakeMode, setIntakeMode] = useState<'new' | 'existing'>('new');
  const [existingPatientId, setExistingPatientId] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [sex, setSex] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [notes, setNotes] = useState('');
  const [testMode, setTestMode] = useState<'real' | 'manual' | 'simulated'>(
    'manual',
  );

  const authorizedTests = useMemo(
    () => testCatalog.filter((t) => isTestAuthorizedForFacility(t.slug)),
    [testCatalog, isTestAuthorizedForFacility],
  );

  const [selectedSlugs, setSelectedSlugs] = useState<string[]>(() =>
    authorizedTests[0] ? [authorizedTests[0].slug] : ['glucose'],
  );
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canReview = canReviewClinicalResults(profile?.role);

  const filteredQueue = useMemo(() => {
    if (statusFilter === 'all') return facilityQueue;
    return facilityQueue.filter((item) => item.queueStatus === statusFilter);
  }, [facilityQueue, statusFilter]);

  const toggleSlug = (slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  };

  const handleWalkInCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSlugs.length === 0) {
      setErrorMsg('Select at least one authorized diagnostic parameter.');
      return;
    }
    setSubmitting(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await registerWalkInPatient({
        ...(intakeMode === 'existing' && existingPatientId
          ? { patientRecordId: Number(existingPatientId) }
          : {
              fullName: fullName.trim(),
              phone: phone.trim() || null,
              sex: sex || null,
              dateOfBirth: dateOfBirth || null,
            }),
        notes: notes.trim() || null,
        selectedParameters: selectedSlugs,
        testMode,
      });
      setFullName('');
      setPhone('');
      setNotes('');
      setNotice(
        `Checked in ${res.patient.fullName} (${res.patient.uhid}) · Queue Ticket ${res.session.sessionCode}.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to check in walk-in patient.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateQueueStatus = async (
    id: number,
    nextStatus: 'in_progress' | 'completed',
  ) => {
    setUpdatingId(id);
    setErrorMsg(null);
    try {
      await updateTestSession(id, {
        queueStatus: nextStatus,
        ...(nextStatus === 'completed'
          ? {
              sessionStatus: 'completed',
              completionStatus: 'complete',
              markReviewed: canReview,
            }
          : {}),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to update queue ticket.',
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {initialFocus === 'walk-in'
              ? 'Walk-In Patient Check-In & Queue'
              : 'Diagnostic Test Queue'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
            Fast walk-in intake, QR check-in handoff, and real-time queue progression for authorized diagnostic tests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('qr-scan')}
          className="min-h-[40px] px-4 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
        >
          <QrCode className="w-4 h-4" />
          <span>Scan Patient QR</span>
        </button>
      </div>

      {notice && (
        <StatusBanner
          variant="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      )}
      {errorMsg && (
        <StatusBanner
          variant="error"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <HemaCard className="lg:col-span-5 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#005EB8] dark:text-sky-400" />
            <h2 className="font-display text-base font-semibold">
              Walk-In Patient Intake
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#0B121B] border border-[#D5E0EC] dark:border-[#1E2E42]">
            <button
              type="button"
              onClick={() => setIntakeMode('new')}
              className={`min-h-[36px] rounded-md text-xs font-medium ${
                intakeMode === 'new'
                  ? 'bg-white dark:bg-[#172436] shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              New Walk-In
            </button>
            <button
              type="button"
              onClick={() => setIntakeMode('existing')}
              className={`min-h-[36px] rounded-md text-xs font-medium ${
                intakeMode === 'existing'
                  ? 'bg-white dark:bg-[#172436] shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Existing Chart
            </button>
          </div>

          <form onSubmit={handleWalkInCheckIn} className="space-y-3">
            {intakeMode === 'existing' ? (
              <div>
                <label className="block text-xs font-medium mb-1">
                  Select Patient Chart *
                </label>
                <select
                  required
                  value={existingPatientId}
                  onChange={(e) => setExistingPatientId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                >
                  <option value="">Choose registered patient</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.uhid})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Patient Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rohan Verma"
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Phone
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Sex</label>
                    <select
                      value={sex}
                      onChange={(e) => setSex(e.target.value)}
                      className="w-full h-10 px-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                    >
                      <option value="">—</option>
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">DOB</label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full h-10 px-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">
                Authorized Diagnostic Tests *
              </label>
              <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto p-1">
                {authorizedTests.map((t) => {
                  const active = selectedSlugs.includes(t.slug);
                  return (
                    <button
                      key={t.slug}
                      type="button"
                      onClick={() => toggleSlug(t.slug)}
                      className={`min-h-[34px] px-2.5 py-1.5 rounded-lg border text-left text-[11px] truncate transition-colors ${
                        active
                          ? 'border-[#005EB8] dark:border-sky-400 bg-sky-50 dark:bg-sky-950/30 font-semibold'
                          : 'border-[#E2E8F0] dark:border-[#1E2E42] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t.testName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Execution Mode
                </label>
                <select
                  value={testMode}
                  onChange={(e) =>
                    setTestMode(
                      e.target.value as 'real' | 'manual' | 'simulated',
                    )
                  }
                  className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                >
                  <option value="manual">Manual / Benchtop</option>
                  <option value="real">Live BLE / Pi Reader</option>
                  <option value="simulated">Simulated Training</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Intake Note
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Fasting / sample note"
                  className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[42px] px-4 rounded-lg hn-btn-primary text-xs font-semibold disabled:opacity-50"
            >
              {submitting ? 'Checking In...' : 'Add Walk-In to Test Queue'}
            </button>
          </form>
        </HemaCard>

        <HemaCard className="lg:col-span-7 p-4 sm:p-5 space-y-4">
          <SectionHeader
            title={`Test Queue (${filteredQueue.length})`}
            subtitle="Select a ticket to launch its diagnostic test directly"
          />

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'All'],
                ['queued', 'Queued'],
                ['in_progress', 'In Progress'],
                ['awaiting_review', 'Awaiting Review'],
                ['flagged', 'Flagged'],
                ['completed', 'Completed'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border transition-colors ${
                  statusFilter === key
                    ? 'border-[#005EB8] dark:border-sky-400 bg-sky-50 dark:bg-sky-950/30 text-[#005EB8] dark:text-sky-300 font-semibold'
                    : 'border-[#E2E8F0] dark:border-[#1E2E42] text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredQueue.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              <ClipboardList className="w-6 h-6 mx-auto mb-1.5 text-slate-400" />
              No diagnostic sessions match this queue state.
            </div>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {filteredQueue.map((item) => {
                const primarySlug =
                  item.selectedParameters[0] ||
                  authorizedTests[0]?.slug ||
                  'glucose';
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold">
                          {item.sessionCode}
                        </span>
                        <span className="uppercase text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {item.visitType.replace(/_/g, ' ')}
                        </span>
                        <span
                          className={`text-[11px] font-semibold uppercase ${
                            item.queueStatus === 'flagged'
                              ? 'text-rose-600 dark:text-rose-400'
                              : item.queueStatus === 'completed'
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-[#005EB8] dark:text-sky-400'
                          }`}
                        >
                          {item.queueStatus.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-xs font-semibold truncate">
                        {item.patientName || 'Unassigned Patient'}
                        {item.patientUhid ? ` (${item.patientUhid})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.selectedParameters.join(', ')} ·{' '}
                        {formatDateTime(item.startedAt)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {item.queueStatus !== 'completed' && (
                        <button
                          type="button"
                          onClick={() =>
                            onStartTestForPatient(
                              primarySlug,
                              item.patientRecordId,
                              item.id,
                            )
                          }
                          className="min-h-[36px] px-3 rounded-lg hn-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          <span>Run Test</span>
                        </button>
                      )}
                      {item.queueStatus === 'queued' && (
                        <button
                          type="button"
                          disabled={updatingId === item.id}
                          onClick={() =>
                            void handleUpdateQueueStatus(item.id, 'in_progress')
                          }
                          className="min-h-[36px] px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium"
                        >
                          Start
                        </button>
                      )}
                      {(item.queueStatus === 'awaiting_review' ||
                        item.queueStatus === 'flagged') &&
                        canReview && (
                          <button
                            type="button"
                            disabled={updatingId === item.id}
                            onClick={() =>
                              void handleUpdateQueueStatus(item.id, 'completed')
                            }
                            className="min-h-[36px] px-3 rounded-lg border border-teal-400/50 text-teal-700 dark:text-teal-300 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Complete</span>
                          </button>
                        )}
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
