<script lang="ts">
	import type { PartName, PartState } from '@lanvyr/api-client';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { resolve } from '$app/paths';
	import { slide } from 'svelte/transition';
	import { clock } from '#lib/clock.svelte.ts';
	import DeviceIcon from '#lib/components/DeviceIcon.svelte';
	import Help from '#lib/components/Help.svelte';
	import History from '#lib/components/History.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PartIcon from '#lib/components/PartIcon.svelte';
	import SignalBars from '#lib/components/SignalBars.svelte';
	import {
		currentState,
		findPart,
		incidents,
		isWeak,
		MERGE,
		signalOf,
		sortClients,
		stateAt,
		wholeNetwork
	} from '#lib/network.ts';
	import { lasting } from '#lib/motion.ts';
	import { useClients, useHealth } from '#lib/queries.ts';
	import { text } from '#lib/text.ts';

	const health = useHealth();
	const clients = useClients();

	const names: PartName[] = ['internet', 'provider', 'cable', 'router', 'wifi', 'wired'];

	let data = $derived(health.data);
	/** When the router answered. The board stands before that too, with nothing checked. */
	let end = $derived(health.dataUpdatedAt || clock.now);
	/** The moment that was this many seconds before the router answered. */
	const at = (age: number) => new Date(health.dataUpdatedAt - age * 1000);

	type Incident = ReturnType<typeof incidents>[number];

	// The moment the board shows instead of now, in milliseconds: under the pointer, or in the middle of an incident.
	let pointed = $state<number>();
	let chosen = $state<{ incident: Incident; ended: number; moment: number }>();
	let moment = $derived(pointed ?? chosen?.moment);

	const ended = ({ to }: Incident) => at(to).getTime();
	// Every answer gives ages in whole seconds, so the end of an incident moves a little. Two of the same kind are at
	// least MERGE apart.
	const isChosen = (incident: Incident) =>
		chosen?.incident.part === incident.part &&
		chosen.incident.state === incident.state &&
		chosen.incident.problem === incident.problem &&
		Math.abs(chosen.ended - ended(incident)) < MERGE * 1000;
	function choose(incident: Incident) {
		chosen = isChosen(incident)
			? undefined
			: { incident, ended: ended(incident), moment: at(incident.middle).getTime() };
	}

	let states = $derived(
		Object.fromEntries(names.map((name) => [name, currentState(findPart(data, name))])) as Record<
			PartName,
			PartState
		>
	);

	let devices = $derived(
		clients.error || clients.data?.checked == null ? undefined : clients.data.clients
	);
	let weak = $derived(sortClients(devices?.filter(isWeak) ?? []));

	/** What is wrong, and the row that says what to try. */
	let trouble = $derived.by(
		(): { topic: Parameters<typeof Help>[1]['topic']; row: PartName } | undefined => {
			if (!data) return;
			if (data.problem) {
				const row = names.find((name) => states[name] === 'down') ?? 'internet';
				return { topic: data.problem, row };
			}
			if (states.internet === 'unstable') return { topic: 'unstable', row: 'internet' };
			if (states.wired === 'down') return { topic: 'wired', row: 'wired' };
			if (states.wifi === 'down') return { topic: 'wifi', row: 'wifi' };
		}
	);

	let verdict = $derived.by(() => {
		const { verdict } = text;
		if (data?.checked == null) return verdict.checking;
		if (data.problem) return verdict.problems[data.problem];
		if (states.internet === 'unchecked') return verdict.unchecked;
		return trouble ? verdict[trouble.topic as 'unstable' | 'wired' | 'wifi'] : verdict.ok;
	});

	function now(name: PartName): string {
		const state = states[name];
		if (data?.checked == null) return text.checking;
		if (state === 'blocked' || state === 'unchecked' || state === 'off' || state === 'unstable')
			return text.states[state];
		switch (name) {
			case 'internet':
				if (state === 'down') return data.problem === 'dns' ? text.namesFail : text.noAnswer;
				return data.latency.internet ? text.answers(data.latency.internet) : text.states.ok;
			case 'provider':
				if (state === 'down') return data.problem === 'address' ? text.noAddress : text.noAnswer;
				return data.latency.provider ? text.answers(data.latency.provider) : text.states.ok;
			case 'cable':
				if (state === 'down') return data.problem === 'uplink' ? text.notSetUp : text.unplugged;
				return text.connected(data.speed);
			case 'router':
				return text.uptime(data.uptime);
			case 'wifi':
			case 'wired': {
				if (state === 'down') return text.states.down;
				if (!devices) return text.states.ok;
				return text.devices(devices.filter(({ connection }) => connection.type === name).length);
			}
		}
	}

	// A router without Wi-Fi has no such row.
	let rows = $derived(
		data?.checked == null ? names : names.filter((name) => findPart(data, name) !== undefined)
	);
	let past = $derived(data ? incidents(data) : []);
	const signs = {
		down: [CircleX, 'text-bad'],
		unstable: [TriangleAlert, 'text-warn'],
		unchecked: [CircleDashed, 'text-ink-muted']
	} as const;
	const tone = (state: PartState) =>
		state === 'down' ? 'text-bad' : state === 'unstable' ? 'text-warn' : 'text-ink-muted';

	function happened({ part, state, problem, count }: Incident): string {
		const { happened } = text;
		const what =
			state === 'down'
				? ((problem && happened.problems[problem]) ?? happened.parts[part])
				: happened[state];
		return what + happened.interrupted(count);
	}
</script>

<svelte:window
	onkeydown={({ key }) => {
		if (key === 'Escape') chosen = undefined;
	}}
	onpointerdown={({ target }) => {
		if (!(target as Element).closest('[data-incident]')) chosen = undefined;
	}}
/>
<svelte:head><title>{verdict} · {text.product}</title></svelte:head>

<main class="mx-auto w-full max-w-332 px-6 pt-5 pb-14 lg:px-12 lg:pt-10">
	{#if health.error}
		<Notice error={health.error} last={health.dataUpdatedAt} verdict />
	{:else}
		<div role="status"><h1 class="title">{verdict}</h1></div>
		<div class="mt-6 lg:mt-8">
			<History
				segments={data && data.checked !== null ? wholeNetwork(data) : undefined}
				{end}
				{moment}
				bind:pointed
			/>
		</div>

		<!-- What to try gets the full width. The rows stay where they are. -->
		<div
			class={[
				'mt-6 grid grid-cols-1 items-start gap-6 lg:mt-8',
				!trouble && (past.length || weak.length) && 'xl:grid-cols-2'
			]}
		>
			<ul aria-label={text.partColumn} class="frame">
				{#each rows as name (name)}
					{const part = $derived(findPart(data, name))}
					{const past = $derived(
						moment === undefined || !part ? undefined : stateAt(part, (end - moment) / 1000)
					)}
					{const state = $derived(past ?? states[name])}
					<li class="py-2">
						<div class="flex items-center gap-3">
							<PartIcon part={name} {state} />
							<span class="shrink-0 font-medium lg:w-44">{text.parts[name]}</span>
							<span class={['max-lg:ml-auto max-lg:text-right', tone(state)]}>
								{past ? text.states[past] : now(name)}
							</span>
						</div>
						{#if data && trouble?.row === name}
							<!-- It is about now, so it steps back while the board shows the past. -->
							<div
								transition:slide={lasting(240)}
								class={['transition-opacity', moment !== undefined && 'opacity-40']}
							>
								<Help topic={trouble.topic} health={data} {at} />
							</div>
						{/if}
					</li>
				{/each}
			</ul>

			{#if past.length || weak.length}
				<div
					class={['frame grid grid-cols-1 gap-x-12 lg:grid-cols-2', !trouble && 'xl:grid-cols-1']}
				>
					{#if past.length}
						<ul aria-label={text.happened.title}>
							<!-- Counted from the oldest, so that a button stays the same one when its age grows. -->
							{#each past.slice(0, 8) as incident, index (past.length - index)}
								{const [Sign, color] = $derived(signs[incident.state])}
								<li>
									<button
										data-incident
										aria-pressed={isChosen(incident)}
										class="item aria-pressed:bg-raised"
										onclick={() => choose(incident)}
									>
										<Sign size={20} class={['shrink-0', color]} aria-hidden="true" />
										<span class="flex grow flex-wrap justify-between gap-x-4">
											{happened(incident)}
											<span class="text-ink-muted tabular-nums">
												{text.happened.when(at(incident.from), incident.from - incident.to)}
											</span>
										</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
					{#if weak.length}
						<ul aria-label={text.weakSignal}>
							{#each weak.slice(0, 5) as client (client.mac)}
								<li>
									<a href={resolve('/devices/[[mac]]', { mac: client.mac })} class="item">
										<DeviceIcon {client} />
										<span class="min-w-0 truncate">{client.name ?? text.clients.unnamed}</span>
										<span class="ml-auto flex shrink-0 items-center gap-2.5 text-warn">
											{#if client.connection.type === 'wifi'}
												<SignalBars signal={client.connection.signal} />
											{/if}
											{text.clients.strength[signalOf(client)]}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/if}
		</div>
	{/if}
</main>
