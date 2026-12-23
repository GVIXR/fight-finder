# Contributing to Fight Finder

Thanks for helping. Fight Finder is an adult-only combat-sports coordination product; safety and
consent matter more than feature count. Please read this before contributing.

## Ground rules

- **Adults only (18+).** Do not add features that enable under-18 contact sport or unsupervised
  matches. If you think a feature needs minors, open an issue instead of implementing it.
- **No harassment/doxxing/intimidation**, in code and in commits/issues. Reports of abuse are
  handled per the project's safety process.
- **No secrets.** Never commit `.env`, tokens, private keys, or real credentials. Use env vars and
  `.env.example`. If you leak a secret, rotate it and tell the maintainers.
- Keep the MVP scope: prefer small, tested changes. Don't add payments/sanctioning/booking features
  without discussion (non-goals).

## Setup

```bash
npm ci
npm run dev:server   # :8080 (API)
npm run dev:web      # :5173 (web, proxies /api)
```

## Workflow

1. Branch from `main`: `feat/short-description`, `fix/short-description`, `docs/short-description`.
2. Make small commits with Conventional Commits messages (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
3. Before opening a PR, run:

```bash
npm run lint
npm run typecheck
npm run test -w server
npm run build
```

4. Add/extend tests for behavior changes (unit for pure logic, integration for API flows via
   Supertest + a temp SQLite DB). Tests must pass.
5. Open a PR: describe the change, why, how it was verified (commands + results), and any
   security/privacy implications. Link related issues.

## Testing & quality

- Matching engine and other pure logic: unit tests (`server/test/unit`).
- API flows: integration tests (`server/test/integration`) covering authz (who can do what),
  consent flows (accept/decline/cancel), validation, and privacy assertions (no leaked fields).
- Do not weaken authz/validation tests. If a test asserts a security boundary, changes to it need
  explicit review.
- Lint/typecheck/build must be green.

## Code expectations

- Server: parameterized SQL only; validate inputs with zod; authorize server-side per object; no
  secrets in code; no raw coordinates in API responses (use distance bands); keep the matching
  engine pure and testable.
- Web: no `dangerouslySetInnerHTML`; keep the design system tokens; mobile-first; accessible labels.
- Docs: update `docs/` when behavior changes; keep `README.md` accurate (don't claim unimplemented
  features).

## Reviews & security

- Reviewers check authz/validation/privacy for any auth, matching, messaging, event, or moderation
  change.
- Security-sensitive changes (auth, tokens, blocks/reports, 18+ gate) require a second reviewer
  if available.
- Report security issues privately to the maintainers rather than opening a public issue.