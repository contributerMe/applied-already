export interface JobMetadata {
  title?: string;
  jobId?: string;
  company?: string;
  location?: string;
  workMode?: string;
}

// Chrome serializes this function for execution in the current tab.
export function extractJobMetadata(): JobMetadata {
  function object(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
  }

  function text(value: unknown): string | undefined {
    return typeof value === 'string' ? value.trim().slice(0, 300) || undefined : undefined;
  }

  function postings(value: unknown): Record<string, unknown>[] {
    const node = object(value);
    const types = [node['@type']].flat();
    if (types.some((type) => typeof type === 'string' && /(^|\/)JobPosting$/.test(type))) return [node];
    const children = Array.isArray(value) ? value : node['@graph'];
    return Array.isArray(children) ? children.flatMap(postings) : [];
  }

  const jobs = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((script) => {
    try {
      return postings(JSON.parse(script.textContent || 'null'));
    } catch {
      return [];
    }
  });
  const page = new URL(location.href);
  const selectedId = page.searchParams.get('currentJobId') || page.pathname.match(/(?:\/|-)(\d+)\/?$/)?.[1];
  const isSearch = /\/(?:search|collections)(?:\/|$)/.test(page.pathname);
  const identifier = (job: Record<string, unknown>) => {
    const value = object(job.identifier).value ?? job.identifier;
    return typeof value === 'number' ? String(value) : text(value);
  };
  const matching = selectedId ? jobs.find((job) =>
    identifier(job) === selectedId ||
    text(job.url)?.match(/(?:\/|-)(\d+)\/?(?:[?#]|$)/)?.[1] === selectedId) : undefined;
  const job = matching ?? (!isSearch && jobs.length === 1 ? jobs[0] : undefined);
  const titleLink = selectedId ? [...document.querySelectorAll<HTMLAnchorElement>('h1 a[href], h2 a[href]')]
    .find((link) => /\/jobs\/view\//.test(link.pathname) && link.pathname.split('/').filter(Boolean).at(-1)?.split('-').at(-1) === selectedId) : undefined;
  const linkedIn = page.hostname === 'linkedin.com' || page.hostname.endsWith('.linkedin.com');
  const linkedinDetails = linkedIn ? document.querySelector('.job-details-jobs-unified-top-card__container--two-pane, .job-details-jobs-unified-top-card__content') : null;
  const heading = text(titleLink?.textContent) || text(linkedinDetails?.querySelector('h1')?.textContent);
  const fallbackHeading = !isSearch ? text(document.querySelector('main h1, h1')?.textContent) : undefined;
  const company = text(linkedinDetails?.querySelector('.job-details-jobs-unified-top-card__company-name')?.textContent);
  if (!job) return { title: heading || fallbackHeading, company };
  const place = Array.isArray(job.jobLocation) ? job.jobLocation[0] : job.jobLocation;
  const address = object(object(place).address);
  return {
    title: heading || text(job.title) || text(job.name) || fallbackHeading,
    company: company || text(object(job.hiringOrganization).name),
    jobId: identifier(job),
    location: [text(address.addressLocality), text(address.addressRegion), text(address.addressCountry)].filter(Boolean).join(', ') || text(object(place).name),
    workMode: job.jobLocationType === 'TELECOMMUTE' ? 'Remote' : undefined,
  };
}
