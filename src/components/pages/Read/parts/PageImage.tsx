import { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { ImageBrokenIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useEffect, useState, type ReactNode } from "react";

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
	/** It may not be here yet, so it is waited for, and asked for again (F120). */
	coming: boolean;
	/** It is here, and this large. */
	onReady: (page: number, size: Size) => void;
};

/** Rust lets go of a page when many others were asked for since. */
const AGAIN_MS = 800;
/** After so many times it is the page that is wrong. */
const MOST_TRIES = 4;

/**
 * One page. A page that does not come says so in its place, and the others go on. One that still arrives shows that until it is here.
 *
 * @example
 * ```tsx
 * <PageImage address={session.address} page={0} size={{ width: 600, height: 900 }} broken={false} coming={false} onReady={keep} onTrouble={check} />
 * ```
 */
export default function PageImage({ address, page, size, broken, onTrouble, coming, onReady }: PageImageProps): ReactNode {
	// State
	const [tries, setTries] = useState<number>(0);
	/** `null`: nothing was tried here yet, and what Rust saw counts. */
	const [failed, setFailed] = useState<boolean | null>(null);
	/** It did not come, and is asked for again in a moment. */
	const [missed, setMissed] = useState<boolean>(false);
	const [here, setHere] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Effects
	useEffect(() => {
		if (!missed) return;
		const timer = window.setTimeout(() => {
			setMissed(false);
			setTries((count) => count + 1);
		}, AGAIN_MS);
		return (): void => window.clearTimeout(timer);
	}, [missed]);

	if (failed ?? broken)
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
		<div style={size} className="relative shrink-0">
			{coming && !here && (
				<div data-read-coming={page} className="absolute inset-0 grid place-items-center border border-white/10 bg-neutral-900 text-white/70">
					<span className="flex flex-col items-center gap-3 text-[13px]">
						<span aria-hidden className="size-5 rounded-full border-2 border-white/25 border-t-white motion-safe:animate-spin" />
						{t("reader.page.coming", { n: page + 1 })}
					</span>
				</div>
			)}
			<img
				decoding="sync"
				draggable={false}
				data-read-page={page}
				alt={t("reader.page", { n: page + 1 })}
				src={`${address}${String(page)}${tries > 0 ? `?try=${String(tries)}` : ""}`}
				// Ready means decoded: then it is on the screen as soon as it is turned to.
				onLoad={({ currentTarget }): void => {
					setHere(true);
					onReady(page, { width: currentTarget.naturalWidth, height: currentTarget.naturalHeight });
					void currentTarget.decode().catch(() => undefined);
				}}
				onError={(): void => {
					if (coming && tries < MOST_TRIES) {
						setMissed(true);
						return;
					}
					setFailed(true);
					onTrouble();
				}}
				className={cn("relative size-full max-w-none object-contain", coming && !here && "opacity-0")}
			/>
		</div>
	);
}
