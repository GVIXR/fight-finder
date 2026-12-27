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
import TermsPage, { TermsGate } from './pages/TermsPage';
import { UpdateDialog, useUpdate } from './UpdateDialog';
import PrivacyPage from './pages/PrivacyPage';
import TimerPage from './pages/TimerPage';
import NotificationsPage from './pages/NotificationsPage';
import { UnreadContext, useUnreadCount } from './notifications';
import { Icon, PunchLoader } from './fx';

const TABS = [
  ['/', 'discover', 'Discover'],
  ['/match', 'match', 'Match'],
  ['/communities', 'crew', 'Crew'],
  ['/events', 'events', 'Events'],
  ['/profile', 'profile', 'Profile'],
] as const;

function useToast(): string | null {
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
  const [releases, setReleases] = useUpdate();
  const unread = useUnreadCount(me != null, location.pathname);

  const refresh = useCallback(async () => {
    if (!(await api.hasSession())) {
      setMe(null);
      return;
    }
    try {
      setMe(await api.me());
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    // Keep the punch animation on screen long enough to be seen.
    // In the Android app the native loading screen covers this one and does the same.
    const minimum = new Promise((done) => setTimeout(done, import.meta.env.MODE === 'android' ? 0 : 1600));
    Promise.all([refresh().catch(() => {}), minimum]).finally(() => setChecked(true));
  }, [refresh]);

  // The e-mail link opens elsewhere: check again when the user comes back, so the banner goes away.
  const unverified = me != null && !me.emailVerified;
  useEffect(() => {
    if (!unverified) return;
    const check = () => {
      if (!document.hidden) api.me().then(setMe).catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [unverified]);

  useEffect(() => {
    if (checked) window.AndroidShell?.ready?.();
  }, [checked]);

  if (!checked) return <PunchLoader full />;

  if (!me && !['/login', '/forgot-password', '/reset-password', '/terms', '/privacy'].includes(location.pathname)) {
    return <Navigate to="/login" replace />;
  }

  if (me && !me.acceptedTerms && !['/terms', '/privacy'].includes(location.pathname)) return <TermsGate onDone={refresh} />;

  const isChat = location.pathname.startsWith('/chat/');
  const showTabs =
    me != null && !isChat && !['/login', '/forgot-password', '/reset-password', '/terms', '/privacy'].includes(location.pathname);

  return (
    <UnreadContext.Provider value={unread}>
    <div className="app-shell">
      {releases && <UpdateDialog releases={releases} onClose={() => setReleases(null)} />}
      {toastMsg && <div className="toast">{toastMsg}</div>}
      {me && !me.emailVerified && (
        <div className="card stack" style={{ margin: '8px 16px 0', padding: '10px 14px' }}>
          <div className="row-between">
            <span>📩 Verify your email to send sparring requests.</span>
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
        <Route path="/reset-password" element={<ResetPasswordPage onAuthed={refresh} />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        {me && (
          <>
            <Route path="/" element={<DiscoverPage me={me} />} />
            <Route path="/fighter/:id" element={<FighterPage me={me} />} />
            <Route path="/match" element={<MatchPage />} />
            <Route path="/communities" element={<CommunitiesPage />} />
            <Route path="/community/:slug" element={<CommunityPage me={me} />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/event/:id" element={<EventPage me={me} />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/chat/:partnerId" element={<ChatPage me={me} />} />
            <Route path="/profile" element={<ProfilePage me={me} onChanged={refresh} onUpdate={setReleases} />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/timer" element={<TimerPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </>
        )}
      </Routes>
      {showTabs && (
        <nav className="tab-bar">
          {TABS.map(([to, icon, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>
              <Icon name={icon} />
              {label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
    </UnreadContext.Provider>
  );
}