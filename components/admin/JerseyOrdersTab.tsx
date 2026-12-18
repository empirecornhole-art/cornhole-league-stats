"use client";

import { useEffect, useMemo, useState } from "react";

type Item = { style: string; style_other: string; color: string; size: string; back_name: string; sleeve_number: string };
type Order = { id: string; created_at: string; name: string; email: string; phone: string; pay_method?: string; notes: string; items: Item[]; paid: boolean };

const styleLabel = (item: Item) => (item.style === "Other" ? `Other: ${item.style_other}` : item.style);

function csvCell(value: string) {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

// One line per item, oldest first, ready to send to the jersey maker.
function buildCsv(orders: Order[]) {
  const header = ["Ordered", "Customer", "Email", "Phone", "Style", "Color", "Size", "Name on back", "Sleeve #", "Pay by", "Paid", "Notes"];
  const rows = [...orders].reverse().flatMap((o) =>
    (o.items || []).map((item) => [
      new Date(o.created_at).toLocaleDateString(),
      o.name,
      o.email,
      o.phone,
      styleLabel(item),
      item.color,
      item.size,
      (item.back_name || "").toUpperCase(),
      item.sleeve_number,
      o.pay_method || "",
      o.paid ? "Yes" : "No",
      o.notes,
    ])
  );
  return [header, ...rows].map((r) => r.map((c) => csvCell(String(c ?? ""))).join(",")).join("\r\n");
}

export default function JerseyOrdersTab({ password }: { password: string }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loadedForPassword, setLoadedForPassword] = useState("");

  useEffect(() => {
    if (password && password !== loadedForPassword) {
      load();
      setLoadedForPassword(password);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [password]);

  async function load() {
    if (!password) {
      setError("Enter the admin password.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/jersey-orders", { headers: { "x-admin-password": password } });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Failed to load orders.");
        setOrders(null);
        return;
      }
      setOrders(data.orders || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }

  async function send(method: "PATCH" | "DELETE", body: object) {
    const res = await fetch("/api/admin/jersey-orders", {
      method,
      headers: { "Content-Type": "application/json", "x-admin-password": password },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || "Request failed");
  }

  async function togglePaid(order: Order) {
    setOrders((list) => list?.map((o) => (o.id === order.id ? { ...o, paid: !o.paid } : o)) ?? null);
    try {
      await send("PATCH", { id: order.id, paid: !order.paid });
    } catch (err: any) {
      setError(err.message);
      load();
    }
  }

  async function remove(order: Order) {
    if (!window.confirm(`Delete ${order.name}'s order? This can't be undone.`)) return;
    try {
      await send("DELETE", { id: order.id });
      setOrders((list) => list?.filter((o) => o.id !== order.id) ?? null);
    } catch (err: any) {
      setError(err.message);
    }
  }

  function downloadCsv() {
    if (!orders) return;
    const blob = new Blob([buildCsv(orders)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jersey-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const summary = useMemo(() => {
    if (!orders) return null;
    const items = orders.flatMap((o) => o.items || []);
    const byStyle = new Map<string, number>();
    items.forEach((i) => byStyle.set(i.style, (byStyle.get(i.style) || 0) + 1));
    return {
      orders: orders.length,
      items: items.length,
      unpaid: orders.filter((o) => !o.paid).length,
      byStyle: [...byStyle.entries()],
    };
  }, [orders]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-sans text-sm text-brand-textSecondary">
          Orders from the <a href="/jerseys" target="_blank" className="underline underline-offset-4 hover:text-brand-orange">Jerseys page</a>, newest first.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={downloadCsv} className="btn-secondary" disabled={!orders?.length}>
            Download CSV
          </button>
          <button type="button" onClick={load} className="btn-secondary" disabled={loading}>
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>

      {error && <div className="mt-4 rounded-2xl bg-brand-bg p-4 font-sans text-sm text-brand-textSecondary">{error}</div>}

      {summary && summary.orders > 0 && (
        <p className="mt-4 font-sans text-sm text-brand-textMuted">
          {summary.orders} order{summary.orders === 1 ? "" : "s"} · {summary.items} item{summary.items === 1 ? "" : "s"} ·{" "}
          {summary.unpaid} unpaid · {summary.byStyle.map(([s, n]) => `${n} ${s}`).join(", ")}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3">
        {orders === null && !loading && !error && (
          <p className="font-sans text-sm text-brand-textMuted">Enter the password above, then Refresh to load orders.</p>
        )}
        {orders !== null && orders.length === 0 && <p className="font-sans text-sm text-brand-textMuted">No orders yet.</p>}
        {orders?.map((o) => (
          <article key={o.id} className="rounded-2xl bg-brand-bg p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h4 className="font-sans text-base font-bold text-brand-text">{o.name}</h4>
              <time className="font-sans text-xs text-brand-textMuted" dateTime={o.created_at}>
                {new Date(o.created_at).toLocaleString()}
              </time>
            </div>
            <p className="mt-1 break-words font-sans text-sm text-brand-textSecondary">
              {o.email && (
                <a href={`mailto:${o.email}`} className="underline underline-offset-4 hover:text-brand-orange">
                  {o.email}
                </a>
              )}
              {o.email && o.phone && " · "}
              {o.phone && (
                <a href={`tel:${o.phone}`} className="underline underline-offset-4 hover:text-brand-orange">
                  {o.phone}
                </a>
              )}
            </p>
            <ul className="mt-3 flex flex-col gap-1 font-sans text-sm text-brand-text">
              {(o.items || []).map((item, i) => (
                <li key={i}>
                  {styleLabel(item)} · {item.color} · {item.size} · Back: <strong>{(item.back_name || "none").toUpperCase()}</strong> · Sleeve #:{" "}
                  <strong>{item.sleeve_number || "none"}</strong>
                </li>
              ))}
            </ul>
            {o.pay_method && (
              <p className="mt-2 font-sans text-sm text-brand-textSecondary">
                Paying by <strong className="text-brand-text">{o.pay_method}</strong>
              </p>
            )}
            {o.notes && <p className="mt-2 whitespace-pre-wrap font-sans text-sm text-brand-textSecondary">Notes: {o.notes}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => togglePaid(o)}
                aria-pressed={o.paid}
                className={`min-h-10 rounded-full px-4 font-sans text-sm font-semibold ${
                  o.paid ? "bg-brand-up/15 text-brand-up" : "bg-white/[0.07] text-brand-textSecondary hover:text-brand-text"
                }`}
              >
                {o.paid ? "Paid ✓" : "Mark paid"}
              </button>
              <button type="button" onClick={() => remove(o)} className="min-h-10 px-2 font-sans text-sm text-brand-textMuted hover:text-brand-down">
                Delete
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
