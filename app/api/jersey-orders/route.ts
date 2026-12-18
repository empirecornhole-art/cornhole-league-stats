import { NextResponse } from "next/server";
import { saveJerseyOrder, sendJerseyOrderEmail, validateJerseyOrder } from "../../../lib/jerseyOrders";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  // Honeypot: bots that fill every input get a fake success and nothing is saved.
  if (String(body?.website ?? "").trim()) {
    return NextResponse.json({ ok: true });
  }

  const { input, errors } = validateJerseyOrder(body);
  if (Object.keys(errors).length) {
    return NextResponse.json({ ok: false, errors }, { status: 400 });
  }

  try {
    await saveJerseyOrder(input);
  } catch (error: any) {
    console.error("Saving jersey order failed:", error?.message || error);
    return NextResponse.json(
      { ok: false, error: "We couldn't save your order. Please try again, or message us from the Contact page." },
      { status: 500 }
    );
  }

  await sendJerseyOrderEmail(input);
  return NextResponse.json({ ok: true });
}
