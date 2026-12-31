import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { KNOWN_BAD_KEY, knownBadOptions, safetyKnownRemove, type KnownBad } from "@/api/Safety/index.ts";
import { cn, formatSizeBytes, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { heldWhy } from "@/components/ui/safety/utils/held.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

function KnownRow({ known, busy, onForget }: { known: KnownBad; busy: boolean; onForget: () => void }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { name, reason, sizeBytes, at } = known;
	const what = sizeBytes === null ? t("settings.safety.known.download") : `${t("settings.safety.known.file")} · ${formatSizeBytes(sizeBytes)}`;

	return (
		<li className="flex items-center gap-4 border-b border-border/50 py-3 last:border-b-0">
			<div className="min-w-0 flex-1">
				<p title={name} className="truncate text-[14px] font-medium">
					{name}
				</p>
				<p className="mt-0.5 text-[12.5px] text-pretty text-muted-foreground">
					{[heldWhy(reason, t), what, intl.formatDate(at, { dateStyle: "medium" })].join(" · ")}
				</p>
			</div>
			<button
				type="button"
				disabled={busy}
				onClick={onForget}
				aria-label={t("settings.safety.known.forgetOne", { name })}
				className={cn(
					FOCUS_RING,
					"h-8 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5 disabled:opacity-60",
				)}
			>
				{t("settings.safety.known.forget")}
			</button>
		</li>
	);
}

function KnownBody(): ReactNode {
	// Hooks
	const { t } = useIntl();
	const client = useQueryClient();
	const { data, error } = useQuery({ ...knownBadOptions, enabled: isTauriRuntime() });
	const forget = useMutation({
		mutationFn: (id: number) => safetyKnownRemove([id]),
		onSettled: () => client.invalidateQueries({ queryKey: KNOWN_BAD_KEY }),
	});

	// Constants
	const problem = forget.error ?? (data ? null : error);

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("settings.safety.known.title")}</Title>
				<Description className="mt-2 pb-4 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("settings.safety.known.body")}</Description>
			</Header>
			{data && data.length > 0 && (
				<ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto border-y border-border/60 px-0.5">
					{data.map((known) => (
						<KnownRow key={known.id} known={known} busy={forget.isPending} onForget={(): void => forget.mutate(known.id)} />
					))}
				</ul>
			)}
			{data?.length === 0 && <p className="py-6 text-[14px] text-muted-foreground">{t("settings.safety.known.empty")}</p>}
			<FormError className="shrink-0 pt-3">{problem && ipcMessage(problem, t("undo.failed"))}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("dialog.close")}
						</Button>
					}
				/>
			</Footer>
		</>
	);
}

/**
 * What was held back or called bad (F121), each with a way off the list.
 *
 * @example
 * ```tsx
 * <KnownBadDialog open={open} onOpenChange={setOpen} />
 * ```
 */
export default function KnownBadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }): ReactNode {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="xl"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(760px,85dvh)] flex-col"
			>
				{open && <KnownBody />}
			</Content>
		</Dialog>
	);
}
