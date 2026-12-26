import { createFileRoute } from "@tanstack/react-router";
import { EnquiriesManager } from "@/components/crm/crud-modules";
import { crmHead, mergeSearch } from "@/lib/crm/head";
import { listSearchSchema, type ListSearch } from "@/lib/crm/list-search";

export const Route = createFileRoute("/_crm/enquiries")({
  validateSearch: listSearchSchema,
  head: () => crmHead("Enquiries", "Manage website and manual enquiry records."),
  component: EnquiriesPage,
});

// Search text, status filters and the open enquiry live in the URL so dashboard
// cards, the sidebar badge and global search can deep link straight into a view.
function EnquiriesPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const setSearch = (patch: ListSearch) =>
    void navigate({ to: ".", search: (prev) => mergeSearch(prev, patch), replace: true });
  return <EnquiriesManager search={search} setSearch={setSearch} />;
}
