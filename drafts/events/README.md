# Event recaps

Recaps for one-off events (tournaments, charity nights, special blind draws): anything that is not a normal league week. These stay separate from the weekly league data and standings.

## How to use it

1. Copy the `_template` folder and rename the copy `YYYY-MM-short-name`, for example `2026-12-winter-classic`.
2. Drop everything from the event into that folder: Scoreholio or spreadsheet exports, bracket PDFs, photos, videos, screenshots.
3. Fill in `notes.md` with what the files do not show (winners if there is no export, highlights, who to thank, what to leave out).
4. Tell Claude Code: `/event-recap 2026-12-winter-classic` (or "write the recap for the winter classic folder").
5. Open `recap.md` in that folder and copy the post from between the two lines. Check the `[NEED: ...]` items first.

## Good to know

- Claude only uses what is in the folder and your notes. Anything missing is flagged, not guessed.
- Posts use placings, records, game scores and event totals, never per-player stat lines.
- Claude can read spreadsheets, PDFs and photos. It cannot watch videos, so describe them in `notes.md`.
- Nothing is posted or published for you.
- Only `notes.md` and `recap.md` are tracked by git. Photos, videos and exports in an event folder are ignored on purpose (they are large and can include private details).
- To put a finished recap on the website, use Admin > Special events: paste the post from `recap.md`, add the photos, and publish. Setup notes are in `drafts/events/SITE-PLAN.md` (the one-time SQL script has to be run in Supabase first).
