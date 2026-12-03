// Complex arithmetic and a small expression parser; no JavaScript evaluation.
const SurfaceComplex=(()=>{
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const mul=(a,b)=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]];
  const div=(a,b)=>{
    const s=Math.max(Math.abs(b[0]),Math.abs(b[1]));
    if(!s)return [NaN,NaN];
    const x=b[0]/s,y=b[1]/s,d=x*x+y*y;
    return [(a[0]/s*x+a[1]/s*y)/d,(a[1]/s*x-a[0]/s*y)/d];
  };
  const abs=a=>Math.hypot(...a),arg=a=>a[0]===0&&a[1]===0?0:Math.atan2(a[1]===0?0:a[1],a[0]);
  const log=a=>[Math.log(abs(a)),arg(a)],exp=a=>{const r=Math.exp(a[0]);return [r*Math.cos(a[1]),r*Math.sin(a[1])];};
  function pow(a,b){
    if(b[1]===0&&Number.isInteger(b[0])&&Math.abs(b[0])<=1024){
      let n=Math.abs(b[0]),v=[1,0],p=a;
      while(n){if(n%2)v=mul(v,p);n=Math.floor(n/2);if(n)p=mul(p,p);}
      return b[0]<0?div([1,0],v):v;
    }
    if(abs(a)===0&&b[1]===0&&b[0]>0)return [0,0];
    return exp(mul(b,log(a)));
  }
  const sin=a=>[Math.sin(a[0])*Math.cosh(a[1]),Math.cos(a[0])*Math.sinh(a[1])];
  const cos=a=>[Math.cos(a[0])*Math.cosh(a[1]),-Math.sin(a[0])*Math.sinh(a[1])];
  const sinh=a=>[Math.sinh(a[0])*Math.cos(a[1]),Math.cosh(a[0])*Math.sin(a[1])];
  const cosh=a=>[Math.cosh(a[0])*Math.cos(a[1]),Math.sinh(a[0])*Math.sin(a[1])];
  const functions={sin,cos,tan:a=>div(sin(a),cos(a)),sinh,cosh,tanh:a=>div(sinh(a),cosh(a)),exp,log,ln:log,
    log10:a=>log(a).map(v=>v/Math.LN10),sqrt:a=>pow(a,[.5,0]),abs:a=>[abs(a),0],arg:a=>[arg(a),0],
    re:a=>[a[0],0],im:a=>[a[1],0],conj:a=>[a[0],-a[1]],sinc:a=>abs(a)<1e-12?[1,0]:div(sin(a),a),pow};
  function compile(source){
    const clean=source.trim().toLowerCase().replace(/^f\s*\(\s*z\s*\)\s*=\s*/,'')
      .replaceAll('π','pi').replaceAll('²','^2').replaceAll('³','^3').replaceAll('−','-').replaceAll('×','*').replaceAll('÷','/').replaceAll('**','^');
    if(!clean||clean.length>8192)throw Error('Enter a complex expression of up to 8192 characters.');
    const tokens=clean.match(/(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?|[a-z_][a-z0-9_]*|[^\s]/g)||[];
    let i=0;
    function atom(){
      const t=tokens[i++];
      if(t==='('){const a=sum();if(tokens[i++]!==')')throw Error('Add a closing parenthesis.');return a;}
      if(t==='z')return (x,y)=>[x,y];
      if(t==='x')return x=>[x,0];if(t==='y')return (x,y)=>[y,0];
      if(t==='i')return ()=>[0,1];if(t==='pi'||t==='e')return ()=>[t==='pi'?Math.PI:Math.E,0];
      if(t&&/^\d|^\./.test(t)&&Number.isFinite(Number(t)))return ()=>[Number(t),0];
      if(Object.hasOwn(functions,t)){
        if(tokens[i++]!=='(')throw Error('Use parentheses after '+t+'.');
        const a=sum();let b;
        if(tokens[i]===','){i++;b=sum();}
        if(tokens[i++]!==')'||(t==='pow')!==Boolean(b))throw Error(t+' takes '+(t==='pow'?'two arguments.':'one argument.'));
        return b?(x,y)=>functions[t](a(x,y),b(x,y)):(x,y)=>functions[t](a(x,y));
      }
      throw Error(t?'Unrecognized complex term “'+t+'”.':'The complex expression is incomplete.');
    }
    function power(){const a=atom();if(tokens[i]!=='^')return a;i++;const b=unary();return (x,y)=>pow(a(x,y),b(x,y));}
    function unary(){
      if(tokens[i]==='-'){i++;const a=unary();return (x,y)=>a(x,y).map(v=>-v);}
      if(tokens[i]==='+'){i++;return unary();}return power();
    }
    function product(){
      let a=unary();
      while(i<tokens.length){
        const t=tokens[i],implicit=t==='('||/^[a-z]/.test(t);
        if(!implicit&&t!=='*'&&t!=='/')break;
        if(!implicit)i++;const left=a,right=unary(),op=t==='/'?div:mul;a=(x,y)=>op(left(x,y),right(x,y));
      }return a;
    }
    function sum(){let a=product();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++]==='+'?add:sub,left=a,right=product();a=(x,y)=>op(left(x,y),right(x,y));}return a;}
    const fn=sum();if(i!==tokens.length)throw Error('Check the complex expression near “'+tokens[i]+'”.');return fn;
  }
  const components={magnitude:abs,real:a=>a[0],imaginary:a=>a[1],phase:arg,logmagnitude:a=>Math.log1p(abs(a))};
  function height(a,component='magnitude'){
    if(!Object.hasOwn(components,component))throw Error('Choose magnitude, real part, imaginary part, phase or log magnitude.');
    return components[component](a);
  }
  return {compile,height,arg};
})();
