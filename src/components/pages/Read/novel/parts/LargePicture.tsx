import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

type LargePictureProps = { address: string; picture: number; alt: string; onClose: () => void };

/**
 * A picture of a novel, as large as the window. A click anywhere puts it back.
 *
 * @example
 * ```tsx
 * <LargePicture address={address} picture={3} alt="" onClose={close} />
 * ```
 */
export default function LargePicture({ address, picture, alt, onClose }: LargePictureProps): ReactNode {
	// Refs
	const ref = useRef<HTMLButtonElement>(null);

	// Hooks
	const t = useT();

	// Effects
	useEffect(() => {
		const before = document.activeElement;
		ref.current?.focus({ preventScroll: true });
		return (): void => {
			if (before instanceof HTMLElement) before.focus({ preventScroll: true });
		};
	}, []);

	return (
		<button
			ref={ref}
			type="button"
			onClick={onClose}
			data-novel-large
			aria-label={t("reader.novel.picture.close")}
			className="absolute inset-0 z-30 grid cursor-zoom-out place-items-center bg-[#0b0a09] outline-none"
		>
			<img alt={alt} draggable={false} src={`${address}${String(picture)}`} className="absolute inset-0 size-full object-contain p-4" />
		</button>
	);
}
