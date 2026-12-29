<script lang="ts">
	// How strong a Wi-Fi signal is, for the eye only. The text beside it says it in words.
	let { signal }: { signal: number | null } = $props();

	let bars = $derived(
		signal === null ? 0 : signal >= -60 ? 4 : signal >= -70 ? 3 : signal >= -80 ? 2 : 1
	);
</script>

<svg viewBox="0 0 16 14" class="h-3.5 w-4 shrink-0" fill="currentColor" aria-hidden="true">
	{#each [0, 1, 2, 3] as bar (bar)}
		{const height = $derived(5 + bar * 3)}
		<rect
			x={bar * 4.25}
			y={14 - height}
			width="3"
			{height}
			rx="1"
			class="transition-opacity"
			opacity={bar < bars ? 1 : 0.28}
		/>
	{/each}
</svg>
