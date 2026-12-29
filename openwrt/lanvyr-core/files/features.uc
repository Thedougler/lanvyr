// Features that install curated packages when someone turns them on (ADR 0005), as the ubus object `lanvyr.features`. The
// monitor runs it, because a reload of rpcd, which some packages cause, doesn't end the monitor (ADR 0015). A child
// process does the work, so everything else keeps answering.
'use strict';

import { access, mkdtemp, popen, statvfs } from 'fs';
import * as uloop from 'uloop';
import { STATUS_INVALID_ARGUMENT } from 'ubus';
import { cursor } from 'uci';
import { change_waits, hold_changes } from './changes.uc';

// What each feature installs from the router's package feeds, and the program that it needs. The browser names a feature
// and never a package.
const FEATURES = {
	wake_on_lan: { packages: [ 'etherwake' ], program: '/usr/bin/etherwake' }
};

// Stays free after an installation, in bytes: 1 MB, so that OpenWrt can always save its settings.
const RESERVE = 1024 * 1024;

const NOT_SAVED = { reason: 'failed', detail: "/etc/config/lanvyr can't be written." };

// `config feature` in /etc/config/lanvyr has what is on, and what Lanvyr installed for it. That is written before the
// installation, so an installation that was cut off can be undone after a restart.
function record_of(name) {
	let uci = cursor();
	uci.load('/etc/config/lanvyr');
	return uci.get_all('lanvyr', name);
}

// Whether it's on flash.
function write_record(name, values) {
	let uci = cursor();
	uci.delete('lanvyr', name);
	if (values) {
		uci.set('lanvyr', name, 'feature');
		for (let option, value in values)
			if (length(value))
				uci.set('lanvyr', name, option, value);
	}
	return uci.commit('lanvyr') == true;
}

// Lanvyr installed packages, or was about to, and never got to turn the feature on.
function is_unfinished(name) {
	let record = record_of(name);
	return record?.installed && record.enabled != '1';
}

export function is_on(name) {
	return record_of(name)?.enabled == '1' && access(FEATURES[name].program) == true;
};

// What the calls of apk rely on: `add --simulate` prints each step, `cache download` gets only what is missing, `add` keeps a
// package that failed and exits with an error, and `del` keeps one that another package needs.
// Sources: https://github.com/alpinelinux/apk-tools/tree/v3.0.5: src/commit.c (print_change), src/database.c
// (broken_files), doc/apk-cache.8.scd, doc/apk-add.8.scd, and doc/apk-del.8.scd
function apk(command) {
	// 10 seconds for another installation to end, such as one from LuCI. One of `etherwake` takes 2 seconds in the tests.
	let process = popen(`apk --wait 10 ${command} 2>&1`, 'r');
	let output = process.read('all') ?? '';
	return { ok: process.close() == 0, output };
}

function installed(names) {
	return filter(names, (name) => apk(`info -e ${name}`).ok);
}

// Why apk failed. `detail` is what apk says, for someone who wants to look it up.
function failure(result, reason) {
	let errors = map(filter(split(result.output, '\n'), (line) => match(line, /^ERROR: /)), (line) => substr(line, 7));
	return { reason: match(result.output, /Unable to lock database/) ? 'busy' : reason, detail: errors[0] };
}

// The packages that apk names as the reason why it can't install others, as `breaks: name-1.0-r1[...]`.
function rivals(output, names) {
	let found = map(match(output, /(breaks|conflicts): [^ []+/g) ?? [], (entry) =>
		replace(replace(entry[0], /^[a-z]+: /, ''), /-[0-9][^-]*-r[0-9]+$/, ''));
	return filter(uniq(found), (name) => !(name in names));
}

// What an installation would do, or why it can't happen.
function plan(names, options) {
	let updated = apk(`${options} update`), result = apk(`${options} add --simulate ${join(' ', names)}`);
	if (!result.ok) {
		if (match(result.output, /no such package/))
			return failure(result, updated.ok ? 'unavailable' : 'offline');
		return { ...failure(result, 'conflict'), packages: rivals(result.output, names) };
	}

	let steps = map(match(result.output, /\) [A-Z][a-z]+ [^ ]+/g) ?? [], (step) => split(step[0], ' '));
	// Only new packages can be taken away again.
	let others = map(filter(steps, (step) => step[1] != 'Installing'), (step) => step[2]);
	if (length(others))
		return { reason: 'conflict', packages: others };

	let query = popen(`apk ${options} query --format json --fields name,installed-size --available ${join(' ', map(steps, (step) => step[2]))} 2>/dev/null`, 'r');
	let needed = RESERVE;
	for (let entry in json(query))
		needed += entry['installed-size'];
	query.close();
	// An overlay answers for its writable part.
	// Source: https://github.com/torvalds/linux/blob/v6.12/fs/overlayfs/super.c, ovl_statfs
	let disk = statvfs('/'), free = disk.bavail * disk.frsize;
	return free < needed ? { reason: 'flash', needed, free } : null;
}

// Without the ones that aren't there, because apk refuses those.
function uninstall(names) {
	let there = installed(names);
	return length(there) ? apk(`--no-network del ${join(' ', there)}`) : { ok: true };
}

// Takes away what Lanvyr installed. apk keeps a package that another one needs.
function remove(name) {
	let added = record_of(name)?.installed ?? [];
	if (length(added)) {
		let lock = hold_changes();
		if (!lock)
			return { reason: 'waiting' };
		let result = uninstall(added);
		lock.close();
		if (!result.ok)
			return failure(result, 'failed');
	}
	return write_record(name, null) ? null : NOT_SAVED;
}

// Returns why it failed, or nothing. `report` tells the step.
function install(name, report) {
	let names = FEATURES[name].packages;
	if (is_unfinished(name)) {
		let failed = remove(name);
		if (failed)
			return failed;
	}
	// Somebody else installed it.
	if (access(FEATURES[name].program))
		return write_record(name, { enabled: '1' }) ? null : NOT_SAVED;

	let lock = hold_changes();
	if (!lock)
		return { reason: 'waiting' };
	let cache = mkdtemp('/tmp/lanvyr-packages.XXXXXX'), options = `--cache-dir ${cache}`;
	let run = () => {
		let refused = plan(names, options);
		if (refused)
			return refused;

		report('downloading');
		let download = apk(`${options} cache download ${join(' ', names)}`);
		if (!download.ok)
			return failure(download, 'offline');
		// LuCI doesn't know about the lock.
		if (change_waits())
			return { reason: 'waiting' };

		report('installing');
		let before = installed(names), added = filter(names, (name) => !(name in before));
		if (!write_record(name, { installed: added })) {
			write_record(name, null);
			return NOT_SAVED;
		}
		let result = apk(`${options} --no-network add ${join(' ', names)}`);
		if (result.ok && write_record(name, { installed: added, enabled: '1' }))
			return;
		if (uninstall(added).ok)
			write_record(name, null);
		return result.ok ? NOT_SAVED : failure(result, 'failed');
	};
	let result = run();
	system([ 'rm', '-r', cache ]);
	lock.close();
	return result;
}

export function publish_features(ubus, args) {
	let work = {}; // by feature: { task, step }, or why the last try failed

	let start = (name, step, job) => {
		let own = work[name] = { step };
		own.task = uloop.task((pipe) => ({ failure: job(name, (step) => pipe.send({ step })) }), (message) => {
			if (message.step)
				own.step = message.step;
			else
				work[name] = { failure: message.failure };
		});
		if (!own.task)
			work[name] = { failure: { reason: 'failed' } };
	};
	let state_of = (name) => {
		let own = work[name];
		// It ended without a word, such as when the router ran out of memory.
		if (own?.task?.finished()) {
			own = work[name] = { failure: { reason: 'failed' } };
			if (is_unfinished(name)) {
				start(name, 'removing', (name) => remove(name) ?? { reason: 'failed' });
				own = work[name];
			}
		}
		return {
			feature: name,
			on: is_on(name),
			installed: access(FEATURES[name].program) == true,
			step: own?.step,
			failure: own?.failure
		};
	};
	let turn = (on, step, job) => ({
		args: { ...args, feature: '' },
		call: function(request) {
			let name = request.args.feature;
			if (type(name) != 'string' || !(name in FEATURES))
				return STATUS_INVALID_ARGUMENT;
			let now = state_of(name);
			if (!now.step && now.on != on)
				start(name, step, job);
			return state_of(name);
		}
	});

	// A restart cut off an installation.
	for (let name in FEATURES)
		if (is_unfinished(name))
			start(name, 'removing', remove);

	return ubus.publish('lanvyr.features', {
		list: { args, call: () => ({ features: map(keys(FEATURES), state_of) }) },
		turn_on: turn(true, 'checking', install),
		turn_off: turn(false, 'removing', remove)
	});
};
