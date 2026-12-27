import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { TERMS_VERSION } from '../terms';

export function TermsText() {
  return (
    <div className="legal">
      <p className="faint">Version {TERMS_VERSION}</p>
      <h2 className="card-title">1. What Fight Finder is</h2>
      <p>Fight Finder helps adults (18+) find sparring partners, crews and events. It only connects people. We do not organise, supervise, sanction or insure any sparring, event or crew, and we give no medical clearance.</p>
      <h2 className="card-title">2. Your own risk</h2>
      <p>Combat sports can cause serious injury or death. You decide for yourself whether you are fit to train, whom you meet, and whether the venue, supervision, rules and gear are safe. You take part at your own risk.</p>
      <h2 className="card-title">3. Limits of our responsibility</h2>
      <p>As far as the law allows, the Fight Finder developers and contributors are not responsible for:</p>
      <ul>
        <li>injury, death, loss, theft or damage connected to sparring, events, crews or meeting other users;</li>
        <li>what users do, say, post or promise, inside or outside the app, including wrong profile details;</li>
        <li>links to Instagram, TikTok, Facebook or other sites, and what happens there;</li>
        <li>errors, lost data, or times when the app does not work.</li>
      </ul>
      <p>We do not check the identity, experience or background of users. The app is provided “as is”, without warranty. Nothing here removes rights or responsibilities that the law does not allow to be excluded.</p>
      <h2 className="card-title">4. What you agree to</h2>
      <ul>
        <li>You are 18 or older and give true information.</li>
        <li>You spar only with mutual consent, agreed rules and gear, at a supervised venue.</li>
        <li>You do not arrange street fights, harass people, or post illegal content or content you have no right to use.</li>
        <li>You are responsible for your own actions and for what you post.</li>
      </ul>
      <h2 className="card-title">5. Accounts</h2>
      <p>We may remove content and suspend accounts that break these terms. You can delete your account at any time under Profile → Settings. In an emergency, contact local emergency services, not us.</p>
    </div>
  );
}

export default function TermsPage() {
  const navigate = useNavigate();
  return (
    <div className="card stack" style={{ maxWidth: 640, margin: '32px auto' }}>
      <h1 style={{ margin: 0 }}>Terms of service</h1>
      <TermsText />
      <button className="btn ghost block" onClick={() => navigate(-1)}>Back</button>
    </div>
  );
}

/** Shown once to everyone who has not accepted the current terms, including existing accounts. */
export function TermsGate({ onDone }: { onDone: () => Promise<void> }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api.acceptTerms();
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="card stack">
        <h1 className="display" style={{ margin: 0, fontSize: 26 }}>Before you step in</h1>
        <p style={{ margin: 0 }}>Please read this once.</p>
        <ul className="stack" style={{ margin: 0, paddingLeft: 20, gap: 8 }}>
          <li>Combat sports can cause serious injury. <b>You take part at your own risk.</b></li>
          <li>Fight Finder only connects people. It does not check users or supervise sparring, events or crews.</li>
          <li>As far as the law allows, <b>the developers are not responsible</b> for injuries, losses, or what users do.</li>
        </ul>
        <Link className="link" to="/terms">Read the full terms</Link>
        <label style={{ display: 'flex', gap: 10 }}>
          <input id="accept-terms" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>I am 18 or older, I understand the risks, and I accept the terms.</span>
        </label>
        {error && <p className="safety-note">{error}</p>}
        <button className="btn primary block" disabled={!agreed || busy} onClick={accept}>{busy ? '…' : 'Accept and continue'}</button>
        <button className="btn ghost block" onClick={async () => { await api.logout(); await onDone(); }}>Log out</button>
      </div>
    </div>
  );
}
