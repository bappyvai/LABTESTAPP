import React from 'react';
import { AlertCircle, Calculator, Info } from 'lucide-react';
import {
  CriteriaProfile,
  ParameterEntryValue,
  TestDefinition,
  TestParameterDef,
} from '../types/lab';
import {
  evaluateTestRun,
  GRAY_SCALE_GRADES,
  GSM_TO_OZ_YD2_DIVISOR,
  roundDecimal,
} from '../lib/evaluationEngine';
import { EvaluationBadge } from './StatusIndicator';

interface DynamicParameterFormProps {
  definition: Pick<
    TestDefinition,
    | 'code'
    | 'name'
    | 'methodRef'
    | 'equipment'
    | 'methodNotes'
    | 'remarksLegend'
    | 'parameters'
    | 'criteriaProfiles'
  >;
  criteriaSnapshot?: CriteriaProfile;
  buyer: string;
  values: Record<string, ParameterEntryValue>;
  onChange: (nextValues: Record<string, ParameterEntryValue>) => void;
  testRemarks: string;
  onRemarksChange: (remarks: string) => void;
  readOnly?: boolean;
  validationErrors?: Record<string, string>;
}

export const DynamicParameterForm: React.FC<DynamicParameterFormProps> = ({
  definition,
  criteriaSnapshot,
  buyer,
  values,
  onChange,
  testRemarks,
  onRemarksChange,
  readOnly = false,
  validationErrors = {},
}) => {
  const { evaluation } = evaluateTestRun(definition, criteriaSnapshot, buyer, values);

  const updateParam = (key: string, patch: Partial<ParameterEntryValue>) => {
    if (readOnly) return;
    onChange({
      ...values,
      [key]: {
        ...(values[key] || {}),
        ...patch,
      },
    });
  };

  const updateRepeat = (param: TestParameterDef, index: number, val: string) => {
    if (readOnly) return;
    const count = param.repeatCount || 3;
    const existing = values[param.key]?.repeats || Array(count).fill('');
    const nextRepeats = Array.from({ length: count }, (_, i) =>
      i === index ? val : existing[i] ?? ''
    );
    const nums = nextRepeats
      .map((r) => (r === '' ? null : Number(r)))
      .filter((n): n is number => n !== null && Number.isFinite(n));
    const avg =
      nums.length > 0
        ? roundDecimal(
            nums.reduce((a, b) => a + b, 0) / nums.length,
            param.precision ?? 2
          )
        : '';
    updateParam(param.key, {
      repeats: nextRepeats,
      value: avg,
      secondaryCalculated:
        param.dataType === 'dual_unit_weight' && typeof avg === 'number'
          ? roundDecimal(avg / GSM_TO_OZ_YD2_DIVISOR, 2)
          : undefined,
    });
  };

  const sortedParams = [...definition.parameters].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-5">
      {/* Method & Criteria Banner */}
      <div className="bg-slate-50 border border-slate-200 rounded-md px-4 py-3 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
            <span className="font-mono font-medium text-slate-700">{definition.code}</span>
            <span aria-hidden="true">·</span>
            <span>Method: {definition.methodRef}</span>
            {definition.equipment && (
              <>
                <span aria-hidden="true">·</span>
                <span>Equipment: {definition.equipment}</span>
              </>
            )}
          </div>
          {definition.methodNotes && (
            <p className="text-xs text-slate-600 leading-relaxed">{definition.methodNotes}</p>
          )}
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Provisional Outcome:</span>
            <EvaluationBadge status={evaluation.overallOutcome} />
          </div>
          <div className="text-xs text-slate-500 font-mono">
            Criteria: {evaluation.criteriaSource}
            {evaluation.criteriaVersion ? ` (v${evaluation.criteriaVersion})` : ''}
            {buyer ? ` · Buyer: ${buyer}` : ''}
          </div>
        </div>
      </div>

      {/* Parameter Grid */}
      <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-3.5 w-[22%]">Sample Condition / Parameter</th>
                <th className="py-2.5 px-3.5 w-[44%]">Measurement Input</th>
                <th className="py-2.5 px-3.5 w-[14%] text-right">Computed Result</th>
                <th className="py-2.5 px-3.5 w-[11%] text-right">Requirement</th>
                <th className="py-2.5 px-3.5 w-[9%] text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {sortedParams.map((param) => {
                const entry = values[param.key] || {};
                const outcome = evaluation.parameterOutcomes[param.key];
                const fieldErr = validationErrors[param.key] || outcome?.error;
                const hasRepeats = (param.repeatCount ?? 1) > 1;

                return (
                  <tr key={param.key} className="align-top hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-3.5">
                      <div className="font-medium text-slate-900 text-sm">
                        {param.label}
                        {param.required && <span className="text-red-600 ml-0.5">*</span>}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {[param.sampleCondition, param.subLabel].filter(Boolean).join(' · ')}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                        Type: {param.dataType}
                        {param.unit ? ` (${param.unit})` : ''}
                        {hasRepeats ? ` · ${param.repeatCount}× ${param.aggregate || 'avg'}` : ''}
                      </div>
                    </td>

                    <td className="py-3 px-3.5">
                      {/* 1. Gray Scale Grade Picker */}
                      {param.dataType === 'grade' && (
                        <div className="flex flex-wrap items-center gap-1">
                          {GRAY_SCALE_GRADES.map((g) => {
                            const selected = String(entry.value ?? '') === g;
                            return (
                              <button
                                key={g}
                                type="button"
                                disabled={readOnly}
                                onClick={() => updateParam(param.key, { value: Number(g) })}
                                className={`min-w-[38px] px-2 py-1.5 text-xs font-mono rounded border transition-colors whitespace-nowrap ${
                                  selected
                                    ? 'bg-[#0F3557] text-white border-[#0F3557] font-semibold'
                                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                                } ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`}
                              >
                                {g}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* 2. Controlled Observations / Qualitative */}
                      {(param.dataType === 'observation' || param.dataType === 'qualitative') && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            param.allowedOptions ||
                            (param.dataType === 'qualitative'
                              ? ['Negative', 'Positive']
                              : ['Acceptable', 'Not Acceptable', 'Slight Change', 'N/A'])
                          ).map((opt) => {
                            const selected = String(entry.value ?? '') === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={readOnly}
                                onClick={() => updateParam(param.key, { value: opt })}
                                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                                  selected
                                    ? 'bg-[#0F3557] text-white border-[#0F3557]'
                                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                                } ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* 3. Dimensional Stability (Before / After Formula) */}
                      {param.dataType === 'percent_dimensional' && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2.5 max-w-sm">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Before Wash (cm)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                disabled={readOnly}
                                value={entry.beforeValue ?? ''}
                                onChange={(e) =>
                                  updateParam(param.key, { beforeValue: e.target.value })
                                }
                                placeholder="e.g. 50.00"
                                className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                After Wash (cm)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                disabled={readOnly}
                                value={entry.afterValue ?? ''}
                                onChange={(e) =>
                                  updateParam(param.key, { afterValue: e.target.value })
                                }
                                placeholder="e.g. 49.10"
                                className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                              />
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                            <Calculator className="w-3 h-3" />
                            Formula: (After − Before) / Before × 100
                          </div>
                        </div>
                      )}

                      {/* 4. Dual Unit Fabric Weight (3 repeats gsm -> auto oz/yd2) */}
                      {param.dataType === 'dual_unit_weight' && (
                        <div className="space-y-2">
                          {hasRepeats ? (
                            <div className="grid grid-cols-3 gap-2 max-w-md">
                              {Array.from({ length: param.repeatCount || 3 }).map((_, idx) => (
                                <div key={idx}>
                                  <label className="block text-[11px] text-slate-500 mb-1">
                                    Specimen {idx + 1} (gsm)
                                  </label>
                                  <input
                                    type="number"
                                    step="0.1"
                                    disabled={readOnly}
                                    value={entry.repeats?.[idx] ?? ''}
                                    onChange={(e) => updateRepeat(param, idx, e.target.value)}
                                    placeholder="gsm"
                                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <input
                              type="number"
                              step="0.1"
                              disabled={readOnly}
                              value={entry.value ?? ''}
                              onChange={(e) => updateParam(param.key, { value: e.target.value })}
                              placeholder="Enter gsm"
                              className="w-40 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                            />
                          )}
                          {outcome?.secondaryDisplay && (
                            <div className="text-xs font-mono text-sky-800">
                              Auto-converted: {outcome.secondaryDisplay} (÷ 33.906)
                            </div>
                          )}
                        </div>
                      )}

                      {/* 5. Pocket Reinforcement / Seam Slippage */}
                      {param.dataType === 'pocket_slippage' && (
                        <div className="flex flex-wrap items-end gap-2.5">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Slippage @ 1/4&quot;
                            </label>
                            <input
                              type="text"
                              disabled={readOnly}
                              value={entry.slippageValue ?? '-'}
                              onChange={(e) =>
                                updateParam(param.key, { slippageValue: e.target.value })
                              }
                              placeholder="-"
                              className="w-24 px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Ultimate Load ({param.unit || 'Kg'})
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              disabled={readOnly}
                              value={entry.value ?? ''}
                              onChange={(e) => updateParam(param.key, { value: e.target.value })}
                              placeholder="e.g. 25.0"
                              className="w-28 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                            />
                          </div>
                          {param.failureModeOptions && param.failureModeOptions.length > 0 && (
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Failure Mode
                              </label>
                              <select
                                disabled={readOnly}
                                value={entry.failureMode ?? ''}
                                onChange={(e) =>
                                  updateParam(param.key, { failureMode: e.target.value })
                                }
                                className="px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                              >
                                <option value="">Select</option>
                                {param.failureModeOptions.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      )}

                      {/* 6. Standard Numeric / Decimal / Percent / Signed Tolerance */}
                      {(param.dataType === 'numeric' ||
                        param.dataType === 'decimal' ||
                        param.dataType === 'percent' ||
                        param.dataType === 'signed_tolerance') && (
                        <div className="space-y-2">
                          {hasRepeats ? (
                            <div className="grid grid-cols-3 gap-2 max-w-md">
                              {Array.from({ length: param.repeatCount || 3 }).map((_, idx) => (
                                <div key={idx}>
                                  <label className="block text-[11px] text-slate-500 mb-1">
                                    Reading {idx + 1}
                                  </label>
                                  <input
                                    type="number"
                                    step={param.precision === 0 ? '1' : '0.01'}
                                    disabled={readOnly}
                                    value={entry.repeats?.[idx] ?? ''}
                                    onChange={(e) => updateRepeat(param, idx, e.target.value)}
                                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2.5">
                              <div className="relative flex items-center">
                                <input
                                  type="number"
                                  step={param.precision === 0 ? '1' : '0.01'}
                                  disabled={readOnly || Boolean(entry.overThreshold)}
                                  value={entry.value ?? ''}
                                  onChange={(e) =>
                                    updateParam(param.key, { value: e.target.value })
                                  }
                                  placeholder={`Enter ${param.unit || 'value'}`}
                                  className="w-36 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-100"
                                />
                                {param.unit && (
                                  <span className="ml-2 text-xs font-mono text-slate-500">
                                    {param.unit}
                                  </span>
                                )}
                              </div>

                              {param.failureModeOptions && param.failureModeOptions.length > 0 && (
                                <select
                                  disabled={readOnly}
                                  value={entry.failureMode ?? ''}
                                  onChange={(e) =>
                                    updateParam(param.key, { failureMode: e.target.value })
                                  }
                                  aria-label="Failure mode"
                                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                                >
                                  <option value="">Mode (optional)</option>
                                  {param.failureModeOptions.map((m) => (
                                    <option key={m} value={m}>
                                      {m}
                                    </option>
                                  ))}
                                </select>
                              )}

                              {param.allowOverThreshold && (
                                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    disabled={readOnly}
                                    checked={Boolean(entry.overThreshold)}
                                    onChange={(e) =>
                                      updateParam(param.key, {
                                        overThreshold: e.target.checked,
                                      })
                                    }
                                    className="rounded border-slate-300 text-[#0F3557] focus:ring-[#0F3557]"
                                  />
                                  Over requirement threshold
                                </label>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* 7. Free Text */}
                      {param.dataType === 'text' && (
                        <input
                          type="text"
                          disabled={readOnly}
                          value={entry.value ?? ''}
                          onChange={(e) => updateParam(param.key, { value: e.target.value })}
                          placeholder="Enter observation or note"
                          className="w-full max-w-md px-2.5 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
                        />
                      )}

                      {fieldErr && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldErr}</span>
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3.5 text-right font-mono tabular-nums text-sm font-medium text-slate-900">
                      <div>{outcome?.displayValue || '—'}</div>
                      {outcome?.secondaryDisplay && (
                        <div className="text-xs text-slate-500">{outcome.secondaryDisplay}</div>
                      )}
                    </td>

                    <td className="py-3 px-3.5 text-right font-mono tabular-nums text-xs text-slate-600">
                      {outcome?.requirementDisplay || '—'}
                    </td>

                    <td className="py-3 px-3.5 text-right">
                      <EvaluationBadge status={outcome?.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Legend & Test-Specific Remarks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Test Remarks / Lab Condition Notes (Printed on Report)
          </label>
          <textarea
            rows={2}
            disabled={readOnly}
            value={testRemarks}
            onChange={(e) => onRemarksChange(e.target.value)}
            placeholder="e.g. Temperature of Extracting Solution: 24.7°C, specimen notes..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0F3557] disabled:bg-slate-50"
          />
        </div>
        {definition.remarksLegend && (
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-xs text-slate-600 flex items-start gap-2">
            <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-700 mb-0.5">Standard Footnote Legend</div>
              <p className="leading-relaxed">{definition.remarksLegend}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
