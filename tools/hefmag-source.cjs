// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// For normal offline use: node tools/hefmag-source.cjs
// To check a local copy of the unzipped original: append --check <folder>
// To regenerate data blocks from that same verified copy: append --write <folder>
// The archive checksum and the download location are recorded in docs/hefmag.md.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex')
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n')
const dataFile=path.resolve(__dirname,'../workbench/hefmag-data.js')
const noticeFile=path.resolve(__dirname,'../third-party/hefmag-notices.txt')
const checks={
 'GO.dat':'33cccc0245ba2cc59e3deaf53a539423d89d841da37c3578d50511c32ca6ea1e',
 'NO.dat':'94bd449c23f115be9d35863f81ff800d30d5318aef5731bff5cda6d7baa91ed8',
 'dataset example loops NO and GO.pdf':'73cb551b5a060bc25fee43cc7f7f2a2ed4c016806b03ac01e5113fab43ee1899'
}
function run(mode='--check',dir){
 const write=mode==='--write'
 assert(write||mode==='--check','Use --check or --write')
 if(write)assert(dir,'The extracted DOI 10.5281/zenodo.5910893 directory is required')
 const notice=read(noticeFile).trimEnd()+'\n'
 const source=read(dataFile)
 let next=source
 function replaceBlock(start,end,text){
   const offset=next.indexOf(start),from=offset+start.length,to=next.indexOf(end,from)
   assert(offset>=0&&to>=from,'Missing HEFMAG source markers')
   const previous=next.slice(from,to)
   if(text!=null)next=next.slice(0,from)+text+next.slice(to)
   return previous
 }
 assert(notice.includes('https://doi.org/10.5281/zenodo.5910893'))
 assert(notice.includes('https://creativecommons.org/licenses/by/4.0/'))
 replaceBlock('/* BEGIN HEFMAG NOTICE\n','END HEFMAG NOTICE */',notice)
 for(const [file,digest] of Object.entries(checks)){
   const original=dir?fs.readFileSync(path.join(dir,file)):null
   if(original)assert.equal(hash(original),digest,'Unexpected source file: '+file)
   if(!file.endsWith('.dat'))continue
   const text=original?.toString('ascii').replace(/\r\n/g,'\n')
   const previous=replaceBlock(file.slice(0,2)+':`\n','`',text)
   const raw=text??previous
   assert.equal(hash(raw.replace(/\n/g,'\r\n')),digest,'Changed HEFMAG sample: '+file)
   const blocks=raw.trimEnd().split('\n--\t--\n')
   assert.equal(blocks.length,3)
   for(const block of blocks)assert.equal(block.split('\n').length,4000)
 }
 if(write)fs.writeFileSync(dataFile,next)
 else assert.equal(next,source,'Outdated HEFMAG data or attribution')
}
module.exports={run}
if(require.main===module){
 run(...process.argv.slice(2))
 console.log('HEFMAG v1 verified. 2 FeSi samples, 6 loops, 24,000 measured H/J pairs.')
}
