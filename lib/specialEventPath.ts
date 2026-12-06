// Pure helpers (no server or database imports), so the admin screen and the public pages can both use them:
// the address of a special event's public recap page.

/** Lower-case letters, numbers and single dashes only. */
export function cleanSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** "Mohawk Valley Regional" + "2026-11-29" -> "2026-11-mohawk-valley-regional". */
export function specialEventSlug(title: string, date: string): string {
  const month = /^(\d{4}-\d{2})/.exec(String(date || ""))?.[1] || "";
  return cleanSlug(`${month}-${title}`);
}

export function specialEventPath(slug: string): string {
  return `/recaps/events/${slug}`;
}
