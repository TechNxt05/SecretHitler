/** Photographs finished GLBs. node shot.mjs <models> <out.png> id:clip:view ... */
import http from 'node:http'; import {readFile} from 'node:fs/promises'; import path from 'node:path'; import {chromium} from 'playwright-core'; import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)); const [models,out,...items]=process.argv.slice(2);
const html=`<body style="margin:0;background:#241d18"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module">
import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
const items=${JSON.stringify(items)},W=440,H=600,cols=Math.min(4,items.length),rows=Math.ceil(items.length/cols);
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(W*cols,H*rows);r.shadowMap.enabled=true;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.15;r.setScissorTest(true);document.body.append(r.domElement);
const L=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);const anim=(await L.loadAsync('/m/animations.glb')).animations;
await Promise.all(items.map(async(it,i)=>{const [id,clip,view='full',at='0.3']=it.split(':');const s=new T.Scene();s.background=new T.Color('#2b221c');s.add(new T.HemisphereLight('#9aa4b0','#4a382c',1.5));
const k=new T.DirectionalLight('#ffe2bd',3.4);k.position.set(1.5,2.6,3);k.castShadow=true;k.shadow.normalBias=.02;k.shadow.mapSize.set(2048,2048);Object.assign(k.shadow.camera,{left:-1.5,right:1.5,top:2,bottom:-1.5});s.add(k);const b=new T.DirectionalLight('#ffb066',3);b.position.set(-2.5,2.4,-2.2);s.add(b);
const g=(await L.loadAsync('/m/person-'+id+'.glb')).scene;g.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false}});s.add(g);
if(clip!=='bind'){const m=new T.AnimationMixer(g);const c=anim.find(a=>a.name===clip);m.clipAction(c).play();m.setTime(c.duration*+at)}
const V={full:[[.7,1.3,4.3],[0,.92,0],26],bust:[[.25,1.6,1.9],[0,1.4,0],26],back:[[-1,1.4,-4.2],[0,.92,0],26],side:[[3.6,1.3,1.6],[0,.85,0],26],face:[[.15,1.62,1.2],[0,1.55,0],26],seat:[[1.3,2.1,3.2],[0,.8,.2],26]}[view];
const c=new T.PerspectiveCamera(V[2],W/H,.05,50);c.position.set(...V[0]);c.lookAt(...V[1]);const x=(i%cols)*W,y=(rows-1-Math.floor(i/cols))*H;items[i]=()=>{r.setViewport(x,y,W,H);r.setScissor(x,y,W,H);r.render(s,c)}}));
items.forEach(f=>f());document.title='done'</script>`;
const type={'.js':'text/javascript','.glb':'model/gltf-binary'};
const srv=http.createServer(async(q,a)=>{const u=decodeURIComponent(q.url.split('?')[0]);if(u==='/')return a.setHeader('content-type','text/html').end(html);try{const f=u.startsWith('/m/')?path.join(models,u.slice(3)):path.join(here,u);a.setHeader('content-type',type[path.extname(f)]??'application/octet-stream');a.end(await readFile(f))}catch{a.statusCode=404;a.end()}}).listen(0);
const b=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
try{const cols=Math.min(4,items.length),p=await b.newPage({viewport:{width:440*cols,height:600*Math.ceil(items.length/cols)}});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>m.type()==='error'&&console.log(m.text()));await p.goto('http://localhost:'+srv.address().port);await p.waitForFunction(()=>document.title==='done',null,{timeout:40000});await p.screenshot({path:out})}finally{await b.close();srv.close()}
