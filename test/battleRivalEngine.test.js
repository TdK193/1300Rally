import test from 'node:test'
import assert from 'node:assert/strict'
import {Raycaster} from 'three'
import {Vehicle} from '../src/physics.js'
import {strike,freshCondition} from '../src/damage.js'
import {battleCars} from '../src/battle/cars.js'
import {parts} from '../src/battle/breakage.js'
import {battleTracks} from '../src/battle/tracks.js'
import {coolingPack} from '../src/cars/cooling.js'

// Project actual indexed surfaces at both levels of detail. Only canvas
// lettering is stubbed here, just as in the race-car rendering tests.
test('exposed rival engines fit their own lids, follow crash creases and clear both lamp panels',async t=>{
  const prev=globalThis.document,noop=()=>{}
  const paint=new Proxy({measureText:s=>({width:8*s.length}),
    createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})
  },{get:(o,k)=>o[k]??noop})
  globalThis.document={createElement:()=>({getContext:()=>paint})}
  t.after(()=>{if(prev)globalThis.document=prev;else delete globalThis.document})
  const ray=new Raycaster()
  for(const car of battleCars){
    const d=car.dynamics,rear=!!d.rearEngine,end=rear?1:-1
    const v=new Vehicle(battleTracks[0],d),model=await car.rival()
    const get=name=>model.root.getObjectByName(name)
    const bay=get(rear?'Rear engine bay':'Front engine bay')
    const lid=get(rear?'Engine cover':'Bonnet skin')
    const shell=get('Rival coachwork skin'),part=bay.children[0]
    const g=part.geometry,{position,scuff}=g.attributes
    const rest=position.array.slice(),core=coolingPack(d)
    assert.equal(bay.children.length,1)
    assert.equal(part.material,shell.material)
    assert.equal(part.customDepthMaterial,shell.customDepthMaterial)
    assert.ok(g.userData.near<5000*3&&g.userData.distant<2500*3)
    assert.ok(rest.every(Number.isFinite))
    assert.equal(bay.visible,false)
    v.condition.missing=rear?parts.bonnet:parts.boot|parts.wing
    model.update(v.view)
    assert.equal(bay.visible,false,'Luggage end of '+car.name)
    model.root.updateWorldMatrix(true,true)
    // Trace the rocker or inlet plenum through the centre of its cover.
    ray.ray.direction.set(0,-1,0)
    ray.ray.origin.set(0,2,core.z-end*.332)
    const top=ray.intersectObject(part,false)[0]
    const cover=ray.intersectObject(lid,true)[0]
    assert.ok(cover.distance+.026<top.distance)
    assert.ok(top.point.y>core.y+.155)
    for(let i=0;i<position.count;i++){
      assert.ok(position.getZ(i)*end>.87,'wrong bay end on '+car.name)
      assert.ok(position.getY(i)>.299,'loose inner wing on '+car.name)
    }
    v.condition=freshCondition()
    v.condition[rear?'trunk':'lid']=.08
    model.update(v.view)
    assert.equal(bay.visible,true)
    for(const force of [0,27]){
      if(force){
        v.condition=freshCondition()
        strike(v,{x:-.27,y:.582,z:end*d.halfLength*.945,nz:-end,
          closing:force,delta:.79*force,carContact:true})
      }
      for(const distance of [2,80]){
        model.update(v.view,false,distance)
        assert.equal(bay.visible,true)
        assert.equal(lid.visible,!force)
        model.root.updateWorldMatrix(true,true)
        ray.ray.direction.set(0,0,-end)
        // A protruding box would become the first surface at these
        // lamp, grille and valance stations after a bumper is torn off.
        for(const x of [-.54,-.22,.04,.29,.54]){
          ray.ray.origin.set(x,.695,3*end)
          const skin=ray.intersectObject(shell,false)[0]
          const inner=ray.intersectObject(part,false)[0]
          assert.ok(skin&&inner&&inner.distance-skin.distance>.01,car.name+' at x='+x+' d='+distance)
        }
      }
    }
    assert.ok(position.array.some((x,i)=>Math.abs(x-rest[i])>.15))
    assert.ok(scuff.array.some(v=>v>.09))
    model.update({condition:freshCondition()})
    assert.equal(bay.visible,false)
    model.update({condition:freshCondition(),underside:true})
    assert.ok(rest.every((x,i)=>position.array[i]===x))
    assert.ok(scuff.array.every(x=>x===0))
    model.dispose()
  }
})
