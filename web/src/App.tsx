import { useCallback, useEffect, useState } from 'react';
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { api, tokens, type Fighter } from './api';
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

export const ToastCtx = {
  // minimal toast via window event; pages call toast('...')
};
export function toast(msg: string) {
  window.dispatchEvent(new CustomEvent('ff-toast', { detail: msg }));
}

function useToast(): string | null {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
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

export interface AuthState {
  me: Fighter | null;
  refresh: () => Promise<void>;
}

export const AuthCtx = { current: null as AuthState | null };

export default function App() {
  const [me, setMe] = useState<Fighter | null>(null);
  const [checked, setChecked] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const toastMsg = useToast();

  const refresh = useCallback(async () => {
    if (!tokens.access) {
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

  AuthCtx.current = { me, refresh };

  if (!checked) {
    return (
      <div className="loading" style={{ paddingTop: '40vh' }}>
        Loading…
      </div>
    );
  }

  if (!me && location.pathname !== '/login') {
    return <Navigate to="/login" replace />;
  }

  const isChat = location.pathname.startsWith('/chat/');
  const showTabs = me != null && !isChat && location.pathname !== '/login';

  return (
    <div className="app-shell">
      {toastMsg && <div className="toast">{toastMsg}</div>}
      <Routes>
        <Route path="/login" element={<LoginPage onAuthed={refresh} />} />
        {me && (
          <>
            <Route path="/" element={<DiscoverPage me={me} />} />
            <Route path="/fighter/:id" element={<FighterPage me={me} />} />
            <Route path="/match" element={<MatchPage me={me} />} />
            <Route path="/communities" element={<CommunitiesPage />} />
            <Route path="/community/:slug" element={<CommunityPage me={me} />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/events/new" element={<EventCreateRedirect />} />
            <Route path="/event/:id" element={<EventPage me={me} />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/chat/:partnerId" element={<ChatPage />} />
            <Route path="/profile" element={<ProfilePage me={me} onChanged={refresh} />} />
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
                <span className="tab-icon">{isActive ? '🏆' : 'tabl'}</span>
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

  function EventCreateRedirect() {
    useEffect(() => {
      navigate('/events', { replace: true });
    }, [navigate]);
    return null;
  }
}

export { Link };