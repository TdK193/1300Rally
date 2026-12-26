import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {ChaseClearance} from '../src/chaseClearance.js'
import {Course} from '../src/scenery.js'
import {sightLines} from '../src/world/linesOfSight.js'
import {battleTracks} from '../src/battle/tracks.js'
import {build} from './stageWorld.js'

const world=()=>({course:new Course(()=>0)})
const vehicle=()=>({cleared:new Set()})
const root=new Vector3()
const lens=()=>new Vector3(0,2.4,8)

test('chase ignores low rails, overhead beams, broken fence panels and objects beyond the lens',()=>{
  const w=world(),c=new ChaseClearance(),v=vehicle()
  const eye=lens()
  w.course.box({x:0,z:2,y:0},20,.4,.7,0,'steel')
  w.course.box({x:0,z:4,y:3},20,.6,.7,.32,'steel')
  w.course.box({x:0,z:10,y:0},20,.4,3.8,0,'steel')
  const fence=w.course.panel({x:-2,y:0,z:3},{x:2,y:0,z:5},2.4)
  assert.ok(c.limit(w,v,root,eye)<.5)
  v.cleared.add(fence.id)
  assert.equal(c.place(w,v,root,eye,.03,false),0)
  assert.deepEqual(eye,lens())
})

test('camera retracts on the same frame and eases back independently of frame rate',()=>{
  const w=world(),v=vehicle()
  const wall=w.course.box({x:0,z:3,y:0},7,1,6,0,'steel')
  const sample=rate=>{
    const c=new ChaseClearance(),eye=lens()
    assert.equal(c.place(w,v,root,eye,0,false),1)
    assert.ok(eye.z<2.5&&eye.z>2.2)
    assert.ok(eye.y>3.5)
    v.cleared.add(wall.id)
    c.place(w,v,root,lens(),0,false)
    assert.equal(c.reach,eye.z/8)
    for(let i=0;i<rate/2;i++)c.place(w,v,root,lens(),1/rate,false)
    const length=c.reach
    assert.ok(length>.9&&length<1)
    assert.equal(c.place(w,v,root,lens(),0,true),0)
    v.cleared.clear()
    return length
  }
  assert.ok(Math.abs(sample(30)-sample(120))<1e-12)
})

test('a short camera under a bridge stays below the sloping deck',()=>{
  const w=world(),c=new ChaseClearance(),v=vehicle()
  w.course.box({x:0,z:3,y:0},7,1,5,0,'steel')
  w.course.box({x:0,z:1.5,y:2.9},4,4,.27,0,'steel').deckSlope=.12
  const eye=lens()
  c.place(w,v,root,eye,1/60,true)
  assert.ok(eye.z<2.5&&eye.y<2.6)
  assert.ok(c.limit(w,v,root,eye)>.99999)
})

test('a spin beside the Brașov inspection cabin keeps the Dacia visible from chase',()=>{
  const w=build(battleTracks[0]),c=new ChaseClearance(),v=vehicle()
  const car=new Vector3(-11.293,3.032,-119.98),target=car.clone()
  target.y+=.83
  const blocked=sightLines(w)
  const cabin=w.course.objects.find(o=>o.yard==='cabin'&&o.z===-124)
  assert.ok(cabin)
  for(const angle of [125,133,140,146,153,163,171]){
    const a=angle*Math.PI/180
    const eye=car.clone().add(new Vector3(-8.49*Math.sin(a),2.95,8.49*Math.cos(a)))
    assert.ok(blocked(eye,target),'unconstrained sight line '+angle)
    assert.ok(c.place(w,v,car,eye,0,true)>.3)
    assert.equal(blocked(eye,target),false,'corrected sight line '+angle)
  }
})
