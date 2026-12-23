# Contributing

Thanks for helping. Fight Finder is an adult-only combat-sports coordination product; safety and
consent matter more than feature count.

## Ground rules

- **Adults only (18+).** Do not add features that enable under-18 contact sport or unsupervised
  matches; open an issue instead if a feature seems to need minors.
- **No harassment/doxxing/intimidation**, in code and in commits/issues. Abuse reports are handled
  per the project's safety process.
- **No secrets.** Never commit `.env`, tokens, private keys, or real credentials. Use env vars and
  `.env.example`. If you leak a secret, rotate it and tell the maintainers.
- Keep MVP scope: prefer small, tested changes. Don't add payments/sanctioning/booking features
  without discussion (non-goals).

## Setup

```bash
npm ci
npm run dev:server   # :8080 (API)
npm run dev:web      # :5173 (web, proxies /api)
```

## Workflow

1. Branch from `main`: `feat/short-description`, `fix/short-description`, `docs/short-description`.
2. Small commits with Conventional Commits messages (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
3. Before opening a PR:

```bash
npm run lint
npm run typecheck
npm run test -w server
npm run build
```

4. Add/extend tests for behavior changes (unit for pure logic, integration for API flows via
   Supertest + temp SQLite). Tests must pass; keep authz/validation/privacy assertions strong.
5. Open a PR: describe the change, why, how it was verified (commands + results), and any
   security/privacy implications. Link related issues.

## Testing & quality

- Pure logic: unit tests (`server/test/unit`).
- API flows: integration tests (`server/test/integration`) covering authz (who can do what), consent
  flows (accept/decline/cancel, role matrix, duplicate prevention both directions), validation
  (400), privacy assertions (no leaked fields), capacity/waitlist (including atomicity under
  concurrent registrations), moderation/blocks.
- Don't weaken security-boundary tests. Changes to such tests need explicit review.

## Code expectations

- Server: parameterized SQL only; validate with zod; authorize server-side per object; no secrets in
  code; no raw coordinates/km in API responses (bands); matching engine pure and testable; account
  deletion must cascade and transfer community ownership.
- Web: no `dangerouslySetInnerHTML`; use design-system tokens; mobile-first; accessible labels.
- Docs: update `docs/` when behavior changes; keep `README.md` accurate (no unimplemented claims).

## Reviews & security

- Reviewers check authz/validation/privacy for any auth, matching, messaging, event, moderation, or
  account-deletion change.
- Security-sensitive changes (auth, tokens, blocks/reports, 18+ gate, account deletion) need a second
  reviewer if available.
- Report security issues privately to the maintainers rather than opening a public issue.