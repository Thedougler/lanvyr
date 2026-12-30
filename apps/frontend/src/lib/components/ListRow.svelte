<script lang="ts">
	// A row of a page's list: an icon and a name, with the state below the name.
	import type { Snippet } from 'svelte';

	interface Props {
		id: string;
		href: string;
		name: string;
		/** It is open beside the list. */
		open: boolean;
		muted?: boolean | undefined;
		icon: Snippet;
		state: Snippet;
		/** A button at the end of the row. */
		action?: Snippet | undefined;
		onkeydown?: (event: KeyboardEvent) => void;
	}
	let { id, href, name, open, muted = false, icon, state, action, onkeydown }: Props = $props();
</script>

<div
	class={[
		'relative -mx-3 flex min-h-14.5 items-center gap-3 rounded-lg px-3 py-1.5',
		open ? 'bg-raised' : 'hover:bg-raised/60'
	]}
>
	<span class={['shrink-0', muted && 'text-ink-muted']}>{@render icon()}</span>
	<div class="min-w-0 grow">
		<!-- The link covers the row. -->
		<!-- eslint-disable svelte/no-navigation-without-resolve -- the page resolved it -->
		<a
			id="row-{id}"
			{href}
			{onkeydown}
			data-sveltekit-reset="false"
			title={name}
			aria-current={open ? 'true' : undefined}
			aria-describedby="state-{id}"
			class={[
				'block truncate font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent',
				muted && 'text-ink-muted'
			]}
		>
			{name}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
		<div id="state-{id}" class="text-[15px] leading-5.5 text-ink-muted">{@render state()}</div>
	</div>
	{@render action?.()}
</div>
