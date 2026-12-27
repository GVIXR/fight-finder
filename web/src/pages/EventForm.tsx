import { useState, type FormEvent } from 'react';
import { DISCIPLINES, toLocalInput } from '../format';
import { ListInput } from '../components';
import { toast } from '../toast';

export interface EventItem {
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

const FORMATS = ['tournament', 'smoker', 'open-mat', 'seminar', 'exhibition'];

/** Used to create an event and to edit an existing one. */
export default function EventForm({ event, submitLabel, onSubmit }: {
  event?: EventItem;
  submitLabel: string;
  onSubmit: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    discipline: event?.discipline ?? 'Boxing',
    format: event?.format ?? 'open-mat',
    ruleset: event?.ruleset ?? '',
    venueName: event?.venueName ?? '',
    city: event?.city ?? '',
    startsAt: event ? toLocalInput(event.startsAt) : '',
    capacity: String(event?.capacity ?? 10),
  });
  const [safety, setSafety] = useState<string[]>(event?.safetyRequirements ?? []);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  // Older events may use a discipline that is not in the list.
  const disciplines = DISCIPLINES.includes(form.discipline) ? DISCIPLINES : [form.discipline, ...DISCIPLINES];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit({
        ...form,
        title: form.title.trim(),
        venueName: form.venueName.trim(),
        city: form.city.trim(),
        startsAt: new Date(form.startsAt).toISOString(),
        capacity: Number(form.capacity),
        safetyRequirements: safety,
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save event');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="form-grid">
      <div className="field">
        <label htmlFor="e-title">Title *</label>
        <input id="e-title" className="input" value={form.title} onChange={set('title')} minLength={3} maxLength={120} required />
      </div>
      <div className="field">
        <label htmlFor="e-city">City *</label>
        <input id="e-city" className="input" value={form.city} onChange={set('city')} required />
      </div>
      <div className="field">
        <label htmlFor="e-disc">Discipline</label>
        <select id="e-disc" className="input" value={form.discipline} onChange={set('discipline')}>
          {disciplines.map((d) => <option key={d}>{d}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="e-format">Format</label>
        <select id="e-format" className="input" value={form.format} onChange={set('format')}>
          {FORMATS.map((f) => <option key={f}>{f}</option>)}
        </select>
      </div>
      <div className="field wide">
        <label htmlFor="e-start">Starts *</label>
        <input id="e-start" className="input" type="datetime-local" min={toLocalInput(new Date())} value={form.startsAt} onChange={set('startsAt')} required />
      </div>
      <div className="field">
        <label htmlFor="e-cap">Capacity</label>
        <input id="e-cap" className="input" type="number" min={1} max={1000} value={form.capacity} onChange={set('capacity')} required />
      </div>
      <div className="field">
        <label htmlFor="e-rules">Ruleset</label>
        <input id="e-rules" className="input" value={form.ruleset} maxLength={200} onChange={set('ruleset')} />
      </div>
      <div className="field wide">
        <label htmlFor="e-venue">Venue</label>
        <input id="e-venue" className="input" value={form.venueName} onChange={set('venueName')} />
      </div>
      <div className="field wide">
        <label htmlFor="e-desc">Description</label>
        <textarea id="e-desc" className="input" rows={2} maxLength={3000} value={form.description} onChange={set('description')} />
      </div>
      <div className="field wide">
        <label htmlFor="e-safety">Safety requirements (comma-separated)</label>
        <ListInput id="e-safety" placeholder="headgear, no elbows, coach present" value={safety} onChange={setSafety} />
      </div>
      <button className="btn primary wide" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}
