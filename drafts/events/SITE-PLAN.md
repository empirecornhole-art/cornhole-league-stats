# Plan: Special Events on the site (Option B)

Status: BUILT (uncommitted, not deployed). Nothing here changes the weekly league importer, standings or auto-poster.

**To turn it on:** run `Claude outputs/special-events.sql` once in the Supabase SQL editor (safe to re-run), deploy, then use Admin > Special events. Until the tables exist the admin tab shows a message saying so and the public pages simply list no events.

### What was built
- Data layer `lib/specialEvents.ts`, slug helper `lib/specialEventPath.ts`, admin API `app/api/admin/special-events/route.ts` (admin password only).
- Admin tab "Special events" (`components/admin/SpecialEventsTab.tsx`): draft/publish, recap text with preview, photo upload (browser direct to Blob), captions, reorder, delete.
- Public: `/recaps/events/<slug>`, a "Special events" group on `/recaps`, sitemap entries, share card `/og/event/<slug>` (event name, date, winners from the "🏁 ... Final Results" blocks).
- Dev mock data so it previews locally without Supabase.

### Skipped for now (follow-ups)
- Uploader-password photo uploads for events (admin password only today).
- `/events` past-list "Read the recap" link.
- Events on the home page.
- Auto-posting events to Facebook/Instagram (still copy/paste).

## Goal

Give one-off events (tournaments, charity nights, special blind draws) their own recap pages, photos and admin screen, next to the weekly recaps. The writing stays in Claude Code (`/event-recap`); the site stores, publishes and shows the result.

## What exists today (and why it can't be reused as is)

- Weekly recaps live in `week_recaps`, keyed by `(season_name, week_number)` ([lib/recapStore.ts](../../lib/recapStore.ts)). Photos live in `week_media` with the same key ([lib/media.ts](../../lib/media.ts)).
- Public pages are `/recaps` and `/recaps/<season>-week-<n>` ([app/recaps](../../app/recaps)), with a share card at `/og/recap/<slug>` and sitemap entries ([app/sitemap.ts](../../app/sitemap.ts)).
- `/events` shows the calendar (`site_events`) and a past-events list ([app/events/page.tsx](../../app/events/page.tsx)).
- Admin has Upload, Recap, Photos & Video, Events, Messages, Settings tabs ([app/admin/page.tsx](../../app/admin/page.tsx)). Uploaders (separate password) can only reach Photos & Video.
- A recap's body is plain text with emoji headings, rendered by [components/site/RecapBody.tsx](../../components/site/RecapBody.tsx). `/event-recap` already writes in that format, so its output pastes straight in.

## Design

**Data (one SQL script, run once in Supabase, safe to re-run)**

- `special_events`: `id`, `slug` (unique), `title`, `event_date`, `location`, `format`, `body` (the recap text), `excerpt` (optional override), `published` (false = draft), `updated_at`.
- `special_event_media`: `id`, `event_id` (cascade delete), `kind` (photo/video), `url`, `pathname`, `caption`, `sort_order`, `created_at`. Same public Blob store and `MEDIA_READ_WRITE_TOKEN` as the weekly photos. Chosen over adding an `event_slug` column to `week_media` so the weekly queries and the "Unassigned" pool stay untouched.
- Row level security on, no policies, same as the other tables (server-side service role only).

**Admin: new "Special Events" tab**

- List of events with Draft/Published badges, plus "New event".
- Edit form: title, date, location, format, recap text (paste from `recap.md`), Save draft / Publish.
- Photos & videos for the event: reuse the upload flow in [components/admin/MediaTab.tsx](../../components/admin/MediaTab.tsx) (sort, captions, delete). The uploader password can add media to events but not edit text or publish, matching today's rule.
- New route `app/api/admin/special-events/route.ts`, password checked with `roleFor` like the other admin routes.

**Public site**

- `/recaps` gets a second group, "Special events", under the weekly list (or a filter tab). Weekly pages and URLs do not change.
- New page `/recaps/events/<slug>` built from the same pieces as the weekly page: `RecapBody`, photos, `ShareButton`, Article and breadcrumb JSON-LD, canonical URL. Page description comes from the first plain paragraph, which `/event-recap` writes on purpose.
- Share card: new route `/og/event/<slug>` showing event name, date and the champion line (parsed from the `🥇 Champions – ...` line, as [lib/recapCard.ts](../../lib/recapCard.ts) does for weeks).
- Sitemap: add published special events. Keep `/admin` and API routes out, as today.
- `/events` past list: when a past `site_events` row has a matching special event, show a "Read the recap" link. Matching by date plus an optional `special_event_slug` column on `site_events` (set in the Events tab).

**Left alone on purpose**

- Weekly recap generator, importer, standings, season totals, and the auto-poster. Facebook/Instagram posts for special events stay manual copy/paste (the poster is keyed to season and week). A "post this to Facebook" button for events could be a later step reusing [lib/social.ts](../../lib/social.ts).
- No AI generation inside the site (it would need an API key in Vercel and per-use cost). Writing stays in Claude Code.
- No per-player stat lines on public pages (Scoreholio individual stats are a paid feature; see the project rules).

## Build order (each step is shippable on its own)

1. SQL script + `lib/specialEvents.ts` (CRUD, listing, slug helper) + admin API route.
2. Admin tab: create/edit/publish with text only.
3. Public page `/recaps/events/<slug>` + group on `/recaps` + sitemap.
4. Photo/video upload for events (reuse MediaTab pieces).
5. Share card `/og/event/<slug>` and `/events` "Read the recap" link.
6. Polish: dev mock data for local preview, empty states, Instagram-length check in the admin form.

Rough size: steps 1 to 3 are the core (about a session of work); 4 to 6 are smaller follow-ups.

## Things to confirm before building

- URL shape: `/recaps/events/<slug>` (recommended, keeps weekly URLs unchanged) vs `/events/<slug>`.
- Should event photos be uploadable by the photo-uploader password, or admin only?
- Do you want events listed on the home page "latest recap" area, or only on `/recaps`?
- Run the SQL in Supabase yourself, or have it applied through the Supabase connector? (Either way it needs your yes first.)

## Checks when built

- `npm run build` and `npm run lint` pass.
- Draft events never appear on the public site, in the sitemap or in the API feed.
- Preview in dev mock mode, then one real event published and checked on Facebook's share debugger before announcing.
- Nothing is committed, pushed or deployed without the owner's yes (project rule: pushes to main auto-deploy).
