// The clients of the router: who is connected, over what, and how well. Wi-Fi clients come from hostapd, and wired ones
// from the bridge's forwarding table and the kernel's neighbor table.
'use strict';

import { access, lsdir, popen, readfile } from 'fs';
import { cursor } from 'uci';
import { holds, NET, number_in, speed_of } from './networks.uc';

// Source: https://github.com/openwrt/openwrt/blob/v25.12.7/package/network/services/hostapd/src/src/ap/ubus.c,
// hostapd_bss_get_clients
function wifi_clients(ubus, networks) {
	let found = {};
	for (let object in filter(ubus.list() ?? [], (name) => match(name, /^hostapd\./))) {
		let ap = ubus.call(object, 'get_clients');
		let band = ap?.freq < 3000 ? '2.4' : ap?.freq < 5925 ? '5' : '6';
		for (let mac, client in ap?.clients ?? {})
			if (client.assoc)
				found[lc(mac)] = {
					network: networks[substr(object, 8)],
					connection: { type: 'wifi', band, signal: client.signal || null }
				};
	}
	return found;
}

function is_wifi(device) {
	return access(`${NET}/${device}/phy80211`);
}

// The bridge that a device is, or that it is a VLAN of.
function bridge_of(device) {
	for (let name in [ device, ...map(filter(lsdir(`${NET}/${device}`) ?? [], (name) => match(name, /^lower_/)),
		(name) => substr(name, 6)) ])
		if (access(`${NET}/${name}/brif`))
			return name;
	return null;
}

// The clients on the cables of a bridge, by the port where the last packet from each one came in. Its Wi-Fi ports can hold
// clients that have left, which hostapd knows better.
// The kernel's __fdb_entry: 6 bytes of address, the port's number, whether the address is the router's own, 4 bytes
// with the time since the last packet from it, and 4 more.
// Sources: https://github.com/torvalds/linux/blob/v6.12/include/uapi/linux/if_bridge.h and net/bridge/br_fdb.c,
// br_fdb_fillbuf
function bridge_clients(bridge) {
	let found = {}, ports = {};
	for (let port in lsdir(`${NET}/${bridge}/brif`) ?? [])
		if (!is_wifi(port))
			ports[number_in(`${NET}/${port}/brport/port_no`)] = port;

	let table = readfile(`${NET}/${bridge}/brforward`) ?? '';
	for (let i = 0; i + 16 <= length(table); i += 16) {
		let port = ports[ord(table, i + 6)];
		if (!port || ord(table, i + 7))
			continue;
		let mac = join(':', map([ 0, 1, 2, 3, 4, 5 ], (n) => sprintf('%02x', ord(table, i + n))));
		// In hundredths of a second, with the lowest byte first on every processor that Lanvyr supports. A device has an entry
		// for each VLAN.
		let age = (ord(table, i + 8) | ord(table, i + 9) << 8 | ord(table, i + 10) << 16 | ord(table, i + 11) << 24) / 100.0;
		if (!found[mac] || age < found[mac].age)
			found[mac] = { port, age };
	}
	return found;
}

// Finds the cable port of a client on a bridge. When it came in over a VLAN of another bridge, that bridge knows the port.
// It's null when that one has forgotten the client. `tables` keeps what each bridge answered.
function wired_connection(tables, mac, port) {
	let below = bridge_of(port);
	if (below)
		port = (tables[below] ??= bridge_clients(below))[mac]?.port;
	return { type: 'wired', speed: port ? speed_of(port) : null, port };
}

function neighbors() {
	let process = popen('ip -4 neigh show', 'r');
	let found = [];
	for (let line = process?.read('line'); length(line); line = process.read('line')) {
		let entry = match(line, /^([0-9.]+) dev ([^ ]+) .*lladdr ([0-9a-f:]{17}).* ([A-Z]+)\s*$/);
		if (entry)
			push(found, { address: entry[1], device: entry[2], mac: entry[3], state: entry[4] });
	}
	process?.close();
	return found;
}

// The name the user gave the client's address in OpenWrt, or else the one the client asked for.
function names() {
	let found = {}, leases = {}, uci = cursor();

	// Expiry, MAC address, IP address, name, and client ID.
	// Source: https://thekelleys.org.uk/gitweb/?p=dnsmasq.git;a=blob;f=src/lease.c;hb=v2.93, lease_update_file
	for (let line in split(readfile('/tmp/dhcp.leases') ?? '', '\n')) {
		let lease = split(line, ' ');
		if (length(lease) < 4)
			continue;
		leases[lc(lease[1])] = lease[2];
		if (lease[3] != '*')
			found[lc(lease[1])] = lease[3];
	}
	uci.foreach('dhcp', 'host', (host) => {
		for (let macs in type(host.mac) == 'array' ? host.mac : [ host.mac ])
			for (let mac in split(macs ?? '', ' '))
				if (length(mac) && host.name)
					found[lc(mac)] = host.name;
	});
	return { names: found, leases };
}

// The address of a device as the router knows it now. It can get another one when it starts.
export function address_of(mac) {
	return filter(neighbors(), (neighbor) => neighbor.mac == mac)[0]?.address ?? names().leases[mac];
};

// Whether a device has answered the kernel, which keeps saying so for a while after the device is gone.
export function is_reachable(mac, device) {
	return length(filter(neighbors(), (neighbor) => neighbor.mac == mac && neighbor.device == device && neighbor.state == 'REACHABLE')) > 0;
};

// Whether a packet came from a wired device within the last seconds. Null without a bridge, which knows the time of it.
export function was_heard(mac, device, seconds) {
	let bridge = bridge_of(device);
	return bridge ? (bridge_clients(bridge)[mac]?.age ?? seconds) < seconds : null;
};

// The one of these networks that holds the address. Networks that share a device can't be told apart in another way.
function network_of(networks, address) {
	if (length(networks) == 1)
		return networks[0].name;
	return filter(networks, (network) => address &&
		length(filter(network.subnets, (subnet) => holds(subnet, address))))[0]?.name;
}

// `lan` holds the networks on each device, and `wifi_networks` the name of the one on each Wi-Fi interface. `idle` are
// the addresses to ping, as the kernel can't say whether they are still there.
export function find_clients(ubus, lan, wifi_networks) {
	let connections = {}, networks = {}, addresses = {}, idle = [], bridged = {}, tables = {};

	for (let device, shared in lan) {
		let bridge = bridge_of(device);
		bridged[device] = bridge ? (tables[bridge] ??= bridge_clients(bridge)) : null;
		// The table of a bridge with VLANs doesn't say which VLAN a client is in, so only its neighbors count.
		if (bridge == device)
			for (let mac, entry in bridged[device]) {
				connections[mac] = wired_connection(tables, mac, entry.port);
				networks[mac] = shared;
			}
	}

	for (let neighbor in neighbors()) {
		if (!(neighbor.device in lan) || neighbor.state in [ 'FAILED', 'INCOMPLETE' ])
			continue;
		addresses[neighbor.mac] = neighbor.address;
		// The kernel remembers a client for a while after it left the Wi-Fi. Only a cable's port makes it a wired one.
		let wired = bridged[neighbor.device]
			? bridged[neighbor.device][neighbor.mac]
			: is_wifi(neighbor.device) ? null : { port: neighbor.device };
		if (wired)
			connections[neighbor.mac] = wired_connection(tables, neighbor.mac, wired.port);
		networks[neighbor.mac] = lan[neighbor.device];
		if (neighbor.state == 'STALE')
			push(idle, neighbor);
	}

	// hostapd knows for certain, so it comes last.
	let wifi = wifi_clients(ubus, wifi_networks);
	for (let mac, client in wifi) {
		connections[mac] = client.connection;
		if (client.network)
			networks[mac] = filter(values(lan), (shared) => client.network in map(shared, (network) => network.name))[0] ??
				[ { name: client.network } ];
	}

	let known = names(), clients = {};
	for (let mac, connection in connections) {
		let address = addresses[mac] ?? known.leases[mac] ?? null;
		clients[mac] = {
			name: known.names[mac] ?? null,
			address,
			network: network_of(networks[mac] ?? [], address),
			connection
		};
	}

	return {
		clients,
		idle: map(filter(idle, (neighbor) => !wifi[neighbor.mac]), (neighbor) => neighbor.address)
	};
};
