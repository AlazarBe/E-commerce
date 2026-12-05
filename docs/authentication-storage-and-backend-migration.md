# Authentication Storage and Backend Migration

## Current browser-only responsibilities

`AuthContext` currently coordinates registration, login, logout, session reconciliation, and staff-account changes in the browser. `authStorageUtils` stores versioned PBKDF2-HMAC-SHA-256 credentials using the browser Web Crypto API, 600,000 iterations, and a random 16-byte salt per account. Web Crypto requires a secure browser context (HTTPS, or localhost in development). Credential records are kept separately from user profiles under `passwordCredentials`; the `users` collection contains profile and role data only. The `currentUser` entry contains a sanitized profile, not a password or hash.

On startup, existing plaintext `users[].password` values are hashed and saved before those fields are removed from profiles. If hashing or either storage write fails, authentication remains unavailable; the application does not fall back to plaintext login. The former built-in administrator account is not created, and an exact legacy fallback record is removed.

These are local browser records, not trusted credentials. Users can inspect or replace all localStorage data, including roles, sessions, and password hashes. A stolen hash can be attacked offline, and browser-side role checks do not authorize protected business operations. Browser hashing reduces casual plaintext exposure but does not provide server-grade password protection.

## Data currently in localStorage

- `users`: customer and staff profile fields, including role and active status.
- `passwordCredentials`: normalized email, hash algorithm/version, iteration count, salt, and password hash.
- `currentUser`: the current sanitized profile used to restore the UI session.
- `activityLogs`: locally generated activity entries that users can edit or delete.
- Orders, products, cart, reviews, questions, store settings, and other application data are also stored client-side.

No values in localStorage should be treated as authoritative or tamper-proof.

## Cross-tab synchronization limitations

The browser data contexts listen for `storage` events and adopt valid remote snapshots while their local state is unchanged from the last observed snapshot. If local state has diverged, the tab keeps its in-memory edit and refuses a write when the current stored value no longer matches its observed baseline. Detected conflicts are logged and dispatched as a `storage-sync-conflict` window event; there is no automatic merge. Reload or explicitly reconcile the tab before retrying a conflicting change.

The compare-before-write check is best-effort, not an atomic compare-and-set. Two tabs can still race between checking and writing, and localStorage cannot make product, stock-movement, order, and activity-log changes transactional. Do not rely on this synchronization for inventory reservation, order creation/cancellation, or a trusted audit trail; those require authoritative server-side transactions and conflict handling.

## Responsibilities to move to a backend

1. Registration, verified email ownership, login, logout, password reset, and account recovery.
2. Password verification, credential storage, session issuance/revocation, and deactivation checks.
3. Role assignments and permission checks for every protected read and mutation, including products, orders, customers, and settings.
4. Customer/order ownership checks and filtering of all private or administrative data.
5. Append-only authentication, authorization, account, and business audit events.
6. Authoritative user profiles, roles, active status, and business records.

The frontend route guards, role helpers, and activity display can remain as user-experience controls, but the backend must independently authorize every request.

## Backend password requirements

Hash passwords only on the trusted server. Prefer Argon2id with parameters calibrated to the deployment; use a suitable PBKDF2 configuration when required by platform or compliance constraints. Use a unique cryptographically random salt per password, store the algorithm and parameters for future rehashing, and never store or log plaintext passwords. A server-side pepper may be used only when stored separately from the credential database. Password verification and credential changes must use established library implementations and constant-time comparison where applicable.

## Safely migrating existing accounts

Do not treat browser-provided roles, profiles, or hashes as proof of identity. Accounts whose only credentials lived in localStorage need verified ownership before becoming backend accounts. The safest migration is a forced password reset or re-enrollment using a verified email or another trusted identity process. If the user supplies their existing password during that verified flow, send it only over TLS to the backend for server-side hashing, then clear the browser credential record. Never bulk-import local roles or hashes as authoritative accounts; independently review and provision staff roles.

## Frontend modules to adapt

- Replace local authentication and credential operations behind `AuthContext` with an API-backed auth service; `authStorageUtils` is temporary browser-only storage.
- Update `Login.jsx`, `Register.jsx`, and `AdminUsers.jsx` to call the service and handle asynchronous results.
- Keep `rolePermissions.js`, `AdminRoute.jsx`, `ProtectedRoute.jsx`, and `RequirePermission.jsx` for navigation and presentation only; enforce the same policy on the server.
- Replace `activityLogUtils` persistence with server-created audit events; keep its filtering and display helpers as appropriate.
- Replace direct localStorage access for user, order, product, customer, and settings data with authorized API calls.

`activityLogs` in localStorage are not tamper-proof. Only server-side audit records can provide a trusted audit trail.
