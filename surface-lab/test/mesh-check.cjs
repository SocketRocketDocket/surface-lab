const assert=require('node:assert/strict');
module.exports=function inspect(solid,G,M){
  const view=new DataView(G.binarySTL(solid,'test')),count=view.getUint32(80,true);
  assert.equal(view.byteLength,84+count*50);assert.ok(count>0);
  const ids=new Map(),edges=new Map(),lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
  let volume=0;
  for(let i=0;i<count;i++){
    const off=84+50*i+12,tri=[0,1,2].map(j=>[0,1,2].map(k=>view.getFloat32(off+12*j+4*k,true)));
    const [a,b,c]=tri,bc=M.cross(b,c);volume+=a.reduce((s,v,k)=>s+v*bc[k],0)/6;
    const face=tri.map(p=>{
      p.forEach((v,k)=>{assert.ok(Number.isFinite(v));lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);});
      const key=p.join(',');if(!ids.has(key))ids.set(key,ids.size);return ids.get(key);
    });
    for(let k=0;k<3;k++){
      const a=face[k],b=face[(k+1)%3],dir=a<b?1:-1,key=Math.min(a,b)+','+Math.max(a,b);
      assert.notEqual(a,b);
      const prior=edges.get(key);
      if(prior===undefined)edges.set(key,dir);
      else{assert.equal(prior,-dir,'inconsistent winding or an edge shared more than twice');edges.set(key,0);}
    }
  }
  for(const state of edges.values())assert.equal(state,0,'open STL edge');
  assert.equal(lo[2],0);assert.ok(volume>0,'outward winding');
  return {span:hi.map((v,k)=>v-lo[k]),volume};
};
