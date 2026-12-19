import InkHero, { InkAccent } from "@/components/ui/cards/ink/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type SearchHeroProps = {
	query: string;
	busy: boolean;
	disabled: boolean;
	onSubmit: () => void;
	recent: ReadonlyArray<string>;
	onRecentPick: (value: string) => void;
	onQueryChange: (value: string) => void;
};

/**
 * Ink hero with the question, query field, and recent searches as a sentence.
 *
 * @example
 * ```tsx
 * <SearchHero query={q} busy={false} disabled={false} recent={recent} onQueryChange={setQ} onSubmit={run} onRecentPick={pick} />
 * ```
 */
export default function SearchHero({ query, busy, disabled, recent, onQueryChange, onSubmit, onRecentPick }: SearchHeroProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<InkHero
			glyph="探"
			eyebrow={t("search.hero.eyebrow")}
			title={
				<>
					{t("search.hero.title.lead")} <InkAccent>{t("search.hero.title.accent")}</InkAccent>
				</>
			}
			descriptionOnMobile
			aside={
				<form
					className="flex w-full min-w-[16rem] flex-col gap-3"
					onSubmit={(event): void => {
						event.preventDefault();
						onSubmit();
					}}
				>
					<Input
						size="lg"
						radius="lg"
						value={query}
						spellCheck={false}
						autoComplete="off"
						isDisabled={disabled}
						labelPlacement="outside-top"
						onValueChange={onQueryChange}
						label={t("search.query.label")}
						placeholder={t("search.query.placeholder")}
						className="**:data-[slot=input]:h-12 **:data-[slot=input]:text-[15px]"
						startContent={<MagnifyingGlassIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />}
					/>
					<Button type="submit" size="lg" disabled={disabled || busy || query.trim() === ""} className="h-11 w-full rounded-full">
						{busy ? t("search.query.searching") : t("search.query.submit")}
					</Button>
					{recent.length > 0 && (
						<p className="text-[13px] leading-relaxed text-muted-foreground">
							{t("search.recent.lead")}{" "}
							{recent.map((item, index) => (
								<span key={item}>
									{index > 0 && (index === recent.length - 1 ? ` ${t("search.recent.and")} ` : ", ")}
									<button
										type="button"
										onClick={(): void => onRecentPick(item)}
										className="font-medium text-foreground underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
									>
										{item}
									</button>
								</span>
							))}
							.
						</p>
					)}
				</form>
			}
		>
			{t("search.hero.body")}
		</InkHero>
	);
}
