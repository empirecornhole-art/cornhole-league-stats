"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/leagues", label: "League" },
  { href: "/recaps", label: "Recaps" },
  { href: "/events", label: "Events" },
  { href: "/jerseys", label: "Jerseys" },
  { href: "/contact", label: "Contact" },
];

export default function Nav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // "closing" keeps the menu mounted while it animates back up the way it came
  // in; it unmounts on animationend.
  const [closing, setClosing] = useState(false);
  const expanded = open && !closing;

  function closeMenu() {
    if (open) setClosing(true);
  }

  function finishClosing() {
    setOpen(false);
    setClosing(false);
  }

  // Backstop for animationend: it never fires if the animation is skipped
  // (e.g. a backgrounded tab), which would leave the menu stuck open.
  useEffect(() => {
    if (!closing) return;
    const t = window.setTimeout(finishClosing, 300);
    return () => window.clearTimeout(t);
  }, [closing]);

  // Close on navigation (covers back/forward, not just link clicks).
  useEffect(() => {
    setOpen(false);
    setClosing(false);
  }, [pathname]);

  // While open: lock page scroll behind the menu, close on Escape, and close
  // if the viewport grows past the mobile breakpoint.
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setClosing(true);
    };
    const desktop = window.matchMedia("(min-width: 768px)");
    const onResize = () => {
      if (desktop.matches) {
        setOpen(false);
        setClosing(false);
      }
    };

    window.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);

  return (
    <header className={`chrome sticky top-0 z-50 ${pathname.startsWith("/leagues") ? "" : "chrome-edge"}`}>
      <div className="mx-auto flex h-[var(--nav-h)] max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
        <Link href="/" className="flex items-center gap-3" onClick={() => setOpen(false)}>
          <Image
            src="/ec-logo.png"
            alt="Empire Cornhole League"
            width={64}
            height={64}
            className="h-11 w-11 rounded-lg object-contain md:h-14 md:w-14"
            priority
          />
          <span className="flex flex-col leading-none">
            <span className="font-display text-lg uppercase tracking-[0.01em] text-brand-text md:text-xl">
              Empire Cornhole
            </span>
            <span className="font-sans text-xs font-bold uppercase tracking-[0.12em] text-brand-orange">
              League
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          {NAV_LINKS.map((link) => {
            const active = link.href === "/" ? pathname === "/" : pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`font-sans text-[0.9375rem] font-semibold transition-colors duration-200 ${
                  active
                    ? "text-brand-orange underline decoration-2 underline-offset-8"
                    : "text-brand-textSecondary hover:text-brand-text"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:block">
          <Link href="/contact" className="btn-nav-cta">
            Join the League
          </Link>
        </div>

        <button
          type="button"
          onClick={() => (expanded ? closeMenu() : (setClosing(false), setOpen(true)))}
          aria-label="Toggle navigation menu"
          aria-expanded={expanded}
          className="flex h-10 w-10 flex-col items-center justify-center gap-1.5 rounded-lg border border-white/15 md:hidden"
        >
          <span
            className={`block h-0.5 w-5 bg-brand-text transition duration-200 ${expanded ? "translate-y-2 rotate-45" : ""}`}
          />
          <span className={`block h-0.5 w-5 bg-brand-text transition duration-200 ${expanded ? "opacity-0" : ""}`} />
          <span
            className={`block h-0.5 w-5 bg-brand-text transition duration-200 ${expanded ? "-translate-y-2 -rotate-45" : ""}`}
          />
        </button>
      </div>

      {open && (
        <div
          onAnimationEnd={() => closing && finishClosing()}
          className={`${closing ? "menu-out" : "menu-in"} max-h-[calc(100dvh-var(--nav-h))] overflow-y-auto border-t border-white/10 bg-brand-bg px-4 pb-6 pt-2 md:hidden`}
        >
          <nav className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => {
              const active = link.href === "/" ? pathname === "/" : pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className={`rounded-lg px-3 py-3 font-sans text-lg font-semibold transition-colors duration-200 ${
                    active ? "bg-white/5 text-brand-orange" : "text-brand-textSecondary hover:bg-white/5 hover:text-brand-text"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <Link href="/contact" onClick={() => setOpen(false)} className="btn-nav-cta mt-4 w-full">
            Join the League
          </Link>
        </div>
      )}
    </header>
  );
}
