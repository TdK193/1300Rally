import * as T from 'three'
import {sunVector} from '../climate.js'

// Second, wider orthographic projection for solid roadside objects. Share
// position buffers with the destructible scenery. The car, crew, branches
// and animated props stay in the live shadow map and the canopy field.
const radius=124,depth=630,margin=14
const toUV=new T.Matrix4().set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1)

export function distantShadows(track,chunks){
  if(track.layby)return
  const sun=new T.Vector3(...sunVector(track)).normalize()
  const side=new T.Vector3(-sun.z,0,sun.x).normalize()
  const high=new T.Vector3().crossVectors(side,sun).normalize()
  const eye=new T.OrthographicCamera(-radius,radius,radius,-radius,1,1+depth)
  const scene=new T.Scene()
  const solid=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false})
  for(const {mesh,range} of chunks){
    if(!mesh.castShadow||mesh.isInstancedMesh||mesh.isSkinnedMesh||range<140||
      mesh.material.transparent||mesh.material.alphaTest||mesh.customDepthMaterial)continue
    const copy=new T.Mesh(mesh.geometry,solid)
    copy.matrixAutoUpdate=false
    copy.matrix.copy(mesh.matrix)
    scene.add(copy)
  }
  if(!scene.children.length){
    solid.dispose()
    return
  }
  const cover=new T.DepthTexture(1,1,T.UnsignedIntType)
  cover.minFilter=cover.magFilter=T.LinearFilter
  cover.compareFunction=T.LessEqualCompare
  cover.name='Roadside shadow depth'
  const buffer=new T.WebGLRenderTarget(1,1,{depthTexture:cover,format:T.RedFormat})
  const matrix=new T.Matrix4(),centre=new T.Vector3()
  const fade=new T.Vector3()
  const uniforms={distantLight:{value:matrix},distantDepth:{value:cover},distantCentre:{value:fade}}
  let wreckage,barriers,settling=false,lastMove=0,lastRail=-Infinity
  function update(renderer,focus,quality,view={}){
    const size=quality==='high'?2048:quality==='medium'?1536:1024
    // The view is new every frame. Its immutable collision lists change
    // only on contact, landing, a restart or a seek in the replay.
    const time=view.time||0
    const changed=barriers!==view.barriers||wreckage!==view.wreckage
    if(barriers!==view.barriers){
      lastRail=-Infinity
      for(const hit of view.barriers||[])lastRail=Math.max(lastRail,hit.at+1.42)
    }
    const moving=!!view.debris?.size||time<lastRail
    if(!changed&&moving===settling&&(!moving||Math.abs(time-lastMove)<.1)&&
      buffer.width===size&&centre.distanceToSquared(focus)<margin*margin){
      fade.copy(focus).applyMatrix4(matrix)
      return false
    }
    buffer.setSize(size,size)
    // Align in light space. Crossing a cache boundary cannot move a
    // shadow by a fraction of a texel. Keep the edges outside both fades.
    const pitch=2*radius/size
    centre.copy(focus)
    for(const axis of [side,high]){
      const pos=centre.dot(axis)
      centre.addScaledVector(axis,Math.round(pos/pitch)*pitch-pos)
    }
    eye.position.copy(centre).addScaledVector(sun,depth*.5)
    eye.lookAt(centre)
    eye.updateMatrixWorld()
    matrix.multiplyMatrices(toUV,eye.projectionMatrix).multiply(eye.matrixWorldInverse)
    fade.copy(focus).applyMatrix4(matrix)
    const before=renderer.getRenderTarget()
    try{
      renderer.setRenderTarget(buffer)
      renderer.clearDepth()
      renderer.render(scene,eye)
    }finally{
      renderer.setRenderTarget(before)
    }
    wreckage=view.wreckage;barriers=view.barriers;settling=moving;lastMove=time
    return true
  }
  return {uniforms,update,dispose(){buffer.dispose();solid.dispose();scene.clear()}}
}

export function shadeDistance(shader,w){
  if(!w.distanceSun||shader.uniforms.distantLight)return
  Object.assign(shader.uniforms,w.distanceSun.uniforms)
  shader.fragmentShader=`
    #define WIDE_SHADOW
    uniform highp sampler2DShadow distantDepth;
    uniform vec3 distantCentre;
    uniform mat4 distantLight;
    float roadOcclusion(vec3 p){
      vec3 st=(distantLight*vec4(p,1.)).xyz;
      vec2 distanceFromCar=abs(st.xy-distantCentre.xy);
      float edge=max(distanceFromCar.x,distanceFromCar.y);
      if(edge>.43||st.z<=0.||st.z>=1.)return 0.;
      float texel=1./float(textureSize(distantDepth,0).x);
      vec2 spread=vec2(.49,.217)*texel;
      st.z-=.15*texel;
      float visibility=texture(distantDepth,st+vec3(spread,0.))+
        texture(distantDepth,st-vec3(spread,0.))+
        texture(distantDepth,st+vec3(-spread.y,spread.x,0.))+
        texture(distantDepth,st-vec3(-spread.y,spread.x,0.));
      return (1.-.25*visibility)*(1.-smoothstep(.325,.43,edge));
    }
  `+shader.fragmentShader.replace('#include <lights_fragment_end>',`
    #include <lights_fragment_end>
    #ifndef STAGE_SHADOW
      float behindBank=roadOcclusion(cameraPosition-vViewPosition*mat3(viewMatrix));
      reflectedLight.directDiffuse*=1.-.97*behindBank;
      reflectedLight.directSpecular*=1.-.97*behindBank;
    #endif
  `)
}
