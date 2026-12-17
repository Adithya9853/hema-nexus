import { useCallback, useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileBadge2,
  KeyRound,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { HemaCard, StatusBanner } from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import type { NavSection, ResultPassportRecord } from '../types/hema.ts';
import {
  formatDataSource,
  formatDateTime,
  formatFastingStatus,
  getVerificationStatusDisplay,
} from '../utils/formatters.ts';

interface ResultPassportPageProps {
  initialPassportCode?: string | null;
  onNavigate?: (section: NavSection) => void;
}

interface VerifiedPassportView {
  passport: ResultPassportRecord;
  integrityVerified: boolean;
  recomputedDigest: string;
}

export function ResultPassportPage({
  initialPassportCode,
  onNavigate,
}: ResultPassportPageProps) {
  const {
    passports,
    measurements,
    fetchPassport,
    backfillPassport,
  } = useHemaData();

  const [lookupInput, setLookupInput] = useState(
    () => initialPassportCode || passports[0]?.passportCode || '',
  );
  const [verifiedView, setVerifiedView] =
    useState<VerifiedPassportView | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [backfillingId, setBackfillingId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const inspectPassport = useCallback(
    async (codeOrId: string | number) => {
      const clean = String(codeOrId).trim();
      if (!clean) return;
      setLoadingLookup(true);
      setErrorMsg(null);
      try {
        const res = await fetchPassport(clean);
        setVerifiedView(res);
        setLookupInput(res.passport.passportCode);
      } catch (err) {
        setVerifiedView(null);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to verify Result Passport.',
        );
      } finally {
        setLoadingLookup(false);
      }
    },
    [fetchPassport],
  );

  useEffect(() => {
    if (initialPassportCode) {
      setLookupInput(initialPassportCode);
      void inspectPassport(initialPassportCode);
    } else if (!verifiedView && passports[0]?.passportCode) {
      setLookupInput(passports[0].passportCode);
      void inspectPassport(passports[0].passportCode);
    }
  }, [initialPassportCode, passports, inspectPassport, verifiedView]);

  useEffect(() => {
    let active = true;
    const code = verifiedView?.passport.passportCode;
    if (!code) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(code, {
      width: 240,
      margin: 2,
      color: { dark: '#0B2239', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [verifiedView?.passport.passportCode]);

  const unmintedMeasurements = useMemo(() => {
    const mintedIds = new Set(passports.map((p) => p.measurementId));
    return measurements.filter((m) => !mintedIds.has(m.id)).slice(0, 15);
  }, [measurements, passports]);

  const handleBackfill = async (measurementId: number) => {
    setBackfillingId(measurementId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const minted = await backfillPassport(measurementId);
      setStatusMsg(
        `Result Passport ${minted.passportCode} minted for Measurement #${measurementId}.`,
      );
      await inspectPassport(minted.passportCode);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to mint Result Passport.',
      );
    } finally {
      setBackfillingId(null);
    }
  };

  const handleDownloadPassportPdf = () => {
    if (!verifiedView) return;
    const { passport, integrityVerified } = verifiedView;
    const p = passport.passportPayload;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();

    doc.setFillColor(11, 34, 57);
    doc.rect(0, 0, pageW, 88, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('HEMA NEXUS · RESULT PASSPORT', 36, 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Passport Code: ${passport.passportCode}`, 36, 56);
    doc.text(
      `Verification Status: ${passport.verificationStatus} | SHA-256 Chain: ${
        integrityVerified ? 'VALID' : 'MISMATCH'
      }`,
      36,
      72,
    );

    if (p.isSimulated) {
      doc.setFillColor(254, 243, 199);
      doc.rect(36, 102, pageW - 72, 26, 'F');
      doc.setTextColor(146, 64, 14);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(
        'SIMULATED DIAGNOSTIC RECORD — SOFTWARE VALIDATION ONLY (NOT FOR CLINICAL DIAGNOSIS)',
        44,
        118,
      );
    }

    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', pageW - 156, 138, 120, 120);
      doc.setTextColor(71, 85, 105);
      doc.setFontSize(7.5);
      doc.text('Auth-Scoped Passport QR', pageW - 144, 268);
    }

    let y = p.isSimulated ? 148 : 118;
    const line = (label: string, value: string) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      doc.text(label, 36, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(value, 185, y, { maxWidth: pageW - 350 });
      y += 20;
    };

    line('Biomarker:', `${p.testName} (${p.testSlug})`);
    line(
      'Measured Result:',
      `${p.measuredValue}${p.secondaryValue !== null ? `/${p.secondaryValue}` : ''} ${p.unit} (${p.clinicalStatus.toUpperCase()})`,
    );
    line('Measurement Time:', formatDateTime(p.measuredAt));
    line('Released At:', formatDateTime(passport.releasedAt));
    line('Patient Reference:', p.patientRef);
    line('Data Source:', formatDataSource(p.dataSource as any));
    line('Fasting / Context:', formatFastingStatus(p.fastingStatus));
    line('Device / Reader:', `${p.deviceName} (${p.deviceIdentifier})`);
    line('Firmware Version:', p.firmwareVersion || 'Unreported');
    line('Strip DNA / Lot:', p.stripCode ? `${p.stripCode} · LOT ${p.stripLotNumber || 'N/A'}` : 'Not bound');
    line('Calibration Ref:', p.calibrationCode || 'Unlinked');
    line('Session Ref:', p.sessionCode || 'Direct Entry');
    line('Operator:', p.operatorLabel);

    y += 12;
    doc.setDrawColor(213, 224, 236);
    doc.line(36, y, pageW - 36, y);
    y += 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 34, 57);
    doc.text('Cryptographic Provenance Chain (SHA-256)', 36, y);
    y += 16;
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(`Current Digest : ${passport.sha256Digest}`, 36, y);
    y += 14;
    doc.text(
      `Previous Digest: ${passport.previousDigest || 'GENESIS_RECORD'}`,
      36,
      y,
    );

    doc.save(`hema-passport-${passport.passportCode}.pdf`);
  };

  const activePassport = verifiedView?.passport ?? null;
  const activePayload = activePassport?.passportPayload ?? null;
  const verifDisplay = getVerificationStatusDisplay(
    activePassport?.verificationStatus,
  );

  return (
    <div className="space-y-6">
      <HemaCard variant="clinical" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-mono uppercase tracking-wider text-[#005EB8] dark:text-sky-300 font-semibold">
              SHA-256 Provenance & Diagnostic Traceability
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              Hema Result Passport
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
              Cryptographically chained verification certificate bound to every diagnostic measurement — recording device identity, Strip DNA lot, calibration record, operator provenance, and live SHA-256 tamper verification.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#0D1622] text-xs font-semibold shrink-0"
            >
              Open Clinical Reports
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

      {/* Passport Verifier Search */}
      <HemaCard className="p-5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Enter Passport Code (HNP-...) or Measurement ID"
              className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
            />
          </div>
          <button
            type="button"
            disabled={loadingLookup || !lookupInput.trim()}
            onClick={() => void inspectPassport(lookupInput)}
            className="min-h-[42px] px-5 rounded-lg hn-btn-primary text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {loadingLookup ? 'Verifying SHA-256...' : 'Verify Result Passport'}
            </span>
          </button>
        </div>
      </HemaCard>

      {/* Active Verified Passport Certificate */}
      {activePassport && activePayload && (
        <HemaCard className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0] dark:border-[#1E2E42]">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm sm:text-base font-bold text-[#005EB8] dark:text-sky-300">
                  {activePassport.passportCode}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded border text-[11px] font-mono font-bold ${verifDisplay.borderClass} ${verifDisplay.textClass}`}
                >
                  {verifDisplay.glyph} {verifDisplay.label}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded border text-[11px] font-mono font-bold flex items-center gap-1 ${
                    verifiedView?.integrityVerified
                      ? 'border-teal-300 dark:border-teal-500/40 bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300'
                      : 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {verifiedView?.integrityVerified ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  {verifiedView?.integrityVerified
                    ? 'SHA-256 Digest Verified'
                    : 'SHA-256 Integrity Mismatch'}
                </span>
              </div>

              <div className="font-display text-xl sm:text-2xl font-bold">
                {activePayload.testName}:{' '}
                <span className="tabular-nums-mono">
                  {activePayload.measuredValue}
                  {activePayload.secondaryValue !== null
                    ? `/${activePayload.secondaryValue}`
                    : ''}{' '}
                  {activePayload.unit}
                </span>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400">
                Measured {formatDateTime(activePayload.measuredAt)} · Released{' '}
                {formatDateTime(activePassport.releasedAt)} · Patient Ref:{' '}
                <span className="font-mono">{activePayload.patientRef}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadPassportPdf}
                className="min-h-[40px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Download Passport PDF</span>
              </button>
            </div>
          </div>

          {activePayload.isSimulated && (
            <StatusBanner
              variant="warning"
              message="Simulated Mode Provenance — This Result Passport certifies a software-simulated diagnostic test for workflow validation and is never mixed with clinical diagnosis."
            />
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Provenance Metadata Grid */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]">
                <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Capture Source & Context
                </div>
                <div className="mt-1 font-semibold">
                  {formatDataSource(activePayload.dataSource as any)}
                </div>
                <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                  Context: {formatFastingStatus(activePayload.fastingStatus)} ·
                  Clinical Status: {activePayload.clinicalStatus.toUpperCase()}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]">
                <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Reader Hardware & Firmware
                </div>
                <div className="mt-1 font-semibold">
                  {activePayload.deviceName}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {activePayload.deviceIdentifier} · FW{' '}
                  {activePayload.firmwareVersion || 'Unreported'}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]">
                <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Strip DNA & Reagent Lot
                </div>
                <div className="mt-1 font-semibold">
                  {activePayload.stripCode || 'No strip reagent bound'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  Lot: {activePayload.stripLotNumber || 'N/A'} · Calibration:{' '}
                  {activePayload.calibrationCode || 'Unlinked'}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]">
                <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Session & Operator Trace
                </div>
                <div className="mt-1 font-semibold">
                  {activePayload.operatorLabel}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  Session: {activePayload.sessionCode || 'Direct'} · Verify:{' '}
                  {activePayload.verificationCode || 'Inline'}
                </div>
              </div>

              <div className="sm:col-span-2 p-3.5 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>SHA-256 Chain Digest</span>
                </div>
                <div className="font-mono text-[11px] break-all text-slate-800 dark:text-slate-200">
                  Digest: {activePassport.sha256Digest}
                </div>
                <div className="font-mono text-[11px] break-all text-slate-500 dark:text-slate-400">
                  Previous: {activePassport.previousDigest || 'GENESIS_RECORD'}
                </div>
              </div>
            </div>

            {/* Privacy-Preserving Auth-Scoped QR */}
            <div className="lg:col-span-4 p-4 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex flex-col items-center text-center space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <QrCode className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
                <span>Verification QR Code</span>
              </div>
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for Result Passport ${activePassport.passportCode}`}
                  className="w-40 h-40 rounded-lg border border-[#D5E0EC] bg-white p-1"
                />
              ) : (
                <div className="w-40 h-40 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-xs text-slate-400">
                  Generating QR...
                </div>
              )}
              <div className="font-mono text-xs font-bold">
                {activePassport.passportCode}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Encodes only the immutable Passport identifier — zero personal health information (PII) is stored in the QR payload. Authorized session required to resolve full provenance.
              </p>
            </div>
          </div>
        </HemaCard>
      )}

      {/* Issued Passports Directory + Legacy Backfill */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <HemaCard className="xl:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileBadge2 className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
              <h2 className="font-display text-base font-semibold">
                Minted Result Passports ({passports.length})
              </h2>
            </div>
          </div>

          {passports.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#D5E0EC] dark:border-[#1E2E42] rounded-xl">
              No Result Passports minted yet. Every new measurement automatically mints a Result Passport, or you can backfill existing readings on the right.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {passports.map((p) => {
                const disp = getVerificationStatusDisplay(p.verificationStatus);
                const selected =
                  activePassport?.passportCode === p.passportCode;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => void inspectPassport(p.passportCode)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                      selected
                        ? 'border-[#005EB8] dark:border-sky-400 bg-sky-50/80 dark:bg-sky-950/30'
                        : 'border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] hover:bg-slate-100 dark:hover:bg-[#172436]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold">
                          {p.passportCode}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${disp.borderClass} ${disp.textClass}`}
                        >
                          {disp.label}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-medium truncate">
                        {p.passportPayload.testName}:{' '}
                        <span className="tabular-nums-mono">
                          {p.passportPayload.measuredValue}
                          {p.passportPayload.secondaryValue !== null
                            ? `/${p.passportPayload.secondaryValue}`
                            : ''}{' '}
                          {p.passportPayload.unit}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateTime(p.releasedAt)} · {p.passportPayload.deviceName}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#005EB8] dark:text-sky-300 shrink-0">
                      Inspect
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </HemaCard>

        <HemaCard className="xl:col-span-5 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
            <h2 className="font-display text-base font-semibold">
              Measurements Without Passport ({unmintedMeasurements.length})
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Historical measurements recorded prior to Result Passport rollout can be minted into the SHA-256 provenance chain without altering clinical values.
          </p>

          {unmintedMeasurements.length === 0 ? (
            <div className="py-8 text-center text-xs text-teal-700 dark:text-teal-300 border border-dashed border-teal-300 dark:border-teal-500/40 rounded-xl">
              All visible measurements already have a verified SHA-256 Result Passport.
            </div>
          ) : (
            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
              {unmintedMeasurements.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      #{m.id} · {m.testName} ({m.measuredValue} {m.unit})
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDateTime(m.measuredAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={backfillingId === m.id}
                    onClick={() => void handleBackfill(m.id)}
                    className="px-3 py-1.5 rounded-lg hn-btn-primary text-[11px] font-semibold shrink-0 disabled:opacity-50"
                  >
                    {backfillingId === m.id ? 'Minting...' : 'Mint Passport'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </HemaCard>
      </div>
    </div>
  );
}
