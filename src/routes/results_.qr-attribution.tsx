import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/auth/context";
import { UnifiedBluedots } from "@/components/user/UnifiedBluedots";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Pilot page under /results: My Bluedots under its bluedotsdashboard name, QR attribution.
export const Route = createFileRoute("/results_/qr-attribution")({
  head: () => ({ meta: [{ title: "QR attribution | Blue Dots Dashboard" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: QrAttribution,
});

function QrAttribution() {
  const { session } = useAuth();
  const [district, setDistrict] = useState(() => /hubli|dharwad|karnataka|^ka$/i.test(session?.district ?? "") ? "Hubli-Dharwad" : "Ghaziabad");
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <div className="w-48">
          <Select value={district} onValueChange={setDistrict}>
            <SelectTrigger aria-label="District"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="Ghaziabad">Ghaziabad</SelectItem><SelectItem value="Hubli-Dharwad">Hubli-Dharwad</SelectItem></SelectContent>
          </Select>
        </div>
      </div>
      <UnifiedBluedots key={district} district={district} title="QR attribution" />
    </div>
  );
}

