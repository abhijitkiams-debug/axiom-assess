/** Pure noise-flag logic for the proctor audio loop; one call = one 250 ms tick. */
export type NoiseState = {
  loud: number; // net loud streak (decays 2 per quiet tick)
  run: number; // length of the current sustained run, 0 = none
  quiet: number; // consecutive quiet ticks inside the run
};

export function initialNoise(): NoiseState {
  return { loud: 0, run: 0, quiet: 0 };
}

const NOISE_AT = 12; // ~3 s
const SUSTAINED_EVERY = 40; // ~10 s
const MAX_QUIET_IN_RUN = 4; // the 5th quiet tick in a row ends the run

export function stepNoise(
  s: NoiseState,
  loud: boolean,
): { s: NoiseState; flag: "NOISE" | "NOISE_SUSTAINED" | null } {
  let streak = loud ? s.loud + 1 : Math.max(0, s.loud - 2);
  let run = s.run;
  let quiet = loud ? 0 : s.quiet + 1;

  if (loud || run > 0) run += 1;
  if (!loud && quiet > MAX_QUIET_IN_RUN) {
    run = 0;
    quiet = 0;
  }
  if (run === 0) quiet = 0;

  let flag: "NOISE" | "NOISE_SUSTAINED" | null = null;
  if (streak >= NOISE_AT) {
    flag = "NOISE";
    streak = 0;
  }
  // If both fire on the same tick, NOISE is deliberately dropped in favour of NOISE_SUSTAINED (its reset above still applies).
  if (run > 0 && run % SUSTAINED_EVERY === 0) flag = "NOISE_SUSTAINED";
  return { s: { loud: streak, run, quiet }, flag };
}
