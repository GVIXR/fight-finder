import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Icon, ThemeButton } from '../fx';
import { api, type Fighter } from '../api';
import { DISCIPLINES, SKILL_LABEL } from '../format';
import { Empty, FighterCard, Loading } from '../components';
import type { Fighter as Me } from '../api';

export default function DiscoverPage({ me }: { me: Me }) {
  const navigate = useNavigate();
  const [fighters, setFighters] = useState<Fighter[] | null>(null);
  const [q, setQ] = useState('');
  const [discipline, setDiscipline] = useState<string | null>(null);
  const [skill, setSkill] = useState<string | null>(null);
  const [radius, setRadius] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [weightRange, setWeightRange] = useState<string | null>(null);

  const ranges: Record<string, [number, number]> = {
    '≤60kg': [0, 60],
    '60–70kg': [60, 70],
    '70–80kg': [70, 80],
    '80kg+': [80, 300],
  };

  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (discipline) params.set('discipline', discipline);
    if (skill) params.set('skillLevel', skill);
    if (weightRange) {
      const [min, max] = ranges[weightRange]!;
      params.set('weightMin', String(min));
      params.set('weightMax', String(max));
    }
    if (radius) params.set('radiusKm', radius);
    let current = true;
    const t = setTimeout(() => {
      api
        .get<{ fighters: Fighter[] }>(`/fighters?${params.toString()}`)
        .then((d) => {
          if (!current) return;
          setFighters(d.fighters);
          setError(null);
        })
        .catch((e: unknown) => {
          if (!current) return;
          setFighters([]);
          setError(e instanceof Error ? e.message : 'Failed to load');
        });
    }, 220);
    return () => {
      current = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, discipline, skill, weightRange, radius]);

  return (
    <div className="page">
      <div className="app-bar" style={{ margin: '0 -16px', padding: '12px 16px', position: 'static' }}>
        <div className="brand">
          FIGHT<em>FINDER</em>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Bell />
          <ThemeButton />
          <button className="btn sm primary bell" aria-label="Round timer" onClick={() => navigate('/timer')}>
            <Icon name="timer" />
          </button>
        </div>
      </div>

      <input
        className="input"
        placeholder="Search nickname or city…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search fighters"
      />

      <div className="chip-row scroll" role="group" aria-label="Discipline filter">
        {DISCIPLINES.map((d) => (
          <button
            key={d}
            className={`chip${discipline === d ? ' on' : ''}`}
            onClick={() => setDiscipline(discipline === d ? null : d)}
          >
            {d}
          </button>
        ))}
      </div>
      <div className="chip-row scroll">
        {['beginner', 'intermediate', 'advanced', 'pro'].map((s) => (
          <button key={s} className={`chip${skill === s ? ' on' : ''}`} onClick={() => setSkill(skill === s ? null : s)}>
            {SKILL_LABEL[s]}
          </button>
        ))}
        {Object.keys(ranges).map((r) => (
          <button
            key={r}
            className={`chip${weightRange === r ? ' on' : ''}`}
            onClick={() => setWeightRange(weightRange === r ? null : r)}
          >
            {r}
          </button>
        ))}
      </div>

      <div className="chip-row scroll" role="group" aria-label="Distance filter">
        {['10', '25', '50', '100'].map((km) => (
          <button
            key={km}
            className={`chip${radius === km ? ' on' : ''}`}
            onClick={() => (me.hasLocation ? setRadius(radius === km ? null : km) : navigate('/profile?view=edit'))}
          >
            Within {km} km
          </button>
        ))}
      </div>
      {!me.hasLocation && <p className="faint mt8">Save your location in Profile to search by distance.</p>}

      <h2 className="section-title">
        {fighters ? `${fighters.length} fighters` : '…'}
      </h2>
      {fighters == null ? (
        <Loading />
      ) : error ? (
        <Empty icon="📡">{error}</Empty>
      ) : fighters.length === 0 ? (
        <Empty icon="🥷">
          No fighters match those filters.
          <br />
          Try widening your search.
        </Empty>
      ) : (
        fighters.map((f) => <FighterCard key={f.id} fighter={f} onClick={() => navigate(`/fighter/${f.id}`)} />)
      )}
      <p className="faint" style={{ marginTop: 18 }}>
        Logged in as <strong>{me.nickname}</strong> — others only see your city and a distance range.
      </p>
    </div>
  );
}