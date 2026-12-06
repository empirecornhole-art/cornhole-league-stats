---
name: event-recap
description: Write a recap post for a one-off Empire Cornhole event (tournament, charity night, special blind draw, anything that is not a normal league week) from the files in a folder under drafts/events/. Use when the user gives an event folder or says "write the recap for <event>". Saves recap.md in that folder; never posts or publishes.
---

# Event recap

Turn the files in one event folder into a copy/paste recap post in the same style as the league-night recaps. These events are separate from the weekly league: they do not touch standings, season totals or the importer.

## Input

The user names a folder under `drafts/events/` (for example `2026-12-winter-classic`). If they give only an event name, look for a matching folder; if there isn't one, create it from `drafts/events/_template/notes.md` and ask them to drop their files in.

## Steps

1. **List the folder.** Read `notes.md` first if there is one (the owner's own words win over guesses). Then read every other file:
   - `.csv`, `.txt`, `.md`, `.pdf`, images: read them directly.
   - `.xlsx` / `.xls`: dump read-only from the repo root so the real cells are visible:
     `node -e "const X=require('xlsx');const wb=X.readFile(process.argv[1]);for(const n of wb.SheetNames){console.log('## '+n);console.log(X.utils.sheet_to_csv(wb.Sheets[n]))}" "<file>"`
     Scoreholio exports are identified by their columns, not file names (Bracket/RoundRobin standings, Match log, ScoreMagic).
   - Photos: look at them to pick the best few and write plain captions of what is visibly there. Never name a person from their appearance; only use names from the notes or results.
   - Videos: you cannot hear or watch them. If it helps, pull a few stills with the repo's ffmpeg (`node_modules/ffmpeg-static`) into the scratchpad, and say you only saw stills. Otherwise list the file names and ask for a one-line description.
   - Anything unreadable: say so in the reply.
2. **Build a fact sheet before writing.** Event name, date, location, format, number of teams/players, placings and records, game scores, totals, prizes, sponsors and thank-yous, links. Cross-check numbers across files (standings vs match log, team counts). If two sources disagree, do not pick one quietly: use `[NEED: ...]` and report it.
3. **Write the recap** in the house style below.
4. **Save** it as `drafts/events/<folder>/recap.md` (layout below) and reply with the post text so it can be copied right away, then the open items.

## Rules

- Use only facts in the folder or the user's message. Never invent scores, names, counts, prizes, quotes or moments. Missing fact: write `[NEED: ...]` in the draft and list it in the reply.
- Event-level data only: placings, team records, game scores, event totals and averages. No per-player stat lines (PPR, bags per player, etc.), even if a file contains them. If the owner explicitly asks for something more, check with them first.
- Say nothing about league points, season standings or "Week N" unless the notes say the event counts toward them.
- Exports contain player emails and sign-up details. Never copy emails or other contact details into the post, `recap.md` or your reply. Use player names exactly as Scoreholio shows them (nicknames and emoji included).
- Do not mention anything the notes list under "Anything NOT to mention".
- Write only inside `drafts/events/`. Never publish, post, commit, push or deploy. Never touch `.env*` files.

## House style (matches the league recaps and the site's recap renderer)

- **First block**, alone on one line: `🏆 <Event name> – <Month D, YYYY> Recap 🏆`
- **Second block**: one plain sentence, no leading emoji, on a single line (aim for 60 to 155 characters), saying what the event was and who won. The website uses it as the page description and preview text, and it skips any block that starts with an emoji. Player and team names often start with one (🍁Tom Tom🍁), so open with a plain word ("The", "A", the event name) and never with a name.
- **Sections**: a heading line that starts with an emoji, is 70 characters or fewer and has no ending punctuation, followed by its lines. Use only the ones the data supports:
  - 🔥 champion or winner's story
  - 💪 the road back, for double-elimination comebacks
  - 🥉 third place
  - 🏆 championship match (game scores, bracket reset if it happened)
  - 🏁 Final Results, with `🥇 Champions – Name / Name (7–1)`, `🥈 Runner-Up – ...`, `🥉 3rd Place – ...` (for single-player events, `🥇 Name – record`). Keep this exact line shape; the site's share card reads it.
  - 🎯 Games of the Night: `•` bullets for closest game, longest game, shutout
  - 📊 Event Stats: `•` bullets of totals and averages only, and only if the data exists
  - 🎁 prizes, payouts or giveaways, only if supplied
  - 🙏 thank-yous: hosts, sponsors, venue, volunteers, named in the notes
- **Details**: scores and records with an en dash (`21–15`, `7–1`), headings as `Title – detail`, bullets as `•`, blank line between blocks.
- **Links** on their own line, only if a URL was supplied: `Full bracket: https://...` or `Full standings: https://...` (use exactly one of those two prefixes so the site can turn it into a button).
- **Voice**: plain, upbeat, specific, like the league's own announcer. Short sentences, real numbers, no filler hype, no "not just X, it's Y" patterns, no stacked adjectives. Emoji only in headings and medal lines.
- **Length**: about the size of a league-night recap. Instagram captions cap at 2,200 characters, so if the post is longer, add a trimmed Instagram version (drop 📊, 🎯 and the middle-of-bracket sections first).

## recap.md layout

```
# <Event name> recap draft
Folder: drafts/events/<folder>
Files used: <list, with anything unreadable noted>

## Open items
- [NEED: ...] (one per line, or "None")

## Post (copy everything between the lines)
------------------------------------------------------------
<the post>
------------------------------------------------------------

## Instagram version (only if the post is over 2,200 characters)
------------------------------------------------------------
<trimmed post>
------------------------------------------------------------

## Photo shortlist
<up to 8 file names, best first, each with a plain caption of what is visible>

## Facts used
<each key fact and the file it came from>
```

## Reply format

The post text, then: the file path, any `[NEED: ...]` items, any disagreements between files, and what you could not read (video audio, unreadable files).
