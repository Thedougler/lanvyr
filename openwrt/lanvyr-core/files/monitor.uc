// Lanvyr's monitor: checks the network all day, keeps the last 24 hours in memory, and publishes them as the ubus object
// `lanvyr.network` (ADR 0010). It sends ages in seconds and no times of day, because a router has no clock of its own
// and starts with a wrong one until the internet works.
'use strict';

import { mkdir, open, readfile, rename, unlink } from 'fs';
import * as uloop from 'uloop';
import { connect, STATUS_NOT_FOUND, STATUS_UNKNOWN_ERROR } from 'ubus';
import { connection_states, find_uplink, first_problem, probe } from './connection.uc';
import { address_of, find_clients, is_reachable, was_heard } from './clients.uc';
import { keep_dnsmasq } from './dnsmasq.uc';
import { is_on, publish_features } from './features.uc';
import { home_networks, wifi_networks } from './networks.uc';

// Seconds between two rounds. Tests shorten it.
const INTERVAL = +(getenv('LANVYR_INTERVAL') ?? 10);
const DAY = 24 * 60 * 60;

// A child that dies never answers. The longest round takes 11 seconds (`probe`).
const ROUND_LIMIT = 20;

// The connection is unstable when this many of the last pings to the outside server were lost: 10% over 5 minutes. To be
// tuned on real connections. Tests look at fewer pings.
const PINGS = +(getenv('LANVYR_PINGS') ?? 30), LOST = 3;

// Bounds the memory that a part which fails and recovers all day can use.
const HISTORY = 500;

// The wired devices that can be woken, on flash while Wake-on-LAN is on: after a power cut, the router has to know the ones
// that stayed off. Beyond this many, the ones that left first go: each takes about 100 bytes of flash and of every answer
// to the browser, and 64 of them are more than the wired devices of a home.
const DEVICES = '/etc/lanvyr/devices.json', MOST_DEVICES = 64;

// How long the monitor looks for a device after waking it, and tells that it came back, in seconds. A server can take
// minutes to start.
const WAKE_LIMIT = 10 * 60;

const PARTS = [ 'internet', 'provider', 'cable', 'router', 'wifi', 'wired' ];

let ubus = connect(null, 5);
if (!ubus)
	die('ubusd is not running');

function now() {
	let time = clock(true);
	return time[0] + time[1] / 1000000000.0;
}

const started = now();
let checked = null; // when the last round ended
let failing = null; // when the current failure was first seen
let outage = null; // the confirmed failure: { problem, at }
let last = {}; // the last round's uplink, speed and probe results
let pings = [];
let history = {};
let clients = null;
let lan = {}; // the networks on each device, in the last round
let left = {}; // the wired devices that aren't there any more, by MAC address
let kept = null; // the content of DEVICES
let wakes = {}; // by MAC address: { at, device, address, connected, lost, took }
for (let part in PARTS)
	history[part] = [];

function record(part, state, at, problem) {
	let entries = history[part], latest = entries[-1];
	if (latest?.state != state || latest?.problem != problem)
		push(entries, { state, problem, at });
	while (length(entries) > HISTORY || (length(entries) > 1 && entries[1].at < now() - DAY))
		shift(entries);
}

// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/examples/wireless-device.uc, status
function wifi_state(status) {
	let radios = values(status);
	if (!length(radios))
		return null;
	// A radio is up without a network too, as on a new router, whose networks are all disabled. netifd leaves those out.
	// Source: https://github.com/openwrt/openwrt/blob/v25.12.7/package/network/config/wifi-scripts/files/lib/netifd/wireless.uc#L131
	let enabled = filter(radios, (radio) => !radio.disabled && length(radio.interfaces));
	if (!length(enabled))
		return 'off';
	return length(filter(enabled, (radio) => !radio.up && !radio.pending)) ? 'down' : 'ok';
}

// A device that makes up its own MAC address, as phones do for each Wi-Fi, comes back with another one.
// Source: https://standards.ieee.org/wp-content/uploads/import/documents/tutorials/eui.pdf, "universally administered"
function can_wake(mac, client) {
	return client.connection.type == 'wired' && !(hex(substr(mac, 0, 2)) & 2);
}

function read_devices() {
	kept = readfile(DEVICES);
	try {
		for (let device in json(kept ?? '[]'))
			left[device.mac] = { name: device.name, address: device.address, network: device.network, at: null };
	}
	catch {
		// A power cut can leave half a file. The next round writes it again.
	}
}

// Writes only when a device is new or has changed, because flash wears out.
function keep_devices() {
	if (!is_on('wake_on_lan')) {
		if (kept != null)
			unlink(DEVICES);
		kept = null;
		return;
	}
	let known = { ...left };
	for (let mac, client in clients)
		if (can_wake(mac, client))
			known[mac] = { name: client.name, ...client.last };
	let text = sprintf('%J\n', map(sort(keys(known)), (mac) =>
		({ mac, name: known[mac].name, address: known[mac].address, network: known[mac].network })));
	if (text == kept)
		return;
	mkdir('/etc/lanvyr');
	// A full flash fails here, and the old file stays.
	let file = open(`${DEVICES}.new`, 'w'), written = file?.write(text) && file.flush();
	file?.close();
	if (written && rename(`${DEVICES}.new`, DEVICES))
		kept = text;
}

function update_clients(wifi) {
	let found = find_clients(ubus, lan, wifi);
	for (let mac, client in clients ?? {})
		if (!found.clients[mac] && can_wake(mac, client))
			left[mac] = { name: client.name, ...client.last, at: now() };
	for (let mac in found.clients)
		delete left[mac];
	// An unanswered one stays until the device is there, because someone has to go to the device and look.
	for (let mac, wake in wakes)
		if (now() - wake.at > WAKE_LIMIT + (wake.took ?? 0) && (wake.took != null || !left[mac]))
			delete wakes[mac];
	for (let mac in slice(sort(keys(left), (a, b) => (left[b].at ?? 0) - (left[a].at ?? 0)), MOST_DEVICES))
		delete left[mac];
	for (let mac, client in found.clients) {
		let before = (clients ?? {})[mac];
		// Nobody saw a client arrive that was there in the first round.
		client.since = clients ? (before ? before.since : now()) : null;
		// The kernel forgets the address of a device that is off before its place on the bridge.
		client.last = client.address || !before ? { address: client.address, network: client.network } : before.last;
	}
	clients = found.clients;
	keep_devices();
	return found.idle;
}

// The device of the router that a network is on.
function device_of(network) {
	return filter(keys(lan), (device) => length(filter(lan[device], (shared) => shared.name == network)))[0];
}

// Looks once a second for the devices that somebody woke.
let follow = null;
follow = uloop.timer(-1, () => {
	let waiting = 0;
	for (let mac, wake in wakes) {
		if (wake.took != null || now() - wake.at > WAKE_LIMIT)
			continue;
		waiting++;
		let look = (status) => {
			let seconds = now() - wake.at;
			if (!is_reachable(mac, wake.device))
				wake.lost = true;
			// Without a bridge, an answer to a ping is new, and so is a device that wasn't reachable in between.
			else if (wake.took == null && (was_heard(mac, wake.device, seconds) ?? (status === 0 || wake.lost)))
				wake.took = seconds;
		};
		// It makes the kernel ask for the device's address, which every device answers, also one that ignores pings.
		// The router has no lease for one that sets its address itself, and forgets it when the device is off.
		let address = address_of(mac) ?? wake.address;
		if (address)
			uloop.process('ping', [ '-c', '1', '-W', '1', address ], {}, look);
		else
			look();
	}
	if (waiting)
		follow.set(1000);
});

let timer;

function finish(uplink, link, wifi, wired, result) {
	let at = now();

	if (!result) {
		// Whether an outage goes on is unknown now, too.
		failing = outage = null;
		pings = [];
		for (let part in PARTS)
			if (length(history[part]))
				record(part, 'unchecked', at);
		return timer.set(INTERVAL * 1000);
	}

	let since = at;
	let problem = first_problem(uplink, link?.carrier, result);
	last = { uplink, speed: int(link?.speed ?? 0) || null, result };

	push(pings, result.outside !== false);
	while (length(pings) > PINGS)
		shift(pings);

	if (problem) {
		failing ??= at;
		// One lost packet is not an outage, so a first failure is checked again at once.
		if (!outage && failing == at)
			return timer.set(0);
		// An outage started when it was first seen. A later cause of the same outage starts now.
		since = outage ? at : failing;
		outage = { problem, at: failing };
		pings = [];
	}
	else {
		failing = null;
		outage = null;
	}

	let states = connection_states(problem);
	if (length(filter(pings, (answered) => !answered)) >= LOST && length(filter(pings, (answered) => answered)))
		states.internet = 'unstable';
	for (let part, state in states)
		record(part, state, since, state == 'down' ? problem : null);

	record('router', 'ok', at);
	if (wired != null)
		record('wired', wired ? 'ok' : 'down', at);
	if (wifi)
		record('wifi', wifi, at);
	checked = at;
	timer.set(INTERVAL * 1000);
}

// Source: https://github.com/openwrt/netifd/blob/cbb83a185740/ubus.c, netifd_dump_status, and system-linux.c for `speed`,
// such as `1000F`
function check() {
	// Rounds end at most ROUND_LIMIT + INTERVAL apart, unless the router was too busy to run them.
	if (checked && now() - checked > 2 * (ROUND_LIMIT + INTERVAL))
		for (let part in PARTS)
			if (length(history[part]))
				record(part, 'unchecked', checked);

	let interfaces = ubus.call('network.interface', 'dump')?.interface ?? [];
	let radios = ubus.call('network.wireless', 'status') ?? {};
	let uplink = find_uplink(interfaces);
	let link = uplink?.device ? ubus.call('network.device', 'status', { name: uplink.device }) : null;
	lan = {};
	for (let iface in home_networks(interfaces, uplink))
		if (iface.l3_device)
			lan[iface.l3_device] = [ ...(lan[iface.l3_device] ?? []),
				{ name: iface.interface, subnets: iface['ipv4-address'] ?? [] } ];
	let idle = update_clients(wifi_networks(radios));
	let wired = filter(interfaces, (iface) => iface.interface == 'lan')[0]?.up;
	let wifi = wifi_state(radios);

	let ended = false;
	let limit;
	let end = (result) => {
		if (ended)
			return;
		ended = true;
		limit?.cancel();
		finish(uplink, link, wifi, wired, result);
	};
	limit = uloop.timer(ROUND_LIMIT * 1000, () => end(null));
	// A few of the idle clients in each round, so that a full house doesn't start a hundred processes.
	if (!uloop.task(() => probe(uplink, slice(idle, 0, 8)), end))
		end(null);
}

function age(at) {
	return at == null ? null : int(now() - at);
}

// uhttpd adds the session to each call, and ucode refuses an argument that isn't declared.
const args = { ubus_rpc_session: '' };

const methods = {
	// Answers without a session, so it holds nothing about the home (ADR 0009).
	summary: {
		args,
		call: function() {
			let state = checked == null ? null : outage ? 'down' : history.internet[-1].state;
			return {
				checked: age(checked),
				internet: state,
				since: outage ? age(outage.at) : null,
				password_set: !match(readfile('/etc/shadow') ?? '', /(^|\n)root::/)
			};
		}
	},

	health: {
		args,
		call: function() {
			return {
				checked: age(checked),
				started: age(started),
				uptime: int(split(readfile('/proc/uptime') ?? '0', '.')[0]),
				problem: outage ? outage.problem : null,
				since: outage ? age(outage.at) : null,
				gateway: last.uplink?.gateway,
				address: last.uplink?.address,
				speed: last.speed,
				latency: { provider: last.result?.gateway || null, internet: last.result?.outside || null },
				parts: map(filter(PARTS, (part) => length(history[part])), (part) => ({
					part,
					history: map(history[part], (entry) => ({ state: entry.state, problem: entry.problem, age: age(entry.at) }))
				}))
			};
		}
	},

	clients: {
		args,
		call: function() {
			return {
				checked: age(checked),
				started: age(started),
				clients: map(keys(clients ?? {}), (mac) => ({ mac, ...clients[mac], since: age(clients[mac].since) })),
				left: map(keys(left), (mac) => ({ mac, name: left[mac].name, address: left[mac].address,
					network: left[mac].network, since: age(left[mac].at) })),
				wakes: map(keys(wakes), (mac) => ({ mac, age: age(wakes[mac].at), connected: wakes[mac].connected, took: wakes[mac].took == null ? null : int(wakes[mac].took) }))
			};
		}
	},

	// Sends a magic packet to a wired device, on the network it's on or was last seen on.
	wake: {
		args: { ...args, mac: '' },
		call: function(request) {
			let mac = request.args.mac, client = left[mac] ?? (clients ?? {})[mac];
			if (!client || client.connection?.type == 'wifi' || !is_on('wake_on_lan'))
				return STATUS_NOT_FOUND;
			let device = device_of(client.network);
			if (!device)
				return STATUS_NOT_FOUND;
			let at = now(), address = (left[mac] ?? client.last).address;
			// To every device on the network, because a switch can have forgotten where this one is.
			let sent = uloop.process('/usr/bin/etherwake', [ '-b', '-i', device, mac ], {}, (status) => {
				if (status == 0) {
					wakes[mac] = { at, device, address, connected: !left[mac], lost: false, took: null };
					follow.set(1000);
				}
				request.reply(status == 0 ? { sent: true } : null, status == 0 ? 0 : STATUS_UNKNOWN_ERROR);
			});
			return sent ? request.defer() : STATUS_UNKNOWN_ERROR;
		}
	}
};

read_devices();
uloop.init();
// An error in a callback otherwise ends the monitor without a word. procd starts it again.
// Source: https://github.com/jow-/ucode/blob/b885dd0fe1e9/lib/uloop.c, uc_uloop_guard and uc_uloop_vm_call
uloop.guard((error) => {
	warn(`${error.message}\n${error.stacktrace[0]?.context}\n`);
	uloop.end();
});
if (!ubus.publish('lanvyr.network', methods))
	die(`Can't publish lanvyr.network: ${ubus.error()}`);
if (!publish_features(ubus, args))
	die(`Can't publish lanvyr.features: ${ubus.error()}`);
if (!keep_dnsmasq(ubus))
	die(`Can't subscribe to procd's services: ${ubus.error()}`);
timer = uloop.timer(0, check);
uloop.run();
