import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, expiredLink } from '../api';
import { toast } from '../toast';

export default function ResetPasswordPage({ onAuthed }: { onAuthed: () => Promise<void> }) {
  const location = useLocation();
  const [email, setEmail] = useState<string>(location.state?.email ?? '');
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    expiredLink ? 'That link expired or was already used. Request a new one.' : null,
  );
  const navigate = useNavigate();

  useEffect(() => {
    api.openedFromResetLink().then(setVerified, () => setVerified(false));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      if (!verified) {
        await api.verifyResetCode(email.trim(), code.replace(/\s/g, ''));
        // A code works once: if saving the password fails, the retry must not send it again.
        setVerified(true);
      }
      await api.setNewPassword(password);
      await onAuthed();
      toast('Password updated.');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (verified == null) return null;

  return (
    <div className="card stack" style={{ maxWidth: 420, margin: '40px auto' }}>
      <h1>New password</h1>
      <form className="stack" onSubmit={submit}>
        {error && <p className="safety-note">{error}</p>}
        {!verified && (
          <>
            <label htmlFor="email">Email</label>
            <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <label htmlFor="code">Code from the e-mail</label>
            <input id="code" className="input" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
          </>
        )}
        <label htmlFor="password">New password (min 10 characters)</label>
        <input id="password" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={10} required />
        <label htmlFor="confirm">Confirm password</label>
        <input id="confirm" className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={10} required />
        <button className="btn primary block" disabled={busy}>{busy ? '…' : 'Set new password'}</button>
      </form>
      {!verified && <Link className="btn ghost block" to="/forgot-password">Request a new e-mail</Link>}
    </div>
  );
}
