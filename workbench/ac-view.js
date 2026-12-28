// SPDX-License-Identifier: GPL-3.0-only
(function(root){
 'use strict'
 const D=root.MMACDesign,pi=Math.PI
 const t=(cn,en)=>root.MMI18n.lang==='en'?en:cn,f=(x,n=2)=>Number.isFinite(x)?String(+x.toFixed(n)):'—'
 const e=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const name=id=>id==='cage'?t('鼠笼式异步电机','Cage induction'):t('同步磁阻电机','Synchronous reluctance')
 const labels={
   post:['磁障中柱宽度','Barrier post width','mm'],
   endExtension:['每侧绕组直伸','Coil extension per leg','mm'],barExtension:['每端导条伸长','Bar extension per end','mm'],
   ringHeight:['端环径向高','Ring radial height','mm'],ringTemp:['端环温度','Ring temperature','°C'],
   ringRho:['20°C 端环电阻率','Ring ρ at 20°C','Ω·m'],barrierShape:['磁障底形','Barrier base',''],bend:['向轴侧挠度','Inward sag','mm'],
   slotWidth:['槽宽','Slot width','mm'],slotDepth:['含齿尖槽深','Total slot depth','mm'],opening:['槽口宽','Slot opening','mm'],tip:['齿尖高','Tooth tip','mm'],throw:['线圈节距','Coil pitch','slots'],stackingFactor:['叠压系数','Stacking factor',''],
   barWidth:['导条宽','Bar width','mm'],barDepth:['导条主体深','Bar body depth','mm'],barOpening:['转子槽口宽','Bar opening','mm'],barBridge:['转子槽颈深','Neck depth','mm'],ringArea:['端环截面积','End ring area','mm²'],ringDiameter:['端环中径','Ring mean Ø','mm'],rho:['20°C 笼条电阻率','Cage ρ at 20°C','Ω·m'],rotorTemp:['笼条温度','Cage temp.','°C'],bridge:['磁桥厚度','Bridge','mm'],slot:['槽形或节距干涉','Slot or pitch conflict'],barriers:['磁障干涉','Barrier interference'],
   watts:['目标轴功率','Shaft output','W'],line:['线电压上限','Line RMS voltage','V'],hz:['基频','Base frequency','Hz'],poles:['极数','Poles',''],
   limit:['相电流上限','Phase RMS limit','A'],temp:['导体温度','Conductor temp.','°C'],fill:['槽铜面积比','Copper fill factor',''],
   od:['定子外径','Stator OD','mm'],bore:['定子内径','Stator bore','mm'],shaft:['轴径','Shaft OD','mm'],stack:['铁心叠长','Stack','mm'],gap:['径向气隙','Radial gap','mm'],
   Q:['槽数','Stator slots',''],turns:['每线圈匝数','Turns per coil',''],bars:['转子导条数','Rotor bars',''],layers:['每极磁障层数','Barriers per pole',''],ratio:['磁障径向占比','Radial air fraction',''],
   R:['定子相电阻','Stator R','Ω'],R2:['转子折算电阻','Rotor R′','Ω'],Xs:['定子漏抗','Stator leakage X','Ω'],Xr:['转子折算漏抗','Rotor leakage X′','Ω'],Xm:['励磁电抗','Magnetizing X','Ω'],
   Ld:['直轴电感','d-axis L','mH'],Lq:['交轴电感','q-axis L','mH'],core:['额定电压铁损','Core loss at rated V','W'],friction:['同步转速机械损耗','Drag at sync. speed','W']}
 const label=k=>labels[k]?t(...labels[k]):e(k)
 const profile=k=>[t('直底 U 形','Straight U'),t('V 形底','V base'),t('圆弧底','Arc base')][Number(k)]
 const reason=k=>({current:t('电流密度','Current density'),geometry:t('几何不适用','Geometry'),power:t('功率不足','Power unavailable'),voltage:t('电压不足','Voltage unavailable'),slip:t('转差率','Slip'),flux:t('磁密','Flux density'),post:t('中柱过窄或与磁障端部干涉','Post too narrow or intersects barrier ends')})[k]||label(k)
 const input=(v,k)=>{
   const [min,max,whole]=D.limits[k],unit=labels[k][2]
   if(k==='barrierShape')return '<label>'+label(k)+'<select data-ac-param="barrierShape">'+[0,1,2].map(i=>'<option value="'+i+'"'+(Number(v[k])===i?' selected':'')+'>'+profile(i)+'</option>').join('')+'</select></label>'
   return '<label>'+label(k)+(unit?' · '+unit:'')+'<input type="number" data-ac-param="'+k+'" step="'+(whole?1:'any')+'" min="'+min+'" max="'+max+'" placeholder="'+t('自动','Auto')+'" value="'+e(v[k])+'"></label>'
 }
 const btn=(key,s,active=false)=>'<button type="button" data-ac="'+key+'" class="'+(active?'primary':'')+'">'+s+'</button>'
 const wrap=(text,html)=>'<section class="card"><h2>'+text+'</h2>'+html+'</section>'
 const table=(heads,body)=>'<div class="ac-scroll"><table><thead><tr>'+heads.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const matrix=rows=>'<dl class="ac-grid">'+rows.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'
 const comment=s=>'<p class="ac-comment">'+s+'</p>'
 function section(a){
   const {g}=a,{od,bore,gap,shaft}=g,R=bore/2,r=R-gap
   const poly=D.section(g),st=od/1400
   const circle=(u,c)=>'<circle r="'+u+'" fill="'+c+'" stroke="#465968" stroke-width="'+st+'"/>'
   const shape=(list,c,edge)=>list.map(v=>'<polygon points="'+v.map(([x,y])=>x.toFixed(5)+','+(-y).toFixed(5)).join(' ')+'" fill="'+c+'" stroke="'+edge+'" stroke-width="'+st+'"/>').join('')
   return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+name(g.structure)+'" viewBox="'+[-od*.53,-od*.53,od*1.06,od*1.06].join(' ')+'">'+circle(od/2,'#b6c5cb')+circle(R,'#f8fbfc')+
     shape(poly.stator,'#f8fbfc','#f8fbfc')+shape(poly.copper,'#c67b45','#f8fbfc')+circle(r,'#718b96')+shape(poly.bars,'#ead5a4','#4a606c')+shape(poly.barriers,'#f8fbfc','#445867')+circle(shaft/2,'#f8fbfc')+'</svg>'
 }
 function plot(x,a,data){
   const y=176,w=478,end=data.at(-1).rpm,max=1.1*Math.max(...data.map(z=>z.torque),a.t.torque)
   const cx=z=>50+w*z.rpm/end,cy=z=>y-147*z.torque/max
   const tick=(x,y,v,align)=>'<text x="'+x+'" y="'+y+'" font-size="12" fill="currentColor" text-anchor="'+align+'">'+v+'</text>'
   let axis='',axes=''
   for(let j=0;j<=4;j++){
     const p=y-j*147/4,X=50+j*w/4
     axis+='<path d="M50 '+p+'h'+w+'" stroke="currentColor" opacity=".15"/>'+tick(45,p+4,f(j*max/4,1),'end')+tick(X,195,f(j*end/4,0),'middle')
   }
   return '<svg viewBox="0 0 570 220" role="img" aria-label="'+t('转矩与转速','Torque versus speed')+'">'+axis+tick(10,16,'N·m','start')+tick(528,214,'rpm','end')+
    '<polyline fill="none" stroke="#007a82" stroke-width="2.6" points="'+data.map(z=>cx(z)+','+cy(z)).join(' ')+'"/><circle r="5" cx="'+cx(a.t)+'" cy="'+cy(a.t)+'" fill="#c45724"/></svg>'
 }
 const rules=()=>t('仅供三相星接初选。整数槽、单支路，按等效铜截面估计电流密度。筛选限值为 7 A/mm²、气隙 1.05 T、轭部 1.9 T 和转差率 12%。采用线性铁心近似，不含磁饱和、斜槽、谐波、逆变器或热限值验证。','Preliminary three-phase Y sizing. Integral slots, one parallel path. Checks use equivalent copper area, 7 A/mm², 1.05 T air gap, 1.9 T yoke and 12% slip. Linear magnetic model. Saturation, skew, harmonics, inverter and thermal validation are excluded.')
 const theory=k=>k==='cage'?t('额定频率下的每相 T 形等效电路。按正常运行支路求满足轴功率的最小转差率。铝导条及端环阻抗折算到定子侧，未计深槽效应。','Per-phase T circuit at line frequency. Finds the lowest slip for the requested shaft output. Aluminium bars and end rings are referred to the stator. Deep-bar effects are excluded.'):
 t('直轴为高磁导轴。初选按磁障和肋部磁路估算凸极比。底形差异在二维场解中计算。挠度从原底边向轴测量，中柱宽度为 0 时磁障连通，至少 0.15 mm 时将各层分开。','The d axis has higher permeance. Sizing estimates saliency from the barrier and rib paths. The field solve resolves the selected profile. Sag points toward the shaft. A post of 0.15 mm or more splits each layer. Enter zero for continuous barriers.')
 function compute(doc){
   const id=doc.mode,v=doc[id],r=D.generate(id,v),list=r.candidates||[],a=list.find(z=>z.id===v.pick)||list[0]
   return {id,v,r,a,list}
 }
 function detail(a){
   const {c,g,t:z,J,yoke}=a
   const entries=[[t('转速','Speed'),f(z.rpm,1)+' rpm'],[t('电磁转矩','EM torque'),f(z.torque)+' N·m'],[t('相电流','Phase RMS'),f(z.current)+' A'],[t('功率因数','Power factor'),f(z.pf,3)],
     [t('估算效率','Est. efficiency'),f(z.eta)+'%'],[t('线电压','Line RMS'),f(z.voltage)+' V'],[t('定子铜耗','Stator Cu'),f(z.cu)+' W'],[g.bars?t('转子电阻损耗','Cage losses'):t('转子铜耗','Rotor Cu'),f(z.rotorCu)+' W'],
     [t('估算铁损','Est. core loss'),f(z.iron)+' W'],[t('机械损耗','Mechanical loss'),f(z.drag)+' W'],[t('电流密度','Current density'),f(J)+' A/mm²'],[t('估算轭磁密','Est. yoke B'),f(yoke)+' T'],
     [t('每相匝数','Turns per phase'),c.N],[t('绕组因数','Winding factor'),f(c.kw,4)],['R₁',f(c.R,4)+' Ω'],[t('气隙磁密','Gap B'),f(z.airFlux,3)+' T']]
   entries.push([t('平均每匝线长','Mean turn length'),f(c.winding.turn,1)+' mm'],[t('每相端部漏感','End leakage per phase'),f(c.Lend*1e3,3)+' mH'])
   if(g.bars)entries.push([t('转差率','Slip'),f(100*z.slip,3)+'%'],['R₂′',f(c.R2,4)+' Ω'],['Xm',f(c.Xm)+' Ω'],['X₁ / X₂′',f(c.Xs)+' / '+f(c.Xr)+' Ω'],[t('端环每段电阻','Ring segment R'),f(c.ring.segmentR*1e6,3)+' μΩ'],[t('环高 × 轴向厚','Ring height × width'),f(c.ring.height)+' × '+f(c.ring.width)+' mm'])
   else entries.push(['Id / Iq · '+t('峰值','Peak'),f(z.id)+' / '+f(z.iq)+' A'],['Ld / Lq',f(1e3*c.Ld)+' / '+f(1e3*c.Lq)+' mH'],['Ld / Lq · '+t('比值','Ratio'),f(c.Ld/c.Lq,3)],[t('电流角','Current angle'),f(z.angle)+'°'])
   return entries
 }
 function mount(el,doc,{persist,saveFile}){
   el.setAttribute('translate','no')
   let dispose
   const restore={},bank=root.MMACSamples||{}
   const same=o=>JSON.stringify({...o,pick:''})
   let previousDesign,recheck
   function fieldOptions(id,v){
     const common={saveFile,sample:record(id,v),onSteel:choice=>{
       if(choice)v.fieldSteel=choice
       else delete v.fieldSteel
       persist()
     }}
     if(id!=='synrm')return common
     return {...common,recheck:recheck?.key===same(v)?recheck.point:null,onDesign:(h,point)=>{
       if(doc.mode!==id||!h.accepted||!h.id)return
       const fresh=D.clean({synrm:h.x}).synrm
       if(!D.prepare({...fresh,structure:id}).ok)return
       previousDesign=v
       doc[id]=fresh
       recheck={key:same(fresh),point}
       render()
       el.querySelector('[data-ac-fem]')?.scrollIntoView?.({block:'nearest'})
     }}
   }
   function record(id,v){
     // The four sample excitations also apply to a different steel curve.
     const {fieldSteel,material,...sizing}=v
     return Object.values(bank).find(c=>c.family===id&&same(D.clean({[id]:c.x})[id])===same(sizing))
   }
   function examples(id,v){
     const list=Object.entries(bank).filter(([,c])=>c.family===id)
     if(!list.length)return ''
     return '<details data-ac-library><summary>'+t('验证样本库','Validation samples')+'</summary>'+
       comment(t('载入后可在场解区选择四个固定工况。本次切换前的条件可恢复。','Load a machine to select its four field cases. You can restore the preceding inputs.'))+
       '<div class="tools">'+list.map(([key,c])=>btn('sample-'+key,c.x.Q+'S / '+c.x.poles+'P'+(c.x.bars?' · '+c.x.bars+t(' 条',' bars'):' · '+c.x.layers+t(' 层',' layers')),record(id,v)===c)).join('')+
       (restore[id]?btn('undo-sample',t('恢复输入','Restore inputs')):'')+'</div></details>'
   }
   function barriers(v){
     const columns={diameter:t('参考直径','Reference Ø'),inner:t('底部厚','Base height'),outer:t('侧部宽','Side width'),web:t('内侧间距','Inner span'),bridge:t('磁桥厚','Bridge')}
     return '<details data-ac-barriers><summary>'+t('逐层磁障 · mm','Barrier layers · mm')+'</summary>'+
       (v.barriers?v.barriers.map((b,i)=>'<strong>'+t('第 ','Layer ')+(i+1)+'</strong><div class="ac-fields">'+Object.entries(columns).map(([k,title])=>'<label>'+title+'<input type="number" data-ac-layer="'+i+'" data-ac-column="'+k+'" step="any" min=".01" value="'+e(b[k])+'"></label>').join('')+'</div>').join('')+btn('auto-layers',t('恢复自动分层','Use generated layers')):btn('edit-layers',t('按当前方案逐层编辑','Edit selected layers')))+'</details>'
   }
   function render(){
     const id=doc.mode,v=doc[id]
     const isCage=id==='cage'
     const fields=items=>'<div class="ac-fields">'+items.map(k=>input(v,k)).join('')+'</div>'
     const details=(s,k)=>'<details><summary>'+s+'</summary>'+fields(k)+'</details>'
     el.innerHTML='<div class="design-context"><p>'+t('三相内转子 · 自动初选与二维有限元复核','Three-phase inner rotors · automatic sizing and 2D finite elements')+'</p><div class="tools">'+
      D.kinds.map(k=>btn(k,name(k),k===id)).join('')+'</div></div><div class="ac-body">'+
      wrap(t('设计条件','Design inputs'),'<form id="ac-form" novalidate>'+fields(['watts','line','hz','poles','limit','temp','fill'])+
      comment(t('以下可选输入留空时自动搜索或估算。','Leave optional inputs blank for search or estimation.'))+
      examples(id,v)+
      (!isCage&&previousDesign?'<div class="tools">'+btn('undo-design',t('撤销磁障变更','Undo barrier design'))+'</div>':'')+
      details(t('几何与绕组','Geometry and winding'),['od','bore','stack','gap','shaft','Q','turns',...(isCage?['bars']:['layers','ratio'])])+
      details(t('冲片与端绕组','Laminations and coil ends'),D.extra(id).slice(0,7))+
      details(isCage?t('鼠笼与端环','Cage and end rings'):t('磁障与磁桥','Barriers and bridges'),D.extra(id).slice(7))+
      (isCage?'':barriers(v))+
      details(t('覆盖等效参数','Override circuit data'),['R',...(isCage?['R2','Xs','Xr','Xm']:['Ld','Lq']),'core','friction'])+
      '<div class="tools">'+btn('reset',t('恢复示例','Example'))+btn('release',t('解除尺寸锁定','Unlock geometry'))+'<button class="primary" type="submit">'+t('生成方案','Generate')+'</button></div></form>'+comment(theory(id)))+
      '<div id="ac-results" aria-live="polite"></div></div>'
     if(v.barriers)for(const k of ['layers','bridge','ratio'])el.querySelector('[data-ac-param="'+k+'"]').disabled=true
     if(!isCage)el.querySelector('[data-ac-param="bend"]').disabled=!Number(v.barrierShape)
     el.querySelector('form').onsubmit=ev=>{ev.preventDefault();update()}
     update()
   }
   function update(){
     dispose?.();dispose=null
     const {id,v,a,r,list}=compute(doc),out=el.querySelector('#ac-results')
     const im=id==='cage'
     persist()
     if(!r.ok){
       if(r.error==='barriers'){
         out.innerHTML=wrap(t('检查磁障','Check barriers'),comment(t('逐层尺寸需为正值，层数应匹配。','Use positive dimensions and check the layer count.')))
         return
       }
       const k=r.error,range=D.limits[k]||[0,0]
       out.innerHTML=wrap(t('检查输入','Check input'),comment(reason(k)+' · '+range[0]+' – '+range[1]+
        (k==='Q'?t('，槽数应为极数的 3 倍的整数倍。',' · Use multiples of three times the pole count.'):k==='bars'||k==='poles'?t('，使用偶数，槽数和导条数应不同。',' · Use even numbers and different slot and bar counts.'):k==='Ld'?' · Ld > Lq':'')+
        (range[2]?t(' 仅限整数。',' Integers only.'):'')))
       return
     }
     const skipped=Object.entries(r.rejected).map(([k,n])=>reason(k)+' × '+n).join(' · ')
     if(!a){
       const fixed=D.prepare({...v,structure:id})
       out.innerHTML=wrap(t('未找到工作点','No operating point'),comment(skipped)+comment(t('请核对电压与目标功率，或解除几何锁定。','Check the voltage and power target or unlock the geometry.')))+(fixed.ok?wrap(t('指定尺寸','Specified geometry'),'<div class="ac-main"><div>'+section(fixed.a)+'</div></div>')+'<div data-ac-fem></div>':'')
       if(fixed.ok)dispose=root.MMACFieldView.mount(out.querySelector('[data-ac-fem]'),fixed.x,fixed.a,fieldOptions(id,v))
       return
     }
     const {g}=a,series=D.curve(r.x,a)
     const matches=a.checks.length?'<p class="notice caution">'+t('未通过初筛','Outside limits')+' · '+a.checks.map(reason).join(' / ')+'</p>':''
     const picked=list.indexOf(a),visible=Math.min(list.length,10)
     const rows=list.slice(0,visible).map((item,j)=>{
       const {g,t:z}=item
       return [btn('pick-'+j,(j===picked?'✓ ':'')+String(j+1),j===picked),g.Q+' / '+(im?g.bars:g.layers),g.bore+' × '+g.stack,g.turns,
        f(z.rpm,0),f(z.current),f(z.eta),item.checks.length?item.checks.map(reason).join(' · '):'✓']
     })
     out.innerHTML=wrap(name(id)+'　'+g.Q+'S / '+g.poles+'P · '+t('方案','Design')+' '+(picked+1),
       matches+'<div class="ac-main"><div class="ac-cut">'+section(a)+comment(t('定子外径 / 内径 / 叠长','Stator OD / bore / length')+'　'+g.od+' / '+g.bore+' / '+g.stack+' mm')+'</div>'+
       '<div><div class="tools">'+btn('lock',t('锁定本方案','Lock design'))+btn('svg','SVG')+btn('csv',t('曲线 CSV','Curve CSV'))+'</div>'+
       plot(r.x,a,series)+comment(im?t('额定电压与频率下的电磁转矩，橙点为工作点。','Electromagnetic torque at rated voltage and frequency. Orange indicates duty.'):t('电压电流约束下的转矩上限，橙点为工作点。','Torque envelope at the voltage and current limits. Orange indicates duty.'))+'</div></div>'+
       matrix(detail(a))+'<details><summary>'+t('实际冲片参数','Resolved lamination dimensions')+'</summary>'+matrix(D.extra(id).map(k=>[label(k),k==='barrierShape'?profile(g[k]):k==='rho'||k==='ringRho'?g[k]?.toExponential(3):f(g[k],4)+' '+labels[k][2]]))+'</details>')+'<div data-ac-fem></div>'+
       wrap(t('候选方案','Candidates')+' · '+r.passing+' / '+list.length+' '+t('通过初筛','within limits'),
        comment(t('按越限项数、效率及叠长与电流密度惩罚排序，显示前','Ranked by constraint violations and efficiency with penalties for length and current density. Showing the first')+' '+visible)+
        table(['#',im?t('槽 / 条','Slots / bars'):t('槽 / 层','Slots / layers'),t('内径 × 叠长','Bore × stack'),t('匝','Turns'),'rpm','A','η %',t('初筛','Checks')],rows)+
        (skipped?comment(t('未列出','Excluded')+'　'+skipped):'')+comment(rules()))
     dispose=root.MMACFieldView.mount(out.querySelector('[data-ac-fem]'),r.x,a,fieldOptions(id,v))
   }
   el.addEventListener('languagechange',render)
   el.oninput=ev=>{
     if(ev.target.dataset.acLayer!=null){
       const d=ev.target.dataset,row=doc[doc.mode]
       row.barriers[d.acLayer][d.acColumn]=+ev.target.value
       row.pick='';update();return
     }
     const k=ev.target.dataset.acParam
     if(!k)return
     const row=doc[doc.mode]
     if(k==='barrierShape'){
       const bend=el.querySelector('[data-ac-param="bend"]')
       bend.disabled=!Number(ev.target.value)
       if(bend.disabled)row.bend=bend.value=''
     }
     row[k]=ev.target.value;row.pick='';update()
   }
   el.onclick=ev=>{
     const key=ev.target.closest('button[data-ac]')?.dataset.ac
     if(!key)return
     const {a,id,v,r,list}=compute(doc)
     if(D.kinds.includes(key)){doc.mode=key;render()}
     else if(key.startsWith('sample-')){
       const sample=bank[key.slice(7)]
       if(sample?.family===id){
         restore[id]??=v;doc[id]=D.clean({[id]:sample.x})[id];render()
         el.querySelector('[data-ac-library]').open=true
       }
     }
     else if(key==='undo-sample'&&restore[id]){doc[id]=restore[id];delete restore[id];render()}
     else if(key==='undo-design'&&id==='synrm'&&previousDesign){doc[id]=previousDesign;previousDesign=null;recheck=null;render()}
     else if(key==='edit-layers'||key==='auto-layers'){
       if(key==='edit-layers'){
         if(!a?.g.barriers){el.querySelector('[data-ac-barriers]').querySelector('button').textContent=t('请先生成可用方案','Generate a valid design first');return}
         Object.assign(v,D.freeze(a));v.barriers=a.g.barriers.map(b=>({...b}))
       }else delete v.barriers
       v.pick='';render();el.querySelector('[data-ac-barriers]').open=true
     }
     else if(key==='reset'){doc[id]=D.clean()[id];render()}
     else if(key==='release'){delete v.barriers;for(const k of ['od','stack','bore','gap','shaft','turns','Q','bars','layers','ratio',...D.extra(id)])if(k in v)v[k]='';v.pick='';render()}
     else if(key.startsWith('pick-')){v.pick=list[Number(key.slice(5))].id;update()}
     else if(a&&key==='lock'){Object.assign(v,D.freeze(a));v.pick=a.id;render()}
     else if(a&&key==='svg')saveFile(section(a),' · '+id+'.svg','image/svg+xml;charset=utf-8')
     else if(a&&key==='csv'){
       const columns=['rpm','torque','current','voltage','slip','id','iq','input','output','cu','rotorCu','iron','drag','eta','pf']
       const csv=['rpm,Te_Nm,I_phase_RMS_A,U_line_RMS_V,slip,Id_peak_A,Iq_peak_A,input_W,shaft_W,stator_cu_W,rotor_cu_W,core_W,drag_W,efficiency_percent,power_factor',...D.curve(r.x,a).map(z=>columns.map(k=>z[k]??'').join(','))]
       saveFile('\ufeff'+csv.join('\r\n'),' · '+id+'.csv','text/csv;charset=utf-8')
     }
   }
   render()
 }
 function report(doc){
   const {id,v,r,a}=compute(doc)
   const grade=D.fieldGrade(v)
   const source=grade?.kind==='custom'?t('项目自定义曲线','Custom project curve'):grade?.source||t('请重新选择','Reselect curve')
   return [name(id),theory(id),rules(),...[...D.fields(id),...D.extra(id)].filter(k=>v[k]).map(k=>label(k)+'  '+v[k]+' '+labels[k][2]),
     t('场解 B-H（不改变等效电路铁损）','Field B-H (circuit core loss unchanged)')+'  '+source,
     ...(a?[JSON.stringify(a.g),...detail(a).map(row=>row.join('  ')),a.checks.map(reason).join(' / ')]:[r.error||t('未找到工作点','No operating point')])].join('\r\n')
 }
 root.MMACView={mount,section,report}
})(globalThis)
