import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/components/crm/dashboard";
import { crmHead } from "@/lib/crm/head";

export const Route = createFileRoute("/_crm/dashboard")({
  head: () => crmHead("Dashboard", "Overview of Dream Planet's website content and enquiries."),
  component: DashboardPage,
});