import { createFileRoute } from "@tanstack/react-router";
import { EnquiriesManager } from "@/components/crm/crud-modules";

export const Route = createFileRoute("/_crm/enquiries")({
  head: () => ({ meta: [{ title: "Enquiries — Dream Planet CRM" }] }),
  component: EnquiriesManager,
});
