import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { RequestTest, TestRequest } from '../types/lab';
import { listRequestTests } from '../lib/firestoreService';
import {
  calculateAgeDays,
  exportRowsToSafeCsv,
  formatDisplayDate,
  isDateOverdue,
} from '../lib/evaluationEngine';
import { LAB_REFERENCE_OPTIONS } from '../data/seedCatalog';
import { WorkflowStatusText } from './StatusIndicator';

interface DailyReportsViewProps {
  requests: TestRequest[];
  initialTab?: 'department' | 'acknowledgement' | 'pending';
}

export const DailyReportsView: React.FC<DailyReportsViewProps> = ({
  requests,
  initialTab = 'department',
}) => {
  const [tab, setTab] = useState<'department' | 'acknowledgement' | 'pending'>(initialTab);
  const [deptFilter, setDeptFilter] = useState('All');
  const [buyerFilter, setBuyerFilter] = useState('All');
  const [agePolicy, setAgePolicy] = useState<'business' | 'calendar'>('business');
  const [allTestsByReq, setAllTestsByReq] = useState<Record<string, RequestTest[]>>({});
  const [loadingTests, setLoadingTests] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Fetch tests for pending & reconciliation metrics
  useEffect(() => {
    let active = true;
    async function load() {
      setLoadingTests(true);
      try {
        const entries = await Promise.all(
          requests.slice(0, 40).map(async (r) => {
            const t = await listRequestTests(r.id);
            return [r.id, t] as const;
          })
        );
        if (!active) return;
        const map: Record<string, RequestTest[]> = {};
        entries.forEach(([id, list]) => {
          map[id] = list;
        });
        setAllTestsByReq(map);
      } finally {
        if (active) setLoadingTests(false);
      }
    }
    if (requests.length > 0) load();
    return () => {
      active = false;
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (deptFilter !== 'All' && r.department !== deptFilter) return false;
      if (buyerFilter !== 'All' && r.buyer !== buyerFilter) return false;
      return true;
    });
  }, [requests, deptFilter, buyerFilter]);

  // 1. Department-wise Lab Testing Summary (UAT-11 & UAT-14: counts unique Requests vs Request-Tests separately; excludes Cancelled from completed)
  const departmentRows = useMemo(() => {
    const groups = new Map<
      string,
      {
        department: string;
        requestCount: number;
        testCount: number;
        acknowledged: number;
        completedTests: number;
        approvedTests: number;
        pendingTests: number;
        rejected: number;
        cancelled: number;
      }
    >();

    for (const req of filteredRequests) {
      const key = req.department || 'Unassigned';
      if (!groups.has(key)) {
        groups.set(key, {
          department: key,
          requestCount: 0,
          testCount: 0,
          acknowledged: 0,
          completedTests: 0,
          approvedTests: 0,
          pendingTests: 0,
          rejected: 0,
          cancelled: 0,
        });
      }
      const g = groups.get(key)!;
      const reqTests = allTestsByReq[req.id] || [];

      if (req.status === 'Cancelled') {
        g.cancelled += 1;
        continue; // UAT-14: Cancelled not silently included in completed/active counts
      }
      g.requestCount += 1;
      if (req.receipt && req.receipt.decision === 'Accepted') g.acknowledged += 1;
      if (req.status === 'Rejected') g.rejected += 1;

      const activeTests = reqTests.filter((t) => t.status !== 'Cancelled');
      const count = activeTests.length > 0 ? activeTests.length : req.testCount;
      g.testCount += count;

      if (activeTests.length > 0) {
        g.completedTests += activeTests.filter((t) =>
          ['Results Entered', 'Approved'].includes(t.status)
        ).length;
        g.approvedTests += activeTests.filter((t) => t.status === 'Approved').length;
        g.pendingTests += activeTests.filter((t) =>
          ['Pending', 'In Progress', 'Returned for Correction'].includes(t.status)
        ).length;
      } else {
        g.completedTests += req.completedTestCount || 0;
        g.approvedTests += req.approvedTestCount || 0;
        g.pendingTests += Math.max(0, count - (req.completedTestCount || 0));
      }
    }

    return Array.from(groups.values()).sort((a, b) => a.department.localeCompare(b.department));
  }, [filteredRequests, allTestsByReq]);

  // 2. Laboratory Acknowledgement Sheet rows
  const ackRows = useMemo(
    () =>
      filteredRequests
        .filter((r) => Boolean(r.receipt))
        .sort((a, b) =>
          (b.receipt?.receivedAt || '').localeCompare(a.receipt?.receivedAt || '')
        ),
    [filteredRequests]
  );

  // 3. Pending Test Report rows (UAT-12: configurable Business vs Calendar Days + Overdue Flag)
  const pendingRows = useMemo(() => {
    const out: {
      requestNo: string;
      department: string;
      buyer: string;
      sampleInfo: string;
      testName: string;
      methodRef: string;
      assignedTech: string;
      receivedDate: string;
      dueDate: string;
      status: RequestTest['status'];
      ageDays: number;
      overdue: boolean;
    }[] = [];

    for (const req of filteredRequests) {
      if (['Cancelled', 'Rejected', 'Closed', 'Report Issued'].includes(req.status)) continue;
      const rts = allTestsByReq[req.id] || [];
      for (const rt of rts) {
        if (['Approved', 'Cancelled'].includes(rt.status)) continue;
        const baseDate = req.receipt?.receivedAt || req.expectedDate;
        out.push({
          requestNo: req.requestNo,
          department: req.department,
          buyer: req.buyer,
          sampleInfo: `${req.styleNo} (${req.colorCode})`,
          testName: rt.testName,
          methodRef: rt.methodRef,
          assignedTech: rt.assignedToName || rt.performedByName || 'Unassigned',
          receivedDate: req.receipt?.receivedAt || '',
          dueDate: req.expectedDate,
          status: rt.status,
          ageDays: req.receipt?.receivedAt ? calculateAgeDays(baseDate, agePolicy) : 0,
          overdue: isDateOverdue(req.expectedDate, rt.status),
        });
      }
    }
    return out.sort((a, b) => (b.overdue ? 1 : 0) - (a.overdue ? 1 : 0) || b.ageDays - a.ageDays);
  }, [filteredRequests, allTestsByReq, agePolicy]);

  const handleExportCsv = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (tab === 'department') {
      exportRowsToSafeCsv(
        `Department_Lab_Testing_${dateStamp}.csv`,
        [
          'Department',
          'Unique Requests',
          'Total Tests',
          'Acknowledged Requests',
          'Completed Tests',
          'Approved Tests',
          'Pending Tests',
          'Rejected Requests',
          'Cancelled (Excluded)',
        ],
        departmentRows.map((d) => [
          d.department,
          d.requestCount,
          d.testCount,
          d.acknowledged,
          d.completedTests,
          d.approvedTests,
          d.pendingTests,
          d.rejected,
          d.cancelled,
        ])
      );
    } else if (tab === 'acknowledgement') {
      exportRowsToSafeCsv(
        `Lab_Acknowledgement_Sheet_${dateStamp}.csv`,
        [
          'Receipt Date/Time',
          'Request No.',
          'Department',
          'Sample ID',
          'Buyer / Style',
          'Received Qty',
          'Condition',
          'Receiver',
          'Discrepancies',
          'Status',
        ],
        ackRows.map((r) => [
          r.receipt?.receivedAt || '',
          r.requestNo,
          r.department,
          r.receipt?.sampleId || '',
          `${r.buyer} / ${r.styleNo}`,
          `${r.receipt?.receivedQty ?? 0} ${r.receipt?.receivedUnit || ''}`,
          r.receipt?.condition || '',
          r.receipt?.receiverName || '',
          r.receipt?.discrepancyRemarks || r.receipt?.decisionReason || 'None',
          r.receipt?.decision || '',
        ])
      );
    } else {
      exportRowsToSafeCsv(
        `Pending_Test_Report_${dateStamp}.csv`,
        [
          'Request No.',
          'Department',
          'Buyer',
          'Sample',
          'Test Name',
          'Method',
          'Assigned Technician',
          'Received Date',
          'Due Date',
          'Current Status',
          `Age (${agePolicy === 'business' ? 'Business Days' : 'Calendar Days'})`,
          'Overdue',
        ],
        pendingRows.map((p) => [
          p.requestNo,
          p.department,
          p.buyer,
          p.sampleInfo,
          p.testName,
          p.methodRef,
          p.assignedTech,
          p.receivedDate ? formatDisplayDate(p.receivedDate) : 'Not Received',
          formatDisplayDate(p.dueDate),
          p.status,
          p.ageDays,
          p.overdue ? 'OVERDUE' : 'On Track',
        ])
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold font-display text-slate-900">
            Daily Operational Reports Center
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Asia/Dhaka business-day cutoff · Separate request vs. test-item reconciliation · Formula-injection-safe Excel/CSV export.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Report Selector & Filters */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('department')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'department' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            1. Department-wise Lab Testing
          </button>
          <button
            type="button"
            onClick={() => setTab('acknowledgement')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'acknowledgement' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            2. Laboratory Acknowledgement Sheet
          </button>
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'pending' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            3. Pending Test Report ({pendingRows.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
          >
            <option value="All">All Departments</option>
            {LAB_REFERENCE_OPTIONS.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={buyerFilter}
            onChange={(e) => setBuyerFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
          >
            <option value="All">All Buyers</option>
            {LAB_REFERENCE_OPTIONS.buyers.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          {tab === 'pending' && (
            <select
              value={agePolicy}
              onChange={(e) => setAgePolicy(e.target.value as 'business' | 'calendar')}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
            >
              <option value="business">Age: Business Days (BD Sun–Thu)</option>
              <option value="calendar">Age: Calendar Days</option>
            </select>
          )}
        </div>
      </div>

      {/* Printable Report Surface */}
      <div className="print-sheet bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div>
            <h2 className="text-base font-bold font-display text-slate-900">
              {tab === 'department'
                ? 'Department-wise Lab Testing Report'
                : tab === 'acknowledgement'
                ? 'Laboratory Acknowledgement Sheet'
                : 'Pending Test Report'}
            </h2>
            <div className="text-xs text-slate-500 mt-0.5">
              Hirdaramani Bangladesh · Kenpark Internal Lab K-1 · Generated{' '}
              {formatDisplayDate(new Date().toISOString())} (Asia/Dhaka)
            </div>
          </div>
          {loadingTests && (
            <span className="text-xs font-mono text-slate-400">Reconciling test runs...</span>
          )}
        </div>

        {/* REPORT 1: DEPARTMENT-WISE */}
        {tab === 'department' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4 text-right">Requests (Unique)</th>
                  <th className="py-2.5 px-4 text-right">Total Tests</th>
                  <th className="py-2.5 px-4 text-right">Acknowledged (Req)</th>
                  <th className="py-2.5 px-4 text-right">Completed (Tests)</th>
                  <th className="py-2.5 px-4 text-right">Approved (Tests)</th>
                  <th className="py-2.5 px-4 text-right">Pending (Tests)</th>
                  <th className="py-2.5 px-4 text-right">Rejected (Req)</th>
                  <th className="py-2.5 px-4 text-right">Cancelled (Excluded)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {departmentRows.map((d) => (
                  <tr key={d.department} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">{d.department}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{d.requestCount}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      {d.testCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{d.acknowledged}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-800">
                      {d.completedTests}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                      {d.approvedTests}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                      {d.pendingTests}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                      {d.rejected}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400">
                      {d.cancelled}
                    </td>
                  </tr>
                ))}
                {departmentRows.length > 0 && (
                  <tr className="bg-slate-50 font-bold text-slate-900">
                    <td className="py-3 px-4">Reconciled Total</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {departmentRows.reduce((s, r) => s + r.requestCount, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {departmentRows.reduce((s, r) => s + r.testCount, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {departmentRows.reduce((s, r) => s + r.acknowledged, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {departmentRows.reduce((s, r) => s + r.completedTests, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {departmentRows.reduce((s, r) => s + r.approvedTests, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {departmentRows.reduce((s, r) => s + r.pendingTests, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {departmentRows.reduce((s, r) => s + r.rejected, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                      {departmentRows.reduce((s, r) => s + r.cancelled, 0)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* REPORT 2: ACKNOWLEDGEMENT SHEET */}
        {tab === 'acknowledgement' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Receipt Date</th>
                  <th className="py-2.5 px-4">Request No.</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Sample ID</th>
                  <th className="py-2.5 px-4">Description / Style</th>
                  <th className="py-2.5 px-4 text-right">Received Qty</th>
                  <th className="py-2.5 px-4">Condition</th>
                  <th className="py-2.5 px-4">Receiver</th>
                  <th className="py-2.5 px-4">Discrepancies</th>
                  <th className="py-2.5 px-4 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {ackRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {formatDisplayDate(r.receipt?.receivedAt)}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#0F3557]">
                      {r.requestNo}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{r.department}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-900">{r.receipt?.sampleId}</td>
                    <td className="py-2.5 px-4 text-slate-800">
                      {r.buyer} · {r.styleNo} ({r.sampleDescription || r.colorCode})
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {r.receipt?.receivedQty} {r.receipt?.receivedUnit}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{r.receipt?.condition}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.receipt?.receiverName}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {r.receipt?.discrepancyRemarks || r.receipt?.decisionReason || 'None'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold">
                      <span
                        className={
                          r.receipt?.decision === 'Accepted' ? 'text-emerald-700' : 'text-red-700'
                        }
                      >
                        {r.receipt?.decision}
                      </span>
                    </td>
                  </tr>
                ))}
                {ackRows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      No sample receipts match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* REPORT 3: PENDING TEST REPORT */}
        {tab === 'pending' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Request No.</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Buyer / Sample</th>
                  <th className="py-2.5 px-4">Test Name</th>
                  <th className="py-2.5 px-4">Assigned Tech</th>
                  <th className="py-2.5 px-4">Received</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">
                    Age ({agePolicy === 'business' ? 'Bus. Days' : 'Cal. Days'})
                  </th>
                  <th className="py-2.5 px-4 text-right">SLA Flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pendingRows.map((p, idx) => (
                  <tr key={`${p.requestNo}_${idx}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#0F3557]">
                      {p.requestNo}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{p.department}</td>
                    <td className="py-2.5 px-4 text-slate-800">
                      {p.buyer} · {p.sampleInfo}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{p.testName}</div>
                      <div className="text-[11px] font-mono text-slate-400">{p.methodRef}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{p.assignedTech}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {p.receivedDate ? formatDisplayDate(p.receivedDate) : 'Pending Receipt'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {formatDisplayDate(p.dueDate)}
                    </td>
                    <td className="py-2.5 px-4">
                      <WorkflowStatusText status={p.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {p.ageDays}d
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">
                      {p.overdue ? (
                        <span className="text-red-700">Overdue</span>
                      ) : (
                        <span className="text-emerald-700">On Track</span>
                      )}
                    </td>
                  </tr>
                ))}
                {pendingRows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      No pending tests under the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
