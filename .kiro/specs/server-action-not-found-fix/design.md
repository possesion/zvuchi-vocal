# Server Action Not Found Fix — Bugfix Design

## Overview

The production app (Next.js 16 App Router, standalone build in Docker) throws `Failed to find Server Action. This request might be from an older or newer deployment.` whenever a client that loaded a page from a previous build submits a Server Action to a container running a newer build. Two configuration facts turn this from a rare race into an every-deployment failure:

1. **No stable Server Action encryption key.** `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` is set nowhere (`.env`, `docker-compose.yml`, `Dockerfile`, `deploy.yml`). Next.js therefore generates a fresh random AES-GCM key at each `next build`, so encrypted action references from a prior build become undecryptable after a rebuild.
2. **Non-deterministic build ID.** `next.config.ts` returns `` `${Date.now()}` `` from `generateBuildId` for production, so every build gets a unique ID even for identical source.

The fix has four coordinated parts, all grounded in the real deploy flow (GitHub Actions builds the image → pushes to GHCR → VPS runs `docker compose down/pull/up`):

1. Configure a **stable encryption key** that is identical at build time (CI) and runtime (VPS container).
2. Make **`generateBuildId` deterministic** by deriving it from the Git commit SHA, with a safe fallback.
3. **Degrade gracefully** for genuinely stale action references (action removed in the new build): guide the user to reload/retry, and stop the error from surfacing as unhandled Sentry noise.
4. Thread the encryption key and build ID through the **Dockerfile build args / ENV**, **docker-compose.yml**, and **deploy.yml** so the value is present and consistent at both build and runtime for the standalone image.

The core insight is that the build happens in CI, not on the VPS. The encryption key must be baked into the client bundle during `next build` (CI) **and** be readable by the running server (VPS). If those two values differ, decryption fails just as surely as if no key were set. Keeping them identical is the crux of the fix.

## Glossary

- **Bug_Condition (C)**: A Server Action request whose client-side reference was produced by a build with a different encryption key OR a different build ID than the currently running server — so the server cannot decrypt/resolve the action ID.
- **Property (P)**: The desired behavior for buggy inputs — with a stable key + stable build ID, references from any build of the same commit resolve successfully whenever the action still exists; genuinely removed actions fail gracefully with a retry/reload prompt instead of an unhandled crash.
- **Preservation**: Same-build Server Action execution, allowed-origins / body-size enforcement, and existing `Cache-Control` behavior that must remain unchanged.
- **NEXT_SERVER_ACTIONS_ENCRYPTION_KEY**: Next.js environment variable holding a base64-encoded AES-GCM key used to encrypt/decrypt Server Action references (bound arguments and action IDs). When unset, Next.js generates a random key per build.
- **generateBuildId**: The `next.config.ts` hook (`src` root) that returns the build identifier stamped into every build. Currently returns `Date.now()` in production.
- **Build ID**: The identifier Next.js uses to mark which version of the app served a page; a client's action reference is tied to the build ID that rendered it.
- **Standalone output**: `output: 'standalone'` — the self-contained server (`server.js`) copied into the Docker `runner` stage under `/app/standalone`.
- **CI build stage**: The `builder` stage in the `Dockerfile`, executed by `docker/build-push-action` in `.github/workflows/deploy.yml`, where `next build` runs.
- **Runtime env**: The container environment on the VPS, populated from `/root/web/zvuchi-vocal/.env` via `env_file` in `docker-compose.yml`.

## Bug Details

### Bug Condition

The bug manifests when a browser submits a Server Action whose encrypted reference was produced by a build whose encryption key or build ID differs from the currently running server. Because there is no stable encryption key and the build ID is `Date.now()`, this happens on **every** redeploy for any client that had a page loaded before the deploy. The server's Turbopack production runtime (`app-page-turbo.runtime.prod.js`) cannot decrypt/resolve the action reference and throws `Failed to find Server Action`.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type ServerActionRequest
         input.actionId       = action reference carried by the client bundle
         input.clientEncKey    = encryption key of the build that rendered the page
         input.clientBuildId   = build ID of the build that rendered the page
  CONTEXT: server.encKey  = encryption key of the currently running build
           server.buildId = build ID of the currently running build
  OUTPUT: boolean

  // The server cannot resolve the action reference because it was encrypted
  // and/or identified under a build different from the one now serving it.
  RETURN input.clientEncKey  != server.encKey
      OR input.clientBuildId != server.buildId
END FUNCTION
```

### Examples

- **Redeploy with open tab (key mismatch)**: A user opens the contest voting page (build A, random key K_A). CI ships build B (random key K_B). The VPS swaps containers. The user submits a vote → server holds K_B, cannot decrypt the K_A-encrypted reference → `Failed to find Server Action`. *Expected*: the vote is submitted (action still exists in build B).
- **Redeploy with open tab (build-ID mismatch)**: Same scenario driven purely by `Date.now()` build IDs — build A id `1757761700000`, build B id `1757761999999`. Even with an unchanged action, the mismatched build ID prevents resolution. *Expected*: resolves because build ID is derived from the (unchanged) commit SHA.
- **Rebuild of identical source**: Re-running `next build` on the same commit without a stable key produces a new random key and a new `Date.now()` id, invalidating all prior references. *Expected*: identical source yields identical key + build ID, so references stay valid.
- **Genuinely removed action (edge case)**: A future deploy deletes the quiz Server Action. A user on the old page submits it. *Expected*: no unhandled crash — the user is told to reload, and the event is not reported as an unhandled error to Sentry.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Same-build Server Actions (contest voting, quiz, auth, profile, CRM, instructor/program mutations under `src/app/actions/`) continue to execute and return results exactly as before when no deploy/rebuild occurred between page load and submission.
- `experimental.serverActions.allowedOrigins` (`zvuchi-vocal.ru`, `www.zvuchi-vocal.ru`, `localhost:3000`) and `bodySizeLimit: '2mb'` continue to be enforced.
- Existing `Cache-Control` headers remain: `public, max-age=31536000, immutable` for `/_next/static/(.*)`, and `public, max-age=0, must-revalidate` for HTML `/(.*)`.
- Prisma migrations at container start (`docker-entrypoint.sh`) and all other runtime behavior are untouched.

**Scope:**
All inputs where the client and server share the same build (¬C(X)) must be completely unaffected. This includes:
- Server Action submissions against the build that rendered the page.
- Non-Server-Action requests (page loads, API routes under `/api/v1/`, image optimization).
- Requests from disallowed origins (still rejected as today).

**Note:** The expected *correct* behavior for buggy inputs is defined in the Correctness Properties section (Property 1). This section focuses on what must NOT change.

## Hypothesized Root Cause

Based on the bug description and repo inspection, the causes are configuration-level and compounding:

1. **Missing stable encryption key**: `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` is absent everywhere. Next.js generates a random AES-GCM key at each `next build`, so action references encrypted by build A cannot be decrypted by build B. This is the primary cause of the Sentry error.
   - Confirmed: repo-wide search finds no occurrence of the variable in `.env`, `docker-compose.yml`, `Dockerfile`, or `deploy.yml`.

2. **Non-deterministic build ID**: `next.config.ts` → `generateBuildId` returns `` `${Date.now()}` `` in production. Every build (even of identical source) gets a unique ID, guaranteeing a build-ID mismatch for already-loaded clients after each deploy.
   - The bundled Next.js docs (`generateBuildId.md`) explicitly recommend deriving the ID from the Git hash so the same commit yields the same ID across containers/rebuilds.

3. **Build/runtime env split**: The image is built in CI (`docker/build-push-action`) but run on the VPS with env from `env_file`. Even if a key were added to the VPS `.env` only, the CI `next build` would still bake a *different* (random) key into the client bundle. The key must be identical in **both** places.

4. **No graceful degradation**: Server Action errors propagate through the default error path and are captured by `global-error.tsx` → `Sentry.captureException`, producing unhandled `error`-level noise with no user-facing retry guidance. There is no `error.tsx` boundary and no client-side detection of the deployment-skew signature.

## Correctness Properties

Property 1: Bug Condition - Stable Key and Build ID Keep Action References Resolvable Across Builds

_For any_ Server Action request where the bug condition holds (`isBugCondition` returns true — the reference came from a different prior build), the fixed system SHALL resolve and execute the action successfully whenever the action still exists in the current build, because `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` is stable across builds and the build ID is derived from the Git commit SHA. When the action no longer exists in the current build, the system SHALL fail gracefully — no unhandled crash — and guide the user to reload/retry.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

Property 2: Preservation - Same-Build Behavior and Existing Restrictions Unchanged

_For any_ input where the bug condition does NOT hold (`isBugCondition` returns false — client and server share the same build), the fixed system SHALL produce the same result as the original system, preserving same-build Server Action execution, `allowedOrigins`/`bodySizeLimit` enforcement, and the existing `Cache-Control` headers.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

## Fix Implementation

### Changes Required

#### 1. Stable Server Action encryption key

**Generate the key (once):**
```bash
openssl rand -base64 32
```
This produces a 32-byte (256-bit) base64 value suitable for the AES-GCM key Next.js expects. Store it as a single source of truth and reuse it everywhere.

**Where the value lives:**
- **CI (build time)**: a GitHub Actions repository secret `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, passed into the Docker build as a build arg so `next build` bakes it into the client bundle.
- **VPS (runtime)**: the same value added to `/root/web/zvuchi-vocal/.env`, which `docker-compose.yml` already loads via `env_file`, so the running `server.js` decrypts with the identical key.

**Critical constraint:** the CI secret and the VPS `.env` value MUST be byte-for-byte identical. A mismatch reintroduces the bug. Document this in the `.env.example` / deploy runbook. The real secret value is never committed to the repo.

**File**: `Dockerfile` (builder stage)
```dockerfile
# Server Action encryption key — must match the runtime value on the VPS.
# Passed as a build arg from CI so `next build` bakes it into the client bundle.
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
ENV NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
```
Place these lines in the `builder` stage before `RUN npm run build`. The `runner` stage does **not** need the ARG — the runtime value arrives via `env_file` on the VPS. (Baking it into the final image via ENV would leak the secret into image layers; avoid that.)

#### 2. Deterministic build ID from Git commit SHA

**File**: `next.config.ts`

**Function**: `generateBuildId`

Replace the `Date.now()` logic with a commit-SHA-derived ID and a safe fallback:
```ts
generateBuildId: async () => {
    // Stable across rebuilds of the same commit so already-loaded clients
    // keep resolving Server Actions after a redeploy. Falls back only when
    // the SHA is unavailable (e.g. local prod build outside CI).
    const sha = process.env.NEXT_PUBLIC_BUILD_ID ?? process.env.GIT_HASH;
    if (sha && sha.trim().length > 0) return sha.trim();
    if (process.env.NODE_ENV === 'production') return 'dev-fallback';
    return 'dev';
},
```
The SHA is supplied at build time. GitHub Actions exposes `github.sha`; pass it as a build arg into the builder stage (below). The fallback keeps local `next build` working without CI env.

**File**: `Dockerfile` (builder stage), alongside the encryption key ARG:
```dockerfile
# Deterministic build ID — same commit ⇒ same ID across rebuilds/containers.
ARG GIT_HASH
ENV GIT_HASH=$GIT_HASH
```

#### 3. Graceful handling of genuinely stale references

Even with the fix, a *future* deploy that removes an action can still produce a legitimately unresolvable reference. Handle it without an unhandled crash or Sentry noise:

**a. Client-side detection + retry** — add a small helper the client uses when invoking Server Actions (or a shared wrapper for `useActionState`/form submits) that detects the deployment-skew signature and prompts a reload via the existing `UIProvider` `notify`, then triggers `router.refresh()` (or `location.reload()` for a hard refresh to pull the new build's references):
```ts
// src/lib/server-action-skew.ts
export function isDeploymentSkewError(error: unknown): boolean {
    const msg = error instanceof Error ? error.message : String(error);
    return msg.includes('Failed to find Server Action');
}
```
Callers catch the error, and when `isDeploymentSkewError` is true, notify the user ("Обновите страницу — вышло обновление") and reload instead of showing a generic failure.

**b. Route-level error boundary** — add `src/app/error.tsx` (currently only `global-error.tsx` exists) that recognizes the skew signature and renders a reload-focused message rather than the generic "Что-то пошло не так", giving a graceful fallback if the error reaches the boundary.

**c. Reduce Sentry noise** — in `sentry.server.config.ts` and `src/instrumentation-client.ts`, filter or downgrade this specific framework error once graceful handling exists, e.g. via `ignoreErrors: ['Failed to find Server Action']` (or a `beforeSend` that drops/downgrades it to `warning`). This keeps the dashboard clean without hiding genuine action failures.

#### 4. Thread values through docker-compose and CI

**File**: `.github/workflows/deploy.yml` (`build-and-push` job → `Build and push Docker image` step)
```yaml
build-args: |
  SENTRY_AUTH_TOKEN=${{ secrets.SENTRY_AUTH_TOKEN }}
  NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=${{ secrets.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY }}
  GIT_HASH=${{ github.sha }}
```
Add `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` to repository secrets (Settings → Secrets and variables → Actions). `github.sha` is provided automatically.

**File**: `docker-compose.yml` — no structural change required for the key: the `app` service already uses `env_file: /root/web/zvuchi-vocal/.env`, so adding `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=<same value>` to that file makes it available to `server.js` at runtime. Optionally document the requirement inline. The build ID does **not** need to be in runtime env — it is already baked into the image during `next build`.

**Deploy runbook note:** whenever the key is rotated, update the GitHub secret and the VPS `.env` together and trigger a fresh build+deploy; never rotate one without the other.

## Testing Strategy

### Validation Approach

Two-phase: first surface counterexamples that demonstrate the bug on the unfixed configuration (key/build-ID mismatch across builds), then verify the fix keeps references resolvable across builds and preserves same-build behavior and existing restrictions.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bug BEFORE implementing the fix, and confirm/refute the root-cause hypothesis (missing stable key + non-deterministic build ID). If refuted, re-hypothesize.

**Test Plan**: Simulate the two-build skew that a redeploy produces. Build the app twice (unfixed config), capture the encrypted action reference / build ID from build A, then attempt to resolve it against build B. Observe the `Failed to find Server Action` failure. Also inspect `generateBuildId` output across two builds to confirm the IDs differ.

**Test Cases**:
1. **Build-ID non-determinism**: Call the `generateBuildId` logic twice in production mode without `GIT_HASH`/`NEXT_PUBLIC_BUILD_ID` and assert the two IDs differ (reproduces the `Date.now()` defect; will fail after the fix once SHA is provided). (demonstrates bug on unfixed code)
2. **Key regeneration across builds**: Run `next build` twice without `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` and confirm a reference produced by the first build is unresolvable by the second server. (will fail on unfixed code)
3. **Cross-build submission**: Load a page from build A, deploy build B, submit a Server Action, and observe `Failed to find Server Action`. (will fail on unfixed code)
4. **Removed-action edge case**: Remove an action in build B and submit its build-A reference; observe the unhandled error reaching `global-error.tsx` and Sentry. (may fail / produce noise on unfixed code)

**Expected Counterexamples**:
- Two consecutive builds yield different build IDs and different encryption keys.
- A build-A action reference cannot be decrypted/resolved by build B.
- Possible causes (now confirmed): missing `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, `Date.now()` build ID, CI-vs-runtime env split.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed system produces the expected behavior.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := handleServerAction_fixed(input)   // stable encKey + SHA-derived buildId
  IF actionStillExists(input.actionId) THEN
    ASSERT resolved(result) AND no_unhandled_crash(result)
  ELSE
    ASSERT handled_gracefully(result) AND no_unhandled_crash(result)  // reload prompt
  END IF
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed system produces the same result as the original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT handleServerAction_original(input) = handleServerAction_fixed(input)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation because it generates many inputs across the domain (various action modules, origins, payload sizes), catches edge cases manual tests miss, and gives strong guarantees that same-build behavior is unchanged.

**Test Plan**: Observe same-build behavior on the current code first (actions execute, disallowed origins rejected, cache headers set), then write property-based tests capturing that behavior and re-run against the fixed config.

**Test Cases**:
1. **Same-build execution**: Observe contest/quiz/profile actions succeed on a single build; assert they still succeed after the fix.
2. **Allowed-origins / body-size**: Observe requests from disallowed origins and over `2mb` are rejected; assert unchanged after the fix.
3. **Cache-Control headers**: Observe `immutable` on `/_next/static` and `max-age=0, must-revalidate` on HTML; assert unchanged.
4. **Build-ID determinism**: With a fixed `GIT_HASH`, assert two builds produce the identical build ID.

### Unit Tests

- `generateBuildId` returns the provided SHA when `NEXT_PUBLIC_BUILD_ID`/`GIT_HASH` is set, and the documented fallback otherwise.
- `isDeploymentSkewError` returns true for the `Failed to find Server Action` message and false for unrelated errors.
- `error.tsx` renders the reload-focused branch for the skew signature and the generic branch otherwise.

### Property-Based Tests

- Generate random error messages; assert `isDeploymentSkewError` matches only the skew signature (no false positives on ordinary errors).
- Generate random `GIT_HASH` values; assert `generateBuildId` is a deterministic function of its input (same input ⇒ same output).
- Generate varied same-build Server Action inputs; assert results are unchanged versus the original behavior (preservation).

### Integration Tests

- Full two-build deploy simulation: build A → build B with a **stable** key and SHA-derived IDs; assert a build-A reference resolves against build B while the action exists.
- Removed-action flow: build B without the action; assert graceful reload prompt and no unhandled Sentry `error` event.
- Docker/CI wiring: build the image with the `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` and `GIT_HASH` build args; run the container with the matching runtime env; assert Server Actions work end-to-end.
