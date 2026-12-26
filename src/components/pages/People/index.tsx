import { useDeferredValue, useMemo, type ReactNode } from "react";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { folded, isNamed, KINDS } from "./utils/words.ts";
import { peopleListOptions } from "@/api/People/index.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import PeopleLoading from "./parts/PeopleLoading.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import PeopleGrid from "./parts/PeopleGrid.tsx";
import { useQuery } from "@tanstack/react-query";

/**
 * Everyone behind the library of the current mode (`/People`, F149): studios, staff, characters and voices in anime, authors, artists and
 * characters in manga. `?kind=` is the tab and `?q=` the search, so a link can open either.
 *
 * Trap: AniList is asked about a few series at a time, so the lists grow while the page is open the first time.
 *
 * @example
 * ```tsx
 * <Route path="/People" element={<PeoplePage />} />
 * ```
 */
export default function PeoplePage(): ReactNode {
	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const [params, patchParams] = useUrlParams();
	const { data, error, isPending } = useQuery({ ...peopleListOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const query = params.get("q") ?? "";
	const kinds = KINDS[mode];
	const kind = kinds.find((one) => one === params.get("kind")) ?? kinds[0] ?? "character";
	const wanted = useDeferredValue(folded(query.trim()));

	// Memoized Constants
	const found = useMemo(() => (data ?? []).filter((person) => wanted === "" || isNamed(person, wanted)), [data, wanted]);
	const people = useMemo(() => found.filter((person) => person.kind === kind), [found, kind]);

	// Functions
	function renderPeople(): ReactNode {
		if (error && !data) {
			return <KaomojiEmpty kind="people-error" faces={["(×_×;）", "(・_・;)"]} line={t("people.error")} hint={ipcMessage(error, t("undo.failed"))} />;
		}
		if (isPending) return <PeopleLoading />;
		if (people.length > 0) return <PeopleGrid key={`${mode} ${kind} ${wanted}`} label={t("people.tab", { kind })} people={people} />;
		if (wanted !== "")
			return (
				<KaomojiEmpty
					key="search"
					kind="people-search"
					faces={["(⊙_⊙)?", "┐('～`;)┌", "(・・;)ゞ"]}
					line={t("people.none.found", { query: query.trim() })}
					hint={found.length > 0 ? t("people.none.elsewhere") : undefined}
				/>
			);
		return (
			<KaomojiEmpty key={kind} kind="people" faces={["(・ω・)ノ", "( ´ ▽ ` )ﾉ", "(＾▽＾)／"]} line={t("people.none")} hint={t("people.none.hint", { mode })} />
		);
	}

	return (
		<PageShell>
			<PageShell.Item>
				<PageHeader mark="人々" title={t("nav.library.people")} eyebrow={t("people.eyebrow", { mode })} />
			</PageShell.Item>
			<PageShell.Item className="max-w-105">
				<Input
					isClearable
					value={query}
					aria-label={t("people.search", { mode })}
					placeholder={t("people.search", { mode })}
					className="[&_input]:h-11 [&_input]:text-[14px]"
					onValueChange={(next): void => patchParams({ q: next === "" ? null : next })}
					startContent={<MagnifyingGlassIcon className="size-4 text-muted-foreground" />}
				/>
			</PageShell.Item>
			<PageShell.Item className="mt-4">
				<Tabs lazy size="sm" value={kind} onValueChange={(next): void => patchParams({ kind: next === kinds[0] ? null : next })}>
					<Tabs.List overflow aria-label={t("people.tabs")}>
						{kinds.map((one) => (
							<Tabs.Trigger key={one} value={one} className="px-3.5 py-1.5 text-[13.5px] font-medium">
								{t("people.tab", { kind: one })}
								{data && <span className="ms-1.5 text-[12px] tabular-nums opacity-75">{found.filter((person) => person.kind === one).length}</span>}
							</Tabs.Trigger>
						))}
					</Tabs.List>
					<Tabs.Content tabStop={false} value={kind} className="pt-5">
						{renderPeople()}
					</Tabs.Content>
				</Tabs>
			</PageShell.Item>
		</PageShell>
	);
}
