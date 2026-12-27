import {clamp} from './stages.js'
import {smooth} from './surface.js'
import {drift} from './takes.js'

// Match the loss of glass in cars/dacia1300/tempered.js. Hairline cracks
// are sealed. The front screen is laminated and stays in the car.
const loss=strain=>smooth(.61,.97,strain||0)
export function aperture(c,side){
  if(!c)return 0
  const i=side<0?0:2
  const door=j=>smooth(.017,.61,c.doors?.[j]?.angle||0)
  return Math.max(loss(c.corners?.[i]?.pane),door(i),
    .76*loss(c.corners?.[i+1]?.pane),.76*door(i+1),
    .48*loss(side<0?c.leftQuarter:c.rightQuarter),.38*loss(c.rearScreen))
}

export function cabinAir(sound,clips,start,route){
  const takes=sound.takes?.wind
  const wind=sound.loop(takes?.[0].buffer??clips.air,sound.weatherBus,start)
  // The air tears at each pillar on its own, so the two sides differ.
  const air=sound.takes?.pillarAir
  const sides=takes&&[-1,1].map((side,i)=>sound.loop((air?.[i]??takes[1]).buffer,route(side*.87),start,4.729*i))
  // A hole on each side has its own gusts. Do not pay for the extra
  // sources in an undamaged car.
  const gust=sound.takes?.gust
  let left,right
  function drive(set,v,cam,mic,speed,open,field){
    const cabin=cam===0,hood=cam===1
    const cover=mic?mic.listener?.cover||0:v.cover||0
    const exposure=1-.79*cover
    const breeze=(v.climate?.wind||0)*exposure
    const leakL=cabin?aperture(v.condition,-1):0,leakR=cabin?aperture(v.condition,1):0
    field.opening=Math.max(leakL,leakR)
    const ambient=clamp(breeze*.011,0,.089)*(cabin?.27:1)
    // Beside the modelled engine there is room for the air to build up. By
    // a hundred it tears at the pillars almost as loudly as the motor.
    const force=sound.modelled?1.5+(cabin?2.7:1.5)*speed:1
    const rush=force*speed**1.73*(cabin?.173+.109*open:hood?.33:.245)
    if(sides){
      const h=v.field?.heading??(v.track.sample?.(v.s).heading??0)+v.yaw
      const gust=drift(v.elapsed*.38+(v.s||0)*.021,29)
      const pressure=clamp(((v.v||0)-breeze*Math.cos(h))/15,-1,1)
      const wake=1-.39*(v.draft||0)
      for(let i=0;i<2;i++){
        const head=1+pressure*(i?.46:-.46)
        set(sides[i].gain,head*wake*rush*(.36+.19*gust)*(1-.28*cover),.104)
        set(sides[i].rate,.67+.32*speed+.09*head+.036*gust,.174)
      }
    }
    set(wind.gain,ambient+(mic?.012:rush*(sides?.63:1)*(1-.17*cover)),.115)
    set(wind.rate,mic?1:.73+.46*speed,.137)
    if(!field.opening&&!left&&!right)return

    // +X is downwind, as in the rain and canopy shaders. A slide can
    // reverse the exposed side of the car even on the same straight.
    const h=v.field?.heading??v.track.sample(v.s).heading+v.yaw
    const cross=clamp(((v.v||0)-breeze*Math.cos(h))/12,-1,1)
    const pressure=.14*ambient+speed**1.33*(1-.27*cover)
    const now=sound.renderTime??sound.ctx.currentTime
    if(leakL&&!left)left=sound.loop(gust?.[0].buffer??clips.air,route(-.86),now,.817)
    if(leakR&&!right)right=sound.loop(gust?.[1].buffer??clips.air,route(.86),now,2.964)
    if(left){
      set(left.gain,leakL*pressure*(.83-.36*cross),.049)
      set(left.rate,.89+speed*.45-.15*cross,.075)
    }
    if(right){
      set(right.gain,leakR*pressure*(.83+.36*cross),.049)
      set(right.rate,.91+speed*.41+.14*cross,.075)
    }
  }
  return {wind,drive}
}
