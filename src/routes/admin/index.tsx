import { createFileRoute, redirect } from "@tanstack/react-router";
import { getAdminProfile, getAdminToken } from "@/lib/admin-session";

export const Route = createFileRoute("/admin/")({
  beforeLoad: () => {
    if (typeof window === "undefined") return;
    if (getAdminToken()) throw redirect({ to: getAdminProfile()?.role === "Offer Manager" ? "/admin/offers" : "/admin/dashboard" });
    throw redirect({ to: "/admin/login" });
  },
});
