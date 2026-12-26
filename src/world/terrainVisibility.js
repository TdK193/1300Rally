import {Box3,Frustum,Matrix4,Vector3 as V,VSMShadowMap} from 'three'
import {reflectionLayer} from './probe.js'

// Four horizontal views along ±X and ±Z. In one view a ray has coordinates
// (depth, rise * depth, side * depth). The overlapping sides allow one view
// to contain an entire box even when it straddles the diagonal.
const span=1.5,bins=192,scale=bins/(2*span),rows=42,parts=8

// Only a continuous, opaque height field can serve as an occluder. Store a
// lower bound for each segment of the west and north edges after stitching.
// On coarse edges the adjacent endpoints also bound the interpolated points.
function skyline(tiles,key,size,eye){
  let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity
  for(const {i,j} of tiles.values()){
    x0=Math.min(x0,i);z0=Math.min(z0,j)
    x1=Math.max(x1,i+1);z1=Math.max(z1,j+1)
  }
  const width=x1-x0,height=z1-z0
  if(tiles.size!==width*height)return
  const west=new Float32Array(tiles.size*parts),north=new Float32Array(west.length)
  for(const {i,j,n,h} of tiles.values()){
    for(let k=0;k<parts;k++){
      const a=Math.floor(k*n/parts),b=Math.ceil((k+1)*n/parts)
      let x=Infinity,z=Infinity
      for(let v=a;v<=b;v++){
        x=Math.min(x,h[v*(n+1)])
        z=Math.min(z,h[v])
      }
      west[((i-x0)*height+j-z0)*parts+k]=x
      north[((j-z0)*width+i-x0)*parts+k]=z
    }
  }
  const faces=Array.from({length:4},()=>({slopes:new Float32Array(rows*bins),count:0}))
  let reach

  function prepare(camera){
    const p=camera.projectionMatrix.elements
    // Verify that the entire near plane is in open air. A photo camera
    // pushed into a slope can see a distant hillside through its back.
    const r=camera.near*Math.hypot(1,(1+Math.abs(p[8]))/p[0],(1+Math.abs(p[9]))/p[5])+.08
    if(p[2]||p[6]||!(r<2))return false
    const {x,y,z}=eye
    reach=(Math.min(x-x0*size,x1*size-x,z-z0*size,z1*size-z)-1)/span
    if(reach<size)return false
    for(let i=Math.floor((x-r)/size);i<=Math.floor((x+r)/size);i++)
      for(let j=Math.floor((z-r)/size);j<=Math.floor((z+r)/size);j++){
        const {step,h,n}=tiles.get(key(i,j))
        const u=(x-i*size)/step,v=(z-j*size)/step,d=r/step
        const a=Math.max(0,Math.floor(u-d)),b=Math.min(n,Math.ceil(u+d))
        const c=Math.max(0,Math.floor(v-d)),e=Math.min(n,Math.ceil(v+d))
        for(let l=c;l<=e;l++)for(let k=a;k<=b;k++)if(h[k+l*(n+1)]>=y-r)return false
      }
    for(const f of faces)f.count=0
    return true
  }

  // Extend only the faces and distances requested by the current frustum.
  // For every angular interval take the LOWEST terrain under the entire
  // interval at a fixed depth, then keep the strongest such lower bound.
  function extend(id,end){
    const {slopes,count}=faces[id],alongZ=id>=2,sign=id%2?-1:1
    const x=alongZ?eye.z-z0*size:eye.x-x0*size,z=alongZ?eye.x-x0*size:eye.z-z0*size
    const stride=alongZ?width:height,edges=alongZ?north:west
    const start=Math.floor(x/size)+(sign>0?1:0)
    for(let k=count;k<end;k++){
      const row=start+k*sign,depth=sign*(row*size-x)
      const base=row*stride*parts+(z-span*depth)*parts/size
      const delta=depth*parts/(scale*size),offset=k*bins
      for(let j=0;j<bins;j++){
        const low=Math.floor(base+j*delta-.00001),high=Math.ceil(base+(j+1)*delta+.00001)
        let y=edges[low]
        for(let p=low+1;p<high;p++)y=Math.min(y,edges[p])
        const slope=depth<2?-Infinity:(y-eye.y-.55)/depth
        slopes[offset+j]=k?Math.max(slope,slopes[offset+j-bins]):slope
      }
    }
    faces[id].count=end
  }

  // Every sight line starts in air. If every bin covering the box has
  // a higher ridge in front, each sight line crosses the surface first.
  function hidden(box){
    const {min,max}=box
    const x=min.x+max.x-2*eye.x,z=min.z+max.z-2*eye.z
    const alongZ=Math.abs(z)>Math.abs(x),positive=(alongZ?z:x)>0
    const a=alongZ?min.z-eye.z:min.x-eye.x,b=alongZ?max.z-eye.z:max.x-eye.x
    const near=positive?a:-b,far=positive?b:-a
    // Leave space between the ridge and the nearest target vertex for
    // depth-buffer precision. The last row is at most end * size away.
    const end=Math.min(rows,Math.floor(Math.min(near*.94-12,reach)/size))
    if(end<1)return false
    const lo=alongZ?min.x-eye.x:min.z-eye.z,hi=alongZ?max.x-eye.x:max.z-eye.z
    const left=Math.floor((lo/(lo>0?far:near)+span-.0001)*scale)
    const right=Math.ceil((hi/(hi>0?near:far)+span+.0001)*scale)
    if(left<0||right>bins)return false
    const id=(alongZ?2:0)+(positive?0:1),f=faces[id]
    if(f.count<end)extend(id,end)
    const y=max.y-eye.y+.45+.001*near,top=y/(y>0?near:far)
    const base=(end-1)*bins
    for(let j=left;j<right;j++)if(!(f.slopes[base+j]>top))return false
    return true
  }
  return {prepare,hidden}
}

// Cut only whole row ranges at the ends of the original index array. We
// keep the exact vertex attributes, seams, winding and draw order. Unlike
// a distance LOD this cannot move a visible triangle as the car advances.
export function terrainVisibility({scene,group},material,tiles,key,size){
  const eye=new V(),vp=new Matrix4(),identity=new Matrix4(),frustum=new Frustum()
  const horizon=skyline(tiles,key,size,eye)
  const meshes=[],reflectors=[],active=[],changed=[],radius=rows*size*span+1,corner=new V()
  function record(batch,i,j,n,start,end){
    // The sparsest batches contain hundreds of tiles but only ~1k
    // triangles. Test their aggregate box once instead.
    if(n<=2)return
    const ranges=batch.ranges??=[]
    // Dense roadside tiles can have 32k triangles. Treat each quarter
    // separately if the rows are uniform, keeping stitched fans intact.
    const {h}=tiles.get(key(i,j)),strips=n>=32&&end-start===6*n*n?4:1
    const stride=(n+1)*n/strips,depth=size/strips,count=(end-start)/strips
    // On a steep mountainside a strip's highest point can be tens of metres
    // above its other end. Bound the profile in short sections and only
    // remove a full strip when every one of its sections is hidden.
    const columns=strips>1&&horizon?8:1,width=n/columns
    for(let k=0;k<strips;k++){
      const z=j*size+k*depth,sections=columns>1?[]:null,box=new Box3()
      for(let c=0;c<columns;c++){
        const x=i*size+c*size/columns,offset=k*stride+c*width
        let low=Infinity,high=-Infinity
        for(let r=offset;r<=offset+stride;r+=n+1)for(let v=r;v<=r+width;v++){
          low=Math.min(low,h[v]);high=Math.max(high,h[v])
        }
        const b=sections?new Box3():box
        b.min.set(x,low,z)
        b.max.set(x+size/columns,high,z+depth)
        b.expandByScalar(.04)
        if(sections){sections.push(b);box.union(b)}
      }
      ranges.push({box,sections,start:start+k*count,end:start+(k+1)*count})
    }
  }
  // The six probe faces share 768 m regions. Bound short runs of adjacent
  // cells in the coarser reflection mesh, including its own stitched edges.
  function reflection(batch,i,j,n,start,end){
    const ranges=batch.ranges??=[],row=Math.floor(j/8)
    let part=ranges[ranges.length-1]
    // Keep dense cells separate from the tiny two-triangle outer patches.
    if(!part||part.i!==i||part.row!==row||n>=4||part.end-part.start>=32*3){
      part={i,row,start,end,box:new Box3()}
      ranges.push(part)
    }
    let low=Infinity,high=-Infinity
    for(let k=start;k<end;k++){
      const y=batch.pos[batch.idx[k]*3+1]
      low=Math.min(low,y);high=Math.max(high,y)
    }
    part.end=end
    part.box.expandByPoint(corner.set(i*size-.04,low-.04,j*size-.04))
    part.box.expandByPoint(corner.set((i+1)*size+.04,high+.04,(j+1)*size+.04))
  }
  function add(mesh,ranges){
    const g=mesh.geometry
    g.computeBoundingBox()
    const list=mesh.layers.isEnabled(0)?meshes:reflectors
    list.push({mesh,box:g.boundingBox.clone().expandByScalar(.04),ranges,clip:{start:0,count:0}})
  }
  function restore(){
    for(const item of changed){
      item.mesh.visible=true
      item.mesh.geometry.drawRange=item.saved
    }
    changed.length=0
  }
  const before=scene.onBeforeRender,after=scene.onAfterRender
  function begin(renderer,scene,camera){
    before.apply(this,arguments)
    const main=camera.layers.isEnabled(0)
    if(!camera.isPerspectiveCamera||(!main&&!camera.layers.isEnabled(reflectionLayer))||camera.isArrayCamera||
      !group.matrixWorld.equals(identity)||renderer?.shadowMap?.type===VSMShadowMap||
      scene.overrideMaterial||renderer?.clippingPlanes?.length||
      material.transparent||!material.depthWrite||material.wireframe)return
    eye.setFromMatrixPosition(camera.matrixWorld)
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp,camera.coordinateSystem,camera.reversedDepth)
    // Keep an extra margin where float projection has the least precision.
    frustum.planes[4].constant+=camera.far*.02
    // A mirror can be below the ground and uses a different, oblique near
    // plane. Only apply the actual pass frustum to the reflection surface.
    let test=main&&horizon?.prepare(camera)
    active.length=0
    for(const item of main?meshes:reflectors){
      const {mesh,box}=item,g=mesh.geometry
      if(!mesh.visible||mesh.castShadow||!camera.layers.test(mesh.layers)||g.drawRange.start||g.drawRange.count<g.index.count){
        // Never rely on a separately hidden patch as a foreground ridge.
        if(test&&eye.x>box.min.x-radius&&eye.x<box.max.x+radius&&
          eye.z>box.min.z-radius&&eye.z<box.max.z+radius)test=false
        continue
      }
      if(!frustum.intersectsBox(box)){
        item.saved=g.drawRange
        changed.push(item)
        mesh.visible=false
      }else active.push(item)
    }
    const clear=b=>frustum.intersectsBox(b)&&(!test||!horizon.hidden(b))
    const needed=r=>clear(r.box)&&(!r.sections||r.sections.some(clear))
    for(const item of active){
      const {mesh,box,ranges,clip}=item,g=mesh.geometry
      item.saved=g.drawRange
      if(test&&horizon.hidden(box)){
        changed.push(item)
        mesh.visible=false
      }else if(ranges){
        let a=0,b=ranges.length
        while(a<b&&!needed(ranges[a]))a++
        while(b>a&&!needed(ranges[b-1]))b--
        if(!a&&b===ranges.length)continue
        changed.push(item)
        if(a===b)mesh.visible=false
        else{
          clip.start=ranges[a].start
          clip.count=ranges[b-1].end-clip.start
          g.drawRange=clip
        }
      }
    }
  }
  function finish(){
    restore()
    after.apply(this,arguments)
  }
  scene.onBeforeRender=begin
  scene.onAfterRender=finish
  material.addEventListener('dispose',()=>{
    restore()
    if(scene.onBeforeRender===begin)scene.onBeforeRender=before
    if(scene.onAfterRender===finish)scene.onAfterRender=after
  })
  return {record,reflection,add}
}
