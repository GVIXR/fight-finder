import { useNavigate } from 'react-router-dom';

export default function PrivacyPage() {
  const navigate = useNavigate();
  return (
    <div className="card stack" style={{ maxWidth: 640, margin: '32px auto' }}>
      <h1>Privacy</h1>
      <p className="faint">Draft for owner review — not legal advice.</p>
      <p>We collect your email, nickname, profile details, an optional photo, city/region and rounded location, training availability, planned sessions, session feedback, and messages you send through the platform. Accounts, data and photos are hosted by Supabase.</p>
      <p>We use this to run accounts, matching/discovery, chat, events/communities, and safety/moderation (e.g., blocks/reports). We do not sell your data.</p>
      <p>Location is optional. If you tap “Use my location”, your device's position is rounded to about 1 km before it is sent. Others only see a distance range, and you can remove it in Profile.</p>
      <p>Crew photos and social links are public. The Android app asks GitHub whether a new version exists; GitHub sees your IP address when it does.</p>
      <p>Profile photos are public to anyone who has the photo's address. Session feedback is shown only as a summary once three partners have answered. Reports keep a copy of the reported content for moderators.</p>
      <p>Authentication tokens are stored in this browser (localStorage) so you stay logged in; use a trusted device and log out on shared machines.</p>
      <p>You can access or delete your data at any time via Profile (delete account). Deletion removes your account and private data, per the API's documented cascade.</p>
      <p>Contact: owner/privacy contact to be added by the owner before public launch.</p>
      <button className="btn ghost block" onClick={() => navigate(-1)}>Back</button>
    </div>
  );
}