// SPDX-License-Identifier: GPL-3.0-only
// Per-point field comparison. Never write worker results into the candidate.
(function(root){
 'use strict'
 function mount(el,{x,a,saveFile}){
   if(!root.PMFieldSource||!el||x.structure!=='spm'||!x.material?.bh||!a.inductances?.spectral)return
   const zh=root.MMI18n?.lang==='zh',T=(cn,en)=>zh?cn:en
   const strings={audit:T('有限元专项检查','FEM checks'),angle:T('转角扫描','Rotor scan'),Ld:'Ld',Lq:'Lq',reverse:T('反向谐波','Reverse harmonic'),peak:T('齿肩 ≥ 1.7 T','Shoulder ≥ 1.7 T'),sdm:T('子域解异常','SDM issue')}
   const labels=[T('当前图谱','Map'),T('子域解析','Subdomain'),T('自主有限元','FEM')]
   const num=(v,m=1,n=3)=>Number.isFinite(v)?(v*m).toFixed(n):'—'
   const q=s=>el.querySelector('[data-field-'+s+']')
   const opt=(v,l)=>'<option value="'+v+'">'+l+'</option>'
   const button=(k,v,p='')=>'<button type="button" data-field-'+k+' '+p+'>'+v+'</button>'
   el.className='pm-fields15'
   el.innerHTML='<div class="dq-row"><strong>'+T('三级磁场校核','Three-tier field check')+'</strong><span data-field-amps></span></div>'+
    '<div class="pf-tools"><label>'+T('求解方式','Checks')+'<select data-field-mode>'+opt('auto',T('自动联动','Automatic'))+opt('all',T('子域与有限元','Both fields'))+opt('sdm',T('仅子域','Subdomain only'))+'</select></label>'+
    '<label>'+T('精度','Resolution')+'<select data-field-level>'+opt('1',T('常规','Standard'))+opt('2',T('均匀加密','Uniform refinement'))+opt('local',T('局部自适应','Local adaptive'))+'</select></label>'+
    button('run',T('运行场校核','Run field check'),'class="primary"')+button('stop',T('取消','Cancel'),'hidden')+'</div>'+
    '<div data-field-settings></div><div data-field-extra></div>'+
    '<p>'+T('自动模式在割线差异超过 5%、轴电流为零、反向谐波生效、齿肩达到 1.7 T 或子域解失败时启动有限元。','Automatic adds FEM for a secant gap over 5%, zero axis current, an active reverse term, shoulder flux at 1.7 T or above, or a failed subdomain solve.')+'</p>'+
    '<div role="status" data-field-status></div><div data-field-panel hidden><div class="pf-table" data-field-results></div>'+
    '<div class="pf-tools"><select aria-label="'+T('磁密分量','Flux component')+'" data-field-axis>'+opt('br',T('径向 Br','Radial Br'))+opt('bt',T('切向 Bθ','Tangential Bθ'))+'</select><strong class="pfs">● '+labels[1]+'</strong><strong class="pff">● FEM</strong>'+button('export',T('波形 CSV','Field CSV'))+'</div>'+
    '<div data-field-plot></div><input type="range" min="0" max="359" step="1" value="0" data-field-sample aria-label="'+T('机械角','Mechanical angle')+'"><output data-field-value></output><p data-field-info></p>'+
    '<div class="fs16-group" data-field-audit></div><div data-field-spatial></div>'+
    '<p>'+T('上表和云图对应起始角。二级采用线性高磁导铁心，三级使用 B-H 曲线。割线含相同端部漏感，零轴处场解留空。校核不会修改图谱。','The table and flux map refer to the starting angle. Tier 2 assumes high permeability. Tier 3 uses the B–H curve. Both include the same end leakage. Zero-current secants are blank. The map is unchanged.')+'</p></div>'
   const scans=root.PMScanView.bind(q('settings'),{zh,T,saveFile})
   const extra=root.PMFieldOptions.mount(q('extra'),{T,x})
   q('level').value='local'
   let worker,point,result
   const msg=q('status'),run=q('run'),stop=q('stop')
   function stopWorker(){
     worker?.terminate();worker=null
     run.disabled=!point;stop.hidden=true
   }
   function clear(){
     stopWorker();scans.clear();result=null;msg.textContent='';q('panel').hidden=true;q('export').disabled=true
   }
   function chart(){
     if(!result)return
     const key=q('axis').value,i=+q('sample').value
     const lines=[result.sdm,result.fem].map(o=>o?.ok?o.points.map(z=>z[key]):[])
     const b=Math.max(.001,...lines.flat().map(Math.abs))
     const X=j=>57+j*536/360,Y=v=>87-72*v/b
     let svg='<svg viewBox="0 0 610 188" role="img" aria-label="'+T('气隙中线磁密','Mid-gap flux density')+'">'
     for(const v of [-b,0,b])svg+='<path d="M57 '+Y(v)+'h536" stroke="var(--rule)"/><text x="51" y="'+(Y(v)+4)+'" text-anchor="end">'+num(v)+' T</text>'
     for(let j=0;j<=360;j+=60)svg+='<text x="'+X(j)+'" y="180" text-anchor="middle">'+j+'°</text>'
     lines.forEach((z,h)=>{
       if(z.length)svg+='<polyline class="'+(h?'pff':'pfs')+'" points="'+z.concat(z[0]).map((v,j)=>X(j).toFixed(2)+','+Y(v).toFixed(2)).join(' ')+'" fill="none" stroke="currentColor" stroke-width="1.65"/>'
     })
     q('plot').innerHTML=svg+'<path stroke="var(--ink)" stroke-dasharray="4 3" d="M'+X(i)+' 10v151"/></svg>'
     q('value').textContent=i+'°　'+lines.map((z,j)=>labels[j+1]+' '+num(z[i],1,5)+' T').join('　')
   }
   function show(r){
     result=r
     const f=r.fem,s=r.sdm
     const errors=[r.error,s?.error,f?.error,r.scan?.error,r.convergence?.error].filter(Boolean)
     msg.textContent=(errors.length?T('校核异常 ','Check failed ')+errors.join(' / '):f?T('已完成三级计算','All tiers complete'):T('已完成子域计算','Subdomain complete'))+
      (r.mode==='auto'&&r.reasons?.length?' · '+r.reasons.map(k=>strings[k]).join(' / '):'')
     if(!s?.ok&&!f?.ok)return
     const rows=[r.network,s,f].map((o,j)=>!o||o.ok===false?'':'<tr><th>'+labels[j]+'</th>'+[['psiD',1e3],['psiQ',1e3],['Ld',1e6],['Lq',1e6],['Ldq',1e9]].map(([k,m])=>'<td>'+num(o[k],m,k.startsWith('psi')?6:4)+'</td>').join('')+'</tr>')
     q('results').innerHTML='<table><thead><tr><th>'+T('模型','Model')+'</th><th>ψd · mWb</th><th>ψq · mWb</th><th>Ld · µH</th><th>Lq · µH</th><th>Ldq · nH</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>'
     q('info').textContent=[s?.ok?'SDM '+s.orders+T(' 阶',' orders'):'',
      f?.ok?'FEM P'+r.order+' · '+f.nodes+T(' 节点',' nodes')+' · '+f.elements+T(' 单元',' elements')+' · '+T('残差 ','Residual ')+f.residual.toExponential(2)+' · '+T('铁心曲线外推面积上限 ','Peak extrapolated steel area ')+num(f.maxBeyond,100)+'%':'',
      r.fieldDifference!=null?T('气隙磁场相对差 ','Relative mid-gap field difference ')+num(r.fieldDifference,100,2)+'%':''].filter(Boolean).join('   /   ')
     if(f?.ok){
       const warning=[]
       if(['Ld','Lq'].some(k=>f[k]!=null&&r.network[k]>0&&Math.abs(f[k]/r.network[k]-1)>.05))
         warning.push(T('有限元与图谱的割线电感相差超过 5%','Map and FEM secants differ by over 5%'))
       if(Number.isFinite(r.network.Ldq)&&Math.abs(r.network.Ldq)>1e-13&&Math.abs(f.Ldq)>1e-13&&r.network.Ldq*f.Ldq<0)
         warning.push(T('Ldq 方向不同，建议核对网格和转子位置','Opposite Ldq signs. Check mesh and rotor position'))
       if(warning.length)msg.textContent+=' · '+warning.join(' / ')
     }
     q('panel').hidden=false;q('export').disabled=false
     extra.render(q('audit'),r)
     scans.show(q('spatial'),r)
     chart()
   }
   run.onclick=()=>{
     if(!point)return
     clear()
     const {id,iq,Ld,Lq,psiD,psiQ,Ldq,network}=point
     const g={...x,...root.MMPMDesign.freeze(a)}
     const settings=scans.options(),mode=q('mode').value
     if(!settings){msg.textContent=T('请检查转子角度和叠压系数（0.5 至 1）。','Check rotor angle and stacking factor (0.5 to 1).');return}
     const advanced=extra.settings(g,settings)
     if(!advanced){msg.textContent=T('请核对材料来源与叠压设置。','Check the material source and stacking settings.');return}
     if(mode==='sdm'&&(advanced.axisMode!=='native'||advanced.order===2||advanced.convergence)){msg.textContent=T('专项检查需要选择自动或两种场解。','Select automatic or both fields for FEM checks.');return}
     if(mode==='sdm'&&settings.samples){msg.textContent=T('周期扫描需要选择自动或两种场解。','Select automatic or both fields for a rotor scan.');return}
     const input={g,id,iq,count:360,end:a.inductances.end,...settings,...advanced,map:true,compare:true,mode,
       adaptive:q('level').value==='local',level:q('level').value==='2'?2:1,
       network:{Ld,Lq,psiD,psiQ,Ldq,shoeB:network?.shoeB,reverseLdq:network?.reverseLdq}}
     run.disabled=true;stop.hidden=false
     msg.textContent=T('正在计算子域场…','Solving subdomains…')
     const url=URL.createObjectURL(new Blob([root.PMFieldSource],{type:'text/javascript'}))
     const failed=()=>{stopWorker();msg.textContent=T('计算线程无法运行。','Worker unavailable.')}
     try{
       const w=worker=new Worker(url)
       w.onmessage=e=>{
         if(w!==worker)return
         if(!el.isConnected){stopWorker();return}
         const {progress,result:r,error}=e.data
         if(progress?.phase==='zero'||progress?.phase==='grid'){msg.textContent=(progress.phase==='zero'?T('零电流磁轴校核 ','Open-circuit check '):T('网格检查 ','Mesh check '))+progress.i+' / '+progress.n;return}
         if(progress?.phase==='angle'){msg.textContent=T('正在计算转角 ','Rotor scan ')+progress.i+' / '+progress.n;return}
         if(progress){msg.textContent=T('正在求解非线性有限元…','Solving nonlinear FEM…');return}
         stopWorker()
         if(error)msg.textContent=error
         else show(r)
       }
       w.onerror=()=>{if(w===worker)failed()}
       w.postMessage(input)
     }catch{failed()}finally{URL.revokeObjectURL(url)}
   }
   stop.onclick=()=>{clear();msg.textContent=T('已取消','Cancelled')}
   q('level').onchange=q('mode').onchange=clear
   for(const c of [...scans.controls,...extra.controls])c.oninput=clear
   q('axis').onchange=q('sample').oninput=chart
   q('export').onclick=()=>{
     if(!result)return
     const {id,iq,sdm,fem}=result
     const csv=['id_A,iq_A,angle_deg,sdm_Br_T,sdm_Btheta_T,fem_Br_T,fem_Btheta_T']
     for(let i=0;i<360;i++)csv.push([id,iq,i,...[sdm,fem].flatMap(o=>o?.ok?[o.points[i].br,o.points[i].bt]:['',''])].join(','))
     saveFile(csv.join('\r\n')+'\r\n','.mm-field.csv','text/csv;charset=utf-8')
   }
   return {point(p){
     if(p===point)return
     point=p;clear()
     q('amps').textContent=p?'Id '+num(p.id)+' A   ·   Iq '+num(p.iq)+' A':T('请先求解工作点','Solve the point first')
   }}
 }
 root.PMFieldView={mount}
})(globalThis)
