import { createFileRoute } from "@tanstack/react-router";
import { PaymentsPage, moduleHead } from "@/components/crm/module-pages";

export const Route = createFileRoute("/_crm/payments")({
  head: () => moduleHead("Payments", "Track bookings and outstanding payments."),
  component: PaymentsPage,
});
