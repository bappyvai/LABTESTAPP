import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileBadge2,
  Lock,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  RequestTest,
  TestRequest,
  UserProfile,
  UserRole,
} from '../types/lab';
import {
  issueOfficialTestReport,
  listRequestTests,
  reviewRequestTest,
} from '../lib/firestoreService';
import { formatDisplayDate } from '../lib/evaluationEngine';
import { EvaluationBadge, WorkflowStatusText } from './StatusIndicator';

interface ReviewApprovalViewProps {
  requests: TestRequest[];
  user: UserProfile;
  effectiveRole: UserRole;
  onRefreshRequests: () => Promise<void>;
  onOpenReport: (request: TestRequest) => void;
}

export const ReviewApprovalView: React.FC<ReviewApprovalViewProps> = ({
  requests,
  user,
  effectiveRole,
  onRefreshRequests,
  onOpenReport,
}) => {
  const reviewQueue = useMemo(
    () =>
      requests.filter((r) =>
        [
          'In Progress',
          'Results Entered',
          'Under Review',
          'Approved',
          'Report Issued',
          'Returned for Correction',
        ].includes(r.status)
      ),
    [requests]
  );

  const [selectedReqId, setSelectedReqId] = useState<string>(
    reviewQueue.find((r) => ['Results Entered', 'Under Review', 'Approved'].includes(r.status))
      ?.id ||
      reviewQueue[0]?.id ||
      ''
  );

  const selectedReq =
    reviewQueue.find((r) => r.id === selectedReqId) || reviewQueue[0] || null;

  const [tests, setTests] = useState<RequestTest[]>([]);
  const [loading, setLoading] = useState(false);
  const [reasonByTest, setReasonByTest] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  // Report issuance form
  const [approverTitle, setApproverTitle] = useState('Laboratory - Divisional Manager');
  const [testStandard, setTestStandard] = useState('');
  const [resultRemarks, setResultRemarks] = useState('');
  const [weight3HL, setWeight3HL] = useState('');
  const [issuing, setIssuing] = useState(false);

  const loadTests = async (req: TestRequest) => {
    setLoading(true);
    try {
      const list = await listRequestTests(req.id);
      setTests(list);
      setTestStandard(
        req.testStandard ||
          `2026 ${req.buyer.toUpperCase()} ${req.division} GARMENT PERFORMANCE STANDARD`
      );
      setResultRemarks(req.resultRemarks || 'Tested According to Approved Buyer Standards');
      setWeight3HL(req.weight3HL || '');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedReq) {
      loadTests(selectedReq);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedReq?.id]);

  const canReviewRole = effectiveRole === 'Lab Reviewer' || effectiveRole === 'Lab Admin';

  const handleDecision = async (
    rt: RequestTest,
    decision: 'Approved' | 'Returned for Correction' | 'Rejected'
  ) => {
    if (!selectedReq) return;
    const reason = (reasonByTest[rt.id] || '').trim();
    if ((decision === 'Returned for Correction' || decision === 'Rejected') && !reason) {
      setBanner({
        type: 'error',
        text: `Please enter a mandatory reason before clicking ${decision} on "${rt.testName}".`,
      });
      return;
    }

    setBusyId(rt.id);
    setBanner(null);
    try {
      await reviewRequestTest(selectedReq, rt, decision, reason, user, effectiveRole);
      await loadTests(selectedReq);
      await onRefreshRequests();
      setBanner({
        type: 'info',
        text: `${decision}: "${rt.testName}" (Rev ${rt.revision}). Audit log updated.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Review action failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const activeTests = tests.filter((t) => t.status !== 'Cancelled');
  const allApproved =
    activeTests.length > 0 && activeTests.every((t) => t.status === 'Approved');

  const handleIssueReport = async () => {
    if (!selectedReq || !allApproved || !canReviewRole) return;
    setIssuing(true);
    setBanner(null);
    try {
      const snap = await issueOfficialTestReport(
        selectedReq,
        tests,
        approverTitle,
        testStandard,
        resultRemarks,
        weight3HL,
        user
      );
      await onRefreshRequests();
      setBanner({
        type: 'info',
        text: `Issued immutable Report ${snap.reportNo} (Rev ${snap.revision}, Hash ${snap.verificationHash}).`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to issue report.',
      });
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold font-display text-slate-900">
            Result Review, Approval &amp; Report Issuance
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Verify entered results against snapshotted buyer criteria, lock approved tests, and issue immutable PDF report revisions.
          </p>
        </div>

        <select
          value={selectedReq?.id || ''}
          onChange={(e) => setSelectedReqId(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md min-w-[290px]"
        >
          {reviewQueue.map((r) => (
            <option key={r.id} value={r.id}>
              {r.requestNo} — {r.buyer} / {r.styleNo} ({r.status})
            </option>
          ))}
        </select>
      </div>

      {!canReviewRole && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-md text-xs flex items-center gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Segregation of Duties: Your active role is <strong>{effectiveRole}</strong>. Only a{' '}
            <strong>Lab Reviewer</strong> or <strong>Lab Admin</strong> can approve results or issue official reports.
          </span>
        </div>
      )}

      {banner && (
        <div
          className={`px-4 py-2.5 rounded-md text-xs border ${
            banner.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          {banner.text}
        </div>
      )}

      {!selectedReq ? (
        <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">
          No requests available for review.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Request Meta Bar */}
          <div className="bg-white border border-slate-200 rounded-md px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-5">
              <div>
                <span className="text-slate-500">Request:</span>{' '}
                <span className="font-mono font-semibold text-[#0F3557]">
                  {selectedReq.requestNo}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Buyer / Style:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {selectedReq.buyer} · {selectedReq.styleNo} ({selectedReq.colorCode})
                </span>
              </div>
              <div>
                <span className="text-slate-500">Approved:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {activeTests.filter((t) => t.status === 'Approved').length}/{activeTests.length}
                </span>
              </div>
              {selectedReq.reportNo && (
                <div>
                  <span className="text-slate-500">Report No:</span>{' '}
                  <span className="font-mono font-semibold text-emerald-700">
                    {selectedReq.reportNo} (Rev {selectedReq.reportRevision || 1})
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3">
              <WorkflowStatusText status={selectedReq.status} />
              <button
                type="button"
                onClick={() => onOpenReport(selectedReq)}
                className="px-3.5 py-1.5 text-xs font-semibold text-[#0F3557] bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Open Report Viewer
              </button>
            </div>
          </div>

          {/* Test-by-Test Review Cards */}
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-xs text-slate-400">
              Loading test results...
            </div>
          ) : (
            <div className="space-y-3">
              {activeTests.map((rt) => {
                const selfEntered =
                  effectiveRole !== 'Lab Admin' && rt.performedByUid === user.uid;
                const outcomes = Object.values(rt.evaluation?.parameterOutcomes || {});

                return (
                  <div
                    key={rt.id}
                    className="bg-white border border-slate-200 rounded-md overflow-hidden"
                  >
                    <div className="bg-slate-50/80 border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-400">
                            #{rt.displayOrder}
                          </span>
                          <span className="font-semibold text-sm text-slate-900">
                            {rt.testName}
                          </span>
                          <span className="text-xs font-mono text-slate-500">
                            ({rt.methodRef})
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                          <span>Rev {rt.revision}</span>
                          <span>·</span>
                          <span>
                            Criteria: {rt.evaluation?.criteriaSource || 'Pending'}
                            {rt.evaluation?.criteriaVersion
                              ? ` v${rt.evaluation.criteriaVersion}`
                              : ''}
                          </span>
                          {rt.performedByName && (
                            <>
                              <span>·</span>
                              <span>
                                Entered by {rt.performedByName} (
                                {formatDisplayDate(rt.performedAt)})
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <EvaluationBadge status={rt.evaluation?.overallOutcome} />
                        <WorkflowStatusText status={rt.status} />
                      </div>
                    </div>

                    {/* Parameter Summary Table */}
                    <div className="px-4 py-3">
                      {outcomes.length === 0 ? (
                        <div className="text-xs text-slate-400 py-2">
                          No results entered yet by Lab Technician.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-slate-200 text-slate-500">
                                <th className="py-1.5 pr-3">Parameter</th>
                                <th className="py-1.5 px-3 text-right">Measured Value</th>
                                <th className="py-1.5 px-3 text-right">Requirement</th>
                                <th className="py-1.5 pl-3 text-right">Outcome</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {rt.definitionSnapshot.parameters.map((p) => {
                                const o = rt.evaluation?.parameterOutcomes?.[p.key];
                                return (
                                  <tr key={p.key}>
                                    <td className="py-1.5 pr-3 text-slate-800">
                                      {p.label}
                                      {p.sampleCondition && (
                                        <span className="text-slate-400 ml-1">
                                          ({p.sampleCondition})
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                                      {o?.displayValue || '—'}
                                      {o?.secondaryDisplay ? ` / ${o.secondaryDisplay}` : ''}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-mono text-slate-600">
                                      {o?.requirementDisplay || '—'}
                                    </td>
                                    <td className="py-1.5 pl-3 text-right">
                                      <EvaluationBadge status={o?.status} />
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {rt.testRemarks && (
                        <div className="mt-2 text-xs text-slate-600 bg-slate-50 px-3 py-1.5 rounded">
                          Lab Note: {rt.testRemarks}
                        </div>
                      )}

                      {/* Review Action Bar */}
                      {rt.status === 'Results Entered' && (
                        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                          <input
                            type="text"
                            value={reasonByTest[rt.id] || ''}
                            onChange={(e) =>
                              setReasonByTest({ ...reasonByTest, [rt.id]: e.target.value })
                            }
                            placeholder="Review notes or mandatory return/rejection reason..."
                            className="flex-1 min-w-[240px] px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                          />
                          <div className="flex items-center gap-2">
                            {selfEntered && (
                              <span className="text-xs text-amber-700 inline-flex items-center gap-1 mr-1">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Self-approval blocked
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={!canReviewRole || busyId === rt.id}
                              onClick={() => handleDecision(rt, 'Returned for Correction')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-800 bg-white border border-amber-300 rounded-md hover:bg-amber-50 disabled:opacity-40"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Return
                            </button>
                            <button
                              type="button"
                              disabled={!canReviewRole || busyId === rt.id}
                              onClick={() => handleDecision(rt, 'Rejected')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 disabled:opacity-40"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                            <button
                              type="button"
                              disabled={!canReviewRole || selfEntered || busyId === rt.id}
                              onClick={() => handleDecision(rt, 'Approved')}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-40"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve &amp; Lock
                            </button>
                          </div>
                        </div>
                      )}

                      {rt.status === 'Approved' && (
                        <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-emerald-700 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          <span>
                            Approved by {rt.reviewedByName} on {formatDisplayDate(rt.reviewedAt)}
                            {rt.reviewReason ? ` — ${rt.reviewReason}` : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Issue Official Immutable Report Panel */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold font-display text-slate-900 flex items-center gap-2">
                  <FileBadge2 className="w-4 h-4 text-[#0F3557]" />
                  Issue Official Immutable Test Report
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  All active tests must be approved before an official PDF report revision can be issued.
                </p>
              </div>
              {!allApproved && (
                <span className="text-xs text-amber-700 font-medium">
                  Approve remaining {activeTests.filter((t) => t.status !== 'Approved').length} test(s) to unlock report issuance
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Test Standard Header (Cover Page)
                </label>
                <input
                  type="text"
                  value={testStandard}
                  onChange={(e) => setTestStandard(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Result Remarks (Cover Page)
                </label>
                <input
                  type="text"
                  value={resultRemarks}
                  onChange={(e) => setResultRemarks(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  3HL Weight (optional cover spec)
                </label>
                <input
                  type="text"
                  value={weight3HL}
                  onChange={(e) => setWeight3HL(e.target.value)}
                  placeholder="e.g. 13.90 oz/yd2"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Approver Signatory Title
                </label>
                <input
                  type="text"
                  value={approverTitle}
                  onChange={(e) => setApproverTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={!allApproved || !canReviewRole || issuing}
                onClick={handleIssueReport}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] disabled:opacity-40"
              >
                <FileBadge2 className="w-4 h-4" />
                {selectedReq.reportNo
                  ? `Issue Revised Snapshot (Rev ${(selectedReq.reportRevision || 1) + 1})`
                  : 'Generate & Issue Official Test Report'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
