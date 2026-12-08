import { boardKeys, roleCompanyKey } from './listing';
import { actionTypes, statusKeys, type Application, type ApplicationEvent, type TrackerDatabase } from '../db';
import { canonicalizeUrl } from './capture';
import { localDate, validDate } from './dates';

interface Backup {
  version: 1;
  applications: Application[];
  events: ApplicationEvent[];
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function strings(value: unknown, keys: string[]): boolean {
  return record(value) && keys.every((key) => typeof value[key] === 'string');
}

function dateTime(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function webUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    canonicalizeUrl(value);
    return true;
  } catch {
    return false;
  }
}

function application(value: unknown): value is Application {
  return record(value) &&
    strings(value, ['id', 'title', 'company', 'companyKey', 'notes']) &&
    value.source === 'manual' && value.confidence === 'confirmed' &&
    statusKeys.some((status) => status === value.status) &&
    dateTime(value.appliedAt) && dateTime(value.lastActivityAt) &&
    (value.capturedAt === undefined || dateTime(value.capturedAt)) &&
    (value.appliedOn === undefined || typeof value.appliedOn === 'string' && validDate(value.appliedOn)) &&
    ['location', 'workMode', 'resumeVersion'].every((key) => value[key] === undefined || typeof value[key] === 'string') &&
    (value.nextActionAt === undefined || dateTime(value.nextActionAt) && actionTypes.some((type) => type === value.nextActionType)) &&
    typeof value.followUpCount === 'number' && typeof value.isThirdParty === 'boolean' && typeof value.archived === 'boolean' &&
    [value.tags, value.recruiterIds].every((items) => Array.isArray(items) && items.every((item) => typeof item === 'string')) &&
    Array.isArray(value.canonicalUrls) && value.canonicalUrls.length > 0 && value.canonicalUrls.every(webUrl) &&
    Array.isArray(value.boards) && value.boards.length > 0 && value.boards.every((board: unknown) =>
      record(board) && typeof board.name === 'string' && webUrl(board.url) && dateTime(board.appliedAt) && (board.jobId === undefined || typeof board.jobId === 'string'));
}

function event(value: unknown): value is ApplicationEvent {
  if (!record(value) || !strings(value, ['id', 'applicationId']) ||
    !dateTime(value.at) || (value.source !== 'manual' && !(value.source === 'automation' && value.type === 'status_changed')) || !record(value.payload)) return false;
  const { from, to, url } = value.payload;
  switch (value.type) {
    case 'captured': return webUrl(url);
    case 'details_updated': return Object.keys(value.payload).length === 0;
    case 'status_changed': return statusKeys.some((status) => status === from) &&
      statusKeys.some((status) => status === to);
    default: return false;
  }
}

export function parseBackup(text: string): Backup {
  const parsed: unknown = JSON.parse(text);
  if (!record(parsed) || parsed.version !== 1 || !Array.isArray(parsed.applications) ||
    !parsed.applications.every(application) || !Array.isArray(parsed.events) || !parsed.events.every(event)) {
    throw new Error('Choose a valid Job Application Tracker JSON backup.');
  }
  const ids = new Set(parsed.applications.map(({ id }) => id));
  if (ids.size !== parsed.applications.length ||
    new Set(parsed.events.map(({ id }) => id)).size !== parsed.events.length ||
    parsed.events.some(({ applicationId }) => !ids.has(applicationId))) {
    throw new Error('The backup contains duplicate or missing record IDs.');
  }
  return { version: 1, applications: parsed.applications, events: parsed.events };
}

function withoutMail(item: Application): Application {
  const copy = { ...item };
  delete copy.mailThread;
  delete copy.mailActivity;
  delete copy.interviewRounds;
  return copy;
}

export async function createBackup(db: TrackerDatabase): Promise<Backup> {
  return db.transaction('r', db.applications, db.events, async () => ({
    version: 1,
    applications: (await db.applications.toArray()).map(withoutMail),
    events: await db.events.toArray(),
  }));
}

export async function restoreBackup(db: TrackerDatabase, text: string): Promise<number> {
  const backup = parseBackup(text);
  return db.transaction('rw', db.applications, db.events, async () => {
    const accepted = new Set<string>();
    for (const item of backup.applications) {
      const exists = await db.applications.get(item.id);
      const listingKeys = boardKeys(item.boards);
      const sameListing = listingKeys.length ? await db.applications.where('listingKeys').anyOf(listingKeys).first() : undefined;
      const samePage = await db.applications.where('canonicalUrls').anyOf(item.canonicalUrls)
        .filter((record) => !listingKeys.length || !record.listingKeys?.length).first();
      if (exists || sameListing || samePage) continue;
      await db.applications.add({ ...withoutMail(item), roleKey: roleCompanyKey(item.title, item.company), listingKeys });
      accepted.add(item.id);
    }
    const events = backup.events.filter((item) => accepted.has(item.applicationId));
    if (events.length) await db.events.bulkAdd(events);
    return accepted.size;
  });
}

export function appliedDate(application: Application): string {
  return application.appliedOn ?? localDate(new Date(application.appliedAt));
}

export function applicationsCsv(applications: Application[]): string {
  const quote = (value = '') => {
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const header = ['Role', 'Company', 'Applied on', 'Status', 'Source', 'URL', 'Location', 'Work mode', 'Résumé version', 'Notes', 'Next action', 'Due at'];
  return [
    header,
    ...applications.map((item) => [
      item.title, item.company, appliedDate(item), item.status, item.boards[0]?.name,
      item.boards[0]?.url, item.location, item.workMode, item.resumeVersion, item.notes,
      item.nextActionType, item.nextActionAt,
    ]),
  ].map((row) => row.map(quote).join(',')).join('\r\n');
}
