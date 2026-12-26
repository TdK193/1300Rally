import {Vector4} from 'three'
import {Instances} from './core.js'

// The CPU admits whole spatial blocks. Each plant must finish receding
// while its block is still present, also on the two shorter presets.
// Use the driving eye even for a mirror pass so tufts keep their shape.
export function setPlantView(w,camera,quality){
  const reach=quality==='low'?.55:quality==='medium'?.8:1
  const p=camera.position
  w.plantView?.set(p.x,p.y,p.z,reach)
  return reach
}

export function plantBatch(w,geometry,mat,range,size,{cast=false,receive=true,taper}={}){
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  const view=w.plantView??=new Vector4(0,0,0,1)
  const opacity=mat.transparent||mat.alphaTest>0
  // Keep the root and its shear in the bank. A mask alone leaves a row of
  // full-height stems until their last texels cross the alpha test. Lower
  // the tips too. Ground decals only need their original alpha fade.
  const retreat=taper??(opacity?mat.alphaTest>0?`
    transformed.y*=mix(.32,1.,stemCover);
  `:'':`
    transformed.y=transformed.y*stemCover-.19*(1.-stemCover);
  `)
  mat.onBeforeCompile=shader=>{
    compile.call(mat,shader)
    shader.uniforms.plantView={value:view}
    shader.uniforms.plantRange={value:range}
    shader.vertexShader=`
      uniform vec4 plantView;
      uniform float plantRange;
      varying float stemCover;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      vec3 foot=instanceMatrix[3].xyz;
      float stagger=fract(dot(foot.xz,vec2(.7397,.6154)));
      float end=plantView.w*plantRange*(.808+.182*stagger);
      float distanceToPlant=distance(foot,plantView.xyz);
      if(distanceToPlant>=end){
        gl_Position=vec4(0.,0.,2.,1.);
        return;
      }
      stemCover=1.-smoothstep(.59*end,end,distanceToPlant);
      ${retreat}
      #include <project_vertex>
    `)
    if(opacity){
      shader.fragmentShader='varying float stemCover;\n'+shader.fragmentShader
        .replace('#include <alphatest_fragment>',`
          diffuseColor.a*=stemCover;
          #include <alphatest_fragment>
        `)
    }
  }
  mat.customProgramCacheKey=()=>key+'-rooted'+retreat
  return new Instances(w,geometry,mat,range,size,cast,receive)
}
