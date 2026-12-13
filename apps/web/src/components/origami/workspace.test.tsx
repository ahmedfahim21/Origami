import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DEMO_DATA } from "@/lib/demo";
import { comparisonScale } from "@origami/core";
import { resolveEvidence } from "./evidence";
import { Building } from "./building";
import { exportRows, LiveWorkspace, workspaceProgram } from "./workspace";

it("renders the OpenUI comparison in best-first order with only verified fields", () => {
  const data = structuredClone(DEMO_DATA);
  data.idea.surface = 'root = Workspace("compare", "budget")';
  data.items[0].facts.interest = { ...data.items[0].facts.interest, confirmed: false, text: "unverified" };
  const html = renderToStaticMarkup(<LiveWorkspace data={data} />);
  expect(html).toContain("Sort results");
  expect(html.match(/role="meter"/g)).toHaveLength(3);
  expect(html).toContain('aria-label="Budget fit for NIT Trichy · ECE" aria-valuenow="5" aria-valuemin="0" aria-valuemax="5" aria-valuetext="5/5"');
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

it("keeps zero-based comparisons honest for Indian grouping, missing and mixed units", () => {
  const rows = structuredClone(DEMO_DATA.items);
  const values = [0, 105000, 35000];
  rows.forEach((row, index) => Object.assign(row.facts.budget, { text: "₹" + values[index]!.toLocaleString("en-IN"), num: values[index] }));
  expect(comparisonScale(rows, "budget")).toEqual({ maximum: 105000, values: new Map(rows.map((row,i) => [row.id, values[i]])) });
  rows[1].facts.budget.text = "$105,000";
  expect(comparisonScale(rows, "budget")).toBeNull();
  rows[1].facts.budget.confirmed = false;
  expect(comparisonScale(rows, "budget")).toEqual({ maximum: 35000, values: new Map([[rows[0].id,0],[rows[2].id,35000]]) });
  rows[0].facts.budget.confirmed = false;
  expect(comparisonScale(rows, "budget")).toBeNull();
});

it("resolves the verified line from the contributing source and rejects altered iframe claims", () => {
  const data = structuredClone(DEMO_DATA);
  const row = data.items[0];
  row.facts.interest = { ...row.facts.interest, blockIds: ["t1.2"], quote: "Preference 3/5" };
  const source = { url: data.tabs[1].url, value: "3/5", quote: "Preference 3/5" };
  expect(resolveEvidence(data, source)).toEqual({ ...source, confirmed: true, title: data.tabs[1].title });
  expect(resolveEvidence(data, { ...source, quote: "different" })).toBeUndefined();
  expect(resolveEvidence(data, { ...source, url: data.tabs[0].url })).toBeUndefined();
  expect(renderToStaticMarkup(<LiveWorkspace data={data} />)).toContain('aria-label="Show source for 3/5"');
});

it("shows real writing progress and one clickable title for duplicate study inputs", () => {
  const data = structuredClone(DEMO_DATA);
  data.idea.kind = "plan";
  delete data.idea.surface;
  const row = data.items[0]!;
  row.name = "Design a queue";
  row.facts.interest.text = row.facts.budget.text = row.name;
  const html = renderToStaticMarkup(<Building title="Study" stage="Writing the app" sources={[{ id: "t1", label: "Notes", state: "done" }]} preview={data} lines={62} />);
  expect(html).toContain("62 lines written");
  expect(html).toContain('aria-label="Show source for Design a queue"');
  expect(html.match(/>Design a queue</g)).toHaveLength(1);
});

it("renders only the available study days, keeps the last week short, and distinguishes study progress from build progress", () => {
  const data = structuredClone(DEMO_DATA);
  data.idea.kind = "plan";
  const study = { total: 10, value: { day: 8, checked: ["8:0:" + data.items[0].id], pace: 80 },
    days: Array.from({ length: 8 }, () => [[data.items[0].id, "Sketch the design", 30] as [string, string, number]]), onChange: () => {} };
  const html = renderToStaticMarkup(<Building study={study} title="Study" stage="Planning your days" preview={data} sources={[]} />);
  expect(html).toContain("8 of 10 days ready");
  expect(html).toContain('aria-checked="true"');
  expect(html).toContain("24 min suggested");
  expect(html).toContain('aria-label="Day 8, complete"');
  expect(html).toMatch(/disabled="" aria-label="Day 9, upcoming"/);
  expect(html).not.toContain('aria-label="Day 11');
  expect(html).not.toContain("lines written");
});

it("keeps build activity visible through save and never fills an unknown progress bar", () => {
  const render = (stage: string) => renderToStaticMarkup(<Building title="Choices" stage={stage}
    sources={[]} preview={DEMO_DATA} onStop={() => {}} />);
  const writing = render("Writing the app");
  expect(writing).toContain("Building your comparison");
  expect(writing).toContain("Preview available");
  expect(writing).toContain("sticky top-0");
  expect(writing).toContain("Stop building");
  expect(writing).toMatch(/role="progressbar"[^>]*aria-label="Building your comparison"[^>]*><div class="build-sweep/);
  const saving = render("Saving");
  expect(saving).toContain("Saving to your library");
  expect(saving).not.toContain("Stop building");
  const paused = render("Paused");
  expect(paused).toContain("Build paused");
  expect(paused).not.toContain("build-sweep");
  expect(paused).not.toContain("animate-spin");
});

it("opens just the matched field with verified evidence and explicit gaps", () => {
  const data = structuredClone(DEMO_DATA);
  Object.assign(data.items[0]!.facts.budget, { confirmed: false, text: "private estimate" });
  const html = renderToStaticMarkup(<LiveWorkspace data={data} focusField="budget" />);
  expect(html).toContain("2 of 3 verified");
  expect(html).toContain("Unknown");
  expect(html).toContain('aria-label="Show source for 5/5"');
  expect(html).not.toMatch(/private estimate|Branch interest|Sort results/);
  expect(renderToStaticMarkup(<LiveWorkspace data={data} focusField="removed" />)).toBe(
    renderToStaticMarkup(<LiveWorkspace data={data} />));
});
