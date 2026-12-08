import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { capturePage } from '../src/core/capture';
import { TrackerDatabase } from '../src/db';

test('persists an application and its event without duplicating repeated captures', async () => {
  const database = new TrackerDatabase('capture-test');
  try {
    const [first, second] = await Promise.all([
      capturePage(database, { url: 'https://example.com/jobs/123/?utm_source=board', title: 'Engineer' }),
      capturePage(database, { url: 'https://example.com/jobs/123#details', title: 'Engineer' }),
    ]);
    expect(first.application.id).toBe(second.application.id);
    expect([first.created, second.created].filter(Boolean)).toHaveLength(1);
    expect(await database.applications.get(first.application.id)).toMatchObject({
      title: 'Engineer',
      canonicalUrls: ['https://example.com/jobs/123'],
      confidence: 'confirmed',
    });
    expect(await database.events.where('applicationId').equals(first.application.id).count()).toBe(1);
  } finally {
    await database.delete();
  }
});
