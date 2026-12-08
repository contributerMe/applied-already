import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { CaptureResponse, CheckResponse } from '../background';
import { appliedDate } from '../core/backup';
import type { Application } from '../db';
import { statusLabel } from './application-detail';
import { SourceIcon } from './source-icon';
import './styles.css';

function Match({ item }: { item: Application }) {
  const board = item.boards[0];
  return (
    <li>
      <SourceIcon url={board.url} />{' '}
      <a href={board.url} target="_blank" rel="noreferrer">{item.title}</a>
      <small>{item.company} · {statusLabel(item.status)} · {appliedDate(item)}</small>
      {board.jobId && <small>Job ID {board.jobId}</small>}
    </li>
  );
}

function Popup() {
  const [check, setCheck] = useState<Extract<CheckResponse, { ok: true }>>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');

  async function inspect(edits?: { url: string; title: string; company: string }) {
    setLoading(true);
    setMessage('');
    try {
      const result: CheckResponse = await chrome.runtime.sendMessage({ type: 'CHECK_CURRENT_PAGE', edits });
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      setCheck(result);
      setTitle(result.page.title ?? '');
      setCompany(result.page.company ?? '');
    } catch {
      setMessage('Could not check this page.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void inspect(); }, []);
  const edits = check && { url: check.page.url, title, company };
  const changed = check && (title !== (check.page.title ?? '') || company !== (check.page.company ?? ''));

  async function track() {
    setBusy(true);
    let feedback: string;
    try {
      const result: CaptureResponse = await chrome.runtime.sendMessage({ type: 'TRACK_CURRENT_PAGE', edits });
      if (result.ok) await inspect(edits);
      feedback = result.ok ? (result.created ? 'Application saved.' : 'This application is already tracked.') : result.error;
    } catch {
      feedback = 'Could not save this page. Try again.';
    } finally {
      setBusy(false);
    }
    setMessage(feedback);
  }

  async function openPanel() {
    try {
      const window = await chrome.windows.getCurrent();
      if (window.id === undefined) throw new Error();
      await chrome.sidePanel.open({ windowId: window.id });
      globalThis.close();
    } catch {
      setMessage('Could not open the side panel.');
    }
  }

  return (
    <main className="popup">
      <h1>Job Application Tracker</h1>
      {loading && <p role="status">Checking this listing…</p>}
      {check && (
        <>
          <div className="fields">
            <label>Role<input value={title} maxLength={300} onChange={(event) => setTitle(event.target.value)} /></label>
            <label>Company<input value={company} maxLength={300} onChange={(event) => setCompany(event.target.value)} placeholder="Enter company to check by role" /></label>
          </div>
          {changed && <button disabled={loading || busy} onClick={() => void inspect(edits)}>Check edited details</button>}
          {!changed && check.exact && <section><strong>Already tracked</strong><ul className="applications"><Match item={check.exact} /></ul></section>}
          {!changed && check.possible.length > 0 && (
            <section><strong>Possible previous applications</strong><ul className="applications">
              {check.possible.map((item) => <Match key={item.id} item={item} />)}
            </ul></section>
          )}
          {!changed && !check.exact && <button onClick={() => void track()} disabled={busy || loading}>
            {busy ? 'Saving…' : check.possible.length ? 'Track as a separate opening' : 'Track this page'}
          </button>}
        </>
      )}
      <button className="secondary" onClick={() => void openPanel()}>Open side panel</button>
      {message && <p role="status">{message}</p>}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Popup />);
