import type { ComponentPropsWithoutRef } from "react";
import styles from "../ChatPanel.module.css";

export interface CodeBlockProps extends ComponentPropsWithoutRef<"code"> {
  inline?: boolean;
  node?: unknown;
}

export const CodeBlock = ({
  inline,
  className,
  children,
  ...props
}: CodeBlockProps) => {
  const codeText = (
    typeof children === "string"
      ? children
      : Array.isArray(children)
        ? children.map((c) => (typeof c === "string" ? c : "")).join("")
        : ""
  ).replace(/\n$/, "");

  const language = /language-(\w+)/.exec(className || "")?.[1] ?? "";

  // Only render code block wrapper for triple-backtick code (has language or contains newlines)
  const isCodeBlock = language || codeText.includes("\n");

  return inline || !isCodeBlock ? (
    <code {...props} className={className}>
      {children}
    </code>
  ) : (
    <div className={styles.codeBlockWrapper}>
      <div className={styles.codeBlockHeader}>
        <div className={styles.codeBlockTitle}>
          Code Block{language ? ` (${language})` : ""}
        </div>
        <button
          className={styles.copyButton}
          onClick={() => {
            void navigator.clipboard?.writeText(codeText);
          }}
          aria-label="Copy code"
        >
          Copy
        </button>
      </div>
      <div className={styles.codeBlockContentWrapper}>
        <code {...props}>{children}</code>
      </div>
    </div>
  );
};

export default CodeBlock;
