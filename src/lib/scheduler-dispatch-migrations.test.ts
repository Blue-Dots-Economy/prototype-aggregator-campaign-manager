import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dispatchers = [
  "dispatch_raya_sync_hook",
  "dispatch_bot_doctor_hook",
  "dispatch_autopilot_hook",
  "dispatch_sync_snapshots_hook",
] as const;

const migrationSql = readdirSync("drizzle/migrations")
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => readFileSync(`drizzle/migrations/${file}`, "utf8"))
  .join("\n");

function latestDefinition(dispatcher: string): string {
  const definitions = migrationSql.match(
    new RegExp(`CREATE(?: OR REPLACE)? FUNCTION public\\.${dispatcher}\\([\\s\\S]*?END\\s*;?\\s*\\$\\$;`, "gi"),
  );
  const latest = definitions?.at(-1);
  if (!latest) throw new Error(`No migration definition found for ${dispatcher}`);
  return latest;
}

function topLevelArguments(input: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (char === "'") {
      if (quoted && input[i + 1] === "'") i += 1;
      else quoted = !quoted;
    } else if (!quoted) {
      if (char === "(") depth += 1;
      else if (char === ")") depth -= 1;
      else if (char === "," && depth === 0) {
        args.push(input.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  args.push(input.slice(start).trim());
  return args;
}

describe("scheduler dispatcher migrations", () => {
  it.each(dispatchers)("%s uses only named net.http_post arguments", (dispatcher) => {
    const definition = latestDefinition(dispatcher);
    const calls = [...definition.matchAll(/net\.http_post\(([\s\S]*?)\);/g)];
    expect(calls).toHaveLength(1);
    const args = calls[0]?.[1];
    if (args === undefined) throw new Error(`No net.http_post call found for ${dispatcher}`);

    const names = topLevelArguments(args).map((arg) => arg.match(/^([a-z_]+)\s*:=/)?.[1]);
    expect(names.sort()).toEqual(["body", "headers", "timeout_milliseconds", "url"]);
  });
});
