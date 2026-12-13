import { createFileRoute } from "@tanstack/react-router";
import { ReviewsManager } from "@/components/crm/crud-modules";

export const Route = createFileRoute("/_crm/reviews")({
  head: () => ({ meta: [{ title: "Reviews — Dream Planet CRM" }] }),
  component: ReviewsManager,
});
