/** Minimal hast shapes, enough to walk a rendered Markdown tree. */
interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

const NUMBER_PATTERN =
  /^[-+−]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?([eE][-+]?\d+)?%?$/;

/** True for cell text like 12, -0.25, 1,024, 3.2e-5 or 45%. */
export const isNumericCell = (text: string): boolean => {
  const t = text.trim();
  return /\d/.test(t) && NUMBER_PATTERN.test(t);
};

const textOf = (node: HastNode): string =>
  node.type === "text"
    ? (node.value ?? "")
    : (node.children ?? []).map(textOf).join("");

const elementChildren = (node: HastNode, tagName: string) =>
  (node.children ?? []).filter(
    (c) => c.type === "element" && c.tagName === tagName,
  );

const markNumericColumns = (table: HastNode) => {
  const sections = (table.children ?? []).filter((c) => c.type === "element");
  const rows = sections.flatMap((s) => elementChildren(s, "tr"));
  const bodyRows = sections
    .filter((s) => s.tagName === "tbody")
    .flatMap((s) => elementChildren(s, "tr"));
  if (bodyRows.length === 0) return;

  const cellsOf = (row: HastNode) =>
    (row.children ?? []).filter(
      (c) => c.type === "element" && (c.tagName === "td" || c.tagName === "th"),
    );
  const columnCount = Math.max(...rows.map((r) => cellsOf(r).length));

  for (let col = 0; col < columnCount; col++) {
    const texts = bodyRows
      .map((r) => cellsOf(r)[col])
      .filter((cell): cell is HastNode => Boolean(cell))
      .map(textOf)
      .filter((t) => t.trim() !== "");
    if (texts.length === 0 || !texts.every(isNumericCell)) continue;
    for (const row of rows) {
      const cell = cellsOf(row)[col];
      if (cell) cell.properties = { ...cell.properties, dataNumeric: "true" };
    }
  }
};

/**
 * Rehype plugin that marks every cell of an all-numeric table column with
 * `data-numeric`, so it can be right-aligned with tabular digits. Run it after
 * the sanitizer, which would otherwise strip the attribute.
 */
export const rehypeNumericColumns = () => (tree: HastNode) => {
  const walk = (node: HastNode) => {
    if (node.type === "element" && node.tagName === "table") {
      markNumericColumns(node);
    }
    node.children?.forEach(walk);
  };
  walk(tree);
};
