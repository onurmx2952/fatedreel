import * as THREE from './vendor/three.module.js';

// A virtual sea scene driven by SITL pose. It is not imagery of the real coast.
export class OceanCamera {
  constructor(host,status) {
    this.host=host;this.status=status;this.pose=null;this.lastPose=0;this.lastFrame=0;this.view='bow';this.time=0;
    this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.12;
    host.prepend(this.renderer.domElement);this.renderer.domElement.setAttribute('aria-label','SITL konum ve yönüne bağlı üç boyutlu sanal kamera');
    this.scene=new THREE.Scene();this.scene.fog=new THREE.FogExp2(0xa8c6d3,.0011);
    this.camera=new THREE.PerspectiveCamera(72,1,.035,5500);
    this.scene.add(new THREE.HemisphereLight(0xd9edff,0x234d58,2.2));
    const sunlight=new THREE.DirectionalLight(0xffe7bf,3);sunlight.position.set(-130,85,-180);this.scene.add(sunlight);
    const sky=new THREE.Mesh(new THREE.SphereGeometry(4800,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,
      vertexShader:`varying vec3 vWorld;void main(){vWorld=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec3 vWorld;void main(){vec3 d=normalize(vWorld);float h=max(d.y,0.);vec3 col=mix(vec3(.73,.84,.87),vec3(.16,.39,.64),pow(h,.48));vec3 sun=normalize(vec3(-.5,.30,-.8));float glow=pow(max(dot(d,sun),0.),60.);float disc=smoothstep(.99965,.99985,dot(d,sun));col+=vec3(1.,.74,.35)*glow*.24+vec3(1.,.91,.72)*disc*2.;gl_FragColor=vec4(col,1.);}`
    }));this.scene.add(sky);
    this.waterMaterial=new THREE.ShaderMaterial({uniforms:{uTime:{value:0},uEye:{value:new THREE.Vector3()},uOffset:{value:new THREE.Vector2()}},
      vertexShader:`uniform float uTime;uniform vec2 uOffset;varying vec3 vWorld;varying vec3 vNormal;varying float vHeight;
        void main(){vec3 p=position;vec2 q=p.xz+uOffset;float t=uTime;float a=q.x*.31+q.y*.15-t*1.5;float b=q.x*-.57+q.y*.33-t*1.9;float c=q.x*1.7+q.y*.9-t*2.8;
        p.y=.045*sin(a)+.022*sin(b)+.008*sin(c);float dx=.045*.31*cos(a)-.022*.57*cos(b)+.008*1.7*cos(c);float dz=.045*.15*cos(a)+.022*.33*cos(b)+.008*.9*cos(c);vNormal=normalize(vec3(-dx,1.,-dz));vWorld=(modelMatrix*vec4(p,1.)).xyz;vHeight=p.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader:`uniform vec3 uEye;uniform float uTime;varying vec3 vWorld;varying vec3 vNormal;varying float vHeight;
        void main(){vec3 view=normalize(uEye-vWorld);vec3 n=normalize(vNormal);float fres=pow(1.-max(dot(view,n),0.),4.);vec3 deep=vec3(.012,.115,.15);vec3 shallow=vec3(.025,.24,.28);vec3 col=mix(deep,shallow,.4+vHeight*3.);col=mix(col,vec3(.53,.72,.8),fres*.78);vec3 sun=normalize(vec3(-.5,.30,-.8));float spec=pow(max(dot(reflect(-sun,n),view),0.),180.);col+=vec3(1.,.82,.52)*spec*1.3;float farFog=1.-exp(-length(vWorld.xz-uEye.xz)*.0012);col=mix(col,vec3(.63,.77,.82),farFog);gl_FragColor=vec4(col,1.);}`});
    const waterGeometry=new THREE.PlaneGeometry(7000,7000,240,240);waterGeometry.rotateX(-Math.PI/2);
    // Dense near-field patch resolves small waves. Far plane carries the horizon.
    this.sea=new THREE.Mesh(waterGeometry,this.waterMaterial);this.scene.add(this.sea);
    const nearGeometry=new THREE.PlaneGeometry(80,80,150,150);nearGeometry.rotateX(-Math.PI/2);
    this.nearSea=new THREE.Mesh(nearGeometry,this.waterMaterial);this.nearSea.position.y=.001;this.scene.add(this.nearSea);
    this.boat=new THREE.Group();this.scene.add(this.boat);
    const hull=new THREE.Mesh(new THREE.SphereGeometry(1,32,16),new THREE.MeshStandardMaterial({color:0xebe8df,roughness:.35,metalness:.12}));
    hull.scale.set(.16,.085,.245);hull.position.y=.04;this.boat.add(hull);
    const panel=new THREE.Mesh(new THREE.BoxGeometry(.205,.008,.25),new THREE.MeshStandardMaterial({color:0x142c49,roughness:.28,metalness:.48}));panel.position.set(0,.119,.015);this.boat.add(panel);
    for(let x=-.08;x<=.081;x+=.04){const strip=new THREE.Mesh(new THREE.BoxGeometry(.0015,.001,.24),new THREE.MeshBasicMaterial({color:0x7b9aa9}));strip.position.set(x,.124,.015);this.boat.add(strip);}
    const lens=new THREE.Mesh(new THREE.CylinderGeometry(.017,.017,.025,12),new THREE.MeshStandardMaterial({color:0x17262d}));lens.rotation.x=Math.PI/2;lens.position.set(0,.12,-.185);this.boat.add(lens);
    this.buoys=[];
    for(const [east,north,color] of [[0,30,0xff704a],[24,70,0xffca48],[-18,115,0x91e09d],[65,180,0xff704a]]){
      const buoy=new THREE.Group();buoy.position.set(east,0,-north);
      const base=new THREE.Mesh(new THREE.CylinderGeometry(.22,.34,.38,14),new THREE.MeshStandardMaterial({color,roughness:.5}));base.position.y=.18;buoy.add(base);
      const mast=new THREE.Mesh(new THREE.CylinderGeometry(.028,.028,.9,8),new THREE.MeshStandardMaterial({color:0xe4e9e6}));mast.position.y=.75;buoy.add(mast);
      const flag=new THREE.Mesh(new THREE.SphereGeometry(.10,12,8),new THREE.MeshStandardMaterial({color}));flag.position.y=1.22;buoy.add(flag);
      this.scene.add(buoy);this.buoys.push({object:buoy,east,north});
    }
    this.targetBuoy=new THREE.Mesh(new THREE.ConeGeometry(.38,1.1,16),new THREE.MeshStandardMaterial({color:0xb7ff3c,emissive:0x284500}));this.targetBuoy.visible=false;this.scene.add(this.targetBuoy);
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(host);
    this.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();this.status.textContent='3B görüntü durdu. Sayfayı yenile.';});
    this.renderer.setAnimationLoop(()=>this.frame());this.resize();
  }
  resize(){const w=this.host.clientWidth,h=this.host.clientHeight;if(w<1||h<1)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
  update(state){this.pose=state;this.lastPose=performance.now();}
  disconnect(){this.lastPose=0;}
  setView(view){this.view=view;}
  frame(){
    const now=performance.now(),s=this.pose;
    if(!s||!s.ready||!this.lastPose||now-this.lastPose>3500){this.status.textContent='SITL görüntüsü bekleniyor';return;}
    const fps=s.network?.camera_fps??15;
    if(fps===0||s.attitude_age>3){this.status.textContent=fps===0?'4G görüntüsü kesildi · son kare':'Kamera yön verisi güncel değil';return;}
    if(this.host.clientWidth===0||now-this.lastFrame<1000/fps)return;
    this.lastFrame=now;this.time=now/1000;
    const home=s.home||[s.lat,s.lon];const north=(s.lat-home[0])*111320,east=(s.lon-home[1])*111320*Math.cos(home[0]*Math.PI/180);
    const heading=(s.yaw??(s.heading||0)*Math.PI/180);
    this.boat.position.set(east,.025, -north);this.boat.rotation.set(s.pitch||0,-heading,-(s.roll||0),'YXZ');
    const direction=new THREE.Vector3(0,0,-1).applyQuaternion(this.boat.quaternion);
    if(this.view==='chase'){
      const offset=new THREE.Vector3(0,1.1,1.7).applyAxisAngle(new THREE.Vector3(0,1,0),-heading);
      this.camera.position.copy(this.boat.position).add(offset);this.camera.up.set(0,1,0);this.camera.lookAt(this.boat.position.clone().add(direction.multiplyScalar(2)));
    }else{
      this.camera.position.copy(this.boat.localToWorld(new THREE.Vector3(0,.20,-.21)));
      this.camera.quaternion.copy(this.boat.quaternion);this.camera.rotateX(-.035);
    }
    // Camera and world share a fixed local tangent plane so buoys move correctly with GPS translation.
    this.sea.position.x=east;this.sea.position.z=-north;this.nearSea.position.x=east;this.nearSea.position.z=-north;
    this.waterMaterial.uniforms.uTime.value=this.time;
    this.waterMaterial.uniforms.uOffset.value.set(east,-north);
    this.waterMaterial.uniforms.uEye.value.copy(this.camera.position);
    const initialHeading=(s.home_heading||0)*Math.PI/180;
    for(const buoy of this.buoys){buoy.object.position.set(buoy.east*Math.cos(initialHeading)+buoy.north*Math.sin(initialHeading),.04*Math.sin(this.time*1.5+buoy.east),-(buoy.north*Math.cos(initialHeading)-buoy.east*Math.sin(initialHeading)));buoy.object.rotation.z=.025*Math.sin(this.time+buoy.north);}
    if(s.target){this.targetBuoy.position.set((s.target[1]-home[1])*111320*Math.cos(home[0]*Math.PI/180),.55,-(s.target[0]-home[0])*111320);this.targetBuoy.visible=true;}
    this.status.textContent=`${this.view==='bow'?'Ön kamera':'Takip kamerası'} · en fazla ${fps} kare/sn · ${Math.round(s.heading||0)}°`;
    this.renderer.render(this.scene,this.camera);
  }
}
