# ChainLab — CSPT chaining practice

Intentionally vulnerable local training app. It binds to `127.0.0.1` only. **Never deploy it.**

## Run

```sh
docker compose up -d --build
```

Open http://localhost:57463. The intro levels run in **Ledger**, a team invoicing app. Attacker-authored vendor status pages are served from a sibling host at http://localhost:57464 (same host, different port). Level 7 runs behind the nginx edge at http://localhost:57465 — open http://localhost:57465/level7 for that level.

Reset account state: `docker compose restart lab`, or the **Reset** button inside Ledger.

Run the end-to-end check: `docker compose --profile test run --rm --build browser`.

## Levels (Ledger)

Every level is a complete chain, and each adds one hop or one defense to the last. You play both sides: plant content as mallory in the **vendor portal** (`/vendor`), then sign in as `alice` / `alice` and open the link you built, as if she clicked it in an email. The API surface is in `/ledger/assets/bundle.js` and its source map.

| Level | Chain | Impact |
|---|---|---|
| 1 | `?invoice=` read CSPT → vendor payment record rendered as an invoice | Payee spoofing |
| 2 | `?invoice=` CSPT → vendor bio HTML → `innerHTML` | XSS |
| 3 | Path-segment CSPT → bio HTML → XSS → payout change | Account takeover |
| 4 | `?approve=` CSPT on a POST → recovery endpoint's query fallback | CSPT2CSRF, recovery change |
| 5 | CSPT past a prefix check → SSO open redirect → sibling-host HTML | XSS |
| 6 | Encoded dots and slash past a `..` filter and a resolved-prefix check | XSS |
| 7 | Double-encoded dots past the edge block → support-only override | CSPT2CSRF, recovery change |
| 8 | Cookie tossed from the sibling host → cookie-sourced CSPT → bio XSS | Account takeover |
| 9 | Stored vendor slug (second-order) → token-carrying POST to recovery | CSPT2CSRF, recovery change |
| 10 | Patched release: replay 1–9 and confirm each stops | Defense |

The **Chain inspector** under the app fades as you go: Levels 1–4 show source, request, sink and effect for each hop; Levels 5–7 show requests only; from Level 8 it is off and you use DevTools.

Each level has a guide panel: the objective, a note on whether Gecko (the CSPT scanner) would detect it, three hints unlocked one at a time (each more specific than the last), then the full walkthrough with payload, root cause and fix.

## Hardened track

Levels H1–H4 model a realistic target where the primitives are patched. Start at http://localhost:57463/hard.

| Level | Defense stack | Bypass |
|---|---|---|
| H1 | Resolved client path check + raw server prefix gate | Encoded slashes pass both; the server decodes and normalizes |
| H2 | Strict CSP + HttpOnly session + authenticated JSONP | Same-origin JSONP gadget reached through traversal |
| H3 | Current-password re-auth + Origin + SameSite | Legacy endpoint without re-auth; the script calls it |
| H4 | COOP on help popups + resolved-path check | Encoded slashes reach a legacy help route without COOP; the popup reads the opener |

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

## Practice tracker

**Knowing you finished:** each level guide has a **Submit flag** box and also watches the page, so a `LAB{…}` flag your exploit reveals completes the level on its own. In Ledger the flag appears in the banner above the app the moment the server sees the chain's effect (changed payout or recovery email, or your `alert()` running in Ledger's origin). Level 10 has **Mark defense confirmed**. The Northstar console checks for a takeover every few seconds while open and shows the flag the moment it lands. Every completion is saved to the tracker.

Open http://localhost:57463/tracker (also linked from every guide panel and the Northstar console). It records hints and walkthroughs from every guide, and verified Northstar flags, automatically; you log time, notes and status (to do / started / solved / reviewed) yourself. Progress is saved to `data/progress.json`, which Docker bind-mounts, so it survives restarts and rebuilds. `data/` is git-ignored; use **Export PROGRESS.md** on the tracker page to keep a snapshot in the repo. Tick **Pause automatic tracking** on the tracker page to keep demos or replays out of your log; the e2e suite pauses tracking the same way.

## Northstar Commerce track

A black-box merchant platform: admin SPA, embedded apps over a postMessage bridge, Partner ID OAuth sign-in, and a storefront behind a CDN. Ten chains end in account takeover: six CSPT chains (C1–C6) and four cookie chains (C7–C10). Each has a defense ladder S0–S3 (S3 is the fixed release), plus a boss mode where every chain is at S3.

| Service | URL |
|---|---|
| Console (stage select, hints, walkthrough, verify) | http://localhost:57463/northstar |
| Admin (nginx edge, caches `.css`/`.js` 60 s) | http://localhost:57468/admin |
| Storefront (nginx edge, caches `.json`/`.css`/`.js` 20 s, query not keyed) | http://localhost:57469 |
| Exploit server (payloads, request log, `@exploit.test` mailbox) | http://localhost:57470 |
| Partner ID IdP | http://localhost:57471 |
| Theme preview (merchant-authored HTML; the cookie chains' foothold) | http://preview.northstar.localhost:57473/mallory-goods/ |

| Chain | Path to ATO |
|---|---|
| C1 | Orders timeline CSPT → stored HTML → XSS → email change → password reset |
| C2 | Embedded app CSPT → open redirect → iframe → postMessage XSS → bearer token theft |
| C3 | Notification CSPT2CSRF past an edge block → identity link → SSO as the victim |
| C4 | Theme editor CSPT → web cache deception → session token |
| C5 | Callback CSPT → open redirect → OAuth code leak → SSO as the victim |
| C6 | Storefront cache poisoning → announcement CSPT → XSS → customer token |
| C7 | Cookie tossing from the theme preview → OAuth link state/PKCE fixation → your Partner ID linked to alice |
| C8 | Tossed locale cookie as a CSPT source → gift-message HTML → XSS → customer token |
| C9 | Edge and origin pick different session cookies → carol's account cached under your key → customer token |
| C10 | Cookie sandwich on a consent endpoint → HttpOnly session leak → customer email change |
| Boss | Second-order CSPT2CSRF from a partner listing → OAuth grant → app token → email change |

Accounts: admin `alice` / `alice` (victim), `mallory` / `mallory` (attacker, Growth Pixel developer); Partner ID `alice@partnerid` / `alice`, `mallory@partnerid` / `mallory`; storefront customer `carol@shopper.test` / `carol` (victim). Starting a stage in the console resets every Northstar account and session; the edge caches cannot be purged, so use cache-busters or wait for them to expire. Use a second browser profile as the victim.

The cookie chains need sibling hosts under one parent domain, so they use `admin.northstar.localhost:57468`, `acme.northstar.localhost:57469` and `preview.northstar.localhost:57473` (browsers resolve `*.localhost` to your machine). Cookies belong to a host, so sign the victim in on those exact hostnames; the console's links switch to them for C7–C10. The other chains keep working on `localhost`.

## Notes

- Ledger's server decodes the path once before routing, which is what Levels 6 and 7 exploit. Level 10 rejects encoded separators.
- Cookies are scoped by host, not port: the sibling host's status pages can set cookies Ledger receives (Level 8).
- The proxy re-resolves `lab` through Docker DNS (5 s TTL), so recreating the lab container does not require touching the proxy.
