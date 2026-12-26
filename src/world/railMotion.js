import {Vector3,Quaternion} from 'three'
import {railEvent,foldRail} from '../railShape.js'

const p=new Vector3(),rot=new Quaternion(),shift=new Vector3()

function apply(region,events,time){
  for(const part of region.parts){
    if(!part)continue
    const pos=part.g.attributes.position
    part.original??=pos.array.slice()
    pos.array.set(part.original)
  }
  if(events.length){
    for(const row of region.rows){
      if(!foldRail(row,events,time,rot,shift))continue
      const pivot=row.centre
      for(let j=0;j<region.parts.length;j++){
        const part=region.parts[j]
        if(!part)continue
        const data=part.g.attributes.position.array
        for(let i=row.first[j];i<row.last[j];i+=3){
          p.fromArray(part.original,i).sub(pivot).applyQuaternion(rot).add(pivot).add(shift).toArray(data,i)
        }
      }
    }
  }
  for(const part of region.parts){
    if(!part)continue
    part.g.attributes.position.needsUpdate=true
    part.g.computeVertexNormals()
    part.g.computeBoundingSphere()
    if(!events.length)part.original=null
  }
}

// Static barriers cost no per-vertex work. Keep one pristine copy of
// each affected region only while a dent or a tear is visible.
export function railMotion(w,regions){
  let current=null,last=-Infinity,until=-Infinity,active=[]
  return (list=[],time=0)=>{
    if(current===list&&(time===last||time>=until&&last>=until))return false
    if(current!==list||time<last){
      current=list
      until=-Infinity
      const touched=new Set(active)
      active=[]
      for(const region of regions){
        const hits=list.filter(k=>k.side===region.side&&k.start===region.start&&
          k.station+3*k.step>=region.from&&k.station-3*k.step<=region.to)
        if(!hits.length)continue
        touched.delete(region)
        region.hits=hits
        active.push(region)
        for(const hit of hits)until=Math.max(until,hit.at+1.42)
      }
      for(const region of touched){apply(region,[],time);region.hits=null}
    }
    last=time
    for(const r of active){
      const events=r.hits.map(hit=>railEvent(hit,time,w.track,w.ground))
      apply(r,events,time)
    }
    return true
  }
}
