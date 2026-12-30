// Starts dnsmasq again after procd has given up on it. Without dnsmasq, no device gets an address or finds a name.
// OpenWrt 25.12.7 needs this after changes of DHCP and DNS: a reload restarts dnsmasq and sends it SIGHUP right after that,
// which can end its jail while it starts. procd counts these ends as crashes, also when hours lie between them, and gives up
// at the 6th. The fix for 25.12 isn't released yet: https://github.com/openwrt/openwrt/pull/26030
'use strict';

import * as uloop from 'uloop';

// In seconds. A dnsmasq that ends this soon after a start probably can't run, such as with a configuration that it can't
// read. That took less than 1 second on the virtual router on December 30, 2026, and with busy processors a whole change of
// DHCP took up to 9.
const EARLY_END = 10;
// The starts after an early end wait longer each time, so that they don't fill the log. In seconds: the first wait is
// procd's own, and the longest one is short enough for someone who has repaired the configuration by hand.
// Source: https://github.com/openwrt/openwrt/blob/v25.12.7/package/system/procd/files/procd.sh, _procd_close_instance
const FIRST_WAIT = 5, LONGEST_WAIT = 300;

export function keep_dnsmasq(ubus) {
	let started = null, wait = 0;
	// The first look is for one that ended before the monitor started.
	let timer = uloop.timer(0, () => {
		// Somebody can have started or stopped it during the wait. procd has no instance of a service that was stopped, and one
		// without `respawn` is one that it gave up on.
		// Source: https://github.com/openwrt/procd/blob/58eb263d5abe/service/instance.c, instance_exit and instance_dump
		for (let name, instance in ubus.call('service', 'list', { name: 'dnsmasq' })?.dnsmasq?.instances) {
			if (instance.running || instance.respawn)
				continue;
			started = clock(true)[0];
			// Not a reload, which would send SIGHUP again.
			uloop.process('/etc/init.d/dnsmasq', [ 'start', name ], {}, () => null);
		}
	});
	// Source: https://github.com/openwrt/procd/blob/58eb263d5abe/service/service.c, ubus_event_bcast and service_handle_event
	return ubus.subscriber((event) => {
		// It can run with the new configuration, whatever happened with the old one.
		if (event.type == 'config.change' && event.data.config == 'dhcp')
			started = null;
		if (event.type != 'instance.fail' || event.data.service != 'dnsmasq')
			return;
		let early = started != null && clock(true)[0] - started < EARLY_END;
		wait = early ? min(max(2 * wait, FIRST_WAIT), LONGEST_WAIT) : 0;
		timer.set(wait * 1000);
	})?.subscribe('service');
};
