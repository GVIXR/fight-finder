import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, type Fighter } from '../api';
import { Empty, Loading, Modal, ReportModal } from '../components';
import { fmtDateTime } from '../format';
import { toast } from '../toast';
import EventForm, { type EventItem } from './EventForm';

interface EventDetail extends EventItem {
  yourRegistration: { status: string; weight_kg: number | null } | null;
}

interface Registration {
  status: string;
  weight_kg: number | null;
  nickname: string;
}

export default function EventPage({ me }: { me: Fighter }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [registrations, setRegistrations] = useState<Registration[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weight, setWeight] = useState('');

  const load = () => {
    api
      .get<{ event: EventDetail }>(`/events/${id}`)
      .then(async (d) => {
        setEvent(d.event);
        if (d.event.organizer.id !== me.id) return;
        setRegistrations((await api.get<{ registrations: Registration[] }>(`/events/${id}/registrations`)).registrations);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load'));
  };

  useEffect(load, [id, me.id]);

  async function register() {
    try {
      const { registration } = await api.post<{ registration: { status: string } }>(`/events/${id}/register`, {
        weightKg: weight ? Number(weight) : null,
      });
      toast(registration.status === 'waitlist' ? "It's full: you are on the waitlist." : 'You are registered 🏆');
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

  async function save(body: Record<string, unknown>) {
    await api.patch(`/events/${id}`, body);
    toast('Event updated.');
    setEditing(false);
    load();
  }

  async function cancelEvent() {
    if (!confirm('Cancel this event? Everyone registered will be notified. This cannot be undone.')) return;
    try {
      await api.post(`/events/${id}/cancel`);
      toast('Event cancelled.');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to cancel');
    }
  }

  if (event == null && error) {
    return (
      <div className="page">
        <Empty icon="🏆">{error}</Empty>
        <button className="btn block mt16" onClick={() => navigate('/events')}>← All events</button>
      </div>
    );
  }
  if (event == null) return <div className="page"><Loading /></div>;
  const registered = event.yourRegistration != null;
  const open = event.registrationStatus === 'open' && new Date(event.startsAt).getTime() > Date.now();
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
          {fmtDateTime(event.startsAt)}
          {event.endsAt ? ` → ${fmtDateTime(event.endsAt)}` : ''}
        </div>
        <div className="chip-row">
          <span className="badge">{event.discipline}</span>
          <span className="badge">{event.format}</span>
          {event.ruleset && <span className="badge">{event.ruleset}</span>}
        </div>
        <p className="mt8">{event.description || '—'}</p>
        <div className="faint">
          📍 {[event.venueName, event.city, event.region, event.country].filter(Boolean).join(', ') || '—'}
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
            <span className="badge accent">{open ? 'Open to registration' : 'Registration closed'}</span>
          )}
          {!isOrganizer && <button className="btn ghost sm" onClick={() => setReporting(true)}>Report</button>}
        </div>
      </div>

      {(registered || open) && <div className="card stack mt8">
        <h2 className="section-title" style={{ margin: 0 }}>
          {registered ? 'Your registration' : 'Register for this event'}
        </h2>
        {!registered && open && <div className="field">
          <label htmlFor="e-weight">Weight (kg, optional)</label>
          <input id="e-weight" className="input" type="number" min={40} max={250} value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>}
        <div className="row-between">
          {registered ? (
            <button className="btn danger sm" onClick={unregister}>Cancel registration</button>
          ) : (
            <button className="btn primary sm" onClick={register} disabled={!open}>{event.registeredCount >= event.capacity ? 'Join waitlist' : 'Register'}</button>
          )}
          <button className="btn ghost sm" onClick={() => navigate('/events')}>← All events</button>
        </div>
      </div>}

      {isOrganizer && (
        <div className="card mt16">
          <h2 className="section-title" style={{ margin: 0 }}>Participants (organizer)</h2>
          {registrations && registrations.length > 0 ? (
            <div className="stack" style={{ marginTop: 10 }}>
              {registrations.map((r) => (
                <div key={r.nickname} className="row-between">
                  <span>{r.nickname}{r.weight_kg ? ` · ${r.weight_kg} kg` : ''}</span>
                  <span className="badge">{r.status}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="faint">Nobody has registered yet.</p>
          )}
          {open && (
            <div className="chip-row mt16">
              <button className="btn sm" onClick={() => setEditing(true)}>Edit event</button>
              <button className="btn danger sm" onClick={cancelEvent}>Cancel event</button>
            </div>
          )}
        </div>
      )}
      {editing && (
        <Modal title="Edit event" onClose={() => setEditing(false)}>
          <EventForm event={event} submitLabel="Save changes" onSubmit={save} />
        </Modal>
      )}
      {reporting && <ReportModal kind="event" id={event.id} title="Report event" onClose={() => setReporting(false)} />}

      <p className="faint mt16">
        Contact sports are 18+ only. Agree ruleset, weight class and venue with everyone involved
        before the session.
      </p>
    </div>
  );
}