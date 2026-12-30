<script lang="ts">
	import { page } from '$app/state';
	import Problem from '#lib/components/Problem.svelte';
	import { text } from '#lib/text.ts';
</script>

<Problem {...page.status === 404 ? text.notFound : text.failed} />
