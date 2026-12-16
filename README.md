# Local02-TV v0.2

A friends-only video sharing prototype using Supabase Auth, Database, and private Storage.

## What's included
- Email/password sign-in (no public sign-up form)
- Private cloud video bucket
- Upload videos up to 100 MB
- Video titles and descriptions
- Video list, search, and playback using temporary signed URLs
- RLS policies so only authenticated invited accounts can read video records and files

## 1. Create a Supabase project
Create a project at https://supabase.com/ and keep its URL and anon/public key handy.

## 2. Keep it friends-only
In Supabase Dashboard, open Authentication settings and turn OFF public sign-ups.
Then invite your friends from Authentication -> Users -> Add user / Invite user.
Only accounts you create or invite should be able to sign in. Do not share your database service_role key.

## 3. Create the database and private storage bucket
Open SQL Editor in Supabase and run all of `sql/setup.sql`.
This creates the `videos` table, row-level security policies, and a PRIVATE `local02-videos` bucket.

## 4. Add your public project settings
Open `config.js` and replace:
- `YOUR_SUPABASE_PROJECT_URL`
- `YOUR_SUPABASE_ANON_KEY`

Find both in Supabase Project Settings -> API. Use only the anon/public key in this browser app.
Never paste a `service_role` key into `config.js`, HTML, JavaScript, screenshots, or a public repository.

## 5. Run the site
For a quick local test, open the folder in VS Code and use a local static server (for example the Live Server extension). You can also use:
`npx.cmd serve .`
Then open the local address it prints.

## 6. Test with a friend
Sign in with an invited account. Upload a short MP4 or WebM under 100 MB. Sign in with another invited account to verify that they can see and play it.

## Important v0.2 limitations
- This is a starter build, not a production streaming service.
- Uploads are limited to 100 MB and allowed video MIME types.
- The progress indicator is a simple staged indicator; this version does not report exact network upload progress.
- The first version lists all videos to all invited users. There are no per-video privacy settings yet.
- There is no transcoding, adaptive streaming, thumbnail generation, comments, moderation dashboard, or livestreaming.
- Supabase storage usage and bandwidth may have plan limits or costs. Check the current limits before inviting lots of people or uploading large files.
- Only share videos you have permission to upload. Keep personal information out of public-facing channel details.

## If sign-in fails
- Check that public sign-ups are disabled and that the user was invited.
- Check the Supabase URL and anon key in `config.js`.
- Confirm `sql/setup.sql` ran without errors.
- Check Supabase Authentication -> Users for the invited account.


## v0.3 additions: profile pictures and thumbnails

This build adds:
- Channel name editing and profile picture uploads (PNG/JPG/WebP, max 5 MB).
- Optional custom video thumbnails (PNG/JPG/WebP, max 5 MB).
- Private Supabase Storage buckets for avatars and thumbnails.
- Existing v0.2 projects can migrate without recreating their data.

### Upgrade an existing v0.2 project
1. In Supabase SQL Editor, run `sql/v0.3-migration.sql`.
2. Replace the v0.2 project files with this v0.3 ZIP's files, keeping your own `config.js`.
3. Sign in and use **Edit profile** to set a channel name and avatar.
4. Upload a video and optionally choose a thumbnail image.

The thumbnail is user-selected in this version; automatic thumbnail extraction from video is not included yet.
