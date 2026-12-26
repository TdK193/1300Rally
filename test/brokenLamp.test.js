import test from 'node:test'
import assert from 'node:assert/strict'
import {ShaderLib} from 'three'
import {cars,inLivery} from '../src/cars/index.js'
import {battleCars} from '../src/battle/cars.js'
import {battleTracks} from '../src/battle/tracks.js'
import {Vehicle} from '../src/physics.js'
import {strike,freshCondition} from '../src/damage.js'

function canvas(t){
  const prev=globalThis.document,noop=()=>{}
  const context=new Proxy({measureText:s=>({width:8*s.length}),
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})
  },{get:(o,k)=>o[k]??noop})
  globalThis.document={createElement:()=>({getContext:()=>context})}
  t.after(()=>{if(prev)globalThis.document=prev;else delete globalThis.document})
}
function shader(material){
  const data={...ShaderLib.standard,uniforms:{}}
  material.onBeforeCompile(data)
  return data
}
function channels(mask){
  return [1,2,4,8].map(bit=>mask&bit?0:1)
}

test('all four optical circuits keep stable rest coordinates under pressing and reset',async t=>{
  canvas(t)
  for(const compact of [false,true]){
    const roster=compact?battleCars:[inLivery(cars[0],'ruby'),...battleCars]
    for(const car of roster){
      const model=await car[compact?'rival':'exterior']()
      const tag=car.id+(compact?' rival':' driver')
      const live=new Set(),charts=[],fields=new Set(),sport=new Set()
      model.root.traverse(o=>{
        if(!o.isMesh)return
        const {lampChart,finish,uv,position:p}=o.geometry.attributes
        if(!lampChart&&(!finish||!finish.array.some((v,i)=>i%4===2&&v)))return
        const chart=lampChart||uv,data=shader(o.material)
        assert.equal(!!finish,compact,tag)
        assert.ok(data.uniforms.liveLamp,tag)
        live.add(data.uniforms.liveLamp.value)
        if(!compact&&o.material.userData.optics){
          assert.ok(data.fragmentShader.includes('shatteredLamp('),tag)
          assert.ok(/sealedBeam\(|lampGlass\(/.test(data.fragmentShader),tag)
        }
        charts.push([chart,chart.array.slice(),p,p.array.slice()])
        for(let i=0;i<chart.count;i++){
          if(finish&&!finish.getZ(i))continue
          const x=chart.getX(i),y=chart.getY(i),slot=Math.floor(x/2),profile=Math.floor(y/2),kind=profile%4
          if(slot===4)continue // the plate light and wing repeaters
          assert.ok(Math.abs(p.getZ(i))>1.55,tag)
          assert.equal(slot,(p.getZ(i)>0?2:0)+(p.getX(i)>0?1:0),tag)
          const u=x-2*slot-1,v=y-2*profile-1
          assert.ok(Math.abs(u)<=.501&&Math.abs(v)<=.501,tag)
          if(car.livery.family==='sport'&&slot>=2&&
            (compact?Math.abs(finish.getZ(i)-.75)<.02:o.name==='Tail lenses')){
            const field=p.getZ(i)>1.94?'stop':'side'
            if(Math.abs(u)>.49)sport.add(field+slot+Math.sign(u))
          }
          if(kind<3&&Math.abs(u)<.1&&Math.abs(v)<.1)fields.add(slot)
          // A simple box may have only corner vertices.
          if(kind===2)fields.add(slot)
        }
      })
      assert.deepEqual([...fields].sort(),[0,1,2,3],tag)
      if(car.livery.family==='sport')assert.equal(sport.size,8,tag)
      assert.equal(live.size,1,tag)
      const [mask]=live,c=freshCondition()
      for(const bits of [1,2,4,8,6,9,15,0]){
        c.lamps=bits
        model.update({condition:c,brake:1,gear:-1},false,bits%2?7:74)
        assert.deepEqual(mask.toArray(),channels(bits),tag)
      }
      const v=new Vehicle(battleTracks[0],car.dynamics)
      strike(v,{x:.55,y:.56,z:-2.06,nx:-.27,nz:1,closing:23,delta:17,along:13,material:'rock'})
      model.update(v.view)
      assert.deepEqual(mask.toArray(),channels(2),tag)
      assert.ok(charts.some(([,,p,before])=>p.array.some((x,i)=>Math.abs(x-before[i])>.01)),tag)
      strike(v,{x:-.61,y:.63,z:2.17,nz:-1,closing:13,delta:8,material:'steel'})
      model.update({...v.view,brake:1})
      assert.deepEqual(mask.toArray(),channels(6),tag)
      assert.ok(charts.some(([,,p,before])=>p.array.some((x,i)=>i%3===2&&before[i]>1.8&&x<before[i]-.01)),tag)
      for(const [chart,before] of charts)assert.deepEqual(chart.array,before,tag)
      model.update({condition:freshCondition()})
      assert.deepEqual(mask.toArray(),channels(0),tag)
      model.dispose?.()
    }
  }
})

test('a torn bumper remembers which lamp had broken when the loom separated, even after a later hit',async t=>{
  canvas(t)
  for(const compact of [false,true]){
    const car=battleCars[6],model=await car[compact?'rival':'exterior']()
    const v=new Vehicle(battleTracks[0],car.dynamics)
    const shunt=x=>strike(v,{x,y:.51,z:-2.16,nz:1,closing:13,delta:7.8,carContact:true})
    shunt(-.52)
    assert.equal(v.condition.lamps,1)
    v.elapsed=.49
    shunt(.52)
    assert.equal(v.condition.lamps,3)
    model.update(v.view)
    model.loose.update(v)
    const bumper=model.loose.getObjectByName('Detached Front bumper assembly')
    const lens=bumper.getObjectByName(compact?'Front bumper assembly skin':'Fog lamp glass')
    const source=model.root.getObjectByName(lens.name)
    assert.notEqual(source.material,lens.material)
    assert.deepEqual(shader(source.material).uniforms.liveLamp.value.toArray(),channels(3))
    const loose=shader(lens.material)
    if(compact){
      const {finish,uv}=lens.geometry.attributes,seen=new Set()
      for(let i=0;i<finish.count;i++)if(finish.getZ(i)){
        const circuit=Math.floor(uv.getX(i)/2)
        assert.equal(uv.getY(i)<0,circuit===0)
        assert.ok(source.geometry.attributes.uv.getY(i)>0)
        seen.add(circuit)
      }
      assert.deepEqual([...seen].sort(),[0,1])
      assert.deepEqual(loose.uniforms.battleLights.value.toArray(),[0,0,0,0])
    }else{
      assert.equal(lens.material.emissiveIntensity,0)
      assert.deepEqual(loose.uniforms.liveLamp.value.toArray(),channels(1))
      assert.equal(loose.uniforms.lampProbe,undefined)
    }
    model.loose.clear()
    model.dispose?.()
  }
})
