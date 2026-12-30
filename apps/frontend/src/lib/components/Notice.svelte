<script lang="ts">
	// In place of a page whose data can't be read.
	import { noticeOf } from '#lib/notice.ts';
	import { text } from '#lib/text.ts';

	interface Props {
		error: Error;
		/** When the router last answered, in milliseconds. */
		last: number;
		/** In place of the dashboard's verdict, in its size. */
		verdict?: boolean;
	}
	let { error, last, verdict = false }: Props = $props();

	let notice = $derived(noticeOf(error));
</script>

<svelte:head><title>{notice.title} · {text.product}</title></svelte:head>

<div role="alert" class="max-w-[65ch]">
	<h1 class={verdict ? 'title' : 'answer'}>{notice.title}</h1>
	<p class="mt-2 text-lg text-ink-muted">{notice.detail}</p>
	{#if last}<p class="mt-6 text-ink-muted">{text.lastAnswer(new Date(last))}</p>{/if}
</div>
