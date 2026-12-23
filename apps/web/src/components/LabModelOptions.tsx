import { competitorLabel } from "@chess7/benchmarking";
import { isAvailable, type LabAvailability } from "@/lib/labBattle";

/** <option>s for a model menu; models the server has not set up are shown but cannot be chosen. */
export function LabModelOptions({ ids, health }: { ids: string[]; health: LabAvailability | null }) {
  return ids.map((id) => {
    const ok = isAvailable(id, health);
    const label = id === "lichess-cloud" ? "Lichess Cloud" : competitorLabel(id);
    return (
      <option key={id} value={id} disabled={!ok}>
        {ok ? label : `${label} (not set up)`}
      </option>
    );
  });
}
