<script lang="ts">
	// Changes the name and the password of a Wi-Fi.
	import {
		isWifiName,
		isWifiPassword,
		minWifiPassword,
		setWifi,
		type Network
	} from '@lanvyr/api-client';
	import { untrack } from 'svelte';
	import type { Change } from '#lib/change.svelte.ts';
	import ChangeForm from '#lib/components/ChangeForm.svelte';
	import Field from '#lib/components/Field.svelte';
	import { session } from '#lib/session.svelte.ts';
	import { text } from '#lib/text.ts';

	let { wifi, onclose }: { wifi: Network['wifi'][number]; onclose: () => void } = $props();
	const words = text.changeWifi;

	const before = untrack(() => wifi.ssid ?? '');
	let name = $state(before);
	let password = $state('');
	let tried = $state(false);
	let nameField = $state<HTMLInputElement>();
	let passwordField = $state<HTMLInputElement>();

	// A phone's keyboard adds a space after a word, which nobody sees in the name later.
	let ssid = $derived(name === before ? before : name.trim());
	let nameError = $derived(
		isWifiName(ssid) ? undefined : ssid ? words.nameTooLong : words.nameMissing
	);
	let passwordError = $derived(
		!password || isWifiPassword(password)
			? undefined
			: password.length < minWifiPassword
				? words.tooShort(minWifiPassword)
				: words.unusable
	);

	$effect(() => nameField?.focus());

	async function send(): Promise<Change | undefined> {
		tried = true;
		if (nameError) return void nameField?.focus();
		if (passwordError) return void passwordField?.focus();
		if (ssid === before && !password) return void onclose();
		const { sections } = wifi;
		const { timeout, change } = await setWifi(session.id ?? '', {
			sections,
			ssid,
			password: password || undefined
		});
		const until = Date.now() + timeout * 1000;
		return { kind: 'wifi', id: change, until, sections, from: before, to: ssid };
	}
</script>

<ChangeForm {send} {onclose} effect={words.effect} failed={words.failed}>
	<Field
		bind:input={nameField}
		bind:value={name}
		name="ssid"
		label={words.name}
		error={tried ? nameError : undefined}
	/>
	{#if wifi.password}
		<!-- Readable, because a mistyped password locks out every device. -->
		<Field
			bind:input={passwordField}
			bind:value={password}
			name="passphrase"
			label={words.password}
			placeholder={words.unchanged}
			error={tried ? passwordError : undefined}
		/>
	{/if}
</ChangeForm>
