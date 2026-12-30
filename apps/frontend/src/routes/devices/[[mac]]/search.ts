import { resolve } from '$app/paths';
import { devicesOf, type Device } from '#lib/network.ts';
import type { Entries } from '#lib/search.ts';
import { settingQuery } from '#lib/setting.ts';
import { text } from '#lib/text.ts';

const nameOf = ({ name }: Device) => name ?? text.clients.unnamed;
const order = new Intl.Collator(undefined, { numeric: true });
const wakeOf = ({ mac }: Device, field?: string) =>
	resolve(`/devices/[[mac]]?${settingQuery({ setting: 'wake', field })}`, { mac });

export const entries: Entries = ({ clients, features }) => {
	const { words, on, off } = text.search;
	// Before the first check, the list is empty because nobody has looked.
	const devices = (clients?.checked == null ? [] : devicesOf(clients)).toSorted(
		(a, b) =>
			Number(a.name === null) - Number(b.name === null) || order.compare(nameOf(a), nameOf(b))
	);
	const wake = features?.find(({ feature }) => feature === 'wake_on_lan');
	const left = devices.filter(({ left }) => left);
	// Every wired device has it on its page.
	const wakes = left[0] ?? devices.find(({ connection }) => connection.type === 'wired');
	return [
		{
			kind: 'page',
			name: text.nav.devices,
			words: words.devices,
			value: clients?.checked == null ? undefined : text.devices(devices.length),
			href: resolve('/devices/[[mac]]', {})
		},
		...devices.map((device) => ({
			kind: 'device' as const,
			name: nameOf(device),
			words: [device.address ?? '', device.mac].filter(Boolean),
			value: [
				device.left ? text.clients.left : (device.address ?? text.clients.noAddress),
				// Nothing else tells two of them apart.
				...(device.name === null ? [device.mac] : [])
			].join(', '),
			code: !device.left && device.address !== null,
			href: resolve('/devices/[[mac]]', { mac: device.mac })
		})),
		...(wake && wakes
			? [
					{
						kind: 'setting' as const,
						name: text.wake.title,
						words: words.wake,
						value: wake.on ? on : off,
						href: wakeOf(wakes)
					}
				]
			: []),
		...(wake?.on && wakes
			? [
					{
						kind: 'action' as const,
						name: text.wake.turnOff,
						words: [],
						value: on,
						href: wakeOf(wakes, 'turn-off')
					}
				]
			: []),
		...(wake?.on ? left : []).map((device) => ({
			kind: 'action' as const,
			name: text.wake.wakeName(nameOf(device)),
			words: [],
			value: text.clients.left,
			href: wakeOf(device)
		}))
	];
};
