<script lang="ts">
	// The networks side by side, one column each, so that a difference between two of them shows as one.
	import type { Network } from '@lanvyr/api-client';
	import EthernetPort from '@lucide/svelte/icons/ethernet-port';
	import Hash from '@lucide/svelte/icons/hash';
	import Laptop from '@lucide/svelte/icons/laptop-minimal';
	import ListOrdered from '@lucide/svelte/icons/list-ordered';
	import Router from '@lucide/svelte/icons/router';
	import Tag from '@lucide/svelte/icons/tag';
	import Waypoints from '@lucide/svelte/icons/waypoints';
	import Wifi from '@lucide/svelte/icons/wifi';
	import { tick, type Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import DhcpForm from '#lib/components/DhcpForm.svelte';
	import FactIcon from '#lib/components/FactIcon.svelte';
	import NetworkIcon from '#lib/components/NetworkIcon.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PortsForm from '#lib/components/PortsForm.svelte';
	import WifiForm from '#lib/components/WifiForm.svelte';
	import { useClients, useNetworks } from '#lib/queries.ts';
	import { text } from '#lib/text.ts';

	const networks = useNetworks();
	const clients = useClients();

	let all = $derived(networks.data?.networks ?? []);
	let known = $derived(clients.data?.checked != null && !clients.error);
	const devicesOf = ({ name }: Network) =>
		clients.data?.clients.filter((client) => client.network === name).length ?? 0;

	let unsorted = $derived(clients.data?.clients.some(({ network }) => network === null));

	// The setting that is being changed. Every answer of the router brings new objects, so a Wi-Fi goes by its interfaces.
	const keyOf = ({ sections }: Network['wifi'][number]) => sections.join(' ');
	const dhcpKey = ({ name }: Network) => `dhcp:${name}`;
	const portsKey = ({ name }: Network) => `ports:${name}`;
	let changing = $state<string>();
	async function stopChanging() {
		const button = `change ${changing}`;
		changing = undefined;
		await tick();
		document.getElementById(button)?.focus();
	}

	const words = text.networks;
	let facts = $derived(
		(
			[
				{ Icon: Waypoints, label: words.reach, cell: reach, shown: true },
				{ Icon: Laptop, label: words.devices, cell: devices, shown: true },
				{ Icon: Wifi, label: words.wifi, cell: wifi, shown: all.some(({ wifi }) => wifi.length) },
				{ Icon: EthernetPort, label: words.ports, cell: ports, shown: true },
				{ Icon: Tag, label: words.vlan, cell: vlan, shown: all.some(({ vlans }) => vlans.length) },
				{ Icon: Router, label: words.address, cell: address, shown: true },
				{ Icon: ListOrdered, label: words.dhcp, cell: dhcp, shown: true },
				{ Icon: Hash, label: words.ipv6, cell: ipv6, shown: all.some(({ ipv6 }) => ipv6.length) }
			] satisfies {
				Icon: typeof Wifi;
				label: string;
				cell: Snippet<[Network]>;
				shown: boolean;
			}[]
		).filter(({ shown }) => shown)
	);
</script>

<svelte:head><title>{text.nav.networks} · {text.product}</title></svelte:head>

<!-- The value is the button. It lies behind the value, because a button can't hold a list. -->
{#snippet editable(key: string, label: string, value: Snippet)}
	<div class="relative isolate">
		<button
			id="change {key}"
			class="absolute -inset-x-2 -inset-y-2.5 rounded-lg hover:bg-raised lg:-inset-x-3"
			aria-label={label}
			onclick={() => (changing = key)}
		></button>
		<div class="pointer-events-none relative">{@render value()}</div>
	</div>
{/snippet}

{#snippet missing(value: string)}<span class="text-ink-muted">{value}</span>{/snippet}

{#snippet reach({ reach }: Network)}
	{#if reach?.length}
		<ul>
			{#each reach as { to, name, traffic } (`${to} ${name}`)}
				<li>
					{to === 'internet' ? words.internet : words.name(name ?? '')}{#if traffic === 'some'},
						<span class="whitespace-nowrap text-ink-muted">{words.some}</span>{/if}
				</li>
			{/each}
		</ul>
	{:else}
		{@render missing(reach ? words.nothing : words.unknown)}
	{/if}
{/snippet}

{#snippet devices(network: Network)}
	{const count = $derived(devicesOf(network))}
	{#if !known}
		{@render missing(words.unknown)}
	{:else if count}
		<a
			href={resolve(`/devices?network=${encodeURIComponent(network.name)}`)}
			class="link -my-2.5 inline-flex min-h-11 items-center"
		>
			{text.devices(count)}
		</a>
	{:else}
		<!-- A device whose network is unknown could be in this one. -->
		{@render missing(unsorted ? words.unknown : text.devices(0))}
	{/if}
{/snippet}

{#snippet wifiEntry(entry: Network['wifi'][number])}
	{const { ssid, security, bands, isolated, sections } = $derived(entry)}
	{#snippet value()}
		<span class={{ editable: sections.length }}>{ssid ?? words.unnamed}</span>
		<span class="block text-[15px] text-ink-muted">
			{[
				...(bands.length ? [words.bands(bands)] : []),
				security ? words.security[security] : words.unknown
			].join(', ')}
		</span>
		{#if isolated}
			<span class="block text-[15px] text-ink-muted">{words.isolated}</span>
		{/if}
	{/snippet}
	{#if sections.length}
		{@render editable(keyOf(entry), text.changeWifi.open(ssid ?? words.unnamed), value)}
	{:else}
		{@render value()}
	{/if}
{/snippet}

{#snippet wifi({ wifi }: Network)}
	{#if wifi.length}
		<ul class="space-y-5">
			{#each wifi as entry, index (index)}
				<li>
					{#if changing === keyOf(entry)}
						<WifiForm wifi={entry} onclose={stopChanging} />
					{:else}
						{@render wifiEntry(entry)}
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		{@render missing(words.noWifi)}
	{/if}
{/snippet}

{#snippet portList({ ports }: Network)}
	{#if ports.length}
		<ul class="flex flex-wrap gap-x-3">
			{#each ports as { name, tagged } (`${name} ${tagged}`)}
				<li>
					{name}
					{#if tagged}<span class="text-ink-muted">{words.tagged}</span>{/if}
				</li>
			{/each}
		</ul>
	{:else}
		{@render missing(words.noPorts)}
	{/if}
{/snippet}

{#snippet ports(network: Network)}
	{const { membership, name } = $derived(network)}
	{#snippet value()}<div class="editable">{@render portList(network)}</div>{/snippet}
	{#if !membership}
		{@render portList(network)}
	{:else if changing === portsKey(network)}
		<PortsForm {network} {all} {membership} onclose={stopChanging} />
	{:else}
		{@render editable(portsKey(network), text.changePorts.open(words.name(name)), value)}
	{/if}
{/snippet}

{#snippet vlan({ vlans }: Network)}
	{#if vlans.length}{words.vlans(vlans)}{:else}{@render missing(words.noVlan)}{/if}
{/snippet}

{#snippet address({ address }: Network)}
	{#if address}
		<span class="font-mono text-sm">{address.address}/{address.mask}</span>
	{:else}
		{@render missing(words.noAddress)}
	{/if}
{/snippet}

{#snippet dhcp(network: Network)}
	{const { dhcp, name } = $derived(network)}
	{#snippet value()}
		<span class="editable">
			{#if dhcp?.range}
				<span class="font-mono text-sm">{dhcp.range.from}</span>
				{words.to}
				<span class="font-mono text-sm">{dhcp.range.to}</span>
			{:else}
				{@render missing(words.fixed)}
			{/if}
		</span>
		<span class="block text-[15px] text-ink-muted">{words.lease(dhcp?.lease ?? null)}</span>
	{/snippet}
	{#if !dhcp}
		{@render missing(words.noDhcp)}
	{:else if changing === dhcpKey(network)}
		<DhcpForm {network} {dhcp} onclose={stopChanging} />
	{:else}
		{@render editable(dhcpKey(network), text.changeDhcp.open(words.name(name)), value)}
	{/if}
{/snippet}

{#snippet ipv6({ ipv6 }: Network)}
	{#if ipv6.length}
		<ul class="font-mono text-sm leading-6 wrap-anywhere">
			{#each ipv6 as { address, mask } (address)}<li>{address}/{mask}</li>{/each}
		</ul>
	{:else}
		{@render missing(words.noIpv6)}
	{/if}
{/snippet}

<main class="mx-auto w-full max-w-332 min-w-0 px-6 pt-5 pb-14 lg:px-12 lg:pt-10">
	{#if networks.error}
		<Notice error={networks.error} last={networks.dataUpdatedAt} />
	{:else}
		<div role="status">
			<h1 class={all.length ? 'sr-only' : 'title'}>
				{networks.data ? words.title(all.length) : words.loading}
			</h1>
		</div>
		{#if all.length}
			<!-- More networks than fit are reached by scrolling, with the keyboard too. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				role="region"
				aria-label={text.nav.networks}
				tabindex="0"
				class="relative lg:-mr-12 lg:-ml-3 lg:grid lg:auto-cols-[minmax(12.5rem,20rem)] lg:grid-flow-col lg:overflow-x-auto lg:pr-12 lg:pb-3"
				style:grid-template-rows="auto repeat({facts.length}, auto)"
				style:grid-template-columns="3.5rem"
			>
				<div
					class="sticky left-0 z-10 row-span-full grid grid-rows-subgrid bg-canvas pl-3 max-lg:hidden"
				>
					<span></span>
					{#each facts as { Icon, label } (label)}
						<div class="border-t border-line py-3"><FactIcon {Icon} {label} /></div>
					{/each}
				</div>
				{#each all as network (network.name)}
					<section
						aria-label={words.name(network.name)}
						class="max-lg:not-first-of-type:mt-10 lg:row-span-full lg:grid lg:grid-rows-subgrid"
					>
						<div class="pr-6 pb-3">
							<h2 class="flex items-start gap-2.5 text-lg leading-6 font-semibold wrap-anywhere">
								<span class="mt-0.5"><NetworkIcon name={network.name} /></span>
								{words.name(network.name)}
							</h2>
							{#if !network.up}<p class="pl-7.5 text-ink-muted">{words.down}</p>{/if}
						</div>
						<dl class="lg:contents">
							{#each facts as { Icon, label, cell } (label)}
								<div
									class="border-t border-line py-3 max-lg:grid max-lg:grid-cols-[1.75rem_minmax(0,1fr)] max-lg:gap-x-2 lg:pr-6"
								>
									<dt>
										<span class="sr-only max-lg:hidden">{label}</span>
										<span class="lg:hidden"><FactIcon {Icon} {label} /></span>
									</dt>
									<dd class="min-w-0 wrap-anywhere">{@render cell(network)}</dd>
								</div>
							{/each}
						</dl>
					</section>
				{/each}
			</div>
		{/if}
	{/if}
</main>
