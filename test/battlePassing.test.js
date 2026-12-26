import test from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle,neutralInput,stepSize as dt} from '../src/physics.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {driveBot} from '../src/battle/drivers.js'
import {circuitDelta,resolveContacts} from '../src/battle/contact.js'

function rolling(track,model,index,s,offset,speed,gear){
  const car=battleCars.find(c=>c.baseId===model)
  const v=new Vehicle(track,car.dynamics)
  v.recover(s,offset)
  v.elapsed=65
  v.u=speed
  v.gear=gear
  v.rpm=Math.max(v.spec.idle,v.wheelRpm(speed,gear))
  for(const t of v.tyres)t.speed=speed/v.spec.wheelRadius
  return {index,vehicle:v,status:'racing',laps:1,distance:2*track.length+s,difficulty:2}
}

test('a fast rival changes lanes before reaching a limping pickup on the timing straight',()=>{
  for(const track of battleTracks)for(const offset of [-1.7,0,1.7])for(const speed of [4,6,9]){
    const player=rolling(track,'1304-r',0,-6,offset,speed,1)
    const rival=rolling(track,speed===9?'1100-s':'1300-r100',3,-54,offset,26,4)
    const entries=[player,rival],v=rival.vehicle,lead=player.vehicle
    const input=neutralInput()
    let hits=0,passed=false,accelerating=false,throttleBursts=0
    for(let i=0;i<8/dt;i++){
      const error=speed-lead.u
      input.gas=Math.max(0,Math.min(1,.15+.8*error))
      input.brake=Math.max(0,Math.min(.6,-.7*error))
      lead.advance(input)
      const bot=driveBot(rival,entries,dt)
      if(bot.gas>.45&&!accelerating)throttleBursts++
      accelerating=bot.gas>.45
      v.advance(bot)
      resolveContacts(entries,dt,()=>hits++)
      assert.ok(Math.abs(v.offset)+v.spec.halfWidth<track.width*.5)
      if(circuitDelta(track,lead.s,v.s)>5){passed=true;break}
    }
    assert.equal(hits,0)
    assert.ok(passed&&v.u>10&&!rival.recoveryUntil)
    assert.ok(throttleBursts<=2,'stay committed through braking instead of pumping the throttle')
    assert.ok(Math.abs(lead.offset-offset)<.25)
  }
})
