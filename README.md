# Job Application Tracker

A local-first Chrome extension for saving job applications.

## Install from a release

1. Download and extract the extension ZIP from the repository's **Releases** tab. Keep the extracted folder somewhere you can reuse for updates.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Open a job listing, click the tracker in Chrome's extensions menu, and use **Track this page**.

For updates, replace the files in that same installation folder and click **Reload** on the existing extension. Export a JSON backup from the side panel before moving the folder or removing the extension. Application records stay in the current browser profile.

The default release supports manual tracking, duplicate checks, backups, and the 30-day ghosting rule. Gmail requires a separately configured build.

## Build from source

1. Clone or download this repository, install Node.js 24, and run `npm ci` from the project folder.
2. Run `npm run build`.
3. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select `dist`.
4. Open a job page, then open the extension popup and choose **Track this page**. You can also use Alt+Shift+T if the shortcut is available in Chrome.
5. Choose **Open side panel** to view and search saved pages.

Manual capture uses job details detected on the page and falls back to the tab title and hostname where needed. Records and capture history are stored in the browser's IndexedDB.

Run `npm run lint` and `npm test` to check changes.

## Manage saved applications

Open an application in the side panel to edit the role, company, date, status, location, work mode, résumé version, notes, and next action. New captures use structured job data when the listing provides it. Older records use their original capture date as the initial application date, which you can edit.

Use **Today** to see scheduled follow-ups, assignments, and interviews. In **Backups**, download JSON to back up applications and their timelines, or CSV to use in a spreadsheet. JSON restore adds missing applications while preserving existing ones.

## Check before you apply

Open the extension popup on a listing. It checks the board and job ID first, uses the saved listing URL to recognize older captures, and falls back to the normalized role and company when there is no job ID. Separate listings with matching role and company appear as possible previous applications so you can review their date, status, and original link. Edit the search fields in the popup if the detected role or company is wrong.

Use **Delete application** in the application details to remove the record and its timeline. A check alone does not store browsing activity. Export a JSON backup before removing the extension or deleting the browser profile.


## How the tracker works

### Capture, Gmail sync, and status reconciliation

![Three-lane flowchart covering listing capture and duplicate review, Gmail thread linking and sync, and automatic status changes](docs/diagrams/capture-flow.svg)

[Editable draw.io flowchart](docs/diagrams/capture-flow.drawio)

### Use cases

![Use-case diagram showing how the applicant, Gmail API, and Chrome alarms interact with the tracker](docs/diagrams/use-cases.svg)

[Editable draw.io use-case diagram](docs/diagrams/use-cases.drawio)

## Optional Gmail tracking

Gmail is disabled in the default build. To produce a Gmail-enabled build, enable the Gmail API in a Google Cloud project and create a **Chrome Extension** OAuth client for your extension ID. Supply the client ID when building. If your extension already has an assigned public key, supply it as well to keep its ID stable across installs. Never put private signing keys or OAuth tokens in the repository.

```sh
TRACKER_GMAIL_CLIENT_ID="your-client-id.apps.googleusercontent.com" npm run build
```

You can provide the public manifest key as `TRACKER_EXTENSION_PUBLIC_KEY` when needed. Use the same extension ID when updating an existing install so it can still access its local records.

In an application's details, use **Search Gmail** to give the extension read-only access, then **Link this thread** on the matching conversation. **Sync now** refreshes the thread on demand. Chrome also checks linked threads hourly while the browser is running and at startup. The tracker stores subjects, dates, directions, and short excerpts for linked messages. It does not send email or store attachments. Unlinking removes that conversation's local email details. JSON backups omit Gmail thread links and excerpts.

The tracker recognizes explicit round labels such as “First round interview” and “Round 2.” It shows the email subject, date, and excerpt as the round description. Clear replies can change status unless you previously changed it yourself. Applications still marked Applied move to Ghosted after 30 days without a recorded response. Linked applications wait for a successful thread refresh before that rule is applied. For unlinked applications, the tracker uses the recorded application date and current status.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, quality checks, pull requests, and versioning. See the [changelog](CHANGELOG.md) for release history and [SECURITY.md](SECURITY.md) for private vulnerability reporting.
