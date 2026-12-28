// SPDX-License-Identifier: GPL-3.0-only
// One self-contained pair of magnet properties and a steel B-H table.
// The numeric bounds are input limits for the concept model, not ratings.
(function(root){
 'use strict'
 const maxPoints=2048,maxText=262144,maxErrors=8
 const example=Object.freeze({
   name:'表贴永磁演示组合（合成）',
   source:'手工构造的磁体参数与铁心磁化曲线，仅供演示，无对应真实牌号。',
   br20:1.15,alpha:-.11,muR:1.05,
   bh:Object.freeze([
    [0,0],[.1,18],[.2,31],[.4,53],[.6,77],[.8,108],[1,150],[1.2,217],
    [1.3,280],[1.4,398],[1.5,650],[1.55,960],[1.6,1460],[1.65,2240],
    [1.7,3450],[1.75,5300],[1.8,8130],[1.85,12400],[1.9,18700],[1.95,28000],
    [2,41600],[2.05,61400],[2.1,86800],[2.15,117800],[2.2,153000]
   ].map(row=>Object.freeze(row)))
 })
 function number(value){
   if(typeof value==='string'){
     const text=value.trim()
     if(text.length>64||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(text))return NaN
     value=Number(text)
     if(value===0&&/[1-9]/.test(text.split(/[eE]/)[0]))return NaN
   }
   return Number.isFinite(value)?value||0:NaN
 }
 const badTable=message=>({ok:false,errors:[message],bh:[]})
 const badMaterial=errors=>({ok:false,errors,material:null,br:null})

 // Keep row numbers from pasted text, including blank lines and the header.
 // Validate the original order. Never sort, fill gaps, or extend either end.
 function table(rows,lines){
   if(!Array.isArray(rows))return badTable('请提供铁心 B-H 曲线的两列数据。')
   if(rows.length>maxPoints)return badTable('B-H 曲线最多支持 '+maxPoints+' 个数据点。')
   const bh=[],errors=[]
   for(let i=0;i<rows.length&&errors.length<maxErrors;i++){
     const row=rows[i]
     const fail=t=>errors.push('B-H 第 '+(lines?lines[i]:i+1)+' 行，'+t)
     if(!Array.isArray(row)||row.length!==2){fail('请按 B、H 的顺序填写两列。');continue}
     const b=number(row[0]),h=number(row[1])
     if(!Number.isFinite(b)||!Number.isFinite(h)){fail('两列均须填写有限数值，单位分别为 T 和 A/m。');continue}
     if(b<0||b>3||h<0||h>1e7){fail('B 须在 0～3 T，H 须在 0～10000000 A/m。');continue}
     if(i===0&&(b!==0||h!==0)){fail('首个数据点须为原点 0、0。');continue}
     const prev=bh[bh.length-1]
     if(prev&&(b<=prev[0]||h<=prev[1])){fail('B、H 两列都须严格递增，不能重复或回退。');continue}
     bh.push([b,h])
   }
   if(!errors.length&&bh.length<2)return badTable('B-H 曲线至少需要原点和一个正值点。')
   return {ok:!errors.length,errors,bh:errors.length?[]:bh}
 }

 function label(value,max,multiline){
   if(typeof value!=='string')return ''
   const s=value.trim()
   if(s.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s))return ''
   return multiline||!/[\r\n\t]/.test(s)?s:''
 }
 function validate(m,magnetTemp=20){
   if(!m||typeof m!=='object'||Array.isArray(m))return badMaterial(['请提供单个材料组合。'])
   const errors=[]
   const name=label(m.name,80,false),source=label(m.source,500,true)
   if(!name)errors.push('请填写 1～80 个字符的单行材料组合名称。')
   if(!source)errors.push('请填写 1～500 个字符的材料来源说明。')
   function read(value,title,min,max,unit){
     const v=number(value)
     if(!(v>=min&&v<=max))errors.push(title+'须在 '+min+'～'+max+unit+' 范围内。')
     return v
   }
   const br20=read(m.br20,'20 ℃ 剩磁',.1,1.6,' T')
   const alpha=read(m.alpha,'剩磁线性温度系数',-1,1,' %/℃')
   const muR=read(m.muR,'磁体回复相对磁导率',1,10,'')
   const temp=read(magnetTemp,'磁体温度',-40,250,' ℃')
   // Carry the coefficient's validity interval with the numerical material.
   // This also works for offline projects without a manufacturer catalogue.
   let alphaRange
   if(Object.hasOwn(m,'alphaRange')){
     const v=m.alphaRange
     const lo=number(v?.[0]),hi=number(v?.[1])
     if(!Array.isArray(v)||v.length!==2||!(lo>=-40&&lo<=20&&hi>=20&&hi<=250&&hi>lo)){
       errors.push('剩磁温度系数的适用温区须为包含 20 ℃ 的递增区间，端点应在 −40～250 ℃ 以内。')
     }else{
       alphaRange=[lo,hi]
       if(temp<lo||temp>hi)errors.push('磁体温度超出剩磁温度系数的适用温区，未作外推。')
     }
   }
   const br=br20*((100+alpha*(temp-20))/100)
   if(!errors.length&&(br<.1||br>1.6))errors.push('温度修正后的剩磁超出 0.1～1.6 T，请核对磁体温度与系数单位。')
   const checked=table(m.bh)
   if(errors.length||!checked.ok)return badMaterial(errors.concat(checked.errors))
   return {ok:true,errors,material:{name,source,br20,alpha,muR,...(alphaRange?{alphaRange}:{}),bh:checked.bh},br}
 }

 function cell(s){
   const v=s.trim()
   return v.length>=2&&v.startsWith('"')&&v.endsWith('"')?v.slice(1,-1).trim():v
 }
 function header(line){
   // Only skip a recognised header, so a broken first data row, H/B
   // reversal, or columns in mT and kA/m cannot disappear on import.
   if(line.length>512)return false
   const sep=/[,，]/.test(line)?/[,，]/:line.includes('\t')?'\t':/\s+(?=H|磁场强度)/i
   const cols=line.trim().split(sep,3)
   if(cols.length!==2)return false
   const [b,h]=cols.map(v=>cell(v).replace(/[\s_()[\]（）/]/g,'').toUpperCase())
   return /^(?:B|磁通密度B?|磁感应强度B?|磁密B?)T?$/.test(b)&&/^(?:H|磁场强度H?)(?:AM)?$/.test(h)
 }
 function parseBH(text){
   if(typeof text!=='string'||text.length>maxText)return badTable('B-H 文本须为不超过 '+maxText+' 个字符的两列数据。')
   const rows=[],lines=[]
   let first=true
   for(const [i,line] of text.replace(/^\uFEFF/,'').split(/\r\n?|\n/).entries()){
     if(!line.trim())continue
     if(first){first=false;if(header(line))continue}
     if(rows.length===maxPoints)return badTable('B-H 第 '+(i+1)+' 行超过 '+maxPoints+' 个数据点上限。')
     const cells=/[,，]/.test(line)?line.split(/[,，]/,3):line.includes('\t')?line.split('\t',3):line.trim().split(/\s+/,3)
     rows.push(cells.map(cell));lines.push(i+1)
   }
   return table(rows,lines)
 }
 function formatBH(bh){
   const checked=table(bh)
   if(!checked.ok)return ''
   return 'B(T)\tH(A/m)\n'+checked.bh.map(row=>row.join('\t')).join('\n')
 }
 // Write the material fields and any supplied alpha interval. Operating temperature belongs
 // to the machine's design, and corrected Br must not replace Br at 20 °C.
 function serialize(material){
   const result=validate(material)
   if(!result.ok)throw new TypeError(result.errors.join(' '))
   return JSON.stringify(result.material,null,2)
 }
 function deserialize(text){
   if(typeof text!=='string'||text.length>maxText)return badMaterial(['材料 JSON 须为不超过 '+maxText+' 个字符的文本。'])
   let value
   try{value=JSON.parse(text.replace(/^\uFEFF/,''))}
   catch{return badMaterial(['材料 JSON 格式错误，请检查文件内容。'])}
   return validate(value)
 }
 root.MMPMMaterials={example,validate,parseBH,formatBH,serialize,deserialize}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMPMMaterials
})(globalThis)
