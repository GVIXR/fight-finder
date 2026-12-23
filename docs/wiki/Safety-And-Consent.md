# Safety & Consent

Safety is core, not an add-on. This page summarizes what the platform enforces and what it
deliberately does not do.

## Enforced (server-side)

- **18+ eligibility:** age gate on registration, sparring requests, and event create/register.
  Minors cannot participate in unsupervised contact sport.
- **Mutual consent:** a sparring request becomes a match only when the addressee explicitly accepts.
  Roles are strict (requester can cancel while pending; addressee accepts/declines). Duplicates are
  prevented in both directions; requests expire after 7 days (checked on accept).
- **Consent-gated messaging:** chat is available only between users with an accepted sparring match
  and no blocks between them — no cold outreach.
- **Blocks:** immediate, symmetric in effect (discovery/requests/chat/messages), and end active
  matches. Unblock is explicit.
- **Reports:** stored with target kind/id/reason/details for moderator review (no automated
  actioning in the MVP).
- **Safe location sharing:** profiles use city/region/country and optional coarse coordinates
  (rounded ~1 km on write); public responses never include exact coordinates or raw km (distance
  bands only). No doxxing helpers; users control what they share.
- **Events:** organizer-only participant lists; capacity enforced atomically (waitlist beyond
  capacity); safety requirements can be recorded on the event.
- **Account deletion:** password re-confirmation, token revocation, content cascade, community
  ownership transfer to the oldest member (or removal).

## Not provided / not done

- No bout sanctioning, brackets, booking/payment, medical clearance, or refereeing.
- No facilitation of unsupervised fights, harassment, retaliation, or intimidation. Such use is
  prohibited and reportable.
- No automated moderation of messages/posts yet (reports + blocks); no admin review queue UI yet.

## Operational obligations before public launch

1. Legal review: liability, privacy/age assurance, local combat-sports rules.
2. Moderation process with staffing/SLAs for reports, plus incident handling.
3. Verification of organizers/venues where events involve organized competition (roadmap).
4. Email verification/password reset/account-deletion link for app-store requirements (deletion
   endpoint exists; a public deletion link is still needed for store compliance).
5. External security testing and dependency audits; keep `npm audit` current.

## Match cancellation & emergencies

Either participant can end an active match; cancellations are reflected in the match state. The
platform does not collect emergency contacts or location in real time (documented limitation) —
for organized events, rely on the venue/supervision/ruleset defined by the organizer.