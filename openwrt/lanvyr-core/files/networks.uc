// The networks of the home: their addresses, ports, and Wi-Fi, and what their devices can reach. netifd says what is
// running, and the configuration says the rest.
'use strict';

import { access, glob, readfile } from 'fs';
import { cursor } from 'uci';
import { default_routes } from './connection.uc';

// Where the kernel tells about network devices.
// Source: https://github.com/torvalds/linux/blob/v6.12/Documentation/ABI/testing/sysfs-class-net
export const NET = '/sys/class/net';

export function number_in(path) {
	let text = trim(readfile(path) ?? '');
	return length(text) ? int(text, 0) : null;
};

// In Mbit/s. Null without a cable, and for a device that has no speed.
export function speed_of(device) {
	let speed = number_in(`${NET}/${device}/speed`);
	return speed > 0 ? speed : null;
};

// The networks that devices in the home use. Neither an internet connection nor a tunnel, which has no `device`, is one.
// On an access point, the uplink is also the home network.
export function home_networks(interfaces, uplink) {
	let devices = filter([ uplink?.device, uplink?.l3_device ], length);
	return filter(interfaces, (iface) => iface.interface == 'lan' || (iface.device && iface.device != 'lo' &&
		!(iface.device in devices) && !(iface.l3_device in devices) && !length(default_routes(iface)) &&
		// One that is down has no routes to tell it apart by.
		(iface.up || iface.proto == 'static')));
};

// An option can be a list, or words in one string.
function words(value) {
	return type(value) == 'array' ? value : filter(split(value ?? '', /[ \t]+/), length);
}

function sections(uci, config, kind) {
	let found = [];
	uci.foreach(config, kind, (section) => { push(found, section); });
	return found;
}

// Source: https://github.com/openwrt/openwrt/blob/v25.12.7/package/base-files/files/lib/functions.sh, get_bool
function is_on(value) {
	return value in [ '1', 'yes', 'on', 'true', 'enabled' ];
}

function is_off(value) {
	return value in [ '0', 'no', 'off', 'false', 'disabled' ];
}

function enabled(section) {
	return !is_off(section.enabled);
}

// Which networks a Wi-Fi interface belongs to, by its device.
export function wifi_networks(radios) {
	let found = {};
	for (let radio in values(radios))
		for (let vif in radio.interfaces ?? [])
			if (vif.ifname && length(words(vif.config?.network)))
				found[vif.ifname] = words(vif.config.network)[0];
	return found;
};

// Source: https://github.com/openwrt/openwrt/blob/v25.12.7/package/network/config/wifi-scripts/files-ucode/usr/share/ucode/wifi/iface.uc,
// parse_encryption
const SECURITY = {
	none: 'open',
	owe: 'owe',
	psk: 'wpa',
	'psk-mixed': 'wpa-wpa2',
	psk2: 'wpa2',
	'sae-mixed': 'wpa2-wpa3',
	'psk3-mixed': 'wpa2-wpa3',
	'sae-compat': 'wpa2-wpa3',
	sae: 'wpa3',
	psk3: 'wpa3',
	wpa: 'wpa',
	'wpa-mixed': 'wpa-wpa2',
	wpa2: 'wpa2',
	'wpa3-mixed': 'wpa2-wpa3',
	wpa3: 'wpa3',
	'wpa3-192': 'wpa3'
};

// Whether one password opens the Wi-Fi. With WPA Enterprise or `ppsk`, a server knows the passwords.
function has_password(section) {
	return substr(section.encryption ?? '', 0, 3) in [ 'psk', 'sae' ] && !is_on(section.ppsk);
}

// What to write for a new name and password of these Wi-Fi interfaces, by section. Null when it can't be used. Without a
// password, they keep the one they have.
// Source: https://github.com/openwrt/openwrt/blob/v25.12.7/package/network/config/wifi-scripts/files-ucode/usr/share/ucode/wifi/ap.uc,
// iface_auth_type, for the length of a password
export function wifi_values(names, ssid, password) {
	if (!length(names) || type(ssid) != 'string' || !length(ssid) || length(ssid) > 32 || match(ssid, /[[:cntrl:]]/))
		return null;
	if (password != null && !match(password, /^[ -~]{8,63}$/))
		return null;

	let uci = cursor(), values = {};
	uci.load('/etc/config/wireless');
	for (let name in names) {
		let section = type(name) == 'string' ? uci.get_all('wireless', name) : null;
		if (section?.['.type'] != 'wifi-iface' || section.mode != 'ap' || (password != null && !has_password(section)))
			return null;
		values[name] = { ssid, ...(password != null ? { key: password } : {}) };
	}
	return values;
};

// The names that a network has on Wi-Fi. The answer of netifd holds the passwords too, so each field is copied by name.
function wifi_of(uci, radios, name) {
	let found = [];
	for (let radio in values(radios)) {
		if (radio.disabled)
			continue;
		let band = { '2g': '2.4', '5g': '5', '6g': '6' }[radio.config?.band];
		for (let vif in radio.interfaces ?? []) {
			let config = vif.config ?? {};
			if (config.mode != 'ap' || !(name in words(config.network)))
				continue;
			let security = SECURITY[split(config.encryption ?? 'none', '+')[0]];
			let isolated = !!config.isolate;
			let own = uci.get_all('wireless', vif.section) ?? {}, password = has_password(own);
			let same = filter(found, (wifi) => wifi.ssid == config.ssid && wifi.security == security &&
				wifi.isolated == isolated && wifi.password == password)[0];
			if (!same)
				push(found, same = { ssid: config.ssid, security, isolated, bands: [], sections: [], password, applied: true });
			if (vif.section && !(vif.section in same.sections))
				push(same.sections, vif.section);
			// netifd takes a new configuration and leaves `up` in one step, and is `up` again when hostapd runs it.
			// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/examples/wireless-device.uc, update and wdev_mark_up
			if (!radio.up || radio.pending || own.ssid != config.ssid || own.key != config.key)
				same.applied = false;
			if (band && !(band in same.bands))
				push(same.bands, band);
		}
	}
	for (let wifi in found)
		sort(wifi.bands, (a, b) => +a - +b);
	return found;
}

// The VLAN that a device is, and the device under it. Null for any other device.
function vlan_of(uci, device) {
	let own = filter(sections(uci, 'network', 'device'), (section) => section.name == device && section.type in [ '8021q', '8021ad' ])[0];
	if (own)
		return { id: int(own.vid), under: own.ifname };
	let dotted = match(device, /^(.+)\.([0-9]+)$/);
	return dotted ? { id: int(dotted[2]), under: dotted[1] } : null;
}

function bridge_of(uci, name) {
	return filter(sections(uci, 'network', 'device'), (section) => section.name == name && section.type == 'bridge')[0];
}

// The devices that a network is on.
function parts_of(uci, device) {
	let bridge = bridge_of(uci, device);
	return bridge ? words(bridge.ports) : filter([ device ], length);
}

// One entry in the ports of a bridge-vlan section: `lan1` or `lan1:u` without a tag, and `lan1:t` with one. A star makes
// this the VLAN of what comes in without a tag.
// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/config.c, config_init_vlan_entry
function vlan_port(entry) {
	let parts = split(entry, ':'), flags = parts[1] ?? '';
	return { name: parts[0], tagged: index(flags, 't') >= 0, primary: index(flags, '*') >= 0 };
}

// The cable ports of a network, and its VLANs. A bridge can join more than one.
// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/bridge.c, `has_vlans`
function ports_of(uci, device) {
	let vlans = [], ports = [];
	let add = (name, tagged) => {
		if (!length(filter(ports, (port) => port.name == name && port.tagged == tagged)))
			push(ports, { name, tagged });
	};

	for (let part in parts_of(uci, device)) {
		let vlan = vlan_of(uci, part);
		if (!vlan) {
			add(part, false);
			continue;
		}
		if (!(vlan.id in vlans))
			push(vlans, vlan.id);
		let filters = filter(sections(uci, 'network', 'bridge-vlan'), (section) => section.device == vlan.under);
		if (!length(filters)) {
			// Without any, a bridge passes every VLAN through all of its ports.
			for (let port in parts_of(uci, vlan.under))
				add(port, true);
			continue;
		}
		for (let entry in words(filter(filters, (section) => int(section.vlan) == vlan.id)[0]?.ports)) {
			let port = vlan_port(entry);
			add(port.name, port.tagged);
		}
	}
	return { vlans, ports };
}

// The bridge whose ports a network can get, with the VLANs on it. The network is on a VLAN of it, or on a bridge of its own
// that has such a VLAN as its only port, to join it with a Wi-Fi. Null for any other network, and for a bridge that doesn't
// have a list of ports for each VLAN.
// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/bridge.c, bridge_add_member, and device.c, __device_get, for a
// VLAN as the port of a bridge
function switch_of(uci, iface, home) {
	let parts = iface.device ? parts_of(uci, iface.device) : [];
	let vlan = length(parts) == 1 ? vlan_of(uci, parts[0]) : null, bridge = vlan ? bridge_of(uci, vlan.under) : null;
	if (!bridge)
		return null;

	// Entries by the name of their port.
	let vlans = map(filter(sections(uci, 'network', 'bridge-vlan'), (section) => section.device == bridge.name), (section) => {
		let entries = {};
		for (let entry in words(section.ports))
			entries[vlan_port(entry).name] = entry;
		return { section: section['.name'], id: int(section.vlan), entries };
	});
	let own = filter(vlans, (other) => other.id == vlan.id)[0];
	if (!own)
		return null;

	// netifd also adds a port that only a VLAN mentions.
	// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/bridge.c, bridge_config_init
	let members = words(bridge.ports), names = [ ...members ], at_home = [];
	for (let other in vlans)
		push(names, ...keys(other.entries));
	for (let other in home)
		for (let part in parts_of(uci, other.device)) {
			let found = vlan_of(uci, part);
			if (found?.under == bridge.name)
				push(at_home, found.id);
		}
	return {
		bridge, own, vlans, members,
		ports: map(uniq(names), (name) => ({
			name,
			// A port is without a tag in one VLAN. Taking it out of the VLAN of the internet connection would cut that off, and
			// the browser would confirm it.
			can_untag: !length(filter(vlans, (other) => !(other.id in at_home) && other.entries[name] && !vlan_port(other.entries[name]).tagged))
		}))
	};
}

// Whether netifd runs these VLANs. What it says also has the Wi-Fi interfaces on them.
// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/bridge.c, bridge_dump_port
function runs_vlans(found, running) {
	let names = map(found.ports, (port) => port.name);
	let written = (entries) => join(' ', sort(map(filter(map(entries, vlan_port), (port) => port.name in names),
		(port) => `${port.name}:${port.tagged ? 't' : ''}${port.primary ? '*' : ''}`)));
	return !length(filter(found.vlans, (vlan) => {
		let own = filter(running, (other) => other.id == vlan.id)[0];
		return !own || written(own.ports) != written(values(vlan.entries));
	}));
}

// What to write to turn ports `off`, or on as `untagged` or `tagged`, for each network in `wanted`. The answer goes by
// section. Null when it can't be used, such as when two networks want something else for a port of the same VLAN.
export function port_values(home, wanted) {
	let uci = cursor(), bridges = {}, untagged = {}, changed = {}, result = {};
	uci.load('/etc/config/network');

	for (let network, states in wanted) {
		let iface = filter(home, (iface) => iface.interface == network)[0];
		let found = iface ? switch_of(uci, iface, home) : null;
		if (!found || type(states) != 'object')
			return null;
		// Networks on one bridge change the same VLANs.
		let bridge = bridges[found.bridge.name] ??= found;
		let own = filter(bridge.vlans, (vlan) => vlan.id == found.own.id)[0];
		own.wanted ??= {};

		for (let name, state in states) {
			let port = filter(bridge.ports, (port) => port.name == name)[0];
			if (!port || !(state in [ 'off', 'untagged', 'tagged' ]) || (state == 'untagged' && !port.can_untag))
				return null;
			if ((own.wanted[name] ??= state) != state || (state == 'untagged' && (untagged[name] ??= own) != own))
				return null;
			for (let vlan in bridge.vlans) {
				let entry = vlan.entries[name], now = entry ? vlan_port(entry) : null, next = entry;
				if (vlan == own) {
					if (state != (now ? (now.tagged ? 'tagged' : 'untagged') : 'off'))
						next = { off: null, untagged: `${name}:u*`, tagged: `${name}:t` }[state];
				}
				else if (now && state == 'untagged') {
					next = now.tagged ? (now.primary ? `${name}:t` : entry) : null;
				}
				if (next != entry) {
					vlan.entries[name] = next;
					changed[vlan.section] = true;
				}
			}
		}
	}

	for (let bridge in values(bridges)) {
		let names = map(bridge.ports, (port) => port.name), vlans = filter(bridge.vlans, (vlan) => changed[vlan.section]);
		for (let vlan in vlans)
			result[vlan.section] = { ports: filter(map(names, (name) => vlan.entries[name]), length) };
		// Without this, a port that no VLAN mentions any more would leave the bridge, and nobody could turn it on again.
		if (length(vlans) && length(names) > length(bridge.members))
			result[bridge.bridge['.name']] = { ports: names };
	}
	return length(result) ? result : null;
};

function number_of(address) {
	let number = 0;
	for (let part in split(address, '.'))
		number = number * 256 + int(part);
	return number;
}

// How many addresses a network has after its first one. A mask is a number of bits, or written as an address.
function hosts_of(mask) {
	return index(`${mask}`, '.') >= 0 ? 0xffffffff - number_of(mask) : (1 << (32 - int(mask))) - 1;
}

export function holds(subnet, address) {
	let hosts = hosts_of(subnet.mask);
	return (number_of(subnet.address) | hosts) == (number_of(address) | hosts);
};

function address_of(number) {
	return join('.', map([ 24, 16, 8, 0 ], (shift) => (number >> shift) & 255));
}

function address_of_interface(iface) {
	let ipv4 = iface['ipv4-address']?.[0];
	return ipv4 ? { address: ipv4.address, mask: ipv4.mask } : null;
}

// The ranges that each running dnsmasq gives out, as its configuration has them, by the name of its section. procd starts
// it in a jail that keeps the file it started with, also after its init script has replaced that file. It writes its PID file
// once it has accepted the configuration, and removes it when it ends.
// Sources: https://github.com/openwrt/openwrt/blob/v25.12.7/package/network/services/dnsmasq/files/dnsmasq.init,
// dnsmasq_start, and https://thekelleys.org.uk/gitweb/?p=dnsmasq.git;a=blob;f=src/dnsmasq.c;hb=refs/tags/v2.93, `runfile`
function running_ranges() {
	let found = {};
	for (let file in glob('/proc/[0-9]*/cmdline')) {
		let command = split(readfile(file) ?? '', '\0');
		if (!match(command[0], /(^|\/)dnsmasq$/))
			continue;
		let root = replace(file, /cmdline$/, 'root');
		let argument = (flag) => root + command[index(command, flag) + 1];
		if (!('-C' in command) || !('-x' in command) || !access(argument('-x')))
			continue;
		let ranges = found[replace(argument('-C'), /^.*\/dnsmasq\.conf\./, '')] = [];
		for (let line in split(readfile(argument('-C')) ?? '', '\n')) {
			// A range can be only for devices with some tags, and have options behind it.
			let range = match(line, /^dhcp-range=(tag:[^,]*,)*([^ ]+)/);
			if (range)
				push(ranges, range[2]);
		}
	}
	return found;
}

// What dnsmasq makes of the configuration of a network. Null when it gives out no addresses.
// Source: https://github.com/openwrt/openwrt/blob/v25.12.7/package/network/services/dnsmasq/files/dnsmasq.init, dhcp_add,
// and package/base-files/files/bin/ipcalc.sh for the range
function dhcp_server(uci, iface) {
	let dhcp = filter(sections(uci, 'dhcp', 'dhcp'), (section) => section.interface == iface.interface)[0];
	let address = address_of_interface(iface);
	if (!dhcp || !address || iface.proto != 'static' || is_on(dhcp.ignore) || dhcp.dhcpv4 == 'disabled')
		return null;

	let own = number_of(address.address), hosts = hosts_of(dhcp.netmask ?? address.mask), network = own & ~hosts;
	let lowest = network + 1, highest = (network | hosts) - 1;
	let from = max(network | (number_of(dhcp.start ?? '100') & hosts), lowest);
	if (from == own)
		from++;
	let to = min(from + int(dhcp.limit ?? 150) - 1, highest);
	if (to == own)
		to--;
	if (from > to)
		return null;
	return { dhcp, own, hosts, lowest, highest, from, to, fixed: is_off(dhcp.dynamicdhcpv4 ?? dhcp.dynamicdhcp) };
}

function dhcp_of(uci, iface, running) {
	let server = dhcp_server(uci, iface);
	if (!server)
		return null;
	let dhcp = server.dhcp, leasetime = dhcp.leasetime ?? '12h';
	let from = address_of(server.from), to = address_of(server.to);

	let time = match(leasetime, /^([0-9]+)([smhdw]?)$/);
	// Without a number, it's `infinite`.
	let lease = time ? int(time[1]) * { '': 1, s: 1, m: 60, h: 3600, d: 86400, w: 604800 }[time[2]] : null;
	let expected = join(',', [ `set:${dhcp.networkid ?? iface.interface}`, from, server.fixed ? 'static' : to,
		address_of(0xffffffff - server.hosts), leasetime ]);
	// Without an `instance`, every dnsmasq gives out the range.
	let servers = dhcp.instance ? filter([ running[dhcp.instance] ], (ranges) => ranges != null) : values(running);
	return {
		range: server.fixed ? null : { from, to },
		limits: { from: address_of(server.lowest), to: address_of(server.highest) },
		lease,
		applied: length(filter(servers, (ranges) => expected in ranges)) > 0,
		running: length(servers) > 0
	};
}

function address_in(server, text) {
	if (type(text) != 'string' || length(iptoarr(text)) != 4)
		return null;
	let number = number_of(text);
	// At the end of a range, the router's own address moves that end.
	return number >= server.lowest && number <= server.highest && number != server.own ? number : null;
}

// What to write for a new range and lease time of a network, by section. Null when it can't be used. Without a range or a
// lease time, the network keeps the one it has. A lease time of 0 seconds never ends.
export function dhcp_values(iface, wanted) {
	let uci = cursor();
	uci.load('/etc/config/dhcp');
	let server = dhcp_server(uci, iface), values = {};
	if (!server)
		return null;

	if (wanted.from != null || wanted.to != null) {
		let from = address_in(server, wanted.from), to = address_in(server, wanted.to);
		if (server.fixed || from == null || to == null || from > to)
			return null;
		values.start = `${from & server.hosts}`;
		values.limit = `${to - from + 1}`;
	}
	let lease = wanted.lease;
	if (lease != null) {
		// dnsmasq makes a shorter one 2 minutes, and its longest is the one that never ends.
		// Source: https://thekelleys.org.uk/gitweb/?p=dnsmasq.git;a=blob;f=src/option.c;hb=refs/tags/v2.93, `lease_time`
		if (type(lease) != 'int' || (lease != 0 && (lease < 120 || lease >= 0xffffffff)))
			return null;
		let unit = filter([ [ 86400, 'd' ], [ 3600, 'h' ], [ 60, 'm' ], [ 1, 's' ] ], (unit) => lease % unit[0] == 0)[0];
		values.leasetime = lease ? `${lease / unit[0]}${unit[1]}` : 'infinite';
	}
	return length(values) ? { [server.dhcp['.name']]: values } : null;
};

// What can't narrow a rule down. A rule with any other option is only about some of the traffic.
const NEUTRAL = [ 'name', '_name', 'src', 'dest', 'proto', 'target', 'enabled', 'counter', 'log', 'log_limit' ];

// Every rule of the firewall about traffic between two zones, in the order it's checked: those for every source first,
// then those of the source's own zone, with the rules before the forwardings in each.
// Source: https://github.com/openwrt/firewall4/blob/b6e51575/root/usr/share/firewall4/templates/ruleset.uc, `chain forward`,
// and root/usr/share/ucode/fw4.uc, parse_rule and parse_forwarding
function firewall_of(uci) {
	let steps = [];
	for (let kind in [ 'rule', 'forwarding' ])
		for (let section in sections(uci, 'firewall', kind)) {
			if (!enabled(section) || !section.src || !section.dest)
				continue;
			let target = kind == 'forwarding' ? 'ACCEPT' : uc(section.target ?? '');
			if (!(target in [ 'ACCEPT', 'DROP', 'REJECT' ]))
				continue;
			let every = kind == 'forwarding' || length(filter(words(section.proto), (proto) => lc(proto) in [ 'all', 'any', '*' ]));
			push(steps, {
				src: section.src,
				dest: section.dest,
				accept: target == 'ACCEPT',
				whole: every && !length(filter(keys(section), (key) => substr(key, 0, 1) != '.' && !(key in NEUTRAL)))
			});
		}
	return {
		steps: [ ...filter(steps, (step) => step.src == '*'), ...filter(steps, (step) => step.src != '*') ],
		zones: filter(sections(uci, 'firewall', 'zone'), (zone) => enabled(zone) && zone.name),
		forward: uc(sections(uci, 'firewall', 'defaults')[0]?.forward ?? 'DROP') == 'ACCEPT'
	};
}

// How much of the traffic from one zone to another the firewall lets through: `all`, `some`, or null for nothing.
function traffic(firewall, src, dest) {
	let accepted = false, denied = false;
	let steps = filter(firewall.steps, (step) => step.src in [ '*', src.name ] && step.dest in [ '*', dest?.name ]);
	// A zone's own `forward` is about the networks inside it.
	if (dest?.name == src.name && src.forward)
		push(steps, { accept: uc(src.forward) == 'ACCEPT', whole: true });
	push(steps, { accept: firewall.forward, whole: true });

	for (let step in steps) {
		if (step.whole)
			return step.accept ? (denied ? 'some' : 'all') : (accepted ? 'some' : null);
		if (step.accept)
			accepted = true;
		else
			denied = true;
	}
}

// Null when the firewall says nothing about the network.
function reach_of(firewall, interfaces, iface, home, uplink) {
	// A zone is about devices, so it also has every other network on them.
	let zone_of = (iface) => filter(firewall.zones, (zone) => {
		let names = words(zone.network);
		return iface.interface in names || (iface.l3_device && (iface.l3_device in words(zone.device) ||
			length(filter(interfaces, (other) => other.l3_device == iface.l3_device && other.interface in names))));
	})[0];
	let own = zone_of(iface);
	if (!own || !uplink || uplink.interface == iface.interface)
		return null;

	let found = [], outside = zone_of(uplink), seen = [ outside?.name ];
	let add = (to, name, zone) => {
		let amount = traffic(firewall, own, zone);
		if (amount)
			push(found, { to, name, traffic: amount });
	};
	add('internet', null, outside);
	for (let other in home) {
		let zone = zone_of(other);
		push(seen, zone?.name);
		if (other != iface)
			add('network', other.interface, zone);
	}
	// Such as the zone of a VPN.
	for (let zone in firewall.zones)
		if (!(zone.name in seen))
			add('zone', zone.name, zone);
	return found;
}

// Whether a cable connects a port to a device that is on. Null for a port that the router doesn't have or has switched off.
function is_connected(port) {
	let carrier = number_in(`${NET}/${port}/carrier`);
	return carrier == null ? null : carrier == 1;
}

export function describe_networks(interfaces, uplink, radios, vlans_of) {
	// Loaded by its path, a file comes without the changes that nobody applied yet.
	// Source: https://github.com/openwrt/uci/blob/66127cd7/file.c, uci_file_load
	let uci = cursor();
	for (let config in [ 'network', 'dhcp', 'firewall', 'wireless' ])
		uci.load(`/etc/config/${config}`);
	let home = home_networks(interfaces, uplink), firewall = firewall_of(uci), running = running_ranges(), bridges = {};
	let membership_of = (iface) => {
		let found = switch_of(uci, iface, home);
		if (!found)
			return null;
		let name = found.bridge.name;
		return {
			ports: map(found.ports, (port) => ({ ...port, connected: is_connected(port.name), speed: speed_of(port.name) })),
			applied: runs_vlans(found, bridges[name] ??= vlans_of(name))
		};
	};

	return map(home, (iface) => ({
		name: iface.interface,
		up: !!iface.up,
		address: address_of_interface(iface),
		dhcp: dhcp_of(uci, iface, running),
		ipv6: map(iface['ipv6-prefix-assignment'] ?? [], (prefix) => ({ address: prefix.address, mask: prefix.mask })),
		...ports_of(uci, iface.device),
		membership: membership_of(iface),
		wifi: wifi_of(uci, radios, iface.interface),
		reach: reach_of(firewall, interfaces, iface, home, uplink)
	}));
};
