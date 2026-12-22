import type { Metadata } from "next";
import LegalPage, { LegalLink, LegalSection } from "../../components/site/LegalPage";
import { getSiteSettings } from "../../lib/settings";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "The terms for using the Empire Cornhole League website, including jersey and store orders, league results, event sign-ups, photos and social posts.",
  alternates: { canonical: "/terms" },
};

export const dynamic = "force-dynamic";

const LAST_UPDATED = "December 21, 2026";

export default async function TermsPage() {
  const settings = await getSiteSettings();
  const email = settings.contact_email || "info@empirecornhole.com";
  const mail = <LegalLink href={`mailto:${email}`}>{email}</LegalLink>;

  return (
    <LegalPage title="Terms of service" intro="The ground rules for using this website and ordering from us." lastUpdated={LAST_UPDATED}>
      <LegalSection title="About these terms">
        <p>
          Empire Cornhole League runs weekly cornhole nights and events in New Berlin, NY. These terms cover our website
          (www.empirecornhole.com and leagues.empirecornhole.com) and the tool we use to post to our own Facebook Page and
          Instagram account. By using the site, you agree to them. If you don't agree, please don't use the site.
        </p>
      </LegalSection>

      <LegalSection title="Using the site">
        <p>
          You're welcome to browse, share links and look up results. Please don't try to break into the site, overload it,
          send spam through the forms, or submit someone else's details without their permission.
        </p>
      </LegalSection>

      <LegalSection title="Results and standings">
        <p>
          We do our best to keep scores, standings, schedules and recaps correct, but mistakes happen and we may correct
          them later. If something looks wrong, email {mail}.
        </p>
      </LegalSection>

      <LegalSection title="Jersey orders">
        <p>
          Sending the jersey form tells us what you want. You don't pay anything at that point. We'll email you payment
          details before the order goes in.
        </p>
        <p>
          Jerseys are made to order with the name and number you give us, so please check your spelling, size and color
          before you send the form. If you need to change or cancel an order, email us as soon as you can, before you pay.
        </p>
      </LegalSection>

      <LegalSection title="Store orders">
        <p>
          Store checkout and payment are handled by Shopify. Shopify's own terms, and any shipping or return details shown
          at checkout, apply to those orders. If there's a problem with something you bought, email us.
        </p>
      </LegalSection>

      <LegalSection title="Events and sign-ups">
        <p>
          Dates, times, formats and locations can change, so check the event listing before you travel. Some sign-up links
          go to other websites, which have their own terms and privacy policies.
        </p>
      </LegalSection>

      <LegalSection title="Photos and content">
        <p>
          We post photos and video from league nights and events on this site and on our social media. If you'd like one of
          you taken down, email us and we'll remove it.
        </p>
        <p>
          The Empire Cornhole name, logo, recaps and graphics belong to the league. Feel free to share our posts and
          links, but please ask before you use our name or logo to sell or promote something.
        </p>
      </LegalSection>

      <LegalSection title="Facebook and Instagram">
        <p>
          We use a Meta (Facebook) app only to publish the league's own posts to our own Facebook Page and Instagram
          account. It isn't open to the public, and you never need to log in to it. Facebook and Instagram have their own
          terms for using their services.
        </p>
      </LegalSection>

      <LegalSection title="Privacy">
        <p>
          Our <LegalLink href="/privacy">privacy policy</LegalLink> explains what we collect and how to ask us to delete it.
        </p>
      </LegalSection>

      <LegalSection title="No guarantees">
        <p>
          We provide the site as it is, and we can't promise it will always be available or free of errors. As far as the
          law allows, we aren't responsible for losses that come from using the site or relying on something posted here.
          Nothing in these terms takes away rights you have by law.
        </p>
      </LegalSection>

      <LegalSection title="Governing law">
        <p>These terms are governed by the laws of New York State.</p>
      </LegalSection>

      <LegalSection title="Changes and questions">
        <p>
          If we change these terms, we'll update this page and the date at the top. Questions go to {mail}.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
