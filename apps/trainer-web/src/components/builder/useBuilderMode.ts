import { useMediaQuery } from "../../hooks/useMediaQuery";

export type BuilderMode = "wide" | "narrow" | "small";

/** ≥1280 the library sits beside the plan; 1024–1279 it opens as a drawer; <1024 read-only. */
export function useBuilderMode(): BuilderMode {
  const small = useMediaQuery("(max-width: 1023px)");
  const narrow = useMediaQuery("(max-width: 1279px)");
  if (small) return "small";
  return narrow ? "narrow" : "wide";
}
