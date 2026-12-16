/**
 * Fleet-standard memory-leak regression suite (SceneryStackTemplate / QubitSketch pattern).
 *
 * Creates a disposable model object inside a function boundary, disposes it, forces
 * garbage collection via global.gc (--expose-gc in vitest.config.ts), then asserts via
 * WeakRef that the object was collected. V8 requires a function boundary (not merely
 * a block scope) so local strong references die when the helper returns.
 */

import { describe, expect, it } from "vitest";
import { CountSourceType } from "../src/common/model/CountSource.js";
import { GeigerCountSource } from "../src/common/model/GeigerCountSource.js";
import { RadioactivityModel } from "../src/common/model/RadioactivityModel.js";
import { SimulatedCountSource } from "../src/common/model/SimulatedCountSource.js";
import { AcquisitionPanel } from "../src/common/view/AcquisitionPanel.js";
import { CountRateChartNode } from "../src/common/view/CountRateChartNode.js";
import { CountRateDisplayNode } from "../src/common/view/CountRateDisplayNode.js";
import { DataTableNode } from "../src/common/view/DataTableNode.js";
import { DistributionControlsPanel } from "../src/common/view/DistributionControlsPanel.js";
import { HistogramNode } from "../src/common/view/HistogramNode.js";
import { SourcePanel } from "../src/common/view/SourcePanel.js";
import { StatisticsPanel } from "../src/common/view/StatisticsPanel.js";
import { DeviceModel } from "../src/device/model/DeviceModel.js";
import { DeviceScreenSummaryContent } from "../src/device/view/DeviceScreenSummaryContent.js";
import { StringManager } from "../src/i18n/StringManager.js";
import { RadioactivityAndStatisticsPreferencesModel } from "../src/preferences/RadioactivityAndStatisticsPreferencesModel.js";
import { SimulationModel } from "../src/simulation/model/SimulationModel.js";
import { SimulationScreenSummaryContent } from "../src/simulation/view/SimulationScreenSummaryContent.js";
import { describeDisposalLeaks, forceGC } from "./helpers/memoryLeak.js";

/**
 * The count source is the sim's most churned disposable: it owns Properties and
 * is created afresh for every screen, so a leak here would accumulate across a
 * session of switching screens.
 */
function createAndDisposeCountSource(): WeakRef<object> {
  const source = new SimulatedCountSource(20);
  const ref = new WeakRef<object>(source);
  source.dispose();
  return ref;
}

describe("Memory leak regression", () => {
  it("SimulatedCountSource is collected after dispose", async () => {
    const ref = createAndDisposeCountSource();
    await forceGC(ref);
    expect(ref.deref()).toBeUndefined();
  });

  it("repeated create/dispose cycles leave no survivors", async () => {
    const refs: WeakRef<object>[] = [];
    for (let i = 0; i < 10; i++) {
      refs.push(createAndDisposeCountSource());
    }
    await forceGC(refs);
    const survivors = refs.filter((r) => r.deref() !== undefined).length;
    expect(survivors).toBe(0);
  });
});

const preferences = new RadioactivityAndStatisticsPreferencesModel();
const simulationModel = new SimulationModel(preferences);
const deviceModel = new DeviceModel(preferences);
const acquisition = simulationModel.acquisition;
const simA11y = StringManager.getInstance().getSimulationA11yStrings().controls;
const deviceA11y = StringManager.getInstance().getDeviceA11yStrings().controls;

describeDisposalLeaks([
  { name: "GeigerCountSource", create: () => new GeigerCountSource() },
  { name: "RadioactivityModel", create: () => new RadioactivityModel() },
  {
    name: "CountRateDisplayNode",
    create: () => new CountRateDisplayNode(acquisition),
    keepAlive: () => [acquisition],
  },
  {
    name: "AcquisitionPanel",
    create: () =>
      new AcquisitionPanel(
        acquisition,
        simA11y,
        preferences.showSamplesPerRunControlProperty,
        simulationModel.chartViewProperty,
      ),
    keepAlive: () => [acquisition, preferences, simulationModel],
  },
  {
    name: "SourcePanel (simulated)",
    create: () => new SourcePanel(acquisition, CountSourceType.SIMULATED, simA11y, preferences.showDiagnosticsProperty),
    keepAlive: () => [acquisition, preferences],
  },
  {
    name: "SourcePanel (geiger)",
    create: () =>
      new SourcePanel(
        deviceModel.acquisition,
        CountSourceType.GEIGER_COUNTER,
        deviceA11y,
        preferences.showDiagnosticsProperty,
      ),
    keepAlive: () => [deviceModel, preferences],
  },
  {
    name: "StatisticsPanel",
    create: () => new StatisticsPanel(acquisition),
    keepAlive: () => [acquisition],
  },
  {
    name: "DistributionControlsPanel",
    create: () => new DistributionControlsPanel(acquisition, simulationModel, simA11y),
    keepAlive: () => [acquisition, simulationModel],
  },
  {
    name: "HistogramNode",
    create: () => new HistogramNode(acquisition, simulationModel),
    keepAlive: () => [acquisition, simulationModel],
  },
  {
    name: "CountRateChartNode",
    create: () => new CountRateChartNode(acquisition),
    keepAlive: () => [acquisition],
  },
  {
    name: "DataTableNode",
    create: () => new DataTableNode(acquisition),
    keepAlive: () => [acquisition],
  },
  {
    name: "SimulationScreenSummaryContent",
    create: () => new SimulationScreenSummaryContent(simulationModel),
    keepAlive: () => [simulationModel],
  },
  {
    name: "DeviceScreenSummaryContent",
    create: () => new DeviceScreenSummaryContent(deviceModel),
    keepAlive: () => [deviceModel],
  },
]);
