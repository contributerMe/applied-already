import { defineManifest } from '@crxjs/vite-plugin';
import packageInfo from './package.json';

const gmailClientId = process.env.TRACKER_GMAIL_CLIENT_ID;
const extensionKey = process.env.TRACKER_EXTENSION_PUBLIC_KEY;

export default defineManifest({
  manifest_version: 3,
  name: 'Job Application Tracker',
  version: packageInfo.version,
  description: 'Save and review job applications locally in Chrome.',
  minimum_chrome_version: '116',
  permissions: ['activeTab', 'scripting', 'sidePanel', 'unlimitedStorage', 'alarms', ...(gmailClientId ? ['identity' as const] : [])],
  ...(extensionKey ? { key: extensionKey } : {}),
  ...(gmailClientId ? {
    optional_host_permissions: ['https://gmail.googleapis.com/*'],
    oauth2: { client_id: gmailClientId, scopes: ['https://www.googleapis.com/auth/gmail.readonly'] },
  } : {}),
  background: { service_worker: 'src/background/index.ts', type: 'module' },
  action: { default_popup: 'popup.html', default_title: 'Job Application Tracker' },
  side_panel: { default_path: 'sidepanel.html' },
  commands: {
    'track-current-page': {
      suggested_key: { default: 'Alt+Shift+T' },
      description: 'Track the current page',
    },
  },
});
