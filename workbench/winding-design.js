// SPDX-License-Identifier: GPL-3.0-only
// Keep trial layouts distinct from supplied measurements and reversible results.
(function(root){
 'use strict'
 const layout=root.MMWindingLayout||require('./winding-layout.js')
 const algebra=root.MMWindingParameters||require('./winding-parameters.js')
 const ring=k=>['im3','syn','pmsm','bldc','axial'].includes(k)
 const catalog={}
 const words=s=>s.split(' ')
 function fields(group,entries){
   for(const [id,label,unit,hint,choices] of entries)catalog[id]={id,label,unit,hint,group,choices}
 }
 fields('槽极与接法',[
  ['Q','定子槽数','槽','轴向电机按单个定子盘计。'],
  ['POLES','总极数','极','填写总极数，须为正偶数。'],
  ['M','相数','相','圆周排布支持三相。'],
  ['CONN','绕组接法','','Y、Δ 按平衡三相换算。',[['Y','Y · 星形'],['Δ','Δ · 三角形'],['independent','各相独立'],['YY','YY · 双星形（仅记录）']]],
  ['LAYERS','槽内层数','层','1 为单层，2 为双层。'],
  ['PITCH','线圈跨距','槽距','齿绕线圈通常跨 1 个槽距。'],
  ['WSEQ','自定义绕组序列','','按槽号依次输入 A/B/C，反绕用小写。单层回边槽用 -，留空自动分相。']
 ])
 fields('线圈与支路',[
  ['NC','每线圈匝数','匝'],['BRANCH','每相并联支路数','路'],
  ['COILS','总线圈数','只'],['CSER','每支路串联线圈数','只'],
  ['NT','每支路串联匝数','匝'],['ZS','每槽有效导体数','根'],
  ['QSLOT','每极每相槽数','1'],['KW','基波绕组系数','1','可填已知值核对，允许绝对差 0.001。']
 ])
 fields('导线与并绕',[
  ['WIRE_FORM','导线截面','','',[['round','圆铜线'],['rect','扁铜线']]],
  ['NWIRE','每匝并绕股数','股'],['DWIRE','单股裸线直径','mm'],
  ['WIRE_W','裸线宽边','mm'],['WIRE_H','裸线窄边','mm'],['WIRE_R','圆角半径','mm','直角填 0，有圆角时按裸铜实际值。'],
  ['ACOND','每匝总铜截面','mm²'],['IP_WIRE','支路电流','A'],['JCU','铜电流密度','A/mm²']
 ])
 fields('线相换算与铜耗',[
  ['IL','线电流','A'],['IP','相电流','A'],['UL','线电压','V'],['UP','相电压','V'],
  ['RLL','端间直流电阻','Ω','同温、第三端开路。'],['PCU','绕组铜耗','W','各相合计的直流电阻损耗。']
 ])
 const continuous=words('DWIRE ACOND IP_WIRE JCU IL IP UL UP RLL PCU')
 const wire=words('WIRE_FORM NWIRE DWIRE WIRE_W WIRE_H WIRE_R ACOND IP_WIRE JCU')
 const single=words('M CONN NC BRANCH CSER NT IP PCU')
 const entries=k=>k==='unknown'?[]:Object.values(catalog).filter(f=>ring(k)||wire.includes(f.id)||k!=='dc'&&single.includes(f.id))
 const active=(form,id)=>form==='rect'?id!=='DWIRE':!['WIRE_W','WIRE_H','WIRE_R'].includes(id)
 const filled=v=>v!=null&&v!==''
 function solve(kind,input,rotor,topology){
   const data={}
   for(const f of entries(kind)){
     const v=input[f.id]
     if(filled(v)&&active(input.WIRE_FORM,f.id))data[f.id]=v
   }
   if(!Object.keys(data).some(id=>id!=='POLES'||(kind==='pmsm'||kind==='bldc')))return null
   if(kind!=='dc'&&filled(input.RPH))data.RPH=input.RPH
   const result=algebra.solve(kind,data),{inferred,invalid,proofs,notes,conflicts}=result
   function error(id,message){
     invalid[id]=message
     conflicts.push(message)
   }
   for(const [id,v] of Object.entries(data)){
     const choices=catalog[id]?.choices
     if(choices&&!choices.some(([key])=>key===v))error(id,'请核对'+catalog[id].label+'。')
   }
   if(filled(data.KW)&&(!Number.isFinite(data.KW)||data.KW<0||data.KW>1))error('KW','基波绕组系数应在 0 到 1 之间。')
   if(filled(data.WSEQ)&&(typeof data.WSEQ!=='string'||!/^[abcABC\s-]{1,720}$/.test(data.WSEQ)))error('WSEQ','绕组序列只接受 A、B、C 及其小写字母、空格和 -。')
   const params={...data,...inferred,kind,rotor,topology}
   result.params=params
   result.assumptions={}
   if(!conflicts.length&&ring(kind)&&params.Q&&params.POLES){
     if(params.M&&params.M!==3){
       notes.push('当前相数可核算等匝线圈和导线，圆周相带排布仅支持三相。')
     }else{
       const l=layout.solve({...params,sequence:data.WSEQ})
       result.layout=l
       if(l.ok){
         for(const k of ['M','LAYERS','PITCH'])if(!params[k])result.assumptions[k]=l[k]
         notes.push(...l.notes.filter(t=>!t.includes('接近整距')))
         if(!Object.keys(result.assumptions).length){
           if(!filled(data.KW)){
             inferred.KW=l.kw
             proofs.KW='各相有向线圈边基波矢量和的模 ÷ 每相线圈边数，按各线圈等匝计算。'
           }else if(Math.abs(data.KW-l.kw)>.001){
             notes.push('输入绕组系数与所示排布的 '+l.kw.toFixed(5)+' 不一致，请核对绕向、节距、匝数或斜槽。')
           }else result.redundant.push('输入绕组系数与排布计算值相符，绝对差在 0.001 内。')
         }
       }else{
         const id=l.parallel.length?'BRANCH':params.WSEQ?'WSEQ':/跨距/.test(l.issues[0])?'PITCH':'Q'
         if(!params.M||!params.LAYERS||!params.PITCH)notes.push('按默认三相、双层或近整距补足缺项试排时未找到可用方案。'+l.issues.join(' '))
         else error(id,l.issues.join(' '))
       }
     }
   }
   if(conflicts.length){result.inferred={};result.proofs={};result.redundant=[]}
   return result
 }
 root.MMWindingDesign={solve,entries,continuous,ring,catalog,active,wire}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMWindingDesign
})(globalThis)
