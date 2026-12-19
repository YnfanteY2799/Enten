import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { blockTitleKey } from "../utils/index.ts";
import { useState, type ReactNode } from "react";

import type { HomeBlock, HomeLayout } from "@/api/Home/index.ts";

type HomeConfigSheetProps = {
	block: HomeBlock | null;
	onOpenChange: (open: boolean) => void;
	onSave: (block: HomeBlock) => void;
};

const LAYOUTS: ReadonlyArray<HomeLayout> = ["carousel", "grid", "list"];

/**
 * Per-block config: title, layout, limit.
 *
 * @example
 * ```tsx
 * <HomeConfigSheet block={selected} onOpenChange={close} onSave={save} />
 * ```
 */
export default function HomeConfigSheet({ block, onOpenChange, onSave }: HomeConfigSheetProps): ReactNode {
	// Hooks
	const t = useT();

	// State — reset when block id changes via key on parent
	const [title, setTitle] = useState<string>(block?.config.title ?? "");
	const [layout, setLayout] = useState<HomeLayout>(block?.config.layout ?? "grid");
	const [limit, setLimit] = useState<string>(String(block?.config.limit ?? 6));

	// Constants
	const open = block !== null;
	const isHero = block?.type === "hero";

	return (
		<Dialog
			open={open}
			onOpenChange={(next): void => {
				onOpenChange(next);
			}}
		>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				showCloseButton
				position="right"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col gap-6"
			>
				{block && (
					<>
						<Header>
							<Title className="font-heading text-[24px] font-bold">{t("home.config.title")}</Title>
							<Description className="mt-2 text-[14px] text-muted-foreground">{t(blockTitleKey(block.type))}</Description>
						</Header>
						<div className="flex flex-col gap-4 px-1">
							<Input
								value={title}
								onValueChange={setTitle}
								labelPlacement="outside-top"
								label={t("home.config.name")}
								placeholder={t(blockTitleKey(block.type))}
							/>
							{!isHero && (
								<div className="flex flex-col gap-2">
									<p className="text-[13px] font-medium">{t("home.config.layout")}</p>
									<div className="flex flex-wrap gap-2">
										{LAYOUTS.map((value) => (
											<Button
												size="sm"
												key={value}
												type="button"
												className="rounded-full"
												onClick={(): void => setLayout(value)}
												variant={layout === value ? "secondary" : "outline"}
											>
												{t(`home.layout.${value}`)}
											</Button>
										))}
									</div>
								</div>
							)}
							<Input value={limit} label={t("home.config.limit")} labelPlacement="outside-top" onValueChange={setLimit} />
						</div>
						<Footer className="justify-end gap-2">
							<Button type="button" variant="ghost" className="rounded-full" onClick={(): void => onOpenChange(false)}>
								{t("home.config.cancel")}
							</Button>
							<Button
								type="button"
								className="rounded-full"
								onClick={(): void => {
									const parsed = Number(limit);
									const nextLimit = Number.isFinite(parsed) ? Math.min(24, Math.max(1, Math.round(parsed))) : block.config.limit;
									onSave({ ...block, config: { ...block.config, title: title.trim() || undefined, layout: isHero ? "hero" : layout, limit: nextLimit } });
									onOpenChange(false);
								}}
							>
								{t("home.config.save")}
							</Button>
						</Footer>
					</>
				)}
			</Content>
		</Dialog>
	);
}
