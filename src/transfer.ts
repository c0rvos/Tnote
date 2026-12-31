export * from "../packages/core/transfer";
import { clean, safeCell } from "../packages/core/transfer";
import Papa from "papaparse";
import { unzipSync } from "fflate";
import { fail, run } from "./ui";
export async function readTable(
  bytes: ArrayBuffer,
  name: string,
  encoding: string,
) {
  let rows: string[][];
  if (/\.xlsx$/i.test(name)) {
    let total = 0;
    unzipSync(new Uint8Array(bytes), {
      filter: (x) => {
        total += x.originalSize;
        if (total > 50_000_000) throw Error("Workbook exceeds 50 MB expanded");
        return false;
      },
    });
    const { Workbook } = await import("exceljs");
    const book = new Workbook();
    await book.xlsx.load(bytes);
    rows = [];
    book.worksheets[0].eachRow((row) => {
      if (row.cellCount > 200) throw Error("Too many columns");
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell) => {
        if (
          cell.formula ||
          (typeof cell.value === "object" &&
            cell.value !== null &&
            !(cell.value instanceof Date))
        )
          throw Error("Use a values-only workbook without links or formulas");
        cells.push(
          cell.value instanceof Date
            ? cell.value.toISOString().slice(0, -1)
            : cell.text,
        );
      });
      rows.push(cells);
    });
  } else {
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    if (/\.html?$/i.test(name)) {
      const doc = new DOMParser().parseFromString(text, "text/html");
      rows = Array.from(doc.querySelectorAll("tr"), (tr) =>
        Array.from(tr.cells, (c) => c.textContent?.trim() || ""),
      );
      const i = rows.findIndex(
        (r) =>
          r.some((x) => ["symbol", "item", "instrument"].includes(clean(x))) &&
          r.some((x) => ["type", "side", "direction"].includes(clean(x))),
      );
      if (i < 0)
        throw Error(
          "No positions table detected. Export positions with open and close columns.",
        );
      rows = rows.slice(i);
      const end = rows.findIndex(
        (r, j) =>
          j > 0 &&
          r.some((x) =>
            ["orders", "deals", "open trades:", "working orders:"].includes(
              x.toLowerCase(),
            ),
          ),
      );
      if (end > 0) rows = rows.slice(0, end);
    } else if (/\.csv$/i.test(name)) {
      const result = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
      if (result.errors.length) throw Error(result.errors[0].message);
      rows = result.data;
    } else throw Error("Choose CSV, XLSX or HTML history");
  }
  if (rows.length < 2 || rows.length > 200001 || rows[0].length > 200)
    throw Error("Expected a header and 1–200,000 data rows, up to 200 columns");
  return rows;
}
export async function exportRows(
  rows: Record<string, string>[],
  format: "csv" | "xlsx",
) {
  try {
    if (!rows.length) throw Error("No rows to export");
    const matrix = [
      Object.keys(rows[0]),
      ...rows.map((r) => Object.values(r).map(safeCell)),
    ];
    if (format === "csv")
      return run({ op: "save", format, data: "\ufeff" + Papa.unparse(matrix) });
    const { Workbook } = await import("exceljs");
    const book = new Workbook(),
      sheet = book.addWorksheet("Tnote");
    sheet.addRows(matrix);
    sheet.getRow(1).font = { bold: true };
    const buf = new Uint8Array(await book.xlsx.writeBuffer());
    let data = "";
    for (let i = 0; i < buf.length; i += 16384)
      data += String.fromCharCode(...buf.subarray(i, i + 16384));
    return run({ op: "save", format, data: btoa(data) });
  } catch (e) {
    fail(e);
  }
}
