import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Avatar, Empty, Loading } from '../components';
import { Bell } from '../fx';
import { toast } from '../toast';
import CrewForm, { type Community } from './CrewForm';

export default function CommunitiesPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [list, setList] = useState<Community[] | null>(null);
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
          <CrewForm
            onSaved={(crew) => {
              toast('Crew created 🎉');
              navigate(`/community/${crew.slug}`);
            }}
          />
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
                <Avatar nickname={c.name} photo={c.avatar} />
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