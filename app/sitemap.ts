import type { MetadataRoute } from "next";
import { SITE_URL } from "../lib/site";
import { listRecapPages } from "../lib/recapPages";
import { listSpecialEventPages } from "../lib/specialEvents";
import { specialEventPath } from "../lib/specialEventPath";

// Recap pages are added as they're published; refreshed hourly.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let recaps: Awaited<ReturnType<typeof listRecapPages>> = [];
  try {
    recaps = await listRecapPages();
  } catch {
    // Data source unavailable: still serve the static pages.
  }

  let events: Awaited<ReturnType<typeof listSpecialEventPages>> = [];
  try {
    events = await listSpecialEventPages();
  } catch {
    // Special events table not set up yet, or data source unavailable.
  }

  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/leagues`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/recaps`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/events`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/jerseys`, changeFrequency: "monthly", priority: 0.6 },
    ...recaps.map((recap) => ({
      url: `${SITE_URL}/recaps/${recap.slug}`,
      lastModified: recap.updated ? new Date(recap.updated) : undefined,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...events.map((event) => ({
      url: `${SITE_URL}${specialEventPath(event.slug)}`,
      lastModified: event.updated ? new Date(event.updated) : undefined,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    { url: `${SITE_URL}/contact`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
