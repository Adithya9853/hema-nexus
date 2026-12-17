import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  ClipboardPlus,
  FileText,
  FlaskConical,
  QrCode,
  RefreshCw,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useHemaData } from '../../contexts/HemaDataContext.tsx';
import type { PatientQrScanResult, PatientRecord } from '../../types/hema.ts';
import { formatDateTime, formatMeasurementValue } from '../../utils/formatters.ts';
import { BottomSheetModal, HemaCard, StatusBanner } from '../ui/HemaPrimitives.tsx';

interface PatientQrScannerPanelProps {
  onStartTestForPatient?: (patient: PatientRecord) => void;
  onCheckInWalkIn?: (patient: PatientRecord) => void;
  onViewPatientHistory?: (patient: PatientRecord) => void;
  onClose?: () => void;
}

export function PatientQrScannerPanel({
  onStartTestForPatient,
  onCheckInWalkIn,
  onViewPatientHistory,
  onClose,
}: PatientQrScannerPanelProps) {
  const { scanPatientQr, testCatalog } = useHemaData();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<PatientQrScanResult | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const verifyQrPayload = useCallback(
    async (rawPayload: string) => {
      const cleaned = rawPayload.trim();
      if (!cleaned) {
        setScanError('Enter or scan a valid Hema Nexus QR token.');
        return;
      }
      setVerifying(true);
      setScanError(null);
      try {
        const result = await scanPatientQr(cleaned);
        setScanResult(result);
        stopCamera();
      } catch (err) {
        setScanResult(null);
        setScanError(
          err instanceof Error
            ? err.message
            : 'Unable to verify Patient QR code.',
        );
      } finally {
        setVerifying(false);
      }
    },
    [scanPatientQr, stopCamera],
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setScanError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        'Camera access is unavailable in this browser context. Upload a QR image or enter the HNQR token manually below.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      const scanFrame = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || !streamRef.current) return;

        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(
              imageData.data,
              imageData.width,
              imageData.height,
              { inversionAttempts: 'dontInvert' },
            );
            if (decoded?.data) {
              setManualInput(decoded.data);
              void verifyQrPayload(decoded.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      stopCamera();
      setCameraError(
        err instanceof Error
          ? `Camera permission or hardware error: ${err.message}`
          : 'Unable to start camera scanner. Use QR image upload or manual token entry below.',
      );
    }
  }, [stopCamera, verifyQrPayload]);

  const handleUploadQrImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanError(null);
    setCameraError(null);
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setScanError('Unable to decode uploaded QR image.');
        return;
      }
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (!decoded?.data) {
        setScanError(
          'No Hema Nexus QR code was detected in the uploaded image.',
        );
        return;
      }
      setManualInput(decoded.data);
      await verifyQrPayload(decoded.data);
    } catch {
      setScanError('Failed to read the uploaded QR image file.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HemaCard className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#005EB8] dark:text-sky-400" />
              <h3 className="font-display text-sm font-semibold">
                Camera &amp; Image QR Scanner
              </h3>
            </div>
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="min-h-[36px] px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/[0.04]"
              >
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="min-h-[36px] px-3 rounded-lg hn-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Start Camera</span>
              </button>
            )}
          </div>

          <div className="relative rounded-xl overflow-hidden bg-[#081523] border border-[#1E3F66] min-h-[210px] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full max-h-[260px] object-cover ${
                cameraActive ? 'block' : 'hidden'
              }`}
            />
            <canvas ref={canvasRef} className="hidden" />
            {!cameraActive && (
              <div className="p-6 text-center space-y-2">
                <QrCode className="w-8 h-8 text-sky-400 mx-auto" />
                <p className="text-xs text-slate-300 max-w-xs mx-auto leading-relaxed">
                  Point your camera at a patient&apos;s Hema Nexus Health QR pass, upload a QR card image, or enter the opaque token manually.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <StatusBanner
              variant="warning"
              message={cameraError}
              onDismiss={() => setCameraError(null)}
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadQrImage}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload QR Image</span>
            </button>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Supports PNG / JPG patient pass cards
            </span>
          </div>
        </HemaCard>

        <HemaCard className="p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold">
              Verify Opaque QR Token
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Hema Nexus QR passes contain only a revocable cryptographic token—zero medical history is stored inside the QR graphic itself.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verifyQrPayload(manualInput);
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                QR Payload or Token (HNQR-...)
              </label>
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder='HNQR-... or {"token":"HNQR-..."}'
                className="w-full h-11 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={verifying || !manualInput.trim()}
              className="w-full min-h-[42px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {verifying ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserCheck className="w-3.5 h-3.5" />
              )}
              <span>
                {verifying ? 'Verifying Token...' : 'Verify & Open Patient Chart'}
              </span>
            </button>
          </form>

          {scanError && (
            <StatusBanner
              variant="error"
              message={scanError}
              onDismiss={() => setScanError(null)}
            />
          )}

          {scanResult && (
            <div className="rounded-xl border border-teal-300 dark:border-teal-500/40 bg-teal-50/70 dark:bg-teal-950/25 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      Verified Patient Check-In
                      {scanResult.duplicateScan ? ' · Duplicate Scan Logged' : ''}
                    </span>
                  </div>
                  <div className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                    {scanResult.patient.fullName}
                  </div>
                  <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                    {scanResult.patient.uhid}
                    {scanResult.patient.sex ? ` · ${scanResult.patient.sex}` : ''}
                    {scanResult.patient.dateOfBirth
                      ? ` · DOB ${scanResult.patient.dateOfBirth}`
                      : ''}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {formatDateTime(scanResult.scannedAt)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-teal-200 dark:border-teal-500/20 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Measurements
                  </div>
                  <div className="font-mono font-semibold">
                    {scanResult.recentMeasurements.length}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sessions
                  </div>
                  <div className="font-mono font-semibold">
                    {scanResult.recentSessions.length}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Reports
                  </div>
                  <div className="font-mono font-semibold">
                    {scanResult.recentReports.length}
                  </div>
                </div>
              </div>
            </div>
          )}
        </HemaCard>
      </div>

      {scanResult && (
        <HemaCard className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold">
                {scanResult.patient.fullName} ({scanResult.patient.uhid})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Access mode: {scanResult.facilityAccessMode.replace(/_/g, ' ')} · Audited scan recorded
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onStartTestForPatient && testCatalog.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onStartTestForPatient(scanResult.patient);
                    onClose?.();
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg hn-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>Start Diagnostic Test</span>
                </button>
              )}
              {onCheckInWalkIn && (
                <button
                  type="button"
                  onClick={() => {
                    onCheckInWalkIn(scanResult.patient);
                    onClose?.();
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                >
                  <ClipboardPlus className="w-3.5 h-3.5" />
                  <span>Add to Walk-in Queue</span>
                </button>
              )}
              {onViewPatientHistory && (
                <button
                  type="button"
                  onClick={() => {
                    onViewPatientHistory(scanResult.patient);
                    onClose?.();
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open Patient Chart</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E2E8F0] dark:border-[#1E2E42]">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Recent Measurements
              </div>
              {scanResult.recentMeasurements.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No measurements logged for this patient yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {scanResult.recentMeasurements.slice(0, 5).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0D1622] border border-[#E2E8F0] dark:border-[#1E2E42] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{m.testName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(m.measuredAt)}
                        </div>
                      </div>
                      <div className="font-mono font-semibold text-right shrink-0">
                        {formatMeasurementValue(m)} {m.unit}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Recent Diagnostic Reports
              </div>
              {scanResult.recentReports.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No reports generated for this patient yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {scanResult.recentReports.slice(0, 5).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0D1622] border border-[#E2E8F0] dark:border-[#1E2E42] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{r.title}</div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {r.reportCode} · {formatDateTime(r.generatedAt)}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold uppercase text-[#005EB8] dark:text-sky-400 shrink-0">
                        {r.verificationStatus}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </HemaCard>
      )}
    </div>
  );
}

interface PatientQrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onStartTestForPatient?: (patient: PatientRecord) => void;
  onCheckInWalkIn?: (patient: PatientRecord) => void;
  onViewPatientHistory?: (patient: PatientRecord) => void;
}

export function PatientQrScannerModal({
  open,
  onClose,
  onStartTestForPatient,
  onCheckInWalkIn,
  onViewPatientHistory,
}: PatientQrScannerModalProps) {
  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      ariaLabel="Scan Patient Health QR Code"
      maxWidthClass="max-w-4xl"
    >
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#1E2E42] pb-3">
          <div>
            <h2 className="font-display text-lg font-bold">
              Scan Patient Health QR
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verify an opaque patient token to open their authorized diagnostic chart.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="h-9 w-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <PatientQrScannerPanel
          onStartTestForPatient={onStartTestForPatient}
          onCheckInWalkIn={onCheckInWalkIn}
          onViewPatientHistory={onViewPatientHistory}
          onClose={onClose}
        />
      </div>
    </BottomSheetModal>
  );
}
