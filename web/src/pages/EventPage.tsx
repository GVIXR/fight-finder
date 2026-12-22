import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import type { Fighter } from '../api';
import { Empty, Loading } from '../components';
import { fmtDate, fmtDateTime } from '../format';
import { toast } from '../App';

interface Event {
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
}

export default function EventPage({ me }: { me: Fighter }) {
  const navigate = useNavigate();
  const id = Number(window.location.pathname.split('/').pop() ?? 0);
  const [event, setEvent] = useState<Event | null>(null);
  const [weight, setWeight] = useState('');

  const load = () => {
    api.get<{ event: Event }>(`/events/${id}`).then((d) => setEvent(d.event)).catch(() => setEvent(null));
  };

  useEffect(() => {
    load();
  }, [id]);

  async function register() {
    try {
      await api.post(`/events/${id}/register`, { weightKg: weight ? Number(weight) : null });
      toast('Terdaftar — cek status untuk waitlist');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to register');
    }
  }

  async function unregister() {
    try {
      await api.post(`/events/${id}/unregister`);
      toast('Registrasi dibatalkan');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed');
    }
  }

  if (event == null) return <Loading />;
  const registered = event.yourRegistration != null;
  const full = event.registeredCount >= event.capacity;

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
        <div className="faint">👤 Organizer: {event.organizer.nickname} · {event.registeredCount}/{event.capacity} terdaftar</div>
        {event.safetyRequirements.length > 0 && (
          <div className="faint mt8">
            🛡️ Syarat keamanan: {event.safetyRequirements.join(' · ')}
          </div>
        )}
        <div className="row-between mt8">
          {registered ? (
            <span className="badge ok">Terdaftar · {event.yourRegistration?.status}</span>
          ) : full ? (
            <span className="badge warn">Penuh / waiting list</span>
          ) : (
            <span className="badge accent">Pendaftar terbuka</span>
          )}
        </div>
      </div>

      <div className="card stack mt8">
        <h2 className="section-title" style={{ margin: 0 }}>
          {registered ? 'Registrasi Anda' : 'Daftar event'}
        </h2>
        <div className="field">
          <label htmlFor="e-weight">Berat badan (kg, opsional)</label>
          <input id="e-weight" className="input" type="number" min={40} max={150} value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
        <div className="row-between">
          {registered ? (
            <button className="btn danger sm" onClick={unregister}>Batalkan registrasi</button>
          ) : (
            <button className="btn primary sm" onClick={register} disabled={full}>Daftar event</button>
          )}
          <button className="btn ghost sm" onClick={() => navigate('/events')}>← Semua event</button>
        </div>
      </div>

      <p className="faint mt16">
        Kontak sport 18+ saja. Pastikan kebersamaan soal ruleset, berat dan venue sebelum pagi hari.
      </p>
      <span hidden>{me.id}</span>
    </div>
  );
}