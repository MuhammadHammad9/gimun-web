# Content and event-operations guide

Use `/admin` after provider setup and owner provisioning. Your role and section grants determine the links and actions you can use. A new account must change its temporary password. Keep personal participant details out of public content fields.

## Publish content

Open a content section, choose an entry or create a draft, edit its fields, choose **published**, and save. Public caches are invalidated after a successful save. Optional publication/expiry times are UTC and can take up to the cache refresh interval to appear. Empty published collections stay empty; they do not resurrect seed entries. An unavailable/unseeded CMS uses the bundled fallback and the dashboard reports the fallback condition.

IDs identify records; keep existing IDs stable. Committee slugs determine public URLs. If another editor saved first, reload before retrying. Revision restore creates a new change rather than deleting history. Only one published announcement can be pinned; unpin the previous one before publishing another, or use the emergency schedule flow.

Resources can be picked by name from committee/category forms. Media users can upload JPEG, PNG, WebP or PDF files from the content editor or Media page. A verified upload started from an editor is attached automatically; existing files can be selected from the verified library, previewed, replaced, or removed before saving. Resource uploads fill size, format and upload date; review titles and version dates before publication. Images are limited to 5 MB, PDFs to 25 MB and MP4/WebM videos to 200 MB (videos need migration `0021_media_video.sql`, and the Supabase project's own upload limit in Storage settings must be at least as large as the file). Uploading is not editorial approval. The media page shows references in content sections you can access. If the admin header says **Website needs attention**, confirm the CMS connection before assuming a successful save is public.

**Adjudicators** (Moot Court › Adjudicators) are the moot court's judges. Each has a name, a title, an optional portrait (upright, 4:5) and a short biography. The GMC page shows the published ones in the admin's order, with the same cards as a committee's chairs; someone without a portrait shows their initials. The section stays off the page until one is published. It needs migration `0022_adjudicators.sql`.

### Featured video on the home page

Open **Page text → Home · What it asks of you**, upload or choose a video in **Featured video**, optionally give it a **Featured video title** (shown in the player), and publish. To add more, use **More videos → Add video**: a **Video file** and an optional **Title** each, up to five. The featured video plays first.

- The video plays on a loop behind that section's text. Sound comes on while a visitor is on the section and goes off as soon as they scroll away. Browsers only allow sound after a visitor has clicked, tapped or pressed a key on the page, so until then it plays muted and offers **Tap for sound**. A visitor who mutes it stays muted for the rest of the visit.
- With more than one video, arrow buttons switch between them. The next video loads and starts behind the site's maroon curtain, which then lifts; the text stays where it is.
- The expand button opens a player window with sound: play/pause, seek, volume, previous/next, the list of videos, full screen, and **Leave** (or Escape) to return to the same place on the page.
- Files play exactly as uploaded (never re-compressed), so export a well-compressed MP4 (H.264) or WebM: 1080p at 6–10 Mbit/s looks sharp and loads quickly. Keep the subject on the right half of the frame; the text sits on the left over a dark tint. The entry's **Image**, if set, shows while the first video loads.
- Remove every video to return the section to plain text.

## Settings and facts

Manage dates, fees, per-track registration switches, results visibility, venue, contacts, memorial/gala dates, response time, check-in guidance, statistics, footer text, privacy copy and scoring weights in Settings. Do not guess missing facts. GIMUN and GMC scoring weights must each total 100 when supplied. The shared navigation collection feeds header, mobile and footer renderers; `parentId` groups child links.

The phase is derived from dates and flags, with an optional override. Check it on the dashboard. Registration APIs still enforce each track's switch and deadline. After editing dates or phase, verify the public homepage and registration page.

## During the event

Use Schedule's emergency form to update a session, flag it Updated and publish the pinned announcement together. Use Registrations to filter/review applications, verify payment and optionally queue a status email. Bulk application status changes preserve payments and do not send email. Duplicate flags are review aids, not automatic rejection.

Allocate accepted GIMUN participants using the board; country uniqueness, reservations and capacity are checked in PostgreSQL. Check-in requires acceptance and paid/waived fees. Check-in staff can scan a QR or enter a reference; registrar-authorized staff can override eligibility with a recorded reason. Camera access needs HTTPS and browser permission. Manual lookup remains available.

## Messages and post-event work

The Email section supports templates, variable previews, test messages to your signed-in address, recipient audiences, retry/cancel and **Process due messages**. Review and confirm the audience before queueing. A queued message is not proof of delivery. Process the remaining queue after large broadcasts and monitor retries within the provider's idempotency window.

Review clarification text and remove personal information before promoting it publicly. Inquiry replies are queued, not sent synchronously.

Enter results individually or in the bulk form, then enable **results Published** in Settings. Gallery supports bulk upload and entry. Certificate/survey mail batches accept up to 25 checked-in participants. Participation certificates are reused by participant/kind; deliberately sending a batch again queues another email. Award/chair issuance is available in the individual certificate form. Verification URLs reveal certificate name and award type to anyone with the URL. PDF generation preserves spelling; unsupported font characters fail visibly rather than silently changing a name.

Feedback permits one response per participant token. The admin summary shows response rate, averages and comments. Keep tokens private.

## Close-out

Close both registration tracks, export registrations (including payments), participant rosters and inquiries, and make a content snapshot. Archive freezes content/settings and closes registration. Retention cleanup requires an institutional policy, legal basis, privacy contact, a past cutoff, an archive, dry-run counts and typed confirmation. It anonymizes selected operations data and revokes certificate/survey links; it does not invent a retention period. Back up and review approved public content separately before cleanup.

JSON editing and redeployment are fallback/developer workflows. The old `test-11pm-update.mjs` script is retained for history but is not the active emergency drill; `npm run test:emergency` now runs the isolated admin integration test.
