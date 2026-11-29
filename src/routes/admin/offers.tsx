import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { AdminPageHeader, AdminShell, PageCard } from "@/components/admin/admin-shell";
import { ADMIN_API_BASE } from "@/lib/admin-api";
import { getAdminToken } from "@/lib/admin-session";

type Offer = { enabled: boolean; percent: number; overrides: Record<string, number> };
type Product = { id: number; name: string; sku?: string; status: string };
type OfferData = { offer: Offer; products: Product[] };

export const Route = createFileRoute("/admin/offers")({
  beforeLoad: () => {
    if (typeof window !== "undefined" && !getAdminToken()) throw redirect({ to: "/admin/login" });
  },
  component: () => <AdminShell><OffersPage /></AdminShell>,
});

const inputClass = "h-11 w-full rounded-xl border border-stone-300 px-3";

function OffersPage() {
  const token = getAdminToken();
  const [data, setData] = useState<OfferData>();
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${ADMIN_API_BASE}/api/catalog-offer`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).then(async (response) => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to load offers.");
      if (!controller.signal.aborted) setData(payload.data);
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [token, reload]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${ADMIN_API_BASE}/api/catalog-offer`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(data.offer),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to save the offer.");
      setData({ ...data, offer: payload.data });
      setMessage(payload.data.enabled ? "Offer is active." : "Offer is off.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save the offer.");
    } finally {
      setBusy(false);
    }
  }

  const offer = data?.offer;
  function update(values: Partial<Offer>) {
    setMessage("");
    setData((current) => current && { ...current, offer: { ...current.offer, ...values } });
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader title="Offers" sub="Manage automatic percentage discounts on storefront prices." />
      <PageCard>
        {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
        {data && offer ? (
          <form onSubmit={save}>
            <fieldset disabled={busy} className="space-y-5 disabled:opacity-60">
              <label className="flex items-center gap-3 text-sm font-semibold">
                <input type="checkbox" checked={offer.enabled} onChange={(event) => update({ enabled: event.target.checked })} />
                Enable offer
              </label>
              <label className="grid max-w-xs gap-2 text-sm font-medium">
                Default discount for all products (%)
                <input className={inputClass} type="number" min="0" max="100" step="1" required value={Number.isFinite(offer.percent) ? offer.percent : ""} onChange={(event) => update({ percent: event.target.valueAsNumber })} />
              </label>
              <div className="space-y-3 border-t pt-4">
                <h2 className="font-semibold">Product exceptions</h2>
                <p className="text-sm text-stone-600">Each exception replaces the default discount for that product. Use 0% to keep its regular selling price.</p>
                {data.products.filter((product) => product.id in offer.overrides).map((product) => (
                  <div key={product.id} className="flex flex-wrap items-end gap-3">
                    <label className="grid w-56 gap-2 text-sm">
                      {product.name}{product.sku && ` (${product.sku})`} (%)
                      <input className={inputClass} type="number" min="0" max="100" step="1" required value={Number.isFinite(offer.overrides[product.id]) ? offer.overrides[product.id] : ""} onChange={(event) => update({ overrides: { ...offer.overrides, [product.id]: event.target.valueAsNumber } })} />
                    </label>
                    <button type="button" className="min-h-11 px-3 text-sm text-red-700 underline" onClick={() => {
                      const overrides = { ...offer.overrides };
                      delete overrides[product.id];
                      update({ overrides });
                    }}>Remove</button>
                  </div>
                ))}
                <div className="flex flex-wrap items-end gap-3">
                  <label className="grid w-56 gap-2 text-sm">
                    Choose a product
                    <select className={inputClass} value={selected} onChange={(event) => setSelected(event.target.value)}>
                      <option value="">Select a product</option>
                      {data.products.filter((product) => !(product.id in offer.overrides)).map((product) => (
                        <option key={product.id} value={product.id}>{product.name}{product.sku && ` (${product.sku})`}{product.status !== "Active" && ` — ${product.status}`}</option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="min-h-11 rounded-xl border px-3 text-sm disabled:opacity-50" disabled={!selected} onClick={() => {
                    update({ overrides: { ...offer.overrides, [selected]: Number.isFinite(offer.percent) ? offer.percent : 0 } });
                    setSelected("");
                  }}>Add exception</button>
                </div>
              </div>
              <p className="text-sm text-stone-600">Discounts are calculated from the list price. Variants without a list price use their existing price.</p>
              <button className="min-h-11 rounded-xl bg-[#7f1d1d] px-4 text-sm font-semibold text-white">{busy ? "Saving…" : "Save offer"}</button>
            </fieldset>
            {message && <p role="status" className="mt-3 text-sm text-stone-700">{message}</p>}
          </form>
        ) : error ? (
          <button className="min-h-11 rounded-xl border px-4 text-sm" onClick={() => { setError(""); setReload((value) => value + 1); }}>Retry</button>
        ) : <p role="status" className="text-sm">Loading offer…</p>}
      </PageCard>
    </div>
  );
}
