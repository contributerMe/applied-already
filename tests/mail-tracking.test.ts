import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { createBackup, parseBackup } from '../src/core/backup';
import { capturePage } from '../src/core/capture';
import { updateDetails } from '../src/core/details';
import { reconcileApplication, type MailActivity } from '../src/core/mail-tracking';
import { TrackerDatabase } from '../src/db';

test('uses the 30-day threshold, ignores receipts and sent mail, and recovers on an interview reply', async () => {
  const database = new TrackerDatabase('mail-test');
  const thread = { id: 'abc', account: 'owner@example.com' };
  try {
    const { application: { id } } = await capturePage(database, { url: 'https://example.com/job/1' });
    await database.applications.update(id, { appliedOn: '2026-01-01', mailThread: thread });
    const receipt: MailActivity = { id: 'receipt', at: '2026-01-02T15:00:00Z', direction: 'received', subject: 'Thank you for applying', snippet: '' };
    const sent: MailActivity = { ...receipt, id: 'sent', direction: 'sent', subject: 'Checking on my application' };
    await reconcileApplication(database, id, [receipt, sent], thread, new Date(2026, 0, 30));
    expect((await database.applications.get(id))?.status).toBe('applied');
    await reconcileApplication(database, id, undefined, undefined, new Date(2026, 1, 1));
    expect((await database.applications.get(id))?.status).toBe('applied');
    await reconcileApplication(database, id, [receipt, sent], thread, new Date(2026, 0, 31));
    expect((await database.applications.get(id))?.status).toBe('ghosted');
    const interview: MailActivity = {
      id: 'interview', at: '2026-02-02T13:30:00Z', direction: 'received',
      subject: 'First round interview', snippet: 'Technical discussion with the engineering team.',
    };
    await reconcileApplication(database, id, [receipt, sent, interview, sent], thread, new Date(2026, 1, 2));
    expect((await database.applications.get(id))?.status).toBe('interview');
    expect((await database.applications.get(id))?.interviewRounds?.[0]).toMatchObject({ number: 1, description: interview.snippet });
    await updateDetails(database, id, { appliedOn: '2026-01-01', title: 'Engineer', company: 'Example', status: 'withdrawn', notes: '' });
    await reconcileApplication(database, id, [interview], thread);
    expect((await database.applications.get(id))?.status).toBe('withdrawn');
    const backup = parseBackup(JSON.stringify(await createBackup(database)));
    expect(backup.applications[0].mailThread).toBeUndefined();
    expect(backup.events.filter((event) => event.source === 'automation')).toHaveLength(2);
  } finally {
    await database.delete();
  }
});
