import { DISTRIBUTION_CONTROLS_PANEL_SETTINGS } from "../../RadioactivityAndStatisticsConstants.js";
/**
 * DistributionControlsPanel.ts
 *
 * Chooses which theoretical curves are drawn over the histogram, and how the
 * measurements are binned.
 *
 * ── Why these belong together ─────────────────────────────────────────────────
 * Both settings change how the distribution is *displayed* without touching the
 * data, so putting them in one panel keeps the boundary clear: nothing here can
 * alter a measurement. The bin-width control sits below the curves because it is
 * the one most likely to mislead — widening bins smooths a ragged histogram into
 * something that looks like better agreement, and having it adjacent to the
 * curves it appears to improve makes that easy to notice and discuss.
 */

import {
  type BooleanProperty,
  DerivedProperty,
  PatternStringProperty,
  type TReadOnlyProperty,
} from "scenerystack/axon";
import { RichText, Text, VBox } from "scenerystack/scenery";
import { NumberControl, PhetFont } from "scenerystack/scenery-phet";
import { Checkbox } from "scenerystack/sun";
import type { ScreenControlA11yStrings } from "../../i18n/StringManager.js";
import { StringManager } from "../../i18n/StringManager.js";
import RadioactivityAndStatisticsColors from "../../RadioactivityAndStatisticsColors.js";
import { BIN_WIDTH_RANGE, CONTROL_PANEL_WIDTH } from "../../RadioactivityAndStatisticsConstants.js";
import type { RadioactivityModel } from "../model/RadioactivityModel.js";
import {
  RADIOACTIVITY_AND_STATISTICS_CHECKBOX_OPTIONS,
  RADIOACTIVITY_AND_STATISTICS_NUMBER_CONTROL_OPTIONS,
} from "../RadioactivityAndStatisticsControlOptions.js";
import { RadioactivityAndStatisticsPanel } from "../RadioactivityAndStatisticsPanel.js";
import type { CurveVisibility } from "./HistogramNode.js";

/**
 * Writable counterpart of {@link CurveVisibility}: the histogram only reads
 * these Properties, whereas this panel's checkboxes write to them.
 */
export type CurveVisibilityControls = {
  readonly poissonVisibleProperty: BooleanProperty;
  readonly gaussianPredictionVisibleProperty: BooleanProperty;
  readonly gaussianFitVisibleProperty: BooleanProperty;
};

export class DistributionControlsPanel extends RadioactivityAndStatisticsPanel {
  private readonly disposeDistributionControlsPanel: () => void;

  public constructor(model: RadioactivityModel, curves: CurveVisibilityControls, a11y: ScreenControlA11yStrings) {
    const stringManager = StringManager.getInstance();
    const strings = stringManager.getHistogramStrings();
    const helpText = stringManager.getCommonA11yStrings().helpText;
    const responses = stringManager.getCommonA11yStrings().responses;

    const title = new Text(strings.titleStringProperty, {
      font: new PhetFont({ size: DISTRIBUTION_CONTROLS_PANEL_SETTINGS.TITLE_FONT_SIZE, weight: "bold" }),
      fill: RadioactivityAndStatisticsColors.textColorProperty,
    });

    /** A checkbox whose label carries the curve's own colour as a cue. */
    const curveCheckbox = (
      property: BooleanProperty,
      labelProperty: TReadOnlyProperty<string>,
      accessibleName: TReadOnlyProperty<string>,
      accessibleHelpText: TReadOnlyProperty<string>,
      accessibleContextResponseChecked: TReadOnlyProperty<string>,
      accessibleContextResponseUnchecked: TReadOnlyProperty<string>,
    ): Checkbox =>
      new Checkbox(
        property,
        new Text(labelProperty, {
          font: new PhetFont(DISTRIBUTION_CONTROLS_PANEL_SETTINGS.CURVE_CHECKBOX_FONT_SIZE),
          fill: RadioactivityAndStatisticsColors.textColorProperty,
          maxWidth: CONTROL_PANEL_WIDTH - DISTRIBUTION_CONTROLS_PANEL_SETTINGS.CURVE_CHECKBOX_MAX_WIDTH_OFFSET,
        }),
        {
          ...RADIOACTIVITY_AND_STATISTICS_CHECKBOX_OPTIONS,
          accessibleName,
          accessibleHelpText,
          accessibleContextResponseChecked,
          accessibleContextResponseUnchecked,
        },
      );

    const poissonCheckbox = curveCheckbox(
      curves.poissonVisibleProperty,
      strings.poissonStringProperty,
      a11y.poissonCheckboxStringProperty,
      helpText.poissonCheckboxStringProperty,
      responses.poissonShownStringProperty,
      responses.poissonHiddenStringProperty,
    );
    const gaussianPredictionCheckbox = curveCheckbox(
      curves.gaussianPredictionVisibleProperty,
      strings.gaussianPredictionStringProperty,
      a11y.gaussianPredictionCheckboxStringProperty,
      helpText.gaussianPredictionCheckboxStringProperty,
      responses.gaussianPredictionShownStringProperty,
      responses.gaussianPredictionHiddenStringProperty,
    );
    const gaussianFitCheckbox = curveCheckbox(
      curves.gaussianFitVisibleProperty,
      strings.gaussianFitStringProperty,
      a11y.gaussianFitCheckboxStringProperty,
      helpText.gaussianFitCheckboxStringProperty,
      responses.gaussianFitShownStringProperty,
      responses.gaussianFitHiddenStringProperty,
    );

    const autoBinWidthCheckbox = new Checkbox(
      model.isAutoBinWidthProperty,
      new Text(strings.autoBinWidthStringProperty, {
        font: new PhetFont(DISTRIBUTION_CONTROLS_PANEL_SETTINGS.AUTO_BIN_WIDTH_CHECKBOX_FONT_SIZE),
        fill: RadioactivityAndStatisticsColors.textColorProperty,
        maxWidth: CONTROL_PANEL_WIDTH - DISTRIBUTION_CONTROLS_PANEL_SETTINGS.AUTO_BIN_WIDTH_CHECKBOX_MAX_WIDTH_OFFSET,
      }),
      {
        ...RADIOACTIVITY_AND_STATISTICS_CHECKBOX_OPTIONS,
        accessibleName: a11y.autoBinWidthCheckboxStringProperty,
        accessibleHelpText: helpText.autoBinWidthCheckboxStringProperty,
        accessibleContextResponseChecked: responses.autoBinWidthEnabledStringProperty,
        accessibleContextResponseUnchecked: responses.autoBinWidthDisabledStringProperty,
      },
    );

    const manualBinWidthEnabledProperty = new DerivedProperty([model.isAutoBinWidthProperty], (isAuto) => !isAuto);

    const binWidthControl = new NumberControl(
      strings.binWidthStringProperty,
      model.manualBinWidthProperty,
      BIN_WIDTH_RANGE,
      {
        ...RADIOACTIVITY_AND_STATISTICS_NUMBER_CONTROL_OPTIONS,
        delta: 1,
        titleNodeOptions: {
          font: new PhetFont(DISTRIBUTION_CONTROLS_PANEL_SETTINGS.BIN_WIDTH_CONTROL_FONT_SIZE),
          fill: RadioactivityAndStatisticsColors.textColorProperty,
          maxWidth: CONTROL_PANEL_WIDTH - DISTRIBUTION_CONTROLS_PANEL_SETTINGS.BIN_WIDTH_CONTROL_MAX_WIDTH_OFFSET,
        },
        numberDisplayOptions: {
          textOptions: { font: new PhetFont(DISTRIBUTION_CONTROLS_PANEL_SETTINGS.BIN_WIDTH_CONTROL_FONT_SIZE) },
        },
        accessibleName: a11y.binWidthControlStringProperty,
        accessibleHelpText: helpText.binWidthControlStringProperty,
        enabledProperty: manualBinWidthEnabledProperty,
      },
    );

    // The bars can need to be wider than asked, to cover the data in a bounded
    // number of bins; say so rather than letting the control misreport them.
    const binWidthUsedProperty = new DerivedProperty([model.histogramProperty], (histogram) => histogram.binWidth);
    const binWidthNoteProperty = new PatternStringProperty(strings.binWidthUsedPatternStringProperty, {
      width: binWidthUsedProperty,
    });
    const binWidthNoteVisibleProperty = new DerivedProperty(
      [model.histogramProperty, model.manualBinWidthProperty],
      (histogram, requestedWidth) => histogram.totalSamples > 0 && histogram.binWidth > requestedWidth,
    );
    const binWidthNote = new RichText(binWidthNoteProperty, {
      font: new PhetFont(DISTRIBUTION_CONTROLS_PANEL_SETTINGS.BIN_WIDTH_NOTE_FONT_SIZE),
      fill: RadioactivityAndStatisticsColors.secondaryTextColorProperty,
      lineWrap: CONTROL_PANEL_WIDTH - DISTRIBUTION_CONTROLS_PANEL_SETTINGS.BIN_WIDTH_CONTROL_MAX_WIDTH_OFFSET,
      accessibleParagraph: binWidthNoteProperty,
      visibleProperty: binWidthNoteVisibleProperty,
    });

    const content = new VBox({
      align: "left",
      spacing: DISTRIBUTION_CONTROLS_PANEL_SETTINGS.CONSTRUCTOR_SPACING,
      preferredWidth: CONTROL_PANEL_WIDTH - 24,
      stretch: true,
      children: [
        title,
        poissonCheckbox,
        gaussianPredictionCheckbox,
        gaussianFitCheckbox,
        autoBinWidthCheckbox,
        binWidthControl,
        binWidthNote,
      ],
    });

    super(content, { minWidth: CONTROL_PANEL_WIDTH });

    this.disposeDistributionControlsPanel = () => {
      content.disposeSubtree();
      binWidthNoteVisibleProperty.dispose();
      binWidthNoteProperty.dispose();
      binWidthUsedProperty.dispose();
      manualBinWidthEnabledProperty.dispose();
    };
  }

  public override dispose(): void {
    super.dispose();
    this.disposeDistributionControlsPanel();
  }
}
