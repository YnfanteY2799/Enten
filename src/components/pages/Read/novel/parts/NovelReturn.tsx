import RoundButton, { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { ArrowUUpLeftIcon, XIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * After a link in the text: back to where it was pressed.
 *
 * @example
 * ```tsx
 * <NovelReturn onReturn={goBack} onClose={forget} />
 * ```
 */
export default function NovelReturn({ onReturn, onClose }: { onReturn: () => void; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div
			data-novel-return
			className="absolute bottom-22 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/20 bg-neutral-900 py-1 ps-1 pe-1 shadow-lg"
		>
			<button
				type="button"
				onClick={onReturn}
				className={`${RING} inline-flex h-9 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium whitespace-nowrap hover:bg-white/10`}
			>
				<ArrowUUpLeftIcon aria-hidden weight="bold" className="size-4" />
				{t("reader.novel.return")}
			</button>
			<RoundButton icon={XIcon} label={t("reader.novel.return.close")} onClick={onClose} className="size-9" />
		</div>
	);
}
