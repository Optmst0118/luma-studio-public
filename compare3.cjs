const sharp=require('sharp'),root=(__dirname+'/')
;(async()=>{let items=[]
for(let i=0;i<3;i++){
 let left=12+334*i
 items.push({input:Buffer.from('<svg width="320" height="38"><text x="0" y="24" font-size="18" fill="#eee" font-family="Microsoft YaHei UI">'+['相同调色 · 关闭 AI','全图快速 · 512','原片分块 · 3024 × 4032'][i]+'</text></svg>'),top:8,left})
 for(let j=0;j<2;j++)items.push({input:await sharp(root+'validation/detail-'+j+'-'+i+'.png').resize(320,320).png().toBuffer(),left,top:52+j*334})
}
await sharp({create:{width:1012,height:718,channels:3,background:'#1a1b1e'}}).composite(items).png().toFile(root+'Samples/Compare.png')
})()
