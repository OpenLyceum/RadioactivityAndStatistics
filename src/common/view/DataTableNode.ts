import { DATA_TABLE_NODE_SETTINGS } from "../../RadioactivityAndStatisticsConstants.js";
/**
 * DataTableNode.ts
 *
 * The run as a scrolling table of numbers.
 *
 * ── Why it exists ─────────────────────────────────────────────────────────────
 * Beyond being the natural lab-notebook view of a run, the table is also the
 * accessibility relief for the charts: every value plotted on the histogram and
 * the rate chart is legible here as text, so nothing in the sim is conveyed by
 * colour or position alone. It is a real table in the accessible DOM too.
 *
 * ── Row recycling ─────────────────────────────────────────────────────────────
 * A long run can hold hundreds of samples, but only a fixed window is ever
 * visible. Rather than build a Node per sample, the table allocates
 * TABLE_VISIBLE_ROWS rows once and rewrites their text as the window moves.
 * That keeps a hundred-sample run costing the same as a five-sample one.
 */

import { toFixed } from "scenerystack/dot";
import { Line, Node, Rectangle, Text, VBox } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { StringManager } from "../../i18n/StringManager.js";
import RadioactivityAndStatisticsColors from "../../RadioactivityAndStatisticsColors.js";
import { TABLE_ROW_HEIGHT, TABLE_VISIBLE_ROWS, TABLE_WIDTH } from "../../RadioactivityAndStatisticsConstants.js";
import { type CountSample, countRate } from "../model/CountSample.js";
import type { RadioactivityModel } from "../model/RadioactivityModel.js";
import { RadioactivityAndStatisticsPanel } from "../RadioactivityAndStatisticsPanel.js";

/** Left edge of each column, as a fraction of the table width. */
const COLUMN_FRACTIONS = [0.02, 0.26, 0.55, 0.99] as const;

/** Which columns are right-aligned (numeric) rather than left-aligned. */
const COLUMN_ALIGN = ["left", "left", "left", "right"] as const;

/** One recycled row: a stripe and four Text nodes. */
type TableRow = {
  readonly node: Node;
  readonly cells: readonly Text[];
};

export class DataTableNode extends RadioactivityAndStatisticsPanel {
  private readonly rows: readonly TableRow[];
  private readonly emptyMessage: Text;
  private readonly body: Node;
  private readonly timeDecimals: number;
  private readonly disposeDataTableNode: () => void;

  public constructor(model: RadioactivityModel) {
    const strings = StringManager.getInstance().getTableStrings();

    const title = new Text(strings.titleStringProperty, {
      font: new PhetFont({ size: DATA_TABLE_NODE_SETTINGS.TITLE_FONT_SIZE, weight: "bold" }),
      fill: RadioactivityAndStatisticsColors.textColorProperty,
    });

    // ── Header ────────────────────────────────────────────────────────────────
    const headerProperties = [
      strings.columnIndexStringProperty,
      strings.columnTimeStringProperty,
      strings.columnCountsStringProperty,
      strings.columnRateStringProperty,
    ];
    const header = new Node({
      tagName: "tr",
      children: headerProperties.map(
        (property, column) =>
          new Text(property, {
            font: new PhetFont({ size: DATA_TABLE_NODE_SETTINGS.HEADER_FONT_SIZE, weight: "bold" }),
            fill: RadioactivityAndStatisticsColors.secondaryTextColorProperty,
            maxWidth: TABLE_WIDTH * DATA_TABLE_NODE_SETTINGS.HEADER_MAX_WIDTH_FACTOR,
            ...positionFor(column),
            tagName: "th",
            innerContent: property,
          }),
      ),
    });

    const headerRule = new Line(0, 0, TABLE_WIDTH, 0, {
      stroke: RadioactivityAndStatisticsColors.tableRuleColorProperty,
      lineWidth: 1,
    });

    // ── Recycled body rows ────────────────────────────────────────────────────
    const rows: TableRow[] = [];
    for (let rowIndex = 0; rowIndex < TABLE_VISIBLE_ROWS; rowIndex++) {
      const y = rowIndex * TABLE_ROW_HEIGHT;

      // Alternating stripes give the eye something to track along a wide row.
      const stripe = new Rectangle(0, y, TABLE_WIDTH, TABLE_ROW_HEIGHT, {
        fill: rowIndex % 2 === 0 ? RadioactivityAndStatisticsColors.tableStripeColorProperty : null,
      });

      const cells = COLUMN_FRACTIONS.map(
        (_, column) =>
          new Text("", {
            font: new PhetFont(DATA_TABLE_NODE_SETTINGS.CELLS_FONT_SIZE),
            fill: RadioactivityAndStatisticsColors.textColorProperty,
            maxWidth: TABLE_WIDTH * DATA_TABLE_NODE_SETTINGS.CELLS_MAX_WIDTH_FACTOR,
            ...positionFor(column, y + TABLE_ROW_HEIGHT / 2),
            tagName: "td",
          }),
      );

      rows.push({ node: new Node({ tagName: "tr", children: [stripe, ...cells] }), cells });
    }

    const rowNodes = rows.map((row) => row.node);
    const body = new Node({
      children: rowNodes,
      tagName: "table",
      labelTagName: "h3",
      labelContent: strings.titleStringProperty,
      // The header is laid out above the rule, but reads as the table's first row.
      pdomOrder: [header, ...rowNodes],
    });

    const emptyMessage = new Text(strings.emptyStringProperty, {
      font: new PhetFont(DATA_TABLE_NODE_SETTINGS.EMPTY_MESSAGE_FONT_SIZE),
      fill: RadioactivityAndStatisticsColors.secondaryTextColorProperty,
      maxWidth: TABLE_WIDTH,
      centerY: (TABLE_VISIBLE_ROWS * TABLE_ROW_HEIGHT) / 2,
      x: 0,
      accessibleParagraph: strings.emptyStringProperty,
    });

    const content = new VBox({
      align: "left",
      spacing: DATA_TABLE_NODE_SETTINGS.CONSTRUCTOR_SPACING,
      children: [title, header, headerRule, new Node({ children: [body, emptyMessage] })],
    });

    super(content, { minWidth: TABLE_WIDTH + DATA_TABLE_NODE_SETTINGS.CONSTRUCTOR_MIN_WIDTH_OFFSET });

    this.rows = rows;
    this.emptyMessage = emptyMessage;
    this.body = body;
    this.timeDecimals = model.countingIntervalDecimalPlaces;

    // Only the tail of a run is ever on screen, so redraws are bounded work.
    const samplesListener = (samples: readonly CountSample[]) => this.updateRows(samples);
    model.samplesProperty.link(samplesListener);

    this.disposeDataTableNode = () => {
      model.samplesProperty.unlink(samplesListener);
      content.disposeSubtree();
    };
  }

  /** Rewrites the visible window of rows to show the most recent samples. */
  private updateRows(samples: readonly CountSample[]): void {
    this.emptyMessage.visible = samples.length === 0;
    this.body.pdomVisible = samples.length > 0;

    const firstVisible = Math.max(0, samples.length - TABLE_VISIBLE_ROWS);
    for (let rowIndex = 0; rowIndex < this.rows.length; rowIndex++) {
      const row = this.rows[rowIndex];
      if (!row) {
        continue;
      }
      const sample = samples[firstVisible + rowIndex];
      row.node.visible = sample !== undefined;

      const values = sample
        ? [
            String(sample.index),
            toFixed(sample.startTime, this.timeDecimals),
            String(sample.counts),
            toFixed(countRate(sample), 1),
          ]
        : ["", "", "", ""];

      for (let column = 0; column < row.cells.length; column++) {
        const cell = row.cells[column];
        if (cell) {
          const value = values[column] ?? "";
          cell.string = value;
          cell.innerContent = value;
          if (COLUMN_ALIGN[column] === "right") {
            // The text grows from its left edge, so its right edge has to be put back.
            cell.right = columnX(column);
          }
        }
      }
    }
  }

  public override dispose(): void {
    super.dispose();
    this.disposeDataTableNode();
  }
}

/** Where a column is anchored: its left edge, or its right edge if right-aligned. */
function columnX(column: number): number {
  return (COLUMN_FRACTIONS[column] ?? 0) * TABLE_WIDTH;
}

/** Positioning options for a cell in the given column. */
function positionFor(column: number, centerY?: number): Record<string, number> {
  const x = columnX(column);
  const horizontal = COLUMN_ALIGN[column] === "right" ? { right: x } : { left: x };
  return centerY === undefined ? horizontal : { ...horizontal, centerY };
}
