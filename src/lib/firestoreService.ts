import {
  collection,
  deleteDoc,
  doc,
  FieldValue,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  AuditEvent,
  EvaluationStatus,
  ParameterEntryValue,
  ReportSnapshot,
  RequestStatus,
  RequestTest,
  RequestTestStatus,
  ResultRevisionEntry,
  SampleReceipt,
  TestDefinition,
  TestPackage,
  TestRequest,
  UserProfile,
  UserRole,
} from '../types/lab';
import {
  evaluateTestRun,
  generateVerificationHash,
  resolveCriteriaProfile,
} from './evaluationEngine';
import {
  buildSeedRequests,
  buildSeedTestDefinitions,
  buildSeedTestPackages,
  LEVIS_PILOT_SEED_RESULTS,
  LEVIS_PILOT_TEST_IDS,
} from '../data/seedCatalog';

/**
 * Execute independent Firestore document mutations in bounded parallel waves.
 * Unlike multi-document writeBatch (which shares a single 1,000-expression and
 * 20-lookup Security Rules budget across all docs in the batch), each individual
 * setDoc/updateDoc/deleteDoc gets its own full Security Rules budget.
 */
const PARALLEL_WRITE_CONCURRENCY = 5;

async function runInParallelChunks<T>(
  items: T[],
  worker: (item: T) => Promise<unknown>,
  concurrency = PARALLEL_WRITE_CONCURRENCY
): Promise<void> {
  for (let i = 0; i < items.length; i += concurrency) {
    const slice = items.slice(i, i + concurrency);
    await Promise.all(slice.map((item) => worker(item)));
  }
}

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  return Math.round(clampNumber(val, min, max, fallback));
}

function safeStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();
  const resolved = s.length > 0 ? s : fallback;
  return resolved.slice(0, maxLen);
}

function optStr(val: unknown, maxLen: number): string | undefined {
  const s = typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();
  return s.length > 0 ? s.slice(0, maxLen) : undefined;
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Strip undefined values recursively before writing to Firestore
 * (Firestore rejects explicit `undefined` properties).
 */
export function cleanForFirestore<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (obj instanceof FieldValue) return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanForFirestore(item)) as unknown as T;
  }
  if (typeof obj === 'object' && !(obj instanceof Date)) {
    // Preserve Firestore FieldValue sentinels (e.g. serverTimestamp())
    if ('_methodName' in (obj as Record<string, unknown>)) {
      return obj;
    }
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (value !== undefined) {
        result[key] = cleanForFirestore(value);
      }
    }
    return result as T;
  }
  return obj;
}

// -----------------------------------------------------------------------------
// User Profile & Auth Bootstrapping
// -----------------------------------------------------------------------------
export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const isBootAdmin = email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const profile: UserProfile = {
      uid,
      displayName: (displayName || email.split('@')[0] || 'Lab User').slice(0, 120),
      email: email.slice(0, 160),
      role: isBootAdmin ? 'Lab Admin' : 'Requester',
      department: isBootAdmin ? 'Internal Lab K1' : 'Merchandising',
      site: 'Kenpark Bangladesh (K-1)',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, cleanForFirestore(profile));
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRole(
  targetUid: string,
  role: UserRole,
  department: string,
  site: string,
  active: boolean,
  actor: UserProfile
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const ref = doc(db, 'users', targetUid);
    await updateDoc(ref, {
      role,
      department: department.slice(0, 80),
      site: site.slice(0, 80),
      active,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      entityType: 'UserProfile',
      entityId: targetUid,
      entityLabel: targetUid,
      action: 'ROLE_UPDATED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `Updated user role to ${role} (${department}, ${site})`,
      afterState: `role=${role}, active=${active}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Audit Log (Append-Only)
// -----------------------------------------------------------------------------
export async function logAuditEvent(
  event: Omit<AuditEvent, 'id' | 'createdAt'>
): Promise<void> {
  const id = makeSafeId('aud');
  const path = `auditEvents/${id}`;
  try {
    const payload = cleanForFirestore({
      ...event,
      actorUid: auth.currentUser?.uid || event.actorUid,
      id,
      entityLabel: event.entityLabel?.slice(0, 160),
      reason: event.reason?.slice(0, 400),
      summary: event.summary.slice(0, 500),
      beforeState: event.beforeState?.slice(0, 500),
      afterState: event.afterState?.slice(0, 500),
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'auditEvents', id), payload);
  } catch (error) {
    // Do not break user flow if audit write fails due to non-verified state, but report
    console.warn('Audit log write issue:', error);
  }
}

export async function listAuditEvents(maxRows = 100): Promise<AuditEvent[]> {
  const path = 'auditEvents';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditEvent);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// -----------------------------------------------------------------------------
// Test Master Definitions & Package Master
// -----------------------------------------------------------------------------
export async function listTestDefinitions(isStaff: boolean): Promise<TestDefinition[]> {
  const path = 'testDefinitions';
  try {
    const q = isStaff
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('active', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as TestDefinition)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTestDefinition(
  def: Omit<TestDefinition, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actor: UserProfile
): Promise<void> {
  const path = `testDefinitions/${def.id}`;
  try {
    const ref = doc(db, 'testDefinitions', def.id);
    if (isNew) {
      await setDoc(
        ref,
        cleanForFirestore({
          ...def,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await updateDoc(
        ref,
        cleanForFirestore({
          code: def.code,
          name: def.name,
          category: def.category,
          methodRef: def.methodRef,
          version: def.version,
          publishStatus: def.publishStatus,
          equipment: def.equipment || '',
          methodNotes: def.methodNotes || '',
          remarksLegend: def.remarksLegend || '',
          unitPrice: def.unitPrice,
          leadTimeDays: def.leadTimeDays,
          reportLayout: def.reportLayout,
          parameters: def.parameters,
          criteriaProfiles: def.criteriaProfiles,
          active: def.active,
          updatedAt: serverTimestamp(),
        })
      );
    }
    await logAuditEvent({
      entityType: 'TestDefinition',
      entityId: def.id,
      entityLabel: `${def.code} — ${def.name} (v${def.version})`,
      action: isNew ? 'TEST_MASTER_CREATED' : 'TEST_MASTER_UPDATED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `${isNew ? 'Created' : 'Updated'} test template ${def.code} (${def.publishStatus}, v${def.version}) with ${def.parameters.length} parameter(s) and ${def.criteriaProfiles.length} criteria profile(s).`,
    });
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function listTestPackages(isStaff: boolean): Promise<TestPackage[]> {
  const path = 'testPackages';
  try {
    const q = isStaff
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('active', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as TestPackage)
      .sort((a, b) => a.code.localeCompare(b.code));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTestPackage(
  pkg: Omit<TestPackage, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actor: UserProfile
): Promise<void> {
  const path = `testPackages/${pkg.id}`;
  try {
    const ref = doc(db, 'testPackages', pkg.id);
    if (isNew) {
      await setDoc(
        ref,
        cleanForFirestore({
          ...pkg,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await updateDoc(
        ref,
        cleanForFirestore({
          code: pkg.code,
          name: pkg.name,
          version: pkg.version,
          effectiveFrom: pkg.effectiveFrom,
          effectiveTo: pkg.effectiveTo || '',
          status: pkg.status,
          labScope: pkg.labScope || 'Internal',
          frequencyNote: (pkg.frequencyNote || '').slice(0, 200),
          description: (pkg.description || '').slice(0, 300),
          items: pkg.items,
          active: pkg.active,
          updatedAt: serverTimestamp(),
        })
      );
    }
    await logAuditEvent({
      entityType: 'TestPackage',
      entityId: pkg.id,
      entityLabel: `${pkg.code} — ${pkg.name} (v${pkg.version})`,
      action: isNew ? 'PACKAGE_CREATED' : 'PACKAGE_UPDATED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `${isNew ? 'Created' : 'Updated'} package ${pkg.code} (v${pkg.version}) containing ${pkg.items.length} mapped tests.`,
    });
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Test Requests & RequestTests Subcollection
// -----------------------------------------------------------------------------
export async function listTestRequests(user: UserProfile, isStaff: boolean): Promise<TestRequest[]> {
  const path = 'testRequests';
  try {
    const q = isStaff
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, path),
          where('requesterUid', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(100)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TestRequest);
  } catch (error) {
    // Fallback without orderBy if composite index isn't built yet
    try {
      const qFallback = isStaff
        ? query(collection(db, path), limit(100))
        : query(collection(db, path), where('requesterUid', '==', user.uid), limit(100));
      const snap = await getDocs(qFallback);
      return snap.docs.map((d) => d.data() as TestRequest);
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, path);
    }
  }
}

export async function listRequestTests(requestId: string): Promise<RequestTest[]> {
  const path = `testRequests/${requestId}/requestTests`;
  try {
    const q = query(collection(db, 'testRequests', requestId, 'requestTests'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as RequestTest)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CreateRequestTestDraftInput {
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

export async function createOrUpdateTestRequest(
  requestData: Omit<TestRequest, 'createdAt' | 'updatedAt'>,
  selectedTests: CreateRequestTestDraftInput[],
  isNew: boolean,
  actor: UserProfile
): Promise<string> {
  const reqId = requestData.id;
  const reqPath = `testRequests/${reqId}`;
  const reqTestsPath = `testRequests/${reqId}/requestTests`;
  const reqRef = doc(db, 'testRequests', reqId);

  const normalizedTests = selectedTests.map((t) => {
    const unitPrice = clampNumber(t.unitPrice, 0, 100000, 0);
    const testQty = clampInt(t.testQty, 1, 100, 1);
    const quantity = clampNumber(t.quantity, 0, 100000, 1);
    const leadTimeDays = clampInt(t.leadTimeDays, 0, 180, 4);
    return { ...t, unitPrice, testQty, quantity, leadTimeDays };
  });

  const totalCost = clampNumber(
    Number(
      normalizedTests.reduce((acc, t) => acc + t.unitPrice * t.testQty, 0).toFixed(2)
    ),
    0,
    1000000,
    0
  );
  const testCount = clampInt(normalizedTests.length, 0, 100, 0);

  const editableFields = {
    status: requestData.status,
    department: safeStr(requestData.department, 80, 'Internal Lab K1'),
    labName: safeStr(requestData.labName, 100, 'Internal Lab K1 (Kenpark Bangladesh)'),
    buyer: safeStr(requestData.buyer, 80, 'American Eagle'),
    styleNo: safeStr(requestData.styleNo, 80, 'N/A'),
    legalCompany: safeStr(requestData.legalCompany, 120, 'Kenpark Bangladesh (Pvt.) Ltd. (K-1)'),
    attentionTo: safeStr(requestData.attentionTo, 120, 'Lab Coordinator'),
    colorCode: safeStr(requestData.colorCode, 80, 'N/A'),
    season: safeStr(requestData.season, 40, 'H1-27'),
    division: safeStr(requestData.division, 80, 'LADIES WEAR'),
    sampleType: safeStr(requestData.sampleType, 80, 'Garment (Wash)'),
    sampleDescription: isNew ? optStr(requestData.sampleDescription, 300) : safeStr(requestData.sampleDescription, 300),
    fabricSupplier: safeStr(requestData.fabricSupplier, 120, 'N/A'),
    fabricRef: safeStr(requestData.fabricRef, 80, 'N/A'),
    reportDeliveryType: safeStr(requestData.reportDeliveryType, 60, 'Regular'),
    shuttleReason: isNew ? optStr(requestData.shuttleReason, 120) : safeStr(requestData.shuttleReason, 120),
    noOfSample: clampNumber(requestData.noOfSample, 0, 10000, 1),
    endUse: isNew ? optStr(requestData.endUse, 80) : safeStr(requestData.endUse, 80),
    performanceCode: isNew ? optStr(requestData.performanceCode, 60) : safeStr(requestData.performanceCode, 60),
    authorizedBy: isNew ? optStr(requestData.authorizedBy, 120) : safeStr(requestData.authorizedBy, 120),
    returnType: isNew ? optStr(requestData.returnType, 60) : safeStr(requestData.returnType, 60),
    garmentFinishDetails: isNew ? optStr(requestData.garmentFinishDetails, 500) : safeStr(requestData.garmentFinishDetails, 500),
    fabricFinishDetails: isNew ? optStr(requestData.fabricFinishDetails, 500) : safeStr(requestData.fabricFinishDetails, 500),
    countryOfOrigin: isNew ? optStr(requestData.countryOfOrigin, 80) : safeStr(requestData.countryOfOrigin, 80),
    countryOfDestination: isNew ? optStr(requestData.countryOfDestination, 80) : safeStr(requestData.countryOfDestination, 80),
    fabricPurchaseWeight: clampNumber(requestData.fabricPurchaseWeight, 0, 10000, 0),
    fabricPurchaseWeightUom: isNew ? optStr(requestData.fabricPurchaseWeightUom, 20) : safeStr(requestData.fabricPurchaseWeightUom, 20),
    productionStage: safeStr(requestData.productionStage, 60, 'Pilot'),
    fibreContent: safeStr(requestData.fibreContent, 240, 'N/A'),
    printAccSupplier: isNew ? optStr(requestData.printAccSupplier, 120) : safeStr(requestData.printAccSupplier, 120),
    isCustomerRequirement: Boolean(requestData.isCustomerRequirement),
    isRsl: Boolean(requestData.isRsl),
    expectedDate: safeStr(requestData.expectedDate, 24, new Date().toISOString().slice(0, 10)),
    specialRemarks: isNew ? optStr(requestData.specialRemarks, 500) : safeStr(requestData.specialRemarks, 500),
    packageId: isNew ? optStr(requestData.packageId, 128) : safeStr(requestData.packageId, 128),
    packageCode: isNew ? optStr(requestData.packageCode, 20) : safeStr(requestData.packageCode, 20),
    packageName: isNew ? optStr(requestData.packageName, 120) : safeStr(requestData.packageName, 120),
    otherTests: isNew ? optStr(requestData.otherTests, 300) : safeStr(requestData.otherTests, 300),
    careInstructions: requestData.careInstructions || {},
    totalCost,
    testCount,
  };

  // Step 1: Create or update parent TestRequest document
  try {
    if (isNew) {
      await setDoc(
        reqRef,
        cleanForFirestore({
          id: reqId,
          requestNo: safeStr(requestData.requestNo, 60, `REQ-${Date.now()}`),
          requisitionId: optStr(requestData.requisitionId, 40),
          rowVersion: 1,
          requesterUid: auth.currentUser?.uid || actor.uid,
          requesterName: safeStr(actor.displayName || requestData.requesterName, 120, 'Lab User'),
          ...editableFields,
          completedTestCount: 0,
          approvedTestCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      const existingSnap = await getDoc(reqRef);
      if (existingSnap.exists()) {
        const current = existingSnap.data() as TestRequest;
        if (current.rowVersion !== requestData.rowVersion) {
          throw new Error(
            'CONFLICT_409: This request was modified by another user. Please refresh and try again.'
          );
        }
      }
      await updateDoc(
        reqRef,
        cleanForFirestore({
          ...editableFields,
          rowVersion: clampInt(requestData.rowVersion + 1, 1, 1000000, 2),
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, reqPath);
  }

  // Step 2: Replace old draft tests (if editing) and write snapshotted RequestTests individually
  try {
    if (!isNew) {
      const oldTests = await listRequestTests(reqId);
      await runInParallelChunks(oldTests, (old) =>
        deleteDoc(doc(db, 'testRequests', reqId, 'requestTests', old.id))
      );
    }

    const rtPayloads = normalizedTests.map((item, idx) => {
      const rtId = makeSafeId('rt');
      const { createdAt: _c, updatedAt: _u, ...defSnap } = item.definition;
      const { profile } = resolveCriteriaProfile(item.definition, editableFields.buyer);
      const rtDoc: RequestTest = {
        id: rtId,
        requestId: reqId,
        testId: safeStr(item.definition.id, 128),
        testCode: safeStr(item.definition.code, 40, 'TEST'),
        testName: safeStr(item.definition.name, 160, 'Lab Test'),
        methodRef: safeStr(item.definition.methodRef, 120, 'In-House'),
        category: safeStr(item.definition.category, 80, 'General'),
        displayOrder: clampInt(idx + 1, 0, 200, idx + 1),
        itemLabel: safeStr(item.itemLabel, 120, `${editableFields.styleNo}-${editableFields.sampleType}`),
        description: safeStr(item.description, 200, editableFields.sampleDescription || 'Specification'),
        quantity: item.quantity,
        uom: safeStr(item.uom, 20, 'PCS'),
        duration: safeStr(item.duration, 40, `${item.leadTimeDays} Day`),
        unitPrice: item.unitPrice,
        testQty: item.testQty,
        totalPrice: Number((item.unitPrice * item.testQty).toFixed(2)),
        leadTimeDays: item.leadTimeDays,
        remarks: safeStr(item.remarks, 300, 'N/A'),
        scopeLabel: safeStr(item.scopeLabel, 80, 'All'),
        definitionSnapshot: defSnap,
        criteriaSnapshot: profile,
        status: 'Pending',
        revision: 1,
        rowVersion: 1,
        resultValues: {},
        revisionHistory: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      return { rtId, payload: cleanForFirestore(rtDoc) };
    });

    await runInParallelChunks(rtPayloads, ({ rtId, payload }) =>
      setDoc(doc(db, 'testRequests', reqId, 'requestTests', rtId), payload)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, reqTestsPath);
  }

  await logAuditEvent({
    entityType: 'TestRequest',
    entityId: reqId,
    entityLabel: `${requestData.requestNo} (${editableFields.buyer} / ${editableFields.styleNo})`,
    action:
      requestData.status === 'Submitted'
        ? 'REQUEST_SUBMITTED'
        : isNew
        ? 'REQUEST_DRAFT_CREATED'
        : 'REQUEST_DRAFT_UPDATED',
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    summary: `${requestData.status === 'Submitted' ? 'Submitted' : 'Saved draft'} requisition ${requestData.requestNo} with package ${editableFields.packageCode || 'Custom'} (${normalizedTests.length} snapshotted tests, $${totalCost.toFixed(2)}).`,
    afterState: `status=${requestData.status}, tests=${normalizedTests.length}`,
  });

  return reqId;
}

export async function acknowledgeSampleReceipt(
  request: TestRequest,
  receipt: SampleReceipt,
  actor: UserProfile
): Promise<void> {
  const path = `testRequests/${request.id}`;
  try {
    const newStatus: RequestStatus =
      receipt.decision === 'Accepted' ? 'Acknowledged' : 'Rejected';
    await updateDoc(
      doc(db, 'testRequests', request.id),
      cleanForFirestore({
        status: newStatus,
        rowVersion: request.rowVersion + 1,
        receipt,
        updatedAt: serverTimestamp(),
      })
    );
    await logAuditEvent({
      entityType: 'TestRequest',
      entityId: request.id,
      entityLabel: `${request.requestNo} (${request.styleNo})`,
      action: receipt.decision === 'Accepted' ? 'SAMPLE_ACKNOWLEDGED' : 'SAMPLE_REJECTED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      reason: receipt.decisionReason || receipt.discrepancyRemarks || '',
      summary: `${receipt.decision} sample ${receipt.sampleId} (${receipt.receivedQty} ${receipt.receivedUnit}, Condition: ${receipt.condition}).`,
      beforeState: `status=${request.status}`,
      afterState: `status=${newStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveTestResultValues(
  request: TestRequest,
  requestTest: RequestTest,
  resultValues: Record<string, ParameterEntryValue>,
  testRemarks: string,
  submitForReview: boolean,
  actor: UserProfile
): Promise<{ updatedTest: RequestTest; validationErrors: Record<string, string> }> {
  const rtPath = `testRequests/${request.id}/requestTests/${requestTest.id}`;
  try {
    const { evaluation, validationErrors } = evaluateTestRun(
      requestTest.definitionSnapshot,
      requestTest.criteriaSnapshot,
      request.buyer,
      resultValues
    );

    if (submitForReview && Object.keys(validationErrors).length > 0) {
      return { updatedTest: requestTest, validationErrors };
    }

    // Optimistic concurrency check (UAT-09)
    const rtRef = doc(db, 'testRequests', request.id, 'requestTests', requestTest.id);
    const latestSnap = await getDoc(rtRef);
    if (latestSnap.exists()) {
      const current = latestSnap.data() as RequestTest;
      if (current.rowVersion !== requestTest.rowVersion) {
        throw new Error(
          'CONFLICT_409: Another technician saved changes to this test. Reloading latest values to prevent overwrite.'
        );
      }
    }

    const newTestStatus: RequestTestStatus = submitForReview ? 'Results Entered' : 'In Progress';
    const performedAt = new Date().toISOString();

    await updateDoc(
      rtRef,
      cleanForFirestore({
        status: newTestStatus,
        rowVersion: requestTest.rowVersion + 1,
        resultValues,
        testRemarks: testRemarks.slice(0, 400),
        evaluation,
        assignedToUid: requestTest.assignedToUid || actor.uid,
        assignedToName: requestTest.assignedToName || actor.displayName,
        performedByUid: actor.uid,
        performedByName: actor.displayName,
        performedAt,
        updatedAt: serverTimestamp(),
      })
    );

    // Recalculate parent request progress
    const allTests = await listRequestTests(request.id);
    const activeTests = allTests.filter((t) => t.status !== 'Cancelled');
    const completedCount = activeTests.filter((t) =>
      ['Results Entered', 'Approved'].includes(t.status)
    ).length;
    const allEntered =
      activeTests.length > 0 && completedCount === activeTests.length;
    const nextReqStatus: RequestStatus = allEntered ? 'Results Entered' : 'In Progress';

    await updateDoc(doc(db, 'testRequests', request.id), {
      status: nextReqStatus,
      rowVersion: request.rowVersion + 1,
      completedTestCount: completedCount,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      entityType: 'RequestTest',
      entityId: requestTest.id,
      entityLabel: `${request.requestNo} · ${requestTest.testName}`,
      action: submitForReview ? 'RESULTS_SUBMITTED' : 'RESULTS_DRAFT_SAVED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `${submitForReview ? 'Submitted' : 'Saved draft'} results for ${requestTest.testName} (Rev ${requestTest.revision}). Outcome: ${evaluation.overallOutcome} (${evaluation.criteriaSource} criteria).`,
      beforeState: `status=${requestTest.status}`,
      afterState: `status=${newTestStatus}, outcome=${evaluation.overallOutcome}`,
    });

    const updatedTest: RequestTest = {
      ...requestTest,
      status: newTestStatus,
      rowVersion: requestTest.rowVersion + 1,
      resultValues,
      testRemarks,
      evaluation,
      performedByUid: actor.uid,
      performedByName: actor.displayName,
      performedAt,
    };

    return { updatedTest, validationErrors: {} };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, rtPath);
  }
}

export async function reviewRequestTest(
  request: TestRequest,
  requestTest: RequestTest,
  decision: 'Approved' | 'Returned for Correction' | 'Rejected',
  reason: string,
  actor: UserProfile,
  effectiveRole: UserRole
): Promise<void> {
  const rtPath = `testRequests/${request.id}/requestTests/${requestTest.id}`;

  // Segregation of Duties guard (UAT-08)
  if (effectiveRole === 'Lab Technician' || effectiveRole === 'Requester' || effectiveRole === 'Lab Receiver') {
    throw new Error('FORBIDDEN_403: Your active role is not authorized to approve or review test results.');
  }
  if (
    decision === 'Approved' &&
    effectiveRole !== 'Lab Admin' &&
    requestTest.performedByUid === actor.uid
  ) {
    throw new Error(
      'SEGREGATION_OF_DUTIES_403: Reviewers cannot approve test results they entered themselves.'
    );
  }
  if ((decision === 'Returned for Correction' || decision === 'Rejected') && !reason.trim()) {
    throw new Error('VALIDATION_400: A reason is mandatory when returning or rejecting a test result.');
  }

  try {
    const rtRef = doc(db, 'testRequests', request.id, 'requestTests', requestTest.id);
    const reviewedAt = new Date().toISOString();

    let nextRevision = requestTest.revision;
    const history: ResultRevisionEntry[] = [...(requestTest.revisionHistory || [])];

    if (decision === 'Returned for Correction') {
      // Preserve prior revision in audit history (UAT-07)
      history.push({
        revision: requestTest.revision,
        performedByName: requestTest.performedByName || 'Technician',
        performedAt: requestTest.performedAt || reviewedAt,
        overallOutcome: requestTest.evaluation?.overallOutcome || 'Not Evaluated',
        returnedByName: actor.displayName,
        returnedAt: reviewedAt,
        returnReason: reason.trim(),
        resultValuesSnapshot: requestTest.resultValues,
      });
      nextRevision = requestTest.revision + 1;
    }

    await updateDoc(
      rtRef,
      cleanForFirestore({
        status: decision,
        rowVersion: requestTest.rowVersion + 1,
        revision: nextRevision,
        reviewedByUid: actor.uid,
        reviewedByName: actor.displayName,
        reviewedAt,
        reviewReason: reason.trim().slice(0, 400),
        revisionHistory: history.slice(-25),
        updatedAt: serverTimestamp(),
      })
    );

    // Recalculate parent request approval status
    const allTests = await listRequestTests(request.id);
    const activeTests = allTests.filter((t) => t.status !== 'Cancelled');
    const approvedCount = activeTests.filter((t) => t.status === 'Approved').length;
    const hasReturned = activeTests.some((t) => t.status === 'Returned for Correction');
    const hasRejected = activeTests.some((t) => t.status === 'Rejected');

    let nextReqStatus: RequestStatus = 'Under Review';
    if (hasReturned) {
      nextReqStatus = 'Returned for Correction';
    } else if (hasRejected) {
      nextReqStatus = 'Rejected';
    } else if (activeTests.length > 0 && approvedCount === activeTests.length) {
      nextReqStatus = 'Approved';
    }

    await updateDoc(doc(db, 'testRequests', request.id), {
      status: nextReqStatus,
      rowVersion: request.rowVersion + 1,
      approvedTestCount: approvedCount,
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      entityType: 'RequestTest',
      entityId: requestTest.id,
      entityLabel: `${request.requestNo} · ${requestTest.testName}`,
      action:
        decision === 'Approved'
          ? 'RESULT_APPROVED'
          : decision === 'Returned for Correction'
          ? 'RESULT_RETURNED'
          : 'RESULT_REJECTED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: effectiveRole,
      reason: reason.trim(),
      summary: `${decision} ${requestTest.testName} (Rev ${requestTest.revision})${reason ? `: ${reason}` : ''}`,
      beforeState: `status=${requestTest.status}, rev=${requestTest.revision}`,
      afterState: `status=${decision}, rev=${nextRevision}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, rtPath);
  }
}

export async function issueOfficialTestReport(
  request: TestRequest,
  tests: RequestTest[],
  approverTitle: string,
  testStandard: string,
  resultRemarks: string,
  weight3HL: string,
  actor: UserProfile
): Promise<ReportSnapshot> {
  const reportId = makeSafeId('rep');
  const reportPath = `reportSnapshots/${reportId}`;
  try {
    const activeTests = tests.filter((t) => t.status !== 'Cancelled');
    const outcomes = activeTests.map((t) => t.evaluation?.overallOutcome || 'Not Evaluated');
    let overallOutcome: EvaluationStatus = 'Pass';
    if (outcomes.includes('Fail')) overallOutcome = 'Fail';
    else if (outcomes.every((o) => o === 'Data')) overallOutcome = 'Data';
    else if (outcomes.includes('Not Evaluated')) overallOutcome = 'Not Evaluated';

    const nextRev = (request.reportRevision || 0) + 1;
    const reportNo =
      request.reportNo ||
      `KPLAB1-${new Date().getFullYear().toString().slice(-2)}${String(
        Math.floor(10000000 + Math.random() * 89999999)
      )}`;

    const issuedDateDisplay = new Date().toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    const { createdAt: _rc, updatedAt: _ru, ...cleanReq } = request;
    const cleanTests = activeTests.map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest);

    const updatedReqForSnap = {
      ...cleanReq,
      status: 'Report Issued' as RequestStatus,
      reportNo,
      reportRevision: nextRev,
      overallOutcome,
      testStandard: testStandard || request.testStandard || '',
      resultRemarks: resultRemarks || request.resultRemarks || '',
      weight3HL: weight3HL || request.weight3HL || '',
    };

    const verificationHash = generateVerificationHash(
      `${reportNo}|${nextRev}|${request.id}|${overallOutcome}|${cleanTests.length}`
    );

    const snapshotDoc: ReportSnapshot = {
      id: reportId,
      reportNo,
      requestId: request.id,
      requestNo: request.requestNo,
      revision: nextRev,
      buyer: request.buyer,
      styleNo: request.styleNo,
      overallOutcome,
      approverName: actor.displayName,
      approverTitle: approverTitle || 'Laboratory - Divisional Manager',
      approverEmail: actor.email,
      issuedByUid: auth.currentUser?.uid || actor.uid,
      verificationHash,
      snapshotData: {
        request: updatedReqForSnap,
        tests: cleanTests,
        issuedDateDisplay,
      },
      issuedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'reportSnapshots', reportId), cleanForFirestore(snapshotDoc));

    await updateDoc(
      doc(db, 'testRequests', request.id),
      cleanForFirestore({
        status: 'Report Issued',
        rowVersion: request.rowVersion + 1,
        reportNo,
        reportRevision: nextRev,
        overallOutcome,
        testStandard: testStandard || request.testStandard || '',
        resultRemarks: resultRemarks || request.resultRemarks || '',
        weight3HL: weight3HL || request.weight3HL || '',
        updatedAt: serverTimestamp(),
      })
    );

    await logAuditEvent({
      entityType: 'ReportSnapshot',
      entityId: reportId,
      entityLabel: `${reportNo} (Rev ${nextRev})`,
      action: 'REPORT_ISSUED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `Issued immutable Test Report ${reportNo} (Rev ${nextRev}, Hash: ${verificationHash}) for ${request.requestNo}. Overall outcome: ${overallOutcome}.`,
      afterState: `reportNo=${reportNo}, rev=${nextRev}, outcome=${overallOutcome}`,
    });

    return snapshotDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, reportPath);
  }
}

export async function cancelTestRequest(
  request: TestRequest,
  reason: string,
  actor: UserProfile
): Promise<void> {
  const path = `testRequests/${request.id}`;
  try {
    await updateDoc(doc(db, 'testRequests', request.id), {
      status: 'Cancelled',
      rowVersion: request.rowVersion + 1,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      entityType: 'TestRequest',
      entityId: request.id,
      entityLabel: request.requestNo,
      action: 'REQUEST_CANCELLED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      reason,
      summary: `Cancelled request ${request.requestNo}: ${reason}`,
      beforeState: `status=${request.status}`,
      afterState: 'status=Cancelled',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listReportSnapshots(requestId?: string): Promise<ReportSnapshot[]> {
  const path = 'reportSnapshots';
  try {
    const q = requestId
      ? query(collection(db, path), where('requestId', '==', requestId), limit(30))
      : query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ReportSnapshot)
      .sort((a, b) => b.revision - a.revision);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// -----------------------------------------------------------------------------
// Guarded Seed Helper (Admin-Triggered or First-Time Setup)
// -----------------------------------------------------------------------------
export async function checkSeedStatus(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'appMeta', 'seed_sentinel'));
    return snap.exists() && snap.data()?.seeded === true;
  } catch {
    return false;
  }
}

export async function seedInitialLabData(actor: UserProfile): Promise<void> {
  try {
    // 1. Seed Test Definitions individually in parallel waves
    const defs = buildSeedTestDefinitions(actor.uid);
    const defMap = new Map<string, Omit<TestDefinition, 'createdAt' | 'updatedAt'>>();
    defs.forEach((d) => defMap.set(d.id, d));

    await runInParallelChunks(defs, (d) =>
      setDoc(
        doc(db, 'testDefinitions', d.id),
        cleanForFirestore({
          ...d,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      )
    );

    // 2. Seed Test Packages (G1, G2, G3 Internal + External)
    const pkgs = buildSeedTestPackages(actor.uid);
    const pkgMap = new Map<string, Omit<TestPackage, 'createdAt' | 'updatedAt'>>();
    pkgs.forEach((p) => pkgMap.set(p.id, p));

    await runInParallelChunks(pkgs, (p) =>
      setDoc(
        doc(db, 'testPackages', p.id),
        cleanForFirestore({
          ...p,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      )
    );

    // 3. Seed 3 Realistic Sample Requests (Parents first for Master Gate!)
    const seedReqs = buildSeedRequests(actor.uid, actor.displayName);
    for (const req of seedReqs) {
      await setDoc(
        doc(db, 'testRequests', req.id),
        cleanForFirestore({
          ...req,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    // 4. Populate snapshotted RequestTests for each request (in safe chunks of 4)
    // Request 1: Levi's KPLAB1-2611451892 (Exact 14 tests Approved from attached PDF report)
    const levisReq = seedReqs[0];
    const levisTestsForReport: Omit<RequestTest, 'createdAt' | 'updatedAt'>[] = [];

    LEVIS_PILOT_TEST_IDS.forEach((testId, idx) => {
      const def = defMap.get(testId);
      if (!def) return;
      const { profile } = resolveCriteriaProfile(def, levisReq.buyer);
      const seedRes = LEVIS_PILOT_SEED_RESULTS[testId] || { values: {} };
      const { evaluation } = evaluateTestRun(def, profile, levisReq.buyer, seedRes.values);
      const rtId = `rt_levis_${idx + 1}`;

      const rtClean: Omit<RequestTest, 'createdAt' | 'updatedAt'> = {
        id: rtId,
        requestId: levisReq.id,
        testId: def.id,
        testCode: def.code,
        testName: def.name,
        methodRef: def.methodRef,
        category: def.category,
        displayOrder: idx + 1,
        itemLabel: `${levisReq.styleNo}-${levisReq.sampleType}`,
        description: levisReq.sampleDescription || '726 HR FLARE',
        quantity: 1,
        uom: 'PCS',
        duration: `${def.leadTimeDays} Day`,
        unitPrice: def.unitPrice,
        testQty: 1,
        totalPrice: def.unitPrice,
        leadTimeDays: def.leadTimeDays,
        remarks: 'N/A',
        scopeLabel: testId === 'td_cf_ozone' ? 'Wash/shade condition' : 'All',
        definitionSnapshot: def,
        criteriaSnapshot: profile,
        assignedToUid: 'tech_k1_demo',
        assignedToName: 'Md. Rafiqul Islam',
        status: 'Approved',
        revision: 1,
        rowVersion: 3,
        resultValues: seedRes.values,
        testRemarks: seedRes.testRemarks || '',
        evaluation,
        performedByUid: 'tech_k1_demo',
        performedByName: 'Md. Rafiqul Islam',
        performedAt: '2026-12-03T14:20:00.000Z',
        reviewedByUid: actor.uid,
        reviewedByName: 'Shalden Fernandez',
        reviewedAt: '2026-12-06T09:40:00.000Z',
        reviewReason: 'Verified against Global S3/4 2026 standards.',
        revisionHistory: [],
      };
      levisTestsForReport.push(rtClean);
    });

    await runInParallelChunks(levisTestsForReport, (rtClean) =>
      setDoc(
        doc(db, 'testRequests', levisReq.id, 'requestTests', rtClean.id),
        cleanForFirestore({
          ...rtClean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      )
    );

    // Immutable Report Snapshot for Levi's KPLAB1-2611451892
    const reportId = 'rep_kplab1_2611451892_r1';
    const levisSnap: ReportSnapshot = {
      id: reportId,
      reportNo: 'KPLAB1-2611451892',
      requestId: levisReq.id,
      requestNo: levisReq.requestNo,
      revision: 1,
      buyer: levisReq.buyer,
      styleNo: levisReq.styleNo,
      overallOutcome: 'Fail',
      approverName: 'Shalden Fernandez',
      approverTitle: 'Laboratory - Divisional Manager',
      approverEmail: 'Shalden.Fernandez@hirdaramani.com',
      issuedByUid: actor.uid,
      verificationHash: generateVerificationHash('KPLAB1-2611451892|1|req_kplab1_451892'),
      snapshotData: {
        request: levisReq,
        tests: levisTestsForReport,
        issuedDateDisplay: '6-Dec-2026',
      },
      issuedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'reportSnapshots', reportId), cleanForFirestore(levisSnap));

    // Request 2: American Eagle G2 In Progress (6 tests: 3 entered, 3 pending)
    const aeReq = seedReqs[1];
    const aeTestIds = [
      'td_cf_crocking',
      'td_ph_value',
      'td_fabric_weight',
      'td_skewness',
      'td_dimensional_stability',
      'td_stretch_recovery',
    ];
    const aePayloads: { rtId: string; data: Record<string, unknown> }[] = [];
    aeTestIds.forEach((tid, idx) => {
      const def = defMap.get(tid);
      if (!def) return;
      const { profile } = resolveCriteriaProfile(def, aeReq.buyer);
      const rtId = `rt_ae_${idx + 1}`;
      let values: Record<string, ParameterEntryValue> = {};
      let status: RequestTestStatus = 'Pending';
      let evaluation = undefined;

      if (tid === 'td_cf_crocking') {
        values = { dry: { value: 4.5 }, wet: { value: 3 } };
        evaluation = evaluateTestRun(def, profile, aeReq.buyer, values).evaluation;
        status = 'Results Entered';
      } else if (tid === 'td_ph_value') {
        values = { ph_reading: { value: 6.4 } };
        evaluation = evaluateTestRun(def, profile, aeReq.buyer, values).evaluation;
        status = 'Results Entered';
      } else if (tid === 'td_fabric_weight') {
        values = { gsm: { repeats: [398, 401, 404], value: 401 } };
        evaluation = evaluateTestRun(def, profile, aeReq.buyer, values).evaluation;
        status = 'Results Entered';
      }

      aePayloads.push({
        rtId,
        data: cleanForFirestore({
          id: rtId,
          requestId: aeReq.id,
          testId: def.id,
          testCode: def.code,
          testName: def.name,
          methodRef: def.methodRef,
          category: def.category,
          displayOrder: idx + 1,
          itemLabel: 'Felt/Reinforcement',
          description: aeReq.sampleDescription || 'Specification',
          quantity: 1,
          uom: 'MTR',
          duration: `${def.leadTimeDays} Day`,
          unitPrice: def.unitPrice,
          testQty: 1,
          totalPrice: def.unitPrice,
          leadTimeDays: def.leadTimeDays,
          remarks: 'N/A',
          scopeLabel: idx >= 2 && idx <= 3 ? 'American Eagle' : 'All',
          definitionSnapshot: def,
          criteriaSnapshot: profile,
          assignedToUid: 'tech_k1_demo',
          assignedToName: 'Sadia Afrin',
          status,
          revision: 1,
          rowVersion: status === 'Results Entered' ? 2 : 1,
          resultValues: values,
          evaluation,
          performedByUid: status === 'Results Entered' ? 'tech_k1_demo' : undefined,
          performedByName: status === 'Results Entered' ? 'Sadia Afrin' : undefined,
          performedAt: status === 'Results Entered' ? '2026-12-26T11:10:00.000Z' : undefined,
          revisionHistory: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      });
    });

    await runInParallelChunks(aePayloads, (item) =>
      setDoc(doc(db, 'testRequests', aeReq.id, 'requestTests', item.rtId), item.data)
    );

    // Request 3: Levi's G1 Submitted (awaiting lab acknowledgement)
    const req3 = seedReqs[2];
    const g1 = pkgMap.get('pkg_g1')!;
    const g1ForLevis = g1.items.filter((item) => {
      if (item.scopeType !== 'Brand specific') return true;
      const brands = item.brandNames && item.brandNames.length > 0
        ? item.brandNames
        : item.brandName
        ? [item.brandName]
        : [];
      return brands.some((b) => b.toLowerCase() === req3.buyer.toLowerCase());
    });
    const req3Payloads: { rtId: string; data: Record<string, unknown> }[] = [];
    g1ForLevis.forEach((item, idx) => {
      const def = defMap.get(item.testId);
      if (!def) return;
      const { profile } = resolveCriteriaProfile(def, req3.buyer);
      const rtId = `rt_req3_${idx + 1}`;
      req3Payloads.push({
        rtId,
        data: cleanForFirestore({
          id: rtId,
          requestId: req3.id,
          testId: def.id,
          testCode: def.code,
          testName: def.name,
          methodRef: def.methodRef,
          category: def.category,
          displayOrder: idx + 1,
          itemLabel: `${req3.styleNo}-${req3.sampleType}`,
          description: req3.sampleDescription || '501 ORIGINAL STRAIGHT',
          quantity: 1,
          uom: 'PCS',
          duration: `${def.leadTimeDays} Day`,
          unitPrice: def.unitPrice,
          testQty: 1,
          totalPrice: def.unitPrice,
          leadTimeDays: def.leadTimeDays,
          remarks: (item.conditionNote || 'N/A').slice(0, 300),
          scopeLabel: (item.scopeType === 'Brand specific' ? req3.buyer : item.scopeType).slice(0, 80),
          definitionSnapshot: def,
          criteriaSnapshot: profile,
          status: 'Pending',
          revision: 1,
          rowVersion: 1,
          resultValues: {},
          revisionHistory: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      });
    });

    await runInParallelChunks(req3Payloads, (item) =>
      setDoc(doc(db, 'testRequests', req3.id, 'requestTests', item.rtId), item.data)
    );

    // Mark sentinel
    await setDoc(
      doc(db, 'appMeta', 'seed_sentinel'),
      cleanForFirestore({
        id: 'seed_sentinel',
        seeded: true,
        seededBy: actor.uid,
        lastRequestSeq: 451894,
        lastReportSeq: 2611451892,
        updatedAt: serverTimestamp(),
      })
    );

    await logAuditEvent({
      entityType: 'TestPackage',
      entityId: 'seed_sentinel',
      entityLabel: 'Initial Garment Lab Catalog',
      action: 'LAB_CATALOG_SEEDED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary:
        `Loaded ${defs.length} garment test templates, ${pkgs.length} official G1/G2/G3 Internal & External packages, and 3 sample requisitions including Levi's KPLAB1-2611451892.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedInitialLabData');
  }
}

/**
 * Safely upserts the official Test Master templates and G1/G2/G3 (Internal + External)
 * Test Package Master records into Firestore without modifying any existing test requests.
 */
export async function syncMasterCatalogFromSpec(
  actor: UserProfile
): Promise<{ definitionsCount: number; packagesCount: number }> {
  try {
    const defs = buildSeedTestDefinitions(actor.uid);
    const pkgs = buildSeedTestPackages(actor.uid);

    // Inspect existing document IDs so updates preserve immutable createdAt & createdBy
    const [existingDefSnap, existingPkgSnap] = await Promise.all([
      getDocs(query(collection(db, 'testDefinitions'), limit(200))),
      getDocs(query(collection(db, 'testPackages'), limit(100))),
    ]);
    const existingDefIds = new Set(existingDefSnap.docs.map((d) => d.id));
    const existingPkgIds = new Set(existingPkgSnap.docs.map((d) => d.id));

    await runInParallelChunks(defs, (def) => {
      const ref = doc(db, 'testDefinitions', def.id);
      if (existingDefIds.has(def.id)) {
        return updateDoc(
          ref,
          cleanForFirestore({
            code: def.code,
            name: def.name,
            category: def.category,
            methodRef: def.methodRef,
            version: def.version,
            publishStatus: def.publishStatus,
            equipment: def.equipment || '',
            methodNotes: def.methodNotes || '',
            remarksLegend: def.remarksLegend || '',
            unitPrice: def.unitPrice,
            leadTimeDays: def.leadTimeDays,
            reportLayout: def.reportLayout,
            parameters: def.parameters,
            criteriaProfiles: def.criteriaProfiles,
            active: def.active,
            updatedAt: serverTimestamp(),
          })
        );
      }
      return setDoc(
        ref,
        cleanForFirestore({
          ...def,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runInParallelChunks(pkgs, (pkg) => {
      const ref = doc(db, 'testPackages', pkg.id);
      if (existingPkgIds.has(pkg.id)) {
        return updateDoc(
          ref,
          cleanForFirestore({
            code: pkg.code,
            name: pkg.name,
            version: pkg.version,
            effectiveFrom: pkg.effectiveFrom,
            effectiveTo: pkg.effectiveTo || '',
            status: pkg.status,
            labScope: pkg.labScope || 'Internal',
            frequencyNote: (pkg.frequencyNote || '').slice(0, 200),
            description: (pkg.description || '').slice(0, 300),
            items: pkg.items,
            active: pkg.active,
            updatedAt: serverTimestamp(),
          })
        );
      }
      return setDoc(
        ref,
        cleanForFirestore({
          ...pkg,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    await logAuditEvent({
      entityType: 'TestPackage',
      entityId: 'official_g1_g2_g3_catalog',
      entityLabel: 'Official G1/G2/G3 Internal & External Package Master',
      action: 'MASTER_CATALOG_SYNCED',
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `Synced ${defs.length} Test Master templates and ${pkgs.length} Test Packages (G1/G2/G3 Internal Kenpark Lab + G1-EXT/G2-EXT/G3-EXT External Lab) without modifying existing requests.`,
    });

    return { definitionsCount: defs.length, packagesCount: pkgs.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'syncMasterCatalogFromSpec');
  }
}
