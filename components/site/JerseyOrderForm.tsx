"use client";

import { useState } from "react";
import { JERSEY_COLORS, JERSEY_SIZES, JERSEY_STYLES, MAX_ITEMS, PAY_METHODS, STARTING_PRICE } from "../../lib/jerseyOptions";

type Item = { style: string; style_other: string; color: string; size: string; back_name: string; sleeve_number: string };
type Status = "idle" | "sending" | "sent" | "error";

const INPUT =
  "mt-2 w-full rounded-xl border bg-brand-bg px-4 py-3.5 font-sans text-base text-brand-text placeholder:text-brand-textFaint focus:border-brand-orange focus:outline-none";

const EMPTY_ITEM: Item = { style: "", style_other: "", color: "", size: "", back_name: "", sleeve_number: "" };
const EMPTY = { name: "", email: "", phone: "", pay_method: "", notes: "" };

function Chips({
  label,
  options,
  value,
  onChange,
  error,
  id,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
  error?: string;
  id: string;
}) {
  return (
    <fieldset>
      <legend className="field-label">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-2" aria-describedby={error ? `${id}-error` : undefined}>
        {options.map((option) => {
          const active = value === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option)}
              className={`min-h-11 rounded-full px-4 font-sans text-sm font-semibold transition-[background-color,color] duration-150 ${
                active ? "bg-brand-orange text-brand-bg" : "bg-white/[0.07] text-brand-textSecondary hover:bg-white/[0.12] hover:text-brand-text"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 font-sans text-sm text-brand-down">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export default function JerseyOrderForm() {
  const [values, setValues] = useState(EMPTY);
  const [items, setItems] = useState<Item[]>([{ ...EMPTY_ITEM }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [formError, setFormError] = useState("");
  const [sentCount, setSentCount] = useState(0);

  function clearError(...keys: string[]) {
    if (keys.some((k) => errors[k])) {
      setErrors((e) => {
        const next = { ...e };
        keys.forEach((k) => delete next[k]);
        return next;
      });
    }
  }

  function update(field: keyof typeof EMPTY, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    clearError(field);
  }

  function updateItem(index: number, field: keyof Item, value: string) {
    setItems((list) => list.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
    clearError(`items.${index}.${field}`, "items");
  }

  function addItem() {
    // Start the new item from the last one's color, size, name and number: most people order matching gear.
    setItems((list) => {
      const last = list[list.length - 1];
      return [...list, { ...EMPTY_ITEM, color: last?.color || "", size: last?.size || "", back_name: last?.back_name || "", sleeve_number: last?.sleeve_number || "" }];
    });
  }

  function removeItem(index: number) {
    setItems((list) => list.filter((_, i) => i !== index));
    // Item errors are keyed by position, so they no longer line up.
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith("items."))));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    setFormError("");

    try {
      const website = (new FormData(e.currentTarget).get("website") as string) || "";
      const res = await fetch("/api/jersey-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, items, website }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.ok) {
        setSentCount(items.length);
        setStatus("sent");
        setValues(EMPTY);
        setItems([{ ...EMPTY_ITEM }]);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      if (data.errors) setErrors(data.errors);
      setFormError(data.error || (data.errors ? "Please fix the highlighted fields." : "Something went wrong. Please try again."));
      setStatus("error");
    } catch {
      setFormError("Couldn't reach the server. Check your connection and try again.");
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div className="flex flex-col items-start gap-4" role="status">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-up/15 text-brand-up">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
            <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h2 className="heading-card">Order received</h2>
        <p className="font-sans text-sm text-brand-textSecondary">
          Thanks! We got your order for {sentCount} item{sentCount === 1 ? "" : "s"}. You don&apos;t pay anything yet. We&apos;ll email you
          payment details before the order goes in.
        </p>
        <button type="button" onClick={() => setStatus("idle")} className="btn-secondary mt-2">
          Place another order
        </button>
      </div>
    );
  }

  const border = (key: string) => (errors[key] ? "border-brand-down/70" : "border-white/15");
  const errorText = (key: string) =>
    errors[key] ? (
      <p id={`jersey-${key.replace(/\./g, "-")}-error`} className="mt-1.5 font-sans text-sm text-brand-down">
        {errors[key]}
      </p>
    ) : null;
  const a11y = (key: string) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `jersey-${key.replace(/\./g, "-")}-error` : undefined,
  });

  return (
    <form className="flex flex-col gap-6" onSubmit={handleSubmit} noValidate>
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="jersey-website">Website</label>
        <input id="jersey-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <div>
        <label htmlFor="jersey-name" className="field-label">
          Your name
        </label>
        <input
          id="jersey-name"
          type="text"
          autoComplete="name"
          className={`${INPUT} ${border("name")}`}
          placeholder="Jane Doe"
          value={values.name}
          onChange={(e) => update("name", e.target.value)}
          {...a11y("name")}
        />
        {errorText("name")}
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="jersey-email" className="field-label">
            Email
          </label>
          <input
            id="jersey-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            className={`${INPUT} ${border("email")}`}
            placeholder="you@email.com"
            value={values.email}
            onChange={(e) => update("email", e.target.value)}
            {...a11y("email")}
          />
          {errorText("email")}
        </div>
        <div>
          <label htmlFor="jersey-phone" className="field-label">
            Phone <span className="font-normal text-brand-textFaint">(optional)</span>
          </label>
          <input
            id="jersey-phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            className={`${INPUT} ${border("phone")}`}
            placeholder="(555) 555-5555"
            value={values.phone}
            onChange={(e) => update("phone", e.target.value)}
            {...a11y("phone")}
          />
          {errorText("phone")}
        </div>
      </div>
      <p className="-mt-3 font-sans text-sm text-brand-textMuted">We&apos;ll email your payment link here.</p>

      <div>
        <label htmlFor="jersey-pay" className="field-label">
          How would you like to pay?
        </label>
        <select
          id="jersey-pay"
          className={`${INPUT} ${border("pay_method")}`}
          value={values.pay_method}
          onChange={(e) => update("pay_method", e.target.value)}
          {...a11y("pay_method")}
        >
          <option value="">Pick one</option>
          {PAY_METHODS.map((method) => (
            <option key={method} value={method}>
              {method}
            </option>
          ))}
        </select>
        {errorText("pay_method")}
      </div>

      {items.map((item, i) => {
        const k = (f: string) => `items.${i}.${f}`;
        return (
          <section key={i} className="flex flex-col gap-5 rounded-2xl bg-brand-bg p-5 md:p-6" aria-label={`Item ${i + 1}`}>
            <div className="flex items-center justify-between gap-3">
              <h3 className="heading-card">Item {i + 1}</h3>
              {items.length > 1 && (
                <button type="button" onClick={() => removeItem(i)} className="min-h-11 px-2 font-sans text-sm font-semibold text-brand-textMuted hover:text-brand-down">
                  Remove
                </button>
              )}
            </div>

            <Chips id={`jersey-${i}-style`} label="Style" options={JERSEY_STYLES} value={item.style} onChange={(v) => updateItem(i, "style", v)} error={errors[k("style")]} />

            {item.style === "Other" && (
              <div>
                <label htmlFor={`jersey-${i}-style-other`} className="field-label">
                  What would you like?
                </label>
                <input
                  id={`jersey-${i}-style-other`}
                  type="text"
                  className={`${INPUT} ${border(k("style_other"))}`}
                  placeholder="Shorts, long sleeve, tank top..."
                  value={item.style_other}
                  onChange={(e) => updateItem(i, "style_other", e.target.value)}
                  {...a11y(k("style_other"))}
                />
                {errorText(k("style_other"))}
              </div>
            )}

            <Chips id={`jersey-${i}-color`} label="Color" options={JERSEY_COLORS} value={item.color} onChange={(v) => updateItem(i, "color", v)} error={errors[k("color")]} />

            <div>
              <label htmlFor={`jersey-${i}-size`} className="field-label">
                Size
              </label>
              <select
                id={`jersey-${i}-size`}
                className={`${INPUT} ${border(k("size"))}`}
                value={item.size}
                onChange={(e) => updateItem(i, "size", e.target.value)}
                {...a11y(k("size"))}
              >
                <option value="">Pick a size</option>
                {JERSEY_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              {errorText(k("size"))}
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[1fr_10rem]">
              <div>
                <label htmlFor={`jersey-${i}-back`} className="field-label">
                  Name on back <span className="font-normal text-brand-textFaint">(optional)</span>
                </label>
                <input
                  id={`jersey-${i}-back`}
                  type="text"
                  className={`${INPUT} ${border(k("back_name"))} uppercase`}
                  placeholder="FIRST NAME"
                  value={item.back_name}
                  onChange={(e) => updateItem(i, "back_name", e.target.value)}
                  {...a11y(k("back_name"))}
                />
                {errorText(k("back_name"))}
              </div>
              <div>
                <label htmlFor={`jersey-${i}-number`} className="field-label">
                  Sleeve # <span className="font-normal text-brand-textFaint">(optional)</span>
                </label>
                <input
                  id={`jersey-${i}-number`}
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  className={`${INPUT} ${border(k("sleeve_number"))}`}
                  placeholder="00"
                  value={item.sleeve_number}
                  onChange={(e) => updateItem(i, "sleeve_number", e.target.value.replace(/\D/g, ""))}
                  {...a11y(k("sleeve_number"))}
                />
                {errorText(k("sleeve_number"))}
              </div>
            </div>
          </section>
        );
      })}

      {items.length < MAX_ITEMS && (
        <button type="button" onClick={addItem} className="btn-secondary self-start">
          + Add another item
        </button>
      )}

      <div>
        <label htmlFor="jersey-notes" className="field-label">
          Notes <span className="font-normal text-brand-textFaint">(optional)</span>
        </label>
        <textarea
          id="jersey-notes"
          rows={3}
          className={`${INPUT} ${border("notes")}`}
          placeholder="Anything else we should know?"
          value={values.notes}
          onChange={(e) => update("notes", e.target.value)}
          {...a11y("notes")}
        />
        {errorText("notes")}
      </div>

      {formError && (
        <p className="rounded-lg border border-brand-down/30 bg-brand-down/10 px-4 py-3 font-sans text-sm text-brand-down" role="alert">
          {formError}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <button type="submit" className="btn-primary self-start disabled:opacity-60" disabled={status === "sending"}>
          {status === "sending" ? "Sending..." : `Place order (${items.length} item${items.length === 1 ? "" : "s"})`}
        </button>
        <p className="font-sans text-sm text-brand-textMuted">
          Starting at ${STARTING_PRICE} per jersey. No payment now: we&apos;ll email you a payment link before the order goes in.
        </p>
      </div>
    </form>
  );
}
