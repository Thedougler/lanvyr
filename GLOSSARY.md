# Glossary

Lanvyr is a networking platform that runs on a router and is powered by OpenWrt 25.12. These are its terms, one name for
each concept.

## Product

**Lanvyr**:
The product as a whole: the **web interface**, the **product API**, and the **curated packages** they manage.
_Avoid_: theme, LuCI app, dashboard

**Web interface**:
The part of Lanvyr that runs in the browser.
_Avoid_: UI kit, admin panel, portal

**Product API**:
The versioned ubus methods that the **web interface** calls. Each one names something a person does or sees, not an
OpenWrt setting.
_Avoid_: backend, RPC layer

**Monitor**:
The service on the **router** that checks the network and remembers the last 24 hours.
_Avoid_: daemon, poller, watchdog

**Adapter**:
The part of the **product API** that translates to and from one OpenWrt service or **curated package**.
_Avoid_: plugin, driver, connector

**Capability**:
Something this router supports, detected from its hardware and installed packages. A **feature** shows only where its
capabilities exist.
_Avoid_: feature flag

**Feature**:
Something a person can turn on in Lanvyr, such as Smart Queue Management (SQM) or WireGuard.
_Avoid_: module, app, add-on

**Curated package**:
An OpenWrt package that Lanvyr has chosen to provide a **feature**, and installs when that feature is turned on.
_Avoid_: plugin, extension

**Integration**:
A connection to a system outside the router, such as Proxmox or Home Assistant.
_Avoid_: plugin, adapter

## Network

**Router**:
The device that runs Lanvyr.
_Avoid_: gateway, box, node

**Network**:
A part of the home with its own addresses, such as the home network or one for guests. In OpenWrt, it's an interface with
a static address.
_Avoid_: interface, subnet, VLAN (a **network** can have one), zone (in the firewall, it can hold several **networks**)

**Magic packet**:
The packet that starts a device with **Wake-on-LAN**. It has the device's MAC address 16 times.
_Avoid_: wake-up call, WoL request

**Wake-on-LAN**:
Starting a device that is switched off by sending it a **magic packet**. The device's own firmware and system have to
allow it.
_Avoid_: remote start, power on

**Cable port**:
A socket of the **router** that a cable goes into. It is **untagged** in one **network** at most: that is the network of a
device on it that knows nothing about VLANs. It can also be **tagged** in any number of networks, for a device that tells
them apart, such as a switch.
_Avoid_: interface, access port, trunk port

**Client**:
A device that uses the network, such as a phone or a server.
_Avoid_: host, station, user

**Discovered device**:
A network device that the **router** discovered and Lanvyr doesn't manage, such as a switch or an access point.
_Avoid_: neighbor (in LLDP, only a directly connected device), managed device, node

**Discovered link**:
A connection in the topology that a device reported, for example over LLDP.
_Avoid_: detected, confirmed, real

**Inferred link**:
A connection in the topology that Lanvyr concluded from other data. The web interface always marks it as inferred.
_Avoid_: guessed, estimated

## Changing the network

**Configuration change**:
A set of edits to the router's configuration that are applied as one transaction: all of them, or none.
_Avoid_: commit, save

**Confirm**:
To tell the router, after it applies a **configuration change**, that the browser can still reach it. Without this before
the timeout, a **rollback** follows. NETCONF calls the pattern a confirmed commit.
_Avoid_: acknowledge, keepalive

**Rollback**:
Restoring the configuration from before a **configuration change**.
_Avoid_: undo, restore, revert (in LuCI, it discards changes that aren't applied yet)

## Development

**Check**:
A task named `ci:<name>` that passes or fails on the files it reads.
_Avoid_: gate, validator, CI job
