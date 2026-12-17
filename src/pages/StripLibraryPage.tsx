import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  FlaskConical,
  Plus,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { HemaCard, StatusBanner } from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import type { NavSection, StripBatchRecord, StripProfileRecord } from '../types/hema.ts';
import { formatDateTime } from '../utils/formatters.ts';

interface StripLibraryPageProps {
  onNavigate?: (section: NavSection) => void;
}

export function StripLibraryPage({ onNavigate }: StripLibraryPageProps) {
  const {
    testCatalog,
    stripProfiles,
    stripBatches,
    createStripBatch,
    updateStripBatch,
    verifyStripBarcode,
  } = useHemaData();

  const [filterTestSlug, setFilterTestSlug] = useState<string>('all');
  const [barcodePayload, setBarcodePayload] = useState<string>('');
  const [verifyTestSlug, setVerifyTestSlug] = useState<string>('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    reason?: string;
    profile: StripProfileRecord | null;
    batch: StripBatchRecord | null;
    parsedLot?: string | null;
    parsedExpiry?: string | null;
    errors?: string[];
    warnings?: string[];
    scannerMethodNote?: string;
  } | null>(null);

  // Batch registration form
  const [newProfileId, setNewProfileId] = useState<string>(() =>
    stripProfiles[0] ? String(stripProfiles[0].id) : '',
  );
  const [newLotNumber, setNewLotNumber] = useState('');
  const [newExpiry, setNewExpiry] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [newQcStatus, setNewQcStatus] = useState<'passed' | 'pending' | 'failed'>('passed');
  const [newMaxUses, setNewMaxUses] = useState('50');
  const [newSlope, setNewSlope] = useState('1.00');
  const [newOffset, setNewOffset] = useState('0.00');
  const [newLotFactor, setNewLotFactor] = useState('1.00');
  const [newStorage, setNewStorage] = useState('Sealed Desiccant Vial · 15–25 °C');
  const [submittingBatch, setSubmittingBatch] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredProfiles = useMemo(() => {
    if (filterTestSlug === 'all') return stripProfiles;
    return stripProfiles.filter((p) => p.testSlug === filterTestSlug);
  }, [stripProfiles, filterTestSlug]);

  const handleVerifyBarcode = async () => {
    if (!barcodePayload.trim()) {
      setErrorMsg('Enter or load a Strip DNA barcode payload first.');
      return;
    }
    setVerifying(true);
    setErrorMsg(null);
    try {
      const res = await verifyStripBarcode({
        barcodePayload: barcodePayload.trim(),
        testSlug: verifyTestSlug || undefined,
      });
      setVerifyResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Barcode verification failed.',
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const profileId = Number(newProfileId || stripProfiles[0]?.id);
    if (!profileId || !newLotNumber.trim() || !newExpiry) {
      setErrorMsg('Strip profile, lot number, and expiry date are required.');
      return;
    }
    setSubmittingBatch(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const batch = await createStripBatch({
        stripProfileId: profileId,
        lotNumber: newLotNumber.trim().toUpperCase(),
        expiryDate: newExpiry,
        qcStatus: newQcStatus,
        maxUses: Number(newMaxUses) || 50,
        slope: Number(newSlope) || 1.0,
        offset: Number(newOffset) || 0.0,
        lotFactor: Number(newLotFactor) || 1.0,
        storageCondition: newStorage.trim() || null,
      });
      setStatusMsg(
        `Registered reagent batch LOT ${batch.lotNumber} (Barcode: ${batch.barcodePayload}).`,
      );
      setNewLotNumber('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to register strip batch.',
      );
    } finally {
      setSubmittingBatch(false);
    }
  };

  const handleToggleQc = async (batch: StripBatchRecord) => {
    const nextQc = batch.qcStatus === 'passed' ? 'failed' : 'passed';
    try {
      await updateStripBatch(batch.id, { qcStatus: nextQc });
      setStatusMsg(`Lot ${batch.lotNumber} QC status updated to ${nextQc.toUpperCase()}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update batch QC.');
    }
  };

  const handleToggleDamage = async (batch: StripBatchRecord) => {
    try {
      await updateStripBatch(batch.id, { damageReported: !batch.damageReported });
      setStatusMsg(
        `Lot ${batch.lotNumber} damage indicator set to ${!batch.damageReported ? 'DAMAGED' : 'CLEAR'}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update batch status.');
    }
  };

  return (
    <div className="space-y-6">
      <HemaCard variant="clinical" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-mono uppercase tracking-wider text-[#005EB8] dark:text-sky-300 font-semibold">
              Reagent Identity, Lot & Calibration Control
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              Hema Strip DNA
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
              Registry of validated diagnostic strips, batch lot numbers, expiration dates, lot calibration coefficients, reader compatibility, and simulated barcode verification.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('integrity')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg hn-btn-primary text-xs font-semibold shrink-0"
            >
              Open Integrity Engine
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

      {/* Strip Barcode / QR Verification Simulator */}
      <HemaCard className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
            <h2 className="font-display text-base font-semibold">
              Strip Barcode / QR Payload Verifier
            </h2>
          </div>
          <span className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-[11px] font-mono text-amber-800 dark:text-amber-300">
            Registry Verification · Optical Scanner Hardware Required for Physical Read
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300">
          Smartphone webcams and current ESP32 BLE hardware do not automatically scan cartridge barcodes without dedicated scanner hardware. Test physical payload format <span className="font-mono">HNSTRIP|&lt;STRIP_CODE&gt;|LOT:&lt;LOT&gt;|EXP:&lt;YYYY-MM-DD&gt;</span> below.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={barcodePayload}
            onChange={(e) => setBarcodePayload(e.target.value)}
            placeholder="HNSTRIP|HN-STR-GLU-EC1|LOT:GL2604|EXP:2027-06-30"
            className="md:col-span-6 min-h-[42px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
          />
          <select
            value={verifyTestSlug}
            onChange={(e) => setVerifyTestSlug(e.target.value)}
            className="md:col-span-3 min-h-[42px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
          >
            <option value="">Any Diagnostic Channel</option>
            {testCatalog
              .filter((t) => t.category === 'blood')
              .map((t) => (
                <option key={t.slug} value={t.slug}>
                  Channel: {t.testName}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleVerifyBarcode()}
            className="md:col-span-3 min-h-[42px] px-4 rounded-lg hn-btn-primary text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Barcode className="w-4 h-4" />
            <span>{verifying ? 'Checking...' : 'Verify Strip Payload'}</span>
          </button>
        </div>

        {stripProfiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">
              Quick Simulate:
            </span>
            {stripProfiles.slice(0, 4).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  setBarcodePayload(
                    `HNSTRIP|${p.stripCode}|LOT:SIM26|EXP:2027-12-31`,
                  )
                }
                className="px-2 py-1 rounded border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] hover:bg-slate-100 dark:hover:bg-[#172436] font-mono"
              >
                {p.stripCode} ({p.testSlug})
              </button>
            ))}
          </div>
        )}

        {verifyResult && (
          <div
            className={`p-4 rounded-xl border space-y-2 text-xs ${
              verifyResult.valid && verifyResult.profile
                ? 'border-teal-300 dark:border-teal-500/40 bg-teal-50/70 dark:bg-teal-950/25'
                : 'border-rose-300 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/25'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {verifyResult.valid && verifyResult.profile ? (
                <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              )}
              <span>
                {verifyResult.valid && verifyResult.profile
                  ? `Valid Strip DNA Match: ${verifyResult.profile.productModel} (${verifyResult.profile.stripCode})`
                  : verifyResult.reason || 'Strip Verification Failed'}
              </span>
            </div>
            {verifyResult.errors && verifyResult.errors.length > 0 && (
              <ul className="list-disc pl-5 text-rose-700 dark:text-rose-300 space-y-0.5">
                {verifyResult.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
            {verifyResult.warnings && verifyResult.warnings.length > 0 && (
              <ul className="list-disc pl-5 text-amber-800 dark:text-amber-300 space-y-0.5">
                {verifyResult.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            {verifyResult.scannerMethodNote && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {verifyResult.scannerMethodNote}
              </div>
            )}
          </div>
        )}
      </HemaCard>

      {/* Register New Reagent Batch / Lot + Active Batches */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <HemaCard className="xl:col-span-5 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
            <h2 className="font-display text-base font-semibold">
              Register Reagent Batch / Lot
            </h2>
          </div>

          <form onSubmit={(e) => void handleCreateBatch(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Strip DNA Profile
              </label>
              <select
                value={newProfileId || String(stripProfiles[0]?.id || '')}
                onChange={(e) => setNewProfileId(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
              >
                {stripProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.stripCode} · {p.productModel} ({p.testSlug})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Batch / Lot Number
                </label>
                <input
                  type="text"
                  required
                  value={newLotNumber}
                  onChange={(e) => setNewLotNumber(e.target.value)}
                  placeholder="LOT2609A"
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Expiration Date
                </label>
                <input
                  type="date"
                  required
                  value={newExpiry}
                  onChange={(e) => setNewExpiry(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Cal Slope
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newSlope}
                  onChange={(e) => setNewSlope(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Cal Offset
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newOffset}
                  onChange={(e) => setNewOffset(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Lot Factor
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newLotFactor}
                  onChange={(e) => setNewLotFactor(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Initial QC Status
                </label>
                <select
                  value={newQcStatus}
                  onChange={(e) =>
                    setNewQcStatus(
                      e.target.value as 'passed' | 'pending' | 'failed',
                    )
                  }
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
                >
                  <option value="passed">QC Passed</option>
                  <option value="pending">QC Pending</option>
                  <option value="failed">QC Failed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Cartridge Strip Capacity
                </label>
                <input
                  type="number"
                  min="1"
                  max="10000"
                  value={newMaxUses}
                  onChange={(e) => setNewMaxUses(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Storage Condition
              </label>
              <input
                type="text"
                value={newStorage}
                onChange={(e) => setNewStorage(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={submittingBatch || stripProfiles.length === 0}
              className="w-full min-h-[42px] px-4 rounded-lg hn-btn-primary text-xs font-semibold disabled:opacity-50"
            >
              {submittingBatch ? 'Saving Lot...' : 'Register Strip Batch'}
            </button>
          </form>
        </HemaCard>

        <HemaCard className="xl:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">
              Active Strip Batches ({stripBatches.length})
            </h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Lot Inventory & QC Control
            </span>
          </div>

          {stripBatches.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#D5E0EC] dark:border-[#1E2E42] rounded-xl">
              No reagent batches registered yet. Register a lot on the left to bind Strip DNA verification to your measurements.
            </div>
          ) : (
            <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
              {stripBatches.map((b) => {
                const prof =
                  b.profile ??
                  stripProfiles.find((p) => p.id === b.stripProfileId);
                const expired = new Date(b.expiryDate) < new Date();
                return (
                  <div
                    key={b.id}
                    className="p-3.5 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold">
                          LOT {b.lotNumber}
                        </span>
                        <span className="text-xs font-medium">
                          {prof?.stripCode || 'STRIP'} ({prof?.testSlug || 'assay'})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${
                            b.qcStatus === 'passed'
                              ? 'border-teal-300 dark:border-teal-500/40 text-teal-700 dark:text-teal-300'
                              : b.qcStatus === 'failed'
                                ? 'border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
                                : 'border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          QC {b.qcStatus.toUpperCase()}
                        </span>
                        {expired && (
                          <span className="px-2 py-0.5 rounded border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-[10px] font-mono text-rose-700 dark:text-rose-300">
                            EXPIRED
                          </span>
                        )}
                        {b.damageReported && (
                          <span className="px-2 py-0.5 rounded border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-[10px] font-mono text-rose-700 dark:text-rose-300">
                            DAMAGED
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Uses {b.usageCount}/{b.maxUses}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                      <span>Exp: {formatDateTime(b.expiryDate)}</span>
                      <span className="font-mono">
                        Slope {b.calibrationParameters?.slope ?? 1} · Offset{' '}
                        {b.calibrationParameters?.offset ?? 0} · Factor{' '}
                        {b.calibrationParameters?.lotFactor ?? 1}
                      </span>
                      {b.storageCondition && <span>{b.storageCondition}</span>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleQc(b)}
                        className="px-2.5 py-1 rounded border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#111B27] text-[11px] font-medium"
                      >
                        Set QC {b.qcStatus === 'passed' ? 'Failed' : 'Passed'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleDamage(b)}
                        className="px-2.5 py-1 rounded border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#111B27] text-[11px] font-medium"
                      >
                        {b.damageReported ? 'Clear Damage Flag' : 'Flag Damage'}
                      </button>
                      {b.barcodePayload && (
                        <button
                          type="button"
                          onClick={() => setBarcodePayload(b.barcodePayload || '')}
                          className="px-2.5 py-1 rounded border border-sky-300 dark:border-sky-500/40 text-[11px] font-medium text-[#005EB8] dark:text-sky-300"
                        >
                          Load in Barcode Verifier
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

      {/* Strip DNA Catalog */}
      <HemaCard className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
            <h2 className="font-display text-base font-semibold">
              Validated Strip DNA Catalog ({filteredProfiles.length})
            </h2>
          </div>
          <select
            value={filterTestSlug}
            onChange={(e) => setFilterTestSlug(e.target.value)}
            className="min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
          >
            <option value="all">All Diagnostic Assays</option>
            {Array.from(new Set(stripProfiles.map((p) => p.testSlug))).map(
              (slug) => (
                <option key={slug} value={slug}>
                  {slug.toUpperCase()}
                </option>
              ),
            )}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredProfiles.map((prof) => (
            <div
              key={prof.id}
              className="p-4 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-xs font-bold text-[#005EB8] dark:text-sky-300">
                    {prof.stripCode}
                  </div>
                  <div className="font-display text-sm font-semibold">
                    {prof.productModel}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {prof.manufacturer} · Assay:{' '}
                    <span className="font-mono uppercase">{prof.testSlug}</span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#111B27] font-mono text-[10px] uppercase">
                  {prof.sensingTechnology}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-[#E2E8F0] dark:border-[#1E2E42]">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    Sample Type:{' '}
                  </span>
                  <span className="font-medium">{prof.requiredSampleType}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    Cal Profile:{' '}
                  </span>
                  <span className="font-mono">{prof.calibrationProfileCode}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    Reader Protocol:{' '}
                  </span>
                  <span className="font-mono">{prof.readerProtocol}</span>
                </div>
              </div>

              {prof.supportedQcChecks.length > 0 && (
                <div className="text-[11px] flex items-start gap-1.5 text-teal-700 dark:text-teal-300">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>QC Checks: {prof.supportedQcChecks.join(' · ')}</span>
                </div>
              )}
              {prof.compatibilityRestrictions.length > 0 && (
                <div className="text-[11px] flex items-start gap-1.5 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Restrictions: {prof.compatibilityRestrictions.join(' · ')}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </HemaCard>
    </div>
  );
}
