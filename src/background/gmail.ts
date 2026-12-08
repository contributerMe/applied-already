import { db } from '../db';
import { reconcileApplication, type MailActivity, type MailThread } from '../core/mail-tracking';

const api = 'https://gmail.googleapis.com/gmail/v1/users/me/';
interface GmailMessage {
  id: string;
  internalDate: string;
  labelIds?: string[];
  snippet?: string;
  payload?: { headers?: { name: string; value: string }[] };
}
interface GmailThread {
  id: string;
  snippet?: string;
  messages?: GmailMessage[];
}
export interface ThreadResult {
  id: string;
  subject: string;
  snippet: string;
}

async function token(interactive: boolean) {
  if (!chrome.runtime.getManifest().oauth2) throw new Error('Gmail is unavailable in this build. See the GitHub README for setup.');
  const host = { origins: ['https://gmail.googleapis.com/*'] };
  if (!await chrome.permissions.contains(host)) throw new Error('Allow Gmail access before syncing.');
  const result = await chrome.identity.getAuthToken({ interactive });
  if (!result.token) throw new Error('Connect Gmail to continue.');
  return result.token;
}

async function get<T>(path: string, accessToken: string): Promise<T> {
  const result = await fetch(api + path, {
    headers: { Authorization: 'Bearer ' + accessToken },
    signal: AbortSignal.timeout(15000),
  });
  if (result.status === 401) {
    await chrome.identity.removeCachedAuthToken({ token: accessToken });
    throw new Error('Gmail authorization expired. Reconnect and try again.');
  }
  if (!result.ok) throw new Error('Gmail could not load this data (HTTP ' + result.status + ').');
  return result.json() as Promise<T>;
}

async function account(accessToken: string) {
  const profile = await get<{ emailAddress: string }>('profile', accessToken);
  return profile.emailAddress.toLowerCase();
}

function subject(message?: GmailMessage) {
  return message?.payload?.headers?.find((header) => header.name.toLowerCase() === 'subject')?.value.slice(0, 500) || '(No subject)';
}

async function readThread(id: string, accessToken: string) {
  return get<GmailThread>('threads/' + encodeURIComponent(id) + '?format=full&fields=id,messages(id,internalDate,labelIds,snippet,payload(headers))', accessToken);
}

function activity(thread: GmailThread): MailActivity[] {
  return (thread.messages ?? []).flatMap((message): MailActivity[] => {
    const timestamp = new Date(Number(message.internalDate));
    if (!Number.isFinite(timestamp.getTime()) || message.labelIds?.some((label) => ['DRAFT', 'TRASH', 'SPAM'].includes(label))) return [];
    return [{
      id: message.id, at: timestamp.toISOString(), subject: subject(message),
      direction: message.labelIds?.includes('SENT') ? 'sent' : 'received',
      snippet: message.snippet?.slice(0, 600) || '',
    }];
  }).sort((a, b) => b.at.localeCompare(a.at));
}

export async function searchGmail(query: string) {
  if (!query.trim() || query.length > 300) throw new Error('Enter a company, recruiter, or subject to search.');
  const accessToken = await token(true);
  const found = await get<{ threads?: GmailThread[] }>('threads?maxResults=8&q=' + encodeURIComponent(query), accessToken);
  return Promise.all((found.threads ?? []).map(async (thread): Promise<ThreadResult> => {
    const details = await readThread(thread.id, accessToken);
    return { id: thread.id, subject: subject(details.messages?.[0]), snippet: thread.snippet?.slice(0, 240) || '' };
  }));
}

export async function linkThread(id: string, threadId: string) {
  const accessToken = await token(true);
  const owner = await account(accessToken);
  const messages = activity(await readThread(threadId, accessToken));
  const thread: MailThread = { id: threadId, account: owner };
  await db.transaction('rw', db.applications, async () => {
    const exists = await db.applications.filter((item) => item.id !== id && item.mailThread?.id === threadId && item.mailThread.account === owner).first();
    if (exists) throw new Error('That Gmail thread is already linked to another application.');
    const updated = await db.applications.update(id, { mailThread: thread, mailActivity: [], interviewRounds: [] });
    if (!updated) throw new Error('This application no longer exists.');
  });
  await reconcileApplication(db, id, messages, thread);
}

export async function syncThread(id: string) {
  const thread = (await db.applications.get(id))?.mailThread;
  if (!thread) throw new Error('Link a Gmail thread first.');
  const accessToken = await token(true);
  if (await account(accessToken) !== thread.account) throw new Error('Sign in to the Gmail account that owns this thread.');
  await reconcileApplication(db, id, activity(await readThread(thread.id, accessToken)), thread);
}

export async function refreshApplications() {
  const records = await db.applications.toArray();
  let connection: { accessToken: string; owner: string } | undefined;
  if (records.some((item) => item.mailThread)) {
    try {
      const accessToken = await token(false);
      connection = { accessToken, owner: await account(accessToken) };
    } catch {
      // Linked applications wait for a successful sync before being marked ghosted.
    }
  }
  for (const item of records) {
    try {
      const thread = item.mailThread;
      if (!thread) await reconcileApplication(db, item.id);
      else if (connection?.owner === thread.account) {
        const messages = activity(await readThread(thread.id, connection.accessToken));
        await reconcileApplication(db, item.id, messages, thread);
      }
    } catch (error) {
      console.warn('Could not refresh an application.', error instanceof Error ? error.message : '');
    }
  }
}
