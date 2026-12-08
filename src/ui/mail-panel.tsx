import { useState, type FormEvent } from 'react';
import type { MailResponse } from '../background';
import type { ThreadResult } from '../background/gmail';
import type { Application } from '../db';

export function MailPanel({ item }: { item: Application }) {
  const [query, setQuery] = useState(item.company);
  const [results, setResults] = useState<ThreadResult[]>();
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const configured = Boolean(chrome.runtime.getManifest().oauth2);

  async function run(type: string, extra = {}) {
    setBusy(true);
    setFeedback('');
    try {
      if (type === 'SEARCH_GMAIL' && !await chrome.permissions.request({ origins: ['https://gmail.googleapis.com/*'] })) {
        setFeedback('Gmail access was declined.');
        return;
      }
      const result: MailResponse = await chrome.runtime.sendMessage({ type, id: item.id, ...extra });
      if (!result.ok) setFeedback(result.error);
      else if (type === 'SEARCH_GMAIL') setResults(result.threads ?? []);
      else {
        setResults(undefined);
        setFeedback(type === 'UNLINK_GMAIL' ? 'Thread unlinked and local email details removed.' : 'Gmail activity updated.');
      }
    } catch {
      setFeedback('Could not complete the Gmail action.');
    } finally {
      setBusy(false);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResults(undefined);
    void run('SEARCH_GMAIL', { query });
  }

  return (
    <section>
      <h2>Gmail activity</h2>
      {!configured && !item.mailThread && <p>Gmail is unavailable in this build. See the project README to set up read-only access.</p>}
      {configured && !item.mailThread && (
        <form className="fields" onSubmit={search}>
          <label>Search Gmail to link a thread
            <input value={query} maxLength={300} required onChange={(event) => setQuery(event.target.value)} />
          </label>
          <button className="secondary" disabled={busy}>Search Gmail</button>
        </form>
      )}
      {results?.length === 0 && <p>No matching Gmail threads.</p>}
      {!!results?.length && <ul className="applications">{results.map((thread) =>
        <li key={thread.id}>
          <strong>{thread.subject}</strong>
          <small>{thread.snippet}</small>
          <button className="secondary" disabled={busy} onClick={() => void run('LINK_GMAIL', { threadId: thread.id })}>Link this thread</button>
        </li>)}</ul>}
      {item.mailThread && (
        <>
          <p>Linked to {item.mailThread.account}</p>
          <div className="two-columns">
            <button className="secondary" disabled={busy || !configured} onClick={() => void run('SYNC_GMAIL')}>Sync now</button>
            <button className="secondary" disabled={busy} onClick={() => void run('UNLINK_GMAIL')}>Unlink thread</button>
          </div>
          {!!item.interviewRounds?.length && <>
            <h2>Interview rounds</h2>
            <ul className="applications">{item.interviewRounds.map((round) => (
              <li key={round.messageId}><strong>Round {round.number} · {round.title}</strong>
                <small>{new Date(round.at).toLocaleString()}</small><p>{round.description}</p></li>
            ))}</ul>
          </>}
          <ul className="applications">{item.mailActivity?.map((message) => (
            <li key={message.id}>
              <strong>{message.subject}</strong>
              <small>{message.direction === 'sent' ? 'Sent' : 'Received'} · {new Date(message.at).toLocaleString()}</small>
              <p>{message.snippet}</p>
            </li>
          ))}</ul>
        </>
      )}
      {feedback && <p role="status">{feedback}</p>}
    </section>
  );
}
