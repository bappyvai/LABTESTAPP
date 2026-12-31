import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  BarChart3,
  CheckSquare,
  ClipboardCheck,
  Database,
  FilePlus2,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Sliders,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  googleProvider,
} from './lib/firebase';
import {
  checkSeedStatus,
  ensureUserProfile,
  listRequestTests,
  listTestDefinitions,
  listTestPackages,
  listTestRequests,
  seedInitialLabData,
} from './lib/firestoreService';
import {
  RequestTest,
  TestDefinition,
  TestPackage,
  TestRequest,
  UserProfile,
  UserRole,
} from './types/lab';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardAndRequestsView } from './components/DashboardAndRequestsView';
import { TestRequisitionForm } from './components/TestRequisitionForm';
import { SampleAcknowledgementView } from './components/SampleAcknowledgementView';
import { ResultWorkbenchView } from './components/ResultWorkbenchView';
import { ReviewApprovalView } from './components/ReviewApprovalView';
import { ReportViewerModal } from './components/ReportViewerModal';
import { DailyReportsView } from './components/DailyReportsView';
import { AdminAuditView } from './components/AdminAuditView';
import { MasterStudioView } from './components/MasterStudioView';

type NavSection =
  | 'dashboard'
  | 'new_request'
  | 'acknowledgement'
  | 'workbench'
  | 'review'
  | 'reports'
  | 'masters'
  | 'admin'
  | 'report_viewer';

const ROLES: UserRole[] = [
  'Lab Admin',
  'Requester',
  'Lab Receiver',
  'Lab Technician',
  'Lab Reviewer',
];

function LabAppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Admin role preview switcher (allows Lab Admin to verify Segregation of Duties & RBAC screens)
  const [activeRoleView, setActiveRoleView] = useState<UserRole>('Lab Admin');

  // Navigation & active selections
  const [nav, setNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<TestRequest | null>(null);
  const [editingRequestTests, setEditingRequestTests] = useState<RequestTest[]>([]);
  const [workbenchReqId, setWorkbenchReqId] = useState<string | null>(null);
  const [reportViewerReq, setReportViewerReq] = useState<TestRequest | null>(null);
  const [reportViewerMode, setReportViewerMode] = useState<'test_report' | 'trf'>('test_report');
  const [dailyReportTab, setDailyReportTab] = useState<'department' | 'acknowledgement' | 'pending'>('department');

  // Domain State
  const [definitions, setDefinitions] = useState<TestDefinition[]>([]);
  const [packages, setPackages] = useState<TestPackage[]>([]);
  const [requests, setRequests] = useState<TestRequest[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [needsSeed, setNeedsSeed] = useState(false);
  const [seedingNow, setSeedingNow] = useState(false);

  const isTrueAdmin =
    profile?.role === 'Lab Admin' ||
    firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const effectiveRole: UserRole = isTrueAdmin ? activeRoleView : profile?.role || 'Requester';
  const isStaff = effectiveRole !== 'Requester';

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      if (u && u.email) {
        try {
          const p = await ensureUserProfile(u.uid, u.email, u.displayName || u.email.split('@')[0]);
          setProfile(p);
          setActiveRoleView(p.role);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to initialize user profile.');
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!profile) return;
    setLoadingData(true);
    try {
      const staffScope =
        profile.role !== 'Requester' ||
        profile.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      const [defs, pkgs, reqs, seeded] = await Promise.all([
        listTestDefinitions(staffScope),
        listTestPackages(staffScope),
        listTestRequests(profile, staffScope),
        checkSeedStatus(),
      ]);
      setDefinitions(defs);
      setPackages(pkgs);
      setRequests(reqs);
      setNeedsSeed(!seeded && defs.length === 0);
    } finally {
      setLoadingData(false);
    }
  }, [profile]);

  useEffect(() => {
    if (authReady && profile) {
      refreshWorkspace();
    }
  }, [authReady, profile, refreshWorkspace]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or blocked.');
    }
  };

  const handleOneClickSeed = async () => {
    if (!profile) return;
    setSeedingNow(true);
    try {
      await seedInitialLabData(profile);
      await refreshWorkspace();
    } finally {
      setSeedingNow(false);
    }
  };

  const openEditDraft = async (req: TestRequest) => {
    const rts = await listRequestTests(req.id);
    setEditingRequest(req);
    setEditingRequestTests(rts);
    setNav('new_request');
  };

  const openReport = (req: TestRequest, mode: 'test_report' | 'trf' = 'test_report') => {
    setReportViewerReq(req);
    setReportViewerMode(mode);
    setNav('report_viewer');
  };

  // Auth Loading Gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-500">
          Initializing HBD Unified Lab Suite...
        </div>
      </div>
    );
  }

  // Sign-In Screen (Clean Industrial Gate)
  if (!firebaseUser || !profile) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-[#0F3557] px-6 py-6 text-white">
            <div className="text-xs font-mono tracking-wider text-sky-200">
              HIRDARAMANI BANGLADESH · KENPARK LAB K-1
            </div>
            <h1 className="text-xl font-bold font-display mt-1.5">
              Unified Garment Lab Test Suite
            </h1>
            <p className="text-xs text-sky-100/90 mt-1.5 leading-relaxed">
              Metadata-driven laboratory management for G1/G2/G3 test packages, multi-measurement result capture, review approvals, and ISO/ASTM/AATCC test reports.
            </p>
          </div>

          <div className="p-6 space-y-5">
            {authError && (
              <div className="bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 rounded-md text-xs">
                {authError}
              </div>
            )}

            <div className="space-y-2 text-xs text-slate-600">
              <div className="font-semibold text-slate-800">Included Lab Capabilities</div>
              <ul className="space-y-1.5 list-disc pl-4">
                <li>Unified Test Master supporting Grades, Strength/Failure Modes, Dimensional Shrinkage %, Dual-Unit GSM/oz, and Observation Checklists</li>
                <li>Package-wise test loading (G1/G2/G3) with buyer-specific criteria precedence</li>
                <li>Sample acknowledgement, technician workbench, segregated reviewer approval &amp; immutable PDF Test Reports</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 bg-[#0F3557] text-white text-sm font-semibold rounded-md hover:bg-[#164772] transition-colors flex items-center justify-center gap-2.5"
            >
              Sign in with Google Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const submittedCount = requests.filter((r) => r.status === 'Submitted').length;
  const reviewCount = requests.filter((r) =>
    ['Results Entered', 'Under Review'].includes(r.status)
  ).length;

  const navItems: {
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    { id: 'dashboard', label: 'Dashboard & Requests', icon: LayoutDashboard },
    { id: 'new_request', label: 'New Test Requisition', icon: FilePlus2 },
    { id: 'acknowledgement', label: 'Sample Acknowledgement', icon: ClipboardCheck, count: submittedCount },
    { id: 'workbench', label: 'Test Result Workbench', icon: FlaskConical },
    { id: 'review', label: 'Review & Approval', icon: CheckSquare, count: reviewCount },
    { id: 'reports', label: 'Daily Operational Reports', icon: BarChart3 },
    { id: 'masters', label: 'Test & Package Master', icon: Sliders },
    { id: 'admin', label: 'Admin & Audit Trail', icon: Shield },
  ];

  const breadcrumbLabel: Record<NavSection, string> = {
    dashboard: 'Dashboard & Requests',
    new_request: editingRequest ? `Edit Draft ${editingRequest.requestNo}` : 'New Test Requisition',
    acknowledgement: 'Sample Acknowledgement',
    workbench: 'Test Result Workbench',
    review: 'Result Review & Approval',
    reports: 'Daily Operational Reports',
    masters: 'Test & Package Master Studio',
    admin: 'Administration & Audit Trail',
    report_viewer: reportViewerReq
      ? `${reportViewerMode === 'trf' ? 'TRF' : 'Test Report'} · ${reportViewerReq.requestNo}`
      : 'Document Viewer',
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar Navigation (Hidden when printing PDF) */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-30 w-[252px] bg-[#0B253E] text-slate-200 flex flex-col justify-between transition-transform lg:translate-x-0 lg:static ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Brand Block */}
          <div className="h-14 px-5 flex items-center justify-between border-b border-white/10">
            <button
              type="button"
              onClick={() => setNav('dashboard')}
              className="text-left whitespace-nowrap shrink-0"
            >
              <span className="font-display font-bold text-base tracking-tight text-white">
                HBD Lab Suite
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-slate-300 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 py-3 border-b border-white/10 text-[11px] text-sky-200/80">
            Kenpark Bangladesh (Pvt.) Ltd. · Lab K-1
          </div>

          {/* Nav Links */}
          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'new_request') {
                      setEditingRequest(null);
                      setEditingRequestTests([]);
                    }
                    setNav(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white/15 text-white font-semibold'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && item.count > 0 && (
                    <span className="font-mono text-[11px] text-amber-300 font-semibold">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom User Profile & Sign Out */}
        <div className="p-4 border-t border-white/10 space-y-3 text-xs">
          <div className="min-w-0">
            <div className="font-semibold text-white truncate">{profile.displayName}</div>
            <div className="text-[11px] text-slate-400 truncate">{profile.email}</div>
            <div className="text-[11px] font-mono text-sky-300 mt-0.5">
              Role: {effectiveRole}
            </div>
          </div>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-white/10 hover:bg-white/15 rounded-md transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Hidden during print) */}
        <header className="no-print h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-slate-500 flex items-center gap-2 truncate">
              <span className="hidden sm:inline">Internal Lab K-1</span>
              <span className="hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {breadcrumbLabel[nav]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isTrueAdmin && (
              <div className="hidden md:flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 whitespace-nowrap">Role View:</span>
                <select
                  value={activeRoleView}
                  onChange={(e) => setActiveRoleView(e.target.value as UserRole)}
                  className="px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-300 rounded-md"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingRequest(null);
                setEditingRequestTests([]);
                setNav('new_request');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New Request
            </button>
          </div>
        </header>

        {/* First-Time Empty Database Setup Prompt */}
        {needsSeed && isTrueAdmin && (
          <div className="no-print mx-4 lg:mx-6 mt-5 bg-white border border-sky-300 rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-slate-900">
                Initialize Garment Lab Test Master &amp; Sample Requisitions
              </div>
              <p className="text-xs text-slate-600">
                Load the 18 garment test templates (ISO/ASTM/AATCC/LS&amp;CO), G1/G2/G3 packages, and the complete Levi&apos;s KPLAB1-2611451892 + American Eagle G2 demo dataset into Firestore.
              </p>
            </div>
            <button
              type="button"
              disabled={seedingNow}
              onClick={handleOneClickSeed}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              {seedingNow ? 'Seeding Database...' : 'Load Lab Catalog & Sample Data'}
            </button>
          </div>
        )}

        {/* Active Screen Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {nav === 'dashboard' && (
            <DashboardAndRequestsView
              requests={requests}
              loading={loadingData}
              user={profile}
              canCancel={isStaff || effectiveRole === 'Requester'}
              onNewRequest={() => {
                setEditingRequest(null);
                setEditingRequestTests([]);
                setNav('new_request');
              }}
              onEditDraft={openEditDraft}
              onOpenWorkbench={(req) => {
                setWorkbenchReqId(req.id);
                setNav('workbench');
              }}
              onOpenReport={(req, mode) => openReport(req, mode)}
              onRefresh={refreshWorkspace}
            />
          )}

          {nav === 'new_request' && (
            <TestRequisitionForm
              definitions={definitions}
              packages={packages}
              user={profile}
              existingRequest={editingRequest}
              existingTests={editingRequestTests}
              onSaved={async () => {
                setEditingRequest(null);
                setEditingRequestTests([]);
                await refreshWorkspace();
                setNav('dashboard');
              }}
              onCancel={() => {
                setEditingRequest(null);
                setEditingRequestTests([]);
                setNav('dashboard');
              }}
            />
          )}

          {nav === 'acknowledgement' && (
            <SampleAcknowledgementView
              requests={requests}
              user={profile}
              canAcknowledge={
                effectiveRole === 'Lab Receiver' || effectiveRole === 'Lab Admin'
              }
              onRefresh={refreshWorkspace}
              onOpenAckSheet={() => {
                setDailyReportTab('acknowledgement');
                setNav('reports');
              }}
            />
          )}

          {nav === 'workbench' && (
            <ResultWorkbenchView
              requests={requests}
              initialRequestId={workbenchReqId}
              user={profile}
              canEnterResults={
                effectiveRole === 'Lab Technician' || effectiveRole === 'Lab Admin'
              }
              onRefreshRequests={refreshWorkspace}
              onOpenReport={(req) => openReport(req, 'test_report')}
            />
          )}

          {nav === 'review' && (
            <ReviewApprovalView
              requests={requests}
              user={profile}
              effectiveRole={effectiveRole}
              onRefreshRequests={refreshWorkspace}
              onOpenReport={(req) => openReport(req, 'test_report')}
            />
          )}

          {nav === 'reports' && (
            <DailyReportsView
              requests={requests}
              initialTab={dailyReportTab}
            />
          )}

          {nav === 'masters' && (
            <MasterStudioView
              definitions={definitions}
              packages={packages}
              user={profile}
              canEdit={effectiveRole === 'Lab Admin'}
              onRefresh={refreshWorkspace}
            />
          )}

          {nav === 'admin' && (
            <AdminAuditView
              user={profile}
              isAdmin={effectiveRole === 'Lab Admin'}
              canViewAudit={
                effectiveRole === 'Lab Admin' || effectiveRole === 'Lab Reviewer'
              }
              onCatalogSeeded={refreshWorkspace}
            />
          )}

          {nav === 'report_viewer' && reportViewerReq && (
            <ReportViewerModal
              request={reportViewerReq}
              initialMode={reportViewerMode}
              onBack={() => setNav('dashboard')}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LabAppShell />
    </ErrorBoundary>
  );
}
