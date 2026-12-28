// SPDX-License-Identifier: GPL-3.0-only
(function(root){
 'use strict'
 function bind(el,{zh,T,saveFile}){
   const q=k=>el.querySelector('[data-scan-'+k+']')
   const opts=(values,labels)=>values.map((v,i)=>'<option value="'+v+'">'+labels[i]+'</option>').join('')
   const fmt=(v,k=1,d=4)=>Number.isFinite(v)?(v*k).toFixed(d):'—'
   const keys=['Ld','Lq','Ldq','psiD','psiQ']
   const units=['µH','µH','nH','mWb','mWb'],scales=[1e6,1e6,1e9,1e3,1e3]
   const axis=i=>['Ld','Lq','Ldq','ψd','ψq'][i]+' · '+units[i]
   const row=arr=>'<tr>'+arr.map(v=>'<td>'+v+'</td>').join('')+'</tr>'
   const table=(h,r)=>'<div class="pf-table"><table><thead><tr>'+h.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+r+'</tbody></table></div>'
   const pick=(key,name,values,labels)=>'<label>'+name+'<select data-scan-'+key+'>'+opts(values,labels)+'</select></label>'
   const number=(key,name,val,min,max,step)=>'<label>'+name+'<input data-scan-'+key+' type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+val+'"></label>'
   el.innerHTML='<div class="fs16-input">'+
     number('angle',T('转子机械角 · °','Rotor angle · °'),0,-360,360,'any')+
     number('fill',T('叠压系数','Stacking factor'),.97,.5,1,'any')+
     pick('tail',T('材料表末端','Beyond B–H data'),['constantJ','legacy','graded'],[T('保持 J 恒定','Constant J'),T('原斜率再延长 0.2 T','Extend slope by 0.2 T'),T('分钢种试验','Grade study')])+
     pick('count',T('周期扫描','Cycle scan'),[0,6,12,24,36],[T('仅当前位置','Single position'),...([6,12,24,36].map(n=>n+T(' 点 / 对称区间',' per sector')))])+
     '</div><p>'+T('以上设置仅用于本次场校核。扫描时电流坐标随转子同步旋转，按绕组对称性换算电周期平均值。','These field settings are temporary. The current frame rotates with the rotor. Symmetry is used for electrical-period means.')+'</p>'
   let plot=null,current,body
   const controls=[...el.querySelectorAll('input,select')]
   function clear(){
     if(plot)plot.destroy()
     plot=current=null
     if(body)body.replaceChildren()
   }
   function options(){
     const result={angle:q('angle').valueAsNumber*Math.PI/180,stackingFactor:q('fill').valueAsNumber,tail:q('tail').value,samples:+q('count').value}
     if(controls.some(c=>!c.checkValidity())||!Number.isFinite(result.angle)||!Number.isFinite(result.stackingFactor))return null
     return result
   }
   function chart(){
     if(!current)return
     const i=+body.querySelector('[data-series]').value,k=keys[i],s=current.stats[k],p=body.querySelector('[data-angle-graph]')
     if(!s){p.innerHTML='—';return}
     const a=current.rows,m=scales[i],span=Math.max((s.max-s.min)*1.16,1e-6/m),c=(s.max+s.min)/2
     const X=j=>84+j*584/a.length,Y=v=>97-158*(v-c)/span
     let svg='<svg role="img" viewBox="0 0 700 224" aria-label="'+axis(i)+'">'
     for(const j of [0,1,2,3,4]){
       const v=c+span*(.5-j/4),y=Y(v),x=X(a.length*j/4)
       svg+='<path d="M84 '+y+'H668" stroke="var(--rule)"/><text x="76" text-anchor="end" y="'+(y+4)+'">'+fmt(v,m,5)+'</text><text x="'+x+'" y="204" text-anchor="middle">'+fmt(current.start+current.span*j/4,180/Math.PI,2)+'°</text>'
     }
     svg+='<path d="M84 '+Y(s.mean)+'H668" stroke="#c15c25" stroke-dasharray="6 3"/><polyline points="'+a.concat(a[0]).map((v,j)=>X(j)+','+Y(v[k])).join(' ')+'" fill="none" stroke="#007d7b" stroke-width="2.3"/>'
     p.innerHTML=svg+a.map((v,j)=>'<circle cx="'+X(j)+'" cy="'+Y(v[k])+'" r="3" fill="#007d7b"><title>'+fmt(v.angle,180/Math.PI,3)+'° · '+fmt(v[k],m,6)+' '+units[i]+'</title></circle>').join('')+'</svg>'
   }
   function show(host,r){
     clear();body=host
     const f=r.fem
     if(!f?.ok)return
     const z=f.meshInfo,s=r.scan,cmp=f.compare
     let html='<div class="fs16-group"><h4>'+T('有限元截面','Finite element section')+' · '+fmt(r.angle,180/Math.PI,2)+'°</h4>'
     if(z)html+='<p>'+T('叠压系数 ','Stacking factor ')+z.stackingFactor+'　·　'+T('加密角列 ','Split columns ')+z.addedColumns+'　·　'+T('加密径向层 ','Split layers ')+z.addedLayers+'　·　'+T('最低单元质量 ','Minimum element quality ')+fmt(z.minQuality)+'</p>'
     html+='<div data-az></div>'
     if(cmp){
       html+='<h4>'+T('相对常规网格的变化','Change from standard mesh')+'</h4>'+table([T('网格','Mesh'),T('节点','Nodes'),...keys.slice(0,3).map((_,i)=>axis(i))],
         [cmp,f].map((o,j)=>row([j?T('当前','Selected'):T('常规','Standard'),o.nodes,...keys.slice(0,3).map((k,i)=>fmt(o[k],scales[i],5))])).join(''))+
         '<p>'+['Ld','Lq'].map(k=>k+' '+(cmp[k+'Pct']==null?'—':fmt(cmp[k+'Pct'],1,3)+'%')).join('　·　')+'　·　ΔLdq '+fmt(f.Ldq-cmp.Ldq,1e9,3)+' nH</p><p>'+T('两套网格的差异反映离散敏感性，不能单凭差异大小判定精度。','A two-mesh difference measures sensitivity, not absolute accuracy.')+'</p>'
     }
     if(s?.ok){
       current=s
       html+='<h4>'+T('转子角度与电周期平均','Rotor scan and electrical-period means')+'</h4><p>'+s.rows.length+T(' 个等距位置，区间 ',' equally spaced positions over ')+fmt(s.span,180/Math.PI,3)+'° × '+s.repeats+T(' 个对称区间。右端复用起点，只参与绘图。',' equivalent sectors per electrical cycle. The endpoint repeats the start for display.')+'</p>'+
        table([T('量','Quantity'),T('平均','Mean'),T('最小','Min'),T('最大','Max'),T('与半数点差值','Half-grid Δ')],keys.map((k,i)=>{
          const v=s.stats[k];return v?row([axis(i),...[v.mean,v.min,v.max,v.change].map(a=>fmt(a,scales[i],6))]):''
        }).join(''))+
        '<div class="pf-tools"><select data-series aria-label="'+T('扫描量','Scan series')+'">'+keys.map((k,i)=>s.stats[k]?opts([i],[axis(i)]):'').join('')+'</select><strong class="pfs">'+T('● 随机械角变化','● Mechanical angle')+'</strong><strong class="pff">'+T('┄ 平均值','┄ Mean')+'</strong><button type="button" data-angle-export>'+T('转角 CSV','Scan CSV')+'</button></div><div data-angle-graph></div>'
     }
     body.innerHTML=html+'</div>'
     if(f.map)plot=root.PMFieldPlot.mount(body.querySelector('[data-az]'),f.map,{zh,saveFile,order:r.order})
     if(current){
       body.querySelector('[data-series]').onchange=chart
       body.querySelector('[data-angle-export]').onclick=()=>saveFile(root.PMFieldCycle.csv(s),'.mm-cycle.csv','text/csv;charset=utf-8')
       chart()
     }
   }
   return {options,clear,show,controls}
 }
 root.PMScanView={bind}
})(globalThis)
