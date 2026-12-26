import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Matrix4,Vector3,PerspectiveCamera} from 'three'
import {battleTracks} from '../src/battle/tracks.js'
import {bedSample,roadHeight} from '../src/surface.js'
import {waterSurvey,readSurvey} from '../src/hydrology.js'
import {breakLoose} from '../src/scenery.js'
import {loadRail,clearance} from '../src/railDamage.js'
import {build} from './stageWorld.js'
import {reflectionLayer} from '../src/world/probe.js'

const close=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)

test('both circuits close in metres with a straight six-car grid, camber and tyre contact intact',()=>{
  assert.deepEqual(battleTracks.map(t=>t.name),['Brașov','Buzău'])
  for(const t of battleTracks){
    const L=t.length,gravel=t.surface==='gravel',half=t.width*.5
    for(let i=0;i<L;i++){
      const a=t.points[i],b=t.points[i+1]
      close(Math.hypot(a.x-b.x,a.z-b.z),1,.0003)
      assert.ok(Math.abs(b.heading-a.heading)<.046)
      assert.ok(Math.abs(b.bank-a.bank)<.005)
    }
    for(const s of [-19,-12,-5,-.001,0,1.023,19]){
      const a=t.sample(s)
      close(a.x,0)
      close(a.z,-s)
      for(const lap of [-3,-1,1,7]){
        const b=t.sample(s+lap*L)
        for(const k of ['x','y','z','slope','bank','curvature'])close(a[k],b[k])
        close(Math.sin(a.heading),Math.sin(b.heading))
        close(Math.cos(a.heading),Math.cos(b.heading))
      }
    }
    for(let d=-half;d<=half;d+=.42){
      const a=bedSample(0,d,half,gravel,{},t),b=bedSample(L,d,half,gravel,{},t)
      for(const k in a)close(a[k],b[k])
      if(!gravel)close(readSurvey(waterSurvey(t),0,d),readSurvey(waterSurvey(t),L,d))
    }
    for(let i=0;i<L;i+=4)for(let j=i+24;j<L&&j-i<=L-24;j+=4){
      const a=t.points[i],b=t.points[j]
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>t.width+5)
    }
  }
})

test('only the inside of a Brașov apex carries a raised, draining rumble strip',()=>{
  const [t,g]=battleTracks,half=t.width*.5
  for(const [a,b,side] of t.kerbs){
    const s=2*Math.round((a+b)/4),d=side*(half-.34)
    assert.ok(t.sample(s).curvature*side>0)
    const lift=k=>roadHeight(d,k,half,false,t)-roadHeight(d,k,half,false)
    close(lift(a),0)
    close(lift(b),0)
    close(lift(s),.020)
    close(lift(s+1),.008)
    const top=bedSample(s,d,half,false,{},t)
    assert.ok(top.level<bedSample(s,d,half,false).level)
    close(top.kerb,1)
    close(bedSample(s,-d,half,false,{},t).kerb,0)
    close(bedSample(s,d-side,half,false,{},t).kerb,0)
    close(bedSample(s,d,g.width*.5,true,{},g).kerb,0)
  }
  for(const s of [-19,-12,-5,0])close(bedSample(s,half-.1,half,false,{},t).kerb,0)
})

function checkPumpjacks(w){
  const banks=name=>w.group.children.filter(o=>o.name==='Pumpjack • '+name)
  const beams=banks('walking beam'),links=banks('pitman arms'),cranks=banks('counterweights')
  const pumps=w.plots.sites.filter(p=>p.kind==='pump')
  assert.equal(beams.reduce((n,o)=>n+o.count,0),pumps.length)
  assert.equal(new Set(beams.map(o=>o.geometry)).size,1)
  const parts=[...beams,...links,...cranks,...banks('polished rod')]
  assert.ok(parts.every(o=>o.boundingSphere.radius<100))
  assert.ok(parts.reduce((n,o)=>n+o.count*o.geometry.index.count/3,0)<9000)
  const matrix=new Matrix4()
  function pin(o,n,x,y){
    o.getMatrixAt(n,matrix)
    return new Vector3(x,y,1.066).applyMatrix4(matrix)
  }
  const before=pin(cranks[0],0,1,0)
  for(let i=0;i<42;i++){
    w.updateCircuit({rainClock:i*.27})
    for(const [j,beam] of beams.entries())for(let n=0;n<beam.count;n++){
      assert.ok(pin(beam,n,-2.87,0).distanceTo(pin(links[j],n,0,3.32))<.0001)
      assert.ok(pin(cranks[j],n,1,0).distanceTo(pin(links[j],n,0,0))<.0001)
    }
    for(const o of parts)for(let k=0;k<o.count;k++){
      o.getMatrixAt(k,matrix)
      const sphere=o.geometry.boundingSphere.clone().applyMatrix4(matrix)
      assert.ok(o.boundingSphere.distanceToPoint(sphere.center)+sphere.radius<.001)
    }
  }
  assert.ok(before.distanceTo(pin(cranks[0],0,1,0))>.35)
}

function checkTyres(w){
  const rows=w.group.children.filter(o=>o.name==='Tyre stacks')
  const stacks=w.course.objects.filter(o=>o.parts?.some(p=>rows.includes(p.mesh)))
  assert.equal(rows.length,8)
  assert.equal(stacks.length,50)
  assert.ok(rows.every(o=>o.geometry.boundingSphere.radius<28))
  const point=new Vector3()
  for(const {geometry:g} of rows){
    const full=new Box3(),small=new Box3()
    for(let i=0;i<g.index.count;i++){
      const box=i<g.userData.near?full:small
      box.expandByPoint(point.fromBufferAttribute(g.attributes.position,g.index.getX(i)))
    }
    for(const k of ['min','max'])assert.ok(full[k].distanceTo(small[k])<.02)
  }
  const camera=new PerspectiveCamera(50,16/9,.06,1500)
  const mesh=rows[0],g=mesh.geometry,{near,distant}=g.userData
  assert.ok(distant<near*.35)
  camera.position.copy(g.boundingSphere.center)
  w.updateCircuit({},camera)
  assert.equal(g.drawRange.count,near)
  mesh.onBeforeShadow(null,mesh,camera,null,g)
  assert.equal(g.drawRange.count,distant)
  mesh.onAfterShadow(null,mesh,camera,null,g)
  assert.equal(g.drawRange.count,near)
  const reflection={name:'Water reflection'}
  mesh.onBeforeRender(null,null,reflection,g)
  assert.equal(g.drawRange.count,distant)
  mesh.onAfterRender(null,null,reflection,g)
  assert.equal(g.drawRange.count,near)

  // Both index ranges must reference the very same moving rubber.
  const o=stacks[0],v={wreckage:[],cleared:new Set(),debris:new Map(),elapsed:0}
  const x=g.attributes.position.getX(g.index.getX(near))
  breakLoose(v,o,1,0,0,0,14,0,8200)
  v.debris.get(o.id).x.x+=.73
  w.moveProps(v.wreckage,v.debris)
  camera.position.z+=130
  w.updateCircuit({},camera)
  assert.equal(g.drawRange.start,near)
  close(g.attributes.position.getX(g.index.getX(near)),x+.73,.0001)
  w.moveProps([])
  close(g.attributes.position.getX(g.index.getX(near)),x)
}

function checkYard(w){
  const {track,gravel}=w
  const meshes=w.group.children.filter(o=>o.name===(gravel?'Oil lease • gathering lines':'Assembly yard • freight'))
  assert.ok(meshes.length>1&&meshes.length<=26)
  assert.equal(new Set(meshes.map(m=>m.material)).size,1)
  const main=meshes.reduce((n,m)=>n+Math.min(m.geometry.index.count,m.geometry.drawRange.count)/3,0)
  const compact=meshes.reduce((n,m)=>n+(m.geometry.userData.distant||m.geometry.index.count)/3,0)
  assert.ok(main<95000&&compact<main*.75)
  const yard=w.course.objects.filter(o=>o.yard),tally={}
  const sectors=Array.from({length:12},()=>[0,0])
  for(const o of yard){
    tally[o.yard]=(tally[o.yard]||0)+1
    const q=w.nearest(o.x,o.z)
    sectors[Math.floor((q.s%track.length)/track.length*12)][q.lateral<0?0:1]++
    assert.ok(w.plots.clear(o.x,o.z),'Scenery must reserve the ground under its footprint')
    if(['drum','fence','braking'].includes(o.yard)){
      assert.ok(o.mass>0&&o.parts?.some(p=>meshes.includes(p.mesh)),o.yard)
    }
  }
  assert.ok(sectors.every(([l,r])=>l>0&&r>0))
  assert.ok(tally.freight>=8&&tally.cabin>=4&&tally.stock>=8)
  assert.ok(tally.drum>=30&&tally.fence>=110)
  assert.equal(tally.braking,gravel?15:18)
  assert.ok(tally.pylon>=20)
  assert.ok(gravel?tally.line>=100&&tally.separator>=8:tally.crane>=16)

  // The concrete feet don't bound the gantries, cabins and hanging
  // signs. Include their visual overhang when testing the racing line.
  let gap=Infinity
  for(const mesh of meshes){
    assert.ok(mesh.castShadow&&mesh.receiveShadow&&mesh.layers.isEnabled(reflectionLayer))
    assert.ok(mesh.frustumCulled&&mesh.geometry.boundingSphere.radius<150)
    const position=mesh.geometry.attributes.position
    for(let i=0;i<position.count;i++){
      const p=w.nearest(position.getX(i),position.getZ(i))
      gap=Math.min(gap,p.d-track.width*.5)
    }
  }
  assert.ok(gap>1.2,'Yard geometry too close to the track')
}

for(const track of battleTracks)test(track.name+' keeps its driveable width and moves hit scenery with the shared wreckage',()=>{
  const w=build(track),half=track.width*.5
  for(const p of track.points){
    const u=Math.cos(p.heading),v=Math.sin(p.heading)
    for(let d=-half;d<=half;d+=.47){
      assert.ok(p.y+p.bank*d-w.ground(p.x+u*d,p.z+v*d)>.045)
    }
    for(const d of [-half,0,half]){
      const x=p.x+u*d,z=p.z+v*d
      for(const o of w.course.near(x,z)||[]){
        const dx=x-o.x,dz=z-o.z
        const gap=o.radius?Math.hypot(dx,dz)-o.radius:
          Math.max(Math.abs(dx*o.co+dz*o.si)-o.a,Math.abs(dz*o.co-dx*o.si)-o.b)
        assert.ok(gap>.12,`${o.material} intrudes at ${p.s}`)
      }
    }
  }
  const dynamic=w.course.objects.filter(o=>o.mass>0)
  assert.ok(dynamic.length>=85&&dynamic.every(o=>o.parts?.length))
  assert.ok(w.course.crowd.people.length>=35)
  for(const mesh of w.group.children)for(const attr of Object.values(mesh.geometry.attributes)){
    assert.equal(attr.count,mesh.geometry.attributes.position.count)
    assert.ok(attr.array.every(Number.isFinite),mesh.name)
  }
  const signals=w.group.getObjectByName('Starting lights').instanceColor
  w.updateCircuit({countdown:.3,time:0})
  assert.ok(signals.getX(4)>1)
  w.updateCircuit({countdown:0,time:.2})
  assert.ok(signals.getY(4)>1)
  if(w.gravel)checkPumpjacks(w)
  else checkTyres(w)
  checkYard(w)

  // Both the painted facing and the timber supports leave together.
  const o=dynamic.find(o=>o.material==='wood')
  const vertices=o.parts.map(p=>p.mesh.geometry.attributes.position.array.subarray(p.start,p.start+3))
  const origins=vertices.map(v=>v.slice())
  const v={track,elapsed:1,barriers:[],wreckage:[],cleared:new Set(),debris:new Map()}
  breakLoose(v,o,1,0,0,0,12,0,8000)
  v.debris.get(o.id).x.x+=.85
  w.moveProps(v.wreckage,v.debris)
  assert.ok(vertices.length>1)
  vertices.forEach((p,i)=>close(p[0],origins[i][0]+.85,.0001))
  w.moveProps([])
  assert.deepEqual(vertices,origins)

  const section=track.rails[0],s=(section[0]+section[1])/2
  loadRail(v,section,s,40000,0)
  assert.equal(clearance(v,section,s),Infinity)
  const posts=w.group.getObjectByName('Guardrail posts').geometry.attributes.position.array
  const intact=posts.slice()
  w.moveRails(v.barriers,2)
  assert.ok(posts.some((p,i)=>p!==intact[i]))
  w.moveRails([],3)
  assert.deepEqual(posts,intact)
})
