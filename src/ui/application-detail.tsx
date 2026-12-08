import { MailPanel } from './mail-panel';
import { SourceIcon } from './source-icon';
import { liveQuery } from 'dexie';
import { useEffect, useState, type FormEvent } from 'react';
import type { SaveResponse } from '../background';
import { appliedDate } from '../core/backup';
import { localDate } from '../core/dates';
import type { Details } from '../core/details';
import { actionTypes, db, statuses, statusKeys, type ActionType, type Application, type ApplicationEvent, type Status } from '../db';

export function statusLabel(status: Status): string {
  return statuses[statusKeys.indexOf(status)];
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function formatTime(value: string): string {
  return dateTime.format(new Date(value));
}

function localTimeInput(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  return localDate(date) + 'T' + date.toTimeString().slice(0, 5);
}

function eventLabel(event: ApplicationEvent): string {
  if (event.type === 'captured') return 'Application saved';
  if (event.type === 'status_changed' && event.payload.to) return 'Status changed to ' + statusLabel(event.payload.to);
  return 'Details updated';
}

export function ApplicationDetail({ item, back }: { item: Application; back: () => void }) {
  const [events, setEvents] = useState<ApplicationEvent[]>([]);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const subscription = liveQuery(() => db.events.where('applicationId').equals(item.id).sortBy('at'))
      .subscribe({ next: (timeline) => setEvents(timeline.reverse()), error: () => setFeedback('Could not load the timeline.') });
    return () => subscription.unsubscribe();
  }, [item.id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? '').trim();
    const due = field('nextActionAt');
    const details: Details = {
      title: field('title'), company: field('company'), appliedOn: field('appliedOn'),
      status: field('status') as Status, location: field('location'), workMode: field('workMode'),
      resumeVersion: field('resumeVersion'), notes: field('notes'),
      nextActionAt: due ? new Date(due).toISOString() : undefined,
      nextActionType: (field('nextActionType') || undefined) as ActionType | undefined,
    };
    setBusy(true);
    try {
      const result: SaveResponse = await chrome.runtime.sendMessage({ type: 'UPDATE_DETAILS', id: item.id, details });
      setFeedback(result.ok ? 'Changes saved.' : result.error);
    } catch {
      setFeedback('Could not save changes.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!globalThis.confirm('Delete this application and its timeline from the tracker?')) return;
    setBusy(true);
    try {
      const result: SaveResponse = await chrome.runtime.sendMessage({ type: 'DELETE_APPLICATION', id: item.id });
      if (result.ok) back();
      else setFeedback(result.error);
    } catch {
      setFeedback('Could not delete this application.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="secondary back" onClick={back}>← Back to tracker</button>
      <h1>{item.title}</h1>
      <ul className="applications">
        {item.boards.map((board) => <li key={board.url}>
          <SourceIcon url={board.url} />{' '}
          <a href={board.url} target="_blank" rel="noreferrer">{board.name}</a>
          {board.jobId && <small>Job ID {board.jobId}</small>}
        </li>)}
      </ul>
      <p className="muted">Captured {formatTime(item.capturedAt ?? item.appliedAt)}</p>
      <form onSubmit={(event) => void save(event)} className="fields">
        <label>Role<input name="title" defaultValue={item.title} required maxLength={300} /></label>
        <label>Company<input name="company" defaultValue={item.company} required maxLength={300} /></label>
        <div className="two-columns">
          <label>Applied on<input name="appliedOn" type="date" defaultValue={appliedDate(item)} required /></label>
          <label>Status<select name="status" defaultValue={item.status}>{statusKeys.map((key) =>
            <option value={key} key={key}>{statusLabel(key)}</option>)}</select></label>
        </div>
        <label>Location<input name="location" defaultValue={item.location} maxLength={300} /></label>
        <label>Work mode<input name="workMode" defaultValue={item.workMode} maxLength={100} placeholder="Remote, hybrid, or on-site" /></label>
        <label>Résumé version<input name="resumeVersion" defaultValue={item.resumeVersion} maxLength={200} /></label>
        <label>Notes<textarea name="notes" defaultValue={item.notes} rows={4} /></label>
        <div className="two-columns">
          <label>Next action<select name="nextActionType" defaultValue={item.nextActionType ?? ''}>
            <option value="">None</option>
            {actionTypes.map((type) => <option key={type}>{type}</option>)}
          </select></label>
          <label>Due<input name="nextActionAt" type="datetime-local" defaultValue={localTimeInput(item.nextActionAt)} /></label>
        </div>
        <button disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        {feedback && <p role="status">{feedback}</p>}
      </form>
      <MailPanel item={item} />
      <h2>Timeline</h2>
      <ul className="applications">{events.map((event) =>
        <li key={event.id}>{eventLabel(event)}<small>{formatTime(event.at)}</small></li>)}</ul>
      <button className="secondary danger" disabled={busy} onClick={() => void remove()}>Delete application</button>
    </>
  );
}
