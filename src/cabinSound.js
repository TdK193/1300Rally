import {clamp} from './stages.js'
import {smooth} from './surface.js'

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
  const wind=sound.loop(clips.air,sound.weatherBus,start)
  // Reuse two independent sections of the existing air recording. Do
  // not pay for extra sources in an undamaged car.
  let left,right
  function drive(set,v,cam,mic,speed,open,field){
    const cabin=cam===0,hood=cam===1
    const cover=mic?mic.listener?.cover||0:v.cover||0
    const exposure=1-.79*cover
    const breeze=(v.climate?.wind||0)*exposure
    const leakL=cabin?aperture(v.condition,-1):0,leakR=cabin?aperture(v.condition,1):0
    field.opening=Math.max(leakL,leakR)
    const ambient=clamp(breeze*.011,0,.089)*(cabin?.27:1)
    const rush=speed**1.73*(cabin?.173+.109*open:hood?.33:.245)
    set(wind.gain,ambient+(mic?.012:rush*(1-.17*cover)),.115)
    set(wind.rate,mic?1:.73+.46*speed,.137)
    if(!field.opening&&!left&&!right)return

    // +X is downwind, as in the rain and canopy shaders. A slide can
    // reverse the exposed side of the car even on the same straight.
    const h=v.field?.heading??v.track.sample(v.s).heading+v.yaw
    const cross=clamp(((v.v||0)-breeze*Math.cos(h))/12,-1,1)
    const pressure=.14*ambient+speed**1.33*(1-.27*cover)
    const now=sound.renderTime??sound.ctx.currentTime
    if(leakL&&!left)left=sound.loop(clips.air,route(-.86),now,.817)
    if(leakR&&!right)right=sound.loop(clips.air,route(.86),now,2.964)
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
