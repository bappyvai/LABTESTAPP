import {
  CriteriaProfile,
  EvaluationStatus,
  ParameterCriterionRule,
  ParameterEntryValue,
  ParameterEvaluationOutcome,
  TestDefinition,
  TestEvaluationResult,
  TestParameterDef,
} from '../types/lab';

export const EVALUATION_ENGINE_VERSION = '2026.1.0';
export const GRAY_SCALE_GRADES = ['1', '1.5', '2', '2.5', '3', '3.5', '4', '4.5', '5'];
export const GSM_TO_OZ_YD2_DIVISOR = 33.906;

/**
 * Deterministic half-away-from-zero decimal rounding to avoid IEEE-754 drift.
 */
export function roundDecimal(value: number, precision = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, precision);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatNumber(value: number, precision = 2): string {
  return roundDecimal(value, precision).toFixed(precision);
}

/**
 * Evaluation precedence (UAT-04 & UAT-05):
 * 1. Approved customer-specific criterion matching buyer
 * 2. Approved default criterion (buyer === 'DEFAULT')
 * 3. None -> Not Evaluated (never auto-Pass)
 */
export function resolveCriteriaProfile(
  definition: Pick<TestDefinition, 'criteriaProfiles'>,
  buyer: string
): { profile?: CriteriaProfile; source: 'Customer-Specific' | 'Default' | 'None' } {
  const approved = (definition.criteriaProfiles || []).filter(
    (p) => p.approvalStatus === 'Approved'
  );
  const normalizedBuyer = (buyer || '').trim().toLowerCase();

  const customerMatch = approved.find(
    (p) => p.buyer.trim().toLowerCase() === normalizedBuyer && normalizedBuyer.length > 0
  );
  if (customerMatch) {
    return { profile: customerMatch, source: 'Customer-Specific' };
  }

  const defaultMatch = approved.find((p) => p.buyer.trim().toUpperCase() === 'DEFAULT');
  if (defaultMatch) {
    return { profile: defaultMatch, source: 'Default' };
  }

  return { profile: undefined, source: 'None' };
}

function parseNumeric(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  return Number.isFinite(n) ? n : null;
}

function evaluateSingleRule(
  param: TestParameterDef,
  entry: ParameterEntryValue | undefined,
  rule: ParameterCriterionRule | undefined,
  profileIsDataOnly?: boolean
): ParameterEvaluationOutcome {
  const precision = param.precision ?? (param.dataType === 'numeric' ? 0 : 2);
  const requirementDisplay = rule?.displayRequirement ?? (profileIsDataOnly ? 'Data' : 'No criterion');

  // Check if missing required
  const hasRepeats = (param.repeatCount ?? 1) > 1;

  // Handle Dimensional Stability percentage calculation: (after - before) / before * 100
  if (param.dataType === 'percent_dimensional') {
    const beforeVal = parseNumeric(entry?.beforeValue);
    const afterVal = parseNumeric(entry?.afterValue);
    if (beforeVal === null || afterVal === null) {
      return {
        parameterKey: param.key,
        computedNumeric: null,
        displayValue: '—',
        requirementDisplay,
        status: 'Not Evaluated',
        error: param.required ? 'Before and After measurements are required.' : undefined,
      };
    }
    if (beforeVal === 0) {
      return {
        parameterKey: param.key,
        computedNumeric: null,
        displayValue: 'Error (0 div)',
        requirementDisplay,
        status: 'Not Evaluated',
        error: 'Before measurement cannot be zero (division by zero prevented).',
      };
    }
    const pct = roundDecimal(((afterVal - beforeVal) / beforeVal) * 100, precision);
    const sign = pct > 0 ? '+' : '';
    const displayValue = `${sign}${pct.toFixed(precision)}${param.unit ? ` ${param.unit}` : '%'}`;
    const status = evaluateNumericAgainstRule(pct, rule, profileIsDataOnly);
    return {
      parameterKey: param.key,
      computedNumeric: pct,
      displayValue,
      requirementDisplay,
      status,
    };
  }

  // Handle Dual Unit Fabric Weight (gsm -> oz/yd2)
  if (param.dataType === 'dual_unit_weight') {
    let gsmVal: number | null = null;
    if (hasRepeats && entry?.repeats && entry.repeats.length > 0) {
      const validNums = entry.repeats.map(parseNumeric).filter((v): v is number => v !== null);
      if (validNums.length > 0) {
        gsmVal = roundDecimal(validNums.reduce((a, b) => a + b, 0) / validNums.length, precision);
      }
    } else {
      gsmVal = parseNumeric(entry?.value);
    }

    if (gsmVal === null) {
      return {
        parameterKey: param.key,
        computedNumeric: null,
        displayValue: '—',
        requirementDisplay,
        status: profileIsDataOnly ? 'Data' : 'Not Evaluated',
        error: param.required ? 'Measured weight (gsm) is required.' : undefined,
      };
    }

    if (gsmVal < 0) {
      return {
        parameterKey: param.key,
        computedNumeric: gsmVal,
        displayValue: `${gsmVal} gsm`,
        requirementDisplay,
        status: 'Not Evaluated',
        error: 'Fabric weight cannot be negative.',
      };
    }

    const ozYd2 = roundDecimal(gsmVal / GSM_TO_OZ_YD2_DIVISOR, 2);
    const status = evaluateNumericAgainstRule(gsmVal, rule, profileIsDataOnly);
    return {
      parameterKey: param.key,
      computedNumeric: gsmVal,
      displayValue: `${precision === 0 ? Math.round(gsmVal) : gsmVal.toFixed(precision)} gsm`,
      secondaryDisplay: `${ozYd2.toFixed(2)} oz/yd2`,
      requirementDisplay: rule ? rule.displayRequirement : `${ozYd2.toFixed(2)} oz/yd2`,
      status,
    };
  }

  // Handle Observation / Qualitative / Text
  if (param.dataType === 'observation' || param.dataType === 'qualitative' || param.dataType === 'text') {
    const rawStr = String(entry?.value ?? '').trim();
    if (!rawStr) {
      return {
        parameterKey: param.key,
        computedNumeric: null,
        displayValue: '—',
        requirementDisplay,
        status: profileIsDataOnly ? 'Data' : 'Not Evaluated',
        error: param.required ? `${param.label} is required.` : undefined,
      };
    }
    if (profileIsDataOnly || rule?.operator === 'dataOnly') {
      return {
        parameterKey: param.key,
        computedNumeric: null,
        displayValue: rawStr,
        requirementDisplay: rule?.displayRequirement ?? 'Data',
        status: 'Data',
      };
    }
    if (!rule) {
      return {
        parameterKey: param.key,
        computedNumeric: null,
        displayValue: rawStr,
        requirementDisplay,
        status: 'Not Evaluated',
      };
    }
    if (rule.operator === 'equals' || rule.operator === 'allAcceptable') {
      const target = (rule.expectedValue || 'Acceptable').toLowerCase();
      const valLower = rawStr.toLowerCase();
      const pass = valLower === target || valLower === 'n/a';
      return {
        parameterKey: param.key,
        computedNumeric: null,
        displayValue: rawStr,
        requirementDisplay,
        status: pass ? 'Pass' : 'Fail',
      };
    }
    return {
      parameterKey: param.key,
      computedNumeric: null,
      displayValue: rawStr,
      requirementDisplay,
      status: 'Not Evaluated',
    };
  }

  // Handle Grade / Numeric / Decimal / Percent / Signed Tolerance / Pocket Slippage
  let computed: number | null = null;
  let error: string | undefined;

  if (entry?.overThreshold && param.allowOverThreshold && rule?.min !== undefined) {
    // e.g. "Over 15 kg" button attachment strength
    const modeSuffix = entry.failureMode ? ` (${entry.failureMode})` : '';
    return {
      parameterKey: param.key,
      computedNumeric: rule.min + 0.01,
      displayValue: `Over ${rule.min}${param.unit ? ` ${param.unit}` : ''}${modeSuffix}`,
      requirementDisplay,
      status: profileIsDataOnly || rule.operator === 'dataOnly' ? 'Data' : 'Pass',
    };
  }

  if (hasRepeats && entry?.repeats && entry.repeats.length > 0) {
    const parsed = entry.repeats.map(parseNumeric).filter((v): v is number => v !== null);
    if (parsed.length === 0) {
      error = param.required ? `Enter ${param.repeatCount} readings for ${param.label}.` : undefined;
    } else {
      if (parsed.length < (param.repeatCount ?? 1) && param.required) {
        error = `All ${param.repeatCount} repeat readings are required for final submission.`;
      }
      const agg = param.aggregate || 'average';
      if (agg === 'min') {
        computed = roundDecimal(Math.min(...parsed), precision);
      } else if (agg === 'max') {
        computed = roundDecimal(Math.max(...parsed), precision);
      } else {
        const sum = parsed.reduce((acc, v) => acc + v, 0);
        computed = roundDecimal(sum / parsed.length, precision);
      }
    }
  } else {
    computed = parseNumeric(entry?.value);
    if (computed === null && param.required) {
      error = `${param.label} is required.`;
    }
  }

  // Input sanity range check (validation error, separate from acceptance criteria Fail!)
  if (computed !== null) {
    if (param.minInput !== undefined && computed < param.minInput) {
      error = `Value ${computed} is below accepted input minimum (${param.minInput}).`;
    }
    if (param.maxInput !== undefined && computed > param.maxInput) {
      error = `Value ${computed} exceeds accepted input maximum (${param.maxInput}).`;
    }
    if (param.dataType === 'grade' && !GRAY_SCALE_GRADES.includes(String(computed))) {
      error = `Grade must be one of: ${GRAY_SCALE_GRADES.join(', ')}.`;
    }
  }

  if (computed === null) {
    return {
      parameterKey: param.key,
      computedNumeric: null,
      displayValue: '—',
      requirementDisplay,
      status: profileIsDataOnly ? 'Data' : 'Not Evaluated',
      error,
    };
  }

  const formattedNum =
    param.dataType === 'grade'
      ? String(computed)
      : precision === 0
      ? String(Math.round(computed))
      : computed.toFixed(precision);
  const unitStr = param.unit ? ` ${param.unit}` : '';
  const failureModeStr = entry?.failureMode ? ` (${entry.failureMode})` : '';
  const displayValue = `${formattedNum}${unitStr}${failureModeStr}`;

  const status = error
    ? 'Not Evaluated'
    : evaluateNumericAgainstRule(computed, rule, profileIsDataOnly);

  return {
    parameterKey: param.key,
    computedNumeric: computed,
    displayValue,
    requirementDisplay,
    status,
    error,
  };
}

function evaluateNumericAgainstRule(
  val: number,
  rule: ParameterCriterionRule | undefined,
  profileIsDataOnly?: boolean
): EvaluationStatus {
  if (profileIsDataOnly || rule?.operator === 'dataOnly') {
    return 'Data';
  }
  if (!rule) {
    return 'Not Evaluated';
  }
  switch (rule.operator) {
    case 'gte':
    case 'allowedGrades':
      return rule.min !== undefined ? (val >= rule.min ? 'Pass' : 'Fail') : 'Not Evaluated';
    case 'lte':
      return rule.max !== undefined ? (val <= rule.max ? 'Pass' : 'Fail') : 'Not Evaluated';
    case 'betweenInclusive':
      if (rule.min === undefined || rule.max === undefined) return 'Not Evaluated';
      return val >= rule.min && val <= rule.max ? 'Pass' : 'Fail';
    case 'absLte':
      if (rule.maxAbs === undefined) return 'Not Evaluated';
      return Math.abs(val) <= rule.maxAbs ? 'Pass' : 'Fail';
    default:
      return 'Not Evaluated';
  }
}

/**
 * Deterministic test-level evaluation engine.
 * Evaluates every parameter against resolved criteria snapshot and computes overall outcome.
 */
export function evaluateTestRun(
  definition: Pick<TestDefinition, 'parameters' | 'criteriaProfiles'>,
  criteriaSnapshot: CriteriaProfile | undefined,
  buyer: string,
  resultValues: Record<string, ParameterEntryValue>
): { evaluation: TestEvaluationResult; validationErrors: Record<string, string> } {
  let activeProfile = criteriaSnapshot;
  let source: 'Customer-Specific' | 'Default' | 'None' = 'None';

  if (activeProfile && activeProfile.approvalStatus === 'Approved') {
    source =
      activeProfile.buyer.trim().toUpperCase() === 'DEFAULT'
        ? 'Default'
        : 'Customer-Specific';
  } else {
    const resolved = resolveCriteriaProfile(definition, buyer);
    activeProfile = resolved.profile;
    source = resolved.source;
  }

  const ruleMap = new Map<string, ParameterCriterionRule>();
  (activeProfile?.rules || []).forEach((r) => ruleMap.set(r.parameterKey, r));

  const parameterOutcomes: Record<string, ParameterEvaluationOutcome> = {};
  const validationErrors: Record<string, string> = {};

  for (const param of definition.parameters) {
    const entry = resultValues[param.key];
    const rule = ruleMap.get(param.key);
    const outcome = evaluateSingleRule(param, entry, rule, activeProfile?.isDataOnly);
    parameterOutcomes[param.key] = outcome;
    if (outcome.error) {
      validationErrors[param.key] = outcome.error;
    }
  }

  // Overall outcome precedence:
  // Any Fail => Fail
  // All Data => Data
  // Any Not Evaluated => Not Evaluated (never auto-Pass!)
  // All Pass (or Pass + Data) => Pass
  const statuses = Object.values(parameterOutcomes).map((o) => o.status);
  let overallOutcome: EvaluationStatus = 'Not Evaluated';
  if (statuses.length === 0) {
    overallOutcome = 'Not Evaluated';
  } else if (statuses.includes('Fail')) {
    overallOutcome = 'Fail';
  } else if (statuses.every((s) => s === 'Data')) {
    overallOutcome = 'Data';
  } else if (statuses.includes('Not Evaluated')) {
    overallOutcome = 'Not Evaluated';
  } else if (statuses.some((s) => s === 'Pass')) {
    overallOutcome = 'Pass';
  }

  return {
    evaluation: {
      engineVersion: EVALUATION_ENGINE_VERSION,
      criteriaSource: source,
      criteriaProfileId: activeProfile?.profileId,
      criteriaVersion: activeProfile?.version,
      evaluatedAt: new Date().toISOString(),
      overallOutcome,
      parameterOutcomes,
    },
    validationErrors,
  };
}

/**
 * UAT-15: Spreadsheet formula-injection neutralization for CSV/Excel exports.
 * Any value starting with =, +, -, @, tab, or CR is prefixed with a single quote.
 */
export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const needsFormulaGuard = /^[=+\-@\t\r]/.test(str);
  const safeStr = needsFormulaGuard ? `'${str}` : str;
  const escaped = safeStr.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportRowsToSafeCsv(filename: string, headers: string[], rows: unknown[][]): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * UAT-12: Configurable age calculation (Calendar Days vs Bangladesh Business Days, Fri-Sat weekend).
 */
export function calculateAgeDays(
  fromDateIso: string,
  mode: 'calendar' | 'business' = 'business',
  referenceDate: Date = new Date()
): number {
  const start = new Date(fromDateIso);
  if (Number.isNaN(start.getTime())) return 0;
  const end = new Date(referenceDate);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  if (end <= start) return 0;

  if (mode === 'calendar') {
    return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  }

  let businessDays = 0;
  const cursor = new Date(start);
  while (cursor < end) {
    cursor.setDate(cursor.getDate() + 1);
    const day = cursor.getDay();
    // Bangladesh textile manufacturing weekend: Friday (5) & Saturday (6)
    if (day !== 5 && day !== 6) {
      businessDays++;
    }
  }
  return businessDays;
}

export function isDateOverdue(dueDateStr: string, status: string, referenceDate: Date = new Date()): boolean {
  if (['Approved', 'Report Issued', 'Closed', 'Cancelled', 'Rejected'].includes(status)) {
    return false;
  }
  const due = new Date(dueDateStr);
  if (Number.isNaN(due.getTime())) return false;
  const today = new Date(referenceDate);
  due.setHours(23, 59, 59, 999);
  return today > due;
}

export function generateVerificationHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    'SHA-' +
    (h2 >>> 0).toString(16).padStart(8, '0').toUpperCase() +
    (h1 >>> 0).toString(16).padStart(8, '0').toUpperCase()
  );
}

export function formatDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
