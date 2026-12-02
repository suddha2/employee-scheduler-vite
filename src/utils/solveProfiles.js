// Solve modes offered when generating a rota (backend SolveProfile). FRESH is Spread
// with no carry-over: nobody starts in last period's slots (standing pins still apply).
export const SOLVE_PROFILES = [
  {
    value: 'SPREAD',
    label: 'Spread',
    color: 'info',
    help: "Spread: even hours across the whole team; avoids overloading. Starts from last period's carers but can move them.",
  },
  {
    value: 'CONTINUITY',
    label: 'Continuity',
    color: 'secondary',
    help: "Continuity: keeps carers in last period's slots and a stable weekly pattern. Uses fewer carers; some may fall below minimum hours.",
  },
  {
    value: 'FRESH',
    label: 'Fresh start',
    color: 'warning',
    help: "Fresh start: no carry-over. Nobody is kept in last period's slots, so the rota is built from scratch (standing pins still apply). Expect more change for carers.",
  },
];

const BY_VALUE = Object.fromEntries(SOLVE_PROFILES.map((p) => [p.value, p]));

/** The mode's entry, falling back to Spread for a missing or unknown value (as the backend does). */
export const solveProfile = (value) => BY_VALUE[value] || BY_VALUE.SPREAD;
