/**
 * RunSource.ts
 *
 * The conditions a run was measured under. They are stored with the run as its
 * samples arrive, because the controls may have moved by the time it is exported.
 */

/** What a run was measured from, starting at one of its samples. */
export type RunSource = {
  /** Index of the first sample recorded under this description. */
  readonly firstSample: number;
  /** Source description in force when that sample was completed. */
  readonly description: string;
};
