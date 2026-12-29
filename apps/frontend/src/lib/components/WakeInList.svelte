<script lang="ts">
	// The state of a device in the list that isn't connected, with the button that wakes it.
	import type { Wake } from '@lanvyr/api-client';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import type { Device } from '#lib/network.ts';
	import { text } from '#lib/text.ts';
	import { wakerOf } from '#lib/wake.svelte.ts';

	interface Props {
		client: Device;
		/** Wake-on-LAN is on. */
		canWake: boolean;
		wake: Wake | undefined;
		/** A device is open beside the list, which leaves less room. */
		narrow: boolean;
	}
	let { client, canWake, wake, narrow }: Props = $props();
	const words = text.wake;

	let waker = $derived(wakerOf(client.mac));
	let stage = $derived(waker.stateOf(wake));
	let late = $derived(stage === 'late');
	let waiting = $derived(stage === 'waiting');
	let name = $derived(client.name ?? text.clients.unnamed);
</script>

{#if waker.failure}
	<CircleX size={16} class="shrink-0 text-bad" aria-hidden="true" />
{:else if late}
	<TriangleAlert size={16} class="shrink-0 text-warn" aria-hidden="true" />
{/if}
<!-- The button says that it's waking. Where the room is short, it also says that the device is off. -->
<span
	class={[
		waker.failure ? 'text-bad' : late && 'text-warn',
		waiting && 'sr-only',
		canWake && !waker.failure && !late && ['max-sm:sr-only', narrow && 'max-xl:sr-only']
	]}
>
	{waker.failure ? words.notSentShort : late ? words.lateShort : text.clients.left}
</span>
{#if canWake}
	<!-- Above the link that covers the row. -->
	<button
		id="wake-{client.mac}"
		class="link relative z-1 min-h-11 px-1 focus-visible:-outline-offset-2 aria-disabled:cursor-progress aria-disabled:text-ink-muted aria-disabled:no-underline"
		aria-disabled={waiting}
		aria-label={waiting ? words.wakingName(name) : words.wakeName(name)}
		onclick={() => !waiting && waker.press()}
	>
		{waiting ? words.waitingShort : words.wake}
	</button>
{/if}
