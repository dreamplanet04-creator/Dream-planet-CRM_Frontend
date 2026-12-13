import { createFileRoute } from "@tanstack/react-router";
import { ConfirmedClientsPage, moduleHead } from "@/components/crm/module-pages";

export const Route = createFileRoute("/_crm/confirmed-clients")({
  head: () => moduleHead("Confirmed Clients", "View confirmed tour records."),
  component: ConfirmedClientsPage,
});
