import { useState } from 'react';
import {
  Building2,
  Plus,
  Share2,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import {
  HemaCard,
  SectionHeader,
  StatusBanner,
} from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { formatDateTime } from '../utils/formatters.ts';

export function PatientShareRecordsPage() {
  const {
    patientShares,
    facilitiesDirectory,
    createPatientShare,
    revokePatientShare,
  } = useHemaData();

  const [shareTargetMode, setShareTargetMode] = useState<'facility' | 'email'>(
    'facility',
  );
  const [facilityId, setFacilityId] = useState<string>(
    facilitiesDirectory[0] ? String(facilitiesDirectory[0].id) : '',
  );
  const [recipientEmail, setRecipientEmail] = useState('');
  const [accessScope, setAccessScope] = useState<
    'full_diagnostic' | 'reports_only'
  >('reports_only');
  const [expiresInDays, setExpiresInDays] = useState('30');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      await createPatientShare({
        facilityId:
          shareTargetMode === 'facility' && facilityId
            ? Number(facilityId)
            : null,
        recipientEmail:
          shareTargetMode === 'email' ? recipientEmail.trim() : null,
        accessScope,
        expiresInDays: expiresInDays ? Number(expiresInDays) : null,
        notes: notes.trim() || null,
      });
      setRecipientEmail('');
      setNotes('');
      setNotice(
        'Consent-based record access granted. You can revoke it at any time below.',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to grant record sharing access.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (id: number) => {
    setRevokingId(id);
    setNotice(null);
    setErrorMsg(null);
    try {
      await revokePatientShare(id);
      setNotice('Consent revoked. Access has been immediately terminated.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to revoke consent.',
      );
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          Share Health Records
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
          Grant time-bound diagnostic read permissions to authorized hospitals, medical centres, or a consulting clinician, and revoke access whenever you choose.
        </p>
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
            <Share2 className="w-4 h-4 text-[#005EB8] dark:text-sky-400" />
            <h2 className="font-display text-base font-semibold">
              Grant New Consent Share
            </h2>
          </div>

          <form onSubmit={handleCreateShare} className="space-y-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#0B121B] border border-[#D5E0EC] dark:border-[#1E2E42]">
              <button
                type="button"
                onClick={() => setShareTargetMode('facility')}
                className={`min-h-[36px] rounded-md text-xs font-medium ${
                  shareTargetMode === 'facility'
                    ? 'bg-white dark:bg-[#172436] shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Hospital / Centre
              </button>
              <button
                type="button"
                onClick={() => setShareTargetMode('email')}
                className={`min-h-[36px] rounded-md text-xs font-medium ${
                  shareTargetMode === 'email'
                    ? 'bg-white dark:bg-[#172436] shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Clinician Email
              </button>
            </div>

            {shareTargetMode === 'facility' ? (
              <div>
                <label className="block text-xs font-medium mb-1">
                  Authorized Facility *
                </label>
                <select
                  required
                  value={facilityId}
                  onChange={(e) => setFacilityId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                >
                  <option value="">Select hospital or medical centre</option>
                  {facilitiesDirectory.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.facilityType.replace(/_/g, ' ')})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium mb-1">
                  Clinician / Physician Email *
                </label>
                <input
                  type="email"
                  required
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="doctor@hospital.org"
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Access Scope
                </label>
                <select
                  value={accessScope}
                  onChange={(e) =>
                    setAccessScope(
                      e.target.value as 'full_diagnostic' | 'reports_only',
                    )
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                >
                  <option value="reports_only">Reports Only</option>
                  <option value="full_diagnostic">Full Diagnostic History</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Expiry (Days)
                </label>
                <select
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                >
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="365">365 days</option>
                  <option value="">No expiry (until revoked)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Purpose / Consultation Note
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Cardiology follow-up review"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[42px] px-4 rounded-lg hn-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{submitting ? 'Granting Access...' : 'Share Records'}</span>
            </button>
          </form>
        </HemaCard>

        <HemaCard className="lg:col-span-7 p-4 sm:p-5 space-y-3">
          <SectionHeader
            title={`Consent Ledger (${patientShares.length})`}
            subtitle="Active and revoked permissions for your diagnostic records"
          />
          {patientShares.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-6 h-6 mx-auto mb-1.5 text-slate-400" />
              You have not shared your health records with any external provider yet.
            </div>
          ) : (
            <div className="space-y-2">
              {patientShares.map((share) => {
                const isActive = share.consentStatus === 'active';
                return (
                  <div
                    key={share.id}
                    className="p-3.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <Building2 className="w-3.5 h-3.5 text-[#005EB8] dark:text-sky-400 shrink-0" />
                        <span className="truncate">
                          {share.facilityName ||
                            share.recipientEmail ||
                            'Authorized Provider'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Scope: {share.accessScope.replace(/_/g, ' ')} · Status:{' '}
                        <span
                          className={`font-semibold uppercase ${
                            isActive
                              ? 'text-teal-700 dark:text-teal-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {share.consentStatus}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Granted {formatDateTime(share.createdAt)}
                        {share.expiresAt
                          ? ` · Expires ${formatDateTime(share.expiresAt)}`
                          : ''}
                      </div>
                    </div>

                    {isActive && (
                      <button
                        type="button"
                        disabled={revokingId === share.id}
                        onClick={() => void handleRevoke(share.id)}
                        className="min-h-[36px] px-3 rounded-lg border border-rose-300 dark:border-rose-500/40 text-xs font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 shrink-0 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                        <span>
                          {revokingId === share.id
                            ? 'Revoking...'
                            : 'Revoke Access'}
                        </span>
                      </button>
                    )}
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
