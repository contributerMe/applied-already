import type { Application, Status, TrackerDatabase } from '../db';
import { localDate } from './dates';

export interface MailActivity {
  id: string;
  at: string;
  direction: 'sent' | 'received';
  subject: string;
  snippet: string;
}

export interface MailThread {
  id: string;
  account: string;
}

export interface InterviewRound {
  messageId: string;
  number: number;
  title: string;
  description: string;
  at: string;
}

function text(message: MailActivity) {
  return message.subject + ' ' + message.snippet;
}

function isResponse(message: MailActivity) {
  return message.direction === 'received' &&
    !/thank you for applying|thanks for applying|application (?:was |has been )?received|received your application|application confirmation/i.test(text(message));
}

export function interviewRounds(messages: MailActivity[]): InterviewRound[] {
  return messages.flatMap((message) => {
    if (message.direction !== 'received') return [];
    const match = text(message).match(/\b(?:round\s*[-:#]?\s*(\d{1,2})|(first|second|third|fourth|fifth|\d{1,2}(?:st|nd|rd|th))\s+(?:round|interview))\b/i);
    if (!match || /\b(?:not moving forward|unsuccessful|rejected|will not proceed)\b/i.test(text(message))) return [];
    const words = ['first', 'second', 'third', 'fourth', 'fifth'];
    const number = match[1] ? Number(match[1]) : parseInt(match[2], 10) || words.indexOf(match[2].toLowerCase()) + 1;
    return number ? [{ messageId: message.id, number, at: message.at, title: message.subject, description: message.snippet }] : [];
  });
}

function inferredStatus(messages: MailActivity[], rounds: InterviewRound[]): Status | undefined {
  const roundIds = new Set(rounds.map((round) => round.messageId));
  for (const message of [...messages].sort((a, b) => b.at.localeCompare(a.at))) {
    if (message.direction !== 'received') continue;
    if (/\b(?:not moving forward|will not proceed with your application|unsuccessful in your application)\b/i.test(text(message))) return 'rejected';
    if (/\b(?:pleased to offer you|offer letter attached|extend an offer of employment)\b/i.test(text(message))) return 'offer';
    if (roundIds.has(message.id)) return 'interview';
  }
  return messages.some(isResponse) ? 'recruiter_contact' : undefined;
}

export async function reconcileApplication(db: TrackerDatabase, id: string, messages?: MailActivity[], thread?: MailThread, now = new Date()) {
  await db.transaction('rw', db.applications, db.events, async () => {
    const item = await db.applications.get(id);
    if (!item) return;
    if (messages && !thread && !item.mailThread) return;
    if (messages && thread && (!item.mailThread || item.mailThread.id !== thread.id || item.mailThread.account !== thread.account)) return;
    const activity = messages ?? item.mailActivity ?? [];
    const rounds = interviewRounds(activity);
    const inferred = inferredStatus(activity, rounds);
    const patch: Partial<Application> = messages ? { mailActivity: messages, interviewRounds: rounds } : {};
    const manuallySet = await db.events.where('applicationId').equals(id)
      .filter((event) => event.type === 'status_changed' && event.source === 'manual').first();
    const appliedOn = item.appliedOn ?? localDate(new Date(item.appliedAt));
    const ageDays = (Date.parse(localDate(now)) - Date.parse(appliedOn)) / 86_400_000;

    if (!manuallySet) {
      const early = ['applied', 'ghosted', 'recruiter_contact', 'screening'].includes(item.status);
      const terminalMail = inferred === 'rejected' || inferred === 'offer';
      if (inferred && (early || terminalMail && ['interview', 'assignment'].includes(item.status))) {
        if (inferred !== 'recruiter_contact' || item.status === 'applied' || item.status === 'ghosted') patch.status = inferred;
      } else if (!inferred && item.status === 'applied' && ageDays >= 30 && (!item.mailThread || messages)) {
        patch.status = 'ghosted';
      }
    }
    if (patch.status && patch.status !== item.status) {
      await db.events.add({
        id: crypto.randomUUID(), applicationId: id, type: 'status_changed', source: 'automation',
        at: now.toISOString(), payload: { from: item.status, to: patch.status },
      });
    }
    if (Object.keys(patch).length) await db.applications.update(id, patch);
  });
}
