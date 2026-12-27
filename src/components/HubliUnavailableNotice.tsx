import { Alert, AlertDescription } from "@/components/ui/alert";

/** One wording for every KKB "All states" view whose Hubli (KA) read failed and now shows UP data only. */
export const HUBLI_UNAVAILABLE_MESSAGE = "Hubli data could not be loaded; showing UP only.";

export function HubliUnavailableNotice() {
  return (
    <Alert className="border-amber-500/30">
      <AlertDescription>{HUBLI_UNAVAILABLE_MESSAGE} Refresh to try again.</AlertDescription>
    </Alert>
  );
}
