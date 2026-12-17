# Local02-TV v0.4 — OBS Live Ingress (RTMP + WHIP)

This update adds a creator-side OBS connection setup using LiveKit Cloud Ingress. Existing v0.3 login, profiles, thumbnails, uploads, search and playback remain in place.

## What is included
- OBS RTMP ingress creation.
- OBS WHIP ingress creation.
- Server-side LiveKit API calls; no LiveKit secret is shipped to the browser.
- Supabase Edge Functions for creating and ending an ingress.
- SQL table for private stream ownership and metadata.

## Important scope note
This is the OBS ingest/creator setup, not yet a complete public live channel/watch experience. Viewer playback UI, live presence/status updates, moderation controls, and chat are future work. A stream becomes available in its LiveKit room when OBS connects.

## Upgrade
1. Back up your existing v0.3 files and `config.js`.
2. Run `sql/v0.4-live-streaming.sql` once in Supabase SQL Editor.
3. Deploy the two functions in `supabase/functions/`: `livekit-ingress` and `livekit-end-ingress`. Deploy the shared `_shared.ts` file with them.
4. In Supabase Edge Function secrets, verify these are set: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. The functions also use Supabase-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`; do not manually expose these in the frontend.
5. Replace the site files with this version, preserving your real `config.js` values.
6. Sign in, open Creator Studio → Go live with OBS, choose RTMP or WHIP, and create a connection.

## OBS setup
- RTMP: In OBS, choose Settings → Stream → Service: Custom. Paste the returned URL into Server and the returned key into Stream Key.
- WHIP: In OBS, choose the WHIP service and paste the returned WHIP endpoint. WHIP configuration labels vary by OBS version.

Never share stream keys or WHIP endpoints. If exposed, delete/recreate the ingress. Do not commit credentials to GitHub.

## Notes
- LiveKit Cloud provides managed RTMP/WHIP ingress for cloud projects. See https://docs.livekit.io/reference/other/ingress/api/
- The Edge Functions require network access to LiveKit Cloud.
- Supabase Edge Functions are Deno-based and use the `livekit-server-sdk` npm package.
- The current interface creates one ingress per account (the SQL table uses `owner_id` as its primary key). Creating a new ingress replaces the prior stream record for that owner.


## v0.5 changes
- Removed OBS/LiveKit live-streaming UI and Edge Functions.
- Added video comments, likes/dislikes, and account-based unique view counts.
- Added `sql/v0.5-engagement.sql`; run it once in Supabase SQL Editor.
- Video upload limit in the app is set to 200 MB. The Supabase `local02-videos` bucket must also allow 209715200 bytes.


## v0.5.1 repair
If you already installed v0.5 and see "permission denied" for `video_comments`
or `video_reactions`, run `sql/v0.5.1-permissions-fix.sql` in Supabase SQL
Editor. The migration grants the authenticated role table privileges while
keeping Row Level Security enabled.

This release also fixes comment author names without relying on a missing
foreign-key relationship between `video_comments` and `profiles`.
