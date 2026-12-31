# HBD Unified Lab Test Suite — Complete Software Documentation

**System:** HBD Unified Lab Test Suite (Garment Industry Laboratory Information Management System)  
**Organization:** Hirdaramani Bangladesh · Kenpark Bangladesh (Pvt.) Ltd. (Internal Lab K-1)  
**Document Version:** 1.0  
**Last Updated:** 2026-12-30  

---

## Table of Contents

1. [Technical Documentation](#1-technical-documentation)
2. [Software Architecture](#2-software-architecture)
3. [Database Model](#3-database-model)
4. [Application Design](#4-application-design)
5. [Deployment Guide](#5-deployment-guide)
6. [Security Documentation](#6-security-documentation)

---

# 1. Technical Documentation

**Application:** HBD Unified Lab Test Suite  
**Target Domain:** Garment & Textile Laboratory Information Management System (LIMS)  
**Evaluation Engine Version:** `2026.1.0`  

---

## 1.1 System Overview

The **HBD Unified Lab Test Suite** is a metadata-driven single-page web application (SPA) built for Hirdaramani Bangladesh (Kenpark Lab K-1). Because garment testing spans heterogeneous international standards—including **AATCC**, **ASTM**, **ISO**, and buyer-specific protocols (**Levi's LS&CO**, **American Eagle**, **PVH**, **Kontoor**, **Country Road**, **Ralph Lauren**)—each test uses different measurement systems (gray-scale half-grades, warp/weft tear/tensile forces with failure modes, before/after dimensional shrinkage percentages, signed twist tolerances, dual-unit fabric weight GSM/oz·yd², qualitative spot tests, and multi-item visual observation checklists).

Rather than hardcoding separate forms and evaluation routines per test, the software implements a **Unified Metadata-Driven Test Master** coupled with a **Deterministic Evaluation Engine** and **Immutable Request-Time Snapshotting** backed by Firebase Firestore Enterprise and Firebase Authentication.

---

## 1.2 Technology Stack

| Layer | Technology | Version | Purpose |
|---|---|---|---|
| **UI Framework** | React + React DOM | `^19.0.1` | Functional components, hooks, strict declarative UI |
| **Language** | TypeScript | `^7.0.2` | End-to-end static typing across domain models, evaluation engine, and Firestore services |
| **Build & Dev Server** | Vite + `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` | Fast ESM dev server (`port 3000`) and optimized production bundle |
| **Styling** | Tailwind CSS + `@tailwindcss/vite` | `^4.3.3` | Utility-first styling, custom typography tokens, and `@media print` A4 PDF stylesheet |
| **Icons** | `lucide-react` | `^0.546.0` | Crisp UI iconography |
| **Database & Auth** | Firebase Web SDK (`firebase/app`, `firebase/auth`, `firebase/firestore`) | `^13.5.1` | Google OAuth authentication (`signInWithPopup`) and Cloud Firestore Enterprise database |
| **Security Linting** | ESLint + `@firebase/eslint-plugin-security-rules` | `^10.17.0` / `^0.0.2` | Static analysis and security linting for `firestore.rules` |
| **TypeScript Execution** | `tsx` | `^4.21.0` | Local TypeScript script execution and validation |

---

## 1.3 Repository Structure

```text
/
├── index.html                          # HTML entry point, Google Fonts (Plus Jakarta Sans, DM Sans, IBM Plex Mono)
├── metadata.json                       # App identity metadata
├── package.json                        # NPM scripts and dependencies
├── tsconfig.json                       # TypeScript compiler options (ES2022, bundler resolution, react-jsx)
├── vite.config.ts                      # Vite config, Tailwind plugin, asset copy hook, HMR guard
├── eslint.config.js                    # Flat ESLint config for Firestore security rules
├── firebase-applet-config.json         # Provisioned Firebase project & named Firestore Enterprise database ID
├── firebase-blueprint.json             # Draft-07 JSON Schema blueprint for all 9 Firestore collections
├── firestore.rules                     # Deployed Firestore Security Rules (rules_version = '2')
├── security_spec.md                    # Data invariants and Dirty Dozen adversarial payload specs
├── docs/                               # Standalone software documentation (this directory)
└── src/
    ├── main.tsx                        # React 19 root mount
    ├── index.css                       # Tailwind import, theme font tokens, custom scrollbars, A4 @media print rules
    ├── App.tsx                         # Auth gate, role switcher, navigation shell, top-level state orchestration
    ├── types/
    │   └── lab.ts                      # Complete TypeScript domain model (TestDefinition, TestPackage, TestRequest, RequestTest, etc.)
    ├── data/
    │   └── seedCatalog.ts              # 26 built-in test templates, 6 G1/G2/G3 Internal+External packages, reference lists, demo data
    ├── lib/
    │   ├── firebase.ts                 # Firebase initialization, named DB binding, structured Firestore error wrapper, startup connection check
    │   ├── firestoreService.ts         # All Firestore CRUD operations, sanitization, parallel chunked writes, concurrency guards, audit logging
    │   └── evaluationEngine.ts         # Deterministic evaluation engine, decimal rounding, criteria resolution, CSV injection guard, aging utils
    └── components/
        ├── ErrorBoundary.tsx           # Top-level React error boundary parsing structured Firestore JSON errors
        ├── StatusIndicator.tsx         # Consistent color-coded status indicators (requests, tests, outcomes)
        ├── DashboardAndRequestsView.tsx# KPI tiles, filterable requisition grid, lifecycle actions
        ├── TestRequisitionForm.tsx     # 2-step requisition wizard (01. Requisition Info -> 02. Package & Tests)
        ├── SampleAcknowledgementView.tsx # Lab Receiver queue for sample receipt, quantity/condition checks, accept/reject
        ├── ResultWorkbenchView.tsx     # Technician queue & execution workspace hosting the dynamic parameter renderer
        ├── DynamicParameterForm.tsx    # Schema-driven renderer for all 11 parameter data types & live provisional evaluation
        ├── ReviewApprovalView.tsx      # Independent reviewer verification, segregation of duties, approve/return/reject, report issuance
        ├── ReportViewerModal.tsx       # Printable A4 Official Test Report (5 layouts) & Test Request Form (TRF) viewer
        ├── DailyReportsView.tsx        # 3 operational reports (Department-wise, Acknowledgement Sheet, Pending/Overdue) + safe CSV export
        ├── MasterStudioView.tsx        # Admin editor for versioned Test Templates, Criteria Profiles, and G1/G2/G3 Packages + live preview
        └── AdminAuditView.tsx          # User role administration, catalog sync/re-seed utilities, append-only audit trail viewer
```

---

## 1.4 Unified Evaluation Engine (`src/lib/evaluationEngine.ts`)

The evaluation engine (`EVALUATION_ENGINE_VERSION = '2026.1.0'`) processes any metadata-defined test without custom code per test.

### Supported Parameter Data Types (11 Types)

| `ParameterDataType` | Input Structure | Computation & Behavior |
|---|---|---|
| `numeric` | Single integer or `repeatCount` array | Aggregated via `average`, `min`, or `max`; rounded to configured `precision` (default `0`). |
| `decimal` | Single decimal or `repeatCount` array | Aggregated with half-away-from-zero rounding (`roundDecimal`); supports optional `failureMode` tags (`FRS`, `STB`, `FR`, `FTS`, `CB`) and `allowOverThreshold` (`"Over 15 kg"`). |
| `grade` | Gray-scale selector (`1`, `1.5`, `2`, `2.5`, `3`, `3.5`, `4`, `4.5`, `5`) | Strictly validated against `GRAY_SCALE_GRADES`; evaluated against minimum grade. |
| `percent` | Numeric percentage reading | Validated within `minInput`/`maxInput` and compared against criteria bounds. |
| `percent_dimensional` | Pair of `beforeValue` & `afterValue` | Computes `((after - before) / before) * 100`. Explicitly blocks `before === 0` with a zero-division validation error. Formats signed output (`+` / `-`). |
| `signed_tolerance` | Signed measurement (e.g., garment twist in inches) | Evaluated using `absLte` (`Math.abs(val) <= maxAbs`) for `±` limits. |
| `observation` | Controlled select options (`Acceptable`, `Unacceptable`, `N/A`) | Checked against `expectedValue` (`allAcceptable` / `equals`). `N/A` passes; non-matching fails. |
| `qualitative` | Controlled select options (e.g., `Negative`, `Positive`) | Exact case-insensitive match against `expectedValue`. |
| `dual_unit_weight` | Measured GSM (single or 3-repeat average) | Auto-converts to imperial weight via `gsm / 33.906` (`oz/yd²`), outputting both `displayValue` and `secondaryDisplay`. |
| `pocket_slippage` | Slippage text (e.g., `-`, `1/8"`) + numeric strength + failure mode | Evaluates strength and records seam slippage observation (`Data` or pass/fail). |
| `text` | Free-text laboratory observation | Supports `dataOnly` or exact-match evaluation. |

### Evaluation Precedence & Rules

1. **Criteria Profile Resolution (`resolveCriteriaProfile`)**:
   - First searches `definition.criteriaProfiles` where `approvalStatus === 'Approved'` and `buyer` matches the request buyer (case-insensitive).
   - Falls back to an `Approved` profile where `buyer === 'DEFAULT'`.
   - If neither exists, marks the test **`Not Evaluated`** — the engine **never auto-passes** an unconfigured test.
2. **Validation Errors vs. Acceptance Failure**:
   - Missing required inputs, incomplete repeat sets, zero-division, invalid gray-scale values, or values outside `[minInput, maxInput]` produce **validation errors** that block final submission (while still permitting draft saves).
   - Valid measurements outside acceptance criteria bounds (`gte`, `lte`, `betweenInclusive`, `absLte`, `equals`, `allowedGrades`, `allAcceptable`) produce **`Fail`** without blocking persistence.
3. **Overall Test Outcome Aggregation**:
   - Any parameter `Fail` $\rightarrow$ **`Fail`**
   - All parameters `Data` $\rightarrow$ **`Data`**
   - Any parameter `Not Evaluated` $\rightarrow$ **`Not Evaluated`**
   - Otherwise (all `Pass`, or `Pass` + `Data`) $\rightarrow$ **`Pass`**
4. **Decimal Precision**:
   - Uses `Math.round((value + Number.EPSILON) * 10^precision) / 10^precision` to avoid IEEE-754 floating-point drift.

---

## 1.5 Operational Utilities

- **CSV Formula-Injection Neutralization (`escapeCsvCell` / `exportRowsToSafeCsv`)**:
  - Prepends a UTF-8 BOM (`\uFEFF`) for Excel compatibility, escapes double quotes, and prefixes any cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading single quote (`'`) to prevent spreadsheet formula injection (UAT-15).
- **Configurable Business-Day Aging (`calculateAgeDays`)**:
  - Supports both **Calendar Days** and **Bangladesh Business Days** (excluding Friday and Saturday, the standard Bangladesh garment-manufacturing weekend) for the Pending Test Report (UAT-12).
- **Report Integrity Hash (`generateVerificationHash`)**:
  - Generates deterministic verification digests (`SHA-XXXXXXXXXXXXXXXX`) over `reportNo | revision | requestId | overallOutcome | testCount` for immutable issued report snapshots.
- **Firestore Payload Sanitization (`cleanForFirestore`)**:
  - Recursively strips `undefined` object properties (which Firestore rejects) while preserving `FieldValue` sentinels such as `serverTimestamp()` (`obj instanceof FieldValue || '_methodName' in obj`).
- **Bounded Parallel Writes (`runInParallelChunks`)**:
  - Executes multi-document writes (e.g., snapshotting 15–20 `RequestTest` documents or seeding the 26-template catalog) as independent `setDoc`/`deleteDoc` calls in parallel waves of 5 (`PARALLEL_WRITE_CONCURRENCY = 5`). This ensures each document receives its own full Firestore Security Rules evaluation budget rather than sharing a single batch limit.

---

## 1.6 NPM Scripts & Compiler Configuration

| Script | Command | Description |
|---|---|---|
| `npm run dev` | `vite --port=3000 --host=0.0.0.0` | Launches Vite dev server bound to port 3000 |
| `npm run build` | `vite build` | Produces production static bundle in `/dist` |
| `npm run preview` | `vite preview` | Previews built `/dist` bundle locally |
| `npm run lint` | `tsc --noEmit` | Runs full TypeScript type check |
| `npx eslint firestore.rules` | ESLint flat config | Lints `firestore.rules` with `@firebase/eslint-plugin-security-rules` |
| `npm run clean` | `rm -rf dist server.js` | Removes build artifacts |

---

# 2. Software Architecture

**Application:** HBD Unified Lab Test Suite  
**Architecture Style:** Serverless SPA + Metadata-Driven Domain Engine + Zero-Trust Cloud Firestore Backend  

---

## 2.1 High-Level System Architecture

The application follows a **layered client-to-cloud architecture** where business state transitions, schema enforcement, RBAC, and audit invariants are jointly enforced by the typed application service layer and server-side **Firestore Security Rules** (zero-trust enforcement directly inside Google Cloud Firestore Enterprise).

```text
+------------------------------------------------------------------------------+
|                         BROWSER CLIENT (React 19 SPA)                        |
|                                                                              |
|  +------------------------------------------------------------------------+  |
|  | Presentation Layer (/src/components)                                   |  |
|  |  Dashboard | Requisition Wizard | Acknowledgement | Result Workbench   |  |
|  |  Review & Approval | Report Viewer (A4 PDF) | Daily Reports | Masters  |  |
|  +------------------------------------------------------------------------+  |
|                         |                              |                     |
|                         v                              v                     |
|  +----------------------------------+  +----------------------------------+  |
|  | Deterministic Domain Engine      |  | Data Access & Workflow Service   |  |
|  | (/src/lib/evaluationEngine.ts)   |  | (/src/lib/firestoreService.ts)   |  |
|  | - Criteria precedence resolution |  | - Input clamping & sanitization  |  |
|  | - 11-type measurement calculator |  | - Request-time snapshotting      |  |
|  | - Rounding & pass/fail engine    |  | - Optimistic concurrency (409)   |  |
|  | - Safe CSV & BD business aging   |  | - Bounded parallel writes (x5)   |  |
|  +----------------------------------+  | - Append-only audit writer       |  |
|                                        +----------------------------------+  |
|                                                        |                     |
|  +-----------------------------------------------------+------------------+  |
|  | Firebase Web SDK v13 (/src/lib/firebase.ts)                            |  |
|  |  Google Auth (signInWithPopup)  |  Firestore Enterprise Client         |  |
|  +------------------------------------------------------------------------+  |
+-----------------------------------|--------------------------------|---------+
                                    | HTTPS / OAuth 2.0              | gRPC / TLS 1.3
                                    v                                v
+------------------------------------------------------------------------------+
|                        GOOGLE CLOUD / FIREBASE BACKEND                       |
|                                                                              |
|  +-------------------------------+   +------------------------------------+  |
|  | Firebase Authentication       |   | Cloud Firestore (Enterprise Ed.)   |  |
|  | - Google Identity Provider    |   | - Named Database Instance          |  |
|  | - Verified Email JWT Claims   |-->| - Server-Side Security Rules Engine|  |
|  +-------------------------------+   |   (RBAC, Master Gate, Schema, SoD) |  |
|                                      | - Server Timestamps (request.time) |  |
|                                      +------------------------------------+  |
+------------------------------------------------------------------------------+
```

---

## 2.2 Logical Modules

The codebase is organized into 8 cleanly separated logical modules aligned with the HBD Lab functional specification:

| Module | Primary Source Files | Core Responsibility |
|---|---|---|
| **1. Identity & Access** | `src/lib/firebase.ts`, `src/App.tsx`, `src/components/AdminAuditView.tsx` | Google Auth session lifecycle (`onAuthStateChanged`), automatic profile bootstrap (`ensureUserProfile`), admin role assignment, and admin role-preview switcher for UAT verification. |
| **2. Masters & Packages** | `src/components/MasterStudioView.tsx`, `src/data/seedCatalog.ts` | Versioned creation/editing of `TestDefinition` templates, `CriteriaProfile` buyer overrides, and effective-dated `TestPackage` (G1/G2/G3 Internal & External) mappings with live form preview. |
| **3. Test Requisitions** | `src/components/TestRequisitionForm.tsx`, `src/components/DashboardAndRequestsView.tsx` | Two-step requisition entry, automatic package + buyer-conditional test loading, manual overrides, cost rollups, and immutable snapshotting of test definitions and criteria at submission. |
| **4. Sample Acknowledgement** | `src/components/SampleAcknowledgementView.tsx` | Lab Receiver intake queue capturing physical sample ID, received quantity/unit, sample condition, discrepancies, and Accept/Reject decisions. |
| **5. Test Execution & Results** | `src/components/ResultWorkbenchView.tsx`, `src/components/DynamicParameterForm.tsx`, `src/lib/evaluationEngine.ts` | Dynamic UI generation from snapshotted parameter metadata, multi-repeat entry, live provisional calculation, optimistic concurrency checks, and result submission. |
| **6. Review & Approval** | `src/components/ReviewApprovalView.tsx` | Independent review of results vs. criteria snapshot, Segregation of Duties enforcement, controlled Return for Correction (preserving revision history), Rejection, Approval locking, and official report issuance. |
| **7. Reporting & Documents** | `src/components/ReportViewerModal.tsx`, `src/components/DailyReportsView.tsx` | Printable A4 Official Test Report (matching Kenpark Lab format), Printable TRF, and 3 Daily Operational Reports with CSV formula-injection neutralization. |
| **8. Audit & Administration** | `src/components/AdminAuditView.tsx`, `src/lib/firestoreService.ts` | Append-only activity logging across all state changes, user role directory, and catalog sync/initialization controls. |

---

## 2.3 End-to-End Request Lifecycle & State Machine

Both `TestRequest` (parent) and `RequestTest` (child test run) follow a strict, controlled state machine enforced in application logic and Firestore Security Rules.

### Parent `TestRequest` Lifecycle

```text
  [Draft] ---------> [Submitted] ---------> [Acknowledged] ---------> [In Progress]
     |                    |                       |                         |
     v                    v                       |                         v
[Cancelled]          [Rejected]                   +----------------> [Results Entered]
                                                                            |
                                                                            v
                                 [Returned for Correction] <-------- [Under Review]
                                            |                               |
                                            +-----> [In Progress]           +----> [Rejected]
                                                                            |
                                                                            v
                                                                       [Approved]
                                                                            |
                                                                            v
                                                                    [Report Issued]
                                                                            |
                                                                            v
                                                                        [Closed]
```

### State Transition Guards

| Transition | Authorized Roles | System Guard & Side Effects |
|---|---|---|
| `New` $\rightarrow$ `Draft` / `Submitted` | Requester, Lab Admin | Mandatory requisition metadata validated; $\ge 1$ test required; snapshots active `TestDefinition` and resolved `CriteriaProfile` onto each child `RequestTest`. |
| `Submitted` $\rightarrow$ `Acknowledged` / `Rejected` | Lab Receiver, Lab Admin | Captures `SampleReceipt` (`sampleId`, `receivedQty > 0`, `condition`, `receiverName`, timestamp, reason). |
| `Acknowledged` $\rightarrow$ `In Progress` / `Results Entered` | Lab Technician, Lab Admin | Draft saves permitted with partial inputs (`In Progress`); final submission (`Results Entered`) blocked if any required parameter has validation errors. |
| `Results Entered` $\rightarrow$ `Approved` | Lab Reviewer, Lab Admin | Enforces Segregation of Duties (`performedByUid !== reviewerUid` for non-admins); locks test record; advances parent to `Approved` when all non-cancelled tests are approved. |
| `Results Entered` $\rightarrow$ `Returned for Correction` | Lab Reviewer, Lab Admin | Mandatory `reason`; snapshots current result values into `revisionHistory[]`; increments `revision`; unlocks test for technician re-entry. |
| `Approved` $\rightarrow$ `Report Issued` | Lab Reviewer, Lab Admin | Creates immutable document in `/reportSnapshots/{reportId}` with `verificationHash`, increments `reportRevision`, assigns `reportNo` (`KPLAB1-...`). |
| `Draft` / Active $\rightarrow$ `Cancelled` | Requester (own Draft), Lab Admin | Marks request `Cancelled`; cancelled records are excluded from completed counts and overdue alerts. |

---

## 2.4 Key Architectural Patterns

### 1. Request-Time Immutable Snapshotting (UAT-02 & UAT-10)
When a `TestRequest` is created or updated in Draft, the service embeds:
- `definitionSnapshot`: full copy of the active `TestDefinition` (parameters, methods, units, repeat counts, report layout)
- `criteriaSnapshot`: resolved `CriteriaProfile` for the request's buyer

When an issued report is generated, `ReportSnapshot.snapshotData` freezes the entire `TestRequest` header and all non-cancelled `RequestTest` records. Future edits to Test Master templates, prices, or buyer limits **never retroactively alter historic runs or issued certificates**.

### 2. Optimistic Concurrency Control (UAT-09)
Both `TestRequest` and `RequestTest` carry a monotonically increasing integer `rowVersion`. Before writing draft edits (`createOrUpdateTestRequest`) or technician results (`saveTestResultValues`), the service fetches the latest server document and compares `current.rowVersion !== client.rowVersion`. On mismatch, it aborts with `CONFLICT_409` so concurrent editors cannot silently overwrite each other's measurements.

### 3. Two-Phase Independent Persistence & Bounded Parallel Waves
Firestore enforces a 1,000-expression Security Rules evaluation limit per atomic request/batch. To ensure high-test-count requisitions (e.g., 15–20 tests in G2/G3) never hit batch-wide rule limits:
- **Phase 1**: Writes parent `/testRequests/{requestId}` first (satisfying the subcollection Master Gate).
- **Phase 2**: Writes child `/testRequests/{requestId}/requestTests/{rtId}` documents individually in bounded parallel waves of 5 (`runInParallelChunks`), each with its own independent Security Rules budget and dedicated error context.

### 4. Structured Error Handling & Boundary Isolation
All Firestore operations route errors through `handleFirestoreError(error, operationType, path)` in `src/lib/firebase.ts`, capturing `authInfo` (UID, verified state, provider), `operationType`, and target Firestore path. Unhandled render errors are trapped by `ErrorBoundary.tsx` with a user-friendly recovery UI.

### 5. Quota-Conscious Data Access
- Uses one-time bounded `getDocs` queries (`limit(30)` to `limit(100)`) instead of continuous `onSnapshot` listeners across large lists.
- Keeps form drafts entirely in React component state until explicit Save/Submit (zero keystroke writes).
- Guards initial demo seeding with a dedicated `/appMeta/seed_sentinel` document and explicit admin trigger so seeding never auto-runs on page mount.

---

# 3. Database Model

**Database Engine:** Google Cloud Firestore (Enterprise Edition, named database instance)  
**Schema Source of Truth:** `/firebase-blueprint.json` (JSON Schema draft-07) & `/src/types/lab.ts`  
**Timestamp Standard:** Server-authoritative UTC Firestore Timestamps (`serverTimestamp()` validated against `request.time`)  

---

## 3.1 Entity-Relationship Overview

```text
+-------------------+        +-------------------+        +-------------------+
|      /users       |        |      /admins      |        |     /appMeta      |
|  PK: {userId}     |        |  PK: {userId}     |        |  PK: {metaId}     |
|  role, dept, site |        |  uid, email       |        |  seeded, seqs     |
+-------------------+        +-------------------+        +-------------------+

+-------------------+        +-------------------+
| /testDefinitions  |<-------|   /testPackages   |
|  PK: {testId}     |  refs  |  PK: {packageId}  |
|  parameters[]     |  (n:m) |  code (G1/G2/G3)  |
|  criteriaProfiles |        |  items[]          |
+-------------------+        +-------------------+
          | (snapshotted on requisition)
          v
+---------------------------------------+
|            /testRequests              |
|            PK: {requestId}            |
|  requestNo, buyer, styleNo, status,   |
|  rowVersion, receipt{}, totalCost     |
+-------------------+-------------------+
                    |
                    | 1 : N (Master-Gated Subcollection)
                    v
+---------------------------------------+        +-------------------+
| /testRequests/{requestId}/requestTests|        | /reportSnapshots  |
|          PK: {requestTestId}          |        |  PK: {reportId}   |
|  definitionSnapshot, criteriaSnapshot |        |  requestId (FK)   |
|  resultValues{}, evaluation{},        |        |  revision, hash,  |
|  revision, revisionHistory[]          |        |  snapshotData{}   |
+---------------------------------------+        +-------------------+

+---------------------------------------+
|             /auditEvents              |
|             PK: {auditId}             |
|  entityType, entityId, action,        |
|  actorUid, beforeState, afterState    |
+---------------------------------------+
```

---

## 3.2 Collection & Subcollection Reference

All document IDs across the database must match `^[a-zA-Z0-9_\-]+$` with length `1..128`.

### 1. `/users/{userId}` (`UserProfile`)
Stores authenticated user profiles and RBAC role assignments. PII (`email`) is strictly isolated to the owner or Lab Admin.

| Field | Type | Required | Constraints / Notes |
|---|---|---|---|
| `uid` | `string` | Yes | Must equal `{userId}` (`1..128`, regex ID) |
| `displayName` | `string` | Yes | `1..120` chars |
| `email` | `string` | Yes | `3..160` chars (PII) |
| `role` | `enum` | Yes | `Requester`, `Lab Receiver`, `Lab Technician`, `Lab Reviewer`, `Lab Admin` |
| `department` | `string` | Yes | `1..80` chars (e.g., `Internal Lab K1`, `Audit K-1`, `Merchandising`) |
| `site` | `string` | Yes | `1..80` chars (e.g., `Kenpark Bangladesh (K-1)`) |
| `active` | `boolean` | Yes | Account active flag |
| `createdAt` | `timestamp` | Yes | Immutable server timestamp |
| `updatedAt` | `timestamp` | Yes | Server timestamp |

---

### 2. `/admins/{userId}` (`AdminRecord`)
Trusted administrator registry supplementing the bootstrapped admin email. Immutable once created (`update: false`).

| Field | Type | Required | Constraints / Notes |
|---|---|---|---|
| `uid` | `string` | Yes | Must equal `{userId}` |
| `email` | `string` | Yes | `3..160` chars |
| `createdAt` | `timestamp` | Yes | Server timestamp |

---

### 3. `/testDefinitions/{testId}` (`TestDefinition`)
Versioned, metadata-driven garment test templates. Each document fully describes its input form schema, repeat policy, unit conversion, evaluation criteria profiles, and PDF report layout.

| Field | Type | Required | Constraints / Notes |
|---|---|---|---|
| `id` | `string` | Yes | Must equal `{testId}` (e.g., `td_cf_crocking`) |
| `code` | `string` | Yes | `1..40` chars (e.g., `CF_CROCK`, `TEAR_STR`) |
| `name` | `string` | Yes | `1..160` chars |
| `category` | `string` | Yes | `1..80` chars (`Colorfastness`, `Physical / Strength`, `Dimensional Stability`, `Chemical`, `Appearance & Visual`) |
| `methodRef` | `string` | Yes | `1..120` chars (e.g., `AATCC 8`, `ASTM D1424`, `ISO 3071`, `LS & CO.-25B`) |
| `version` | `integer` | Yes | `1..999` |
| `publishStatus` | `enum` | Yes | `Draft`, `Published`, `Retired` |
| `equipment` | `string` | No | `<= 160` chars (e.g., `Elmatear Digital Tear Tester`) |
| `methodNotes` | `string` | No | `<= 500` chars (e.g., wash cycle notes printed on report) |
| `remarksLegend` | `string` | No | `<= 400` chars (e.g., `STB - Sewing Thread Breakage, FRS - Fabric Rupture at Seam`) |
| `unitPrice` | `number` | Yes | `0..100000` (USD) |
| `leadTimeDays` | `integer` | Yes | `0..180` |
| `reportLayout` | `enum` | Yes | `standard_table`, `matrix_condition`, `checklist_observations`, `dual_unit_info`, `pocket_slippage` |
| `parameters` | `array<TestParameterDef>` | Yes | `1..30` items; defines keys, labels, conditions, dataTypes, units, repeatCount, aggregate, min/max input bounds |
| `criteriaProfiles` | `array<CriteriaProfile>` | Yes | `0..20` items; buyer-specific (`Levi's`, `American Eagle`, etc.) and `DEFAULT` approved limits |
| `active` | `boolean` | Yes | Controls availability to requesters |
| `createdBy` | `string` | Yes | Immutable creator UID |
| `createdAt` / `updatedAt` | `timestamp` | Yes | Server timestamps |

---

### 4. `/testPackages/{packageId}` (`TestPackage`)
Effective-dated package templates (`G1`, `G2`, `G3` for Internal Kenpark Lab and `G1-EXT`, `G2-EXT`, `G3-EXT` for External Labs).

| Field | Type | Required | Constraints / Notes |
|---|---|---|---|
| `id` | `string` | Yes | Must equal `{packageId}` (e.g., `pkg_g2`, `pkg_g3_ext`) |
| `code` | `string` | Yes | `1..20` chars (`G1`, `G2`, `G3`, `G1-EXT`, `G2-EXT`, `G3-EXT`) |
| `name` | `string` | Yes | `1..120` chars |
| `version` | `integer` | Yes | `1..999` |
| `effectiveFrom` | `string` | Yes | ISO date (`YYYY-MM-DD`) |
| `effectiveTo` | `string` | No | Optional expiry date |
| `status` | `enum` | Yes | `Draft`, `Active`, `Retired` |
| `labScope` | `enum` | No | `Internal` or `External` |
| `frequencyNote` | `string` | No | `<= 200` chars (e.g., `Every 2000 pcs after development (color-wise)`) |
| `description` | `string` | No | `<= 300` chars |
| `items` | `array<PackageTestItem>` | Yes | `0..40` ordered test mappings with `scopeType` (`All`, `Customer requirement`, `Wash/shade condition`, `Brand specific`) and `brandNames[]` |
| `active` | `boolean` | Yes | Controls visibility in requisition wizard |
| `createdBy` | `string` | Yes | Immutable creator UID |
| `createdAt` / `updatedAt` | `timestamp` | Yes | Server timestamps |

---

### 5. `/testRequests/{requestId}` (`TestRequest`)
Core requisition header, garment/fabric specifications, care instructions, sample acknowledgement receipt, cost totals, and lifecycle status.

| Field Group | Key Fields | Constraints / Notes |
|---|---|---|
| **Identity & Workflow** | `id`, `requestNo`, `requisitionId`, `status`, `rowVersion`, `requesterUid`, `requesterName` | `requestNo` immutable after creation; `rowVersion >= 1`; `status` uses 12-state enum. |
| **Lab & Buyer Header** | `department`, `labName`, `buyer`, `styleNo`, `legalCompany`, `attentionTo`, `colorCode`, `season`, `division` | Required requisition header fields matching HBD revised TRF screen. |
| **Sample & Fabric Specs** | `sampleType`, `sampleDescription`, `fabricSupplier`, `fabricRef`, `noOfSample` (`0..10000`), `fabricPurchaseWeight` (`0..10000`), `fabricPurchaseWeightUom`, `productionStage`, `fibreContent`, `printAccSupplier` | Captures complete textile composition and garment/wash metadata. |
| **Delivery & Compliance** | `reportDeliveryType`, `shuttleReason`, `endUse`, `performanceCode`, `authorizedBy`, `returnType`, `garmentFinishDetails`, `fabricFinishDetails`, `countryOfOrigin`, `countryOfDestination`, `isCustomerRequirement`, `isRsl`, `expectedDate`, `specialRemarks` | Booleans validated strictly (`is bool`); strings truncated cleanly before write. |
| **Package & Totals** | `packageId`, `packageCode`, `packageName`, `otherTests`, `careInstructions` (`map`), `totalCost` (`0..1000000`), `testCount` (`0..100`), `completedTestCount`, `approvedTestCount` | Rollup counters updated automatically as tests progress through workbench and approval. |
| **Receipt & Report Meta** | `receipt` (`SampleReceipt` map), `reportNo`, `reportRevision`, `overallOutcome`, `testStandard`, `resultRemarks`, `weight3HL` | Populated during Sample Acknowledgement and Official Report Issuance. |
| **Timestamps** | `createdAt`, `updatedAt` | Server timestamps (`createdAt` immutable). |

---

### 6. `/testRequests/{requestId}/requestTests/{requestTestId}` (`RequestTest`)
Master-gated subcollection storing each snapshotted test run under a requisition. Storing test runs in a subcollection avoids Firestore's 1 MiB document size limit and allows granular concurrency control per test.

| Field Group | Key Fields | Constraints / Notes |
|---|---|---|
| **Relational Keys** | `id`, `requestId`, `testId`, `testCode`, `testName`, `methodRef`, `category`, `displayOrder` | `id == {requestTestId}`, `requestId == {requestId}`; `testId` & `requestId` immutable on update. |
| **Commercial & Line Info** | `itemLabel`, `description`, `quantity`, `uom`, `duration`, `unitPrice`, `testQty` (`1..100`), `totalPrice`, `leadTimeDays`, `remarks`, `scopeLabel` | Supports TRF line-item display and cost calculation. |
| **Immutable Snapshots** | `definitionSnapshot` (`map`), `criteriaSnapshot` (`map`) | Frozen at request creation so future master changes never alter historic results. |
| **Execution & Evaluation** | `status`, `revision` (`1..999`), `rowVersion`, `resultValues` (`map`), `testRemarks`, `evaluation` (`TestEvaluationResult` map) | Stores raw readings/repeats + computed parameter/overall outcomes. |
| **Segregation & History** | `assignedToUid/Name`, `performedByUid/Name`, `performedAt`, `reviewedByUid/Name`, `reviewedAt`, `reviewReason`, `revisionHistory` (`list <= 25`) | Captures full technician/reviewer attribution and up to 25 prior returned revisions. |
| **Timestamps** | `createdAt`, `updatedAt` | Server timestamps. |

---

### 7. `/reportSnapshots/{reportId}` (`ReportSnapshot`)
Immutable, append-only official test report revisions (`update: false`, `delete: false`).

| Field | Type | Required | Notes |
|---|---|---|---|
| `id`, `reportNo`, `requestId`, `requestNo` | `string` | Yes | Links to parent request (verified via `exists()` on create) |
| `revision` | `integer` | Yes | `>= 1` |
| `buyer`, `styleNo`, `overallOutcome` | `string` | Yes | Indexed summary fields |
| `approverName`, `approverTitle`, `approverEmail`, `issuedByUid` | `string` | Yes (`approverName`, `issuedByUid`) | `issuedByUid` must equal `request.auth.uid` |
| `verificationHash` | `string` | Yes | `8..128` chars deterministic digest |
| `snapshotData` | `map` | Yes | Frozen `{ request, tests, issuedDateDisplay }` payload |
| `issuedAt` | `timestamp` | Yes | Must equal `request.time` |

---

### 8. `/auditEvents/{auditId}` (`AuditEvent`)
Append-only compliance activity log (`update: false`, `delete: false`). Readable only by `Lab Reviewer` and `Lab Admin`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `id`, `entityType`, `entityId`, `action`, `summary` | `string` | Yes | Action codes: `REQUEST_SUBMITTED`, `SAMPLE_ACKNOWLEDGED`, `RESULTS_SUBMITTED`, `RESULT_APPROVED`, `RESULT_RETURNED`, `REPORT_ISSUED`, `ROLE_UPDATED`, `TEST_MASTER_CREATED`, etc. |
| `actorUid`, `actorName`, `actorRole` | `string` | Yes | `actorUid` must equal `request.auth.uid` |
| `entityLabel`, `reason`, `beforeState`, `afterState` | `string` | No | Captures state transitions and mandatory return/rejection reasons |
| `createdAt` | `timestamp` | Yes | Must equal `request.time` |

---

### 9. `/appMeta/{metaId}` (`AppMeta`)
Controls one-time seed status (`seed_sentinel`) and sequence counters (`lastRequestSeq`, `lastReportSeq`). Write access restricted to verified `Lab Admin`.

---

## 3.3 Built-In Seed Catalog (`src/data/seedCatalog.ts`)

The database ships with an admin-triggered seed & sync catalog derived directly from the HBD Lab Test Package Master and Kenpark K-1 sample report:

- **26 Test Definitions**:
  - *Colorfastness*: Crocking (`AATCC 8`), Home Laundering (`ISO 6330`), Ozone (`LS & Co 37`), Washing (`AATCC 61 / ISO 105-C06`), Water (`AATCC 107 / ISO 105-E01`), Non-Chlorine Bleach, Light (`AATCC 16.3 / ISO 105-B02`), Phenolic Yellowing (`ISO 105-X18`)
  - *Physical & Strength*: Tear Strength (`ASTM D1424`), Tensile Strength (`ASTM D5034`), Combined Tearing & Tensile, Seam Strength (`ASTM D1683`), Button Attachment (`LS & CO.-25B`), Beltloop Strength (`LS & CO-11`), Pocket Reinforcement (`ASTM D7506`), Stretch & Recovery (`ASTM D3107`), Unsnapping Strength (`ASTM D4846`), Fabric Weight (`LS&CO. 21`), Spray Rating (`AATCC 22`)
  - *Dimensional & Visual*: Garments Appearance After Laundering (`ISO 6330:2021`), Garments Twist (`LS & CO.-23A`), Dimensional Stability 3HL/20HL (`ISO 6330 / AATCC 135`), Skewness (`AATCC 179`)
  - *Chemical*: pH Value (`ISO 3071`), Formaldehyde Spot Test (`LS & CO.-51`), Formaldehyde Quantitative (`ISO 14184-1`)
- **6 Test Packages**: `G1`, `G2`, `G3` (Internal Kenpark Lab, *Every 2000 pcs after development color-wise*) and `G1-EXT`, `G2-EXT`, `G3-EXT` (External Lab Mandatory).
- **3 Demo Requisitions**: Complete 14-test approved Levi's Pilot report (`KPLAB1-2611451892`), American Eagle `G2` in-progress request, and Levi's `G1` submitted request awaiting acknowledgement.

---

# 4. Application Design

**Application:** HBD Unified Lab Test Suite  
**Design Baseline:** Hirdaramani Bangladesh Unified Lab Specification, Revised Requisition UI (`01/02` & `02/02`), TRF Form, and Kenpark Lab K-1 Official Test Report Format  

---

## 4.1 Visual Design System & Ergonomics

The interface is designed as an **industrial-grade laboratory workbench** tailored for high-density data entry, tabular precision, and direct A4 PDF report printing:

- **Color Palette**:
  - Primary Corporate Navy: `#0F3557` (primary action headers, requisition banners, table headers) and Deep Navigation Navy `#0B253E` (persistent left sidebar)
  - Neutral Light Canvas: `#F8FAFC` (`slate-50`) background with crisp `#FFFFFF` cards and `#E2E8F0` (`slate-200`) structural hairlines
  - Semantic Status Colors: Emerald (`Pass` / `Approved`), Rose/Red (`Fail` / `Rejected` / `Overdue`), Amber (`Submitted` / `Under Review` / `Returned for Correction`), Sky/Blue (`In Progress` / `Data`), Slate (`Draft` / `Cancelled`)
- **Typography**:
  - Display / Headings: `Plus Jakarta Sans` (`--font-display`)
  - Body / Form Labels: `DM Sans` (`--font-sans`)
  - Measurements / Codes / IDs / Prices: `IBM Plex Mono` (`--font-mono`) with `tabular-nums` alignment
- **Responsive Navigation Shell**:
  - Persistent `252px` left sidebar on desktop (`lg:static`), collapsible slide-over drawer on mobile/tablet (`320px+` responsive layouts).
  - Top contextual header displaying active breadcrumb, Admin Role Preview Switcher (for verifying RBAC views), and quick **New Request** button.
  - Print isolation: `.no-print` hides navigation chrome automatically during browser PDF export (`@media print`, A4 portrait `12mm` margins).

---

## 4.2 Functional Modules & Screens

### 1. Dashboard & Test Request List (`DashboardAndRequestsView.tsx`)
- **Operational KPI Tiles**: Submitted, Awaiting Acknowledgement, In Progress, Awaiting Review, Approved / Issued, and Overdue. Clicking any KPI tile pre-filters the request grid.
- **Search & Filters**: Filter by Request No., Buyer, Style No., Sample ID, Department, Package (`G1`/`G2`/`G3`), and Lifecycle Status.
- **Data Grid & Quick Actions**: Displays Request No., Buyer/Style, Department, Package & Test count, Expected Due Date (with overdue highlight), Status, and contextual actions (Edit Draft, Open Workbench, View TRF, View Official Test Report, Cancel).

### 2. Two-Step Test Requisition Wizard (`TestRequisitionForm.tsx`)
Faithfully implements the HBD Revised Requisition UI (`01 / 02` and `02 / 02`):
- **Step 01 — Requisition Information**: Two-column structured form capturing Lab Name, Buyer, Style No., Legal Company, Attention To, Color/Color Code, Season, Division, Sample Type, Sample Description, Fabric Supplier, Fabric Ref, Report Delivery Type, Shuttle/Express Reason, No. of Samples, End Use, Performance Code, Department, Authorized By, Return Type, Auto-generated Request Number, Garment/Fabric Finish Details, Country of Origin/Destination, Fabric Purchase Weight + UOM, Production Stage, Fibre Content, Print/Acc Supplier, Customer Requirement (`Yes/No`), RSL (`Yes/No`), Expected Date (with past-date warning), and Special Remarks.
  - Switching between Internal Lab and External Lab automatically matches the corresponding Internal (`G1/G2/G3`) or External (`G1-EXT/G2-EXT/G3-EXT`) package scope.
- **Step 02 — Item & Test Details**:
  - **Package Selector** (`G1`, `G2`, `G3`, plus `G1-EXT`, `G2-EXT`, `G3-EXT`) with quick segmented toggles and lab frequency notice.
  - **Dynamic Conditional Loading**: Automatically loads all general tests + brand-specific tests matching the selected Buyer (e.g., *American Eagle* loads Fabric Weight + Skewness; *Kontoor* loads Unsnapping Strength; *Ralph Lauren* loads CF to Non-Chlorine Bleach).
  - **Manual Override**: Allows adding individual tests from active Test Master definitions while preventing duplicates.
  - **Editable Line Grid**: Item, Description, Qty, UOM, Test Name & Method, Unit Price, Test Qty, Auto-calculated Total Price, Lead Time, and Remarks.
  - **Other Tests & Care Instructions**: Wash, Iron, Dry, Dry Clean, Bleach, Care Instruction, and live Auto-Calculated Total Cost (`$`).
  - Actions: **Save as Draft** or **Submit Requisition** (snapshots definitions and criteria).

### 3. Laboratory Sample Acknowledgement (`SampleAcknowledgementView.tsx`)
- Displays queue of `Submitted` requisitions awaiting physical sample receipt at Kenpark Lab K-1.
- Captures Sample ID, Received Quantity & Unit (non-negative numeric validation), Physical Condition (`Good / Intact`, `Damaged`, `Insufficient Qty`, `Color/Style Mismatch`, `Contaminated`), Discrepancy Remarks, and **Accept Sample** (`Acknowledged`) or **Reject Sample** (`Rejected` with mandatory reason).
- Links directly to the **Laboratory Acknowledgement Sheet** operational report.

### 4. Test Result Workbench & Dynamic Renderer (`ResultWorkbenchView.tsx` + `DynamicParameterForm.tsx`)
- Left queue of active requests (`Acknowledged`, `In Progress`, `Returned for Correction`, `Results Entered`) and test cards showing individual test status and revision number.
- **Schema-Driven Dynamic Form Renderer**: Reads `requestTest.definitionSnapshot.parameters` and renders appropriate input widgets per parameter type:
  - Repeat reading inputs (e.g., 3 GSM readings with live arithmetic average)
  - Gray-scale grade selectors (`1` to `5` in `0.5` steps)
  - Before/After dimensional shrinkage boxes with live `%` formula calculation and zero-denominator guard
  - Strength numeric boxes paired with failure-mode code selectors (`FRS`, `FR`, `FTS`, `STB`, `CB`) and `"Over Threshold"` checkboxes (e.g., `"Over 15 kg"`)
  - Dual-unit weight inputs auto-displaying both `gsm` and `oz/yd²`
  - Controlled observation dropdowns (`Acceptable`, `Unacceptable`, `N/A`) and qualitative selectors (`Negative`, `Positive`)
- Displays method reference, equipment, method notes, remarks legend, applicable criteria source (`Customer-Specific` vs. `Default` vs. `None`), and **live provisional Pass/Fail/Data evaluation**.
- Supports **Save Draft** (incomplete inputs allowed) and **Submit Results for Review** (blocks if any required input is missing or invalid; enforces `rowVersion` optimistic concurrency).

### 5. Result Review & Approval (`ReviewApprovalView.tsx`)
- Lists requests with tests awaiting review (`Results Entered`, `Under Review`, `Approved`, `Report Issued`).
- Shows entered readings, computed values, criteria profile version/source, parameter-level outcomes, overall evaluation, and full prior `revisionHistory` for corrected runs.
- Enforces **Segregation of Duties**: `Lab Technician`, `Lab Receiver`, and `Requester` roles are blocked; non-admin `Lab Reviewer` cannot approve their own entered results.
- Actions per test: **Approve** (locks test), **Return for Correction** (mandatory reason; archives prior snapshot into `revisionHistory`, increments `revision`), or **Reject** (mandatory reason).
- Once all non-cancelled tests are approved, enables **Issue Official Test Report** (captures approver title, test standard, 3HL weight, and result remarks, generating an immutable `ReportSnapshot`).

### 6. Printable Document Viewer (`ReportViewerModal.tsx`)
Supports two printable A4 document modes with one-click browser PDF export (`window.print()`):
- **Official Kenpark Lab Test Report**:
  - Page 1: Cover page with Kenpark Lab header, Buyer branding, Report Number (`KPLAB1-...`), Sample Received/Report Issue dates, full garment metadata table, Wash Type, Test Standard, Result Remarks, and Kenpark Bangladesh footer.
  - Page 2: Executive **Test Summary** table (`Pass` / `Fail` / `Comments` columns) and Divisional Manager approval signature block.
  - Subsequent Pages: Detailed numbered test sections rendered automatically using 5 metadata-driven layouts:
    1. `standard_table` (Crocking, Home Laundering, Twist, pH, Formaldehyde, Ozone)
    2. `matrix_condition` (Tear, Tensile, Seam, Button Attachment, Beltloop with grouped Sample Type & failure modes)
    3. `checklist_observations` (Garment Appearance After Laundering 7-point checklist)
    4. `pocket_slippage` (Pocket Reinforcement with Seam Slippage @ 1/4" column + Strength + Failure Mode)
    5. `dual_unit_info` (Fabric Weight showing `gsm` and `oz/yd²`)
  - Draft/Unapproved requests display a clear **DRAFT — NOT ISSUED** watermark. Revision selector allows inspecting any historic immutable snapshot and its verification hash.
- **Test Request Form (TRF)**: Reproduces the official Hirdaramani Bangladesh TRF header metadata and itemized Test Details table with pricing and lead times.

### 7. Daily Operational Reports (`DailyReportsView.tsx`)
Provides date range, department, buyer, status, and aging-mode filters plus **formula-safe CSV/Excel export** (`escapeCsvCell`) for three operational reports:
1. **Department-Wise Lab Testing Report**: Explicitly separates unique Request Counts from Test Counts, breaking down Acknowledged, Completed, Approved, Pending, and Rejected metrics (excluding cancelled records from completed totals).
2. **Laboratory Acknowledgement Sheet**: Lists received timestamps, Request No., Department, Sample ID, Description, Received Qty, Condition, Receiver, Discrepancies, and Acceptance Status.
3. **Pending Test Report**: Lists open requisitions/tests with Due Date, Status, configurable Age (**Bangladesh Business Days** skipping Fri–Sat vs. **Calendar Days**), and Overdue flag.

### 8. Test & Package Master Studio (`MasterStudioView.tsx`) & Administration (`AdminAuditView.tsx`)
- **Test Master Editor**: Create/edit versioned test templates, configure parameters (dataType, unit, precision, repeatCount, aggregate, input bounds, failure modes), manage customer-specific vs. default Criteria Profiles, and live-preview the generated dynamic form before publishing.
- **Package Master Editor**: Configure `G1`/`G2`/`G3` Internal and External packages, effective dates, lab frequency policy, and multi-brand conditional test mappings.
- **Admin & Audit Trail**: Manage user roles/departments/sites/active flags, sync/re-seed the master catalog from spec, and inspect the filterable append-only audit log.

---

## 4.3 UAT Acceptance Criteria Coverage

| UAT ID | Requirement | Implemented Behavior |
|---|---|---|
| **UAT-01** | Package-wise ordered loading | `TestRequisitionForm.loadPackageTests()` filters by `effectiveFrom`, `active`, and buyer match, sorted by `displayOrder`. |
| **UAT-02** | Snapshot immutability | Full `definitionSnapshot` and `criteriaSnapshot` are embedded on each `RequestTest` at creation. |
| **UAT-03** | Block incomplete submission | `saveTestResultValues()` returns `validationErrors` and blocks `Results Entered` transition while allowing `In Progress` drafts. |
| **UAT-04** | Customer criteria precedence | `resolveCriteriaProfile()` resolves `Approved` buyer-specific profile before `DEFAULT`, recording `criteriaSource` and `criteriaVersion`. |
| **UAT-05** | No auto-Pass without criteria | Missing approved criteria resolves strictly to `Not Evaluated`. |
| **UAT-06** | Deterministic repeat averaging | `roundDecimal()` uses half-away-from-zero rounding to configured parameter `precision`. |
| **UAT-07** | Revision history on return | `reviewRequestTest()` archives prior values/outcome/reason into `revisionHistory[]` and increments `revision`. |
| **UAT-08** | Unauthorized approval blocked | Enforced in both `reviewRequestTest()` (`FORBIDDEN_403`) and Firestore Security Rules (`hasRole` + SoD check). |
| **UAT-09** | Optimistic concurrency (409) | `rowVersion` checked prior to updating drafts and test results; throws `CONFLICT_409` on stale writes. |
| **UAT-10** | Immutable report snapshots | Issued reports persist frozen `ReportSnapshot` docs (`allow update, delete: if false`) with verification hash. |
| **UAT-11** | Daily report reconciliation | Computed directly from source `TestRequest` & `RequestTest` records with distinct request vs. test counters. |
| **UAT-12** | Business-day overdue aging | `calculateAgeDays()` supports Calendar Days and Bangladesh Business Days (Fri–Sat weekend). |
| **UAT-13** | Discrepancy acknowledgement | `SampleAcknowledgementView` captures condition, discrepancies, and mandatory rejection reason. |
| **UAT-14** | Cancelled exclusion | Cancelled requests and tests are excluded from completed counts, overdue flags, and report issuance. |
| **UAT-15** | Spreadsheet formula injection | `escapeCsvCell()` neutralizes cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r`. |

---

# 5. Deployment Guide

**Application:** HBD Unified Lab Test Suite  
**Runtime Stack:** Static Vite/React SPA + Firebase Authentication + Cloud Firestore Enterprise  

---

## 5.1 Prerequisites

- **Node.js**: `v20.x` or `v22.x` LTS
- **Package Manager**: `npm` (or `bun`)
- **Firebase Project**: Provisioned with:
  - **Firebase Authentication** — Google Sign-In provider enabled, with deployment domain(s) added to Authorized Domains.
  - **Cloud Firestore (Enterprise Edition)** — Named database instance provisioned and referenced in `firebase-applet-config.json`.
  - **Firestore Security Rules** — Deployed from `/firestore.rules`.

---

## 5.2 Configuration Files

### 1. Firebase Client Configuration (`/firebase-applet-config.json`)
Loaded by `src/lib/firebase.ts` at build time:

```json
{
  "projectId": "<your-firebase-project-id>",
  "appId": "<your-firebase-web-app-id>",
  "apiKey": "<your-firebase-web-api-key>",
  "authDomain": "<your-firebase-project-id>.firebaseapp.com",
  "firestoreDatabaseId": "<your-named-firestore-database-id>",
  "storageBucket": "<your-storage-bucket>",
  "messagingSenderId": "<your-sender-id>",
  "measurementId": ""
}
```

> **Critical:** `src/lib/firebase.ts` binds Firestore explicitly via `getFirestore(app, firebaseConfig.firestoreDatabaseId)`. Never omit `firestoreDatabaseId` when connecting to a named Firestore Enterprise database.

### 2. Bootstrapped Initial Administrator
The initial bootstrapped Lab Admin email is configured in two synchronized places:
1. `src/lib/firebase.ts` (`BOOTSTRAPPED_ADMIN_EMAIL`)
2. `firestore.rules` (`isBootstrappedAdmin()` function)

Before deploying to a new tenant/organization, update both locations to the designated Lead Laboratory Administrator's verified Google Workspace email, then re-lint and redeploy `firestore.rules`. Additional administrators can be granted at runtime via the `/admins/{uid}` collection and the **Admin & Audit Trail** UI.

### 3. Environment Variables (`/.env.example`)
Client-side Vite variables (if added later) must use the `VITE_` prefix. Never place private backend secrets or Admin SDK private keys in client environment variables or frontend bundles.

---

## 5.3 Local Development Setup

```bash
# 1. Install dependencies
npm install

# 2. Verify TypeScript compilation
npm run lint

# 3. Validate Firestore Security Rules with ESLint
npx eslint firestore.rules

# 4. Start development server on port 3000
npm run dev
```

Access the application at `http://localhost:3000`.

---

## 5.4 Production Build Pipeline

```bash
# 1. Clean prior artifacts (optional)
npm run clean

# 2. Run static type checking
npm run lint

# 3. Run security rules static analysis
npx eslint firestore.rules

# 4. Build optimized production bundle into /dist
npm run build
```

The `vite.config.ts` build step outputs static assets (`index.html`, hashed JS/CSS chunks, and copied `src/assets` if present) into `/dist`.

---

## 5.5 Deploying Firestore Security Rules

Whenever `/firestore.rules` is modified:

1. **Lint rules locally** (must report 0 errors and 0 warnings):
   ```bash
   npx eslint firestore.rules
   ```
2. **Verify CEL expression budget**: Ensure composite rule evaluation for every write operation stays comfortably below Firestore's 1,000-expression limit.
3. **Deploy rules**:
   - In **AI Studio**, rules are deployed automatically via the Firebase `DeployRules` integration against the configured project and named database.
   - Using **Firebase CLI** (for standalone CI/CD or self-hosted Firebase projects):
     ```bash
     firebase deploy --only firestore:rules --project <your-firebase-project-id>
     ```

---

## 5.6 Hosting & Deployment Targets

Because the application compiles to a pure static SPA (`/dist`) communicating directly with Firebase Authentication and Cloud Firestore over HTTPS/gRPC, it can be deployed to any HTTPS static host or container runtime:

### Option A: AI Studio / Google Cloud Run (Current Hosting)
- Served automatically via the AI Studio Cloud Run service on HTTPS.
- Ensure both development and shared preview hostnames are listed under **Firebase Console $\rightarrow$ Authentication $\rightarrow$ Settings $\rightarrow$ Authorized domains** so `signInWithPopup` succeeds inside iframes and standalone tabs.

### Option B: Firebase Hosting
1. Configure `firebase.json` pointing `"public": "dist"` with SPA rewrite `** -> /index.html`.
2. Deploy:
   ```bash
   npm run build
   firebase deploy --only hosting,firestore:rules
   ```

### Option C: Corporate Static Hosting (Azure Static Web Apps / Nginx / Cloud Storage + CDN)
1. Serve `/dist` over HTTPS with SPA fallback to `/index.html`.
2. Add the corporate domain to Firebase Auth Authorized Domains.
3. Configure Content-Security-Policy (CSP) headers allowing Google Fonts, `apis.google.com`, `*.firebaseapp.com`, `identitytoolkit.googleapis.com`, and `firestore.googleapis.com`.

---

## 5.7 First-Time Initialization & Operational Runbook

1. **Initial Sign-In**: The bootstrapped `Lab Admin` signs in using Google Auth. `ensureUserProfile()` automatically provisions `/users/{uid}` with `role: 'Lab Admin'`.
2. **One-Time Catalog Seeding**: When `/appMeta/seed_sentinel` does not exist and no test definitions are present, an initialization banner appears for the `Lab Admin`. Clicking **Load Lab Catalog & Sample Data** writes:
   - 26 Test Definitions (`/testDefinitions`)
   - 6 G1/G2/G3 Internal & External Packages (`/testPackages`)
   - 3 realistic sample requisitions (`/testRequests` + `/requestTests` + Levi's `ReportSnapshot`)
   - `/appMeta/seed_sentinel` (`seeded: true`)
3. **Ongoing Catalog Updates**: Admins can update templates/packages directly in **Test & Package Master** or trigger **Sync Master Catalog from Spec** in **Admin & Audit Trail** without wiping existing requisitions.
4. **User Onboarding**: New laboratory users sign in with Google; they receive the least-privilege `Requester` role by default. A `Lab Admin` promotes staff to `Lab Receiver`, `Lab Technician`, `Lab Reviewer`, or `Lab Admin` inside **Admin & Audit Trail**.
5. **Quota Monitoring (Firestore Enterprise Spark Free Tier)**:
   - Daily quotas reset at midnight Pacific time (`50k` read units, `40k` write units, `50k` real-time update units).
   - Monitor usage in Firebase Console under **Firestore $\rightarrow$ Usage**; upgrade to Blaze pay-as-you-go for full multi-factory production workloads.

---

# 6. Security Documentation

**Application:** HBD Unified Lab Test Suite  
**Security Model:** Zero-Trust Server-Side Enforcement via Firestore Security Rules (`rules_version = '2'`) + Verified Google Identity + Role-Based Access Control (RBAC)  
**Static Rules Linter:** `@firebase/eslint-plugin-security-rules` (`flat/recommended` — 0 errors / 0 warnings)  

---

## 6.1 Authentication & Identity Trust

- **Identity Provider**: Firebase Authentication with **Google OAuth (`signInWithPopup`)**. Passwordless/anonymous access is not enabled.
- **Email Verification Gate**: Every write operation across all collections requires `isVerified()`:
  ```javascript
  request.auth != null && request.auth.token.email_verified == true
  ```
  This prevents email-spoofing attacks where an unverified token claims an administrator email address.
- **No Client-Controlled Claims**: Roles are never trusted from client state or custom JWT claims; all authorization decisions query `/users/{request.auth.uid}` or `/admins/{request.auth.uid}` server-side inside `firestore.rules`.
- **Authoritative UID Binding**: `src/lib/firestoreService.ts` stamps `auth.currentUser?.uid` on created `TestRequest` (`requesterUid`), `AuditEvent` (`actorUid`), and `ReportSnapshot` (`issuedByUid`) records, which Firestore Rules verify against `request.auth.uid`.

---

## 6.2 Role-Based Access Control (RBAC) Matrix

| Role | Create Request | Edit Own Draft | Acknowledge Sample | Enter Test Results | Review / Approve | Issue Report | Configure Masters & Users | View Audit Log |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Requester** (default) | Yes (own) | Yes (`Draft` only) | No | No | No | No | No | No |
| **Lab Receiver** | Yes (own) | Yes (`Draft` only) | Yes | No | No | No | No | No |
| **Lab Technician** | Yes (own) | Yes (`Draft` only) | No | Yes | No | No | No | No |
| **Lab Reviewer** | Yes (own) | Yes (`Draft` only) | No | No | Yes (SoD enforced) | Yes | No | Yes |
| **Lab Admin** | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |

### Segregation of Duties (SoD)
Enforced at **both** the application layer (`reviewRequestTest`) and the Firestore Security Rules layer (`/testRequests/{requestId}/requestTests/{requestTestId}`):
- `Lab Technician` update rules strictly limit `incoming().status` to `['In Progress', 'Results Entered']` and allowlist only result/execution fields—making technician self-approval mathematically impossible.
- Non-admin `Lab Reviewer` approval/return/reject rules require:
  ```javascript
  (!('performedByUid' in existing()) || existing().performedByUid != request.auth.uid)
  ```
  preventing a reviewer from approving results they entered themselves.

---

## 6.3 The Eight Pillars of Hardened Firestore Rules

`/firestore.rules` implements all eight defense-in-depth pillars:

1. **Global Default-Deny Safety Net**: First rule block denies all unmatched paths (`match /{document=**} { allow read, write: if false; }`).
2. **Master Gate (Relational Integrity)**: Every operation (`get`, `list`, `create`, `update`, `delete`) on `/testRequests/{requestId}/requestTests/{requestTestId}` verifies parent `/testRequests/{requestId}` exists via `exists()` and evaluates parent ownership (`requesterUid == request.auth.uid`) or lab staff role via `get()`. Similarly, `/reportSnapshots/{reportId}` verifies parent request existence on `create`.
3. **Validation Blueprints (Anti-Update-Gap)**: Standalone `isValid[Entity]()` functions run on **both `create` and `update`** for every collection, enforcing:
   - Required keys (`data.keys().hasAll([...])`) and strict allowed key allowlists (`data.keys().hasOnly([...])`) to block shadow/ghost fields.
   - Type safety (`is string`, `is int`, `is number`, `is bool`, `is map`, `is list`, `is timestamp`).
   - Mandatory `.size()` limits on every validated string and bounded numeric ranges (e.g., `noOfSample <= 10000`, `testCount <= 100`, `unitPrice <= 100000`).
4. **Path Variable Hardening (ID Poisoning Guard)**: Single-document rules (`get`, `create`, `update`, `delete`) validate path IDs with `isValidId(id)` (`1..128` chars matching `^[a-zA-Z0-9_\-]+$`) and enforce `data.id == docId`.
5. **Action-Based Updates & Terminal State Locking**:
   - Every non-admin `update` branch uses `incoming().diff(existing()).affectedKeys().hasOnly([...])` to whitelist the exact fields permitted for that workflow action.
   - Terminal states are locked: non-admins cannot update `TestRequest` once `status in ['Closed', 'Cancelled']` or `RequestTest` once `status in ['Approved', 'Cancelled']`.
   - Immutable fields (`createdAt`, `requesterUid`, `requestNo`, `createdBy`, `requestId`, `testId`, `uid`) are strictly locked via `incoming().field == existing().field`.
6. **Total Array Guarding**: All bounded arrays enforce maximum size and element type checks on index `0` (`parameters.size() <= 30`, `criteriaProfiles.size() <= 20`, `items.size() <= 40`, `revisionHistory.size() <= 25`).
7. **PII Isolation**: `/users/{userId}` (containing `email`) restricts `get` to `isOwner(userId) || isAdmin()`, restricts `list` to `isAdmin()`, forces self-registration to `role == 'Requester' && active == true`, and restricts self-updates to `['displayName', 'department', 'site', 'updatedAt']`.
8. **Secure List Queries & Temporal Integrity**:
   - No blanket `allow list: if isSignedIn();` rules exist. Every `list` rule evaluates `resource.data` (e.g., `resource.data.requesterUid == request.auth.uid || isLabStaff()`, `resource.data.active == true || isLabStaff()`).
   - Server timestamps are strictly mandated: `createdAt == request.time`, `updatedAt == request.time`, and `issuedAt == request.time`.

---

## 6.4 Firestore CEL Expression Budget & Performance Guardrails

Cloud Firestore enforces a hard limit of **1,000 evaluated CEL expressions per request** (and 20 document lookups per batch). Exceeding 1,000 expressions causes Firestore to abort evaluation and return `Missing or insufficient permissions.`

To guarantee reliable execution while preserving strict security:
- **Evaluation Order (Denial-of-Wallet Guard)**: Every rule checks (1) Auth (`isVerified()`), (2) Static Schema (`isValidId`, `isValid[Entity]`), and only last (3) Relational DB lookups (`exists()`, `get()`, `isAdmin()`, `hasRole()`).
- **Optimized Rule Complexity**: Validation helpers (`isValidTestRequest`, `isValidRequestTest`) retain full `hasAll`/`hasOnly` anti-shadow-field lists and validate core identity, workflow, numeric bounds, booleans, maps, arrays, and timestamps while staying well below the 1,000-expression ceiling (~430–555 AST nodes per helper).
- **Independent Document Writes**: Multi-document operations (e.g., writing 15–20 `RequestTest` snapshots) run in bounded parallel chunks of 5 individual `setDoc` calls rather than a single monolithic `writeBatch`, preventing batch-level expression exhaustion.

---

## 6.5 Application-Level Security Controls

- **Spreadsheet Formula Injection Protection**: All CSV/Excel exports pass through `escapeCsvCell()`, neutralizing leading `=`, `+`, `-`, `@`, `\t`, and `\r` characters with a leading single quote (`'`).
- **Safe React Rendering**: Zero usage of `dangerouslySetInnerHTML`, `eval`, or arbitrary user-supplied script execution; test evaluation uses a closed, audited set of 8 deterministic operators (`gte`, `lte`, `betweenInclusive`, `absLte`, `equals`, `allowedGrades`, `allAcceptable`, `dataOnly`).
- **Client-Side Input Sanitization**: `firestoreService.ts` applies `clampNumber`, `clampInt`, `safeStr`, `optStr`, and `cleanForFirestore` prior to every database mutation to guarantee adherence to blueprint limits.
- **Append-Only Compliance Trail**: `/auditEvents` and `/reportSnapshots` forbid `update` and `delete` for **all** users (including `Lab Admin`), preserving tamper-resistant compliance history.

---

## 6.6 Adversarial Threat Model ("Dirty Dozen" Verification)

All 12 adversarial attack vectors documented in `/security_spec.md` are explicitly blocked by `/firestore.rules`:

| # | Attack Vector | Blocking Control in `firestore.rules` |
|---|---|---|
| 1 | Self-Admin Registration (`role: "Lab Admin"`) | `/users` `create` enforces `incoming().role == 'Requester' && incoming().active == true` for non-admins |
| 2 | Shadow Field Injection (`bypassApproval: true`) | `data.keys().hasOnly([...])` in every `isValid[Entity]()` helper |
| 3 | Path / ID Poisoning (`../../../etc`, >128 chars) | `isValidId()` regex `^[a-zA-Z0-9_\-]+$` + `.size() <= 128` + `data.id == docId` |
| 4 | PII Cross-User Read (`/users/{otherUid}`) | `/users` `get` restricted to `isOwner(userId) || isAdmin()` |
| 5 | Unverified Email Admin Spoof | `isBootstrappedAdmin()` requires `isVerified()` (`email_verified == true`) |
| 6 | Technician Self-Approval | `requestTests` technician branch restricts `status in ['In Progress', 'Results Entered']` |
| 7 | Reviewer Self-Approval | `requestTests` reviewer branch blocks `existing().performedByUid == request.auth.uid` |
| 8 | Orphaned Subcollection Write | `requestTests` `create` requires `exists(/databases/$(database)/documents/testRequests/$(requestId))` |
| 9 | Mutating Issued Report Snapshot | `/reportSnapshots` sets `allow update: if false; allow delete: if false;` |
| 10 | Tampering Audit Log | `/auditEvents` sets `allow update: if false; allow delete: if false;` |
| 11 | Backdated Timestamp Spoofing | `incoming().createdAt == request.time` / `updatedAt == request.time` / `issuedAt == request.time` |
| 12 | Terminal State Override | `!(existing().status in ['Closed', 'Cancelled'])` and `!(existing().status in ['Approved', 'Cancelled'])` |

---

## 6.7 Production Hardening Recommendations

Before rolling the system out across multiple production factories:
1. Review and audit `firestore.rules` and `BOOTSTRAPPED_ADMIN_EMAIL` with HBD IT Security.
2. Restrict Google Auth sign-in domains or automate `/users/{uid}` provisioning via corporate identity governance (e.g., Google Workspace / Microsoft Entra ID federation).
3. Enable Cloud Firestore automated scheduled backups and point-in-time recovery (PITR) in Google Cloud Console.
4. Configure Cloud Monitoring alerts on Firestore security rule denial spikes and daily read/write unit thresholds.
