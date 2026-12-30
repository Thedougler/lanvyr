// A made-up product API for development and the browser tests. It is part of Vite's development and preview
// servers only, never of a package. `?scenario=outage` in the page's address chooses what it answers. With LANVYR_ROUTER=http://192.168.1.1, the
// development server passes the calls to that router instead.
import type {
	ChangeId,
	Clients,
	DhcpChange,
	Feature,
	Health,
	Network,
	PartName,
	PartState,
	PortChange,
	Problem,
	WifiChange
} from '@lanvyr/api-client';
import type { Connect, Plugin } from 'vite';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const password = 'correct horse battery staple';
const session = 'c'.repeat(32);

type Entry = { state: PartState; problem?: Problem; age: number };
type History = Partial<Record<PartName, Entry[]>>;

const ok = (age = DAY + HOUR): Entry => ({ state: 'ok', age });
const event = (state: PartState, from: number, to: number, problem?: Problem): Entry[] => [
	{ state, problem, age: from },
	...(to ? [ok(to)] : [])
];

const lastNight = 21 * HOUR;
const past: History = {
	internet: [ok(), ...event('blocked', lastNight, lastNight - 17 * MINUTE)],
	provider: [ok(), ...event('down', lastNight, lastNight - 17 * MINUTE, 'gateway')]
};

const parts = (history: History, without: PartName[] = []): Health['parts'] =>
	(['internet', 'provider', 'cable', 'router', 'wifi', 'wired'] as const)
		.filter((part) => !without.includes(part))
		.map((part) => ({
			part,
			history: (history[part] ?? [ok()]).map((entry) => ({ problem: null, ...entry }))
		}));

const healthy: Health = {
	checked: 2,
	started: 12 * DAY,
	uptime: 41 * DAY,
	problem: null,
	since: null,
	gateway: '203.0.113.1',
	address: '203.0.113.84',
	speed: 1000,
	latency: { provider: 6.1, internet: 14.2 },
	parts: parts(past)
};

const outage = (problem: Problem, states: History, since = 12 * MINUTE): Partial<Health> => ({
	problem,
	since,
	latency: { provider: problem === 'outside' || problem === 'dns' ? 6 : null, internet: null },
	parts: parts(
		Object.fromEntries(
			(['internet', 'provider', 'cable', 'wifi'] as const).map((part) => [
				part,
				[...(past[part] ?? [ok()]), ...(states[part] ?? [])]
			])
		)
	)
});
const down = (problem: Problem, age = 12 * MINUTE) => event('down', age, 0, problem);
const blocked = event('blocked', 12 * MINUTE, 0);

const wifi = (band: string, signal: number) => ({ type: 'wifi', band, signal });
const wired = (speed: number | null, port: string | null = null) => ({
	type: 'wired',
	speed,
	port
});
const clients = [
	{
		mac: '3c:2a:f4:10:9b:e2',
		network: 'iot',
		name: 'Printer',
		address: '192.168.30.87',
		since: 22 * HOUR,
		connection: wifi('2.4', -84)
	},
	{
		mac: '3c:2a:f4:10:9b:e3',
		network: 'iot',
		name: 'Kitchen-speaker',
		address: '192.168.30.120',
		since: null,
		connection: wifi('5', -74)
	},
	{
		mac: '3c:2a:f4:10:9b:e4',
		network: 'lan',
		name: 'Work-laptop',
		address: '192.168.1.142',
		since: 3 * HOUR,
		connection: wifi('5', -51)
	},
	{
		mac: '3c:2a:f4:10:9b:e5',
		network: 'lan',
		name: 'Annas-phone',
		address: '192.168.1.131',
		since: 40 * MINUTE,
		connection: wifi('5', -58)
	},
	{
		mac: '3c:2a:f4:10:9b:e6',
		network: 'guest',
		name: 'Tablet',
		address: '192.168.20.118',
		since: null,
		connection: wifi('5', -62)
	},
	{
		mac: '3c:2a:f4:10:9b:e7',
		network: 'lan',
		name: 'Old-laptop',
		address: '192.168.1.109',
		since: null,
		connection: wifi('5', -66)
	},
	{
		mac: '3c:2a:f4:10:9b:e8',
		network: 'lan',
		name: 'Living-room-TV',
		address: '192.168.1.52',
		since: null,
		connection: wired(100, 'lan3')
	},
	{
		mac: '3c:2a:f4:10:9b:e9',
		network: 'lan',
		name: 'NAS',
		address: '192.168.1.10',
		since: 10 * DAY,
		connection: wired(1000, 'lan1')
	}
];

/** A DHCP server that runs, for a network of 254 addresses. */
const dhcp = (network: string, from: number, to: number, lease: number | null) => ({
	range: { from: `${network}.${from}`, to: `${network}.${to}` },
	limits: { from: `${network}.1`, to: `${network}.254` },
	lease,
	applied: true,
	running: true
});

/** One interface for each band, with a password, and running. */
const accessPoint = (
	network: string,
	wifi: Pick<Network['wifi'][number], 'ssid' | 'security' | 'isolated' | 'bands'>
): Network['wifi'][number] => ({
	...wifi,
	sections: wifi.bands.map((band) => `${network}_${band.replace('.', '')}`),
	password: wifi.security !== 'open' && wifi.security !== 'owe',
	applied: true
});

/** The ports of a bridge with VLANs. The internet comes in on `sfp`, and the router can't tell about `lan4`. */
const membership: Network['membership'] = {
	ports: [
		{ name: 'lan1', can_untag: true, connected: true, speed: 1000 },
		{ name: 'lan2', can_untag: true, connected: false, speed: null },
		{ name: 'lan3', can_untag: true, connected: true, speed: 100 },
		{ name: 'lan4', can_untag: true, connected: null, speed: null },
		{ name: 'sfp', can_untag: false, connected: true, speed: null }
	],
	applied: true
};

const home: Network = {
	name: 'lan',
	up: true,
	address: { address: '192.168.1.1', mask: 24 },
	dhcp: dhcp('192.168.1', 100, 249, 12 * HOUR),
	ipv6: [
		{ address: '2001:db8:4a10::', mask: 60 },
		{ address: 'fd3a:91c2:77e0::', mask: 60 }
	],
	vlans: [],
	ports: ['lan1', 'lan2', 'lan3', 'lan4'].map((name) => ({ name, tagged: false })),
	membership: null,
	wifi: [
		accessPoint('lan', {
			ssid: 'Maple',
			security: 'wpa2-wpa3',
			isolated: false,
			bands: ['2.4', '5']
		})
	],
	reach: [{ to: 'internet', name: null, traffic: 'all' }]
};
const networks: Network[] = [
	{
		...home,
		vlans: [1],
		ports: [
			{ name: 'lan1', tagged: false },
			{ name: 'lan2', tagged: false },
			{ name: 'lan3', tagged: false }
		],
		membership,
		reach: [
			{ to: 'internet', name: null, traffic: 'all' },
			{ to: 'network', name: 'iot', traffic: 'all' },
			{ to: 'network', name: 'management', traffic: 'some' },
			{ to: 'zone', name: 'vpn', traffic: 'all' }
		]
	},
	{
		name: 'guest',
		up: true,
		address: { address: '192.168.20.1', mask: 24 },
		dhcp: dhcp('192.168.20', 100, 249, 2 * HOUR),
		ipv6: [{ address: '2001:db8:4a10:10::', mask: 60 }],
		vlans: [20],
		ports: [],
		membership,
		wifi: [
			accessPoint('guest', {
				ssid: 'Maple guests',
				security: 'wpa2',
				isolated: true,
				bands: ['2.4', '5']
			})
		],
		reach: [{ to: 'internet', name: null, traffic: 'all' }]
	},
	{
		name: 'iot',
		up: true,
		address: { address: '192.168.30.1', mask: 24 },
		dhcp: dhcp('192.168.30', 50, 250, DAY),
		ipv6: [],
		vlans: [30],
		ports: [{ name: 'lan3', tagged: true }],
		membership,
		wifi: [
			accessPoint('iot', {
				ssid: 'Maple things',
				security: 'wpa2',
				isolated: false,
				bands: ['2.4']
			})
		],
		reach: [
			{ to: 'internet', name: null, traffic: 'some' },
			{ to: 'network', name: 'lan', traffic: 'some' }
		]
	},
	{
		name: 'management',
		up: false,
		address: null,
		dhcp: null,
		ipv6: [],
		vlans: [99],
		ports: [{ name: 'lan4', tagged: false }],
		membership,
		wifi: [],
		reach: []
	}
];

interface Scenario {
	health?: Partial<Health>;
	clients?: unknown[];
	networks?: Network[];
	passwordSet?: boolean;
	/** Wake-on-LAN, before the page does anything. */
	feature?: Partial<Feature>;
	/** How the next try to turn it on ends. */
	turningOn?: Feature['failure'];
	left?: Clients['left'];
	/** Seconds until a device that was woken answers. Without a number, it never does. */
	starts?: number;
	/** Seconds that pass for the device in each one of the test. */
	hurry?: number;
	/** `missing`: the monitor isn't running. `ended`: the session is over. */
	fails?: 'unreachable' | 'missing' | 'ended';
}

/** A server that is switched off, and a device without a name that left before the router started. */
const left: Clients['left'] = [
	{
		mac: '3c:2a:f4:10:9b:ea',
		name: 'Server',
		address: '192.168.1.20',
		network: 'lan',
		since: 7 * HOUR
	},
	{ mac: '3c:2a:f4:10:9b:eb', name: null, address: null, network: 'lan', since: null }
];
const refused = (reason: NonNullable<Feature['failure']>['reason'], rest = {}): Scenario => ({
	left,
	turningOn: { reason, packages: null, needed: null, free: null, detail: null, ...rest }
});

export const scenarios: Record<string, Scenario> = {
	default: {},
	// Wake-on-LAN: off, on with a server that starts in 3 seconds, and on with one that stays off.
	asleep: { left },
	wakes: { left, feature: { on: true, installed: true }, starts: 3 },
	'stays-off': { left, feature: { on: true, installed: true }, hurry: 60 },
	'asleep-installed': {
		left,
		feature: { installed: true },
		health: outage('gateway', { internet: blocked, provider: down('gateway') })
	},
	'asleep-outage': {
		left,
		health: outage('gateway', { internet: blocked, provider: down('gateway') })
	},
	'refused-waiting': refused('waiting'),
	'refused-busy': refused('busy'),
	'refused-offline': refused('offline'),
	'refused-unavailable': refused('unavailable'),
	'refused-conflict': refused('conflict', { packages: ['etherwake-nfqueue'] }),
	'refused-flash': refused('flash', { needed: 1_065_575, free: 421_888 }),
	'refused-failed': refused('failed', {
		detail:
			'etherwake-1.09-r5: trying to overwrite etc/init.d/etherwake owned by wake-scripts-1.0-r1.'
	}),
	'first-visit': { passwordSet: false },
	quiet: { health: { parts: parts({}) }, clients: clients.slice(2), networks: [home] },
	outage: { health: outage('gateway', { internet: blocked, provider: down('gateway') }) },
	address: {
		health: {
			...outage('address', { internet: blocked, provider: down('address') }),
			address: null,
			gateway: null
		}
	},
	cable: {
		health: {
			...outage('cable', { internet: blocked, provider: blocked, cable: down('cable') }),
			speed: null
		}
	},
	uplink: {
		health: {
			...outage('uplink', { internet: blocked, provider: blocked, cable: down('uplink') }),
			address: null,
			gateway: null
		}
	},
	// Two failures at once, and an uplink that was once not set up.
	both: {
		health: outage('gateway', {
			internet: blocked,
			provider: down('gateway'),
			cable: event('down', 2 * HOUR, HOUR, 'uplink'),
			wifi: event('down', 5 * MINUTE, 0)
		})
	},
	outside: { health: outage('outside', { internet: down('outside') }) },
	dns: { health: outage('dns', { internet: down('dns') }) },
	unstable: { health: { parts: parts({ internet: [ok(), ...event('unstable', 9 * MINUTE, 0)] }) } },
	wifi: {
		health: { parts: parts({ wifi: [ok(), ...event('down', 5 * MINUTE, 0)] }) },
		clients: clients.slice(6)
	},
	'wifi-off': {
		health: { parts: parts({ wifi: [{ state: 'off', age: DAY + HOUR }] }) },
		clients: clients.slice(6)
	},
	'no-wifi': { health: { parts: parts({}, ['wifi']) }, clients: clients.slice(6) },
	// Lanvyr started 3 hours ago. The provider failed twice within 10 minutes, and the router was once too busy to check.
	restarted: {
		health: {
			started: 3 * HOUR,
			uptime: 3 * HOUR,
			parts: parts({
				...Object.fromEntries(
					['cable', 'router', 'wifi', 'wired'].map((part) => [
						part,
						[ok(3 * HOUR), ...event('unchecked', HOUR, HOUR - 5 * MINUTE)]
					])
				),
				internet: [
					ok(3 * HOUR),
					...event('blocked', 2 * HOUR, 2 * HOUR - 4 * MINUTE),
					...event('blocked', 2 * HOUR - 8 * MINUTE, 2 * HOUR - 10 * MINUTE),
					...event('unchecked', HOUR, HOUR - 5 * MINUTE)
				],
				provider: [
					ok(3 * HOUR),
					...event('down', 2 * HOUR, 2 * HOUR - 4 * MINUTE, 'gateway'),
					...event('down', 2 * HOUR - 8 * MINUTE, 2 * HOUR - 10 * MINUTE, 'gateway'),
					...event('unchecked', HOUR, HOUR - 5 * MINUTE)
				]
			})
		}
	},
	// The router was too busy to finish the last round.
	busy: {
		health: {
			checked: 45,
			parts: parts(
				Object.fromEntries(
					['internet', 'provider', 'cable', 'router', 'wifi', 'wired'].map((part) => [
						part,
						[ok(), { state: 'unchecked', age: 25 }]
					])
				)
			)
		}
	},
	checking: {
		health: { checked: null, started: 1, parts: [], latency: { provider: null, internet: null } },
		clients: []
	},
	'no-clients': { clients: [] },
	// The size that the search has to keep up with: 300 devices, and as many more as there will be DNS names.
	// A switch on lan3, with more devices than a sentence can name.
	switch: {
		clients: [
			...clients,
			...['Camera', 'Console', 'Desktop', 'Radio', 'Scanner', null].map((name, index) => ({
				mac: `3c:2a:f4:10:9c:0${index}`,
				network: 'lan',
				name,
				address: `192.168.1.${60 + index}`,
				since: HOUR,
				connection: wired(1000, 'lan3')
			}))
		]
	},
	// An access point on lan3 that is in IoT with a tag, and a device in Management whose port the router doesn't know.
	trunk: {
		clients: [
			...clients,
			{
				mac: '3c:2a:f4:10:9d:00',
				network: 'iot',
				name: 'Access-point',
				address: '192.168.30.2',
				since: HOUR,
				connection: wired(1000, 'lan3')
			},
			{
				mac: '3c:2a:f4:10:9d:01',
				network: 'management',
				name: 'Console',
				address: null,
				since: HOUR,
				connection: wired(null)
			}
		]
	},
	// A second network on the VLAN of the home network.
	alias: { networks: [...networks, { ...networks[0]!, name: 'office', wifi: [] }] },
	many: {
		clients: Array.from({ length: 500 }, (_, index) => ({
			mac: `02:00:00:00:${[index >> 8, index & 255].map((byte) => byte.toString(16).padStart(2, '0')).join(':')}`,
			network: 'lan',
			name: `Device-${index}`,
			address: `10.0.${index >> 8}.${index & 255}`,
			since: HOUR,
			connection: wired(1000)
		}))
	},
	long: {
		networks: [
			...networks,
			{
				...home,
				name: 'the_cameras_around_the_house',
				ports: [],
				wifi: [
					accessPoint('cameras', {
						ssid: 'A-network-name-has-32-characters',
						security: 'owe',
						isolated: true,
						bands: ['2.4', '5', '6']
					}),
					accessPoint('hidden', { ssid: null, security: null, isolated: false, bands: [] })
				],
				dhcp: dhcp('192.168.100', 100, 249, null),
				ipv6: [{ address: '2001:db8:4a10:ffff:ffff:ffff:ffff:0', mask: 64 }],
				reach: null
			},
			{
				...home,
				name: 'work',
				vlans: [40, 50],
				dhcp: { ...dhcp('192.168.1', 1, 1, 12 * HOUR), range: null }
			},
			...['lab', 'media'].map((name) => ({ ...home, name }))
		],
		clients: [
			{
				mac: '3c:2a:f4:10:9b:f0',
				name: 'The-very-long-name-that-somebody-gave-to-the-washing-machine-in-the-basement',
				address: '192.168.100.200',
				since: null,
				connection: wifi('2.4', -90)
			},
			{
				mac: '3c:2a:f4:10:9b:f1',
				name: null,
				address: null,
				since: null,
				connection: { type: 'wifi', band: '6' }
			},
			{
				mac: '3c:2a:f4:10:9b:f2',
				name: null,
				address: '192.168.1.9',
				since: null,
				connection: wired(null)
			},
			...clients
		]
	},
	// The DHCP server has ended.
	'dhcp-stopped': {
		networks: networks.map((network) => ({
			...network,
			dhcp: network.dhcp && { ...network.dhcp, applied: false, running: false }
		}))
	},
	unreachable: { fails: 'unreachable' },
	missing: { fails: 'missing' },
	ended: { fails: 'ended' }
};

interface SettingChange {
	id: string;
	change: (network: Network, applied: boolean) => Network;
	from: number;
	pending: boolean;
	/** The one before it, which was confirmed. */
	previous: SettingChange | undefined;
}

/** The last change of each page, by its address, so that two pages with different addresses don't see each other's. */
const changes = new Map<string, SettingChange | undefined>();

/** The networks after this change and those before it. The router takes 2 seconds. Only `uci rollback` undoes one. */
function changed(change: SettingChange | undefined, networks: Network[]): Network[] {
	return change
		? changed(change.previous, networks).map((network) =>
				change.change(network, Date.now() - change.from > 2000)
			)
		: networks;
}

const changeWifi =
	({ sections, ssid }: WifiChange) =>
	(network: Network, applied: boolean): Network => ({
		...network,
		wifi: network.wifi.map((wifi) =>
			wifi.sections.some((section) => sections.includes(section))
				? { ...wifi, ssid: applied ? ssid : wifi.ssid, applied }
				: wifi
		)
	});

const changeDhcp =
	({ network: name, from, to, lease }: DhcpChange) =>
	(network: Network, applied: boolean): Network =>
		network.name === name && network.dhcp
			? {
					...network,
					dhcp: {
						...network.dhcp,
						range: from && to ? { from, to } : network.dhcp.range,
						lease: lease === undefined ? network.dhcp.lease : lease || null,
						applied
					}
				}
			: network;

const changePorts =
	({ networks }: { networks: PortChange }) =>
	(network: Network, applied: boolean): Network => {
		if (!network.membership) return network;
		const ports = network.membership.ports.flatMap(({ name }) => {
			const port = network.ports.find((port) => port.name === name);
			const state = networks[network.name]?.[name];
			if (state) return state === 'off' ? [] : [{ name, tagged: state === 'tagged' }];
			const left = Object.values(networks).some((states) => states[name] === 'untagged');
			return port && (port.tagged || !left) ? [port] : [];
		});
		return { ...network, ports, membership: { ...network.membership, applied } };
	};

const settings = {
	set_wifi: changeWifi,
	set_dhcp: changeDhcp,
	set_ports: changePorts
} as Record<string, (change: unknown) => (network: Network, applied: boolean) => Network>;

interface Waking {
	feature: Feature;
	/** The router turns the feature on or off, one step further with each question about it. */
	turned?: { on: boolean; asked: number };
	woken: Map<string, number>;
}
/** What each page did with Wake-on-LAN, by its address. */
const wakings = new Map<string, Waking>();

function wakingOf(page: string, scenario: Scenario): Waking {
	const waking = wakings.get(page) ?? {
		feature: {
			feature: 'wake_on_lan',
			on: false,
			installed: false,
			step: null,
			failure: null,
			...scenario.feature
		},
		woken: new Map<string, number>()
	};
	wakings.set(page, waking);
	const { feature, turned } = waking;
	if (turned) {
		const steps = turned.on
			? (['checking', 'downloading', 'installing'] as const)
			: (['removing'] as const);
		feature.step = steps[turned.asked] ?? null;
		feature.failure = null;
		if (!feature.step) {
			feature.failure = (turned.on && scenario.turningOn) || null;
			feature.on = feature.installed = turned.on && !feature.failure;
			delete waking.turned;
		}
	}
	return waking;
}

function wakesOf(
	{ woken }: Waking,
	{ starts = Infinity, hurry = 1, left }: Scenario
): Clients['wakes'] {
	return [...woken].map(([mac, at]) => {
		const age = Math.floor((Date.now() - at) / 1000) * hurry;
		const connected = !(left ?? []).some((device) => device.mac === mac);
		return { mac, age, connected, took: connected ? 0 : age >= starts ? starts : null };
	});
}

function answer(page: string, scenario: Scenario, params: unknown[]): object {
	const [id, object, method, args] = params as [string, string, string, Record<string, string>];
	const { passwordSet = true, fails } = scenario;
	const denied = { error: { code: -32002, message: 'Access denied' } };
	const result = (value?: object) => ({ result: value ? [0, value] : [0] });
	const health = { ...healthy, ...scenario.health };

	switch (`${object} ${method}`) {
		case 'session login':
			return args.password === (passwordSet ? password : '')
				? result({ ubus_rpc_session: session })
				: { result: [6] };
		case 'session destroy':
			return result();
		case 'lanvyr set_password':
			return id !== session
				? denied
				: (args.password ?? '').length < 15
					? { result: [2] }
					: result({ set: true });
	}
	if (id === session && fails !== 'ended') {
		const change = changes.get(page);
		const setting = object === 'lanvyr' ? settings[method] : undefined;
		if (setting) {
			if (change?.pending) return { result: [6] };
			const id = crypto.randomUUID();
			changes.set(page, {
				id,
				change: setting(args),
				from: Date.now(),
				pending: true,
				previous: change
			});
			return result({
				timeout: 90,
				change: { salt: '', options: [], digest: id }
			});
		}
		switch (`${object} ${method}`) {
			case 'uci confirm':
				if (!change?.pending) return { result: [5] };
				change.pending = false;
				return result();
			case 'lanvyr has_change':
				return result({
					configured: change?.id === (args as unknown as { change: ChangeId }).change.digest
				});
			case 'uci rollback':
				changes.set(page, change?.previous);
				return result();
		}
	}
	if (method === 'networks' && id === session && fails !== 'ended')
		return result({ networks: changed(changes.get(page), scenario.networks ?? networks) });
	if (fails === 'missing') return { error: { code: -32000, message: 'Object not found' } };
	if (method === 'summary') {
		const internet = health.problem ? 'down' : health.parts[0]?.history.at(-1)?.state;
		return result({
			checked: health.checked,
			internet,
			since: health.since,
			password_set: passwordSet
		});
	}
	if (id !== session || fails === 'ended') return denied;
	if (method === 'health') return result(health);
	const waking = wakingOf(page, scenario);
	if (object === 'lanvyr.features') {
		if (method === 'list') {
			if (waking.turned) waking.turned.asked++;
			return result({ features: [wakingOf(page, scenario).feature] });
		}
		waking.turned = { on: method === 'turn_on', asked: 0 };
		return result(wakingOf(page, scenario).feature);
	}
	if (method === 'wake') {
		waking.woken.set(args.mac ?? '', Date.now());
		return result({ sent: true });
	}
	const wakes = wakesOf(waking, scenario);
	const back = wakes.filter(({ took }) => took !== null).map(({ mac }) => mac);
	return result({
		left: (scenario.left ?? []).filter(({ mac }) => !back.includes(mac)),
		wakes,
		checked: health.checked,
		started: health.started,
		clients: [
			...(scenario.clients ?? clients),
			...(scenario.left ?? [])
				.filter(({ mac }) => back.includes(mac))
				.map((device) => ({ ...device, since: 0, connection: wired(1000) }))
		]
	});
}

const respond: Connect.SimpleHandleFunction = (request, response) => {
	const page = new URL(request.headers.referer ?? '/', 'http://localhost');
	const scenario = scenarios[page.searchParams.get('scenario') ?? 'default'] ?? {};
	if (scenario.fails === 'unreachable') return void request.destroy();
	let body = '';
	request.on('data', (chunk: Buffer) => (body += chunk.toString()));
	request.on('end', () => {
		const { params } = JSON.parse(body) as { params: unknown[] };
		response.setHeader('Content-Type', 'application/json');
		response.end(
			JSON.stringify({ jsonrpc: '2.0', id: 1, ...answer(page.search, scenario, params) })
		);
	});
};

export const productApi = (): Plugin => ({
	name: 'lanvyr-product-api',
	configureServer: ({ middlewares }) => void middlewares.use('/ubus', respond),
	configurePreviewServer: ({ middlewares }) => void middlewares.use('/ubus', respond)
});
