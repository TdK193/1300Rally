import {clamp} from './stages.js'
import {rollingMotion} from './drivingViews.js'

// The camera and cabin sounds share one response to each physical contact.
// Times are seconds after the contact. Damping shifts the first maximum
// earlier than a quarter cycle. The first minimum is half a cycle later.
function oscillator(omega,decay,end){
  const peak=Math.atan2(omega,decay)/omega
  return Object.freeze({
    peak,rebound:peak+Math.PI/omega,end,
    sample(age){
      return age<0||age>end?0:Math.sin(age*omega)*Math.exp(-age*decay)
    }
  })
}

export const responses=Object.freeze({
  belt:oscillator(24,8.5,.65),
  shock:oscillator(71,16,.65),
  kick:oscillator(43,13,.4),
  rattle:oscillator(92,23,.4),
  landing:oscillator(34,11,.48)
})

export function impactForce(e){
  return Math.min(1,e.delta*.118+.21*e.stress)
}

export function impactTwist(e){
  return clamp(.52*e.z*e.nx-.96*e.x*e.nz,-1,1)
}

export function knockForce(k){
  return k.level*(k.joint?.49:1)
}

export function scrapeForce(v,rolling=rollingMotion(v.speed)){
  return rolling*Math.max(v.scrape,v.condition.grinding)
}

// Scrapes follow distance along the contact. The listener and camera
// apply the side of the impact separately.
export function scrapeChatter(v,rub=scrapeForce(v)){
  return rub>0?rub*(Math.sin(v.odometer*3.1)+.52*Math.sin(v.odometer*4.9)):0
}
