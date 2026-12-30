const fs=require('fs')
const version=fs.readFileSync('Cargo.toml','utf8').match(/^version\s*=\s*"(\d+\.\d+\.\d+)"/m)[1]
const label=version.replace(/\.0$/,'')
const resource=fs.readFileSync('icon.rc.in','utf8').replaceAll('@TUPLE@',version.replaceAll('.',',')+',0').replaceAll('@FILE@',version+'.0').replaceAll('@LABEL@',label)
if(!fs.existsSync('icon.rc')||fs.readFileSync('icon.rc','utf8')!==resource)fs.writeFileSync('icon.rc',resource)
let a=fs.readFileSync('src/template.html','utf8'),js=['display','live','tools','ai','lab','paper','frame','folders','workflow','process','preferences','motion','rolls','album','shelf','stock','style','context','pairs','ribbon','coil','tonepad','menubar','onimage','transport','reel','deck','windows','splice','workspace','online','language'].map(n=>fs.readFileSync('src/'+n+'.js','utf8')).join('\n')+'\n'+fs.readFileSync('src/mask.js','utf8')+'\n'+fs.readFileSync('src/app.js','utf8')
const globalNames=new Set()
for(const [,name] of js.matchAll(/^(?:async )?function (\w+)\(/gm)){
 if(globalNames.has(name))throw new Error('Duplicate UI function '+name)
 globalNames.add(name)
}
new Function(js)
js=js.replace('PAPER_CATALOG',fs.readFileSync('papers.json','utf8'))
a=a.replace('</style>',':root{--luma-icon:url("data:image/png;base64,'+fs.readFileSync('src/Luma.png').toString('base64')+'")}'+fs.readFileSync('src/pro.css','utf8')+'</style>')
let names=[...a.matchAll(/data-icon=([\w-]+)/g)].map(m=>m[1]).concat(['list-checks','chevron-up','scan-face','person-standing','cloud','paintbrush','moon','cloud-sun','circle','circle-check','maximize','zoom-in','columns-2','redo-2','lock','lock-open','images','plus','folder-open','image-plus','arrow-left','check-check','aperture','film','disc-3','chevron-down','chevron-right','folder-plus','hard-drive','folder-closed','camera','memory-stick','folder-tree','folder-input','image','check','spline','blend','layers','eye','sliders-horizontal','palette','sparkles','crop','history','star','sun','trash-2','eye-off','pipette','rotate-ccw','rotate-cw','flip-horizontal','undo-2'])
let icons=Object.fromEntries(names.map(n=>[n,fs.readFileSync('node_modules/lucide-static/icons/'+n+'.svg','utf8').split('<svg').map((s,i)=>i?'<svg'+s:'').join('')]))
const bundle=a.replace('ICON_DATA',()=>JSON.stringify(icons))+'\n'+js+'</script></html>'
fs.writeFileSync('src/index.html',bundle.replaceAll('LUMA_RELEASE','Luma '+label))

