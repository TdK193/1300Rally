import {forkVehicle} from '../replay.js'
import {shareBattleWorld} from './contact.js'

// Keep the circuit, car definitions and drivers' read-only pace books.
// The six seats keep their indices even while the standings change.
export function forkBattle(race){
  const copy=Object.assign(Object.create(Object.getPrototypeOf(race)),race)
  let world
  copy.entries=race.entries.map(e=>{
    const vehicle=forkVehicle(e.vehicle,world)
    world??=vehicle
    const entry={...e,crossings:e.crossings.slice(),vehicle}
    if(e.bot)entry.bot={...e.bot}
    return entry
  })
  const seat=e=>copy.entries[e.index]
  for(const entry of copy.entries)if(entry.hitBy)entry.hitBy=seat(entry.hitBy)
  copy.player=seat(race.player)
  copy.winner=race.winner&&seat(race.winner)
  copy.order=race.order.map(seat)
  copy.events=race.events.map(event=>({...event,entry:seat(event.entry)}))

  // Barrier and wreckage lists are immutable. Reconnect their replacement
  // slots, the moving props and the spectators only inside this race.
  copy.player.vehicle.cleared=new Set(race.player.vehicle.cleared)
  shareBattleWorld(copy.entries)
  // A replay records the same shunts on its own clock without firing the
  // live race's audio, camera or telemetry callbacks.
  copy.hit=copy.recordHit.bind(copy)
  copy.onHit=undefined
  return copy
}
