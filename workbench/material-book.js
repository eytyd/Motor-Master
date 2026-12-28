// SPDX-License-Identifier: GPL-3.0-only
// Choosing a pair here has no effect on an open project until its editor applies it.
(function(root){
 'use strict'
 const lib=root.MMMaterialLibrary
 const {steels,magnets}=lib.snapshot(),T=(a,b)=>root.MMI18n.lang==='en'?b:a
 const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s_-]/g,'')
 const families={NdFeB:['钕铁硼','NdFeB'],SmCo:['钐钴','SmCo'],Ferrite:['铁氧体','Ferrite']}
 const sheet='steel',mag='magnet'
 const chosen={steel:steels[0],magnet:magnets.find(g=>g.code==='N42SH')||magnets[0]}
 function mount(host,options){
   const {saveFile,preview,modelInfo}=options
   const list=(id,label)=>'<section><div class="mb-head"><h3>'+label+'</h3><small data-count="'+id+'"></small></div>'+
     '<input type="search" autocomplete="off" aria-label="'+label+'" data-search="'+id+'" placeholder="'+(
       id===sheet?T('搜索 35W270、B35A270 或薄片','Search 35W270, B35A270 or thin strip'):T('搜索 N42SH、钐钴或铁氧体','Search N42SH, SmCo or ferrite'))+'">'+
     '<div class="mb-list" role="group" aria-label="'+label+'" data-rows="'+id+'"></div></section>'
   function estimates(){
     host.innerHTML='<div class="mb-note"><div><b>'+T('工程估算 · 用于方案比较','Engineering estimates for design comparisons')+'</b><p>'+
       T('按公开牌号标识和模型假设生成。相似代号仅供检索，不能作为材料等效或交付验收依据。','Generated from grade labels and model assumptions. Search aliases do not establish interchangeability or conformance.')+
       '</p></div><button type="button" data-mb="sources">'+T('模型与来源','Models and sources')+'</button></div>'+
       '<div class="mb-pickers">'+list(sheet,T('电工钢','Electrical steel'))+list(mag,T('永磁材料','Permanent magnets'))+'</div>'+
       '<section data-selection aria-live="polite"></section>'
     for(const [id,rows] of [[sheet,steels],[mag,magnets]]){
       const search=host.querySelector('[data-search="'+id+'"]'),box=host.querySelector('[data-rows="'+id+'"]')
       function filter(){
         const q=clean(search.value)
         const shown=rows.filter(g=>[g.code,...g.aliases].some(t=>clean(t).includes(q)))
         host.querySelector('[data-count="'+id+'"]').textContent=shown.length+' / '+rows.length
         box.innerHTML=shown.map(g=>{
           const info=id===sheet?[g.thickness.toFixed(2)+' mm',g.p15_50.toFixed(2)+' W/kg']:[T(...families[g.family]),g.br20.toFixed(3)+' T']
           return '<button type="button" data-entry="'+g.id+'" aria-pressed="'+(chosen[id]===g)+'"><b>'+g.code+'</b><span>'+info[0]+'</span><span>'+info[1]+'</span></button>'
         }).join('')||'<p class="muted">'+T('没有匹配的选项，试试其他代号。','No matches. Try a different grade.')+'</p>'
       }
       filter()
       const active=box.querySelector('[aria-pressed="true"]')
       if(active)box.scrollTop=Math.max(0,active.offsetTop-box.offsetTop-38)
       search.oninput=filter
       box.onclick=event=>{
         const b=event.target.closest('[data-entry]')
         if(!b)return
         chosen[id]=rows.find(g=>g.id===b.dataset.entry)
         for(const el of box.querySelectorAll('button'))el.setAttribute('aria-pressed',String(el===b))
         show()
       }
     }
     show()
   }
   function show(){
     const {steel:g,magnet:m}=chosen,detail=host.querySelector('[data-selection]')
     const pair=lib.pair(g.code,m.code)
     const row=(k,value)=>'<div><dt>'+k+'</dt><dd>'+value+'</dd></div>'
     const button=(key,name,cls='')=>'<button type="button" class="'+cls+'" data-mb="'+key+'">'+name+'</button>'
     detail.innerHTML='<h3>'+m.code+' + '+g.code+'</h3><dl>'+
       row(T('50 Hz 损耗锚点 · J = 1.5 T','50 Hz loss anchor · J = 1.5 T'),g.p15_50.toFixed(2)+' W/kg')+
       row(T('铁损表频率','Loss table frequency'),g.limits.minHz+'–'+g.limits.maxHz+' Hz')+
       row(T('剩磁 · 20 ℃','Remanence · 20 °C'),m.br20.toFixed(3)+' T')+
       row(T('温度系数适用区间','Temperature model range'),m.alphaRange.join('–')+' °C')+
       '</dl><p>'+T(g.notesZh,g.notes)+'</p><p>'+T(m.notesZh,m.notes)+'</p><div class="mb-actions">'+
       (preview?button('preview',T('在当前永磁方案中预览','Preview in current PM design'),'primary'):'')+
       button('pair',T('导出材料组合 JSON','Export material JSON'))+
       button('loss',T('导出铁损 CSV','Export loss CSV'))+'</div><p class="muted">'+
       T('组合文件含磁钢与 B-H 曲线。铁损单独导出。可在永磁方案的“材料与磁路”中导入组合、对比曲线，勾选同步铁损后应用。','The JSON contains magnet properties and B–H points. Loss data are separate. In a PM design, open Materials, import the pair, compare curves and optionally enable matching losses before applying.')+
       '</p><small>'+lib.versions.join(' · ')+' · '+lib.license+'</small>'
     detail.querySelector('[data-mb="pair"]').onclick=()=>saveFile(root.MMPMMaterials.serialize(pair),' · '+m.code+'_'+g.code+'.mm-material.json','application/json')
     detail.querySelector('[data-mb="loss"]').onclick=()=>saveFile(root.MMPMLosses.lossCSV(g.lossTable),' · '+g.code+'.mm-loss.csv','text/csv')
     if(preview)detail.querySelector('[data-mb="preview"]').onclick=()=>preview(pair)
   }
   host.onclick=event=>{if(event.target.closest('[data-mb="sources"]'))modelInfo()}
   root.MMShelfView.mount(host,options,estimates)
 }
 root.MMMaterialBook={mount}
})(globalThis)
