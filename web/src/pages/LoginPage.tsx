import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { toast } from '../toast';
import { HeroArt, PunchLoader, ThemeButton } from '../fx';

export default function LoginPage({ onAuthed }: { onAuthed: () => Promise<void> }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const verifyToken = searchParams.get('verify');
  useEffect(() => {
    if (!verifyToken) return;
    let cancelled = false;
    api
      .post('/auth/verify-email', { token: verifyToken })
      .then(() => { if (!cancelled) setError('Email verified. You can log in.'); })
      .catch(() => { if (!cancelled) setError('Invalid or expired verification link.'); });
    return () => { cancelled = true; };
  }, [verifyToken]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    if (mode === 'register') {
      if (nickname.trim().length < 3 || nickname.trim().length > 24) {
        setError('Nickname must be 3–24 characters.');
        setBusy(false);
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
        setError('Birth date must be in YYYY-MM-DD format (e.g. 1995-01-01).');
        setBusy(false);
        return;
      }
      if (password.length < 10) {
        setError('Password must be at least 10 characters.');
        setBusy(false);
        return;
      }
    }
    try {
      if (mode === 'login') {
        await api.login({ email, password });
      } else {
        await api.register({ email, password, nickname, birthDate });
      }
      await onAuthed();
      navigate('/', { replace: true });
      toast(mode === 'login' ? 'Welcome back 🥊' : 'Account created — welcome to the ring!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <ThemeButton />
      {busy && (
        <div className="modal-backdrop" style={{ alignItems: 'center' }}>
          <PunchLoader label={mode === 'login' ? 'Entering the ring…' : 'Creating your fighter…'} />
        </div>
      )}
      <div className="hero">
        <div className="logo">
          FIGHT<br />
          <em>FINDER</em>
        </div>
        <HeroArt />
        <p>Find sparring partners, crews and events near you. Fair matches, mutual consent.</p>
      </div>
      <div className="auth-wrap">
        <form onSubmit={submit}>
          {mode === 'register' && (
            <>
              <div className="field">
                <label htmlFor="nickname">Fighter nickname</label>
                <input
                  id="nickname"
                  className="input"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="e.g. ringo_jab"
                  required
                  minLength={3}
                  maxLength={24}
                />
              </div>
              <div className="field">
                <label htmlFor="birthDate">Date of birth (18+ only)</label>
                <input
                  id="birthDate"
                  className="input"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  required
                />
              </div>
            </>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 10 characters' : ''}
              required
              minLength={mode === 'register' ? 10 : 1}
            />
          </div>
          {mode === 'register' && (
            <label className="field" style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 400 }}>
              <input type="checkbox" required /> I confirm I am 18 or older.
            </label>
          )}
          {error && <p className="safety-note" style={{ marginBottom: 12 }}>{error}</p>}
          <button className="btn primary block" disabled={busy}>
            {busy ? '…' : mode === 'login' ? 'Enter the ring' : 'Create account'}
          </button>
        </form>
        <div className="auth-toggle">
          {mode === 'login' ? (
            <>New here? <button className="link" onClick={() => setMode('register')}>Create an account</button></>
          ) : (
            <>Already registered? <button className="link" onClick={() => setMode('login')}>Log in</button></>
          )}
        </div>
        <p className="muted" style={{ marginTop: 14, textAlign: 'center', fontSize: 12 }}>
          Fight Finder is 18+. Sparring requires mutual consent and clear rules — no exceptions.
        </p>
        <div className="row" style={{ justifyContent: 'center', gap: 16, marginTop: 8 }}>
          <button type="button" className="link" onClick={() => navigate('/forgot-password')}>Forgot password?</button>
          <button type="button" className="link" onClick={() => navigate('/terms')}>Terms</button>
          <button type="button" className="link" onClick={() => navigate('/privacy')}>Privacy</button>
        </div>
      </div>
    </div>
  );
}