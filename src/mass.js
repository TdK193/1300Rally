import {parts} from './parts.js'

// Coordinates use the same metre frame as the 3D model (nose at -Z).
// FIA 5496 p.2 gives 860 kg with spare and fluids, no petrol or tools.
// The Renault 12 saloon's 525/375 kg running-order split is the reference
// for the longitudinal moment, not a measured weight of a rally Dacia.
export const wheelbase=2.441
export const tank={z:1.695,y:.315,capacity:50}
const fuelKg=.743
const stockMotor={block:113,gearbox:35,gearZ:-1.042,extras:0,rideHeight:0}
// Net change after removing the boot, parcel shelf and rear screen, then
// adding the glazed hatch, long roof, extended floor and cargo framing.
// Scale to 960 kg in running order. The service book's 520/425 axle
// weights are a proxy for the split. Height and radii are estimated.
const estateBody={kg:960-860-tank.capacity*fuelKg,z:1.04,y:.932,radius2:.79}
// Distinct shell datums, measured from the middle of the wheelbase. Curb
// mass includes fuel, no crew. The 1304 workshop table gives 600/480 kg.
// The 1100 S uses the 1100's mass and Renault 8 rear bias as a proxy.
// Fuel heights, unladen CG heights and shell yaw radii are estimated.
const sportShell={kg:900,front:.589,height:.484,wheelbase:2.24,yawRadius:.998,
  tank:{z:1.533,y:.367,capacity:50},crewZ:.013,crewY:.741}
const elevenShell={kg:760,front:.375,height:.491,wheelbase:2.27,yawRadius:.981,
  tank:{z:.883,y:.599,capacity:38},crewZ:-.063,crewY:.748}
const pickupShell={kg:1080,front:600/1080,height:.592,wheelbase:2.675,yawRadius:1.239,
  tank:{z:.706,y:.346,capacity:50},crewZ:-.196,crewY:.844}
export const installations={
  standard:stockMotor,
  sport:{shell:sportShell,block:116,gearbox:39,blockZ:-1.4685,gearZ:-.9155},
  eleven:{shell:elevenShell,block:98,gearbox:33,blockZ:1.508,gearZ:.925},
  pickup:{shell:pickupShell,block:122,gearbox:47,blockZ:-1.686,gearZ:-1.127},
  break:{...stockMotor,body:estateBody},
  r100:{block:123,gearbox:42,gearZ:-1.013,extras:6,rideHeight:.003},
  gordini:{block:117,gearbox:42,gearZ:-1.013,extras:2,rideHeight:-.016}
}
const blockZ=-1.569
const blockY=.477
const stock=installations.standard
const baseMass=860-stock.block-stock.gearbox
const fullMass=860+tank.capacity*fuelKg
const baseZ=fullMass*(.5-525/900)*wheelbase-tank.capacity*fuelKg*tank.z-
  stock.block*blockZ-stock.gearbox*stock.gearZ
const baseY=860*.504-stock.block*blockY-stock.gearbox*.304
const shellYaw=858
const square=x=>x*x

// Calibrate the bare body's moment to the factory curb split before
// replacing full fuel with the actual stage fill and adding both seats.
function weighShell(key,e,litres,crew){
  const s=e.shell,t=s.tank,f=t.capacity*fuelKg
  const dryMass=s.kg-f+crew
  const moment=s.kg*(.5-s.front)*s.wheelbase-f*t.z+s.crewZ*crew
  const vertical=s.kg*s.height-f*t.y+s.crewY*crew
  const bare=s.kg-f-e.block-e.gearbox
  const polar=bare*square(s.yawRadius)+e.block*(square(e.blockZ)+.049)+
    e.gearbox*(square(e.gearZ)+.039)+crew*(square(.35)+square(s.crewZ)+.056)
  const loads={key,dryMass,moment,vertical,polar,crew,litres,tank:t}
  const out={loads,wheelbase:s.wheelbase}
  applyFuel(out,litres)
  return out
}

// Include the two strapped-in occupants at the actual seating stations.
// Yaw inertia uses the parallel-axis theorem about the loaded centre.
// Component weights, heights, polar radii and fuel flow are estimates.
export function weigh(key='standard',litres=18,crew=150){
  const e=installations[key]
  if(e.shell)return weighShell(key,e,Math.max(0,Math.min(litres,e.shell.tank.capacity)),crew)
  const body=e.body
  const dryMass=baseMass+e.block+e.gearbox+e.extras+crew+(body?.kg||0)
  const moment=baseZ+e.block*blockZ+e.gearbox*e.gearZ-e.extras*1.72-.077*crew+(body?body.kg*body.z:0)
  const vertical=baseY+e.block*blockY+.304*e.gearbox+e.extras*.26+.759*crew+dryMass*e.rideHeight+
    (body?body.kg*body.y:0)
  const polar=shellYaw+e.block*(square(blockZ)+.049)+e.gearbox*(square(e.gearZ)+.039)+
    e.extras*(square(1.72)+.14)+crew*(square(.35)+square(.077)+.056)+
    (body?body.kg*(square(body.z)+body.radius2):0)
  const loads={key,dryMass,moment,vertical,polar,crew,litres}
  const out={loads,wheelbase}
  applyFuel(out,litres)
  return out
}

// Approximate assembly masses in kg including the competition tubes,
// the Break's window glass, the pickup latch and the Raid winch guard.
export function assemblyMass(d,bit){
  if(bit===parts.front)return (d.raid?25:9)+(d.battle?6:0)
  if(bit===parts.back)return (d.pickup?12:7)+(d.battle?6:0)
  if(bit===parts.bonnet)return d.rearEngine?10:14
  if(bit===parts.boot)return d.pickup?15:d.estate?23:10
  return bit===parts.wing?4:6
}

// Rest stations measured from the donor meshes, rounded for the fittings
// and brackets. Each tuple is [Z aft, Y up, local squared yaw radius] in
// metres and m². A bent or open lid still leaves with the same mass.
const saloon={
  [parts.front]:[-2.04,.43,.12],[parts.back]:[2.163,.441,.217],
  [parts.bonnet]:[-1.512,.857,.226],[parts.boot]:[1.931,.86,.193],
  [parts.wing]:[2.09,.995,.186],rail:[0,.327,.228,.841],
  push:[-2.095,.358,.268],guard:[2.263,.391,.265]
}
const pickup={
  [parts.front]:[-2.095,.509,.264],[parts.back]:[2.227,.468,.441],
  [parts.bonnet]:[-1.618,.935,.228],[parts.boot]:[2.262,.843,.136],
  [parts.wing]:[2.345,1.151,.201],rail:[0,.381,.257,.851],
  push:[-2.25,.418,.292],guard:[2.395,.444,.287]
}
const stations={
  gordini:{...saloon,[parts.front]:[-2.005,.396,.19]},
  break:{...saloon,[parts.back]:[2.189,.44,.224],[parts.boot]:[2.069,.833,.135],
    [parts.wing]:[1.862,1.46,.138]},
  sport:{
    [parts.front]:[-1.878,.459,.25],[parts.back]:[2.01,.535,.308],
    [parts.bonnet]:[-1.397,.873,.231],[parts.boot]:[1.868,.914,.197],
    [parts.wing]:[1.947,1.107,.186],rail:[0,.327,.196,.841],
    push:[-1.97,.442,.268],guard:[2.13,.496,.265]
  },
  eleven:{
    [parts.front]:[-1.821,.387,.201],[parts.back]:[1.961,.427,.218],
    [parts.bonnet]:[-1.314,.854,.295],[parts.boot]:[1.649,.903,.165],
    [parts.wing]:[1.871,1.024,.167],rail:[0,.298,.228,.777],
    push:[-1.875,.358,.223],guard:[2.061,.391,.222]
  },
  pickup,raid:{...pickup,[parts.front]:[-2.026,.468,.229],[parts.back]:[2.237,.464,.426]}
}

const sheet=parts.front|parts.back|parts.bonnet|parts.boot
const competition=sheet|parts.left|parts.right|parts.wing
// Rebuild from the intact moments in stable bit order. A replay fork can
// share this immutable snapshot until a different set of panels departs.
// Wheels are unsprung: their hub and tyre share a per-axle mass in solveRide.
// Removing that mass here alone would incorrectly lighten the sprung body.
export function refreshMass(v){
  const c=v.spec
  if(!c.loads)return
  const bits=v.condition.missing&(c.battle?competition:sheet)
  if(bits===(c.loads.missing||0))return
  const intact=c.loads.intact||Object.freeze({...c.loads})
  const m={...intact,intact,missing:bits,lateral:0}
  const shape=stations[c.raid?'raid':intact.key]||saloon
  function remove(kg,[z,y,r2,width=0],side=0){
    const x=side*width
    m.dryMass-=kg
    m.moment-=kg*z
    m.vertical-=kg*y
    m.lateral-=kg*x
    m.polar-=kg*(z*z+x*x+r2)
  }
  for(let mask=bits;mask;mask&=mask-1){
    const bit=mask&-mask,kg=assemblyMass(c,bit)
    const guard=c.battle&&(bit===parts.front?shape.push:bit===parts.back?shape.guard:null)
    if(guard)remove(6,guard)
    remove(kg-(guard?6:0),shape[bit]||shape.rail,bit===parts.left?-1:1)
  }
  const oldZ=c.cgZ,r=v.ride,offset=r?.offset
  c.loads=bits?Object.freeze(m):intact
  applyFuel(c,v.litres??intact.litres)
  if(!r||!c.suspension)return
  sprung(c,r)
  // Maintain the axle midpoint velocity and each suspension mount's
  // position as the reference moves. Never apply a second impact impulse.
  if(!v.excursion){
    v.v+=(oldZ-c.cgZ)*v.rate
    r.height+=(offset-r.offset)*r.pitch
    r.velocity+=(offset-r.offset)*v.pitchRate
  }
}

export function applyFuel(c,litres){
  const {dryMass,moment,vertical,polar}=c.loads
  const t=c.loads.tank||tank
  const f=Math.max(0,Math.min(t.capacity,litres))*fuelKg
  const mass=c.mass=dryMass+f
  const z=c.cgZ=(moment+t.z*f)/mass
  c.frontShare=.5-z/(c.wheelbase||wheelbase)
  c.cgHeight=(vertical+t.y*f)/mass
  c.cgX=(c.loads.lateral||0)/mass
  c.inertia=polar+f*(square(t.z)+.093)-mass*(square(z)+square(c.cgX))
}

// Integrate fuel use from positive engine work plus carburettor idle flow.
// The short special stages always start with sufficient petrol. Updating
// moments on the same tick as the solver makes replay independent of FPS.
export function consumeFuel(v,dt){
  const c=v.spec
  if(!c.loads||v.condition?.failure)return
  const power=Math.max(0,v.drive.kilowatts||0)
  v.litres=Math.max(0,v.litres-dt*(.94+.412*power)/3600)
  applyFuel(c,v.litres)
  sprung(c,v.ride)
}

function sprung(c,r){
  const k=c.suspension
  r.sprung=c.mass-2*(k.front.mass+k.rear.mass)
  r.share=(c.mass*c.frontShare-2*k.front.mass)/r.sprung
  r.offset=(.5-r.share)*c.wheelbase
}
