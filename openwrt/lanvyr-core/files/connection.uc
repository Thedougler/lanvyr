// The checks of the router's connection, in the order of ADR 0009, and what their results mean.
'use strict';

import { popen } from 'fs';

// Cloudflare's, by address: it needs no DNS, so a DNS failure and a lost connection stay apart (ADR 0009).
const OUTSIDE = '1.1.1.1', OUTSIDE_IPV6 = '2606:4700:4700::1111';

// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/ubus.c, netifd_dump_status
export function default_routes(iface) {
	return filter(iface.route ?? [], (route) => route.mask == 0 && (route.target == '0.0.0.0' || route.target == '::'));
};

// The interface with the default route. Without a connection there is none, and then it's the one OpenWrt calls `wan`.
export function find_uplink(interfaces) {
	let found = null, metric = null, gateway = null;

	for (let iface in interfaces) {
		for (let route in default_routes(iface)) {
			// IPv4 first, as the outside server is checked over IPv4.
			let cost = (route.metric ?? iface.metric ?? 0) + (route.target == '::' ? 1000000 : 0);
			if (metric == null || cost < metric) {
				found = iface;
				metric = cost;
				gateway = route.nexthop;
			}
		}
	}

	found ??= filter(interfaces, (iface) => iface.interface == 'wan')[0];
	if (!found)
		return null;

	return {
		interface: found.interface,
		device: found.device ?? found.l3_device,
		l3_device: found.l3_device,
		address: found.up ? (found['ipv4-address']?.[0]?.address ?? found['ipv6-address']?.[0]?.address) : null,
		// A tunnel such as DS-Lite has a route without a gateway.
		gateway: (gateway == '0.0.0.0' || gateway == '::') ? null : gateway
	};
};

function run(command) {
	return popen(`${command} 2>/dev/null`, 'r');
}

function ping(address, device) {
	if (!match(address ?? '', /^[0-9a-fA-F.:]+$/))
		return null;
	// A link-local IPv6 gateway is only reachable through its interface.
	let through = match(address, /^fe80:/) && match(device ?? '', /^[A-Za-z0-9_.@-]+$/) ? `-I ${device} ` : '';
	return run(`ping -c 1 -W 2 -w 3 ${through}${address}`);
}

// Milliseconds, false without an answer, or null when there was nothing to ping.
function answer(process) {
	if (!process)
		return null;
	let time = match(process.read('all') ?? '', /time=([0-9.]+) ms/);
	return process.close() == 0 && time ? +time[1] : false;
}

// "No such name" is an answer too: the lookup went all the way to the servers in charge of the name.
function resolves(name, server) {
	let process = run(`nslookup -type=a -timeout=2 -retry=1 ${name} ${server}`);
	let output = process.read('all') ?? '';
	return process.close() == 0 || !!match(output, /NXDOMAIN/);
}

// Runs in a child process, for up to 11 seconds: 3 for the pings, and 4 for each of the lookups.
export function probe(uplink, idle) {
	let gateway = ping(uplink?.gateway, uplink?.l3_device);
	let server = match(uplink?.address ?? '', /:/) ? OUTSIDE_IPV6 : OUTSIDE;
	let outside = ping(server);
	// A ping makes the kernel look for a client it has not heard from, whether or not the client answers pings.
	let others = map(idle, (address) => ping(address));

	// A new name each time, so that no cache answers. It belongs to the operator of the outside server.
	let name = sprintf('lanvyr-%08x.one.one.one.one', clock(true)[1]);
	let dns = resolves(name, '127.0.0.1');
	let result = { gateway: answer(gateway), outside: answer(outside), dns };

	// Some providers drop pings. The outside server also answers DNS lookups.
	result.reachable = result.outside !== false || resolves(name, server);
	for (let other in others)
		other?.close();
	return result;
};

// The first step that fails, or null. A step that works proves the ones before it, so a gateway that ignores pings is
// not a failure while the internet works.
export function first_problem(uplink, carrier, result) {
	if (result.reachable)
		return result.dns ? null : 'dns';
	if (!uplink)
		return 'uplink';
	if (carrier === false)
		return 'cable';
	if (!uplink.address)
		return 'address';
	// A provider that blocks a connection, such as one with an unpaid bill, often still answers DNS lookups.
	return result.gateway === false && !result.dns ? 'gateway' : 'outside';
};

// What a problem means for each part of the connection. Behind the failing one, nothing can be checked.
export function connection_states(problem) {
	switch (problem) {
	case null:
		return { cable: 'ok', provider: 'ok', internet: 'ok' };
	case 'uplink':
	case 'cable':
		return { cable: 'down', provider: 'blocked', internet: 'blocked' };
	case 'address':
	case 'gateway':
		return { cable: 'ok', provider: 'down', internet: 'blocked' };
	default:
		return { cable: 'ok', provider: 'ok', internet: 'down' };
	}
};
