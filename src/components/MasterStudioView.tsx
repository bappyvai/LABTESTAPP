import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  Layers,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  CriteriaOperator,
  CriteriaProfile,
  PackageTestItem,
  ParameterDataType,
  ParameterEntryValue,
  ReportLayoutStyle,
  TestDefinition,
  TestPackage,
  TestParameterDef,
  UserProfile,
} from '../types/lab';
import { LAB_REFERENCE_OPTIONS } from '../data/seedCatalog';
import {
  makeSafeId,
  saveTestDefinition,
  saveTestPackage,
  syncMasterCatalogFromSpec,
} from '../lib/firestoreService';
import { DynamicParameterForm } from './DynamicParameterForm';

interface MasterStudioViewProps {
  definitions: TestDefinition[];
  packages: TestPackage[];
  user: UserProfile;
  canEdit: boolean;
  onRefresh: () => Promise<void>;
}

const PARAMETER_TYPES: { value: ParameterDataType; label: string }[] = [
  { value: 'grade', label: 'Gray Scale Grade (1.0 - 5.0)' },
  { value: 'numeric', label: 'Numeric Integer (e.g. gm)' },
  { value: 'decimal', label: 'Decimal Numeric (e.g. kg, pH)' },
  { value: 'signed_tolerance', label: 'Signed Tolerance (± Inch / %)' },
  { value: 'percent', label: 'Direct Percentage (%)' },
  { value: 'percent_dimensional', label: 'Dimensional Formula ((After-Before)/Before×100)' },
  { value: 'dual_unit_weight', label: 'Dual-Unit Weight (gsm → oz/yd²)' },
  { value: 'pocket_slippage', label: 'Pocket Slippage & Ultimate Strength' },
  { value: 'observation', label: 'Observation Checklist (Acceptable/Not Acceptable)' },
  { value: 'qualitative', label: 'Qualitative Spot (Negative/Positive)' },
  { value: 'text', label: 'Free Text' },
];

const OPERATORS: { value: CriteriaOperator; label: string }[] = [
  { value: 'gte', label: 'Greater or Equal (≥ Min)' },
  { value: 'lte', label: 'Less or Equal (≤ Max)' },
  { value: 'betweenInclusive', label: 'Between Inclusive (Min - Max)' },
  { value: 'absLte', label: 'Symmetric Tolerance (± MaxAbs)' },
  { value: 'allowedGrades', label: 'Minimum Gray Scale Grade (≥)' },
  { value: 'equals', label: 'Exact Match (e.g. Negative)' },
  { value: 'allAcceptable', label: 'All Acceptable' },
  { value: 'dataOnly', label: 'Data / Info Only (No Pass/Fail)' },
];

const CATEGORIES = [
  'Color Fastness',
  'Physical & Strength',
  'Appearance & Dimensional',
  'Chemical & Analytical',
  'Fabric Construction',
  'Safety & RSL',
];

export const MasterStudioView: React.FC<MasterStudioViewProps> = ({
  definitions,
  packages,
  user,
  canEdit,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'tests' | 'packages'>('tests');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Test Editor State
  const [editingDef, setEditingDef] = useState<Omit<TestDefinition, 'createdAt' | 'updatedAt'> | null>(
    null
  );
  const [isNewDef, setIsNewDef] = useState(false);
  const [editorSubTab, setEditorSubTab] = useState<'schema' | 'criteria' | 'preview'>('schema');
  const [previewBuyer, setPreviewBuyer] = useState("Levi's");
  const [previewValues, setPreviewValues] = useState<Record<string, ParameterEntryValue>>({});
  const [previewRemarks, setPreviewRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Package Editor State
  const [editingPkg, setEditingPkg] = useState<Omit<TestPackage, 'createdAt' | 'updatedAt'> | null>(
    null
  );
  const [isNewPkg, setIsNewPkg] = useState(false);
  const [pkgPreviewBuyer, setPkgPreviewBuyer] = useState('American Eagle');
  const [syncingCatalog, setSyncingCatalog] = useState(false);

  const handleSyncOfficialCatalog = async () => {
    if (!canEdit || syncingCatalog) return;
    setSyncingCatalog(true);
    setFeedback(null);
    try {
      const res = await syncMasterCatalogFromSpec(user);
      await onRefresh();
      setFeedback(
        `Synced ${res.definitionsCount} Test Templates and ${res.packagesCount} official Packages (G1/G2/G3 Internal Kenpark Lab + G1-EXT/G2-EXT/G3-EXT External Lab). Existing requests were not modified.`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to sync official package catalog.');
    } finally {
      setSyncingCatalog(false);
    }
  };

  const getItemBrands = (item: PackageTestItem): string[] => {
    if (item.brandNames && item.brandNames.length > 0) return item.brandNames;
    if (item.brandName) return [item.brandName];
    return [];
  };

  const internalPackages = useMemo(
    () =>
      packages
        .filter((p) => (p.labScope || 'Internal') !== 'External')
        .sort((a, b) => a.code.localeCompare(b.code)),
    [packages]
  );

  const externalPackages = useMemo(
    () =>
      packages
        .filter((p) => p.labScope === 'External')
        .sort((a, b) => a.code.localeCompare(b.code)),
    [packages]
  );

  const filteredDefs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return definitions.filter((d) => {
      if (categoryFilter !== 'All' && d.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        d.methodRef.toLowerCase().includes(q)
      );
    });
  }, [definitions, search, categoryFilter]);

  const startNewTest = () => {
    setIsNewDef(true);
    setEditorSubTab('schema');
    setPreviewValues({});
    setPreviewRemarks('');
    setEditingDef({
      id: makeSafeId('td'),
      code: '',
      name: '',
      category: 'Physical & Strength',
      methodRef: '',
      version: 1,
      publishStatus: 'Draft',
      equipment: '',
      methodNotes: '',
      remarksLegend: '',
      unitPrice: 8.0,
      leadTimeDays: 4,
      reportLayout: 'standard_table',
      active: true,
      createdBy: user.uid,
      parameters: [
        {
          key: 'reading_1',
          label: 'Primary Measurement',
          sampleCondition: 'As received',
          dataType: 'decimal',
          unit: 'kg',
          required: true,
          precision: 1,
          repeatCount: 1,
          aggregate: 'none',
          order: 1,
        },
      ],
      criteriaProfiles: [
        {
          profileId: makeSafeId('cp'),
          name: 'Default Standard',
          buyer: 'DEFAULT',
          version: 1,
          effectiveFrom: new Date().toISOString().slice(0, 10),
          approvalStatus: 'Approved',
          rules: [
            {
              parameterKey: 'reading_1',
              operator: 'gte',
              min: 15,
              displayRequirement: '15.0 kg',
            },
          ],
        },
      ],
    });
  };

  const openEditTest = (def: TestDefinition, bumpVersion = false) => {
    const { createdAt: _c, updatedAt: _u, ...clean } = def;
    setIsNewDef(false);
    setEditorSubTab('schema');
    setPreviewValues({});
    setPreviewRemarks('');
    setEditingDef({
      ...clean,
      version: bumpVersion ? clean.version + 1 : clean.version,
      publishStatus: bumpVersion ? 'Draft' : clean.publishStatus,
      parameters: clean.parameters.map((p) => ({ ...p })),
      criteriaProfiles: clean.criteriaProfiles.map((cp) => ({
        ...cp,
        rules: cp.rules.map((r) => ({ ...r })),
      })),
    });
  };

  const handleSaveTest = async (publishNow: boolean) => {
    if (!editingDef) return;
    if (!editingDef.code.trim() || !editingDef.name.trim() || !editingDef.methodRef.trim()) {
      setFeedback('Test Code, Test Name, and Method Reference are required.');
      return;
    }
    if (editingDef.parameters.length === 0) {
      setFeedback('Add at least one measurement parameter before saving.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        ...editingDef,
        code: editingDef.code.trim().toUpperCase(),
        publishStatus: publishNow ? ('Published' as const) : editingDef.publishStatus,
      };
      await saveTestDefinition(payload, isNewDef, user);
      await onRefresh();
      setFeedback(
        publishNow
          ? `Published ${payload.code} (v${payload.version}). Active packages and new requests will snapshot this version.`
          : `Saved ${payload.code} (v${payload.version}).`
      );
      setEditingDef(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to save test template.');
    } finally {
      setSaving(false);
    }
  };

  const addParameterRow = () => {
    if (!editingDef) return;
    const nextIdx = editingDef.parameters.length + 1;
    const newParam: TestParameterDef = {
      key: `param_${nextIdx}`,
      label: `Parameter ${nextIdx}`,
      sampleCondition: 'As received',
      dataType: 'decimal',
      unit: '',
      required: true,
      precision: 1,
      repeatCount: 1,
      aggregate: 'none',
      order: nextIdx,
    };
    setEditingDef({
      ...editingDef,
      parameters: [...editingDef.parameters, newParam],
    });
  };

  const updateParameter = (idx: number, patch: Partial<TestParameterDef>) => {
    if (!editingDef) return;
    const next = editingDef.parameters.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    setEditingDef({ ...editingDef, parameters: next });
  };

  const removeParameter = (idx: number) => {
    if (!editingDef || editingDef.parameters.length <= 1) return;
    setEditingDef({
      ...editingDef,
      parameters: editingDef.parameters.filter((_, i) => i !== idx),
    });
  };

  const addCriteriaProfile = () => {
    if (!editingDef) return;
    const newProfile: CriteriaProfile = {
      profileId: makeSafeId('cp'),
      name: 'Customer-Specific Criterion',
      buyer: "Levi's",
      version: 1,
      effectiveFrom: new Date().toISOString().slice(0, 10),
      approvalStatus: 'Approved',
      rules: editingDef.parameters.map((p) => ({
        parameterKey: p.key,
        operator: p.dataType === 'grade' ? 'allowedGrades' : 'gte',
        min: p.dataType === 'grade' ? 3.5 : 15,
        displayRequirement: p.dataType === 'grade' ? '3.5' : `15 ${p.unit || ''}`.trim(),
      })),
    };
    setEditingDef({
      ...editingDef,
      criteriaProfiles: [...editingDef.criteriaProfiles, newProfile],
    });
  };

  // Package Master handlers
  const startNewPackage = () => {
    setIsNewPkg(true);
    setEditingPkg({
      id: makeSafeId('pkg'),
      code: '',
      name: '',
      version: 1,
      effectiveFrom: new Date().toISOString().slice(0, 10),
      effectiveTo: '2027-12-31',
      status: 'Active',
      labScope: 'Internal',
      frequencyNote: 'Kenpark Lab — Every 2000 pcs after development (color-wise)',
      description: '',
      active: true,
      createdBy: user.uid,
      items: [],
    });
  };

  const openEditPackage = (pkg: TestPackage) => {
    const { createdAt: _c, updatedAt: _u, ...clean } = pkg;
    setIsNewPkg(false);
    setEditingPkg({
      ...clean,
      items: clean.items.map((it) => ({ ...it })),
    });
  };

  const handleSavePackage = async () => {
    if (!editingPkg) return;
    if (!editingPkg.code.trim() || !editingPkg.name.trim()) {
      setFeedback('Package Code and Name are required.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await saveTestPackage(
        {
          ...editingPkg,
          code: editingPkg.code.trim().toUpperCase(),
        },
        isNewPkg,
        user
      );
      await onRefresh();
      setFeedback(`Saved package ${editingPkg.code} (v${editingPkg.version}).`);
      setEditingPkg(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to save package.');
    } finally {
      setSaving(false);
    }
  };

  const togglePackageTest = (def: TestDefinition) => {
    if (!editingPkg) return;
    const exists = editingPkg.items.some((it) => it.testId === def.id);
    if (exists) {
      setEditingPkg({
        ...editingPkg,
        items: editingPkg.items
          .filter((it) => it.testId !== def.id)
          .map((it, idx) => ({ ...it, displayOrder: idx + 1 })),
      });
    } else {
      const nextItem: PackageTestItem = {
        testId: def.id,
        testCode: def.code,
        testName: def.name,
        displayOrder: editingPkg.items.length + 1,
        required: true,
        scopeType: 'All',
        defaultUom: 'PCS',
      };
      setEditingPkg({
        ...editingPkg,
        items: [...editingPkg.items, nextItem],
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold font-display text-slate-900">
            Unified Test Master &amp; Package Studio
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure versioned garment test templates, measurement systems, buyer criteria rules, and G1/G2/G3 packages without code changes.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setActiveTab('tests');
                setEditingPkg(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'tests'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Test Templates ({definitions.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('packages');
                setEditingDef(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'packages'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Test Packages ({packages.length})
            </button>
          </div>

          {canEdit && !editingDef && !editingPkg && (
            <button
              type="button"
              disabled={syncingCatalog}
              onClick={handleSyncOfficialCatalog}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingCatalog ? 'animate-spin' : ''}`} />
              {syncingCatalog ? 'Syncing Catalog...' : 'Sync Official G1/G2/G3 Package Data'}
            </button>
          )}

          {canEdit && activeTab === 'tests' && !editingDef && (
            <button
              type="button"
              onClick={startNewTest}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F3557] text-white text-xs font-semibold rounded-md hover:bg-[#164772] transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Test Template
            </button>
          )}

          {canEdit && activeTab === 'packages' && !editingPkg && (
            <button
              type="button"
              onClick={startNewPackage}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F3557] text-white text-xs font-semibold rounded-md hover:bg-[#164772] transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Package
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="bg-sky-50 border border-sky-200 text-sky-900 px-4 py-2.5 rounded-md text-sm flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-sky-700 hover:underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: TEST MASTER */}
      {activeTab === 'tests' && !editingDef && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search test code, name, or ISO/ASTM/AATCC method..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F3557]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {['All', ...CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Code / Test Name</th>
                    <th className="py-2.5 px-4">Method Reference</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4 text-right">Params</th>
                    <th className="py-2.5 px-4 text-right">Criteria</th>
                    <th className="py-2.5 px-4 text-right">Unit Price</th>
                    <th className="py-2.5 px-4 text-right">Version</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredDefs.map((def) => (
                    <tr key={def.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{def.name}</div>
                        <div className="text-xs text-slate-500 font-mono mt-0.5">
                          {def.code} · {def.reportLayout.replace('_', ' ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-mono text-xs">
                        {def.methodRef}
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs">{def.category}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {def.parameters.length}
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-slate-600">
                        {def.criteriaProfiles.map((c) => c.buyer).join(', ') || 'None'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        ${def.unitPrice.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-mono text-slate-600">
                        v{def.version} · {def.publishStatus}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditTest(def, false)}
                            className="text-xs font-medium text-[#0F3557] hover:underline"
                          >
                            {canEdit ? 'Configure' : 'Inspect'}
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditTest(def, true)}
                              title="Clone into next version"
                              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              v{def.version + 1}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TEST TEMPLATE BUILDER */}
      {activeTab === 'tests' && editingDef && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold font-display text-slate-900">
                {isNewDef ? 'Create Metadata-Driven Test Template' : `Configure: ${editingDef.name}`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Version v{editingDef.version} · Status: {editingDef.publishStatus} · Historical requests retain their submitted snapshot.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingDef(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Back to Library
              </button>
              {canEdit && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveTest(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveTest(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Publish Template
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="px-5 pt-4 border-b border-slate-200 flex items-center gap-6 text-sm">
            {[
              { id: 'schema', label: '1. Metadata & Parameters', icon: Sliders },
              { id: 'criteria', label: '2. Buyer Criteria Rules', icon: Layers },
              { id: 'preview', label: '3. Live Dynamic Form Preview', icon: Eye },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEditorSubTab(t.id as 'schema' | 'criteria' | 'preview')}
                  className={`pb-3 inline-flex items-center gap-1.5 font-medium border-b-2 transition-colors ${
                    editorSubTab === t.id
                      ? 'border-[#0F3557] text-[#0F3557]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="p-5 space-y-6">
            {editorSubTab === 'schema' && (
              <>
                {/* Core Metadata */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Test Code *
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={editingDef.code}
                      onChange={(e) => setEditingDef({ ...editingDef, code: e.target.value })}
                      placeholder="e.g. TEAR_STR"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0F3557]"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Test Name *
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={editingDef.name}
                      onChange={(e) => setEditingDef({ ...editingDef, name: e.target.value })}
                      placeholder="e.g. Tear Strength"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0F3557]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Category *
                    </label>
                    <select
                      disabled={!canEdit}
                      value={editingDef.category}
                      onChange={(e) => setEditingDef({ ...editingDef, category: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0F3557]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Method Reference *
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={editingDef.methodRef}
                      onChange={(e) => setEditingDef({ ...editingDef, methodRef: e.target.value })}
                      placeholder="e.g. ASTM D1424"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0F3557]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Equipment / Instrument
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={editingDef.equipment || ''}
                      onChange={(e) => setEditingDef({ ...editingDef, equipment: e.target.value })}
                      placeholder="e.g. Elmatear Digital Tear Tester"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0F3557]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Unit Price ($) / Lead Time (Days)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        step="0.25"
                        disabled={!canEdit}
                        value={editingDef.unitPrice}
                        onChange={(e) =>
                          setEditingDef({ ...editingDef, unitPrice: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-md"
                      />
                      <input
                        type="number"
                        disabled={!canEdit}
                        value={editingDef.leadTimeDays}
                        onChange={(e) =>
                          setEditingDef({
                            ...editingDef,
                            leadTimeDays: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      PDF Report Table Layout
                    </label>
                    <select
                      disabled={!canEdit}
                      value={editingDef.reportLayout}
                      onChange={(e) =>
                        setEditingDef({
                          ...editingDef,
                          reportLayout: e.target.value as ReportLayoutStyle,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                    >
                      <option value="standard_table">Standard 4-Column Table</option>
                      <option value="matrix_condition">Grouped Condition Matrix (Warp/Weft/Seams)</option>
                      <option value="checklist_observations">Observation Checklist (After Wash)</option>
                      <option value="dual_unit_info">Dual-Unit Weight (gsm + oz/yd²)</option>
                      <option value="pocket_slippage">Pocket Slippage + Ultimate Load</option>
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Washing / Extraction Method Notes
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={editingDef.methodNotes || ''}
                      onChange={(e) => setEditingDef({ ...editingDef, methodNotes: e.target.value })}
                      placeholder="e.g. Washing method: ISO 6330:2021, machine wash 4N 40C X 3..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Report Legend / Abbreviations Footnote
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={editingDef.remarksLegend || ''}
                      onChange={(e) =>
                        setEditingDef({ ...editingDef, remarksLegend: e.target.value })
                      }
                      placeholder="e.g. STB - Sewing Thread Breakage, FRS - Fabric Rupture at Seam"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                {/* Parameters Builder */}
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Measurement Parameters Schema ({editingDef.parameters.length})
                      </h3>
                      <p className="text-xs text-slate-500">
                        Define each specimen, direction, measurement widget, unit, repeat readings, and failure modes.
                      </p>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={addParameterRow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F3557] bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Parameter
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {editingDef.parameters.map((p, idx) => (
                      <div
                        key={idx}
                        className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50 grid grid-cols-1 md:grid-cols-6 gap-3"
                      >
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Key (unique)
                          </label>
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={p.key}
                            onChange={(e) =>
                              updateParameter(idx, {
                                key: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_'),
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Parameter Label
                          </label>
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={p.label}
                            onChange={(e) => updateParameter(idx, { label: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Measurement System / Type
                          </label>
                          <select
                            disabled={!canEdit}
                            value={p.dataType}
                            onChange={(e) =>
                              updateParameter(idx, {
                                dataType: e.target.value as ParameterDataType,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                          >
                            {PARAMETER_TYPES.map((pt) => (
                              <option key={pt.value} value={pt.value}>
                                {pt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-end justify-end">
                          {canEdit && editingDef.parameters.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeParameter(idx)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                              title="Remove parameter"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Sample Condition Group
                          </label>
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={p.sampleCondition || ''}
                            onChange={(e) =>
                              updateParameter(idx, { sampleCondition: e.target.value })
                            }
                            placeholder="e.g. As received / After 3HL"
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Sub-Label (Direction)
                          </label>
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={p.subLabel || ''}
                            onChange={(e) => updateParameter(idx, { subLabel: e.target.value })}
                            placeholder="e.g. Warp / Dry"
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Unit &amp; Decimals
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              disabled={!canEdit}
                              value={p.unit || ''}
                              onChange={(e) => updateParameter(idx, { unit: e.target.value })}
                              placeholder="kg/gm"
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                            />
                            <input
                              type="number"
                              min={0}
                              max={4}
                              disabled={!canEdit}
                              value={p.precision ?? 1}
                              onChange={(e) =>
                                updateParameter(idx, { precision: Number(e.target.value) || 0 })
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Repeats (Avg)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={5}
                            disabled={!canEdit}
                            value={p.repeatCount ?? 1}
                            onChange={(e) => {
                              const rc = Math.max(1, Math.min(5, Number(e.target.value) || 1));
                              updateParameter(idx, {
                                repeatCount: rc,
                                aggregate: rc > 1 ? 'average' : 'none',
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Failure Modes (CSV)
                          </label>
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={(p.failureModeOptions || []).join(',')}
                            onChange={(e) =>
                              updateParameter(idx, {
                                failureModeOptions: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder="FRS,STB,FR"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {editorSubTab === 'criteria' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Buyer &amp; Default Acceptance Criteria Profiles
                    </h3>
                    <p className="text-xs text-slate-500">
                      Precedence: Approved Customer-Specific rule overrides Approved DEFAULT rule. If no approved rule exists, outcome is Not Evaluated (never auto-Pass).
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={addCriteriaProfile}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F3557] bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Buyer Profile
                    </button>
                  )}
                </div>

                {editingDef.criteriaProfiles.map((cp, cpIdx) => (
                  <div
                    key={cp.profileId}
                    className="border border-slate-200 rounded-md p-4 space-y-3 bg-slate-50/40"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Profile Name
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={cp.name}
                          onChange={(e) => {
                            const next = [...editingDef.criteriaProfiles];
                            next[cpIdx] = { ...cp, name: e.target.value };
                            setEditingDef({ ...editingDef, criteriaProfiles: next });
                          }}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Buyer Scope
                        </label>
                        <select
                          disabled={!canEdit}
                          value={cp.buyer}
                          onChange={(e) => {
                            const next = [...editingDef.criteriaProfiles];
                            next[cpIdx] = { ...cp, buyer: e.target.value };
                            setEditingDef({ ...editingDef, criteriaProfiles: next });
                          }}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        >
                          <option value="DEFAULT">DEFAULT (All Buyers)</option>
                          {LAB_REFERENCE_OPTIONS.buyers.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Approval Status
                        </label>
                        <select
                          disabled={!canEdit}
                          value={cp.approvalStatus}
                          onChange={(e) => {
                            const next = [...editingDef.criteriaProfiles];
                            next[cpIdx] = {
                              ...cp,
                              approvalStatus: e.target.value as 'Draft' | 'Approved' | 'Retired',
                            };
                            setEditingDef({ ...editingDef, criteriaProfiles: next });
                          }}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        >
                          <option value="Approved">Approved</option>
                          <option value="Draft">Draft</option>
                          <option value="Retired">Retired</option>
                        </select>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={Boolean(cp.isDataOnly)}
                            onChange={(e) => {
                              const next = [...editingDef.criteriaProfiles];
                              next[cpIdx] = { ...cp, isDataOnly: e.target.checked };
                              setEditingDef({ ...editingDef, criteriaProfiles: next });
                            }}
                          />
                          Data Only
                        </label>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingDef({
                                ...editingDef,
                                criteriaProfiles: editingDef.criteriaProfiles.filter(
                                  (_, i) => i !== cpIdx
                                ),
                              })
                            }
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Parameter rules table */}
                    <div className="bg-white border border-slate-200 rounded overflow-hidden">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th className="py-2 px-3">Parameter</th>
                            <th className="py-2 px-3">Operator</th>
                            <th className="py-2 px-3">Min / ±Abs / Expected</th>
                            <th className="py-2 px-3">Max</th>
                            <th className="py-2 px-3">Report Requirement Text</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {editingDef.parameters.map((p) => {
                            const existingRuleIdx = cp.rules.findIndex(
                              (r) => r.parameterKey === p.key
                            );
                            const rule =
                              existingRuleIdx >= 0
                                ? cp.rules[existingRuleIdx]
                                : {
                                    parameterKey: p.key,
                                    operator: 'gte' as CriteriaOperator,
                                    displayRequirement: '',
                                  };

                            const patchRule = (patch: Partial<typeof rule>) => {
                              const nextProfiles = [...editingDef.criteriaProfiles];
                              const nextRules = [...cp.rules];
                              if (existingRuleIdx >= 0) {
                                nextRules[existingRuleIdx] = { ...rule, ...patch };
                              } else {
                                nextRules.push({ ...rule, ...patch });
                              }
                              nextProfiles[cpIdx] = { ...cp, rules: nextRules };
                              setEditingDef({ ...editingDef, criteriaProfiles: nextProfiles });
                            };

                            return (
                              <tr key={p.key}>
                                <td className="py-2 px-3 font-medium text-slate-800">
                                  {p.label}
                                  <span className="text-slate-400 font-mono ml-1">({p.key})</span>
                                </td>
                                <td className="py-2 px-3">
                                  <select
                                    disabled={!canEdit}
                                    value={rule.operator}
                                    onChange={(e) =>
                                      patchRule({ operator: e.target.value as CriteriaOperator })
                                    }
                                    className="px-2 py-1 border border-slate-300 rounded bg-white"
                                  >
                                    {OPERATORS.map((op) => (
                                      <option key={op.value} value={op.value}>
                                        {op.label}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-2 px-3">
                                  {rule.operator === 'equals' || rule.operator === 'allAcceptable' ? (
                                    <input
                                      type="text"
                                      disabled={!canEdit}
                                      value={rule.expectedValue ?? ''}
                                      onChange={(e) => patchRule({ expectedValue: e.target.value })}
                                      placeholder="Acceptable / Negative"
                                      className="w-32 px-2 py-1 border border-slate-300 rounded"
                                    />
                                  ) : rule.operator === 'absLte' ? (
                                    <input
                                      type="number"
                                      step="0.05"
                                      disabled={!canEdit}
                                      value={rule.maxAbs ?? ''}
                                      onChange={(e) =>
                                        patchRule({ maxAbs: Number(e.target.value) })
                                      }
                                      placeholder="± limit"
                                      className="w-24 px-2 py-1 font-mono border border-slate-300 rounded"
                                    />
                                  ) : (
                                    <input
                                      type="number"
                                      step="0.1"
                                      disabled={!canEdit || rule.operator === 'dataOnly'}
                                      value={rule.min ?? ''}
                                      onChange={(e) => patchRule({ min: Number(e.target.value) })}
                                      placeholder="Min"
                                      className="w-24 px-2 py-1 font-mono border border-slate-300 rounded disabled:bg-slate-100"
                                    />
                                  )}
                                </td>
                                <td className="py-2 px-3">
                                  <input
                                    type="number"
                                    step="0.1"
                                    disabled={
                                      !canEdit ||
                                      !['lte', 'betweenInclusive'].includes(rule.operator)
                                    }
                                    value={rule.max ?? ''}
                                    onChange={(e) => patchRule({ max: Number(e.target.value) })}
                                    placeholder="Max"
                                    className="w-24 px-2 py-1 font-mono border border-slate-300 rounded disabled:bg-slate-100"
                                  />
                                </td>
                                <td className="py-2 px-3">
                                  <input
                                    type="text"
                                    disabled={!canEdit}
                                    value={rule.displayRequirement}
                                    onChange={(e) =>
                                      patchRule({ displayRequirement: e.target.value })
                                    }
                                    placeholder="e.g. 4.0 - 7.5"
                                    className="w-36 px-2 py-1 font-mono border border-slate-300 rounded"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {editorSubTab === 'preview' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-sky-50 border border-sky-200 rounded-md px-4 py-2.5">
                  <div className="text-xs text-sky-900">
                    Test your schema and evaluation rules live before publishing. Enter sample values below to verify calculations and buyer criteria precedence.
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-medium text-sky-900">Simulate Buyer:</label>
                    <select
                      value={previewBuyer}
                      onChange={(e) => setPreviewBuyer(e.target.value)}
                      className="px-2.5 py-1 text-xs bg-white border border-sky-300 rounded"
                    >
                      {LAB_REFERENCE_OPTIONS.buyers.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <DynamicParameterForm
                  definition={editingDef}
                  buyer={previewBuyer}
                  values={previewValues}
                  onChange={setPreviewValues}
                  testRemarks={previewRemarks}
                  onRemarksChange={setPreviewRemarks}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PACKAGE MASTER */}
      {activeTab === 'packages' && !editingPkg && (
        <div className="space-y-8">
          {/* Section B: Internal Lab Categories (Kenpark Lab) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <h2 className="text-sm font-bold font-display text-[#0F3557]">
                  B) Required Tests According To Categories — Internal (Kenpark Lab)
                </h2>
                <p className="text-xs text-slate-500">
                  General Kenpark Lab test matrices plus automatic brand-specific additions for PVH, Levi&apos;s, American Eagle, Kontoor, Country Road, and Ralph Lauren.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                Frequency: Every 2000 pcs after development (color-wise)
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {internalPackages.map((pkg) => {
                const generalItems = pkg.items.filter((it) => it.scopeType !== 'Brand specific');
                const brandItems = pkg.items.filter((it) => it.scopeType === 'Brand specific');
                return (
                  <div
                    key={pkg.id}
                    className="bg-white border border-slate-200 rounded-md p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-mono text-slate-500">
                            {pkg.code} · v{pkg.version} · {pkg.status} · Internal
                          </div>
                          <h3 className="text-base font-semibold font-display text-slate-900 mt-1">
                            {pkg.name}
                          </h3>
                        </div>
                        <Package className="w-5 h-5 text-slate-400 shrink-0" />
                      </div>
                      {pkg.frequencyNote && (
                        <div className="mt-2.5 text-[11px] font-medium text-[#0F3557] bg-sky-50/70 border border-sky-100 rounded px-2.5 py-1.5">
                          {pkg.frequencyNote}
                        </div>
                      )}
                      <p className="text-xs text-slate-600 mt-2 leading-relaxed">{pkg.description}</p>

                      <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
                        <span>General Tests ({generalItems.length})</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {pkg.items.length} total mapped
                        </span>
                      </div>

                      <ul className="mt-2 space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {generalItems.map((it) => (
                          <li key={it.testId} className="text-xs text-slate-700">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium">
                                {it.displayOrder}. {it.testName}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                                {it.scopeType}
                              </span>
                            </div>
                            {it.conditionNote && (
                              <div className="text-[11px] text-slate-500 pl-3.5 leading-snug">
                                ({it.conditionNote})
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>

                      {brandItems.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-slate-100">
                          <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                            Brand-Specific Additions ({brandItems.length})
                          </div>
                          <ul className="space-y-1.5">
                            {brandItems.map((it) => {
                              const brands = getItemBrands(it);
                              return (
                                <li
                                  key={it.testId}
                                  className="text-xs bg-slate-50 border border-slate-200/80 rounded px-2.5 py-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-medium text-slate-900">{it.testName}</span>
                                    <span className="text-[11px] font-mono text-[#0F3557] text-right">
                                      {brands.join(', ')}
                                    </span>
                                  </div>
                                  {it.conditionNote && (
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      ({it.conditionNote})
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 pt-3 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-[11px] font-mono text-slate-400">
                        Effective: {pkg.effectiveFrom}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditPackage(pkg)}
                        className="text-xs font-semibold text-[#0F3557] hover:underline"
                      >
                        {canEdit ? 'Edit Package Mapping' : 'View Mapping'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section C: External Lab Mandatory Categories */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <h2 className="text-sm font-bold font-display text-[#0F3557]">
                  C) Required Tests According To Categories — External Lab Mandatory
                </h2>
                <p className="text-xs text-slate-500">
                  Mandatory third-party external laboratory tests (ITS / SGS / BV) required per garment category and dye recipe.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {externalPackages.length} external packages configured
              </span>
            </div>

            {externalPackages.length === 0 ? (
              <div className="bg-amber-50/70 border border-amber-200 rounded-md px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
                <span>
                  External lab packages (G1-EXT, G2-EXT, G3-EXT) are not yet in Firestore. Click &ldquo;Sync Official G1/G2/G3 Package Data&rdquo; above to load the complete Internal &amp; External package master.
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {externalPackages.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="bg-white border border-slate-200 rounded-md p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-mono text-slate-500">
                            {pkg.code} · v{pkg.version} · {pkg.status} · External Lab
                          </div>
                          <h3 className="text-base font-semibold font-display text-slate-900 mt-1">
                            {pkg.name}
                          </h3>
                        </div>
                        <Package className="w-5 h-5 text-slate-400 shrink-0" />
                      </div>
                      {pkg.frequencyNote && (
                        <div className="mt-2.5 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                          {pkg.frequencyNote}
                        </div>
                      )}
                      <ul className="mt-3 space-y-2">
                        {pkg.items.map((it) => (
                          <li
                            key={it.testId}
                            className="text-xs border-l-2 border-[#0F3557] pl-2.5 py-0.5"
                          >
                            <div className="font-semibold text-slate-900">
                              {it.displayOrder}. {it.testName}
                            </div>
                            {it.conditionNote && (
                              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                {it.conditionNote}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-5 pt-3 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-[11px] font-mono text-slate-400">
                        Effective: {pkg.effectiveFrom}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditPackage(pkg)}
                        className="text-xs font-semibold text-[#0F3557] hover:underline"
                      >
                        {canEdit ? 'Edit Package Mapping' : 'View Mapping'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PACKAGE EDITOR */}
      {activeTab === 'packages' && editingPkg && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold font-display text-slate-900">
                {isNewPkg ? 'Create Test Package' : `Edit Package: ${editingPkg.code}`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Existing submitted requests retain their snapshot when package mappings change.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingPkg(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              {canEdit && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSavePackage}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3557] rounded-md hover:bg-[#164772] disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Package
                </button>
              )}
            </div>
          </div>

          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Package Code * (e.g. G1, G2, G3, G1-EXT)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={editingPkg.code}
                  onChange={(e) => setEditingPkg({ ...editingPkg, code: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Package Name *
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={editingPkg.name}
                  onChange={(e) => setEditingPkg({ ...editingPkg, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lab Scope *
                </label>
                <select
                  disabled={!canEdit}
                  value={editingPkg.labScope || 'Internal'}
                  onChange={(e) =>
                    setEditingPkg({
                      ...editingPkg,
                      labScope: e.target.value as 'Internal' | 'External',
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="Internal">Internal (Kenpark Lab)</option>
                  <option value="External">External Lab (ITS / SGS / BV)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Effective From *
                </label>
                <input
                  type="date"
                  disabled={!canEdit}
                  value={editingPkg.effectiveFrom}
                  onChange={(e) => setEditingPkg({ ...editingPkg, effectiveFrom: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Frequency &amp; Lab Note
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={editingPkg.frequencyNote || ''}
                  onChange={(e) => setEditingPkg({ ...editingPkg, frequencyNote: e.target.value })}
                  placeholder="Kenpark Lab — Every 2000 pcs after development (color-wise)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Preview For Buyer
                </label>
                <select
                  value={pkgPreviewBuyer}
                  onChange={(e) => setPkgPreviewBuyer(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {LAB_REFERENCE_OPTIONS.buyers.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={editingPkg.description || ''}
                  onChange={(e) => setEditingPkg({ ...editingPkg, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-slate-200">
              {/* Left: Available Tests */}
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">
                  Select Tests from Test Master
                </h3>
                <div className="border border-slate-200 rounded-md max-h-[460px] overflow-y-auto divide-y divide-slate-100">
                  {definitions.map((def) => {
                    const checked = editingPkg.items.some((it) => it.testId === def.id);
                    return (
                      <label
                        key={def.id}
                        className="flex items-center justify-between px-3 py-2.5 hover:bg-slate-50 cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={checked}
                            onChange={() => togglePackageTest(def)}
                            className="rounded border-slate-300 text-[#0F3557]"
                          />
                          <div className="truncate">
                            <div className="font-medium text-slate-900 truncate">{def.name}</div>
                            <div className="text-slate-400 font-mono">
                              {def.code} · {def.methodRef}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-slate-600 shrink-0 ml-2">
                          ${def.unitPrice.toFixed(2)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Right: Mapped Tests & Applicability */}
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">
                  Mapped Tests &amp; Applicability ({editingPkg.items.length}) — Active for {pkgPreviewBuyer}:{' '}
                  <span className="font-mono text-[#0F3557]">
                    {
                      editingPkg.items.filter((it) => {
                        if (it.scopeType !== 'Brand specific') return true;
                        return getItemBrands(it).some(
                          (b) => b.toLowerCase() === pkgPreviewBuyer.toLowerCase()
                        );
                      }).length
                    }
                  </span>
                </h3>
                <div className="border border-slate-200 rounded-md max-h-[460px] overflow-y-auto divide-y divide-slate-100">
                  {editingPkg.items.map((item, idx) => {
                    const itemBrands = getItemBrands(item);
                    const loadsForBuyer =
                      item.scopeType !== 'Brand specific' ||
                      itemBrands.some((b) => b.toLowerCase() === pkgPreviewBuyer.toLowerCase());
                    return (
                      <div
                        key={item.testId}
                        className={`px-3 py-2.5 space-y-2 text-xs ${
                          loadsForBuyer ? 'bg-white' : 'bg-slate-50 opacity-60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <span className="font-mono text-slate-400 mr-1.5">
                              {item.displayOrder}.
                            </span>
                            <span className="font-medium text-slate-900">{item.testName}</span>
                          </div>
                          <select
                            disabled={!canEdit}
                            value={item.scopeType}
                            onChange={(e) => {
                              const nextScope = e.target.value as PackageTestItem['scopeType'];
                              const next = [...editingPkg.items];
                              next[idx] = {
                                ...item,
                                scopeType: nextScope,
                                brandNames:
                                  nextScope === 'Brand specific'
                                    ? itemBrands.length > 0
                                      ? itemBrands
                                      : ['American Eagle']
                                    : undefined,
                                brandName:
                                  nextScope === 'Brand specific'
                                    ? itemBrands[0] || 'American Eagle'
                                    : undefined,
                              };
                              setEditingPkg({ ...editingPkg, items: next });
                            }}
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          >
                            <option value="All">All</option>
                            <option value="Customer requirement">Customer requirement</option>
                            <option value="Wash/shade condition">Wash/shade condition</option>
                            <option value="Brand specific">Brand specific</option>
                          </select>
                        </div>

                        {item.scopeType === 'Brand specific' && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {['PVH', "Levi's", 'American Eagle', 'Kontoor', 'Country Road', 'Ralph Lauren'].map(
                              (brand) => {
                                const selected = itemBrands.some(
                                  (b) => b.toLowerCase() === brand.toLowerCase()
                                );
                                return (
                                  <label
                                    key={brand}
                                    className="inline-flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      disabled={!canEdit}
                                      checked={selected}
                                      onChange={() => {
                                        const updatedBrands = selected
                                          ? itemBrands.filter(
                                              (b) => b.toLowerCase() !== brand.toLowerCase()
                                            )
                                          : [...itemBrands, brand];
                                        const next = [...editingPkg.items];
                                        next[idx] = {
                                          ...item,
                                          brandNames: updatedBrands,
                                          brandName: updatedBrands[0] || '',
                                        };
                                        setEditingPkg({ ...editingPkg, items: next });
                                      }}
                                      className="rounded border-slate-300 text-[#0F3557]"
                                    />
                                    {brand}
                                  </label>
                                );
                              }
                            )}
                          </div>
                        )}

                        {(item.scopeType !== 'All' || item.conditionNote) && (
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={item.conditionNote || ''}
                            onChange={(e) => {
                              const next = [...editingPkg.items];
                              next[idx] = { ...item, conditionNote: e.target.value };
                              setEditingPkg({ ...editingPkg, items: next });
                            }}
                            placeholder="Optional applicability condition (e.g. Only for snap button, Medium to light shade heavy bleach wash)"
                            className="w-full px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded"
                          />
                        )}
                      </div>
                    );
                  })}
                  {editingPkg.items.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Select tests from the left panel to map them into this package.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
