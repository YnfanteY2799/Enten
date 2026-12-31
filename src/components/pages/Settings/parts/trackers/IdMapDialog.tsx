import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type IdMapDialogProps = { open: boolean; onFetch: () => void; onClose: () => void };

/**
 * Asked once, when another tracker becomes the main one: may Enten fetch the list that leads from one to the other? Nothing is fetched
 * without a yes.
 *
 * @example
 * ```tsx
 * <IdMapDialog open={asking} onFetch={fetchMap} onClose={() => setAsking(false)} />
 * ```
 */
export default function IdMapDialog({ open, onFetch, onClose }: IdMapDialogProps): ReactNode {
	// Hooks
	const t = useT();

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="flex flex-col gap-6">
				<Header className="gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("trackers.map.ask")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{t("trackers.map.askBody")}</Description>
				</Header>
				<Footer className="flex-row justify-end gap-2">
					<Close
						render={
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
								{t("trackers.map.later")}
							</Button>
						}
					/>
					<Button
						type="button"
						className="h-9 rounded-full px-5 text-[13px]"
						onClick={(): void => {
							onClose();
							onFetch();
						}}
					>
						{t("trackers.map.get")}
					</Button>
				</Footer>
			</Content>
		</Dialog>
	);
}
