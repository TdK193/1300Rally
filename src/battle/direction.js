import {Object3D,PerspectiveCamera,Quaternion,Vector3 as V} from 'three'
import {placeCar} from '../photography.js'
import {clamp,mix} from '../stages.js'
import {fieldSize} from './classification.js'

// Roadside, scaffold and crane stations. Keep coordinates in driven
// metres, so the same shot can span the last bend and the next lap.
const stations={
  brasov:[[124,-9.6,4.7],[268,8.35,1.3],[369,-10,5.25],[583,11.7,7.3],
    [701,-9.6,1.36],[810,-8.6,4.2],[951,9,3.8],[1017,-7.8,1.8]],
  berca:[[108,-9.5,2.4],[267,-8.2,2.1],[355,-9.5,6.2],[489,10.3,1.55],
    [583,8.25,2.7],[716,8.43,7.83],[842,-7.29,1.4],[924,-8.2,3]]
}
const onboard=[null,null,null,3,null,null,1,null,null,2,null,null,0,null,null,1]
const crest=track=>track.id==='berca'?474:684
const nearest=(s,mark,length)=>mark+length*Math.round((s-mark)/length)

// Keep the lens out of the roadside clutter even when a ray to the car
// happens to pass through a gap. Tree collision posts end below the tips.
export function freePerch(world,eye){
  for(const o of world.course?.near?.(eye.x,eye.z)||[]){
    if(eye.y<o.y-.25)continue
    const x=eye.x-o.x,z=eye.z-o.z
    if(o.material==='tree'){
      if(eye.y<o.y+1.25*o.h+1&&Math.hypot(x,z)<Math.min(2.5,.57+.2*o.h))return false
    }else if(eye.y<o.y+o.h+.23&&Math.abs(o.co*x+o.si*z)<o.a+.22&&Math.abs(o.co*z-o.si*x)<o.b+.22)
      return false
  }
  return true
}

function incident(tape,start,end){
  let best
  for(const p of tape.moments?.peaks||[]){
    if(p.seat!==tape.seat||p.tick<start||p.tick>=end)continue
    if(!['impact','loss','roll','contact'].includes(p.kind))continue
    if(!best||p.score+p.force>best.score+best.force)best=p
  }
  return best
}

// Hold the angle through a jump or the knockout stripe. Never move a cut
// through a recovery, nor treat crossing from the grid as a completed lap.
export function battleCut(tape,start,end,stop,hz){
  if(end>=stop)return stop
  const {track}=tape.chapters[0].state
  const a=Math.max(start,end-hz),b=Math.min(stop-.001,end+hz)
  const first=tape.sample(a).s,last=tape.sample(b).s
  let tick=incident(tape,a,b)?.tick
  if(last-first>=2)for(const mark of [0,crest(track)]){
    const s=nearest(first,mark,track.length)
    if(s<=0||s<first||s>last)continue
    tick=Math.round(mix(a,b,(s-first)/(last-first)))
    break
  }
  if(tick==null)return end
  // When there is room on both sides, cut to the new operator on the
  // approach. A camera 100 m back on the road would lose the finish.
  if(tick-start>3.32*hz&&stop-tick>hz)return tick-Math.round(1.37*hz)
  return Math.min(stop,tick+hz)
}

export function battleCameras(tape,q,track){
  const {index,start,end}=q,{length}=track
  const a=tape.sample(start),b=tape.sample(end-.001),mid=tape.sample((start+end)*.5)
  const side=track.id==='berca'?-1:1
  if(!index&&a.s<0&&a.s>=-24&&Math.abs(a.u)<3){
    // See all three rows under the timing bridge. Aim diagonally down the
    // grid so the back pair remains visible behind the two cars in front.
    // At the works, stay between the pipe rack at 45 m and the gantry.
    const front=track.id==='brasov'?39:44
    return {launch:true,plans:[[front,5.7*side,6.61],[front,-5.7*side,6.48],
      [front-1,3.4*side,5.9],[-36,4.4*side,5.7],[-34,-3.3*side,5.08]]}
  }
  const lo=Math.min(a.s,b.s),hi=Math.max(a.s,b.s),verge=track.width*.5
  let outside
  for(let i=0;i<=12;i++){
    const p=tape.sample(mix(start,end-.001,i/12))
    if(Math.abs(p.offset)>verge+1.6&&(!outside||Math.abs(p.offset)>Math.abs(outside.offset)))outside=p
  }
  if(outside){
    // At a spin the last part of the path may run behind a booth. Scout
    // from the crash side of the fence as well as over the racing line.
    const {s,offset:d}=outside,k=Math.sign(d),plans=[]
    const yard=nearest(s,93.4,length)
    if(track.id==='brasov'&&d<0&&Math.abs(s-yard)<29&&hi-lo>10)
      plans.push([yard,-16.5,6.8])
    plans.push([s-6,d,6.8],[s,d+7*k,6.8],[s-10,d,9.3],
      [s-16,d-7*k,6.8],[s+7,d*.5,11],[s-10,-7*k,16])
    return {plans,field:true}
  }
  const stripe=nearest(mid.s,0,length),jump=nearest(mid.s,crest(track),length)
  const finish=stripe>0&&stripe>=lo-3&&stripe<=hi+3
  const airborne=jump>=lo&&jump<=hi
  const mode=onboard[index%onboard.length],hit=incident(tape,start,end)
  if(mode!==null&&!finish&&!airborne&&!hit&&!q.opening&&!q.closing&&hi-lo>10)return {mode}
  const lap=Math.floor(Math.max(0,mid.s)/length)
  const hand=((index+lap)%2?1:-1)*side
  const plans=[]
  if(finish){
    // Keep the finish marker in the frame and the head clear of the arch.
    plans.push([stripe+7.6,hand*(verge+1.09),2.6],[stripe+10,-hand*(verge+1.12),3.7],
      [stripe-9.2,hand*(verge+1.23),2.83],[stripe-14,-hand*(verge+1.3),3.35])
  }else if(airborne){
    plans.push([jump+14,side*(verge+3.22),1.46],[jump-6,-side*(verge+3.7),2.01],
      [jump+8,-side*(verge+2.6),4.8],[jump-9,side*(verge+3.2),4.25])
  }else if(hit){
    // Look across the racing line at the barrier being hit. Leave enough
    // space for the striking car and for panels to tumble past it.
    const p=tape.sample(hit.tick),d=(p.offset<0?1:-1)*(verge+3.4)
    plans.push([p.s+5.25,d,4.61],[p.s-8,-d,6.73])
  }else{
    for(const [mark,d,y] of stations[track.id]||[]){
      const s=nearest(mid.s,mark,length)
      if(s>lo+3&&s<hi-3){
        plans.push([s,lap%2?-d:d,y])
        break
      }
    }
  }
  const station=hi-lo<7?mid.s+7.6*hand:tape.sample(mix(start,end,[.57,.43,.66,.36][index%4])).s
  const shoulder=hand*(verge+2.25)
  const rise=[1.54,4.27,7.64,1.12,2.48][index%5]
  plans.push([station,shoulder,rise],[station,-shoulder,rise],
    [mid.s+4.4,hand*(verge+3.7),5.41],[mid.s-3.1,-hand*(verge+2.6),6.12],
    [mid.s,shoulder,12.9],[mid.s,-shoulder,14.61])
  return {plans,finish}
}

// A pan has a fixed microphone and an optical centre on the chosen car.
// Pull back to include nearby rivals. Compose from recorded poses at the
// same time on every seek, independent of playback speed and frame rate.
const root=new Object3D(),inverse=new Quaternion(),point=new V()
function envelope(car,eye){
  const limits=[Infinity,-Infinity,Infinity,-Infinity]
  for(let i=0;i<8;i++){
    // Include the longest pickup, its light pods and the high cage.
    point.set(i&1?1.02:-1.02,i&2?1.86:-.1,i&4?2.54:-2.54)
      .applyQuaternion(car.quaternion).add(car.position).sub(eye.position).applyQuaternion(inverse)
    const z=Math.max(.15,-point.z),x=point.x/z,y=point.y/z
    limits[0]=Math.min(limits[0],x);limits[1]=Math.max(limits[1],x)
    limits[2]=Math.min(limits[2],y);limits[3]=Math.max(limits[3],y)
  }
  return limits
}

function frame(tape,tick,track,eye,launch){
  const pose=tape.sample(tick)
  placeCar(root,pose,track)
  eye.lookAt(point.set(0,.786,-.13).applyQuaternion(root.quaternion).add(root.position))
  inverse.copy(eye.quaternion).invert()
  const subject=envelope(root,eye),all=subject.slice()
  for(let i=0;i<fieldSize;i++){
    if(i===tape.seat)continue
    const rival=tape.sample(tick,i)
    if(!rival)continue
    const separation=Math.hypot(rival.s-nearest(rival.s,pose.s,track.length),rival.offset-pose.offset)
    const weight=launch?1:clamp((15-separation)/8,0,1)
    if(!weight)continue
    placeCar(root,rival,track)
    const peer=envelope(root,eye)
    for(let j=0;j<4;j++){
      // Another car can pass between the lens and the subject. Bound
      // its contribution before filtering so a close bumper or a wheel
      // behind the lens does not produce a whip zoom across five keys.
      const edge=mix(subject[j],launch?peer[j]:clamp(peer[j],-1.05,1.05),weight)
      all[j]=j%2?Math.max(all[j],edge):Math.min(all[j],edge)
    }
  }
  return all
}

export class PackFrame{
  constructor(tape,q,track,eye,launch){
    const lens=new PerspectiveCamera()
    lens.position.copy(eye)
    this.launch=launch
    this.pull=q.family?(q.kind==='pass'||q.kind==='contact'?1.68:1.28):2.5
    this.start=this.tick=q.start
    const n=Math.max(1,Math.ceil((q.end-q.start)/10))
    this.step=(q.end-q.start)/n
    const marks=[]
    for(let i=0;i<=n;i++)marks.push(frame(tape,Math.min(q.end-.001,q.start+i*this.step),track,lens,launch))
    // A small amount of lead and lag keeps the zoom from hunting when
    // the cars swap places or a retired car leaves the shot.
    this.keys=marks.map((r,i)=>r.map((v,k)=>
      (marks[Math.max(0,i-2)][k]+2*marks[Math.max(0,i-1)][k]+3*v+
       2*marks[Math.min(n,i+1)][k]+marks[Math.min(n,i+2)][k])/9))
  }
  compose(shot,c,car){
    const {keys,launch}=this
    const t=clamp((this.tick-this.start)/this.step,0,keys.length-1)
    const i=Math.min(Math.floor(t),keys.length-2)
    inverse.copy(c.quaternion).invert()
    const focus=envelope(car,c)
    const cap=launch?144*Math.min(1,c.aspect*9/16):shot.focal
    // Let two cars alongside each other share the frame. Resist pulling
    // wider than a 15 mm lens to chase a peripheral car on a close pass.
    const width=10.125/cap,clipping=launch?Infinity:Math.max(width,Math.min(this.pull*width,.68))
    let size=0
    for(let axis=0;axis<2;axis++){
      const k=2*axis,scale=axis?1:c.aspect
      const edge=j=>mix(keys[i][j],keys[i+1][j],t-i)/scale
      const lo=Math.min(focus[k]/scale,Math.max(-clipping,edge(k)))
      const hi=Math.max(focus[k+1]/scale,Math.min(clipping,edge(k+1)))
      const centre=(lo+hi)*(launch?.5:.44)
      size=Math.max(size,hi-centre,centre-lo)
      if(axis)this.y=centre
      else this.x=centre
    }
    const unit=width*(1+(size/(width*.838))**8)**.125
    shot.frameX=.5-.5*this.x/unit
    shot.frameY=.5+.5*this.y/unit
    shot.focal=10.125/unit
    c.fov=2*Math.atan(unit)*180/Math.PI
    shot.aperture=.27
  }
}
