import type { Network } from '@lanvyr/api-client';
import { resolve } from '$app/paths';
import type { Entries, Entry } from '#lib/search.ts';
import { settingQuery } from '#lib/setting.ts';
import { text } from '#lib/text.ts';
import {
	answerOf,
	dhcpKey,
	dhcpStopped,
	factKey,
	networkKey,
	portsKey,
	wifiKey
} from './settings.ts';

const names = text.networks;
const { words, wifiName, wifiPassword, secret, of } = text.search;

const at = (setting: string, field?: string) =>
	resolve(`/networks/[[row]]?${settingQuery({ setting, field })}`, {});

const reachOf = ({ reach }: Network) =>
	reach === null
		? names.unknown
		: reach.length
			? names.names(
					reach.map(({ to, name, traffic }) => {
						const target = to === 'internet' ? names.internet : names.name(name ?? '');
						return traffic === 'some' ? `${target} (${names.some})` : target;
					})
				)
			: names.nothing;

function wifiEntries(network: Network): Entry[] {
	const owner = names.name(network.name);
	return network.wifi.flatMap((wifi) => {
		const key = wifiKey(network, wifi);
		const name = wifi.ssid ?? names.unnamed;
		return [
			{
				kind: 'wifi',
				name,
				words: [...words.wifi, owner],
				value: `${owner}, ${names.radio(wifi)}`,
				href: at(key ?? factKey('wifi', network))
			},
			...(key
				? [
						{
							kind: 'setting' as const,
							name: of(wifiName, owner),
							words: words.wifiName,
							value: name,
							href: at(key, 'ssid')
						}
					]
				: []),
			...(key && wifi.password
				? [
						{
							kind: 'setting' as const,
							name: of(of(wifiPassword, name), owner),
							words: words.wifiPassword,
							value: secret,
							href: at(key, 'passphrase')
						}
					]
				: [])
		];
	});
}

function networkEntries(network: Network): Entry[] {
	const { address, dhcp, ipv6, membership, ports, vlans } = network;
	const title = names.name(network.name);
	const setting = (
		label: string,
		words: string[],
		value: string,
		href: string,
		code = false
	): Entry => ({ kind: 'setting', name: of(label, title), words, value, href, code });
	return [
		{
			kind: 'network',
			name: title,
			words: [network.name, ...words.network, ...vlans.map((vlan) => `${names.vlan} ${vlan}`)],
			value: network.up ? address?.address : names.down,
			code: network.up,
			href: at(networkKey(network))
		},
		...wifiEntries(network),
		setting(names.reach, words.reach, reachOf(network), at(factKey('reach', network))),
		setting(
			names.ports,
			[...words.ports, ...ports.map(({ name }) => name)],
			ports.map(({ name, tagged }) => (tagged ? `${name} (${names.tagged})` : name)).join(', ') ||
				names.noPorts,
			at(portsKey(network), membership?.ports[0]?.name)
		),
		...(vlans.length
			? [setting(names.vlan, words.vlan, names.vlans(vlans), at(factKey('vlan', network)))]
			: []),
		setting(
			names.address,
			words.address,
			address ? `${address.address}/${address.mask}` : names.noAddress,
			at(factKey('address', network)),
			address !== null
		),
		{
			...setting(
				names.dhcp,
				words.dhcp,
				!dhcp
					? names.noDhcp
					: !dhcp.running
						? names.dhcpStopped
						: dhcp.range
							? `${dhcp.range.from} ${names.to} ${dhcp.range.to}`
							: names.fixed,
				at(dhcpKey(network), dhcp?.range ? 'first' : undefined)
			),
			failed: dhcpStopped([network])
		},
		...(dhcp?.range
			? [
					setting(
						text.changeDhcp.first,
						words.first,
						dhcp.range.from,
						at(dhcpKey(network), 'first'),
						true
					),
					setting(
						text.changeDhcp.last,
						words.last,
						dhcp.range.to,
						at(dhcpKey(network), 'last'),
						true
					)
				]
			: []),
		...(dhcp
			? [
					setting(
						text.changeDhcp.lease,
						words.lease,
						text.changeDhcp.leaseTime(dhcp.lease ?? 0),
						at(dhcpKey(network), 'lease')
					)
				]
			: []),
		...(ipv6.length
			? [
					setting(
						names.ipv6,
						words.ipv6,
						ipv6.map(({ address, mask }) => `${address}/${mask}`).join(', '),
						at(factKey('ipv6', network)),
						true
					)
				]
			: [])
	];
}

export const entries: Entries = ({ networks }) => [
	{
		kind: 'page',
		name: text.nav.networks,
		words: words.networks,
		value: networks && answerOf(networks),
		failed: dhcpStopped(networks ?? []),
		href: resolve('/networks/[[row]]', {})
	},
	...(networks ?? []).flatMap(networkEntries)
];
