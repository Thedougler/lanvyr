<script lang="ts">
	// In place of a page whose data can't be read.
	import { ApiError } from '@lanvyr/api-client';
	import { text } from '#lib/text.ts';

	let { error, last }: { error: Error; last: number } = $props();

	let notice = $derived(
		error instanceof ApiError && error.reason === 'unreachable'
			? text.unreachable
			: error instanceof ApiError && error.reason === 'missing'
				? text.notRunning
				: text.failed
	);
</script>

<svelte:head><title>{notice.title} · {text.product}</title></svelte:head>

<div role="alert" class="max-w-[65ch]">
	<h1 class="title">{notice.title}</h1>
	<p class="mt-2 text-lg text-ink-muted">{notice.detail}</p>
	{#if last}<p class="mt-6 text-ink-muted">{text.lastAnswer(new Date(last))}</p>{/if}
</div>
