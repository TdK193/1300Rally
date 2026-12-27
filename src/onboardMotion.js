import {clamp} from './stages.js'
import {rollingMotion} from './drivingViews.js'
import {responses,impactForce,impactTwist,knockForce,scrapeForce,scrapeChatter} from './cabinMotion.js'

// Eye motion in the car frame (+x right, +y up, -z forward), in metres
// and radians. Evaluate the damped response at the age of each contact.
// No camera history to lose on a frame drop, a camera cut or a replay seek.
const limit=(n,max)=>clamp(n,-max,max)

export function onboardMotion(v){
  const rolling=rollingMotion(v.speed)
  // The spring rates already contain the difference between sealed road,
  // loose gravel and a wheel running along the verge. Keep the high
  // frequency component small enough to read the instruments.
  const rollSpeed=limit(v.rollRate,.44)*rolling
  const pitchSpeed=limit(v.pitchRate,.34)*rolling
  const vertical=limit(v.shake,.42)
  let x=-.0019*limit(v.ay,10)*rolling+.017*rollSpeed
  let y=-.025*vertical
  let z=.00165*limit(v.ax,10)*rolling
  let roll=.027*rollSpeed
  let pitch=-.034*pitchSpeed-.019*vertical
  let yaw=.004*rollSpeed

  // Each axle strikes the lip separately. Opposite wheels crossing a
  // bridge joint at the same time cancel roll but add vertical impulse.
  for(const k of v.knocks){
    if(!k)continue
    const age=v.elapsed-k.time
    if(age<0||age>responses.kick.end)continue
    const hit=knockForce(k)
    const kick=hit*responses.kick.sample(age)
    const rattle=hit*responses.rattle.sample(age)
    const axle=k.front?1:-.81
    y+=.029*kick+.008*rattle
    x+=k.side*(.009*kick-.004*rattle)
    pitch+=axle*(.032*kick+.008*rattle)
    roll+=k.side*(.032*kick+.013*rattle)
    yaw+=k.side*axle*.009*rattle
  }
  for(const e of v.roadContacts.events){
    if(e.kind!=='landing'&&e.kind!=='water')continue
    const age=v.elapsed-e.at
    if(age<0||age>responses.landing.end)continue
    const hit=e.force*responses.landing.sample(age)
    if(e.kind==='landing'){
      y-=.047*hit
      pitch-=(e.front?.042:-.028)*hit
      roll-=.032*hit*e.side
    }else{
      z-=.007*hit
      yaw+=.005*hit*e.side
    }
  }

  // The restraint takes the load after the initial sharp blow. The head
  // continues towards the obstacle, then rebounds against the harness.
  for(const e of v.condition.events){
    if(e.id<=v.recoveredAtStrike)continue
    const age=v.elapsed-e.at
    if(age<0||age>responses.belt.end)continue
    const force=impactForce(e)
    const belt=force*responses.belt.sample(age)
    const shock=force*responses.shock.sample(age)
    const offCentre=impactTwist(e)
    x-=e.nx*(.065*belt+.017*shock)
    y-=(.02+.027*e.ny)*belt+.016*shock
    z-=e.nz*(.085*belt+.016*shock)
    pitch-=.066*e.nz*belt+.023*shock
    roll+=.065*e.nx*belt+.026*offCentre*shock
    yaw-=offCentre*(.032*belt+.026*shock)
  }
  const rub=scrapeForce(v,rolling)
  if(rub>0){
    const chatter=scrapeChatter(v,rub)
    x+=.004*v.hitSide*chatter
    pitch+=.005*chatter
    roll+=.006*v.hitSide*chatter
  }
  return {x:limit(x,.048),y:limit(y,.035),z:limit(z,.061),
    pitch:limit(pitch,.053),roll:limit(roll,.052),yaw:limit(yaw,.037)}
}

// Apply exactly the same local displacement in the world and trim passes.
// The cage mount transmits the sharp jolt with less travel than a head.
export function moveEye(camera,motion,shake,shoulder){
  if(!motion||!shake)return
  const travel=shake*(shoulder?.34:1),angle=shake*(shoulder?.56:1)
  camera.translateX(motion.x*travel)
  camera.translateY(motion.y*travel)
  camera.translateZ(motion.z*travel)
  camera.rotateX(motion.pitch*angle)
  camera.rotateY(motion.yaw*angle)
  camera.rotateZ(motion.roll*angle)
}
