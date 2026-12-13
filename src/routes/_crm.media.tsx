import { createFileRoute } from "@tanstack/react-router";
import { MediaLibraryPage, moduleHead } from "@/components/crm/module-pages";

export const Route = createFileRoute("/_crm/media")({
  head: () => moduleHead("Media Library", "Manage website media."),
  component: MediaLibraryPage,
});
