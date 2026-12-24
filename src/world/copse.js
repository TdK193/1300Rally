import * as T from 'three'
import {random,noise,smooth,color} from './core.js'
import {standAt} from './pasture.js'
import {reflectionLayer} from './probe.js'
import {treeCard} from './treeCards.js'

// The mixed woodland on the far hills is fixed in the world. The player
// never reaches these trees. Place their root on the same triangles that
// render the survey, including along the edges of lower-detail tiles.
export function remoteStands(w){
  const r=random(845809),tiles=[],span=368
  for(let i=-4;i<4;i++)for(let j=-11;j<4;j++){
    const trees=[]
    const x0=i*span,z0=j*span
    const grid=41,dx=span/grid
    for(let b=0;b<grid;b++)for(let a=0;a<grid;a++){
      const x=x0+(a+r())*dx,z=z0+(b+r())*dx
      const far=Math.hypot(x,Math.max(0,z,-z-2600))
      if(far>1530)continue
      const cover=standAt(w.survey,x,z)
      const band=noise(.014*x,.017*z)
      const opportunity=smooth(.3,.86,cover+.26*band)
      const grove=smooth(.65,.89,band)*(.27+.6*noise(.061*x,.056*z))
      if(r()>opportunity+grove)continue
      const margin=far<309?w.nearest(x,z).d:far
      if(margin<127||r()>smooth(127,203,margin))continue
      const h=(8.6+7.61*band+6*cover+7*r())*(.78+.22*opportunity)
      const pigment=color(band>.58?0x5c683c:0x56614c,.51+.57*r())
      const local=w.trees?.length>=14
      const kind=local&&r()<.72?(r()<.533?8:r()<.68?9:10):r()<.48?0:r()<.67?1:2
      const width=h*((local?1.03:1.17)+.54*r())
      trees.push({x,y:w.ground(x,z)-.35,z,h,pigment,width,kind,a:r()})
    }
    if(trees.length)tiles.push(trees)
  }
  return tiles
}

export function distantTreeLine(w,models,material){
  const matrix=new T.Matrix4()
  for(const trees of remoteStands(w)){
    const quad=treeCard(w.trees?.length>=14)
    const cell=new T.InstancedBufferAttribute(new Float32Array(trees.length*2),2)
    quad.setAttribute('cell',cell)
    const batch=new T.InstancedMesh(quad,material,trees.length)
    // Billboard orientation is shared with the last LOD of the close trees.
    for(let i=0;i<trees.length;i++){
      const t=trees[i]
      const reach=t.width*models[t.kind].aspect
      cell.setXY(i,t.kind%2*4+Math.floor(t.a*4),Math.floor(t.kind/2))
      matrix.set(reach,0,.039*t.h,t.x, 0,t.h,0,t.y, 0,0,0,t.z, 0,0,0,1)
      batch.setMatrixAt(i,matrix)
      batch.setColorAt(i,t.pigment)
    }
    batch.computeBoundingSphere()
    batch.layers.enable(reflectionLayer)
    batch.name='Mărișel • distant spruce'
    batch.renderOrder=-9
    w.put(batch,1410,true)
  }
}
