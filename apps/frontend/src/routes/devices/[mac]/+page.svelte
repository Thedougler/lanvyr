<script lang="ts">
	import type { PartName, PartState } from '@lanvyr/api-client';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import X from '@lucide/svelte/icons/x';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import PartIcon from '#lib/components/PartIcon.svelte';
	import WakeOnLan from '#lib/components/WakeOnLan.svelte';
	import { currentState, devicesOf, findPart, isWeak, signalOf } from '#lib/network.ts';
	import { useClients, useHealth } from '#lib/queries.ts';
	import { text } from '#lib/text.ts';

	const clients = useClients();
	const health = useHealth();

	let mac = $derived(page.params.mac ?? '');
	let client = $derived(
		clients.data && devicesOf(clients.data).find((client) => client.mac === mac)
	);
	let name = $derived(client ? (client.name ?? text.clients.unnamed) : text.client.gone);
	let weak = $derived(client ? isWeak(client) : false);
	// Without an answer, both states are "not checked".
	let current = $derived(health.error ? undefined : health.data);
	let internet = $derived(currentState(findPart(current, 'internet')));
	let router = $derived(currentState(findPart(current, 'router')));
	let offline = $derived(current?.problem != null);
	let heading = $state<HTMLElement>();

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

	// Says which device opened, also to a screen reader.
	let arrived = $state(false);
	afterNavigate(() => (arrived = true));
	$effect(() => {
		if (!arrived || !heading) return;
		heading.focus();
		arrived = false;
	});

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') void goto(resolve('/devices'), { reset: false });
	}
</script>

<svelte:head><title>{name} · {text.product}</title></svelte:head>
<svelte:window {onkeydown} />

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

<section
	data-panel
	aria-labelledby="device"
	class="px-6 pt-4 pb-14 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-l lg:border-line lg:bg-surface lg:px-8.5 lg:pt-10"
>
	<a
		href={resolve('/devices')}
		data-sveltekit-reset="false"
		class="link mb-3 inline-flex min-h-11 items-center gap-2 lg:hidden"
	>
		<ArrowLeft size={18} aria-hidden="true" />{text.client.back}
	</a>
	{#if clients.data?.checked != null}
		<div class="flex items-start justify-between gap-4">
			<div class="min-w-0">
				<h1
					id="device"
					bind:this={heading}
					tabindex="-1"
					class="text-[26px] leading-tight font-semibold tracking-tight wrap-anywhere focus-visible:outline-none"
				>
					{name}
				</h1>
			</div>
			<a
				href={resolve('/devices')}
				data-sveltekit-reset="false"
				aria-label={text.client.close}
				class="-mt-1.5 -mr-3 hidden size-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink lg:grid"
			>
				<X size={20} />
			</a>
		</div>
		{#if client && link}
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
				<dd class="font-mono text-sm leading-6">{client.address ?? text.client.unknown}</dd>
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
		{/if}
	{:else if clients.data}
		<h1 id="device" class="title">{text.clients.loading}</h1>
	{/if}
</section>
