import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import RecapBody from "../../../../components/site/RecapBody";
import PhotoThumb from "../../../../components/site/PhotoThumb";
import JsonLd from "../../../../components/site/JsonLd";
import ShareButton from "../../../../components/site/ShareButton";
import { getSpecialEventPage, listSpecialEventPages, type SpecialEventPage } from "../../../../lib/specialEvents";
import { specialEventPath } from "../../../../lib/specialEventPath";
import { formatLongDate } from "../../../../lib/format";
import { SITE_NAME, SITE_URL } from "../../../../lib/site";

// Rebuilt at most every 5 minutes (and straight away when an admin saves the event).
export const revalidate = 300;

type Params = { slug: string };

// Existing events are prebuilt; one published later is built on its first visit, then cached.
export async function generateStaticParams(): Promise<Params[]> {
  try {
    return (await listSpecialEventPages()).map((e) => ({ slug: e.slug }));
  } catch {
    return [];
  }
}

async function load(slug: string) {
  try {
    return await getSpecialEventPage(slug);
  } catch {
    return null;
  }
}

const ogPhoto = (event: SpecialEventPage) => event.photos.find((p) => /^https?:\/\//.test(p.url))?.url;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) return { title: "Event not found", robots: { index: false } };

  const { event } = page;
  const title = `${event.title}: Results & Recap`;
  const description =
    event.excerpt || `Results and recap from ${event.title}${event.location ? ` at ${event.location}` : ""}, run by Empire Cornhole League.`;
  // A designed card for this event (name, date and the winners). The version in the URL changes when the
  // event is republished, so Facebook and others fetch a fresh card instead of a cached one.
  const image = `/og/event/${event.slug}${event.updated ? `?v=${new Date(event.updated).getTime()}` : ""}`;

  return {
    title,
    description,
    alternates: { canonical: specialEventPath(event.slug) },
    openGraph: {
      type: "article",
      siteName: SITE_NAME,
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [{ url: image }],
    },
    twitter: { card: "summary_large_image", title: `${title} | ${SITE_NAME}`, description, images: [image] },
  };
}

function PagerLink({ event, label }: { event: SpecialEventPage; label: string }) {
  return (
    <Link
      href={specialEventPath(event.slug)}
      className="block rounded-2xl border border-white/10 bg-brand-panel p-5 transition-colors duration-200 hover:bg-brand-raised"
    >
      <span className="eyebrow">{label}</span>
      <span className="mt-2 block font-display text-2xl uppercase leading-tight text-brand-text">{event.title}</span>
    </Link>
  );
}

export default async function SpecialEventRoute({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) notFound();

  const { event, newer, older } = page;
  const longDate = formatLongDate(event.date);
  const url = `${SITE_URL}${specialEventPath(event.slug)}`;
  const image = ogPhoto(event);

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${event.title}: Results & Recap`,
    description: event.excerpt || undefined,
    datePublished: event.date,
    dateModified: event.updated || undefined,
    mainEntityOfPage: url,
    image: image || `${SITE_URL}/og`,
    author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL, logo: { "@type": "ImageObject", url: `${SITE_URL}/ec-logo.png` } },
  };
  const eventJsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: event.title,
    startDate: event.date,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    sport: "Cornhole",
    url,
    location: event.location ? { "@type": "Place", name: event.location.split(",")[0].trim(), address: event.location } : undefined,
    organizer: { "@type": "SportsOrganization", name: SITE_NAME, url: SITE_URL },
  };
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Recaps", item: `${SITE_URL}/recaps` },
      { "@type": "ListItem", position: 3, name: event.title, item: url },
    ],
  };

  return (
    <main className="bg-brand-bg">
      <JsonLd data={[articleJsonLd, eventJsonLd, breadcrumbJsonLd]} />

      <section className="mx-auto max-w-4xl px-4 pb-6 pt-12 md:px-6 md:pt-20">
        <Link href="/recaps" className="font-sans text-sm font-bold text-brand-orange underline-offset-4 hover:underline">
          &larr; All recaps
        </Link>
        <span className="eyebrow mt-6 block">Special event{longDate ? ` · ${longDate}` : ""}</span>
        <h1 className="heading-page mt-3">{event.title}</h1>
        {(event.format || event.location) && (
          <p className="mt-4 font-sans text-lg text-brand-textSecondary">
            {[event.format, event.location].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <ShareButton
            path={specialEventPath(event.slug)}
            title={`${event.title} | ${SITE_NAME}`}
            text={event.excerpt || `Results and recap from ${event.title}.`}
          />
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 pb-10 md:px-6">
        <div className="rounded-3xl bg-brand-panel p-6 md:p-10">
          <RecapBody text={event.body} headingLevel={2} />
        </div>
      </section>

      {event.photos.length > 0 && (
        <section className="mx-auto max-w-4xl px-4 pb-10 md:px-6">
          <h2 className="heading-section">Photos</h2>
          <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
            {event.photos.map((photo, i) => (
              <a
                key={photo.id}
                href={photo.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${event.title} photo ${i + 1} full size`}
                className="relative block aspect-square overflow-hidden rounded-2xl bg-brand-panel"
              >
                <PhotoThumb
                  src={photo.url}
                  alt={photo.caption || `${event.title}, ${SITE_NAME}${event.location ? `, ${event.location}` : ""}, photo ${i + 1}`}
                  width={640}
                  className="object-[50%_25%]"
                />
              </a>
            ))}
          </div>
        </section>
      )}

      {(newer || older) && (
        <nav aria-label="More special events" className="mx-auto grid max-w-4xl gap-4 px-4 pb-20 sm:grid-cols-2 md:px-6">
          {older ? <PagerLink event={older} label="Earlier event" /> : <span />}
          {newer ? <PagerLink event={newer} label="Later event" /> : <span />}
        </nav>
      )}
    </main>
  );
}
