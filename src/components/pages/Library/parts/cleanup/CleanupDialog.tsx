import { EVERYTHING, ruleText, sameScope, type CleanupTarget } from "../../utils/cleanup.ts";
import { Content, Description, Dialog, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { categoriesOptions, cleanupOptions, type CleanupRule } from "@/api/Library/index.ts";
import { cn, formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import RuleForm from "./RuleForm.tsx";

import type { Mode } from "@/types/common.ts";

type CleanupDialogProps = {
	mode: Mode;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Opens on this one, and closes with it. Without: the list of all. */
	only?: CleanupTarget | null;
};

const HEAD = "mt-6 mb-1 text-[13px] font-semibold text-muted-foreground";

function RuleList({ mode, onPick }: { mode: Mode; onPick: (target: CleanupTarget) => void }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const { data } = useQuery({ ...cleanupOptions(mode), enabled: isTauriRuntime() });
	const { data: categories = [] } = useQuery({ ...categoriesOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const rules = data?.rules ?? [];
	const went = data?.went ?? [];
	const series = rules.filter(({ seriesId }) => seriesId !== null);

	// Functions
	function ruleOf(target: CleanupTarget): CleanupRule | null {
		return rules.find((rule) => sameScope(rule, target)) ?? null;
	}

	function renderLine(target: CleanupTarget): ReactNode {
		const rule = ruleOf(target);
		const none = target.name === null ? "library.cleanup.kind.off" : "library.cleanup.none.line";
		return (
			<li key={`${String(target.seriesId)}-${String(target.collectionId)}`} className="border-b border-border/60 last:border-0">
				<button
					type="button"
					data-cleanup-rule
					onClick={(): void => onPick(target)}
					className={cn(FOCUS_RING, "flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start transition-colors hover:bg-foreground/6")}
				>
					<span className="min-w-0 flex-1">
						<span className="block truncate text-[15px] font-semibold">{target.name ?? t("library.cleanup.all", { mode })}</span>
						<span className={cn("block text-[13px] tabular-nums", rule ? "text-foreground/85" : "text-muted-foreground")}>
							{rule ? ruleText(rule, mode, t) : t(none)}
						</span>
					</span>
					<CaretRightIcon aria-hidden weight="bold" className="size-4 shrink-0 text-muted-foreground" />
				</button>
			</li>
		);
	}

	return (
		<div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2 pt-3">
			<ul className="m-0 list-none p-0">{renderLine(EVERYTHING)}</ul>
			{categories.length > 0 && (
				<>
					<h3 className={HEAD}>{t("library.cleanup.categories")}</h3>
					<ul className="m-0 list-none p-0">{categories.map(({ id, name }) => renderLine({ seriesId: null, collectionId: id, name }))}</ul>
				</>
			)}
			<h3 className={HEAD}>{t("library.cleanup.series")}</h3>
			{series.length > 0 ? (
				<ul className="m-0 list-none p-0">{series.map(({ seriesId, name }) => renderLine({ seriesId, collectionId: null, name }))}</ul>
			) : (
				<p className="text-[13.5px] text-pretty text-muted-foreground">{t("library.cleanup.series.none")}</p>
			)}
			<h3 className={HEAD}>{t("library.cleanup.went")}</h3>
			{went.length === 0 && <p className="text-[13.5px] text-muted-foreground">{t("library.cleanup.went.none")}</p>}
			<ul className="m-0 list-none p-0 text-[13px] tabular-nums">
				{went.map((one, at) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the same name can go twice in a day.
					<li key={at} className="flex items-baseline gap-3 border-b border-border/60 py-1.5 last:border-0">
						<span className="w-14 shrink-0 text-muted-foreground">{intl.formatDate(one.at, { day: "numeric", month: "short" })}</span>
						<span title={one.name} className="min-w-0 flex-1 truncate">
							<b className="font-semibold">{one.title}</b> · {one.name}
						</span>
						<span className="shrink-0">{formatSizeBytes(one.bytes)}</span>
					</li>
				))}
			</ul>
		</div>
	);
}

/**
 * *Cleanup rules* (D-93): what was watched goes to the recycle bin after some days. One for everything, one for each category and one for each series; the nearest counts. Below them, what went lately.
 *
 * @example
 * ```tsx
 * <CleanupDialog mode="anime" open={open} onOpenChange={setOpen} />
 * ```
 */
export default function CleanupDialog({ mode, open, onOpenChange, only = null }: CleanupDialogProps): ReactNode {
	// State
	const [picked, setPicked] = useState<CleanupTarget | null>(null);

	// Hooks
	const { t } = useIntl();
	const { data } = useQuery({ ...cleanupOptions(mode), enabled: open && isTauriRuntime() });

	// Constants
	const target = only ?? picked;
	const was = target ? data?.rules.find((rule) => sameScope(rule, target)) : null;

	// Functions
	function change(next: boolean): void {
		if (!next) setPicked(null);
		onOpenChange(next);
	}

	return (
		<Dialog open={open} onOpenChange={change}>
			<Content
				size="lg"
				open={open}
				dismissible
				showCloseButton
				backdrop="blur"
				position="center"
				onOpenChange={change}
				className="flex max-h-[min(760px,88dvh)] flex-col"
			>
				<Header className="shrink-0 gap-0">
					<Title className="line-clamp-2 pr-10 font-heading text-[23px] leading-tight font-bold tracking-tight">
						{target ? (target.name ?? t("library.cleanup.all", { mode })) : t("library.cleanup.title")}
					</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-pretty text-muted-foreground">
						{t(target ? "library.cleanup.form.body" : "library.cleanup.body", { mode })}
					</Description>
				</Header>
				{target && data && (
					<RuleForm
						mode={mode}
						target={target}
						was={was ? { never: was.never, days: was.days, keep: was.keep } : null}
						onBack={(): void => (only ? change(false) : setPicked(null))}
					/>
				)}
				{!target && <RuleList mode={mode} onPick={setPicked} />}
			</Content>
		</Dialog>
	);
}
