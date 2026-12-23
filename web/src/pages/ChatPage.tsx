import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import type { Fighter } from '../api';
import { Loading } from '../components';
import { fmtDateTime } from '../format';

interface Message {
  id: number;
  sender_id: number;
  body: string;
  created_at: string;
}

interface Conversation {
  partner: Fighter;
  messages: Message[];
}

export default function ChatPage({ me }: { me: Fighter }) {
  const navigate = useNavigate();
  const { partnerId } = useParams();
  const [data, setData] = useState<Conversation | null>(null);
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .get<Conversation>(`/messages/conversations/${partnerId}`)
      .then(setData)
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : 'Failed'));
  }, [partnerId]);

  useEffect(() => {
    load();
  }, [partnerId, load]);

  useEffect(() => {
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [partnerId, load]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!body.trim() || !partnerId) return;
    try {
      await api.post('/messages', { recipientId: Number(partnerId), body: body.trim() });
      setBody('');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to send');
    }
  }

  if (err) {
    return (
      <div className="page">
        <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
          <button className="btn ghost sm" onClick={() => navigate('/match')}>←</button>
          <div className="brand" style={{ marginLeft: 10 }}>CHAT</div>
        </div>
        <div className="empty" style={{ paddingTop: 40 }}>
          <div className="big">🚫</div>
          {err}
          <br />
          <br />
          <button className="btn primary sm" onClick={() => navigate('/match')}>Go to matches</button>
        </div>
      </div>
    );
  }

  if (data == null) return <div className="page"><Loading /></div>;

  return (
    <div className="page" style={{ paddingBottom: 120 }}>
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <button className="btn ghost sm" onClick={() => navigate('/messages')}>←</button>
        <div style={{ flex: 1, textAlign: 'center' }}>
          <div className="card-title">{data.partner.nickname}</div>
          <div className="faint" style={{ fontSize: 12 }}>Accepted sparring partner</div>
        </div>
        <span className="badge ok">Matched</span>
      </div>

      <div className="chat-wrap">
        {data.messages.length === 0 ? (
          <p className="muted" style={{ textAlign: 'center', marginTop: 30 }}>
            No messages yet. Say hi and start the session chat.
          </p>
        ) : (
          data.messages.map((m) => (
            <div key={m.id} className={`bubble ${m.sender_id === me.id ? 'mine' : ''}`}>
              {m.body}
              <time>{fmtDateTime(m.created_at)}</time>
            </div>
          ))
        )}
      </div>

      <form className="chat-composer" onSubmit={send}>
        <input
          className="input"
          placeholder="Message…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Message"
        />
        <button className="btn primary" type="submit" disabled={!body.trim()}>Send</button>
      </form>

      <p className="faint" style={{ position: 'fixed', bottom: 70, left: 0, right: 0, textAlign: 'center', margin: 0, background: 'rgba(11,12,16,0.85)', padding: '4px 8px' }}>
        This chat is tied to an accepted sparring match. Either of you can end the match any time.
      </p>
    </div>
  );
}