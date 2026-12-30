// Every text a person reads. A translation is another object of this shape.
import type {
	Feature,
	FeatureFailure,
	Network,
	PartName,
	PartState,
	Problem
} from '@lanvyr/api-client';
import type { Kind } from './search.ts';

const list = new Intl.ListFormat('en', { type: 'conjunction' });
const hour12 = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
// 6:05 PM, or 06:05.
const clock = new Intl.DateTimeFormat(undefined, {
	hour: hour12 ? 'numeric' : '2-digit',
	minute: '2-digit'
});
const hours = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });
const day = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' });
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

const units = [
	['day', 86_400],
	['hour', 3_600],
	['minute', 60]
] as const;

function largestUnit(seconds: number) {
	const [unit, size] = units.find(([, size]) => seconds >= size) ?? (['second', 1] as const);
	return { unit, count: Math.floor(seconds / size) };
}

const plural = (count: number, one: string, many = `${one}s`) =>
	`${count} ${count === 1 ? one : many}`;

/** A length of time that somebody chose, without rounding: 90 minutes, and not 1 hour. */
function exactly(seconds: number) {
	const [unit, size] = units.find(([, size]) => seconds % size === 0) ?? (['second', 1] as const);
	return plural(seconds / size, unit);
}

// A time or a measurement never breaks across two lines.
const together = (value: string) => value.replace(/\s/g, '\u00a0');

export const time = (date: Date) => together(clock.format(date));
/** Today, 14:05; Thursday, 14:05; or 14 December 2026, 14:05. */
function moment(at: Date) {
	const midnight = new Date().setHours(0, 0, 0, 0);
	const [today, thisWeek] = [at.getTime() >= midnight, at.getTime() >= midnight - 6 * 86_400_000];
	return `${today ? 'Today' : (thisWeek ? day : date).format(at)}, ${time(at)}`;
}
/** Inside a sentence, a time alone means today. */
const since = (at: Date) => moment(at).replace(/^Today, /, '');
/** A full hour, as short as the reader's clock has it: 6 PM, or 18:00. */
export const hour = (date: Date) => (hour12 ? together(hours.format(date)) : time(date));
export const shortDuration = (seconds: number) =>
	seconds < 60
		? 'under 1 min'
		: seconds < 3600
			? `${Math.round(seconds / 60)} min`
			: `${number.format(seconds / 3600)} h`;
export const duration = (seconds: number) => {
	const { unit, count } = largestUnit(seconds);
	return unit === 'second' ? 'less than a minute' : plural(count, unit);
};
export const speed = (mbit: number) =>
	mbit >= 1000 ? `${number.format(mbit / 1000)}\u00a0Gbit/s` : `${mbit}\u00a0Mbit/s`;
/** As short as a stopwatch: 34 seconds, or 4 minutes 5 seconds. */
const stopwatch = (seconds: number) => {
	const [minutes, rest] = [Math.floor(seconds / 60), seconds % 60];
	return [
		...(minutes ? [plural(minutes, 'minute')] : []),
		...(rest || !minutes ? [plural(rest, 'second')] : [])
	].join(' ');
};
const megabytes = (bytes: number) => `${number.format(bytes / 1024 / 1024)}\u00a0MB`;
const milliseconds = (value: number) => (value < 1 ? 'under 1 ms' : `${Math.round(value)} ms`);

const abbreviations: Record<string, string> = { dmz: 'DMZ', iot: 'IoT', vpn: 'VPN', wan: 'WAN' };
/**
 * OpenWrt's names have only letters, digits, and underscores, and it calls the main network `lan`.
 * Source: https://github.com/openwrt/uci/blob/66127cd7/util.c, uci_validate_str, and
 * https://github.com/openwrt/openwrt/blob/v25.12.7/package/base-files/files/bin/config_generate
 */
const networkName = (name: string) =>
	name === 'lan'
		? 'Home Network'
		: name
				.split('_')
				.map((word) => abbreviations[word] ?? word.charAt(0).toUpperCase() + word.slice(1))
				.join(' ');

/** For a change that can cut this device off. */
const undoneWhenCutOff = (seconds: number) =>
	`If this device can’t get back to the router, the change is undone in ${plural(seconds, 'second')}. Don’t restart the router.`;

export const text = {
	product: 'Lanvyr',
	nav: {
		label: 'Main',
		/** On a phone, where the current page has no name of its own. */
		menu: 'Menu',
		dashboard: 'Dashboard',
		devices: 'Devices',
		networks: 'Networks',
		luci: 'Open LuCI',
		signOut: 'Sign out'
	},

	search: {
		title: 'Search',
		/** The tooltip of its button. */
		shortcut: (apple: boolean) => `Search (${apple ? '⌘K' : 'Ctrl K'})`,
		placeholder: 'Setting, network, device, or action',
		close: 'Close',
		kinds: {
			page: 'Page',
			network: 'Network',
			wifi: 'Wi-Fi',
			device: 'Device',
			setting: 'Setting',
			action: 'Action'
		} satisfies Record<Kind, string>,
		found: (count: number) => plural(count, 'result'),
		loading: 'Reading the router',
		none: (query: string) => `Nothing in Lanvyr matches “${query}”.`,
		missing: ({ title, detail }: { title: string; detail: string }) =>
			`Some results are missing. ${title}. ${detail}`,
		more: (shown: number, count: number) =>
			`The first ${shown} of ${plural(count, 'result')}. Type more to find fewer.`,
		/** A setting, and what it belongs to. */
		of: (setting: string, owner: string) => `${setting}, ${owner}`,
		wifiName: 'Wi-Fi name',
		wifiPassword: 'Wi-Fi password',
		/** In place of a password. */
		secret: 'Not shown',
		on: 'On',
		off: 'Off',
		/**
		 * Other names that people search for: the exact network terms, and the names in UniFi.
		 * Source: https://help.ui.com/hc/en-us/articles/9761080275607 (networks), /360012097513 (DHCP), /33402927617047
		 * (ports), /32065480092951 (Wi-Fi), and /115003173168 (firewall)
		 */
		words: {
			dashboard: ['Status', 'Overview', 'Internet', 'Health', 'Uptime', 'Outage'],
			devices: ['Clients', 'Client devices', 'Hosts', 'Wi-Fi signal'],
			wake: ['WoL', 'Magic packet', 'Power on', 'Turn on a device'],
			networks: ['Network', 'Virtual network', 'VLAN', 'Subnet', 'LAN', 'WiFi', 'Wireless'],
			network: ['Virtual network', 'Subnet'],
			wifi: ['WiFi', 'Wireless'],
			wifiName: ['SSID', 'Network name', 'Name'],
			wifiPassword: ['Pre-shared key', 'PSK', 'Passphrase', 'WPA key', 'Security key'],
			reach: [
				'Firewall',
				'Zone-based firewall',
				'Zone matrix',
				'Network isolation',
				'Inter-VLAN routing',
				'Internet access'
			],
			ports: [
				'Port manager',
				'Native VLAN',
				'Tagged VLAN management',
				'Switch ports',
				'Untagged',
				'Trunk port',
				'Access port',
				'Ethernet'
			],
			vlan: ['VLAN ID', 'Virtual network', '802.1Q'],
			address: ['Gateway IP', 'Default gateway', 'Host address', 'Subnet', 'Netmask', 'Router IP'],
			dhcp: ['DHCP range', 'DHCP pool', 'DHCP server', 'Address pool', 'IP range'],
			first: ['DHCP start', 'Start of the range'],
			last: ['DHCP end', 'End of the range'],
			lease: ['DHCP lease time'],
			ipv6: ['Prefix delegation', 'IPv6 prefix', 'IPv6 subnet', 'IPv6 address'],
			luci: ['OpenWrt', 'Advanced settings'],
			signOut: ['Log out', 'Logout', 'End session']
		}
	},

	signIn: {
		title: 'Sign in',
		password: 'Router password',
		submit: 'Sign in',
		wrong: 'That password isn’t right. Try again.',
		empty: 'Enter the router password.',
		ended: 'You were signed out.',
		forgotten: 'Forgotten the password?',
		// A factory reset takes 5 seconds or longer.
		// Source: https://github.com/openwrt/openwrt/blob/v25.12.7/package/base-files/files/etc/rc.button/reset
		reset: [
			'You can only reset the router. That erases its settings and everything installed on it, including Lanvyr. Afterwards, you set up OpenWrt again and reinstall Lanvyr.',
			'Hold the router’s reset button for 10 seconds while it’s switched on, then let go. Not every router has this button.'
		],
		show: 'Show password',
		hide: 'Hide password'
	},

	firstPassword: {
		title: 'Choose a password for your router',
		password: 'New password',
		rule: (minimum: number) => `At least ${minimum} characters.`,
		tooShort: (missing: number) => `${plural(missing, 'more character')} to go.`,
		repeat: 'Repeat it',
		different: 'The two passwords are different.',
		submit: 'Save and continue',
		failed: 'The router didn’t save the password. Try again.'
	},

	publicStatus: {
		ok: 'The internet works',
		unstable: 'The internet is unstable',
		down: 'The internet is down',
		checking: 'Checking the internet',
		unknown: 'The internet status is unknown',
		since: (at: Date) => `Since ${since(at)}`
	},

	unreachable: {
		title: 'Your router doesn’t answer',
		detail: 'Check that this device is still connected to your home network. Lanvyr keeps trying.'
	},
	lastAnswer: (at: Date) => `The router last answered: ${since(at)}.`,
	notRunning: {
		title: 'Lanvyr’s checks aren’t running',
		detail: 'Restart the router. If this comes back, reinstall Lanvyr.'
	},
	notFound: {
		title: 'This page doesn’t exist',
		detail: 'The address may be mistyped, or from another version of Lanvyr.'
	},
	failed: {
		title: 'Something in Lanvyr went wrong',
		detail: 'Reload this page. If this comes back, reinstall Lanvyr.'
	},

	verdict: {
		checking: 'Checking your network',
		ok: 'Everything works',
		unchecked: 'Your network couldn’t be checked',
		problems: {
			uplink: 'Your internet connection isn’t set up',
			cable: 'The modem isn’t connected',
			address: 'Your provider isn’t letting you online',
			gateway: 'Your provider isn’t answering',
			outside: 'Your provider can’t reach the internet',
			dns: 'Website names can’t be looked up'
		} satisfies Record<Problem, string>,
		unstable: 'Your internet connection is unstable',
		wifi: 'Your Wi-Fi isn’t working',
		wired: 'Your home network isn’t working'
	},

	checking: 'Checking',
	now: 'Now',
	partColumn: 'Part of your network',

	parts: {
		internet: 'Internet',
		provider: 'Your provider',
		cable: 'Cable to the modem',
		router: 'Your router',
		wifi: 'Wi-Fi',
		wired: 'Wired'
	} satisfies Record<PartName, string>,
	states: {
		ok: 'Works',
		unstable: 'Losing data (packet loss)',
		down: 'Not working',
		off: 'Off',
		blocked: 'Can’t be checked',
		unchecked: 'Not checked'
	} satisfies Record<PartState, string>,
	answers: milliseconds,
	noAnswer: 'No answer',
	noAddress: 'Gives no address',
	notSetUp: 'Not set up',
	unplugged: 'Not connected',
	connected: (mbit: number | null) => (mbit ? speed(mbit) : 'Connected'),
	namesFail: 'Names can’t be looked up',
	uptime: (seconds: number) => `Up ${duration(seconds)}`,
	devices: (count: number) => (count ? plural(count, 'device') : 'No devices'),

	help: {
		uplink: ['Set up the internet connection in LuCI, under Network and then Interfaces.'],
		cable: [
			'Check that the modem is switched on. It can take 10 minutes to start.',
			'Unplug the cable between the modem and the router, and plug it back in at both ends.',
			'Try another cable.'
		],
		address: [
			'Unplug the modem for 3 minutes, then plug it in again. It can take 10 minutes to come back.',
			'If it’s still down, call your provider and read out these details.'
		],
		gateway: [
			'Unplug the modem for 3 minutes, then plug it in again. It can take 10 minutes to come back.',
			'If it’s still down, call your provider and read out these details.'
		],
		outside: [
			'Wait a few minutes. This is often a fault in your provider’s network.',
			'If it’s still down, call your provider and read out these details.'
		],
		dns: [
			'Restart your router.',
			'If that doesn’t help, choose another DNS server in LuCI, under Network and then Interfaces.'
		],
		unstable: [
			'Check that the cable between the modem and the router is firmly plugged in.',
			'Pause large downloads and uploads for a few minutes.',
			'If it goes on, call your provider and read out these details.'
		],
		wifi: [
			'Restart your router.',
			'If that doesn’t help, check the Wi-Fi settings in LuCI, under Network and then Wireless.'
		],
		wired: ['Restart your router.', 'If this comes back, check the interface lan in LuCI.']
	},
	details: {
		since: 'No answer since',
		gateway: 'Gateway',
		address: 'Your address',
		none: 'None',
		cable: 'Modem cable',
		copy: 'Copy details',
		copied: 'Copied',
		copyFailed: 'Select the details and copy them yourself.'
	},

	happened: {
		title: 'What happened',
		when: (from: Date, seconds: number) => `${time(from)}, ${shortDuration(seconds)}`,
		parts: {
			internet: 'The internet didn’t answer',
			provider: 'Your provider didn’t answer',
			cable: 'The modem was disconnected',
			router: 'The router didn’t work',
			wifi: 'Wi-Fi didn’t work',
			wired: 'The home network didn’t work'
		} satisfies Record<PartName, string>,
		// In place of the part's own text.
		problems: {
			dns: 'Website names couldn’t be looked up',
			uplink: 'The internet connection wasn’t set up'
		} as Partial<Record<Problem, string>>,
		unstable: 'The internet was unstable',
		unchecked: 'The router was too busy to check',
		interrupted: (count: number) => (count > 1 ? `, ${count} times` : '')
	},
	lane: {
		clear: 'No problems in the last 24 hours',
		started: (at: Date) => `Checked since ${time(at)}`,
		/** For example: Not working from 00:19 to 00:36. */
		event: (state: PartState, from: Date, to: Date | null) =>
			`${text.states[state]} from ${time(from)}${to ? ` to ${time(to)}` : ' until now'}`,
		join: (events: string[]) => list.format(events)
	},
	weakSignal: 'Weak Wi-Fi signal',

	clients: {
		title: (count: number) => plural(count, 'Device'),
		none: 'No devices are connected',
		loading: 'Looking for devices',
		search: 'Find a device',
		filter: 'Show',
		filters: {
			all: 'All',
			weak: 'Weak',
			wifi: 'Wi-Fi',
			wired: 'Wired',
			left: 'Not connected'
		},
		left: 'Not connected',
		noMatch: 'No device matches',
		reset: 'Show all devices',
		noAddress: 'Unknown address',
		unnamed: 'Unnamed device',
		wifi: (band: string) => `Wi-Fi ${band} GHz`,
		wired: 'Wired',
		strength: { good: 'Good', weak: 'Weak', veryWeak: 'Very weak', unknown: 'Unknown' },
		/** The same, where nothing beside it says that it's about the signal. */
		signal: { weak: 'Weak signal', veryWeak: 'Very weak signal' },
		dBm: (signal: number) => `${signal}\u00a0dBm`
	},
	networks: {
		title: (count: number) => plural(count, 'Network'),
		loading: 'Reading your networks',
		name: networkName,
		down: 'Not active',
		unknown: 'Unknown',

		all: 'All networks',
		names: (names: string[]) => list.format(names),

		reach: 'Can reach',
		internet: 'Internet',
		nothing: 'Nothing else',
		some: 'some traffic',

		devices: 'Devices',
		wifi: 'Wi-Fi',
		noWifi: 'None',
		unnamed: 'Unnamed',
		bands: (bands: string[]) => `${list.format(bands)}\u00a0GHz`,
		security: {
			open: 'no password',
			owe: 'no password, encrypted (OWE)',
			wpa: 'WPA',
			'wpa-wpa2': 'WPA and WPA2',
			wpa2: 'WPA2',
			'wpa2-wpa3': 'WPA2 and WPA3',
			wpa3: 'WPA3'
		} satisfies Record<NonNullable<Network['wifi'][number]['security']>, string>,
		isolated: 'Devices can’t see each other',
		/** The bands and the security of a Wi-Fi. */
		radio: ({ bands, security }: Network['wifi'][number]): string =>
			[
				...(bands.length ? [text.networks.bands(bands)] : []),
				security ? text.networks.security[security] : text.networks.unknown
			].join(', '),

		ports: 'Cable ports',
		noPorts: 'None',
		tagged: 'tagged',
		vlan: 'VLAN',
		vlans: (vlans: number[]) => list.format(vlans.map(String)),
		noVlan: 'None',
		address: 'Router address',
		noAddress: 'None',
		dhcp: 'Gives out (DHCP)',
		noDhcp: 'Off',
		dhcpStopped: 'Not running',
		dhcpStoppedTitle: 'DHCP isn’t running',
		dhcpStoppedHelp: 'Devices get no address. If this stays, restart the router.',
		fixed: 'Only fixed addresses',
		to: 'to',
		lease: (seconds: number | null) => (seconds === null ? 'for good' : `for ${exactly(seconds)}`),
		ipv6: 'IPv6',
		noIpv6: 'None'
	},
	changeWifi: {
		open: (name: string) => `Change ${name}`,
		name: 'Name',
		password: 'Password',
		unchanged: 'Unchanged',
		nameMissing: 'Enter a name.',
		nameTooLong: 'This name is too long.',
		tooShort: (minimum: number) => `At least ${minimum} characters.`,
		unusable: 'At most 63 letters, digits, and signs, without accents.',
		effect: 'Every device on this Wi-Fi has to join it again.',
		failed: 'The router didn’t change the Wi-Fi. Try again.'
	},
	changeDhcp: {
		open: (network: string) => `Change the addresses of ${network}`,
		first: 'First address',
		last: 'Last address',
		outside: (from: string, to: string) => `From ${from} to ${to}.`,
		router: 'This is the router’s own address.',
		backwards: 'The last address comes before the first.',
		lease: 'Lease time',
		leaseTime: (seconds: number) => (seconds ? exactly(seconds) : 'For good'),
		effect: 'Connected devices keep their address until they renew it.',
		failed: 'The router didn’t change the addresses. Try again.'
	},
	changePorts: {
		open: (network: string) => `Change the cable ports of ${network}`,
		none: 'No network',
		/** A port that something else uses, such as the internet connection. */
		outside: 'Not one of your networks',
		also: (network: string) => `Also in ${network} (tagged)`,
		cableUnknown: 'Cable unknown',
		leaves: (port: string, network: string) => `${port} leaves ${network}.`,
		unused: (port: string) => `${port} won’t be in any network.`,
		moves: (devices: string[], network: string) =>
			`${list.format(devices)} ${devices.length === 1 ? 'moves' : 'move'} to ${network}.`,
		loses: (devices: string[], network: string) =>
			`${list.format(devices)} ${devices.length === 1 ? 'loses its' : 'lose their'} connection to ${network}.`,
		unsure: (port: string) => `Lanvyr can’t tell which devices are on ${port}.`,
		effect:
			'A device on a changed port gets its new address when you unplug its cable and plug it in again.',
		failed: 'The router didn’t change the ports. Try again.'
	},
	change: {
		apply: 'Apply',
		applying: 'Applying…',
		cancel: 'Cancel',
		other: 'Another change is still waiting. Try again in 2 minutes.',
		/** While the change waits for the browser to confirm it. */
		wifi: {
			changing: (name: string) => `Changing “${name}”`,
			wait: undoneWhenCutOff,
			join: (name: string) => `Join “${name}” on this device`,
			joinAgain: (name: string) => `Join “${name}” again with the new password`,
			over: 'The router should have the old name and password again by now.',
			undone: 'Your old Wi-Fi is back'
		},
		dhcp: {
			changing: (network: string) => `Changing ${network}`,
			wait: (seconds: number) =>
				`If the router can’t use the new addresses, the change is undone in ${plural(seconds, 'second')}. Don’t restart the router.`,
			over: 'The router should give out the old addresses again by now.',
			undone: 'Your old addresses are back'
		},
		ports: {
			changing: (network: string) => `Changing ${network}`,
			wait: (seconds: number) =>
				`If this device is on a changed port, unplug its cable and plug it in again. ${undoneWhenCutOff(seconds)}`,
			over: 'The router should have the old cable ports again by now.',
			undone: 'Your old cable ports are back'
		},
		undoneDetail: 'The change wasn’t confirmed in time, so the router undid it.',
		close: 'Close'
	},
	wake: {
		title: 'Wake-on-LAN',
		wake: 'Wake',
		wakeName: (name: string) => `Wake ${name}`,
		again: 'Wake again',
		waiting: 'Waking it',
		wakingName: (name: string) => `Waking ${name}`,
		waitingShort: 'Waking',
		seconds: stopwatch,
		back: (seconds: number) =>
			seconds ? `Back after ${stopwatch(seconds)}` : 'Back in less than a second',
		late: 'No answer after 2 minutes',
		alreadyOn: 'It was already on',
		lateShort: 'No answer',
		/** For a screen reader, about a device in the list. */
		news: {
			notSent: (name: string) => `The router couldn’t wake ${name}`,
			late: (name: string) => `No answer from ${name}`,
			back: (name: string) => `${name} is back`
		},
		check: [
			'Check that it has power, and that its cable is plugged in.',
			'In its BIOS or UEFI, turn on Wake-on-LAN. It can be called “Power on by PCI-E”.',
			'In its system, allow the network adapter to wake it. On Windows, also turn off fast startup.'
		],
		notSentShort: 'Not sent',
		notSent: 'The router couldn’t send the wake-up signal (magic packet). Try again.',
		turnOn: 'Turn on Wake-on-LAN',
		turnOff: 'Turn off Wake-on-LAN for every device',
		askTurnOff: 'Turn off Wake-on-LAN for every device?',
		askOffline: 'The internet is down, and turning it on again needs it.',
		confirmTurnOff: 'Turn off',
		keep: 'Keep it on',
		unknown: 'The router doesn’t say whether Wake-on-LAN is on. Lanvyr keeps asking.',
		needsInternet: 'Turning on Wake-on-LAN needs the internet, which is down.',
		steps: {
			checking: 'Checking the router',
			downloading: 'Downloading Wake-on-LAN',
			installing: 'Installing Wake-on-LAN',
			removing: 'Turning off Wake-on-LAN'
		} satisfies Record<NonNullable<Feature['step']>, string>,
		failures: {
			waiting:
				'Wake-on-LAN can’t change while a changed setting waits to be confirmed. Try again in 2 minutes.',
			busy: 'The router is installing something else. Try again in a minute.',
			offline:
				'The router couldn’t download Wake-on-LAN, and nothing changed. Check that the internet works, then try again.',
			unavailable:
				'The router’s package feeds don’t have Wake-on-LAN. Check the feeds, then try again.',
			failed: 'Wake-on-LAN stayed as it was, because the router’s package manager stopped:',
			unanswered: 'The router didn’t do that. Try again.'
		},
		failure: ({ reason, packages, needed, free }: FeatureFailure): string =>
			reason === 'conflict'
				? packages?.length
					? `Wake-on-LAN can’t be installed next to ${list.format(packages)}. Remove that if you don’t need it, then try again.`
					: 'Wake-on-LAN conflicts with another package on the router.'
				: reason === 'flash'
					? `The router has ${megabytes(free ?? 0)} of free storage, and Wake-on-LAN needs ${megabytes(needed ?? 0)}. Remove a package that you installed yourself, then try again.`
					: text.wake.failures[reason],
		openSoftware: 'Open the packages in LuCI'
	},
	client: {
		back: 'All devices',
		gone: 'This device isn’t connected',
		path: 'How it reaches the internet',
		internetDown: 'The internet is down for every device',
		seeWhy: 'See what’s wrong',
		tryWeak: 'Move it closer to the router, or connect it with a cable.',
		address: 'IP address',
		network: 'Network',
		mac: 'MAC address',
		since: 'Connected since',
		left: 'Not connected',
		leftSince: 'Last seen',
		before: (at: Date) => `Before ${since(at)}`,
		at: moment,
		unknown: 'Unknown'
	}
};
