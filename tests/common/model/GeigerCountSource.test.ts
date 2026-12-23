/**
 * Unit tests for the hardware source and the acquisition model on top of it,
 * against a fake Bluetooth transport that answers reads the way a PS-3238 does:
 * each read returns the counts since the previous one.
 */

import { BooleanProperty, NumberProperty } from "scenerystack/axon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GeigerTransportCallbacks } from "../../../src/common/hardware/GeigerTransport.js";
import { ConnectionState } from "../../../src/common/model/ConnectionState.js";
import { CountSourceType } from "../../../src/common/model/CountSource.js";
import { GeigerCountSource } from "../../../src/common/model/GeigerCountSource.js";
import { RadioactivityModel } from "../../../src/common/model/RadioactivityModel.js";

const READ_COMMAND = 0x05;
const BEEP_COMMAND = 0x02;
const COUNTS_PER_SECOND = 20;
const FRAME_MS = 50;

/** The fake counter's behaviour, reset before every test. */
const counter = vi.hoisted(() => ({
  callbacks: null as GeigerTransportCallbacks | null,
  isConnected: false,
  lastReadTime: 0,
  readCount: 0,
  disconnectCount: 0,
  connectError: null as Error | null,
  isBeepRefused: false,
  isSilent: false,
  isReadRefused: false,
}));

vi.mock("../../../src/common/hardware/BluetoothGeigerTransport.js", () => ({
  BluetoothGeigerTransport: class {
    public readonly kind = "bluetooth";
    public readonly info = {
      advertisedName: "Geiger Counter 123-456Xe",
      serialId: "123-456",
      transport: "bluetooth" as const,
    };

    public constructor(callbacks: GeigerTransportCallbacks) {
      counter.callbacks = callbacks;
    }

    public get isConnected(): boolean {
      return counter.isConnected;
    }

    public connect(): Promise<void> {
      if (counter.connectError) {
        return Promise.reject(counter.connectError);
      }
      counter.isConnected = true;
      return Promise.resolve();
    }

    public disconnect(): Promise<void> {
      counter.disconnectCount += 1;
      counter.isConnected = false;
      return Promise.resolve();
    }

    public sendDeviceCommand(): Promise<void> {
      return Promise.resolve();
    }

    public sendSensorCommand(command: ArrayBuffer): Promise<void> {
      const bytes = new Uint8Array(command);
      if (bytes[0] === READ_COMMAND) {
        return this.read();
      }
      return counter.isBeepRefused && bytes[1] === BEEP_COMMAND
        ? Promise.reject(new Error("GATT operation failed"))
        : Promise.resolve();
    }

    private read(): Promise<void> {
      if (counter.isReadRefused) {
        return Promise.reject(new Error("GATT operation failed"));
      }
      if (!counter.isSilent) {
        const now = performance.now();
        const register = Math.round(((now - counter.lastReadTime) / 1000) * COUNTS_PER_SECOND);
        counter.lastReadTime = now;
        counter.readCount += 1;
        counter.callbacks?.onPacket(
          new Uint8Array([0xc0, 0x00, READ_COMMAND, register & 0xff, register >> 8, 0xf4, 0x01]),
        );
      }
      return Promise.resolve();
    }
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(counter, {
    callbacks: null,
    isConnected: false,
    lastReadTime: performance.now(),
    readCount: 0,
    disconnectCount: 0,
    connectError: null,
    isBeepRefused: false,
    isSilent: false,
    isReadRefused: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function createControls() {
  return {
    beepEnabledProperty: new BooleanProperty(true),
    tubeVoltageProperty: new NumberProperty(500),
  };
}

describe("GeigerCountSource", () => {
  it("discards what the counter banked before connecting, then sums every read", async () => {
    await vi.advanceTimersByTimeAsync(30000);
    const source = new GeigerCountSource();
    await source.connect();
    expect(source.isSynchronized).toBe(false);

    await vi.advanceTimersByTimeAsync(100);
    expect(source.isSynchronized).toBe(true);
    expect(source.totalCountsProperty.value).toBe(0);

    await vi.advanceTimersByTimeAsync(1000);
    expect(source.totalCountsProperty.value).toBe(COUNTS_PER_SECOND);
    source.dispose();
  });

  it("keeps counting when the counter refuses a setting, and says so", async () => {
    counter.isBeepRefused = true;
    const source = new GeigerCountSource(createControls());
    await source.connect();
    await vi.advanceTimersByTimeAsync(1000);

    expect(source.connectionStateProperty.value).toBe(ConnectionState.CONNECTED);
    expect(source.connectionErrorProperty.value?.kind).toBe("settingsFailed");
    expect(counter.readCount).toBeGreaterThan(5);
    source.dispose();
  });

  it("closes the link when connecting fails", async () => {
    counter.connectError = new Error("Bluetooth adapter not available.");
    const source = new GeigerCountSource();
    await source.connect();

    expect(source.connectionStateProperty.value).toBe(ConnectionState.ERROR);
    expect(source.connectionErrorProperty.value).toEqual({
      kind: "other",
      detail: "Bluetooth adapter not available.",
    });
    expect(source.isAvailableProperty.value).toBe(false);
    expect(counter.disconnectCount).toBe(1);
    source.dispose();
  });

  it.each(["isSilent", "isReadRefused"] as const)(
    "gives up and closes the link after repeated failed reads (%s)",
    async (fault) => {
      const source = new GeigerCountSource();
      await source.connect();
      await vi.advanceTimersByTimeAsync(500);
      counter[fault] = true;
      // Ten reads, each allowed two seconds.
      await vi.advanceTimersByTimeAsync(30000);

      expect(source.connectionStateProperty.value).toBe(ConnectionState.ERROR);
      expect(source.connectionErrorProperty.value?.kind).toBe("notResponding");
      expect(source.isAvailableProperty.value).toBe(false);
      expect(counter.disconnectCount).toBe(1);
      source.dispose();
    },
  );
});

describe("RadioactivityModel on a hardware source", () => {
  let model: RadioactivityModel;

  /** Lets time pass with the screen showing: polls arrive and frames are stepped. */
  async function run(seconds: number): Promise<void> {
    for (let frame = 0; frame < (seconds * 1000) / FRAME_MS; frame++) {
      await vi.advanceTimersByTimeAsync(FRAME_MS);
      model.step(FRAME_MS / 1000);
    }
  }

  beforeEach(async () => {
    model = new RadioactivityModel({ fixedSourceType: CountSourceType.GEIGER_COUNTER, defaultContinuous: true });
    await model.geigerSource.connect();
    await run(1);
    model.startRecording();
  });

  afterEach(() => {
    model.dispose();
  });

  function expectSteadyCounts(minimumSamples: number): void {
    const counts = model.samplesProperty.value.map((sample) => sample.counts);
    expect(counts.length).toBeGreaterThanOrEqual(minimumSamples);
    for (const count of counts) {
      // An interval may catch one 100 ms poll more or fewer than its share.
      expect(Math.abs(count - COUNTS_PER_SECOND)).toBeLessThanOrEqual(3);
    }
  }

  it("drops the counts of time spent on another screen", async () => {
    await run(4.5);
    // Polling goes on, but this screen is not stepped, and dt is small on return.
    await vi.advanceTimersByTimeAsync(60000);
    await run(4.5);
    expect(model.isRecordingProperty.value).toBe(true);
    expectSteadyCounts(7);
  });

  it("drops the counts of time spent in a hidden tab", async () => {
    await run(4.5);
    // Browsers also hold back timers there, so the counts wait on the counter
    // until the first read after the return.
    counter.lastReadTime -= 60000;
    model.step(60);
    await run(4.5);
    expectSteadyCounts(7);
  });

  it("stops the run, and keeps what it measured, when the counter drops out", async () => {
    await run(3.5);
    counter.isConnected = false;
    counter.callbacks?.onUnexpectedDisconnect();

    expect(model.isRecordingProperty.value).toBe(false);
    expect(model.wasInterruptedProperty.value).toBe(true);
    expect(model.intervalCountsProperty.value).toBe(0);
    expect(model.geigerSource.connectionErrorProperty.value?.kind).toBe("disconnected");

    const sampleCount = model.samplesProperty.value.length;
    await run(5);
    model.startRecording();
    await run(5);
    expect(model.samplesProperty.value).toHaveLength(sampleCount);
    expect(model.isRecordingProperty.value).toBe(false);
    expectSteadyCounts(3);
  });
});
