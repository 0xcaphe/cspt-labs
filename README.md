# ChainLab — CSPT chaining practice

Intentionally vulnerable local training app. It binds to `127.0.0.1` only. **Never deploy it.**

## Run

```sh
docker compose up -d --build
```

Open http://localhost:57463. The cookie levels use a sibling app at http://localhost:57464 (same host, different port). Level 8 runs behind the nginx edge proxy at http://localhost:57465 — open http://localhost:57465/proxy for that level.

Reset account state: `docker compose restart lab`.

Run the end-to-end check: `docker compose --profile test run --rm --build browser`.

## Levels

| Level | Skill | Goal |
|---|---|---|
| 1 | Identify the sink | Reach `/api/internal/invoice-audit` through the document viewer |
| 2 | Chain to XSS | Traverse to stored HTML that is inserted with `innerHTML` |
| 3 | Bypass a filter | Get past a literal-`..` blocklist with percent-encoded dots |
| 4 | CSPT → XSS → ATO | Change the signed-in user's recovery contact to `attacker@evil.invalid` |
| 5 | Defense | Confirm allowlist, JSON parsing, safe DOM APIs and CSP hold |
| 6 | Cookie attack | Plant a fixed session ID from a sibling origin; the login adopts it |
| 7 | Cookie defense | The same attack against rotation, `__Host-`, HttpOnly and SameSite |
| 8 | Reverse proxy | Bypass an nginx `/api/internal/` block with double-encoded dots |
| 9 | COOP bypass | Help-window traversal reaches a legacy route without COOP; the popup reads the opener |
| 10 | Open redirect + CSPT | Find an open redirect and make the document viewer follow it to attacker HTML |

Level 4 accounts: `alice` / `alice` (`admin` / `admin` also exists).

## Hardened track

Levels H1–H3 model a realistic target where the primitives are patched. Start at http://localhost:57463/hard. Signing in resets lab session state first so a cookie-level path shadow cannot break the login.

| Level | Defense stack | Bypass |
|---|---|---|
| H1 | Resolved client path check + raw server prefix gate | Encoded slashes pass both; the server decodes and normalizes |
| H2 | Strict CSP + HttpOnly session + authenticated JSONP | Same-origin JSONP gadget reached through traversal |
| H3 | Current-password re-auth + Origin + SameSite | Legacy endpoint without re-auth; the script calls it |

The **Fixes** page (`/fixes`) walks through every vulnerability and its remediation with before/after code.

## Harbor SaaS demo

A realistic multi-tenant workspace runs at http://localhost:57466.

| Account | Password | Role |
|---|---|---|
| `alice` | `alice` | Acme member |
| `admin` | `admin` | Acme owner |
| `bob` | `bob` | Globex owner |
| `carol` | `carol` | Acme member |
| `dave` | `dave` | Globex member |

Objectives:

- Cross-tenant document read. The document viewer is a CSPT sink; the legacy `v1` API trusts the path org instead of the session org.
- Integration script loader → same-origin JSONP gadget → XSS → create an API token → use it outside the browser (account takeover).
- CSPT → open redirect → reverse tabnabbing. The share preview builds `/api/share/<id>` and opens a window without `noopener`; traversal reaches the legacy redirect, which sends the popup to attacker content that navigates the opener.
- Discover the API surface in `/assets/saas-bundle.js` and its source map. Not every listed route is live.

### Versions

Choose v1, v2 or v3 on the login page. The note under the selector states what that version fixed before you sign in.

- **v1** — original deployment: legacy workspace routes, path-based widget scripts, session-only token creation.
- **v2** — legacy workspace document routes now enforce the session workspace.
- **v3** — widget scripts are allowlisted, legacy JSONP is disabled, share redirects are validated and previews use `noopener`, and recovery/token changes require the current password.

### Solutions

- **v1** — 3: cross-tenant document read; integration gadget → XSS → token/recovery takeover; share CSPT → open redirect → tabnabbing.
- **v2** — 2: the cross-tenant document read is fixed; the other two remain.
- **v3** — 0: the widget/JSONP, share redirect and re-auth fixes close all three.

The app has HttpOnly sessions, Origin checks, CSP, tenant checks on the current API, and a password-protected modern recovery endpoint. The legacy `v1` routes and the token endpoint are the weaknesses.

## Notes

- The request log shows the string the client built next to the normalized path the browser requested, so traversal is visible without DevTools.
- Level 3's filter is client-side only; the server still serves the internal route. That is the lesson.
- Levels 6 and 7 show that cookies are scoped by host, not port: the sibling app sets a `lab_session` cookie the main app receives.
- Level 7 uses a `__Host-` + `Secure` cookie. On `http://localhost` Chromium treats the origin as trustworthy, so the cookie is accepted for local testing.
- Level 5 serves a strict CSP; the earlier levels do not, which is why the stored HTML executes.
- The proxy re-resolves `lab` through Docker DNS (5 s TTL), so recreating the lab container does not require touching the proxy.
