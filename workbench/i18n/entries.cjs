// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs'),path=require('node:path')
module.exports=function entries(){
 const all=new Map()
 const filenames=fs.readdirSync(__dirname).filter(f=>f.endsWith('.tsv')&&f!=='override.tsv').sort()
 for(const f of [...filenames,'override.tsv']){
   const lines=fs.readFileSync(path.join(__dirname,f),'utf8').replace(/^\uFEFF/,'').split(/\r?\n/)
   for(const line of lines){
     if(!line.trim()||line.startsWith('#'))continue
     const [k,t]=line.split('\t')
     if(!k?.trim()||!t?.trim())throw Error('Invalid translation '+f+' '+line.slice(0,40))
     all.set(k.trim(),t.trim())
   }
 }
 return [...all]
}
