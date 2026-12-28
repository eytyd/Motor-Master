// SPDX-License-Identifier: GPL-3.0-only
// Short-lived FEM jobs. The project stores the design, never a stale solution.
(function(root){
 'use strict'
 const regions=['空气|Air','导条|Bar','绕组|Winding','槽口|Opening','钢轴|Steel shaft','定子齿|Stator tooth','定子轭|Stator yoke','转子铁心|Rotor steel','磁桥|Bridge','磁障邻近铁肋|Barrier rib','','磁障|Barrier']
 const clean=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const num=(v,d=3)=>Number.isFinite(v)?String(+v.toFixed(d)):'—'
 const T=(cn,en)=>root.MMI18n.lang==='en'?en:cn
 function mount(host,x,a,{saveFile,sample,onDesign,recheck,onSteel}){
   const im=x.structure==='cage',t=a.t||{}
   const profile=k=>[T('直底 U 形','Straight U'),T('V 形底','V base'),T('圆弧底','Arc base')][k]
   const get=k=>host.querySelector('[data-af="'+k+'"]')
   const label=(key,s,h)=>'<label>'+s+'<'+h+' data-af="'+key+'"></label>'
   const number=(key,s,n,min,max,step='any')=>label(key,s,'input type="number" required value="'+num(n,8)+'" min="'+min+'" max="'+max+'" step="'+step+'"')
   const select=(key,s,values)=>'<label>'+s+'<select data-af="'+key+'">'+values.map(([i,v])=>'<option value="'+i+'">'+v+'</option>').join('')+'</select></label>'
   const btn=(key,s,c='')=>'<button data-af="'+key+'" type="button" '+c+'>'+s+'</button>'
   const note=s=>'<p class="ac-comment">'+s+'</p>'
   const stats=list=>'<dl class="ac-grid">'+list.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'
   const D=root.MMACDesign
   const choices=[[D.defaultSteel,T('Modelica M350-50A · 默认拟合','Modelica M350-50A · Default fit')],
     ...(x.material?.bh?[['custom',T('项目自定义曲线','Custom project curve')]]:[]),
     ...D.fieldGrades().map(g=>[g.id,g.code+' · '+g.thickness.toFixed(2)+' mm · '+
       (g.thin?T('薄片假设','Hypothetical strip'):T('工程估算','Estimate'))])]
   if(!D.fieldGrade(x))choices.unshift(['',T('原曲线不可用，请重新选择','Curve unavailable. Select another curve.')])
   function describeSteel(){
     const g=D.fieldGrade(x)
     const info=g?.kind==='estimate'?'Motor Master · '+g.modelVersion+' · '+g.code+
       T(' 工程估算，未实测。',' estimate, unmeasured. '):
       g?.kind==='custom'?T('使用项目自定义磁化曲线。','Using the project B–H curve. '):
       g?T('Modelica 4.0.0 的 M350-50A 拟合曲线，取样至 2.08 T。','Modelica 4.0.0 M350-50A fit sampled to 2.08 T. '):
       T('原曲线不可用。','Selected curve unavailable. ')
     get('steelSource').textContent=info+T('仅替换磁场计算的 B-H 曲线，等效电路铁损保持原值。',
       'Applies only to the field B–H curve. Equivalent-circuit core loss stays unchanged.')
   }
   const stage=im?T('在相带与导条的公共周期内采样。默认按基波转差频率计算导条与两端环电流。建议至少 3 个位置和 4 个相位。','Positions span the common period of the phase belts and bars. By default all bars and both rings use the fundamental slip frequency. Use at least 3 positions and 4 phases for comparison.'):
     T('从高磁导直轴向交轴设置电流角。对六分之一个电周期等距采样，主转矩取气隙应力平均。','Current angle runs from the high-permeance d axis toward q. Stress torque is averaged across one sixth of an electrical period.')
   host.innerHTML='<section class="card ac-fem"><h2>'+T('二维有限元复核','2D finite element check')+'</h2>'+
     note(T('电流激励 · 二阶三角形 · 钢轴。','Current excitation · quadratic triangles · steel shaft. ')+stage)+
     '<form>'+select('steel',T('场解电工钢 · B-H 曲线','Field steel · B–H curve'),choices)+
     '<p class="ac-comment" data-af="steelSource" aria-live="polite"></p>'+
     (sample?select('case',T('样本工况','Sample excitation'),[['',T('按当前输入','Custom')],...sample.points.map((p,i)=>[i,(i+1)+' · '+p.hz+' Hz · '+p.current+' A · '+(im?'s '+num(p.slip*100)+'%':p.angle+'°')])]):'')+'<div class="ac-fields">'+
     number('current',T('相电流 RMS · A','Phase RMS · A'),(im?t.current:t.activeCurrent)??t.current??x.limit,0,3000)+
     number('hz',T('电频率 · Hz','Frequency · Hz'),x.hz,.1,1000)+
     (im?number('slip',T('转差率 · %','Slip · %'),100*(t.slip??.03),0,100):number('angle',T('电流角 · °e','Current angle · °e'),t.angle??45,0,90))+
     number('position',T('初始机械角 · °','Initial position · °m'),0,-360,360)+
     select('level',T('网格','Mesh'),[[1,'L1'],[2,'L2'],[3,'L3']])+
     number('samples',T('转子位置数','Positions'),1,1,48,1)+
     (im?select('phases',T('半周期相位点','Half-cycle samples'),[2,4,6,8,12].map(v=>[v,v]))+
       select('physics',T('转差模型','Slip model'),[['resolved',T('基波转差','Fundamental slip')],['moving',T('运动谐波诊断','Motion harmonics')],['transient',T('旋转时步','Rotating time steps')]])+
       select('slices',T('导条径向分层','Radial bar slices'),[4,1,2,6,8].map(n=>[n,n]))+
       select('ringLeakage',T('双端环漏感','End-ring inductance'),[[1,T('耦合端环','Coupled rings')],[0,T('仅保留电阻','Resistance only')]]):'')+
     select('check',T('相邻网格复核','Adjacent mesh check'),[[0,T('关闭','Off')],[1,T('开启','On')]])+'</div>'+
     (im?'<p data-af="motion" class="ac-comment" hidden>'+T('运动谐波按各阶相对转速联合求解 3 至 8 个位置，耗时较长。仅用于稳态诊断，不支持目标寻优。','Motion harmonics couple 3 to 8 positions at signed slip frequencies. This slower steady-state diagnostic is excluded from target searches.')+'</p>':'')+
     (im?'<div data-af="timing" hidden><div class="ac-fields">'+
       number('steps',T('每电周期步数','Steps per cycle'),96,12,768,6)+
       number('cycles',T('电周期数','Electrical cycles'),2,1,24,1)+
       select('startup',T('初值','Initial state'),[['stationary',T('固定转子预热','Fixed-rotor preload')],['zero',T('零磁链','Zero flux')]])+
       '</div>'+note(T('给定机械转速，逐步联立运动气隙、非线性磁场及各导条层电流。末周期按应力转矩计，至少用两周期检查变化。总计最多 4608 步，可能耗时数分钟。','Prescribed speed. Each step couples the moving gap, nonlinear field and bar layers. The last cycle gives mean stress torque. Use at least two cycles to check drift. Up to 4608 steps. This can take several minutes.'))+'</div>':
       '<details data-af="shapes"><summary>'+T('磁障优化条件','Barrier search settings')+'</summary><div class="ac-fields">'+
       select('profiles',T('备选底形','Candidate profiles'),[['all',T('三种底形','All three')],...[0,1,2].map(v=>[v,profile(v)])])+
       select('post',T('中柱','Steel post'),[[1,T('允许变更','May change')],[0,T('无中柱','No post')]])+
       number('budget',T('方案上限（含原型）','Designs incl. baseline'),7,4,24,1)+
       number('iron',T('最薄铁肋 · mm','Min. ligament · mm'),.35,.15,10)+
       number('weight',T('脉动权重 · %','Ripple weight · %'),35,0,100)+
       label('cap',T('脉动上限 · %','Ripple cap · %'),'input type="number" min="0" max="2000" step="any" placeholder="'+T('不限','Optional')+'"')+
       '</div>'+note(T('固定电流、角度和频率。每个方案至少复核 12 个位置。按保守轴功率、电压、电流、磁密、铁肋及脉动上限筛选，再比较转矩与峰峰脉动。铁肋宽度仅作几何筛选，需另做强度分析。','Fixed current, angle and frequency. Each design gets at least 12 field positions. Checks cover conservative shaft output, voltage, current, flux, ligament width and the optional ripple cap. Ranking weighs torque against peak-to-peak ripple. Mechanical stress requires separate verification.'))+'</details>')+
     '<div class="tools"><button type="submit" class="primary" data-af="run">'+T('计算磁场','Solve field')+'</button>'+
     btn('refine',T('按目标功率寻优','Search for target power'))+(im?'':btn('optimize',T('优化磁障','Optimize barriers')))+btn('stop',T('停止','Stop'),'hidden')+'</div></form>'+
     note(T('寻优在当前结构和频率下调整电流与'+(im?'转差率':'电流角')+'，再做多位置复核。计算不计铁损、逆变器与热限值。磁场结果随输入变更清空。','Search adjusts current and '+(im?'slip':'current angle')+' at fixed geometry and frequency, then checks multiple positions. Excludes core, inverter and thermal limits. Edits clear the field results.'))+
     '<p data-af="status" class="ac-comment" role="status"></p><div data-af="out"></div></section>'
   let worker=null,observer=null,plot=null
   const form=host.querySelector('form'),out=get('out')
   const status=s=>get('status').textContent=s
   const moving=()=>im&&get('physics').value==='moving'
   const timed=()=>im&&get('physics').value==='transient'
   function setMode(){
     if(!im)return
     const on=moving(),n=get('samples')
     n.min=on?3:1;n.max=on?8:48
     get('motion').hidden=!on
     get('refine').disabled=on||timed()
     n.disabled=get('check').disabled=timed()
     get('timing').hidden=!timed()
     for(const k of ['steps','cycles','startup'])get(k).disabled=!timed()
     if(timed())get('check').value=0
     if(on||timed()){
       if(on)n.value=Math.max(3,Math.min(8,+n.value))
       if(+get('phases').value<4)get('phases').value=4
     }
   }
   setMode()
   if(!im&&recheck){
     for(const k of ['current','hz','angle','position','samples','level'])if(recheck[k]!=null)get(k).value=recheck[k]
     get('check').value=+Boolean(recheck.check)
   }
   function stop(){
     worker?.terminate();worker=null;observer?.disconnect();observer=null
     get('stop').hidden=true;get('run').disabled=false;get('refine').disabled=moving()||timed()
     if(!im)get('optimize').disabled=false
   }
   function reset(){
     stop();status('');plot?.destroy();plot=null;out.replaceChildren()
   }
   const steel=get('steel')
   steel.required=true
   steel.value=D.fieldGrade(x)?D.steelID(x):''
   describeSteel()
   steel.onchange=()=>{
     // Invalidate the old field, retaining excitation, mesh and sample inputs.
     reset()
     if(!steel.value)return
     if(steel.value===(x.material?.bh?'custom':D.defaultSteel))delete x.fieldSteel
     else x.fieldSteel=steel.value
     onSteel?.(x.fieldSteel)
     describeSteel()
   }
   form.oninput=ev=>{
     reset()
     if(im&&ev.target===get('physics'))setMode()
     if(!sample)return
     const menu=get('case')
     if(ev.target!==menu){
       if(['current','hz','slip','angle'].includes(ev.target.dataset.af))menu.value=''
       return
     }
     if(!menu.value)return
     const p=sample.points[+menu.value]
     get('hz').value=p.hz;get('current').value=p.current;get('position').value=0
     get('samples').value=im?3:12;get('level').value=1;get('check').value=0
     if(im){get('slip').value=num(p.slip*100,8);get('phases').value=4;get('slices').value=4;get('ringLeakage').value=1}
     else get('angle').value=p.angle
   }
   form.onsubmit=e=>{e.preventDefault();run(false)}
   get('stop').onclick=()=>{reset();status(T('已停止','Stopped'))}
   get('refine').onclick=()=>{if(form.reportValidity())run(true)}
   if(!im)get('optimize').onclick=()=>{
     if(!form.reportValidity()){get('shapes').open=true;return}
     run(false,true)
   }
   function run(refine,optimize=false){
     reset()
     const v=k=>+get(k).value
     const options={field:true,level:v('level'),samples:v('samples'),current:v('current'),hz:v('hz'),position:v('position'),check:!!v('check'),
       ...(im?{slip:v('slip')/100,phases:v('phases'),physics:get('physics').value,slices:v('slices'),ringLeakage:!!v('ringLeakage')}:{angle:v('angle')})}
     if(timed()){
       Object.assign(options,{steps:v('steps'),cycles:v('cycles'),initialization:get('startup').value,samples:1})
       if(options.steps*options.cycles>4608){status(T('总步数最多 4608。','Limit the run to 4608 steps.'));return}
     }
     if(optimize){
       Object.assign(options,{profiles:get('profiles').value==='all'?[0,1,2]:[v('profiles')],
         budget:v('budget'),minIron:v('iron'),allowPost:!!v('post'),rippleWeight:v('weight')/100,
         maxRipple:get('cap').value===''?null:v('cap'),samples:Math.max(12,options.samples)})
     }
     let url
     const fail=err=>{
       stop()
       const message=({material:T('磁化曲线无效，请检查项目数据或选择其他场解电工钢。','Invalid curve. Check the project data or select another field steel.'),
         'transient-options':T('请检查时步、周期及预热条件。','Check steps, cycles and initialization.'),
         'transient-matrix':T('端环矩阵不可逆，请核对笼条参数。','Check the ring and bar dimensions.'),
         'barrier-search':T('未找到满足几何约束的其它磁障。','No other profile passed the geometry checks.'),
         'options':T('请检查求解参数。','Check solver inputs.'),
         'convergence':T('磁场未收敛，请检查工况或增加时步分辨率。','Field convergence failed. Check excitation or increase time resolution.'),
         'size':T('算例过大，请降低网格级别或导条分层数。','Problem too large. Reduce mesh level or radial slices.'),
         'motion-size':T('运动耦合系统过大，请减少位置或分层数。','Motion system too large. Reduce positions or slices.'),
         'motion-convergence':T('运动谐波未收敛。','Motion harmonics failed to converge.'),
         'motion-balance':T('运动谐波功率校核未通过。','Motion harmonic power check failed.'),
         'motion':T('运动诊断需 3 至 8 个位置与运动扩展。','Motion analysis requires 3 to 8 positions and the motion module.')})[err]
       status(T('未获得有效场解 · ','Field solve unavailable · ')+(message||String(err||'worker').slice(0,140)))
     }
     try{
       url=URL.createObjectURL(new Blob([root.PMFieldSource],{type:'text/javascript'}))
       const active=worker=new Worker(url)
       observer=new MutationObserver(()=>{if(!host.isConnected)reset()})
       observer.observe(document.body,{childList:true,subtree:true})
       get('stop').hidden=false;get('run').disabled=get('refine').disabled=true
       if(!im)get('optimize').disabled=true
       status(T('正在组装网格…','Preparing mesh…'))
       active.onerror=ev=>{if(worker===active)fail(ev.message)}
       active.onmessage=({data})=>{
         if(worker!==active)return
         const p=data.progress
         if(p){
           const text=({step:T('旋转时步','Time step'),design:T('磁障','Barrier'),mesh:T('网格','Mesh'),field:T('非线性磁场','Nonlinear field'),sample:T('转角','Position'),circuit:T('场路耦合','Cage circuit')})[p.stage]||T('搜索','Search')
           const slot=p.position==null?'':' · '+T('位置 ','position ')+(p.position+1)+' / '+options.samples
           const step=p.iter==null?'':' · '+T('迭代 ','iteration ')+(p.iter+1)+' · '+T('相位 ','phase ')+(p.phase+1)+' / '+options.phases
           const part=p.cycle?T('周期 ','Cycle ')+p.cycle+' / '+options.cycles+' · ':p.trial?T('方案 ','Design ')+p.trial+' / '+options.budget+' · ':''
           status(part+text+' · L'+(p.level??1)+(slot||' · '+p.done+' / '+p.total)+step);return
         }
         stop()
         if(!data.result?.ok)return fail(data.error||data.result?.error)
         const answer=data.result,z=refine||optimize?answer.result:answer
         if(!z?.ok)return fail(z?.error)
         status(T('求解完成','Completed'))
         show(z,refine?answer:null,optimize?answer:null,options)
       }
       active.postMessage({ac:true,acOptimize:optimize,refine,x,a,options})
     }catch(e){fail(e.message)}finally{if(url)URL.revokeObjectURL(url)}
   }
   function reason(key){
     const r={profile:['底形或中柱','Profile or post'],ripple:['脉动超限','Ripple cap'],iron:['铁肋过薄','Ligament'],power:['保守轴功率不足','Output below target'],excess:['超出目标 10%','Overshoot above 10%'],agreement:['转矩校核差异超过 5%','Torque spread above 5%'],current:['铜密超限','Current density'],limit:['电流超限','Current limit'],voltage:['电压超限','Voltage limit'],mesh:['相邻网格差异','Mesh disagreement'],flux:['磁密超限','Flux limit'],slip:['转差率超限','Slip limit']}
     return r[key]?T(...r[key]):clean(key)
   }
   const table=(head,rows)=>'<div class="ac-scroll"><table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+
     rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
   function graph(series,unit,index){
     const lo=Math.min(...series),hi=Math.max(...series),span=hi-lo||1
     const map=(v,k)=>[57+563*k/(series.length-1),hi===lo?80:143-119*(v-lo)/span]
     const line=series.map((v,k)=>map(v,k).map(u=>u.toFixed(2)).join(',')).join(' ')
     const a=map(0,index)[0]
     const label=(x,y,s,anchor='end')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-size="11" fill="currentColor">'+s+'</text>'
     let grid=''
     for(let k=0;k<3;k++){
       const y=143-59.5*k
       grid+='<path d="M57 '+y+'H620" fill="none" stroke="currentColor" opacity=".16"/>'+label(52,y+4,num(lo+(hi-lo)*.5*k,2))
     }
     return '<svg viewBox="0 0 640 166" style="width:100%;height:auto" role="img" aria-label="'+unit+'">'+
       '<rect x="'+a+'" y="20" width="'+(620-a)+'" height="126" fill="currentColor" opacity=".055"/>'+grid+
       label(57,14,unit,'start')+label(620,14,T('末周期','Last cycle'))+
       '<polyline fill="none" stroke="currentColor" stroke-width="1.6" points="'+line+'"/>'+
       label(57,160,'1','start')+label(620,160,series.length+' '+T('步','steps'))+'</svg>'
   }
   function motionInfo(z){
     const d=z.diagnostic.transient
     if(!d)return ''
     const warnings={'torque-change':T('转矩变化超过 2% 或缺前一周期','Torque drift above 2% or no prior cycle'),
       'loss-change':T('笼耗变化超过 5% 或缺前一周期','Loss drift above 5% or no prior cycle'),
       energy:T('能量不平衡超过 5%','Energy mismatch above 5%'),
       'slot-time':T('每槽通过不足 4 步','Under four steps per slot passage'),
       circuit:T('电路闭合误差偏高','Circuit imbalance')}
     const msg=d.settled?T('末两周期均值及离散平衡检查通过，仍需加密时步复核。','Last-cycle drift and balance checks passed. Repeat with smaller time steps.'):
       T('暂不判定为稳态','Steady state unconfirmed')+' · '+d.flags.map(k=>warnings[k]||clean(k)).join(' · ')
     const list=d.windows.map(u=>[u.cycle,num(u.stressTorque,5),num(u.torqueChange,3),num(u.rotorCu,4),num(u.lossChange,3),num(u.storedRate,3),num(u.balance*100,4)])
     const head=[T('周期','Cycle'),'N·m','ΔT %',T('笼耗 W','Cage W'),'ΔP %','ΔW/Δt · W',T('不平衡 %','Balance error %')]
     return '<p class="notice '+(d.settled?'':'caution')+'">'+msg+'</p>'+
       stats([[T('时步','Time step'),num(d.dt*1e6,2)+' μs'],[T('每槽步数','Steps per slot'),num(d.slotSamples,1)],
         [T('能量法转矩','Energy torque'),num(z.summary.powerTorque,5)+' N·m'],[T('储能变化率','Storage rate'),num(z.summary.storedRate,2)+' W']])+
       graph(z.rows.map(r=>r.stressTorque),T('瞬时应力转矩 · N·m','Instantaneous stress torque · N·m'),z.rows.length-d.steps)+
       table(head,list)+note(T('转矩均值按末周期梯形积分。储能变化率含绕组与端环漏感。电压与功率因数按基波估算，堵转时不按机械转速折算能量转矩。','Torque uses trapezoidal averaging over the last cycle. Storage includes end inductances. Voltage and power factor are fundamental estimates. At standstill, the energy method cannot calculate torque.'))
   }
   function skinInfo(z){
     const {skin,ring,winding}=z.diagnostic
     if(!skin)return ''
     const peak=Math.max(1e-12,...skin.layers.map(v=>v.density))
     const head=[T('层','Layer'),'mm²','A RMS',T('电流密度 A/mm²','Density A/mm²'),T('全笼 W','All bars W')]
     const rows=skin.layers.map(v=>[v.layer,num(v.area),num(v.current),
       '<meter min="0" max="'+peak+'" value="'+v.density+'"></meter> '+num(v.density,4),num(v.watts,5)])
     const text=T('第 1 层靠近气隙，含槽口。各层电流密度为有功区平均方均根值。损耗比用同一组导条总电流在均匀分布下的直流损耗作分母。集肤深度只对应基波转差频率。','Layer 1 faces the air gap and includes the neck. Density is RMS over the bars. The loss ratio uses uniform current distribution at the same total bar currents. Skin depth refers to the fundamental slip frequency only.')
     return '<details open><summary>'+T('导条集肤与端环','Bar skin effect and rings')+'</summary>'+
       stats([[T('损耗比','Loss ratio'),num(skin.ratio,6)],[T('附加损耗','Excess loss'),num(skin.extraCu,5)+' W'],
         [T('转差频率','Slip frequency'),num(skin.slipHz,4)+' Hz'],[T('集肤深度','Skin depth'),skin.depth==null?'∞':num(skin.depth,2)+' mm'],
         [T('端环电阻修正','Ring R factor'),num(ring.factor,4)],[T('端环每段','Ring segment'),num(ring.segmentR*1e6,4)+' μΩ'],
         [T('导条全长','Bar length'),num(ring.barLength,2)+' mm'],[T('双端环互感','Ring coupling'),ring.leakage?T('计入','On'):T('关闭','Off')]])+
       table(head,rows)+note(text)+(z.trace?graph(z.trace.map(r=>r[0]),T('第 1 条顶层电流 · A','Bar 1, outer layer current · A'),z.rows.length-z.diagnostic.transient.steps):'')+'</details>'
   }
   function designInfo(opt){
     const row=opt.history[opt.selected]
     const tag=h=>profile(h.profile)+(h.post?' + '+T('柱','post'):'')
     const pass=h=>h.accepted?T('通过','Pass'):h.checks.map(reason).join(' · ')
     const head=['#',T('磁障','Profile'),'N·m',T('脉动 %','Ripple %'),'V','W',T('铁肋 mm','Iron mm'),T('约束','Checks')]
     const rows=opt.history.map(h=>[btn('review-'+h.id,String(h.id+1),h.id===opt.selected?'class="primary"':''),
       tag(h)+(opt.pareto.includes(h.id)?' ★':''),num(h.torque,4),num(h.ripple,3),num(h.voltage,1),num(h.shaftPower,1),num(h.ligament,3),pass(h)])
     const front=opt.pareto.map(id=>id+1).join(', ')||'—'
     const excluded=Object.values(opt.rejected).reduce((a,b)=>a+b,0)
     return '<h3>'+T('磁障方案比较','Barrier alternatives')+'</h3>'+
       '<p class="notice '+(opt.accepted?'':'caution')+'">'+(opt.accepted?(opt.changed?T('推荐方案','Selected design'):T('保留原型','Keep baseline')):T('未达全部约束，以下仅供分析','No design passed all constraints. Review only.'))+
       ' · #'+(row.id+1)+' · '+tag(row)+'</p>'+table(head,rows)+
       note(T('1 为原型。★ 为通过约束的非支配解，比较平均转矩、峰峰脉动率及线电压。点击编号预览形状。','#1 is the baseline. ★ marks feasible non-dominated designs for torque, ripple and voltage. Select a number to preview its section.')+
        ' · ★ '+front+' · '+T('几何或计算排除 ','Skipped ')+excluded)+
       '<div data-af="preview"></div><div class="tools">'+btn('designs','CSV · '+T('磁障方案','Barrier designs'))+'</div>'+
       '<h3>'+T('详细场解','Field solution')+' · #'+(row.id+1)+'</h3>'
   }
   function preview(opt,id){
     const h=opt.history[id],el=get('preview'),shape=root.MMACDesign.prepare(h.x)
     if(!shape.ok||!el)return
     const rows=h.x.barriers.map((b,i)=>[i+1,num(b.diameter),num(b.inner),num(b.outer),num(b.web),num(b.bridge)])
     el.innerHTML='<div class="ac-main"><div class="ac-cut">'+root.MMACView.section(shape.a)+'</div><div><strong>#'+(id+1)+' · '+profile(h.profile)+'</strong>'+
       note(T('挠度 / 中柱','Sag / post')+' · '+num(h.bend)+' / '+num(h.post)+' mm')+
       table(['#','Ø',T('底','Base'),T('臂','Arm'),T('间距','Span'),T('桥','Bridge')],rows)+
       note(T('尺寸单位为 mm。采用后保留本次场解工况，可重新求解。','Dimensions in mm. Applying the geometry retains this excitation for a fresh solve.'))+
       (onDesign&&h.accepted&&id?btn('adopt',T('采用此几何','Apply geometry'),'class="primary"'):'')+'</div></div>'
     if(get('adopt'))get('adopt').onclick=()=>onDesign(h,opt.options)
   }
   function diagnostics(z){
     const {summary:s,diagnostic:d,mesh:m}=z
     const pack=(title,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+title+'</summary>'+body+'</details>'
     const pct=v=>Number.isFinite(v)?num(v*100,3)+'%':'—'
     const fixed=v=>Number.isFinite(v)?v.toExponential(2):'—'
     const torque=v=>num(v,5)+' N·m'
     const fields=[
       [T('气隙谐波积分','Harmonic integral'),torque(s.harmonicTorque)],
       [T('气隙基波','Gap fundamental'),torque(s.fundamentalTorque)],
       [T('气隙其余谐波合计','Other gap orders'),torque(s.spaceHarmonicTorque)],
       [T('应力与谐波积分差','Stress − harmonic'),torque(d.stressMinusHarmonic)],
       [T('剪应力直接积分','Direct shear'),torque(s.arkkioTorque)],
       [T('输入功率残差','Input power residual'),num(s.powerMismatch,4)+' W']]
     if(im)fields.push(
       [T('电路残差','Circuit residual'),fixed(s.circuitResidual)],
       [T('端环电流不平衡','Ring current imbalance'),fixed(s.kcl)],
       [T('转子感应功率残差','Rotor emf residual'),fixed(s.rotorBalance)])
     if(im&&!d.transient)fields.push(
       [T('分模损耗残差','Modal loss residual'),fixed(s.modalLossResidual)],
       [T('非基波损耗占比','Other cage orders'),pct(s.harmonicLossFraction)])
     if(d.motion)fields.push(
       [T('机电功率残差','Power balance'),fixed(d.motion.powerBalance)],
       [T('外侧 20% 阶次损耗占比','Outer 20% loss share'),pct(d.motion.outerFraction)])
     const harmonics=[...z.gapModes].sort((a,b)=>Math.abs(b.torque)-Math.abs(a.torque)).slice(0,12)
     const main=a.g.poles/2
     const title=T('转矩与功率校核','Torque and power checks')
     const gapText=T('在气隙两侧按空间阶次重建圆环磁场。下表按转矩绝对值列出最多 12 项，CSV 含全部保留项。','The annular field is reconstructed from both air-gap surfaces. Up to 12 orders appear by absolute torque. The CSV contains all retained orders.')
     let body=pack(title,stats(fields)+note(gapText)+table([T('空间阶次','Spatial order'),T('气隙转矩 · N·m','Gap torque · N·m')],
       harmonics.map(v=>[v.order===main?v.order+' · '+T('基波','fundamental'):v.order,num(v.torque,7)])))
     if(z.barModes){
       const head=[T('阶次','Order'),T('运动相对频率 · Hz','Kinematic Hz'),T('求解频率 · Hz','Applied Hz'),T('导条 · A RMS','Bar A RMS'),T('导条 · W','Bars W'),T('双端环 · W','Rings W')]
       if(d.motion)head.push(T('转矩 · N·m','Torque N·m'))
       const rows=[...z.barModes].sort((a,b)=>b.barCu+b.ringCu-a.barCu-a.ringCu).slice(0,12).map(v=>[
         v.order===main?v.order+' · '+T('基波','fundamental'):v.order,num(v.relativeHz),num(v.appliedHz),num(v.current,4),num(v.barCu,6),num(v.ringCu,6),...(d.motion?[num(v.torque,7)]:[])])
       const text=d.motion?
         T('各阶在转子系的频率有正负。表内功率及转矩为所有位置的联合结果。高阶会混叠，请增加位置数检查。','Signed frequencies are in the rotor frame. Power and torque are joint estimates across positions. Increase positions to check aliasing.'):
         T('在实体条上分解电流，阶次按条数折叠。运动相对频率仅作提示，所有阶均以基波转差频率求解。','Orders from discrete bar currents are aliased modulo the bar count. Kinematic frequencies are for context. All orders use the fundamental slip frequency.')
       body+=pack(T('导条和端环谐波','Bar and ring harmonics'),note(text)+table(head,rows)+note(T('按电阻损耗列出最多 12 项。','Up to 12 orders by resistive loss.')))
     }
     const names=[['bridge',T('外磁桥','Outer bridge')],['rib',T('磁障邻近铁肋','Barrier rib')],['rotor',T('其余转子铁心','Other rotor steel')],['tooth',T('定子齿','Tooth')],['yoke',T('定子轭','Yoke')]]
     const rows=names.filter(([k])=>Number.isFinite(s[k+'PeakT'])).map(([k,v])=>[v,num(s[k+'PeakT']),pct(s[k+'Fraction']),num(s[k+'MuDiff'],1)])
     if(rows.length)body+=pack(T('局部饱和','Local saturation'),table([T('区域','Region'),T('峰值 · T','Peak T'),T('面积占比 > 1.8 T','Area > 1.8 T'),'μᵣ,diff'],rows)+
       note(T('峰值取各采样点最大值，面积占比为工况平均。微分相对磁导率按面积取调和平均。尖角峰值对网格敏感。','Peak B is the largest sampled value. Area shares are averaged across samples. Differential relative permeability is an area-weighted harmonic mean. Corner peaks depend on the mesh.'))+
       (im?'':note(T('磁桥与邻近铁肋截面','Bridge and rib area')+' · '+num(m.bridgeArea,2)+' / '+num(m.ribArea,2)+' mm²')), !im)
     return body
   }
   function show(z,ref,opt,settings){
     const {summary:s,diagnostic:d,mesh:m,check}=z
     const items=[
       [T('电磁转矩','EM torque'),num(s.torque)+' N·m'],[T('线电压 RMS','Line RMS'),num(s.voltage,2)+' V'],[T('相电流 RMS','Phase RMS'),num(s.current)+' A'],
       [T('转速','Speed'),num(s.rpm,1)+' rpm'],[T('功率因数','Power factor'),num(s.pf)],[T('定子铜耗','Stator Cu'),num(s.statorCu,2)+' W'],
       [T('气隙功率','Air-gap power'),num(s.powerGap,1)+' W'],[T('应力转矩','Stress torque'),num(s.stressTorque)+' N·m'],[T('磁链转矩','dq torque'),num(s.dqTorque)+' N·m'],
       [T('峰值磁密','Peak B'),num(s.peakT)+' T'],[T('谐波积分转矩','Harmonic integral'),num(s.harmonicTorque,4)+' N·m']]
     if(im)items.push([T('转差率','Slip'),num(100*s.slip)+'%'],[T('转子电阻损耗','Cage losses'),num(s.rotorCu)+' W'],[T('导条 / 端环','Bar / ring'),num(s.barCu,2)+' / '+num(s.ringCu,2)+' W'],
       [T('导条电流 RMS','Bar RMS'),num(s.barCurrent,2)+' A'],[T('端环电流 RMS','Ring RMS'),num(s.ringCurrent,2)+' A'])
     else items.push([T('电流角','Current angle'),num(s.angle,1)+'°'],['Ld / Lq',num(s.Ld*1000)+' / '+num(s.Lq*1000)+' mH'],['Ldd / Lqq',num(s.Ldd*1000)+' / '+num(s.Lqq*1000)+' mH'],['Ldq / Lqd',num(s.Ldq*1000)+' / '+num(s.Lqd*1000)+' mH'])
     if(im)items.push([T('应力与功率差','Stress vs power'),d.torqueSpread==null?'—':num(d.torqueSpread)+'%'])
     else items.push([T('外桥 > 1.8 T','Bridge > 1.8 T'),num(100*s.bridgeFraction,2)+'%'])
     if(s.samples>1)items.push([im&&!d.transient?T('位置应力散布','Position spread'):T('转矩脉动','Torque ripple'),num(s.ripple)+'%'])
     const flags=[d.voltageLimited&&T('线电压超限','Voltage above limit'),d.currentLimited&&T('相电流超限','Current above limit'),d.beyondMeasured&&T('部分区域使用高场外推','High-field extrapolation in use')].filter(Boolean)
     if(im&&!d.transient&&d.torqueSpread>5)flags.push(T('应力与功率转矩相差超过 5%，请加密位置和相位。','Stress and power torque differ by more than 5%. Increase positions and phases.'))
     if(im&&!d.transient&&(s.samples<3||d.phases<4))flags.push(T('位置或相位采样稀疏，请加密复核。','Sparse position or phase samples. Repeat with more samples.'))
     if(d.motion?.outerFraction>.05)flags.push(T('高阶损耗明显，请增加位置数检查混叠。','High-order losses are significant. Use more positions to check aliasing.'))
     const mesh='L'+m.level+' · '+m.elements+' '+T('单元','elements')+' · '+m.dof+' DOF · '+s.samples+' '+(d.transient?T('步/周期','steps/cycle'):T('位置','positions'))+' · '+T('残差','residual')+' '+s.residual.toExponential(2)
     const noteMode=d.transient?T('旋转时步 · 末周期均值','Rotating time steps · last-cycle means'):im?(d.motion?T('运动谐波诊断','Motion harmonics'):T('基波转差','Fundamental slip'))+' · '+d.phases+' '+T('相位','phases')+' · '+T('位置散布不代表运动转矩脉动。','Position spread does not predict dynamic torque ripple.'):''
     out.innerHTML=(opt?designInfo(opt):'')+(ref?'<p class="notice '+(ref.accepted?'':'caution')+'">'+(ref.accepted?T('通过本次复核','Within search limits'):T('未满足全部约束','Outside search limits'))+' · '+num(ref.verifiedPower,1)+' / '+num(ref.targetPower,1)+' W · '+ref.history.length+' '+T('次试算','trials')+' '+ref.reasons.map(reason).join(' · ')+'</p>':'')+
       (flags.length?'<p class="notice caution">'+flags.join(' · ')+'</p>':'')+stats(items)+note(mesh+' · '+T('采样周期','Period')+' '+num(d.span,4)+'°m')+(im?note(noteMode):'')+
       (check?note('L'+check.low+' ↔ L'+check.high+' · '+T('转矩差','Torque change')+' '+num(check.torque)+'% · '+T('电压差','Voltage change')+' '+num(check.voltage)+'%'):'')+
       motionInfo(z)+skinInfo(z)+diagnostics(z)+'<div class="tools">'+btn('csv',d.transient?T('时步与分层电流 CSV','Time and layer CSV'):T('工况 CSV','Positions CSV'))+btn('harmonics',T('谐波 CSV','Harmonics CSV'))+btn('json',T('导出复核数据','Export check data'))+'</div>'+
       note(d.transient?T('显示末步磁场。时步 CSV 含各独立导条分层电流瞬时值，损耗为前一时段中点值。','Final field. The time CSV gives instantaneous currents in each independent bar layer and midpoint losses in the preceding interval.'):T('显示首次采样位置。端部漏感按几何估算。','First sampled position. End leakage is estimated from geometry.'))+
       '<div data-af="map"></div>'
     if(opt){
       for(const h of opt.history)get('review-'+h.id).onclick=()=>preview(opt,h.id)
       preview(opt,opt.selected)
       get('designs').onclick=()=>{
         const keys=['id','profile','post','bend','ligament','current','angle','hz','samples','level','torque','ripple','peakToPeak','voltage','shaftPower','score','accepted','checks']
         const cols=['diameter','inner','outer','web','bridge']
         const head=[...keys,...opt.history[0].x.barriers.flatMap((b,i)=>cols.map(c=>'layer'+(i+1)+'_'+c+'_mm'))]
         const rows=opt.history.map(h=>[...keys.map(k=>k==='checks'?h.checks.join('|'):k==='id'?h.id+1:h[k]),...h.x.barriers.flatMap(b=>cols.map(k=>b[k]))].join(','))
         saveFile([head.join(','),...rows].join('\r\n'),' · synrm-barriers.csv','text/csv;charset=utf-8')
       }
     }
     if(ref){
       const details=document.createElement('details')
       details.innerHTML='<summary>'+T('搜索与复核记录','Search and verification')+'</summary><div class="ac-scroll"><table><thead><tr><th>#</th><th>A</th><th>'+(im?'s %':'°e')+'</th><th>V</th><th>W</th><th>ΔT %</th><th>'+T('约束','Checks')+'</th></tr></thead><tbody>'+ref.history.map((v,i)=>'<tr><td>'+(v.stage==='verify'?T('复核 ','Final '): '')+(i+1)+'</td><td>'+num(v.current)+'</td><td>'+num(im?100*v.slip:v.angle)+'</td><td>'+num(v.peakVoltage,1)+'</td><td>'+num(v.verifiedPower,1)+'</td><td>'+num(v.agreement,2)+'</td><td>'+v.reasons.map(reason).join(' · ')+'</td></tr>').join('')+'</tbody></table></div>'
       out.prepend(details)
     }
     get('csv').onclick=()=>{
       const keys=Object.keys(z.rows[0])
       const layers=d.transient?.filaments
       const head=[...keys,...(z.trace?z.trace[0].map((_,i)=>'bar'+(Math.floor(i/layers)+1)+'_layer'+(i%layers+1)+'_A'):[])]
       saveFile([head.join(','),...z.rows.map((row,i)=>[...keys.map(k=>row[k]??''),...(z.trace?.[i]??[])].join(','))].join('\r\n'),' · '+x.structure+'-FEM.csv','text/csv;charset=utf-8')
     }
     get('harmonics').onclick=()=>{
       const entries=[...z.gapModes.map(v=>({source:'gap',...v})),...(z.barModes||[]).map(v=>({source:'cage',...v}))]
       const keys=['source','order','torque','current','barCu','ringCu','relativeHz','appliedHz','powerGap','emfPower']
       saveFile([keys.join(','),...entries.map(row=>keys.map(k=>row[k]??'').join(','))].join('\r\n'),' · '+x.structure+'-harmonics.csv','text/csv;charset=utf-8')
     }
     get('json').onclick=()=>{
       const {field,...result}=z,search=ref?{...ref,result:undefined}:null
       const optimization=opt?{...opt,result:undefined}:null
       saveFile(JSON.stringify({design:opt?.geometry.x??x,geometry:opt?.geometry.a.g??a.g,
         settings:opt?.options??ref?.options??settings,result,search,optimization},null,2),' · '+x.structure+'-FEM.json','application/json')
     }
     if(z.field){
       const codes=[0,1,2,3,5,6,7,4,11,8,9]
       const map={...z.field,region:z.field.region.map(i=>codes[i])}
       plot=root.PMFieldPlot.mount(get('map'),map,{order:2,zh:root.MMI18n.lang==='zh',saveFile,regionNames:regions})
     }
   }
   return reset
 }
 root.MMACFieldView={mount}
})(globalThis)
