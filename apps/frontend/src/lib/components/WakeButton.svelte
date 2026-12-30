<script lang="ts">
	// Wakes a device from its row in the list.
	import type { Wake } from '@lanvyr/api-client';
	import type { Device } from '#lib/network.ts';
	import { text } from '#lib/text.ts';
	import { wakerOf } from '#lib/wake.svelte.ts';

	let { client, wake }: { client: Device; wake: Wake | undefined } = $props();
	const words = text.wake;

	let waker = $derived(wakerOf(client.mac));
	let waiting = $derived(waker.stateOf(wake) === 'waiting');
	let name = $derived(client.name ?? text.clients.unnamed);
</script>

<!-- Above the link that covers the row. -->
<button
	id="wake-{client.mac}"
	class="link relative z-1 -mr-1 min-h-11 px-1 focus-visible:-outline-offset-2 aria-disabled:cursor-progress aria-disabled:text-ink-muted aria-disabled:no-underline"
	aria-disabled={waiting}
	aria-label={waiting ? words.wakingName(name) : words.wakeName(name)}
	onclick={() => !waiting && waker.press()}
>
	{waiting ? words.waitingShort : words.wake}
</button>
