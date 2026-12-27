/** Spread on an element to take it out of reach while `on`. The installed React types lack `inert`. */
export const inertWhen = (on: boolean) => (on ? { inert: true } : {}) as object;
