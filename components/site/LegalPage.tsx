import FadeIn from "./FadeIn";

/** Shared layout for the plain-text policy pages (/privacy and /terms). */
export default function LegalPage({
  title,
  intro,
  lastUpdated,
  children,
}: {
  title: string;
  intro: string;
  lastUpdated: string;
  children: React.ReactNode;
}) {
  return (
    <main className="bg-brand-bg">
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute -top-32 left-1/2 h-[300px] w-[360px] -translate-x-1/2 rounded-full bg-brand-orange/20 blur-[90px] md:h-[420px] md:w-[720px] md:blur-[120px]"
          aria-hidden
        />
        <FadeIn className="relative mx-auto max-w-4xl px-4 py-14 text-center md:px-6 md:py-20">
          <span className="eyebrow">Last updated {lastUpdated}</span>
          <h1 className="heading-page mt-4">{title}</h1>
          <p className="mx-auto mt-5 max-w-xl font-sans text-lg text-brand-textSecondary">{intro}</p>
        </FadeIn>
      </section>

      <div className="mx-auto max-w-3xl space-y-10 px-4 pb-20 md:px-6 md:pb-28">{children}</div>
    </main>
  );
}

export function LegalSection({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-white/10 pt-10">
      <h2 className="heading-card text-2xl md:text-3xl">{title}</h2>
      <div className="mt-4 space-y-4 font-sans text-base leading-relaxed text-brand-textSecondary md:text-lg">{children}</div>
    </section>
  );
}

export function LegalBullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-6 marker:text-brand-orange">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

export function LegalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="font-semibold text-brand-text underline decoration-white/25 underline-offset-4 transition-colors duration-150 hover:text-brand-orange hover:decoration-brand-orange"
    >
      {children}
    </a>
  );
}
