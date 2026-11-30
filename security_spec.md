# VyaaparAid Firestore Security Specification

## 1. Data Invariants
1. **Store Ownership**: A `/stores/{storeId}` document and every subcollection document (`products`, `customers`, `sales`, `records`) must belong strictly to its authenticated, email-verified owner (`storeId == request.auth.uid` and `ownerUid == request.auth.uid`), or be accessed by the bootstrapped admin (`mannii3131@gmail.com` with `email_verified == true`).
2. **PII Isolation**: Customer phone numbers, addresses, and shop contact information live exclusively inside `/stores/{storeId}` and `/stores/{storeId}/customers/{customerId}` and are never readable by other signed-in users.
3. **Immutable Identity & Timestamps**: `ownerUid`, `id`, and `createdAt` (`request.time`) are immutable after creation. Every create requires `createdAt == request.time && updatedAt == request.time`, and every update requires `updatedAt == request.time`.
4. **Strict Payload Boundaries**: Every collection enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on creation, `affectedKeys().hasOnly(...)` on update, `isValidId()` regex guards on path variables, and `.size()` caps on every string and array.
5. **Reversal Integrity**: Sales invoices are never hard-deleted by normal updates; reversals update `isReversed` and `updatedAt` cleanly.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Store Read**: `GET /stores/userA` with `request.auth == null`.
2. **Cross-Tenant Store Read**: `GET /stores/userA` authenticated as `userB`.
3. **Cross-Tenant Customer PII List**: `LIST /stores/userA/customers` authenticated as `userB`.
4. **Unverified Email Spoof**: `CREATE /stores/userA` where `email == "mannii3131@gmail.com"` and `email_verified == false`.
5. **Shadow Ghost Field Injection**: `CREATE /stores/userA/products/prod-1` containing extra field `isAdminApproved: true`.
6. **OwnerUid Spoofing**: `CREATE /stores/userA/customers/cust-1` with `ownerUid: "userB"`.
7. **ID Poisoning**: `CREATE /stores/userA/products/` with document ID `invalid/..id$123` or length > 128.
8. **Oversized String Exhaustion**: `CREATE /stores/userA/products/prod-1` with `name` of 5,000 characters.
9. **Client Timestamp Forgery**: `CREATE /stores/userA/sales/sale-1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Immutable Owner Mutation**: `UPDATE /stores/userA/customers/cust-1` changing `ownerUid`.
11. **Unlisted Update Key**: `UPDATE /stores/userA/sales/sale-1` modifying `totalPaise` after creation (not in allowlisted update action keys).
12. **Wildcard Catch-All Probe**: `WRITE /unknownCollection/doc1` by an authenticated user.
