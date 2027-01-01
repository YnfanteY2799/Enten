import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { sourcesInstallPackage, sourcesReadFile, sourcesSetEnabled, type InstallPreview } from "@/api/Sources/index.ts";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { showToast } from "@/stores/undoStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useState, type ReactNode } from "react";
import InstallPreviewBody from "./InstallPreviewBody.tsx";

import type { Mode } from "@/types/common.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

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

type ReadError = { message: string; reason: string | null };

/** The error's plain message, and the technical reason under *Details* when the backend gave one. */
function readError(cause: unknown, fallback: string): ReadError {
	const details = (cause as { details?: { reason?: unknown } } | null)?.details;
	return { message: ipcMessage(cause, fallback), reason: typeof details?.reason === "string" ? details.reason : null };
}

function kindLine(next: InstallPreview, t: IntlState["t"]): string {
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

/** The file cannot be used, and why. */
function ReadProblem({ error }: { error: ReadError }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-[13.5px]">
			<p className="font-medium text-foreground">{error.message}</p>
			{error.reason && (
				<details className="mt-1.5 text-[12.5px] text-muted-foreground">
					<summary className="cursor-pointer">{t("sources.file.details")}</summary>
					<p className="mt-1 font-mono text-[11.5px] break-words">{error.reason}</p>
				</details>
			)}
		</div>
	);
}

/** Which of several dropped files it is. Nothing for the only one. */
function FilePlace({ position }: Pick<InstallFileDialogProps, "position">): ReactNode {
	// Hooks
	const t = useT();

	if (position === undefined || position.of < 2) return null;
	return (
		<span className="text-[13px] font-medium text-muted-foreground tabular-nums" data-test="install-file-position">
			{t("sources.file.position", { at: position.at, of: position.of })}
		</span>
	);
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
	const [error, setError] = useState<ReadError | null>(null);
	const [trusted, setTrusted] = useState<boolean>(false);
	const [useNow, setUseNow] = useState<boolean>(true);

	// Hooks
	const t = useT();

	// Constants
	const open = path !== null;
	const preview = loaded?.preview ?? null;
	const unsigned = preview?.warnings.includes("unsigned") ?? false;
	const picked = loaded?.picked ?? new Set<string>();
	const count = picked.size;
	const canInstall = count > 0 && (!unsigned || trusted);
	/** Another file waits after this one: closing moves on to it, so *Cancel* reads *Skip*. */
	const moreAfter = position !== undefined && position.at < position.of;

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
						<FilePlace position={position} />
					</div>
					<Description className="text-[13.5px] text-muted-foreground">
						{preview ? kindLine(preview, t) : t(error ? "sources.file.notOurs" : "sources.file.reading")}
					</Description>
				</Header>

				<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pt-1" data-test="install-file">
					{error && <ReadProblem error={error} />}

					{preview && <InstallPreviewBody preview={preview} mode={mode} trusted={trusted} picked={picked} onToggle={toggle} onTrustedChange={setTrusted} />}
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
