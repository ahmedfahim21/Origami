import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DEMO_DATA } from "@/lib/demo";
import { exportRows, LiveWorkspace, workspaceProgram } from "./workspace";

it("renders the OpenUI comparison in best-first order with only verified fields", () => {
  const data = structuredClone(DEMO_DATA);
  data.idea.surface = 'root = Workspace("compare", "budget")';
  data.items[0].facts.interest = { ...data.items[0].facts.interest, confirmed: false, text: "unverified" };
  const html = renderToStaticMarkup(<LiveWorkspace data={data} />);
  expect(html).toContain("Sort results");
  expect(html.match(/(?:NIT Trichy|IIT Madras|BITS Pilani) · \w+(?=<)/g)).toEqual(["NIT Trichy · ECE","IIT Madras · Civil","BITS Pilani · CSE"]);
  expect(html).not.toContain("unverified");
});

it("keeps answers hidden and restricts old or unexpected programs to the catalog", () => {
  const data = structuredClone(DEMO_DATA);
  data.idea.kind = "learn";
  data.idea.surface = 'root = Workspace("compare", "budget")\ncall = Tool()';
  expect(workspaceProgram(data)).toEqual('root = Workspace("recall", "interest")');
  const html = renderToStaticMarkup(<LiveWorkspace data={data} />);
  expect(html).toContain("Reveal");
  expect(html).not.toContain("Sort results");
  expect(html).not.toContain("Branch interest");
});

it("exports just the selected row, neutralizes spreadsheet formulas and hides unknowns", () => {
  const row = structuredClone(DEMO_DATA.items[0]);
  row.name = "=SUM(A1)\tHello";
  row.facts.location.confirmed = false;
  expect(exportRows(DEMO_DATA, [row], true)).toBe("Item\tBranch interest\tBudget fit\n'=SUM(A1) Hello\t3/5\t4/5");
  expect(exportRows(DEMO_DATA, [row], false)).toBe("College finder\n• =SUM(A1) Hello\n  Branch interest — 3/5\n  Budget fit — 4/5");
});
