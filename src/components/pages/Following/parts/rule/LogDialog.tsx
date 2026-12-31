import { Content, Description, Dialog, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { RULES_KEY, rulesLog } from "@/api/Rules/index.ts";
import { useInfiniteQuery } from "@tanstack/react-query";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import DecisionList from "./DecisionList.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** As many as `rules_log` answers with at a time. */
const PAGE = 50;

type LogDialogProps = { mode: Mode; seriesId: number; name: string; open: boolean; onClose: () => void };

function Log({ mode, seriesId }: Pick<LogDialogProps, "mode" | "seriesId">): ReactNode {
	// Hooks
	const t = useT();
	const { data, error, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
		enabled: isTauriRuntime(),
		initialPageParam: null as number | null,
		queryKey: [RULES_KEY, mode, "all", seriesId],
		queryFn: ({ pageParam }) => rulesLog(mode, seriesId, pageParam),
		getNextPageParam: (last) => (last.length < PAGE ? null : (last[last.length - 1]?.id ?? null)),
	});

	// Constants
	const log = data?.pages.flat() ?? [];

	if (error) return <FormError className="py-4">{ipcMessage(error, t("undo.failed"))}</FormError>;
	if (data && log.length === 0) return <p className="py-4 text-[14px] text-muted-foreground">{t("rules.log.empty")}</p>;
	return (
		<>
			<DecisionList when="decided" decisions={log} label={t("rules.log.title")} />
			{hasNextPage && (
				<Button
					type="button"
					variant="outline"
					disabled={isFetchingNextPage}
					onClick={(): void => void fetchNextPage()}
					className="my-3 h-9 rounded-full px-4 text-[13px]"
				>
					{t("rules.log.more")}
				</Button>
			)}
		</>
	);
}

/**
 * *Why not?* What the rule of a series did in the last 14 days, each release with its reason.
 *
 * @example
 * ```tsx
 * <LogDialog mode="anime" seriesId={7} name="Frieren" open={open} onClose={close} />
 * ```
 */
export default function LogDialog({ mode, seriesId, name, open, onClose }: LogDialogProps): ReactNode {
	// Hooks
	const t = useT();

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				showCloseButton
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="max-h-[min(720px,85dvh)]"
			>
				<Header className="shrink-0 gap-0">
					<Title className="pr-10 font-heading text-[23px] leading-tight font-bold tracking-tight">{t("rules.log.title")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("rules.log.body", { name })}</Description>
				</Header>
				<div className="-mx-1 mt-3 min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-1">
					<Log mode={mode} seriesId={seriesId} />
				</div>
			</Content>
		</Dialog>
	);
}
