import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { createBackup, restoreBackup } from '../src/core/backup';
import { capturePage } from '../src/core/capture';
import { updateDetails } from '../src/core/details';
import { TrackerDatabase } from '../src/db';

test('edits and restores a backdated application without replacing local data', async () => {
  const source = new TrackerDatabase('details-source');
  const recipient = new TrackerDatabase('details-recipient');
  try {
    const { application } = await capturePage(source, {
      url: 'https://example.com/jobs/engineer',
      title: 'Engineer',
      company: 'Example Labs',
    });
    await updateDetails(source, application.id, {
      title: application.title, company: application.company, appliedOn: '2025-09-07',
      status: 'interview', notes: 'Sent résumé v2', nextActionType: 'Interview',
      nextActionAt: '2025-09-15T08:00:00.000Z',
    });
    const backup = JSON.stringify(await createBackup(source));
    await expect(restoreBackup(recipient, backup)).resolves.toBe(1);
    await expect(restoreBackup(recipient, backup)).resolves.toBe(0);
    await expect(recipient.applications.get(application.id)).resolves.toMatchObject({
      company: 'Example Labs', status: 'interview', appliedOn: '2025-09-07',
      capturedAt: application.capturedAt, nextActionType: 'Interview',
    });
    expect(await recipient.events.count()).toBe(2);
  } finally {
    await source.delete();
    await recipient.delete();
  }
});
