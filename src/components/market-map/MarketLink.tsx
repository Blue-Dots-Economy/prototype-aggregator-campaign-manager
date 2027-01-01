import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { MarketSearch } from "./search";

/** Link to one market's page, keeping the district, count, period and role. */
export function MarketLink({
  id,
  search,
  children,
  className = "font-medium text-primary underline-offset-4 hover:underline",
}: {
  id: string;
  search: MarketSearch;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      to="/results/market-map/$marketId"
      params={{ marketId: id }}
      search={search}
      className={className}
    >
      {children}
    </Link>
  );
}
