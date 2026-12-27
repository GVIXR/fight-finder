import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/forgot-password', { email });
      setSent(true);
    } catch (err) {
      // Only connection problems are shown: anything else could reveal whether an account exists.
      if (err instanceof ApiError && err.status === 0) setError(err.message);
      else setSent(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card stack" style={{ maxWidth: 420, margin: '40px auto' }}>
      <h1>Reset password</h1>
      <p className="faint">Enter your account email. If it exists, you will get a reset e-mail.</p>
      {sent ? (
        <>
          <p>If an account exists for that email, a reset e-mail is on its way (check spam).</p>
          <Link className="btn primary block" to="/reset-password" state={{ email }}>I have a code</Link>
          <Link className="btn ghost block" to="/login">Back to log in</Link>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          {error && <p className="safety-note">{error}</p>}
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <button className="btn primary block" disabled={busy}>{busy ? '…' : 'Send reset e-mail'}</button>
        </form>
      )}
    </div>
  );
}