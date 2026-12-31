import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import {
  RequestTest,
  TestDefinition,
  TestPackage,
  TestRequest,
  UserProfile,
} from '../types/lab';
import { LAB_REFERENCE_OPTIONS } from '../data/seedCatalog';
import {
  createOrUpdateTestRequest,
  CreateRequestTestDraftInput,
  makeSafeId,
} from '../lib/firestoreService';

interface TestRequisitionFormProps {
  definitions: TestDefinition[];
  packages: TestPackage[];
  user: UserProfile;
  existingRequest?: TestRequest | null;
  existingTests?: RequestTest[];
  onSaved: (requestId: string) => Promise<void>;
  onCancel: () => void;
}

interface RowItem {
  key: string;
  definition: TestDefinition;
  itemLabel: string;
  description: string;
  quantity: number;
  uom: string;
  duration: string;
  unitPrice: number;
  testQty: number;
  leadTimeDays: number;
  remarks: string;
  scopeLabel: string;
}

export const TestRequisitionForm: React.FC<TestRequisitionFormProps> = ({
  definitions,
  packages,
  user,
  existingRequest,
  existingTests = [],
  onSaved,
  onCancel,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const defaultDueDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  }, []);

  const [form, setForm] = useState({
    labName: existingRequest?.labName || LAB_REFERENCE_OPTIONS.labs[0],
    buyer: existingRequest?.buyer || 'American Eagle',
    styleNo: existingRequest?.styleNo || '',
    legalCompany: existingRequest?.legalCompany || LAB_REFERENCE_OPTIONS.legalCompanies[0],
    attentionTo: existingRequest?.attentionTo || '',
    colorCode: existingRequest?.colorCode || '',
    season: existingRequest?.season || LAB_REFERENCE_OPTIONS.seasons[0],
    division: existingRequest?.division || LAB_REFERENCE_OPTIONS.divisions[0],
    sampleType: existingRequest?.sampleType || LAB_REFERENCE_OPTIONS.sampleTypes[1],
    sampleDescription: existingRequest?.sampleDescription || '',
    fabricSupplier: existingRequest?.fabricSupplier || '',
    fabricRef: existingRequest?.fabricRef || '',
    reportDeliveryType:
      existingRequest?.reportDeliveryType || LAB_REFERENCE_OPTIONS.reportDeliveryTypes[0],
    shuttleReason: existingRequest?.shuttleReason || 'N/A',
    noOfSample: existingRequest?.noOfSample ?? 2,
    endUse: existingRequest?.endUse || 'Garment',
    performanceCode: existingRequest?.performanceCode || 'PILOT',
    authorizedBy: existingRequest?.authorizedBy || 'Shalden Fernandez',
    returnType: existingRequest?.returnType || LAB_REFERENCE_OPTIONS.returnTypes[0],
    requestNo:
      existingRequest?.requestNo ||
      `REQ-${Math.floor(452000 + Math.random() * 8000)}`,
    requisitionId:
      existingRequest?.requisitionId ||
      String(Math.floor(452000 + Math.random() * 8000)).replace(/\B(?=(\d{3})+(?!\d))/g, ','),
    garmentFinishDetails: existingRequest?.garmentFinishDetails || '',
    fabricFinishDetails: existingRequest?.fabricFinishDetails || '',
    countryOfOrigin: existingRequest?.countryOfOrigin || 'Bangladesh',
    countryOfDestination: existingRequest?.countryOfDestination || 'United States',
    fabricPurchaseWeight: existingRequest?.fabricPurchaseWeight ?? 12.0,
    fabricPurchaseWeightUom: existingRequest?.fabricPurchaseWeightUom || 'oz/yd2',
    productionStage: existingRequest?.productionStage || 'Pilot',
    fibreContent: existingRequest?.fibreContent || '',
    printAccSupplier: existingRequest?.printAccSupplier || 'N/A',
    isCustomerRequirement: existingRequest?.isCustomerRequirement ?? false,
    isRsl: existingRequest?.isRsl ?? false,
    expectedDate: existingRequest?.expectedDate || defaultDueDate,
    specialRemarks: existingRequest?.specialRemarks || '',
    department: existingRequest?.department || user.department || 'Audit K-1',
    otherTests: existingRequest?.otherTests || '',
    wash: existingRequest?.careInstructions?.wash || '',
    iron: existingRequest?.careInstructions?.iron || '',
    dry: existingRequest?.careInstructions?.dry || '',
    dryClean: existingRequest?.careInstructions?.dryClean || '',
    bleach: existingRequest?.careInstructions?.bleach || '',
    careInstruction: existingRequest?.careInstructions?.careInstruction || '',
    overrideReason: '',
  });

  const [selectedPkgId, setSelectedPkgId] = useState<string>(
    existingRequest?.packageId || packages.find((p) => p.code === 'G2')?.id || packages[0]?.id || ''
  );
  const [rows, setRows] = useState<RowItem[]>([]);
  const [addCustomTestId, setAddCustomTestId] = useState<string>('');
  const [initialized, setInitialized] = useState(false);

  const defMap = useMemo(() => {
    const m = new Map<string, TestDefinition>();
    definitions.forEach((d) => m.set(d.id, d));
    return m;
  }, [definitions]);

  const isExternalLabName = (labName: string) =>
    /its|intertek|sgs|bureau veritas|external/i.test(labName);

  const loadPackageTests = (pkgId: string, buyer: string, styleNo: string, sampleType: string) => {
    const pkg = packages.find((p) => p.id === pkgId);
    if (!pkg) return;

    const today = new Date().toISOString().slice(0, 10);
    const loaded: RowItem[] = [];
    for (const item of [...pkg.items].sort((a, b) => a.displayOrder - b.displayOrder)) {
      // Multi-brand & legacy single-brand conditional loading
      if (item.scopeType === 'Brand specific') {
        const brands =
          item.brandNames && item.brandNames.length > 0
            ? item.brandNames
            : item.brandName
            ? [item.brandName]
            : [];
        if (
          brands.length > 0 &&
          !brands.some((b) => b.toLowerCase() === buyer.toLowerCase())
        ) {
          continue;
        }
      }
      const def = defMap.get(item.testId);
      if (!def || !def.active) continue;
      // Check package effective dates if present
      if (pkg.effectiveFrom && today < pkg.effectiveFrom) continue;

      loaded.push({
        key: `${def.id}_${item.displayOrder}`,
        definition: def,
        itemLabel: item.defaultItemLabel || (styleNo ? `${styleNo}-${sampleType}` : 'Felt/Reinforcement'),
        description: form.sampleDescription || 'Specification',
        quantity: 1,
        uom: item.defaultUom || 'MTR',
        duration: `${def.leadTimeDays} Day`,
        unitPrice: def.unitPrice,
        testQty: 1,
        leadTimeDays: def.leadTimeDays,
        remarks: item.conditionNote || 'N/A',
        scopeLabel:
          item.scopeType === 'Brand specific'
            ? buyer
            : item.scopeType,
      });
    }
    setRows(loaded);
  };

  useEffect(() => {
    if (initialized) return;
    if (existingRequest && existingTests.length > 0) {
      const mapped: RowItem[] = existingTests.map((rt) => {
        const def = defMap.get(rt.testId) || ({
          ...rt.definitionSnapshot,
          createdAt: null,
          updatedAt: null,
        } as TestDefinition);
        return {
          key: rt.id,
          definition: def,
          itemLabel: rt.itemLabel || 'Garment Sample',
          description: rt.description || 'Specification',
          quantity: rt.quantity || 1,
          uom: rt.uom || 'PCS',
          duration: rt.duration || `${rt.leadTimeDays} Day`,
          unitPrice: rt.unitPrice,
          testQty: rt.testQty,
          leadTimeDays: rt.leadTimeDays,
          remarks: rt.remarks || 'N/A',
          scopeLabel: rt.scopeLabel || 'All',
        };
      });
      setRows(mapped);
      setInitialized(true);
    } else if (selectedPkgId && definitions.length > 0) {
      loadPackageTests(selectedPkgId, form.buyer, form.styleNo, form.sampleType);
      setInitialized(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [definitions, packages, existingRequest, existingTests, initialized]);

  const handleSelectPackage = (pkgId: string) => {
    setSelectedPkgId(pkgId);
    loadPackageTests(pkgId, form.buyer, form.styleNo, form.sampleType);
  };

  const handleAddCustomTest = () => {
    if (!addCustomTestId) return;
    const def = defMap.get(addCustomTestId);
    if (!def) return;
    if (rows.some((r) => r.definition.id === def.id)) {
      setErrorMsg(`"${def.name}" is already in this requisition.`);
      return;
    }
    setErrorMsg(null);
    setRows([
      ...rows,
      {
        key: `${def.id}_${Date.now()}`,
        definition: def,
        itemLabel: form.styleNo ? `${form.styleNo}-${form.sampleType}` : 'Felt/Reinforcement',
        description: form.sampleDescription || 'Specification',
        quantity: 1,
        uom: 'PCS',
        duration: `${def.leadTimeDays} Day`,
        unitPrice: def.unitPrice,
        testQty: 1,
        leadTimeDays: def.leadTimeDays,
        remarks: 'Manual override',
        scopeLabel: 'Manual Add',
      },
    ]);
    setAddCustomTestId('');
  };

  const totalCost = useMemo(
    () => rows.reduce((sum, r) => sum + r.unitPrice * r.testQty, 0),
    [rows]
  );

  const brandSpecificCount = rows.filter(
    (r) =>
      r.scopeLabel !== 'All' &&
      r.scopeLabel !== 'Customer requirement' &&
      r.scopeLabel !== 'Wash/shade condition' &&
      r.scopeLabel !== 'Manual Add'
  ).length;

  const isExpectedDateInPast = useMemo(() => {
    if (!form.expectedDate) return false;
    const today = new Date().toISOString().slice(0, 10);
    return form.expectedDate < today;
  }, [form.expectedDate]);

  const validateStep1 = (): string | null => {
    if (!form.labName) return 'Lab Name is required.';
    if (!form.buyer) return 'Buyer is required.';
    if (!form.styleNo.trim()) return 'Style No is required.';
    if (!form.legalCompany) return 'Legal Company is required.';
    if (!form.attentionTo.trim()) return 'Attention To is required.';
    if (!form.colorCode.trim()) return 'Color / Color Code is required.';
    if (!form.season) return 'Season is required.';
    if (!form.division) return 'Division is required.';
    if (!form.sampleType) return 'Sample Type is required.';
    if (!form.fabricSupplier.trim()) return 'Fabric Supplier is required.';
    if (!form.fabricRef.trim()) return 'Fabric Ref is required.';
    if (!form.reportDeliveryType) return 'Report Delivery Type is required.';
    if (!Number.isFinite(Number(form.noOfSample)) || Number(form.noOfSample) <= 0 || Number(form.noOfSample) > 10000) {
      return 'No Of Sample must be between 1 and 10,000.';
    }
    if (!Number.isFinite(Number(form.fabricPurchaseWeight)) || Number(form.fabricPurchaseWeight) < 0 || Number(form.fabricPurchaseWeight) > 10000) {
      return 'Fabric Purchase Weight must be between 0 and 10,000.';
    }
    if (!form.productionStage) return 'Production Stage is required.';
    if (!form.fibreContent.trim()) return 'Fibre Content is required.';
    if (!form.expectedDate) return 'Expected Date is required.';
    return null;
  };

  const handlePersist = async (status: 'Draft' | 'Submitted') => {
    const step1Err = validateStep1();
    if (step1Err) {
      setErrorMsg(step1Err);
      setStep(1);
      return;
    }
    if (rows.length === 0) {
      setErrorMsg('At least one test must be selected before saving or submitting.');
      setStep(2);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const pkg = packages.find((p) => p.id === selectedPkgId);
      const reqId = existingRequest?.id || makeSafeId('req');
      const requestPayload: Omit<TestRequest, 'createdAt' | 'updatedAt'> = {
        id: reqId,
        requestNo: form.requestNo.trim(),
        requisitionId: form.requisitionId.trim(),
        status,
        rowVersion: existingRequest?.rowVersion || 1,
        requesterUid: existingRequest?.requesterUid || user.uid,
        requesterName: existingRequest?.requesterName || user.displayName,
        department: form.department,
        labName: form.labName,
        buyer: form.buyer,
        styleNo: form.styleNo.trim(),
        legalCompany: form.legalCompany,
        attentionTo: form.attentionTo.trim(),
        colorCode: form.colorCode.trim(),
        season: form.season,
        division: form.division,
        sampleType: form.sampleType,
        sampleDescription: form.sampleDescription.trim(),
        fabricSupplier: form.fabricSupplier.trim(),
        fabricRef: form.fabricRef.trim(),
        reportDeliveryType: form.reportDeliveryType,
        shuttleReason: form.shuttleReason,
        noOfSample: Number(form.noOfSample) || 1,
        endUse: form.endUse.trim(),
        performanceCode: form.performanceCode.trim(),
        authorizedBy: form.authorizedBy,
        returnType: form.returnType,
        garmentFinishDetails: form.garmentFinishDetails.trim(),
        fabricFinishDetails: form.fabricFinishDetails.trim(),
        countryOfOrigin: form.countryOfOrigin,
        countryOfDestination: form.countryOfDestination,
        fabricPurchaseWeight: Number(form.fabricPurchaseWeight) || 0,
        fabricPurchaseWeightUom: form.fabricPurchaseWeightUom,
        productionStage: form.productionStage,
        fibreContent: form.fibreContent.trim(),
        printAccSupplier: form.printAccSupplier.trim(),
        isCustomerRequirement: form.isCustomerRequirement,
        isRsl: form.isRsl,
        expectedDate: form.expectedDate,
        specialRemarks: form.specialRemarks.trim(),
        packageId: pkg?.id || '',
        packageCode: pkg?.code || 'CUSTOM',
        packageName: pkg?.name || 'Custom Selection',
        otherTests: form.otherTests.trim(),
        careInstructions: {
          wash: form.wash.trim(),
          iron: form.iron.trim(),
          dry: form.dry.trim(),
          dryClean: form.dryClean.trim(),
          bleach: form.bleach.trim(),
          careInstruction: form.careInstruction.trim(),
        },
        totalCost: Number(totalCost.toFixed(2)),
        testCount: rows.length,
        completedTestCount: existingRequest?.completedTestCount || 0,
        approvedTestCount: existingRequest?.approvedTestCount || 0,
      };

      const draftTests: CreateRequestTestDraftInput[] = rows.map((r) => ({
        definition: r.definition,
        itemLabel: r.itemLabel,
        description: r.description,
        quantity: r.quantity,
        uom: r.uom,
        duration: r.duration,
        unitPrice: r.unitPrice,
        testQty: r.testQty,
        leadTimeDays: r.leadTimeDays,
        remarks: r.remarks,
        scopeLabel: r.scopeLabel,
      }));

      await createOrUpdateTestRequest(requestPayload, draftTests, !existingRequest, user);
      await onSaved(reqId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save requisition.');
    } finally {
      setSaving(false);
    }
  };

  const activePkg = packages.find((p) => p.id === selectedPkgId);

  return (
    <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
      {/* Corporate Navy Requisition Banner matching Revised UI */}
      <div className="bg-[#0F3557] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold font-display">
            {step === 1 ? 'Test Requisition Information' : 'Item & Test Details'}
          </h1>
          <div className="text-xs text-sky-200 mt-0.5 flex items-center gap-2">
            <span>LAB TEST APPLICATION</span>
            <span>/</span>
            <span>{step === 1 ? 'Revised requisition screen' : 'Consolidated item and test entry'}</span>
            <span>|</span>
            <span className="font-mono font-semibold text-white">0{step} / 02</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              step === 1 ? 'bg-white text-[#0F3557]' : 'text-sky-100 hover:bg-white/10'
            }`}
          >
            01. Requisition Info
          </button>
          <button
            type="button"
            onClick={() => {
              const err = validateStep1();
              if (err) {
                setErrorMsg(err);
              } else {
                setErrorMsg(null);
                setStep(2);
              }
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              step === 2 ? 'bg-white text-[#0F3557]' : 'text-sky-100 hover:bg-white/10'
            }`}
          >
            02. Package &amp; Tests ({rows.length})
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mx-6 mt-4 bg-red-50 border border-red-200 text-red-800 px-4 py-2.5 rounded-md text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 01 / 02: REQUISITION INFORMATION */}
      {step === 1 && (
        <div className="p-6 space-y-6">
          <div className="bg-sky-50/70 border border-sky-100 px-4 py-2.5 rounded-md flex items-center justify-between text-xs text-[#0F3557]">
            <span className="font-semibold">Requisition Information</span>
            <span className="text-slate-500">Fields marked * are required</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-3.5">
            {/* LEFT COLUMN */}
            <div className="space-y-3.5">
              <FormRow label="Lab Name *">
                <select
                  value={form.labName}
                  onChange={(e) => {
                    const nextLab = e.target.value;
                    setForm({ ...form, labName: nextLab });
                    const targetExt = isExternalLabName(nextLab);
                    const currentPkg = packages.find((p) => p.id === selectedPkgId);
                    if (currentPkg) {
                      const baseCode = currentPkg.code.replace(/-EXT$/i, '');
                      const desiredCode = targetExt ? `${baseCode}-EXT` : baseCode;
                      const matchingPkg = packages.find(
                        (p) => p.active && p.code.toUpperCase() === desiredCode.toUpperCase()
                      );
                      if (matchingPkg && matchingPkg.id !== selectedPkgId) {
                        setSelectedPkgId(matchingPkg.id);
                        loadPackageTests(matchingPkg.id, form.buyer, form.styleNo, form.sampleType);
                      }
                    }
                  }}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0F3557]"
                >
                  {LAB_REFERENCE_OPTIONS.labs.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Buyer *">
                <select
                  value={form.buyer}
                  onChange={(e) => {
                    const nextBuyer = e.target.value;
                    setForm({ ...form, buyer: nextBuyer });
                    if (selectedPkgId) {
                      loadPackageTests(selectedPkgId, nextBuyer, form.styleNo, form.sampleType);
                    }
                  }}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0F3557]"
                >
                  {LAB_REFERENCE_OPTIONS.buyers.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Style No *">
                <input
                  type="text"
                  value={form.styleNo}
                  onChange={(e) => setForm({ ...form, styleNo: e.target.value })}
                  placeholder="e.g. A3940-0157"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#0F3557]"
                />
              </FormRow>

              <FormRow label="Legal Company *">
                <select
                  value={form.legalCompany}
                  onChange={(e) => setForm({ ...form, legalCompany: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0F3557]"
                >
                  {LAB_REFERENCE_OPTIONS.legalCompanies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Attention To *">
                <input
                  type="text"
                  value={form.attentionTo}
                  onChange={(e) => setForm({ ...form, attentionTo: e.target.value })}
                  placeholder="e.g. Mr. Wahidur Rahaman"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#0F3557]"
                />
              </FormRow>

              <FormRow label="Color/Color Code *">
                <input
                  type="text"
                  value={form.colorCode}
                  onChange={(e) => setForm({ ...form, colorCode: e.target.value })}
                  placeholder="e.g. WAYFARER / INDIGO RINSE"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#0F3557]"
                />
              </FormRow>

              <FormRow label="Season *">
                <select
                  value={form.season}
                  onChange={(e) => setForm({ ...form, season: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.seasons.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Division *">
                <select
                  value={form.division}
                  onChange={(e) => setForm({ ...form, division: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.divisions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Sample Type *">
                <select
                  value={form.sampleType}
                  onChange={(e) => setForm({ ...form, sampleType: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.sampleTypes.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Sample Description">
                <textarea
                  rows={2}
                  value={form.sampleDescription}
                  onChange={(e) => setForm({ ...form, sampleDescription: e.target.value })}
                  placeholder="e.g. 726 HR FLARE"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#0F3557]"
                />
              </FormRow>

              <FormRow label="Fabric Supplier *">
                <input
                  type="text"
                  value={form.fabricSupplier}
                  onChange={(e) => setForm({ ...form, fabricSupplier: e.target.value })}
                  placeholder="e.g. XINGTAI H&J TEXTILE"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#0F3557]"
                />
              </FormRow>

              <FormRow label="Fabric Ref *">
                <input
                  type="text"
                  value={form.fabricRef}
                  onChange={(e) => setForm({ ...form, fabricRef: e.target.value })}
                  placeholder="e.g. SZ08-1"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#0F3557]"
                />
              </FormRow>

              <FormRow label="Report Delivery Type *">
                <select
                  value={form.reportDeliveryType}
                  onChange={(e) => setForm({ ...form, reportDeliveryType: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.reportDeliveryTypes.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Shuttle/Express Reason">
                <select
                  value={form.shuttleReason}
                  onChange={(e) => setForm({ ...form, shuttleReason: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.shuttleReasons.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="No Of Sample *">
                <input
                  type="number"
                  min={1}
                  value={form.noOfSample}
                  onChange={(e) => setForm({ ...form, noOfSample: Number(e.target.value) })}
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded"
                />
              </FormRow>

              <FormRow label="End Use">
                <input
                  type="text"
                  value={form.endUse}
                  onChange={(e) => setForm({ ...form, endUse: e.target.value })}
                  placeholder="Garment"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>

              <FormRow label="Performance Code">
                <input
                  type="text"
                  value={form.performanceCode}
                  onChange={(e) => setForm({ ...form, performanceCode: e.target.value })}
                  placeholder="PILOT"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>
            </div>

            {/* RIGHT COLUMN */}
            <div className="space-y-3.5">
              <FormRow label="Department *">
                <select
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Authorized By">
                <input
                  type="text"
                  value={form.authorizedBy}
                  onChange={(e) => setForm({ ...form, authorizedBy: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>

              <FormRow label="Return Type">
                <select
                  value={form.returnType}
                  onChange={(e) => setForm({ ...form, returnType: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.returnTypes.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Request Number">
                <input
                  type="text"
                  readOnly
                  value={form.requestNo}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-slate-50 text-slate-600 border border-slate-200 rounded"
                />
              </FormRow>

              <FormRow label="Garment Finish Details">
                <textarea
                  rows={2}
                  value={form.garmentFinishDetails}
                  onChange={(e) => setForm({ ...form, garmentFinishDetails: e.target.value })}
                  placeholder="WH+HS+ENZ+BLCH+NEUTRA..."
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>

              <FormRow label="Fabric Finish Details">
                <textarea
                  rows={2}
                  value={form.fabricFinishDetails}
                  onChange={(e) => setForm({ ...form, fabricFinishDetails: e.target.value })}
                  placeholder="Sanforized, Enzyme Wash..."
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>

              <FormRow label="Country Of Origin">
                <select
                  value={form.countryOfOrigin}
                  onChange={(e) => setForm({ ...form, countryOfOrigin: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.countries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Country Of Destination">
                <select
                  value={form.countryOfDestination}
                  onChange={(e) => setForm({ ...form, countryOfDestination: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.countries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Fabric Purchase Weight *">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.fabricPurchaseWeight}
                    onChange={(e) =>
                      setForm({ ...form, fabricPurchaseWeight: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded"
                  />
                  <select
                    value={form.fabricPurchaseWeightUom}
                    onChange={(e) => setForm({ ...form, fabricPurchaseWeightUom: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                  >
                    {LAB_REFERENCE_OPTIONS.weightUoms.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </FormRow>

              <FormRow label="Production Stage *">
                <select
                  value={form.productionStage}
                  onChange={(e) => setForm({ ...form, productionStage: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.productionStages.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </select>
              </FormRow>

              <FormRow label="Fibre Content *">
                <input
                  type="text"
                  value={form.fibreContent}
                  onChange={(e) => setForm({ ...form, fibreContent: e.target.value })}
                  placeholder="56% COTTON, 29% POLYESTER, 12% VISCOSE, 3% ELASTANE"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>

              <FormRow label="Print/Acc Supplier">
                <input
                  type="text"
                  value={form.printAccSupplier}
                  onChange={(e) => setForm({ ...form, printAccSupplier: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>

              <FormRow label="Is Customer Requirement?">
                <div className="flex items-center gap-5 py-1 text-sm">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={form.isCustomerRequirement}
                      onChange={() => setForm({ ...form, isCustomerRequirement: true })}
                    />
                    Yes
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={!form.isCustomerRequirement}
                      onChange={() => setForm({ ...form, isCustomerRequirement: false })}
                    />
                    No
                  </label>
                </div>
              </FormRow>

              <FormRow label="Is RSL?">
                <div className="flex items-center gap-5 py-1 text-sm">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={form.isRsl}
                      onChange={() => setForm({ ...form, isRsl: true })}
                    />
                    Yes
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={!form.isRsl}
                      onChange={() => setForm({ ...form, isRsl: false })}
                    />
                    No
                  </label>
                </div>
              </FormRow>

              <FormRow label="Expected Date *">
                <div>
                  <input
                    type="date"
                    value={form.expectedDate}
                    onChange={(e) => setForm({ ...form, expectedDate: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded"
                  />
                  {isExpectedDateInPast && (
                    <p className="text-xs text-amber-700 mt-1">
                      Warning: Expected date is earlier than today. Override allowed with business remarks.
                    </p>
                  )}
                </div>
              </FormRow>

              <FormRow label="Special Category/Remarks">
                <textarea
                  rows={2}
                  value={form.specialRemarks}
                  onChange={(e) => setForm({ ...form, specialRemarks: e.target.value })}
                  placeholder="Enter details"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const err = validateStep1();
                if (err) {
                  setErrorMsg(err);
                } else {
                  setErrorMsg(null);
                  setStep(2);
                }
              }}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772]"
            >
              Continue to Package &amp; Tests
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 02 / 02: ITEM & TEST DETAILS */}
      {step === 2 && (
        <div className="p-6 space-y-6">
          {/* Package Selector Bar */}
          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                  Test Package *
                </label>
                <select
                  value={selectedPkgId}
                  onChange={(e) => handleSelectPackage(e.target.value)}
                  className="px-3 py-1.5 text-sm font-medium bg-white border border-slate-300 rounded-md min-w-[220px]"
                >
                  <optgroup label="Internal Lab Categories (Kenpark Lab)">
                    {packages
                      .filter((p) => p.active && (p.labScope || 'Internal') !== 'External')
                      .sort((a, b) => a.code.localeCompare(b.code))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.name}
                        </option>
                      ))}
                  </optgroup>
                  {packages.some((p) => p.active && p.labScope === 'External') && (
                    <optgroup label="External Lab Mandatory Categories">
                      {packages
                        .filter((p) => p.active && p.labScope === 'External')
                        .sort((a, b) => a.code.localeCompare(b.code))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code} — {p.name}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                    {packages
                      .filter((p) => p.active && (p.labScope || 'Internal') !== 'External')
                      .sort((a, b) => a.code.localeCompare(b.code))
                      .map((p) => {
                        const isSel = p.id === selectedPkgId;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectPackage(p.id)}
                            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                              isSel
                                ? 'bg-[#0F3557] text-white'
                                : 'text-slate-700 hover:bg-white/80'
                            }`}
                          >
                            {p.code}
                            {isSel ? ' selected' : ''}
                          </button>
                        );
                      })}
                  </div>

                  {packages.some((p) => p.active && p.labScope === 'External') && (
                    <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                      {packages
                        .filter((p) => p.active && p.labScope === 'External')
                        .sort((a, b) => a.code.localeCompare(b.code))
                        .map((p) => {
                          const isSel = p.id === selectedPkgId;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleSelectPackage(p.id)}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                                isSel
                                  ? 'bg-[#0F3557] text-white'
                                  : 'text-slate-700 hover:bg-white/80'
                              }`}
                            >
                              {p.code}
                            </button>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-xs text-slate-500">
                Mapped tests load from Test Package Master + active Test Master versions
              </div>
            </div>

            {activePkg?.frequencyNote && (
              <div className="text-xs text-[#0F3557] bg-sky-50 border border-sky-200/80 rounded px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-semibold">
                    {activePkg.labScope === 'External' ? 'External Lab Policy:' : 'Lab Frequency:'}
                  </span>{' '}
                  {activePkg.frequencyNote}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  Selected Lab: {form.labName}
                </span>
              </div>
            )}
          </div>

          {/* Buyer / Package Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900">Buyer / Brand: {form.buyer}</span>
              <span>|</span>
              <span>
                Package: {activePkg?.code || 'Custom'} ({activePkg?.labScope || 'Internal'})
              </span>
              <span>|</span>
              <span className="font-mono">
                {rows.length - brandSpecificCount} general/conditional + {brandSpecificCount} brand-specific tests loaded
              </span>
            </div>

            {/* Add individual test override */}
            <div className="flex items-center gap-2">
              <select
                value={addCustomTestId}
                onChange={(e) => setAddCustomTestId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="">+ Add additional test from Master...</option>
                {definitions
                  .filter((d) => d.active)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.methodRef}) — ${d.unitPrice.toFixed(2)}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!addCustomTestId}
                onClick={handleAddCustomTest}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* Consolidated Item & Test Grid */}
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0F3557] text-white">
                    <th className="py-2.5 px-2.5 w-8">#</th>
                    <th className="py-2.5 px-2.5">Item</th>
                    <th className="py-2.5 px-2.5">Description</th>
                    <th className="py-2.5 px-2.5 w-16 text-right">Qty</th>
                    <th className="py-2.5 px-2.5 w-16">UOM</th>
                    <th className="py-2.5 px-2.5 min-w-[210px]">Test Name &amp; Method</th>
                    <th className="py-2.5 px-2.5 text-right">Unit Price ($)</th>
                    <th className="py-2.5 px-2.5 w-16 text-right">Test Qty</th>
                    <th className="py-2.5 px-2.5 text-right">Total ($)</th>
                    <th className="py-2.5 px-2.5 text-right">Lead Time</th>
                    <th className="py-2.5 px-2.5">Remarks</th>
                    <th className="py-2.5 px-2.5 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rows.map((r, idx) => (
                    <tr key={r.key} className="hover:bg-slate-50/70">
                      <td className="py-2 px-2.5 font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={r.itemLabel}
                          onChange={(e) => {
                            const next = [...rows];
                            next[idx] = { ...r, itemLabel: e.target.value };
                            setRows(next);
                          }}
                          className="w-32 px-2 py-1 border border-slate-200 rounded bg-white"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={r.description}
                          onChange={(e) => {
                            const next = [...rows];
                            next[idx] = { ...r, description: e.target.value };
                            setRows(next);
                          }}
                          className="w-28 px-2 py-1 border border-slate-200 rounded bg-white"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <input
                          type="number"
                          min={1}
                          value={r.quantity}
                          onChange={(e) => {
                            const next = [...rows];
                            next[idx] = { ...r, quantity: Math.max(1, Number(e.target.value) || 1) };
                            setRows(next);
                          }}
                          className="w-14 px-1.5 py-1 text-right font-mono border border-slate-200 rounded"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <select
                          value={r.uom}
                          onChange={(e) => {
                            const next = [...rows];
                            next[idx] = { ...r, uom: e.target.value };
                            setRows(next);
                          }}
                          className="px-1.5 py-1 border border-slate-200 rounded bg-white"
                        >
                          <option value="PCS">PCS</option>
                          <option value="MTR">MTR</option>
                          <option value="YDS">YDS</option>
                        </select>
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="font-semibold text-slate-900">{r.definition.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {r.scopeLabel} · <span className="font-mono">{r.definition.methodRef}</span>
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        ${r.unitPrice.toFixed(2)}
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={r.testQty}
                          onChange={(e) => {
                            const next = [...rows];
                            next[idx] = { ...r, testQty: Math.max(1, Number(e.target.value) || 1) };
                            setRows(next);
                          }}
                          className="w-14 px-1.5 py-1 text-right font-mono border border-slate-200 rounded"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        ${(r.unitPrice * r.testQty).toFixed(2)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                        {r.leadTimeDays} Day
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={r.remarks}
                          onChange={(e) => {
                            const next = [...rows];
                            next[idx] = { ...r, remarks: e.target.value };
                            setRows(next);
                          }}
                          className="w-40 px-2 py-1 border border-slate-200 rounded bg-white"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-red-600"
                          title="Remove test"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={12} className="py-8 text-center text-slate-400">
                        No tests loaded. Select a G1/G2/G3 package or add tests from the Test Master.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Other Tests & Care Instructions */}
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <div className="bg-sky-50/70 border-b border-slate-200 px-4 py-2 text-xs font-semibold text-[#0F3557]">
              Other Tests &amp; Care Instructions
            </div>
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3">
              <FormRow label="Other Tests">
                <input
                  type="text"
                  value={form.otherTests}
                  onChange={(e) => setForm({ ...form, otherTests: e.target.value })}
                  placeholder="Optional unlisted test notes"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>
              <FormRow label="Dry">
                <input
                  type="text"
                  value={form.dry}
                  onChange={(e) => setForm({ ...form, dry: e.target.value })}
                  placeholder="e.g. Tumble dry medium"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>
              <FormRow label="Wash">
                <input
                  type="text"
                  value={form.wash}
                  onChange={(e) => setForm({ ...form, wash: e.target.value })}
                  placeholder="e.g. Machine wash 40C inside out"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>
              <FormRow label="Dry Clean">
                <input
                  type="text"
                  value={form.dryClean}
                  onChange={(e) => setForm({ ...form, dryClean: e.target.value })}
                  placeholder="e.g. Do not dry clean"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>
              <FormRow label="Iron">
                <input
                  type="text"
                  value={form.iron}
                  onChange={(e) => setForm({ ...form, iron: e.target.value })}
                  placeholder="e.g. Warm iron"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>
              <FormRow label="Bleach">
                <input
                  type="text"
                  value={form.bleach}
                  onChange={(e) => setForm({ ...form, bleach: e.target.value })}
                  placeholder="e.g. Do not bleach"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                />
              </FormRow>
              <div className="md:col-span-2">
                <FormRow label="Care Instruction">
                  <input
                    type="text"
                    value={form.careInstruction}
                    onChange={(e) => setForm({ ...form, careInstruction: e.target.value })}
                    placeholder="Full care label instructions"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                  />
                </FormRow>
              </div>
            </div>
          </div>

          {/* Footer Total Cost & Actions */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Requisition Info
              </button>
              <div className="bg-sky-50 border border-sky-200 px-4 py-2 rounded-md flex items-center gap-3">
                <span className="text-xs font-semibold text-slate-700">Total Cost ($):</span>
                <span className="text-base font-bold font-mono tabular-nums text-[#0F3557]">
                  ${totalCost.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => handlePersist('Draft')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handlePersist('Submitted')}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] disabled:opacity-50"
              >
                {saving ? <Check className="w-3.5 h-3.5 animate-pulse" /> : <Send className="w-3.5 h-3.5" />}
                Submit &amp; Snapshot Tests
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function FormRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
      <label className="sm:col-span-5 text-xs font-medium text-slate-700 pt-1.5">{label}</label>
      <div className="sm:col-span-7">{children}</div>
    </div>
  );
}
