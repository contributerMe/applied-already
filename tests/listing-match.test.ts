import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { capturePage, checkPage } from '../src/core/capture';
import { deleteApplication } from '../src/core/details';
import { TrackerDatabase } from '../src/db';

test('matches board IDs, warns across boards, falls back to role and company, and removes deleted matches', async () => {
  const database = new TrackerDatabase('listing-match');
  const original = { title: 'Data Engineer', company: 'Example', url: 'https://www.linkedin.com/jobs/view/123' };
  try {
    const { application } = await capturePage(database, original);
    const search = { ...original, title: 'Jobs search', url: 'https://in.linkedin.com/jobs/search/?currentJobId=123' };
    expect((await capturePage(database, search)).created).toBe(false);
    const sameIdDifferentBoard = { ...original, url: 'https://wellfound.com/jobs/123-data-engineer' };
    const otherBoard = await checkPage(database, sameIdDifferentBoard);
    expect(otherBoard.exact).toBeUndefined();
    expect(otherBoard.possible.map((item) => item.id)).toEqual([application.id]);
    const sameRoleNoId = { title: '  DATA  engineer ', company: 'example', url: 'https://example.com/careers/data' };
    expect((await capturePage(database, sameRoleNoId)).application.id).toBe(application.id);
    expect(await database.applications.count()).toBe(1);
    const separate = { ...original, url: 'https://www.linkedin.com/jobs/view/789' };
    expect((await capturePage(database, separate)).created).toBe(true);
    await deleteApplication(database, application.id);
    expect((await checkPage(database, search)).exact).toBeUndefined();
    expect(await database.events.where('applicationId').equals(application.id).count()).toBe(0);
  } finally {
    await database.delete();
  }
});
