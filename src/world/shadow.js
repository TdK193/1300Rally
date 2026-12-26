import {shadeHorizon} from './horizon.js'

// Convert normalised depth separation into a footprint on the atlas.
// This also works for the cabinet-sized shadow camera inside the car.
export function setSunDisc(sun,spread=.006){
  const {shadow}=sun,{camera}=shadow
  shadow.radius=spread*(camera.far-camera.near)*shadow.mapSize.x/(camera.right-camera.left)
}

// Stable receiver-plane filtering. Compare each sample with the depth
// of the *same surface at the texel centre* instead of the centre pixel.
// This matters on shallow roads, roofs and bonnet vents at low sun.
// Evaluate the near and far kernels from the same sixteen depth taps.
const disc=/*glsl*/`
  float filterSun(sampler2D atlas,vec2 size,float strength,float bias,float radius,vec4 coord){
    vec3 p=coord.xyz/coord.w;
    vec2 grid=p.xy*size-.5;
    vec3 q=vec3(grid,p.z);
    vec3 a=dFdx(q),b=dFdy(q);
    float det=a.x*b.y-a.y*b.x;
    vec2 slope=vec2(a.z*b.y-a.y*b.z,a.x*b.z-a.z*b.x);
    slope*=abs(det)>.0000001?1./det:0.;
    slope=clamp(slope,vec2(-.0025),vec2(.0025));
    if(strength<.001||any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
    vec2 base=floor(grid);
    vec2 covered=vec2(.0),sum=vec2(.0);
    float distanceSum=0.;
    for(int j=-1;j<=2;j++)for(int i=-1;i<=2;i++){
      vec2 tap=base+vec2(float(i),float(j));
      vec2 d=tap-grid;
      float depth=unpackRGBAToDepth(textureLod(atlas,(tap+.5)/size,0.));
      float gap=p.z+bias+dot(d,slope)-depth;
      float behind=smoothstep(.0,.000003+abs(bias)*.64,gap);
      vec2 w=max(vec2(.0),1.-dot(d,d)*vec2(.52,.25));
      w*=w;
      sum+=w;
      covered+=behind*w;
      distanceSum+=w.y*max(gap,0.);
    }
    float diameter=radius*distanceSum/max(.001,covered.y);
    vec2 masks=covered/sum;
    float shade=mix(masks.x,masks.y,smoothstep(.025,.88,diameter));
    return 1.-strength*shade;
  }
`

// The directional atlas shifts in steps of at most 5% of its width.
// The outer 6% must be completely clear so no point can jump from lit
// to shaded when the next grid is installed. The baked canopy takes over.
const transition=/*glsl*/`
    #define STAGE_SHADOW
    uniform vec2 shadowCentre;
    float nearShade(vec4 coord){
      vec2 distanceToCentre=abs(coord.xy/coord.w-shadowCentre);
      return 1.-smoothstep(.286,.44,max(distanceToCentre.x,distanceToCentre.y));
    }
    float stageSun(sampler2D atlas,vec2 size,float strength,float bias,float radius,vec4 coord){
      float close=nearShade(coord);
      float light=filterSun(atlas,size,strength*close,bias,radius,coord);
      #ifdef WIDE_SHADOW
        // Blend coverage instead of multiplying the two partial shadows.
        // An opaque fence stays opaque while it crosses the overlap.
        if(close<.999)light-=.97*(1.-close)*roadOcclusion(cameraPosition-vViewPosition*mat3(viewMatrix));
      #endif
      return max(.0,light);
    }
    #define getShadow stageSun
`

export function softSun(shader,tracking=false){
  if(shader.fragmentShader.includes('#define getShadow '))return
  shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',`
    #include <shadowmap_pars_fragment>
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      ${disc}
      ${tracking?transition:'#define getShadow filterSun'}
    #endif
  `)
}

export function shadeWindow(shader,w){
  if(w.track?.layby)return softSun(shader)
  if(!w.shadowCentre||shader.uniforms.shadowCentre)return
  shader.uniforms.shadowCentre={value:w.shadowCentre}
  shadeHorizon(shader,w)
  softSun(shader,true)
}
