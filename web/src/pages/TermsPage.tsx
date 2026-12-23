import { Link } from 'react-router-dom';

export default function TermsPage() {
  return (
    <div className="card stack" style={{ maxWidth: 640, margin: '32px auto' }}>
      <h1>Terms of service</h1>
      <p className="faint">Draft for owner review — not legal advice.</p>
      <p>Fight Finder is a discovery and coordination platform for adult combat-sports practitioners. 18+ only.</p>
      <p>Sparring requires mutual consent, an agreed ruleset/gear/venue, and a supervised venue. Fight Finder never sanctions bouts, provides medical clearance, or facilitates unsupervised or street fights.</p>
      <p>Do not use the platform for unlawful activity or to coordinate fights outside safe, supervised training. You are responsible for your own conduct, gear, and safety.</p>
      <p>Accounts may be deleted at any time from Profile. We may suspend accounts that abuse the platform.</p>
      <Link className="btn ghost block" to="/login">Back to log in</Link>
    </div>
  );
}