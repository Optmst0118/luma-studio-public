// Run from studio with playwright-core installed here or in the UI harness.
const fs=require('fs')
const {chromium}=require(require.resolve('playwright-core',{paths:[__dirname,__dirname+'/../ui-check']}))
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
 try{
  const page=await browser.newPage()
  const sizes=[16,20,24,32,40,48,64,96,128,256]
  const images=await page.evaluate(async({data,sizes})=>{
   const img=new Image()
   img.src='data:image/svg+xml;base64,'+data
   await img.decode()
   const source=document.createElement('canvas')
   source.width=source.height=1024
   source.getContext('2d').drawImage(img,0,0,1024,1024)
   return sizes.map(n=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=n
    const ctx=canvas.getContext('2d')
    ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,n,n)
    return {png:canvas.toDataURL().split(',')[1],rgba:n===64?[...ctx.getImageData(0,0,n,n).data]:null}
   })
  },{data:fs.readFileSync('src/Luma.svg').toString('base64'),sizes})
  const header=Buffer.alloc(6+sizes.length*16),chunks=[header]
  header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4)
  let off=header.length
  images.forEach(({png,rgba},i)=>{
   const n=sizes[i],start=6+16*i,b=Buffer.from(png,'base64')
   header[start]=header[start+1]=n%256
   header.writeUInt16LE(1,start+4);header.writeUInt16LE(32,start+6)
   header.writeUInt32LE(b.length,start+8);header.writeUInt32LE(off,start+12)
   if(rgba)fs.writeFileSync('src/icon.rgba',Buffer.from(rgba))
   if(n===256)fs.writeFileSync('src/Luma.png',b)
   chunks.push(b);off+=b.length
  })
  fs.writeFileSync('src/Luma.ico',Buffer.concat(chunks))
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
