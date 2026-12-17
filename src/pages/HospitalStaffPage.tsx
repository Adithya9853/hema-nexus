import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Plus,
  ShieldCheck,
  Square,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  HemaCard,
  SectionHeader,
  StatusBanner,
} from '../components/ui/HemaPrimitives.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useHemaData } from '../contexts/HemaDataContext.tsx';
import { apiRequest } from '../services/api/client.ts';
import type { UserRole } from '../types/hema.ts';
import {
  FACILITY_MANAGED_ROLES,
  canManageFacilityStaff,
  formatRoleLabel,
} from '../utils/rbac.ts';

export function HospitalStaffPage() {
  const { profile } = useAuth();
  const {
    activeFacility,
    hospitals,
    facilityStaff,
    testCatalog,
    addFacilityStaffMember,
    updateFacilityStaffMember,
    refreshAll,
  } = useHemaData();

  const canManage = canManageFacilityStaff(profile?.role);
  const facilityType = activeFacility?.facilityType || 'hospital';
  const availableRoles = FACILITY_MANAGED_ROLES[facilityType];

  const [selectedHospitalId, setSelectedHospitalId] = useState<string>(
    activeFacility ? String(activeFacility.id) : '',
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(availableRoles[0] || 'doctor');
  const [submitting, setSubmitting] = useState(false);

  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [savingScope, setSavingScope] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const authorizedSlugSet = useMemo(() => {
    const list = activeFacility?.authorizedTestSlugs;
    if (!Array.isArray(list) || list.length === 0) {
      return new Set(testCatalog.map((t) => t.slug));
    }
    return new Set(list);
  }, [activeFacility?.authorizedTestSlugs, testCatalog]);

  const handleProvisionStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const created = await addFacilityStaffMember({
        email: email.trim(),
        fullName: fullName.trim(),
        password,
        role,
        phone: phone.trim() || null,
        hospitalId:
          profile?.role === 'admin' && selectedHospitalId
            ? Number(selectedHospitalId)
            : activeFacility?.id ?? null,
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setNotice(
        `Provisioned ${created.fullName || created.email} as ${formatRoleLabel(created.role)}.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to provision staff user.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStaff = async (
    uid: string,
    patch: { role?: UserRole; accountStatus?: 'active' | 'suspended' | 'pending' },
  ) => {
    setUpdatingUid(uid);
    setNotice(null);
    setErrorMsg(null);
    try {
      const updated = await updateFacilityStaffMember(uid, patch);
      setNotice(`Updated account settings for ${updated.fullName || updated.email}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to update staff member.',
      );
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleToggleAuthorizedSlug = async (slug: string) => {
    if (!activeFacility || !canManage) return;
    setSavingScope(true);
    setErrorMsg(null);
    try {
      const next = new Set(authorizedSlugSet);
      if (next.has(slug)) {
        next.delete(slug);
      } else {
        next.add(slug);
      }
      await apiRequest(`/api/hospitals/${activeFacility.id}`, {
        method: 'PATCH',
        body: { authorizedTestSlugs: Array.from(next) },
      });
      await refreshAll();
      setNotice(`Updated diagnostic authorization scope for ${activeFacility.name}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to update facility test scope.',
      );
    } finally {
      setSavingScope(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">
          Staff &amp; Facility Scope Management
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
          Provision authorized hospital clinicians and technicians inside{' '}
          <strong>{activeFacility?.name || 'your linked facility'}</strong> and manage diagnostic permissions.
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

      {!canManage && (
        <StatusBanner
          variant="info"
          message="Read-only staff view: Only Hospital Admins or Platform Administrators can provision or suspend staff accounts."
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {canManage && (
          <HemaCard className="lg:col-span-5 p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#005EB8] dark:text-sky-400" />
              <h2 className="font-display text-base font-semibold">
                Add Facility Staff Member
              </h2>
            </div>

            <form onSubmit={handleProvisionStaff} className="space-y-3">
              {profile?.role === 'admin' && hospitals.length > 0 && (
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Target Facility
                  </label>
                  <select
                    value={selectedHospitalId || String(activeFacility?.id || '')}
                    onChange={(e) => setSelectedHospitalId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                  >
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} ({h.facilityType.replace(/_/g, ' ')})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1">
                  Staff Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Kavita Rao"
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Work Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="doctor@hospital.org"
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Clinical Role *
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                  >
                    {availableRoles.map((r) => (
                      <option key={r} value={r}>
                        {formatRoleLabel(r)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Temporary Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 8 chars"
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-[#F8FAFC] dark:bg-[#0B121B] text-xs"
                  />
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
              </div>

              <button
                type="submit"
                disabled={submitting || !activeFacility}
                className="w-full min-h-[42px] px-4 rounded-lg hn-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {submitting ? 'Provisioning...' : 'Provision Staff Account'}
                </span>
              </button>
            </form>
          </HemaCard>
        )}

        <HemaCard
          className={`${canManage ? 'lg:col-span-7' : 'lg:col-span-12'} p-4 sm:p-5 space-y-3`}
        >
          <SectionHeader
            title={`Active Facility Roster (${facilityStaff.length})`}
            subtitle="Scoped strictly to your hospital or centre"
          />
          {facilityStaff.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              <Users className="w-6 h-6 mx-auto mb-1.5 text-slate-400" />
              No staff accounts linked to this facility yet.
            </div>
          ) : (
            <div className="space-y-2">
              {facilityStaff.map((member) => {
                const isSelf = member.uid === profile?.uid;
                return (
                  <div
                    key={member.uid}
                    className="p-3 rounded-lg border border-[#E2E8F0] dark:border-[#1E2E42] bg-[#F8FAFC] dark:bg-[#0D1622] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold truncate">
                          {member.fullName || member.email}
                        </span>
                        {isSelf && (
                          <span className="text-[11px] font-mono text-[#005EB8] dark:text-sky-400">
                            (You)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {member.email} · {formatRoleLabel(member.role)}
                      </div>
                    </div>

                    {canManage && !isSelf && member.role !== 'admin' ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Role for ${member.email}`}
                          disabled={updatingUid === member.uid}
                          value={member.role}
                          onChange={(e) =>
                            void handleUpdateStaff(member.uid, {
                              role: e.target.value as UserRole,
                            })
                          }
                          className="h-9 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#24364D] bg-white dark:bg-[#111B27] text-xs"
                        >
                          {availableRoles.map((r) => (
                            <option key={r} value={r}>
                              {formatRoleLabel(r)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={updatingUid === member.uid}
                          onClick={() =>
                            void handleUpdateStaff(member.uid, {
                              accountStatus:
                                member.accountStatus === 'active'
                                  ? 'suspended'
                                  : 'active',
                            })
                          }
                          className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium ${
                            member.accountStatus === 'active'
                              ? 'border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
                              : 'border-teal-300 dark:border-teal-500/40 text-teal-700 dark:text-teal-300'
                          }`}
                        >
                          {member.accountStatus === 'active'
                            ? 'Suspend'
                            : 'Activate'}
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400 shrink-0">
                        {member.accountStatus}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </HemaCard>
      </div>

      {activeFacility && (
        <HemaCard className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h2 className="font-display text-base font-semibold">
                  Authorized Diagnostic Test Scope
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Server-enforced diagnostic parameters permitted for{' '}
                {activeFacility.name}. Unchecked tests are blocked on both API and Test Center.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {authorizedSlugSet.size} / {testCatalog.length} enabled
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {testCatalog.map((t) => {
              const checked = authorizedSlugSet.has(t.slug);
              return (
                <button
                  key={t.slug}
                  type="button"
                  disabled={!canManage || savingScope}
                  onClick={() => void handleToggleAuthorizedSlug(t.slug)}
                  className={`min-h-[42px] px-3 py-2 rounded-lg border text-left text-xs flex items-center gap-2 transition-colors disabled:opacity-60 ${
                    checked
                      ? 'border-[#005EB8] dark:border-sky-400 bg-sky-50/70 dark:bg-sky-950/25 font-medium'
                      : 'border-[#E2E8F0] dark:border-[#1E2E42] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#005EB8] dark:text-sky-400 shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate">{t.testName}</span>
                </button>
              );
            })}
          </div>
        </HemaCard>
      )}
    </div>
  );
}
