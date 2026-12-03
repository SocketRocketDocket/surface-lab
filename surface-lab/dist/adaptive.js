// Curvature-sensitive simplification using accumulated, unweighted plane quadrics.
// See Garland & Heckbert: https://www.cs.cmu.edu/~garland/quadrics/quadrics.html
// Only existing mesh edges collapse. Link tests preserve topology; sharp edges,
// boundary vertices, and dimension extrema remain fixed.
const SurfaceAdaptive=(()=>{
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const sub=(a,b)=>a.map((v,k)=>v-b[k]),dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0);
  class Heap {
    data=[];
    less(a,b){return a.cost<b.cost||a.cost===b.cost&&a.key<b.key;}
    push(item){
      const a=this.data;let i=a.length;a.push(item);
      while(i){const p=(i-1)>>1;if(!this.less(item,a[p]))break;a[i]=a[p];i=p;}a[i]=item;
    }
    pop(){
      const a=this.data,first=a[0],last=a.pop();if(!a.length)return first;
      let i=0;
      while(i*2+1<a.length){
        let c=i*2+1;if(c+1<a.length&&this.less(a[c+1],a[c]))c++;
        if(!this.less(a[c],last))break;a[i]=a[c];i=c;
      }
      a[i]=last;return first;
    }
  }
  function reduce(mesh,tolerance){
    if(!Number.isFinite(tolerance)||tolerance<=0||tolerance>5)throw Error('Use an adaptive detail tolerance greater than 0 and at most 5 mm.');
    if(mesh.faces.length>500000)throw Error('Adaptive meshing supports up to 500,000 starting triangles. Lower sampling resolution, increase a fused wall’s thickness, or choose Uniform.');
    const count=mesh.vertices.length,faces=mesh.faces.map(f=>f.slice());
    const points=mesh.vertices.map(p=>p.map(Math.fround)),low=[Infinity,Infinity,Infinity],high=low.map(v=>-v);
    for(const p of points)for(let k=0;k<3;k++){
      if(!Number.isFinite(p[k]))throw Error('The print mesh has a nonfinite coordinate.');
      low[k]=Math.min(low[k],p[k]);high[k]=Math.max(high[k],p[k]);
    }
    const center=low.map((v,k)=>(v+high[k])/2),span=Math.max(...high.map((v,k)=>v-low[k]));
    const lo=low.map((v,k)=>v-center[k]),hi=high.map((v,k)=>v-center[k]);
    for(const p of points)for(let k=0;k<3;k++)p[k]-=center[k];
    const adj=Array.from({length:count},()=>new Set()),quad=Array.from({length:count},()=>new Float64Array(10));
    const normals=[],locked=new Uint8Array(count),removed=new Uint8Array(count),revision=new Uint32Array(count),edges=new Map();
    const key=(a,b)=>Math.min(a,b)*count+Math.max(a,b),normal=([a,b,c])=>cross(sub(points[b],points[a]),sub(points[c],points[a]));
    for(let i=0;i<faces.length;i++){
      const face=faces[i],n=normal(face),length=Math.hypot(...n);
      if(!(length>0))throw Error('The starting mesh has a collapsed triangle. Adjust the equation, resolution or print dimensions.');
      normals.push(n);
      const [a,b,c]=n.map(v=>v/length),d=-(a*points[face[0]][0]+b*points[face[0]][1]+c*points[face[0]][2]);
      const q=[a*a,a*b,a*c,a*d,b*b,b*c,b*d,c*c,c*d,d*d];
      for(const v of face){adj[v].add(i);for(let k=0;k<10;k++)quad[v][k]+=q[k];}
      for(let j=0;j<3;j++){
        const a=face[j],b=face[(j+1)%3],id=key(a,b),prior=edges.get(id);
        if(prior===undefined)edges.set(id,i);
        else{
          if(prior<0)throw Error('Adaptive meshing needs a manifold mesh. Adjust the expression or print construction.');
          const prev=normals[prior];
          if(dot(n,prev)<Math.SQRT1_2*length*Math.hypot(...prev))locked[a]=locked[b]=1;
          edges.set(id,-1);
        }
      }
    }
    for(const [id,f] of edges)if(f>=0)locked[Math.floor(id/count)]=locked[id%count]=1;
    // Six witnesses preserve the original float32 bounding box without locking
    // every vertex of a planar surface or cap.
    for(let k=0;k<3;k++)for(const bound of [lo[k],hi[k]]){
      const i=points.findIndex(p=>p[k]===bound);if(i>=0)locked[i]=1;
    }
    const heap=new Heap(),limit=tolerance*tolerance,areaFloor=span**4*1e-24;
    const cost=(q,[x,y,z])=>Math.max(0,q[0]*x*x+2*q[1]*x*y+2*q[2]*x*z+2*q[3]*x+
      q[4]*y*y+2*q[5]*y*z+2*q[6]*y+q[7]*z*z+2*q[8]*z+q[9]);
    function candidate(a,b){
      if(a>b){const t=a;a=b;b=t;}
      if(removed[a]||removed[b]||locked[a]&&locked[b])return;
      const q=quad[a].map((v,k)=>v+quad[b][k]);
      let options;
      if(locked[a]||locked[b])options=[points[locked[a]?a:b]];
      else{
        options=[points[a].map((v,k)=>(v+points[b][k])/2),points[a],points[b]];
        const aa=q[4]*q[7]-q[5]*q[5],ab=q[2]*q[5]-q[1]*q[7],ac=q[1]*q[5]-q[2]*q[4];
        const bb=q[0]*q[7]-q[2]*q[2],bc=q[1]*q[2]-q[0]*q[5],cc=q[0]*q[4]-q[1]*q[1];
        const det=q[0]*aa+q[1]*ab+q[2]*ac;
        if(Math.abs(det)>1e-10*Math.max(q[0],q[4],q[7])**3)
          options.push([-(aa*q[3]+ab*q[6]+ac*q[8])/det,-(ab*q[3]+bb*q[6]+bc*q[8])/det,-(ac*q[3]+bc*q[6]+cc*q[8])/det]);
      }
      let best=null,error=Infinity;
      for(const option of options){
        const p=option.map((v,k)=>Math.fround(Math.max(low[k],Math.min(high[k],v+center[k])))-center[k]);
        const e=cost(q,p);if(e<error){best=p;error=e;}
      }
      if(error<=limit)heap.push({a,b,key:key(a,b),cost:error,p:best,ra:revision[a],rb:revision[b]});
    }
    for(const id of edges.keys())candidate(Math.floor(id/count),id%count);
    edges.clear();
    function neighbors(a){
      const set=new Set();
      for(const f of adj[a])for(const v of faces[f])if(v!==a)set.add(v);
      return set;
    }
    let collapses=0;
    while(heap.data.length){
      const item=heap.pop();let {a,b}=item;const p=item.p;
      if(removed[a]||removed[b]||revision[a]!==item.ra||revision[b]!==item.rb)continue;
      if(locked[b]){const t=a;a=b;b=t;}
      const common=[...adj[a]].filter(f=>adj[b].has(f));
      if(!common.length||common.length>2)continue;
      const na=neighbors(a),nb=neighbors(b),opposite=new Set(common.flatMap(f=>faces[f].filter(v=>v!==a&&v!==b)));
      const shared=[...na].filter(v=>nb.has(v));
      if(shared.length!==opposite.size||shared.some(v=>!opposite.has(v)))continue;
      const affected=new Set([...adj[a],...adj[b]]),unique=new Set();let safe=true;
      for(const f of affected){
        if(common.includes(f))continue;
        const ids=faces[f].map(v=>v===b?a:v),stamp=ids.slice().sort((a,b)=>a-b).join(',');
        if(unique.has(stamp)){safe=false;break;}unique.add(stamp);
        const [u,v,w]=ids.map(i=>i===a?p:points[i]),n=cross(sub(v,u),sub(w,u)),old=normals[f],area2=dot(n,n);
        if(!(area2>areaFloor)||dot(n,old)<=.2*Math.sqrt(area2*dot(old,old))){safe=false;break;}
      }
      if(!safe)continue;
      for(const f of affected)for(const v of faces[f])adj[v].delete(f);
      points[a]=p;removed[b]=1;revision[a]++;revision[b]++;
      for(let k=0;k<10;k++)quad[a][k]+=quad[b][k];
      for(const f of affected){
        if(common.includes(f)){faces[f]=null;continue;}
        faces[f]=faces[f].map(v=>v===b?a:v);normals[f]=normal(faces[f]);
        for(const v of faces[f])adj[v].add(f);
      }
      collapses++;
      for(const v of neighbors(a))candidate(a,v);
    }
    const vertices=[],result=[],mapping=new Map();
    for(const face of faces)if(face)result.push(face.map(i=>{
      if(!mapping.has(i))mapping.set(i,vertices.push(points[i].map((v,k)=>Math.fround(v+center[k])))-1);
      return mapping.get(i);
    }));
    return {...mesh,vertices,faces:result,adaptive:{before:mesh.faces.length,after:result.length,tolerance,collapses}};
  }
  return {reduce};
})();
