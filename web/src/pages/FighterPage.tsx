import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, type Fighter } from '../api';
import { fmtAvailability, SKILL_LABEL } from '../format';
import { Avatar, Empty, Loading, Modal } from '../components';
import { toast } from '../App';

const RULESETS = ['light-contact', 'point-sparring', 'grappling', 'full-contact'];
const VENUES = ['gym', 'dojo', 'ring', 'mat-room', 'open-space'];

export default function FighterPage({ me }: { me: Fighter }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [fighter, setFighter] = useState<Fighter | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [showRequest, setShowRequest] = useState(false);
  const [showReport, setShowReport] = useState(false);

  useEffect(() => {
    api
      .get<{ fighter: Fighter }>(`/fighters/${id}`)
      .then((d) => setFighter(d.fighter))
      .catch(() => setBlocked(true));
  }, [id]);

  if (blocked) return <div className="page"><Empty icon="🚫">Fighter not found.</Empty></div>;
  if (!fighter) return <Loading />;

  const f = fighter.fighter;
  const isSelf = me.id === fighter.id;

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <button className="btn ghost sm" onClick={() => navigate(-1)}>←</button>
        <div className="brand">FIGHTER</div>
        <span />
      </div>

      <div className="card">
        <div className="card-header">
          <Avatar nickname={fighter.nickname} size="lg" />
          <div style={{ flex: 1 }}>
            <div className="display" style={{ fontSize: 22 }}>{fighter.nickname}</div>
            <div className="muted" style={{ fontSize: 13 }}>
              {[fighter.city, fighter.region, fighter.country].filter(Boolean).join(', ') || 'Location hidden'}
            </div>
          </div>
        </div>
        {fighter.bio && <p className="mt8" style={{ margin: '10px 0 0' }}>{fighter.bio}</p>}
        <div className="chip-row">
          {fighter.isOrganizer && <span className="badge ok">Verified organizer</span>}
          {f?.lookingForSparring && <span className="badge accent">Open to sparring</span>}
        </div>
      </div>

      {f ? (
        <div className="card">
          <h2 className="section-title" style={{ marginTop: 0 }}>Fighter profile</h2>
          <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', margin: 0 }}>
            <dt className="muted">Primary discipline</dt><dd style={{ margin: 0 }}>{f.primaryDiscipline}</dd>
            <dt className="muted">Disciplines</dt><dd style={{ margin: 0 }}>{f.disciplines.join(', ') || '—'}</dd>
            <dt className="muted">Skill level</dt><dd style={{ margin: 0 }}>{SKILL_LABEL[f.skillLevel] ?? f.skillLevel}</dd>
            <dt className="muted">Experience</dt><dd style={{ margin: 0 }}>{f.experienceYears} yr</dd>
            <dt className="muted">Weight</dt>
            <dd style={{ margin: 0 }}>{f.weightKg ? `${f.weightKg} kg (${f.weightClass ?? ''})` : '—'}</dd>
            <dt className="muted">Height</dt><dd style={{ margin: 0 }}>{f.heightCm ? `${f.heightCm} cm` : '—'}</dd>
            <dt className="muted">Styles</dt><dd style={{ margin: 0 }}>{f.preferredStyles.join(', ') || '—'}</dd>
            <dt className="muted">Training</dt><dd style={{ margin: 0 }}>{f.trainingTypes.join(', ') || '—'}</dd>
            <dt className="muted">Availability</dt><dd style={{ margin: 0 }}>{fmtAvailability(f.availability)}</dd>
          </dl>
          {f.aboutSafety && <p className="faint mt8">Safety notes: {f.aboutSafety}</p>}
        </div>
      ) : (
        <div className="card muted">This fighter hasn't set up a fighter profile yet.</div>
      )}

      {!isSelf && (
        <div className="stack mt16">
          {f?.lookingForSparring && (
            <button className="btn primary block" onClick={() => setShowRequest(true)}>
              🥊 Invite to spar
            </button>
          )}
          <button className="btn ghost block" onClick={() => navigate(`/chat/${fighter.id}`)}>
            💬 Messages (after a match)
          </button>
          <div className="row-between">
            <button
              className="btn danger sm"
              onClick={async () => {
                if (!confirm(`Block ${fighter.nickname}? They will not be able to see or contact you.`)) return;
                await api.post(`/moderation/blocks/${fighter.id}`);
                toast('Blocked.');
                navigate('/');
              }}
            >
              Block
            </button>
            <button className="btn ghost sm" onClick={() => setShowReport(true)}>Report</button>
          </div>
        </div>
      )}

      {showRequest && (
        <SparringRequestModal
          fighter={fighter}
          onClose={() => setShowRequest(false)}
          onSent={() => {
            setShowRequest(false);
            toast('Sparring request sent — they need to accept to create a match.');
            navigate('/match');
          }}
        />
      )}
      {showReport && (
        <ReportModal fighter={fighter} onClose={() => setShowReport(false)} />
      )}
    </div>
  );
}

function SparringRequestModal({
  fighter,
  onClose,
  onSent,
}: {
  fighter: Fighter;
  onClose: () => void;
  onSent: () => void;
}) {
  const [message, setMessage] = useState('');
  const [ruleset, setRuleset] = useState(RULESETS[0]!);
  const [venueType, setVenueType] = useState(VENUES[0]!);
  const [gear, setGear] = useState('16oz gloves, mouthguard');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/sparring/requests', {
        addresseeId: fighter.id,
        message,
        ruleset,
        venueType,
        gearRequired: gear.split(',').map((g) => g.trim()).filter(Boolean),
        safetyAck: true,
      });
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Invite ${fighter.nickname}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="msg">Message</label>
          <textarea
            id="msg"
            className="input"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Introduce yourself, when and where you'd like to train…"
            maxLength={500}
          />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="ruleset">Ruleset</label>
            <select id="ruleset" className="input" value={ruleset} onChange={(e) => setRuleset(e.target.value)}>
              {RULESETS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="venue">Venue</label>
            <select id="venue" className="input" value={venueType} onChange={(e) => setVenueType(e.target.value)}>
              {VENUES.map((v) => <option key={v}>{v}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="gear">Required gear</label>
          <input id="gear" className="input" value={gear} onChange={(e) => setGear(e.target.value)} />
        </div>
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: '4px 0 14px' }}>
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} required style={{ marginTop: 3 }} />
          <span className="faint">
            I agree to the sparring safety rules: mutual consent, agreed ruleset and gear, supervised
            venue, and either of us can stop at any time.
          </span>
        </label>
        {error && <p className="safety-note mb8">{error}</p>}
        <button className="btn primary block" disabled={busy || !ack}>
          {busy ? 'Sending…' : 'Send sparring request'}
        </button>
      </form>
    </Modal>
  );
}

function ReportModal({ fighter, onClose }: { fighter: Fighter; onClose: () => void }) {
  const [reason, setReason] = useState('harassment');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <Modal title={`Report ${fighter.nickname}`} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api.post('/moderation/reports', { targetKind: 'user', targetId: fighter.id, reason, details });
            toast('Report received.');
            onClose();
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="field">
          <label htmlFor="reason">Reason</label>
          <select id="reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
            {['harassment', 'spam', 'fake-profile', 'unsafe-behavior', 'other'].map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="details">Details</label>
          <textarea id="details" className="input" value={details} onChange={(e) => setDetails(e.target.value)} />
        </div>
        <button className="btn danger block" disabled={busy}>Submit report</button>
      </form>
    </Modal>
  );
}