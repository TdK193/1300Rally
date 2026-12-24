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

export function applyFuel(c,litres){
  const {dryMass,moment,vertical,polar}=c.loads
  const t=c.loads.tank||tank
  const f=Math.max(0,Math.min(t.capacity,litres))*fuelKg
  const mass=c.mass=dryMass+f
  const z=c.cgZ=(moment+t.z*f)/mass
  c.frontShare=.5-z/(c.wheelbase||wheelbase)
  c.cgHeight=(vertical+t.y*f)/mass
  c.inertia=polar+f*(square(t.z)+.093)-mass*square(z)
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
  const k=c.suspension,r=v.ride
  r.sprung=c.mass-2*(k.front.mass+k.rear.mass)
  r.share=(c.mass*c.frontShare-2*k.front.mass)/r.sprung
  r.offset=(.5-r.share)*c.wheelbase
}
