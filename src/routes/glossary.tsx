import { createFileRoute } from "@tanstack/react-router";
import { GlossaryIndex } from "@/components/v2/glossary/GlossaryIndex";

export const Route = createFileRoute("/glossary")({
  head: () => ({ meta: [{ title: "Definitions | Blue Dots Dashboard" }] }),
  component: GlossaryIndex,
});
