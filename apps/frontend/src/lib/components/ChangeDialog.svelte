<script lang="ts">
	// Waits until the router runs a change and this browser can still reach it, then confirms the change (ADR 0013). It's in
	// front of every page, because the page behind it can't read anything while the browser is cut off.
	import { ApiError, confirmChange, getNetworks, hasChange } from '@lanvyr/api-client';
	import { waiting, type Change } from '#lib/change.svelte.ts';
	import { clock } from '#lib/clock.svelte.ts';
	import { queryClient } from '#lib/queries.ts';
	import { session } from '#lib/session.svelte.ts';
	import { text } from '#lib/text.ts';

	let { change }: { change: Change } = $props();
	const words = text.change;
	let own = $derived(words[change.kind]);

	let lost = $state(false);
	let undone = $state(false);
	let left = $derived(Math.max(0, Math.ceil((change.until - clock.now) / 1000)));
	function titleOf(change: Change) {
		if (undone) return own.undone;
		if (change.kind !== 'wifi')
			return lost ? text.unreachable.title : own.changing(text.networks.name(change.network));
		const { from, to } = change;
		if (!lost) return own.changing(from);
		if (left === 0) return words.wifi.join(from);
		return from === to ? words.wifi.joinAgain(to) : words.wifi.join(to);
	}

	/** Whether the router runs what it's configured with. */
	async function running() {
		const { networks } = await getNetworks(session.id ?? '', 3000);
		if (change.kind !== 'wifi') {
			const { kind, network } = change;
			const found = networks.find(({ name }) => name === network);
			return (kind === 'dhcp' ? found?.dhcp : found?.membership)?.applied ?? false;
		}
		const { sections } = change;
		const found = networks
			.flatMap(({ wifi }) => wifi)
			.filter((wifi) => wifi.sections.some((section) => sections.includes(section)));
		return found.length > 0 && found.every(({ applied }) => applied);
	}

	/** Whether the router keeps the change. Undefined while that isn't settled. */
	async function settle(): Promise<boolean | undefined> {
		if (await running()) {
			if (await confirmChange(session.id ?? '')) return true;
		} else if (Date.now() < change.until) return undefined;
		// The router waits for nothing any more: it undid the change, another tab confirmed it, or a restart of the router
		// made it permanent. After its time, that is so for a service that never took it, too.
		return hasChange(session.id ?? '', change.id);
	}

	$effect(() => {
		let stopped = false;
		async function wait() {
			// uhttpd has no way to tell the browser that the router runs the change, or that it's connected again.
			for (; !stopped; await new Promise((resolve) => setTimeout(resolve, 1000))) {
				try {
					const kept = await settle();
					lost = false;
					if (kept === undefined) continue;
					await queryClient.invalidateQueries({ queryKey: ['networks'] });
					if (kept) dialog?.close();
					else undone = true;
					return;
				} catch (error) {
					lost = error instanceof ApiError && error.reason === 'unreachable';
				}
			}
		}
		void wait();
		return () => (stopped = true);
	});

	let dialog = $state<HTMLDialogElement>();
	const show = (dialog: HTMLDialogElement) => dialog.showModal();
</script>

<!-- Context7: /mdn/content, "dialog closedby none" -->
<dialog
	bind:this={dialog}
	{@attach show}
	closedby={undone ? 'closerequest' : 'none'}
	oncancel={(event) => undone || event.preventDefault()}
	onclose={() => waiting.end()}
	aria-labelledby="change"
	class="m-auto w-[min(28rem,calc(100vw-3rem))] rounded-xl border border-line bg-surface p-6 text-ink backdrop:bg-canvas/80 sm:p-8"
>
	<div role="status">
		<h2 id="change" class="text-[26px] leading-tight font-semibold tracking-tight wrap-anywhere">
			{titleOf(change)}
		</h2>
	</div>
	<p class="mt-3 tabular-nums">
		{undone ? words.undoneDetail : left ? own.wait(left) : own.over}
	</p>
	{#if undone}
		<form method="dialog" class="mt-6"><button class="button-primary">{words.close}</button></form>
	{/if}
</dialog>
