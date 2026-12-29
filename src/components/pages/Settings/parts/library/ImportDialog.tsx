import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { LIBRARY_KEY, libraryImport } from "@/api/Library/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn, ipcMessage } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";

import type { PickedList } from "./ListImportRow.tsx";

type Way = "keep" | "replace";

const WAYS: ReadonlyArray<Way> = ["keep", "replace"];

/** Names, and how many more there are. */
function Left({ title, names }: { title: string; names: ReadonlyArray<string> }): ReactNode {
	if (names.length === 0) return null;
	return (
		<details className="rounded-[14px] border border-border/60 px-4 py-3 text-[13px]">
			<summary className={cn(FOCUS_RING, "cursor-pointer rounded font-medium")}>{title}</summary>
			<ul className="m-0 mt-2 max-h-40 list-none overflow-y-auto p-0 text-muted-foreground">
				{names.map((name, index) => (
					<li key={`${String(index)}-${name}`} className="truncate py-0.5">
						{name}
					</li>
				))}
			</ul>
		</details>
	);
}

function Steps({ picked, onClose }: { picked: PickedList; onClose: () => void }): ReactNode {
	const { path, look } = picked;

	// State
	const [way, setWay] = useState<Way>("keep");
	const [count, setCount] = useState<{ done: number; total: number } | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { mutate, data, error, isPending } = useMutation({
		mutationFn: () => libraryImport(path, way === "replace"),
		onSuccess: () => client.invalidateQueries({ queryKey: [LIBRARY_KEY] }),
	});
	useTauriEvent<{ done: number; total: number }>("enten:list-progress", setCount, isPending);

	// Constants
	const fresh = look.total - look.known - look.nameless.length;
	const facts = [
		look.anime > 0 && t("settings.list.anime", { count: look.anime }),
		look.manga > 0 && t("settings.list.manga", { count: look.manga }),
		t("settings.list.fresh", { count: Math.max(0, fresh) }),
		look.known > 0 && t("settings.list.known", { count: look.known }),
	].filter(Boolean);

	if (data) {
		return (
			<>
				<div role="status" className="mt-4 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-4 text-[14px] leading-relaxed">
					<p>{t("settings.list.done", { added: data.added, changed: data.changed, kept: data.kept })}</p>
					<Left title={t("settings.list.left", { count: data.left.length })} names={data.left} />
					{data.before && (
						<p className="text-[13px] text-muted-foreground">
							{t("settings.list.before")}{" "}
							<button
								type="button"
								onClick={(): void => void revealFiles(data.before, t("series.file.gone"))}
								className={cn(FOCUS_RING, "rounded font-medium text-primary underline-offset-4 hover:underline")}
							>
								{t("settings.list.show")}
							</button>
						</p>
					)}
				</div>
				<Footer className="shrink-0 justify-end border-t border-border/60 pt-4">
					<Button type="button" onClick={onClose} className="h-9 rounded-full px-5 text-[13px]">
						{t("settings.list.close")}
					</Button>
				</Footer>
			</>
		);
	}

	return (
		<>
			<FormError>{error ? ipcMessage(error, t("undo.failed")) : null}</FormError>
			<div className="mt-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-4">
				<p className="text-[14px] tabular-nums">{facts.join(" · ")}</p>
				{look.known > 0 && (
					<fieldset disabled={isPending} className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
						<legend className="mb-2 text-[13.5px] font-semibold">{t("settings.list.way")}</legend>
						{WAYS.map((one) => (
							<label
								key={one}
								className={cn(
									"flex cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
									one === way ? "border-primary/70 bg-primary/8" : "border-border/70 hover:bg-foreground/4",
								)}
							>
								<input type="radio" name="way" value={one} checked={one === way} onChange={(): void => setWay(one)} className="mt-1 accent-primary" />
								<span>
									<span className="block text-[14px] font-medium">{t(`settings.list.way.${one}`)}</span>
									<span className="block text-[13px] leading-snug text-muted-foreground">{t(`settings.list.way.${one}Hint`)}</span>
								</span>
							</label>
						))}
					</fieldset>
				)}
				{look.toAsk > 0 && <p className="text-[13px] leading-relaxed text-muted-foreground">{t("settings.list.toAsk", { count: look.toAsk })}</p>}
				<Left title={t("settings.list.nameless", { count: look.nameless.length })} names={look.nameless} />
				<p role="status" className="text-[13px] text-muted-foreground tabular-nums empty:hidden">
					{isPending &&
						t(count && count.done > 0 ? "settings.list.writing" : "settings.list.asking", { done: count?.done ?? 0, total: count?.total ?? look.total })}
				</p>
			</div>
			<Footer className="shrink-0 flex-row justify-end gap-2 border-t border-border/60 pt-4">
				<Close
					render={
						<Button type="button" variant="ghost" disabled={isPending} className="h-9 rounded-full px-4 text-[13px]">
							{t("series.cancel")}
						</Button>
					}
				/>
				<Button type="button" data-import-now disabled={isPending} onClick={(): void => mutate()} className="h-9 rounded-full px-5 text-[13px]">
					{t("settings.list.importNow")}
				</Button>
			</Footer>
		</>
	);
}

/**
 * What is in a list, whether it wins over what is here, and what became of it (D-93).
 *
 * @example
 * ```tsx
 * <ImportDialog picked={picked} onClose={reset} />
 * ```
 */
export default function ImportDialog({ picked, onClose }: { picked: PickedList | null; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const name = picked?.path.split(/[\\/]/).pop() ?? "";

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={picked !== null} onOpenChange={onOpenChange}>
			<Content open={picked !== null} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("settings.list.import")}</Title>
					<Description className="mt-2 truncate text-[14px] leading-relaxed text-muted-foreground">
						{picked ? t("settings.list.from", { name, format: t(`settings.list.format.${picked.look.format}`) }) : ""}
					</Description>
				</Header>
				{picked && <Steps picked={picked} onClose={onClose} />}
			</Content>
		</Dialog>
	);
}
