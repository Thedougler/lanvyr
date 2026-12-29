<script lang="ts">
	// The last 24 hours of the whole network, as one bar. Pointing at it chooses a moment.
	import type { PartState } from '@lanvyr/api-client';
	import { DAY, hours, type Segment } from '#lib/network.ts';
	import { fade } from 'svelte/transition';
	import { lasting } from '#lib/motion.ts';
	import { hour, text, time } from '#lib/text.ts';

	interface Props {
		/** Undefined until the router has checked its network. */
		segments: Segment[] | undefined;
		/** When the bar ends, in milliseconds. */
		end: number;
		/** The moment to mark, in milliseconds. */
		moment: number | undefined;
		/** The moment under the pointer, in milliseconds. */
		pointed: number | undefined;
	}
	let { segments, end, moment, pointed = $bindable() }: Props = $props();

	// What fails is taller than the rest, so that color isn't the only difference.
	const looks: Record<PartState, string> = {
		ok: 'inset-y-1 bg-ok-lane',
		unstable: 'inset-y-1 min-w-1 bg-warn',
		down: 'inset-y-0 z-1 min-w-1 rounded-xs bg-bad',
		off: 'inset-y-1 bg-raised',
		blocked: 'inset-y-1 bg-raised',
		unchecked: 'inset-y-1 min-w-1 border-x border-dashed border-edge bg-canvas'
	};
	const place = (at: number) => 100 - (end - at) / (DAY * 10);
	const at = (age: number) => new Date(end - age * 1000);
	const describe = ({ state, from, to }: Segment) =>
		text.lane.event(state, at(from), to ? at(to) : null);

	let label = $derived.by(() => {
		if (!segments) return text.checking;
		const events = segments.filter(({ state }) => state !== 'ok');
		const started = Math.max(0, ...segments.map(({ from }) => from));
		return [
			events.length ? text.lane.join([...new Set(events.map(describe))]) : text.lane.clear,
			...(started < DAY ? [text.lane.started(at(started))] : [])
		].join('. ');
	});
	// A label is centered on its hour, and would stick out at the ends.
	let ticks = $derived(hours(end).filter(({ position }) => position > 6 && position < 88));
	let mark = $derived(moment === undefined ? undefined : place(moment));

	function follow({ currentTarget, clientX }: PointerEvent & { currentTarget: HTMLElement }) {
		if (!segments) return;
		const { left, width } = currentTarget.getBoundingClientRect();
		const share = Math.min(1, Math.max(0, (clientX - left) / width));
		pointed = end - (1 - share) * DAY * 1000;
	}
	// The mark keeps up with the pointer, and glides to an incident that was chosen.
	let glide = $derived(
		pointed === undefined &&
			'transition-[translate] duration-250 ease-out-expo motion-reduce:transition-none'
	);
	const leave = () => (pointed = undefined);
</script>

<div
	role="img"
	aria-label={label}
	class="relative touch-pan-y"
	onpointerdown={follow}
	onpointermove={follow}
	onpointerleave={leave}
	onpointercancel={leave}
>
	<div class="relative h-9">
		<span class="absolute inset-x-0 inset-y-1 rounded-md border border-dashed border-edge/50"
		></span>
		<!-- The ends are round, and only what fails sticks out of the bar. -->
		<div class="absolute inset-0 overflow-clip rounded-md">
			{#each segments as segment, index (index)}
				<span
					class={[
						'absolute first:rounded-l-md',
						looks[segment.state],
						!segment.to && 'rounded-r-md'
					]}
					style:right="{(segment.to / DAY) * 100}%"
					style:width="{((segment.from - segment.to) / DAY) * 100}%"
				></span>
			{/each}
		</div>
		{#if mark !== undefined}
			<span
				transition:fade={lasting(120)}
				class="absolute inset-x-0 -inset-y-1 z-2 overflow-x-clip"
			>
				<span class={['absolute inset-0', glide]} style:translate="{mark}%">
					<span class="absolute inset-y-0 -left-px w-0.5 bg-ink"></span>
				</span>
			</span>
		{/if}
	</div>
	<div class="relative mt-1 h-5 text-sm text-ink-muted tabular-nums">
		{#each ticks as tick (tick.position)}
			<span
				class={[
					'absolute -translate-x-1/2 whitespace-nowrap',
					mark !== undefined && Math.abs(tick.position - mark) < 14 && 'invisible'
				]}
				style:left="{tick.position}%"
			>
				{hour(tick.at)}
			</span>
		{/each}
		<span class={['absolute right-0', mark !== undefined && mark > 86 && 'invisible']}>
			{text.now}
		</span>
		{#if moment !== undefined}
			<span transition:fade={lasting(120)} class="absolute inset-0 overflow-x-clip">
				<span
					class={['absolute inset-0', glide]}
					style:translate="clamp(2rem, {mark}%, 100% - 2rem)"
				>
					<span class="absolute -translate-x-1/2 font-medium whitespace-nowrap text-ink">
						{time(new Date(moment))}
					</span>
				</span>
			</span>
		{/if}
	</div>
</div>
