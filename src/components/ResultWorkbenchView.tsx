import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  History,
  Lock,
  Save,
  Send,
} from 'lucide-react';
import {
  ParameterEntryValue,
  RequestTest,
  TestRequest,
  UserProfile,
} from '../types/lab';
import { listRequestTests, saveTestResultValues } from '../lib/firestoreService';
import { formatDisplayDate } from '../lib/evaluationEngine';
import { DynamicParameterForm } from './DynamicParameterForm';
import { EvaluationBadge, WorkflowStatusText } from './StatusIndicator';

interface ResultWorkbenchViewProps {
  requests: TestRequest[];
  initialRequestId?: string | null;
  user: UserProfile;
  canEnterResults: boolean;
  onRefreshRequests: () => Promise<void>;
  onOpenReport: (request: TestRequest) => void;
}

export const ResultWorkbenchView: React.FC<ResultWorkbenchViewProps> = ({
  requests,
  initialRequestId,
  user,
  canEnterResults,
  onRefreshRequests,
  onOpenReport,
}) => {
  const workableRequests = useMemo(
    () =>
      requests.filter((r) =>
        [
          'Acknowledged',
          'In Progress',
          'Results Entered',
          'Under Review',
          'Returned for Correction',
          'Approved',
          'Report Issued',
        ].includes(r.status)
      ),
    [requests]
  );

  const [selectedReqId, setSelectedReqId] = useState<string>(
    initialRequestId ||
      workableRequests.find((r) =>
        ['Acknowledged', 'In Progress', 'Returned for Correction'].includes(r.status)
      )?.id ||
      workableRequests[0]?.id ||
      ''
  );

  useEffect(() => {
    if (initialRequestId) {
      setSelectedReqId(initialRequestId);
    }
  }, [initialRequestId]);

  const selectedReq =
    workableRequests.find((r) => r.id === selectedReqId) || workableRequests[0] || null;

  const [tests, setTests] = useState<RequestTest[]>([]);
  const [loadingTests, setLoadingTests] = useState(false);
  const [selectedTestId, setSelectedTestId] = useState<string>('');
  const [draftValues, setDraftValues] = useState<Record<string, ParameterEntryValue>>({});
  const [draftRemarks, setDraftRemarks] = useState<string>('');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const loadTestsForRequest = async (reqId: string, preserveTestId?: string) => {
    if (!reqId) {
      setTests([]);
      return;
    }
    setLoadingTests(true);
    try {
      const list = await listRequestTests(reqId);
      setTests(list);
      const nextSel =
        (preserveTestId && list.find((t) => t.id === preserveTestId)) ||
        list.find((t) => ['Pending', 'In Progress', 'Returned for Correction'].includes(t.status)) ||
        list[0];
      if (nextSel) {
        setSelectedTestId(nextSel.id);
        setDraftValues(nextSel.resultValues || {});
        setDraftRemarks(nextSel.testRemarks || '');
      }
      setValidationErrors({});
    } finally {
      setLoadingTests(false);
    }
  };

  useEffect(() => {
    if (selectedReq?.id) {
      loadTestsForRequest(selectedReq.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedReq?.id]);

  const activeTest = tests.find((t) => t.id === selectedTestId) || tests[0] || null;

  const handleSelectTest = (t: RequestTest) => {
    setSelectedTestId(t.id);
    setDraftValues(t.resultValues || {});
    setDraftRemarks(t.testRemarks || '');
    setValidationErrors({});
    setBanner(null);
    setShowHistory(false);
  };

  const isLocked =
    !canEnterResults ||
    !activeTest ||
    activeTest.status === 'Approved' ||
    activeTest.status === 'Cancelled';

  const handleSave = async (submitForReview: boolean) => {
    if (!selectedReq || !activeTest || isLocked) return;
    setSaving(true);
    setBanner(null);
    setValidationErrors({});
    try {
      const { updatedTest, validationErrors: errs } = await saveTestResultValues(
        selectedReq,
        activeTest,
        draftValues,
        draftRemarks,
        submitForReview,
        user
      );
      if (Object.keys(errs).length > 0) {
        setValidationErrors(errs);
        setBanner({
          type: 'error',
          text: 'Cannot submit final results: please complete all required parameters and fix validation errors.',
        });
        return;
      }
      setTests((prev) => prev.map((t) => (t.id === updatedTest.id ? updatedTest : t)));
      await onRefreshRequests();
      setBanner({
        type: 'info',
        text: submitForReview
          ? `Results submitted for "${activeTest.testName}" — Outcome: ${updatedTest.evaluation?.overallOutcome}. Ready for Reviewer approval.`
          : `Draft saved for "${activeTest.testName}" (v${updatedTest.rowVersion}).`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save test results.',
      });
    } finally {
      setSaving(false);
    }
  };

  const completedCount = tests.filter((t) =>
    ['Results Entered', 'Approved'].includes(t.status)
  ).length;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold font-display text-slate-900">
            Dynamic Test Result Workbench
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Each test loads its request-time snapshotted parameter schema, unit formulas, and buyer criteria rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedReq?.id || ''}
            onChange={(e) => setSelectedReqId(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md min-w-[280px]"
          >
            {workableRequests.map((r) => (
              <option key={r.id} value={r.id}>
                {r.requestNo} — {r.buyer} / {r.styleNo} ({r.status})
              </option>
            ))}
          </select>

          {selectedReq && (
            <button
              type="button"
              onClick={() => onOpenReport(selectedReq)}
              className="px-3.5 py-2 text-xs font-semibold text-[#0F3557] bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Preview Report
            </button>
          )}
        </div>
      </div>

      {!selectedReq ? (
        <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">
          No acknowledged samples available for result entry yet. Acknowledge a submitted sample first.
        </div>
      ) : (
        <>
          {/* Request Context Header */}
          <div className="bg-white border border-slate-200 rounded-md px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              <div>
                <span className="text-slate-500">Request:</span>{' '}
                <span className="font-mono font-semibold text-[#0F3557]">
                  {selectedReq.requestNo}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Buyer:</span>{' '}
                <span className="font-semibold text-slate-900">{selectedReq.buyer}</span>
              </div>
              <div>
                <span className="text-slate-500">Style / Color:</span>{' '}
                <span className="font-medium text-slate-900">
                  {selectedReq.styleNo} · {selectedReq.colorCode}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Sample ID:</span>{' '}
                <span className="font-mono text-slate-800">
                  {selectedReq.receipt?.sampleId || 'Pending'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Due:</span>{' '}
                <span className="font-mono text-slate-800">
                  {formatDisplayDate(selectedReq.expectedDate)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <span className="font-mono text-slate-600">
                Progress: {completedCount}/{tests.length} tests entered
              </span>
              <WorkflowStatusText status={selectedReq.status} />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Rail: Test List */}
            <div className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-md overflow-hidden">
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700">
                Snapshotted Tests ({tests.length})
              </div>
              {loadingTests ? (
                <div className="p-6 text-xs text-slate-400 text-center">Loading test schemas...</div>
              ) : (
                <div className="divide-y divide-slate-200 max-h-[640px] overflow-y-auto">
                  {tests.map((t) => {
                    const isSel = activeTest?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectTest(t)}
                        className={`w-full text-left px-3.5 py-3 transition-colors ${
                          isSel ? 'bg-sky-50/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {t.displayOrder}. {t.testName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                              {t.methodRef} · Rev {t.revision}
                            </div>
                          </div>
                          {t.status === 'Approved' && (
                            <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          )}
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <WorkflowStatusText status={t.status} />
                          {t.evaluation && (
                            <EvaluationBadge status={t.evaluation.overallOutcome} />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Main Dynamic Form Canvas */}
            <div className="lg:col-span-8 xl:col-span-9 bg-white border border-slate-200 rounded-md overflow-hidden">
              {!activeTest ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  Select a test on the left to enter measurements.
                </div>
              ) : (
                <>
                  <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <FlaskConical className="w-4 h-4 text-[#0F3557]" />
                        <h2 className="text-base font-bold font-display text-slate-900">
                          {activeTest.displayOrder}. {activeTest.testName}
                        </h2>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Template Snapshot v{activeTest.definitionSnapshot.version} · Revision {activeTest.revision} · Optimistic Lock v{activeTest.rowVersion}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      {activeTest.revisionHistory && activeTest.revisionHistory.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowHistory(!showHistory)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          <History className="w-3.5 h-3.5" />
                          Prior Revisions ({activeTest.revisionHistory.length})
                        </button>
                      )}
                      <WorkflowStatusText status={activeTest.status} />
                    </div>
                  </div>

                  <div className="p-5 space-y-5">
                    {activeTest.status === 'Returned for Correction' && activeTest.reviewReason && (
                      <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">
                            Returned for Correction by {activeTest.reviewedByName || 'Reviewer'}
                          </div>
                          <p className="mt-0.5">{activeTest.reviewReason}</p>
                        </div>
                      </div>
                    )}

                    {activeTest.status === 'Approved' && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-md px-4 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          Approved and locked by {activeTest.reviewedByName || 'Reviewer'} on{' '}
                          {formatDisplayDate(activeTest.reviewedAt)}. Values are read-only.
                        </span>
                      </div>
                    )}

                    {showHistory && activeTest.revisionHistory && activeTest.revisionHistory.length > 0 && (
                      <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-2.5">
                        <div className="text-xs font-semibold text-slate-800">
                          Preserved Result Revision History
                        </div>
                        {activeTest.revisionHistory.map((rev) => (
                          <div
                            key={rev.revision}
                            className="bg-white border border-slate-200 rounded p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-semibold text-slate-900">
                                Revision {rev.revision} · Outcome: {rev.overallOutcome}
                              </span>
                              <span className="text-slate-500">
                                Entered by {rev.performedByName} ({formatDisplayDate(rev.performedAt)})
                              </span>
                            </div>
                            {rev.returnReason && (
                              <div className="text-amber-800">
                                Returned by {rev.returnedByName}: {rev.returnReason}
                              </div>
                            )}
                          </div>
                        ))}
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

                    {/* Dynamic Schema-Driven Form */}
                    <DynamicParameterForm
                      definition={activeTest.definitionSnapshot}
                      criteriaSnapshot={activeTest.criteriaSnapshot}
                      buyer={selectedReq.buyer}
                      values={draftValues}
                      onChange={setDraftValues}
                      testRemarks={draftRemarks}
                      onRemarksChange={setDraftRemarks}
                      readOnly={isLocked}
                      validationErrors={validationErrors}
                    />

                    {/* Action Bar */}
                    {!isLocked && (
                      <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-slate-500">
                          Out-of-spec values record as <strong>Fail</strong> and can still be saved &amp; submitted. Missing required values block submission.
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSave(false)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Save className="w-3.5 h-3.5" />
                            Save Draft
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSave(true)}
                            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Submit Results for Review
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
