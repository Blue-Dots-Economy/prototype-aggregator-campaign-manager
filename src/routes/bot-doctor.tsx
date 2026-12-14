import { createFileRoute } from "@tanstack/react-router";
import { BotDoctorPage } from "@/components/bot-doctor/BotDoctorPage";
import { parseDoctorSearch, type OnSearch } from "@/lib/bot-doctor/search";

export const Route = createFileRoute("/bot-doctor")({
  validateSearch: (search: Record<string, unknown>) => parseDoctorSearch(search),
  head: () => ({ meta: [
    { title: "Bot Doctor | Blue Dots Dashboard" },
    { name: "description", content: "Fixed-rule bot call findings, trends and campaign comparisons." },
    { property: "og:title", content: "Bot Doctor | Blue Dots Dashboard" },
    { property: "og:description", content: "Fixed-rule bot call findings, trends and campaign comparisons." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: BotDoctorRoute,
});

function BotDoctorRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch: OnSearch = (next) => navigate({
    to: ".", replace: true, search: (previous) => ({ ...previous, ...next }),
  });
  return <BotDoctorPage search={search} onSearch={onSearch} />;
}
