<script lang="ts">
	// All that Lanvyr shows without a session: whether the internet works, and since when it doesn't (ADR 0009).
	import { ApiError, type PartState } from '@lanvyr/api-client';
	import PartIcon from './PartIcon.svelte';
	import { text } from '#lib/text.ts';
	import type { useSummary } from '#lib/queries.ts';

	let { summary }: { summary: ReturnType<typeof useSummary> } = $props();

	let status = $derived.by((): { state: PartState; title: string; detail?: string } => {
		const { error, data } = summary;
		if (error instanceof ApiError && error.reason === 'unreachable') {
			return { state: 'down', ...text.unreachable };
		}
		if (error) return { state: 'unchecked', title: text.publicStatus.unknown };
		if (!data?.internet) return { state: 'unchecked', title: text.publicStatus.checking };
		const { internet: state, since } = data;
		const known = state === 'ok' || state === 'unstable' || state === 'down';
		return {
			state,
			title: text.publicStatus[known ? state : 'unknown'],
			detail:
				since === null
					? undefined
					: text.publicStatus.since(new Date(summary.dataUpdatedAt - since * 1000))
		};
	});
	let tone = $derived(
		status.state === 'down' ? 'text-bad' : status.state === 'unstable' ? 'text-warn' : ''
	);
</script>

<div role="status">
	<p class={['flex items-center gap-2 text-[28px] leading-8.5 font-semibold tracking-tight', tone]}>
		<PartIcon part="internet" state={status.state} />{status.title}
	</p>
	{#if status.detail}<p class="mt-1.5 text-ink-muted">{status.detail}</p>{/if}
</div>
