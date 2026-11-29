# DevSpace AI — Firestore Security Specification

## 1. Data Invariants
1. **Strict Private Ownership**: Every `users/{userId}`, `projects/{projectId}`, `projects/{projectId}/files/{fileId}`, and `aiLogs/{logId}` document belongs exclusively to one verified authenticated user (`request.auth.uid`). No other user may read, list, create, update, or delete it.
2. **Parent Existence (Master Gate)**: A `CloudFile` under `/projects/{projectId}/files/{fileId}` cannot be read, created, updated, or deleted unless the parent `/projects/{projectId}` document exists and is owned by `request.auth.uid`.
3. **No Self-Upgrade of SaaS Plans**: On `UserProfile` creation, `plan` MUST be `'free'`. Updates to `plan` are blocked on the client SDK.
4. **Strict Temporal & Identity Immutability**: `createdAt` and `ownerId`/`uid` are strictly verified on creation (`createdAt == request.time`, `ownerId == request.auth.uid`) and immutable on update.
5. **No Shadow Fields or Resource Exhaustion**: Every collection enforces `keys().hasAll(...) && keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on action-based updates, `isValidId()` on single-document path IDs, and bounded `.size()` limits on every string.
6. **Immutable Usage Logs**: `aiLogs/{logId}` cannot be updated after creation.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Pro Plan**: Creating `/users/{uid}` with `{ plan: "pro", ... }` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: Creating `/users/{uid}` with extra field `{ isAdmin: true }` -> `PERMISSION_DENIED`.
3. **PII Cross-User Read**: User B reading `/users/{userA_uid}` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: Creating a project when `email_verified == false` -> `PERMISSION_DENIED`.
5. **Owner Spoofing on Project Create**: User A creating `/projects/p1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
6. **Project Ownership Hijack on Update**: User A updating `/projects/p1` to change `ownerId` -> `PERMISSION_DENIED`.
7. **Orphaned File Write**: Creating `/projects/nonexistent/files/f1` where parent project does not exist -> `PERMISSION_DENIED`.
8. **Cross-Tenant File Injection**: User B creating `/projects/{userA_project}/files/f1` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Creating `/projects/../../../etc` or a 500-char document ID -> `PERMISSION_DENIED`.
10. **Client-Forged Timestamp**: Creating a project with `createdAt` set to a past date instead of `request.time` -> `PERMISSION_DENIED`.
11. **Value Poisoning on File Update**: Updating `/projects/p1/files/f1` with `content: 12345` (non-string) or > 200KB string -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Listing `/projects` without constraining `where("ownerId", "==", uid)` -> `PERMISSION_DENIED`.
