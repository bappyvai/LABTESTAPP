export type UserRole =
  | 'Requester'
  | 'Lab Receiver'
  | 'Lab Technician'
  | 'Lab Reviewer'
  | 'Lab Admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  department: string;
  site: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ParameterDataType =
  | 'numeric'
  | 'decimal'
  | 'grade'
  | 'percent'
  | 'percent_dimensional'
  | 'signed_tolerance'
  | 'observation'
  | 'qualitative'
  | 'dual_unit_weight'
  | 'pocket_slippage'
  | 'text';

export type AggregationMethod = 'none' | 'average' | 'min' | 'max' | 'all_pass' | 'individual';

export type CriteriaOperator =
  | 'gte'
  | 'lte'
  | 'betweenInclusive'
  | 'absLte'
  | 'equals'
  | 'allowedGrades'
  | 'allAcceptable'
  | 'dataOnly';

export type ReportLayoutStyle =
  | 'standard_table'
  | 'matrix_condition'
  | 'checklist_observations'
  | 'dual_unit_info'
  | 'pocket_slippage';

export interface TestParameterDef {
  key: string;
  label: string;
  sampleCondition?: string; // e.g., "As received", "After 3HL", "As received (Non-handsand/dry processing)"
  subLabel?: string; // e.g., "Dry", "Wet", "Warp", "Weft", "In seam", "Left Panel"
  dataType: ParameterDataType;
  unit?: string;
  secondaryUnit?: string; // e.g., "oz/yd2" for gsm
  required: boolean;
  precision?: number;
  repeatCount?: number; // 1 = single value, 3 = three readings averaged
  aggregate?: AggregationMethod;
  allowedOptions?: string[];
  failureModeOptions?: string[]; // e.g., ["FRS", "STB", "FR", "FTS", "CB"]
  allowOverThreshold?: boolean; // e.g., "Over 15 kg"
  minInput?: number;
  maxInput?: number;
  order: number;
}

export interface ParameterCriterionRule {
  parameterKey: string;
  operator: CriteriaOperator;
  min?: number;
  max?: number;
  maxAbs?: number; // For ± tolerance e.g. 0.75 inch
  expectedValue?: string; // For qualitative e.g. "Negative" or "Acceptable"
  displayRequirement: string; // e.g., "4", "± 0.75 inch", "4.0 - 7.5", "2200 gm", "Data"
}

export interface CriteriaProfile {
  profileId: string;
  name: string;
  buyer: string; // "DEFAULT" or exact buyer e.g. "Levi's", "American Eagle"
  version: number;
  effectiveFrom: string;
  approvalStatus: 'Draft' | 'Approved' | 'Retired';
  isDataOnly?: boolean;
  rules: ParameterCriterionRule[];
}

export interface TestDefinition {
  id: string;
  code: string;
  name: string;
  category: string;
  methodRef: string;
  version: number;
  publishStatus: 'Draft' | 'Published' | 'Retired';
  equipment?: string;
  methodNotes?: string;
  remarksLegend?: string;
  unitPrice: number;
  leadTimeDays: number;
  reportLayout: ReportLayoutStyle;
  parameters: TestParameterDef[];
  criteriaProfiles: CriteriaProfile[];
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PackageTestItem {
  testId: string;
  testCode: string;
  testName: string;
  displayOrder: number;
  required: boolean;
  scopeType: 'All' | 'Customer requirement' | 'Wash/shade condition' | 'Brand specific';
  brandName?: string; // Legacy single brand
  brandNames?: string[]; // Multiple applicable brands e.g. ["PVH", "Levi's", "American Eagle", "Country Road"]
  conditionNote?: string; // e.g., "Medium to light shade heavy bleach wash", "Only for snap button"
  defaultItemLabel?: string;
  defaultUom?: string;
}

export interface TestPackage {
  id: string;
  code: string; // G1, G2, G3, G1-EXT, G2-EXT, G3-EXT
  name: string;
  version: number;
  effectiveFrom: string;
  effectiveTo?: string;
  status: 'Draft' | 'Active' | 'Retired';
  labScope?: 'Internal' | 'External';
  frequencyNote?: string;
  description?: string;
  items: PackageTestItem[];
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RequestStatus =
  | 'Draft'
  | 'Submitted'
  | 'Acknowledged'
  | 'In Progress'
  | 'Results Entered'
  | 'Under Review'
  | 'Approved'
  | 'Report Issued'
  | 'Closed'
  | 'Returned for Correction'
  | 'Rejected'
  | 'Cancelled';

export type RequestTestStatus =
  | 'Pending'
  | 'In Progress'
  | 'Results Entered'
  | 'Approved'
  | 'Returned for Correction'
  | 'Rejected'
  | 'Cancelled';

export type EvaluationStatus = 'Pass' | 'Fail' | 'Data' | 'Not Evaluated';

export interface CareInstructions {
  wash?: string;
  iron?: string;
  dry?: string;
  dryClean?: string;
  bleach?: string;
  careInstruction?: string;
}

export interface SampleReceipt {
  sampleId: string;
  receivedQty: number;
  receivedUnit: string;
  condition: 'Good / Intact' | 'Damaged' | 'Insufficient Qty' | 'Color/Style Mismatch' | 'Contaminated';
  receiverUid: string;
  receiverName: string;
  receivedAt: string; // ISO string
  discrepancyRemarks?: string;
  decision: 'Accepted' | 'Rejected';
  decisionReason?: string;
}

export interface TestRequest {
  id: string;
  requestNo: string;
  requisitionId?: string;
  status: RequestStatus;
  rowVersion: number;
  requesterUid: string;
  requesterName: string;
  department: string;
  labName: string;
  buyer: string;
  styleNo: string;
  legalCompany: string;
  attentionTo: string;
  colorCode: string;
  season: string;
  division: string;
  sampleType: string;
  sampleDescription?: string;
  fabricSupplier: string;
  fabricRef: string;
  reportDeliveryType: string;
  shuttleReason?: string;
  noOfSample: number;
  endUse?: string;
  performanceCode?: string;
  authorizedBy?: string;
  returnType?: string;
  garmentFinishDetails?: string;
  fabricFinishDetails?: string;
  countryOfOrigin?: string;
  countryOfDestination?: string;
  fabricPurchaseWeight: number;
  fabricPurchaseWeightUom?: string;
  productionStage: string;
  fibreContent: string;
  printAccSupplier?: string;
  isCustomerRequirement?: boolean;
  isRsl?: boolean;
  expectedDate: string;
  specialRemarks?: string;
  packageId?: string;
  packageCode?: string;
  packageName?: string;
  otherTests?: string;
  careInstructions?: CareInstructions;
  totalCost: number;
  testCount: number;
  completedTestCount?: number;
  approvedTestCount?: number;
  receipt?: SampleReceipt;
  reportNo?: string;
  reportRevision?: number;
  overallOutcome?: EvaluationStatus;
  testStandard?: string;
  resultRemarks?: string;
  weight3HL?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ParameterEntryValue {
  value?: string | number;
  repeats?: (number | string)[];
  beforeValue?: number | string;
  afterValue?: number | string;
  failureMode?: string; // e.g., "FRS", "FR", "FTS", "STB", "CB"
  overThreshold?: boolean; // e.g., true => "Over 15 kg"
  slippageValue?: string; // e.g., "-" or "1/8\""
  secondaryCalculated?: number; // e.g., oz/yd2
  comment?: string;
}

export interface ParameterEvaluationOutcome {
  parameterKey: string;
  computedNumeric?: number | null;
  displayValue: string;
  secondaryDisplay?: string;
  requirementDisplay: string;
  status: EvaluationStatus;
  error?: string;
}

export interface TestEvaluationResult {
  engineVersion: string;
  criteriaSource: 'Customer-Specific' | 'Default' | 'None';
  criteriaProfileId?: string;
  criteriaVersion?: number;
  evaluatedAt: string;
  overallOutcome: EvaluationStatus;
  parameterOutcomes: Record<string, ParameterEvaluationOutcome>;
}

export interface ResultRevisionEntry {
  revision: number;
  performedByName: string;
  performedAt: string;
  overallOutcome: EvaluationStatus;
  returnedByName?: string;
  returnedAt?: string;
  returnReason?: string;
  resultValuesSnapshot: Record<string, ParameterEntryValue>;
}

export interface RequestTest {
  id: string;
  requestId: string;
  testId: string;
  testCode: string;
  testName: string;
  methodRef: string;
  category: string;
  displayOrder: number;
  itemLabel?: string;
  description?: string;
  quantity?: number;
  uom?: string;
  duration?: string;
  unitPrice: number;
  testQty: number;
  totalPrice: number;
  leadTimeDays: number;
  remarks?: string;
  scopeLabel?: string;
  definitionSnapshot: Omit<TestDefinition, 'createdAt' | 'updatedAt'>;
  criteriaSnapshot?: CriteriaProfile;
  assignedToUid?: string;
  assignedToName?: string;
  status: RequestTestStatus;
  revision: number;
  rowVersion: number;
  resultValues: Record<string, ParameterEntryValue>;
  testRemarks?: string;
  evaluation?: TestEvaluationResult;
  performedByUid?: string;
  performedByName?: string;
  performedAt?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewReason?: string;
  revisionHistory?: ResultRevisionEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReportSnapshot {
  id: string;
  reportNo: string;
  requestId: string;
  requestNo: string;
  revision: number;
  buyer: string;
  styleNo: string;
  overallOutcome: EvaluationStatus;
  approverName: string;
  approverTitle?: string;
  approverEmail?: string;
  issuedByUid: string;
  verificationHash: string;
  snapshotData: {
    request: Omit<TestRequest, 'createdAt' | 'updatedAt'>;
    tests: Omit<RequestTest, 'createdAt' | 'updatedAt'>[];
    issuedDateDisplay: string;
  };
  issuedAt?: unknown;
}

export interface AuditEvent {
  id: string;
  entityType: 'TestRequest' | 'RequestTest' | 'TestDefinition' | 'TestPackage' | 'ReportSnapshot' | 'UserProfile';
  entityId: string;
  entityLabel?: string;
  action: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  reason?: string;
  summary: string;
  beforeState?: string;
  afterState?: string;
  createdAt?: unknown;
}

export interface AppMeta {
  id: string;
  seeded: boolean;
  seededBy?: string;
  lastRequestSeq: number;
  lastReportSeq: number;
  updatedAt?: unknown;
}
