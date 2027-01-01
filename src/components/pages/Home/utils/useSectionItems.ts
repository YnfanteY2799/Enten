import { homeBlockData, homeBlockDataOptions, type HomeBlock, type HomeBlockItem, type HomeEmptyReason } from "@/api/Home/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

type SectionAnswer = {
	data: Awaited<ReturnType<typeof homeBlockData>> | undefined;
	items: ReadonlyArray<HomeBlockItem>;
	/** Why it has none, when it has none. */
	reason: HomeEmptyReason;
	/** What went wrong the last time, in words. Older items may still be there. */
	failed: string | undefined;
	isLoading: boolean;
	hasSource: boolean;
	/** It is being asked again. */
	isAsking: boolean;
	retry: () => void;
};

/**
 * What one section holds, or why it holds nothing. Each asks for its own, so a slow source never holds the others back.
 *
 * @example
 * ```ts
 * const { items, reason, retry } = useSectionItems(block);
 * ```
 */
export default function useSectionItems({ id, mode }: HomeBlock, example?: ReadonlyArray<HomeBlockItem>): SectionAnswer {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const options = homeBlockDataOptions(mode, id);
	const query = useQuery({ ...options, enabled: isTauriRuntime() });
	const { data: sources } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	const again = useMutation({
		mutationFn: () => homeBlockData(mode, id, true),
		onSuccess: (fresh) => client.setQueryData(options.queryKey, fresh),
	});

	// Constants
	const { data } = query;
	const own = data?.items ?? [];
	const failure = again.error ?? query.error;
	const failed = failure ? ipcMessage(failure, t("home.empty.error")) : data?.error;
	const reason = failure && own.length === 0 ? "error" : (data?.emptyReason ?? "no_items");
	const items = own.length === 0 && reason === "no_items" ? (example ?? own) : own;

	return {
		data,
		items,
		reason,
		failed,
		isLoading: query.isLoading,
		hasSource: (sources?.length ?? 0) > 0,
		isAsking: again.isPending,
		retry: () => again.mutate(),
	};
}
