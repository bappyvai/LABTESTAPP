import React, { useEffect, useState } from 'react';
import { ArrowLeft, FileText, Printer, ShieldCheck } from 'lucide-react';
import { ReportSnapshot, RequestTest, TestRequest } from '../types/lab';
import { listReportSnapshots, listRequestTests } from '../lib/firestoreService';
import { formatDisplayDate } from '../lib/evaluationEngine';

interface ReportViewerModalProps {
  request: TestRequest;
  initialMode?: 'test_report' | 'trf';
  onBack: () => void;
}

export const ReportViewerModal: React.FC<ReportViewerModalProps> = ({
  request,
  initialMode = 'test_report',
  onBack,
}) => {
  const [mode, setMode] = useState<'test_report' | 'trf'>(initialMode);
  const [snapshots, setSnapshots] = useState<ReportSnapshot[]>([]);
  const [selectedSnapId, setSelectedSnapId] = useState<string>('');
  const [liveTests, setLiveTests] = useState<RequestTest[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [snaps, rts] = await Promise.all([
          listReportSnapshots(request.id),
          listRequestTests(request.id),
        ]);
        if (!active) return;
        setSnapshots(snaps);
        if (snaps.length > 0) {
          setSelectedSnapId(snaps[0].id);
        }
        setLiveTests(rts);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [request.id]);

  const activeSnap = snapshots.find((s) => s.id === selectedSnapId) || null;
  const isDraft = !activeSnap;

  const displayReq = activeSnap ? activeSnap.snapshotData.request : request;
  const displayTests = activeSnap
    ? activeSnap.snapshotData.tests
    : liveTests.filter((t) => t.status !== 'Cancelled');

  const reportNo = activeSnap?.reportNo || request.reportNo || `DRAFT-${request.requestNo}`;
  const issuedDate = activeSnap?.snapshotData.issuedDateDisplay || formatDisplayDate(new Date().toISOString());
  const receivedDate = formatDisplayDate(displayReq.receipt?.receivedAt);
  const approverName = activeSnap?.approverName || 'Shalden Fernandez';
  const approverTitle = activeSnap?.approverTitle || 'Laboratory - Divisional Manager';
  const approverEmail = activeSnap?.approverEmail || 'Shalden.Fernandez@hirdaramani.com';

  return (
    <div className="space-y-4">
      {/* Screen Toolbar (Hidden during Print / PDF Save) */}
      <div className="no-print bg-white border border-slate-200 rounded-md px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('test_report')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'test_report'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Detailed Test Report (PDF)
            </button>
            <button
              type="button"
              onClick={() => setMode('trf')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'trf'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Test Request Form (TRF)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {mode === 'test_report' && snapshots.length > 0 && (
            <select
              value={selectedSnapId}
              onChange={(e) => setSelectedSnapId(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.reportNo} — Rev {s.revision} ({s.overallOutcome})
                </option>
              ))}
            </select>
          )}

          {activeSnap && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-700">
              <ShieldCheck className="w-4 h-4" />
              {activeSnap.verificationHash}
            </span>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save as PDF
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-md p-12 text-center text-sm text-slate-500">
          Preparing printable document...
        </div>
      ) : mode === 'test_report' ? (
        /* =====================================================================
           OFFICIAL KENPARK LAB TEST REPORT (EXACT REPLICA OF KPLAB1-2611451892)
           ===================================================================== */
        <div className="print-sheet relative max-w-[900px] mx-auto bg-white border border-slate-300 shadow-sm text-black">
          {isDraft && (
            <div className="no-print bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs font-semibold text-amber-900 flex items-center justify-between">
              <span>
                DRAFT PREVIEW — Not yet approved or issued. Watermark appears until official issuance.
              </span>
              <span className="font-mono">UNISSUED</span>
            </div>
          )}

          {/* PAGE 1: COVER & GARMENT SPECIFICATION */}
          <section className="p-8 sm:p-10 relative min-h-[1040px] flex flex-col justify-between">
            <div>
              {/* Running Header */}
              <ReportPageHeader reportNo={reportNo} buyer={displayReq.buyer} />

              {/* Title & Dates Row */}
              <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
                <div className="border-2 border-black bg-[#D9EAD3] px-5 py-1.5 min-w-[240px]">
                  <h2 className="text-xl font-bold tracking-wide text-neutral-800">TEST REPORT</h2>
                </div>

                <table className="border-collapse border border-black text-xs min-w-[300px]">
                  <tbody>
                    <tr>
                      <td className="border border-black bg-[#D9EAD3] px-3 py-1 font-semibold w-40">
                        Sample Received Date
                      </td>
                      <td className="border border-black px-3 py-1 text-center font-bold font-mono">
                        {receivedDate}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black bg-[#D9EAD3] px-3 py-1 font-semibold">
                        Report Issue Date
                      </td>
                      <td className="border border-black px-3 py-1 text-center font-bold font-mono">
                        {isDraft ? 'DRAFT' : issuedDate}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Applicant Line */}
              <div className="mt-6 flex gap-6 text-sm font-bold">
                <span className="text-neutral-700 w-36 shrink-0">Applicant:</span>
                <span>{displayReq.legalCompany}</span>
              </div>

              {/* Specification Key-Value Table */}
              <div className="mt-6 space-y-1.5 text-[13px] leading-snug">
                <SpecLine label="Sample Type" value={displayReq.sampleType} />
                <SpecLine label="Buyer Name" value={displayReq.buyer} bold />
                <SpecLine label="Product Code" value={displayReq.styleNo} />
                <SpecLine label="Finish Name" value={displayReq.colorCode} />
                <SpecLine label="PO Number" value={displayReq.performanceCode || 'N/A'} />
                <SpecLine
                  label="Purchase Weight"
                  value={`${displayReq.fabricPurchaseWeight.toFixed(2)} ${displayReq.fabricPurchaseWeightUom || 'oz/yd2'}`}
                />
                {displayReq.weight3HL && (
                  <SpecLine label="3HL Weight" value={displayReq.weight3HL} />
                )}
                <SpecLine label="Sample Description" value={displayReq.sampleDescription || '—'} />
                <SpecLine label="End Use" value={displayReq.endUse || 'Garment'} />
                <SpecLine label="Consumer Group" value={displayReq.division} />
                <SpecLine label="Fabric Supplier" value={displayReq.fabricSupplier} />
                <SpecLine label="Fabric Reference" value={displayReq.fabricRef} />
                <SpecLine label="Fiber Content/Composition" value={displayReq.fibreContent} />
                <SpecLine label="Season" value={displayReq.season} />
                <SpecLine label="Contact Person" value={displayReq.attentionTo} />
                <SpecLine label="Submitted By" value={displayReq.department || displayReq.requesterName} />
                <SpecLine label="Test Stage" value={displayReq.productionStage} />
                <SpecLine
                  label="Quantity of Sample"
                  value={`${displayReq.receipt?.receivedQty ?? displayReq.noOfSample} ${displayReq.receipt?.receivedUnit || 'Piece'}`}
                />
                <SpecLine
                  label="Wash Type"
                  value={displayReq.garmentFinishDetails || displayReq.fabricFinishDetails || 'N/A'}
                />
                <SpecLine
                  label="Full Test/ RE Test"
                  value={displayReq.specialRemarks || 'Applicant Selected Test'}
                />
                <SpecLine label="Remark" value={displayReq.otherTests || ''} />
                <div className="pt-3 space-y-2">
                  <SpecLine
                    label="Test Standard"
                    value={
                      displayReq.testStandard ||
                      `${displayReq.season} ${displayReq.division} ${displayReq.buyer} PERFORMANCE STANDARD`
                    }
                    bold
                  />
                  <SpecLine
                    label="Result remarks"
                    value={
                      displayReq.resultRemarks ||
                      'Tested According to Approved Laboratory Standards'
                    }
                    bold
                  />
                </div>
              </div>
            </div>

            <ReportPageFooter pageLabel="Page 1" />
          </section>

          {/* PAGE 2: TEST SUMMARY & MANAGER SIGN-OFF */}
          <section className="print-page-break border-t border-slate-200 p-8 sm:p-10 min-h-[1040px] flex flex-col justify-between">
            <div>
              <ReportPageHeader reportNo={reportNo} buyer={displayReq.buyer} />

              <h3 className="mt-6 text-lg font-bold text-black">Test Summary</h3>

              <table className="w-full mt-2 border-collapse border border-black text-xs">
                <thead>
                  <tr className="bg-[#D9EAD3] font-bold">
                    <th className="border border-black px-3 py-2 text-left w-[52%]">Test Name</th>
                    <th className="border border-black px-3 py-2 text-center w-[14%]">Pass</th>
                    <th className="border border-black px-3 py-2 text-center w-[14%]">Fail</th>
                    <th className="border border-black px-3 py-2 text-center w-[20%]">Comments</th>
                  </tr>
                </thead>
                <tbody>
                  {displayTests.map((t) => {
                    const out = t.evaluation?.overallOutcome || 'Not Evaluated';
                    return (
                      <tr key={t.id}>
                        <td className="border border-black px-3 py-1.5 font-medium">
                          {t.testName}
                          {out === 'Data' && t.testCode === 'FABRIC_WT' ? ' [Info only]' : ''}
                        </td>
                        <td className="border border-black px-3 py-1.5 text-center font-bold">
                          {out === 'Pass' ? 'X' : ''}
                        </td>
                        <td className="border border-black px-3 py-1.5 text-center font-bold text-red-700">
                          {out === 'Fail' ? 'X' : ''}
                        </td>
                        <td className="border border-black px-3 py-1.5 text-center">
                          {out === 'Data'
                            ? 'Data'
                            : out === 'Not Evaluated'
                            ? 'Not Evaluated'
                            : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Signatory & Lab Seal */}
              <div className="mt-14 space-y-2 text-xs">
                <p>Signed for and on behalf of Kenpark Testing Lab</p>
                <div className="flex items-center gap-6 py-2">
                  <div className="font-serif italic text-xl text-[#1D4ED8] tracking-wide border-b border-black pb-1 pr-10">
                    {isDraft ? 'Draft — Pending Approval' : approverName}
                  </div>
                  {!isDraft && (
                    <div className="w-14 h-14 rounded-full border-2 border-[#312E81] flex flex-col items-center justify-center text-[8px] font-bold text-[#312E81] text-center leading-tight">
                      <span>KENPARK</span>
                      <span>LAB K-1</span>
                      <span>VERIFIED</span>
                    </div>
                  )}
                </div>
                <div className="font-bold text-sm text-black">{approverName}</div>
                <div className="text-neutral-700">{approverTitle}</div>
                <div className="text-blue-700 underline">{approverEmail}</div>
                {activeSnap && (
                  <div className="pt-2 text-[11px] font-mono text-neutral-600">
                    Revision {activeSnap.revision} · Snapshot Verification: {activeSnap.verificationHash}
                  </div>
                )}
              </div>
            </div>

            <ReportPageFooter pageLabel="Page 2" />
          </section>

          {/* PAGES 3+: DYNAMIC TEST-WISE RESULT TABLES */}
          <section className="print-page-break border-t border-slate-200 p-8 sm:p-10 space-y-7">
            <ReportPageHeader reportNo={reportNo} buyer={displayReq.buyer} />

            <div className="space-y-6">
              {displayTests.map((rt, idx) => (
                <div key={rt.id} className="print-avoid-break space-y-1.5">
                  <h4 className="text-sm font-bold underline text-black">
                    {idx + 1}. {rt.testName} ({rt.methodRef})
                    {rt.definitionSnapshot.equipment ? ` : ${rt.definitionSnapshot.equipment}` : ''}
                  </h4>

                  {rt.definitionSnapshot.methodNotes && (
                    <p className="text-[11px] text-neutral-800">
                      {rt.definitionSnapshot.methodNotes}
                    </p>
                  )}

                  <DynamicReportTestTable rt={rt} />

                  {rt.testRemarks && (
                    <p className="text-[11px] text-neutral-800">{rt.testRemarks}</p>
                  )}
                  {rt.definitionSnapshot.remarksLegend && (
                    <p className="text-[10.5px] text-neutral-700">
                      {rt.definitionSnapshot.remarksLegend}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-8 pb-4 text-center font-bold text-xs tracking-wide">
              ****End Of Report****
            </div>

            <ReportPageFooter pageLabel="Detailed Results" />
          </section>
        </div>
      ) : (
        /* =====================================================================
           TEST REQUEST FORM (TRF) — EXACT REPLICA OF TRF_9199e9c9.pdf
           ===================================================================== */
        <div className="print-sheet max-w-[900px] mx-auto bg-white border border-slate-300 shadow-sm p-8 sm:p-10 text-black">
          {/* TRF Header */}
          <div className="flex items-start justify-between border-b border-slate-300 pb-4">
            <div className="flex items-center gap-3">
              <div className="border-2 border-[#1E3A8A] px-2.5 py-1 text-center">
                <div className="text-lg font-extrabold tracking-tighter text-[#1E3A8A] leading-none">
                  HBD
                </div>
                <div className="text-[8px] font-semibold text-[#1E3A8A] tracking-wider">
                  BANGLADESH
                </div>
              </div>
            </div>
            <div className="text-center flex-1">
              <h2 className="text-lg font-bold text-black">Hirdaramani Bangladesh</h2>
              <div className="text-sm font-bold text-black">Test Request Form</div>
              <div className="text-xs font-semibold text-neutral-700 mt-0.5">
                {displayReq.labName}
              </div>
            </div>
            <div className="w-16 text-right text-xs font-mono text-neutral-600">
              <FileText className="w-5 h-5 inline text-[#0F3557]" />
            </div>
          </div>

          {/* 2-Column Requisition Metadata */}
          <div className="mt-5 grid grid-cols-2 gap-x-8 gap-y-1.5 text-xs">
            <div className="space-y-1.5">
              <TrfLine label="Requisition ID" value={displayReq.requisitionId || displayReq.requestNo} />
              <TrfLine label="Buyer Name" value={displayReq.buyer} />
              <TrfLine label="Style No" value={displayReq.styleNo} />
              <TrfLine label="Color/Color Code" value={displayReq.colorCode} />
              <TrfLine label="Season" value={displayReq.season} />
              <TrfLine label="Division" value={displayReq.division} />
              <TrfLine label="Sample Type" value={displayReq.sampleType} />
              <TrfLine label="Sample Description" value={displayReq.sampleDescription || '—'} />
              <TrfLine label="Fabric Supplier" value={displayReq.fabricSupplier} />
              <TrfLine label="Fabric Ref" value={displayReq.fabricRef} />
              <TrfLine label="Report Delivery Type" value={displayReq.reportDeliveryType} />
              <TrfLine label="No Of Sample" value={displayReq.noOfSample.toFixed(2)} />
              <TrfLine label="End Use" value={displayReq.endUse || 'GARMENTS'} />
              <TrfLine label="Performance Code" value={displayReq.performanceCode || '—'} />
              <TrfLine label="Package Code" value={displayReq.packageCode || 'Custom'} />
            </div>

            <div className="space-y-1.5">
              <TrfLine label="Fabric Finish Details" value={displayReq.fabricFinishDetails || '—'} />
              <TrfLine
                label="Fabric Purchase Weight"
                value={`${displayReq.fabricPurchaseWeight.toFixed(2)} ${displayReq.fabricPurchaseWeightUom || 'OZ/YD²'}`}
              />
              <TrfLine label="Production Stage" value={displayReq.productionStage} />
              <TrfLine label="Country Of Origin" value={displayReq.countryOfOrigin || 'Bangladesh'} />
              <TrfLine label="Country Of Destination" value={displayReq.countryOfDestination || '—'} />
              <TrfLine label="Fibre Content" value={displayReq.fibreContent} />
              <TrfLine label="Print/Acc Supplier" value={displayReq.printAccSupplier || 'N/A'} />
              <TrfLine label="Request Number" value={displayReq.requestNo} />
              <TrfLine
                label="Customer Requirement"
                value={displayReq.isCustomerRequirement ? 'True' : 'False'}
              />
              <TrfLine label="RSL" value={displayReq.isRsl ? 'True' : 'False'} />
              <TrfLine label="Shuttle/Express Reason" value={displayReq.shuttleReason || 'N/A'} />
              <TrfLine label="Expected Date" value={formatDisplayDate(displayReq.expectedDate)} />
              <TrfLine
                label="Care Instruction"
                value={displayReq.careInstructions?.careInstruction || '—'}
              />
              <TrfLine label="Remarks" value={displayReq.specialRemarks || '—'} />
            </div>
          </div>

          {/* Test Details Table */}
          <div className="mt-7">
            <h3 className="text-sm font-bold underline mb-2">Test Details :</h3>
            <table className="w-full border-collapse border border-black text-xs">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-black px-2 py-1.5 text-center w-9">No</th>
                  <th className="border border-black px-2.5 py-1.5 text-left">Item</th>
                  <th className="border border-black px-2.5 py-1.5 text-left">Test</th>
                  <th className="border border-black px-2 py-1.5 text-right">Unit Price</th>
                  <th className="border border-black px-2 py-1.5 text-center">Test Qty</th>
                  <th className="border border-black px-2 py-1.5 text-right">Total Price</th>
                  <th className="border border-black px-2 py-1.5 text-center">Lead Time</th>
                  <th className="border border-black px-2 py-1.5 text-left">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {displayTests.map((t, i) => (
                  <tr key={t.id}>
                    <td className="border border-black px-2 py-1.5 text-center font-mono">
                      {i + 1}
                    </td>
                    <td className="border border-black px-2.5 py-1.5">
                      {t.itemLabel || `${displayReq.styleNo}-${displayReq.sampleType}`}
                    </td>
                    <td className="border border-black px-2.5 py-1.5 font-medium">
                      {t.testName}
                      <span className="text-[10px] text-neutral-600 ml-1">({t.methodRef})</span>
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right font-mono tabular-nums">
                      ${t.unitPrice.toFixed(2)}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-center font-mono">
                      {t.testQty}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right font-mono tabular-nums">
                      ${t.totalPrice.toFixed(2)}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-center">
                      {t.leadTimeDays} Day
                    </td>
                    <td className="border border-black px-2 py-1.5">{t.remarks || 'N/A'}</td>
                  </tr>
                ))}
                <tr className="font-bold bg-slate-50">
                  <td colSpan={5} className="border border-black px-2.5 py-2 text-right">
                    Total Estimated Testing Cost ($)
                  </td>
                  <td className="border border-black px-2 py-2 text-right font-mono tabular-nums">
                    ${displayReq.totalCost.toFixed(2)}
                  </td>
                  <td colSpan={2} className="border border-black px-2 py-2"></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

function ReportPageHeader({ reportNo, buyer }: { reportNo: string; buyer: string }) {
  return (
    <div className="flex items-center justify-between border-b border-neutral-300 pb-3">
      <div>
        <div className="text-xl font-bold tracking-tight text-black">
          Kenpark <span className="text-xs font-bold align-baseline ml-0.5">Lab</span>
        </div>
        <div className="h-0.5 w-20 bg-gradient-to-r from-red-600 via-emerald-600 to-emerald-700 mt-0.5" />
      </div>

      <div className="text-sm font-medium font-mono text-neutral-900">
        Report Number: <span className="font-bold">{reportNo}</span>
      </div>

      <div className="px-3.5 py-1.5 bg-[#B91C1C] text-white font-extrabold text-sm tracking-wide">
        {buyer}
      </div>
    </div>
  );
}

function ReportPageFooter({ pageLabel }: { pageLabel: string }) {
  return (
    <div className="mt-10 pt-2 border-t border-black text-center text-[10px] text-neutral-800 relative">
      <div className="font-bold text-xs">Kenpark Bangladesh (Pvt) Ltd</div>
      <div>
        Address: Sector 8, Plot 31-42, C.E.P.Z, Chittagong, Bangladesh. Tel: +88 031 742002-3 / 742163 / 742218-9, Fax: +88 031 800602.
      </div>
      <span className="absolute right-0 bottom-0 font-mono text-[10px]">{pageLabel}</span>
    </div>
  );
}

function SpecLine({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="grid grid-cols-12 gap-2">
      <div className={`col-span-4 ${bold ? 'font-bold' : 'font-normal'} text-neutral-900`}>
        {label}
      </div>
      <div className={`col-span-8 ${bold ? 'font-bold' : 'font-normal'} text-black break-words`}>
        : {value}
      </div>
    </div>
  );
}

function TrfLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-12 gap-1.5">
      <div className="col-span-5 font-bold text-neutral-900">{label} :</div>
      <div className="col-span-7 text-black break-words">{value}</div>
    </div>
  );
}

/**
 * Dynamic Report Table Renderer:
 * Renders ANY metadata-driven test into its exact garment-lab report table format.
 */
function DynamicReportTestTable({
  rt,
}: {
  rt: Omit<RequestTest, 'createdAt' | 'updatedAt'>;
}) {
  const layout = rt.definitionSnapshot.reportLayout;
  const params = [...rt.definitionSnapshot.parameters].sort((a, b) => a.order - b.order);
  const outcomes = rt.evaluation?.parameterOutcomes || {};

  // 1. Checklist Observations (e.g. Garments Appearance After Laundering)
  if (layout === 'checklist_observations') {
    const overall = rt.evaluation?.overallOutcome || 'Not Evaluated';
    return (
      <table className="w-full border-collapse border border-black text-xs">
        <thead>
          <tr className="bg-[#D9EAD3] font-bold">
            <th className="border border-black px-3 py-1.5 text-left w-[30%]">Checkpoint</th>
            <th className="border border-black px-3 py-1.5 text-center w-[52%]">
              After wash observations
            </th>
            <th className="border border-black px-3 py-1.5 text-center w-[18%]">Status</th>
          </tr>
        </thead>
        <tbody>
          {params.map((p, idx) => (
            <tr key={p.key}>
              <td className="border border-black px-3 py-1 font-medium">{p.label}</td>
              <td className="border border-black px-3 py-1 text-center">
                {outcomes[p.key]?.displayValue || '—'}
              </td>
              {idx === 0 && (
                <td
                  rowSpan={params.length}
                  className={`border border-black px-3 py-1 text-center font-bold ${
                    overall === 'Fail' ? 'text-red-700' : ''
                  }`}
                >
                  {overall}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  // 2. Dual Unit Fabric Weight (gsm + oz/yd2)
  if (layout === 'dual_unit_info') {
    return (
      <table className="w-full border-collapse border border-black text-xs">
        <thead>
          <tr className="bg-[#D9EAD3] font-bold">
            <th className="border border-black px-3 py-1.5 text-center w-[32%]">Sample Type</th>
            <th className="border border-black px-3 py-1.5 text-center w-[24%]">Result</th>
            <th className="border border-black px-3 py-1.5 text-center w-[24%]">oz/yd2</th>
            <th className="border border-black px-3 py-1.5 text-center w-[20%]">Status</th>
          </tr>
        </thead>
        <tbody>
          {params.map((p) => {
            const o = outcomes[p.key];
            return (
              <tr key={p.key}>
                <td className="border border-black px-3 py-1.5 text-center">
                  {p.sampleCondition || p.label}
                </td>
                <td className="border border-black px-3 py-1.5 text-center font-mono">
                  {o?.displayValue || '—'}
                </td>
                <td className="border border-black px-3 py-1.5 text-center font-mono">
                  {o?.secondaryDisplay || '—'}
                </td>
                <td className="border border-black px-3 py-1.5 text-center font-bold">
                  {o?.status || 'Data'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  // 3. Pocket Slippage & Ultimate Strength (ASTM D7506)
  if (layout === 'pocket_slippage') {
    return (
      <table className="w-full border-collapse border border-black text-xs">
        <thead>
          <tr className="bg-[#D9EAD3] font-bold">
            <th className="border border-black px-3 py-1.5 text-center">Seam Type</th>
            <th className="border border-black px-3 py-1.5 text-center">Seam Slippage @ 1/4&quot;</th>
            <th className="border border-black px-3 py-1.5 text-center">Result</th>
            <th className="border border-black px-3 py-1.5 text-center">Requirement</th>
            <th className="border border-black px-3 py-1.5 text-center">Status</th>
          </tr>
        </thead>
        <tbody>
          {params.map((p) => {
            const o = outcomes[p.key];
            const entry = rt.resultValues[p.key];
            return (
              <tr key={p.key}>
                <td className="border border-black px-3 py-1.5 text-center">
                  {p.sampleCondition || p.label}
                </td>
                <td className="border border-black px-3 py-1.5 text-center font-mono">
                  {entry?.slippageValue || '-'}
                </td>
                <td className="border border-black px-3 py-1.5 text-center font-mono">
                  {o?.displayValue || '—'}
                </td>
                <td className="border border-black px-3 py-1.5 text-center font-mono">
                  {o?.requirementDisplay || ''}
                </td>
                <td
                  className={`border border-black px-3 py-1.5 text-center font-bold ${
                    o?.status === 'Fail' ? 'text-red-700' : ''
                  }`}
                >
                  {o?.status || 'Data'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  // 4. Matrix Condition / Standard Table with grouped Sample Type cells
  const hasSubLabel = params.some((p) => Boolean(p.subLabel));
  return (
    <table className="w-full border-collapse border border-black text-xs">
      <thead>
        <tr className="bg-[#D9EAD3] font-bold">
          <th className="border border-black px-3 py-1.5 text-center w-[28%]">Sample Type</th>
          {hasSubLabel && (
            <th className="border border-black px-3 py-1.5 text-center w-[18%]">Test / Direction</th>
          )}
          <th className="border border-black px-3 py-1.5 text-center">Result</th>
          <th className="border border-black px-3 py-1.5 text-center w-[18%]">Requirement</th>
          <th className="border border-black px-3 py-1.5 text-center w-[14%]">Status</th>
        </tr>
      </thead>
      <tbody>
        {params.map((p, idx) => {
          const o = outcomes[p.key];
          const cond = p.sampleCondition || 'As received';
          // Group consecutive identical sampleCondition cells
          const prevCond = idx > 0 ? params[idx - 1].sampleCondition || 'As received' : null;
          let rowSpan = 1;
          if (cond !== prevCond) {
            for (let j = idx + 1; j < params.length; j++) {
              if ((params[j].sampleCondition || 'As received') === cond) rowSpan++;
              else break;
            }
          }

          return (
            <tr key={p.key}>
              {cond !== prevCond && (
                <td
                  rowSpan={rowSpan}
                  className="border border-black px-3 py-1.5 text-center align-middle"
                >
                  {cond}
                </td>
              )}
              {hasSubLabel && (
                <td className="border border-black px-3 py-1.5 text-center">
                  {p.subLabel || p.label}
                </td>
              )}
              <td
                className={`border border-black px-3 py-1.5 text-center font-mono ${
                  o?.status === 'Fail' ? 'font-bold text-red-700' : ''
                }`}
              >
                {o?.displayValue || '—'}
              </td>
              <td className="border border-black px-3 py-1.5 text-center font-mono">
                {o?.requirementDisplay || '—'}
              </td>
              <td
                className={`border border-black px-3 py-1.5 text-center font-bold ${
                  o?.status === 'Fail' ? 'text-red-700' : ''
                }`}
              >
                {o?.status || 'Not Evaluated'}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
