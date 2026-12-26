import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * Asks before a series leaves the library with its files. They go to the recycle bin, never for good.
 *
 * @example
 * ```tsx
 * <BinDialog item={binning} onClose={closeBin} onBin={bin} />
 * ```
 */
export default function BinDialog({ item, onClose, onBin }: { item: LibraryItem | null; onClose: () => void; onBin: (item: LibraryItem) => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const open = item !== null;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" dismissible backdrop="blur">
				{item && (
					<div className="flex flex-col gap-5">
						<Header className="gap-0">
							<Title className="font-heading text-[22px] leading-tight font-bold tracking-tight">{t("library.bin.title", { name: item.title })}</Title>
							<Description className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">
								{t("library.bin.body", { size: formatSizeBytes(item.bytes) })}
							</Description>
						</Header>
						<Footer className="items-center justify-end gap-2">
							<Close
								render={
									<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
										{t("library.bin.cancel")}
									</Button>
								}
							/>
							<Button type="button" variant="destructive" className="h-9 rounded-full px-5 text-[13px]" onClick={(): void => onBin(item)}>
								{t("library.bin.confirm")}
							</Button>
						</Footer>
					</div>
				)}
			</Content>
		</Dialog>
	);
}
