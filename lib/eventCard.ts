/**
 * Pulls the headline results for a special event's share card out of the recap text:
 * one row per "🏁 <Label> Final Results" block, using that block's first 🥇 line.
 * Everything is optional, because a recap can be edited freely; whatever isn't found is
 * simply left off the card. Only event-level results are used (placings and records).
 */

export type EventCardRow = { label: string; value: string; note: string };

const DASH = "[\\u2013\\u2014-]"; // en dash, em dash or hyphen
const MAX_ROWS = 3;

const norm = (s: string) => s.replace(/[–—]/g, "-");

/** Card fonts have no emoji, so drop them (and the joiners/variation selectors that go with them). */
function stripEmoji(s: string) {
  return s
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[‍︎️\u{1F3FB}-\u{1F3FF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function eventCardRows(body: string): EventCardRow[] {
  const lines = body.replace(/\r/g, "").split("\n").map((l) => l.trim());
  const rows: EventCardRow[] = [];

  for (let i = 0; i < lines.length && rows.length < MAX_ROWS; i++) {
    const heading = lines[i].match(/^\u{1F3C1}\s+(.*?)\s*Final Results$/iu);
    if (!heading) continue;
    const label = stripEmoji(heading[1]) || "Final results";

    // The block runs until the next blank line.
    for (let j = i + 1; j < lines.length && lines[j] !== ""; j++) {
      const medal = lines[j].match(/^\u{1F947}\s+(.+)$/u);
      if (!medal) continue;

      let text = medal[1].trim();
      let record = "";
      const rec = text.match(new RegExp(`\\s+\\((\\d+${DASH}\\d+)\\)$`));
      if (rec) {
        record = norm(rec[1]);
        text = text.slice(0, rec.index).trim();
      }

      let value = text;
      const champ = text.match(new RegExp(`^Champions?\\s+${DASH}\\s+(.+)$`, "i"));
      if (champ) {
        // "Team name: Player / Player" shows the team name only.
        value = champ[1].split(":")[0];
      } else {
        // Single-player events: "Name – 4–1" (the record may follow a dash instead of brackets).
        const solo = text.match(new RegExp(`^(.+?)\\s+${DASH}\\s+(\\d+${DASH}\\d+)$`));
        if (solo) {
          value = solo[1];
          record = norm(solo[2]);
        }
      }

      value = stripEmoji(value);
      if (value) rows.push({ label, value, note: record });
      break;
    }
  }
  return rows;
}
