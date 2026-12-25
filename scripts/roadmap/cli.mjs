#!/usr/bin/env node
// Perintah roadmap: ringkasan, check, show <ID>, next.
// Sumber: tabel di docs/roadmap/*.md. Jalankan lewat pnpm (lihat package.json).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	CLOSED_STATUSES,
	loadRoadmap,
	packageTitle,
	renderRoadmapMarkdown,
	summarize,
	validateRoadmap,
} from "./parse.mjs";

const dir = fileURLToPath(new URL("../../docs/roadmap", import.meta.url));
const rootFile = fileURLToPath(new URL("../../ROADMAP.md", import.meta.url));
const [command = "summary", arg] = process.argv.slice(2);

function printSummary(roadmap) {
	const s = summarize(roadmap);
	const openCount = roadmap.packages.filter((p) => !CLOSED_STATUSES.includes(p.status)).length;
	console.log(`Roadmap Slipstream: ${roadmap.packages.length} ID (${openCount} terbuka)\n`);
	console.log("Status");
	for (const [status, n] of Object.entries(s.byStatus)) {
		if (n === 0) continue;
		console.log(`  ${status.padEnd(12)} ${String(n).padStart(2)}`);
	}
	console.log("\nFase (bar = kriteria selesai)");
	for (const ph of s.phases) {
		const width = 10;
		const filled = ph.total ? Math.round((ph.done / ph.total) * width) : 0;
		const bar = "█".repeat(filled) + "░".repeat(width - filled);
		console.log(
			`  ${ph.phase}. ${ph.name.padEnd(26)} [${bar}] ${ph.done}/${ph.total} · ${ph.packages} ID`,
		);
	}
	const pct = s.total ? Math.round((s.totalDone / s.total) * 100) : 0;
	console.log(`\nTotal kriteria: ${s.totalDone}/${s.total} (${pct}%)`);
}

function printCheck(roadmap) {
	const { errors, warnings } = validateRoadmap(roadmap);
	const expected = renderRoadmapMarkdown(roadmap);
	const current = existsSync(rootFile) ? readFileSync(rootFile, "utf8") : null;
	if (current !== expected) {
		errors.push("ROADMAP.md tidak sesuai dengan tabel. Jalankan pnpm roadmap:sync.");
	}
	for (const w of warnings) console.log(`PERINGATAN: ${w}`);
	for (const e of errors) console.log(`GAGAL: ${e}`);
	if (errors.length) {
		console.log(`\n${errors.length} kesalahan. Perbaiki sebelum menyimpan.`);
		process.exitCode = 1;
		return;
	}
	console.log(
		`OK: ${roadmap.packages.length} ID, ${roadmap.criteria.length} kriteria, ${roadmap.linkFiles.length} berkas dicek. Tautan tidak rusak.`,
	);
}

function findPackage(roadmap, id) {
	const pkg = roadmap.packages.find((p) => p.id === id.toUpperCase());
	if (!pkg) {
		console.error(`ID "${id}" tidak ada di tabel fase.`);
		process.exitCode = 1;
	}
	return pkg;
}

function printShow(roadmap, id) {
	if (!id) return usage();
	const pkg = findPackage(roadmap, id);
	if (!pkg) return;
	const own = roadmap.criteria.filter((c) => c.pkg === pkg.id);
	const done = own.filter((c) => c.checked).length;
	console.log(`${pkg.id} · ${packageTitle(pkg)}`);
	console.log(`Status   : ${pkg.status}`);
	console.log(`Kriteria : ${done}/${own.length}`);
	console.log(`Konteks  : ${pkg.context}`);
	console.log(`Sumber   : docs/roadmap/${pkg.file}:${pkg.line}\n`);
	for (const c of own) {
		console.log(`  [${c.checked ? "x" : " "}] ${c.id} ${c.text}`);
	}
}

function printNext(roadmap) {
	const open = roadmap.packages
		.filter((p) => !CLOSED_STATUSES.includes(p.status))
		.sort((a, b) => a.phase - b.phase || a.id.localeCompare(b.id));
	if (!open.length) {
		console.log("Semua ID sudah Selesai, Ditunda, atau Dibatalkan.");
		return;
	}
	console.log("ID terbuka, diurutkan per fase (5 teratas):\n");
	for (const p of open.slice(0, 5)) {
		const own = roadmap.criteria.filter((c) => c.pkg === p.id);
		const done = own.filter((c) => c.checked).length;
		console.log(`  ${p.id} [${p.status}] ${packageTitle(p)} · ${done}/${own.length}`);
	}
}

function usage() {
	console.log(`Pemakaian:
  pnpm roadmap              ringkasan per status dan fase
  pnpm roadmap:check        validasi tabel, kriteria, tautan, dan ROADMAP.md
  pnpm roadmap:sync        tulis ulang ROADMAP.md dari tabel
  pnpm roadmap:show F03     detail satu ID
  pnpm roadmap:next         ID terbuka berikutnya`);
	process.exitCode = 1;
}

const roadmap = loadRoadmap(dir);
switch (command) {
	case "summary":
		printSummary(roadmap);
		break;
	case "check":
		printCheck(roadmap);
		break;
	case "sync":
		writeFileSync(rootFile, renderRoadmapMarkdown(roadmap));
		console.log("ROADMAP.md ditulis ulang dari tabel di docs/roadmap/.");
		break;
	case "show":
		printShow(roadmap, arg);
		break;
	case "next":
		printNext(roadmap);
		break;
	default:
		usage();
}
