import { useRef, useState } from 'react';
import { track } from './usage';

/** Must match FEEDBACK_KINDS and FEEDBACK_MAX in worker/usage.ts. */
const KINDS: [string, string][] = [
  ['idea', 'Idea'],
  ['problem', 'Something’s wrong'],
  ['card', 'Missing or wrong card'],
  ['other', 'Other'],
];
const MAX = 1000;

type Status = { state: 'idle' | 'sending' | 'sent' } | { state: 'error'; message: string };

/**
 * A short feedback form in the footer. It sends only what the person types here (plus which page they were on)
 * to /api/feedback, where the owner reads it. An email is optional and only for a reply.
 */
export function Feedback({ page }: { page: string }) {
  const [kind, setKind] = useState('idea');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [website, setWebsite] = useState('');
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const openedAt = useRef(0);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (status.state === 'sending') return;
    setStatus({ state: 'sending' });
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind, message, contact, page, website, ms: Date.now() - openedAt.current }),
      });
      const body = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (r.ok && body.ok) {
        setStatus({ state: 'sent' });
        setMessage('');
        setContact('');
        track({ event: 'feedback' });
      } else setStatus({ state: 'error', message: body.error ?? 'Couldn’t send that just now. Please try again later.' });
    } catch {
      setStatus({ state: 'error', message: 'Couldn’t reach the site. Check your connection and try again.' });
    }
  }

  return (
    <details className="fb" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open && !openedAt.current) openedAt.current = Date.now(); }}>
      <summary>Send feedback</summary>
      {status.state === 'sent' ? (
        <p className="fb-done" role="status">
          Thanks, that was sent. <button className="linkish" onClick={() => setStatus({ state: 'idle' })}>Send another</button>
        </p>
      ) : (
        <form onSubmit={send}>
          <label>
            What’s it about?
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>
            Your message
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={MAX} required minLength={3} />
            <small>{message.length}/{MAX}. Please don’t include card numbers or account details.</small>
          </label>
          <label>
            Email, only if you’d like a reply (optional)
            <input type="email" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={200} autoComplete="email" />
          </label>
          {/* Hidden from people; bots that fill in every field get dropped. */}
          <label className="fb-hp" aria-hidden="true">
            Website
            <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
          {status.state === 'error' && <p className="err" role="alert">{status.message}</p>}
          <p>
            <button className="btn" type="submit" disabled={status.state === 'sending'}>{status.state === 'sending' ? 'Sending…' : 'Send'}</button>
          </p>
          <p className="note">Goes only to the app’s owner.</p>
        </form>
      )}
    </details>
  );
}
