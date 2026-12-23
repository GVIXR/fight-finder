import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/auth/forgot-password', { email });
      setSent(true);
    } catch {
      // Always show the same neutral state: never reveal whether an account exists.
      setSent(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card stack" style={{ maxWidth: 420, margin: '40px auto' }}>
      <h1>Reset password</h1>
      <p className="faint">Enter your account email. If it exists, you will get a reset link.</p>
      {sent ? (
        <>
          <p>If an account exists for that email, a reset link is on its way (check spam).</p>
          <Link className="btn primary block" to="/login">Back to log in</Link>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <button className="btn primary block" disabled={busy}>{busy ? '…' : 'Send reset link'}</button>
        </form>
      )}
    </div>
  );
}