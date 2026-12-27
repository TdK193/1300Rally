# 1300Rally — online multiplayer

Every player drives a real seat in the same six-car battle grid. Pedals
(gas, brake, steering, handbrake, shift) are relayed once per 120 Hz race
tick, and each client simulates all cars locally, so remote cars are driven
by real inputs, not scripted pace. Empty seats fall back to the pace driver.

## Run the relay server

```
npm install
npm run server        # node server/multiplayer-server.mjs, port 8765
```

A room lives at a WebSocket path, e.g. `ws://127.0.0.1:8765/RALLY`. The
room code is any short word; everyone joins the same code. Joining a room
that already has six seats sends a `full` message and the client shows a
"room is full" note instead of joining.

## Play

1. Start the game (`npm run dev` → http://127.0.0.1:5173, or `npm run build`
   + `npm run preview`).
2. Open **Rally battle** and use the room panel on the battle screen:
   enter a room code (default `RALLY`) and press **Join room**.
3. Seats 0–5 are assigned in join order. The **host is the lowest occupied
   seat** (not always seat 0): the server recomputes it on every roster
   update, and each roster message carries the current host plus your own
   seat. If the host leaves, the next lowest seat becomes the host.
4. The host picks cars, circuit and difficulty, then presses
   **Enter to start**. The server rejects the start unless: the sender is
   the current host, no seat is still `Connecting`, at least two humans are
   present, and all six cars are non-empty. The client only sends a start
   when the roster has been stable for ~300 ms (no joining/leaving). The
   same grid, track and weather launch on every client at once.
5. Race as usual. Your pedals are broadcast to every other player;
   the other human seats move with the pedals relayed from their drivers.
   Remote pedals are clamped to valid ranges (gas/brake 0–1, steering
   -1…1, shift -1…3, NaN → 0), empty seats freed by a disconnect drop their
   relayed inputs and fall back to the pace driver.

## Play across machines

Players reaching the game from a shared URL point the client at the relay
with `?net=`, e.g. `http://192.168.1.5:5173/?net=192.168.1.5` connects to
`ws://192.168.1.5:8765`. Without `?net=`, the client uses the same host
that served the page.

The relay needs inbound access on port 8765 from the players' machines
(firewall/router rules apply).

### Exposure caveats (read before publishing)

- The relay speaks plain `ws://`: no TLS, no auth, no encryption. Do not
  expose port 8765 to the open internet without adding a reverse proxy
  with TLS and some form of authentication, and do not publish a room code
  expecting it to be a secret — codes are not a security boundary.
- The dev server (`vite --host 127.0.0.1`) binds loopback only, so the
  LAN example above does not work against the dev config as-is. Either
  run a fronting server/tunnel that serves the game to the LAN or open
  the ports yourself, and test before sharing.
- No NAT traversal: players on different networks cannot reach the relay
  — that needs a publicly reachable relay or a peer-to-peer solution,
  not more tweaks.
- The game screen itself must be served to every player; the game and the
  relay are two separate moving parts.
- A port-8765 process is visible to the LAN; only run it on trusted
  networks.

## Protocol (server messages)

- `join {name,car}` → seat reserved at connection (`Connecting`); roster broadcast.
- `pick {car}` → seat car updated; roster broadcast.
- `opts {track,difficulty,dynamic}` — the host announces its setup;
  roster broadcast carries it to everyone. The server only accepts `opts`
  from the current host seat.
- `start {cars[6 ids],seed}` — the host launches the race; the server
  validates and rebroadcasts `{t:'start',cars,seed,track,difficulty,dynamic}`
  with each client's own seat.
- `in {g,b,n,h,s}` — pedal state per tick, clamped server-side and relayed
  to the room.
- `bye` → seat released; an empty room is purged.
- `full {code}` — the room already has six seats; the client shows a note.

## Known v1 limitations

- The host's grid wins; cars picked by guests after joining are local only.
- Clients with very different frame rates drift on the race clock;
  standings on each tab are local.
- No reconnection into a running race; a peer that drops leaves its seat
  to the pace driver for the rest of the race.
- Duplicate car ids across seats share one rival model object.
- The race grid uses the same staggered non-preview slots
  (`[4,0,1,2,3,5]`) as the single-player battle race — intentional, not a
  bug. Empty seats do not get a special slot.

## Tested

Two browser tabs on the relay verified: roster, host grid launch on both
clients, pedals relayed in both directions (each tab's copy of the other
player's car ran the stage from the relayed pedal stream), AI pace for the
remaining seats, no console errors. Re-run `node server/test-relay.mjs`
after changing the relay.
