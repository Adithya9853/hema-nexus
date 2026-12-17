import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  History,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { HemaCard, StatusBanner } from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import {
  evaluateIntegrityStages,
  type SampleIntegrityInput,
} from '../services/integrity/diagnosticIntegrityEngine.ts';
import type {
  DataSourceType,
  DiagnosticVerificationEventRecord,
  NavSection,
  SensorSupportState,
} from '../types/hema.ts';
import {
  formatDataSource,
  formatDateTime,
  getVerificationStatusDisplay,
} from '../utils/formatters.ts';

interface DiagnosticIntegrityPageProps {
  onNavigate?: (section: NavSection) => void;
}

const SUPPORT_STATE_LABELS: Record<
  SensorSupportState,
  { label: string; className: string }
> = {
  measured: {
    label: 'Measured / Registry',
    className:
      'border-teal-300 dark:border-teal-500/40 bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300',
  },
  simulated: {
    label: 'Simulated',
    className:
      'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300',
  },
  unsupported: {
    label: 'Not Supported by ESP32 v1 Hardware',
    className:
      'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300',
  },
};

const HARDWARE_CAPABILITY_DISCLOSURE = [
  {
    capability: 'Strip Barcode / Lot Registry Match',
    esp32v1: 'Simulated / Manual Lot Selection (No Camera)',
    rpiV2: 'Supported via USB/Serial Scanner Contract (hn-hw-v2)',
    support: 'simulated' as SensorSupportState,
  },
  {
    capability: 'Sample Volume & Microcuvette Fill Detection',
    esp32v1: 'Not supported by ESP32 v1 firmware',
    rpiV2: 'Interface planned in hn-hw-v2 optical/capacitance module',
    support: 'unsupported' as SensorSupportState,
  },
  {
    capability: 'Air Bubble / Flow Irregularity Sensor',
    esp32v1: 'Not supported by ESP32 v1 firmware',
    rpiV2: 'Interface planned in hn-hw-v2 optical channel',
    support: 'unsupported' as SensorSupportState,
  },
  {
    capability: 'Strip Moisture / Humidity Exposure Sensor',
    esp32v1: 'Not supported by ESP32 v1 firmware',
    rpiV2: 'Telemetry field supported when gateway DHT/BME probe attached',
    support: 'unsupported' as SensorSupportState,
  },
  {
    capability: 'Reader Calibration Expiry & Firmware Check',
    esp32v1: 'Measured against Cloud SQL Calibration Registry',
    rpiV2: 'Measured via hn-hw-v2 Handshake + Registry',
    support: 'measured' as SensorSupportState,
  },
  {
    capability: 'Analytical Plausibility & Clinical Reference Check',
    esp32v1: 'Measured in Diagnostic Integrity Engine',
    rpiV2: 'Measured in Diagnostic Integrity Engine',
    support: 'measured' as SensorSupportState,
  },
];

export function DiagnosticIntegrityPage({
  onNavigate,
}: DiagnosticIntegrityPageProps) {
  const {
    testCatalog,
    devices,
    calibrations,
    stripProfiles,
    stripBatches,
    verificationEvents,
    recordIntegrityEvent,
  } = useHemaData();

  const [selectedSlug, setSelectedSlug] = useState<string>(
    () => testCatalog[0]?.slug || 'glucose',
  );
  const [dataSource, setDataSource] =
    useState<DataSourceType>('simulated_device');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(() =>
    devices[0] ? String(devices[0].id) : '',
  );
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [sampleTypeConfirmed, setSampleTypeConfirmed] = useState(true);
  const [stripDamaged, setStripDamaged] = useState(false);
  const [simulatedSampleFault, setSimulatedSampleFault] =
    useState<SampleIntegrityInput['simulatedSampleFault']>('none');
  const [testValueStr, setTestValueStr] = useState<string>('102');
  const [secondaryValueStr, setSecondaryValueStr] = useState<string>('');
  const [retestOfEventId, setRetestOfEventId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<
    'all' | 'REJECTED' | 'VERIFIED' | 'FLAGGED' | 'SIMULATED'
  >('all');

  const activeTest = useMemo(
    () =>
      testCatalog.find((t) => t.slug === selectedSlug) ??
      testCatalog[0] ??
      null,
    [testCatalog, selectedSlug],
  );

  const selectedDevice = useMemo(
    () => devices.find((d) => String(d.id) === selectedDeviceId) ?? null,
    [devices, selectedDeviceId],
  );

  const matchingProfile = useMemo(
    () =>
      stripProfiles.find((p) => p.testSlug === (activeTest?.slug || selectedSlug)) ??
      null,
    [stripProfiles, activeTest, selectedSlug],
  );

  const compatibleBatches = useMemo(() => {
    const slug = activeTest?.slug || selectedSlug;
    return stripBatches.filter((b) => {
      const prof =
        b.profile ?? stripProfiles.find((p) => p.id === b.stripProfileId);
      return prof?.testSlug === slug;
    });
  }, [stripBatches, stripProfiles, activeTest, selectedSlug]);

  const selectedBatch = useMemo(
    () =>
      compatibleBatches.find((b) => String(b.id) === selectedBatchId) ?? null,
    [compatibleBatches, selectedBatchId],
  );

  const latestChannelCalibration = useMemo(() => {
    if (!selectedDevice || !activeTest) return null;
    return (
      calibrations.find(
        (c) =>
          c.deviceId === selectedDevice.id &&
          c.sensorChannel.toLowerCase().includes(activeTest.slug.toLowerCase()),
      ) ??
      calibrations.find((c) => c.deviceId === selectedDevice.id) ??
      null
    );
  }, [calibrations, selectedDevice, activeTest]);

  const parsedValue = useMemo(() => {
    const n = Number(testValueStr);
    return testValueStr.trim() !== '' && Number.isFinite(n) ? n : null;
  }, [testValueStr]);

  const parsedSecondary = useMemo(() => {
    const n = Number(secondaryValueStr);
    return secondaryValueStr.trim() !== '' && Number.isFinite(n) ? n : null;
  }, [secondaryValueStr]);

  const evaluation = useMemo(() => {
    if (!activeTest) return null;
    return evaluateIntegrityStages({
      testMeta: activeTest,
      dataSource,
      device: selectedDevice,
      stripProfile: matchingProfile,
      stripBatch: selectedBatch,
      calibrationRecord: latestChannelCalibration,
      sampleInput: {
        stripDamaged,
        simulatedSampleFault,
        sampleTypeConfirmed,
        hardwareSensorsAvailable:
          selectedDevice?.transportType === 'raspberry_pi' &&
          dataSource === 'raspberry_pi_reader',
      },
      measuredValue: parsedValue,
      secondaryValue: parsedSecondary,
      barcodeScannedManuallyOrSim: barcodeInput.trim() || null,
    });
  }, [
    activeTest,
    dataSource,
    selectedDevice,
    matchingProfile,
    selectedBatch,
    latestChannelCalibration,
    stripDamaged,
    simulatedSampleFault,
    sampleTypeConfirmed,
    parsedValue,
    parsedSecondary,
    barcodeInput,
  ]);

  const filteredEvents = useMemo(() => {
    if (historyFilter === 'all') return verificationEvents;
    return verificationEvents.filter((e) => e.overallStatus === historyFilter);
  }, [verificationEvents, historyFilter]);

  const handleLogEvent = async () => {
    if (!activeTest || !evaluation) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const saved = await recordIntegrityEvent({
        testSlug: activeTest.slug,
        dataSource,
        isSimulated: dataSource === 'simulated_device',
        overallStatus: evaluation.overallStatus,
        stageSummary: {
          stages: evaluation.stages,
          sampleTypeChecked: matchingProfile?.requiredSampleType || activeTest.sensingMethod,
          stripCode: matchingProfile?.stripCode ?? null,
          lotNumber: selectedBatch?.lotNumber ?? null,
          calibrationCode: latestChannelCalibration?.calibrationCode ?? null,
          retestRecommended: evaluation.overallStatus === 'REJECTED',
        },
        failureReasons: evaluation.failureReasons,
        deviceId: selectedDevice?.id ?? null,
        stripBatchId: selectedBatch?.id ?? null,
        retestOfEventId,
        releasedToHistory: false,
      });
      setStatusMsg(
        `Verification event ${saved.verificationCode} logged as ${saved.overallStatus}${
          retestOfEventId ? ` (Controlled retest of Event #${retestOfEventId})` : ''
        }.`,
      );
      setRetestOfEventId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to record verification event.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleInitiateRetest = (ev: DiagnosticVerificationEventRecord) => {
    setSelectedSlug(ev.testSlug);
    if (ev.deviceId) setSelectedDeviceId(String(ev.deviceId));
    if (
      ev.dataSource === 'simulated_device' ||
      ev.dataSource === 'ble_device' ||
      ev.dataSource === 'raspberry_pi_reader' ||
      ev.dataSource === 'manual_entry'
    ) {
      setDataSource(ev.dataSource);
    }
    setStripDamaged(false);
    setSimulatedSampleFault('none');
    setSampleTypeConfirmed(true);
    setRetestOfEventId(ev.id);
    setStatusMsg(
      `Controlled Retest initialized for ${ev.verificationCode}. Sample fault toggles reset — inspect Strip DNA batch and re-verify.`,
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const statusMeta = getVerificationStatusDisplay(evaluation?.overallStatus);

  return (
    <div className="space-y-6">
      <HemaCard variant="clinical" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-mono uppercase tracking-wider text-[#005EB8] dark:text-sky-300 font-semibold">
              6-Stage Pre-Release Quality Gate
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              Hema Diagnostic Integrity Engine
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
              Coordinates strip identity, sample integrity, reader calibration, signal acquisition, and analytical plausibility before releasing a result or minting a Result Passport. Failed checks are always preserved with controlled retest traceability.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('strips')}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#0D1622] hover:bg-slate-50 dark:hover:bg-[#172436] text-xs font-semibold"
                >
                  Open Strip DNA Library
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('passports')}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg hn-btn-primary text-xs font-semibold"
                >
                  Verify Result Passports
                </button>
              </>
            )}
          </div>
        </div>
      </HemaCard>

      {retestOfEventId && (
        <StatusBanner
          variant="info"
          message={`Controlled Retest Mode Active — linked to failed/flagged verification event #${retestOfEventId}.`}
          onDismiss={() => setRetestOfEventId(null)}
        />
      )}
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Pipeline Inputs */}
        <HemaCard className="xl:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold">
              Pre-Measurement Integrity Controls
            </h2>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Live Pipeline
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Diagnostic Parameter
              </label>
              <select
                value={activeTest?.slug || ''}
                onChange={(e) => {
                  setSelectedSlug(e.target.value);
                  setSelectedBatchId('');
                  const next = testCatalog.find((t) => t.slug === e.target.value);
                  if (next) {
                    const mid =
                      (next.referenceRangeConfig.minNormal +
                        next.referenceRangeConfig.maxNormal) /
                      2;
                    setTestValueStr(mid.toFixed(1));
                    setSecondaryValueStr(
                      next.referenceRangeConfig.secondaryMinNormal !== undefined
                        ? String(next.referenceRangeConfig.secondaryMinNormal + 5)
                        : '',
                    );
                  }
                }}
                className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs sm:text-sm"
              >
                {testCatalog.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.testName} ({t.unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Capture Transport Mode
              </label>
              <select
                value={dataSource}
                onChange={(e) => setDataSource(e.target.value as DataSourceType)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs sm:text-sm"
              >
                <option value="simulated_device">Simulated Device Mode</option>
                <option value="ble_device">ESP32 BLE GATT Reader</option>
                <option value="raspberry_pi_reader">
                  Raspberry Pi Reader (hn-hw-v2)
                </option>
                <option value="manual_entry">Manual External Lab Entry</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Target Hardware Reader
              </label>
              <select
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                disabled={dataSource === 'manual_entry'}
                className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs sm:text-sm disabled:opacity-50"
              >
                <option value="">No reader selected</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.deviceName} ({d.calibrationStatus})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Strip DNA Batch / Lot
              </label>
              <select
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                disabled={
                  activeTest?.category !== 'blood' ||
                  dataSource === 'manual_entry'
                }
                className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs sm:text-sm disabled:opacity-50"
              >
                <option value="">
                  {compatibleBatches.length === 0
                    ? 'No lot registered for assay'
                    : 'Unlinked / No strip scanned'}
                </option>
                {compatibleBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    LOT {b.lotNumber} · QC {b.qcStatus.toUpperCase()}
                    {b.damageReported ? ' (DAMAGED)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Simulated / External Barcode Input (Optional)
            </label>
            <input
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder={
                matchingProfile
                  ? `HNSTRIP|${matchingProfile.stripCode}|LOT:SIM2026|EXP:2027-06-30`
                  : 'HNSTRIP|...'
              }
              className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Test Measurement Value ({activeTest?.unit || ''})
              </label>
              <input
                type="number"
                step="0.1"
                value={testValueStr}
                onChange={(e) => setTestValueStr(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs sm:text-sm tabular-nums-mono"
              />
            </div>

            {activeTest?.secondaryUnit ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Secondary ({activeTest.secondaryUnit})
                </label>
                <input
                  type="number"
                  step="1"
                  value={secondaryValueStr}
                  onChange={(e) => setSecondaryValueStr(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs sm:text-sm tabular-nums-mono"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Sample Fault Injection (Simulation)
                </label>
                <select
                  value={simulatedSampleFault}
                  onChange={(e) =>
                    setSimulatedSampleFault(
                      e.target.value as SampleIntegrityInput['simulatedSampleFault'],
                    )
                  }
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
                >
                  <option value="none">None (Clean Specimen)</option>
                  <option value="insufficient_volume">
                    Simulate: Insufficient Volume
                  </option>
                  <option value="bubbles_detected">
                    Simulate: Micro-Bubbles Detected
                  </option>
                  <option value="incomplete_load">
                    Simulate: Incomplete Capillary Load
                  </option>
                  <option value="humidity_exposed">
                    Simulate: Moisture Exposure
                  </option>
                </select>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1 border-t border-[#E2E8F0] dark:border-[#1E2E42]">
            <label className="flex items-center gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={sampleTypeConfirmed}
                onChange={(e) => setSampleTypeConfirmed(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>
                Specimen type verified ({matchingProfile?.requiredSampleType || activeTest?.sensingMethod})
              </span>
            </label>
            <label className="flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-300 cursor-pointer">
              <input
                type="checkbox"
                checked={stripDamaged}
                onChange={(e) => setStripDamaged(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Flag visible strip / electrode physical damage</span>
            </label>
          </div>

          <button
            type="button"
            disabled={saving || !evaluation}
            onClick={() => void handleLogEvent()}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg hn-btn-primary text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {saving ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            <span>
              {evaluation?.overallStatus === 'REJECTED'
                ? 'Preserve Rejected Attempt to Audit Log'
                : 'Log Integrity Verification Event'}
            </span>
          </button>
        </HemaCard>

        {/* Right: 6-Stage Pipeline Visualization */}
        <div className="xl:col-span-7 space-y-4">
          {evaluation && (
            <HemaCard className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-[#1E2E42]">
                <div>
                  <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Computed Gate Verdict
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded border text-xs font-mono font-bold ${statusMeta.borderClass} ${statusMeta.textClass}`}
                    >
                      {statusMeta.glyph} {statusMeta.label}
                    </span>
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      {evaluation.canReleaseResult
                        ? 'Eligible for Result Release & Result Passport'
                        : 'Blocked from Clean Release — Controlled Retest Recommended'}
                    </span>
                  </div>
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {activeTest?.testName} · {formatDataSource(dataSource)}
                </div>
              </div>

              <div className="space-y-3">
                {evaluation.stages.map((stage) => {
                  const supportBadge = SUPPORT_STATE_LABELS[stage.supportState];
                  return (
                    <div
                      key={stage.stageKey}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        stage.blocked
                          ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/20'
                          : stage.warnings.length > 0
                            ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/15'
                            : 'border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          {stage.blocked ? (
                            <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          ) : stage.warnings.length > 0 ? (
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                          )}
                          <span className="text-xs sm:text-sm font-semibold">
                            Stage {stage.stageNumber}: {stage.title}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono ${supportBadge.className}`}
                          >
                            {supportBadge.label}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111B27] border border-[#D5E0EC] dark:border-[#1E2E42] text-[10px] font-mono font-semibold">
                            {stage.statusLabel}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 pl-6 space-y-1">
                        {stage.details.map((d, idx) => (
                          <div
                            key={idx}
                            className="text-xs text-slate-700 dark:text-slate-300"
                          >
                            {d}
                          </div>
                        ))}
                        {stage.warnings.map((w, idx) => (
                          <div
                            key={idx}
                            className="text-xs text-amber-800 dark:text-amber-300 font-medium"
                          >
                            Warning: {w}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </HemaCard>
          )}
        </div>
      </div>

      {/* Hardware Capability Disclosure Matrix */}
      <HemaCard className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
          <h2 className="font-display text-base font-semibold">
            Hardware Sensor & Capability Honesty Matrix
          </h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Hema Nexus strictly distinguishes measured hardware signals from simulated fault injection and unsupported physical sensors.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-[#1E2E42] text-slate-500 dark:text-slate-400 font-mono uppercase text-[11px]">
                <th className="py-2 pr-4">Verification Capability</th>
                <th className="py-2 pr-4">ESP32 BLE v1 Hardware</th>
                <th className="py-2 pr-4">Raspberry Pi (hn-hw-v2)</th>
                <th className="py-2">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E2E42]">
              {HARDWARE_CAPABILITY_DISCLOSURE.map((row) => {
                const badge = SUPPORT_STATE_LABELS[row.support];
                return (
                  <tr key={row.capability}>
                    <td className="py-2.5 pr-4 font-medium">{row.capability}</td>
                    <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">
                      {row.esp32v1}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">
                      {row.rpiV2}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[10px] font-mono ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </HemaCard>

      {/* Persisted Verification History (including Rejected Attempts & Retests) */}
      <HemaCard className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
            <h2 className="font-display text-base font-semibold">
              Verification Attempt Log ({filteredEvents.length})
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'VERIFIED', 'FLAGGED', 'REJECTED', 'SIMULATED'] as const).map(
              (f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setHistoryFilter(f)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono border transition-colors ${
                    historyFilter === f
                      ? 'border-[#005EB8] dark:border-sky-400 bg-sky-50 dark:bg-sky-950/30 text-[#005EB8] dark:text-sky-300 font-semibold'
                      : 'border-[#D5E0EC] dark:border-[#1E2E42] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f}
                </button>
              ),
            )}
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#D5E0EC] dark:border-[#1E2E42] rounded-xl">
            No integrity verification events match this filter yet. Run a guided measurement or log a check above.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredEvents.map((ev) => {
              const disp = getVerificationStatusDisplay(ev.overallStatus);
              return (
                <div
                  key={ev.id}
                  className="p-3.5 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold">
                        {ev.verificationCode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${disp.borderClass} ${disp.textClass}`}
                      >
                        {disp.glyph} {disp.label}
                      </span>
                      <span className="text-xs font-medium uppercase font-mono text-slate-600 dark:text-slate-300">
                        {ev.testSlug}
                      </span>
                      {ev.retestOfEventId && (
                        <span className="px-2 py-0.5 rounded border border-sky-300 dark:border-sky-500/40 text-[10px] font-mono text-[#005EB8] dark:text-sky-300">
                          Retest of #{ev.retestOfEventId}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDateTime(ev.createdAt)} · Source:{' '}
                      {ev.dataSource}
                      {ev.stageSummary?.lotNumber
                        ? ` · Lot: ${ev.stageSummary.lotNumber}`
                        : ''}
                    </div>
                    {ev.failureReasons && ev.failureReasons.length > 0 && (
                      <div className="flex items-start gap-1.5 text-xs text-rose-700 dark:text-rose-300">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{ev.failureReasons.join(' · ')}</span>
                      </div>
                    )}
                  </div>

                  {(ev.overallStatus === 'REJECTED' ||
                    ev.overallStatus === 'FLAGGED') && (
                    <button
                      type="button"
                      onClick={() => handleInitiateRetest(ev)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-white dark:bg-[#111B27] hover:bg-slate-50 dark:hover:bg-[#172436] text-xs font-semibold flex items-center gap-1.5 shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Controlled Retest</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </HemaCard>
    </div>
  );
}
