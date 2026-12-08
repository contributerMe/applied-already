import { SourceIcon } from './source-icon';
import { liveQuery } from 'dexie';
import { useEffect, useState, type ChangeEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { SaveResponse } from '../background';
import { applicationsCsv, appliedDate, createBackup } from '../core/backup';
import { localDate } from '../core/dates';
import { db, statusKeys, type Application } from '../db';
import { ApplicationDetail, formatTime, statusLabel } from './application-detail';
import './styles.css';

function download(text: string, format: 'json' | 'csv') {
  const url = URL.createObjectURL(new Blob([text], { type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'applications-' + localDate() + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function BackupControls({ applications }: { applications: Application[] }) {
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  async function exportJson() {
    try {
      download(JSON.stringify(await createBackup(db), null, 2), 'json');
    } catch {
      setFeedback('Could not export the backup.');
    }
  }

  async function restore(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const result: SaveResponse = await chrome.runtime.sendMessage({ type: 'RESTORE_BACKUP', text: await file.text() });
      setFeedback(result.ok ? 'Applications restored: ' + result.imported + '.' : result.error);
    } catch {
      setFeedback('Could not restore this backup.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Backups</h1>
      <div className="fields">
        <button onClick={() => void exportJson()}>Download JSON backup</button>
        <button className="secondary" onClick={() => download(applicationsCsv(applications), 'csv')}>Export CSV</button>
        <label>Restore missing applications from JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={(event) => void restore(event)} /></label>
      </div>
      {feedback && <p role="status">{feedback}</p>}
    </>
  );
}

function ApplicationList({ items, open, actions = false }: {
  items: Application[]; open: (id: string) => void; actions?: boolean;
}) {
  return (
    <ul className="applications">
      {items.map((item) => (
        <li key={item.id}>
          <span className="source-icons">{item.boards.map((board) => <SourceIcon key={board.url} url={board.url} />)}</span>{' '}
          <button className="record-link" onClick={() => open(item.id)}>{item.title}</button>
          <small>{item.company} · {statusLabel(item.status)} · {appliedDate(item)}</small>
          {actions && item.nextActionAt && <small>{item.nextActionType} · {formatTime(item.nextActionAt)}</small>}
        </li>
      ))}
    </ul>
  );
}

function SidePanel() {
  const [applications, setApplications] = useState<Application[]>();
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [view, setView] = useState<'Applications' | 'Today' | 'Backups'>('Applications');
  const [selected, setSelected] = useState<string>();

  useEffect(() => {
    const subscription = liveQuery(() => db.applications.orderBy('appliedAt').reverse().toArray())
      .subscribe({ next: setApplications, error: () => setError(true) });
    return () => subscription.unsubscribe();
  }, []);

  const current = applications?.find(({ id }) => id === selected);
  if (current) return <main><ApplicationDetail key={current.id} item={current} back={() => setSelected(undefined)} /></main>;

  const items = applications ?? [];
  const sources = [...new Set(items.flatMap((item) => item.boards.map((board) => board.name)))].sort();
  const term = query.trim().toLowerCase();
  const visible = items.filter((item) => {
    const date = appliedDate(item);
    return (item.title.toLowerCase().includes(term) || item.company.toLowerCase().includes(term)) &&
      (!status || item.status === status) && (!source || item.boards.some((board) => board.name === source)) &&
      (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }).sort((a, b) => appliedDate(b).localeCompare(appliedDate(a)));

  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  const actions = items.filter((item) => item.nextActionAt && !item.archived &&
    !['offer', 'rejected', 'withdrawn', 'ghosted'].includes(item.status))
    .sort((a, b) => Date.parse(a.nextActionAt!) - Date.parse(b.nextActionAt!));
  const due = actions.filter((item) => Date.parse(item.nextActionAt!) < tomorrow.getTime());
  const upcoming = actions.filter((item) => Date.parse(item.nextActionAt!) >= tomorrow.getTime());

  return (
    <main>
      <nav aria-label="Tracker views">{(['Applications', 'Today', 'Backups'] as const).map((name) =>
        <button key={name} className={view === name ? '' : 'secondary'} aria-pressed={view === name}
          onClick={() => setView(name)}>{name}</button>)}</nav>
      {error && <p role="alert">Could not read saved applications.</p>}
      {!error && !applications && <p>Loading applications…</p>}
      {applications && view === 'Applications' && (
        <>
          <h1>Applications</h1>
          {items.length === 0 ? <p>Use “Track this page” from the extension popup to save your first application.</p> : (
            <>
              <div className="fields">
                <label>Search<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Role or company" /></label>
                <div className="two-columns">
                  <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}>
                    <option value="">All statuses</option>
                    {statusKeys.map((key) => <option key={key} value={key}>{statusLabel(key)}</option>)}
                  </select></label>
                  <label>Source<select value={source} onChange={(event) => setSource(event.target.value)}>
                    <option value="">All sources</option>
                    {sources.map((name) => <option key={name}>{name}</option>)}
                  </select></label>
                </div>
                <div className="two-columns">
                  <label>From<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
                  <label>Through<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
                </div>
              </div>
              {visible.length ? <ApplicationList items={visible} open={setSelected} /> : <p>No applications match these filters.</p>}
            </>
          )}
        </>
      )}
      {applications && view === 'Today' && (
        <>
          <h1>Today</h1>
          <h2>Due and overdue</h2>
          {due.length ? <ApplicationList items={due} open={setSelected} actions /> : <p>No actions due today.</p>}
          <h2>Upcoming</h2>
          {upcoming.length ? <ApplicationList items={upcoming} open={setSelected} actions /> : <p>No upcoming actions.</p>}
        </>
      )}
      {applications && view === 'Backups' && <BackupControls applications={items} />}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<SidePanel />);
