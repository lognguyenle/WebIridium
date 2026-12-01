import type { ComponentPropsWithoutRef } from "react";
import styles from "../ChatPanel.module.css";

export interface MarkdownTableProps extends ComponentPropsWithoutRef<"table"> {
  node?: unknown;
}

/** Markdown table inside a scroll box, so wide or long tables fit the chat. */
export const MarkdownTable = ({
  node: _node,
  ...props
}: MarkdownTableProps) => (
  <div
    className={styles.tableScroll}
    role="region"
    aria-label="Table"
    tabIndex={0}
  >
    <table {...props} />
  </div>
);
