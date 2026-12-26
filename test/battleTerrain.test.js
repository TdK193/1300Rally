import test from 'node:test'
import assert from 'node:assert/strict'
import {Texture,TextureLoader,Vector3} from 'three'
import {battleTracks} from '../src/battle/tracks.js'
import {makeRoad} from '../src/world/road.js'
import {build} from './stageWorld.js'

// Generate the actual driveable triangles. Only image loading and the
// canvas for the brake-mark decal need stand-ins outside the browser.
function roadMeshes(t,w){
  t.mock.method(TextureLoader.prototype,'load',()=>new Texture())
  const previous=globalThis.document
  try{
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})}
    makeRoad(w)
  }finally{
    if(previous)globalThis.document=previous
    else delete globalThis.document
  }
  return w.group.children.filter(m=>m.name==='Road surface').map(m=>m.geometry.attributes)
}

for(const track of battleTracks)test(track.name+' road strips meet across the entire lap and bury their outer edges',t=>{
  const w=build(track,false),strips=roadMeshes(t,w)
  const half=track.width/2
  assert.ok(strips.length>1)
  let clearance=Infinity,cover=Infinity
  for(const [k,row] of strips.entries()){
    const {position,uv}=row,next=strips[(k+1)%strips.length]
    const end=uv.count-1,s=uv.getY(end)
    assert.equal(s%track.length,next.uv.getY(0))
    let start=end
    while(start>0&&uv.getY(start-1)===s)start--
    for(let i=start;i<=end;i++){
      const j=i-start
      assert.equal(uv.getX(i),next.uv.getX(j))
      assert.equal(next.uv.getY(j),s%track.length)
      for(const key of ['position','normal','color','bed','damage','grade']){
        if(!row[key])continue
        const n=row[key].itemSize
        assert.deepEqual(row[key].array.subarray(n*i,n*(i+1)),next[key].array.subarray(n*j,n*(j+1)),key+' at '+s)
      }
    }
    const last=[null,null],point=new Vector3()
    for(let i=0;i<position.count;i++){
      const d=uv.getX(i),edge=Math.abs(d)-half
      if(edge<.001){
        const y=w.ground(position.getX(i),position.getZ(i))
        clearance=Math.min(clearance,position.getY(i)-y)
      }
      if(edge<2.39)continue
      const side=d>0?1:0,tip=new Vector3().fromBufferAttribute(position,i)
      // The ground can dip between adjacent vertices of the skirt.
      if(last[side])for(let f=0;f<=1;f+=.0625){
        point.lerpVectors(last[side],tip,f)
        cover=Math.min(cover,w.ground(point.x,point.z)-point.y)
      }
      last[side]=tip
    }
    assert.ok(last[0]&&last[1])
  }
  assert.ok(clearance>.01&&clearance<.2,'road clearance '+clearance)
  assert.ok(cover>.02&&cover<.2,'skirt cover '+cover)
})

for(const track of battleTracks)test(track.name+' keeps level foundations and grades the banks out to the infield',()=>{
  const w=build(track,false),a=new Vector3(),b=new Vector3(),c=new Vector3()
  for(const p of w.plots.sites){
    for(let i=-1;i<=1;i+=.25)for(let j=-1;j<=1;j+=.25){
      const x=p.width*i*.5,z=p.depth*j*.5
      const ground=w.ground(p.x+x*p.u-z*p.v,p.z+x*p.v+z*p.u)
      assert.ok(Math.abs(ground-p.y)<.12,p.kind+' at '+p.x+','+p.z)
    }
  }
  let peak=0
  for(const {geometry:g} of w.group.children){
    if(!g.attributes.pad)continue
    const p=g.attributes.position,indices=g.index.array
    for(let i=0;i<indices.length;i+=3){
      a.fromBufferAttribute(p,indices[i])
      b.fromBufferAttribute(p,indices[i+1]).sub(a)
      c.fromBufferAttribute(p,indices[i+2]).sub(a)
      const normal=b.cross(c)
      assert.ok(normal.y>0)
      const grade=Math.hypot(normal.x,normal.z)/normal.y
      if(grade>peak&&w.nearest(a.x,a.z).d<40)peak=grade
    }
  }
  assert.ok(peak>0&&peak<.8,'peak infield grade '+peak)
})
