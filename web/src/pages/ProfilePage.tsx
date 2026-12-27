import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, type Fighter } from '../api';
import { ListInput, Modal, PhotoPicker, TrustLine } from '../components';
import { DAYS, DISCIPLINES } from '../format';
import { preparePhoto } from '../photo';
import { REPO_URL } from '../terms';
import { Notes } from '../UpdateDialog';
import { appVersion, fetchReleases, type Release } from '../updates';
import { toast } from '../toast';
import { Bell, PunchLoader, ThemeButton } from '../fx';

interface AvailabilitySlot {
  day: number;
  from: string;
  to: string;
}

interface FighterProfile {
  primaryDiscipline: string;
  disciplines: string[];
  skillLevel: string;
  experienceYears: number;
  weightKg: number | null;
  heightCm: number | null;
  preferredStyles: string[];
  trainingTypes: string[];
  availability: AvailabilitySlot[];
  lookingForSparring: boolean;
  aboutSafety: string;
}

const EMPTY_PROFILE: FighterProfile = {
  primaryDiscipline: '',
  disciplines: [],
  skillLevel: 'beginner',
  experienceYears: 0,
  weightKg: null,
  heightCm: null,
  preferredStyles: [],
  trainingTypes: [],
  availability: [],
  lookingForSparring: false,
  aboutSafety: '',
};

const SKILL_LEVELS = ['beginner', 'intermediate', 'advanced', 'pro'];

export default function ProfilePage({ me, onChanged, onUpdate }: {
  me: Fighter;
  onChanged: () => Promise<void>;
  onUpdate: (releases: Release[]) => void;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const f = me.fighter;

  const [publicForm, setPublicForm] = useState({
    nickname: me.nickname,
    bio: me.bio,
    city: me.city,
    region: me.region,
    country: me.country,
  });
  const [profile, setProfile] = useState<FighterProfile>(
    f ?? {
      ...EMPTY_PROFILE,
      availability: [],
    },
  );
  const [slots, setSlots] = useState<AvailabilitySlot[]>(f?.availability ?? []);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'card' | 'edit' | 'settings'>(
    params.get('view') === 'edit' || !f?.primaryDiscipline ? 'edit' : 'card',
  );
  const [blocked, setBlocked] = useState<{ id: number; nickname: string }[]>([]);

  useEffect(() => {
    if (view === 'settings') api.get<{ blocked: typeof blocked }>('/moderation/blocks').then((d) => setBlocked(d.blocked)).catch(() => {});
  }, [view]);

  const [history, setHistory] = useState<Release[] | null>(null);
  const about = (action: () => Promise<void>) =>
    action().catch((err: unknown) => toast(err instanceof Error ? err.message : 'Something went wrong.'));

  /** Runs a change, then refreshes the profile. */
  async function change(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      await onChanged();
      toast(done);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setBusy(false);
    }
  }

  const savePhoto = (file: File) => void change(async () => api.setPhoto(await preparePhoto(file), me.avatar), 'Photo saved');

  async function saveLocation() {
    const position = await new Promise<GeolocationPosition>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, (e) => reject(new Error(
        e.code === e.PERMISSION_DENIED ? 'Location permission was denied. Allow it in your settings.' : 'Could not find your location. Try again outdoors or on Wi-Fi.',
      )), { timeout: 20_000, maximumAge: 600_000 }));
    // Rounded to about 1 km before it leaves the phone.
    const round = (n: number) => Math.round(n * 100) / 100;
    await api.patch('/fighters/me', { lat: round(position.coords.latitude), lng: round(position.coords.longitude) });
  }


  async function savePublic(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch('/fighters/me', publicForm);
      toast('Public profile saved');
      await onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put('/fighters/me/profile', {
        primaryDiscipline: profile.primaryDiscipline,
        disciplines: profile.disciplines,
        skillLevel: profile.skillLevel,
        experienceYears: profile.experienceYears,
        weightKg: profile.weightKg,
        heightCm: profile.heightCm,
        preferredStyles: profile.preferredStyles,
        trainingTypes: profile.trainingTypes,
        availability: slots,
        lookingForSparring: profile.lookingForSparring,
        aboutSafety: profile.aboutSafety,
      });
      toast('Fighter profile saved');
      await onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setBusy(false);
    }
  }

  function update<K extends keyof FighterProfile>(key: K, value: FighterProfile[K]) {
    setProfile((p) => ({ ...p, [key]: value }));
  }

  async function signOut() {
    await api.logout();
    navigate('/login', { replace: true });
  }

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function deleteAccount() {
    setDeleteError(null);
    if (!deleteConfirm) {
      setDeleteError('Tick the confirmation first.');
      return;
    }
    setDeleteBusy(true);
    try {
      await api.delete('/auth/account', { password: deletePassword });
      if (me.avatar) await api.removePhotoFile(me.avatar);
      await api.logout();
      toast('Account deleted.');
      navigate('/login', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete account.');
    } finally {
      setDeleteBusy(false);
    }
  }

  const stats = me.fighter;
  const done = [
    me.bio, me.city, stats?.primaryDiscipline, stats?.weightKg, stats?.heightCm, stats?.availability.length,
    stats?.preferredStyles.length, stats?.trainingTypes.length,
  ];
  const percent = Math.round((100 * done.filter(Boolean).length) / done.length);
  const stickers = [
    { icon: '✅', label: 'Verified', on: me.emailVerified },
    { icon: '🥊', label: 'Open to spar', on: stats?.lookingForSparring && !!stats.primaryDiscipline },
    { icon: '🗓️', label: 'Scheduled', on: !!stats?.availability.length },
    { icon: '🏆', label: 'Organizer', on: me.isOrganizer },
  ];

  return (
    <div className="page">
      {(busy || deleteBusy) && (
        <div className="modal-backdrop" style={{ alignItems: 'center' }}>
          <PunchLoader label="Saving…" />
        </div>
      )}
      <div className="topbar">
        <div className="brand">My <em>corner</em></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Bell />
          <ThemeButton />
          <button className="btn sm" onClick={signOut}>Log out</button>
        </div>
      </div>

      <div className="chip-row mb8">
        {([['card', 'Fighter card'], ['edit', 'Edit'], ['settings', 'Settings']] as const).map(([key, label]) => (
          <button key={key} className={`chip${view === key ? ' on' : ''}`} onClick={() => setView(key)}>{label}</button>
        ))}
      </div>

      {view === 'card' && (
        <>
          <div className="card fcard">
            <PhotoPicker name={me.nickname} photo={me.avatar} onPick={savePhoto} />
            <div className="name">{me.nickname}</div>
            <div className="card-sub">{[me.city, me.country].filter(Boolean).join(', ') || 'Location not set'}</div>
            <div className="chip-row" style={{ justifyContent: 'center' }}>
              <span className="badge accent">{stats?.primaryDiscipline || 'No discipline'}</span>
              <span className="badge">{stats?.skillLevel ?? 'beginner'}</span>
              {stats?.weightClass && <span className="badge">{stats.weightClass}</span>}
            </div>
            <div className="tape">
              <div><b>{stats?.weightKg ?? '—'}</b>KG</div>
              <div><b>{stats?.heightCm ?? '—'}</b>CM</div>
              <div><b>{stats?.experienceYears ?? 0}</b>YEARS</div>
            </div>
            <TrustLine fighter={me} />
            {me.bio && <p style={{ margin: '0 0 4px' }}>“{me.bio}”</p>}
          </div>

          <div className="card">
            <div className="row-between mb8">
              <h2 className="section-title">Public profile</h2>
              <span className="badge warn">{percent}% complete</span>
            </div>
            <div className="xp"><i style={{ width: `${percent}%` }} /></div>
            {percent < 100 && (
              <button className="btn primary sm mt16" onClick={() => setView('edit')}>Power up your card →</button>
            )}
          </div>

          <div className="card">
            <h2 className="section-title">Badges</h2>
            <div className="stickers">
              {stickers.map((b) => (
                <div key={b.label} className={`sticker${b.on ? '' : ' off'}`}>
                  <span>{b.icon}</span>
                  {b.label}
                </div>
              ))}
            </div>
          </div>
          <button className="btn block" onClick={() => navigate('/timer')}>⏱ Start a round timer</button>
        </>
      )}

      {view === 'edit' && (
        <>
      <div className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Photo and location</h2>
        <div className="row-between" style={{ justifyContent: 'flex-start' }}>
          <PhotoPicker name={me.nickname} photo={me.avatar} onPick={savePhoto} />
          <div className="chip-row" style={{ marginTop: 0 }}>
            <span className="faint">Tap the picture to {me.avatar ? 'change' : 'add'} your photo.</span>
            {me.avatar && (
              <button className="btn ghost sm" onClick={() => change(() => api.setPhoto(null, me.avatar), 'Photo removed')}>Remove photo</button>
            )}
          </div>
        </div>
        <div className="chip-row">
          <button className="btn sm" onClick={() => change(saveLocation, 'Location saved')}>
            📍 {me.hasLocation ? 'Update location' : 'Use my location'}
          </button>
          {me.hasLocation && (
            <button className="btn ghost sm" onClick={() => change(() => api.delete('/fighters/me/location'), 'Location removed')}>Remove location</button>
          )}
        </div>
        <p className="faint" style={{ margin: 0 }}>
          {me.hasLocation ? 'Location saved. ' : ''}Used to find fighters nearby. Rounded to about 1 km; others only see a distance range.
        </p>
      </div>
      <form className="card stack" onSubmit={savePublic}>
        <h2 className="section-title" style={{ margin: 0 }}>Public profile</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="p-nick">Nickname *</label>
            <input id="p-nick" className="input" value={publicForm.nickname} onChange={(e) => setPublicForm({ ...publicForm, nickname: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="p-city">City</label>
            <input id="p-city" className="input" value={publicForm.city} onChange={(e) => setPublicForm({ ...publicForm, city: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="p-region">Region</label>
            <input id="p-region" className="input" value={publicForm.region} onChange={(e) => setPublicForm({ ...publicForm, region: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="p-country">Country</label>
            <input id="p-country" className="input" value={publicForm.country} onChange={(e) => setPublicForm({ ...publicForm, country: e.target.value })} />
          </div>
          <div className="field wide">
            <label htmlFor="p-bio">Bio</label>
            <textarea id="p-bio" className="input" rows={3} value={publicForm.bio} onChange={(e) => setPublicForm({ ...publicForm, bio: e.target.value })} />
          </div>
        </div>
        <button className="btn primary block" disabled={busy}>Save</button>
      </form>

      <form className="card stack" onSubmit={saveProfile}>
        <h2 className="section-title" style={{ margin: 0 }}>Fighter profile</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="f-disc">Primary discipline *</label>
            <input id="f-disc" className="input" list="disciplines" value={profile.primaryDiscipline} onChange={(e) => update('primaryDiscipline', e.target.value)} required />
            <datalist id="disciplines">{DISCIPLINES.map((d) => <option key={d} value={d} />)}</datalist>
          </div>
          <div className="field">
            <label htmlFor="f-level">Skill level</label>
            <select id="f-level" className="input" value={profile.skillLevel} onChange={(e) => update('skillLevel', e.target.value)}>
              {SKILL_LEVELS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-exp">Experience (years)</label>
            <input id="f-exp" className="input" type="number" min={0} value={profile.experienceYears} onChange={(e) => update('experienceYears', Number(e.target.value) || 0)} />
          </div>
          <div className="field">
            <label htmlFor="f-weight">Weight (kg)</label>
            <input id="f-weight" className="input" type="number" min={40} max={300} value={profile.weightKg ?? ''} onChange={(e) => update('weightKg', e.target.value ? Number(e.target.value) : null)} />
          </div>
          <div className="field">
            <label htmlFor="f-height">Height (cm)</label>
            <input id="f-height" className="input" type="number" min={100} max={250} value={profile.heightCm ?? ''} onChange={(e) => update('heightCm', e.target.value ? Number(e.target.value) : null)} />
          </div>
          <div className="field">
            <label htmlFor="f-discs">Other disciplines (comma)</label>
            <ListInput id="f-discs" value={profile.disciplines} onChange={(v) => update('disciplines', v)} />
          </div>
          <div className="field">
            <label htmlFor="f-styles">Preferred styles (comma)</label>
            <ListInput id="f-styles" value={profile.preferredStyles} onChange={(v) => update('preferredStyles', v)} />
          </div>
          <div className="field wide">
            <label htmlFor="f-train">Training types</label>
            <div className="chip-row">
              {['sparring', 'drilling', 'padwork', 'conditioning', 'competition'].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`chip${profile.trainingTypes.includes(t) ? ' on' : ''}`}
                  onClick={() =>
                    update(
                      'trainingTypes',
                      profile.trainingTypes.includes(t)
                        ? profile.trainingTypes.filter((x) => x !== t)
                        : [...profile.trainingTypes, t],
                    )
                  }
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div className="field wide">
            <label htmlFor="f-safety">Safety notes (optional, shown to invited fighters)</label>
            <textarea id="f-safety" className="input" rows={2} value={profile.aboutSafety} onChange={(e) => update('aboutSafety', e.target.value)} />
          </div>
        </div>

        <label className="row-between">
          <span>Open to sparring</span>
          <input type="checkbox" checked={profile.lookingForSparring} onChange={(e) => update('lookingForSparring', e.target.checked)} />
        </label>

        <div className="field">
          <label>Session availability (day + time)</label>
          <div className="stack" style={{ gap: 6 }}>
            {slots.map((s, i) => (
              <div key={i} className="slot">
                <select
                  className="input"
                  value={s.day}
                  onChange={(e) =>
                    setSlots((prev) => prev.map((x, j) => (j === i ? { ...x, day: Number(e.target.value) } : x)))
                  }
                >
                  {DAYS.slice(1).map((d, idx) => (
                    <option key={d} value={idx + 1}>{d}</option>
                  ))}
                </select>
                <input className="input" type="time" aria-label="from" required value={s.from} onChange={(e) => setSlots((prev) => prev.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
                <input className="input" type="time" aria-label="to" required value={s.to} onChange={(e) => setSlots((prev) => prev.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
                <button type="button" className="btn danger sm" onClick={() => setSlots((prev) => prev.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => setSlots((prev) => [...prev, { day: 1, from: '', to: '' }])}
            >
              + Add slot
            </button>
          </div>
        </div>

        <button className="btn primary block" disabled={busy}>Save fighter profile</button>
      </form>

        </>
      )}

      {view === 'settings' && (
        <>
          {me.isAdmin && (
            <button className="btn block mb8" onClick={() => navigate('/admin')}>Moderation queue</button>
          )}
      <div className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Support Fight Finder</h2>
        <p className="faint" style={{ margin: 0 }}>Fight Finder is free and open source, made by GVIXR. A star on GitHub helps a lot.</p>
        <a className="btn primary block" href={REPO_URL} target="_blank" rel="noopener noreferrer">★ Star on GitHub</a>
        <div className="split">
          <a className="btn sm" href={`${REPO_URL}/issues/new`} target="_blank" rel="noopener noreferrer">🐞 Report a bug</a>
          <a className="btn sm" href="https://github.com/GVIXR" target="_blank" rel="noopener noreferrer">👤 Developer</a>
        </div>
      </div>
      <div className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>About{appVersion() && ` · version ${appVersion()}`}</h2>
        <div className="chip-row" style={{ marginTop: 0 }}>
          {appVersion() && (
            <button className="btn sm" onClick={() => about(async () => {
              const found = await fetchReleases();
              if (found.length) onUpdate(found);
              else toast('You have the latest version.');
            })}>Check for updates</button>
          )}
          <button className="btn sm" onClick={() => about(async () => setHistory(await fetchReleases('0.0.0')))}>What's new</button>
          <button className="btn ghost sm" onClick={() => navigate('/terms')}>Terms</button>
          <button className="btn ghost sm" onClick={() => navigate('/privacy')}>Privacy</button>
        </div>
      </div>
      {history && (
        <Modal title="What's new" onClose={() => setHistory(null)}>
          <div className="notes">
            {history.length === 0 && 'No releases yet.'}
            {history.map((r) => <div key={r.version}><div className="badge mt8">{r.version}</div><Notes text={r.notes} /></div>)}
          </div>
        </Modal>
      )}
      <div className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Blocked fighters</h2>
        {blocked.length === 0 && <p className="faint" style={{ margin: 0 }}>You have not blocked anyone.</p>}
        {blocked.map((b) => (
          <div key={b.id} className="row-between">
            <span>{b.nickname}</span>
            <button
              className="btn ghost sm"
              onClick={() => change(async () => {
                await api.post(`/moderation/blocks/${b.id}/unblock`);
                setBlocked((list) => list.filter((x) => x.id !== b.id));
              }, 'Unblocked')}
            >
              Unblock
            </button>
          </div>
        ))}
      </div>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); void deleteAccount(); }}>
        <h2 className="section-title" style={{ margin: 0 }}>Delete account</h2>
        <p className="faint">
          Permanent: removes your account, messages, requests and communities you own (ownership passes to the oldest member or the community is removed). This cannot be undone.
        </p>
        {deleteError && <p className="safety-note">{deleteError}</p>}
        <label htmlFor="delete-password">Your password</label>
        <input id="delete-password" className="input" type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} required />
        <label>
          <input type="checkbox" checked={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.checked)} /> I understand this is permanent.
        </label>
        <button className="btn danger block" disabled={deleteBusy}>{deleteBusy ? '…' : 'Delete my account'}</button>
      </form>

          <p className="faint">
            Public profiles are visible to any logged-in user. You stay signed in on this device — log out on shared phones.
          </p>
        </>
      )}
    </div>
  );
}
