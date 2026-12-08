import { roleCompanyKey } from './listing';
import { actionTypes, statusKeys, type Application, type TrackerDatabase } from '../db';
import { validDate } from './dates';

export type Details = Pick<Application, 'title' | 'company' | 'appliedOn' | 'status' |
  'location' | 'workMode' | 'notes' | 'resumeVersion' | 'nextActionAt' | 'nextActionType'>;

export async function updateDetails(db: TrackerDatabase, id: string, details: Details) {
  const { title, company, appliedOn, status, location, workMode, notes, resumeVersion, nextActionAt, nextActionType } = details;
  if (!title.trim() || !company.trim() || !appliedOn || !validDate(appliedOn) || !statusKeys.includes(status)) {
    throw new Error('Enter a role, company, application date, and status.');
  }
  if (Boolean(nextActionAt) !== Boolean(nextActionType) ||
    (nextActionAt && (!Number.isFinite(Date.parse(nextActionAt)) || !nextActionType || !actionTypes.includes(nextActionType)))) {
    throw new Error('Choose a valid next action and date.');
  }
  await db.transaction('rw', db.applications, db.events, async () => {
    const current = await db.applications.get(id);
    if (!current) throw new Error('This application no longer exists.');
    const now = new Date().toISOString();
    await db.applications.update(id, {
      title: title.trim(), company: company.trim(), companyKey: company.trim().toLowerCase(),
      roleKey: roleCompanyKey(title, company),
      appliedOn, status, location, workMode, notes, resumeVersion,
      nextActionAt: nextActionAt || undefined, nextActionType: nextActionAt ? nextActionType : undefined,
      lastActivityAt: now,
    });
    await db.events.add({
      id: crypto.randomUUID(), applicationId: id, at: now, source: 'manual',
      type: current.status === status ? 'details_updated' : 'status_changed',
      payload: current.status === status ? {} : { from: current.status, to: status },
    });
  });
}


export async function deleteApplication(db: TrackerDatabase, id: string) {
  await db.transaction('rw', db.applications, db.events, async () => {
    await db.events.where('applicationId').equals(id).delete();
    await db.applications.delete(id);
  });
}
