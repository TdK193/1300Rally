import {Box3,Frustum,Matrix4,Sphere,Vector3} from 'three'

// Each material batch may wrap around the camera. Its bounding sphere is
// a poor fit for a short reflection frustum or the sun's narrow footprint.
// Order the same triangles by small spatial cells during stage assembly.
// Cull the two ends of the index interval, keeping a single draw and the
// original vertex order (including the ranges used by loose fence bays).
const frustum=new Frustum(),matrix=new Matrix4(),point=new Vector3()
const cell=6
function bounds(camera,mesh){
  matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld)
  return frustum.setFromProjectionMatrix(matrix,camera.coordinateSystem,camera.reversedDepth)
}

function arrange(geometry,parts){
  const {position}=geometry.attributes,p=position.array,index=geometry.index.array
  const full=geometry.userData.near??index.length
  const moving=parts&&new Uint8Array(position.count)
  if(moving)for(const {start,end} of parts)moving.fill(1,start/3,end/3)
  const cells=new Map()
  for(let i=0;i<index.length;i+=3){
    const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
    const x=Math.floor((p[a]+p[b]+p[c])/(3*cell)),z=Math.floor((p[a+2]+p[b+2]+p[c+2])/(3*cell))
    const key=x*4096+z
    let q=cells.get(key)
    if(!q){
      q={x,z,box:new Box3(),main:[],small:[],moving:false}
      cells.set(key,q)
    }
    const list=i<full?q.main:q.small
    list.push(index[i],index[i+1],index[i+2])
    if(moving&&(moving[index[i]]||moving[index[i+1]]||moving[index[i+2]]))q.moving=true
    const {min,max}=q.box
    min.x=Math.min(min.x,p[a],p[b],p[c])
    min.y=Math.min(min.y,p[a+1],p[b+1],p[c+1])
    min.z=Math.min(min.z,p[a+2],p[b+2],p[c+2])
    max.x=Math.max(max.x,p[a],p[b],p[c])
    max.y=Math.max(max.y,p[a+1],p[b+1],p[c+1])
    max.z=Math.max(max.z,p[a+2],p[b+2],p[c+2])
  }
  // Follow each yard's long axis, even on a diagonal row of sheds.
  let x=0,z=0,xx=0,zz=0,xz=0
  for(const q of cells.values()){
    x+=q.x;z+=q.z;xx+=q.x*q.x;zz+=q.z*q.z;xz+=q.x*q.z
  }
  const angle=.5*Math.atan2(2*(xz*cells.size-x*z),(xx-zz)*cells.size-x*x+z*z)
  const u=Math.cos(angle),v=Math.sin(angle)
  const ordered=[...cells.values()].sort((a,b)=>u*(a.x-b.x)+v*(a.z-b.z))
  let main=0,small=full
  return ordered.map(q=>{
    const interval={main,small,end:main+q.main.length,box:q.box.expandByScalar(.04),moving:q.moving}
    index.set(q.main,main)
    index.set(q.small,small)
    main+=q.main.length
    small+=q.small.length
    return interval
  })
}

function trimPasses(mesh,trim,restore){
  function bind(pass,cameraSlot,geometrySlot){
    const before='onBefore'+pass,after='onAfter'+pass
    const prepare=mesh[before],finish=mesh[after]
    let active=false
    mesh[before]=function(){
      prepare.apply(this,arguments)
      const camera=arguments[cameraSlot]
      if(arguments[geometrySlot]!==mesh.geometry||!camera?.projectionMatrix||!camera.matrixWorldInverse)return
      active=trim(bounds(camera,mesh))
    }
    mesh[after]=function(){
      if(active){restore();active=false}
      finish.apply(this,arguments)
    }
  }
  bind('Render',2,3)
  bind('Shadow',3,4)
}

// Install after compactPasses. The compact shadow and paint reflection
// ranges each have the same ordering as the full-resolution geometry.
export function industrialRanges(mesh,parts){
  const g=mesh.geometry,rows=arrange(g,parts)
  const moving=rows.filter(row=>row.moving)
  const near=g.userData.near??g.index.count
  const clipped={start:0,count:0}
  let saved,version=g.attributes.position.version
  trimPasses(mesh,f=>{
    const range=g.drawRange
    const small=range.start===near&&range.count===g.userData.distant
    if(!small&&(range.start!==0||Math.min(range.count,g.index.count)!==near))return false
    if(version!==g.attributes.position.version){
      // Refit once per wreckage update, including rewind, before the
      // first draw. Fixed steelwork needs no extra work after a crash.
      for(const row of moving){
        row.box.makeEmpty()
        for(let i=row.main;i<row.end;i++)
          row.box.expandByPoint(point.fromBufferAttribute(g.attributes.position,g.index.array[i]))
        row.box.expandByScalar(.04)
      }
      version=g.attributes.position.version
    }
    let head=0,end=rows.length
    while(head<end&&!f.intersectsBox(rows[head].box))head++
    while(end>head&&!f.intersectsBox(rows[end-1].box))end--
    if(!head&&end===rows.length)return false
    const key=small?'small':'main'
    const limit=small?g.index.count:near
    clipped.start=rows[head]?.[key]??limit
    clipped.count=(rows[end]?.[key]??limit)-clipped.start
    saved=range
    g.drawRange=clipped
    return true
  },()=>{g.drawRange=saved;saved=null})
}

// Check the animated shapes of an instanced pump bank rather than treating
// the intervening empty hillside as visible. Instance matrices stay in
// their authored order and are never uploaded a second time for a mirror.
export function pumpRanges(mesh){
  const sphere=new Sphere(),transform=new Matrix4()
  let count
  trimPasses(mesh,f=>{
    count=mesh.count
    while(mesh.count>0){
      mesh.getMatrixAt(mesh.count-1,transform)
      sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(transform)
      if(f.intersectsSphere(sphere))break
      mesh.count--
    }
    return count!==mesh.count
  },()=>{mesh.count=count})
}
