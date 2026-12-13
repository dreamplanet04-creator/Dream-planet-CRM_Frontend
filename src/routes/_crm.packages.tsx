import { createFileRoute } from "@tanstack/react-router";
import { PackagesManager } from "@/components/crm/crud-modules";

export const Route = createFileRoute("/_crm/packages")({
  head: () => ({ meta: [{ title: "Packages — Dream Planet CRM" }] }),
  component: PackagesManager,
});
