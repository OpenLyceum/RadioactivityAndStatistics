/**
 * DeviceScreenSummaryContent.ts
 *
 * The accessible screen summary for the Device screen.
 *
 * Shares the live current-details paragraph with the Simulation screen — the
 * state being described (how much data, what it says) is the same on both
 * screens; only the source and the chart-neutral phrasing of the control area
 * differ. A second paragraph says whether a counter is connected, since nothing
 * can be measured without one.
 */

import { ScreenSummaryContent } from "scenerystack/sim";
import { createConnectionDetailsProperty } from "../../common/view/connectionDetailsProperty.js";
import { createCurrentDetailsProperty } from "../../common/view/currentDetailsProperty.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { DeviceModel } from "../model/DeviceModel.js";

export class DeviceScreenSummaryContent extends ScreenSummaryContent {
  private readonly disposeDeviceScreenSummaryContent: () => void;

  public constructor(model: DeviceModel) {
    const a11y = StringManager.getInstance().getDeviceA11yStrings();
    const currentDetails = createCurrentDetailsProperty(model.acquisition, a11y);
    const connectionDetails = createConnectionDetailsProperty(model.acquisition.geigerSource);

    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: [connectionDetails.property, currentDetails.property],
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });

    this.disposeDeviceScreenSummaryContent = () => {
      currentDetails.dispose();
      connectionDetails.dispose();
    };
  }

  public override dispose(): void {
    this.disposeDeviceScreenSummaryContent();
    super.dispose();
  }
}
