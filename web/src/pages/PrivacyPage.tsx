import { Link } from 'react-router-dom';

export default function PrivacyPage() {
  return (
    <div className="card stack" style={{ maxWidth: 640, margin: '32px auto' }}>
      <h1>Privacy</h1>
      <p className="faint">Draft for owner review — not legal advice.</p>
      <p>We collect your email, nickname, profile details, optional coarse city/region and rounded location, training availability, and messages you send through the platform.</p>
      <p>We use this to run accounts, matching/discovery, chat, events/communities, and safety/moderation (e.g., blocks/reports). We do not sell your data.</p>
      <p>Location is coarse by design: precise GPS coordinates are not requested or stored; you may skip location.</p>
      <p>Authentication tokens are stored in this browser (localStorage) so you stay logged in; use a trusted device and log out on shared machines.</p>
      <p>You can access or delete your data at any time via Profile (delete account). Deletion removes your account and private data, per the API's documented cascade.</p>
      <p>Contact: owner/privacy contact to be added by the owner before public launch.</p>
      <Link className="btn ghost block" to="/login">Back to log in</Link>
    </div>
  );
}