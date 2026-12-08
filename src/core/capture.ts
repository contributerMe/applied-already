import type { Application, TrackerDatabase } from '../db';
import { localDate } from './dates';
import type { JobMetadata } from './metadata';
import { boardKeys, jobUrl, listingId, platform, roleCompanyKey } from './listing';

export function canonicalizeUrl(rawUrl: string): string {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Open a web page to track an application.');
  }
  url.hash = '';
  url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  for (const name of [...url.searchParams.keys()]) {
    const key = name.toLowerCase();
    if (key.startsWith('utm_') || ['refid', 'trackingid', 'trk'].includes(key)) {
      url.searchParams.delete(name);
    }
  }
  url.searchParams.sort();
  return url.href;
}

export type JobPage = JobMetadata & { url: string };

function identify(page: JobPage) {
  const url = canonicalizeUrl(jobUrl(page.url));
  const source = platform(url);
  const jobId = listingId(url) ?? page.jobId;
  const company = page.company?.trim() || source;
  const title = page.title?.trim() || company;
  const roleKey = roleCompanyKey(title, company);
  const reliableRole = Boolean(page.title?.trim() && page.company?.trim() && company !== source);
  return { url, source, jobId, company, title, roleKey, reliableRole };
}

export async function checkPage(database: TrackerDatabase, page: JobPage) {
  const job = identify(page);
  const idKey = JSON.stringify([job.source, job.jobId]);
  const byId = job.jobId ? await database.applications.where('listingKeys').equals(idKey).first() : undefined;
  const byUrl = await database.applications.where('canonicalUrls').equals(job.url).filter((item) =>
    !job.jobId || !item.listingKeys?.length || item.listingKeys.includes(idKey),
  ).first();
  const sameRole = job.reliableRole
    ? await database.applications.where('roleKey').equals(job.roleKey).reverse().limit(10).toArray()
    : [];
  const exact = byId ?? byUrl ?? (!job.jobId ? sameRole[0] : undefined);
  return { exact, possible: sameRole.filter((item) => item.id !== exact?.id) };
}

export async function capturePage(
  database: TrackerDatabase,
  page: JobPage,
): Promise<{ application: Application; created: boolean }> {
  const job = identify(page);
  return database.transaction('rw', database.applications, database.events, async () => {
    const { exact } = await checkPage(database, page);
    const now = new Date().toISOString();
    const board = { name: job.source, url: job.url, jobId: job.jobId, appliedAt: now };
    if (exact) {
      const newUrl = !exact.canonicalUrls.includes(job.url);
      if (newUrl || (job.jobId && !exact.listingKeys?.includes(JSON.stringify([job.source, job.jobId])))) {
        exact.boards = [...exact.boards.filter((item) => item.url !== job.url), board];
        exact.canonicalUrls = [...new Set([...exact.canonicalUrls, job.url])];
        exact.listingKeys = boardKeys(exact.boards);
        await database.applications.put(exact);
      }
      return { application: exact, created: false };
    }

    const application: Application = {
      id: crypto.randomUUID(),
      title: job.title,
      company: job.company,
      companyKey: job.company.toLowerCase(),
      roleKey: job.roleKey,
      listingKeys: boardKeys([board]),
      location: page.location,
      workMode: page.workMode,
      boards: [board],
      canonicalUrls: [job.url],
      source: 'manual',
      confidence: 'confirmed',
      status: 'applied',
      appliedAt: now,
      appliedOn: localDate(new Date(now)),
      capturedAt: now,
      lastActivityAt: now,
      followUpCount: 0,
      recruiterIds: [],
      isThirdParty: false,
      tags: [],
      notes: '',
      archived: false,
    };
    await database.applications.add(application);
    await database.events.add({
      id: crypto.randomUUID(),
      applicationId: application.id,
      type: 'captured',
      at: now,
      payload: { url: job.url },
      source: 'manual',
    });
    return { application, created: true };
  });
}
