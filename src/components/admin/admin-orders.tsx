import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminPageHeader, PageCard } from "./admin-shell";
import { ADMIN_API_BASE } from "@/lib/admin-api";
import { getAdminToken } from "@/lib/admin-session";
import { paymentLabel, pickupQrPaymentMethod, readableAddress, type CustomerOrder } from "@/lib/customer-api";
import { OrderContents, OrderTimeline } from "../customer-order";
import { formatINR } from "@/data/site";
import { EkartOrderShipping, EkartSettingsStatus } from "./ekart-shipping";

const transitions: Record<string, string[]> = { Pending: ["Confirmed", "Cancelled"], Confirmed: ["Processing", "Cancelled"], Processing: ["Shipped", "Ready for pickup", "Cancelled"], Shipped: ["Out for delivery", "Delivered"], "Out for delivery": ["Delivered"], "Ready for pickup": ["Delivered"] };
export function AdminOrdersPage() {
  const [page, setPage] = useState(1), [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const [archiveFeedback, setArchiveFeedback] = useState<{ message: string; failed?: boolean } | null>(null);
  const [selected, setSelected] = useState<CustomerOrder | null>(null), [error, setError] = useState(""), [action, setAction] = useState<"save" | "delete" | "bulk-delete" | "archive" | null>(null);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [deleteResult, setDeleteResult] = useState<{ deleted: number; failures: string[] } | null>(null);
  const busy = action !== null;
  const headers = () => ({ Authorization: `Bearer ${getAdminToken()}`, "Content-Type": "application/json" });
  const query = useQuery({ queryKey: ["admin-orders", page, search, archived], queryFn: async () => {
    const response = await fetch(`${ADMIN_API_BASE}/api/orders?page=${page}&archived=${archived}&q=${encodeURIComponent(search)}`, { headers: headers() }); const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Unable to load orders.");
    return result as { data: CustomerOrder[]; pagination: { totalPages: number }; notifications: { configured: boolean }; canDeleteOrders: boolean; deletableOrderIds: number[]; deletionBlockReasons?: Record<number, string> };
  }, refetchInterval: selected ? false : 15000 });
  const deletableIds = query.data?.deletableOrderIds ?? [];
  const deletionBlockReasons = query.data?.deletionBlockReasons ?? {};
  const orders = query.data?.data ?? [];
  const checkedOrders = orders.filter(order => checkedIds.includes(order.id));
  const deletableCheckedOrders = checkedOrders.filter(order => deletableIds.includes(order.id));
  const allChecked = orders.length > 0 && checkedOrders.length === orders.length;

  function changePage(nextPage: number) {
    setCheckedIds([]);
    setPage(nextPage);
  }

  async function deleteRequest(id: number) {
    const response = await fetch(`${ADMIN_API_BASE}/api/orders/${id}`, { method: "DELETE", headers: headers() });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.message || "Unable to delete order.");
    }
    setCheckedIds(ids => ids.filter(checkedId => checkedId !== id));
    setSelected(order => order?.id === id ? null : order);
  }

  async function refreshOrderList() {
    const refreshed = await query.refetch();
    if (refreshed.data && page > refreshed.data.pagination.totalPages) {
      changePage(refreshed.data.pagination.totalPages);
    }
  }

  async function removeCheckedOrders() {
    if (busy || !query.data?.canDeleteOrders || deletableCheckedOrders.length === 0) return;
    const count = deletableCheckedOrders.length;
    if (!window.confirm(`Permanently delete ${count} selected ${count === 1 ? "order" : "orders"}?`)) return;
    setAction("bulk-delete");
    setDeleteResult(null);
    let deleted = 0;
    const failures: string[] = [];
    try {
      for (const order of deletableCheckedOrders) {
        try {
          await deleteRequest(order.id);
          deleted++;
        } catch (err) {
          failures.push(`${order.orderNumber}: ${err instanceof Error ? err.message : "Unable to delete order."}`);
        }
      }
      setDeleteResult({ deleted, failures });
      await refreshOrderList();
    } finally {
      setAction(null);
    }
  }
  async function moveOrders(ordersToMove: CustomerOrder[]) {
    const [firstOrder] = ordersToMove;
    if (busy || !query.data?.canDeleteOrders || !firstOrder) return;
    const verb = archived ? "Restore" : "Archive";
    const target = ordersToMove.length === 1 ? `order ${firstOrder.orderNumber}` : `${ordersToMove.length} selected orders`;
    if (!window.confirm(`${verb} ${target}?`)) return;
    setAction("archive");
    setArchiveFeedback(null);
    setDeleteResult(null);
    try {
      const response = await fetch(`${ADMIN_API_BASE}/api/orders/archive`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ ids: ordersToMove.map(order => order.id), archived: !archived }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || `Unable to ${verb.toLowerCase()} orders.`);
      }
      setCheckedIds([]);
      setSelected(null);
      setArchiveFeedback({ message: archived ? "Selected orders restored." : "Selected orders archived." });
      await refreshOrderList();
    } catch (err) {
      setArchiveFeedback({ message: err instanceof Error ? err.message : "Unable to update orders.", failed: true });
    } finally {
      setAction(null);
    }
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || busy) return;
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (body["orderStatus"] === "Cancelled" && selected.orderStatus !== "Cancelled" && !window.confirm("Cancel this order and return its reserved stock?")) return;
    setAction("save"); setError("");
    try { const response = await fetch(`${ADMIN_API_BASE}/api/orders/${selected.id}`, { method: "PUT", headers: headers(), body: JSON.stringify(body) }); const result = await response.json(); if (!response.ok) throw new Error(result.message); setSelected(result.data); await query.refetch(); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to update order."); } finally { setAction(null); }
  }
  async function removeOrder() {
    if (!selected || busy) return;
    if (!window.confirm(`Permanently delete order ${selected.orderNumber}?`)) return;
    setAction("delete");
    setError("");
    try {
      await deleteRequest(selected.id);
      await refreshOrderList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete order.");
    } finally {
      setAction(null);
    }
  }
  async function refreshSelected() {
    if (!selected) return;
    const response = await fetch(`${ADMIN_API_BASE}/api/orders/${selected.id}`, { headers: headers() });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Unable to refresh order.");
    setSelected(result.data); await query.refetch();
  }
  return <div className="space-y-6"><AdminPageHeader title="Orders" sub="Manage customer orders, payment collection and parcel tracking." />
    <EkartSettingsStatus />
    <PageCard><p className="text-sm">{query.data?.notifications.configured ? "Order emails are enabled. Sent means accepted by the email provider." : "Order emails are queued. Resend credentials and verified sending domain are required before sending."}</p></PageCard>
    <div className="flex gap-3"><input aria-label="Search orders" placeholder="Search order, customer, email or phone" value={search} disabled={busy} onChange={e => { setSearch(e.target.value); changePage(1); }} className="h-11 min-w-0 flex-1 rounded border px-3" /><button disabled={busy} className="rounded border px-4" onClick={() => query.refetch()}>Refresh</button></div>
    {query.isError && <p role="alert">{query.error.message}</p>}
    <PageCard>
      {(query.data?.canDeleteOrders || archived) && (
        <div className="mb-4 flex flex-wrap gap-2" aria-label="Order views" role="group">
          {[false, true].map(view => (
            <button key={String(view)} type="button" disabled={busy} aria-pressed={archived === view}
              className="rounded border px-4 py-2 text-sm aria-pressed:bg-red-50"
              onClick={() => {
                setArchived(view);
                changePage(1);
                setSelected(null);
                setArchiveFeedback(null);
                setDeleteResult(null);
              }}>{view ? "Archived Orders" : "Orders"}</button>
          ))}
        </div>
      )}
      {query.data?.canDeleteOrders && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy || checkedOrders.length === 0} onClick={() => moveOrders(checkedOrders)} className="rounded border px-4 py-2 text-sm disabled:opacity-50">
            {action === "archive" ? (archived ? "Restoring..." : "Archiving...") : `${archived ? "Restore" : "Archive"} selected (${checkedOrders.length})`}
          </button>
          {!archived && <button type="button" disabled={busy || deletableCheckedOrders.length === 0} onClick={removeCheckedOrders} className="rounded border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-900 disabled:opacity-50">
            {action === "bulk-delete" ? "Deleting..." : `Delete eligible selected (${deletableCheckedOrders.length})`}
          </button>}
        </div>
      )}
      {archiveFeedback && <p role={archiveFeedback.failed ? "alert" : "status"} className="mb-4 text-sm">{archiveFeedback.message}</p>}
      {deleteResult && (
        <div role="status" className="mb-4 text-sm">
          <p>Deleted {deleteResult.deleted} {deleteResult.deleted === 1 ? "order" : "orders"}. {deleteResult.failures.length > 0 && `${deleteResult.failures.length} could not be deleted.`}</p>
          {deleteResult.failures.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-red-700">{deleteResult.failures.map(message => <li key={message}>{message}</li>)}</ul>
          )}
        </div>
      )}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
        {query.data?.canDeleteOrders && (
          <th scope="col" className="border-b p-3">
            <input type="checkbox" aria-label="Select all orders on this page" checked={allChecked} disabled={busy || orders.length === 0} onChange={event => setCheckedIds(event.target.checked ? orders.map(order => order.id) : [])} />
          </th>
        )}
        {["Order", "Customer", "Total", "Order status", "Payment", "Actions"].map(title => <th key={title} className="whitespace-nowrap border-b p-3">{title}</th>)}</tr></thead><tbody>{query.data?.data.map(order => <tr key={order.id}>
        {query.data?.canDeleteOrders && (
          <td className="border-b p-3">
            <input type="checkbox" aria-label={`Select order ${order.orderNumber}`} disabled={busy} checked={checkedIds.includes(order.id)} onChange={event => {
              const checked = event.target.checked;
              setCheckedIds(ids => checked ? [...ids, order.id] : ids.filter(id => id !== order.id));
            }} />
            {deletionBlockReasons[order.id] && <p className="mt-1 w-36 text-xs text-stone-600">{deletionBlockReasons[order.id]}</p>}
          </td>
        )}
        <td className="whitespace-nowrap border-b p-3">{order.orderNumber}<div className="mt-1 text-xs">{new Date(order.createdAt).toLocaleDateString("en-IN")}</div></td><td className="border-b p-3">{order.customerName}<div className="whitespace-nowrap text-xs">{order.phone}</div></td><td className="whitespace-nowrap border-b p-3">{formatINR(Number(order.totalAmount))}</td><td className="border-b p-3">{order.orderStatus}</td><td className="border-b p-3">{paymentLabel(order.paymentMethod)}<div className="mt-1 font-semibold">{order.paymentStatus}</div></td><td className="border-b p-3"><button disabled={busy} onClick={() => { setSelected(order); setError(""); }} className="whitespace-nowrap rounded border border-red-200 bg-red-50 px-4 py-2 text-red-900">Manage order</button></td></tr>)}</tbody></table>{query.isPending && <p className="p-5">Loading orders...</p>}{query.data?.data.length === 0 && <p className="p-5">No orders found.</p>}</div></PageCard>
    <div className="flex items-center justify-center gap-4"><button disabled={busy || page <= 1} onClick={() => changePage(page - 1)} className="rounded border p-3 disabled:opacity-40">Previous</button><span>{page} / {query.data?.pagination.totalPages || 1}</span><button disabled={busy || page >= (query.data?.pagination.totalPages || 1)} onClick={() => changePage(page + 1)} className="rounded border p-3 disabled:opacity-40">Next</button></div>
    {selected && <section className="space-y-6 rounded-xl border bg-white p-5 sm:p-7">
      <div className="flex flex-wrap justify-between gap-3">
        <h2 className="text-2xl">{selected.orderNumber}</h2>
        <div className="flex flex-wrap gap-2">
          {query.data?.canDeleteOrders && (
            <button type="button" disabled={busy} onClick={() => moveOrders([selected])} className="rounded border px-4 py-2 disabled:opacity-50">
              {archived ? "Restore order" : "Archive order"}
            </button>
          )}
          {query.data?.canDeleteOrders && !archived && deletableIds.includes(selected.id) && (
            <button type="button" disabled={busy} onClick={removeOrder} className="rounded border border-red-200 bg-red-50 px-4 py-2 text-red-900 disabled:opacity-50">
              {action === "delete" ? "Deleting..." : "Delete order"}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => setSelected(null)} className="rounded border px-4 py-2 disabled:opacity-50">Close</button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {deletionBlockReasons[selected.id] && <p className="text-sm text-stone-600">{deletionBlockReasons[selected.id]}</p>}
      <p className="break-words text-sm leading-7">{selected.customerName} · {selected.email}<br />{selected.phone}<br />{readableAddress(selected.shippingAddress)}</p>
      <EkartOrderShipping key={selected.id} order={selected} onUpdated={refreshSelected} />
      <form key={selected.updatedAt} onSubmit={save} className="grid gap-4 sm:grid-cols-2"><label className="grid gap-2 text-sm">Order status<select name="orderStatus" defaultValue={selected.orderStatus} className="h-11 rounded border px-3">{[selected.orderStatus, ...(transitions[selected.orderStatus] || []).filter(status => selected.deliveryMode === "Pickup" ? !["Shipped", "Out for delivery"].includes(status) : status !== "Ready for pickup")].map(status => <option key={status}>{status}</option>)}</select></label>
      {["upi", pickupQrPaymentMethod].includes(selected.paymentMethod) ? <p className="text-sm leading-7">Online payment: <b>{selected.paymentStatus}</b><br />Verified by Razorpay. Admin cannot mark online payments paid.</p> : <label className="grid gap-2 text-sm">Payment collection<select name="paymentStatus" defaultValue={selected.paymentStatus} className="h-11 rounded border px-3">{[...new Set([selected.paymentStatus, ...(selected.paymentStatus === "Paid" ? ["Refunded"] : selected.paymentStatus === "Refunded" ? [] : ["Paid"])])].map(status => <option key={status} value={status}>{status === "Paid" ? "Paid — money received" : status}</option>)}</select>{selected.paymentMethod === "pickup_qr" && <span className="text-xs leading-6">Match the customer's UPI transaction ID and amount in your payment records before marking this order Paid.</span>}</label>}
      {[['courierName', 'Courier name'], ['trackingNumber', 'Tracking / AWB number'], ['trackingUrl', 'Courier tracking URL']].map(([name, title]) => <label key={name} className="grid gap-2 text-sm">{title}<input name={name} type={name === 'trackingUrl' ? 'url' : 'text'} defaultValue={String(selected[name as keyof CustomerOrder] || '')} readOnly={selected.shippingProvider === "Ekart"} className="h-11 min-w-0 rounded border px-3" /></label>)}<p className="text-xs leading-6 sm:col-span-2">For COD, mark Paid only after money is collected. Delivered requires payment collection. Shipped requires courier and AWB details.</p><button disabled={busy} className="min-h-11 rounded bg-red-900 px-5 text-white disabled:opacity-50">{action === "save" ? "Saving..." : "Save order update"}</button></form>
      <div className="grid items-start gap-8 lg:grid-cols-2"><OrderContents order={selected} /><OrderTimeline order={selected} /></div><div className="border-t pt-5"><h3 className="mb-3 font-semibold">Email notifications</h3>{selected.emails?.map(email => <p key={email.id} className="mb-2 text-xs leading-6">Update #{email.eventId}: {email.status === "Sent" ? "Accepted by Resend" : email.status} · Attempts: {email.attempts}{email.lastError ? ` · ${email.lastError}` : ""}</p>)}</div>
    </section>}
  </div>;
}
