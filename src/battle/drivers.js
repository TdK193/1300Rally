import {clamp,mix} from '../stages.js'
import {circuitDelta,recoverOnTrack} from './contact.js'

// A route book at one-metre intervals. Work backwards from the tightest
// turns, including across the timing line, to find where to start braking.
// Each driver still has to make the speed with real tyres, gears and pedals.
const books=new WeakMap()
function paceBook(track,level){
  if(!books.has(track))books.set(track,[])
  const cache=books.get(track)
  if(cache[level])return cache[level]
  const gravel=track.surface==='gravel',n=Math.round(track.length)
  const lateral=[3.29,4.45,5.26][level]-(gravel?.14:0)
  const brake=[2.6,3.31,3.92][level]-(gravel?.17:0)
  const top=[23,29,35][level]
  const speed=new Float32Array(n),line=new Float32Array(n)
  for(let i=0;i<n;i++){
    const p=track.sample(i),bend=track.sample(i+10),next=track.sample(i+39)
    const radius=1/Math.max(.0001,Math.abs(p.curvature))
    const cap=gravel?24:22.3
    speed[i]=Math.min(top,Math.sqrt(lateral*radius),cap+Math.max(0,radius-110)*.042)
    // Aim into the apex and widen the entry before a reversing bend.
    line[i]=clamp(74*bend.curvature-41*next.curvature,-2,2)
  }
  // Keep the car straight and leave room for the suspension to settle
  // after a jump, before asking for full drive on the next bend.
  for(let i=0;i<n;i++)if(track.sample(i-4).slope-track.sample(i+4).slope>.18){
    for(let d=0;d<21;d++)speed[(i+d)%n]=Math.min(18.4,speed[(i+d)%n])
  }
  for(let i=2*n-1;i>=0;i--){
    const j=i%n,v=speed[(j+1)%n]
    const slope=track.sample(j).slope
    speed[j]=Math.min(speed[j],Math.sqrt(v*v+2*(brake+6*slope)))
  }
  return cache[level]={speed,line}
}

const styles=[
  // pace, assertiveness, preferred side
  [1,.68,-.35],[.995,.76,-.54],[.988,.41,.69],
  [1.009,.9,.42],[.982,.52,-.72],[1.004,.66,.55]
]
function driver(entry){
  const [pace,attack,bias]=styles[entry.index%styles.length]
  const level=entry.difficulty??1,v=entry.vehicle
  return {pace,attack,bias,level,book:paceBook(v.track,level),passing:0,chase:0,pushAt:6+entry.index,pushUntil:0,
    last:v.s,stalled:0,wrong:0,backUntil:0,think:0,aim:v.offset,lane:v.offset,limit:Infinity}
}

const forward=v=>v.u*Math.cos(v.yaw)-v.v*Math.sin(v.yaw)
const across=v=>v.u*Math.sin(v.yaw)+v.v*Math.cos(v.yaw)

// Compare passing lines, penalising both immediate overlap and where a
// slower car will be on arrival. It takes time to change one's mind and
// even longer to physically complete a pass, especially on loose gravel.
function chooseLine(b,entry,entries){
  const v=entry.vehicle,n=b.book.line.length
  const i=Math.floor(v.s)%n
  const bias=b.bias+.33*Math.sin(.019*(entry.distance??v.s)+entry.index*2)
  let ideal=b.book.line[i]+bias
  let edge=v.track.width*.5-v.spec.halfWidth-1.08
  const rivals=[]
  let limit=Infinity,approach=Infinity,chase=0,nearest=Infinity,passing=0
  const speed=forward(v)
  const clear=Math.abs(v.yaw)<.16&&Math.abs(v.rate)<.36
  for(const other of entries){
    if(other===entry||other.status!=='racing')continue
    const car=other.vehicle
    if(car.excursion)continue
    const distance=circuitDelta(v.track,v.s,car.s)
    if(distance< -5||distance>65)continue
    const ahead=forward(car),closing=speed-ahead
    const gap=distance-car.spec.halfLength-v.spec.halfLength
    // Allow time to change lanes around a crawling car when approaching
    // over 27 km/h and 50% faster. Keep close racing on the normal line.
    const stopped=Math.abs(ahead)<3.5
    // One bit per seat. Keep the chosen gap through the first braking
    // phase so a drop in closing speed doesn't send us back into the tow.
    const seat=1<<other.index
    const threshold=(b.passing&seat)?3.5:Math.max(7.5,.5*ahead)
    const catching=gap>1&&ahead>0&&closing>threshold
    if(v.elapsed>1.5&&(stopped||catching)&&Math.abs(across(car))<2.5&&
        distance<14+Math.max(0,closing)*3.1){
      const width=v.spec.halfWidth+car.spec.halfWidth*Math.abs(Math.cos(car.yaw))+
        car.spec.halfLength*Math.abs(Math.sin(car.yaw))
      const offset=car.offset+clamp(across(car),-1,1)*clamp(gap/Math.max(1,closing),0,.8)
      if(Math.abs(offset)<edge+width+.7){
        if(catching)passing|=seat
        edge=v.track.width*.5-v.spec.halfWidth-.38
        rivals.push({offset,width:width+.63,weight:2,alongside:distance<5,stopped:distance>0})
        if(distance>0&&Math.abs(v.offset-offset)<width+.42){
          // Allow room to brake down to the moving car's speed if the
          // lane is still occupied, then release as soon as we draw clear.
          approach=Math.min(approach,Math.sqrt(Math.max(4.5,ahead)**2+Math.max(0,gap-1)*6.4))
        }
        b.pushUntil=0
      }
      continue
    }
    if(distance>0&&Math.abs(car.offset)<edge+1.6){
      chase=Math.max(chase,clamp((65-distance)/32,0,1))
      // Take a tow on a straight, then pull out to pass before reaching
      // the bumper. The actual wake force applies to human drivers too.
      if(clear&&distance<nearest&&distance<24&&gap>6+Math.max(0,closing)*1.3&&speed>15){
        nearest=distance
        ideal=car.offset
      }
    }
    // When nearly door to door, a combative driver can shoulder an
    // opponent wide. Commit briefly, then get back to braking and steering.
    const side=car.offset-v.offset
    if(b.level>0&&v.elapsed>b.pushAt&&distance>-.65&&distance<2.8&&clear&&
        speed>9&&Math.abs(closing)<4&&Math.abs(side)<3.15&&
        (b.level===2||b.attack>.7||entry.laps>=2)){
      b.pushUntil=v.elapsed+.51+.38*b.attack
      b.pushAt=v.elapsed+12-6*b.attack
      b.pushTo=car.offset-.52*Math.sign(side)
    }
    const time=clamp(gap/Math.max(1,closing),0,.84)
    const offset=car.offset+clamp(across(car),-2.6,2.6)*time
    const width=v.spec.halfWidth+car.spec.halfWidth+Math.abs(Math.sin(car.yaw))*1.65
    if(distance>1.8&&closing>0){
      const cross=Math.abs(offset-v.offset-clamp(across(v),-2.6,2.6)*time)
      if(cross<width+.1&&gap<closing*(1.14-.44*b.attack)+1.4){
        limit=Math.min(limit,Math.max(2,forward(car)+Math.max(-1,gap-.85)*.9+1.6*b.attack))
      }
    }
    const weight=clamp((14+Math.max(0,closing)*1.32-distance)/8,0,1)
    if(weight)rivals.push({offset,width,weight,alongside:distance<3.8})
  }
  let best=Infinity,aim=ideal,open=false
  if(rivals.length)for(let k=0;k<=16;k++){
    const x=edge*(k/8-1)
    let blocked=false
    let cost=(x-ideal)**2*.41+(x-b.aim)**2*.36+(x-v.offset)**2*.24
    for(const r of rivals){
      const clearance=Math.abs(x-r.offset)-r.width
      if(r.stopped&&clearance<-.42)blocked=true
      cost+=r.weight*clamp(.65-.47*b.attack-clearance,0,1.8)**2*17
      if(r.alongside&&(v.offset-r.offset)*(x-r.offset)<0)cost+=48
    }
    if(!blocked)open=true
    if(cost<best){best=cost;aim=x}
  }
  b.passing=passing
  // Use the bumpers if a stationary roadblock spans every possible line.
  // Keep the normal closing-speed limit on following moving traffic.
  b.limit=Math.min(limit,open?approach:Math.max(approach,10))
  b.chase+=.19*(chase-b.chase)
  b.aim=clamp(v.elapsed<b.pushUntil?b.pushTo:aim,-edge,edge)
}

export function driveBot(entry,entries,dt){
  const v=entry.vehicle,b=entry.bot??=driver(entry)
  const input={gas:0,brake:0,turn:0,analog:true,hand:false,shift:0}
  if(v.condition.failure||v.excursion||entry.recoveryUntil>v.elapsed)return input
  const progress=circuitDelta(v.track,b.last,v.s)
  b.last=v.s
  b.stalled=progress<1.1*dt?b.stalled+dt:Math.max(0,b.stalled-dt*3)
  b.wrong=Math.abs(v.yaw)>1.77?b.wrong+dt:0
  if(b.wrong>1.7||b.stalled>3.6){
    if(v.elapsed>=b.backUntil&&recoverOnTrack(entry,entries))return input
    // In a pile-up each stalled driver can occupy another's recovery lane.
    // Back out on the automatic box until a gap opens. Keep the rear clear
    // of approaching traffic and let the last row unwind first.
    const reverse=b.stalled>4&&Math.abs(v.yaw)<1.55&&!entries.some(e=>{
      if(e===entry||e.status!=='racing'||e.vehicle.excursion)return false
      const car=e.vehicle,gap=circuitDelta(v.track,car.s,v.s)
      return gap>2&&gap<7+Math.max(0,forward(car))*1.5&&
        Math.abs(car.offset-v.offset)<car.spec.halfWidth+v.spec.halfWidth+.55
    })
    if(reverse){
      // Take a short run-up instead of repeatedly nose-tapping the wall.
      if(v.elapsed>=b.backUntil)b.backUntil=v.elapsed+4+.28*entry.index
      input.brake=clamp(.65*(4.8+v.u),0,.8)
      input.turn=clamp(1.3*v.yaw,-.66,.66)
    }else if(v.gear<0)input.gas=1
    else if(Math.abs(v.u)>.4)input.brake=1
    else input.hand=true
    return input
  }
  b.think-=dt
  if(b.think<=0){
    chooseLine(b,entry,entries)
    b.think+=.092+.015*(1-b.attack)
  }
  b.lane+=clamp((b.aim-b.lane)*dt*3,-dt*2.7,dt*2.7)
  const speed=Math.max(0,v.u)
  const high=clamp((speed-11)/13,0,1)
  const look=v.track.sample(v.s+Math.max(3,speed*.37))
  const curve=look.curvature/Math.max(.73,1-look.curvature*v.offset)
  // Follow the line with yaw and slip damping. This is the same analog
  // steering rack as the player, with its normal hand speed and compliance.
  const c=v.spec
  const force=clamp(speed*speed*curve,-6,6)
  const angle=c.wheelbase*curve+(c.frontShare*c.mass/c.frontStiffness-(1-c.frontShare)*c.mass/c.rearStiffness)*force*1.42
  const feed=angle/Math.min(c.maxSteer,.048+25/(42+speed*speed))
  const yaw=force*(1-c.frontShare)*c.mass/c.rearStiffness*1.46-c.frontShare*c.wheelbase*curve
  const turn=feed*1.09-5.7*(v.yaw-yaw)-(.52-.28*high)*(v.offset-b.lane)
    -(.99+.32*high)*(v.rate-speed*curve)+.042*high*(v.v+speed*yaw)
  input.turn=clamp(turn,-1,1)
  const plan=b.book.speed,n=plan.length
  const head=(v.s+Math.max(2,speed*.57))%n
  const i=Math.floor(head)
  // Drivers take more risk on corner entry when an overtake is possible.
  // This changes their chosen speed only, never grip, power or position.
  const sector=(entry.distance??v.s)
  const pace=b.pace+.034*Math.sin(sector*.018+entry.index*2)
    +.018*Math.cos(sector*.047+entry.index)+b.chase*(.024+.018*b.attack)
  const target=mix(plan[i],plan[(i+1)%n],head-i)*pace
  const error=Math.abs(v.offset-b.lane)+4*Math.abs(v.yaw)
  const margin=Math.max(0,Math.abs(v.offset)-v.track.width*.5+.97)
  let desired=Math.min(target-.28*error, b.limit)
  if(margin>0||Math.abs(v.yaw)>.6)desired=Math.min(desired,Math.max(4,14-3*margin))
  if(b.wrong>.16)desired=0
  const delta=desired-(v.u<0?v.u:Math.hypot(v.u,v.v))
  const slide=clamp((Math.abs(v.v)-.7)*.29,0,1)
  input.gas=clamp(.18+delta*.64,0,1)
  input.brake=clamp(-delta*.46-.14,0,.65-.11*Math.abs(input.turn))*(1-.83*slide)
  const rear=c.driven==='rear'||c.driven==='4x4'&&!v.drive.coupled
  if(rear&&speed>7){
    input.gas*=1-.62*clamp(slide+v.wheelSlip+.35*Math.abs(v.rate),0,1)
  }
  return input
}
