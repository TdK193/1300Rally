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
room code is any short word; everyone joins the same code.

## Play

1. Start the game (`npm run dev` → http://127.0.0.1:5173, or `npm run build`
   + `npm run preview`).
2. Open **Rally battle** and use the room panel on the battle screen:
   enter a room code (default `RALLY`) and press **Join room**.
3. Seats 0–5 are assigned in join order. Seat 0 is the **host**.
4. The host picks cars, circuit and difficulty, then presses
   **Enter to start** — the same grid, track and weather launch on every
   client at once.
5. Race as usual. Your pedals are broadcast to every other player;
   the other human seats move with the pedals relayed from their drivers.

## Play across machines

Players reaching the game from a shared URL point the client at the relay
with `?net=`, e.g. `http://192.168.1.5:5173/?net=192.168.1.5` connects to
`ws://192.168.1.5:8765`. Without `?net=`, the client uses the same host
that served the page.

The relay needs inbound access on port 8765 from the players' machines
(firewall/router rules apply).

## Protocol (server messages)

- `join {name,car}` → seat reserved at connection; roster broadcast.
- `opts {track,difficulty,dynamic}` — seat 0 announces its setup.
- `start {cars[6 ids],seed}` — seat 0 launches the race; the server adds
  the track and each client's own seat number.
- `in {g,b,n,h,s}` — pedal state per tick, relayed to the room.
- `bye` → seat released.

## Known v1 limitations

- The host's grid wins; cars picked by guests after joining are local only.
- Clients with very different frame rates drift on the race clock;
  standings on each tab are local.
- No reconnection into a running race; a peer that drops leaves its seat
  to the pace driver for the rest of the race.
- Duplicate car ids across seats share one rival model object.

## Tested

Two browser tabs on the relay verified: roster, host grid launch on both
clients, pedals relayed in both directions (each tab's copy of the other
player's car ran the stage from the relayed pedal stream), AI pace for the
remaining seats, no console errors.
