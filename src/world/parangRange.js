import * as T from 'three'
import {reflectionLayer} from './probe.js'
import {noise} from '../noise.js'
import {weatherField} from './highlands.js'

// Polar extension of the Rânca elevation grid, in quarter metres. Leave
// the terrain inside the driving area at its own scale. The remote ridges
// rise out of the inversion in the distance, with more pronounced relief.
const bearings=896,bands=64,apron=8
export function passRange(data,altitude,mirror=false,local){
  if(data.byteLength!==bearings*(bands+1)*2)throw Error('Missing Parâng skyline')
  const h=new DataView(data)
  // The glass probe renders all six faces at 144 px each. A separate
  // mesh samples the exact same bearings and elevations at that scale.
  const stride=mirror?4:1,columns=bearings/stride,rows=bands/stride
  const steps=apron/stride
  const pos=new Float32Array(columns*(rows+steps+1)*3)
  const faces=new Uint16Array((rows+steps)*columns*6)
  let k=0
  // Far to near at sky depth. Fold the inner edge back into the local
  // survey. A vertical skirt would stretch a single sample all the
  // way from the ridge to the valley, especially in the morning light.
  for(let j=rows;j>=-steps;j--){
    const r=j<0?3700+j*stride*156:3700+15500*(j/rows)**1.39
    for(let i=0;i<columns;i++){
      const a=i*Math.PI*2/columns
      const u=(j+steps)*columns+i,v=(j+steps)*columns+(i+1)%columns
      pos[u*3]=160+Math.sin(a)*r
      pos[u*3+2]=-2360-Math.cos(a)*r
      if(j>=0){
        const y=h.getUint16((j*bearings+i)*stride*2,true)*.25-altitude
        // A little exposed crag at the crests. Vary the length of the
        // spurs so the ridges behind the first one also have a silhouette.
        const x=pos[u*3],z=pos[u*3+2]
        const spur=noise(x*.0014,z*.0014)
        const gullies=noise(x*.0057-.45*spur,z*.0044+.83*spur)
        pos[u*3+1]=y*1.62+72+1710*(1-Math.exp((3700-r)*.00013))
          +218*(spur-.5)+93*(gullies-.5)
      }else{
        const x=pos[u*3],z=pos[u*3+2],f=-j/steps
        const top=pos[(steps*columns+i)*3+1]
        const below=local?local(x,z):top*.69
        const ribs=(noise(.0027*x,.0032*z)-.5)*83
        const blend=1-(1-f)**2
        pos[u*3+1]=top+blend*(below+ribs-top)-917*f**4
      }
      if(j<rows){
        faces[k++]=u;faces[k++]=v;faces[k++]=u+columns
        faces[k++]=v;faces[k++]=v+columns;faces[k++]=u+columns
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(pos,3))
  geo.setIndex(new T.BufferAttribute(faces,1))
  geo.computeVertexNormals()
  return geo
}

export function parangRange(w,uniforms){
  const mat=new T.ShaderMaterial({
    uniforms:{...uniforms,erode:{value:weatherField(w)}},
    side:T.DoubleSide,depthWrite:false,depthTest:true,
    vertexShader:`
      varying vec3 slope,p;
      void main(){
        p=position;
        slope=normal;
        vec4 clip=projectionMatrix*viewMatrix*vec4(position,1.);
        gl_Position=clip.xyww;
      }
    `,
    fragmentShader:`
      uniform vec3 skySun,haze;
      uniform float reflectedAir;
      uniform sampler2D erode;
      varying vec3 slope,p;
      float relief(vec2 band){
        return texture2D(erode,(band+.5)/256.).r;
      }
      void main(){
        vec3 ray=p-cameraPosition;
        float range=length(ray);
        float lift=smoothstep(220.,1190.,p.y);
        vec3 n=normalize(slope);
        // Striations follow the fall of the terrain. Fine channels break
        // up the highlighted shoulders even on the sunward skyline.
        vec2 face=p.xz+vec2(.48,-.29)*p.y;
        float furrow=relief(.0047*face);
        vec2 contour=vec2(dot(p.xz,vec2(.81,.59)),p.y+.15*p.z);
        float bluff=relief(contour*vec2(.017,.006)+furrow*1.7);
        float slate=relief(.058*face+bluff);
        float fold=.36*furrow+.39*bluff+.25*slate;
        float sun=max(0.,dot(n,skySun)+.39*(fold-.49));
        float scatter=pow(max(0.,dot(ray/range,skySun)),8.);
        float fill=.23+.47*n.y+.55*dot(n,vec3(-.52,.23,.74));
        float grain=.53+1.01*fold;
        vec3 peak=vec3(.052,.086,.124)*fill*grain+
            sun*vec3(.578,.376,.187)*(.38+.88*lift)*grain;
        peak+=vec3(.23,.18,.12)*smoothstep(.72,.93,.49*lift+.37*fold+.32*(1.-n.y));
        vec3 air=mix(vec3(.388,.492,.65),vec3(.962,.595,.403),.16+.63*scatter);
        float cover=.62*(1.-smoothstep(-45.,914.,p.y+117.*(furrow-.5)));
        float fog=1.-exp(-.000076*range-cover);
        vec3 ridge=mix(peak,air,fog)+.118*scatter*vec3(1.,.673,.375);
        ridge=mix(ridge,haze,max(reflectedAir,1.-smoothstep(-420.,130.,p.y)));
        gl_FragColor=vec4(ridge,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  for(const mirror of [false,true]){
    const mesh=new T.Mesh(passRange(w.survey.ridges,w.track.startAltitude,mirror,w.survey),mat)
    if(mirror)mesh.layers.set(reflectionLayer)
    mesh.name='Parâng skyline'
    mesh.renderOrder=901
    mesh.frustumCulled=false
    w.group.add(mesh)
  }
}
