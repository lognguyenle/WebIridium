import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { MarkdownTable, isNumericCell, rehypeNumericColumns } from "../chat";

const renderTable = (markdown: string) =>
  render(
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeSanitize, rehypeNumericColumns]}
      components={{ table: MarkdownTable }}
    >
      {markdown}
    </ReactMarkdown>,
  );

describe("MarkdownTable", () => {
  it("should recognise common number formats", () => {
    for (const text of ["12", "-0.25", "1,024", "3.2e-5", "45%", " .5 "]) {
      expect(isNumericCell(text)).toBe(true);
    }
    for (const text of ["", "k1", "1.2.3", "n/a", "-", "10 nM"]) {
      expect(isNumericCell(text)).toBe(false);
    }
  });

  it("should wrap tables in a scrollable region", () => {
    renderTable("| a | b |\n| - | - |\n| 1 | 2 |");
    const region = screen.getByRole("region", { name: "Table" });
    expect(region).toContainElement(screen.getByRole("table"));
  });

  it("should mark only all-numeric columns, including their header", () => {
    renderTable(
      [
        "| Species | Value | Note |",
        "| - | - | - |",
        "| M1 | 0.25 | high |",
        "| P1 | 1.2e3 | 7 |",
        "| M2 |  | low |",
      ].join("\n"),
    );
    expect(screen.getByRole("columnheader", { name: "Value" })).toHaveAttribute(
      "data-numeric",
      "true",
    );
    expect(screen.getByRole("cell", { name: "0.25" })).toHaveAttribute(
      "data-numeric",
      "true",
    );
    expect(
      screen.getByRole("columnheader", { name: "Species" }),
    ).not.toHaveAttribute("data-numeric");
    expect(screen.getByRole("cell", { name: "7" })).not.toHaveAttribute(
      "data-numeric",
    );
  });
});
