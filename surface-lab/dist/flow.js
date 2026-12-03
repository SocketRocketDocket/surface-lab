// Dormand–Prince 5(4) integration for non-stiff ODEs and steady vector fields.
// Coefficients: https://docs.scipy.org/doc/scipy/reference/generated/scipy.integrate.RK45.html
const SurfaceFlow=(()=>{
  const C=[0,1/5,3/10,4/5,8/9,1];
  const A=[[],[1/5],[3/40,9/40],[44/45,-56/15,32/9],
    [19372/6561,-25360/2187,64448/6561,-212/729],
    [9017/3168,-355/33,46732/5247,49/176,-5103/18656]];
  const B=[35/384,0,500/1113,125/192,-2187/6784,11/84];
  const E=[-71/57600,0,71/16695,-71/1920,17253/339200,-22/525,1/40];
  const norm=v=>Math.hypot(...v),sub=(a,b)=>a.map((v,k)=>v-b[k]),dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0);
  function seeds(source){
    if(Array.isArray(source)){
      if(!source.length||source.length>8||source.some(p=>!Array.isArray(p)||p.length!==3||p.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6)))
        throw Error('Enter one to eight finite seed points, with three coordinates each.');
      const result=source.map(p=>p.slice());
      if(new Set(result.map(p=>p.join(','))).size!==result.length)throw Error('Seed points must be distinct.');
      return result;
    }
    if(typeof source!=='string'||source.length>4096)throw Error('Enter one to eight seed points as x, y, z, one per line.');
    const lines=source.trim().split(/\n/).filter(s=>s.trim());
    if(!lines.length||lines.length>8)throw Error('Enter one to eight seed points, one per line.');
    const points=lines.map((line,i)=>{
      const parts=line.trim().replace(/^\((.*)\)$/,'$1').split(',');
      if(parts.length!==3||parts.some(s=>!s.trim()))throw Error('Seed '+(i+1)+' needs three coordinates: x, y, z.');
      try{return parts.map(s=>SurfaceMath.compile(s,[])());}
      catch(err){throw Error('Seed '+(i+1)+': '+err.message);}
    });
    return seeds(points);
  }
  const inside=(p,box)=>p.every((v,k)=>v>=box[2*k]&&v<=box[2*k+1]);
  function clip(a,b,box){
    let fraction=1;
    for(let k=0;k<3;k++){
      if(b[k]<box[2*k])fraction=Math.min(fraction,(box[2*k]-a[k])/(b[k]-a[k]));
      if(b[k]>box[2*k+1])fraction=Math.min(fraction,(box[2*k+1]-a[k])/(b[k]-a[k]));
    }
    return a.map((v,k)=>Math.max(box[2*k],Math.min(box[2*k+1],v+fraction*(b[k]-v))));
  }
  function integrate(fn,seed,{start=0,end,steps=512,tolerance=1e-6,box=null,direction=1,budget={calls:0}}){
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>10000)
      throw Error('Use an increasing time or length range of at most 10,000 units.');
    if(!Number.isInteger(steps)||steps<8||steps>2048)throw Error('Choose 8 to 2048 path segments.');
    if(!Number.isFinite(tolerance)||tolerance<1e-9||tolerance>1e-3)throw Error('Solver tolerance must be between 1e-9 and 1e-3.');
    const duration=end-start,maxStep=duration/steps,points=[seed.slice()];
    let t=start,y=seed.slice(),h=maxStep/4,accepted=0,reason=box?'length limit':'time limit',closed=false;
    function rate(time,p){
      if(++budget.calls>250000)throw Error('Integration budget reached. Shorten the range, use fewer seeds or relax solver accuracy.');
      if(p.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6))throw Error('The trajectory diverged beyond 1,000,000 coordinate units. Shorten the time range or change the initial state.');
      // Trial stages can briefly cross a plot boundary before the accepted
      // segment is clipped. Sample the boundary value, not an undefined exterior.
      const evaluationPoint=box?p.map((v,k)=>Math.max(box[2*k],Math.min(box[2*k+1],v))):p;
      const v=fn(...evaluationPoint,time);
      if(!v.every(Number.isFinite))throw Error('The vector expression is undefined near ('+p.map(v=>v.toPrecision(4)).join(', ')+'). Adjust the expression or seed.');
      if(!box)return v;
      const speed=norm(v);
      return speed>1e-10?v.map(x=>direction*x/speed):[0,0,0];
    }
    let f=rate(t,y),firstDirection=norm(f)>0?f.map(v=>v/norm(f)):null;
    while(t<end){
      if(end-t<=1e-12*Math.max(1,Math.abs(end))){t=end;break;}
      if(box&&norm(f)===0){reason='stationary field';break;}
      h=Math.min(h,maxStep,end-t);
      if(t+h===t||h<1e-13*Math.max(1,Math.abs(t)))throw Error('The solver needs an impractically small step. Shorten the range or simplify a stiff or discontinuous equation.');
      const k=[f];
      for(let stage=1;stage<6;stage++){
        const p=y.map((v,j)=>v+h*A[stage].reduce((s,a,i)=>s+a*k[i][j],0));
        k.push(rate(t+C[stage]*h,p));
      }
      const next=y.map((v,j)=>v+h*B.reduce((s,b,i)=>s+b*k[i][j],0));
      k.push(rate(t+h,next));
      const error=Math.sqrt(y.reduce((sum,v,j)=>{
        const e=h*E.reduce((s,a,i)=>s+a*k[i][j],0)/(tolerance*(1+Math.max(Math.abs(v),Math.abs(next[j]))));
        return sum+e*e;
      },0)/3);
      if(!Number.isFinite(error))throw Error('The solver became nonfinite. Shorten the range or change the expression.');
      if(error>1){h*=Math.max(.1,.9*error**(-.2));continue;}
      if(box&&!inside(next,box)&&h>maxStep/64){h*=.25;continue;}
      accepted++;
      if(box&&!inside(next,box)){
        const last=clip(y,next,box);
        if(norm(sub(last,points.at(-1)))>1e-10)points.push(last);
        t+=h*norm(sub(last,y))/norm(sub(next,y));y=last;
        reason='plot bounds';break;
      }
      // A near return through the seed's transverse plane closes one loop,
      // avoiding repeated coincident tubes for periodic streamlines.
      if(box&&accepted>16&&firstDirection){
        const before=dot(sub(y,seed),firstDirection),after=dot(sub(next,seed),firstDirection);
        if(before<0&&after>=0&&dot(k[6],firstDirection)>.9){
          const fraction=-before/(after-before),near=y.map((v,j)=>v+fraction*(next[j]-v));
          if(norm(sub(near,seed))<maxStep*.05){t+=h*fraction;y=near;closed=true;reason='closed loop';break;}
        }
      }
      y=next;t=Math.min(end,t+h);f=k[6];
      if(norm(sub(y,points.at(-1)))>1e-10)points.push(y.slice());
      h*=error===0?5:Math.min(5,Math.max(.2,.9*error**(-.2)));
    }
    if(!box&&points.length>8&&firstDirection&&norm(f)>0){
      const closeTolerance=Math.min(tolerance*5*Math.max(1,norm(seed)),maxStep*norm(f)*.1);
      if(norm(sub(points.at(-1),seed))<closeTolerance&&dot(f.map(v=>v/norm(f)),firstDirection)>.999){
        points.pop();closed=true;reason='time limit (joined endpoints)';
      }
    }
    return {points,closed,reason,steps:accepted,endTime:t,endState:y};
  }
  function resample(path,n){
    const points=path.closed?[...path.points,path.points[0]]:path.points,distances=[0];
    for(let i=1;i<points.length;i++)distances.push(distances.at(-1)+norm(sub(points[i],points[i-1])));
    const total=distances.at(-1);
    if(!(total>1e-8))return null;
    let at=0;
    const sampled=Array.from({length:path.closed?n:n+1},(_,i)=>{
      if(i===0)return points[0].slice();
      if(!path.closed&&i===n)return points.at(-1).slice();
      const d=total*i/n;
      while(at<points.length-2&&distances[at+1]<d)at++;
      const ratio=(d-distances[at])/(distances[at+1]-distances[at]);
      return points[at].map((v,k)=>v+ratio*(points[at+1][k]-v));
    });
    return {...path,points:sampled,length:total};
  }
  function sample(spec,n){
    if(!Number.isInteger(n)||n<32||n>2048)throw Error('Choose 32 to 2048 path segments.');
    const stream=spec.shape==='streamline',domain=spec.domain,states=seeds(spec.seeds??'1, 0, 0');
    if(domain?.length!==(stream?6:2)||!domain.every(Number.isFinite)||domain.some((v,k)=>k%2&&v<=domain[k-1]))
      throw Error('Each domain maximum must be greater than its minimum.');
    const tolerance=spec.solverTolerance??1e-6,direction=spec.direction??'forward',budget={calls:0};
    if(stream&&!['forward','backward','both'].includes(direction))throw Error('Choose forward, backward or both directions.');
    const length=spec.traceLength??12;
    if(stream&&(!Number.isFinite(length)||length<=0||length>1000))throw Error('Use a streamline length greater than zero and at most 1000.');
    const fn=SurfaceMath.compileParametric(spec.formula,stream?['x','y','z']:['x','y','z','t'],stream?['vx','vy','vz']:['dx/dt','dy/dt','dz/dt']);
    const paths=[],reports=[];
    for(let index=0;index<states.length;index++){
      const seed=states[index];
      if(stream&&!inside(seed,domain))throw Error('Seed '+(index+1)+' is outside the plotting bounds.');
      const options={start:stream?0:domain[0],end:stream?length:domain[1],steps:n,tolerance,box:stream?domain:null,budget};
      let path;
      if(!stream||direction==='forward')path=integrate(fn,seed,options);
      else if(direction==='backward')path=integrate(fn,seed,{...options,direction:-1});
      else{
        const forward=integrate(fn,seed,options);
        const back=forward.closed?null:integrate(fn,seed,{...options,direction:-1});
        path=forward.closed?forward:back.closed?back:{...forward,points:back.points.slice().reverse().concat(forward.points.slice(1)),
          reason:back.reason+' / '+forward.reason,steps:back.steps+forward.steps};
      }
      const sampled=resample(path,n);
      reports.push('Seed '+(index+1)+': '+(sampled?path.reason:'no movement'));
      if(sampled)paths.push(sampled);
    }
    if(!paths.length)throw Error('The seeds trace no nonzero paths. Move them away from equilibria or inward from the bounds.');
    return {...SurfaceForms.samplePaths(spec,paths,n),integrationInfo:reports.join(' · ')};
  }
  return {sample,integrate,seeds};
})();
