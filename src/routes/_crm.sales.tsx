import { createFileRoute } from "@tanstack/react-router";
import { SalesPage, moduleHead } from "@/components/crm/module-pages";

export const Route = createFileRoute("/_crm/sales")({
  head: () => moduleHead("Sales", "Manage travel agency sales records."),
  component: SalesPage,
});
