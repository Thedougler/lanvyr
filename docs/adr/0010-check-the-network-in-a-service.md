# A service of its own checks the network

Lanvyr checks the network all day, so that someone who opens it during an outage sees when it started. A small service
written in ucode, the monitor, runs the checks and keeps the last 24 hours in memory. It publishes the ubus object
`lanvyr.network`, which the web interface calls like the rest of the product API.

## Considered options

- **Checks in the rpcd plugin:** no extra process. But rpcd also serves LuCI, and installing any LuCI app reloads rpcd,
  which would erase the history.
- **Checks in the browser:** nothing runs on the router. The history would only cover the time a page is open.
- **collectd:** an established tool that stores numbers over time. It can't say which step failed first.

## Consequences

- The monitor runs a round of checks every 10 seconds. It repeats a first failure at once, and reports an outage when the
  second round fails too.
- Some providers drop pings. When `1.1.1.1` doesn't answer one, the monitor sends it a DNS lookup. A gateway that ignores
  pings isn't a failure while the internet works.
- To check DNS without a cached answer, the monitor looks up a new name under `one.one.one.one`, a domain of Cloudflare's.
- The connection is unstable when 3 of the last 30 pings get lost. A signal is weak below -70 dBm, and very weak below
  -80 dBm. These limits are first values. Tune them on real networks.
- The kernel remembers a device for minutes after it left the Wi-Fi. The monitor lists a device only when the Wi-Fi
  service or a cable's port confirms it. That hides devices behind a second access point that is linked by Wi-Fi (WDS).
- Answers contain ages in seconds. A router without a battery-backed clock starts with the wrong time, and the browser
  knows the right one.
- A restart of the router or the monitor erases the history. The timeline shows the time before it as not checked.
