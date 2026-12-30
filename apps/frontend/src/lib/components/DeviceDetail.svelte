<script lang="ts">
	// How a device reaches the internet, and what the router knows about it.
	import type { PartName, PartState } from '@lanvyr/api-client';
	import { resolve } from '$app/paths';
	import PartIcon from '#lib/components/PartIcon.svelte';
	import WakeOnLan from '#lib/components/WakeOnLan.svelte';
	import { currentState, devicesOf, findPart, isWeak, signalOf } from '#lib/network.ts';
	import { useClients, useHealth } from '#lib/queries.ts';
	import { text } from '#lib/text.ts';

	let { mac }: { mac: string } = $props();

	const clients = useClients();
	const health = useHealth();

	let client = $derived(
		clients.data && devicesOf(clients.data).find((client) => client.mac === mac)
	);
	let weak = $derived(client ? isWeak(client) : false);
	// Without an answer, both states are "not checked".
	let current = $derived(health.error ? undefined : health.data);
	let internet = $derived(currentState(findPart(current, 'internet')));
	let router = $derived(currentState(findPart(current, 'router')));
	let offline = $derived(current?.problem != null);

	let link = $derived.by((): { label: string; value: string; state: PartState } | undefined => {
		if (!client) return;
		const { connection } = client;
		if (connection.type === 'wired') {
			return {
				label: text.clients.wired,
				value: text.connected(connection.speed),
				state: 'ok'
			};
		}
		const strength = text.clients.strength[signalOf(client)];
		return {
			label: text.clients.wifi(connection.band),
			value:
				connection.signal === null
					? strength
					: `${strength}, ${text.clients.dBm(connection.signal)}`,
			state: weak ? 'unstable' : connection.signal === null ? 'unchecked' : 'ok'
		};
	});

	const at = (age: number) => new Date(clients.dataUpdatedAt - age * 1000);
</script>

{#snippet step(part: PartName, state: PartState, label: string, value: string)}
	<li class="flex items-center gap-3 py-1.5">
		<PartIcon {part} {state} />
		<span class="w-31 shrink-0 font-medium">{label}</span>
		<span
			class={state === 'down' ? 'text-bad' : state === 'unstable' ? 'text-warn' : 'text-ink-muted'}
		>
			{value}
		</span>
	</li>
{/snippet}

{#if clients.data && client && link}
	<div class="max-w-160">
		{#if client.left}
			<p class="mt-2 text-ink-muted">{text.client.left}</p>
		{:else}
			<ul class="mt-5" aria-label={text.client.path}>
				{@render step('internet', internet, text.parts.internet, text.states[internet])}
				{@render step('router', router, text.parts.router, text.states[router])}
				{@render step(client.connection.type, link.state, link.label, link.value)}
			</ul>
			{#if offline || (internet === 'unstable' && !weak)}
				<p class="mt-4">
					<a href={resolve('/')} class="link">
						{offline ? text.client.internetDown : text.client.seeWhy}
					</a>
				</p>
			{:else if weak}
				<p class="mt-4 max-w-[60ch]">{text.client.tryWeak}</p>
			{/if}
		{/if}
		<dl class="mt-7 grid grid-cols-[auto_1fr] gap-x-5.5 gap-y-2 text-[15px]">
			<dt class="text-ink-muted">{text.client.address}</dt>
			<dd class={client.address && 'font-mono text-sm leading-6'}>
				{client.address ?? text.client.unknown}
			</dd>
			<dt class="text-ink-muted">{text.client.network}</dt>
			<dd>{client.network ? text.networks.name(client.network) : text.client.unknown}</dd>
			<dt class="text-ink-muted">{text.client.mac}</dt>
			<dd class="font-mono text-sm leading-6">{client.mac}</dd>
			<dt class="text-ink-muted">{client.left ? text.client.leftSince : text.client.since}</dt>
			<dd>
				{client.since === null
					? text.client.before(at(clients.data.started))
					: text.client.at(at(client.since))}
			</dd>
		</dl>
		{#if client.connection.type === 'wired'}<WakeOnLan {mac} left={client.left ?? false} />{/if}
	</div>
{/if}
