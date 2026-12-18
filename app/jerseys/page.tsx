import type { Metadata } from "next";
import Image from "next/image";
import HeroThreads from "../../components/site/HeroThreads";
import FadeIn from "../../components/site/FadeIn";
import JerseyOrderForm from "../../components/site/JerseyOrderForm";
import { STARTING_PRICE } from "../../lib/jerseyOptions";

export const metadata: Metadata = {
  title: "Order Your Empire Jersey",
  description:
    "Order an Empire Cornhole jersey, starting at $45: crew, women's cut, 1/4 zip or hoodie in black or orange/black, with your name on the back and number on the sleeve.",
  alternates: { canonical: "/jerseys" },
  openGraph: { images: ["/jerseys/empire-jersey.jpg"] },
};

const STYLE_NOTES = [
  { label: "Crew Jersey", text: "The classic short-sleeve jersey." },
  { label: "Women's Cut", text: "Same design, fitted for women." },
  { label: "1/4 Zip", text: "Pullover with a quarter zip." },
  { label: "Hoodie", text: "Full design on a hooded sweatshirt." },
];

export default function JerseysPage() {
  return (
    <main className="bg-brand-bg">
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute -top-32 left-1/2 h-[300px] w-[360px] -translate-x-1/2 rounded-full bg-brand-orange/20 blur-[90px] md:h-[420px] md:w-[720px] md:blur-[120px]"
          aria-hidden
        />
        <HeroThreads />
        <FadeIn className="relative mx-auto max-w-4xl px-4 py-14 text-center md:px-6 md:py-24">
          <span className="eyebrow">Team gear</span>
          <h1 className="heading-page mt-4">Order your Empire jersey</h1>
          <p className="mx-auto mt-5 max-w-xl font-sans text-lg text-brand-textSecondary">
            Pick your style, color and size, and add your name and sleeve number. Order now, pay later.
          </p>
          <p className="mt-6 inline-flex items-baseline gap-2 rounded-full bg-brand-panel px-5 py-2.5 font-sans text-brand-textSecondary">
            Starting at <span className="text-2xl font-bold text-brand-orange">${STARTING_PRICE}</span> per jersey
          </p>
        </FadeIn>
      </section>

      <section className="bg-brand-bg">
        <FadeIn className="mx-auto max-w-6xl px-4 pb-20 pt-4 md:px-6 md:pb-28">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-5">
              <div className="lg:sticky lg:top-24">
                <Image
                  src="/jerseys/empire-jersey.jpg"
                  alt="Empire Cornhole jersey designs: orange/black crew jersey front and back with first name and sleeve number, black crew jersey, and orange/black hoodie"
                  width={1024}
                  height={2048}
                  sizes="(min-width: 1024px) 40vw, 100vw"
                  className="h-auto w-full rounded-3xl"
                  priority
                />
                <ul className="mt-6 grid grid-cols-2 gap-4">
                  {STYLE_NOTES.map((s) => (
                    <li key={s.label}>
                      <h2 className="eyebrow">{s.label}</h2>
                      <p className="mt-1 font-sans text-sm text-brand-textSecondary">{s.text}</p>
                    </li>
                  ))}
                </ul>
                <p className="mt-6 font-sans text-sm text-brand-textMuted">
                  Two colors: <strong className="text-brand-text">Orange/Black</strong> (top left) or{" "}
                  <strong className="text-brand-text">Black</strong> (gray and white, bottom left). Made by The Jersey Guy.
                </p>
              </div>
            </div>

            <div className="rounded-3xl bg-brand-panel p-6 md:p-10 lg:col-span-7">
              <JerseyOrderForm />
            </div>
          </div>
        </FadeIn>
      </section>
    </main>
  );
}
