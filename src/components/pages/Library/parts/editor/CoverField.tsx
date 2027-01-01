import { cutCover, openPicture, PICTURE_KINDS, type OwnCover, type Placing } from "../../utils/picture.ts";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import FormError from "@/components/ui/FormError.tsx";
import useFileDrop from "@/utils/hooks/useFileDrop.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ImageSquareIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import CoverPlace from "./CoverPlace.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";

type CoverFieldProps = {
	item: LibraryItem;
	/** `null` is AniList's. */
	onSave: (cover: OwnCover | null) => void;
};

/**
 * The user's own cover (F128). A picture is chosen, pasted or dropped anywhere on the window while this is there, then placed in the frame.
 * It never leaves this computer.
 *
 * @example
 * ```tsx
 * <CoverField item={item} onSave={(cover) => edits.setCover(item, cover)} />
 * ```
 */
export default function CoverField({ item, onSave }: CoverFieldProps): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);
	const chooseRef = useRef<HTMLButtonElement>(null);
	/** Its address is let go of when the next one comes, or when this goes. */
	const openRef = useRef<HTMLImageElement | null>(null);

	// State
	const [picture, setPicture] = useState<HTMLImageElement | null>(null);
	const [wrong, setWrong] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const dragging = useFileDrop({ extensions: PICTURE_KINDS, onFile: (file): void => void open(file), onError: (): void => setWrong(true) });

	// Constants
	const own = item.cover !== item.anilistCover;

	// Functions
	function show(next: HTMLImageElement | null): void {
		if (openRef.current) URL.revokeObjectURL(openRef.current.src);
		openRef.current = next;
		setPicture(next);
	}

	async function open(file: File): Promise<void> {
		const next = await openPicture(file);
		setWrong(next === null);
		if (next) show(next);
	}

	function close(): void {
		show(null);
		// The button is back once this is drawn.
		requestAnimationFrame(() => chooseRef.current?.focus());
	}

	async function save(place: Placing): Promise<void> {
		if (!picture) return;
		try {
			onSave(await cutCover(picture, place));
			close();
		} catch {
			setWrong(true);
		}
	}

	// Effects
	const onPaste = useEffectEvent((event: ClipboardEvent): void => {
		const file = [...(event.clipboardData?.files ?? [])].find(({ type }) => type.startsWith("image/"));
		// Text goes where it is pasted.
		if (!file) return;
		event.preventDefault();
		void open(file);
	});

	useEffect(() => {
		const listen = (event: ClipboardEvent): void => onPaste(event);
		window.addEventListener("paste", listen);
		return (): void => window.removeEventListener("paste", listen);
	}, []);

	useEffect(
		() => (): void => {
			if (openRef.current) URL.revokeObjectURL(openRef.current.src);
		},
		[],
	);

	return (
		<section
			data-cover-field
			aria-label={t("library.cover")}
			className={cn(
				"-m-2 rounded-[18px] p-2 outline-2 outline-offset-0 outline-transparent transition-[outline-color] outline-dashed",
				dragging && "outline-primary",
			)}
		>
			<h3 className="mb-1.5 text-[13.5px] font-semibold">{t("library.cover")}</h3>
			{picture ? (
				<CoverPlace key={picture.src} picture={picture} onUse={(place): void => void save(place)} onCancel={close} />
			) : (
				<div className="flex items-center gap-4">
					<ShelfPicture item={item} className="aspect-2/3 w-20 shrink-0 rounded-[10px] ring-1 ring-foreground/10" />
					<div className="min-w-0">
						<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
							<Button
								ref={chooseRef}
								type="button"
								variant="secondary"
								data-cover-choose
								onClick={(): void => inputRef.current?.click()}
								className="h-9 rounded-full px-4 text-[13px]"
							>
								<ImageSquareIcon aria-hidden weight="bold" className="size-4" />
								{t("library.cover.choose")}
							</Button>
							{own && (
								<button
									type="button"
									data-cover-back
									onClick={(): void => onSave(null)}
									className={cn(FOCUS_RING, "rounded-md text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline")}
								>
									{t("library.cover.back")}
								</button>
							)}
						</div>
						<p className="mt-2 text-[12.5px] text-pretty text-muted-foreground">{t(dragging ? "library.cover.drop" : "library.cover.hint")}</p>
					</div>
				</div>
			)}
			{wrong && (
				<div className="mt-2">
					<FormError>{t("library.cover.wrong")}</FormError>
				</div>
			)}
			<input
				hidden
				type="file"
				ref={inputRef}
				accept={PICTURE_KINDS.map((kind) => `.${kind}`).join(",")}
				onChange={(event): void => {
					const [file] = event.target.files ?? [];
					// The same file can be chosen again.
					event.target.value = "";
					if (file) void open(file);
				}}
			/>
		</section>
	);
}
