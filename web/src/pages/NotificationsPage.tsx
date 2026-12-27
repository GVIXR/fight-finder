import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Empty, Loading } from '../components';
import { fmtDateTime } from '../format';
import type { Notification } from '../notifications';

/** Icon, text and target page for each notification type written by the database. */
function describe({ type, payload: p }: Notification): [icon: string, text: string, to: string | null] {
  const session = `${p.venueName} · ${p.startsAt ? fmtDateTime(String(p.startsAt)) : ''}`;
  const sessions = '/match?tab=matches';
  switch (type) {
    case 'sparring_request': return ['🥊', `${p.from} wants to spar with you`, '/match?tab=requests'];
    case 'sparring_accepted': return ['🤝', `${p.by} accepted your request. Plan the session!`, sessions];
    case 'sparring_cancelled': return ['↩️', 'A sparring request was cancelled', '/match?tab=requests'];
    case 'match_ended': return ['🏁', 'A sparring match was ended', sessions];
    case 'message': return ['💬', `New message from ${p.from}`, '/messages'];
    case 'session_proposed': return ['🗓', `${p.by} proposed a session: ${session}`, sessions];
    case 'session_confirmed': return ['✅', `${p.by} confirmed: ${session}`, sessions];
    case 'session_declined': return ['🙅', `${p.by} can't make it: ${session}`, sessions];
    case 'session_cancelled': return ['❌', `${p.by} cancelled the session: ${session}`, sessions];
    case 'event_registration': return ['🏆', `${p.who} registered for your event`, `/event/${p.eventId}`];
    case 'waitlist_promoted': return ['🎉', `You got a spot: ${p.title}`, `/event/${p.eventId}`];
    case 'event_updated': return ['✏️', `Event details changed: ${p.title}`, `/event/${p.eventId}`];
    case 'event_cancelled': return ['❌', `Event cancelled: ${p.title}`, null];
    case 'member_joined': return ['👥', `${p.who} joined your crew`, '/communities'];
    default: return ['🔔', 'Something new happened', null];
  }
}

export default function NotificationsPage() {
  const navigate = useNavigate();
  const [list, setList] = useState<Notification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ notifications: Notification[] }>('/notifications')
      .then((d) => {
        // One line per chat partner instead of one per message.
        const seen = new Set<unknown>();
        setList(d.notifications.filter((n) => {
          if (n.type !== 'message') return true;
          if (seen.has(n.payload.from)) return false;
          seen.add(n.payload.from);
          return true;
        }));
        if (d.notifications.some((n) => !n.read)) api.post('/notifications/read-all').catch(() => {});
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load'));
  }, []);

  return (
    <div className="page">
      <div className="app-bar">
        <button className="btn ghost sm" aria-label="Back" onClick={() => navigate(-1)}>←</button>
        <div className="brand">Notifications</div>
        <button className="btn sm" onClick={() => navigate('/messages')}>Chats</button>
      </div>
      {error ? (
        <Empty icon="📡">{error}</Empty>
      ) : list == null ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon="🔔">Nothing yet. Requests, sessions and event updates show up here.</Empty>
      ) : (
        list.map((n) => {
          const [icon, text, to] = describe(n);
          return (
            <button key={n.id} className="card notice" disabled={!to} onClick={() => to && navigate(to)}>
              <span className="notice-icon" aria-hidden>{icon}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: n.read ? 500 : 700 }}>{text}</span>
                <span className="faint" style={{ display: 'block' }}>{fmtDateTime(n.createdAt)}</span>
              </span>
              {!n.read && <span className="badge accent">New</span>}
            </button>
          );
        })
      )}
    </div>
  );
}
