import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Empty, Loading } from '../components';
import { Bell } from '../fx';
import { toast } from '../toast';

interface Community {
  id: number;
  slug: string;
  name: string;
  description: string;
  city: string;
  disciplines: string[];
  owner: { id: number; nickname: string } | null;
  memberCount: number;
}

export default function CommunitiesPage() {
  const [q, setQ] = useState('');
  const [list, setList] = useState<Community[] | null>(null);
  const [form, setForm] = useState({ name: '', description: '', city: '', disciplines: '' });
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    api.get<{ communities: Community[] }>('/communities').then((d) => setList(d.communities ?? [])).catch(() => setList([]));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .get<{ communities: Community[] }>(`/communities?q=${encodeURIComponent(q)}`)
        .then((d) => setList(d.communities ?? []))
        .catch(() => setList([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post('/communities', {
        name: form.name.trim(),
        description: form.description.trim(),
        city: form.city.trim(),
        region: '',
        country: '',
        disciplines: form.disciplines.split(',').map((s) => s.trim()).filter(Boolean),
      });
      toast('Community created 🎉');
      setForm({ name: '', description: '', city: '', disciplines: '' });
      setShowForm(false);
      api.get<{ communities: Community[] }>('/communities').then((d) => setList(d.communities ?? []));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create community');
    }
  }

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <div className="brand">CREW<em>COMMUNITY</em></div>
        <Bell />
        <button className="btn primary sm" onClick={() => setShowForm(!showForm)}>
          {showForm ? 'Cancel' : '+ Create'}
        </button>
      </div>

      <input
        className="input"
        placeholder="Search name, city or discipline…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search communities"
      />

      {showForm && (
        <div className="card mt16">
          <form onSubmit={create} className="stack">
            <div className="field">
              <label htmlFor="c-name">Community name *</label>
              <input
                id="c-name"
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="c-city">City</label>
              <input id="c-city" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="c-disc">Disciplines (comma-separated)</label>
              <input
                id="c-disc"
                className="input"
                placeholder="boxing, muay thai, bjj"
                value={form.disciplines}
                onChange={(e) => setForm({ ...form, disciplines: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="c-desc">Description</label>
              <textarea
                id="c-desc"
                className="input"
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <button className="btn primary">Create community</button>
          </form>
        </div>
      )}

      <h2 className="section-title">{list ? `${list.length} communities` : '…'}</h2>
      {list == null ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon="👥">No communities found.</Empty>
      ) : (
        list.map((c) => (
          <Link key={c.id} to={`/community/${c.slug}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="card clickable">
              <div className="card-header">
                <div className="avatar">{c.name.slice(0, 2)}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="card-title">{c.name}</div>
                  <div className="card-sub">
                    {c.city || '—'}
                    {c.disciplines.length > 0 ? ` · ${c.disciplines.join(', ')}` : ''}
                    {' · '}
                    {c.memberCount} members
                  </div>
                </div>
                <span className="badge">{c.owner ? c.owner.nickname : 'Open'}</span>
              </div>
            </div>
          </Link>
        ))
      )}
    </div>
  );
}