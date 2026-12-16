# Local02-TV v0.3 — Profiles, thumbnails & account access

A friends-only video sharing prototype using Supabase Auth, Database, and private Storage.

## What's new
- Separate **Log in** and **Sign up** options.
- Email/password authentication through Supabase.
- Editable channel names and profile pictures.
- Custom video thumbnails.
- Private avatar and thumbnail buckets.
- Existing video upload, search, and playback retained.

## Upgrade from v0.2
1. Keep your existing `config.js` somewhere safe.
2. In Supabase SQL Editor, run `sql/v0.3-migration.sql` once.
3. Replace the old site files with the files in this ZIP.
4. Put your real Supabase project URL and publishable/anon key back into `config.js`.
5. Test logging in with an invited account, then test profile editing and a small video upload.

## Authentication: important friends-only setting
The **Log in** option works for existing invited users. The **Sign up** option calls Supabase Auth signUp. If public sign-ups are disabled (recommended for a friends-only site), new visitors cannot self-register; invite them in Supabase Dashboard → Authentication → Users. If you want self-service sign-up, you must enable it in Supabase Auth settings, but that makes account creation open to visitors.

For invite-only access, keep public sign-ups disabled and invite friends. Do not share a service_role or secret key.

## Configuration
`config.js` contains placeholders. Use your Supabase project URL and `sb_publishable_...` key (or legacy anon key). Never use a `service_role` or secret key in browser code.

## Hosting
This is a static frontend and can be hosted on GitHub Pages. Supabase provides authentication, database, and private file storage. GitHub Pages does not host the video files itself.

## Limits and known limitations
- Video file limit: 100 MB; images: 5 MB.
- The progress indicator is staged, not exact network progress.
- Videos are visible to authenticated accounts allowed by the database policies. The base v0.2 policy permits all authenticated users in the project; invite-only account management is important.
- The video grid currently displays the signed-in user's channel identity for cards; multi-creator profile attribution is a future improvement.
- No live streaming, transcoding, adaptive bitrate, automatic thumbnail extraction, comments, or moderation dashboard yet.
- Supabase quotas and bandwidth limits may apply. Check your plan before sharing widely.
