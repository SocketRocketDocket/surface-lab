const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../dist',name+'.js'),'utf8');
const {M,G}=vm.runInThisContext(['math','contour','wall','forms','mesh'].map(source).join('\n')+';({M:SurfaceMath,G:SurfaceGeometry})');
const inspect=s=>require('./mesh-check.cjs')(s,G,M),tau=2*Math.PI;
const preset=id=>M.presets.find(p=>p.id===id);
const sample=(shape,formula,domain,n=64,extra={})=>G.sample({shape,formula,domain,...extra},n);
test('curve and profile tuples support named values and piecewise expressions',()=>{
  assert.deepEqual(M.compileParametric('a=2\nr(t)=(a*cos(t), a*sin(t), if(t>0,t,0))',['t'])(0),[2,0,0]);
  assert.deepEqual(M.compileParametric('p(t)=(1+t^2, t)',['t'],['radius','height'])(2),[5,2]);
  assert.throws(()=>M.compileParametric('(t,t)',['t']),/x, y, z/);
  assert.throws(()=>M.compileParametric('t=2\n(t,t,t)',['t']),/different name/);
});
test('every new preset has watertight float32 solid and hollow exports',()=>{
  for(const p of M.presets.filter(p=>['curve','spherical','revolution'].includes(p.shape))){
    const m=G.sample(p,p.shape==='curve'?192:64);
    for(const style of ['base','shell']){
      try{inspect(G.solid(m,100,42,p.shape==='curve'?1:2,style));}
      catch(err){throw new Error(p.id+' / '+style+': '+err.message,{cause:err});}
    }
  }
});
test('a vertical curve has exact tube radius, capped ends, and a measurable hollow bore',()=>{
  const m=sample('curve','(0,0,t)',[0,1],32,{tubeSides:24});
  const filled=inspect(G.solid(m,100,12,1,'base',{tubeRadius:3}));
  const hollow=inspect(G.solid(m,100,12,1,'shell',{tubeRadius:3}));
  assert.deepEqual(filled.span,[6,6,100]);assert.deepEqual(hollow.span,[6,6,100]);
  const areaFactor=24*Math.sin(tau/24)/2;
  assert.ok(Math.abs(filled.volume/(areaFactor*9*100)-1)<1e-6);
  assert.ok(Math.abs(hollow.volume/(areaFactor*5*100)-1)<1e-6);
  assert.throws(()=>G.solid(m,100,12,3,'shell',{tubeRadius:3}),/smaller than/);
});
test('spherical poles and seam weld, with uniform size and correct shell volume',()=>{
  const m=sample('spherical','r = 1',[0,Math.PI,0,tau]);
  const filled=inspect(G.solid(m,100,12,2,'base')),hollow=inspect(G.solid(m,100,12,2,'shell'));
  assert.deepEqual(filled.span,[100,100,100]);
  assert.ok(Math.abs(filled.volume/(4*Math.PI*50**3/3)-1)<.01);
  assert.ok(Math.abs(hollow.volume/(4*Math.PI*(51**3-49**3)/3)-1)<.01);
  assert.equal(m.vertices.filter(p=>p[0]===0&&p[1]===0).length,2);
  assert.throws(()=>G.solid(m,5,12,10,'shell'),/reaches the center/);
});
test('spherical patches and partial revolutions thicken and close their angular boundaries',()=>{
  for(const m of [sample('spherical','1',[.3,2.5,.1,4]),sample('revolution','(1,t)',[0,2,0,Math.PI])]){
    inspect(G.solid(m,100,30,2,'shell'));
    assert.throws(()=>G.solid(m,100,30,2,'base'),/partial/);
  }
});
test('full revolutions close both circular ends and accept reversed profiles',()=>{
  for(const f of ['(1,t)','(1,2-t)']){
    const m=sample('revolution',f,[0,2,0,tau]);
    const original=JSON.stringify(m.faces);
    const {span,volume}=inspect(G.solid(m,100,10,2,'base'));
    assert.deepEqual(span,[100,100,100]);assert.ok(Math.abs(volume/(Math.PI*50**2*100)-1)<.003);
    assert.equal(JSON.stringify(m.faces),original,'export must not change the editable surface winding');
    inspect(G.solid(m,100,10,2,'shell'));
  }
});
test('invalid radii, pole discontinuities, and degenerate paths give actionable errors',()=>{
  assert.throws(()=>sample('spherical','-1',[0,Math.PI,0,tau]),/positive/);
  assert.throws(()=>sample('spherical','1+0.1*cos(phi)',[0,Math.PI,0,tau]),/pole/);
  assert.throws(()=>sample('spherical','1',[0,4,0,tau]),/Theta/);
  assert.throws(()=>sample('revolution','(-1,t)',[0,1,0,tau]),/nonnegative/);
  assert.throws(()=>sample('revolution','(1,t)',[0,1,0,3*tau]),/at most/);
  assert.throws(()=>sample('curve','(0,0,0)',[0,1]),/more than one/);
  assert.throws(()=>sample('curve','(t,0,sqrt(t))',[-1,1]),/Undefined curve/);
});
