import { createFileRoute } from "@tanstack/react-router";
import { ReviewsManager } from "@/components/crm/crud-modules";
import { crmHead, mergeSearch } from "@/lib/crm/head";
import { listSearchSchema, type ListSearch } from "@/lib/crm/list-search";

export const Route = createFileRoute("/_crm/reviews")({
  validateSearch: listSearchSchema,
  head: () => crmHead("Reviews", "Moderate and feature traveller reviews."),
  component: ReviewsPage,
});

// Search text, status filters and the open review live in the URL so dashboard
// cards, the sidebar badge and global search can deep link straight into a view.
function ReviewsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const setSearch = (patch: ListSearch) =>
    void navigate({ to: ".", search: (prev) => mergeSearch(prev, patch), replace: true });
  return <ReviewsManager search={search} setSearch={setSearch} />;
}
