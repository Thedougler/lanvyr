<script lang="ts">
	import '../app.css';
	import Gate from '#lib/components/Gate.svelte';
	import Shell from '#lib/components/Shell.svelte';
	import { session } from '#lib/session.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{#if session.id}
	<Shell>{@render children()}</Shell>
{:else}
	<Gate />
{/if}
