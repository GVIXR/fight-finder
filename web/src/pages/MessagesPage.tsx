import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import type { Fighter } from '../api';
import { Empty, Loading } from '../components';
import { fmtDateTime } from '../format';
import { AuthCtx } from '../App';

interface Conversation {
  partner: Fighter;
  lastMessage: { body: string; createdAt: string; fromMe: boolean } | null;
  unread: number;
}

export default function MessagesPage() {
  const me = AuthCtx.current?.me;
  const [list, setList] = useState<Conversation[] | null>(null);

  const load = () => {
    api.get<{ conversations: Conversation[] }>('/messages/conversations').then((d) => setList(d.conversations ?? []));
  };

  useEffect(() => {
    load();
  }, []);

  if (!me) return <Loading />;

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <div className="brand">MESSAGES<em>INBOX</em></div>
      </div>

      {list == null ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon="💬">
          Belum ada percakapan.
          <br />
          Chat hanya terbuka setelah kamu dan partner saling menerima sparring request.
        </Empty>
      ) : (
        list.map((c) => (
          <Link key={c.partner.id} to={`/chat/${c.partner.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="card clickable">
              <div className="card-header">
                <div className="avatar">{c.partner.nickname.slice(0, 2)}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="card-title">
                    {c.partner.nickname}
                    {c.unread > 0 && <span className="badge accent" style={{ marginLeft: 8 }}>{c.unread} baru</span>}
                  </div>
                  <div className="card-sub">
                    {c.lastMessage ? (c.lastMessage.fromMe ? 'Anda: ' : '') + c.lastMessage.body : 'Belum ada pesan'}
                  </div>
                  <div className="faint">{fmtDateTime(c.lastMessage?.createdAt ?? '')}</div>
                </div>
              </div>
            </div>
          </Link>
        ))
      )}

      <p className="faint mt16">
        Pesan hanya bisa dikirim setelah sparring request diterima (mutual consent). Jangan kirim info lokasi presisi.
      </p>
      <span hidden>{me.id}</span>
    </div>
  );
}