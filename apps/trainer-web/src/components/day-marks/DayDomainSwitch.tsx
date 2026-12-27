import { useCallback, useState } from "react";
import { Dumbbell, Utensils } from "lucide-react";
import { Seg } from "../ui/Seg";
import type { MarkDomain } from "./marks";

const KEY = "fitbud.trainer.day-marks";

function stored(): MarkDomain {
  try {
    return localStorage.getItem(KEY) === "meals" ? "meals" : "workouts";
  } catch {
    return "workouts";
  }
}

/** Which half of the week the lists show, kept in this browser for all three (D-WEB-33). */
export function useDayDomain(): [MarkDomain, (domain: MarkDomain) => void] {
  const [domain, setDomain] = useState(stored);
  const choose = useCallback((next: MarkDomain) => {
    setDomain(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Storage blocked: the choice lasts for this page.
    }
  }, []);
  return [domain, choose];
}

export function DayDomainSwitch({
  value,
  onChange,
}: {
  value: MarkDomain;
  onChange: (domain: MarkDomain) => void;
}) {
  return (
    <Seg
      aria-label="Last 7 days show"
      value={value}
      onChange={onChange}
      options={[
        {
          value: "workouts",
          label: "Workouts",
          icon: <Dumbbell size={15} strokeWidth={1.9} aria-hidden />,
        },
        {
          value: "meals",
          label: "Nutrition",
          icon: <Utensils size={15} strokeWidth={1.9} aria-hidden />,
        },
      ]}
    />
  );
}
