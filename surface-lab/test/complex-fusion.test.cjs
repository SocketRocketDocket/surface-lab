const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=n=>fs.readFileSync(path.join(__dirname,'../dist',n+'.js'),'utf8');
const {M,G,C,F,Forms}=vm.runInThisContext(['math','complex','contour','wall','forms','flow','fusion','adaptive','mesh'].map(source).join('\n')+
  ';({M:SurfaceMath,G:SurfaceGeometry,C:SurfaceComplex,F:SurfaceFusion,Forms:SurfaceForms})');
const inspect=s=>require('./mesh-check.cjs')(s,G,M);
const near=(a,b,e=1e-10)=>a.forEach((v,k)=>assert.ok(Math.abs(v-b[k])<e,JSON.stringify(a)+' vs '+JSON.stringify(b)));
function cube(x=0){
  return {vertices:[[x,0,0],[x+2,0,0],[x+2,2,0],[x,2,0],[x,0,2],[x+2,0,2],[x+2,2,2],[x,2,2]],
    faces:[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]]};
}
function merge(a,b){return {vertices:a.vertices.concat(b.vertices),faces:a.faces.concat(b.faces.map(f=>f.map(i=>i+a.vertices.length)))};}
test('complex arithmetic, principal branches, powers and functions match known values',()=>{
  near(C.compile('f(z) = z^2 + 2i')(1,2),[-3,6]);
  near(C.compile('exp(i*pi)')(0,0),[-1,0]);
  near(C.compile('sqrt(-4)')(0,0),[0,2]);
  near(C.compile('log(-1)')(0,0),[0,Math.PI]);
  near(C.compile('sin(i)')(0,0),[0,Math.sinh(1)]);
  near(C.compile('conj(z) + re(z) + i*im(z)')(2,3),[4,0]);
  near(C.compile('1/z')(1,1),[.5,-.5]);
  near(C.compile('z^0 + z^3 + sinc(z)')(0,0),[2,0]);
  near(C.compile('-z^2 + pow(z,2)')(2,3),[0,0]);
  near(C.compile('2^3^2')(0,0),[512,0]);
  near(C.compile('z^(1+i)')(1,0),[1,0]);
  assert.equal(C.arg(C.compile('-z')(0,0)),0,'phase at a zero is neutral, including signed zero');
  for(const input of ['window.alert(1)','z.constructor','sin(z,z)','pow(z)','z = 2','z; 2'])assert.throws(()=>C.compile(input));
});
test('complex height choices keep the domain and expose phase without changing print geometry',()=>{
  const spec={shape:'complex',formula:'z',domain:[1,3,1,3]};
  for(const [component,height] of [['magnitude',Math.sqrt(2)],['real',1],['imaginary',1],['phase',Math.PI/4],['logmagnitude',Math.log1p(Math.sqrt(2))]]){
    const m=G.sample({...spec,component},16);near(m.vertices[0],[1,1,height]);assert.equal(m.phases[0],Math.PI/4);
    inspect(G.solid(m,30,8,1,'base'));inspect(G.solid(m,30,8,.4,'shell'));
  }
  assert.throws(()=>G.sample({...spec,formula:'1/z',domain:[-1,1,-1,1]},16),/singularities/);
  assert.throws(()=>G.sample({...spec,component:'invalid'},16),/Choose magnitude/);
});
test('all complex presets export watertight bases and thin shells',()=>{
  for(const p of M.presets.filter(p=>p.shape==='complex')){
    const m=G.sample(p,64);inspect(G.solid(m,100,p.relief,2,'base'));
    // Principal-root cusp needs a small wall, or the fusion option.
    inspect(G.solid(m,100,p.relief,.1,'shell'));
  }
});
test('fusion unions overlapping solids instead of cancelling or retaining internal walls',()=>{
  const source=merge(cube(),cube(1)),before=JSON.stringify(source),f=F.union(source,.15),check=inspect(f);
  assert.equal(f.fusion.components,1);assert.ok(Math.abs(check.volume-12)<.35,check.volume);
  assert.equal(JSON.stringify(source),before);
  const coincident=F.union(merge(cube(),cube()),.15);assert.ok(Math.abs(inspect(coincident).volume-8)<.3);
  const separate=F.union(merge(cube(),cube(4)),.2);inspect(separate);assert.equal(separate.fusion.components,2);
});
test('fusion joins crossing thickened sheets without offset fold failures',()=>{
  const vertices=[[-2,-2,0],[2,-2,0],[2,2,0],[-2,2,0],[0,-2,-2],[0,2,-2],[0,2,2],[0,-2,2]];
  const m={vertices,faces:[[0,1,2],[0,2,3],[4,5,6],[4,6,7]]},s=F.shell(m,vertices,.6,.15);
  inspect(s);assert.equal(s.fusion.components,1);
});
test('crossing solid and hollow tubes fuse with a closed float32 boundary',()=>{
  const paths=[{points:[[-1,0,0],[1,0,0]],closed:false},{points:[[0,-1,0],[0,1,0]],closed:false}];
  const m=Forms.samplePaths({shape:'streamline',tubeSides:24},paths,32);
  for(const construction of ['base','shell']){
    const result=G.solid(m,16,16,.6,construction,{tubeRadius:1.5,fuse:true,fusionCell:.25});
    inspect(result);assert.equal(result.fusion.components,construction==='base'?1:2,'hollow crossing encloses the common bore as a cavity');
  }
  const line=G.sample({shape:'curve',formula:'(0,0,t)',domain:[0,1]},32);
  const ordinary=inspect(G.solid(line,10,10,.6,'shell',{tubeRadius:2}));
  const hollow=inspect(G.solid(line,10,10,.6,'shell',{tubeRadius:2,fuse:true,fusionCell:.2}));
  assert.ok(Math.abs(hollow.volume/ordinary.volume-1)<.08,'fusion must keep the bore');
});
test('fusion and adaptive meshing compose and keep separate cache entries',()=>{
  const m=G.sample({shape:'complex',formula:'z^2',component:'real',domain:[-1,1,-1,1]},16);
  const settings={fuse:true,fusionCell:.3,meshing:'adaptive',tolerance:.08};
  const fused=G.solid(m,12,3,1.2,'shell',settings);inspect(fused);assert.ok(fused.fusion);assert.ok(fused.adaptive.after<fused.adaptive.before);
  const plain=G.solid(m,12,3,1.2,'shell',{...settings,fuse:false});assert.ok(!plain.fusion);inspect(plain);
  const finer=G.solid(m,12,3,1.2,'shell',{...settings,fusionCell:.2});assert.equal(finer.fusion.cellSize,.2);inspect(finer);
});
test('fusion rejects invalid detail and resource budgets instead of silently losing material',()=>{
  assert.throws(()=>F.union(cube(),0),/cell size/);assert.throws(()=>F.union(cube(),.0001),/cell size/);
  assert.throws(()=>F.union(merge(cube(),cube(1000)),.02),/too many cells/);
  assert.throws(()=>F.shell(cube(),cube().vertices,.2,.5),/half the wall/);
  const m=G.sample({shape:'curve',formula:'(0,0,t)',domain:[0,1]},32);
  assert.throws(()=>G.solid(m,100,30,.2,'shell',{fuse:true,fusionCell:1,tubeRadius:2}),/cell size/);
});
test('sparse fusion preserves remote boundaries without capping its narrow distance band',()=>{
  const far=cube();far.vertices=far.vertices.map(p=>p.map(v=>v+90));
  const fused=F.union(merge(cube(),far),.15),check=inspect(fused);
  assert.equal(fused.fusion.sparse,true);assert.equal(fused.fusion.components,2);
  assert.ok(Math.abs(check.volume-16)<.6,check.volume);
  const sheet={vertices:[[0,0,0],[2,0,0],[2,2,0],[0,2,0]],faces:[[0,1,2],[0,2,3]]};
  const remote={vertices:sheet.vertices.map(p=>p.map(v=>v+90)),faces:sheet.faces};
  const merged=merge(sheet,remote),shell=F.shell(merged,merged.vertices,.6,.15);
  inspect(shell);assert.equal(shell.fusion.sparse,true);assert.equal(shell.fusion.components,2);
});
test('a self-crossing curve becomes one fused printable boundary',()=>{
  const m=G.sample({shape:'curve',formula:'(sin(t),sin(2*t),0)',domain:[0,2*Math.PI]},192);
  const s=G.solid(m,20,20,1,'base',{tubeRadius:.6,fuse:true,fusionCell:.2});
  inspect(s);assert.equal(s.fusion.components,1);
});
