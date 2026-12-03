const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../dist',name+'.js'),'utf8');
const {M,G,A}=vm.runInThisContext(['math','contour','wall','forms','adaptive','mesh'].map(read).join('\n')+
  ';({M:SurfaceMath,G:SurfaceGeometry,A:SurfaceAdaptive})');
const inspect=s=>require('./mesh-check.cjs')(s,G,M);
const preset=id=>M.presets.find(p=>p.id===id);
const settings={meshing:'adaptive',tolerance:.1};
function topology(m){
  const used=new Set(),edges=new Set(),parent=m.vertices.map((_,i)=>i);
  const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
  for(const f of m.faces)for(let k=0;k<3;k++){
    const a=f[k],b=f[(k+1)%3];used.add(a);edges.add(Math.min(a,b)+','+Math.max(a,b));parent[root(a)]=root(b);
  }
  return {euler:used.size-edges.size+m.faces.length,components:new Set([...used].map(root)).size};
}
test('flat areas shrink substantially without changing dimensions or the original mesh',()=>{
  const p=preset('plane'),m=G.sample(p,64),original=G.solid(m,100,p.relief,2);
  const originalJson=JSON.stringify(original),before=inspect(original),after=G.solid(m,100,p.relief,2,'base',settings);
  const checked=inspect(after);
  assert.ok(after.faces.length<original.faces.length*.2);
  assert.deepEqual(checked.span,before.span);
  assert.ok(Math.abs(checked.volume/before.volume-1)<1e-6);
  assert.equal(JSON.stringify(original),originalJson);
  assert.ok(G.binarySTL(after,'a').byteLength<G.binarySTL(original,'a').byteLength*.2);
});
test('all six modes preserve closed STL edges, components and genus in both constructions',()=>{
  for(const id of ['saddle','torus','sphere','gyroid','petal-globe','rippled-bowl','trefoil-curve']){
    const p=preset(id),m=G.sample(p,p.shape==='implicit'?24:p.shape==='curve'?192:48);
    for(const style of ['base','shell']){
      const before=G.solid(m,100,p.relief,1,style),after=G.solid(m,100,p.relief,1,style,settings);
      const a=inspect(before),b=inspect(after);
      assert.deepEqual(topology(after),topology(before),id+' topology');
      assert.deepEqual(b.span,a.span,id+' bounding box');
      assert.ok(after.faces.length<before.faces.length,id+' triangle reduction');
      assert.ok(Math.abs(b.volume/a.volume-1)<.02,id+' volume');
    }
  }
});
test('lower tolerance retains more sphere detail and respects the size of the sampled surface',()=>{
  const p=preset('sphere'),m=G.sample(p,32),raw=G.solid(m,100,100,2);
  const fine=A.reduce(raw,.025),coarse=A.reduce(raw,.25);
  assert.ok(fine.faces.length>coarse.faces.length);
  // Point-to-triangle sampling checks geometric deviation, independently of
  // the quadric metric used by the reducer.
  function distance(p,[a,b,c]){
    const sub=(a,b)=>a.map((v,k)=>v-b[k]),dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0);
    const ab=sub(b,a),ac=sub(c,a),n=M.cross(ab,ac),nn=dot(n,n),ap=sub(p,a);
    const signed=dot(ap,n),projected=p.map((v,k)=>v-n[k]*signed/nn),d=sub(projected,a);
    const aa=dot(ab,ab),bb=dot(ac,ac),cc=dot(ab,ac),den=aa*bb-cc*cc;
    const u=(bb*dot(d,ab)-cc*dot(d,ac))/den,v=(aa*dot(d,ac)-cc*dot(d,ab))/den;
    if(u>=0&&v>=0&&u+v<=1)return Math.abs(signed)/Math.sqrt(nn);
    return Math.min(...[[a,b],[b,c],[c,a]].map(([a,b])=>{
      const e=sub(b,a),t=Math.max(0,Math.min(1,dot(sub(p,a),e)/dot(e,e)));
      return Math.hypot(...p.map((v,k)=>v-a[k]-t*e[k]));
    }));
  }
  const tris=coarse.faces.map(f=>f.map(i=>coarse.vertices[i]));
  let worst=0;
  for(let i=0;i<raw.vertices.length;i+=47){
    let nearest=Infinity;for(const tri of tris)nearest=Math.min(nearest,distance(raw.vertices[i],tri));
    worst=Math.max(worst,nearest);
  }
  assert.ok(worst<.25,'sampled geometric deviation '+worst);
});
test('a localized bump receives more triangles than the surrounding flat area',()=>{
  const p={formula:'exp(-8*(x^2+y^2))',domain:[-2,2,-2,2]},m=G.sample(p,64);
  const raw={vertices:m.vertices.map(G.transform(m,100,20)),faces:m.faces},reduced=A.reduce(raw,.1);
  let curved=0,flat=0;
  for(const face of reduced.faces){
    const center=[0,1].map(k=>face.reduce((s,i)=>s+reduced.vertices[i][k],0)/3),r=Math.hypot(...center);
    if(r<20)curved++;if(r>35)flat++;
  }
  const curvedDensity=curved/(Math.PI*20**2),flatDensity=flat/(10000-Math.PI*35**2);
  assert.ok(curvedDensity>flatDensity*3,'curvature receives more detail');
});
test('thin shells use a tighter budget and hollow tubes retain both walls',()=>{
  const m=G.sample({shape:'curve',formula:'(0,0,t)',domain:[0,1]},96);
  const reduced=G.solid(m,100,100,.4,'shell',{meshing:'adaptive',tolerance:5,tubeRadius:3});
  assert.equal(reduced.adaptive.tolerance,.04);assert.equal(reduced.adaptive.requestedTolerance,5);
  const checked=inspect(reduced),raw=inspect(G.solid(m,100,100,.4,'shell',{tubeRadius:3}));
  assert.deepEqual(checked.span,raw.span);
  assert.ok(Math.abs(checked.volume/raw.volume-1)<.01);
});
test('adaptive caching respects changed dimensions and leaves Uniform byte-for-byte unchanged',()=>{
  const p=preset('saddle'),m=G.sample(p,32);
  const raw=Buffer.from(G.binarySTL(G.solid(m,100,58,2),'saddle'));
  const first=G.solid(m,100,58,2,'base',settings);
  assert.equal(G.solid(m,100,58,2,'base',settings),first);
  const larger=G.solid(m,200,58,2,'base',settings);
  assert.notEqual(larger,first);assert.equal(inspect(larger).span[0],200);
  assert.ok(raw.equals(Buffer.from(G.binarySTL(G.solid(m,100,58,2),'saddle'))));
});
test('a fused Klein bottle retains its welded crossing and closed wall',()=>{
  const m=G.sample(preset('klein'),24),raw=G.solid(m,30,18,3);
  const reduced=G.solid(m,30,18,3,'base',settings);
  inspect(reduced);assert.deepEqual(topology(reduced),topology(raw));
  assert.ok(reduced.faces.length<raw.faces.length*.4);
});
test('bad tolerance and excessive starting meshes fail with actionable errors',()=>{
  const p=preset('plane'),m=G.sample(p,16),raw=G.solid(m,100,p.relief,2);
  for(const tolerance of [0,-1,NaN,Infinity,6])
    assert.throws(()=>G.solid(m,100,p.relief,2,'base',{meshing:'adaptive',tolerance}),/tolerance/);
  assert.throws(()=>A.reduce({vertices:[],faces:new Array(500001)},.1),/500,000/);
  const corrupt={vertices:[[0,0,0],[0,0,0],[1,0,0]],faces:[[0,1,2]]};
  assert.throws(()=>A.reduce(corrupt,.1),/collapsed triangle/);
  assert.ok(raw.faces.length>0);
});
