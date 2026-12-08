import type { Application } from '../db';

export function platform(url: string): string {
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  return ['linkedin.com', 'naukri.com', 'wellfound.com'].find(
    (domain) => host === domain || host.endsWith('.' + domain),
  ) ?? host;
}

export function listingId(rawUrl: string): string | undefined {
  const url = new URL(rawUrl);
  switch (platform(rawUrl)) {
    case 'linkedin.com':
      return url.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1] ??
        url.searchParams.get('currentJobId')?.match(/^\d+$/)?.[0];
    case 'naukri.com':
      return url.pathname.match(/^\/job-listings-.*-(\d+)\/?$/)?.[1];
    case 'wellfound.com':
      return url.pathname.match(/\/jobs\/(\d+)(?:[-/]|$)/)?.[1];
    default:
      return undefined;
  }
}

export function roleCompanyKey(title: string, company: string): string {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
  return JSON.stringify([normalize(title), normalize(company)]);
}

export function boardKeys(boards: Application['boards']): string[] {
  return boards.flatMap((board) => {
    const id = board.jobId ?? listingId(board.url);
    return id ? [JSON.stringify([platform(board.url), id])] : [];
  });
}

export function jobUrl(rawUrl: string): string {
  const id = listingId(rawUrl);
  if (platform(rawUrl) === 'linkedin.com' && id) return 'https://www.linkedin.com/jobs/view/' + id;
  return rawUrl;
}
