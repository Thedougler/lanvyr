<script lang="ts">
	// The networks side by side, one column each, so that a difference between two of them shows as one.
	import type { Network } from '@lanvyr/api-client';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import Icon from '@lucide/svelte/icons/network';
	import { tick, type Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import DhcpForm from '#lib/components/DhcpForm.svelte';
	import FeaturePage from '#lib/components/FeaturePage.svelte';
	import NetworkIcon from '#lib/components/NetworkIcon.svelte';
	import PortsForm from '#lib/components/PortsForm.svelte';
	import WifiForm from '#lib/components/WifiForm.svelte';
	import { useClients, useNetworks } from '#lib/queries.ts';
	import { focusSetting, linkedSetting, type LinkedSetting } from '#lib/setting.ts';
	import { text } from '#lib/text.ts';
	import {
		answerOf,
		dhcpKey,
		dhcpStopped,
		factKey,
		networkKey,
		portsKey,
		wifiKey
	} from './settings.ts';

	const networks = useNetworks();
	const clients = useClients();

	let all = $derived(networks.data?.networks ?? []);
	let known = $derived(clients.data?.checked != null && !clients.error);
	const devicesOf = ({ name }: Network) =>
		clients.data?.clients.filter((client) => client.network === name).length ?? 0;

	let unsorted = $derived(clients.data?.clients.some(({ network }) => network === null));

	/** The setting that is being changed. */
	let changing = $state<string>();
	async function stopChanging() {
		const button = `change ${changing}`;
		changing = undefined;
		await tick();
		document.getElementById(button)?.focus();
	}

	// The setting in the address, which waits until the router has answered.
	let linked = $state.raw<LinkedSetting>();
	afterNavigate(() => {
		linked = linkedSetting();
	});
	$effect(() => {
		if (!linked || !all.length) return;
		const target = linked;
		linked = undefined;
		if (target.field) changing = target.setting;
		void tick().then(() => focusSetting(target));
	});

	const words = text.networks;
	interface Fact {
		key: string;
		label: string;
		cell: Snippet<[Network]>;
		/** A row that no network has anything for is left out. */
		shown?: boolean;
		/** The first of its group, with a line above it. */
		first?: boolean;
	}
	// What people ask first, and then ports and addresses.
	let facts = $derived(
		(
			[
				{ key: 'reach', label: words.reach, cell: reach, first: true },
				{ key: 'devices', label: words.devices, cell: devices },
				{ key: 'wifi', label: words.wifi, cell: wifi, shown: all.some(({ wifi }) => wifi.length) },
				{ key: 'ports', label: words.ports, cell: ports, first: true },
				{
					key: 'vlan',
					label: words.vlan,
					cell: vlan,
					shown: all.some(({ vlans }) => vlans.length)
				},
				{ key: 'address', label: words.address, cell: address },
				{ key: 'dhcp', label: words.dhcp, cell: dhcp },
				{ key: 'ipv6', label: words.ipv6, cell: ipv6, shown: all.some(({ ipv6 }) => ipv6.length) }
			] satisfies Fact[] as Fact[]
		).filter(({ shown = true }) => shown)
	);
	const line = ({ first }: Fact) => (first ? 'mt-3 border-t border-line pt-4 pb-2.5' : 'py-2.5');

	// The browser leaves a control that gets the keyboard focus behind the names of the rows, or half past the edge.
	let names = $state<HTMLElement>();
	function uncover({ currentTarget, target }: FocusEvent & { currentTarget: HTMLElement }) {
		// Below one another, on a phone, the networks don't scroll.
		if (!names?.offsetWidth || !(target instanceof Element)) return;
		if (target === currentTarget || !target.matches(':focus-visible')) return;
		// The outline of the focus is 2 px wide, and 3 px away.
		const outline = 5;
		const { left, right } = target.getBoundingClientRect();
		const before = left - outline - names.getBoundingClientRect().right;
		const after = right + outline - currentTarget.getBoundingClientRect().right;
		if (before < 0) currentTarget.scrollBy({ left: before });
		else if (after > 0) currentTarget.scrollBy({ left: Math.min(after, before) });
	}

	// The rows of the page. The list beside them appears with the second one.
	let rows = $derived(
		all.length
			? [
					{
						id: 'all',
						Icon,
						name: words.all,
						state: words.names(all.map(({ name }) => words.name(name))),
						detail: sideBySide
					}
				]
			: []
	);
</script>

<!-- The value is the button. It lies behind the value, because a button can't hold a list. -->
{#snippet editable(key: string, label: string, value: Snippet)}
	<div class="relative isolate">
		<button
			id="change {key}"
			class="absolute -inset-x-2 -inset-y-2.5 rounded-lg hover:bg-raised focus-visible:-outline-offset-2 lg:-inset-x-3"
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
			href={resolve(`/devices/[[mac]]?network=${encodeURIComponent(network.name)}`, {})}
			class="link -my-2.5 inline-flex min-h-11 items-center"
		>
			{text.devices(count)}
		</a>
	{:else}
		<!-- A device whose network is unknown could be in this one. -->
		{@render missing(unsorted ? words.unknown : text.devices(0))}
	{/if}
{/snippet}

{#snippet wifiEntry(entry: Network['wifi'][number], key: string | undefined)}
	{const { ssid, isolated } = $derived(entry)}
	{#snippet value()}
		<span class={{ editable: key }}>{ssid ?? words.unnamed}</span>
		<span class="block text-[15px] text-ink-muted">
			{words.radio(entry)}
		</span>
		{#if isolated}
			<span class="block text-[15px] text-ink-muted">{words.isolated}</span>
		{/if}
	{/snippet}
	{#if key}
		{@render editable(key, text.changeWifi.open(ssid ?? words.unnamed), value)}
	{:else}
		{@render value()}
	{/if}
{/snippet}

{#snippet wifi(network: Network)}
	{#if network.wifi.length}
		<ul class="space-y-5">
			{#each network.wifi as entry, index (index)}
				{const key = $derived(wifiKey(network, entry))}
				<li id={key}>
					{#if key && changing === key}
						<WifiForm wifi={entry} onclose={stopChanging} />
					{:else}
						{@render wifiEntry(entry, key)}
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
		{#if dhcp?.running}
			<span class="editable">
				{#if dhcp.range}
					<span class="font-mono text-sm">{dhcp.range.from}</span>
					{words.to}
					<span class="font-mono text-sm">{dhcp.range.to}</span>
				{:else}
					{@render missing(words.fixed)}
				{/if}
			</span>
			<span class="block text-[15px] text-ink-muted">{words.lease(dhcp.lease)}</span>
		{:else}
			<span class="editable flex items-center gap-1.5 text-bad">
				<CircleX size={16} class="shrink-0" aria-hidden="true" />{words.dhcpStopped}
			</span>
		{/if}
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

{#snippet sideBySide()}
	{#if dhcpStopped(all)}<p class="mt-2 text-lg text-ink-muted">{words.dhcpStoppedHelp}</p>{/if}
	<!-- More networks than fit are reached by scrolling, with the keyboard too. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		role="region"
		aria-label={text.nav.networks}
		tabindex="0"
		onfocusin={uncover}
		class="relative mt-5 focus-visible:-outline-offset-2 lg:-mr-10 lg:grid lg:auto-cols-[minmax(12.5rem,20rem)] lg:grid-flow-col lg:overflow-x-auto lg:pr-10 lg:pb-3"
		style:grid-template-rows="auto repeat({facts.length}, auto)"
		style:grid-template-columns="9.5rem"
	>
		<!-- The names of the rows, for the eye. Each network has them for a screen reader. -->
		<div
			bind:this={names}
			aria-hidden="true"
			class="sticky left-0 z-10 row-span-full grid grid-rows-subgrid bg-surface text-ink-muted max-lg:hidden"
		>
			<span></span>
			{#each facts as fact (fact.label)}<div class={line(fact)}>{fact.label}</div>{/each}
		</div>
		{#each all as network (network.name)}
			<section
				aria-label={words.name(network.name)}
				class="max-lg:not-first-of-type:mt-10 lg:row-span-full lg:grid lg:grid-rows-subgrid"
			>
				<div class="lg:px-3">
					<h2
						id={networkKey(network)}
						tabindex="-1"
						class="found flex items-start gap-2.5 leading-6 font-semibold wrap-anywhere"
					>
						<span class="mt-0.5"><NetworkIcon name={network.name} /></span>
						{words.name(network.name)}
					</h2>
					{#if !network.up}<p class="pl-7.5 text-ink-muted">{words.down}</p>{/if}
				</div>
				<dl class="lg:contents">
					{#each facts as fact (fact.label)}
						<div
							class={[
								line(fact),
								'max-lg:grid max-lg:grid-cols-[7rem_minmax(0,1fr)] max-lg:gap-x-3 lg:px-3'
							]}
						>
							<dt class="text-ink-muted lg:sr-only">{fact.label}</dt>
							<dd id={factKey(fact.key, network)} tabindex="-1" class="found min-w-0 wrap-anywhere">
								{@render fact.cell(network)}
							</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/each}
	</div>
{/snippet}

<FeaturePage
	name={text.nav.networks}
	source={networks}
	answer={networks.data ? answerOf(all) : words.loading}
	{rows}
	href={(row?: string) => resolve('/networks/[[row]]', row ? { row } : {})}
/>
