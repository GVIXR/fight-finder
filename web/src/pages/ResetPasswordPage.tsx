import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { toast } from '../App';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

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
      await api.post('/auth/reset-password', { token, password });
      toast('Password updated. You can log in now.');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card stack" style={{ maxWidth: 420, margin: '40px auto' }}>
      <h1>New password</h1>
      {!token ? (
        <>
          <p>Missing reset token. Request a new link.</p>
          <Link className="btn primary block" to="/forgot-password">Request a link</Link>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          {error && <p className="safety-note">{error}</p>}
          <label htmlFor="password">New password (min 10 characters)</label>
          <input id="password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={10} required />
          <label htmlFor="confirm">Confirm password</label>
          <input id="confirm" className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={10} required />
          <button className="btn primary block" disabled={busy}>{busy ? '…' : 'Set new password'}</button>
        </form>
      )}
    </div>
  );
}