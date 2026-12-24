import * as T from 'three'
import {reflectionLayer} from './probe.js'
import {sunVector} from '../climate.js'

// A distant mountain panorama stays at infinity while the near hills and
// treeline parallax. Fade the base of the ridges into the stage's own haze.
export function makeSky(w) {
  const plateau=w.survey&&!w.alpine
  const map=plateau?new T.TextureLoader(w.loader).load(w.steppe?'/env/steppe-sky.webp':'/env/meadow-sky.webp')
    :w.survey?null:new T.TextureLoader(w.loader).load('/env/ridges.webp')
  if(map){
    map.wrapS=T.RepeatWrapping
    if(!plateau)map.colorSpace=T.SRGBColorSpace
  }
  const mat=new T.ShaderMaterial({
    defines:w.survey?{OPEN_SKY:1}:{},
    uniforms:{
      landscape:{value:map},capture:{value:0},
      breeze:w.lampUniforms.rainClock,
      skyLight:{value:w.scene.environment},
      skySun:{value:new T.Vector3(...sunVector(w.track)).normalize()},
      opening:{value:0},
      haze:{value:w.scene.fog.color},
      altitude:{value:w.alpine?.039:.078},
      climate:{value:w.alpine?.65:w.forest?.84:.08},
      axis:{value:w.alpine?.19:.25},
      daylight:{value:w.alpine?0:w.forest?.5:1}
    },
    vertexShader:`
      varying vec3 eyeRay;
      void main(){
        eyeRay=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }
    `,
    fragmentShader:`
      varying vec3 eyeRay;
      uniform sampler2D landscape, skyLight;
      uniform vec3 haze;
      uniform vec3 skySun;
      uniform float opening;
      uniform float altitude,climate,axis,daylight,capture,breeze;
      void main(){
        vec3 ray=normalize(eyeRay);
        float h=asin(ray.y)*.31831;
        float azimuth=atan(ray.z,ray.x)*.15915494;
        #ifdef OPEN_SKY
        #ifdef PLATEAU
        // The same solar disk is used for the 4K sky, lighting and direct
        // shadows. Upper-level cirrus drifts slowly through the afternoon.
        vec2 st=vec2(azimuth+.5+smoothstep(.124,.4,h)*.000076*breeze,max(0.,h*2.));
        // Make the texture footprint continuous across the atan seam.
        vec2 du=dFdx(st),dv=dFdy(st);
        du.x-=floor(du.x+.5);
        dv.x-=floor(dv.x+.5);
        vec3 layer=(exp2(textureGrad(landscape,st,du,dv).rgb*8.)-1.)*.125;
        vec3 washed=layer*vec3(.92,.983,1.08);
        vec3 cloudColor=mix(haze,washed,smoothstep(-.018,.046,h));
        if(capture>.5)cloudColor=mix(vec3(.103,.087,.036),cloudColor,smoothstep(-.068,.022,ray.y));
        gl_FragColor=vec4(cloudColor,1.);
        #else
        // The glacial valley has its own skyline. Only sample above the
        // photographed horizon, with a slow drift in the upper cloud layer.
        float heading=azimuth+.25;
        vec2 st=vec2(fract(heading+.714+breeze*.000127),clamp(.596+h*.98,.581,.994));
        vec3 layer=texture2D(skyLight,st).rgb;
        float cloudLuma=dot(layer,vec3(.24,.69,.07));
        vec3 storm=mix(layer,vec3(cloudLuma)*vec3(.94,1.,1.05),.78);
        storm=pow(max(vec3(.016),storm*.76),vec3(1.43));
        vec3 cloudColor=mix(haze,storm,smoothstep(-.037,.067,h));
        if(capture>.5)cloudColor=mix(vec3(.034,.033,.024),cloudColor,smoothstep(-.04,.063,ray.y));
        gl_FragColor=vec4(cloudColor,1.);
        #endif
        #else
        vec2 uv=vec2(azimuth+axis,.5+altitude+h*.71);
        vec3 c=texture2D(landscape,uv).rgb;
        float lum=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,vec3(.92,.97,1.)*lum,.86*climate);
        float vapor=smoothstep(.22,.62,lum)*climate;
        c=mix(c,vec3(.74,.795,.83),vapor*.76);
        float air=smoothstep(-.008,.076,h)*(.92-.38*climate);
        c=mix(haze,c,air);
        // The same photographed sky lights glass, water and paint. Use only
        // the cloud layer above the photographic horizon and blend at the ridge.
        float phi=azimuth+.25;
        vec2 skyUV=daylight>.9?vec2(fract(.71+phi),clamp(.541+h*.83,.553,.998)):
          daylight>.1?vec2(fract(.657+phi),clamp(.636+.72*h,.68,.998)):
          vec2(.37+.235*sin(phi*4.8),clamp(.57+1.6*h,.602,.998));
        vec3 clouds=texture2D(skyLight,skyUV).rgb;
        if(daylight>.9)clouds=clouds*vec3(.85,.96,1.08);
        else{
          float y=dot(clouds,vec3(.23,.64,.13));
          clouds=vec3(.71,.81,.9)*(.17+.37*pow(max(0.,y-.8),1.53));
        }
        float top=smoothstep(.062,.127,h)*.82;
        c=mix(c,min(clouds,vec3(3.)),top);
        #ifdef FOREST_SUN
        // The break between two rain bands moves through the valley.
        // The disk, paint highlights and shafts share a world direction.
        float angle=length(ray-skySun);
        float glow=exp(-angle*3.4);
        vec3 stormLight=vec3(.93,1.,1.04)*(.48+.48*lum);
        c=mix(c,stormLight,.35+.27*glow);
        float shine=.443*glow+1.62*exp(-angle*11.)+5.25*exp(-angle*45.);
        float sunDisc=1.-smoothstep(.0041,.0059,angle);
        vec3 gold=vec3(1.,.637,.31);
        c=mix(c,c*vec3(1.11,.985,.795),opening);
        c+=opening*(gold*shine+sunDisc*vec3(68.,49.,24.));
        #endif
        if(capture>.5)c=mix(vec3(.026,.023,.019),c,smoothstep(-.04,.08,ray.y));
        gl_FragColor=vec4(c,1.);
        #endif
        #include <colorspace_fragment>
      }
    `,
    side:T.BackSide,depthWrite:false,depthTest:true,toneMapped:false,
  })
  if(w.survey&&!w.alpine)mat.defines.PLATEAU=1
  if(w.forest&&!w.track.layby){
    mat.defines.FOREST_SUN=1
    w.updateSky=()=>{mat.uniforms.opening.value=w.climate.opening||0}
  }
  const sky=new T.Mesh(new T.SphereGeometry(1,32,18),mat)
  sky.layers.enable(reflectionLayer)
  w.captureSky=enabled=>{mat.uniforms.capture.value=enabled?1:0}
  sky.frustumCulled=false;sky.renderOrder=900
  w.group.add(sky)
}
