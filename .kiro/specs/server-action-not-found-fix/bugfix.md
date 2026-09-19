# Bugfix Requirements Document

## Introduction

The production app (Next.js 16 App Router, running as a standalone build inside a Docker container) reports the runtime error `Failed to find Server Action. This request might be from an older or newer deployment.` in Sentry (2026-09-13T11:48:20.585Z, level `error`). The stack originates from the Turbopack production runtime (`app-page-turbo.runtime.prod.js`) in `/app/standalone`.

Next.js encrypts Server Action references with a per-build, non-deterministic key and identifies each build with a build ID. When a browser tab holds a page rendered by one build and later submits a Server Action to a server running a *different* build, the server cannot resolve the action ID and throws this error. The user's form submission (contest voting, quiz, auth, profile, CRM, instructor/program admin actions — all `'use server'` modules under `src/app/actions/`) silently fails.

Two configuration facts in this repo make the mismatch happen on every deployment rather than rarely:

1. **No stable Server Action encryption key.** There is no `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` anywhere in the codebase, `.env`, `docker-compose.yml`, or the CI workflow. Without it, Next.js generates a fresh random encryption key at each `next build`, so action IDs from a previous build become undecryptable after any rebuild/redeploy.
2. **Non-deterministic build ID.** `next.config.ts` sets `generateBuildId` to `` `${Date.now()}` `` for production, so every build gets a unique ID even when the source is unchanged.

The deploy flow (`.github/workflows/deploy.yml` → `docker compose down && docker compose pull && docker compose up -d`) replaces the running container with the freshly built image. Any user who had a page open before the deploy holds action IDs from the old build; their next Server Action submission hits the new build and fails.

The goal of this fix is to make Server Action IDs remain valid across builds and container restarts so that in-flight and already-loaded pages continue to work after a deployment, and to degrade gracefully when a genuinely stale reference is submitted.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a browser submits a Server Action whose ID was produced by a previous build (a user had a page open before a redeploy) THEN the system throws `Failed to find Server Action. This request might be from an older or newer deployment.` and the action does not execute
1.2 WHEN the app is rebuilt without changing source (no stable encryption key is configured) THEN the system regenerates a new random Server Action encryption key, invalidating all Server Action IDs from prior builds
1.3 WHEN the production image is built (`generateBuildId` returns `Date.now()`) THEN the system produces a new, non-deterministic build ID on every build, guaranteeing a build-ID mismatch for already-loaded clients after each deploy
1.4 WHEN the deployment replaces the running container (`docker compose down/pull/up`) THEN clients holding action IDs from the previous build receive the error on their next Server Action submission, and the error is reported to Sentry as an unhandled `error`

### Expected Behavior (Correct)

2.1 WHEN a browser submits a Server Action whose ID was produced by a previous build THEN the system SHALL resolve the action successfully as long as the action still exists in the current build, because the Server Action encryption key is stable across builds
2.2 WHEN the app is rebuilt (with or without source changes) THEN the system SHALL reuse the configured stable Server Action encryption key (`NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`) instead of generating a new random one
2.3 WHEN the production image is built THEN the system SHALL produce a build ID that is stable across rebuilds of the same commit (e.g. derived from the Git commit SHA) so identical source yields an identical build ID
2.4 WHEN a Server Action reference is genuinely stale (the action no longer exists in the current build) THEN the system SHALL fail gracefully — the error SHALL be handled/observed without surfacing as an unhandled crash, and the user SHALL be guided to retry (e.g. reload) rather than left with a silent failure

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a browser submits a Server Action against the same build that rendered the page THEN the system SHALL CONTINUE TO execute the action and return its result exactly as before
3.2 WHEN no deployment or rebuild has occurred between page load and action submission THEN the system SHALL CONTINUE TO process all Server Actions (contest voting, quiz, auth, profile, CRM, instructor and program mutations) with no behavioral change
3.3 WHEN a Server Action request originates from a disallowed origin THEN the system SHALL CONTINUE TO enforce the existing `experimental.serverActions.allowedOrigins` and `bodySizeLimit` restrictions from `next.config.ts`
3.4 WHEN static assets and HTML pages are served THEN the system SHALL CONTINUE TO apply the existing `Cache-Control` headers (`immutable` for `/_next/static`, `max-age=0, must-revalidate` for HTML) so no additional caching-related staleness is introduced

## Bug Condition

**Bug Condition Function** — identifies inputs that trigger the bug:

```pascal
FUNCTION isBugCondition(X)
  INPUT: X = an incoming Server Action request
         X.actionId          = action reference carried by the client bundle
         X.clientEncKey       = encryption key of the build that rendered the page
         X.clientBuildId      = build ID of the build that rendered the page
  CONTEXT: server.encKey / server.buildId = values of the currently running build
  OUTPUT: boolean

  // The bug is triggered when the client-side reference was produced by a
  // build whose encryption key (or build ID) differs from the running server,
  // so the server cannot decrypt/resolve X.actionId.
  RETURN X.clientEncKey  ≠ server.encKey
      OR X.clientBuildId ≠ server.buildId
END FUNCTION
```

**Property Specification (Fix Checking)** — correct behavior for buggy inputs:

```pascal
// Property: Fix Checking - Stable key keeps action IDs resolvable across builds
FOR ALL X WHERE isBugCondition(X) DO
  result ← handleServerAction'(X)   // F' = fixed server (stable encKey + stable buildId)

  // With a stable encryption key, a mismatch caused ONLY by a rebuild no longer
  // occurs; the action resolves whenever it still exists in the current build.
  IF actionStillExists(X.actionId) THEN
    ASSERT resolved(result) AND no_unhandled_crash(result)
  ELSE
    // Genuinely removed action: fail gracefully, observe, prompt retry/reload
    ASSERT handled_gracefully(result) AND no_unhandled_crash(result)
  END IF
END FOR
```

**Preservation Goal (Preservation Checking)** — unchanged for non-buggy inputs:

```pascal
// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO   // same build rendered the page and serves the action
  ASSERT handleServerAction(X) = handleServerAction'(X)   // F(X) = F'(X)
END FOR
```

Where **F** is the original (unfixed) server behavior and **F'** is the fixed server behavior after configuring a stable Server Action encryption key and a deterministic build ID.
