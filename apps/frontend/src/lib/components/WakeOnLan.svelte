<script lang="ts">
	// Turns Wake-on-LAN on, wakes a wired device, and says when it's back.
	import { ApiError, turnFeature } from '@lanvyr/api-client';
	import { tick } from 'svelte';
	import { resolve } from '$app/paths';
	import PartIcon from '#lib/components/PartIcon.svelte';
	import { queryClient, useClients, useFeatures, useHealth } from '#lib/queries.ts';
	import { session } from '#lib/session.svelte.ts';
	import { text } from '#lib/text.ts';
	import { startTurning, turned, wakerOf } from '#lib/wake.svelte.ts';

	interface Props {
		mac: string;
		/** It isn't connected, so waking it is what somebody came for. */
		left: boolean;
	}
	let { mac, left }: Props = $props();
	const words = text.wake;

	const clients = useClients();
	const features = useFeatures();
	const health = useHealth();
	let waker = $derived(wakerOf(mac));

	let feature = $derived(features.data?.features.find(({ feature }) => feature === 'wake_on_lan'));
	let turning = $state<'checking' | 'removing'>();
	let asking = $state(false);
	let unanswered = $state<string>();
	let step = $derived(feature?.step ?? turning);
	let down = $derived(health.data?.problem != null);
	// The router has to download it.
	let offline = $derived(down && !feature?.installed);
	let refusal = $derived(turned[mac] ? feature?.failure : null);

	// Also after a reload, and on the page of another device.
	$effect(() => {
		if (step) turned[mac] = true;
	});

	let wake = $derived(clients.data?.wakes.find((wake) => wake.mac === mac));
	let stage = $derived(waker.stateOf(wake));
	let late = $derived(stage === 'late');
	let waiting = $derived(stage === 'waiting');

	async function turn(on: boolean) {
		turning = on ? 'checking' : 'removing';
		asking = false;
		unanswered = undefined;
		startTurning(mac);
		try {
			const now = await turnFeature(session.id ?? '', 'wake_on_lan', on);
			queryClient.setQueryData(['features'], { features: [now] });
		} catch (cause) {
			unanswered =
				cause instanceof ApiError && cause.reason === 'unreachable'
					? text.unreachable.title
					: words.failures.unanswered;
		} finally {
			turning = undefined;
		}
	}

	// Before the page closes the device. In a dialog in front of the page, Escape is about that one.
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !asking || (event.target as Element).closest('dialog')) return;
		event.stopImmediatePropagation();
		asking = false;
	}

	// The pressed button goes away, so the keyboard continues at what takes its place.
	let section = $state<HTMLElement>();
	let shown = $derived(step ? 'working' : feature?.on ? (asking ? 'asking' : 'on') : 'off');
	let before: string | undefined;
	$effect.pre(() => {
		const inside = section?.contains(document.activeElement);
		const from = before;
		if (from !== undefined && from !== shown && inside)
			void tick().then(() => {
				const next =
					shown === 'asking'
						? '[data-keep]'
						: from === 'asking' && shown === 'on'
							? '[data-turn-off]'
							: 'button';
				(section?.querySelector<HTMLElement>(next) ?? section)?.focus({ preventScroll: true });
			});
		before = shown;
	});
</script>

<svelte:window onkeydowncapture={onkeydown} />

{#snippet failed(message: string)}
	<p class="flex max-w-[60ch] gap-2.5 pl-1.5 text-bad">
		<PartIcon part="wired" state="down" />{message}
	</p>
{/snippet}

{#if feature}
	<section
		bind:this={section}
		id="wake"
		tabindex="-1"
		aria-label={words.title}
		class="mt-7 rounded-sm border-t border-line pt-6"
	>
		{#if !step && feature.on}
			<button
				class={[
					left ? 'button-primary h-11' : 'button-quiet',
					'aria-disabled:cursor-progress aria-disabled:opacity-60'
				]}
				aria-disabled={waiting}
				onclick={() => !waiting && waker.press()}
			>
				{late ? words.again : words.wake}
			</button>
		{:else if !step && !offline}
			<button class={left ? 'button-primary h-11' : 'button-quiet'} onclick={() => turn(true)}>
				{words.turnOn}
			</button>
		{/if}
		<!-- One element for all of it, so that a screen reader says what changes in it. -->
		<div role="status" class={['tabular-nums', !step && 'mt-3 empty:hidden']}>
			{#if step}
				<p class="flex min-h-11 items-center">{words.steps[step]}</p>
			{:else if feature.on && late}
				<p class="flex gap-2.5 pl-1.5 font-medium text-warn">
					<PartIcon part="wired" state="unstable" />{words.late}
				</p>
				<ul class="mt-2 flex max-w-[60ch] list-disc flex-col gap-1.5 pl-10">
					{#each words.check as check (check)}<li>{check}</li>{/each}
				</ul>
			{:else if feature.on && waiting}
				<p>
					{words.waiting}
					{#if wake && !waker.busy}
						<span class="ml-1.5 text-ink-muted" aria-hidden="true">{words.seconds(wake.age)}</span>
					{/if}
				</p>
			{:else if feature.on && wake && wake.took !== null}
				<!-- A device takes longer than this to start. -->
				<p>{wake.connected && wake.took <= 2 ? words.alreadyOn : words.back(wake.took)}</p>
			{/if}
		</div>
		{#if !step && !feature.on && offline}
			<p class="max-w-[60ch]">
				{words.needsInternet}
				<a href={resolve('/')} class="link">{text.client.seeWhy}</a>
			</p>
		{/if}
		<div role="alert" class="mt-3 empty:hidden">
			{#if step}{:else if waker.failure && feature.on}
				{@render failed(waker.failure)}
			{:else if unanswered}
				{@render failed(unanswered)}
			{:else if refusal && !(offline && !feature.on)}
				{@render failed(words.failure(refusal))}
				{#if refusal.detail && refusal.reason === 'failed'}
					<p class="mt-2 pl-10 font-mono text-sm wrap-anywhere text-ink-muted">{refusal.detail}</p>
				{/if}
				{#if !['waiting', 'busy', 'offline'].includes(refusal.reason)}
					<p class="mt-2 pl-10">
						<a href="/cgi-bin/luci/admin/system/package-manager" rel="external" class="link">
							{words.openSoftware}
						</a>
					</p>
				{/if}
			{/if}
		</div>
		{#if !step && feature.on}
			<!-- Away from the button that people press. -->
			{#if asking}
				<p class="mt-8 font-medium">{words.askTurnOff}</p>
				{#if down}<p class="mt-1 max-w-[60ch]">{words.askOffline}</p>{/if}
				<div class="mt-3 flex flex-wrap gap-2">
					<button class="button-quiet" onclick={() => turn(false)}>{words.confirmTurnOff}</button>
					<button data-keep class="button-quiet" onclick={() => (asking = false)}>
						{words.keep}
					</button>
				</div>
			{:else}
				<button
					data-turn-off
					name="turn-off"
					class="mt-6 block min-h-11 text-ink-muted underline decoration-1 underline-offset-4 hover:text-ink"
					onclick={() => (asking = true)}
				>
					{words.turnOff}
				</button>
			{/if}
		{/if}
	</section>
{:else if features.error}
	<p class="mt-7 max-w-[60ch] border-t border-line pt-6 text-ink-muted">{words.unknown}</p>
{/if}
