# Implementation Plan

- [ ] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Stable Key and Build ID Keep Action References Resolvable Across Builds
  - **CRITICAL**: This test MUST FAIL on unfixed code - failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior - it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the deployment-skew bug (`isBugCondition(X)` returns true when `X.clientEncKey ≠ server.encKey OR X.clientBuildId ≠ server.buildId`)
  - **Scoped PBT Approach**: Because the primary defect is deterministic, scope the property to the concrete failing case — extract the `generateBuildId` logic from `next.config.ts` into a testable pure helper (e.g. `src/lib/build-id.ts` `resolveBuildId(env)`) and drive it with the production-mode env
  - Create `src/lib/build-id.test.ts`:
    - Invoke the build-id resolution twice in production mode with NO `GIT_HASH` / `NEXT_PUBLIC_BUILD_ID` set (the current `Date.now()` behavior) and assert the two IDs are EQUAL — this asserts the Expected Behavior (2.3: identical source ⇒ identical build ID)
    - This mirrors design Testing Strategy → Exploratory Test Case 1 (Build-ID non-determinism) and Test Case 4 (deterministic build ID after fix)
  - Run test on UNFIXED code with `npm test`
  - **EXPECTED OUTCOME**: Test FAILS (two `Date.now()`-derived IDs differ — this is correct, it proves the bug exists)
  - Document counterexamples found (e.g. "build A id `1757761700000` ≠ build B id `1757761999999` for identical source") to understand root cause
  - Mark task complete when test is written, run, and failure is documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4 (Bug Condition); validates Expected Behavior 2.1, 2.2, 2.3, 2.4_

- [ ] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Same-Build Behavior and Existing Restrictions Unchanged
  - **IMPORTANT**: Follow observation-first methodology — run the UNFIXED code first, record actual outputs, then encode them as tests
  - Observe and capture baseline on current code (cases where `isBugCondition(X)` returns false — client and server share the same build):
    - `next.config.ts` `experimental.serverActions.allowedOrigins` = `zvuchi-vocal.ru`, `www.zvuchi-vocal.ru`, `localhost:3000` and `bodySizeLimit` = `'2mb'`
    - `Cache-Control` headers: `public, max-age=31536000, immutable` for `/_next/static/(.*)`, `public, max-age=0, must-revalidate` for HTML `/(.*)`
  - Create `src/lib/next-config.test.ts` (import the config object from `next.config.ts`):
    - Property-based test: for the set of allowed origins, assert each is present and disallowed origins are absent after the change
    - Assert `bodySizeLimit` remains `'2mb'`
    - Assert the two `Cache-Control` header rules are unchanged (source + value)
  - This mirrors design Testing Strategy → Preservation Test Cases 1–3 (same-build execution, allowed-origins/body-size, Cache-Control)
  - Run tests on UNFIXED code with `npm test`
  - **EXPECTED OUTCOME**: Tests PASS (this confirms the baseline behavior to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4 (Preservation Requirements)_

- [ ] 3. Fix for deployment-skew "Failed to find Server Action" error

  - [ ] 3.1 Make `generateBuildId` deterministic (SHA-derived with fallback)
    - Extract build-id resolution into `src/lib/build-id.ts` as a pure function `resolveBuildId(env)` returning the trimmed `NEXT_PUBLIC_BUILD_ID ?? GIT_HASH` when non-empty, `'dev-fallback'` in production otherwise, and `'dev'` in non-production
    - Update `next.config.ts` `generateBuildId` to delegate to `resolveBuildId(process.env)` (replaces the `` `${Date.now()}` `` logic)
    - Add inline comment explaining WHY: stable across rebuilds of the same commit so already-loaded clients keep resolving Server Actions after a redeploy
    - _Bug_Condition: isBugCondition(input) where input.clientBuildId ≠ server.buildId_
    - _Expected_Behavior: expectedBehavior(result) — identical source ⇒ identical build ID (design §Fix Implementation.2)_
    - _Preservation: allowedOrigins, bodySizeLimit, Cache-Control headers in next.config.ts unchanged_
    - _Requirements: 2.3_

  - [ ] 3.2 Add stable Server Action encryption key + build-id ARGs to the Dockerfile builder stage
    - In the `builder` stage, before `RUN npm run build`, add `ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` + `ENV NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`
    - Add `ARG GIT_HASH` + `ENV GIT_HASH=$GIT_HASH` in the same stage
    - Do NOT add these as ENV in the `runner` stage (avoid leaking the secret into final image layers — runtime value arrives via `env_file`)
    - Add a comment noting the build-time value must match the VPS runtime value byte-for-byte
    - _Bug_Condition: isBugCondition(input) where input.clientEncKey ≠ server.encKey_
    - _Expected_Behavior: `next build` bakes the stable key into the client bundle (design §Fix Implementation.1)_
    - _Preservation: runner stage and runtime behavior unchanged_
    - _Requirements: 2.1, 2.2_

  - [ ] 3.3 Wire build-args through the CI deploy workflow
    - In `.github/workflows/deploy.yml` (`Build and push Docker image` step) add to `build-args`: `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=${{ secrets.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY }}` and `GIT_HASH=${{ github.sha }}`
    - Document that `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` must be added as a GitHub Actions repository secret; `github.sha` is provided automatically
    - _Bug_Condition: isBugCondition(input) — CI build must bake the same key/SHA the runtime uses_
    - _Expected_Behavior: CI produces a bundle with the stable key and SHA-derived build ID_
    - _Requirements: 2.1, 2.2, 2.3_

  - [ ] 3.4 Document the runtime encryption key for docker-compose / .env
    - Ensure `docker-compose.yml` `app` service continues loading `env_file: /root/web/zvuchi-vocal/.env`; add an inline comment that `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` must be present there
    - Add `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=<same value as CI secret>` to `.env.example` (placeholder only — never commit the real value) with a note: generate via `openssl rand -base64 32`; the CI secret and VPS `.env` value MUST be byte-for-byte identical, and rotate both together
    - Build ID is baked at build time and does NOT need to be in runtime env
    - _Bug_Condition: isBugCondition(input) — runtime server.encKey must equal the CI build key_
    - _Expected_Behavior: running `server.js` decrypts references with the identical key (design §Fix Implementation.4)_
    - _Requirements: 2.1, 2.2_

  - [ ] 3.5 Add graceful degradation for genuinely stale references
    - Create `src/lib/server-action-skew.ts` exporting `isDeploymentSkewError(error: unknown): boolean` that returns true when the message includes `Failed to find Server Action`, false otherwise
    - Add client-side handling: when a Server Action call throws and `isDeploymentSkewError` is true, use the existing `UIProvider` `notify` to show a reload prompt (e.g. "Обновите страницу — вышло обновление") then trigger `router.refresh()` / `location.reload()`
    - Create `src/app/error.tsx` route boundary that renders a reload-focused message for the skew signature and the generic branch otherwise
    - Reduce Sentry noise: add `ignoreErrors: ['Failed to find Server Action']` (or a `beforeSend` downgrade) in `sentry.server.config.ts` and `src/instrumentation-client.ts`
    - _Bug_Condition: isBugCondition(input) AND NOT actionStillExists(input.actionId)_
    - _Expected_Behavior: handled_gracefully(result) AND no_unhandled_crash(result) — reload prompt, no unhandled Sentry error (design §Fix Implementation.3)_
    - _Requirements: 2.4_

  - [ ] 3.6 Add unit and property-based tests for the graceful-degradation helpers
    - `src/lib/server-action-skew.test.ts`:
      - Unit: `isDeploymentSkewError` returns true for the `Failed to find Server Action` message and false for unrelated errors (Error and non-Error inputs)
      - Property-based: generate random error messages; assert `isDeploymentSkewError` matches ONLY the skew signature (no false positives)
    - `src/lib/build-id.test.ts` (extend task 1 file):
      - Unit: `resolveBuildId` returns the provided SHA when `NEXT_PUBLIC_BUILD_ID`/`GIT_HASH` is set (trimmed), and the documented fallback otherwise
      - Property-based: generate random `GIT_HASH` values; assert `resolveBuildId` is a deterministic function of its input (same input ⇒ same output)
    - Optionally add `error.tsx` render tests (skew branch vs generic branch)
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [ ] 3.7 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Stable Key and Build ID Keep Action References Resolvable Across Builds
    - **IMPORTANT**: Re-run the SAME test from task 1 - do NOT write a new test
    - The test from task 1 encodes the expected behavior; when it passes it confirms identical source now yields an identical build ID (and, with the stable key baked in, references resolve across builds)
    - Run the exploration test from task 1 with `npm test` (with `GIT_HASH` supplied it must yield equal IDs)
    - **EXPECTED OUTCOME**: Test PASSES (confirms the bug is fixed)
    - _Requirements: Expected Behavior 2.1, 2.2, 2.3, 2.4_

  - [ ] 3.8 Verify preservation tests still pass
    - **Property 2: Preservation** - Same-Build Behavior and Existing Restrictions Unchanged
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run the preservation property tests from task 2 with `npm test`
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions — allowedOrigins, bodySizeLimit, Cache-Control unchanged)
    - Confirm all tests still pass after the fix (no regressions)
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [ ] 4. Integration verification (two-build deploy simulation + Docker/CI wiring)
  - Two-build deploy simulation: build with a stable key and fixed `GIT_HASH`, then rebuild the same commit; assert a build-A reference resolves against build B while the action exists (design §Integration Tests)
  - Removed-action flow: build B without a given action; assert the graceful reload prompt path and no unhandled Sentry `error` event
  - Docker/CI wiring: build the image with `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` and `GIT_HASH` build args, run the container with matching runtime env, and confirm Server Actions work end-to-end
  - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [ ] 5. Checkpoint - Ensure all tests pass
  - Run `npm test`, `npm run type-check`, and `npm run lint`
  - Ensure all tests pass, ask the user if questions arise
