import { nfcPoints, type NfcGuide } from './nfc';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BuildResult } from '../keychain/src/model';
export class Viewer {
  private renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  private scene=new T.Scene();
  private camera=new T.PerspectiveCamera(35,1,.1,3000);
  private controls:OrbitControls;
  private model=new T.Group();
  private nfcGuide=new T.Group();
  private grid:T.GridHelper;
  private size=100;
  private first=true;
  private separated=false;
  private flipped=false;
  private height=0;
  constructor(private host:HTMLElement){
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.renderer.setClearColor(0xE7E1DA,0);this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05;
    host.append(this.renderer.domElement);this.renderer.domElement.setAttribute('aria-label','Prévia 3D do chaveiro. Arraste para girar e use a roda para aproximar.');
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.enableDamping=true;this.controls.maxPolarAngle=Math.PI*.49;
    this.scene.add(new T.HemisphereLight(0xffffff,0x686d69,3));
    const key=new T.DirectionalLight(0xffffff,3);key.position.set(-60,160,90);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-180,right:180,top:180,bottom:-180,near:1,far:500});key.shadow.bias=-.0005;this.scene.add(key);
    const floor=new T.Mesh(new T.PlaneGeometry(1500,1500),new T.ShadowMaterial({opacity:.13}));floor.rotation.x=-Math.PI/2;floor.position.y=-.1;floor.receiveShadow=true;this.scene.add(floor);
    this.grid=new T.GridHelper(256,32,0xc5c0b9,0xd5d0c8);this.grid.position.y=-.15;this.scene.add(this.grid);
    this.model.rotation.x=-Math.PI/2;this.scene.add(this.model);this.nfcGuide.rotation.x=-Math.PI/2;this.scene.add(this.nfcGuide);
    new ResizeObserver(()=>this.resize()).observe(host);
    this.renderer.setAnimationLoop(()=>{this.controls.update();this.renderer.render(this.scene,this.camera);});
    this.camera.position.set(45,90,120);this.resize();
  }
  private resize(){const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
  show(result:BuildResult,bed:number){
    if(!result.kit)this.separated=false;
    for(const child of [...this.model.children]){const mesh=child as T.Mesh;mesh.geometry.dispose();(mesh.material as T.Material).dispose();this.model.remove(child);}
    for(const p of result.parts){const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(p.positions,3));geo.setIndex(new T.BufferAttribute(p.indices,1));geo.computeVertexNormals();const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color:p.color,roughness:.5,metalness:.06,flatShading:true}));mesh.castShadow=true;mesh.receiveShadow=true;this.model.add(mesh);}
    const box=new T.Box3().setFromObject(this.model),center=box.getCenter(new T.Vector3());this.model.position.x-=center.x;this.model.position.z-=center.z;
    this.nfcGuide.position.copy(this.model.position);this.nfcGuide.scale.set(this.flipped?-1:1,1,this.flipped?-1:1);this.nfcGuide.position.y+=this.flipped?this.height:0;
    this.height=result.size[2];this.model.children.forEach(m=>m.scale.set(this.flipped?-1:1,1,this.flipped?-1:1));
    this.size=Math.max(result.size[0],result.size[1],45);this.grid.scale.setScalar(bed/256);
    if(this.first){this.fit();this.first=false;}
    this.applySeparation();
  }
  /** Visual aid only: not part of any exported mesh. Coordinates use the design origin. */
  setNfcGuide(g:NfcGuide|null){
    for(const obj of [...this.nfcGuide.children]){
      const mesh=obj as T.Mesh;mesh.geometry.dispose();(mesh.material as T.Material).dispose();this.nfcGuide.remove(obj);
    }
    if(!g)return;
    const color=g.valid===null?0xc78b11:g.valid?0x008fa8:0xe33e35;
    const volume=new T.Mesh(new T.ExtrudeGeometry(new T.Shape(nfcPoints(g).map(([x,y])=>new T.Vector2(x,y))),{depth:g.top-g.bottom,bevelEnabled:false}),new T.MeshBasicMaterial({color,transparent:true,opacity:.22,depthTest:false,depthWrite:false,side:T.DoubleSide}));
    volume.position.z=g.bottom;volume.renderOrder=100;this.nfcGuide.add(volume);
    const ring=(padding:number,dashed:boolean)=>{
      const ps=nfcPoints(g,padding);const points=[...ps,ps[0]].map(([x,y])=>new T.Vector3(x,y,g.top+.03));
      const geo=new T.BufferGeometry().setFromPoints(points);
      const material=dashed?new T.LineDashedMaterial({color,dashSize:1,gapSize:.6,depthTest:false,depthWrite:false}):new T.LineBasicMaterial({color,depthTest:false,depthWrite:false});
      const line=new T.Line(geo,material);line.computeLineDistances();line.renderOrder=101;this.nfcGuide.add(line);
    };
    ring(0,false);ring(g.margin,true);
    const cross=new T.LineSegments(new T.BufferGeometry().setFromPoints([
      new T.Vector3(g.x-1.5,g.y,g.top+.04),new T.Vector3(g.x+1.5,g.y,g.top+.04),
      new T.Vector3(g.x,g.y-1.5,g.top+.04),new T.Vector3(g.x,g.y+1.5,g.top+.04)
    ]),new T.LineBasicMaterial({color,depthTest:false,depthWrite:false}));cross.renderOrder=102;this.nfcGuide.add(cross);
    this.nfcGuide.position.copy(this.model.position);this.nfcGuide.scale.set(this.flipped?-1:1,1,this.flipped?-1:1);this.nfcGuide.position.y+=this.flipped?this.height:0;
  }
  private applySeparation(){this.model.children.forEach((part,i)=>part.position.z=(this.flipped?this.height:0)+(this.separated&&i>0?12:0));}
  /** Vira a prévia (rotação de 180° no eixo Y); não altera o arquivo exportado. */
  setFlip(on:boolean){this.flipped=on;this.model.children.forEach(m=>m.scale.set(on?-1:1,1,on?-1:1));this.applySeparation();this.nfcGuide.scale.set(on?-1:1,1,on?-1:1);this.nfcGuide.position.copy(this.model.position);this.nfcGuide.position.y+=on?this.height:0;}
  toggleAssembly(){this.separated=!this.separated;this.applySeparation();return this.separated;}
  fit(){const distance=this.size/Math.min(this.camera.aspect,1.5)*1.65;this.controls.target.set(0,0,0);this.camera.position.set(distance*.15,distance*.85,distance);this.controls.update();}
  top(){this.controls.target.set(0,0,0);this.camera.position.set(0,this.size*2.2,.01);this.controls.update();}
  toggleGrid(){this.grid.visible=!this.grid.visible;return this.grid.visible;}
  screenshot(){this.renderer.render(this.scene,this.camera);const a=document.createElement('a');a.download='anvil-chaveiro.png';a.href=this.renderer.domElement.toDataURL('image/png');a.click();}
}
