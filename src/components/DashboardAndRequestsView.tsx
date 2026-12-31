import React, { useMemo, useState } from 'react';
import {
  Download,
  FileText,
  FlaskConical,
  Plus,
  Printer,
  Search,
  XCircle,
} from 'lucide-react';
import { RequestStatus, TestRequest, UserProfile } from '../types/lab';
import {
  exportRowsToSafeCsv,
  formatDisplayDate,
  isDateOverdue,
} from '../lib/evaluationEngine';
import { LAB_REFERENCE_OPTIONS } from '../data/seedCatalog';
import { cancelTestRequest } from '../lib/firestoreService';
import { EvaluationBadge, WorkflowStatusText } from './StatusIndicator';

interface DashboardAndRequestsViewProps {
  requests: TestRequest[];
  loading: boolean;
  user: UserProfile;
  canCancel: boolean;
  onNewRequest: () => void;
  onEditDraft: (req: TestRequest) => void;
  onOpenWorkbench: (req: TestRequest) => void;
  onOpenReport: (req: TestRequest, mode: 'test_report' | 'trf') => void;
  onRefresh: () => Promise<void>;
}

type KpiBucket =
  | 'all'
  | 'submitted'
  | 'awaiting_ack'
  | 'in_progress'
  | 'awaiting_review'
  | 'approved'
  | 'overdue';

export const DashboardAndRequestsView: React.FC<DashboardAndRequestsViewProps> = ({
  requests,
  loading,
  user,
  canCancel,
  onNewRequest,
  onEditDraft,
  onOpenWorkbench,
  onOpenReport,
  onRefresh,
}) => {
  const [kpiFilter, setKpiFilter] = useState<KpiBucket>('all');
  const [search, setSearch] = useState('');
  const [buyerFilter, setBuyerFilter] = useState('All');
  const [deptFilter, setDeptFilter] = useState('All');
  const [pkgFilter, setPkgFilter] = useState('All');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const active = requests.filter((r) => r.status !== 'Cancelled');
    return {
      total: active.length,
      submitted: active.filter((r) => r.status !== 'Draft').length,
      awaitingAck: active.filter((r) => r.status === 'Submitted').length,
      inProgress: active.filter((r) =>
        ['Acknowledged', 'In Progress', 'Returned for Correction'].includes(r.status)
      ).length,
      awaitingReview: active.filter((r) =>
        ['Results Entered', 'Under Review'].includes(r.status)
      ).length,
      approved: active.filter((r) =>
        ['Approved', 'Report Issued', 'Closed'].includes(r.status)
      ).length,
      overdue: active.filter((r) => isDateOverdue(r.expectedDate, r.status)).length,
    };
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (buyerFilter !== 'All' && r.buyer !== buyerFilter) return false;
      if (deptFilter !== 'All' && r.department !== deptFilter) return false;
      if (pkgFilter !== 'All' && (r.packageCode || '') !== pkgFilter) return false;

      if (kpiFilter === 'submitted' && r.status === 'Draft') return false;
      if (kpiFilter === 'awaiting_ack' && r.status !== 'Submitted') return false;
      if (
        kpiFilter === 'in_progress' &&
        !['Acknowledged', 'In Progress', 'Returned for Correction'].includes(r.status)
      )
        return false;
      if (
        kpiFilter === 'awaiting_review' &&
        !['Results Entered', 'Under Review'].includes(r.status)
      )
        return false;
      if (
        kpiFilter === 'approved' &&
        !['Approved', 'Report Issued', 'Closed'].includes(r.status)
      )
        return false;
      if (kpiFilter === 'overdue' && !isDateOverdue(r.expectedDate, r.status)) return false;

      if (!q) return true;
      return (
        r.requestNo.toLowerCase().includes(q) ||
        r.styleNo.toLowerCase().includes(q) ||
        r.buyer.toLowerCase().includes(q) ||
        r.colorCode.toLowerCase().includes(q) ||
        (r.reportNo || '').toLowerCase().includes(q) ||
        (r.receipt?.sampleId || '').toLowerCase().includes(q)
      );
    });
  }, [requests, kpiFilter, search, buyerFilter, deptFilter, pkgFilter]);

  const handleExport = () => {
    exportRowsToSafeCsv(
      `HBD_Lab_Requests_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Request No.',
        'Report No.',
        'Buyer',
        'Style No.',
        'Color',
        'Department',
        'Package',
        'Tests',
        'Cost ($)',
        'Expected Date',
        'Status',
        'Outcome',
      ],
      filtered.map((r) => [
        r.requestNo,
        r.reportNo || '',
        r.buyer,
        r.styleNo,
        r.colorCode,
        r.department,
        r.packageCode || 'Custom',
        r.testCount,
        r.totalCost.toFixed(2),
        r.expectedDate,
        r.status,
        r.overallOutcome || '',
      ])
    );
  };

  const handleCancel = async (req: TestRequest) => {
    setCancellingId(req.id);
    try {
      await cancelTestRequest(req, 'Cancelled from Request List', user);
      await onRefresh();
    } finally {
      setCancellingId(null);
    }
  };

  const kpiCards: {
    id: KpiBucket;
    label: string;
    value: number;
    tone: string;
  }[] = [
    { id: 'submitted', label: 'Submitted Active', value: metrics.submitted, tone: 'text-slate-900' },
    { id: 'awaiting_ack', label: 'Awaiting Receipt', value: metrics.awaitingAck, tone: 'text-amber-700' },
    { id: 'in_progress', label: 'In Testing', value: metrics.inProgress, tone: 'text-sky-800' },
    { id: 'awaiting_review', label: 'Awaiting Review', value: metrics.awaitingReview, tone: 'text-[#0F3557]' },
    { id: 'approved', label: 'Approved / Issued', value: metrics.approved, tone: 'text-emerald-700' },
    { id: 'overdue', label: 'Overdue SLA', value: metrics.overdue, tone: 'text-red-700' },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Strip (Section 6.1 — Clicking any tile prefilters the request grid) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map((k) => {
          const active = kpiFilter === k.id;
          return (
            <button
              key={k.id}
              type="button"
              onClick={() => setKpiFilter(active ? 'all' : k.id)}
              className={`text-left bg-white border rounded-md p-4 transition-colors ${
                active
                  ? 'border-[#0F3557] ring-1 ring-[#0F3557]'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-medium text-slate-500 truncate">{k.label}</div>
              <div className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${k.tone}`}>
                {k.value}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {active ? 'Filter active · click to clear' : 'Click to filter list'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[230px] flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Request No., Style, Buyer, Sample ID, Report No..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0F3557]"
            />
          </div>

          <select
            value={buyerFilter}
            onChange={(e) => setBuyerFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="All">All Buyers</option>
            {LAB_REFERENCE_OPTIONS.buyers.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="All">All Departments</option>
            {LAB_REFERENCE_OPTIONS.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={pkgFilter}
            onChange={(e) => setPkgFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="All">All Packages</option>
            <option value="G1">G1</option>
            <option value="G2">G2</option>
            <option value="G3">G3</option>
          </select>

          {kpiFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setKpiFilter('all')}
              className="text-xs font-medium text-[#0F3557] hover:underline whitespace-nowrap"
            >
              Reset KPI filter
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {/* Test Request Grid (Section 6.2) */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Test Requisitions ({filtered.length})
          </h2>
          <span className="text-xs text-slate-500">
            Kenpark Internal Lab K-1 · Hirdaramani Bangladesh
          </span>
        </div>

        {loading ? (
          <div className="p-8 space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm text-slate-500">
              No lab test requests match the current filter criteria.
            </p>
            <button
              type="button"
              onClick={onNewRequest}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772]"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Test Requisition
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/50 font-semibold">
                  <th className="py-2.5 px-4">Request / Report No.</th>
                  <th className="py-2.5 px-4">Buyer &amp; Style</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Package</th>
                  <th className="py-2.5 px-4 text-right">Tests</th>
                  <th className="py-2.5 px-4 text-right">Cost ($)</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-4">Workflow Status</th>
                  <th className="py-2.5 px-4">Outcome</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((req) => {
                  const overdue = isDateOverdue(req.expectedDate, req.status);
                  const canEnter = [
                    'Acknowledged',
                    'In Progress',
                    'Results Entered',
                    'Returned for Correction',
                  ].includes(req.status);
                  const canCancelRow =
                    canCancel &&
                    !(['Closed', 'Cancelled', 'Report Issued'] as RequestStatus[]).includes(
                      req.status
                    );

                  return (
                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-[#0F3557]">
                          {req.requestNo}
                        </div>
                        {req.reportNo && (
                          <div className="text-[11px] font-mono text-emerald-700 mt-0.5">
                            {req.reportNo}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {req.buyer} · {req.styleNo}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {req.colorCode} · {req.productionStage} · {req.season}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <div>{req.department}</div>
                        <div className="text-[11px] text-slate-400">{req.requesterName}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        {req.packageCode || 'Custom'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                        {req.completedTestCount ?? 0}/{req.testCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        ${req.totalCost.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className={overdue ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                          {formatDisplayDate(req.expectedDate)}
                        </div>
                        {overdue && (
                          <div className="text-[10px] text-red-600 font-sans font-semibold">
                            Overdue
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <WorkflowStatusText status={req.status} />
                      </td>
                      <td className="py-3 px-4">
                        {req.overallOutcome ? (
                          <EvaluationBadge status={req.overallOutcome} />
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {req.status === 'Draft' && (
                            <button
                              type="button"
                              onClick={() => onEditDraft(req)}
                              className="text-xs font-semibold text-[#0F3557] hover:underline"
                            >
                              Edit Draft
                            </button>
                          )}
                          {canEnter && (
                            <button
                              type="button"
                              onClick={() => onOpenWorkbench(req)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F3557] hover:underline"
                            >
                              <FlaskConical className="w-3.5 h-3.5" />
                              Workbench
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenReport(req, 'trf')}
                            title="View Test Request Form (TRF)"
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            TRF
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenReport(req, 'test_report')}
                            title="View Printable PDF Test Report"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Report
                          </button>
                          {canCancelRow && (
                            <button
                              type="button"
                              disabled={cancellingId === req.id}
                              onClick={() => handleCancel(req)}
                              title="Cancel Request"
                              className="text-slate-400 hover:text-red-600"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
