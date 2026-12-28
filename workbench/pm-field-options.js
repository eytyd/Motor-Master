// SPDX-License-Identifier: GPL-3.0-only
// Temporary settings for independent field checks. Nothing here mutates the motor.
(function(root){
 'use strict'
 function mount(el,{T,x}){
   const H=root.PMHighField
   const labels={stable:T('三档变化达标','Stable across three grids'),drift:T('网格变化仍偏大或未收缩','Mesh changes exceed tolerance or do not shrink'),
    oscillating:T('网格变化反向','Oscillating mesh response'),residual:T('场方程残差超限','Residual exceeds limit'),
    provisional:T('仅两档，证据不足','Two meshes only'),incomplete:T('无法判定','Incomplete')}
   const select=(key,name,pairs)=>'<label>'+name+'<select data-a17="'+key+'">'+pairs.map(([a,b])=>'<option value="'+a+'">'+b+'</option>').join('')+'</select></label>'
   const q=k=>el.querySelector('[data-a17="'+k+'"]')
   const num=(v,m=1,d=4)=>Number.isFinite(v)?(v*m).toFixed(d).replace(/^-0(?=\.0+$)/,'0'):'—'
   el.innerHTML='<div class="fs16-input">'+
     select('order',T('三角形单元','Triangle order'),[[1,T('一次 · 3 节点','P1 · 3 nodes')],[2,T('二次 · 6 节点','P2 · 6 nodes')]])+
     select('axis',T('磁轴基准','Flux axis'),[['native',T('几何轴','Geometry')],['zero',T('几何轴与零载校核','Check open circuit')],['auto',T('自动对齐 · 6 角','Align · 6 angles')]])+
     select('mesh',T('网格收敛','Mesh convergence'),[[0,T('单次校核','Selected grid')],[1,T('常规 · 局部 · 均匀','Standard · Local · Uniform')],[2,T('P2 · 均匀 1 / 2 / 3','P2 · Uniform 1 / 2 / 3')]])+
     select('sample',T('曲线口径','B–H input'),[['steel',T('钢片原始曲线','Sheet steel')],['effective',T('已含叠压系数','Effective stack')]])+
     '</div><details class="hf17"><summary>'+T('高场材料库与曲线范围','High-field materials and coverage')+'</summary>'+
     '<div class="hf17-top"><label>'+T('仅替换本次场解的铁心曲线','Steel override for this field check only')+'<select data-a17="steel"></select></label>'+
     '<p data-a17="range"></p></div><div class="hf17-row"><div data-a17="plot"></div><div><p data-a17="source"></p>'+
     '<p>'+T('保持当前磁体和工作点。图谱仍使用项目材料。只有已在曲线内计入叠压系数时才选有效曲线。','Magnet and operating point remain unchanged. The map uses the project steel. Select effective stack only for a curve that includes stacking.')+'</p></div></div>'+
     '<details><summary>'+T('资料许可','Source licenses')+'</summary><pre data-a17="license"></pre></details></details>'
   const steel=q('steel')
   q('order').addEventListener('change',()=>{if(q('order').value==='1'&&q('mesh').value==='2')q('mesh').value='1'})
   q('mesh').addEventListener('change',()=>{if(q('mesh').value==='2')q('order').value='2'})
   steel.add(new Option(T('当前项目','Project material'),''))
   for(const g of H.grades)steel.add(new Option(g.kind==='estimate'?g.name.split(' · ')[0]+' · '+T('工程估算','Estimate'):g.name,g.id))
   q('license').textContent=H.license||''
   function current(){return H.grades.find(g=>g.id===steel.value)||H.identify(x.material)}
   function preview(){
     const grade=current(),bh=grade?.bh||x.material.bh,[b,h]=bh.at(-1)
     const types={estimate:T('工程估算','Engineering estimate'),'ac-peak':T('交流峰值','AC peaks'),fitted:T('试验拟合','Fit to test data'),reference:T('工程参考','Engineering reference'),custom:T('项目曲线','Project curve')}
     q('range').textContent=(types[grade?.kind]||types.custom)+' · '+bh.length+T(' 点',' points')+' · '+num(b,1,3)+' T · '+num(h,.001,2)+' kA/m'
     q('source').textContent=grade?.source||x.material.source
     if(grade?.url&&/^https:\/\//.test(grade.url)){
       const link=document.createElement('a');link.textContent=T('原始资料 ↗','Source ↗');link.href=grade.url
       link.target='_blank';link.rel='noreferrer'
       q('source').append('　',link)
     }
     const log=Math.log1p(h),X=v=>40+265*Math.log1p(v)/log,Y=v=>143-v/b*116
     q('plot').innerHTML='<svg viewBox="0 0 322 184" role="img" aria-label="B–H"><path d="M40 20V143H308" fill="none" stroke="currentColor"/>'+
       '<path d="M40 27H305V143" fill="none" stroke="currentColor" opacity=".3" stroke-dasharray="4 3"/>'+
       '<polyline points="'+bh.map(([v,r])=>X(r)+','+Y(v)).join(' ')+'" fill="none" stroke="#089888" stroke-width="2"/>'+
       '<circle cx="305" cy="27" r="3.5" fill="#e9aa0d"/>'+
       [[40,15,'B · T','start'],[34,31,num(b,1,2),'end'],[40,158,'0','middle'],[305,158,num(h,1,0),'end'],[173,177,'H · A/m   log(1 + H)','middle']].map(([l,y,v,a])=>'<text x="'+l+'" y="'+y+'" fill="currentColor" font-size="11" text-anchor="'+a+'">'+v+'</text>').join('')+'</svg>'
   }
   const fill=el.parentElement.querySelector('[data-scan-fill]')
   function sync(){
     if(steel.value)q('sample').value='steel'
     q('sample').disabled=!!steel.value
     fill.disabled=q('sample').value==='effective'
     preview()
   }
   steel.addEventListener('change',sync);q('sample').addEventListener('change',sync)
   sync()
   return {controls:[...el.querySelectorAll('select')],settings(g,s){
     const effective=q('sample').value==='effective'
     const prep=H.prepare(g.material,{id:steel.value||undefined,stackingFactor:s.stackingFactor,tail:s.tail,effective})
     if(!prep.ok)return null
     return {g:{...g,material:prep.material},order:+q('order').value,axisMode:q('axis').value,convergence:q('mesh').value==='2'?'uniform':q('mesh').value==='1',
       stackingFactor:prep.stackingFactor,tail:prep.tail}
   },render(host,r){
     const z=r.zero,c=r.convergence,f=r.fem
     if(!f?.ok){host.replaceChildren();return}
     let html='<p>'+T('本次铁心曲线　','Steel curve　')+'<span data-active-steel></span></p>'
     const title=y=>'<h4>'+y+'</h4>'
     if(z?.ok||Number.isFinite(f.openQ)){
       html+=title(T('磁轴与零电流磁链','Flux axis and open circuit'))
       if(z?.ok)html+='<p>'+T('电轴修正 ','Electrical correction ')+num(z.deg,1,6)+'°　'+T('半数点轴角差 ','Half-grid shift ')+num(z.uncertaintyDeg,1,6)+'°　'+T('零载 ψq 峰峰值 ','No-load ψq peak to peak ')+num(z.qRipple,1e6)+' µWb</p>'
       if(Number.isFinite(f.openQ))html+='<p>ψd(0,0) = '+num(f.openD,1e6,5)+' µWb　ψq(0,0) = '+num(f.openQ,1e6,5)+' µWb　LqΔ = '+num(f.LqDelta,1e6,5)+' µH</p>'+
         '<p>'+T('LqΔ 在同一网格上扣除零载交轴磁链。上表 Lq 保留 ψq / Iq。','LqΔ subtracts open-circuit q flux on the same mesh. The table above retains ψq / Iq.')+'</p>'
     }
     if(c){
       html+=title(T('三档网格检查','Three-grid check'))+'<b class="audit17-status" data-stable="'+c.pass+'">'+(labels[c.status]||labels.incomplete)+'</b>'
       if(c.rows?.length)html+='<div class="pf-table"><table><thead><tr>'+[T('网格','Mesh'),T('节点','Nodes'),'Ld · µH','Lq · µH','ΔLd %','ΔLq %',T('残差','Residual')].map(n=>'<th>'+n+'</th>').join('')+
         '</tr></thead><tbody>'+c.rows.map((v,i)=>'<tr>'+[c.uniform?'P2 · '+(i+1):[T('常规','Standard'),T('局部','Local'),T('均匀','Uniform')][i],v.nodes,num(v.Ld,1e6,5),num(v.Lq,1e6,5),num(c.changes[i-1]?.Ld,1,3),num(c.changes[i-1]?.Lq,1,3),v.residual.toExponential(2)].map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
       html+='<p>'+T('按起始角依次比较三档。两轴连续两次变化均不超过 1%，且变化收缩或末次不超过 0.1%，方程残差不超过 10⁻⁷。这项检查不保证绝对偏差。','At the starting angle both changes on each axis must be within 1% and shrink or end within 0.1%, with residuals at most 10⁻⁷. This checks mesh sensitivity only.')+'</p>'
     }
     if(r.order===2)html+='<p>'+T('二次单元在三个积分点计算材料响应。云图按每个单元四个子三角形显示，黑线为磁矢势等值线。','Each quadratic element uses three integration points and four display triangles. Lines follow constant vector potential.')+'</p>'
     host.innerHTML=html
     const grade=current()
     host.querySelector('[data-active-steel]').textContent=(grade?.name||x.material.name)+' · '+(f.meshInfo?.tail==='legacy'?T('末段斜率延长 0.2 T','Extend slope by 0.2 T'):T('保持 J 恒定','Constant J'))+(q('sample').value==='effective'?T(' · 已含叠压',' · Effective stack'):'')
   }}
 }
 root.PMFieldOptions={mount}
})(globalThis)
