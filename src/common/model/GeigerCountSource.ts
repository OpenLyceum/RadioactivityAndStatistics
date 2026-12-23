import { roundSymmetric } from "scenerystack/dot";
import { GEIGER_COUNT_SOURCE_SETTINGS } from "../../RadioactivityAndStatisticsConstants.js";
/**
 * GeigerCountSource.ts
 *
 * A {@link TCountSource} backed by a real PASCO Wireless Geiger Counter.
 *
 * Owns the connection lifecycle — over Bluetooth or over USB, the choice is the
 * caller's — and a polling loop that keeps the running total up to date. The
 * sim's timebase stays in RadioactivityModel; this class only answers "how many
 * counts have arrived so far".
 *
 * ── Interpreting the CountRate register ───────────────────────────────────────
 * Measurement 0 of sensor 2079 is "CountRate", and the device CLEARS it on
 * read: each one-shot read returns the counts accumulated since the previous
 * read, not a free-running total and not a fixed-length window. Confirmed on a
 * PS-3238 — the first read after connecting returns everything banked since
 * power-on, and subsequent values scale with the gap between reads.
 *
 * So every reading is summed, and the first is discarded because counts banked
 * before the sim connected are not ours to report. A dropped or timed-out read
 * costs nothing: those counts stay banked on the device and arrive in the next
 * successful read.
 */

import { BooleanProperty, NumberProperty, Property, type TReadOnlyProperty } from "scenerystack/axon";
import radioactivityAndStatisticsQueryParameters from "../../preferences/radioactivityAndStatisticsQueryParameters.js";
import { GeigerCounterDevice } from "../hardware/GeigerCounterDevice.js";
import {
  DeviceSelectionCancelled,
  type GeigerDeviceInfo,
  GeigerErrorKind,
  type GeigerErrorKindValue,
  GeigerTransportError,
  TransportKind,
  type TransportKindValue,
} from "../hardware/GeigerTransport.js";
import { TUBE_VOLTAGE_CONTROL_RANGE } from "../hardware/PascoProtocol.js";
import { ConnectionState, type ConnectionStateValue } from "./ConnectionState.js";
import { CountSourceType, type CountSourceTypeValue, type TCountSource } from "./CountSource.js";

/**
 * Host-side controls for a connected Geiger counter, typically bound to
 * Preferences → Simulation.
 */
export type GeigerDeviceControls = {
  /** Whether the audible count beep is allowed. */
  readonly beepEnabledProperty: TReadOnlyProperty<boolean>;
  /** G-M tube bias setpoint in volts. */
  readonly tubeVoltageProperty: TReadOnlyProperty<number>;
};

/** The most recent failure. The view words it; only the browser's own text is carried along. */
export type GeigerConnectionError = {
  readonly kind: GeigerErrorKindValue;
  /** The browser's own message, for {@link GeigerErrorKind.OTHER}; empty otherwise. */
  readonly detail: string;
};

/**
 * How often the device is polled, in ms. Fast enough to resolve a one-second
 * counting interval, slow enough to sit well inside a BLE connection interval
 * (the tighter of the two wires).
 */
const DEFAULT_POLL_INTERVAL_MS: number = GEIGER_COUNT_SOURCE_SETTINGS.DEFAULT_POLL_INTERVAL_MS;

/**
 * `?pollIntervalMs=N` overrides the polling period, so the CountRate register's
 * behaviour can be identified by seeing whether its magnitude scales with the
 * gap between reads. Parsed by QueryStringMachine; invalid values keep the default.
 */
const POLL_INTERVAL_MS =
  typeof window === "undefined" ? DEFAULT_POLL_INTERVAL_MS : radioactivityAndStatisticsQueryParameters.pollIntervalMs;

/** Consecutive failed reads tolerated before the connection is declared bad. */
const MAXIMUM_CONSECUTIVE_FAILURES: number = GEIGER_COUNT_SOURCE_SETTINGS.MAXIMUM_CONSECUTIVE_FAILURES;

export class GeigerCountSource implements TCountSource {
  public readonly sourceType: CountSourceTypeValue = CountSourceType.GEIGER_COUNTER;

  /** Where the connection stands, on whichever wire it was opened. */
  public readonly connectionStateProperty: Property<ConnectionStateValue>;

  /**
   * The most recent failure, or null. Always set before
   * {@link connectionStateProperty}, so a listener on the state sees both.
   */
  public readonly connectionErrorProperty: Property<GeigerConnectionError | null>;

  /** Advertised name and serial of the connected counter, or null. */
  public readonly deviceInfoProperty: Property<GeigerDeviceInfo | null>;

  /** Most recent raw CountRate register value — the diagnostic readout. */
  public readonly countRegisterProperty: NumberProperty;

  /** Most recent GM tube bias in volts; healthy tubes sit near 500 V. */
  public readonly tubeVoltageProperty: NumberProperty;

  /** True while connected, so acquisition can refuse to start without a device. */
  public readonly isAvailableProperty: BooleanProperty;

  /** The counter counts in real time, whether or not the sim is being stepped. */
  public readonly runsOnOwnClock = true;

  private readonly mutableTotalCountsProperty: NumberProperty;
  private readonly device: GeigerCounterDevice;
  private readonly controls: GeigerDeviceControls | null;

  /** Handle of the polling timer, or null when not polling. */
  private pollTimerId: ReturnType<typeof setInterval> | null = null;

  /** Guards against issuing a new read while one is still outstanding. */
  private isPolling = false;

  /** False until the first read has flushed the device's pre-connection backlog. */
  private hasFlushedBacklog = false;

  private consecutiveFailures = 0;

  /** Retained so preference listeners can be removed on dispose. */
  private readonly beepEnabledListener: () => void;
  private readonly tubeVoltageSetpointListener: () => void;

  public constructor(controls: GeigerDeviceControls | null = null) {
    this.controls = controls;
    this.connectionStateProperty = new Property<ConnectionStateValue>(ConnectionState.DISCONNECTED);
    this.connectionErrorProperty = new Property<GeigerConnectionError | null>(null);
    this.deviceInfoProperty = new Property<GeigerDeviceInfo | null>(null);
    this.countRegisterProperty = new NumberProperty(0);
    this.tubeVoltageProperty = new NumberProperty(0, { units: "V" });
    this.isAvailableProperty = new BooleanProperty(false);
    this.mutableTotalCountsProperty = new NumberProperty(0);

    this.device = new GeigerCounterDevice(() => this.handleUnexpectedDisconnect());

    // Preference changes only reach the hardware while a counter is connected;
    // failures are swallowed so a slider drag cannot tear down acquisition.
    this.beepEnabledListener = () => {
      this.applyBeeperSetting().catch(() => undefined);
    };
    this.tubeVoltageSetpointListener = () => {
      this.applyTubeVoltageSetting().catch(() => undefined);
    };
    this.controls?.beepEnabledProperty.lazyLink(this.beepEnabledListener);
    this.controls?.tubeVoltageProperty.lazyLink(this.tubeVoltageSetpointListener);
  }

  public get totalCountsProperty(): TReadOnlyProperty<number> {
    return this.mutableTotalCountsProperty;
  }

  /** False until a read has flushed whatever the device banked while unobserved. */
  public get isSynchronized(): boolean {
    return this.isAvailableProperty.value && this.hasFlushedBacklog;
  }

  /** The next read is discarded, as the first one after connecting is. */
  public discardBacklog(): void {
    this.hasFlushedBacklog = false;
  }

  /**
   * Opens the browser's device picker for one wire and connects.
   *
   * Must be called directly from a user gesture — every picker API refuses to
   * open otherwise. A cancelled picker is not an error; it simply returns the
   * source to the disconnected state.
   *
   * @param transport - which wire to reach the counter over
   */
  public async connect(transport: TransportKindValue = TransportKind.BLUETOOTH): Promise<void> {
    if (this.connectionStateProperty.value === ConnectionState.CONNECTING) {
      return;
    }

    this.connectionErrorProperty.value = null;
    this.connectionStateProperty.value = ConnectionState.CONNECTING;

    try {
      await this.device.connect(transport);
    } catch (error) {
      if (error instanceof DeviceSelectionCancelled) {
        this.connectionStateProperty.value = ConnectionState.DISCONNECTED;
      } else if (this.connectionStateProperty.value === ConnectionState.CONNECTING) {
        // Otherwise the link dropped mid-way, which has already been reported.
        this.fail(toConnectionError(error));
      }
      return;
    }

    this.deviceInfoProperty.value = this.device.info;
    this.hasFlushedBacklog = false;
    this.consecutiveFailures = 0;
    this.connectionStateProperty.value = ConnectionState.CONNECTED;
    this.isAvailableProperty.value = true;

    // Push Preferences → Simulation onto the device before polling starts so
    // the first samples already reflect the chosen beep and bias. A counter that
    // refuses them still counts, so that is reported but does not stop polling.
    const wereSettingsApplied = await this.applyDeviceControls();

    // The link may have been lost or closed during those writes.
    if (!(this.isAvailableProperty.value && this.device.isConnected)) {
      return;
    }
    if (!wereSettingsApplied) {
      this.connectionErrorProperty.value = { kind: GeigerErrorKind.SETTINGS_FAILED, detail: "" };
    }
    this.startPolling();
  }

  /** Closes the connection at the user's request. */
  public async disconnect(): Promise<void> {
    this.stopPolling();
    this.deviceInfoProperty.value = null;
    this.isAvailableProperty.value = false;
    // A link that is already broken may refuse to close; it is gone either way.
    await this.device.disconnect().catch(() => undefined);
    this.connectionErrorProperty.value = null;
    this.connectionStateProperty.value = ConnectionState.DISCONNECTED;
  }

  /**
   * No-op: the counter runs on its own clock.
   *
   * Deliberately empty rather than unimplemented — a real source must keep
   * accumulating decays while the sim's clock is paused, because the physical
   * process does not stop when the user presses pause.
   */
  public step(_dt: number): void {
    // Intentionally empty; see the doc comment.
  }

  public reset(): void {
    this.mutableTotalCountsProperty.value = 0;
  }

  public dispose(): void {
    this.stopPolling();
    this.controls?.beepEnabledProperty.unlink(this.beepEnabledListener);
    this.controls?.tubeVoltageProperty.unlink(this.tubeVoltageSetpointListener);
    // Disposal cannot await, and a failure to close a link that is going away
    // anyway is not actionable.
    this.device.disconnect().catch(() => undefined);
    this.connectionStateProperty.dispose();
    this.connectionErrorProperty.dispose();
    this.deviceInfoProperty.dispose();
    this.countRegisterProperty.dispose();
    this.tubeVoltageProperty.dispose();
    this.isAvailableProperty.dispose();
    this.mutableTotalCountsProperty.dispose();
  }

  /**
   * Writes the current preference values to a connected counter, each one
   * whether or not the other succeeds.
   *
   * @returns whether both were accepted
   */
  private async applyDeviceControls(): Promise<boolean> {
    let succeeded = true;
    for (const applySetting of [() => this.applyBeeperSetting(), () => this.applyTubeVoltageSetting()]) {
      try {
        await applySetting();
      } catch {
        succeeded = false;
      }
    }
    return succeeded;
  }

  /** Reports a failure and closes whatever is left of the link. */
  private fail(error: GeigerConnectionError): void {
    this.stopPolling();
    // A link that is already broken may refuse to close; that is not actionable.
    this.device.disconnect().catch(() => undefined);
    this.isAvailableProperty.value = false;
    this.deviceInfoProperty.value = null;
    this.connectionErrorProperty.value = error;
    this.connectionStateProperty.value = ConnectionState.ERROR;
  }

  private async applyBeeperSetting(): Promise<void> {
    if (!(this.controls && this.device.isConnected)) {
      return;
    }
    await this.device.setBeeperEnabled(this.controls.beepEnabledProperty.value);
  }

  private async applyTubeVoltageSetting(): Promise<void> {
    if (!(this.controls && this.device.isConnected)) {
      return;
    }
    const volts = roundSymmetric(this.controls.tubeVoltageProperty.value);
    const clamped = Math.min(TUBE_VOLTAGE_CONTROL_RANGE.max, Math.max(TUBE_VOLTAGE_CONTROL_RANGE.min, volts));
    await this.device.setTubeVoltage(clamped);
  }

  /** Begins the polling loop that keeps the running total current. */
  private startPolling(): void {
    if (this.pollTimerId !== null) {
      return;
    }
    // biome-ignore lint/plugin/no-native-timer: async host/hardware delay (not sim step)
    this.pollTimerId = setInterval(() => {
      // poll() reports failures through connectionStateProperty rather than
      // rejecting; this catch only guards against a teardown race becoming an
      // unhandled rejection.
      this.poll().catch(() => undefined);
    }, POLL_INTERVAL_MS);
  }

  private stopPolling(): void {
    if (this.pollTimerId !== null) {
      clearInterval(this.pollTimerId);
      this.pollTimerId = null;
    }
    this.isPolling = false;
  }

  /** Reads one sample and folds it into the running total. */
  private async poll(): Promise<void> {
    // A slow read must not queue up behind itself; skipping a tick is harmless
    // because counts from a missed poll stay banked on the device until the next.
    if (this.isPolling || !this.device.isConnected) {
      return;
    }
    this.isPolling = true;

    try {
      const sample = await this.device.readSample();
      this.consecutiveFailures = 0;
      this.tubeVoltageProperty.value = sample.tubeVoltage;
      this.accumulate(sample.countRegister);
      this.countRegisterProperty.value = sample.countRegister;
    } catch {
      // A read cut off by closing the link is not a failure of the next one.
      if (this.pollTimerId === null) {
        return;
      }
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= MAXIMUM_CONSECUTIVE_FAILURES) {
        this.fail({ kind: GeigerErrorKind.NOT_RESPONDING, detail: "" });
      }
    } finally {
      this.isPolling = false;
    }
  }

  /**
   * Folds one raw register reading into the running total.
   *
   * Every reading is added, including one equal to its predecessor: at a poll
   * interval short against the count rate the register holds small integers, so
   * repeats are common and skipping them would systematically undercount.
   */
  private accumulate(register: number): void {
    // The first read returns whatever the device banked before the sim
    // connected, which is not ours to report; it only flushes the accumulator.
    if (!this.hasFlushedBacklog) {
      this.hasFlushedBacklog = true;
      return;
    }
    this.mutableTotalCountsProperty.value += register;
  }

  /** The device dropped the link on its own — flat battery, out of range, unplugged, off. */
  private handleUnexpectedDisconnect(): void {
    this.fail({ kind: GeigerErrorKind.DISCONNECTED, detail: "" });
  }
}

/** Classifies whatever a connection attempt threw. */
function toConnectionError(error: unknown): GeigerConnectionError {
  if (error instanceof GeigerTransportError) {
    return { kind: error.kind, detail: "" };
  }
  return { kind: GeigerErrorKind.OTHER, detail: error instanceof Error ? error.message : String(error) };
}
