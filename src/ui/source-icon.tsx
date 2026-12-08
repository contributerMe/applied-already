import { platform } from '../core/listing';

export function SourceIcon({ url }: { url: string }) {
  const domain = platform(url);
  const brands = {
    'linkedin.com': ['LinkedIn', 'in', 'linkedin'],
    'naukri.com': ['Naukri', 'N', 'naukri'],
    'wellfound.com': ['Wellfound', 'W', 'wellfound'],
  };
  const brand = Object.hasOwn(brands, domain) ? brands[domain as keyof typeof brands] : undefined;
  const [name, initials, style] = brand ?? [domain, domain.slice(0, 1).toUpperCase(), 'other'];
  return <span className={'source-icon ' + style} title={name} aria-label={name} role="img">{initials}</span>;
}
