import { SIMULATED_COUNT_SOURCE_SETTINGS } from "../../RadioactivityAndStatisticsConstants.js";
/**
 * SimulatedCountSource.ts
 *
 * A software stand-in for the Geiger counter: a Poisson event generator driven
 * by the sim clock.
 *
 * This is not a fallback bolted on for when hardware is missing — it is the
 * default source, and it matters pedagogically. A student can set a known true
 * mean, collect data, and check that the measured standard deviation really
 * does come out at √λ. With real hardware the true λ is never known, so the
 * simulated source is the only place the theory can be checked against an
 * answer that is known in advance.
 */

import { NumberProperty, Property, type TReadOnlyProperty } from "scenerystack/axon";
import { dotRandom } from "scenerystack/dot";
import { CountSourceType, type CountSourceTypeValue, type TCountSource } from "./CountSource.js";

/**
 * Largest mean handed to one pass of Knuth's algorithm, which compares a
 * product of uniforms with e^(−λ) and would underflow for a very large λ.
 */
const KNUTH_ALGORITHM_LIMIT: number = SIMULATED_COUNT_SOURCE_SETTINGS.KNUTH_ALGORITHM_LIMIT;

/**
 * Draws from a Poisson distribution with the given mean.
 *
 * Knuth's algorithm — multiply uniforms until the product falls below e^(−λ) —
 * is exact. A large mean is split into equal parts and the draws are added,
 * which is exact too: a sum of independent Poisson variables is Poisson. A
 * Gaussian approximation would lose the skew, which is what separates the two
 * theoretical curves the sim compares.
 */
function samplePoisson(mean: number): number {
  if (!(mean > 0 && Number.isFinite(mean))) {
    return 0;
  }

  const drawCount = Math.ceil(mean / KNUTH_ALGORITHM_LIMIT);
  const threshold = Math.exp(-mean / drawCount);
  let count = 0;
  for (let draw = 0; draw < drawCount; draw++) {
    let product = dotRandom.nextDouble();
    while (product > threshold) {
      count += 1;
      product *= dotRandom.nextDouble();
    }
  }
  return count;
}

export class SimulatedCountSource implements TCountSource {
  public readonly sourceType: CountSourceTypeValue = CountSourceType.SIMULATED;

  /** Mean event rate of the simulated source, in counts per second. */
  public readonly activityProperty: NumberProperty;

  /** A simulated source is always ready. */
  public readonly isAvailableProperty: TReadOnlyProperty<boolean> = new Property(true);

  public readonly runsOnOwnClock = false;
  public readonly isSynchronized = true;

  private readonly mutableTotalCountsProperty: NumberProperty;

  public constructor(initialActivity: number) {
    // PhET's units vocabulary has no counts-per-second entry, so this rate
    // carries no unit annotation; the view labels it explicitly.
    this.activityProperty = new NumberProperty(initialActivity);
    this.mutableTotalCountsProperty = new NumberProperty(0);
  }

  public get totalCountsProperty(): TReadOnlyProperty<number> {
    return this.mutableTotalCountsProperty;
  }

  /**
   * Generates the events that occurred during dt.
   *
   * The number of Poisson events in a window is itself Poisson with mean
   * rate × dt, so one draw per frame is exact — there is no need to simulate
   * individual decays, and the result does not depend on the frame rate.
   */
  public step(dt: number): void {
    if (dt <= 0) {
      return;
    }
    const events = samplePoisson(this.activityProperty.value * dt);
    if (events > 0) {
      this.mutableTotalCountsProperty.value += events;
    }
  }

  /** No-op: events are only ever generated inside step(), so there is no backlog. */
  public discardBacklog(): void {
    // Intentionally empty; see the doc comment.
  }

  public reset(): void {
    this.mutableTotalCountsProperty.value = 0;
    this.activityProperty.reset();
  }

  public dispose(): void {
    this.activityProperty.dispose();
    this.mutableTotalCountsProperty.dispose();
  }
}
