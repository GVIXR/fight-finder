import { useCallback, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { api, type Fighter } from './api';
import LoginPage from './pages/LoginPage';
import DiscoverPage from './pages/DiscoverPage';
import FighterPage from './pages/FighterPage';
import MatchPage from './pages/MatchPage';
import CommunitiesPage from './pages/CommunitiesPage';
import CommunityPage from './pages/CommunityPage';
import EventsPage from './pages/EventsPage';
import EventPage from './pages/EventPage';
import MessagesPage from './pages/MessagesPage';
import ChatPage from './pages/ChatPage';
import ProfilePage from './pages/ProfilePage';
import AdminPage from './pages/AdminPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import TermsPage from './pages/TermsPage';
import PrivacyPage from './pages/PrivacyPage';

/** Global toast: dispatch a CustomEvent; pages/toast helper read it. */
export function toast(msg: string) {
  window.dispatchEvent(new CustomEvent('ff-toast', { detail: msg }));
}

export function useToast(): string | null {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const handler = (e: Event) => {
      setMsg((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMsg(null), 2600);
    };
    window.addEventListener('ff-toast', handler);
    return () => {
      window.removeEventListener('ff-toast', handler);
      clearTimeout(timer);
    };
  }, []);
  return msg;
}

export default function App() {
  const [me, setMe] = useState<Fighter | null>(null);
  const [checked, setChecked] = useState(false);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const location = useLocation();
  const toastMsg = useToast();

  const refresh = useCallback(async () => {
    if (!(await api.hasSession())) {
      setMe(null);
      return;
    }
    try {
      const data = await api.get<{ user: Fighter }>('/auth/me');
      setMe(data.user);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setChecked(true));
  }, [refresh]);

  if (!checked) {
    return (
      <div className="loading" style={{ paddingTop: '40vh' }}>
        Loading…
      </div>
    );
  }

  if (!me && !['/login', '/forgot-password', '/reset-password', '/terms', '/privacy'].includes(location.pathname)) {
    return <Navigate to="/login" replace />;
  }

  const isChat = location.pathname.startsWith('/chat/');
  const showTabs =
    me != null && !isChat && !['/login', '/forgot-password', '/reset-password', '/terms', '/privacy'].includes(location.pathname);

  return (
    <div className="app-shell">
      {toastMsg && <div className="toast">{toastMsg}</div>}
      {me && !me.emailVerified && (
        <div className="card stack" style={{ margin: '8px 16px 0', padding: '10px 14px' }}>
          <div className="row-between">
            <span>Verify your email to send sparring requests.</span>
            <button
              className="btn sm"
              onClick={async () => {
                setResendMsg('Sending...');
                try {
                  await api.post('/auth/resend-verification');
                  setResendMsg('Verification e-mail sent (check spam).');
                } catch {
                  setResendMsg('Failed to resend.');
                }
              }}
            >
              Resend
            </button>
          </div>
          {resendMsg && <div className="muted small">{resendMsg}</div>}
        </div>
      )}
      <Routes>
        <Route path="/login" element={<LoginPage onAuthed={refresh} />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        {me && (
          <>
            <Route path="/" element={<DiscoverPage me={me} />} />
            <Route path="/fighter/:id" element={<FighterPage me={me} />} />
            <Route path="/match" element={<MatchPage me={me} />} />
            <Route path="/communities" element={<CommunitiesPage />} />
            <Route path="/community/:slug" element={<CommunityPage />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/event/:id" element={<EventPage me={me} />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/chat/:partnerId" element={<ChatPage me={me} />} />
            <Route path="/profile" element={<ProfilePage me={me} onChanged={refresh} />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </>
        )}
      </Routes>
      {showTabs && (
        <nav className="tab-bar">
          <NavLink to="/" end>
            {({ isActive }) => (
              <>
                <span className="tab-icon">{isActive ? '◉' : '○'}</span>
                Discover
              </>
            )}
          </NavLink>
          <NavLink to="/match">
            {({ isActive }) => (
              <>
                <span className="tab-icon">{isActive ? '🎯' : '⌖'}</span>
                Match
              </>
            )}
          </NavLink>
          <NavLink to="/communities">
            {({ isActive }) => (
              <>
                <span className="tab-icon">{isActive ? '👥' : '☰'}</span>
                Crew
              </>
            )}
          </NavLink>
          <NavLink to="/events">
            {({ isActive }) => (
              <>
                <span className="tab-icon">{isActive ? '🏆' : '🏁'}</span>
                Events
              </>
            )}
          </NavLink>
          <NavLink to="/profile">
            {({ isActive }) => (
              <>
                <span className="tab-icon">{isActive ? '⚡' : '·'}</span>
                Profile
              </>
            )}
          </NavLink>
        </nav>
      )}
    </div>
  );
}