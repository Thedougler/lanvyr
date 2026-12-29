<script lang="ts">
	// Stands for the name of a row, and shows it to a pointer, to the keyboard, and after a tap.
	import type Wifi from '@lucide/svelte/icons/wifi';

	let { Icon, label }: { Icon: typeof Wifi; label: string } = $props();
</script>

<button
	type="button"
	class="group relative -my-2.5 -ml-3 grid size-11 cursor-default place-items-center rounded-lg text-ink-muted hover:z-10 hover:text-ink focus:z-10 focus-visible:-outline-offset-2"
>
	<Icon size={20} strokeWidth={1.8} aria-hidden="true" />
	<!-- Hidden from view only, so that it's always the name of the button. -->
	<span
		class="pointer-events-none absolute bottom-full left-3 -mb-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-[15px] whitespace-nowrap text-ink opacity-0 group-hover:opacity-100 group-focus:opacity-100"
	>
		{label}
	</span>
</button>
