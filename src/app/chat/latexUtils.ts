// Helper function to extract raw LaTeX from the rehype-katex parsed MathML AST
export type HastNode = {
  tagName?: string;
  properties?: Record<string, string>;
  children?: HastNode[];
  value?: string;
};

export const extractRawLatexFromHast = (nodeRaw: unknown): string => {
  const node = nodeRaw as HastNode;
  if (
    node?.tagName === "annotation" &&
    node.properties?.encoding === "application/x-tex"
  ) {
    return node.children?.[0]?.value || "";
  }
  if (node?.children && Array.isArray(node.children)) {
    for (const child of node.children) {
      const result = extractRawLatexFromHast(child);
      if (result) return result;
    }
  }
  return "";
};
