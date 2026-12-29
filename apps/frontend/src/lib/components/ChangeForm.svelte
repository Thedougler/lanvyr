<script lang="ts">
	// Changes a setting in the place where it stands, and hands the change to the dialog that confirms it.
	import { ApiError } from '@lanvyr/api-client';
	import type { Snippet } from 'svelte';
	import { waiting, type Change } from '#lib/change.svelte.ts';
	import { text } from '#lib/text.ts';

	interface Props {
		children: Snippet;
		/** What the change does to other devices. */
		effect: string;
		failed: string;
		/** Sends the change. Undefined when there was nothing to send. */
		send: () => Promise<Change | undefined>;
		onclose: () => void;
	}
	let { children, effect, failed, send, onclose }: Props = $props();
	const words = text.change;

	let failure = $state<string>();
	let busy = $state(false);

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') onclose();
	}

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		failure = undefined;
		busy = true;
		try {
			const change = await send();
			if (!change) return;
			onclose();
			waiting.start(change);
		} catch (cause) {
			const reason = cause instanceof ApiError ? cause.reason : 'failed';
			failure =
				reason === 'unreachable'
					? text.unreachable.title
					: reason === 'denied'
						? words.other
						: failed;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:window {onkeydown} />

<form {onsubmit} class="flex flex-col gap-3 py-1" autocomplete="off">
	{@render children()}
	<p class="text-[15px]" aria-live="polite">{effect}</p>
	<div class="flex flex-wrap gap-2">
		<button class="button-primary h-11" disabled={busy}>{words.apply}</button>
		<button type="button" class="button-quiet" onclick={onclose}>{words.cancel}</button>
	</div>
	<p class="text-bad empty:hidden" role="alert">{failure ?? ''}</p>
</form>
