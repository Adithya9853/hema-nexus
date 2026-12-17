import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AuthGate } from './components/common/AuthGate.tsx';
import { CinematicIntro } from './components/common/CinematicIntro.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { MeasurementWorkflowModal } from './components/tests/MeasurementWorkflowModal.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { BleProvider } from './contexts/BleContext.tsx';
import { HemaDataProvider, useHemaData } from './contexts/HemaDataContext.tsx';
import { SimulatedDeviceProvider } from './contexts/SimulatedDeviceContext.tsx';
import type { NavSection, PatientRecord, TestTypeRecord } from './types/hema.ts';
import {
  canAccessResearchAnalytics,
  isAnyStaffRole,
} from './utils/rbac.ts';

const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage.tsx').then((m) => ({
    default: m.AdminDashboardPage,
  })),
);
const ClinicalBridgePage = lazy(() =>
  import('./pages/ClinicalBridgePage.tsx').then((m) => ({
    default: m.ClinicalBridgePage,
  })),
);
const DeviceIntelligencePage = lazy(() =>
  import('./pages/DeviceIntelligencePage.tsx').then((m) => ({
    default: m.DeviceIntelligencePage,
  })),
);
const DeviceManagementPage = lazy(() =>
  import('./pages/DeviceManagementPage.tsx').then((m) => ({
    default: m.DeviceManagementPage,
  })),
);
const DiagnosticIntegrityPage = lazy(() =>
  import('./pages/DiagnosticIntegrityPage.tsx').then((m) => ({
    default: m.DiagnosticIntegrityPage,
  })),
);
const FacilityDailyActivityPage = lazy(() =>
  import('./pages/FacilityDailyActivityPage.tsx').then((m) => ({
    default: m.FacilityDailyActivityPage,
  })),
);
const FacilityGovernancePage = lazy(() =>
  import('./pages/FacilityGovernancePage.tsx').then((m) => ({
    default: m.FacilityGovernancePage,
  })),
);
const FacilityInventoryPage = lazy(() =>
  import('./pages/FacilityInventoryPage.tsx').then((m) => ({
    default: m.FacilityInventoryPage,
  })),
);
const HealthHistoryPage = lazy(() =>
  import('./pages/HealthHistoryPage.tsx').then((m) => ({
    default: m.HealthHistoryPage,
  })),
);
const HealthTrendsPage = lazy(() =>
  import('./pages/HealthTrendsPage.tsx').then((m) => ({
    default: m.HealthTrendsPage,
  })),
);
const HospitalOverviewPage = lazy(() =>
  import('./pages/HospitalOverviewPage.tsx').then((m) => ({
    default: m.HospitalOverviewPage,
  })),
);
const HospitalPatientsPage = lazy(() =>
  import('./pages/HospitalPatientsPage.tsx').then((m) => ({
    default: m.HospitalPatientsPage,
  })),
);
const HospitalStaffPage = lazy(() =>
  import('./pages/HospitalStaffPage.tsx').then((m) => ({
    default: m.HospitalStaffPage,
  })),
);
const PatientDashboardPage = lazy(() =>
  import('./pages/PatientDashboardPage.tsx').then((m) => ({
    default: m.PatientDashboardPage,
  })),
);
const PatientQrPage = lazy(() =>
  import('./pages/PatientQrPage.tsx').then((m) => ({
    default: m.PatientQrPage,
  })),
);
const PatientShareRecordsPage = lazy(() =>
  import('./pages/PatientShareRecordsPage.tsx').then((m) => ({
    default: m.PatientShareRecordsPage,
  })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.tsx').then((m) => ({ default: m.ProfilePage })),
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage.tsx').then((m) => ({ default: m.ReportsPage })),
);
const ResearchModePage = lazy(() =>
  import('./pages/ResearchModePage.tsx').then((m) => ({
    default: m.ResearchModePage,
  })),
);
const ResultPassportPage = lazy(() =>
  import('./pages/ResultPassportPage.tsx').then((m) => ({
    default: m.ResultPassportPage,
  })),
);
const ScanPatientQrPage = lazy(() =>
  import('./pages/ScanPatientQrPage.tsx').then((m) => ({
    default: m.ScanPatientQrPage,
  })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage })),
);
const SimulatorTestingPage = lazy(() =>
  import('./pages/SimulatorTestingPage.tsx').then((m) => ({
    default: m.SimulatorTestingPage,
  })),
);
const SmallMedicalDashboardPage = lazy(() =>
  import('./pages/SmallMedicalDashboardPage.tsx').then((m) => ({
    default: m.SmallMedicalDashboardPage,
  })),
);
const SmallMedicalQueuePage = lazy(() =>
  import('./pages/SmallMedicalQueuePage.tsx').then((m) => ({
    default: m.SmallMedicalQueuePage,
  })),
);
const StripLibraryPage = lazy(() =>
  import('./pages/StripLibraryPage.tsx').then((m) => ({
    default: m.StripLibraryPage,
  })),
);
const TestCenterPage = lazy(() =>
  import('./pages/TestCenterPage.tsx').then((m) => ({
    default: m.TestCenterPage,
  })),
);

const INTRO_SESSION_KEY = 'hema_nexus_intro_seen';

const SECTION_PATHS: Record<NavSection, string> = {
  home: '/',
  patients: '/patients',
  'qr-scan': '/qr-scan',
  'my-qr': '/my-qr',
  'share-records': '/share-records',
  staff: '/staff',
  queue: '/queue',
  'walk-in': '/walk-in',
  inventory: '/inventory',
  activity: '/activity',
  notifications: '/notifications',
  'audit-logs': '/audit-logs',
  device: '/device',
  'device-intelligence': '/device-intelligence',
  simulator: '/simulator',
  integrity: '/integrity',
  strips: '/strips',
  passports: '/passports',
  tests: '/tests',
  history: '/history',
  trends: '/trends',
  reports: '/reports',
  research: '/research',
  'clinical-bridge': '/clinical-bridge',
  profile: '/profile',
  settings: '/settings',
  admin: '/admin',
};

const STAFF_ONLY_SECTIONS = new Set<NavSection>([
  'patients',
  'qr-scan',
  'staff',
  'queue',
  'walk-in',
  'inventory',
  'activity',
  'audit-logs',
]);

function parseRoutePath(pathname: string): {
  section: NavSection;
  unknownPath: string | null;
} {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname || '/';
  if (normalized === '' || normalized === '/') {
    return { section: 'home', unknownPath: null };
  }
  const matched = (Object.entries(SECTION_PATHS) as [NavSection, string][]).find(
    ([, path]) => path === normalized,
  );
  if (matched) {
    return { section: matched[0], unknownPath: null };
  }
  return { section: 'home', unknownPath: normalized };
}

function HemaNexusWorkspace() {
  const { isAuthenticated, loading, profile } = useAuth();
  const {
    testCatalog,
    workspaceMode,
    isTestAuthorizedForFacility,
    registerWalkInPatient,
  } = useHemaData();

  const [showIntro, setShowIntro] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(INTRO_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const [routeState, setRouteState] = useState<{
    section: NavSection;
    unknownPath: string | null;
  }>(() =>
    typeof window !== 'undefined'
      ? parseRoutePath(window.location.pathname)
      : { section: 'home', unknownPath: null },
  );

  const [workflowTarget, setWorkflowTarget] = useState<{
    test: TestTypeRecord;
    mode?: 'ble' | 'manual';
    patientRecordId?: number | null;
    sessionId?: number | null;
  } | null>(null);

  const [passportInspectCode, setPassportInspectCode] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const handlePopState = () => {
      setRouteState(parseRoutePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleNavigate = useCallback((section: NavSection) => {
    setRouteState({ section, unknownPath: null });
    const nextPath = SECTION_PATHS[section] || '/';
    if (
      typeof window !== 'undefined' &&
      window.location.pathname !== nextPath
    ) {
      window.history.pushState({ section }, '', nextPath);
    }
  }, []);

  const handleOpenPassport = useCallback(
    (passportCode: string) => {
      setPassportInspectCode(passportCode);
      handleNavigate('passports');
    },
    [handleNavigate],
  );

  const handleIntroComplete = useCallback(() => {
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // Ignore storage restriction
    }
    setShowIntro(false);
  }, []);

  const handleReplayIntro = useCallback(() => {
    setShowIntro(true);
  }, []);

  const handleStartTestBySlug = useCallback(
    (
      slug: string,
      mode?: 'ble' | 'manual',
      patientRecordId?: number | null,
      sessionId?: number | null,
    ) => {
      const found =
        testCatalog.find((t) => t.slug === slug) ||
        testCatalog.find((t) => isTestAuthorizedForFacility(t.slug));
      if (found) {
        setWorkflowTarget({ test: found, mode, patientRecordId, sessionId });
      } else {
        handleNavigate('tests');
      }
    },
    [testCatalog, isTestAuthorizedForFacility, handleNavigate],
  );

  const handleStartTestForPatientRecord = useCallback(
    (patient: PatientRecord) => {
      const firstAuthorized =
        testCatalog.find((t) => isTestAuthorizedForFacility(t.slug)) ||
        testCatalog[0];
      if (firstAuthorized) {
        setWorkflowTarget({
          test: firstAuthorized,
          patientRecordId: patient.id,
        });
      } else {
        handleNavigate('tests');
      }
    },
    [testCatalog, isTestAuthorizedForFacility, handleNavigate],
  );

  const handleQuickQueueCheckIn = useCallback(
    async (patient: PatientRecord) => {
      const firstAuthorized =
        testCatalog.find((t) => isTestAuthorizedForFacility(t.slug))?.slug ||
        'glucose';
      await registerWalkInPatient({
        patientRecordId: patient.id,
        selectedParameters: [firstAuthorized],
        testMode: 'manual',
        notes: 'Checked in from Patient QR scanner',
      });
      handleNavigate('queue');
    },
    [
      testCatalog,
      isTestAuthorizedForFacility,
      registerWalkInPatient,
      handleNavigate,
    ],
  );

  if (showIntro) {
    return <CinematicIntro onComplete={handleIntroComplete} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3F6FA] dark:bg-[#0B121B] text-slate-900 dark:text-slate-100 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Restoring Hema Nexus clinical session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthGate />;
  }

  const activeSection = routeState.section;
  const userIsStaff = isAnyStaffRole(profile?.role);
  const accessDenied =
    (STAFF_ONLY_SECTIONS.has(activeSection) && !userIsStaff) ||
    (activeSection === 'admin' && profile?.role !== 'admin') ||
    (activeSection === 'research' && !canAccessResearchAnalytics(profile?.role));

  return (
    <>
      <AppShell activeSection={activeSection} onNavigate={handleNavigate}>
        <Suspense
          fallback={
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Loading clinical module...
            </div>
          }
        >
          {routeState.unknownPath ? (
            <div className="rounded-xl bg-white dark:bg-[#111B27] border border-[#D5E0EC] dark:border-[#1E2E42] p-8 text-center max-w-lg mx-auto my-10 space-y-3">
              <div className="text-xs font-mono uppercase text-slate-500 dark:text-slate-400">
                404 · Route Not Found
              </div>
              <h1 className="font-display text-xl font-bold">
                Page Unavailable
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                The requested path{' '}
                <span className="font-mono">{routeState.unknownPath}</span> does
                not exist in the Hema Nexus workspace.
              </p>
              <button
                type="button"
                onClick={() => handleNavigate('home')}
                className="min-h-[42px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold"
              >
                Return to Dashboard
              </button>
            </div>
          ) : accessDenied ? (
            <div className="rounded-xl bg-white dark:bg-[#111B27] border border-[#D5E0EC] dark:border-[#1E2E42] p-8 text-center max-w-lg mx-auto my-10 space-y-3">
              <div className="text-xs font-mono uppercase text-rose-600 dark:text-rose-400">
                403 · Access Restricted
              </div>
              <h1 className="font-display text-xl font-bold">
                Unauthorized Workspace Route
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Your current account role does not have permission to view this clinical module.
              </p>
              <button
                type="button"
                onClick={() => handleNavigate('home')}
                className="min-h-[42px] px-4 py-2 rounded-lg hn-btn-primary text-xs font-semibold"
              >
                Return to My Dashboard
              </button>
            </div>
          ) : (
            <>
              {activeSection === 'home' &&
                (workspaceMode === 'hospital' ? (
                  <HospitalOverviewPage
                    onNavigate={handleNavigate}
                    onStartTest={handleStartTestBySlug}
                  />
                ) : workspaceMode === 'small_medical' ? (
                  <SmallMedicalDashboardPage
                    onNavigate={handleNavigate}
                    onStartTest={handleStartTestBySlug}
                    onStartTestForPatient={(slug, patId, sessId) =>
                      handleStartTestBySlug(slug, undefined, patId, sessId)
                    }
                  />
                ) : (
                  <PatientDashboardPage
                    onNavigate={handleNavigate}
                    onStartTest={handleStartTestBySlug}
                  />
                ))}
              {activeSection === 'patients' && (
                <HospitalPatientsPage
                  onNavigate={handleNavigate}
                  onStartTestForPatient={handleStartTestForPatientRecord}
                />
              )}
              {activeSection === 'qr-scan' && (
                <ScanPatientQrPage
                  onNavigate={handleNavigate}
                  onStartTestForPatient={handleStartTestForPatientRecord}
                  onCheckInWalkIn={(patient) => {
                    void handleQuickQueueCheckIn(patient);
                  }}
                />
              )}
              {activeSection === 'my-qr' && <PatientQrPage />}
              {activeSection === 'share-records' && (
                <PatientShareRecordsPage />
              )}
              {activeSection === 'staff' && <HospitalStaffPage />}
              {activeSection === 'queue' && (
                <SmallMedicalQueuePage
                  initialFocus="queue"
                  onNavigate={handleNavigate}
                  onStartTestForPatient={(slug, patId, sessId) =>
                    handleStartTestBySlug(slug, undefined, patId, sessId)
                  }
                />
              )}
              {activeSection === 'walk-in' && (
                <SmallMedicalQueuePage
                  initialFocus="walk-in"
                  onNavigate={handleNavigate}
                  onStartTestForPatient={(slug, patId, sessId) =>
                    handleStartTestBySlug(slug, undefined, patId, sessId)
                  }
                />
              )}
              {activeSection === 'inventory' && <FacilityInventoryPage />}
              {activeSection === 'activity' && <FacilityDailyActivityPage />}
              {activeSection === 'notifications' && (
                <FacilityGovernancePage mode="notifications" />
              )}
              {activeSection === 'audit-logs' && (
                <FacilityGovernancePage mode="audit-logs" />
              )}
              {activeSection === 'device' && (
                <DeviceManagementPage
                  onOpenSimulator={() => handleNavigate('simulator')}
                  onOpenIntelligence={() =>
                    handleNavigate('device-intelligence')
                  }
                />
              )}
              {activeSection === 'device-intelligence' && (
                <DeviceIntelligencePage onNavigate={handleNavigate} />
              )}
              {activeSection === 'simulator' && (
                <SimulatorTestingPage onNavigate={handleNavigate} />
              )}
              {activeSection === 'integrity' && (
                <DiagnosticIntegrityPage onNavigate={handleNavigate} />
              )}
              {activeSection === 'strips' && (
                <StripLibraryPage onNavigate={handleNavigate} />
              )}
              {activeSection === 'passports' && (
                <ResultPassportPage
                  initialPassportCode={passportInspectCode}
                  onNavigate={handleNavigate}
                />
              )}
              {activeSection === 'tests' && (
                <TestCenterPage
                  onSelectTest={(test, mode) =>
                    setWorkflowTarget({ test, mode })
                  }
                  onOpenSimulator={() => handleNavigate('simulator')}
                />
              )}
              {activeSection === 'history' && <HealthHistoryPage />}
              {activeSection === 'trends' && <HealthTrendsPage />}
              {activeSection === 'reports' && (
                <ReportsPage onOpenPassport={handleOpenPassport} />
              )}
              {activeSection === 'research' && (
                <ResearchModePage onNavigate={handleNavigate} />
              )}
              {activeSection === 'clinical-bridge' && (
                <ClinicalBridgePage
                  onNavigate={handleNavigate}
                  onOpenPassport={handleOpenPassport}
                />
              )}
              {activeSection === 'profile' && (
                <ProfilePage onNavigate={handleNavigate} />
              )}
              {activeSection === 'settings' && (
                <SettingsPage
                  onReplayIntro={handleReplayIntro}
                  onNavigate={handleNavigate}
                />
              )}
              {activeSection === 'admin' && <AdminDashboardPage />}
            </>
          )}
        </Suspense>
      </AppShell>

      {workflowTarget && (
        <MeasurementWorkflowModal
          test={workflowTarget.test}
          initialMode={workflowTarget.mode}
          initialPatientRecordId={workflowTarget.patientRecordId}
          initialSessionId={workflowTarget.sessionId}
          onClose={() => setWorkflowTarget(null)}
          onSelectTest={(nextTest) =>
            setWorkflowTarget((prev) =>
              prev ? { ...prev, test: nextTest } : { test: nextTest },
            )
          }
          onGoToDevice={() => handleNavigate('device')}
          onOpenSimulator={() => handleNavigate('simulator')}
          onGoToReports={() => handleNavigate('reports')}
          onGoToPassport={handleOpenPassport}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BleProvider>
        <SimulatedDeviceProvider>
          <HemaDataProvider>
            <HemaNexusWorkspace />
          </HemaDataProvider>
        </SimulatedDeviceProvider>
      </BleProvider>
    </AuthProvider>
  );
}
