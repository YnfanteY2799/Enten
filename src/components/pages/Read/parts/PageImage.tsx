import { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { ImageBrokenIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";

import type { Size } from "../utils/spreads.ts";

type PageImageProps = {
	/** Where the pages of the open book are. */
	address: string;
	/** From 0. */
	page: number;
	size: Size;
	/** Rust saw that it is no picture, or one that is too large. */
	broken: boolean;
	/** It did not come. */
	onTrouble: () => void;
};

/**
 * One page. A page that does not come says so in its place, and the others go on.
 *
 * @example
 * ```tsx
 * <PageImage address={session.address} page={0} size={{ width: 600, height: 900 }} broken={false} onTrouble={check} />
 * ```
 */
export default function PageImage({ address, page, size, broken, onTrouble }: PageImageProps): ReactNode {
	// State
	const [tries, setTries] = useState<number>(0);
	const [failed, setFailed] = useState<boolean>(broken);

	// Hooks
	const t = useT();

	if (failed)
		return (
			<div
				style={size}
				data-read-broken={page}
				className="flex shrink-0 flex-col items-center justify-center gap-3 border border-white/15 bg-neutral-900 p-4 text-center text-[14px] text-white"
			>
				<ImageBrokenIcon aria-hidden className="size-8 text-white/70" />
				<p className="m-0">{t("reader.page.broken", { n: page + 1 })}</p>
				<button
					type="button"
					onClick={(): void => {
						setTries(tries + 1);
						setFailed(false);
					}}
					className={`${RING} h-9 rounded-full border border-white/25 px-4 text-[13px] font-medium hover:bg-white/10`}
				>
					{t("watch.again")}
				</button>
			</div>
		);
	return (
		<img
			style={size}
			decoding="sync"
			draggable={false}
			data-read-page={page}
			alt={t("reader.page", { n: page + 1 })}
			src={`${address}${String(page)}${tries > 0 ? `?try=${String(tries)}` : ""}`}
			// Ready means decoded: then it is on the screen as soon as it is turned to.
			onLoad={({ currentTarget }): void => void currentTarget.decode().catch(() => undefined)}
			onError={(): void => {
				setFailed(true);
				onTrouble();
			}}
			className="max-w-none shrink-0 object-contain"
		/>
	);
}
