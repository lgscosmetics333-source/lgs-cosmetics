import { AdminPageHeader, PageCard } from "./admin-shell";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ADMIN_API_BASE } from "@/lib/admin-api";
import { getAdminToken } from "@/lib/admin-session";

type DashboardStats = { totalSales: number; totalOrders: number; todayOrders: number; totalProducts: number; totalStock: number };
type SalesRow = { period: string; sales: number; orders: number };
const refreshInterval = 15_000;

async function loadDashboardData<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${ADMIN_API_BASE}/api/dashboard/${path}`, {
    headers: { Authorization: `Bearer ${getAdminToken()}` },
    cache: "no-store",
    signal,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.message || "Unable to load dashboard data.");
  return payload.data;
}

export function DashboardPage() {
  const [period, setPeriod] = useState<"week" | "month" | "year">("month");
  const { data: stats, error } = useQuery({
    queryKey: ["admin-dashboard-summary"],
    queryFn: ({ signal }) => loadDashboardData<DashboardStats>("summary", signal),
    refetchInterval: refreshInterval,
  });
  const { data: reportData, isPending: reportLoading, error: reportError } = useQuery({
    queryKey: ["admin-dashboard-report", period],
    queryFn: ({ signal }) => loadDashboardData<{ rows: SalesRow[] }>(`report?period=${period}`, signal),
    refetchInterval: refreshInterval,
  });
  const report = reportData?.rows ?? [];
  const maxSales = Math.max(...report.map((row) => row.sales), 1);

  function downloadReport() {
    const csv = [["Period", "Sales", "Orders"], ...report.map((row) => [row.period, String(row.sales), String(row.orders)])].map((row) => row.join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `lgs-sales-${period}-report.csv`; link.click(); URL.revokeObjectURL(url);
  }

  const cards = [
    ["Total sales", stats ? `₹${stats.totalSales.toLocaleString("en-IN")}` : "—", "From paid orders"],
    ["Total orders", stats?.totalOrders ?? "—", "Paid orders"],
    ["Today’s orders", stats?.todayOrders ?? "—", "Paid orders placed today"],
    ["Products", stats?.totalProducts ?? "—", `${stats?.totalStock ?? "—"} units in stock`],
  ];
  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#eadfd3] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#7f1d1d]">
              LGS Cosmetics
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">
              Admin workspace
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-stone-500">
              Manage products, categories, blogs and orders from one place.
            </p>
          </div>
        </div>
      </section>
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error.message}</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(([label, value, note]) => (
          <PageCard key={label}>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-400">{label}</p>
            <p className="mt-3 text-3xl font-semibold text-[#7f1d1d]">{value}</p>
            <p className="mt-2 text-xs text-stone-500">{note}</p>
          </PageCard>
        ))}
      </div>
      <PageCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="text-lg font-semibold">Sales report</h3><p className="mt-1 text-sm text-stone-500">Sales and order counts for paid orders.</p></div>
          <div className="flex gap-2"><select value={period} onChange={(event) => setPeriod(event.target.value as typeof period)} className="h-10 rounded-lg border px-3 text-sm"><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option></select><button type="button" onClick={downloadReport} disabled={!report.length} className="rounded-lg bg-[#7f1d1d] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Download CSV</button></div>
        </div>
        {reportError && <p role="alert" className="mt-4 text-sm text-red-600">{reportError.message}</p>}
        {reportLoading ? (
          <p className="mt-8 text-sm text-stone-500">Loading report...</p>
        ) : report.length === 0 ? (
          <p className="mt-8 text-sm text-stone-500">No sales data for this period.</p>
        ) : (
          <div className="mt-8 flex h-64 gap-3 overflow-x-auto border-b border-l border-stone-200 px-3 pb-2">
            {report.map((row) => (
              <div key={row.period} className="flex h-full min-w-24 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-xs font-medium text-stone-800">{row.sales.toLocaleString("en-IN", { style: "currency", currency: "INR" })}</span>
                <div aria-hidden="true" className="w-full max-w-14 shrink-0 rounded-t-md bg-[#a32929]" style={{ height: (row.sales / maxSales) * 75 + "%" }} />
                <span className="text-xs text-stone-700">{row.period}</span>
                <span className="text-xs text-stone-500">{row.orders} {row.orders === 1 ? "order" : "orders"}</span>
              </div>
            ))}
          </div>
        )}
      </PageCard>
    </div>
  );
}

export function SectionStub({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <AdminPageHeader title={title} sub={subtitle} />
      <PageCard>
        <div className="grid min-h-60 place-items-center text-center">
          <div>
            <h3 className="text-xl font-semibold">{title}</h3>
            <p className="mt-2 text-sm text-stone-500">This section is ready to be connected to the backend.</p>
          </div>
        </div>
      </PageCard>
    </div>
  );
}
