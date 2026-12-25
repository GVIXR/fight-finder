import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Fighter } from '../api';
import { DAYS } from '../format';
import { toast } from '../App';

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

export default function ProfilePage({ me, onChanged }: { me: Fighter; onChanged: () => Promise<void> }) {
  const navigate = useNavigate();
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

  function splitList(v: string): string[] {
    return v.split(',').map((s) => s.trim()).filter(Boolean);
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
      await api.logout();
      toast('Account deleted.');
      navigate('/login', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete account.');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <div className="brand">PROFILE</div>
        <span className="badge">{me.isOrganizer ? 'Organizer' : 'Member'}</span>
      </div>

      <div className="card">
        <div className="row-between">
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div className="avatar lg">{me.nickname.slice(0, 2)}</div>
            <div>
              <div className="card-title">{me.nickname}</div>
              <div className="card-sub">
                {me.city || '—'}
                {me.fighter ? ` · ${me.fighter.primaryDiscipline || 'no discipline'}` : ''}
              </div>
            </div>
          </div>
          <button className="btn ghost sm" onClick={signOut}>Log out</button>
        </div>
        <div className="faint mt8">
          {me.fighter?.lookingForSparring ? 'Open to sparring' : 'Not looking for sparring'}
        </div>
      </div>

      {me.isAdmin && (
        <button className="btn ghost block" onClick={() => navigate('/admin')} style={{ marginTop: 12 }}>
          Moderation queue
        </button>
      )}

      <form className="card stack" onSubmit={(e) => { e.preventDefault(); void deleteAccount(); }} style={{ marginTop: 12, borderColor: 'rgba(255,90,90,0.5)' }}>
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

      <form className="card stack" onSubmit={savePublic} style={{ marginTop: 12 }}>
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
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="p-bio">Bio</label>
            <textarea id="p-bio" className="input" rows={3} value={publicForm.bio} onChange={(e) => setPublicForm({ ...publicForm, bio: e.target.value })} />
          </div>
        </div>
        <button className="btn primary sm" disabled={busy}>Simpan</button>
      </form>

      <form className="card stack" onSubmit={saveProfile} style={{ marginTop: 12 }}>
        <h2 className="section-title" style={{ margin: 0 }}>Fighter profile</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="f-disc">Primary discipline *</label>
            <input id="f-disc" className="input" value={profile.primaryDiscipline} onChange={(e) => update('primaryDiscipline', e.target.value)} required />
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
            <input id="f-discs" className="input" value={profile.disciplines.join(', ')} onChange={(e) => update('disciplines', splitList(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="f-styles">Preferred styles (comma)</label>
            <input id="f-styles" className="input" value={profile.preferredStyles.join(', ')} onChange={(e) => update('preferredStyles', splitList(e.target.value))} />
          </div>
          <div className="field">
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
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="f-safety">Safety notes (optional, shown to invited fighters)</label>
            <textarea id="f-safety" className="input" rows={2} value={profile.aboutSafety} onChange={(e) => update('aboutSafety', e.target.value)} />
          </div>
        </div>

        <label className="row-between">
          <span className="faint">Open to sparring</span>
          <input type="checkbox" checked={profile.lookingForSparring} onChange={(e) => update('lookingForSparring', e.target.checked)} />
        </label>

        <div className="field">
          <label>Session availability (day + time)</label>
          <div className="stack" style={{ gap: 6 }}>
            {slots.map((s, i) => (
              <div key={i} className="row-between" style={{ gap: 8 }}>
                <select
                  className="input"
                  style={{ maxWidth: 120 }}
                  value={s.day}
                  onChange={(e) =>
                    setSlots((prev) => prev.map((x, j) => (j === i ? { ...x, day: Number(e.target.value) } : x)))
                  }
                >
                  {DAYS.slice(1).map((d, idx) => (
                    <option key={d} value={idx + 1}>{d}</option>
                  ))}
                </select>
                <input className="input" placeholder="from" value={s.from} onChange={(e) => setSlots((prev) => prev.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
                <input className="input" placeholder="to" value={s.to} onChange={(e) => setSlots((prev) => prev.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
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

        <button className="btn primary sm" disabled={busy}>Save fighter profile</button>
      </form>

      <p className="faint mt16">
        Public profiles are visible to any logged-in user. API credentials are stored in this
      browser's localStorage — use a device you trust and log out on shared machines.
      </p>
    </div>
  );
}