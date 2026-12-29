// Lanvyr's product API. rpcd registers what this script returns as the ubus object `lanvyr`. What the monitor knows is
// in `lanvyr.network` (monitor.uc).
// Source: https://github.com/openwrt/rpcd/blob/469d7852316e/examples/ucode/example-plugin.uc
'use strict';

import { popen, readfile } from 'fs';
import { connect, STATUS_INVALID_ARGUMENT, STATUS_PERMISSION_DENIED, STATUS_UNKNOWN_ERROR } from 'ubus';
import { cursor } from 'uci';
import { apply_change, has_change } from '/usr/share/lanvyr/changes.uc';
import { find_uplink } from '/usr/share/lanvyr/connection.uc';
import { describe_networks, dhcp_values, home_networks, port_values, wifi_values } from '/usr/share/lanvyr/networks.uc';

const MIN_PASSWORD = 15; // characters (ADR 0008)
// A place that a change touched, as changes.uc writes it, in the configurations that acl.json lets Lanvyr change.
const CHANGED = /^(wireless|dhcp|network|firewall)\.([A-Za-z0-9_]+|@[A-Za-z0-9_-]+(\[[0-9]+\]|#[0-9a-f]{64}))(\.[A-Za-z0-9_]+)?$/;

let ubus = connect();

// Anyone could sign in until now. End those sessions, and keep the one that set the password.
function end_other_sessions(own) {
	// Deferred, because rpcd runs this script and also answers these calls. It sends one message for each session.
	ubus.defer('session', 'list', {}, null, (session) => {
		if (session.ubus_rpc_session != own && session.data?.username == 'root')
			ubus.defer('session', 'destroy', { ubus_rpc_session: session.ubus_rpc_session });
	});
}

// The networks of the home, as netifd has them now.
function home_now() {
	let interfaces = ubus.call('network.interface', 'dump')?.interface;
	if (!interfaces)
		exit(STATUS_UNKNOWN_ERROR);
	return home_networks(interfaces, find_uplink(interfaces));
}

// Characters, not bytes: in UTF-8, the bytes 0x80 to 0xbf continue a character.
function characters(text) {
	let count = 0;
	for (let i = 0; i < length(text); i++)
		if ((ord(text, i) & 0xc0) != 0x80)
			count++;
	return count;
}

return {
	lanvyr: {
		version: {
			call: function() {
				return { api: 3, package: '@VERSION@' };
			}
		},

		// What the router is called, and the domain that dnsmasq gives to the names in the home.
		router: {
			call: function() {
				let uci = cursor();
				// Loaded by its path, a file comes without the changes that nobody applied yet.
				// Source: https://github.com/openwrt/uci/blob/66127cd7/file.c, uci_file_load, and delta.c, uci_load_delta
				uci.load('/etc/config/system');
				uci.load('/etc/config/dhcp');
				return {
					hostname: uci.get('system', '@system[0]', 'hostname'),
					domain: uci.get('dhcp', '@dnsmasq[0]', 'domain')
				};
			}
		},

		// Here and not in the monitor, so that a configuration nobody thought of can't end the monitor and its history.
		networks: {
			call: function() {
				let interfaces = ubus.call('network.interface', 'dump')?.interface;
				if (!interfaces)
					return STATUS_UNKNOWN_ERROR;
				let radios = ubus.call('network.wireless', 'status') ?? {};
				let vlans_of = (bridge) => ubus.call('network.device', 'status', { name: bridge })?.['bridge-vlans'] ?? [];
				return { networks: describe_networks(interfaces, find_uplink(interfaces), radios, vlans_of) };
			}
		},

		// Changes the name of a Wi-Fi, and its password when there is one in the request. The browser has to confirm it.
		set_wifi: {
			args: { sections: [], ssid: '', password: '' },
			call: function(request) {
				let values = wifi_values(request.args.sections, request.args.ssid, request.args.password);
				if (!values)
					exit(STATUS_INVALID_ARGUMENT);
				return apply_change(ubus, request, { wireless: values });
			}
		},

		// Changes which addresses a network gives out, and for how many seconds. The browser has to confirm it.
		set_dhcp: {
			args: { network: '', from: '', to: '', lease: 0 },
			call: function(request) {
				let iface = filter(home_now(), (iface) => iface.interface == request.args.network)[0];
				let values = iface ? dhcp_values(iface, request.args) : null;
				if (!values)
					exit(STATUS_INVALID_ARGUMENT);
				return apply_change(ubus, request, { dhcp: values });
			}
		},

		// Changes which cable ports a network has: `off`, `untagged` or `tagged` for each one in `ports`. The others stay.
		// The browser has to confirm it.
		set_ports: {
			args: { network: '', ports: {} },
			call: function(request) {
				let home = home_now(), iface = filter(home, (iface) => iface.interface == request.args.network)[0];
				let values = iface ? port_values(iface, home, request.args.ports) : null;
				if (!values)
					exit(STATUS_INVALID_ARGUMENT);
				return apply_change(ubus, request, { network: values });
			}
		},

		// Whether the router is still configured as a method answered it in `change`.
		has_change: {
			args: { change: {} },
			call: function(request) {
				let change = request.args.change;
				if (type(change?.salt) != 'string' || type(change.digest) != 'string' || type(change.options) != 'array' || length(change) != 3 ||
					length(filter(change.options, (place) => !match(place, CHANGED))))
					exit(STATUS_INVALID_ARGUMENT);
				return { configured: has_change(change) };
			}
		},

		// Sets the router's first password. It never replaces one.
		set_password: {
			args: { password: '' },
			call: function(request) {
				let password = request.args.password;
				if (type(password) != 'string' || match(password, /[[:cntrl:]]/) || characters(password) < MIN_PASSWORD)
					return STATUS_INVALID_ARGUMENT;
				if (!match(readfile('/etc/shadow') ?? '', /(^|\n)root::/))
					return STATUS_PERMISSION_DENIED;

				let passwd = popen('passwd root >/dev/null 2>&1', 'w');
				passwd?.write(`${password}\n${password}\n`);
				if (passwd?.close() !== 0)
					return STATUS_UNKNOWN_ERROR;
				end_other_sessions(request.args.ubus_rpc_session);
				return { set: true };
			}
		}
	}
};
