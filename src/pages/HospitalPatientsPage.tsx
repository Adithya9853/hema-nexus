import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Download,
  Edit3,
  FileText,
  FlaskConical,
  Plus,
  Printer,
  QrCode,
  Search,
  User,
} from 'lucide-react';
import {
  BottomSheetModal,
  HemaCard,
  StatusBanner,
} from '../components/ui/HemaPrimitives.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import type { NavSection, PatientQrTokenRecord, PatientRecord } from '../types/hema.ts';
import { formatDateTime, formatMeasurementValue } from '../utils/formatters.ts';

interface HospitalPatientsPageProps {
  onNavigate: (section: NavSection) => void;
  onStartTestForPatient?: (patient: PatientRecord) => void;
}

export function HospitalPatientsPage({
  onNavigate,
  onStartTestForPatient,
}: HospitalPatientsPageProps) {
  const {
    patients,
    measurements,
    testSessions,
    reports,
    registerPatient,
    updatePatient,
    mintFacilityPatientQr,
  } = useHemaData();

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(
    patients[0]?.id ?? null,
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const [fullName, setFullName] = useState('');
  const [uhid, setUhid] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [sex, setSex] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [issuedQr, setIssuedQr] = useState<PatientQrTokenRecord | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [mintingQr, setMintingQr] = useState(false);

  useEffect(() => {
    if (!selectedId && patients.length > 0) {
      setSelectedId(patients[0].id);
    }
  }, [patients, selectedId]);

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.uhid.toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q),
    );
  }, [patients, search]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedId) || null,
    [patients, selectedId],
  );

  const patientMeasurements = useMemo(
    () =>
      selectedPatient
        ? measurements.filter((m) => m.patientRecordId === selectedPatient.id)
        : [],
    [measurements, selectedPatient],
  );

  const patientSessions = useMemo(
    () =>
      selectedPatient
        ? testSessions.filter((s) => s.patientRecordId === selectedPatient.id)
        : [],
    [testSessions, selectedPatient],
  );

  const patientReports = useMemo(
    () =>
      selectedPatient
        ? reports.filter((r) => r.patientRecordId === selectedPatient.id)
        : [],
    [reports, selectedPatient],
  );

  useEffect(() => {
    setIssuedQr(null);
    setQrDataUrl(null);
  }, [selectedId]);

  const resetForm = (p?: PatientRecord) => {
    setFullName(p?.fullName || '');
    setUhid(p?.uhid || '');
    setDateOfBirth(p?.dateOfBirth || '');
    setSex(p?.sex || '');
    setPhone(p?.phone || '');
    setEmail(p?.email || '');
    setAddress(p?.address || '');
    setNotes(p?.notes || '');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await registerPatient({
        fullName: fullName.trim(),
        uhid: uhid.trim() || null,
        dateOfBirth: dateOfBirth || null,
        sex: sex || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        notes: notes.trim() || null,
      });
      setSelectedId(created.id);
      setCreateOpen(false);
      resetForm();
      setStatusMsg(`Registered ${created.fullName} (${created.uhid}).`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to register patient.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await updatePatient(selectedPatient.id, {
        fullName: fullName.trim(),
        dateOfBirth: dateOfBirth || null,
        sex: sex || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        notes: notes.trim() || null,
      });
      setEditOpen(false);
      setStatusMsg(`Updated patient chart for ${updated.fullName}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to update patient chart.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleMintPatientQr = async () => {
    if (!selectedPatient) return;
    setMintingQr(true);
    setErrorMsg(null);
    try {
      const tokenRow = await mintFacilityPatientQr(selectedPatient.id);
      setIssuedQr(tokenRow);
      const url = await QRCode.toDataURL(
        JSON.stringify({ v: 2, token: tokenRow.token }),
        { width: 220, margin: 2 },
      );
      setQrDataUrl(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to issue opaque QR card for patient.',
      );
    } finally {
      setMintingQr(false);
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl || !selectedPatient) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `hema-nexus-qr-${selectedPatient.uhid}.png`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Hospital Patients
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
            Register patients, inspect clinical histories, issue revocable Health QR cards, and initiate diagnostic sessions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('qr-scan')}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Scan Patient QR</span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setCreateOpen(true);
            }}
            className="min-h-[40px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register Patient</span>
          </button>
        </div>
      </div>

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <HemaCard className="lg:col-span-4 p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, UHID, email, phone..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
            />
          </div>

          <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
            {filteredPatients.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching patients found.
              </p>
            ) : (
              filteredPatients.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    selectedPatient?.id === p.id
                      ? 'border-[#005EB8] dark:border-sky-400 bg-sky-50/70 dark:bg-sky-950/30'
                      : 'border-[#E2E8F0] dark:border-[#1E2E42] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {p.fullName}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {p.uhid}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {p.sex || 'Unspecified'}
                    {p.dateOfBirth ? ` · DOB ${p.dateOfBirth}` : ''}
                    {p.phone ? ` · ${p.phone}` : ''}
                  </div>
                </button>
              ))
            )}
          </div>
        </HemaCard>

        <HemaCard className="lg:col-span-8 p-4 sm:p-6 space-y-5">
          {!selectedPatient ? (
            <div className="py-12 text-center space-y-2">
              <User className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium">
                Select or register a patient to inspect their clinical chart
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#E2E8F0] dark:border-[#1E2E42]">
                <div>
                  <div className="text-xs font-mono text-[#005EB8] dark:text-sky-400">
                    {selectedPatient.uhid}
                  </div>
                  <h2 className="font-display text-xl font-bold mt-0.5">
                    {selectedPatient.fullName}
                  </h2>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 space-x-2">
                    <span>{selectedPatient.sex || 'Sex not recorded'}</span>
                    <span>·</span>
                    <span>
                      DOB: {selectedPatient.dateOfBirth || 'Not recorded'}
                    </span>
                    {selectedPatient.email && (
                      <>
                        <span>·</span>
                        <span>{selectedPatient.email}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onStartTestForPatient && (
                    <button
                      type="button"
                      onClick={() => onStartTestForPatient(selectedPatient)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg hn-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      <span>Start Test</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleMintPatientQr()}
                    disabled={mintingQr}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{mintingQr ? 'Issuing...' : 'Patient QR'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetForm(selectedPatient);
                      setEditOpen(true);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Chart</span>
                  </button>
                </div>
              </div>

              {qrDataUrl && issuedQr && (
                <div className="p-4 rounded-xl border border-[#D5E0EC] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={qrDataUrl}
                    alt={`Health QR for ${selectedPatient.fullName}`}
                    className="w-32 h-32 rounded-lg bg-white p-1.5 border border-slate-200"
                  />
                  <div className="flex-1 space-y-2 text-xs">
                    <div className="font-semibold">
                      Opaque Patient Check-In QR Card
                    </div>
                    <div className="font-mono text-[11px] break-all text-slate-600 dark:text-slate-300">
                      {issuedQr.token}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Contains zero clinical data or PII. Expires{' '}
                      {formatDateTime(issuedQr.expiresAt)}.
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleDownloadQrPng}
                        className="min-h-[34px] px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download PNG</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="min-h-[34px] px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print Card</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#0D1622] border border-[#E2E8F0] dark:border-[#1E2E42]">
                  <div className="text-slate-500 dark:text-slate-400">Phone</div>
                  <div className="font-medium mt-0.5">
                    {selectedPatient.phone || 'Not provided'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#0D1622] border border-[#E2E8F0] dark:border-[#1E2E42]">
                  <div className="text-slate-500 dark:text-slate-400">Address</div>
                  <div className="font-medium mt-0.5 truncate">
                    {selectedPatient.address || 'Not provided'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#0D1622] border border-[#E2E8F0] dark:border-[#1E2E42]">
                  <div className="text-slate-500 dark:text-slate-400">
                    Clinical Summary
                  </div>
                  <div className="font-mono font-semibold mt-0.5">
                    {patientMeasurements.length} readings ·{' '}
                    {patientReports.length} reports
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="text-xs font-semibold">
                    Measurement History ({patientMeasurements.length})
                  </div>
                  {patientMeasurements.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No diagnostic measurements recorded for this patient.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {patientMeasurements.map((m) => (
                        <div
                          key={m.id}
                          className="px-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {m.testName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDateTime(m.measuredAt)}
                            </div>
                          </div>
                          <div className="font-mono font-semibold shrink-0">
                            {formatMeasurementValue(m)} {m.unit}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold">
                    Diagnostic Sessions ({patientSessions.length}) &amp; Reports (
                    {patientReports.length})
                  </div>
                  {patientSessions.length === 0 && patientReports.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No sessions or PDF reports linked yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {patientSessions.map((s) => (
                        <div
                          key={`sess-${s.id}`}
                          className="px-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-mono font-semibold">
                              {s.sessionCode}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {s.selectedParameters.join(', ')}
                            </div>
                          </div>
                          <span className="text-[11px] uppercase font-semibold text-[#005EB8] dark:text-sky-400">
                            {s.queueStatus.replace(/_/g, ' ')}
                          </span>
                        </div>
                      ))}
                      {patientReports.map((r) => (
                        <div
                          key={`rep-${r.id}`}
                          className="px-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                            <span className="truncate font-medium">
                              {r.title}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onNavigate('reports')}
                            className="text-[11px] font-semibold text-[#005EB8] dark:text-sky-400 hover:underline shrink-0"
                          >
                            Open
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </HemaCard>
      </div>

      {/* Register / Edit Patient Modal */}
      <BottomSheetModal
        open={createOpen || editOpen}
        onClose={() => {
          setCreateOpen(false);
          setEditOpen(false);
        }}
        ariaLabel={editOpen ? 'Edit Patient Chart' : 'Register New Patient'}
      >
        <form
          onSubmit={editOpen ? handleSaveEdit : handleRegister}
          className="p-5 sm:p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-bold">
            {editOpen ? 'Edit Patient Chart' : 'Register New Patient'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
              />
            </div>
            {!editOpen && (
              <div>
                <label className="block text-xs font-medium mb-1">
                  UHID (optional)
                </label>
                <input
                  type="text"
                  value={uhid}
                  onChange={(e) => setUhid(e.target.value)}
                  placeholder="Auto-generated if blank"
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs font-mono"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Sex</label>
              <select
                value={sex}
                onChange={(e) => setSex(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
              >
                <option value="">Select</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Patient Account Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Links read-only patient portal"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Clinical Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                setEditOpen(false);
              }}
              className="min-h-[40px] px-4 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-4 rounded-lg hn-btn-primary text-xs font-semibold disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : editOpen
                  ? 'Save Changes'
                  : 'Register Patient'}
            </button>
          </div>
        </form>
      </BottomSheetModal>
    </div>
  );
}
