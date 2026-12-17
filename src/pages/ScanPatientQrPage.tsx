import { useMemo, useState } from 'react';
import { QrCode, Search, ShieldCheck, User } from 'lucide-react';
import { PatientQrScannerPanel } from '../components/qr/PatientQrScannerModal.tsx';
import { HemaCard, SectionHeader } from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import type { NavSection, PatientRecord } from '../types/hema.ts';
import { formatDateTime } from '../utils/formatters.ts';

interface ScanPatientQrPageProps {
  onNavigate: (section: NavSection) => void;
  onStartTestForPatient?: (patient: PatientRecord) => void;
  onCheckInWalkIn?: (patient: PatientRecord) => void;
}

export function ScanPatientQrPage({
  onNavigate,
  onStartTestForPatient,
  onCheckInWalkIn,
}: ScanPatientQrPageProps) {
  const { patients, auditLogs, workspaceMode } = useHemaData();
  const [fallbackSearch, setFallbackSearch] = useState('');

  const matchingPatients = useMemo(() => {
    const q = fallbackSearch.trim().toLowerCase();
    if (!q) return patients.slice(0, 5);
    return patients
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          p.uhid.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [patients, fallbackSearch]);

  const recentQrAudits = useMemo(
    () =>
      auditLogs
        .filter((a) => a.action.startsWith('QR_SCAN_'))
        .slice(0, 8),
    [auditLogs],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#005EB8] dark:text-sky-400">
            <QrCode className="w-3.5 h-3.5" />
            <span>Patient Check-In &amp; Identity Verification</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight mt-1">
            Scan Patient QR
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
            Authenticate walk-in or scheduled patients with their opaque Hema Nexus QR card before starting diagnostic workflows.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onNavigate(workspaceMode === 'small_medical' ? 'walk-in' : 'patients')
          }
          className="min-h-[40px] px-4 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/[0.04] shrink-0"
        >
          {workspaceMode === 'small_medical'
            ? 'Walk-In Check-In'
            : 'Open Patient Directory'}
        </button>
      </div>

      <PatientQrScannerPanel
        onStartTestForPatient={onStartTestForPatient}
        onCheckInWalkIn={onCheckInWalkIn}
        onViewPatientHistory={() =>
          onNavigate(workspaceMode === 'small_medical' ? 'queue' : 'patients')
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HemaCard className="p-4 sm:p-5 space-y-3">
          <SectionHeader
            title="Manual Patient Lookup Fallback"
            subtitle="Search authorized patients if QR card is unavailable"
          />
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={fallbackSearch}
              onChange={(e) => setFallbackSearch(e.target.value)}
              placeholder="Search by full name, UHID, or phone..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
            />
          </div>
          {matchingPatients.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
              No matching authorized patient charts found.
            </p>
          ) : (
            <div className="space-y-2">
              {matchingPatients.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-lg bg-[#005EB8]/10 text-[#005EB8] dark:text-sky-400 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {p.fullName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {p.uhid}
                      </div>
                    </div>
                  </div>
                  {onStartTestForPatient && (
                    <button
                      type="button"
                      onClick={() => onStartTestForPatient(p)}
                      className="min-h-[34px] px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium hover:bg-white dark:hover:bg-white/[0.06] shrink-0"
                    >
                      Start Test
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </HemaCard>

        <HemaCard className="p-4 sm:p-5 space-y-3">
          <SectionHeader
            title="Recent QR Scan Audit Trail"
            subtitle="All valid, duplicate, expired, and unauthorized attempts"
          />
          {recentQrAudits.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-5 h-5 mx-auto mb-1.5 text-slate-400" />
              No QR verification events recorded in this session yet.
            </div>
          ) : (
            <div className="space-y-2">
              {recentQrAudits.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold truncate">
                      {log.action}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {log.actorRole} · {formatDateTime(log.createdAt)}
                    </div>
                  </div>
                  {log.entityId && (
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      ID #{log.entityId}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </HemaCard>
      </div>
    </div>
  );
}
