import { linkThread, refreshApplications, searchGmail, syncThread, type ThreadResult } from './gmail';
import { restoreBackup } from '../core/backup';
import { canonicalizeUrl, capturePage, checkPage, type JobPage } from '../core/capture';
import { deleteApplication, updateDetails, type Details } from '../core/details';
import { extractJobMetadata, type JobMetadata } from '../core/metadata';
import { db, type Application } from '../db';

export type CaptureResponse =
  | { ok: true; title: string; created: boolean; id: string }
  | { ok: false; error: string };
export type CheckResponse =
  | { ok: true; page: JobPage; exact?: Application; possible: Application[] }
  | { ok: false; error: string };
export type MailResponse = { ok: true; threads?: ThreadResult[] } | { ok: false; error: string };
export type SaveResponse = { ok: true; imported?: number } | { ok: false; error: string };

type Message =
  | { type: 'CHECK_CURRENT_PAGE'; edits?: PageEdits }
  | { type: 'TRACK_CURRENT_PAGE'; edits?: PageEdits }
  | { type: 'DELETE_APPLICATION'; id: string }
  | { type: 'SEARCH_GMAIL'; query: string }
  | { type: 'LINK_GMAIL'; id: string; threadId: string }
  | { type: 'SYNC_GMAIL' | 'UNLINK_GMAIL'; id: string }
  | { type: 'UPDATE_DETAILS'; id: string; details: Details }
  | { type: 'RESTORE_BACKUP'; text: string };

type PageEdits = { url: string; title: string; company: string };

async function readTab(tab?: chrome.tabs.Tab): Promise<JobPage> {
  if (!tab?.url) throw new Error('Open a web page to track an application.');
  canonicalizeUrl(tab.url);
  let job: JobMetadata | undefined;
  if (tab.id !== undefined) {
    try {
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractJobMetadata,
      });
      job = injection?.result;
    } catch {
      // Restricted pages may still expose a URL and tab title.
    }
  }
  return { ...job, url: tab.url, title: job?.title || tab.title };
}

async function captureJob(page: JobPage): Promise<CaptureResponse> {
  const { application, created } = await capturePage(db, page);
  return { ok: true, title: application.title, created, id: application.id };
}

async function handleMessage(message: Message, sender: chrome.runtime.MessageSender): Promise<CaptureResponse | SaveResponse | CheckResponse | MailResponse> {
  if ((message.type === 'TRACK_CURRENT_PAGE' || message.type === 'CHECK_CURRENT_PAGE') &&
    sender.url === chrome.runtime.getURL('popup.html')) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const page = await readTab(tab);
    if (message.edits) {
      if (page.url !== message.edits.url) throw new Error('The page changed. Reopen the popup to check it.');
      page.title = message.edits.title.trim().slice(0, 300);
      page.company = message.edits.company.trim().slice(0, 300);
    }
    if (message.type === 'TRACK_CURRENT_PAGE') return captureJob(page);
    return { ok: true, page, ...await checkPage(db, page) };
  }
  const source = sender.url?.split(/[?#]/)[0];
  if (source === chrome.runtime.getURL('sidepanel.html')) {
    if (message.type === 'SEARCH_GMAIL') return { ok: true, threads: await searchGmail(message.query) };
    if (message.type === 'LINK_GMAIL') {
      await linkThread(message.id, message.threadId);
      return { ok: true };
    }
    if (message.type === 'SYNC_GMAIL') {
      await syncThread(message.id);
      return { ok: true };
    }
    if (message.type === 'UNLINK_GMAIL') {
      await db.applications.update(message.id, { mailThread: undefined, mailActivity: undefined, interviewRounds: undefined });
      return { ok: true };
    }
    if (message.type === 'DELETE_APPLICATION') {
      await deleteApplication(db, message.id);
      return { ok: true };
    }
    if (message.type === 'UPDATE_DETAILS') {
      await updateDetails(db, message.id, message.details);
      return { ok: true };
    }
    if (message.type === 'RESTORE_BACKUP') {
      return { ok: true, imported: await restoreBackup(db, message.text) };
    }
  }
  return { ok: false, error: 'Unsupported tracker action.' };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !message?.type) return;
  void handleMessage(message, sender).then(respond, (error: unknown) => {
    respond({ ok: false, error: error instanceof Error ? error.message : 'Could not complete the tracker action.' });
  });
  return true;
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'track-current-page') {
    void readTab(tab).then(captureJob).catch((error: unknown) => console.warn(error));
  }
});


const refreshAlarm = 'refresh-application-status';
async function scheduleRefresh() {
  if (!await chrome.alarms.get(refreshAlarm)) await chrome.alarms.create(refreshAlarm, { periodInMinutes: 60 });
}

chrome.runtime.onInstalled.addListener(() => {
  void scheduleRefresh();
});
chrome.runtime.onStartup.addListener(() => {
  void scheduleRefresh();
  void refreshApplications();
});
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === refreshAlarm) void refreshApplications();
});
