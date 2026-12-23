import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, type Fighter } from '../api';
import { Loading } from '../components';
import { fmtDate, fmtDateTime } from '../format';
import { toast } from '../App';

interface EventItem {
  id: number;
  title: string;
  description: string;
  discipline: string;
  format: string;
  ruleset: string;
  venueName: string;
  city: string;
  region: string;
  country: string;
  startsAt: string;
  endsAt: string | null;
  capacity: number;
  registrationStatus: string;
  safetyRequirements: string[];
  organizer: { id: number; nickname: string };
  registeredCount: number;
  yourRegistration: { status: string; weightKg: number | null } | null;
  registrations?: { status: string; weight_kg: number | null; nickname: string }[];
}

export default function EventPage({ me }: { me: Fighter }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventItem | null>(null);
  const [weight, setWeight] = useState('');

  const load = () => {
    api.get<{ event: EventItem }>(`/events/${id}`).then((d) => setEvent(d.event)).catch(() => setEvent(null));
  };

  useEffect(load, [id]);

  async function register() {
    try {
      await api.post(`/events/${id}/register`, { weightKg: weight ? Number(weight) : null });
      toast('Registered — status may be waitlist.');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to register');
    }
  }

  async function unregister() {
    if (!confirm('Cancel your registration for this event?')) return;
    try {
      await api.post(`/events/${id}/unregister`);
      toast('Registration cancelled.');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to cancel');
    }
  }

  if (event == null) return <div className="page"><Loading /></div>;
  const registered = event.yourRegistration != null;
  const isOrganizer = event.organizer.id === me.id;

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <button className="btn ghost sm" onClick={() => navigate('/events')}>←</button>
        <div className="brand" style={{ marginLeft: 10 }}>EVENTS</div>
        <span className={`badge ${event.registrationStatus === 'open' ? 'ok' : ''}`}>{event.registrationStatus}</span>
      </div>

      <div className="card">
        <h2 className="display" style={{ fontSize: 22, margin: 0 }}>{event.title}</h2>
        <div className="card-sub mt8">
          {fmtDate(event.startsAt)} · {fmtDateTime(event.startsAt)}
          {event.endsAt ? ` → ${fmtDateTime(event.endsAt)}` : ''}
        </div>
        <div className="chip-row">
          <span className="badge">{event.discipline}</span>
          <span className="badge">{event.format}</span>
          <span className="badge">{event.ruleset}</span>
        </div>
        <p className="mt8">{event.description || '—'}</p>
        <div className="faint">
          📍 {event.venueName || '—'} · {event.city}, {event.region} {event.country}
        </div>
        <div className="faint">
          👤 Organizer: {event.organizer.nickname} {isOrganizer && <span className="badge ok">You</span>}
          {' · '}
          {event.registeredCount}/{event.capacity} registered
        </div>
        {event.safetyRequirements.length > 0 && (
          <div className="safety-note mt8">🛡 Safety requirements: {event.safetyRequirements.join(' · ')}</div>
        )}
        <div className="row-between mt8">
          {registered ? (
            <span className="badge ok">Registered · {event.yourRegistration?.status}</span>
          ) : (
            <span className="badge accent">Open to registration</span>
          )}
        </div>
      </div>

      <div className="card stack mt8">
        <h2 className="section-title" style={{ margin: 0 }}>
          {registered ? 'Your registration' : 'Register for this event'}
        </h2>
        <div className="field">
          <label htmlFor="e-weight">Weight (kg, optional)</label>
          <input id="e-weight" className="input" type="number" min={40} max={250} value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
        <div className="row-between">
          {registered ? (
            <button className="btn danger sm" onClick={unregister}>Cancel registration</button>
          ) : (
            <button className="btn primary sm" onClick={register}>Register</button>
          )}
          <button className="btn ghost sm" onClick={() => navigate('/events')}>← All events</button>
        </div>
      </div>

      {isOrganizer && (
        <div className="card mt16">
          <h2 className="section-title" style={{ margin: 0 }}>Participants (organizer)</h2>
          {event.registrations && event.registrations.length > 0 ? (
            <div className="stack" style={{ marginTop: 10 }}>
              {event.registrations.map((r) => (
                <div key={r.nickname} className="row-between">
                  <span>{r.nickname}</span>
                  <span className="badge">{r.status}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="faint">Participant list not available in this view.</p>
          )}
        </div>
      )}

      <p className="faint mt16">
        Contact sports are 18+ only. Agree ruleset, weight class and venue with everyone involved
        before the session.
      </p>
    </div>
  );
}