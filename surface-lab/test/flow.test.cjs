const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=n=>fs.readFileSync(path.join(__dirname,'../dist',n+'.js'),'utf8');
const {M,G,F}=vm.runInThisContext(['math','contour','wall','forms','flow','adaptive','mesh'].map(source).join('\n')+
  ';({M:SurfaceMath,G:SurfaceGeometry,F:SurfaceFlow})');
const inspect=s=>require('./mesh-check.cjs')(s,G,M),tau=2*Math.PI;
const close=(actual,expected,tol=1e-7)=>actual.forEach((v,k)=>assert.ok(Math.abs(v-expected[k])<tol,v+' versus '+expected[k]));
const field=source=>M.compileParametric(source,['x','y','z','t']);
test('time-dependent tuples preserve all four variables through helpers, functions and conditions',()=>{
  close(field('a = x+y+z+t\n(a, sin(t), if(t>2,z,x))')(1,2,3,4),[10,Math.sin(4),3]);
  close(field('(max(t,z), x*t+y/z, t>0 ? z+t : y)')(2,6,3,4),[4,10,7]);
  close(M.compileParametric('(u+v,sin(v),u*v)')(2,3),[5,Math.sin(3),6]);
});
test('adaptive ODE solver agrees with analytic harmonic and time-driven solutions',()=>{
  const circle=F.integrate(field('(-y,x,0.25)'),[1,0,0],{end:tau,steps:64,tolerance:1e-8});
  close(circle.endState,[1,0,tau/4]);
  const driven=F.integrate(field('(t,x,sin(t))'),[0,0,0],{end:2,steps:32,tolerance:1e-8});
  close(driven.endState,[2,4/3,1-Math.cos(2)]);
  const shifted=F.integrate(field('(t,0,0)'),[0,0,0],{start:2,end:3,steps:32});
  close(shifted.endState,[2.5,0,0]);
  const loop=G.sample({shape:'ode',formula:'(-y,x,0)',domain:[0,tau],seeds:'1,0,0'},256);
  assert.equal(loop.paths[0].closed,true);inspect(G.solid(loop,100,100,.2,'shell'));
});
test('tighter solver accuracy reduces error on a rapidly growing solution',()=>{
  const fn=field('(10*x,0,0)'),seed=[1,0,0];
  const a=F.integrate(fn,seed,{end:1,steps:8,tolerance:1e-4});
  const b=F.integrate(fn,seed,{end:1,steps:8,tolerance:1e-8});
  assert.ok(Math.abs(b.endState[0]-Math.exp(10))<Math.abs(a.endState[0]-Math.exp(10))/20);
  assert.ok(b.steps>a.steps);
});
test('cylindrical graphs preserve proportions, weld full seams, and thicken partial sweeps',()=>{
  const spec={shape:'cylindrical',formula:'r(theta,z) = 2',domain:[0,4,0,tau]};
  const m=G.sample(spec,64),filled=inspect(G.solid(m,100,30,2,'base'));
  assert.deepEqual(filled.span,[100,100,100]);
  assert.ok(Math.abs(filled.volume/(Math.PI*50**2*100)-1)<.003);
  inspect(G.solid(m,100,30,2,'shell',{meshing:'adaptive',tolerance:.1}));
  const partial=G.sample({...spec,formula:'1+0.2*cos(3*theta)+0.1*z',domain:[0,2,0,Math.PI]},48);
  inspect(G.solid(partial,100,30,2,'shell'));
  assert.throws(()=>G.solid(partial,100,30,2,'base'),/partial/);
  assert.throws(()=>G.sample({...spec,formula:'-1'},32),/positive/);
  assert.throws(()=>G.sample({...spec,formula:'1+theta/10'},32),/full azimuth/);
});
test('streamline direction, bounds and geometry are independent of field speed',()=>{
  const spec={shape:'streamline',domain:[-1,1,-1,1,-1,1],seeds:'0,0,0',traceLength:4,tubeRadius:.5};
  for(const direction of ['forward','backward','both']){
    const a=G.sample({...spec,formula:'(1,0,0)',direction},64);
    const b=G.sample({...spec,formula:'(25,0,0)',direction},64);
    assert.deepEqual(a.paths[0].points,b.paths[0].points);
    const points=a.paths[0].points;
    close(points[0],direction==='both'?[-1,0,0]:[0,0,0]);
    close(points.at(-1),direction==='backward'?[-1,0,0]:[1,0,0]);
    assert.ok(points.every(p=>p.every(v=>v>=-1&&v<=1)));
    assert.match(a.integrationInfo,/plot bounds/);inspect(G.solid(a,100,100,.2,'shell'));
  }
});
test('periodic streamlines close a single loop rather than retracing coincident tubes',()=>{
  const m=G.sample({shape:'streamline',formula:'(-y,x,0)',domain:[-2,2,-2,2,-1,1],seeds:'1,0,0',traceLength:15,direction:'both'},512);
  assert.equal(m.paths[0].closed,true);assert.match(m.integrationInfo,/closed loop/);
  assert.ok(Math.abs(m.paths[0].length-tau)<.01);
  inspect(G.solid(m,100,100,.2,'shell',{meshing:'adaptive',tolerance:.1}));
});
test('streamlines can stop at a boundary when the field is defined only inside it',()=>{
  const m=G.sample({shape:'streamline',formula:'(-1,sqrt(x),0)',domain:[0,2,-2,2,-1,1],seeds:'1,0,0',traceLength:3},256);
  assert.match(m.integrationInfo,/plot bounds/);
  close(m.paths[0].points.at(-1),[0,2/3,0],1e-4);
});
test('all nine new presets produce closed solid and hollow STL meshes',()=>{
  for(const p of M.presets.filter(p=>['cylindrical','ode','streamline'].includes(p.shape))){
    const m=G.sample(p,p.resolution??64);
    for(const style of ['base','shell']){
      try{inspect(G.solid(m,100,p.relief,p.tubeRadius?p.tubeRadius/3:2,style));}
      catch(err){throw new Error(p.id+' / '+style+': '+err.message,{cause:err});}
    }
  }
});
test('ODE trajectories retain watertight tubes through adaptive STL reduction',()=>{
  const p=M.presets.find(p=>p.id==='lorenz'),m=G.sample(p,p.resolution);
  const result=G.solid(m,100,100,.15,'shell',{meshing:'adaptive',tolerance:.1});
  inspect(result);assert.ok(result.adaptive.after<result.adaptive.before);
});
test('seed errors, equilibria, singular fields and integration limits are explicit',()=>{
  assert.deepEqual(F.seeds('pi,0,1\n(2,3,4)'),[[Math.PI,0,1],[2,3,4]]);
  for(const input of ['', '1,2', '1,2,Infinity', '0,0,0\n0,0,0',Array(9).fill([0,0,0])])assert.throws(()=>F.seeds(input));
  const spec={shape:'streamline',formula:'(-y,x,0)',domain:[-1,1,-1,1,-1,1],seeds:'0,0,0'};
  assert.throws(()=>G.sample(spec,64),/no nonzero paths/);
  assert.throws(()=>G.sample({...spec,seeds:'2,0,0'},64),/outside/);
  assert.throws(()=>G.sample({...spec,seeds:'0.5,0,0',formula:'(1/0,x,y)'},64),/undefined/);
  assert.throws(()=>F.integrate(field('(x,0,0)'),[1,0,0],{end:2,steps:32,budget:{calls:250000}}),/budget/);
  assert.throws(()=>F.integrate(field('(1000000*x,0,0)'),[1,0,0],{end:10,steps:32}),/diverged/);
});
