import { Content, Description, Dialog, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { LOCAL_BLOCK_TYPES, TRACKER_BLOCK_TYPES, blockTitleKey } from "../utils/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { HomeBlockType } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type HomeAddSheetProps = {
	open: boolean;
	hasHero: boolean;
	onOpenChange: (open: boolean) => void;
	onAdd: (type: HomeBlockType) => void;
};

/**
 * Add-a-block sheet: local types + tracker stubs labelled Needs Sync.
 *
 * @example
 * ```tsx
 * <HomeAddSheet open={open} hasHero onOpenChange={setOpen} onAdd={add} />
 * ```
 */
export default function HomeAddSheet({ open, hasHero, onOpenChange, onAdd }: HomeAddSheetProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				showCloseButton
				position="right"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col"
			>
				<Header>
					<Title className="font-heading text-[24px] font-bold">{t("home.add.title")}</Title>
					<Description className="mt-2 text-[14px] text-muted-foreground">{t("home.add.body")}</Description>
				</Header>
				<div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-1 pb-4">
					<section className="flex flex-col gap-2">
						<h3 className="text-[12px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">{t("home.add.local")}</h3>
						{LOCAL_BLOCK_TYPES.map((type) => {
							const disabled = type === "hero" && hasHero;
							return (
								<Button
									key={type}
									type="button"
									variant="secondary"
									className="h-11 justify-between rounded-2xl px-4"
									disabled={disabled}
									onClick={(): void => {
										onAdd(type);
										onOpenChange(false);
									}}
								>
									<span>{t(blockTitleKey(type))}</span>
									{disabled && <span className="text-[12px] text-muted-foreground">{t("home.add.already")}</span>}
								</Button>
							);
						})}
					</section>
					<section className="flex flex-col gap-2">
						<h3 className="text-[12px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">{t("home.add.trackers")}</h3>
						{TRACKER_BLOCK_TYPES.map((type) => (
							<Button key={type} type="button" variant="outline" className="h-11 justify-between rounded-2xl px-4" disabled>
								<span>{t(blockTitleKey(type))}</span>
								<span className="text-[12px] text-muted-foreground">{t("home.add.needsSync")}</span>
							</Button>
						))}
					</section>
				</div>
			</Content>
		</Dialog>
	);
}
