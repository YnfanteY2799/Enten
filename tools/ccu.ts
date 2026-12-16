/**
 * Cargo Check Updates — ncu for the Rust side (`src-tauri`).
 *
 * Uses `cargo upgrade` (cargo-edit) so version reqs in Cargo.toml move,
 * then `cargo update` so Cargo.lock matches (the bun-i step).
 *
 * Usage:
 *   bun run ccu              # dry-run, compatible bumps only
 *   bun run ccu -- -u        # apply compatible bumps + refresh lockfile
 *   bun run ccu -- -u -i     # also allow major/incompatible bumps
 *   bun tools/ccu.ts -u -i
 *
 * `windows` / `windows-sys` / `windows-future` are always excluded: they must
 * stay aligned with tauri/tao/librqbit (HWND type mismatch otherwise).
 */
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST = resolve(ROOT, "src-tauri", "Cargo.toml");
const CWD = resolve(ROOT, "src-tauri");

/** Must track tauri/librqbit — bumping alone breaks HWND / WinRT types. */
const EXCLUDE = ["windows", "windows-sys", "windows-future"] as const;

const args = process.argv.slice(2);
const apply = args.includes("-u") || args.includes("--upgrade");
const incompatible = args.includes("-i") || args.includes("--incompatible");
const passthrough = args.filter(
	(a) => a !== "-u" && a !== "--upgrade" && a !== "-i" && a !== "--incompatible",
);

function run(cmd: string, cmdArgs: Array<string>, opts: { cwd?: string } = {}): number {
	const result = spawnSync(cmd, cmdArgs, {
		cwd: opts.cwd ?? CWD,
		stdio: "inherit",
		shell: true,
		encoding: "utf8",
	});
	if (result.error) {
		console.error(result.error.message);
		return 1;
	}
	return result.status ?? 1;
}

function hasCargoUpgrade(): boolean {
	const result = spawnSync("cargo", ["upgrade", "--help"], {
		cwd: CWD,
		stdio: "pipe",
		shell: true,
		encoding: "utf8",
	});
	return result.status === 0;
}

if (!hasCargoUpgrade()) {
	console.log("Installing cargo-edit (provides `cargo upgrade`)…");
	// +stable so the project's rust-toolchain.toml does not pin the tool build.
	const install = run("cargo", ["+stable", "install", "cargo-edit", "--locked"], { cwd: ROOT });
	if (install !== 0) {
		console.error("Failed to install cargo-edit. Install manually: cargo install cargo-edit");
		process.exit(1);
	}
}

const upgradeArgs = ["upgrade", "--manifest-path", MANIFEST, ...passthrough];
for (const pkg of EXCLUDE) {
	upgradeArgs.push("--exclude", pkg);
}
if (incompatible) {
	upgradeArgs.push("--incompatible");
}
if (!apply) {
	upgradeArgs.push("--dry-run");
	const mode = incompatible ? "compatible + major" : "compatible only";
	console.log(`Dry-run (${mode}; pass -u to write, -i for majors). Excluding: ${EXCLUDE.join(", ")}\n`);
}

const upgradeStatus = run("cargo", upgradeArgs);
if (upgradeStatus !== 0) process.exit(upgradeStatus);

if (!apply) process.exit(0);

console.log("\nRefreshing Cargo.lock…");
process.exit(run("cargo", ["update"]));
