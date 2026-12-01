/**
 * Read-only access to the latest simulation results, one page at a time.
 * Results can hold thousands of rows, so the model asks for a window
 * (offset / limit / stride) and a subset of variables instead of getting
 * everything in one tool result.
 */

import { type AgentTool, type ToolExecutionResult } from "../types";
import { type ToolArgs, toFiniteNumber, noActiveProjectResult } from "./shared";
import { hasActiveProjectAtom } from "@/globals/project";
import { simulationResultAtom } from "@/globals/simulation";
import type {
  SimulationResult,
  SteadyStateResultItem,
} from "@/features/simulation/Simulator";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
/** Upper bound on rows x columns in one page, to keep tool output small. */
const MAX_CELLS = 4000;
const SIGNIFICANT_DIGITS = 6;

const STEADY_STATE_SECTIONS = [
  "concentrations",
  "eigenValues",
  "jacobian",
  "concentrationControl",
  "fluxControl",
  "elasticities",
] as const;
type SteadyStateSection = (typeof STEADY_STATE_SECTIONS)[number];

type Cell = number | string;

interface ResultTable {
  description: string;
  /** Column names. The first `keyColumns` are always returned. */
  header: string[];
  keyColumns: number;
  rowCount: number;
  getRow: (index: number) => Cell[];
  /** When set, `variables` filters rows by this label instead of columns. */
  rowLabels?: string[];
  extra?: Record<string, unknown>;
}

const round = (value: Cell): Cell =>
  typeof value === "number" && Number.isFinite(value)
    ? Number(value.toPrecision(SIGNIFICANT_DIGITS))
    : value;

const normalizeName = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1");

const toNonNegativeInt = (value: unknown): number | undefined => {
  const n = toFiniteNumber(value);
  return n === undefined ? undefined : Math.floor(n);
};

const matrixTable = (
  label: string,
  item: SteadyStateResultItem,
): ResultTable => ({
  description: `Steady state ${label} matrix (rows: ${item.rows.length}, columns: ${item.columns.length}).`,
  header: ["row", ...item.columns],
  keyColumns: 1,
  rowCount: item.rows.length,
  getRow: (i) => [item.rows[i], ...(item.values[i] ?? [])],
});

/** Builds the table the request points at, or a failure result. */
const buildTable = (
  result: SimulationResult,
  args: ToolArgs,
): ResultTable | ToolExecutionResult => {
  if (result.type === "timeCourse") {
    const columns = result.columns;
    const timeIndex = Math.max(
      0,
      columns.findIndex((c) => c.title.toLowerCase() === "time"),
    );
    const ordered = [
      columns[timeIndex],
      ...columns.filter((_, i) => i !== timeIndex),
    ].filter(Boolean);
    return {
      description: "Time course result. Each row is one time point.",
      header: ordered.map((c) => c.title),
      keyColumns: 1,
      rowCount: ordered[0]?.values.length ?? 0,
      getRow: (i) => ordered.map((c) => c.values[i]),
    };
  }

  if (result.type === "steadyState") {
    const section =
      typeof args.section === "string" ? args.section : "concentrations";
    if (!STEADY_STATE_SECTIONS.includes(section as SteadyStateSection)) {
      return {
        success: false,
        message: `Unknown section '${section}'. Valid sections: ${STEADY_STATE_SECTIONS.join(", ")}.`,
        error: "INVALID_SECTION",
      };
    }
    switch (section as SteadyStateSection) {
      case "concentrations":
        return {
          description: "Steady state concentrations, one species per row.",
          header: ["species", "value"],
          keyColumns: 2,
          rowCount: result.concentrations.length,
          getRow: (i) => [
            result.concentrations[i].name,
            result.concentrations[i].value,
          ],
          rowLabels: result.concentrations.map((c) => c.name),
          extra: { steadyStateValue: round(result.value) },
        };
      case "eigenValues":
        return {
          description: "Eigenvalues of the Jacobian at steady state.",
          header: ["real", "imaginary"],
          keyColumns: 2,
          rowCount: result.eigenValues.length,
          getRow: (i) => [
            result.eigenValues[i][0],
            result.eigenValues[i][1] ?? 0,
          ],
        };
      case "jacobian":
        return matrixTable("Jacobian", result.jacobian);
      case "concentrationControl":
        return matrixTable(
          "concentration control coefficient",
          result.concentrationControl,
        );
      case "fluxControl":
        return matrixTable("flux control coefficient", result.fluxControl);
      case "elasticities":
        return matrixTable("elasticity", result.elasticities);
    }
  }

  // Parameter scan
  if (result.mode === "steadyState") {
    const scans = result.scans;
    const names = scans[0]?.concentrations.map((c) => c.name) ?? [];
    return {
      description: `Steady state parameter scan over '${result.parameter}'. Each row is one scan value.`,
      header: [result.parameter, ...names],
      keyColumns: 1,
      rowCount: scans.length,
      getRow: (i) => [
        scans[i].parameterValue,
        ...names.map(
          (n) => scans[i].concentrations.find((c) => c.name === n)?.value ?? "",
        ),
      ],
    };
  }

  const scans = result.scans;
  const scanValues = scans.map((s) => round(s.parameterValue));
  const scanIndex = toNonNegativeInt(args.scanIndex) ?? 0;
  if (scanIndex >= scans.length) {
    return {
      success: false,
      message: `scanIndex ${scanIndex} is out of range: the scan has ${scans.length} runs (0-${Math.max(0, scans.length - 1)}).`,
      error: "INVALID_SCAN_INDEX",
      data: { parameter: result.parameter, scanValues },
    };
  }
  const scan = scans[scanIndex];
  const inner = buildTable({ type: "timeCourse", columns: scan.columns }, args);
  if ("success" in inner) return inner;
  return {
    ...inner,
    description: `Time course parameter scan over '${result.parameter}': run ${scanIndex} of ${scans.length} (${result.parameter} = ${round(scan.parameterValue)}). Each row is one time point. Use scanIndex to read other runs.`,
    extra: { parameter: result.parameter, scanIndex, scanValues },
  };
};

const isFailure = (
  value: ResultTable | ToolExecutionResult,
): value is ToolExecutionResult => "success" in value;

/**
 * Resolves requested variable names against the available names.
 * Matching is exact first, then case-insensitive and bracket-insensitive
 * ("S1" matches "[S1]").
 */
const resolveNames = (
  requested: string[],
  available: string[],
): { matched: string[]; missing: string[] } => {
  const matched: string[] = [];
  const missing: string[] = [];
  for (const name of requested) {
    const hit =
      available.find((a) => a === name) ??
      available.find((a) => normalizeName(a) === normalizeName(name));
    if (hit === undefined) missing.push(name);
    else if (!matched.includes(hit)) matched.push(hit);
  }
  return { matched, missing };
};

const readRequestedVariables = (args: ToolArgs): string[] | undefined =>
  Array.isArray(args.variables)
    ? args.variables.filter((v): v is string => typeof v === "string")
    : undefined;

const validateReadResults = (
  args: ToolArgs,
  { get }: Parameters<NonNullable<AgentTool["validate"]>>[1],
): ToolExecutionResult | null => {
  if (!get(hasActiveProjectAtom)) return noActiveProjectResult();
  const result = get(simulationResultAtom);
  if (!result) {
    return {
      success: false,
      message:
        "There are no simulation results yet. Run a simulation first (run_simulation).",
      error: "NO_RESULTS",
    };
  }

  const offset = toFiniteNumber(args.offset);
  if (offset !== undefined && offset < 0) {
    return {
      success: false,
      message: `offset must be 0 or greater (got ${offset}).`,
      error: "INVALID_OFFSET",
    };
  }
  const limit = toFiniteNumber(args.limit);
  if (limit !== undefined && limit < 1) {
    return {
      success: false,
      message: `limit must be at least 1 (got ${limit}).`,
      error: "INVALID_LIMIT",
    };
  }
  const stride = toFiniteNumber(args.stride);
  if (stride !== undefined && stride < 1) {
    return {
      success: false,
      message: `stride must be at least 1 (got ${stride}).`,
      error: "INVALID_STRIDE",
    };
  }

  const table = buildTable(result, args);
  if (isFailure(table)) return table;

  const requested = readRequestedVariables(args);
  if (requested && requested.length > 0) {
    const available = table.rowLabels ?? table.header.slice(table.keyColumns);
    const { missing } = resolveNames(requested, available);
    if (missing.length > 0) {
      return {
        success: false,
        message: `Unknown variable(s): ${missing.join(", ")}. Available: ${available.join(", ")}.`,
        error: "UNKNOWN_VARIABLE",
      };
    }
  }
  return null;
};

export const readSimulationResultsTool: AgentTool = {
  name: "read_simulation_results",
  description:
    "Reads the latest simulation results as a table, one page at a time. Use it to answer questions about specific values, peaks, crossings, or trends instead of guessing from the summary. " +
    "Time course: one row per time point (time first). Steady state: pick a `section` (concentrations by default, or eigenValues, jacobian, concentrationControl, fluxControl, elasticities). " +
    "Parameter scan: steady-state scans give one row per scan value; time-course scans give one run at a time, chosen with `scanIndex`. " +
    "Page through with `offset` and `limit` (the result includes `nextOffset`), and use `stride` to sample every Nth row for an overview of long results. Values are rounded to 6 significant digits.",
  mutatesState: false,
  parameters: {
    type: "object",
    properties: {
      offset: {
        type: "integer",
        description: "Index of the first row to return (default 0).",
      },
      limit: {
        type: "integer",
        description: `Maximum number of rows to return (default ${DEFAULT_LIMIT}, max ${MAX_LIMIT}). May be lowered so a page stays under ${MAX_CELLS} cells.`,
      },
      stride: {
        type: "integer",
        description:
          "Return every Nth row starting at offset (default 1). Use a larger stride to sample a long time course.",
      },
      variables: {
        type: "array",
        items: { type: "string" },
        description:
          "Only include these variables (column names, or species names for steady state concentrations). Time / the scanned parameter is always included. Defaults to all.",
      },
      section: {
        type: "string",
        enum: [...STEADY_STATE_SECTIONS],
        description:
          "Steady state results only: which table to read (default 'concentrations').",
      },
      scanIndex: {
        type: "integer",
        description:
          "Time course parameter scans only: which scan run to read (default 0). The result lists every run's parameter value in `scanValues`.",
      },
    },
  },
  validate: validateReadResults,
  execute: (args, context): ToolExecutionResult => {
    const invalid = validateReadResults(args, context);
    if (invalid) return invalid;

    const result = context.get(simulationResultAtom) as SimulationResult;
    const table = buildTable(result, args) as ResultTable;

    // Choose columns (or rows, for tables keyed by row label).
    const requested = readRequestedVariables(args);
    const hasFilter = Boolean(requested && requested.length > 0);
    let columnIndexes = table.header.map((_, i) => i);
    let rowIndexes: number[] | undefined;
    if (hasFilter && table.rowLabels) {
      const { matched } = resolveNames(requested!, table.rowLabels);
      rowIndexes = matched.map((m) => table.rowLabels!.indexOf(m));
    } else if (hasFilter) {
      const available = table.header.slice(table.keyColumns);
      const { matched } = resolveNames(requested!, available);
      columnIndexes = [
        ...columnIndexes.slice(0, table.keyColumns),
        ...matched.map((m) => table.header.indexOf(m)),
      ];
    }

    const sourceRows =
      rowIndexes ?? Array.from({ length: table.rowCount }, (_, i) => i);
    const total = sourceRows.length;

    const offset = Math.min(toNonNegativeInt(args.offset) ?? 0, total);
    const stride = Math.max(1, toNonNegativeInt(args.stride) ?? 1);
    const requestedLimit = Math.min(
      MAX_LIMIT,
      Math.max(1, toNonNegativeInt(args.limit) ?? DEFAULT_LIMIT),
    );
    const cellLimit = Math.max(
      1,
      Math.floor(MAX_CELLS / Math.max(1, columnIndexes.length)),
    );
    const limit = Math.min(requestedLimit, cellLimit);

    const picked: number[] = [];
    for (let i = offset; i < total && picked.length < limit; i += stride) {
      picked.push(i);
    }
    const rows = picked.map((p) => {
      const row = table.getRow(sourceRows[p]);
      return columnIndexes.map((c) => round(row[c] ?? ""));
    });
    const last = picked[picked.length - 1];
    const next = last === undefined ? undefined : last + stride;
    const nextOffset = next !== undefined && next < total ? next : null;

    return {
      success: true,
      message:
        total === 0
          ? "The result table is empty."
          : picked.length === 0
            ? `No rows at offset ${offset}; the table has ${total} rows.`
            : `Returned rows ${picked[0]}-${last} of ${total}${stride > 1 ? ` (every ${stride}th row)` : ""}.${nextOffset !== null ? ` More rows are available from offset ${nextOffset}.` : " This is the last page."}`,
      data: {
        resultType: result.type,
        description: table.description,
        columns: columnIndexes.map((c) => table.header[c]),
        rows,
        totalRows: total,
        offset,
        stride,
        returnedRows: rows.length,
        nextOffset,
        ...(limit < requestedLimit
          ? {
              note: `limit lowered to ${limit} to keep the page under ${MAX_CELLS} cells; pass fewer variables for longer pages.`,
            }
          : {}),
        ...table.extra,
      },
    };
  },
};
