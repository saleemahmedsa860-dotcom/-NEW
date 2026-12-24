# السكينة – الموسوعة الإسلامية — التقرير الشامل وتدقيق الأمان

# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Profile Email & URL Validation | `firestore.rules`, `src/context/AppContext.tsx` | 45–46, 114, 121 | Profile creation did not verify the email format or match the signed-in token email, `email` immutability was only implicit, and `photoURL` allowed non-HTTPS schemes. | Medium | Fixed | Added email regex format validation, token-email verification on profile creation, explicit `email` immutability on updates, and `https://`-only URL checks in both rules and client sanitization. |
| Identifier, Integer & Length Synchronization | `firestore.rules`, `firebase-blueprint.json`, `src/context/AppContext.tsx` | 54–104, 144–198 | `selectedTafsir`, `prayerAdhans`, and favorite `refId` lacked strict identifier character patterns, discrete numeric counters accepted non-integers, and several string limits exceeded blueprint bounds. | Medium | Fixed | Enforced identifier patterns (`^[a-zA-Z0-9._-]+$`, `^[a-zA-Z0-9_-]+$`, `^[a-zA-Z0-9_.:-]+$`), switched discrete counters/coordinates/indexes to `is int` with `Math.round` client alignment, and synchronized string lengths with `firebase-blueprint.json`. |
| Subcollection Parent Integrity & Root Complexity | `firestore.rules` | 158, 183, 208 | Subcollection creations did not check that the parent `/users/{userId}` document existed on the server, and earlier root helper functions risked exceeding compiler scope limits. | Medium | Fixed | Added `exists(/databases/$(database)/documents/users/$(userId))` on subcollection `create` rules while keeping helper functions minimal and scoped cleanly. |
| Push Token Email Verification & Store Permissions | `server.ts` | 730, 785, 822 | Backend Firebase Bearer verification for Web Push endpoints did not enforce `email_verified === true` or `iat` sanity, cert fetches lacked a timeout, and `push-store.json` used default file permissions. | Medium | Fixed | Required `email_verified === true` and valid `iat` in `verifyFirebaseBearerToken`, added `AbortSignal.timeout(10_000)` to certificate fetches, and restricted `push-store.json` file mode to `0o600`. |
| Outbound Redirect Handling in Proxies | `server.ts`, `server-lib/security.ts` | 60–99, 218, 366, 457 | Upstream fetches in media and Haqibat Al-Mumin proxies followed HTTP redirects automatically, allowing an allowlisted host to redirect to an internal address or untrusted host. | High | Fixed | Replaced automatic redirects with `safeFetchHttps` using `redirect: 'manual'`, hop limit (max 3), `AbortSignal.timeout`, HTTPS enforcement, private/loopback IP blocking (`isPrivateOrLocalHost`), and host allowlist re-validation on every hop. |
| Audio Proxy Content Validation | `server.ts`, `server-lib/audioProxy.ts` | 226, 464 | Audio proxy endpoints forwarded responses without verifying whether the upstream server returned an HTML error page instead of media audio, and did not cancel upstream readers when clients disconnected. | Medium | Fixed | Added `text/html` content-type rejection (`502` JSON response) and attached `req.on('close', ...)` stream cancellation and SSE client-disconnect checks (`/api/akhi/chat`). |
| Unbounded Server Memory Growth | `server.ts` | 37–39, 424–433, 1073–1083 | `hmomenCache` and `pushSubscribers` grew in memory without per-user limits or capacity eviction. | Medium | Fixed | Added TTL pruning and FIFO capacity bounds (`MAX_HMOMEN_CACHE = 300`), per-user device eviction (`MAX_PUSH_SUBS_PER_USER = 10`), and global subscriber limit (`MAX_PUSH_SUBSCRIBERS = 5000`). |
| Unchecked Error/HTML Caching Offline | `src/lib/islamicApi.ts`, `src/lib/audioManager.ts`, `src/context/AppContext.tsx` | 12–98, 224, 937 | On static hosting, unmatched `/api/*` requests can return HTML fallback pages (`200 text/html`), causing `res.json()` errors or corrupt audio/Tafsir entries in IndexedDB. | Medium | Fixed | Added `isJsonResponse` and `text/html` content-type guards before parsing or caching, paired with automatic CORS-enabled direct upstream fallbacks. |
| Firestore Batch Deletion & Profile Sync Race | `src/context/AppContext.tsx` | 1202–1322, 1867–1892 | Single-batch account deletion could fail above 500 subcollection documents, and bookmark/favorite overwrites could trigger transient rule conflicts. | Low | Fixed | Chunked account subcollection deletions into 400-document batches and added guarded delete-and-recreate recovery on write conflicts. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `.env.example` | Server-only credentials (`GEMINI_API_KEY`, `VAPID_PRIVATE_KEY`) are read exclusively from `process.env` on the backend and never exposed in client bundles. |
| Firebase Security Rules | `firestore.rules`, `DRAFT_firestore.rules` | Strict owner-only reads/writes (`request.auth.uid == userId` with verified email), immutable ownership/email/timestamp fields, field allowlists (`hasOnly` and `affectedKeys`), HTTPS-only `photoURL`, integer checks, parent existence checks, and ESLint verification (`0` errors). |
| Safe UI Rendering | `src/` | All React UI views use safe framework text bindings with zero raw HTML injection (`dangerouslySetInnerHTML` / `innerHTML`). |
| Push Endpoint Validation & Auth | `server.ts` | Push subscribe/unsubscribe/test endpoints verify Firebase Bearer RS256 ID tokens (`email_verified === true`) against Google public certificates and reject non-HTTPS or private/loopback push endpoints. |
| Haqibat Al-Mumin Path Allowlist | `server.ts`, `server-lib/hmomen.ts` | Category allowlist (`dua`, `zyarat`, `taqeebat`, `days`, `days_zyarat`, `monajat`), integer ID bounds (`1..1000`), and strict regex path validation block directory traversal. |
| Madhhab Data Isolation | `src/context/AppContext.tsx`, `src/components/sections/HaqibatAlMuminView.tsx`, `src/components/sections/TafsirView.tsx` | Ja'fari-specific Haqibat Al-Mumin tools and Madhhab-specific Adhan/Tafsir/Adhkar filtering isolate each school's rulings and sources cleanly. |

## PoC Verification

### 1. Unsafe Profile URL & Spoofed Email Prevention in Firestore Rules
#### Summary
| Field | Value |
|---|---|
| Issue Type | Profile Schema & Identity Integrity Bypass |
| Impact | Medium |
| Affected File | `firestore.rules:45–46, 114, 121` |
| Test Scenario | Authenticated write attempting `create /users/{uid}` with a spoofed `email` different from the auth token, or `update /users/{uid}` setting `photoURL: "javascript:alert(1)"`. |

#### How It Was Fixed
Added email format regex validation and token-email matching on user creation, explicit `email` immutability on updates, and an `https://` URL pattern guard on `photoURL` in both `firestore.rules` and `sanitizeProfilePayload` (`src/context/AppContext.tsx`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client sends a profile create or update request to `/users/{uid}` | Reaches `match /users/{userId}` (`firestore.rules:21`) |
| 2 | `isValidUserProfile(request.resource.data)` evaluates `email.matches(...)` and `photoURL.matches('^https://.+$')`, while `allow create`/`update` check token email match and immutability | Invalid email or `javascript:` URL evaluates `false` |
| 3 | Firestore rejects the write before persistence | **Handled Safely** (`PERMISSION_DENIED`) |

---

### 2. Unverified Token Rejection on Push Notification Endpoints
#### Summary
| Field | Value |
|---|---|
| Issue Type | Weakened Token Verification Check |
| Impact | Medium |
| Affected File | `server.ts:819–830` |
| Test Scenario | Request to `POST /api/push/subscribe` or `POST /api/push/test` presenting a Firebase token whose `email_verified` claim is `false`. |

#### How It Was Fixed
Updated `verifyFirebaseBearerToken` (`server.ts:822`) to require `payloadJson.email_verified === true` alongside RS256 signature verification, issuer, audience, expiration, and issued-at checks.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with Bearer JWT arrives at `/api/push/subscribe` (`server.ts:1030`) | Calls `verifyFirebaseBearerToken(req)` |
| 2 | Token payload check (`server.ts:822`) sees `payloadJson.email_verified !== true` | Returns `null` immediately |
| 3 | Endpoint handler sees `!uid` (`server.ts:1031`) | **Handled Safely** (`HTTP 401`) |

---

### 3. Redirect & Untrusted Host Prevention in Media Proxies
#### Summary
| Field | Value |
|---|---|
| Issue Type | Outbound Request Redirect & Untrusted Target Bypass |
| Impact | High |
| Affected File | `server.ts:207–228`, `server-lib/security.ts:60–99` |
| Test Scenario | Requests to `/api/audio-proxy?url=http://127.0.0.1/secret`, `/api/audio-proxy?url=https://169.254.169.254/latest/meta-data/`, and simulated 3xx redirects toward internal targets. |

#### How It Was Fixed
Added `isPrivateOrLocalHost` and `safeFetchHttps` using `redirect: 'manual'`, validating `https:` protocol, host privacy, and explicit domain allowlists before every network hop (max 3 redirects) with timeouts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `/api/audio-proxy` (`server.ts:192`) | URL parsed via `new URL(rawUrl)` |
| 2 | Initial protocol/host check (`server.ts:207`) rejects `http://127.0.0.1` and `169.254.169.254` | Returns `403` JSON error immediately |
| 3 | Allowlisted URLs go through `safeFetchHttps` (`server-lib/security.ts:60–99`) which inspects every redirect hop against `isPrivateOrLocalHost` and `isAllowedAudioHost` | **Handled Safely** (blocked with `403` on untrusted hop) |

---

### 4. Path Traversal Guard in Haqibat Al-Mumin Audio Proxy
#### Summary
| Field | Value |
|---|---|
| Issue Type | Path Traversal / Arbitrary Upstream Path Fetch |
| Impact | Medium |
| Affected File | `server.ts:444–457`, `server-lib/hmomen.ts:92–107` |
| Test Scenario | `GET /api/jafari/hmomen/audio?path=../../etc/passwd` |

#### How It Was Fixed
Restricted `path` strictly to `^(dua|zyarat|taqeebat|days|days_zyarat|monajat)/[a-zA-Z0-9_-]+\.mp3$` before constructing the `hmomen.com` HTTPS request via `safeFetchHttps`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `/api/jafari/hmomen/audio` (`server.ts:444`) | Reads `req.query.path` |
| 2 | Regex check (`server.ts:446`) rejects `../../etc/passwd` | Returns `400` JSON error immediately |
| 3 | Only allowlisted category MP3 paths reach `safeFetchHttps` | **Handled Safely** (`HTTP 400`) |
