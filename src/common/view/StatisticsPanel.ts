import { STATISTICS_PANEL_SETTINGS } from "../../RadioactivityAndStatisticsConstants.js";
/**
 * StatisticsPanel.ts
 *
 * Summary statistics for the collected run, as a label/value table.
 *
 * ── What the rows are for ─────────────────────────────────────────────────────
 * The panel is arranged so the central comparison of the whole sim is a single
 * glance: the measured standard deviation sits directly above √mean. If the
 * decays are Poisson, those two numbers agree. The standard deviation of the
 * mean is kept visually separate because it answers a different question — how
 * well the mean is known, not how much a single measurement scatters.
 *
 * A value that cannot be computed yet, or a fit that did not settle, shows a
 * dash rather than a number that means nothing.
 *
 * To a screen reader the panel is a list with one spelled-out line per row.
 */

import { DerivedProperty, PatternStringProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { toFixed } from "scenerystack/dot";
import { GridBox, Line, type Node, Text, VBox } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { StringManager } from "../../i18n/StringManager.js";
import RadioactivityAndStatisticsColors from "../../RadioactivityAndStatisticsColors.js";
import { CONTROL_PANEL_WIDTH } from "../../RadioactivityAndStatisticsConstants.js";
import type { RadioactivityModel } from "../model/RadioactivityModel.js";
import { RadioactivityAndStatisticsPanel } from "../RadioactivityAndStatisticsPanel.js";

/** Decimal places for statistics; counting data rarely justifies more. */
const STATISTIC_DECIMALS: number = STATISTICS_PANEL_SETTINGS.STATISTIC_DECIMALS;

/** A spread needs two measurements; one alone has no scatter to report. */
const MINIMUM_SAMPLES_FOR_SPREAD = 2;

/** Usable width inside the panel, once its margins are taken out. */
const CONTENT_WIDTH = CONTROL_PANEL_WIDTH - 24;

export class StatisticsPanel extends RadioactivityAndStatisticsPanel {
  private readonly disposeStatisticsPanel: () => void;

  public constructor(model: RadioactivityModel) {
    const strings = StringManager.getInstance().getStatisticsStrings();
    const spokenStrings = StringManager.getInstance().getCommonA11yStrings().statistics;
    const disposables: { dispose: () => void }[] = [];

    /** Builds a value Property that is null until there are enough samples to define it. */
    const valueProperty = (
      derive: (statistics: ReturnType<typeof model.statisticsProperty.get>) => number,
      minimumSamples = 1,
      decimals = STATISTIC_DECIMALS,
    ): TReadOnlyProperty<string | null> => {
      const property = new DerivedProperty([model.statisticsProperty], (statistics) =>
        statistics.sampleCount < minimumSamples ? null : toFixed(derive(statistics), decimals),
      );
      disposables.push(property);
      return property;
    };

    const rows: Node[] = [];
    let rowIndex = 0;

    /** Adds one label/value row to the grid. */
    const addRow = (
      labelProperty: TReadOnlyProperty<string>,
      spokenPatternProperty: TReadOnlyProperty<string>,
      numberProperty: TReadOnlyProperty<string | null>,
      emphasized = false,
    ): void => {
      const textProperty = new DerivedProperty(
        [numberProperty, strings.notAvailableStringProperty],
        (number, notAvailable) => number ?? notAvailable,
      );
      const spokenValueProperty = new DerivedProperty(
        [numberProperty, spokenStrings.notAvailableStringProperty],
        (number, notAvailable) => number ?? notAvailable,
      );
      const spokenRowProperty = new PatternStringProperty(spokenPatternProperty, { value: spokenValueProperty });
      disposables.push(textProperty, spokenValueProperty, spokenRowProperty);

      const label = new Text(labelProperty, {
        font: new PhetFont(STATISTICS_PANEL_SETTINGS.LABEL_FONT_SIZE),
        fill: RadioactivityAndStatisticsColors.secondaryTextColorProperty,
        maxWidth: CONTENT_WIDTH * STATISTICS_PANEL_SETTINGS.LABEL_MAX_WIDTH_FACTOR,
        layoutOptions: { column: 0, row: rowIndex, xAlign: "left" },
      });
      const value = new Text(textProperty, {
        font: new PhetFont({ size: STATISTICS_PANEL_SETTINGS.VALUE_FONT_SIZE, weight: emphasized ? "bold" : "normal" }),
        fill: RadioactivityAndStatisticsColors.textColorProperty,
        layoutOptions: { column: 1, row: rowIndex, xAlign: "right" },
        tagName: "li",
        innerContent: spokenRowProperty,
      });
      rows.push(label, value);
      rowIndex += 1;
    };

    addRow(
      strings.sampleCountStringProperty,
      spokenStrings.sampleCountPatternStringProperty,
      valueProperty((statistics) => statistics.sampleCount, 1, 0),
    );
    addRow(
      strings.meanStringProperty,
      spokenStrings.meanPatternStringProperty,
      valueProperty((statistics) => statistics.mean),
      true,
    );

    // The comparison the sim exists to make: measured scatter against √mean.
    addRow(
      strings.standardDeviationStringProperty,
      spokenStrings.standardDeviationPatternStringProperty,
      valueProperty((statistics) => statistics.standardDeviation, MINIMUM_SAMPLES_FOR_SPREAD),
      true,
    );
    addRow(
      strings.poissonPredictionStringProperty,
      spokenStrings.poissonPredictionPatternStringProperty,
      valueProperty((statistics) => Math.sqrt(Math.max(statistics.mean, 0))),
      true,
    );
    addRow(
      strings.standardErrorOfMeanStringProperty,
      spokenStrings.standardErrorOfMeanPatternStringProperty,
      valueProperty((statistics) => statistics.standardErrorOfMean, MINIMUM_SAMPLES_FOR_SPREAD),
    );

    const fittedSigmaProperty = new DerivedProperty([model.gaussianFitProperty], (fit) =>
      fit ? toFixed(fit.standardDeviation, STATISTIC_DECIMALS) : null,
    );
    const reducedChiSquareProperty = new DerivedProperty([model.gaussianFitProperty], (fit) =>
      fit ? toFixed(fit.reducedChiSquare, STATISTIC_DECIMALS) : null,
    );
    disposables.push(fittedSigmaProperty, reducedChiSquareProperty);

    addRow(strings.fittedSigmaStringProperty, spokenStrings.fittedSigmaPatternStringProperty, fittedSigmaProperty);
    addRow(
      strings.reducedChiSquareStringProperty,
      spokenStrings.reducedChiSquarePatternStringProperty,
      reducedChiSquareProperty,
    );

    const title = new Text(strings.titleStringProperty, {
      font: new PhetFont({ size: STATISTICS_PANEL_SETTINGS.TITLE_FONT_SIZE, weight: "bold" }),
      fill: RadioactivityAndStatisticsColors.textColorProperty,
    });

    const rule = new Line(0, 0, CONTENT_WIDTH, 0, {
      stroke: RadioactivityAndStatisticsColors.tableRuleColorProperty,
      lineWidth: 1,
    });

    // preferredWidth (not minContentWidth — that is a per-cell floor, and would
    // make the panel twice as wide as intended) fixes the grid to the column
    // width, so the left-aligned labels and right-aligned values pin to the
    // panel edges and every statistic reads down a single decimal column.
    const grid = new GridBox({
      xSpacing: STATISTICS_PANEL_SETTINGS.GRID_X_SPACING,
      ySpacing: STATISTICS_PANEL_SETTINGS.GRID_Y_SPACING,
      children: rows,
      preferredWidth: CONTENT_WIDTH,
      stretch: true,
      tagName: "ul",
      labelTagName: "h3",
      labelContent: strings.titleStringProperty,
    });

    const content = new VBox({
      align: "left",
      spacing: STATISTICS_PANEL_SETTINGS.CONSTRUCTOR_SPACING,
      preferredWidth: CONTENT_WIDTH,
      stretch: true,
      children: [title, rule, grid],
    });

    super(content, { minWidth: CONTROL_PANEL_WIDTH });

    this.disposeStatisticsPanel = () => {
      content.disposeSubtree();
      for (let i = disposables.length - 1; i >= 0; i--) {
        disposables[i]?.dispose();
      }
    };
  }

  public override dispose(): void {
    super.dispose();
    this.disposeStatisticsPanel();
  }
}
