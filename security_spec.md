# Al-Sakina Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict User Isolation (PII & Private State)**: Every document under `/users/{userId}` and its subcollections (`bookmarks`, `favorites`, `tasbihLogs`) belongs strictly to `userId === request.auth.uid`. No user may read, list, create, update, or delete another user's documents.
2. **Verified Identity & Token Email Integrity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`. Profile `email` must match a valid email pattern and the caller's verified token email on creation, and remains immutable on updates.
3. **Immutable Ownership & Creation Timestamps**: `uid`, `email`, and `createdAt` remain immutable after creation (`createdAt == request.time` on create; `updatedAt == request.time` on create/update).
4. **Strict Key, Type, URL & Identifier Enforcement**: No shadow/ghost fields allowed (`keys().hasOnly(...)` on `create` and `affectedKeys().hasOnly(...)` on `update`), `photoURL` restricted to `https://` URLs, `is int` enforced on integer counters/coordinates/indexes, blueprint-synced string lengths, and regex ID validation (`^[a-zA-Z0-9_-]+$`, `^[a-zA-Z0-9._-]+$`, `^[a-zA-Z0-9_.:-]+$`).
5. **Master Gate & Query Isolation**: Top-level `/users` `list` is strictly denied (`if false`). Subcollection `create` requires parent `/users/{userId}` existence, and subcollection `list` requires `isOwner(userId) && resource.data.userId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Read**: User B attempts `get /users/userA`. Expected: `PERMISSION_DENIED`.
2. **Top-Level Users Enumeration**: User A attempts `list /users`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Write**: User A with `email_verified: false` attempts `create /users/userA`. Expected: `PERMISSION_DENIED`.
4. **UID or Email Spoofing on Create**: User A attempts `create /users/userA` with `uid: "userB"` or mismatched `email`. Expected: `PERMISSION_DENIED`.
5. **Shadow / Privilege Escalation Field**: User A attempts `create /users/userA` with extra `isAdmin: true`. Expected: `PERMISSION_DENIED`.
6. **Shadow Field on Update**: User A attempts `update /users/userA` adding `role: "superadmin"`. Expected: `PERMISSION_DENIED`.
7. **Immutable Field Tampering**: User A attempts `update /users/userA` changing `createdAt` or `email`. Expected: `PERMISSION_DENIED`.
8. **Unsafe `photoURL` Scheme Injection**: User A attempts `update /users/userA` setting `photoURL: "javascript:alert(1)"`. Expected: `PERMISSION_DENIED`.
9. **Invalid Madhhab Enum or Float Poisoning**: User A attempts `update /users/userA` setting `madhhab: "unknown_sect"` or `lastReadPage: 1.5`. Expected: `PERMISSION_DENIED`.
10. **Path Variable Poisoning (ID Overflow)**: User A attempts `create /users/userA/bookmarks/<1500-char-id>`. Expected: `PERMISSION_DENIED`.
11. **Value Poisoning (Oversized String / Invalid Identifier)**: User A attempts `create /users/userA/bookmarks/b1` with 2500-char `note` or `<script>` in `selectedTafsir`. Expected: `PERMISSION_DENIED`.
12. **Orphan / Cross-Tenant Subcollection Write**: User B attempts `create /users/userA/tasbihLogs/log1`, or User A attempts `create /users/userA/bookmarks/b1` when `/users/userA` does not exist. Expected: `PERMISSION_DENIED`.
