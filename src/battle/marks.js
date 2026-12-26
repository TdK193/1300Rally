import * as T from 'three'
import {clamp} from '../stages.js'

// The lap is a cylinder in road coordinates. Accumulate all 24 tyre
// patches there, including laps through zero and skids in reverse. One
// texture takes the place of the solo trail; only touched rows upload.
const width=192,height=4096,across=12
const wrap=i=>(i+height)&(height-1)
const fresh=()=>({time:-1,x:0,s:0})

export class CircuitMarks{
  constructor(track){
    this.density=height/track.length
    const data=this.data=new Uint8Array(width*height*4)
    this.map=new T.DataTexture(data,width,height)
    this.map.minFilter=this.map.magFilter=T.LinearFilter
    this.map.wrapT=T.RepeatWrapping
    this.map.onUpdate=()=>{this.full=false}
    this.rows=new Set()
    this.uniforms={tyrePaths:{value:this.map},trackSeconds:{value:0}}
    this.previous=Array.from({length:6},()=>Array.from({length:4},fresh))
    this.clear()
  }
  clear(){
    this.full=true
    this.data.fill(0)
    this.rows.clear()
    this.map.clearUpdateRanges()
    this.map.needsUpdate=true
    for(const car of this.previous)for(const p of car)p.time=-1
  }
  capture(){
    return {data:this.data.slice(),seconds:this.uniforms.trackSeconds.value,
      trail:this.previous.map(car=>car.map(p=>({...p})))}
  }
  restore(ink){
    this.clear()
    this.data.set(ink.data)
    this.uniforms.trackSeconds.value=ink.seconds
    for(let i=0;i<this.previous.length;i++){
      for(let j=0;j<4;j++)Object.assign(this.previous[i][j],ink.trail[i][j])
    }
  }
  stamp(station,x,rubber,liquid,clock){
    const row=wrap(station),bytes=this.data
    const first=Math.max(0,Math.floor(x-1.6)),last=Math.min(width-1,Math.ceil(x+1.6))
    if(first>last)return
    this.rows.add(row)
    for(let i=first;i<=last;i++){
      const weight=clamp(1.6-Math.abs(x-i),0,1)
      if(!weight)continue
      const k=(row*width+i)*4
      bytes[k]=Math.max(Math.round(weight*rubber),bytes[k])
      bytes[k+1]=Math.round(weight*liquid)
      bytes[k+2]=clock>>8
      bytes[k+3]=clock
    }
  }
  record(index,vehicle){
    const trail=this.previous[index],time=vehicle.elapsed
    if(vehicle.field||vehicle.excursion){
      for(const wheel of trail)wheel.time=-1
      return
    }
    const clock=Math.floor(time*24)
    for(let i=0;i<4;i++){
      const t=vehicle.tyres[i],p=trail[i]
      if(t.station==null||!Number.isFinite(t.across)||t.normal<.09){
        p.time=-1
        continue
      }
      const s=t.station*this.density,x=t.across*across+width*.5-.5
      const dx=x-p.x,along=s-p.s
      const ds=along-Math.round(along/height)*height
      const dt=time-p.time
      // Never draw the jump across the road when a car is recovered.
      if(p.time>=0&&dt>0&&dt<.25&&Math.abs(ds)/this.density<dt*65+.4&&Math.abs(dx)<across*(dt*39+.18)){
        const load=clamp((t.normal-.09)*1.48,0,1)
        const slip=Math.abs((t.vx??0)-t.speed)+Math.abs(t.vy??0)*.78
        const skid=T.MathUtils.smoothstep(slip,.75,7.2)
        const rubber=load*(skid*(209-112*t.loose)+89*t.loose)
        const liquid=load*(94*t.wet+161*t.water)*clamp((vehicle.speed-3)/43,0,1)
        if((rubber>1||liquid>1)&&(Math.abs(ds)>.001||Math.abs(dx)>.001)){
          // Sideways slides need extra samples across each road row.
          const count=Math.ceil(Math.max(Math.abs(ds),Math.abs(dx)))
          for(let j=1;j<=count;j++)this.stamp(Math.round(p.s+ds*j/count),p.x+dx*j/count,rubber,liquid,clock)
        }
      }
      p.time=time;p.x=x;p.s=s
    }
  }
  field(race){
    this.uniforms.trackSeconds.value=race.player.vehicle.elapsed
    for(const e of race.entries){
      if(e.outAt===null||race.time-e.outAt<.85)this.record(e.index,e.vehicle)
    }
    if(!this.rows.size)return
    if(!this.full){
      for(const row of this.rows)this.map.addUpdateRange(row*width*4,width*4)
    }
    this.rows.clear()
    this.map.needsUpdate=true
  }
  dispose(){this.map.dispose()}
}

export const circuitTraces=/*glsl*/`
  uniform highp sampler2D tyrePaths;
  uniform float trackSeconds;
  vec3 readPath(vec2 at,float width){
    vec2 uv=vec2(.5+at.x*${across/width},at.y/CIRCUIT_LENGTH+.5/${height}.);
    vec4 ink=texture2D(tyrePaths,uv);
    float stamp=dot(ink.ba,vec2(65280.,255.))/24.;
    float age=max(0.,trackSeconds-stamp);
    float fade=1.-smoothstep(.055,.235,fwidth(at.x));
    float flow=exp(-age*1.72);
    return vec3(ink.r,ink.g*flow,ink.g*flow*(1.-ink.g)*.42)*fade;
  }
`
