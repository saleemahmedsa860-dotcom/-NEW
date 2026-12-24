/**
 * Dirty Dozen Security Rule Verification Specification (for @firebase/rules-unit-testing)
 * Documents the 12 adversarial payloads rejected by firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  { name: '1. Cross-User Read', path: '/users/userA', actor: 'userB', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: '2. Top-Level Users Enumeration', path: '/users', actor: 'userA', op: 'list', expected: 'PERMISSION_DENIED' },
  { name: '3. Unverified Email Write', path: '/users/userA', actor: 'userA_unverified', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: '4. UID or Email Spoofing on Create', path: '/users/userA', actor: 'userA', op: 'create', payload: { uid: 'userB', email: 'other@example.com' }, expected: 'PERMISSION_DENIED' },
  { name: '5. Shadow Field on Create', path: '/users/userA', actor: 'userA', op: 'create', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '6. Shadow Field on Update', path: '/users/userA', actor: 'userA', op: 'update', payload: { role: 'superadmin' }, expected: 'PERMISSION_DENIED' },
  { name: '7. Immutable Field Tampering', path: '/users/userA', actor: 'userA', op: 'update', payload: { createdAt: 'modified', email: 'spoof@example.com' }, expected: 'PERMISSION_DENIED' },
  { name: '8. Unsafe photoURL Scheme Injection', path: '/users/userA', actor: 'userA', op: 'update', payload: { photoURL: 'javascript:alert(1)' }, expected: 'PERMISSION_DENIED' },
  { name: '9. Invalid Enum or Float Poisoning', path: '/users/userA', actor: 'userA', op: 'update', payload: { madhhab: 'unknown_sect', lastReadPage: 1.5 }, expected: 'PERMISSION_DENIED' },
  { name: '10. Path Variable Poisoning', path: `/users/userA/bookmarks/${'a'.repeat(1500)}`, actor: 'userA', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: '11. Value Poisoning Oversized Map or Unsafe Identifier', path: '/users/userA', actor: 'userA', op: 'update', payload: { prayerOffsets: { fajr: 999999 }, selectedTafsir: '<script>' }, expected: 'PERMISSION_DENIED' },
  { name: '12. Orphan or Cross-Tenant Subcollection Write', path: '/users/userA/tasbihLogs/log1', actor: 'userB', op: 'create', expected: 'PERMISSION_DENIED' },
] as const;
