import { Link } from "@tanstack/react-router";
import type { Issue } from "@/lib/bot-doctor/issues.server";

/** Open Bot Doctor issues for one bot, with fix status. */
export function BotIssues({ agent, issues }: { agent: string; issues: Issue[] }) {
  const open = issues.filter((i) => i.agent === agent && i.open === "Open" && i.status !== "Expected");
  if (!open.length) return <p className="text-sm text-muted-foreground">No open Bot Doctor issues for this bot in the last 7 days.</p>;
  return (
    <ul className="divide-y">
      {open.map((i) => (
        <li key={i.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">{i.title}</p>
            <p className="text-xs text-muted-foreground">{`${i.priority} priority · ${i.status}${i.fixedOn ? `, fix shipped ${i.fixedOn}` : ""} · ${i.calls.toLocaleString("en-IN")} of ${i.of.toLocaleString("en-IN")} calls${i.of < 30 ? `, thin (n=${i.of})` : ""}`}</p>
            <p className="mt-1 text-xs">{`Fix: ${i.fix}`}</p>
          </div>
          <Link to="/bot-doctor" search={{ bot: agent, issue: i.id }} className="shrink-0 text-sm text-brand hover:underline">Open in Bot Doctor</Link>
        </li>
      ))}
    </ul>
  );
}
