/**
 * Puts libmpv where Enten looks for it: one fixed build, checked before it is unpacked. Run it with `bun run fetch-mpv`.
 *
 * Give the path of a copy you already have to skip the download: `bun run fetch-mpv path/to/file.7z`.
 */
import { copyFile, mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TAG = "2026-12-28-ec8b33a694";
const NAME = "mpv-dev-lgpl-x86_64-20261228-git-ec8b33a694.7z";
const SHA256 = "4cca8ed32be9eafc1228598416f5f3826aa14dabca00c9bf6d05da16b3d62423";
const URL = `https://github.com/zhongfly/mpv-winbuild/releases/download/${TAG}/${NAME}`;
const DLL = "libmpv-2.dll";
const FOLDER = join(import.meta.dir, "..", "src-tauri", "libs", "mpv");

async function packed(): Promise<Uint8Array> {
	const own = process.argv[2];
	if (own) return new Uint8Array(await Bun.file(own).arrayBuffer());
	console.log(`Downloading ${URL}`);
	const answer = await fetch(URL);
	if (!answer.ok) throw new Error(`The download failed: ${answer.status}. That project deletes old releases; see src-tauri/libs/mpv/README.md`);
	return new Uint8Array(await answer.arrayBuffer());
}

if (process.platform !== "win32") {
	console.log("Enten's own player is only for Windows so far. Nothing to do.");
	process.exit(0);
}

const bytes = await packed();
const found = createHash("sha256").update(bytes).digest("hex");
if (found !== SHA256) throw new Error(`This is not the build that was picked. SHA-256: ${found}`);

const work = await mkdtemp(join(tmpdir(), "enten-mpv-"));
try {
	await Bun.write(join(work, "mpv.7z"), bytes);
	// The tar of Windows reads 7z. The one of Git Bash does not.
	const tar = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "tar.exe");
	const run = Bun.spawnSync([tar, "-xf", "mpv.7z", DLL], { cwd: work, stderr: "inherit" });
	if (run.exitCode !== 0) throw new Error("Unpacking failed");
	await mkdir(FOLDER, { recursive: true });
	// Written beside it first: a copy that stops halfway is never taken for the library.
	await copyFile(join(work, DLL), join(FOLDER, `${DLL}.part`));
	await rename(join(FOLDER, `${DLL}.part`), join(FOLDER, DLL));
	const size = (await stat(join(FOLDER, DLL))).size;
	console.log(`${DLL} is in src-tauri/libs/mpv (${Math.round(size / 1e6)} MB)`);
} finally {
	await rm(work, { recursive: true, force: true });
}
