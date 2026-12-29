<script lang="ts">
	// A part of the network as its own icon. A sign takes its place only when something is wrong.
	import type { PartName, PartState } from '@lanvyr/api-client';
	import Building from '@lucide/svelte/icons/building';
	import Cable from '@lucide/svelte/icons/cable';
	import EthernetPort from '@lucide/svelte/icons/ethernet-port';
	import Exclamation from '@lucide/svelte/icons/triangle-alert';
	import Globe from '@lucide/svelte/icons/globe';
	import Router from '@lucide/svelte/icons/router';
	import Wifi from '@lucide/svelte/icons/wifi';
	import X from '@lucide/svelte/icons/x';
	import { scale } from 'svelte/transition';
	import { pop } from '#lib/motion.ts';

	let { part, state }: { part: PartName; state: PartState } = $props();

	const parts: Record<PartName, typeof Globe> = {
		internet: Globe,
		provider: Building,
		cable: Cable,
		router: Router,
		wifi: Wifi,
		wired: EthernetPort
	};
	const looks: Record<PartState, string> = {
		ok: '',
		unstable: 'bg-warn text-canvas',
		down: 'bg-bad text-canvas',
		off: 'text-ink-muted',
		blocked: 'border border-dashed border-ink-muted text-ink-muted',
		unchecked: 'border border-dashed border-edge text-ink-muted'
	};
	let Sign = $derived(state === 'down' ? X : state === 'unstable' ? Exclamation : undefined);
	let Icon = $derived(Sign ?? parts[part]);
	let size = $derived(state === 'ok' || state === 'off' ? 20 : 16);
</script>

<!-- The text beside it says the same. The icon alone lines up with the text above it, and a sign stands out from there. -->
{#key state}
	<span
		in:scale={pop()}
		class={['-ml-1 grid size-7 shrink-0 place-items-center rounded-full', looks[state]]}
		aria-hidden="true"
	>
		<Icon {size} strokeWidth={Sign ? 2.6 : 1.8} />
	</span>
{/key}
