# Each part of the network has its own page

The main navigation has seven entries. They are Dashboard, Devices, Networks, Internet, Remote access, DNS, and Router.
A page shows the state of its part and changes its settings. Nick chose this information architecture on December 26,
2026, from three. [The feature map](../feature-map.md) has the place of every feature.

A setting belongs to the thing that it's about. What concerns one device is on that device, and what concerns one
network is on that network. Most tasks start one press away from any page, and nobody has to choose first between
looking at something and changing it.

Every page except the dashboard has a list-detail layout. It starts with one line that says how that part is now. The
list below it has the features with their state, and on a desktop one of them is always open beside the list.

## Considered options

- **The status board as the navigation:** two entries, a board and the devices. Every setting is inside the row of the
  board that shows its state. The fault and its fix are together, but the row of the internet connection alone gets nine
  features, and a task that starts without a fault has no obvious row.
- **All settings on one page:** four entries, with the settings in groups behind the last one. It's the closest to UniFi
  and has room to grow. It separates a setting from the state that it changes, and most tasks take one press more.
- **Other layouts of a page:** two came before this one, and Nick tried both. With all facts of a page at once, the eye
  had nowhere to start. With only a list until somebody pressed a row, the page was too open and stark.

## Consequences

- The navigation has seven entries, which is the most that it may have. New features go on these pages, and adding an
  eighth entry needs a new ADR.
- No page is called "Advanced", "Other", or "System". The page Router has only what concerns the router as a device, and
  the copies of its settings.
- Tailscale and port forwards are both on Remote access, because both open the home to someone outside. In UniFi,
  they're in two places. The search has UniFi's names for them.
- The pages Devices and Networks, and the navigation, were built before this decision and still have to change.
- On a phone, the list comes first, so a feature that is open first on a desktop takes one press more. A button with the
  name of the current page opens the navigation, because seven entries don't fit in a row.
- The prototype stays on the branch `prototype/116-navigation`, and the product is built without its code.
