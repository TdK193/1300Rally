import test from 'node:test'
import assert from 'node:assert/strict'
import {Texture,TextureLoader} from 'three'
import {stages} from '../src/stages.js'
import {battleTracks} from '../src/battle/tracks.js'
import {damageSites} from '../src/surface.js'
import {contactCourse} from '../src/looseRoad.js'
import {makeRoad} from '../src/world/road.js'
import {point} from '../src/world/core.js'
import {build} from './stageWorld.js'

function render(t,w){
  t.mock.method(TextureLoader.prototype,'load',()=>new Texture())
  const previous=globalThis.document
  try{
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})}
    makeRoad(w)
  }finally{
    if(previous)globalThis.document=previous
    else delete globalThis.document
  }
  return w.group.children.filter(m=>m.name==='Road surface')
}

for(const track of [...battleTracks,stages.find(t=>t.id==='santa')]){
  test(track.name+' loose parts follow the rendered triangles on both sides of the verge',t=>{
    const w=build(track,false),half=track.width*.5
    const vehicle=()=>({track,course:w.course,damage:damageSites(track,w.climate.wetness>0)})
    const v=vehicle(),s=track.id==='berca'?474:track.bridge?.[0]??0
    const probes=[]
    for(const delta of [-.95,-.09,0,.082,.64]){
      for(const d of [0,.83,-half-.67,half-.1,half+.96]){
        const q=point(track.sample(s+delta),d)
        const road=contactCourse(v,{s:s+.62},w.course.ground)
        probes.push({q,y:road.ground(q.x,q.z)})
      }
    }
    const road=render(t,w),other=contactCourse(vehicle(),{s:s-.63},w.course.ground)
    for(const {q,y} of probes.reverse())assert.equal(other.ground(q.x,q.z),y)
    if(track.circuit){
      // Coming up from the grid, a nearly zero negative projection can
      // round to exactly one lap and drop a part through the timing stripe.
      const {x,z}=point(track.sample(0),track.width*3/14)
      const y=contactCourse(v,{s:0},w.course.ground).ground(x,z)
      assert.ok(y>w.course.ground(x,z)+.06)
      for(const s of [-.32,-.1,track.length-.12,track.length+.62]){
        assert.ok(Math.abs(contactCourse(v,{s},w.course.ground).ground(x,z)-y)<1e-6)
      }
    }

    // Sample a point strictly inside a triangle, independent of how the
    // road solver estimates the station or locates the diagonal.
    let pits=0,shoulders=0,joints=0,total=0
    for(const mesh of road){
      const {attributes,index}=mesh.geometry,{position,uv,damage}=attributes
      const idx=index.array
      for(const i of [7,position.count-8]){
        const probe=contactCourse(v,{s:uv.getY(i)+.29},w.course.ground)
        const y=probe.ground(position.getX(i),position.getZ(i))
        assert.ok(Math.abs(y-position.getY(i))<.0001,'strip endpoint '+uv.getY(i))
      }
      for(let j=0;j<idx.length;j+=3*23){
        const a=idx[j],b=idx[j+1],c=idx[j+2]
        const mean=(attr,k)=>.2*attr.array[a*attr.itemSize+k]+.35*attr.array[b*attr.itemSize+k]+.45*attr.array[c*attr.itemSize+k]
        const x=mean(position,0),y=mean(position,1),z=mean(position,2)
        const d=mean(uv,0),s=mean(uv,1)
        const probe=contactCourse(v,{s:s+(j%2?.91:-.86)},w.course.ground)
        const actual=probe.ground(x,z)
        const expected=Math.abs(d)>half?Math.max(y,w.course.ground(x,z)):y
        assert.ok(Math.abs(actual-expected)<.0001,'height at '+[s,d]+' differs by '+(actual-expected))
        total++
        if(mean(damage,0)>.12)pits++
        if(Math.abs(d)>half+.38&&Math.abs(d)<half+1.6)shoulders++
        if(track.bridge?.some(x=>Math.abs(s-x)<.25))joints++
      }
    }
    assert.ok(total>4000&&pits>20&&shoulders>200)
    if(track.bridge)assert.ok(joints>20)

    // A stone standing on a shoulder vertex must support a panel only
    // within its footprint without lifting adjacent road triangles.
    const stone=point(track.sample(s),half+.93),nearby=point(track.sample(s),half+.71)
    const floor=contactCourse(v,{s},w.course.ground).ground(nearby.x,nearby.z)
    w.course.stone.addStone(stone.x,stone.y,stone.z,.1,.78,.1,0)
    const next=contactCourse(vehicle(),{s},w.course.ground)
    assert.equal(next.ground(stone.x,stone.z),stone.y+.78)
    assert.equal(next.ground(nearby.x,nearby.z),floor)
  })
}
