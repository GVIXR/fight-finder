import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import type { Fighter } from '../api';
import { Empty, Loading } from '../components';
import { fmtDateTime } from '../format';
import { toast } from '../App';

interface ChatMessage {
  id: number;
  sender_id: number;
  body: string;
  created_at: string;
}

interface Conversation {
  partner: Fighter;
  messages: ChatMessage[];
}

export default function ChatPage() {
  const navigate = useNavigate();
  const partnerId = Number(window.location.pathname.split('/').pop() ?? 0);
  const [data, setData] = useState<Conversation | null>(null);
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const load = () => {
    api.get<Conversation>(`/messages/conversations/${partnerId}`).then(setData).catch((e) => setErr(e instanceof Error ? e.message : 'Failed'));
  };

  useEffect(() => {
    load();
  }, [partnerId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [data?.messages.length]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    try {
      await api.post('/messages', { recipientId: partnerId, body: body.trim() });
      setBody('');
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Failed to send');
    }
  }

  if (err) {
    return (
      <div className="page">
        <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
          <button className="btn ghost sm" onClick={() => navigate('/match')}>←</button>
          <div className="brand" style={{ marginLeft: 10 }}>CHAT</div>
        </div>
        <Empty icon="🚫">
          {err}
          <br />
          <br />
          <button className="btn primary sm" onClick={() => navigate('/match')}>Ke halaman match</button>
        </Empty>
      </div>
    );
  }

  if (data == null) return <Loading />;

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

      <div className="stack" style={{ marginTop: 12 }}>
        {data.messages.map((m) => (
          <div
            key={m.id}
            className="card"
            style={{ background: m.sender_id === data.partner.id ? undefined : 'rgba(255,77,61,0.08)', borderColor: m.sender_id === data.partner.id ? undefined : 'rgba(255,77,61,0.3)' }}
          >
            <div className="faint" style={{ fontSize: 12 }}>
              {m.sender_id === data.partner.id ? data.partner.nickname : 'Anda'} · {fmtDateTime(m.created_at)}
            </div>
            <p style={{ margin: '6px 0 0' }}>{m.body}</p>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={send} className="chat-composer">
        <input
          className="input"
          placeholder="Tulis pesan…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          style={{ flex: 1 }}
        />
        <button className="btn primary sm" type="submit" disabled={!body.trim()}>Kirim</button>
      </form>

      <p className="faint mt8" style={{ fontSize: 12 }}>
        Pesan tetap kental sama aturan mutual consent — keduanya harus sudah terima request sparring.
      </p>
    </div>
  );
}