import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import useLost, { NONE } from "../../utils/useLost.ts";
import { useRef, type ReactNode } from "react";
import LostGroup from "./LostGroup.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type LostBodyProps = { mode: Mode; items: ReadonlyArray<LibraryItem>; onClose: () => void };

function LostBody({ mode, items, onClose }: LostBodyProps): ReactNode {
	// Refs
	const saidRef = useRef<HTMLParagraphElement>(null);

	// Hooks
	const t = useT();
	const { groups, left, marked, returning, busy, said, problem, loading, toFind, mark, getBack, find, forget } = useLost(mode, items, onClose);

	// Functions
	async function start(): Promise<void> {
		await getBack();
		// The button may have nothing left to get, and a button that is off loses the focus.
		saidRef.current?.focus();
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.lost.title")}</Title>
				<Description className="mt-2 pb-4 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("library.lost.body")}</Description>
			</Header>
			<div className="min-h-0 flex-1 overflow-y-auto border-y border-border/60 px-0.5">
				{groups.length === 0 && !loading && <p className="py-6 text-[14px] text-muted-foreground">{t("library.lost.empty")}</p>}
				{groups.map((series) => {
					const { seriesId } = series.item;
					return (
						<LostGroup left={left.get(seriesId) ?? NONE} busy={busy} onMark={mark} key={seriesId} series={series} onFind={find} finds={toFind.has(seriesId)} />
					);
				})}
			</div>
			<FormError className="shrink-0 pt-3">{problem}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				<p ref={saidRef} tabIndex={-1} role="status" className="mr-auto min-w-0 flex-1 text-[13.5px] text-pretty tabular-nums outline-none">
					{busy ? t("library.lost.busy") : (said ?? (marked.length === 0 && groups.length > 0 ? t("library.lost.unmarked") : null))}
				</p>
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("dialog.close")}
						</Button>
					}
				/>
				<Button
					type="button"
					data-forget
					variant="outline"
					onClick={forget}
					disabled={busy || marked.length === 0}
					className="h-9 rounded-full px-4 text-[13px]"
				>
					{t("library.lost.deleted", { count: marked.length })}
				</Button>
				<Button
					type="button"
					data-get-back
					onClick={(): void => void start()}
					disabled={busy || returning.length === 0}
					className="h-9 rounded-full px-5 text-[13px] tabular-nums"
				>
					{t("library.lost.get", { count: returning.length })}
				</Button>
			</Footer>
		</>
	);
}

type LostDialogProps = { mode: Mode; items: ReadonlyArray<LibraryItem>; open: boolean; onOpenChange: (open: boolean) => void };

/**
 * *Not where they were* (F60): the files a scan did not find any more, by series. The download that brought one can bring it again, and for
 * the others *Get missing* looks for a release. Nothing starts before a press.
 *
 * @example
 * ```tsx
 * <LostDialog mode="anime" items={items} open={open} onOpenChange={setOpen} />
 * ```
 */
export default function LostDialog({ mode, items, open, onOpenChange }: LostDialogProps): ReactNode {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="xl"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(820px,88dvh)] flex-col"
			>
				{open && <LostBody key={mode} mode={mode} items={items} onClose={(): void => onOpenChange(false)} />}
			</Content>
		</Dialog>
	);
}
