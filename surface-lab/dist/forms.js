// Coordinate-specific sampling and parallel-transport frames for printable tubes.
const SurfaceForms=(()=>{
  const {cross,unit,compile,compileParametric}=SurfaceMath,tau=2*Math.PI;
  const sub=(a,b)=>a.map((v,k)=>v-b[k]),dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0);
  const length=v=>Math.hypot(...v);
  function bounds(vertices){
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(const p of vertices)for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}
    return {min,max};
  }
  function validate(domain,size,n){
    if(domain?.length!==size||!domain.every(Number.isFinite)||domain.some((v,k)=>k%2&&v<=domain[k-1]))
      throw Error('Each domain maximum must be greater than its minimum.');
    if(!Number.isInteger(n)||n<8||n>512)throw Error('Choose 8 to 512 sampling intervals.');
  }
  function onBed(mesh){
    const floor=mesh.vertices.reduce((s,p)=>Math.min(s,p[2]),Infinity);
    return {...mesh,vertices:mesh.vertices.map(p=>[p[0],p[1],p[2]-floor])};
  }
  function rotate(v,axis,angle){
    const c=Math.cos(angle),s=Math.sin(angle),w=cross(axis,v),d=dot(axis,v);
    return v.map((x,k)=>x*c+w[k]*s+axis[k]*d*(1-c));
  }
  function transport(normal,from,to){
    const axis=cross(from,to),s=length(axis),c=Math.max(-1,Math.min(1,dot(from,to)));
    if(c<-.999999)throw Error('The curve makes a sharp reversal. Smooth the expression or increase resolution.');
    const v=s>1e-12?rotate(normal,axis.map(x=>x/s),Math.atan2(s,c)):normal;
    return unit(v.map((x,k)=>x-dot(v,to)*to[k]));
  }
  function frames(points,closed){
    const count=points.length;
    const tangents=points.map((p,i)=>{
      const prev=points[(i+count-1)%count],next=points[(i+1)%count];
      const t=!closed&&i===0?sub(next,p):!closed&&i===count-1?sub(p,prev):sub(next,prev);
      if(length(t)<1e-12)throw Error('The curve has a cusp or duplicate samples. Adjust its domain or resolution.');
      return unit(t);
    });
    const t0=tangents[0],axis=[0,0,0];axis[t0.map(Math.abs).indexOf(Math.min(...t0.map(Math.abs)))]=1;
    const normals=[unit(cross(t0,axis))],distances=[0];
    for(let i=1;i<count;i++){
      normals.push(transport(normals[i-1],tangents[i-1],tangents[i]));
      distances.push(distances[i-1]+length(sub(points[i],points[i-1])));
    }
    if(closed){
      const end=transport(normals.at(-1),tangents.at(-1),t0);
      const twist=Math.atan2(dot(t0,cross(end,normals[0])),dot(end,normals[0]));
      const total=distances.at(-1)+length(sub(points[0],points.at(-1)));
      for(let i=1;i<count;i++)normals[i]=rotate(normals[i],tangents[i],twist*distances[i]/total);
    }
    return {normals,binormals:normals.map((v,i)=>cross(tangents[i],v))};
  }
  function tube(points,closed,sides,radius,wall=0,checkBends=true){
    if(!Number.isFinite(radius)||radius<=0)throw Error('Tube radius must be positive.');
    if(wall&&(!(wall>0)||wall>=radius))throw Error('Wall thickness must be smaller than the tube radius.');
    const {normals,binormals}=frames(points,closed),count=points.length,vertices=[],faces=[];
    const rings=closed?count:count-1,layer=count*sides;
    for(const r of wall?[radius,radius-wall]:[radius])for(let i=0;i<count;i++)for(let j=0;j<sides;j++){
      const angle=tau*j/sides;
      vertices.push(points[i].map((v,k)=>v+r*(normals[i][k]*Math.cos(angle)+binormals[i][k]*Math.sin(angle))));
    }
    const at=(i,j)=>i%count*sides+j%sides;
    for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
      const a=at(i,j),b=at(i,j+1),c=at(i+1,j+1),d=at(i+1,j);
      for(const face of [[a,b,c],[a,c,d]]){
        const [p,q,r]=face.map(k=>vertices[k]);
        const radial=sub(p,points[Math.floor(face[0]/sides)]);
        if(checkBends&&dot(cross(sub(q,p),sub(r,p)),radial)<=0)
          throw Error('The tube folds at a tight bend. Reduce its radius or increase the curve size.');
        faces.push(face);if(wall)faces.push(face.map(k=>k+layer).reverse());
      }
    }
    if(!closed)for(const end of [0,count-1]){
      const center=wall?-1:vertices.push(points[end].slice())-1;
      for(let j=0;j<sides;j++){
        const a=at(end,j),b=at(end,j+1);
        const tris=wall?[[a,b,b+layer],[a,b+layer,a+layer]]:[[center,a,b]];
        for(const tri of tris)faces.push(end===0?tri.reverse():tri);
      }
    }
    return {vertices,faces};
  }
  function sampleCurve(spec,n){
    validate(spec.domain,2,n);
    const sides=spec.tubeSides??24;
    if(!Number.isInteger(sides)||sides<8||sides>64)throw Error('Choose 8 to 64 tube sides.');
    const fn=compileParametric(spec.formula,['t']),[lo,hi]=spec.domain;
    const points=Array.from({length:n+1},(_,i)=>{
      const p=fn(lo+(hi-lo)*i/n);
      if(!p.every(Number.isFinite))throw Error('Undefined curve at t = '+(lo+(hi-lo)*i/n).toFixed(3)+'.');
      return p;
    });
    const sizeBounds=bounds(points),span=Math.max(...sizeBounds.max.map((v,k)=>v-sizeBounds.min[k]));
    if(!(span>1e-12))throw Error('The curve must contain more than one point.');
    const closed=length(sub(points[0],points.at(-1)))<span*1e-8;
    if(closed)points.pop();
    for(let i=1;i<points.length;i++)if(length(sub(points[i],points[i-1]))<span*1e-10)
      throw Error('The curve repeats adjacent samples. Adjust the expression, domain or resolution.');
    // Keep the editor usable when the default preview radius is too large.
    // Print construction checks bends and lets the user reduce the radius.
    const preview=tube(points,closed,sides,span*.025,0,false);
    return {...preview,...bounds(preview.vertices),shape:'curve',uniform:true,sizeBounds,points,closed,tubeSides:sides,n,nv:sides};
  }
  function sampleRadial(spec,n,nv=n){
    validate(spec.domain,4,n);if(!Number.isInteger(nv)||nv<8||nv>256||(n+1)*(nv+1)>257**2)throw Error('Reduce the surface resolution.');
    const spherical=spec.shape==='spherical',cylindrical=spec.shape==='cylindrical',[a,b,c,d]=spec.domain;
    const angularSpan=d-c,periodicV=Math.abs(angularSpan-tau)<1e-8;
    if(angularSpan>tau+1e-8)throw Error('The azimuth range may cover at most 2*pi radians.');
    if(spherical&&(a<0||b>Math.PI))throw Error('Theta must stay between 0 and pi; phi is the azimuth.');
    const radialPrefix=spherical?/^r\s*(?:\(\s*theta\s*,\s*phi\s*\))?\s*=\s*/i:/^r\s*(?:\(\s*theta\s*,\s*z\s*\))?\s*=\s*/i;
    const evaluate=spherical||cylindrical?compile(spec.formula.trim().replace(radialPrefix,''),spherical?['theta','phi']:['z','theta']):
      compileParametric(spec.formula,['t'],['radius','height']);
    const grid=[];
    for(let j=0;j<=nv;j++)for(let i=0;i<=n;i++){
      const u=a+(b-a)*i/n,v=c+(d-c)*j/n;
      let p;
      if(spherical){
        const r=evaluate(u,v);
        if(!Number.isFinite(r)||r<=0)throw Error('Spherical radius must be finite and positive throughout the domain.');
        p=[r*Math.sin(u)*Math.cos(v),r*Math.sin(u)*Math.sin(v),r*Math.cos(u)];
      }else if(cylindrical){
        const r=evaluate(u,v);
        if(!Number.isFinite(r)||r<=0)throw Error('Cylindrical radius must be finite and positive throughout the domain.');
        p=[r*Math.cos(v),r*Math.sin(v),u];
      }else{
        const [r,z]=evaluate(u);
        if(!Number.isFinite(r)||!Number.isFinite(z)||r<0)throw Error('Profile radius must be nonnegative, and height must be finite.');
        p=[r*Math.cos(v),r*Math.sin(v),z];
        if(r===0&&i!==0&&i!==n)throw Error('The profile touches the axis inside its domain. Split it at that point.');
      }
      grid.push(p);
    }
    const initial=bounds(grid),scale=Math.max(...initial.max.map((v,k)=>v-initial.min[k])),epsilon=scale*1e-8;
    if(!(scale>1e-12))throw Error('This expression collapses to a point.');
    const stride=n+1,close=(p,q)=>length(sub(p,q))<=epsilon;
    if(periodicV&&Array.from({length:n+1},(_,i)=>i).some(i=>!close(grid[i],grid[nv*stride+i])))
      throw Error('The radius must agree at the start and end of a full azimuth turn.');
    const pole=[0,n].map(i=>{
      const p=grid[i],onAxis=Math.hypot(p[0],p[1])<=epsilon;
      if(onAxis&&Array.from({length:nv+1},(_,j)=>j).some(j=>!close(p,grid[j*stride+i])))
        throw Error('At a spherical pole, the radius must be independent of phi.');
      return onAxis;
    });
    const periodicU=!spherical&&Array.from({length:nv+1},(_,j)=>j).every(j=>close(grid[j*stride],grid[j*stride+n]));
    const vertices=[],faces=[],indices=new Map();
    function at(i,j){
      if(periodicV&&j===nv)j=0;
      if(periodicU&&i===n)i=0;
      if(i===0&&pole[0]||i===n&&pole[1])j=0;
      const key=j*stride+i;
      if(!indices.has(key)){
        const p=grid[key].slice();
        if(i===0&&pole[0]||i===n&&pole[1])p[0]=p[1]=0;
        indices.set(key,vertices.push(p)-1);
      }
      return indices.get(key);
    }
    for(let j=0;j<nv;j++)for(let i=0;i<n;i++){
      const aa=at(i,j),bb=at(i+1,j),cc=at(i+1,j+1),dd=at(i,j+1);
      for(const tri of [[aa,bb,cc],[aa,cc,dd]])if(new Set(tri).size===3)faces.push(spherical?tri:tri.reverse());
    }
    const ends=periodicU?[]:[0,n].filter(i=>!pole[i===0?0:1]).map(i=>Array.from({length:periodicV?nv:nv+1},(_,j)=>at(i,j)));
    const minimumRadius=spherical?vertices.reduce((r,p)=>Math.min(r,length(p)),Infinity):null;
    return {shape:spec.shape,uniform:true,vertices,faces,...bounds(vertices),n,nv,periodicU,periodicV,ends,minimumRadius};
  }
  function solidCurve(mesh,width,radius,wall=0){
    const {min,max}=mesh.sizeBounds,scale=width/Math.max(...max.map((v,k)=>v-min[k]));
    if(mesh.paths){
      const vertices=[],faces=[];
      if(mesh.paths.reduce((s,p)=>s+p.points.length,0)*mesh.tubeSides*(wall?4:2)>500000)
        throw Error('Reduce path resolution, seed count or tube sides to stay below 500,000 tube triangles.');
      for(const path of mesh.paths){
        const points=path.points.map(p=>p.map((v,k)=>(v-(min[k]+max[k])/2)*scale));
        const next=tube(points,path.closed,mesh.tubeSides,radius,wall),offset=vertices.length;
        for(const p of next.vertices)vertices.push(p);
        for(const face of next.faces)faces.push(face.map(i=>i+offset));
      }
      return onBed({vertices,faces});
    }
    const points=mesh.points.map(p=>p.map((v,k)=>(v-(min[k]+max[k])/2)*scale));
    return onBed(tube(points,mesh.closed,mesh.tubeSides,radius,wall));
  }
  function samplePaths(spec,paths,n){
    const tubeSides=spec.tubeSides??24,all=paths.flatMap(p=>p.points),sizeBounds=bounds(all);
    if(!Number.isInteger(tubeSides)||tubeSides<8||tubeSides>64)throw Error('Choose 8 to 64 tube sides.');
    if(all.length*tubeSides*2>500000)throw Error('Reduce path resolution, seed count or tube sides to stay below 500,000 tube triangles.');
    const span=Math.max(...sizeBounds.max.map((v,k)=>v-sizeBounds.min[k]));
    if(!(span>1e-10))throw Error('The seeds do not trace a nonzero path. Choose different initial states.');
    const vertices=[],faces=[];
    for(const path of paths){
      const next=tube(path.points,path.closed,tubeSides,span*(spec.tubeRadius??.6)/100,0,false),offset=vertices.length;
      for(const p of next.vertices)vertices.push(p);
      for(const face of next.faces)faces.push(face.map(i=>i+offset));
    }
    return {vertices,faces,...bounds(vertices),shape:spec.shape,tubular:true,tubeRadius:spec.tubeRadius??.6,uniform:true,sizeBounds,paths,tubeSides,n,nv:tubeSides};
  }
  return {sampleCurve,sampleRadial,samplePaths,solidCurve,onBed};
})();
