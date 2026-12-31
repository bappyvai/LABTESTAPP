# Security Specification — HBD Unified Lab Test Suite

## 1. Data Invariants
1. **Default Deny**: All unmatched paths are explicitly denied.
2. **Verified Identity**: All mutations require an authenticated user with `request.auth.token.email_verified == true`.
3. **PII Isolation**: `/users/{userId}` contains `email` and is readable only by the owner (`request.auth.uid == userId`) or a verified Lab Admin.
4. **Privilege Escalation Prevention**: Non-admin users registering a profile can only create `role == "Requester"`, and can never modify their own `role` or `active` flag.
5. **Master Gate on Subcollections**: `/testRequests/{requestId}/requestTests/{requestTestId}` verifies parent `/testRequests/{requestId}` exists (`exists()` / `get()`) and checks ownership or lab role before granting read/write.
6. **Segregation of Duties**: A `Lab Technician` cannot set `status` to `"Approved"` on a `RequestTest`; only a `Lab Reviewer` or `Lab Admin` can approve, and non-admin reviewers cannot approve a run where `existing().performedByUid == request.auth.uid`.
7. **Terminal State Locking**: Once a `TestRequest` reaches `"Closed"` or `"Cancelled"`, or a `RequestTest` is `"Approved"`, non-admin updates are blocked.
8. **Immutable Snapshots & Audit Trail**: `/reportSnapshots/{reportId}` and `/auditEvents/{auditId}` are append-only (`update` and `delete` strictly forbidden).
9. **Temporal Integrity**: `createdAt`, `updatedAt`, and `issuedAt` must match `request.time` (serverTimestamp).
10. **Strict Schema & Bounds**: Every string has `.size()` bounds, every array has `.size() <= MAX`, and document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Be Rejected)
1. **Self-Admin Registration**: Non-admin creating `/users/{uid}` with `role: "Lab Admin"`.
2. **Shadow Field Injection**: Creating `/testRequests/{id}` with extra ghost field `bypassApproval: true`.
3. **ID Poisoning**: Creating `/testRequests/../../../etc` or a 200-char ID.
4. **PII Cross-User Read**: Standard user calling `get` on `/users/{otherUid}`.
5. **Unverified Email Admin Spoof**: Token with `email: "bappy679681@gmail.com"` but `email_verified: false`.
6. **Technician Self-Approval**: `Lab Technician` updating `/testRequests/{id}/requestTests/{rtId}` setting `status: "Approved"`.
7. **Reviewer Self-Approval**: Non-admin `Lab Reviewer` approving a `requestTest` where `performedByUid == request.auth.uid`.
8. **Orphaned RequestTest**: Creating `/testRequests/nonexistent_req/requestTests/rt1`.
9. **Mutating Issued Report**: Any user attempting `update` or `delete` on `/reportSnapshots/{reportId}`.
10. **Tampering Audit Log**: Any user attempting `update` or `delete` on `/auditEvents/{auditId}`.
11. **Backdated Timestamp Spoofing**: Creating a request with a client-supplied past timestamp instead of `request.time`.
12. **Terminal State Override**: Non-admin editing a `TestRequest` already in `"Closed"` status.
