import {spatialPoint} from './acoustics.js'

const sat=x=>Math.min(1,Math.max(0,x))

// The nearest point of a roadside object to the ear. A long rail or wall
// stays alongside. A tree or post sweeps from ahead to behind.
export function nearestFace(o,x,z){
  const u=x-o.x,w=z-o.z
  const p=o.co*u+o.si*w,q=o.co*w-o.si*u
  const a=Math.max(-o.a,Math.min(o.a,p)),b=Math.max(-o.b,Math.min(o.b,q))
  return {x:o.x+o.co*a-o.si*b,z:o.z+o.si*a+o.co*b,d:Math.hypot(p-a,q-b)}
}

// How strongly an object throws the car's own noise back, by speed and gap.
export function passingLevel(o,d,speed,height){
  const pace=sat((speed-5)/29)**1.35
  const tall=sat((o.y+o.h-height+.7)/1.5)
  const bulk=.42+.58*sat((o.a+o.b)*.75)
  return pace*tall*bulk/(1+(d/1.75)**2.1)
}

export function passingSound(s,buffer,start){
  const slots=Array.from({length:6},(_,i)=>{
    const point=spatialPoint(s,s.roadBus)
    if(!point)return
    const band=s.filter('bandpass',1400,.55)
    const voice=s.loop(buffer,band,start,buffer.duration*(i*.161%1))
    band.connect(point.node)
    voice.rate.value=.86+.07*i
    return {band,point,gain:voice.gain,o:null,heard:false}
  })
  if(!slots[0])return
  const seen=new Set()
  return (set,v,inside,mode,mic,field,view,t)=>{
    const course=v.course,ear=view?.cam?.position
    const detail=s.settings?.roadDetail??1
    seen.clear()
    const found=[]
    if(course?.near&&ear&&!mic&&detail&&!v.excursion&&v.speed>18){
      const {x,z}=v.field??v.track.sample(v.s)
      const h=v.field?.heading??v.track.sample(v.s).heading+v.yaw
      const fx=Math.sin(h),fz=-Math.cos(h)
      for(let k=-8;k<=22;k+=7.5)for(const side of [-4.5,4.5]){
        const list=course.near(x+fx*k-fz*side,z+fz*k+fx*side)
        if(list)for(const o of list){
          if(seen.has(o)||o.h<.75||v.cleared?.has(o.id))continue
          seen.add(o)
          const p=nearestFace(o,ear.x,ear.z)
          if(p.d>15)continue
          const level=passingLevel(o,p.d,v.speed/3.6,ear.y)
          if(level>.012)found.push({o,p,level})
        }
      }
      found.sort((a,b)=>b.level-a.level)
      if(found.length>slots.length)found.length=slots.length
    }
    const open=field.opening||0
    const place=(mode===0?.30+.75*open:mode===1?.84:.7)*detail
    for(const slot of slots)if(slot.o&&!found.some(f=>f.o===slot.o))slot.o=null
    for(const f of found){
      const slot=slots.find(q=>q.o===f.o)??slots.find(q=>!q.o)
      if(!slot)continue
      slot.o=f.o;slot.fresh=f
    }
    for(const slot of slots){
      if(!slot.o){
        if(slot.heard)set(slot.gain,0,.03)
        slot.heard=false
        continue
      }
      const {p,level}=slot.fresh
      slot.point.world(view.cam,p.x,Math.min(ear.y+.5,slot.o.y+slot.o.h*.6),p.z,t)
      set(slot.band.frequency,(620+2900/(1+p.d/2.1))*(mode===0?.72+.5*open:1)*field.source,.018)
      set(slot.gain,.62*level*place,slot.heard?.016:.03)
      slot.heard=true
    }
  }
}
