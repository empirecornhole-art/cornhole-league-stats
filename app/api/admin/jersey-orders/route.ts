import { NextResponse } from "next/server";
import { isAdmin } from "../../../../lib/adminAuth";
import { deleteJerseyOrder, getJerseyOrders, setJerseyOrderPaid } from "../../../../lib/jerseyOrders";

export const runtime = "nodejs";

function unauthorized() {
  return NextResponse.json({ ok: false, error: "Invalid password" }, { status: 401 });
}

export async function GET(req: Request) {
  if (!isAdmin(req.headers.get("x-admin-password"))) return unauthorized();
  try {
    const orders = await getJerseyOrders();
    return NextResponse.json({ ok: true, orders });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error?.message || "Failed to load orders" }, { status: 500 });
  }
}

// Body: { id, paid } to mark paid/unpaid.
export async function PATCH(req: Request) {
  if (!isAdmin(req.headers.get("x-admin-password"))) return unauthorized();
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || typeof body?.paid !== "boolean") {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }
  try {
    await setJerseyOrderPaid(body.id, body.paid);
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error?.message || "Failed to update order" }, { status: 500 });
  }
}

// Body: { id } to remove a test or cancelled order.
export async function DELETE(req: Request) {
  if (!isAdmin(req.headers.get("x-admin-password"))) return unauthorized();
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string") {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }
  try {
    await deleteJerseyOrder(body.id);
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error?.message || "Failed to delete order" }, { status: 500 });
  }
}
