// Membaca tabel ID dan daftar "Kriteria selesai" di docs/roadmap/*.md.
// Tabel fase adalah satu-satunya sumber status. Tidak ada berkas turunan.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const STATUSES = [
	"Rencana",
	"Lanjutan",
	"Periksa",
	"Aktif",
	"Terhambat",
	"Verifikasi",
	"Selesai",
	"Ditunda",
	"Dibatalkan",
];

export const CLOSED_STATUSES = ["Selesai", "Ditunda", "Dibatalkan"];

export const PHASE_NAMES = {
	1: "Fondasi",
	2: "F1 untuk pemula",
	3: "Sirkuit 3D",
	4: "Eksplorasi",
	5: "Pengujian dan arsitektur",
};

// Huruf awal ID menentukan fase: F=1, P=2, S=3, E=4, V=5.
const PHASE_BY_LETTER = { F: 1, P: 2, S: 3, E: 4, V: 5 };

const ROW_RE = /^\|\s*([FPSEV]\d{2})\s*\|/;
const CRITERION_RE = /^\s*-\s\[([ xX])\]\s+([FPSEV]\d{2}\.\d+)\s+(.*)$/;
const COMMIT_RE = /\b[0-9a-f]{7,40}\b/;

export function phaseOf(fileName) {
	if (fileName === "validasi.md") return 5;
	const m = /^(\d{2})-/.exec(fileName);
	return m ? Number(m[1]) : null;
}

// "kriteria F01.1–F01.3" → ["F01.1", "F01.2", "F01.3"]. Null jika tidak terbaca.
export function expandCriteriaRange(text) {
	const m = /kriteria\s+([FPSEV]\d{2})\.(\d+)(?:\s*[–-]\s*([FPSEV]\d{2})\.(\d+))?/.exec(text);
	if (!m) return null;
	const prefix = m[1];
	if (m[3] !== undefined && m[3] !== prefix) return null;
	const from = Number(m[2]);
	const to = m[4] !== undefined ? Number(m[4]) : from;
	if (to < from) return null;
	const ids = [];
	for (let n = from; n <= to; n++) ids.push(`${prefix}.${n}`);
	return ids;
}

export function parseRoadmapFile(file, text, phase) {
	const packages = [];
	const criteria = [];
	let inCriteria = false;
	text.split(/\r?\n/).forEach((line, index) => {
		const lineNo = index + 1;
		if (/^## /.test(line)) inCriteria = /^## Kriteria selesai\s*$/.test(line);

		const crit = CRITERION_RE.exec(line);
		if (inCriteria && crit) {
			criteria.push({
				id: crit[2],
				pkg: crit[2].slice(0, 3),
				checked: crit[1] !== " ",
				text: crit[3].trim(),
				file,
				line: lineNo,
			});
			return;
		}

		if (ROW_RE.test(line)) {
			const cells = line.split("|").slice(1, -1).map((c) => c.trim());
			packages.push({
				id: cells[0],
				status: cells[1] ?? "",
				work: cells[2] ?? "",
				context: cells[3] ?? "",
				phase,
				declared: expandCriteriaRange(cells[2] ?? ""),
				cellCount: cells.length,
				file,
				line: lineNo,
			});
		}
	});
	return { packages, criteria };
}

export function loadRoadmap(dir) {
	const packages = [];
	const criteria = [];
	const linkFiles = [];
	for (const file of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
		const abs = join(dir, file);
		const text = readFileSync(abs, "utf8");
		linkFiles.push({ abs, text });
		const phase = phaseOf(file);
		if (phase === null) continue;
		const parsed = parseRoadmapFile(file, text, phase);
		packages.push(...parsed.packages);
		criteria.push(...parsed.criteria);
	}
	return { packages, criteria, linkFiles };
}

function brokenLinks({ abs, text }) {
	const errors = [];
	for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
		const target = m[1];
		if (/^(https?:|mailto:|#)/.test(target)) continue;
		const path = target.split("#")[0];
		if (!path) continue;
		if (!existsSync(resolve(dirname(abs), path))) {
			errors.push(`${abs}: tautan rusak ke "${target}"`);
		}
	}
	return errors;
}

export function validateRoadmap(roadmap) {
	const errors = [];
	const warnings = [];
	const seen = new Map();
	const criteriaIds = new Set();

	for (const c of roadmap.criteria) {
		const where = `${c.file}:${c.line} ${c.id}`;
		if (criteriaIds.has(c.id)) errors.push(`${where}: ID kriteria duplikat`);
		criteriaIds.add(c.id);
	}

	for (const p of roadmap.packages) {
		const where = `${p.file}:${p.line} ${p.id}`;
		if (seen.has(p.id)) {
			errors.push(`${where}: ID duplikat (juga di ${seen.get(p.id)})`);
		} else {
			seen.set(p.id, p.file);
		}
		if (p.cellCount !== 4) errors.push(`${where}: baris tabel harus punya 4 kolom`);
		if (!STATUSES.includes(p.status)) {
			errors.push(`${where}: status "${p.status}" tidak dikenal`);
		}
		if (PHASE_BY_LETTER[p.id[0]] !== p.phase) {
			errors.push(`${where}: ID ${p.id[0]} seharusnya berada di fase ${PHASE_BY_LETTER[p.id[0]]}`);
		}
		if (p.declared === null) {
			errors.push(`${where}: rentang kriteria tidak terbaca di kolom pekerjaan`);
		}

		const own = roadmap.criteria.filter((c) => c.pkg === p.id);
		if (p.declared) {
			const listed = own.map((c) => c.id);
			const same =
				listed.length === p.declared.length && p.declared.every((id) => listed.includes(id));
			if (!same) {
				errors.push(
					`${where}: kriteria di tabel (${p.declared.join(", ")}) tidak sama dengan daftar "Kriteria selesai" (${listed.join(", ") || "kosong"})`,
				);
			}
		}

		const open = own.filter((c) => !c.checked).map((c) => c.id);
		if (p.status === "Selesai") {
			if (open.length) errors.push(`${where}: Selesai tapi kriteria belum tercentang: ${open.join(", ")}`);
			if (!COMMIT_RE.test(p.context)) {
				errors.push(`${where}: Selesai tanpa commit di kolom konteks (tulis hash commit)`);
			}
		} else if (own.length && open.length === 0 && !CLOSED_STATUSES.includes(p.status)) {
			warnings.push(`${where}: semua kriteria tercentang, pertimbangkan status Selesai jika sudah digabung ke main`);
		}
	}

	for (const c of roadmap.criteria) {
		if (!seen.has(c.pkg)) {
			errors.push(`${c.file}:${c.line} ${c.id}: kriteria tanpa baris di tabel fase`);
		}
	}

	for (const file of roadmap.linkFiles) errors.push(...brokenLinks(file));

	return { errors, warnings };
}

// Judul singkat dari kolom pekerjaan: "**Biggest climb** · kriteria …" → "Biggest climb".
export function packageTitle(pkg) {
	return pkg.work.replace(/\*\*/g, "").split(" · ")[0].trim();
}

// Isi ROADMAP.md (dibuat oleh `pnpm roadmap:sync`). Tanpa konteks, karena tautannya relatif ke docs/roadmap.
export function renderRoadmapMarkdown(roadmap) {
	const s = summarize(roadmap);
	const pct = s.total ? Math.round((s.totalDone / s.total) * 100) : 0;
	const lines = [
		"# Roadmap Slipstream",
		"",
		"> Dibuat oleh `pnpm roadmap:sync` dari tabel di [docs/roadmap](docs/roadmap/README.md). Jangan edit berkas ini dengan tangan.",
		"",
		"## Ringkasan",
		"",
		"| Status | Jumlah |",
		"|---|---:|",
		...Object.entries(s.byStatus)
			.filter(([, n]) => n > 0)
			.map(([status, n]) => `| ${status} | ${n} |`),
		"",
		`Kriteria selesai: **${s.totalDone}/${s.total}** (${pct}%).`,
		"",
		"## Fase",
		"",
		"| Fase | ID | Kriteria selesai |",
		"|---|---:|---:|",
	];
	for (const ph of s.phases) {
		const file = roadmap.packages.find((p) => p.phase === ph.phase)?.file;
		const label = file ? `[${ph.phase} · ${ph.name}](docs/roadmap/${file})` : `${ph.phase} · ${ph.name}`;
		lines.push(`| ${label} | ${ph.packages} | ${ph.done}/${ph.total} |`);
	}
	for (const ph of s.phases) {
		if (ph.packages === 0) continue;
		lines.push("", `## ${ph.phase} · ${ph.name}`, "", "| ID | Status | Pekerjaan | Kriteria |", "|---|---|---|---:|");
		for (const p of roadmap.packages.filter((x) => x.phase === ph.phase)) {
			const own = roadmap.criteria.filter((c) => c.pkg === p.id);
			const done = own.filter((c) => c.checked).length;
			lines.push(
				`| [${p.id}](docs/roadmap/${p.file}) | ${p.status} | ${packageTitle(p)} | ${done}/${own.length} |`,
			);
		}
	}
	return `${lines.join("\n")}\n`;
}

export function summarize(roadmap) {
	const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
	for (const p of roadmap.packages) {
		if (p.status in byStatus) byStatus[p.status] += 1;
	}
	const phases = Object.keys(PHASE_NAMES).map((key) => {
		const phase = Number(key);
		const pkgs = roadmap.packages.filter((p) => p.phase === phase);
		const ids = new Set(pkgs.map((p) => p.id));
		const crit = roadmap.criteria.filter((c) => ids.has(c.pkg));
		return {
			phase,
			name: PHASE_NAMES[phase],
			packages: pkgs.length,
			done: crit.filter((c) => c.checked).length,
			total: crit.length,
		};
	});
	const total = roadmap.criteria.length;
	const totalDone = roadmap.criteria.filter((c) => c.checked).length;
	return { byStatus, phases, total, totalDone };
}
