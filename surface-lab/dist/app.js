(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const paths={
    cube:'M12 3 21 8v9l-9 5-9-5V8z M3 8l9 5 9-5 M12 13v9 M7 5.8l9 5',
    library:'M3 4h6v7H3z M14 4h7v7h-7z M3 15h6v6H3z M14 15h7v6h-7z',
    path:'M4 18 9 9l6 6 5-11 M3 18h2v2H3z M8 7h2v2H8z M14 14h2v2h-2z M19 3h2v2h-2z',
    book:'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1z M12 6v14',
    download:'M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5',
    chevron:'m6 9 6 6 6-6',expand:'M9 4H4v5 M15 4h5v5 M4 15v5h5 M15 20h5v-5',
    reset:'M4 10a8 8 0 1 1 1.5 8 M4 4v6h6',plus:'M12 5v14 M5 12h14',minus:'M5 12h14',
    sliders:'M4 6h7m4 0h5 M4 12h3m4 0h9 M4 18h10m4 0h2 M11 3.5v5 M7 9.5v5 M14 15.5v5',
    mouse:'M7 10V8a5 5 0 0 1 10 0v7a5 5 0 0 1-10 0z M12 4v5',
    mesh:'m3 18 9-14 9 14z M7 12h10 M7 12l5 6 5-6',arrow:'M4 12h15 M14 7l5 5-5 5',
    close:'M5 5l14 14 M19 5 5 19',check:'m5 12 4 4L19 6'
  };
  function icon(name){return '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';}
  document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
  const {presets,compile}=SurfaceMath,{sample,solid,binarySTL}=SurfaceGeometry, draw=SurfaceRender.draw;
  const camera={az:-.67,el:.43,zoom:1};
  const colors=[['Violet','#ab82ff'],['Seafoam','#57d5c7'],['Apricot','#f4ae77'],['Blue','#7da9ff'],['Rose','#f38fc0']];
  let spec,presetId,color,mesh,printMesh,valid=true,mode='surface',result,fn,optimizing=false,redrawId=0,toastTimer;
  const number=v=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(v);
  const integer=v=>new Intl.NumberFormat('en-US').format(v);
  const value=id=>$(id).valueAsNumber;
  const config=()=>({width:value('width'),relief:value('relief'),base:value('base'),tubeRadius:value('tubeRadius'),construction:$('construction').value,meshing:$('meshing').value,tolerance:value('tolerance'),fuse:$('fuse').checked,fusionCell:value('fusionCell')});
  let originalPreset,importVersion=0;
  const pathForm=p=>['curve','ode','streamline'].includes(p.shape);
  const flowForm=p=>['ode','streamline'].includes(p.shape);
  const newForm=p=>pathForm(p)||['spherical','revolution','cylindrical'].includes(p.shape);
  const equationMode=p=>['implicit','complex'].includes(p.shape)||newForm(p)?p.shape:p.shape?'parametric':'height';
  function name(){return presetId?originalPreset.name:'Custom surface';}
  function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2600);}
  function fieldError(id,message){$(id).textContent=message||'';$(id).hidden=!message;}
  function meshSolid(){const c=config();return solid(mesh,c.width,c.relief,c.base,c.construction,c);}
  const usesPrintMesh=()=>mode==='print'||pathForm(spec)||mode==='wire'&&($('meshing').value==='adaptive'||$('fuse').checked);
  function adaptiveSummary(m){
    if(!m?.adaptive)return 'Adjust print settings to generate the adaptive mesh.';
    const a=m.adaptive,reduction=100*(1-(84+50*a.after)/(84+50*a.before));
    return integer(a.after)+' of '+integer(a.before)+' triangles · '+(a.after===a.before?'no reduction at this tolerance':number(reduction)+'% smaller STL')+
      (a.tolerance<a.requestedTolerance?' · '+number(a.tolerance)+' mm tolerance to protect thin walls.':'.');
  }
  function adaptiveControls(){
    const adaptive=$('meshing').value==='adaptive';
    $('toleranceLabel').hidden=!adaptive;$('tolerance').disabled=!adaptive;
    $('adaptiveHint').hidden=!adaptive;$('meshSavings').hidden=!adaptive;
    $('exportMeshing').value=$('meshing').value;
    $('exportTolerance').value=$('tolerance').value;
    $('exportToleranceLabel').hidden=!adaptive;$('exportTolerance').disabled=!adaptive;
    $('exportSavings').hidden=!adaptive;
  }
  function updateFaceCount(){
    const displayed=usesPrintMesh()?printMesh:mesh;
    $('faceCount').textContent=displayed?integer(displayed.faces.length)+' triangles':'Adjust print settings';
  }
  function drawMain(){
    if(!mesh)return;
    const c=config(), previewPrint=usesPrintMesh()&&valid;
    draw($('plot'),mesh,{...camera,...c,color,mode,base:previewPrint&&printMesh&&!spec.shape?c.base:0,solid:previewPrint?printMesh:null,path:result?.path,fn});
  }
  function redraw(){cancelAnimationFrame(redrawId);redrawId=requestAnimationFrame(drawMain);}
  function resetCamera(){Object.assign(camera,{az:-.67,el:.43,zoom:1});$('view').value='orbit';redraw();}
  function resetStart() {
    if(spec.shape||!spec.domain)return;
    const [a,b,c,d]=spec.domain;
    for (const [id,min,max] of [['startX',a,b],['startY',c,d]]){
      $(id).min=min;$(id).max=max;$(id).value=Number((min+(max-min)*.67).toPrecision(6));
    }
  }
  function clearResult(){result=null;$('optResult').textContent='';}
  function updateTitle(){
    $('plotName').textContent=name();
    const labels={implicit:'IMPLICIT SURFACE',curve:'CURVE & TUBE',spherical:'SPHERICAL SURFACE',revolution:'SURFACE OF REVOLUTION',cylindrical:'CYLINDRICAL SURFACE',ode:'ODE TRAJECTORY',streamline:'VECTOR STREAMLINES',complex:'COMPLEX FUNCTION'};
    $('plotType').textContent=labels[spec.shape]??(spec.shape?'PARAMETRIC SURFACE':'EXPLICIT SURFACE');
    document.querySelector('.surface-tag>span').style.background=color;
    for(const card of document.querySelectorAll('.preset-card')){
      const chosen=card.dataset.id===presetId;
      card.classList.toggle('chosen',chosen);card.setAttribute('aria-pressed',chosen);
    }
  }
  function colorControls(){
    $('swatches').replaceChildren();
    const choices=colors.some(([,v])=>v===color)?colors:[...colors.slice(0,4),['Preset color',color]];
    for(const [label,v] of choices){
      const b=document.createElement('button');b.className='swatch'+(v===color?' chosen':'');
      b.style.setProperty('--swatch',v);b.style.background=v;b.title=label;b.setAttribute('aria-label',label+' surface color');
      b.setAttribute('aria-pressed',v===color);b.onclick=()=>{color=v;colorControls();updateTitle();redraw();};$('swatches').append(b);
    }
  }
  function domainControls(){
    $('domainInputs').replaceChildren();
    $('domainTitle').textContent=spec.shape==='ode'?'Time range':spec.shape==='streamline'?'Plot bounds':'Domain';
    $('domainHint').textContent=spec.shape==='ode'?'START / END':'MIN / MAX';
    const axes={implicit:['x','y','z'],curve:['t'],spherical:['theta','phi'],revolution:['t','theta'],cylindrical:['z','theta'],ode:['t'],streamline:['x','y','z'],complex:['Re(z)','Im(z)']}[spec.shape]??(spec.shape?['u','v']:['x','y']);
    for(const [idx,axis] of axes.entries()){
      const row=document.createElement('div');row.className='number-pair';
      row.innerHTML='<span>'+({theta:'θ',phi:'φ'}[axis]??axis)+'</span><input type="number" step="any" aria-label="'+axis.toUpperCase()+' minimum"><span class="to">→</span><input type="number" step="any" aria-label="'+axis.toUpperCase()+' maximum">';
      [...row.querySelectorAll('input')].forEach((input,k)=>{input.value=spec.domain[idx*2+k];input.oninput=()=>{spec.domain[idx*2+k]=input.valueAsNumber;refresh();if(valid)resetStart();};});
      $('domainInputs').append(row);
    }
  }
  function sampling(){
    const density=value('resolution');
    if(!spec.grid)return [density,density];
    const max=Math.max(...spec.grid);
    return spec.grid.map(n=>Math.max(4,Math.round(n*density/max)));
  }
  function refresh(readyMesh){
    clearResult();valid=false;$('flowInfo').textContent='';
    try{
      mesh=readyMesh??sample(spec,...sampling());
      $('flowInfo').textContent=mesh.integrationInfo??'';
      fn=spec.shape?null:compile(spec.formula);valid=true;
      $('expression').setAttribute('aria-invalid','false');
      refreshPrintMesh();
    }catch(err){
      fieldError('error',err.message);$('expression').setAttribute('aria-invalid','true');
      $('faceCount').textContent='Last valid preview';
    }
    $('exportButton').disabled=!valid;$('runOpt').disabled=!valid||Boolean(spec.shape);
    const sizes=valid?[mesh.n,mesh.nv]:sampling();
    $('resValue').textContent=spec.shape==='implicit'?value('resolution')+'³ cells':pathForm(spec)?value('resolution')+' segments / path':sizes.join(' × ');
    $('resolution').style.setProperty('--fill',((value('resolution')-Number($('resolution').min))/(Number($('resolution').max)-Number($('resolution').min))*100)+'%');
    updateTitle();redraw();
  }
  function refreshPrintMesh(){
    try{printMesh=meshSolid();fieldError('error','');}
    catch(err){printMesh=null;fieldError('error',err.message+' Open Export STL to adjust the settings.');}
    $('meshSavings').textContent=adaptiveSummary(printMesh);
    updateFaceCount();
  }
  function choose(p,readyMesh){
    originalPreset=p;importVersion++;fieldError('importError','');
    presetId=p.id;spec={...p,domain:p.domain?.slice()};color=p.color;
    const type=equationMode(p),implicit=type==='implicit',parametric=type==='parametric';
    const curve=pathForm(p),flow=flowForm(p),form=newForm(p),tuple=parametric||curve||type==='revolution';
    $('equationMode').value=type;
    $('expression').value=spec.formula;
    $('expression').rows=tuple?Math.min(8,Math.max(3,p.formula.split('\n').length+1)):p.formula.length>40?2:1;
    $('expression').classList.toggle('parametric-expression',tuple);
    $('parametricHelp').hidden=!parametric;$('implicitHelp').hidden=!implicit;
    $('formHelp').hidden=!form&&type!=='complex';
    $('formHelp').textContent={
      curve:'Enter (x, y, z) using t. Matching endpoints join into a loop. Set tube radius and solid or hollow construction in Export STL.',
      spherical:'Enter a positive radius using theta and phi, in radians. Theta runs north to south (0 to pi); phi runs around the equator (0 to 2*pi).',
      revolution:'Enter (radius, height) using t. The profile revolves around Z; theta controls the sweep in radians. Use Export STL to add a wall.',
      cylindrical:'Enter a positive radius using theta and z. Theta is the angle around Z, in radians; z is height. Export as a filled shape or a thickened wall.',
      ode:'Enter (dx/dt, dy/dt, dz/dt) using x, y, z and optional time t. Each initial state applies at the start of the time range. Export the trajectory as a tube.',
      streamline:'Enter (vx, vy, vz) using x, y and z. Seed points trace the field inside the plotting bounds. Length is measured in graph units along each path.',
      complex:'Enter f(z) with z = x + iy, for example z^3 - 1 or sin(z). Choose the height below. Roots, powers and logarithms use principal values. Keep poles outside the domain.'
    }[type]??'';
    $('tubeSidesField').hidden=!curve;$('tubeSides').value=p.tubeSides??24;
    $('flowControls').hidden=!flow;$('streamControls').hidden=type!=='streamline';
    $('complexControls').hidden=type!=='complex';$('component').value=p.component??'magnitude';$('phaseColor').checked=p.phaseColor!==false;
    $('phaseLegend').hidden=type!=='complex'||!$('phaseColor').checked;
    $('seedLabel').textContent=type==='streamline'?'Seed points (x, y, z)':'Initial states (x, y, z)';
    $('seeds').value=Array.isArray(p.seeds)?p.seeds.map(s=>s.join(', ')).join('\n'):p.seeds??'1, 0, 0';
    $('solverTolerance').value=(p.solverTolerance??.000001).toExponential();$('direction').value=p.direction??'forward';$('traceLength').value=p.traceLength??12;
    $('width').value=100;$('relief').value=p.relief;$('base').value=flow?Math.max(.1,(p.tubeRadius??.6)/3):curve?1:2;$('tubeRadius').value=p.tubeRadius??2.5;
    $('meshing').value='uniform';$('tolerance').value=.1;$('fuse').checked=false;$('fusionCell').value=1;fusionControls();adaptiveControls();
    $('resolution').min=implicit?8:curve?32:p.grid?4:16;$('resolution').max=implicit?48:flow?2048:curve?512:p.grid?Math.max(256,...p.grid):128;$('resolution').step=flow?32:curve?16:p.grid?1:4;
    $('resolution').value=implicit?24:flow?p.resolution??512:curve?192:p.grid?Math.max(...p.grid):64;$('construction').value=form&&!curve?'shell':'base';
    domainControls();colorControls();resetStart();resetCamera();refresh(readyMesh);setOptimizer(optimizing);
  }
  $('equationMode').onchange=()=>choose(presets.find(p=>equationMode(p)===$('equationMode').value));
  $('expression').oninput=()=>{
    spec.formula=$('expression').value;
    presetId=originalPreset.formula===spec.formula?originalPreset.id:null;
    refresh();
  };
  $('resolution').oninput=()=>refresh();
  $('tubeSides').onchange=()=>{spec.tubeSides=Number($('tubeSides').value);refresh();};
  $('seeds').onchange=()=>{spec.seeds=$('seeds').value;refresh();};
  $('solverTolerance').onchange=()=>{spec.solverTolerance=Number($('solverTolerance').value);refresh();};
  $('direction').onchange=()=>{spec.direction=$('direction').value;refresh();};
  $('traceLength').onchange=()=>{spec.traceLength=value('traceLength');refresh();};
  $('component').onchange=()=>{spec.component=$('component').value;refresh();};
  $('phaseColor').onchange=()=>{spec.phaseColor=$('phaseColor').checked;if(mesh)mesh.phaseColor=spec.phaseColor;$('phaseLegend').hidden=!spec.phaseColor;redraw();};
  let adaptiveTimer;
  function adaptiveChanged(){
    clearTimeout(adaptiveTimer);adaptiveControls();
    if($('meshing').value==='adaptive')$('meshSavings').textContent='Building adaptive mesh…';
    adaptiveTimer=setTimeout(()=>{if(valid){refreshPrintMesh();redraw();}},180);
  }
  $('meshing').onchange=adaptiveChanged;$('tolerance').oninput=adaptiveChanged;
  $('resetControls').onclick=()=>{choose(originalPreset);toast('Surface defaults restored');};
  $('importButton').onclick=()=>$('originFile').click();
  $('originFile').onchange=async()=>{
    const file=$('originFile').files[0];if(!file)return;
    const ticket=++importVersion;$('originFile').value='';
    try{
      if(file.size>262144)throw Error('Choose a definition smaller than 256 KiB.');
      const bytes=new Uint8Array(await file.arrayBuffer());
      const encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
      if(ticket!==importVersion)return;
      const imported=SurfaceOrigin.parse(new TextDecoder(encoding,{fatal:true}).decode(bytes),file.name);
      const sampled=sample(imported,...imported.grid);
      optimizing=false;choose(imported,sampled);toast('Imported '+imported.name);
    }catch(err){if(ticket===importVersion)fieldError('importError','Import failed. '+err.message);}
  };
  function setOptimizer(active){
    optimizing=active;$('studioNav').classList.toggle('active',!active);$('optimizerNav').classList.toggle('active',active);
    $('editorPane').hidden=active;$('optimizerPane').hidden=!active;
    $('controlsTitle').innerHTML=icon(active?'path':'sliders')+(active?'Surface optimizer':'Surface controls');
    if(active&&spec.shape)$('optResult').textContent='Select a height graph from the preset library to search its x and y domain.';
    if(active&&!valid)$('optResult').textContent='Correct the equation or domain in Studio to run a search.';
  }
  $('studioNav').onclick=()=>setOptimizer(false);$('optimizerNav').onclick=()=>setOptimizer(true);
  $('optForm').onsubmit=e=>{
    e.preventDefault();if(!valid||spec.shape)return;
    try{
      result=SurfaceOptimize.search(fn,spec.domain,[value('startX'),value('startY')],$('method').value,$('goal').value);
      const answer=document.createElement('strong');answer.textContent='z = '+Number(result.z.toPrecision(7));
      $('optResult').replaceChildren(answer,document.createTextNode('x = '+number(result.x)+'  ·  y = '+number(result.y)+'  ·  '+result.reason+' ('+result.iterations+' iterations)'));
      redraw();
    }catch(err){$('optResult').textContent=err.message;}
  };
  ['method','goal','startX','startY'].forEach(id=>$(id).oninput=()=>{clearResult();redraw();});
  document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
    mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(el=>{el.classList.toggle('selected',el===b);el.setAttribute('aria-pressed',el===b);});
    if(valid)updateFaceCount();
    redraw();
  });
  const thumbMeshes=new Map();
  function thumb(canvas,p){
    if(!thumbMeshes.has(p.id))thumbMeshes.set(p.id,sample(p,flowForm(p)?192:p.shape==='curve'?96:p.shape==='implicit'?12:p.shape?32:26));
    draw(canvas,thumbMeshes.get(p.id),{mini:true,color:p.color,relief:p.relief,el:p.shape==='torus'?.61:.43});
  }
  function renderCards(container,items){
    container.replaceChildren();
    if(!items.length){const p=document.createElement('p');p.className='empty';p.textContent='No matching surfaces.';container.append(p);return;}
    for(const p of items){
      const card=document.createElement('button');card.className='preset-card';card.dataset.id=p.id;card.style.setProperty('--tint',p.color+'14');
      card.innerHTML='<div class="preset-image"><canvas aria-hidden="true"></canvas><span class="chosen-mark">'+icon('check')+'</span></div><div class="card-info"><span class="card-name">'+p.name+'</span><span class="card-category">'+p.category+'</span></div>';
      card.onclick=()=>{if($('libraryDialog').open)$('libraryDialog').close();choose(p);};
      container.append(card);thumb(card.querySelector('canvas'),p);
    }
    updateTitle();
  }
  for(const cat of [...new Set(presets.map(p=>p.category))])$('category').add(new Option(cat,cat));
  function filterLibrary(){
    const query=$('search').value.trim().toLowerCase(), category=$('category').value;
    renderCards($('allCards'),presets.filter(p=>(category==='All categories'||p.category===category)&&(p.name+' '+p.category+' '+p.formula).toLowerCase().includes(query)));
  }
  function openLibrary(){$('libraryDialog').showModal();filterLibrary();$('search').focus();}
  $('libraryNav').onclick=openLibrary;$('browseButton').onclick=openLibrary;$('search').oninput=filterLibrary;$('category').onchange=filterLibrary;
  $('guideButton').onclick=()=>$('guideDialog').showModal();
  for(const d of document.querySelectorAll('dialog')){
    d.querySelector('.close').onclick=()=>d.close();
    d.addEventListener('click',e=>{if(e.target!==d)return;const rect=d.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)d.close();});
  }
  let savedPrintSettings;
  function showConstructionFields(){
    const implicit=spec.shape==='implicit',form=newForm(spec),curve=pathForm(spec),height=!spec.shape||spec.shape==='complex';
    const shell=(height||implicit||form)&&$('construction').value==='shell';
    const closed=mesh.periodicU&&mesh.periodicV;
    $('constructionLabel').hidden=!height&&!implicit&&!form;
    $('construction').options[0].textContent=curve?'Solid tube':form?'Filled solid':implicit?'Filled region':'Flat base';
    $('construction').options[1].textContent=curve?'Hollow tube':'Thickened surface';
    $('implicitPrintHint').hidden=!implicit||shell;
    $('reliefLabel').hidden=implicit||form;$('relief').disabled=implicit||form;
    $('tubeRadiusLabel').hidden=!curve;$('tubeRadius').disabled=!curve;
    $('shellHint').hidden=!shell||curve;
    $('formPrintHint').hidden=!form;
    $('formPrintHint').textContent=curve?
      'Size sets the longest side of all centerlines together. Radius is added in millimeters. Solid tubes have capped ends; hollow tubes leave a bore through each end. Enable Fuse intersections to join overlapping material.':
      shell?'All axes scale together. The wall follows both sides of the surface and joins at open rims; a closed surface encloses a hollow cavity.':
      'All axes scale together. Full cylindrical and revolution surfaces close their end rims with flat caps. Partial sweeps and spherical patches need Thickened surface.';
    $('twistHint').hidden=!mesh.twisted&&!mesh.collapsedBoundary;
    $('twistHint').textContent=mesh.twisted?'The surface twists through itself. Export creates a wall with an approximate thickness and fuses the crossing.':'A surface edge meets at a point. Export creates a wall of approximate thickness and joins overlapping regions.';
    $('thicknessLabel').hidden=implicit||form?!shell:Boolean(spec.shape)&&closed&&!mesh.twisted&&!mesh.collapsedBoundary;
    $('base').disabled=$('thicknessLabel').hidden;
    $('thicknessName').textContent=mesh.radialWall?'Radial wall':!height||shell?'Wall thickness':'Base thickness';
    $('widthName').textContent=curve?'Curve longest side':form?'Surface longest side':shell?'Graph XY span':'Longest XY side';
  }
  let exportTimer;
  function fusionControls(){
    const enabled=$('fuse').checked;
    $('fusionCellLabel').hidden=!enabled;$('fusionCell').disabled=!enabled;
    $('fusionHint').hidden=!enabled;$('fusionInfo').hidden=!enabled;
  }
  function queueExport(){
    clearTimeout(exportTimer);
    if($('meshing').value!=='adaptive'&&!$('fuse').checked){updateExport();return;}
    $('download').disabled=true;$('dimensions').textContent='Calculating…';$('fileSize').textContent='—';
    $('exportSavings').textContent='Building print mesh…';$('fusionInfo').textContent='Fusing material…';fieldError('exportError','');
    exportTimer=setTimeout(()=>{if($('exportDialog').open)updateExport();},180);
  }
  function updateExport(){
    try{
      if(!$('exportForm').checkValidity())throw Error('Enter print dimensions within the indicated ranges.');
      const c=config(),m=meshSolid(), min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
      for(const p of m.vertices)for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}
      $('dimensions').textContent=max.map((v,k)=>number(v-min[k])).join(' × ')+' mm';
      $('fileSize').textContent=integer(m.faces.length)+' faces · '+number((84+50*m.faces.length)/1e6)+' MB';
      $('exportSavings').textContent=adaptiveSummary(m);
      $('fusionInfo').textContent=m.fusion?'Fused at '+number(m.fusion.cellSize)+' mm · '+integer(m.fusion.components)+' boundary shell'+(m.fusion.components===1?'':'s')+' (including any enclosed cavities).':'';
      draw($('exportCanvas'),mesh,{mini:true,...c,color,solid:m,base:!spec.shape?c.base:0});
      fieldError('exportError','');$('download').disabled=false;return m;
    }catch(err){
      fieldError('exportError',err.message);$('download').disabled=true;$('dimensions').textContent='—';$('fileSize').textContent='—';
      $('exportSavings').textContent='Adjust print settings to generate the adaptive mesh.';
      $('fusionInfo').textContent='Adjust the fusion settings to build the mesh.';
      const canvas=$('exportCanvas');canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
      return null;
    }
  }
  $('exportButton').onclick=()=>{
    if(!valid)return;
    savedPrintSettings=config();$('exportName').textContent=name();
    showConstructionFields();fusionControls();adaptiveControls();
    $('exportDialog').showModal();queueExport();
  };
  for(const id of ['width','relief','base','tubeRadius'])$(id).oninput=queueExport;
  $('construction').onchange=()=>{showConstructionFields();queueExport();};
  $('fuse').onchange=()=>{
    if($('fuse').checked){
      const c=config(),feature=pathForm(spec)?c.construction==='shell'?Math.min(c.base,c.tubeRadius-c.base):c.tubeRadius:c.base;
      if(feature>0)$('fusionCell').value=Math.max(.02,Math.min(c.fusionCell,feature/2));
    }
    fusionControls();queueExport();
  };$('fusionCell').oninput=queueExport;
  $('exportMeshing').onchange=()=>{$('meshing').value=$('exportMeshing').value;adaptiveControls();queueExport();};
  $('exportTolerance').oninput=()=>{$('tolerance').value=$('exportTolerance').value;queueExport();};
  $('exportDialog').addEventListener('close',()=>{
    clearTimeout(exportTimer);
    if(!savedPrintSettings)return;
    for(const [id,v] of Object.entries(savedPrintSettings))if(id==='fuse')$(id).checked=v;else $(id).value=v;
    $('base').disabled=false;$('relief').disabled=false;fusionControls();adaptiveControls();refreshPrintMesh();redraw();
  });
  $('exportForm').onsubmit=e=>{
    e.preventDefault();const m=updateExport();if(!m)return;
    try{
      const file=binarySTL(m,name());const url=URL.createObjectURL(new Blob([file],{type:'model/stl'}));
      const shell=(!spec.shape||['implicit','complex'].includes(spec.shape)||newForm(spec))&&$('construction').value==='shell';
      const suffix=(pathForm(spec)?'-radius-'+value('tubeRadius')+'mm':'')+(shell?'-wall-'+value('base')+'mm':'')+
        ($('fuse').checked?'-fused':'')+($('meshing').value==='adaptive'?'-adaptive':'');
      const a=document.createElement('a');a.href=url;a.download=(presetId||'custom-surface')+'-'+value('width')+'mm'+suffix+'.stl';
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      savedPrintSettings=config();$('exportDialog').close();toast('STL export ready · '+integer(m.faces.length)+' triangles');
    }catch(err){fieldError('exportError',err.message);}
  };
  function zoom(f){camera.zoom=Math.max(.4,Math.min(3,camera.zoom*f));redraw();}
  $('zoomIn').onclick=()=>zoom(1.15);$('zoomOut').onclick=()=>zoom(1/1.15);$('resetView').onclick=resetCamera;
  function orbit(dx,dy){camera.az+=dx;camera.el=Math.max(-1.48,Math.min(1.56,camera.el+dy));$('view').value='orbit';redraw();}
  const canvas=$('plot');let drag=null;
  canvas.onpointerdown=e=>{if(!e.isPrimary)return;drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(!drag||!e.isPrimary)return;orbit((e.clientX-drag[0])*.009,(e.clientY-drag[1])*.007);drag=[e.clientX,e.clientY];};
  canvas.onlostpointercapture=()=>drag=null;
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-Math.sign(e.deltaY)*.08));},{passive:false});
  canvas.onkeydown=e=>{
    const actions={ArrowLeft:()=>orbit(-.08,0),ArrowRight:()=>orbit(.08,0),ArrowUp:()=>orbit(0,.08),ArrowDown:()=>orbit(0,-.08),'+':()=>zoom(1.1),'=':()=>zoom(1.1),'-':()=>zoom(1/1.1),'0':resetCamera};
    if(Object.hasOwn(actions,e.key)){e.preventDefault();actions[e.key]();}
  };
  $('view').onchange=()=>{const angles={orbit:[-.67,.43],top:[0,Math.PI/2],front:[0,0],iso:[-Math.PI/4,.61548]};[camera.az,camera.el]=angles[$('view').value];redraw();};
  $('fullscreen').onclick=async()=>{
    const v=$('viewport');if(document.fullscreenElement){await document.exitFullscreen();return;}
    if(v.classList.contains('expanded')){v.classList.remove('expanded');return;}
    try{await v.requestFullscreen();}catch{v.classList.add('expanded');}
  };
  document.addEventListener('keydown',e=>{if(e.key==='Escape')$('viewport').classList.remove('expanded');});
  new ResizeObserver(redraw).observe(canvas);
  new ResizeObserver(()=>document.querySelectorAll('.preset-card canvas').forEach(c=>thumb(c,presets.find(p=>p.id===c.closest('button').dataset.id)))).observe($('cards'));
  choose(presets[0]);renderCards($('cards'),presets.slice(0,5));
})();
