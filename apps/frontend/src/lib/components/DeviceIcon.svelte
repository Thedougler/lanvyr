<script lang="ts">
	// A guess from the device's name, so it only decorates the name beside it.
	import type { Client } from '@lanvyr/api-client';
	import EthernetPort from '@lucide/svelte/icons/ethernet-port';
	import HardDrive from '@lucide/svelte/icons/hard-drive';
	import Laptop from '@lucide/svelte/icons/laptop-minimal';
	import Phone from '@lucide/svelte/icons/smartphone';
	import Printer from '@lucide/svelte/icons/printer';
	import Speaker from '@lucide/svelte/icons/speaker';
	import Tablet from '@lucide/svelte/icons/tablet';
	import Tv from '@lucide/svelte/icons/tv';
	import Wifi from '@lucide/svelte/icons/wifi';

	let { client }: { client: Client } = $props();

	const guesses: [RegExp, typeof Laptop][] = [
		[/printer|epson|brother|canon|officejet|laserjet/i, Printer],
		[/speaker|sonos|homepod|echo/i, Speaker],
		[/tablet|ipad/i, Tablet],
		[/phone|pixel|galaxy|android/i, Phone],
		[/\btv\b|bravia|chromecast|roku|shield/i, Tv],
		[/\bnas\b|synology|diskstation|truenas|server/i, HardDrive],
		[/laptop|macbook|notebook|thinkpad|desktop|\bpc\b|imac/i, Laptop]
	];
	let Icon = $derived(
		guesses.find(([pattern]) => pattern.test((client.name ?? '').replaceAll('-', ' ')))?.[1] ??
			(client.connection.type === 'wifi' ? Wifi : EthernetPort)
	);
</script>

<Icon size={20} class="shrink-0" aria-hidden="true" />
