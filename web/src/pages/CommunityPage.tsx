import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import type { Fighter } from '../api';
import { Avatar, Empty, Loading, ReportModal } from '../components';
import { fmtDate, fmtDateTime } from '../format';
import { toast } from '../toast';

interface Community {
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
}

interface Thread {
  id: number;
  title: string;
  body: string;
  author: string;
  author_id: number;
  created_at: string;
  postCount: number;
}

interface Post {
  id: number;
  body: string;
  created_at: string;
  author_id: number;
  author: string;
}

export default function CommunityPage({ me }: { me: Fighter }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [community, setCommunity] = useState<Community | null>(null);
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [writing, setWriting] = useState(false);
  const [report, setReport] = useState<{ kind: 'thread' | 'post'; id: number } | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const reloadThreads = useCallback(() => {
    api
      .get<{ threads: Thread[] }>(`/communities/${slug}/threads`)
      .then((d) => setThreads(d.threads ?? []))
      .catch(() => setThreads([]));
  }, [slug]);

  useEffect(() => {
    api.get<{ community: Community }>(`/communities/${slug}`).then((d) => setCommunity(d.community)).catch(() => setCommunity(null));
    reloadThreads();
  }, [slug, reloadThreads]);

  useEffect(() => {
    if (active == null) {
      setPosts(null);
      return;
    }
    setPosts(null);
    setBody('');
    api
      .get<{ thread: { id: number; title: string; body: string }; posts: Post[] }>(`/communities/threads/${active}/posts`)
      .then((d) => setPosts(d.posts))
      .catch(() => setPosts([]));
  }, [active]);

  async function joinLeave() {
    if (!community) return;
    const action = community.yourRole ? 'leave' : 'join';
    try {
      await api.post(`/communities/${slug}/${action}`);
      toast(action === 'join' ? 'You joined the community' : 'You left the community');
      api.get<{ community: Community }>(`/communities/${slug}`).then((d) => setCommunity(d.community));
      reloadThreads();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function createThread(e: FormEvent) {
    e.preventDefault();
    try {
      await api.post(`/communities/${slug}/threads`, { title: title.trim(), body: body.trim() });
      toast('Thread created');
      setWriting(false);
      setTitle('');
      setBody('');
      reloadThreads();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function reply(e: FormEvent) {
    e.preventDefault();
    if (active == null) return;
    try {
      await api.post(`/communities/threads/${active}/posts`, { body: body.trim() });
      toast('Reply sent');
      setBody('');
      const d = await api.get<{ posts: Post[] }>(`/communities/threads/${active}/posts`);
      setPosts(d.posts);
      reloadThreads();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function deleteThread() {
    if (active == null || !confirm('Delete this thread and all replies?')) return;
    try {
      await api.delete(`/communities/threads/${active}`);
      setActive(null);
      reloadThreads();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function deletePost(postId: number) {
    if (active == null) return;
    try {
      await api.delete(`/communities/posts/${postId}`);
      onUpdatedPosts();
      reloadThreads();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed');
    }
  }

  function onUpdatedPosts() {
    if (active == null) return;
    api
      .get<{ posts: Post[] }>(`/communities/threads/${active}/posts`)
      .then((d) => setPosts(d.posts))
      .catch(() => setPosts([]));
  }

  if (community == null) return <div className="page"><Loading /></div>;

  const thread = threads?.find((t) => t.id === active);
  const isMember = community.yourRole != null;
  const canModerate = community.yourRole === 'owner' || community.yourRole === 'moderator';

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <button className="btn ghost sm" onClick={() => navigate('/communities')}>←</button>
        <div className="brand" style={{ marginLeft: 10 }}>CREW</div>
        <span className="badge">{community.memberCount} members</span>
      </div>

      <div className="card">
        <div className="row-between">
          <h2 className="display" style={{ fontSize: 20, margin: 0 }}>{community.name}</h2>
          <button className={`btn sm ${isMember ? 'ghost' : 'primary'}`} onClick={joinLeave}>
            {isMember ? 'Leave' : 'Join'}
          </button>
        </div>
        <div className="card-sub mt8">
          {community.city || '—'}
          {community.disciplines.length > 0 ? ` · ${community.disciplines.join(', ')}` : ''}
        </div>
        {community.description && <p className="mt8">{community.description}</p>}
        <div className="faint mt8">
          Owner: {community.owner ? community.owner.nickname : '—'} · created {fmtDate(community.createdAt)}
        </div>
        {community.yourRole && <div className="faint">Your role: {community.yourRole}</div>}
      </div>

      <div className="chip-row">
        <button className={`chip${active == null && !writing ? ' on' : ''}`} onClick={() => { setActive(null); setWriting(false); }}>
          Threads
        </button>
        <button className={`chip${writing ? ' on' : ''}`} onClick={() => { setActive(null); setTitle(''); setBody(''); setWriting(true); }}>
          New thread
        </button>
      </div>

      {active == null && writing && (
        <form className="card stack" onSubmit={createThread}>
          <h2 className="section-title" style={{ margin: 0 }}>Start a new thread</h2>
          <div className="field">
            <label htmlFor="t-title">Title *</label>
            <input id="t-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="t-body">Body</label>
            <textarea id="t-body" className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <button className="btn primary sm" type="submit" disabled={!isMember}>
            Post thread
          </button>
          {!isMember && <p className="faint">Join the community to post.</p>}
        </form>
      )}

      {active == null ? (
        threads == null ? (
          <Loading />
        ) : threads.length === 0 ? (
          <Empty icon="💬">No threads yet.</Empty>
        ) : (
          threads.map((t) => (
            <button
              key={t.id}
              className="card clickable"
              style={{ display: 'block', width: '100%', textAlign: 'left', marginTop: 10 }}
              onClick={() => setActive(t.id)}
            >
              <div className="card-header">
                <div style={{ flex: 1 }}>
                  <div className="card-title">{t.title}</div>
                  <div className="card-sub">
                    {t.author} · {fmtDateTime(t.created_at)} · {t.postCount} replies
                  </div>
                </div>
              </div>
            </button>
          ))
        )
      ) : (
        <>
          <button className="btn ghost sm" onClick={() => setActive(null)}>← All threads</button>
          {thread && (
            <div className="card mt16">
              <div className="card-title">{thread.title}</div>
              <div className="faint">{thread.author} · {fmtDateTime(thread.created_at)}</div>
              {thread.body && <p className="mt8" style={{ whiteSpace: 'pre-wrap' }}>{thread.body}</p>}
              <div className="chip-row">
                {(canModerate || thread.author_id === me.id) && (
                  <button className="btn danger sm" onClick={deleteThread}>Delete thread</button>
                )}
                {thread.author_id !== me.id && (
                  <button className="btn ghost sm" onClick={() => setReport({ kind: 'thread', id: thread.id })}>Report</button>
                )}
              </div>
            </div>
          )}
          {posts == null ? (
            <Loading />
          ) : (
            <div className="stack mt16">
              {posts.map((p) => (
                <div key={p.id} className="card">
                  <div className="card-header">
                    <Avatar nickname={p.author} />
                    <div style={{ flex: 1 }}>
                      <div className="card-title">{p.author}</div>
                      <div className="faint">{fmtDateTime(p.created_at)}</div>
                    </div>
                    {(canModerate || p.author_id === me.id) && (
                      <button className="btn danger sm" onClick={() => deletePost(p.id)}>Remove</button>
                    )}
                  </div>
                  <p className="mt8">{p.body}</p>
                  {p.author_id !== me.id && (
                    <button className="btn ghost sm" onClick={() => setReport({ kind: 'post', id: p.id })}>Report</button>
                  )}
                </div>
              ))}
            </div>
          )}
          {isMember ? (
            <form className="card stack" onSubmit={reply}>
              <div className="field">
                <label htmlFor="r-body">Reply</label>
                <textarea id="r-body" className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} required />
              </div>
              <button className="btn primary sm" type="submit">Send reply</button>
            </form>
          ) : (
            <p className="faint mt8">Join the community to reply.</p>
          )}
        </>
      )}
      {report && <ReportModal {...report} title={`Report ${report.kind === 'post' ? 'reply' : 'thread'}`} onClose={() => setReport(null)} />}
      <Link to="/communities" style={{ display: 'inline-block', marginTop: 16 }} className="faint">
        ← All communities
      </Link>
    </div>
  );
}