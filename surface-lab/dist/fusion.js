// Sample the union of oriented solids, then extract one conforming boundary.
// A positive winding count means material, including overlapping components;
// inward-facing bore walls subtract only the interior of their own tube.
const SurfaceFusion=(()=>{
  const sq=v=>v.reduce((s,x)=>s+x*x,0),sub=(a,b)=>a.map((v,k)=>v-b[k]),dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0);
  function grid(points,step,padding=0){
    if(!Number.isFinite(step)||step<.02||step>5)throw Error('Use a fusion cell size from 0.02 to 5 mm.');
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
    for(const p of points)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}
    // Nonintegral padding avoids systematically placing vertices on sample nodes.
    const origin=lo.map(v=>v-padding-2.371*step),dims=hi.map((v,k)=>Math.ceil((v-lo[k]+2*padding)/step)+6);
    const total=dims.reduce((a,b)=>a*b,1);
    if(!Number.isFinite(total)||total>1000000000||Math.max(...dims)>2048)
      throw Error('Fusion needs too many cells. Increase Fusion cell size, reduce print size, or use thicker tubes/walls.');
    return {origin,dims,total,step,sparse:total>4000000};
  }
  function distances(mesh,g,band){
    const {origin,dims:[nx,ny,nz],step,total,sparse}=g,stride=nx*ny,field=sparse?new Map():new Float32Array(total).fill(band*band);
    let work=0;
    for(const face of mesh.faces){
      const [a,b,c]=face.map(i=>mesh.vertices[i]),e=sub(b,a),f=sub(c,a),bc=sub(c,b),normal=SurfaceMath.cross(e,f);
      const ee=sq(e),ff=sq(f),gg=sq(bc),ef=dot(e,f),area=sq(normal);
      if(!area)continue;
      const low=a.map((v,k)=>Math.max(0,Math.ceil((Math.min(v,b[k],c[k])-band-origin[k])/step)));
      const high=a.map((v,k)=>Math.min(g.dims[k]-1,Math.floor((Math.max(v,b[k],c[k])+band-origin[k])/step)));
      work+=high.reduce((v,h,k)=>v*Math.max(0,h-low[k]+1),1);
      if(work>180000000)throw Error('Fusion is too detailed for this mesh. Increase cell size or reduce source resolution.');
      const segment=(p,v,length)=>{const t=length?Math.max(0,Math.min(1,dot(p,v)/length)):0;return sq(p.map((x,k)=>x-t*v[k]));};
      for(let z=low[2];z<=high[2];z++)for(let y=low[1];y<=high[1];y++)for(let x=low[0];x<=high[0];x++){
        const p=[origin[0]+x*step-a[0],origin[1]+y*step-a[1],origin[2]+z*step-a[2]];
        const de=dot(p,e),df=dot(p,f),s=ff*de-ef*df,t=ee*df-ef*de;
        const d=s>=0&&t>=0&&s+t<=area?dot(p,normal)**2/area:Math.min(segment(p,e,ee),segment(p,f,ff),segment(sub(p,e),bc,gg));
        const id=z*stride+y*nx+x;
        if(sparse){if(d<band*band&&d<(field.get(id)??Infinity))field.set(id,d);}
        else if(d<field[id])field[id]=d;
      }
      if(sparse&&field.size>1800000)throw Error('Fusion needs too many boundary samples. Increase cell size, thicken small features, or shorten the paths.');
    }
    return field;
  }
  function finish(field,g){
    const {vertices,faces}=SurfaceContour.extract(field,g.dims,g.origin,[g.step,g.step,g.step],false,900000);
    if(!faces.length)throw Error('Fusion found no material. Use a smaller cell size or thicker walls.');
    if(faces.length>900000)throw Error('The fused mesh exceeds 900,000 triangles. Increase cell size or simplify the model.');
    const parent=Int32Array.from({length:vertices.length},(_,i)=>i),root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
    for(const [a,b,c] of faces){parent[root(b)]=root(a);parent[root(c)]=root(a);}
    const components=new Set(faces.map(f=>root(f[0]))).size;
    const floor=vertices.reduce((v,p)=>Math.min(v,p[2]),Infinity);for(const p of vertices)p[2]-=floor;
    return {vertices,faces,fusion:{cellSize:g.step,components,cells:g.total,sparse:g.sparse}};
  }
  function shell(mesh,points,thickness,step){
    if(step>thickness/2)throw Error('Use a fusion cell size no larger than half the wall thickness.');
    const radius=thickness/2,g=grid(points,step,radius),field=distances({vertices:points,faces:mesh.faces},g,radius+1.75*step);
    const signed=d=>{const v=Math.sqrt(d)-radius;return Math.abs(v)<step*.001?step*.001:v;};
    if(g.sparse){for(const [i,d] of field)field.set(i,signed(d));}
    else for(let i=0;i<field.length;i++)field[i]=signed(field[i]);
    return finish(field,g);
  }
  function union(mesh,step){
    const g=grid(mesh.vertices,step),{origin,dims:[nx,ny,nz]}=g,stride=nx*ny;
    const field=distances(mesh,g,1.75*step),rays=new Map();
    const edge=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
    const inclusive=(a,b)=>b[1]>a[1]||b[1]===a[1]&&b[0]<a[0];
    for(const face of mesh.faces){
      let [a,b,c]=face.map(i=>mesh.vertices[i]);
      const nzFace=edge(a,b,c[0],c[1]);if(Math.abs(nzFace)<1e-18)continue;
      const sign=nzFace<0?1:-1;if(nzFace<0)[b,c]=[c,b];
      const area=Math.abs(nzFace),lo=[0,1].map(k=>Math.max(0,Math.ceil((Math.min(a[k],b[k],c[k])-origin[k])/step)));
      const hi=[0,1].map(k=>Math.min(g.dims[k]-1,Math.floor((Math.max(a[k],b[k],c[k])-origin[k])/step)));
      for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){
        const px=origin[0]+x*step,py=origin[1]+y*step;
        const edges=[edge(a,b,px,py),edge(b,c,px,py),edge(c,a,px,py)];
        if(edges.some((v,k)=>v<0||v===0&&!inclusive([a,b,c][k],[b,c,a][k])))continue;
        const z=(edges[1]*a[2]+edges[2]*b[2]+edges[0]*c[2])/area,id=y*nx+x;
        if(!rays.has(id))rays.set(id,[]);rays.get(id).push([z,sign]);
      }
    }
    for(const events of rays.values()){
      events.sort((a,b)=>a[0]-b[0]);
      if(events.reduce((s,e)=>s+e[1],0)!==0)throw Error('Fusion needs a closed, consistently oriented source mesh. Adjust its resolution or construction.');
      let winding=0;for(const event of events){winding+=event[1];event[2]=winding;}
    }
    if(g.sparse){
      for(const [id,d] of field){
        const events=rays.get(id%stride)??[],height=origin[2]+Math.floor(id/stride)*step;
        let lo=0,hi=events.length;
        while(lo<hi){const mid=(lo+hi)>>1;if(events[mid][0]<=height)lo=mid+1;else hi=mid;}
        field.set(id,(lo&&events[lo-1][2]>0?-1:1)*Math.max(step*.001,Math.sqrt(d)));
      }
    }else for(let ray=0;ray<stride;ray++){
      const events=rays.get(ray)??[];let winding=0,event=0;
      for(let z=0;z<nz;z++){
        while(event<events.length&&events[event][0]<=origin[2]+z*step)winding+=events[event++][1];
        const id=z*stride+ray;field[id]=(winding>0?-1:1)*Math.max(step*.001,Math.sqrt(field[id]));
      }
    }
    return finish(field,g);
  }
  return {union,shell};
})();
