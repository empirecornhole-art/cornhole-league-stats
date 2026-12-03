// Pure caption helpers (no server or React imports) shared by the admin panel and the automatic poster.

export const IG_LIMIT = 2200;

// Lowest-priority sections go first when the recap is too long for Instagram.
const DROP_ORDER = ["📊", "🎯", "🥉 Third", "💪", "🔥 Winner", "🎁"];

/** Trims the recap to Instagram's caption limit by dropping whole sections, least important first. */
export function fitCaption(text: string, limit = IG_LIMIT) {
  // Links aren't clickable in Instagram captions, so they're dropped there.
  let blocks = text.split("\n\n").filter((b) => !/^(Full standings|Full bracket):/i.test(b.trim()));
  const length = () => blocks.join("\n\n").length;
  for (const prefix of DROP_ORDER) {
    if (length() <= limit) break;
    blocks = blocks.filter((b) => !b.trimStart().startsWith(prefix));
  }
  let out = blocks.join("\n\n");
  if (out.length > limit) {
    const cut = out.slice(0, limit - 2);
    out = `${cut.slice(0, Math.max(cut.lastIndexOf("\n"), 0) || cut.length).trimEnd()}\n…`;
  }
  return out;
}
