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
  startsAt: string;
  capacity: number;
  registrationStatus: string;
  organizer: { id: number; nickname: string };
  registeredCount: number;
  safetyRequirements: string[];
}

const DISCIPLINES = ['boxing', 'muay thai', 'bjj', 'mma', 'wrestling', 'kickboxing', 'krav maga'];

export default function EventsPage() {
  const [city, setCity] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [list, setList] = useState<EventItem[] | null>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    discipline: 'boxing',
    format: 'open-mat',
    ruleset: 'light-contact',
    venueName: '',
    city: '',
    startsAt: '',
    capacity: '10',
    safety: '',
  });

  const load = () => {
    api
      .get<{ events: EventItem[] }>(`/events?city=${encodeURIComponent(city)}&discipline=${encodeURIComponent(discipline)}`)
      .then((d) => setList(d.events ?? []))
      .catch(() => setList([]));
  };

  useEffect(() => {
    load();
  }, [city, discipline]);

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
        startsAt: form.startsAt,
        endsAt: null,
        capacity: Number(form.capacity) || 10,
        safetyRequirements: form.safety.split(',').map((s) => s.trim()).filter(Boolean),
      });
      toast('Event dibuat 🏆');
      setForm({ ...form, title: '', description: '', venueName: '', city: '', safety: '' });
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create event');
    }
  }

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <div className="brand">EVENTS<em>CIRCUIT</em></div>
      </div>

      <div className="chip-row">
        <input className="input" placeholder="kota" value={city} onChange={(e) => setCity(e.target.value)} style={{ maxWidth: 160 }} />
        <select className="input" value={discipline} onChange={(e) => setDiscipline(e.target.value)} style={{ maxWidth: 180 }}>
          <option value="">Semua disiplin</option>
          {DISCIPLINES.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h2 className="section-title" style={{ margin: 0 }}>Pasang event</h2>
        <form onSubmit={create} className="form-grid" style={{ marginTop: 10 }}>
          <div className="field">
            <label htmlFor="e-title">Judul *</label>
            <input id="e-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="e-city">Kota *</label>
            <input id="e-city" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="e-disc">Disiplin</label>
            <select id="e-disc" className="input" value={form.discipline} onChange={(e) => setForm({ ...form, discipline: e.target.value })}>
              {DISCIPLINES.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="e-start">Mulai *</label>
            <input id="e-start" className="input" type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="e-cap">Kapasitas</label>
            <input id="e-cap" className="input" type="number" min={1} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="e-venue">Venue</label>
            <input id="e-venue" className="input" value={form.venueName} onChange={(e) => setForm({ ...form, venueName: e.target.value })} />
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="e-desc">Deskripsi</label>
            <textarea id="e-desc" className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="e-safety">Syarat keamanan (pisahkan koma)</label>
            <input id="e-safety" className="input" placeholder="waistboard, no elbows, coach present" value={form.safety} onChange={(e) => setForm({ ...form, safety: e.target.value })} />
          </div>
        </form>
        <button className="btn primary sm" onClick={create}>Pasang event</button>
      </div>

      <h2 className="section-title mt16">Event mendatang</h2>
      {list == null ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon="🏆">Belum ada event di filter ini.</Empty>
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
                    {e.discipline} · {e.format} · {e.ruleset} · {e.venueName || '—'}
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
      <p className="faint mt16">Pendaftaran 18+ hanya. Selalu baca syarat keamanan event sebelum mendaftar.</p>
    </div>
  );
}