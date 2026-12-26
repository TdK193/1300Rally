// The sun and puddle buffers resolve less detail than the driving view.
// The index buffer contains the full triangles followed by a compact set
// for the same vertices. userData.near and .distant are their index counts.
// Borrow the compact range for a single draw, restoring the original
// object immediately because meshes may share that geometry.
export function compactPasses(mesh){
  const g=mesh.geometry
  const {near,distant}=g.userData
  if(!(distant>0&&distant<near))return
  const compact={start:near,count:distant}
  function bind(pass,geometryArg){
    const before='onBefore'+pass,after='onAfter'+pass
    const prepare=mesh[before],finish=mesh[after]
    let original
    mesh[before]=function(renderer,scene,camera){
      prepare.apply(this,arguments)
      if(pass==='Render'&&camera?.name!=='Water reflection'&&camera?.parent?.type!=='CubeCamera')return
      if(arguments[geometryArg]!==g||g.drawRange.start!==0||g.drawRange.count!==near)return
      original=g.drawRange
      g.drawRange=compact
    }
    mesh[after]=function(){
      if(original){
        g.drawRange=original
        original=null
      }
      finish.apply(this,arguments)
    }
  }
  // WebGLShadowMap passes a fourth camera argument before the geometry.
  bind('Shadow',4)
  bind('Render',3)
}
