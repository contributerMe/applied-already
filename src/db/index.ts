import type { InterviewRound, MailActivity, MailThread } from '../core/mail-tracking';
import Dexie, { type EntityTable } from 'dexie';
import { boardKeys, listingId, roleCompanyKey } from '../core/listing';

export const statuses = ['Applied', 'Recruiter contact', 'Screening', 'Assignment', 'Interview', 'Offer', 'Rejected', 'Withdrawn', 'Ghosted'] as const;
export const statusKeys = ['applied', 'recruiter_contact', 'screening', 'assignment', 'interview', 'offer', 'rejected', 'withdrawn', 'ghosted'] as const;
export type Status = typeof statusKeys[number];
export const actionTypes = ['Follow-up', 'Assignment', 'Interview'] as const;
export type ActionType = typeof actionTypes[number];

export interface Application {
  id: string;
  title: string;
  company: string;
  companyKey: string;
  roleKey?: string;
  listingKeys?: string[];
  boards: { name: string; url: string; jobId?: string; appliedAt: string }[];
  canonicalUrls: string[];
  source: 'manual';
  confidence: 'confirmed';
  status: Status;
  appliedOn?: string;
  capturedAt?: string;
  location?: string;
  workMode?: string;
  resumeVersion?: string;
  mailThread?: MailThread;
  mailActivity?: MailActivity[];
  interviewRounds?: InterviewRound[];
  nextActionAt?: string;
  nextActionType?: ActionType;
  appliedAt: string;
  lastActivityAt: string;
  followUpCount: number;
  recruiterIds: string[];
  isThirdParty: boolean;
  tags: string[];
  notes: string;
  archived: boolean;
}

export interface ApplicationEvent {
  id: string;
  applicationId: string;
  type: 'captured' | 'details_updated' | 'status_changed';
  at: string;
  payload: { url?: string; from?: Status; to?: Status };
  source: 'manual' | 'automation';
}

export class TrackerDatabase extends Dexie {
  applications!: EntityTable<Application, 'id'>;
  events!: EntityTable<ApplicationEvent, 'id'>;

  constructor(name = 'job-application-tracker') {
    super(name);
    this.version(1).stores({
      applications: 'id, companyKey, status, nextActionAt, appliedAt, *canonicalUrls',
      events: 'id, applicationId, [applicationId+at]',
    });
    this.version(2).stores({
      applications: 'id, companyKey, status, nextActionAt, appliedAt, *canonicalUrls, roleKey, *listingKeys',
    }).upgrade((transaction) => transaction.table<Application>('applications').toCollection().modify((item) => {
      item.boards = item.boards.map((board) => ({ ...board, jobId: board.jobId ?? listingId(board.url) }));
      item.roleKey = roleCompanyKey(item.title, item.company);
      item.listingKeys = boardKeys(item.boards);
    }));
  }
}

export const db = new TrackerDatabase();
