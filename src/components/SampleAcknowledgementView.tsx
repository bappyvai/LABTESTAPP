import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Printer, XCircle } from 'lucide-react';
import { SampleReceipt, TestRequest, UserProfile } from '../types/lab';
import { acknowledgeSampleReceipt } from '../lib/firestoreService';
import { formatDisplayDate } from '../lib/evaluationEngine';
import { WorkflowStatusText } from './StatusIndicator';

interface SampleAcknowledgementViewProps {
  requests: TestRequest[];
  user: UserProfile;
  canAcknowledge: boolean;
  onRefresh: () => Promise<void>;
  onOpenAckSheet: () => void;
}

export const SampleAcknowledgementView: React.FC<SampleAcknowledgementViewProps> = ({
  requests,
  user,
  canAcknowledge,
  onRefresh,
  onOpenAckSheet,
}) => {
  const submittedQueue = useMemo(
    () => requests.filter((r) => r.status === 'Submitted'),
    [requests]
  );

  const recentReceipts = useMemo(
    () => requests.filter((r) => Boolean(r.receipt)),
    [requests]
  );

  const [selectedId, setSelectedId] = useState<string>(submittedQueue[0]?.id || '');
  const selectedReq =
    submittedQueue.find((r) => r.id === selectedId) || submittedQueue[0] || null;

  const [sampleId, setSampleId] = useState('');
  const [receivedQty, setReceivedQty] = useState<number>(2);
  const [receivedUnit, setReceivedUnit] = useState('Piece');
  const [condition, setCondition] =
    useState<SampleReceipt['condition']>('Good / Intact');
  const [discrepancyRemarks, setDiscrepancyRemarks] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectForReceipt = (req: TestRequest) => {
    setSelectedId(req.id);
    const codeSuffix = req.requestNo.slice(-4);
    const todayTag = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    setSampleId(`SMP-${todayTag}-K1-${codeSuffix}`);
    setReceivedQty(req.noOfSample || 2);
    setReceivedUnit('Piece');
    setCondition('Good / Intact');
    setDiscrepancyRemarks('');
    setDecisionReason('');
    setFeedback(null);
  };

  const handleDecision = async (decision: 'Accepted' | 'Rejected') => {
    if (!selectedReq) return;
    if (!canAcknowledge) {
      setFeedback('Your active role does not have permission to acknowledge samples.');
      return;
    }
    if (receivedQty < 0 || Number.isNaN(receivedQty)) {
      setFeedback('Received quantity must be a non-negative number.');
      return;
    }
    if (decision === 'Rejected' && !decisionReason.trim()) {
      setFeedback('A rejection reason is mandatory when rejecting a sample discrepancy.');
      return;
    }
    const finalSampleId =
      sampleId.trim() ||
      `SMP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-K1-${selectedReq.requestNo.slice(-4)}`;

    setSubmitting(true);
    setFeedback(null);
    try {
      const receipt: SampleReceipt = {
        sampleId: finalSampleId,
        receivedQty: Number(receivedQty),
        receivedUnit,
        condition,
        receiverUid: user.uid,
        receiverName: user.displayName,
        receivedAt: new Date().toISOString(),
        discrepancyRemarks: discrepancyRemarks.trim(),
        decision,
        decisionReason: decisionReason.trim(),
      };
      await acknowledgeSampleReceipt(selectedReq, receipt, user);
      await onRefresh();
      setFeedback(
        decision === 'Accepted'
          ? `Sample ${finalSampleId} accepted for ${selectedReq.requestNo}. Ready for Test Result Workbench.`
          : `Sample ${finalSampleId} rejected with discrepancy logged.`
      );
      setSelectedId('');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to save acknowledgement.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold font-display text-slate-900">
            Laboratory Sample Acknowledgement
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Verify physical sample arrival, log received quantities &amp; condition discrepancies, and release jobs to the testing bench.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAckSheet}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
        >
          <Printer className="w-3.5 h-3.5" />
          Open Acknowledgement Sheet Report
        </button>
      </div>

      {feedback && (
        <div className="bg-sky-50 border border-sky-200 text-sky-900 px-4 py-2.5 rounded-md text-sm">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Queue */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Awaiting Sample Receipt ({submittedQueue.length})
            </h2>
          </div>

          {submittedQueue.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              All submitted requisitions have been acknowledged. Submit a new requisition to queue samples here.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {submittedQueue.map((req) => {
                const active = selectedReq?.id === req.id;
                return (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => selectForReceipt(req)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      active ? 'bg-sky-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-[#0F3557]">
                        {req.requestNo}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        Due {formatDisplayDate(req.expectedDate)}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-900 mt-1">
                      {req.buyer} · {req.styleNo} ({req.colorCode})
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {req.department} · Expected Qty: {req.noOfSample} · {req.testCount} tests ({req.packageCode})
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Acknowledgement Form */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0F3557]" />
              Sample Receipt &amp; Condition Verification
            </h2>
            {selectedReq && (
              <span className="font-mono text-xs text-slate-500">{selectedReq.requestNo}</span>
            )}
          </div>

          {!selectedReq ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Select a submitted requisition from the queue to record sample receipt.
            </div>
          ) : (
            <div className="p-5 space-y-5">
              {/* Summary Strip */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Buyer / Style</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedReq.buyer} · {selectedReq.styleNo}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Sample Type</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedReq.sampleType}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Requested Qty</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedReq.noOfSample} pcs
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Package / Tests</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedReq.packageCode} ({selectedReq.testCount} tests)
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lab Sample ID *
                  </label>
                  <input
                    type="text"
                    value={
                      sampleId ||
                      `SMP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-K1-${selectedReq.requestNo.slice(-4)}`
                    }
                    onChange={(e) => setSampleId(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Received Quantity &amp; Unit *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      value={receivedQty}
                      onChange={(e) => setReceivedQty(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                    />
                    <select
                      value={receivedUnit}
                      onChange={(e) => setReceivedUnit(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                    >
                      <option value="Piece">Piece</option>
                      <option value="Meters">Meters</option>
                      <option value="Yards">Yards</option>
                      <option value="Swatch">Swatch</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Physical Sample Condition *
                  </label>
                  <select
                    value={condition}
                    onChange={(e) =>
                      setCondition(e.target.value as SampleReceipt['condition'])
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Good / Intact">Good / Intact</option>
                    <option value="Damaged">Damaged</option>
                    <option value="Insufficient Qty">Insufficient Qty</option>
                    <option value="Color/Style Mismatch">Color/Style Mismatch</option>
                    <option value="Contaminated">Contaminated</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lab Receiver
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={user.displayName}
                    className="w-full px-3 py-2 text-sm bg-slate-50 text-slate-600 border border-slate-200 rounded-md"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Discrepancy Remarks (if any)
                  </label>
                  <textarea
                    rows={2}
                    value={discrepancyRemarks}
                    onChange={(e) => setDiscrepancyRemarks(e.target.value)}
                    placeholder="Record missing trims, color shade mismatch, damp packaging, or short sample count..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rejection Reason (Mandatory if Rejecting Sample)
                  </label>
                  <input
                    type="text"
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    placeholder="Required only when rejecting physical sample receipt"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={submitting || !canAcknowledge}
                  onClick={() => handleDecision('Rejected')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Reject Sample
                </button>
                <button
                  type="button"
                  disabled={submitting || !canAcknowledge}
                  onClick={() => handleDecision('Accepted')}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Acknowledge &amp; Release to Lab
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recently Acknowledged Samples Log */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Sample Receipts ({recentReceipts.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/50">
                <th className="py-2.5 px-4">Sample ID</th>
                <th className="py-2.5 px-4">Request No.</th>
                <th className="py-2.5 px-4">Buyer / Style</th>
                <th className="py-2.5 px-4">Received Qty</th>
                <th className="py-2.5 px-4">Condition</th>
                <th className="py-2.5 px-4">Receiver</th>
                <th className="py-2.5 px-4">Received Date</th>
                <th className="py-2.5 px-4 text-right">Workflow Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {recentReceipts.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                    {r.receipt?.sampleId}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#0F3557]">{r.requestNo}</td>
                  <td className="py-2.5 px-4 text-slate-800">
                    {r.buyer} · {r.styleNo}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">
                    {r.receipt?.receivedQty} {r.receipt?.receivedUnit}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">
                    {r.receipt?.condition}
                    {r.receipt?.discrepancyRemarks && (
                      <div className="text-[11px] text-amber-700">
                        {r.receipt.discrepancyRemarks}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{r.receipt?.receiverName}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">
                    {formatDisplayDate(r.receipt?.receivedAt)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <WorkflowStatusText status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
