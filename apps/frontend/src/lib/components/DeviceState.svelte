<script lang="ts">
	// Below the name of a device in the list: its address, or what is wrong in its place.
	import type { Wake } from '@lanvyr/api-client';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Unplug from '@lucide/svelte/icons/unplug';
	import { signalOf, type Device } from '#lib/network.ts';
	import { text } from '#lib/text.ts';
	import { wakerOf } from '#lib/wake.svelte.ts';
	import SignalBars from './SignalBars.svelte';

	let { client, wake }: { client: Device; wake: Wake | undefined } = $props();

	let waker = $derived(wakerOf(client.mac));
	let dBm = $derived(client.connection.type === 'wifi' ? client.connection.signal : null);
	let signal = $derived(signalOf(client));
</script>

{#snippet says(Sign: typeof Unplug, words: string, tone?: string)}
	<span class={['flex items-center gap-1.5 whitespace-nowrap', tone]}>
		<Sign size={16} class="shrink-0" aria-hidden="true" />{words}
	</span>
{/snippet}

{#if client.left && waker.failure}
	{@render says(CircleX, text.wake.notSentShort, 'text-bad')}
{:else if client.left && waker.stateOf(wake) === 'late'}
	{@render says(TriangleAlert, text.wake.lateShort, 'text-warn')}
{:else if client.left}
	{@render says(Unplug, text.clients.left)}
{:else if signal === 'weak' || signal === 'veryWeak'}
	<span class="flex items-center gap-1.5 text-warn">
		<SignalBars signal={dBm} />{text.clients.signal[signal]}
	</span>
{:else if client.address}
	<span class="font-mono text-sm">{client.address}</span>
{:else}
	{text.clients.noAddress}
{/if}
