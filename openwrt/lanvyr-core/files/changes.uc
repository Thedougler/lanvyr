// Changes of the configuration, with OpenWrt's own rollback (ADR 0013 and ADR 0014).
'use strict';

import { sha256 } from 'digest';
import { open, readfile } from 'fs';
import { connect, STATUS_INVALID_ARGUMENT, STATUS_NO_DATA, STATUS_OK, STATUS_PERMISSION_DENIED } from 'ubus';
import { cursor } from 'uci';

// How long the browser has to confirm, in seconds. LuCI's own.
// Source: https://github.com/openwrt/luci/blob/53873665469e/modules/luci-base/root/etc/config/luci, `rollback`
const TIMEOUT = 90;

// Locked while packages change. That can reload rpcd, which then forgets to undo a change that nobody confirmed
// (ADR 0013). The kernel unlocks it when its process ends.
const LOCK = '/var/run/lanvyr-packages.lock';

// Whether a change is on its way to rpcd. Its steps take several calls, and another change of the same session would mix
// with them.
let staging = false;

// Whether a change waits for its confirmation, also one from LuCI. rpcd has an answer of its own for when none does, and no
// session has this name.
// Source: https://github.com/openwrt/rpcd/blob/d99f703e4035/uci.c, rpc_uci_confirm
export function change_waits() {
	let ubus = connect();
	ubus?.call('uci', 'confirm', { ubus_rpc_session: 'nobody' });
	return ubus?.error(true) != STATUS_NO_DATA;
};

// Keeps Lanvyr from making a change until the lock is closed. Null when one waits, or something else has the lock.
export function hold_changes() {
	// Closed in the programs that this process starts, because one of them can be a service that stays.
	let lock = open(LOCK, 'we');
	if (lock?.lock('xn') && !change_waits())
		return lock;
	lock?.close();
	return null;
};

// Loaded by its path, a file comes without the changes that nobody applied yet.
function load(uci, config) {
	uci.load(`/etc/config/${config}`);
}

// Identifies the options of a section and their values, without the name and place that uci gives it.
function content_of(salt, section) {
	return sha256(sprintf('%s\n%J', salt, map(filter(keys(section), (option) => ord(option) != ord('.')), (option) => [ option, section[option] ])));
}

// What the configuration has at a place that a change touched:
// - `config.section.option`: the option's value. A list without entries isn't in the configuration.
// - `config.section`: the section's type, or nothing when it isn't there.
// - `config.@type#content`: how many sections of the type have this content, as `content_of` tells it. It stands for a
//   removed section without a name, because another section can take its place.
function value_at(uci, salt, place) {
	let parts = split(place, '.'), removed = match(parts[1], /^@(.+)#(.+)$/), count = 0;
	if (!removed)
		return uci.get(...parts) ?? [];
	uci.foreach(parts[0], removed[1], (section) => { count += content_of(salt, section) == removed[2]; });
	return count;
}

// Identifies the values at some places. The browser keeps it, and can't read a password from it.
function digest_of(uci, salt, places) {
	return sha256(join('\n', [ salt, ...map(places, (place) => sprintf('%J', [ place, value_at(uci, salt, place) ])) ]));
}

// uci makes up the name of a section without one from its values, so the name can change with them. Its place doesn't.
// Source: https://github.com/openwrt/uci/blob/66127cd7/list.c, uci_fixup_section
function lasting_name(uci, config, name) {
	let own = uci.get_all(config, name), same = [];
	if (!own?.['.anonymous'])
		return name;
	uci.foreach(config, own['.type'], (section) => { push(same, section['.name']); });
	return `@${own['.type']}[${index(same, name)}]`;
}

// Makes a change in uci's memory only, and returns the places it touched. After that, the memory has what the files will.
function rehearse(uci, salt, changes) {
	let places = [];
	for (let config, sections in changes) {
		load(uci, config);
		for (let name, values in sections) {
			if (values == null) {
				let own = uci.get_all(config, name);
				push(places, `${config}.${own?.['.anonymous'] ? `@${own['.type']}#${content_of(salt, own)}` : name}`);
				uci.delete(config, name);
				continue;
			}
			if (values['.type']) {
				// `uci add` would change the section that has the name.
				// Source: https://github.com/openwrt/rpcd/blob/d99f703e4035/uci.c, rpc_uci_add
				if (uci.get(config, name))
					exit(STATUS_INVALID_ARGUMENT);
				uci.set(config, name, values['.type']);
			}
			for (let option, value in values) {
				if (option == '.type')
					continue;
				if (type(value) != 'array') {
					uci.set(config, name, option, value);
					continue;
				}
				// As rpcd does it. `uci.set` takes a list too, and loses an empty entry at its start.
				// Source: https://github.com/jow-/ucode/blob/b885dd0fe1e9/lib/uci.c#L1084-L1093, uc_uci_set
				uci.delete(config, name, option);
				for (let entry in value)
					uci.list_append(config, name, option, entry);
			}
		}
		// Only now, because a removed section moves the ones after it.
		for (let name, values in sections)
			if (values != null) {
				let section = `${config}.${lasting_name(uci, config, name)}`;
				push(places, ...map(keys(values), (option) => option == '.type' ? section : `${section}.${option}`));
			}
	}
	return places;
}

// The calls of rpcd that make a change.
function steps_of(changes) {
	let steps = [];
	for (let config, sections in changes)
		for (let section, values in sections) {
			if (values == null) {
				push(steps, { method: 'delete', args: { config, section } });
				continue;
			}
			// `uci set` refuses a list without entries.
			let empty = [], rest = {};
			for (let option, value in values)
				if (type(value) == 'array' && !length(value))
					push(empty, option);
				else if (option != '.type')
					rest[option] = value;
			if (values['.type']) {
				push(steps, { method: 'add', args: { config, type: values['.type'], name: section, values: rest } });
				continue;
			}
			if (length(empty))
				push(steps, { method: 'delete', args: { config, section, options: empty } });
			if (length(rest))
				push(steps, { method: 'set', args: { config, section, values: rest } });
		}
	return steps;
}

// Whether the configuration still has the values of a change, by what `apply_change` answered.
export function has_change(change) {
	let uci = cursor();
	for (let config in uniq(map(change.options, (place) => split(place, '.')[0])))
		load(uci, config);
	return digest_of(uci, change.salt, change.options) == change.digest;
};

// Applies edits of one or more configurations as one change, and answers the request. rpcd undoes all of it unless the
// browser calls `uci confirm` in time. `changes` has the sections of each configuration, by the names that uci has for them:
// - with values, those options change. An empty list removes the option.
// - with values and a `.type`, the section is new. A name in use is an invalid argument.
// - with null, the section goes.
// Each step checks that the session may write the configuration. When one fails, the session keeps nothing staged.
// Deferred, because rpcd runs this script and also answers these calls.
// Source: https://github.com/openwrt/rpcd/blob/d99f703e4035/uci.c, and examples/ucode/example-plugin.uc
export function apply_change(ubus, request, changes) {
	// As rpcd answers while another change waits for its confirmation.
	if (staging)
		exit(STATUS_PERMISSION_DENIED);
	let uci = cursor(), salt = hexenc(readfile('/dev/urandom', 16)), options = rehearse(uci, salt, changes);
	let change = { salt, options, digest: digest_of(uci, salt, options) };

	let call = (step, done) => ubus.defer('uci', step.method, { ...step.args, ubus_rpc_session: request.args.ubus_rpc_session }, done);
	let run;
	run = (steps, done) => {
		let step = shift(steps);
		if (!step)
			return done(STATUS_OK);
		call(step, (status) => status == STATUS_OK ? run(steps, done) : done(status));
	};
	// Shared until rpcd has the change, and from then on it waits for its confirmation. No packages change meanwhile.
	let lock = open(LOCK, 'we');
	if (!lock?.lock('sn')) {
		lock?.close();
		exit(STATUS_PERMISSION_DENIED);
	}
	let answer = (status) => {
		staging = false;
		lock.close();
		request.reply(status == STATUS_OK ? { timeout: TIMEOUT, change } : null, status);
	};
	staging = true;
	// rpcd applies everything that the session has staged. After a rollback, that is the undone change.
	call({ method: 'changes', args: {} }, (status, staged) => {
		if (status != STATUS_OK)
			return answer(status);
		let reverts = map(uniq([ ...keys(changes), ...keys(staged.changes) ]), (config) => ({ method: 'revert', args: { config } }));
		run([ ...reverts, ...steps_of(changes), { method: 'apply', args: { rollback: true, timeout: TIMEOUT } } ], (status) => {
			let clean;
			clean = () => {
				let revert = status == STATUS_OK ? null : shift(reverts);
				if (revert)
					call(revert, clean);
				else
					answer(status);
			};
			clean();
		});
	});
	return request.defer();
};
