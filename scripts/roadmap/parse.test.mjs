import assert from "node:assert/strict";
import { test } from "node:test";
import {
	expandCriteriaRange,
	parseRoadmapFile,
	renderRoadmapMarkdown,
	summarize,
	validateRoadmap,
} from "./parse.mjs";

function table(rows) {
	return rows.map(([id, status, work, context]) => `| ${id} | ${status} | ${work} | ${context} |`).join("\n");
}

function build(fileText, phase = 1, file = "01-test.md") {
	const parsed = parseRoadmapFile(file, fileText, phase);
	return { packages: parsed.packages, criteria: parsed.criteria, linkFiles: [] };
}

const DONE_CONTEXT = "Bukti: commit abc1234 · tes lulus";

test("expandCriteriaRange membaca rentang dan satu ID", () => {
	assert.deepEqual(expandCriteriaRange("**X** · kriteria F01.1–F01.3"), ["F01.1", "F01.2", "F01.3"]);
	assert.deepEqual(expandCriteriaRange("kriteria P05.1"), ["P05.1"]);
	assert.equal(expandCriteriaRange("tanpa rentang"), null);
	assert.equal(expandCriteriaRange("kriteria F01.3–F01.1"), null);
	assert.equal(expandCriteriaRange("kriteria F01.1–F02.1"), null);
});

test("parseRoadmapFile membaca status dan centang", () => {
	const text = [
		table([["F01", "Lanjutan", "**Judul** · kriteria F01.1–F01.2", "konteks"]]),
		"",
		"## Kriteria selesai",
		"",
		"- **F01** · Judul",
		"  - [x] F01.1 pertama",
		"  - [ ] F01.2 kedua",
	].join("\n");
	const r = build(text);
	assert.equal(r.packages.length, 1);
	assert.equal(r.packages[0].status, "Lanjutan");
	assert.equal(r.criteria.length, 2);
	assert.equal(r.criteria[0].checked, true);
	assert.equal(r.criteria[1].checked, false);
});

test("validateRoadmap lolos untuk data yang benar", () => {
	const text = [
		table([["F01", "Selesai", "**Judul** · kriteria F01.1", DONE_CONTEXT]]),
		"## Kriteria selesai",
		"  - [x] F01.1 pertama",
	].join("\n");
	const { errors } = validateRoadmap(build(text));
	assert.deepEqual(errors, []);
});

test("Selesai dengan kriteria belum tercentang ditolak", () => {
	const text = [
		table([["F01", "Selesai", "**Judul** · kriteria F01.1–F01.2", DONE_CONTEXT]]),
		"## Kriteria selesai",
		"  - [x] F01.1 pertama",
		"  - [ ] F01.2 kedua",
	].join("\n");
	const { errors } = validateRoadmap(build(text));
	assert.ok(errors.some((e) => e.includes("belum tercentang: F01.2")));
});

test("Selesai tanpa commit ditolak", () => {
	const text = [
		table([["F01", "Selesai", "**Judul** · kriteria F01.1", "tes lulus saja"]]),
		"## Kriteria selesai",
		"  - [x] F01.1 pertama",
	].join("\n");
	const { errors } = validateRoadmap(build(text));
	assert.ok(errors.some((e) => e.includes("tanpa commit")));
});

test("status tidak dikenal dan ID duplikat ditolak", () => {
	const text = [
		table([
			["F01", "Mungkin", "**Judul** · kriteria F01.1", "x"],
			["F01", "Rencana", "**Judul** · kriteria F01.1", "x"],
		]),
		"## Kriteria selesai",
		"  - [ ] F01.1 pertama",
	].join("\n");
	const { errors } = validateRoadmap(build(text));
	assert.ok(errors.some((e) => e.includes('status "Mungkin" tidak dikenal')));
	assert.ok(errors.some((e) => e.includes("ID duplikat")));
});

test("kriteria di tabel harus sama dengan daftar", () => {
	const text = [
		table([["F01", "Rencana", "**Judul** · kriteria F01.1–F01.2", "x"]]),
		"## Kriteria selesai",
		"  - [ ] F01.1 pertama",
	].join("\n");
	const { errors } = validateRoadmap(build(text));
	assert.ok(errors.some((e) => e.includes("tidak sama dengan daftar")));
});

test("ID berada di fase yang salah ditolak", () => {
	const text = [
		table([["P01", "Rencana", "**Judul** · kriteria P01.1", "x"]]),
		"## Kriteria selesai",
		"  - [ ] P01.1 pertama",
	].join("\n");
	const { errors } = validateRoadmap(build(text, 1));
	assert.ok(errors.some((e) => e.includes("seharusnya berada di fase 2")));
});

test("renderRoadmapMarkdown memuat ringkasan dan baris ID", () => {
	const text = [
		table([["F01", "Lanjutan", "**Judul A** · kriteria F01.1–F01.2", "konteks"]]),
		"## Kriteria selesai",
		"  - [x] F01.1 a",
		"  - [ ] F01.2 b",
	].join("\n");
	const md = renderRoadmapMarkdown(build(text));
	assert.ok(md.includes("| Lanjutan | 1 |"));
	assert.ok(md.includes("Kriteria selesai: **1/2** (50%)."));
	assert.ok(md.includes("| [F01](docs/roadmap/01-test.md) | Lanjutan | Judul A | 1/2 |"));
});

test("summarize menghitung status dan kriteria per fase", () => {
	const text = [
		table([
			["F01", "Lanjutan", "**A** · kriteria F01.1–F01.2", "x"],
			["F02", "Rencana", "**B** · kriteria F02.1", "x"],
		]),
		"## Kriteria selesai",
		"  - [x] F01.1 a",
		"  - [ ] F01.2 b",
		"  - [ ] F02.1 c",
	].join("\n");
	const s = summarize(build(text));
	assert.equal(s.byStatus.Lanjutan, 1);
	assert.equal(s.byStatus.Rencana, 1);
	assert.equal(s.total, 3);
	assert.equal(s.totalDone, 1);
	assert.equal(s.phases[0].done, 1);
	assert.equal(s.phases[0].total, 3);
});
