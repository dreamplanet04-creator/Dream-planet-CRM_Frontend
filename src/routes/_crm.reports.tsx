import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage, moduleHead } from "@/components/crm/module-pages";

export const Route = createFileRoute("/_crm/reports")({
  head: () =>
    moduleHead("Reports", "Live sales, payment collections, confirmed clients and enquiries."),
  component: ReportsPage,
});
