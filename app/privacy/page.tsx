import type { Metadata } from "next";
import LegalPage, { LegalBullets, LegalLink, LegalSection } from "../../components/site/LegalPage";
import { getSiteSettings } from "../../lib/settings";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What Empire Cornhole League collects through this website and its Facebook and Instagram posting, how it's used, and how to ask us to delete it.",
  alternates: { canonical: "/privacy" },
};

export const dynamic = "force-dynamic";

const LAST_UPDATED = "December 20, 2026";

export default async function PrivacyPage() {
  const settings = await getSiteSettings();
  const email = settings.contact_email || "info@empirecornhole.com";
  const mail = <LegalLink href={`mailto:${email}`}>{email}</LegalLink>;
  const strong = (text: string) => <strong className="font-semibold text-brand-text">{text}</strong>;

  return (
    <LegalPage
      title="Privacy policy"
      intro="What we collect, why we collect it, and how to ask us to delete it."
      lastUpdated={LAST_UPDATED}
    >
      <LegalSection title="Who we are">
        <p>
          Empire Cornhole League runs weekly cornhole nights and events in New Berlin, NY. This policy covers
          our website (www.empirecornhole.com and leagues.empirecornhole.com) and the tool we use to post to our
          own Facebook Page and Instagram account. Questions go to {mail}.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <p>We only collect what you send us, plus the league results we publish.</p>
        <LegalBullets
          items={[
            <>
              {strong("Contact form:")} your name, email, what you're interested in, and your message. We keep it so we can
              reply, and we get a copy by email.
            </>,
            <>
              {strong("Jersey orders:")} your name, email, phone number (optional), how you'd like to pay, notes, and the
              jersey details you choose (style, color, size, name on the back, sleeve number). We don't take payment on
              this site. We send you payment details by email.
            </>,
            <>
              {strong("Store orders:")} checkout and payment are handled by Shopify on its own secure checkout. We never
              see your card details. Shopify sends us your name, email, shipping address and what you ordered so we can
              fill the order, and we copy those details into a private spreadsheet we use to track orders.
            </>,
            <>
              {strong("League results:")} player and team names, placings, scores and standings from league nights and
              events are published on this site and on our social media.
            </>,
            <>
              {strong("Photos and video:")} we post photos and video from league nights and events on this site and on
              our social media.
            </>,
            <>
              {strong("Site visits:")} we use Vercel Web Analytics to count page views. It doesn't use cookies and doesn't
              identify you.
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection title="Facebook and Instagram">
        <p>
          We use a Meta (Facebook) app only to publish the league's own posts, such as week recaps, photos, videos
          and Stories, to the Empire Cornhole Facebook Page and Instagram account.
        </p>
        <p>
          You never log in to that app, and it doesn't collect information about Facebook or Instagram users. It
          doesn't read or store anything about the people who see, like or comment on our posts. Those reactions stay
          on Facebook and Instagram under Meta's own privacy policy.
        </p>
      </LegalSection>

      <LegalSection title="How we use it">
        <p>
          We use your information to reply to you, fill your orders and run the league. We don't sell it, and we
          don't share it with anyone except the services that run the site for us:
        </p>
        <LegalBullets
          items={[
            <>{strong("Supabase:")} our database.</>,
            <>{strong("Vercel:")} website hosting, photo and video storage, and page-view counts.</>,
            <>{strong("Resend:")} sends us an email when a form is submitted.</>,
            <>{strong("Shopify:")} store checkout.</>,
            <>{strong("Google:")} the private spreadsheet we track store orders in.</>,
            <>{strong("Meta:")} publishing our posts to Facebook and Instagram.</>,
          ]}
        />
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          We keep messages and orders as long as we need them to run the league, or until you ask us to delete
          them.
        </p>
      </LegalSection>

      <LegalSection id="data-deletion" title="Deleting your data">
        <p>
          Email {mail} with the subject &quot;Delete my data&quot;. Include the name and email you used. We'll delete
          your contact messages, jersey orders and store order records, and we'll take down your name or photos from
          this site and our Facebook and Instagram if you ask. We'll confirm by email within 30 days.
        </p>
        <p>
          Our Meta app doesn't store any data about Facebook or Instagram users, so there's nothing from Facebook to
          delete. Shopify keeps its own copy of store orders under its own privacy policy.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          This site isn't meant for children under 13, and we don't knowingly collect their information. If you
          think a child has sent us their details, email us and we'll delete them.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          If we change this policy, we'll update this page and the date at the top.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
