// Bundle the dependency-free source into one portable offline page.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=n=>fs.readFileSync(path.join(__dirname,'dist',n),'utf8');
const html=read('index.html')
  .replaceAll('"mark.svg"','"data:image/svg+xml;base64,'+Buffer.from(read('mark.svg')).toString('base64')+'"')
  .replace('class="brand" href="./"','class="brand" href="#"')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
  .replace(/<script defer src="([^"]+)"><\/script>/g,(_,n)=>n==='app.js'?
    '<script>document.addEventListener("DOMContentLoaded",()=>{'+read(n)+'});</script>':
    '<script>'+read(n)+'</script>');
for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
fs.writeFileSync(path.join(__dirname,'../Surface Lab.html'),html);
console.log('Built Surface Lab.html ('+Buffer.byteLength(html)+' bytes).');
