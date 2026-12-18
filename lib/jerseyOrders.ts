import { getSupabaseAdmin } from "./supabaseAdmin";
import { getSiteSettings } from "./settings";

import { JERSEY_COLORS, JERSEY_SIZES, JERSEY_STYLES, MAX_ITEMS, PAY_METHODS } from "./jerseyOptions";

export { JERSEY_COLORS, JERSEY_SIZES, JERSEY_STYLES, MAX_ITEMS, PAY_METHODS };

export type JerseyItem = {
  style: string;
  style_other: string;
  color: string;
  size: string;
  back_name: string;
  sleeve_number: string;
};

export type JerseyOrderInput = {
  name: string;
  email: string;
  phone: string;
  pay_method: string;
  notes: string;
  items: JerseyItem[];
};

export type JerseyOrderRow = JerseyOrderInput & {
  id: string;
  created_at: string;
  paid: boolean;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Generous caps only to stop junk; the name on back has no real limit.
const LIMITS = { name: 120, email: 254, phone: 40, notes: 2000, style_other: 300, back_name: 200 };

const str = (v: unknown) => String(v ?? "").trim();

/**
 * Trims and validates an order. Errors are keyed by field: "name", "email", "pay_method",
 * or "items.<index>.<field>" for a single item.
 */
export function validateJerseyOrder(body: any): { input: JerseyOrderInput; errors: Record<string, string> } {
  const rawItems = Array.isArray(body?.items) ? body.items.slice(0, MAX_ITEMS) : [];
  const input: JerseyOrderInput = {
    name: str(body?.name),
    email: str(body?.email),
    phone: str(body?.phone),
    pay_method: str(body?.pay_method),
    notes: str(body?.notes),
    items: rawItems.map((item: any) => ({
      style: str(item?.style),
      style_other: str(item?.style_other),
      color: str(item?.color),
      size: str(item?.size),
      back_name: str(item?.back_name),
      sleeve_number: str(item?.sleeve_number),
    })),
  };

  const errors: Record<string, string> = {};
  if (!input.name) errors.name = "Please add your name.";
  // Payment links go out by email, so email is required; phone is a backup.
  if (!input.email) errors.email = "Please add your email. We'll send your payment details there.";
  else if (!EMAIL_PATTERN.test(input.email)) errors.email = "That email doesn't look right.";
  if (!(PAY_METHODS as readonly string[]).includes(input.pay_method)) errors.pay_method = "Pick how you'd like to pay.";
  if (input.name.length > LIMITS.name) errors.name = "That name is too long.";
  if (input.email.length > LIMITS.email) errors.email = "That email is too long.";
  if (input.phone.length > LIMITS.phone) errors.phone = "That phone number is too long.";
  if (input.notes.length > LIMITS.notes) errors.notes = `Please keep notes under ${LIMITS.notes} characters.`;
  if (!input.items.length) errors.items = "Add at least one item.";

  input.items.forEach((item, i) => {
    const key = (f: string) => `items.${i}.${f}`;
    if (!(JERSEY_STYLES as readonly string[]).includes(item.style)) errors[key("style")] = "Pick a style.";
    if (item.style === "Other" && !item.style_other) errors[key("style_other")] = "Tell us what you'd like.";
    if (item.style !== "Other") item.style_other = "";
    if (!(JERSEY_COLORS as readonly string[]).includes(item.color)) errors[key("color")] = "Pick a color.";
    if (!(JERSEY_SIZES as readonly string[]).includes(item.size)) errors[key("size")] = "Pick a size.";
    if (item.sleeve_number && !/^\d{1,2}$/.test(item.sleeve_number)) errors[key("sleeve_number")] = "Use a number from 0 to 99 (00 is fine).";
    if (item.style_other.length > LIMITS.style_other) errors[key("style_other")] = "Please keep this shorter.";
    if (item.back_name.length > LIMITS.back_name) errors[key("back_name")] = "Please keep this shorter.";
  });

  return { input, errors };
}

export function styleLabel(item: JerseyItem) {
  return item.style === "Other" ? `Other: ${item.style_other}` : item.style;
}

export async function saveJerseyOrder(input: JerseyOrderInput): Promise<string> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("jersey_orders").insert(input).select("id").single();
  if (error) throw error;
  return data.id as string;
}

export async function getJerseyOrders(limit = 1000): Promise<JerseyOrderRow[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("jersey_orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as JerseyOrderRow[];
}

export async function setJerseyOrderPaid(id: string, paid: boolean): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("jersey_orders").update({ paid }).eq("id", id);
  if (error) throw error;
}

export async function deleteJerseyOrder(id: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("jersey_orders").delete().eq("id", id);
  if (error) throw error;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Emails the league about a new order, using the same Resend setup as the
 * Contact form. Never throws: a mail problem never loses a saved order.
 */
export async function sendJerseyOrderEmail(input: JerseyOrderInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;

  try {
    const settings = await getSiteSettings();
    const to = process.env.CONTACT_NOTIFY_EMAIL || settings.contact_email;
    if (!to) return false;
    const from = process.env.CONTACT_FROM_EMAIL || "Empire Cornhole Website <onboarding@resend.dev>";

    const lines = input.items.map(
      (item, i) =>
        `${i + 1}. ${styleLabel(item)} | ${item.color} | ${item.size} | Back: ${item.back_name || "(none)"} | Sleeve #: ${item.sleeve_number || "(none)"}`
    );
    const contact = [input.email, input.phone].filter(Boolean).join(" / ");
    const text = `New jersey order\n\nName: ${input.name}\nContact: ${contact}\nPaying by: ${input.pay_method}\n\n${lines.join("\n")}${input.notes ? `\n\nNotes: ${input.notes}` : ""}`;
    const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#111">
      <h2 style="margin:0 0 12px">New jersey order</h2>
      <p><strong>${escapeHtml(input.name)}</strong><br>${escapeHtml(contact)}<br>Paying by: <strong>${escapeHtml(input.pay_method)}</strong></p>
      <ol>${lines.map((l) => `<li>${escapeHtml(l.replace(/^\d+\. /, ""))}</li>`).join("")}</ol>
      ${input.notes ? `<p style="white-space:pre-wrap">Notes: ${escapeHtml(input.notes)}</p>` : ""}
      <p style="color:#666;font-size:13px">All orders are in /admin under Jersey orders.</p>
    </div>`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        ...(input.email ? { reply_to: input.email } : {}),
        subject: `Jersey order from ${input.name} (${input.items.length} item${input.items.length === 1 ? "" : "s"})`.slice(0, 200),
        html,
        text,
      }),
    });
    if (!res.ok) {
      console.error("Jersey order email failed:", res.status);
      return false;
    }
    return true;
  } catch (error: any) {
    console.error("Jersey order email failed:", error?.message || error);
    return false;
  }
}
