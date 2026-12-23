import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Empty, Loading } from '../components';
import { fmtDateTime } from '../format';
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
  organizer: { id: number; nickname: string };
  registeredCount: number;
  safetyRequirements: string[];
}

const DISCIPLINES = ['Boxing', 'Muay Thai', 'BJJ', 'MMA', 'Wrestling', 'Kickboxing', 'Krav Maga'];
const FORMATS = ['tournament', 'smoker', 'open-mat', 'seminar', 'exhibition'];

export default function EventsPage() {
  const [city, setCity] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [list, setList] = useState<EventItem[] | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    discipline: 'Boxing',
    format: 'open-mat',
    ruleset: '',
    venueName: '',
    city: '',
    startsAt: '',
    capacity: '10',
    safety: '',
  });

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

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.startsAt) return;
    try {
      await api.post('/events', {
        title: form.title.trim(),
        description: form.description.trim(),
        discipline: form.discipline,
        format: form.format,
        ruleset: form.ruleset,
        venueName: form.venueName.trim(),
        city: form.city.trim(),
        region: '',
        country: '',
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: null,
        capacity: Number(form.capacity) || 10,
        safetyRequirements: form.safety.split(',').map((s) => s.trim()).filter(Boolean),
      });
      toast('Event created 🏆');
      setForm({ ...form, title: '', description: '', venueName: '', city: '', safety: '' });
      setShowCreate(false);
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create event');
    }
  }

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <div className="brand">EVENTS<em>CIRCUIT</em></div>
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
          <form onSubmit={create} className="form-grid">
            <div className="field">
              <label htmlFor="e-title">Title *</label>
              <input id="e-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="e-city">City *</label>
              <input id="e-city" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="e-disc">Discipline</label>
              <select id="e-disc" className="input" value={form.discipline} onChange={(e) => setForm({ ...form, discipline: e.target.value })}>
                {DISCIPLINES.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="e-format">Format</label>
              <select id="e-format" className="input" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}>
                {FORMATS.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="e-start">Starts *</label>
              <input
                id="e-start"
                className="input"
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="e-cap">Capacity</label>
              <input id="e-cap" className="input" type="number" min={1} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="e-venue">Venue</label>
              <input id="e-venue" className="input" value={form.venueName} onChange={(e) => setForm({ ...form, venueName: e.target.value })} />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="e-rules">Ruleset</label>
              <input id="e-rules" className="input" value={form.ruleset} onChange={(e) => setForm({ ...form, ruleset: e.target.value })} />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="e-desc">Description</label>
              <textarea id="e-desc" className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="e-safety">Safety requirements (comma-separated)</label>
              <input
                id="e-safety"
                className="input"
                placeholder="headgear, no elbows, coach present"
                value={form.safety}
                onChange={(e) => setForm({ ...form, safety: e.target.value })}
              />
            </div>
            <button className="btn primary">Publish event</button>
          </form>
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
                  {e.registeredCount}/{e.capacity}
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