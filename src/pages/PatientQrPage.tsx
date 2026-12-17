import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Copy,
  Download,
  Printer,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  HemaCard,
  SkeletonBlock,
  StatusBanner,
} from '../components/ui/HemaPrimitives.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { formatDateTime } from '../utils/formatters.ts';

export function PatientQrPage() {
  const { profile } = useAuth();
  const { qrToken, rotateMyQrToken, revokeMyQrToken } = useHemaData();

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!qrToken || qrToken.status !== 'active') {
      setQrDataUrl(null);
      return;
    }
    const payload = JSON.stringify({ v: 2, token: qrToken.token });
    QRCode.toDataURL(payload, { width: 260, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [qrToken]);

  const handleCopy = async () => {
    if (!qrToken) return;
    try {
      await navigator.clipboard.writeText(qrToken.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Clipboard access blocked. Copy the token string manually.');
    }
  };

  const handleDownload = () => {
    if (!qrDataUrl || !qrToken) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `hema-nexus-patient-qr-${profile?.patientCode || 'pass'}.png`;
    a.click();
  };

  const handleRotate = async () => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      await rotateMyQrToken();
      setNotice(
        'Generated a fresh cryptographic QR token. Your previous QR card has been revoked.',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to rotate QR token.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      await revokeMyQrToken();
      setNotice(
        'Your current QR card has been revoked. Generate a new card whenever you are ready to check in.',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to revoke QR token.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          My Health QR Code
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
          Present this encrypted pass at any authorized Hema Nexus hospital or diagnostic centre for instant check-in.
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

      <HemaCard variant="clinical" className="p-5 sm:p-7">
        <div className="flex flex-col md:flex-row items-center gap-6">
          <div className="p-4 rounded-xl bg-[#081829] border border-[#1E3F66] flex flex-col items-center">
            {qrToken?.status === 'active' ? (
              qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="My Hema Nexus Health QR Code"
                  className="w-48 h-48 rounded-lg bg-white p-2"
                />
              ) : (
                <SkeletonBlock className="w-48 h-48" />
              )
            ) : (
              <div className="w-48 h-48 rounded-lg border border-dashed border-slate-600 flex flex-col items-center justify-center text-center p-4 text-xs text-slate-300">
                <QrCode className="w-8 h-8 text-slate-400 mb-2" />
                <span>QR token is currently revoked.</span>
              </div>
            )}
            <div className="mt-3 text-[11px] font-mono text-sky-300">
              {profile?.patientCode}
            </div>
          </div>

          <div className="flex-1 space-y-4 w-full">
            <div>
              <div className="text-xs font-mono text-sky-300">
                OPAQUE CHECK-IN CREDENTIAL
              </div>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                {profile?.fullName || profile?.email}
              </h2>
              <div className="mt-2 p-2.5 rounded-lg bg-[#081829] border border-[#1E3F66] font-mono text-xs text-slate-200 break-all">
                {qrToken ? qrToken.token : 'Loading token...'}
              </div>
            </div>

            {qrToken && (
              <div className="grid grid-cols-2 gap-3 text-xs text-slate-300">
                <div>
                  <div className="text-slate-400">Status</div>
                  <div className="font-mono font-semibold uppercase text-white">
                    {qrToken.status}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Expires</div>
                  <div className="font-mono text-white">
                    {formatDateTime(qrToken.expiresAt)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Facility Scans</div>
                  <div className="font-mono text-white">{qrToken.scanCount}</div>
                </div>
                <div>
                  <div className="text-slate-400">Last Scanned</div>
                  <div className="font-mono text-white">
                    {qrToken.lastScannedAt
                      ? formatDateTime(qrToken.lastScannedAt)
                      : 'Never'}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={!qrToken || qrToken.status !== 'active'}
                onClick={() => void handleCopy()}
                className="min-h-[38px] px-3.5 rounded-lg border border-[#1E3F66] bg-[#0B2239] hover:bg-[#102944] text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Copy className="w-3.5 h-3.5 text-sky-300" />
                <span>{copied ? 'Copied!' : 'Copy Token'}</span>
              </button>
              <button
                type="button"
                disabled={!qrDataUrl}
                onClick={handleDownload}
                className="min-h-[38px] px-3.5 rounded-lg hn-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                disabled={!qrDataUrl}
                onClick={() => window.print()}
                className="min-h-[38px] px-3.5 rounded-lg border border-[#1E3F66] bg-[#0B2239] hover:bg-[#102944] text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRotate()}
                className="min-h-[38px] px-3.5 rounded-lg border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-semibold text-sky-200 inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {qrToken?.status === 'active'
                    ? 'Rotate Token'
                    : 'Generate New QR'}
                </span>
              </button>
              {qrToken?.status === 'active' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRevoke()}
                  className="min-h-[38px] px-3.5 rounded-lg border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-200 inline-flex items-center gap-1.5 disabled:opacity-45"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Revoke</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </HemaCard>

      <HemaCard className="p-4 sm:p-5 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
        <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Zero-PII QR Guarantee: Your QR code contains only a revocable token identifier. Personal demographics, test results, and PDF reports are never embedded in the QR graphic and are only accessible to authenticated Hema Nexus medical staff upon verified scan or explicit share consent.
        </p>
      </HemaCard>
    </div>
  );
}
