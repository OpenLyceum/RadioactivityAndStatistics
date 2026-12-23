import { ACQUISITION_PANEL_SETTINGS } from "../../RadioactivityAndStatisticsConstants.js";
/**
 * AcquisitionPanel.ts
 *
 * The transport controls: how long each measurement lasts, how many to take,
 * and Record / Stop / Clear / Export.
 *
 * Record and Stop are separate buttons that swap places rather than one button
 * with a changing label — a screen reader then announces a stable name for the
 * control it is on, and the accessible name never has to be recomputed. Focus
 * moves with the swap; see {@link swapButtons}.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import { DerivedProperty, PatternStringProperty } from "scenerystack/axon";
import { HBox, Node, RichText, Text, VBox } from "scenerystack/scenery";
import { NumberControl, PhetFont } from "scenerystack/scenery-phet";
import { Checkbox, RectangularPushButton } from "scenerystack/sun";
import type { ScreenControlA11yStrings } from "../../i18n/StringManager.js";
import { StringManager } from "../../i18n/StringManager.js";
import RadioactivityAndStatisticsColors from "../../RadioactivityAndStatisticsColors.js";
import { CONTROL_PANEL_WIDTH, SAMPLES_PER_RUN_RANGE } from "../../RadioactivityAndStatisticsConstants.js";
import { ChartViewType, type ChartViewTypeValue } from "../model/ChartViewType.js";
import { createExportFilename, samplesToCsv } from "../model/csvExport.js";
import type { RadioactivityModel } from "../model/RadioactivityModel.js";
import { FLAT_PANEL_PUSH_BUTTON_OPTIONS, LIGHT_SURFACE_TEXT_FILL } from "../RadioactivityAndStatisticsButtonOptions.js";
import {
  RADIOACTIVITY_AND_STATISTICS_CHECKBOX_OPTIONS,
  RADIOACTIVITY_AND_STATISTICS_NUMBER_CONTROL_OPTIONS,
} from "../RadioactivityAndStatisticsControlOptions.js";
import { RadioactivityAndStatisticsPanel } from "../RadioactivityAndStatisticsPanel.js";
import { downloadCsv } from "./downloadCsv.js";
import { swapButtons } from "./swapButtons.js";

export class AcquisitionPanel extends RadioactivityAndStatisticsPanel {
  private readonly disposeAcquisitionPanel: () => void;

  public constructor(
    model: RadioactivityModel,
    a11y: ScreenControlA11yStrings,
    showSamplesPerRunControlProperty: TReadOnlyProperty<boolean>,
    chartViewProperty: TReadOnlyProperty<ChartViewTypeValue>,
  ) {
    const stringManager = StringManager.getInstance();
    const strings = stringManager.getAcquisitionStrings();
    const readoutStrings = stringManager.getReadoutStrings();
    const helpText = stringManager.getCommonA11yStrings().helpText;
    const responses = stringManager.getCommonA11yStrings().responses;
    const disposables: { dispose: () => void }[] = [];

    const title = new Text(strings.titleStringProperty, {
      font: new PhetFont({ size: ACQUISITION_PANEL_SETTINGS.TITLE_FONT_SIZE, weight: "bold" }),
      fill: RadioactivityAndStatisticsColors.textColorProperty,
    });

    const titleNodeOptions = {
      font: new PhetFont(ACQUISITION_PANEL_SETTINGS.TITLE_NODE_OPTIONS_FONT_SIZE),
      fill: RadioactivityAndStatisticsColors.textColorProperty,
      maxWidth: CONTROL_PANEL_WIDTH - ACQUISITION_PANEL_SETTINGS.TITLE_NODE_OPTIONS_MAX_WIDTH_OFFSET,
    };

    const intervalEnabledProperty = new DerivedProperty([model.isRecordingProperty], (isRecording) => !isRecording);
    const intervalControl = new NumberControl(
      strings.intervalStringProperty,
      model.countingIntervalProperty,
      model.countingIntervalRange,
      {
        ...RADIOACTIVITY_AND_STATISTICS_NUMBER_CONTROL_OPTIONS,
        delta: model.countingIntervalDelta,
        titleNodeOptions,
        numberDisplayOptions: {
          valuePattern: "{{value}} s",
          decimalPlaces: model.countingIntervalDecimalPlaces,
          textOptions: { font: new PhetFont(ACQUISITION_PANEL_SETTINGS.INTERVAL_CONTROL_FONT_SIZE) },
        },
        accessibleName: a11y.intervalControlStringProperty,
        accessibleHelpText: helpText.intervalControlStringProperty,
        // Changing the interval mid-run would put samples of different lengths
        // in the same distribution, which is not a distribution of anything.
        enabledProperty: intervalEnabledProperty,
      },
    );

    const samplesPerRunEnabledProperty = new DerivedProperty([model.isContinuousProperty], (continuous) => !continuous);
    const samplesPerRunControl = new NumberControl(
      strings.samplesPerRunStringProperty,
      model.samplesPerRunProperty,
      SAMPLES_PER_RUN_RANGE,
      {
        ...RADIOACTIVITY_AND_STATISTICS_NUMBER_CONTROL_OPTIONS,
        delta: ACQUISITION_PANEL_SETTINGS.SAMPLES_PER_RUN_CONTROL_DELTA,
        titleNodeOptions,
        numberDisplayOptions: {
          textOptions: { font: new PhetFont(ACQUISITION_PANEL_SETTINGS.SAMPLES_PER_RUN_CONTROL_FONT_SIZE) },
        },
        accessibleName: a11y.samplesPerRunControlStringProperty,
        accessibleHelpText: helpText.samplesPerRunControlStringProperty,
        enabledProperty: samplesPerRunEnabledProperty,
        visibleProperty: showSamplesPerRunControlProperty,
      },
    );

    const continuousCheckbox = new Checkbox(
      model.isContinuousProperty,
      new Text(strings.continuousStringProperty, {
        font: new PhetFont(ACQUISITION_PANEL_SETTINGS.CONTINUOUS_CHECKBOX_FONT_SIZE),
        fill: RadioactivityAndStatisticsColors.textColorProperty,
        maxWidth: CONTROL_PANEL_WIDTH - ACQUISITION_PANEL_SETTINGS.CONTINUOUS_CHECKBOX_MAX_WIDTH_OFFSET,
      }),
      {
        ...RADIOACTIVITY_AND_STATISTICS_CHECKBOX_OPTIONS,
        accessibleName: a11y.continuousCheckboxStringProperty,
        accessibleHelpText: helpText.continuousCheckboxStringProperty,
        visibleProperty: showSamplesPerRunControlProperty,
      },
    );

    // ── Transport buttons ─────────────────────────────────────────────────────
    const isRecordingProperty = model.isRecordingProperty;

    const recordButton = new RectangularPushButton({
      ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
      content: new Text(strings.recordStringProperty, {
        font: new PhetFont(ACQUISITION_PANEL_SETTINGS.RECORD_BUTTON_FONT_SIZE),
        fill: LIGHT_SURFACE_TEXT_FILL,
      }),
      listener: () => model.startRecording(),
      accessibleName: a11y.recordButtonStringProperty,
      accessibleContextResponse: responses.recordingStartedStringProperty,
      // Without a counter there is nothing to record but zeros.
      enabledProperty: model.isSourceAvailableProperty,
    });

    const stopButton = new RectangularPushButton({
      ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
      baseColor: RadioactivityAndStatisticsColors.statusCriticalColorProperty,
      content: new Text(strings.stopStringProperty, {
        font: new PhetFont(ACQUISITION_PANEL_SETTINGS.STOP_BUTTON_FONT_SIZE),
        fill: RadioactivityAndStatisticsColors.onStatusCriticalTextColorProperty,
      }),
      listener: () => model.stopRecording(),
      accessibleName: a11y.stopButtonStringProperty,
      accessibleContextResponse: responses.recordingStoppedStringProperty,
    });
    const disposeButtonSwap = swapButtons(isRecordingProperty, [stopButton], [recordButton]);

    const hasSamplesProperty = new DerivedProperty([model.samplesProperty], (samples) => samples.length > 0);

    const clearButton = new RectangularPushButton({
      ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
      content: new Text(strings.clearStringProperty, {
        font: new PhetFont(ACQUISITION_PANEL_SETTINGS.CLEAR_BUTTON_FONT_SIZE),
        fill: LIGHT_SURFACE_TEXT_FILL,
      }),
      listener: () => model.clearRun(),
      accessibleName: a11y.clearButtonStringProperty,
      accessibleContextResponse: responses.runClearedStringProperty,
      enabledProperty: hasSamplesProperty,
    });

    const exportButton = new RectangularPushButton({
      ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
      content: new Text(strings.exportCsvStringProperty, {
        font: new PhetFont(ACQUISITION_PANEL_SETTINGS.EXPORT_BUTTON_FONT_SIZE),
        fill: LIGHT_SURFACE_TEXT_FILL,
      }),
      listener: () => {
        // The binned table goes along only while the histogram is the chart on
        // screen: it is what the student is reading, and its bin width is the
        // one the bars were drawn with.
        const isHistogram = chartViewProperty.value === ChartViewType.HISTOGRAM;
        const csv = samplesToCsv(model.samplesProperty.value, {
          sources: model.runSources,
          intervalSeconds: model.runInterval,
          statistics: model.statisticsProperty.value,
          ...(isHistogram && { histogram: model.histogramProperty.value }),
        });
        downloadCsv(createExportFilename(), csv);
      },
      accessibleName: a11y.exportButtonStringProperty,
      accessibleHelpText: helpText.exportButtonStringProperty,
      accessibleContextResponse: responses.csvExportedStringProperty,
      enabledProperty: hasSamplesProperty,
    });

    // ── Run progress ──────────────────────────────────────────────────────────
    const sampleCountProperty = new DerivedProperty([model.samplesProperty], (samples) => samples.length);
    const boundedProgressProperty = new PatternStringProperty(readoutStrings.collectedStringProperty, {
      count: sampleCountProperty,
      total: model.samplesPerRunProperty,
    });
    const continuousProgressProperty = new PatternStringProperty(readoutStrings.collectedContinuousStringProperty, {
      count: sampleCountProperty,
    });
    const progressProperty = new DerivedProperty(
      [model.isContinuousProperty, boundedProgressProperty, continuousProgressProperty],
      (continuous, bounded, unbounded) => (continuous ? unbounded : bounded),
    );

    const progressText = new Text(progressProperty, {
      font: new PhetFont(ACQUISITION_PANEL_SETTINGS.PROGRESS_TEXT_FONT_SIZE),
      fill: RadioactivityAndStatisticsColors.secondaryTextColorProperty,
      maxWidth: CONTROL_PANEL_WIDTH - ACQUISITION_PANEL_SETTINGS.PROGRESS_TEXT_MAX_WIDTH_OFFSET,
    });

    // ── Notice ────────────────────────────────────────────────────────────────
    // Why a run ended without being asked to, or what Record is about to do to
    // the run on screen.
    const noticeProperty = new DerivedProperty(
      [
        model.wasInterruptedProperty,
        model.hasIntervalChangedProperty,
        strings.interruptedStringProperty,
        strings.intervalChangedStringProperty,
      ],
      (wasInterrupted, hasIntervalChanged, interrupted, intervalChanged) => {
        if (wasInterrupted) {
          return interrupted;
        }
        return hasIntervalChanged ? intervalChanged : "";
      },
    );
    const noticeVisibleProperty = new DerivedProperty([noticeProperty], (notice) => notice.length > 0);
    const noticeText = new RichText(noticeProperty, {
      font: new PhetFont(ACQUISITION_PANEL_SETTINGS.PROGRESS_TEXT_FONT_SIZE),
      fill: RadioactivityAndStatisticsColors.textColorProperty,
      lineWrap: CONTROL_PANEL_WIDTH - ACQUISITION_PANEL_SETTINGS.PROGRESS_TEXT_MAX_WIDTH_OFFSET,
      // Not accessibleParagraph, which cannot be empty.
      tagName: "p",
      innerContent: noticeProperty,
      visibleProperty: noticeVisibleProperty,
    });

    disposables.push(
      noticeProperty,
      noticeVisibleProperty,
      intervalEnabledProperty,
      samplesPerRunEnabledProperty,
      hasSamplesProperty,
      sampleCountProperty,
      boundedProgressProperty,
      continuousProgressProperty,
      progressProperty,
    );

    const content = new VBox({
      align: "left",
      spacing: ACQUISITION_PANEL_SETTINGS.CONSTRUCTOR_SPACING,
      preferredWidth: CONTROL_PANEL_WIDTH - 24,
      stretch: true,
      children: [
        title,
        intervalControl,
        samplesPerRunControl,
        continuousCheckbox,
        new HBox({
          spacing: ACQUISITION_PANEL_SETTINGS.CONSTRUCTOR_SPACING,
          children: [new Node({ children: [recordButton, stopButton] }), clearButton, exportButton],
        }),
        progressText,
        noticeText,
      ],
    });

    super(content, { minWidth: CONTROL_PANEL_WIDTH });

    this.disposeAcquisitionPanel = () => {
      disposeButtonSwap();
      content.disposeSubtree();
      for (let i = disposables.length - 1; i >= 0; i--) {
        disposables[i]?.dispose();
      }
    };
  }

  public override dispose(): void {
    super.dispose();
    this.disposeAcquisitionPanel();
  }
}
