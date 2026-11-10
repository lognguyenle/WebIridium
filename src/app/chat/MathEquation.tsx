import clsx from "clsx";
import { ContextMenu } from "radix-ui";
import { Tooltip } from "@/components/Tooltip";
import styles from "../ChatPanel.module.css";
import { extractRawLatexFromHast } from "./latexUtils";

export interface MathEquationProps {
  node?: unknown;
  className?: string;
  children?: React.ReactNode;
}

export const MathEquation = ({
  node,
  className,
  children,
  ...props
}: MathEquationProps) => {
  const rawLatex = extractRawLatexFromHast(node);

  const mathEl = (
    // @ts-expect-error: math is not in standard JSX intrinsic elements
    <math
      {...props}
      className={clsx(className, styles.mathEquation)}
      data-testid="latex-math"
    >
      {children}
      {/* @ts-expect-error: math is not in standard JSX intrinsic elements */}
    </math>
  );

  return rawLatex ? (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <span className={styles.mathContextMenuTrigger}>
          <Tooltip text="Right-click for options">{mathEl}</Tooltip>
        </span>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={styles.contextMenuContent}>
          <ContextMenu.Item
            className={styles.contextMenuItem}
            onSelect={() => {
              void navigator.clipboard?.writeText(rawLatex);
            }}
          >
            Copy formula
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  ) : (
    mathEl
  );
};

export default MathEquation;
