import { useState, type FormEvent } from 'react';
import { api, type Fighter } from '../api';
import { ListInput, PhotoPicker } from '../components';
import { PLATFORMS, toLink, type Links } from '../links';
import { preparePhoto } from '../photo';
import { toast } from '../toast';

export interface Community {
  id: number;
  slug: string;
  name: string;
  description: string;
  city: string;
  region: string;
  country: string;
  disciplines: string[];
  owner: Fighter | null;
  memberCount: number;
  createdAt: string;
  yourRole: string | null;
  /** Both missing until the database has the crew-links migration. */
  links?: Links;
  avatar?: string | null;
}

/** Used to create a crew and to edit an existing one. */
export default function CrewForm({ crew, onSaved }: { crew?: Community; onSaved: (crew: Community) => void }) {
  const [form, setForm] = useState({ name: crew?.name ?? '', city: crew?.city ?? '', description: crew?.description ?? '' });
  const [disciplines, setDisciplines] = useState(crew?.disciplines ?? []);
  const [links, setLinks] = useState<Links>(crew?.links ?? {});
  const [avatar, setAvatar] = useState(crew?.avatar ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File) {
    setBusy(true);
    try {
      setAvatar(await api.uploadPhoto(await preparePhoto(file)));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not upload the photo.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const clean = Object.fromEntries(PLATFORMS.map((p) => [p.key, toLink(p, links[p.key] ?? '')]));
      const body = {
        name: form.name.trim(), city: form.city.trim(), description: form.description.trim(), disciplines, links: clean,
        // An unchanged photo may belong to an earlier owner, so it is only sent when it changed.
        ...(avatar !== (crew?.avatar ?? null) && { avatar }),
      };
      const saved = crew
        ? await api.patch<{ community: Community }>(`/communities/${crew.slug}`, body)
        : await api.post<{ community: Community }>('/communities', body);
      if (crew?.avatar && crew.avatar !== avatar) await api.removePhotoFile(crew.avatar);
      onSaved(saved.community);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <div className="row-between" style={{ justifyContent: 'flex-start' }}>
        <PhotoPicker name={form.name || 'Crew'} photo={avatar} onPick={pick} />
        <div>
          <span className="faint">Tap to {avatar ? 'change' : 'add'} the crew photo.</span>
          {avatar && <button type="button" className="btn ghost sm" onClick={() => setAvatar(null)}>Remove photo</button>}
        </div>
      </div>
      <div className="field">
        <label htmlFor="c-name">Crew name *</label>
        <input id="c-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} minLength={3} maxLength={60} required />
      </div>
      <div className="field">
        <label htmlFor="c-city">City</label>
        <input id="c-city" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="c-disc">Disciplines (comma-separated, up to 6)</label>
        <ListInput id="c-disc" placeholder="boxing, muay thai, bjj" value={disciplines} onChange={setDisciplines} />
      </div>
      <div className="field">
        <label htmlFor="c-desc">Description</label>
        <textarea id="c-desc" className="input" rows={2} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </div>
      <h3 className="card-title" style={{ margin: 0 }}>Social links (optional)</h3>
      {PLATFORMS.map((p) => (
        <div className="field" key={p.key}>
          <label htmlFor={`c-${p.key}`}>{p.label}</label>
          <input
            id={`c-${p.key}`}
            className="input"
            autoCapitalize="none"
            autoCorrect="off"
            maxLength={300}
            placeholder={'handle' in p ? '@username or link' : p.key === 'whatsapp' ? 'https://chat.whatsapp.com/…' : 'https://…'}
            value={links[p.key] ?? ''}
            onChange={(e) => setLinks({ ...links, [p.key]: e.target.value })}
          />
        </div>
      ))}
      {error && <p className="safety-note">{error}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? '…' : crew ? 'Save changes' : 'Create crew'}</button>
    </form>
  );
}
