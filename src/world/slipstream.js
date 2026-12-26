import {Vector3,Vector4} from 'three'
import {smooth} from '../surface.js'

// Each moving body leaves a short pair of vortices. Work in metres and
// seconds behind the passing body. A single pose then describes both the
// bow wave in front and the delayed recoil without frame histories or
// screen-space movement. The main and reflection cameras see the same field.
export class Slipstream{
  constructor(climate){
    this.wind=climate.wind??0
    this.velocity=new Vector3()
    const slots=()=>Array.from({length:6},()=>new Vector4())
    this.uniforms={
      wakeCount:{value:0},wakeBody:{value:slots()},wakeFlow:{value:slots()},
      windPhase:{value:0},windForce:{value:this.wind}
    }
  }
  write(root,vehicle,strength=1){
    const u=this.uniforms
    if(!vehicle||!strength||u.wakeCount.value===6)return
    const velocity=this.velocity
    if(vehicle.excursion)velocity.copy(vehicle.excursion.velocity)
    else velocity.set(vehicle.v,0,-vehicle.u).applyQuaternion(root.quaternion)
    const speed=Math.hypot(velocity.x,velocity.z)
    if(!(speed>2.6))return
    const force=(.23*smooth(2.6,9,speed)+.77*smooth(5,27,speed))*strength
    const i=u.wakeCount.value++,p=root.position
    u.wakeBody.value[i].set(p.x,p.y+(vehicle.excursion?0:vehicle.heave||0)+.65,p.z,force)
    u.wakeFlow.value[i].set(velocity.x/speed,velocity.z/speed,1/speed,Math.min(23,2.1+.77*speed))
  }
  update(climate,view,root,vehicle,pack){
    const u=this.uniforms
    const clock=view.rainClock??0
    u.windPhase.value=climate.dynamic?climate.drift+(clock-view.time)*this.wind:clock*this.wind
    u.windForce.value=climate.wind
    u.wakeCount.value=0
    this.write(root,vehicle)
    if(pack)for(let i=0;i<pack.rivals.length;i++){
      const e=pack.race.entries[i+1],mesh=pack.rivals[i].root
      if(mesh.visible)this.write(mesh,e.vehicle,e.outAt===null?1:1-smooth(.12,1.1,pack.race.time-e.outAt))
    }
  }
}

export const gustField=/*glsl*/`
uniform int wakeCount;
uniform vec4 wakeBody[6],wakeFlow[6];
uniform float windPhase,windForce;
vec2 passingWind(vec3 point){
  vec2 push=vec2(0.);
  for(int j=0;j<wakeCount;j++){
    vec3 r=point-wakeBody[j].xyz;
    if(dot(r,r)>625.||abs(r.y)>4.4)continue;
    vec2 dir=wakeFlow[j].xy,side=vec2(-dir.y,dir.x);
    float back=-dot(r.xz,dir);
    float reach=wakeFlow[j].w;
    if(back < -4.||back>=reach)continue;
    float x=dot(side,r.xz);
    float age=max(0.,back-1.6)*wakeFlow[j].z;
    float span=3.78+min(1.7,age*3.1);
    float mask=(1.-smoothstep(.82,span,abs(x)))*(1.-smoothstep(1.2,4.35,abs(r.y)));
    mask*=smoothstep(-4.,-1.,back)*(1.-smoothstep(2.,reach,back));
    float curl=cos(11.9*age+.25*abs(x));
    float bow=1.-smoothstep(-1.5,2.4,back);
    float lateral=clamp(x*1.52,-1.,1.)*(.46*bow+.85*curl);
    push+=(side*lateral+dir*(.26+.57*bow+.33*sin(15.*age)))*mask*wakeBody[j].w;
  }
  return push*inversesqrt(1.+dot(push,push));
}
// Back to the local axes of the arbitrarily rotated, non-uniformly
// scaled plant instance, without rotating the base or detaching its roots.
vec2 windLocal(vec2 push){
  vec3 right=instanceMatrix[0].xyz,along=instanceMatrix[2].xyz;
  return vec2(dot(right.xz,push),dot(along.xz,push))/max(vec2(.001),vec2(dot(right,right),dot(along,along)));
}
`

export function bendShoots(shader,w){
  Object.assign(shader.uniforms,w.wake.uniforms)
  shader.vertexShader=gustField+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    if(position.y>.01){
      vec3 anchor=instanceMatrix[3].xyz;
      float h=length(instanceMatrix[1].xyz);
      float k=.32*windPhase+dot(anchor.xz,vec2(.71,.34));
      vec2 bend=vec2(.043,.013)*sin(k)*min(1.65,.42+.21*windForce);
      if(wakeCount>0)bend+=passingWind(anchor)*.72;
      float stiffness=smoothstep(.01,.83,position.y);
      transformed.xz+=windLocal(bend)*h*position.y*stiffness;
      transformed.y*=1.-stiffness*.56*dot(bend,bend);
    }
  `)
}
