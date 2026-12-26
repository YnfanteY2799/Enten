import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { sourcesInstallPackage, sourcesReadFile, sourcesSetEnabled, type InstallEntry, type InstallPreview } from "@/api/Sources/index.ts";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn, ipcMessage } from "@/utils/functions/helpers.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { showToast } from "@/stores/undoStore.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Chip from "@/components/ui/Chip.tsx";
import { useEffect, useState, type ReactNode } from "react";

import type { Mode } from "@/types/common.ts";

type InstallFileDialogProps = {
	/** The picked or dropped file; `null` keeps the sheet closed. */
	path: string | null;
	/** Which of several dropped files this is (1-based). Shown only when there is more than one. */
	position?: { at: number; of: number };
	mode: Mode;
	onOpenChange: (open: boolean) => void;
	/** Runs once the install has run (after its undo toast). */
	onInstalled: () => void;
};

type Loaded = { preview: InstallPreview; picked: ReadonlySet<string> };

/** The error's plain message, and the technical reason under *Details* when the backend gave one. */
function readError(cause: unknown, fallback: string): { message: string; reason: string | null } {
	const details = (cause as { details?: { reason?: unknown } } | null)?.details;
	return { message: ipcMessage(cause, fallback), reason: typeof details?.reason === "string" ? details.reason : null };
}

/**
 * Install from a file (§4a, M03 task 12): *Look before you install*. Reads the file (`sources_read_file`, no network),
 * shows what it is, who signed it, each source with what it may reach, and installs the ticked ones.
 *
 * Why: every way in (Add → *From a file…*, a file dropped on the page) ends in this one sheet, like `enten-package.md` §5.
 * Unsigned files need their own tick; an unsigned repository index starts with nothing ticked. The install waits for its
 * undo toast like Remove, so Undo means nothing was installed.
 *
 * @example
 * ```tsx
 * <InstallFileDialog path={installPath} mode={mode} onOpenChange={(open) => !open && setInstallPath(null)} onInstalled={refresh} />
 * ```
 */
export default function InstallFileDialog({ path, position, mode, onOpenChange, onInstalled }: InstallFileDialogProps): ReactNode {
	// State
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [error, setError] = useState<{ message: string; reason: string | null } | null>(null);
	const [trusted, setTrusted] = useState<boolean>(false);
	const [useNow, setUseNow] = useState<boolean>(true);

	// Hooks
	const t = useT();
	const { setMode } = useLayout();

	// Constants
	const open = path !== null;
	const preview = loaded?.preview ?? null;
	const unsigned = preview?.warnings.includes("unsigned") ?? false;
	const picked = loaded?.picked ?? new Set<string>();
	const count = picked.size;
	const otherMode: Mode = mode === "anime" ? "manga" : "anime";
	const allOther = preview !== null && preview.entries.length > 0 && preview.entries.every((entry) => entry.mode === otherMode);
	const canInstall = count > 0 && (!unsigned || trusted);
	const several = position !== undefined && position.of > 1;
	/** Another file waits after this one: closing moves on to it, so *Cancel* reads *Skip*. */
	const moreAfter = several && position.at < position.of;

	// Effects — read once per file.
	useEffect(() => {
		if (path === null) return;
		let live = true;
		sourcesReadFile(path).then(
			(next) => {
				if (!live) return;
				// An unsigned index starts with nothing ticked (`enten-package.md` §5); everything else with what can install.
				const start = next.kind === "index" && !next.signed ? [] : next.entries.filter((entry) => entry.blocked === null).map((entry) => entry.id);
				setLoaded({ preview: next, picked: new Set(start) });
			},
			(cause: unknown) => {
				if (live) setError(readError(cause, t("sources.file.readError")));
			},
		);
		return (): void => {
			live = false;
		};
	}, [path, t]);

	// Functions
	function toggle(id: string): void {
		setLoaded((prev) => {
			if (!prev) return prev;
			const next = new Set(prev.picked);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return { ...prev, picked: next };
		});
	}

	function kindLine(next: InstallPreview): string {
		const n = next.entries.length;
		switch (next.kind) {
			case "package":
				return t("sources.file.kind.package", { count: n });
			case "manifest":
				return t("sources.file.kind.manifest");
			case "list":
				return t("sources.file.kind.list", { count: n });
			case "index":
				return t("sources.file.kind.index", { count: n, name: next.name ?? "" });
		}
	}

	function install(): void {
		if (path === null || !canInstall) return;
		const ids = [...picked];
		showToast({
			key: `install-file-${path}`,
			text: t("sources.file.installing", { count: ids.length }),
			// Nothing has run yet: Undo only drops the toast.
			undo: () => {},
			commit: async () => {
				try {
					const sources = await sourcesInstallPackage(path, ids, unsigned && trusted);
					if (!useNow) await Promise.allSettled(sources.map((source) => sourcesSetEnabled(source.id, false)));
					showToast({ key: `install-file-done-${path}`, tone: "done", text: t("sources.file.installed", { count: sources.length }) });
				} catch (cause) {
					showToast({ key: `install-file-done-${path}`, tone: "error", text: ipcMessage(cause, t("sources.file.installError")) });
				} finally {
					onInstalled();
				}
			},
		});
		onOpenChange(false);
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				animation="lift"
				backdrop="blur"
				showCloseButton
				onOpenChange={onOpenChange}
				className="flex max-h-[min(90dvh,720px)] flex-col"
			>
				<Header>
					<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
						<Title className="font-heading text-[24px] font-bold tracking-tight">{t("sources.file.title")}</Title>
						{several && (
							<span className="text-[13px] font-medium text-muted-foreground tabular-nums" data-test="install-file-position">
								{t("sources.file.position", { at: position.at, of: position.of })}
							</span>
						)}
					</div>
					<Description className="text-[13.5px] text-muted-foreground">
						{preview ? kindLine(preview) : error ? t("sources.file.notOurs") : t("sources.file.reading")}
					</Description>
				</Header>

				<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pt-1" data-test="install-file">
					{error && (
						<div className="rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-[13.5px]">
							<p className="font-medium text-foreground">{error.message}</p>
							{error.reason && (
								<details className="mt-1.5 text-[12.5px] text-muted-foreground">
									<summary className="cursor-pointer">{t("sources.file.details")}</summary>
									<p className="mt-1 font-mono text-[11.5px] break-words">{error.reason}</p>
								</details>
							)}
						</div>
					)}

					{preview && <SignerNote preview={preview} trusted={trusted} onTrustedChange={setTrusted} />}

					{preview?.warnings.includes("dropped_index") && (
						<p className="rounded-2xl border border-border/70 bg-foreground/[0.025] px-4 py-3 text-[13px] text-foreground/85">
							{t("sources.file.droppedIndex")}
						</p>
					)}

					{allOther && (
						<div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-foreground/[0.025] px-4 py-3">
							<p className="text-[13px] text-foreground/85">{t("sources.file.otherMode", { mode: otherMode })}</p>
							<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={(): void => setMode(otherMode)}>
								{t("sources.file.switchMode", { mode: otherMode })}
							</Button>
						</div>
					)}

					{preview && preview.entries.length > 0 && (
						<ul className="divide-y divide-border/60 rounded-2xl border border-border/60">
							{preview.entries.map((entry) => (
								<EntryRow key={entry.id} entry={entry} checked={picked.has(entry.id)} onToggle={(): void => toggle(entry.id)} />
							))}
						</ul>
					)}
				</div>

				{preview && preview.entries.some((entry) => entry.blocked === null) && (
					<div className="pt-3">
						<Checkbox checked={useNow} label={t("sources.file.useNow")} onCheckedChange={(next): void => setUseNow(next === true)} />
					</div>
				)}

				<Footer className="justify-end gap-2">
					<Button type="button" variant="ghost" className="rounded-full" onClick={(): void => onOpenChange(false)}>
						{moreAfter ? t("sources.file.skip") : t("sources.file.cancel")}
					</Button>
					{preview && (
						<Button type="button" className="rounded-full" disabled={!canInstall} onClick={install}>
							{t("sources.file.install", { count })}
						</Button>
					)}
				</Footer>
			</Content>
		</Dialog>
	);
}

type SignerNoteProps = { preview: InstallPreview; trusted: boolean; onTrustedChange: (next: boolean) => void };

/** Who stands behind the file: a key, nobody, or (for a shared list) no code at all. */
function SignerNote({ preview, trusted, onTrustedChange }: SignerNoteProps): ReactNode {
	// Hooks
	const t = useT();

	if (preview.kind === "list") return <p className="text-[13px] text-muted-foreground">{t("sources.file.listNote")}</p>;
	if (preview.signed) {
		return (
			<p className="flex items-center gap-2 text-[13px] text-foreground/85">
				<span aria-hidden className="size-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
				{t("sources.file.signed", { key: preview.signer ?? "" })}
			</p>
		);
	}
	return (
		<div className="rounded-2xl border border-amber-600/45 bg-amber-500/[0.07] px-4 py-3" data-test="install-unsigned">
			<p className="text-[13.5px] font-semibold text-foreground">{t("sources.file.unsigned")}</p>
			<p className="mt-0.5 text-[13px] text-foreground/80">{t("sources.file.unsignedHint")}</p>
			<div className="mt-2.5">
				<Checkbox checked={trusted} label={t("sources.file.trust")} onCheckedChange={(next): void => onTrustedChange(next === true)} />
			</div>
		</div>
	);
}

type EntryRowProps = { entry: InstallEntry; checked: boolean; onToggle: () => void };

function EntryRow({ entry, checked, onToggle }: EntryRowProps): ReactNode {
	// Hooks
	const t = useT();
	const { hide18 } = useSettingsSlice("security").value;

	// Constants
	const blocked = entry.blocked !== null;
	const facts = [
		entry.mode === "both" ? t("sources.file.mode.both") : entry.mode === "manga" ? t("sources.file.mode.manga") : t("sources.file.mode.anime"),
		entry.lang,
		entry.tier === 2 ? t("sources.file.tier2") : t("sources.file.tier1"),
		entry.version ? `v${entry.version}` : null,
	].filter(Boolean);

	return (
		<li className={cn("flex flex-col gap-1.5 px-4 py-3", blocked && "opacity-70")}>
			<div className="flex items-center gap-3">
				<Checkbox checked={checked && !blocked} disabled={blocked} label={entry.name || entry.id} onCheckedChange={onToggle} />
				<div className="ms-auto flex shrink-0 gap-1.5">
					{entry.nsfw && <Chip className="bg-foreground/6 text-foreground/75">18+</Chip>}
					{entry.installed && (
						<Chip className="bg-foreground/6 text-foreground/75">
							{entry.installedVersion ? t("sources.file.update", { version: entry.installedVersion }) : t("sources.file.here")}
						</Chip>
					)}
				</div>
			</div>
			<p className="ps-7 text-[12.5px] text-muted-foreground">{facts.join(" · ")}</p>
			{entry.hosts.length > 0 && (
				<p className="ps-7 text-[12.5px] break-words text-foreground/80">{t("sources.file.hosts", { hosts: entry.hosts.join(", ") })}</p>
			)}
			{entry.nsfw && !blocked && (
				<p className="ps-7 text-[12.5px] text-amber-700 dark:text-amber-400">{t(hide18 ? "sources.available.hide18" : "sources.available.notAllowed")}</p>
			)}
			{blocked && <p className="ps-7 text-[12.5px] font-medium text-amber-700 dark:text-amber-400">{t(`sources.file.blocked.${entry.blocked}`)}</p>}
		</li>
	);
}
