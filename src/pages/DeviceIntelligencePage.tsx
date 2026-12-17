import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { HemaCard, StatusBanner } from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { apiRequest } from '../services/api/client.ts';
import type {
  CalibrationRecord,
  DeviceEventRecord,
  DeviceHealthTelemetryRecord,
  DeviceRecord,
  NavSection,
  TestSessionRecord,
} from '../types/hema.ts';
import { formatDateTime } from '../utils/formatters.ts';

interface DeviceIntelligencePageProps {
  onNavigate?: (section: NavSection) => void;
}

interface DeviceIntelligenceResponse {
  device: DeviceRecord;
  engineeringIndicators: {
    totalEvents: number;
    communicationErrorCount: number;
    completedSessionsCount: number;
    failedSessionsCount: number;
    totalMeasurementsCount: number;
    calibrationTotal: number;
    calibrationFailureOrExpiryCount: number;
    qcFailureCount: number;
    rejectedIntegrityCount: number;
    repeatedFailureAlert: boolean;
    indicatorProvenance: string;
  };
  capabilityMatrix: {
    connectionHistory: 'measured' | 'simulated' | 'unsupported';
    calibrationTracking: 'measured' | 'simulated' | 'unsupported';
    errorLogTracking: 'measured' | 'simulated' | 'unsupported';
    batteryAndThermalSensors: 'measured' | 'simulated' | 'unsupported';
    electrodeDriftSensor: 'measured' | 'simulated' | 'unsupported';
  };
  events: DeviceEventRecord[];
  calibrations: CalibrationRecord[];
  telemetryAndMaintenance: DeviceHealthTelemetryRecord[];
  recentSessions: TestSessionRecord[];
}

function capabilityBadge(state: 'measured' | 'simulated' | 'unsupported') {
  if (state === 'measured') {
    return (
      <span className="px-2 py-0.5 rounded border border-teal-300 dark:border-teal-500/40 bg-teal-50 dark:bg-teal-950/30 text-[10px] font-mono text-teal-800 dark:text-teal-300">
        Measured
      </span>
    );
  }
  if (state === 'simulated') {
    return (
      <span className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-[10px] font-mono text-amber-800 dark:text-amber-300">
        Simulated
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800/70 text-[10px] font-mono text-slate-600 dark:text-slate-300">
      Not supported by current ESP32 hardware
    </span>
  );
}

export function DeviceIntelligencePage({
  onNavigate,
}: DeviceIntelligencePageProps) {
  const { devices } = useHemaData();
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(() =>
    devices[0] ? String(devices[0].id) : '',
  );
  const [data, setData] = useState<DeviceIntelligenceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Telemetry / Maintenance log form
  const [recordType, setRecordType] = useState<
    'telemetry' | 'maintenance' | 'qc_failure' | 'firmware'
  >('maintenance');
  const [telemetrySource, setTelemetrySource] = useState<'measured' | 'simulated'>(
    'simulated',
  );
  const [summary, setSummary] = useState('');
  const [batteryPct, setBatteryPct] = useState('');
  const [temperatureC, setTemperatureC] = useState('');
  const [signalStabilityPct, setSignalStabilityPct] = useState('');
  const [driftIndicator, setDriftIndicator] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!selectedDeviceId && devices[0]) {
      setSelectedDeviceId(String(devices[0].id));
    }
  }, [devices, selectedDeviceId]);

  const loadIntelligence = useCallback(async (devId: string) => {
    if (!devId) {
      setData(null);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<DeviceIntelligenceResponse>(
        `/api/device-intelligence/${devId}`,
      );
      setData(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to load device health intelligence.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIntelligence(selectedDeviceId);
  }, [selectedDeviceId, loadIntelligence]);

  const handleLogRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeviceId || !summary.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/api/device-intelligence/${selectedDeviceId}/records`, {
        method: 'POST',
        body: {
          recordType,
          telemetrySource,
          summary: summary.trim(),
          batteryPct: batteryPct !== '' ? Number(batteryPct) : null,
          temperatureC: temperatureC !== '' ? Number(temperatureC) : null,
          signalStabilityPct:
            signalStabilityPct !== '' ? Number(signalStabilityPct) : null,
          driftIndicator: driftIndicator.trim() || null,
        },
      });
      setSummary('');
      setBatteryPct('');
      setTemperatureC('');
      setSignalStabilityPct('');
      setDriftIndicator('');
      setStatusMsg('Device telemetry/maintenance record saved to PostgreSQL.');
      await loadIntelligence(selectedDeviceId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save telemetry record.',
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
              Factual Engineering & Calibration Diagnostics
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              Hema Device Health Intelligence
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
              Inspect verified connection logs, communication faults, calibration expiries, QC failures, and hardware sensor capabilities for ESP32 BLE and Raspberry Pi readers — zero synthetic health scores.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('device')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg hn-btn-primary text-xs font-semibold shrink-0"
            >
              Manage Devices & Calibrations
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

      {/* Device Selector */}
      <HemaCard className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <Cpu className="w-4 h-4 text-[#005EB8] dark:text-sky-300 shrink-0" />
          <select
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="w-full sm:max-w-md min-h-[40px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs sm:text-sm"
          >
            {devices.length === 0 ? (
              <option value="">No registered devices found</option>
            ) : (
              devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.deviceName} ({d.deviceIdentifier}) ·{' '}
                  {d.transportType || d.connectionType} · {d.calibrationStatus}
                </option>
              ))
            )}
          </select>
        </div>
        <button
          type="button"
          disabled={!selectedDeviceId || loading}
          onClick={() => void loadIntelligence(selectedDeviceId)}
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] text-xs font-medium flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Telemetry</span>
        </button>
      </HemaCard>

      {!data && devices.length === 0 && (
        <HemaCard className="p-8 text-center space-y-3">
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Register an ESP32 BLE reader, Raspberry Pi gateway (hn-hw-v2), or simulator device in Connect Device first to inspect engineering indicators.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('device')}
              className="min-h-[40px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold"
            >
              Go to Connect Device
            </button>
          )}
        </HemaCard>
      )}

      {data && (
        <>
          {data.engineeringIndicators.repeatedFailureAlert && (
            <StatusBanner
              variant="warning"
              message="Repeated Fault Pattern Detected: This reader has accumulated elevated communication errors, calibration expiries, or QC failures. Perform physical inspection and recalibration before clinical use."
            />
          )}

          {/* Factual Engineering Counters */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Comm Error Events
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono text-rose-700 dark:text-rose-400">
                {data.engineeringIndicators.communicationErrorCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Out of {data.engineeringIndicators.totalEvents} total events
              </div>
            </HemaCard>

            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Session Reliability
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono">
                {data.engineeringIndicators.completedSessionsCount}
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                  {' '}
                  / {data.engineeringIndicators.failedSessionsCount} failed
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {data.engineeringIndicators.totalMeasurementsCount} measurements
              </div>
            </HemaCard>

            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Calibration Record
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono">
                {data.engineeringIndicators.calibrationTotal}
              </div>
              <div className="text-[11px] text-amber-700 dark:text-amber-300">
                {data.engineeringIndicators.calibrationFailureOrExpiryCount} failed/expired
              </div>
            </HemaCard>

            <HemaCard className="p-4">
              <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                QC & Integrity Blocks
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums-mono">
                {data.engineeringIndicators.qcFailureCount +
                  data.engineeringIndicators.rejectedIntegrityCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {data.engineeringIndicators.qcFailureCount} QC ·{' '}
                {data.engineeringIndicators.rejectedIntegrityCount} Integrity blocks
              </div>
            </HemaCard>
          </div>

          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 px-1">
            Provenance: {data.engineeringIndicators.indicatorProvenance}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Hardware Capability Disclosure */}
            <HemaCard className="xl:col-span-6 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
                <h2 className="font-display text-base font-semibold">
                  Hardware Capability Matrix ({data.device.deviceModel})
                </h2>
              </div>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E2E42] text-xs">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span>Connection & Pairing History</span>
                  {capabilityBadge(data.capabilityMatrix.connectionHistory)}
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span>Channel Calibration & Expiry Logs</span>
                  {capabilityBadge(data.capabilityMatrix.calibrationTracking)}
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span>GATT / Gateway Error Log Tracking</span>
                  {capabilityBadge(data.capabilityMatrix.errorLogTracking)}
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span>Battery & Optical Chamber Thermal Sensors</span>
                  {capabilityBadge(data.capabilityMatrix.batteryAndThermalSensors)}
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span>Electrode Drift Telemetry</span>
                  {capabilityBadge(data.capabilityMatrix.electrodeDriftSensor)}
                </div>
              </div>
            </HemaCard>

            {/* Log Maintenance / QC Failure / Telemetry Form */}
            <HemaCard className="xl:col-span-6 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#005EB8] dark:text-sky-300" />
                <h2 className="font-display text-base font-semibold">
                  Log Maintenance, QC Failure or Telemetry
                </h2>
              </div>

              <form onSubmit={(e) => void handleLogRecord(e)} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Record Category
                    </label>
                    <select
                      value={recordType}
                      onChange={(e) =>
                        setRecordType(e.target.value as any)
                      }
                      className="w-full min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
                    >
                      <option value="maintenance">Maintenance Note</option>
                      <option value="qc_failure">QC Failure Incident</option>
                      <option value="firmware">Firmware Verification</option>
                      <option value="telemetry">Hardware Telemetry Probe</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Telemetry Source Label
                    </label>
                    <select
                      value={telemetrySource}
                      onChange={(e) =>
                        setTelemetrySource(
                          e.target.value as 'measured' | 'simulated',
                        )
                      }
                      className="w-full min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
                    >
                      <option value="simulated">Simulated Telemetry</option>
                      <option value="measured">Measured Hardware Value</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Engineering Summary
                  </label>
                  <input
                    type="text"
                    required
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="e.g., Cleaned optical cuvette lens & verified zero baseline drift"
                    className="w-full min-h-[38px] px-3 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Battery % (Opt)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={batteryPct}
                      onChange={(e) => setBatteryPct(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Temp °C (Opt)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={temperatureC}
                      onChange={(e) => setTemperatureC(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Stability % (Opt)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={signalStabilityPct}
                      onChange={(e) => setSignalStabilityPct(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs font-mono"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[40px] px-4 rounded-lg hn-btn-primary text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{submitting ? 'Saving Record...' : 'Log Device Health Record'}</span>
                </button>
              </form>
            </HemaCard>
          </div>

          {/* Logs Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <HemaCard className="p-5 space-y-3">
              <h2 className="font-display text-base font-semibold">
                Telemetry & Maintenance Timeline ({data.telemetryAndMaintenance.length})
              </h2>
              {data.telemetryAndMaintenance.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#D5E0EC] dark:border-[#1E2E42] rounded-xl">
                  No maintenance or telemetry probes logged for this device yet.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {data.telemetryAndMaintenance.map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold uppercase text-[11px]">
                          {rec.recordType.replace('_', ' ')} ·{' '}
                          <span
                            className={
                              rec.telemetrySource === 'simulated'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-teal-700 dark:text-teal-300'
                            }
                          >
                            {rec.telemetrySource}
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(rec.recordedAt)}
                        </span>
                      </div>
                      <div className="font-medium">{rec.summary}</div>
                      {(rec.batteryPct !== null ||
                        rec.temperatureC !== null ||
                        rec.signalStabilityPct !== null) && (
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {rec.batteryPct !== null ? `Batt ${rec.batteryPct}% ` : ''}
                          {rec.temperatureC !== null ? `Temp ${rec.temperatureC}°C ` : ''}
                          {rec.signalStabilityPct !== null
                            ? `Stability ${rec.signalStabilityPct}%`
                            : ''}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </HemaCard>

            <HemaCard className="p-5 space-y-3">
              <h2 className="font-display text-base font-semibold">
                Device Events & Error Log ({data.events.length})
              </h2>
              {data.events.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#D5E0EC] dark:border-[#1E2E42] rounded-xl">
                  No connection or error events recorded for this reader.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {data.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono font-bold uppercase text-[11px] ${
                            ev.eventType === 'error'
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-[#005EB8] dark:text-sky-300'
                          }`}
                        >
                          {ev.eventType} {ev.errorCode ? `(${ev.errorCode})` : ''}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(ev.createdAt)}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300">
                        {ev.message}
                      </div>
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
