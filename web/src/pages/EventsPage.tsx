import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Empty, Loading } from '../components';
import { Bell } from '../fx';
import { DISCIPLINES, fmtDateTime } from '../format';
import { toast } from '../toast';
import EventForm, { type EventItem } from './EventForm';

export default function EventsPage() {
  const [city, setCity] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [list, setList] = useState<EventItem[] | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = () => {
    const params = new URLSearchParams();
    if (city) params.set('city', city);
    if (discipline) params.set('discipline', discipline);
    api
      .get<{ events: EventItem[] }>(`/events?${params.toString()}`)
      .then((d) => setList(d.events ?? []))
      .catch(() => setList([]));
  };

  useEffect(load, [city, discipline]);

  async function create(body: Record<string, unknown>) {
    await api.post('/events', body);
    toast('Event created 🏆');
    setShowCreate(false);
    load();
  }

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <div className="brand">EVENTS<em>CIRCUIT</em></div>
        <Bell />
        <button className="btn primary sm" onClick={() => setShowCreate(!showCreate)}>
          {showCreate ? 'Cancel' : '+ Create'}
        </button>
      </div>

      <div className="chip-row">
        <input
          className="input"
          placeholder="City…"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          style={{ maxWidth: 160 }}
          aria-label="Filter by city"
        />
        <select
          className="input"
          value={discipline}
          onChange={(e) => setDiscipline(e.target.value)}
          style={{ maxWidth: 200 }}
          aria-label="Filter by discipline"
        >
          <option value="">All disciplines</option>
          {DISCIPLINES.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      </div>

      {showCreate && (
        <div className="card mt16">
          <EventForm submitLabel="Publish event" onSubmit={create} />
        </div>
      )}

      <h2 className="section-title mt16">Upcoming events</h2>
      {list == null ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon="🏆">No events for this filter.</Empty>
      ) : (
        list.map((e) => (
          <Link key={e.id} to={`/event/${e.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="card clickable">
              <div className="card-header">
                <div style={{ flex: 1 }}>
                  <div className="card-title">{e.title}</div>
                  <div className="card-sub">
                    {fmtDateTime(e.startsAt)} · {e.city || '—'}
                    <br />
                    {e.discipline} · {e.format} · {e.ruleset || 'no ruleset'} · {e.venueName || '—'}
                  </div>
                </div>
                <span className={`badge ${e.registrationStatus === 'open' ? 'ok' : ''}`}>
                  {e.registrationStatus === 'open' ? `${e.registeredCount}/${e.capacity}` : e.registrationStatus}
                </span>
              </div>
              <div className="faint mt8">Organizer: {e.organizer.nickname}</div>
            </div>
          </Link>
        ))
      )}
      <p className="faint mt16">Registration is 18+ only. Always read the safety requirements before you sign up.</p>
    </div>
  );
}