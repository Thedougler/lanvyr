<script lang="ts">
	// A guess from the network's name, so it only decorates the name beside it.
	import Briefcase from '@lucide/svelte/icons/briefcase';
	import Cctv from '@lucide/svelte/icons/cctv';
	import DoorOpen from '@lucide/svelte/icons/door-open';
	import House from '@lucide/svelte/icons/house';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Network from '@lucide/svelte/icons/network';
	import Server from '@lucide/svelte/icons/server';
	import Wrench from '@lucide/svelte/icons/wrench';

	let { name }: { name: string } = $props();

	const guesses: [RegExp, typeof Network][] = [
		[/^(lan|home|main)$/i, House],
		[/guest|visitor/i, DoorOpen],
		[/iot|smart|things/i, Lightbulb],
		[/cam|cctv/i, Cctv],
		[/mgmt|manage|admin/i, Wrench],
		[/work|office/i, Briefcase],
		[/server|lab|dmz/i, Server]
	];
	let Icon = $derived(guesses.find(([pattern]) => pattern.test(name))?.[1] ?? Network);
</script>

<Icon size={20} strokeWidth={1.8} class="shrink-0" aria-hidden="true" />
