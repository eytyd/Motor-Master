// SPDX-License-Identifier: GPL-3.0-only
(function(root){
 'use strict'
 function create({e,btn,tag,h2,grid,notice,wireName,num}){
   const shared='LAYERS NC ZS NWIRE WIRE_FORM DWIRE WIRE_W WIRE_H WIRE_R ACOND IP_WIRE JCU'.split(' ')
   const forms={round:'圆线',rect:'扁线'}
   const shapes={rect:'矩形槽',trap:'梯形槽',u:'圆底 U 形槽'}
   const presets={
     round:{label:'梯形槽 · 圆线',v:{SLOT_SHAPE:'trap',SLOT_TOP:3.8,SLOT_BOTTOM:5.5,SLOT_HEIGHT:6.2,
       SLOT_WEDGE:.55,SLOT_LINER:.2,SLOT_SEP:.15,SLOT_COAT:.025,SLOT_LIMIT:75,SLOT_OPEN:1.2,
       LAYERS:2,NC:10,NWIRE:2,WIRE_FORM:'round',DWIRE:.5,IP_WIRE:3}},
     rect:{label:'矩形槽 · 扁线',v:{SLOT_SHAPE:'rect',SLOT_TOP:9,SLOT_HEIGHT:21,SLOT_WEDGE:1,
       SLOT_LINER:.25,SLOT_SEP:.25,SLOT_COAT:.07,SLOT_LIMIT:85,
       LAYERS:2,NC:10,NWIRE:1,WIRE_FORM:'rect',WIRE_W:4,WIRE_H:1.6,WIRE_R:.5,IP_WIRE:30}}
   }
   const examples=()=>'<div class="w-presets"><b>试算示例</b>'+Object.entries(presets).map(([id,x])=>btn('slotPreset:'+id,x.label)).join('')+'</div>'
   function inputs(fields,on){
     const allowed=fields.filter(f=>on?shared.includes(f.id)||f.group==='槽满率与选线':f.group==='槽满率与选线').map(f=>f.id)
     function group(title,ids,note,extra=''){
       const keys=ids.split(' ').filter(k=>allowed.includes(k))
       if(!keys.length)return ''
       return '<div class="w-group"><div class="row"><h3>'+title+'</h3>'+extra+'</div>'+note+grid(keys,'d')+'</div>'
     }
     return '<div id="slotFields" '+(on?'':'hidden')+'>'+examples()+
       group('单槽尺寸','SLOT_SHAPE SLOT_HEIGHT SLOT_TOP SLOT_BOTTOM SLOT_WEDGE SLOT_OPEN',
        '<p>总高含槽楔，上宽取槽身最上端。槽楔留空按 0 计。仅需穿过槽口时填写绝缘后的净宽。</p>')+
       group('匝数与绝缘','LAYERS NC NWIRE SLOT_COAT SLOT_LINER SLOT_SEP',
         '<p>按等匝满槽计算。漆膜与槽绝缘填单边厚度，无绝缘填 0。层间绝缘留空按 0 计。</p>')+
       group('选线条件','SLOT_SERIES SLOT_LIMIT SLOT_JMAX IP_WIRE',
         '<p>上限留空按 80% 试算，可按工艺修改。填写电流密度上限时还需支路电流。</p>')+
       group('当前导线','WIRE_FORM DWIRE WIRE_W WIRE_H WIRE_R ACOND JCU ZS',
         '<p id="slotWireStatus"></p><p>与绕组设置共用。只想限制电流密度时，请用上方的上限框。</p>',btn('wireLibrary','铜线规格库','book','link'))+
       '</div>'
   }
   const n=x=>Number.isFinite(x)?(x!==0&&Math.abs(x)<.01?num(x):String(+x.toFixed(3))):'—'
   const pct=x=>Number.isFinite(x)?(x>0&&x<.01?'＜0.01':x.toFixed(2))+'%':'—'
   const size=w=>w.d?'Ø '+n(w.d):n(w.w)+' × '+n(w.h)
   const bare=r=>r.d?'Ø '+n(r.d):n(r.w)+' × '+n(r.h)
   const series=id=>root.MMWireSizes.series.find(s=>s.id===id)?.label||'全部线规'
   const label=r=>r.series==='awg'||r.series==='swg'?r.label+' · '+bare(r)+' mm':bare(r)+' mm'
   const detail=(name,value)=>'<div><span>'+e(name)+'</span><b>'+e(value)+'</b></div>'
   const metric=(name,value,cls,limit)=>'<div class="sf-meter '+cls+'"><div class="row"><span>'+name+'</span><b>'+pct(value)+'</b></div><div><i style="width:'+Math.min(100,value)+'%"></i>'+(limit?'<em style="left:'+limit+'%"></em>':'')+'</div></div>'
   const caveat='按统一单边漆厚、等匝和理想排线初筛。请按所选线规的最大含漆尺寸、公差、嵌线工艺及温升复核。'
   const why='裸铜槽满率 = 槽内裸铜面积 ÷ 槽身毛面积（已扣槽楔）。机械槽满率 = 含漆导线面积 ÷ 净槽面积。'
   function summary(s,z){
     const g=s.geo
     return [
       ['槽身毛面积',n(s.body)+' mm²'],['净槽面积',n(g.net)+' mm²'],
       ['槽内总股数',s.count?s.zs+' × '+s.strands+' = '+s.count+' 股':'—'],
       ...(z?[['含漆尺寸',size(z.wire)+' mm'],['试排容量',(z.packing.capped?'≥ ':'')+z.packing.capacity+' 股'],
         ['排列方式',z.packing.pattern||'未排入'],...(z.j!=null?[['电流密度（取上界）',n(z.j)+' A/mm²']]:[])]:[])
     ]
   }
   function areas(s,z){
     const g=s.geo
     return [['全槽',g.gross],['槽楔',g.wedgeArea],['槽绝缘',g.linerArea],['层间绝缘',g.separatorArea],
       ...(z?[['槽内裸铜',z.copper],['漆膜',z.coated-z.copper],['含漆导线',z.coated],['剩余净面积',g.net-z.coated]]:[])]
   }
   function table(s,chosen){
     return '<section class="card sf-list">'+h2('自动推荐','book',tag(series(s.series)))+
      '<p>先校核含漆占比、槽口和逐层排布，再按单股裸铜截面积从大到小列出每类前三项。同尺寸合并显示。</p>'+
      s.forms.map(f=>'<h3>'+forms[f]+'</h3>'+(s.choices[f].length?
        '<div class="sf-row sf-label"><span>裸铜尺寸</span><span>含漆 mm</span><span>裸铜占比</span><span>机械占比</span><span></span></div>'+
        s.choices[f].map(z=>{
          const r=z.row,match=r.key===chosen?.key
          return '<div class="sf-row'+(match?' is-used':'')+'"><span><b>'+e(label(r))+'</b><small>'+e(series(r.series))+'</small></span>'+
            '<span>'+e(size(z.wire))+'<small>'+(r.w?'裸铜 R '+n(r.r):n(r.area)+' mm²')+'</small></span><span>'+pct(z.electrical)+
            (z.j!=null?'<small>'+n(z.j)+' A/mm²</small>':'')+'</span><span>'+pct(z.mechanical)+'<small>'+e(z.packing.pattern)+'</small></span>'+
            (match?tag('已用','good'):btn('slotPick:'+r.key,'选用',null,'link'))+'</div>'
        }).join(''):'<p class="sf-none">未找到满足条件的'+forms[f]+'。可检查槽口、匝数、股数、绝缘厚度或改选线规。</p>')).join('')+
      '<p>'+caveat+'</p></section>'
   }
   function html(s,chosen){
     if(!s)return '<section class="card sf-card">'+h2('槽满率与选线','design')+'<p>填写槽型尺寸、绝缘厚度、槽内层数、匝数和并绕股数，自动试排圆线及扁线。无需先填线径。</p><p>已有绕组参数会自动带入。可以先载入试算示例查看含漆导线如何排入槽内。</p></section>'
     if(Object.keys(s.invalid).length)return notice(Object.values(s.invalid))
     const z=s.current||s.preview,g=s.geo
     const missing=s.missing.length?notice(['待补充　'+s.missing.join('、')+'。'],'blue'):''
     if(!g)return missing
     const desc=s.preview?'推荐预览 · '+label(z.row)+'，尚未写入':z?(s.inferredSize?'推算线径 · ':'当前导线 · ')+bare(z.row)+' mm':'净槽截面'
     return '<section class="card sf-card">'+h2('槽满率','pulse',btn('saveSlot','导出 SVG','download','link'))+
       '<div class="sf-title"><strong>'+e(desc)+'</strong>'+tag(z?z.ok?'试排通过':'待调整':shapes[g.shape],z?.ok?'good':'')+'</div>'+
       '<div class="sf-pair">'+root.MMSlotDiagram.render(g,z?.wire,z?.packing)+'<div>'+
       (z?metric('裸铜槽满率',z.electrical,'copper')+metric('机械槽满率',z.mechanical,z.mechanical>s.limit+1e-9?'excess':'',s.limit):'')+
       '<div class="sf-stats">'+summary(s,z).map(row=>detail(...row)).join('')+'</div></div></div>'+
       (z?notice(z.reasons):'')+
       '<p>'+shapes[g.shape]+' · 机械上限 '+s.limit+'%'+(g.opening==null?' · 未限制槽口':' · 槽口净宽 '+n(g.opening)+' mm')+' · '+(g.layers===2?'双层等面积试排':'单层试排')+'</p>'+
       '<details data-winding-part="areas"><summary>面积明细与计算依据</summary><div class="sf-stats">'+areas(s,z).map(([k,v])=>detail(k,n(v)+' mm²')).join('')+'</div>'+
       '<p>'+why+'</p>'+(z?'<p>裸铜占含楔全槽的 '+pct(z.grossCopper)+'。每槽股数 = 每槽有效导体数 × 并绕股数，支路数不重复计入。</p>':'')+
       '<p>先扣槽楔，再沿四壁法向扣槽绝缘。圆底半径取上宽的一半。扁线按圆角计算截面，槽口按含漆短边校核。容量仅代表已试排列。</p></details></section>'+
       missing+notice(s.notes,'blue')+(s.forms&&!s.blocked?table(s,chosen):'')
   }
   function report(s,a,section){
     if(!s)return
     section('槽满率与选线')
     a.push(...Object.values(s.invalid),...s.notes)
     if(s.missing.length)a.push('待补充　'+s.missing.join('、'))
     if(!s.geo)return
     const z=s.current||s.preview
     a.push(shapes[s.geo.shape]+'　机械槽满率上限 '+s.limit+'%　'+series(s.series),why)
     if(z)a.push((s.preview?'推荐预览，尚未采用':s.inferredSize?'推算线径':'当前导线')+'　裸铜 '+bare(z.row)+' mm　'+(z.ok?'试排通过':'待调整'),
       '裸铜槽满率 '+pct(z.electrical)+'　机械槽满率 '+pct(z.mechanical)+'　裸铜占含楔全槽 '+pct(z.grossCopper),...z.reasons)
     for(const [name,value] of summary(s,z))a.push(name+'　'+value)
     a.push(areas(s,z).map(([name,v])=>name+' '+n(v)+' mm²').join('　'))
     if(s.forms&&!s.blocked)for(const form of s.forms){
       const list=s.choices[form]
       if(!list.length)a.push(forms[form]+'未找到满足条件的规格。')
       for(const v of list)a.push('推荐'+forms[form]+'　'+wireName(v.row)+'　含漆 '+size(v.wire)+' mm　裸铜 '+pct(v.electrical)+'　机械 '+pct(v.mechanical)+'　'+v.packing.pattern)
     }
     a.push(caveat)
   }
   return {inputs,shared,presets,html,report}
 }
 root.MMSlotView={create}
})(globalThis)
