import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { releasePrefsOptions, releasePrefsSave, RULES_KEY, type ReleasePrefs } from "@/api/Rules/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { MainPrefs, MorePrefs } from "./PrefsFields.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { ruleText } from "../../utils/words.ts";

import type { Mode } from "@/types/common.ts";

type DefaultsDialogProps = { mode: Mode; open: boolean; onClose: () => void };

function DefaultsForm({ was, onClose }: { was: ReleasePrefs; onClose: () => void }): ReactNode {
	const { mode } = was;

	// State
	const [prefs, setPrefs] = useState<ReleasePrefs>(was);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { mutate, isPending, error } = useMutation({
		mutationFn: releasePrefsSave,
		onSuccess: (saved) => {
			client.setQueryData(releasePrefsOptions(mode, null).queryKey, saved);
			void client.invalidateQueries({ queryKey: [RULES_KEY, mode] });
			onClose();
		},
	});

	// Functions
	function patch(change: Partial<ReleasePrefs>): void {
		setPrefs((prev) => ({ ...prev, ...change }));
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="pr-10 font-heading text-[23px] leading-tight font-bold tracking-tight">{t("rules.defaults.title", { mode })}</Title>
				<Description className="mt-2 text-[14px] leading-relaxed text-pretty text-muted-foreground">{ruleText(prefs, mode, null, t)}</Description>
			</Header>
			<div className="-mx-1 mt-2 min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-1">
				<MainPrefs prefs={prefs} base={null} onChange={patch} />
				<MorePrefs prefs={prefs} base={null} onChange={patch} />
			</div>
			<FormError className="shrink-0 pt-3">{error && ipcMessage(error, t("undo.failed"))}</FormError>
			<Footer className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 pt-4">
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("series.cancel")}
						</Button>
					}
				/>
				<Button type="button" disabled={isPending} data-defaults-save onClick={(): void => mutate(prefs)} className="h-9 rounded-full px-5 text-[13px]">
					{t("rules.save")}
				</Button>
			</Footer>
		</>
	);
}

/**
 * What every rule of a mode takes unless the series says something else.
 *
 * @example
 * ```tsx
 * <DefaultsDialog mode="manga" open={open} onClose={close} />
 * ```
 */
export default function DefaultsDialog({ mode, open, onClose }: DefaultsDialogProps): ReactNode {
	// Hooks
	const { data } = useQuery({ ...releasePrefsOptions(mode, null), enabled: open && isTauriRuntime() });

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
				className="max-h-[min(780px,88dvh)]"
			>
				{data && <DefaultsForm was={data} onClose={onClose} />}
			</Content>
		</Dialog>
	);
}
