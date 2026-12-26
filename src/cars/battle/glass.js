import {texture} from '../dacia1300/extSurface.js'
import {bannerPaint} from './marks.js'

// Apply the sunstrip and the scrutineer's card directly to their panes.
// The ink goes through the lights before we add the reflection and film.
// Tempered glass then cuts the same holes in the vinyl as in the window.
// In the five compact cars both inks occupy a row of the body atlas.
export function raceGlass(glass,entry,atlasRow){
  const [x,y,w,h]=atlasRow??[0,0,1256,120]
  const atlas=!!atlasRow
  if(!atlas)glass.map=texture(w,h,(c,w,h)=>bannerPaint(c,w,h,entry))
  const width=glass.map.image.width,height=glass.map.image.height
  const corner=entry.estate||entry.family==='pickup'?'0.':'1.'
  const compile=glass.onBeforeCompile,key=glass.customProgramCacheKey()
  glass.customProgramCacheKey=()=>key+'-raceGlass-'+[width,height,x,y,corner].join('-')
  glass.onBeforeCompile=(shader,renderer)=>{
    compile.call(glass,shader,renderer)
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 timing=(paneUV-vec2(.827,.765))/vec2(.165,.228);
        vec2 dUV=max(fwidth(paneUV)*.53,vec2(.001));
        vec2 dTag=dUV/vec2(.165,.228);
        vec2 yx=smoothstep(-dTag,dTag,min(timing,1.-timing));
        float card=yx.x*yx.y*step(4.5,paneIndex)*(1.-step(5.5,paneIndex))*${corner};
        float visor=(1.-step(.5,paneIndex))*smoothstep(.816-dUV.y,.816+dUV.y,paneUV.y);
        float vinyl=max(visor,card);
        vec2 uvStrip=vec2(4.,3.)+clamp(vec2(paneUV.x,(paneUV.y-.816)/.172),0.,1.)*vec2(1048.,114.);
        vec2 uvCard=vec2(1075.,3.)+clamp(timing,0.,1.)*vec2(178.,114.);
        vec2 uvInk=mix(uvStrip,uvCard,step(4.5,paneIndex));
        vec3 dye=texture2D(map,vec2(${x/width},${1-(y+h)/height})+
          uvInk*vec2(${w/1256/width},${h/120/height})).rgb;
        if(!gl_FrontFacing)dye=vec3(.014,.017,.021);
        diffuseColor.rgb=mix(diffuseColor.rgb,dye,vinyl);
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor=mix(metalnessFactor,.04,vinyl);
        roughnessFactor=mix(roughnessFactor,.39,vinyl);
      `)
      .replace('#include <opaque_fragment>',`
        vec3 vinylLight=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
        outgoingLight=mix(outgoingLight,vinylLight+outgoingLight*.075,vinyl);
        diffuseColor.a=mix(diffuseColor.a,.993,vinyl);
        #include <opaque_fragment>
      `)
  }
}
