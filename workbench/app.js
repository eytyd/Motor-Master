// SPDX-License-Identifier: GPL-3.0-only
(()=>{
'use strict'
const $=id=>document.getElementById(id),{icon:I}=MWView,P=MWPhysics,E=MMMaster,D=MMDriveDesign,H=MMProfiles,B=MMBattery
const L=MMI18n
const searchable=s=>(s+' '+L.english(s)).toLowerCase()
const logos=JSON.parse($('brand-logos').textContent),themeNames={yellow:'工业黄',navy:'藏蓝橙',ice:'冰川蓝',red:'朱砂红'}
let motorImage=''
function setTheme(key){
 const id=Object.hasOwn(logos,key)?key:'yellow'
 document.documentElement.dataset.theme=id
 $('motor-icon').href=logos[id]
 motorImage='<img alt="" src="'+logos[id]+'">'
 try{window.chrome?.webview?.postMessage('motor-theme:'+id)}catch{}
}
let initialTheme
try{initialTheme=localStorage.getItem('motor-master.appearance')}catch{}
setTheme(initialTheme)
function themePicker(){
 const id=document.documentElement.dataset.theme
 dialog('外观与标志','<div class="theme-grid">'+Object.entries(themeNames).map(([key,label])=>
   '<button data-act="palette:'+key+'" class="theme-choice theme-'+key+'" aria-pressed="'+(id===key)+'"><img alt="" src="'+logos[key]+'"><span>'+label+(id===key?'　✓':'')+'</span></button>').join('')+'</div><p class="muted">切换整个工作台的标志和配色。本机记住偏好，工程图和校核状态的颜色保持一致。</p>')
}
const {dict,db,exp}=JSON.parse($('records').textContent)
const demoOnly=!db.samples.length&&!exp.design.length
const version='1.1.0-beta.7',edition='Beta 测试版'
const releaseLabel=edition+'　v'+version
const demoNote='本版未附外部电机样本与经验库。'
const index=a=>Object.fromEntries(a.map(i=>[i.id,i])),dic=index(dict.parameters),fields={...P.fields,...H.fields},refs=index(db.references),samples=index(db.samples),er=index(exp.references),calc=index(P.calculators)
const esc=t=>String(t??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const unique=a=>[...new Set(a)],has=(o,k)=>Object.hasOwn(o,k),filled=v=>v!=null&&String(v).trim()!==''
const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(6)).toLocaleString('zh-CN',{maximumSignificantDigits:6,useGrouping:false}):String(n??'—')
const num=n=>typeof n==='number'&&Math.abs(n)>0&&Math.abs(n)<.00001?n.toExponential(4):fmt(n)
const e=esc,tag=(s,cls='')=>'<span class="tag '+cls+'">'+e(s)+'</span>',btn=(act,text,icon,cl='')=>'<button type="button" class="'+cl+'" data-act="'+e(act)+'">'+(icon?I(icon,16):'')+e(text)+'</button>',only=(act,text,ic)=>'<button type="button" class="icon" title="'+e(text)+'" aria-label="'+e(text)+'" data-act="'+e(act)+'">'+I(ic)+'</button>'
const link=(url,label)=>/^https?:\/\//i.test(url)?'<a href="'+e(url)+'" target="_blank" rel="noreferrer">'+e(label)+' ↗</a>':e(label)
const options=(a,sel,available)=>a.map(x=>{
 const [v,t]=Array.isArray(x)?x:[x,x],disabled=available&&!available(v)
 return '<option value="'+e(v)+'"'+(String(v)===String(sel)?' selected':'')+(disabled?' disabled':'')+'>'+
   e(t)+(disabled?' · 开发中':'')+'</option>'
}).join('')
const select=(id,a,v,lab,available,hint)=>'<select id="'+id+'" aria-label="'+e(lab)+'"'+
 (hint?' aria-describedby="'+hint+'"':'')+'>'+options(a,v,available)+'</select>'
const tabs=(act,a,v)=>'<div class="tabs">'+a.map(([id,t,n])=>'<button data-act="'+act+':'+id+'" class="'+(v===id?'active':'')+'">'+e(t)+(n?'<small>'+n+'</small>':'')+'</button>').join('')+'</div>'
const notice=(arr,cl='caution')=>arr?.length?'<div class="notice '+cl+'">'+I(cl==='caution'?'warn':'info',17)+'<div>'+unique(arr).map(t=>'<p>'+e(t)+'</p>').join('')+'</div></div>':''
const empty=t=>'<div class="empty">'+I('filter',26)+'<p>'+e(t)+'</p></div>'
const copy=o=>JSON.parse(JSON.stringify(o))
const kinds=H.names,designNames={pmsm:kinds.pmsm,bldc:kinds.bldc,im3:kinds.im3,synrm:'同步磁阻电机',...kinds}
const designKinds=Object.entries(designNames).filter(([k])=>k!=='unknown')
// SynRM shares synchronous nameplate equations only. Drafts and the rotor solver keep its own key.
const manualProfile=kind=>kind==='synrm'?'syn':kind
const launch=MMDesignLaunch
const designAvailable=()=>launch.available(proj.designKind,proj.designRotor)
const unavailableMessage='该机型或转子结构尚在开发中。旧项目参数仅供查看和导出。'
const designFields=()=>D.fields(manualProfile(proj.designKind),proj.designRotor)
const designField=k=>designFields().find(f=>f.id===k)
const supportsRange=k=>D.ranges(manualProfile(proj.designKind),proj.designRotor).includes(k)
const topologyOf=x=>has(H.topologies,x)?x:'1s1r'
const machineName=(kind,topology,rotor)=>designNames[kind]+(kind==='axial'?' · '+H.topologies[topologyOf(topology)].label:H.radial(manualProfile(kind))?' · '+H.rotors[H.rotorOf(manualProfile(kind),rotor)]:'')
const pages={design:'新电机设计',est:'现有电机预估',calc:'多功能计算器',folder:'我的项目',book:'参数与资料'}
// Keep "design" as the stored manual page so older drafts still open in the right editor.
const designModes={pm:'永磁方案',ac:'异步与磁阻',design:'手动设计'}
const isDesign=k=>has(designModes,k)
const projectPages=['est','calc',...Object.keys(designModes)]
function projectPage(p){
 if(projectPages.includes(p.workspace))return p.workspace
 return p.ac&&p.acActive?'ac':p.pm?'pm':p.designLocked?'design':'est'
}
const sections={plate:'铭牌',shape:'结构',winding:'绕组设置',run:'运行',extra:'更多'}
const textFields=['MODEL','FRAME','MAKER','CONN','IECODE','ICCODE']
const ids=g=>H.sections(proj.kind,proj.rotor)[g]
const activeFields=()=>H.primary(proj.kind,proj.rotor).concat(proj.extra)
const allowedFor=(k,rotor=proj.rotor)=>H.allowed(k,P.fields,rotor)
const estimationValues=()=>proj.kind==='axial'?{...proj.v,AX_N:H.topologies[proj.topology].faces}:proj.v
const examples={
 winding:{title:'绕组设置 · 相参数与导线',kind:'im3',goal:'TAUE',v:{Q:36,POLES:4,M:3,CONN:'Y',LAYERS:2,PITCH:9,COILS:36,BRANCH:2,NC:10,NT:60,RPH:.4,LPH:.0012,DWIRE:.8,NWIRE:2,IP_WIRE:5}},
 ...(!demoOnly?{
   analogy:{title:'经验推测 · 缺额定转速与电流',kind:'im3',goal:'NN',v:{PN:5500,FN:50,UN:400,POLES:4}},
   dronePeers:{title:'外转子样本 · 只有 Kv 和最高电压',kind:'bldc',rotor:'outer',v:{KV:390,BV_MAX:25.2},cells:{BV_MAX:4.2}},
   peers:{title:'同类样本 · 仅知外径与电压',kind:'dc',v:{DOUT:35,UN:24}}
 }:{}),
 assisted:{title:'无刷直流 · 额定电流与反电势',kind:'bldc',rotor:'outer',goal:'INOM',v:{BV_RATED:24,BIR_KIND:'bus',PN:96,ETAN:.8,NN:3000,EMF_N:3000,EMF_LL:18}},
 outrunner:{title:'外转子无刷 · 气隙与槽距',kind:'bldc',rotor:'outer',goal:'GAP',v:{DS:60,DRI:61,Q:12,POLES:14}},
 maxTorque:{title:'无刷直流 · 最大转矩',kind:'bldc',goal:'B_TMAX',v:{KT:0.05,BIMAX:40,N:6000,BPMAX:900,BI_KIND:'motor',BP_KIND:'shaft',BI_SEC:30,BP_SEC:30,KV:190,BV_MAX:50.4},cells:{BV_MAX:4.2}},
 drone:{title:'无人机无刷 · 仅有厂家上限',kind:'bldc',rotor:'outer',v:{BV_MAX:25.2,BIMAX:40,BPMAX:900,KV:920,BI_KIND:'bus',BP_KIND:'bus',BI_SEC:30,BP_SEC:30},cells:{BV_MAX:4.2}},
 battery:{title:'无刷直流 · 6S 电池与空载试验',kind:'bldc',v:{KV:1000,BV_RATED:22.2,BV_MAX:25.2,U0:22,I0:.8,RPH:.08,LPH:.00012},cells:{BV_RATED:3.7,BV_MAX:4.2}},
 bldc:{title:'无刷直流 · 母线与电机常数',kind:'bldc',v:{UDC:48,KV:100,KT:0.1,IKT:20,IDC:15,N:3000}},
 axial:{title:'轴向磁通 · 工作面比较',kind:'axial',topology:'1s1r',v:{AX_RO:100,AX_RI:50,AX_SIG:15000,AX_G:0.8,NN:600,TN:20,POLES:10}},
 linear:{title:'直线电机 · 加速负载',kind:'linear',v:{LN_V:1.5,LN_MASS:20,LN_ACC:2,LN_LOAD:60,LN_KF:25,LN_STROKE:800,LN_CONT:80,LN_PEAK:200}},
 guide:{title:'先测什么 · 额定转矩',kind:'im3',series:'',goal:'TN',v:{PN:{lo:5100,hi:5900},NN:{lo:1440,hi:1450},FN:50,POLES:4}},
 sparse:{title:'残缺铭牌 · 缺转速',kind:'im3',series:'',goal:'TN',v:{PN:5500,UN:380,FN:50}},
 joint:{title:'极数与效率约束',kind:'im3',series:'',v:{PN:{lo:5400,hi:5600},NN:{lo:1435,hi:1450},FN:50,UN:380,INOM:{lo:11.4,hi:11.65},POLES:{lo:4,hi:8}}},
 discrete:{title:'槽极组合筛选',kind:'im3',series:'',v:{Q:{lo:18,hi:40},QSLOT:2,POLES:{lo:2,hi:8}}},
 multi:{title:'Y2 · 多路径校核',kind:'im3',series:'Y2',v:{PN:{lo:5400,hi:5600},NN:{lo:1435,hi:1450},FN:50,POLES:4,FRAME:'132S',UN:380,INOM:{lo:11.4,hi:11.65},PFN:0.84,ETAN:0.86,DI:{lo:135.98,hi:136.02},DR:{lo:135.18,hi:135.22}}},
 bounds:{title:'系统效率区间',kind:'unknown',series:'',v:{UDC:24,IDC:2,N:3000,ETASYS:{lo:0.6,hi:0.8}}},
 conflict:{title:'功率与转矩矛盾',kind:'im3',series:'',v:{PN:{lo:5400,hi:5600},NN:1440,TN:{lo:20,hi:25}}},
 y2:{title:'Y2 · 三相异步',kind:'im3',series:'Y2',v:{PN:5500,NN:1440,FN:50,POLES:4,FRAME:'132S',UN:380}},
 motor:{title:'315 kW 残缺铭牌',kind:'im3',series:'',v:{PN:315000,NN:1485,FN:50}},
 direct:{title:'直流供电运行点',kind:'unknown',series:'',v:{N:3000,UDC:24,IDC:2}},
 servo:{title:'永磁同步样机',kind:'pmsm',series:'',v:{PN:750,NN:3000,POLES:10,DS:76.4,DI:42.8,Q:12}},
 nema:{title:'北美 NEMA 铭牌',kind:'im3',series:'',v:{PN:22371,NN:1770,POLES:4,FN:60,FRAME:'286T'}}
}
const titleOf=k=>({ETASYS:'直流至机械效率',POLEPITCH:'极距',X_IM_BARS:'转子导条根数',PN:'额定轴功率',NN:'额定转速',UN:'额定电压',INOM:'额定电流',FN:'额定频率',POLES:'总极数',ETAN:proj.kind==='bldc'?'额定系统效率':'额定效率',PIN_N:proj.kind==='bldc'?'额定输入功率':'额定输入有功功率',TN:'额定转矩',PFN:'额定功率因数',FRAME:'机座规格',T:'轴转矩',MODEL:'型号或关键词',IM_SN_RATED:'额定转差率',NS_N:'额定同步转速',UDC:'直流母线电压',IDC:'直流母线电流'})[k]||fields[k]?.label||dic[k]?.name||db.mapping[k]?.name||k
const uOf=k=>fields[k]?.unit??dic[k]?.unit??db.mapping[k]?.unit??''
const pct=k=>['ETAN','ETA','IM_S','IM_SN_RATED','ETASYS','ETADRV','LOADR','FILL','ETAG'].includes(k)&&['1',''].includes(uOf(k))
const displayScale=k=>pct(k)?100:k==='TAUE'||k==='LPH'?1000:1
function val(k,x,u){
 if(fields[k]?.choices)return [fields[k].choices.find(c=>c[0]===x)?.[1]||'未确认','']
 const scale=displayScale(k)
 if((isRange(x)||typeof x==='number')&&scale!==1&&(!u||u===uOf(k)))return [intervalText(x,k,scale),pct(k)?'%':k==='TAUE'?'ms':'mH']
 let unit=u??uOf(k);return [intervalText(x,k),['1','代号','文本','枚举','牌号'].includes(unit)?'':unit]
}
function printVal(k,x,u){let [n,s]=val(k,x,u);return e(n)+' '+e(s)}
function scales(k,u,area){
 if(textFields.includes(k))return [['',1]]
 if(['SLOT_COAT','SLOT_LINER','SLOT_SEP'].includes(k))return [['mm',1],['µm',.001]]
 if(area!=='d'&&pct(k))return [['%',.01],['1',1]]
 if(k==='AX_SIG'&&u==='Pa')return [['kPa',1000],['Pa',1]]
 if(u==='N·m/A')return [['N·m/A',1],['mN·m/A',.001]]
 if(k==='SY_KELL')return [['V/(kr/min)',1],['V·s/rad',1000*2*Math.PI/60]]
 if(u==='m/s')return [['m/s',1],['mm/s',.001]]
 if(u==='N')return [['N',1],['kN',1000]]
 if(u==='H')return [['mH',.001],['µH',1e-6],['H',1]]
 if(k==='TAUE')return [['ms',.001],['µs',1e-6],['s',1]]
 if(k==='BI_SEC'||k==='BP_SEC')return [['s',1],['min',60]]
 if(u==='VA')return [['VA',1],['kVA',1000]]
 if(isBattery(k,area))return [['V',1],['S',cellMap(area)[k]||B.defaults[k]],['kV',1000]]
 return ({W:[['W',1],['kW',1000],['MW',1e6],['hp',745.69987158]],'N·m':[['N·m',1],['mN·m',.001],['kN·m',1000]],V:[['V',1],['kV',1000]],A:[['A',1],['mA',.001]],'mm':[['mm',1],['cm',10],['in',25.4]],'kg':[['kg',1],['g',.001]],'r/min':[['r/min',1],['rad/s',30/Math.PI]],'Ω':[['Ω',1],['mΩ',.001]]})[u]||[[u==='1'?'':u||'',1]]
}


const isRange=v=>v&&typeof v==='object'&&'lo' in v&&'hi' in v
const notEmpty=x=>isRange(x)?x.lo!==null||x.hi!==null:filled(x)
function intervalText(v,k='',scale=1,compact=false){
 if(!isRange(v))return typeof v==='number'?num(v*scale):String(v??'—')
 const n=x=>Number.isFinite(x)?num(x*scale):'…'
 if(v.lo===v.hi)return n(v.lo)
 if(['POLES','PP','Q','M','IM_Q2','NWIRE','BRANCH','NC','X_IM_BARS'].includes(k)&&Number.isInteger(v.lo)&&Number.isInteger(v.hi)&&v.lo<v.hi){
   let list=[],step=k==='POLES'?2:1,s=Math.ceil(v.lo/step)*step
   if((v.hi-s)/step<5){for(let j=s;j<=v.hi;j+=step)list.push(j);if(list.length)return list.join('、')}
   return n(v.lo)+'–'+n(v.hi)+(step===2?'（偶数）':'（整数）')
 }
 if(n(v.lo)===n(v.hi)&&Number.isFinite(v.lo)&&Number.isFinite(v.hi))return String(v.lo*scale)+' – '+String(v.hi*scale)
 return n(v.lo)+(compact?'–':' – ')+n(v.hi)
}
function resultText(r,units=true){
 if(r.conflict)return '范围不相交'
 if(r.kind==='候选'&&speedSources(r).length>1)
   return speedSources(r).map(n=>titleOf(n.deps[1].id)+' '+intervalText(n,'N0',1,true)+(units?' r/min':'')).join('，')
 const [_,unit]=val(r.id,0)
 const segs=r.segments.map(x=>intervalText(x,r.id,displayScale(r.id),true))
 return segs.join(' 或 ')+(units&&unit?' '+unit:'')
}
function nodeVal(n){return n.text!=null?(n.id==='KIND'&&has(kinds,n.text)?kinds[n.text]:String(n.text)):val(n.id,n).join(' ').trim()}
function nodeTitle(n){return ({KIND:'机型',SERIES:'系列',TYPE:'电机类型',TOLERANCE:'容差'})[n.id]||titleOf(n.id)}
function sourceRef(n){
 const sample=samples[n.rule]
 if(sample){const z=refs[sample.source];return {url:z?.url,caption:sample.id+' · '+sample.object+' · '+sample.locator+' · '+(z?.title||'')}}
 const ex=expIndex[n.rule],r=refs[n.ref]||er[n.ref]||(ex?er[ex.source]:null)
 return r?{url:r.url,caption:(r.id||n.ref)+' · '+r.title+(ex?' · '+ex.locator:'')}:null
}
function steps(root){
 const nodes=E.explain(root)
 return nodes.map((n,i)=>{
   const parent=(n.deps||[]).map(d=>'#'+(nodes.indexOf(d)+1)).join('、')
   const meta=[n.rule,n.n?'n = '+n.n:'',Number.isFinite(n.med)?'留组中位绝对误差 '+n.med+'%':''].filter(x=>x).join(' · ')
   return {n,i:i+1,parent,meta,source:sourceRef(n)}
 })
}
function report(){
 const source=projectPage(proj)
 if(source==='ac'&&proj.ac)return saveFile('\uFEFFMotor Master / '+proj.name+'　·　'+releaseLabel+'\r\n'+MMACView.report(proj.ac),' · 计算书.txt','text/plain;charset=utf-8')
 if(source==='pm'&&proj.pm)return saveFile('\uFEFFMotor Master / '+proj.name+'　·　'+releaseLabel+'\r\n'+MMPMView.report(proj.pm),' · 计算书.txt','text/plain;charset=utf-8')
 calculationData()
 const s=designAvailable()?designSolve():null,a=['Motor Master / '+proj.name,new Date().toLocaleString('zh-CN')+'　·　'+releaseLabel,'字典 '+dict.version+'　经验库 '+exp.version+'　样本库 '+db.version,
 '可信度按证据与条件分级，不表示命中概率。'+(demoOnly?demoNote:'硬约束取交集，经验和样本留作对照。')+'小数仅作展示，计算使用保存的数值。']
 const section=t=>a.push('','—— '+t+' ——')
 const torqueReport=q=>{
   if(!q)return
   section('最大转矩 · 条件估算')
   for(const m of q.metrics)a.push(m.label+'　'+m.value+' '+m.unit+'　'+m.time,m.note)
   for(const c of q.checks)a.push(c.status+'　'+c.text)
   a.push(...q.notes)
   if(q.cases.length){
     a.push('转速试算（假设工况，不代表实测能力）　'+scenarioNote(q.scenario))
     for(const row of q.cases)a.push('  '+row.rpm+' r/min　轴转矩上界 '+row.value+' N·m')
   }
 }
 const inputs=v=>{for(const [k,x] of Object.entries(v))if(notEmpty(x))a.push(titleOf(k)+' ['+k+']　'+val(k,x).join(' ').trim())}
 const trace=o=>{
   for(const issue of o.issues)a.push('⚠ 待处理　'+issue)
   for(const r of [...o.results,...o.checks]){
      a.push('','['+r.kind+' · 可信度 '+r.grade+'] '+resultName(r)+' ('+r.id+')　'+resultText(r),r.reason)
      r.nodes.forEach((path,j)=>{
        a.push('  路径 '+(j+1)+'　'+path.source+'　'+nodeVal(path))
        for(const {n,i,parent,meta,source} of steps(path)){
          a.push('    #'+i+' '+nodeTitle(n)+' ['+n.id+']　'+nodeVal(n)+'　'+n.source+(parent?'　来自 '+parent:''))
          if(n.source!=='输入'&&n.formula)a.push('      '+n.formula)
          if(meta||n.note)a.push('      '+[meta,n.note].filter(Boolean).join('　'))
          if(source)a.push('      '+source.caption+'　'+(source.url||''))
        }
      })
   }
   for(const tip of o.tips)a.push('提示　'+tip)
 }
 if(Object.values(proj.v).some(notEmpty)){
   section('现有电机预估')
   a.push(machineName(proj.kind,proj.topology,proj.rotor)+'　'+proj.series+(proj.demo?'　演示假设，非实测记录。请复核输入。':''),'经验路径 '+(proj.experience?'开':'关')+'　样本路径 '+(proj.samples?'开':'关'))
   inputs(estimationValues())
   const reviewed=MMInputGuide.inspect(out,joint)
   if(reviewed.conflict)a.push('过约束 · 请检查下方校核路径。')
   else if(reviewed.groups.length)a.push('输入冗余 · 已交叉核对')
   a.push(...reviewed.groups.map(reviewLine))
   a.push(...batteryReport('v'))
   if(out.limits?.active){
     section('厂家上限与工况核对')
     for(const m of out.limits.metrics)a.push(m.label+'　'+m.value+' '+m.unit+'　'+m.note)
     for(const c of out.limits.checks)a.push(c.status+'　'+c.text)
     a.push(...out.limits.notes)
     torqueReport(out.limits.torque)
   }
   for(const n of speedSources(out.byId.N0))a.push(titleOf(n.deps[1].id)+'下的理想空载转速　'+nodeVal(n)+'　仅供参考，未用于带载推算。')
   referenceReport(a,section)
   reportAnalysis(a,section)
   section('结果一览 · 原始公式与参考范围')
   for(const r of [...out.results,...out.checks].sort((a,b)=>prioritize(a)-prioritize(b))){
     a.push(resultName(r)+' ('+r.id+')　'+resultText(r)+'　'+r.kind+' · '+r.grade+' · '+r.nodes.length+' 条路径'+(r.referenceDiff?'　有参考值与主结果不重叠':''))
   }
   section('逐项结论、可信度与推导过程')
   a.push('公式使用标准单位，效率与转差率按小数代入。每条路径内的步骤从 #1 开始编号。')
   trace(out)
   if(proj.experience||proj.samples){
     section('证据适用性')
     a.push(...est.issues,...est.summary,...est.tips)
   }
   if(!demoOnly&&(match.matches.length||match.issues.length)){
    section('样本筛选')
    a.push('连续量容差 '+proj.tolerance+'%　'+(proj.transport?'含交通':'排除交通')+'　'+(proj.designData?'含论文设计':'排除论文设计'),...match.issues,...match.summary)
    for(const r of match.matches){
      const z=samples[r.id],ref=refs[z.source]
      a.push('['+z.id+'] '+z.object+'　'+z.evidence,'    对应项　'+(r.matched.join('、')||'无'),'    差异与缺项　'+(r.differences.join('、')||'无'),'    '+z.condition,'    '+ref.title+'　'+z.locator,'    '+ref.url)
    }
    a.push(...match.tips)
   }
 }
 for(const c of P.calculators){
    const v=proj.c[c.id]
    if(!v||!Object.keys(v).length)continue
    section('独立计算器　'+c.title)
    a.push(c.formula);inputs(v)
    const calcResult=E.calculate(c.id,v),checks=MMInputGuide.inspect(calcResult)
    if(checks.conflict)a.push('过约束 · 请核对输入')
    else if(checks.groups.length)a.push('输入冗余 · 已交叉核对')
    a.push(...checks.groups.map(reviewLine));trace(calcResult)
 }
 if(!s){
   section('原始设计参数　'+machineName(proj.designKind,proj.designTopology,proj.designRotor))
   a.push(unavailableMessage,...savedInputs().map(([label,value])=>label+'　'+value))
 }else if(Object.keys(proj.d).some(k=>filled(proj.d[k])&&proj.d[k]!==D.defaults(manualProfile(proj.designKind),proj.designRotor)[k])){
   section('新电机初选　'+machineName(proj.designKind,proj.designTopology,proj.designRotor))
   if(proj.designExample)a.push('从演示需求开始，请复核输入。')
   if(proj.pmReview?.input)a.push(pmOriginText())
   a.push(...batteryReport('d'))
   for(const f of designFields()){
    const v=proj.d[f.id];if(!filled(v)||!designActive(f.id,s.inferred))continue
    a.push(f.label+'　'+(f.choices?.find(c=>c[0]===v)?.[1]??intervalText(v))+' '+f.unit)
   }
   const put=ms=>ms.forEach(m=>a.push(m.label+'　'+m.value+' '+(m.unit||'')+'　'+(m.note||'')))
   if(s.conflicts?.length)a.push('过约束 · 请核对输入')
   else if(s.redundant?.length)a.push('输入冗余 · 已交叉核对')
   a.push('设计估算仅适用于所列工况和假设，需独立复核。',...s.issues,...s.tips,...(s.redundant||[]));put(s.metrics)
   torqueReport(s.torque)
   windingReport(s,a,section)
   slotView.report(s.slot,a,section)
   for(const p of s.plans){
    section(p.title+'　'+p.status)
    a.push(p.subtitle);put(p.metrics);a.push(...p.options,...p.checks.map(c=>c.status+'　'+c.text))
   }
   a.push(...s.notes)
 }
 a.push('','独立计算器和设计方案可使用不同的工作点。引用输入按快照保存，需核实测量位置及版本。')
 saveFile('\uFEFF'+a.join('\r\n'),' · 计算书.txt','text/plain;charset=utf-8')
}

const storagePrefix=demoOnly?'motor-master.demo.':'motor-master.'
const draftVersion='v16'
const key=storagePrefix+'projects.'+draftVersion,draftKey=storagePrefix+'draft.'+draftVersion
const readLocal=type=>localStorage.getItem(storagePrefix+type+'.'+draftVersion)??[15,14,13,12,11,10,9,8,7,6,5,4,3,2].map(v=>localStorage.getItem(storagePrefix+type+'.v'+v)).find(Boolean)
let assisted=true,lastEntry=''
try{assisted=localStorage.getItem(storagePrefix+'inputMode')!=='manual'}catch{}
function emptyEst(kind){
 return {kind,rotor:H.rotorOf(kind),otherRotor:{},advice:MMAdvisor.clean(),series:'',topology:'1s1r',v:{},vCells:{},inactive:{},demo:'',extra:[]}
}
function emptyDesign(designKind){
 return {designKind,pmReview:null,sameWork:false,dWire:'',designRotor:H.rotorOf(manualProfile(designKind)),otherDesignRotor:{},designTopology:'1s1r',d:copy(D.defaults(manualProfile(designKind))),dCells:{},designExample:false}
}
function blank(){return {...emptyEst('unknown'),...emptyDesign('pmsm'),estimates:{},designs:{},designLocked:false,id:'',name:'未命名项目',c:{},units:{},cid:P.calculators[0].id,tolerance:5,designData:false,transport:false,experience:!demoOnly,samples:!demoOnly}}
function demo(k){let x=examples[k];return {...blank(),advice:MMAdvisor.clean({goal:x.goal}),extra:Object.keys(x.v).filter(id=>!H.primary(x.kind,x.rotor).includes(id)),rotor:H.rotorOf(x.kind,x.rotor),kind:x.kind,series:x.series||'',topology:topologyOf(x.topology),v:copy(x.v),units:{vPN:'kW'},name:x.title+' · 示例',demo:k}}
let wmode=false
let proj=blank(),page='design',sect='plate',outTab='results',lib='params',limit=40,catFilter='',bquery='',cquery='',draftOK=true
let firstEstimate=true
let out,match,est,cart,solution,timer,editing=false
function toast(t){clearTimeout(timer);$('toast').textContent=t;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,2800)}
function pick(v,keys,area,kind,rotor){
 const data={}
 for(const k of keys){
   const x=v?.[k]
   if(!filled(x))continue
   if(area==='d'&&k==='WSEQ'){if(typeof x==='string')data[k]=x.slice(0,720);continue}
   if(area==='v'&&textFields.includes(k)){if(typeof x==='string')data[k]=x.slice(0,70);continue}
   const choices=area==='d'?D.fields(manualProfile(kind),rotor).find(f=>f.id===k)?.choices:fields[k]?.choices
   if(choices){if(choices.some(c=>c[0]===x))data[k]=x;continue}
   if(Number.isFinite(x))data[k]=x
   else if(isRange(x)&&[x.lo,x.hi].every(n=>n===null||Number.isFinite(n))&&(area!=='d'||D.ranges(manualProfile(kind),rotor).includes(k)))data[k]={lo:x.lo,hi:x.hi}
 }
 return data
}
// The electrical inputs of a machine are shared. Only the dimensions whose
// meaning or applicability depends on the working surface are kept separately.
const rotorDimensions=['DS','DI','DR','DRI','GAP','DAVG','SPLIT','SLOTPITCH','POLEPITCH','DR1','DR2','DRMAX']
const opposite=rotor=>rotor==='outer'?'inner':'outer'
const readSeries=(kind,rotor,x)=>kind==='im3'&&rotor==='inner'&&['Y2','Y2-E'].includes(x)?x:''
function readRotorData(kind,rotor,data,design){
 if(!H.radial(manualProfile(kind)))return {}
 const allowed=design?D.fields(manualProfile(kind),rotor).map(f=>f.id):allowedFor(kind,rotor)
 const keys=rotorDimensions.filter(k=>allowed.includes(k))
 const values=pick(data?.values,keys,design?'d':'v',kind,rotor)
 if(design)return {values}
 const extra=Array.isArray(data?.extra)?unique(data.extra.filter(k=>keys.includes(k)&&!H.primary(kind,rotor).includes(k))):[]
 return {values,extra,series:readSeries(kind,rotor,data?.series)}
}
function changeRotor(rotor,design=false){
 const kind=design?proj.designKind:proj.kind,prev=design?proj.designRotor:proj.rotor
 if(design&&!launch.available(kind,rotor))return
 if(!H.radial(manualProfile(kind))||prev===rotor||!has(H.rotors,rotor))return
 const values=design?proj.d:proj.v,cache=design?'otherDesignRotor':'otherRotor'
 const next=readRotorData(kind,rotor,proj[cache],design)
 proj[cache]=readRotorData(kind,prev,{values,extra:proj.extra,series:proj.series},design)
 for(const k of rotorDimensions)delete values[k]
 Object.assign(values,next.values)
 if(design){proj.sameWork=false;proj.designRotor=rotor}
 else{
   proj.rotor=rotor;proj.series=next.series
   proj.extra=unique([...proj.extra.filter(k=>!rotorDimensions.includes(k)),...next.extra,...Object.keys(next.values)]).filter(k=>!H.primary(kind,rotor).includes(k))
   if(!has(MMAdvisor.goalsFor(kind,rotor),proj.advice.goal))proj.advice.goal='auto'
 }
}
function readEst(kind,o){
 const rotor=H.rotorOf(kind,o.rotor),a=emptyEst(kind),main=H.primary(kind,rotor),allowed=allowedFor(kind,rotor)
 a.rotor=rotor
 a.otherRotor=readRotorData(kind,opposite(rotor),o.otherRotor,false)
 a.advice=MMAdvisor.clean(o.advice)
 if(!has(MMAdvisor.goalsFor(kind,rotor),a.advice.goal))a.advice.goal='auto'
 a.topology=topologyOf(o.topology)
 a.series=readSeries(kind,rotor,o.series)
 a.demo=has(examples,o.demo)&&examples[o.demo].kind===kind?o.demo:''
 a.v=pick(o.v,allowed,'v')
 if(kind==='bldc')a.vCells=B.read(o.vCells)
 // Older projects used one shared form. Preserve original values for review
 // without silently reinterpreting their port or feeding them to the solver.
 const oldKeys=unique([...allowedFor('unknown','inner'),'DRI']).filter(id=>!allowed.includes(id))
 a.inactive=pick({...o.inactive,...o.v},oldKeys,'v')
 // Prior versions did not distinguish motor-terminal I0 from the DC bus.
 if(kind==='bldc'){
   if(!o.vCells&&has(a.v,'I0')){a.inactive.I0=a.v.I0;delete a.v.I0}
   else Object.assign(a.inactive,pick(o.inactive,['I0'],'v'))
 }
 a.extra=unique([...(Array.isArray(o.extra)?o.extra:[]),...Object.keys(a.v)]).filter(k=>allowed.includes(k)&&!main.includes(k))
 return a
}
function readDesign(kind,o,review=true){
 const rotor=H.rotorOf(manualProfile(kind),o.designRotor)
 const link=review&&['pmsm','bldc'].includes(kind)&&o.pmReview
 const pmReview=link?.prior?.d?{
   prior:readDesign(kind,link.prior,false),
   input:MMPMReuse.reviewInput(link.input,kind),
   expired:link.expired===true
 }:null
 return {designKind:kind,pmReview,sameWork:o.sameWork===true,dWire:typeof o.dWire==='string'?o.dWire.slice(0,45):'',designRotor:rotor,otherDesignRotor:readRotorData(kind,opposite(rotor),o.otherDesignRotor,true),
   designTopology:topologyOf(o.designTopology),designExample:o.designExample===true,
   dCells:kind==='bldc'?B.read(o.dCells):{},d:pick(o.d,D.fields(manualProfile(kind),rotor).map(f=>f.id),'d',kind,rotor)}
}
function clean(o){
 if(!o||!o.v||typeof o.v!=='object'||!o.d||!o.c)throw Error('文件中没有有效的 Motor Master 项目。')
 const a=blank()
 a.name=String(o.name||'未命名项目').slice(0,60);a.id=typeof o.id==='string'&&/^[a-z0-9-]{1,70}$/i.test(o.id)?o.id:''
 const kind=has(kinds,o.kind)?o.kind:'unknown',dk=designKinds.some(([k])=>k===o.designKind)?o.designKind:o.acActive?(o.ac?.mode==='synrm'?'synrm':'im3'):'pmsm'
 Object.assign(a,readEst(kind,o),readDesign(dk,o))
 if(o.ac&&typeof o.ac==='object'){a.ac=MMACDesign.clean(o.ac);a.acActive=o.acActive===true}
 if(o.pm&&typeof o.pm==='object')a.pm=MMPMView.clean(o.pm)
 if(projectPages.includes(o.workspace))a.workspace=o.workspace
 if(isDesign(o.designMode))a.designMode=o.designMode
 if(o.manualTab==='slot'||o.manualTab==='winding')a.manualTab=o.manualTab
 if(a.ac&&o.acBefore?.mode)a.acBefore=MMACDesign.clean(o.acBefore)
 if(a.pm&&o.pmBefore?.data)a.pmBefore=MMPMView.clean(o.pmBefore)
 a.designLocked=o.designLocked===true||Object.keys(a.d).some(k=>a.d[k]!==D.defaults(manualProfile(dk),a.designRotor)[k])
 for(const k of Object.keys(kinds)){
   if(k!==kind&&o.estimates?.[k]?.v)a.estimates[k]=readEst(k,o.estimates[k])
 }
 for(const [k] of designKinds){
   if(k!==dk&&o.designs?.[k]?.d)a.designs[k]=readDesign(k,o.designs[k])
 }
 a.cid=has(calc,o.cid)?o.cid:a.cid;a.tolerance=[0,2,5,10,20].includes(o.tolerance)?o.tolerance:5
 for(let k of ['designData','transport'])a[k]=o[k]===true
 a.experience=!demoOnly&&o.experience!==false;a.samples=!demoOnly&&o.samples!==false
 for(let c of P.calculators)if(o.c[c.id])a.c[c.id]=pick(o.c[c.id],c.fields,'c')
 if(o.units)for(let [k,v] of Object.entries(o.units))if(/^[cdv][A-Za-z0-9_]+$/.test(k)&&typeof v==='string'&&v!=='S')a.units[k]=v
 return a
}
function switchDesign(kind){
 if(!launch.available(kind)||kind===proj.designKind)return
 proj.designs[proj.designKind]=readDesign(proj.designKind,proj)
 Object.assign(proj,proj.designs[kind]||emptyDesign(kind))
 delete proj.designs[kind]
}
function followEstimate(){
 const kind=proj.kind==='unknown'?'pmsm':proj.kind
 if(proj.designLocked||!launch.available(kind,proj.rotor||'inner'))return
 switchDesign(kind)
 if(H.radial(proj.kind))changeRotor(proj.rotor,true)
}
function changeKind(kind){
 scenarioPoles=4;requestRanges=false
 if(proj.kind===kind)return
 lastEntry=''
 proj.estimates[proj.kind]=readEst(proj.kind,proj)
 Object.assign(proj,proj.estimates[kind]||emptyEst(kind))
 driveFocus=initialGroup(proj)
 delete proj.estimates[kind]
 if(!proj.id&&(proj.name.endsWith(' · 示例')||proj.name==='未命名项目'))proj.name=proj.demo?examples[proj.demo].title+' · 示例':'未命名项目'
 sect='plate';pane='advice';listOpen=false;outTab='results'
 followEstimate()
}
try{document.documentElement.classList.toggle('rail-compact',localStorage.getItem('motor-master.rail')==='compact')}catch{}
try{
 const s=readLocal('draft')
 if(s){
   const x=JSON.parse(s)
   proj=clean(x.proj)
   firstEstimate=x.firstEstimate===true
   page=projectPages.includes(x.page)||x.page==='book'?x.page:projectPage(proj)
   if(has(sections,x.sect))sect=x.sect
   wmode=x.wmode==='slot'?'slot':x.wmode===true
 }
}catch{draftOK=false}
function persist(){
 if(projectPages.includes(page))proj.workspace=page
 if(isDesign(page))proj.designMode=page
 if(wmode)proj.manualTab=wmode==='slot'?'slot':'winding'
 else delete proj.manualTab
 try{localStorage.setItem(draftKey,JSON.stringify({proj,page,sect,wmode,firstEstimate}));draftOK=true}catch{draftOK=false}
 if($('savehint'))$('savehint').textContent=draftOK?'本机草稿':'请导出保存'}
function projects(){try{let d=JSON.parse(readLocal('projects')||'[]');return Array.isArray(d)?d:[]}catch{return []}}
function saveAs(){dialog('保存项目','<form id="saveForm"><label>项目名称<input id="pname" maxlength="60" required value="'+e(builtInName(proj.name)?L.display(proj.name):proj.name)+'"></label><div class="actions">'+(proj.id?btn('copySave','另存副本','plus'):'')+'<button class="primary" type="submit">保存到本机</button></div></form><p class="muted">项目保存在本机。为避免清理数据时丢失项目，请导出 .motor.json 文件备份。</p>');$('pname').select();$('saveForm').onsubmit=ev=>{ev.preventDefault();save(false)}}
function save(asCopy){
 const name=$('pname').value.trim();if(!name)return toast('请填写项目名称')
 let current=projects(),p=copy(proj);p.name=name;p.id=!asCopy&&p.id?p.id:'ml-'+Date.now()
 try{localStorage.setItem(key,JSON.stringify([{...p,time:Date.now()},...current.filter(a=>a.id!==p.id)]))}catch{return toast('本地存储不可写，请导出项目文件')}
 proj=p;close();render();toast('已保存到我的项目')
}
function download(){saveFile(JSON.stringify({format:'MotorMaster/20',proj},null,2),'.motor.json','application/json')}
const builtInName=name=>name==='未命名项目'||name==='永磁电机 · 设计草稿'||Object.values(examples).some(x=>x.title+' · 示例'===name)
function saveFile(content,ext,type){
 const defaultName=builtInName(proj.name)
 const keep=[!defaultName&&proj.name,proj.pm?.validation?.record?.name,proj.pm?.loadCheck?.record?.name,proj.pm?.data?.losses?.source,...Object.values(proj.v).filter(v=>typeof v==='string'&&v.length>1)]
 const m=proj.pm?.data?.material
 if(m&&m.name!==MMPMMaterials.example.name)keep.push(m.name,m.source)
 if(ext.endsWith('.txt'))content=L.report(content,keep)
 if(ext.endsWith('.svg'))content=L.svg(content)
 if(L.lang==='en')ext=({' · 槽内排布.svg':' · Slot layout.svg',' · 绕组排布.svg':' · Winding layout.svg',' · 电机截面.svg':' · Motor section.svg',' · 计算书.txt':' · Report.txt'})[ext]||ext
 const prefix=ext.endsWith('-permission.txt')?'Motor Master':defaultName?L.display(proj.name):proj.name
 const name=prefix.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')+ext
 // The desktop host supplies a native Save As dialog for each export.
 if(window.chrome?.webview && ['app.motor-master.invalid','demo.motor-master.invalid'].includes(location.host)){
   window.chrome.webview.postMessage(name+'\n'+content)
   return
 }
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),2500)
}
function dialog(t,html,wide=false){const d=$('modal');d.className=wide?'wide':'';d.innerHTML='<div class="row modal-title"><h2>'+e(t)+'</h2>'+only('close','关闭','x')+'</div><div class="modal-body">'+html+'</div>';if(!d.open)d.showModal();d.scrollTop=0}
function close(){$('modal').close()}
const h2=(t,icon,addon='')=>'<div class="row heading"><h2>'+(icon?I(icon,18):'')+e(t)+'</h2>'+addon+'</div>'
function designHeading(){
 const r=launch.route(proj.designKind,proj.designRotor)
 const title=page==='design'?pages.design:designModes[page]
 const back=page==='design'?'':btn('closeSpecialist','返回设计参数','next','back-inputs')
 const recover=page==='ac'&&proj.acBefore?btn('acRecover','恢复上一份方案','reload','link'):''
 const action=page==='design'&&r?btn('openSpecialist',pmSource()?.rotor===proj.designRotor?'带修改回方案':r.label,r.page,'primary'):''
 return '<div class="design-heading">'+back+'<h1 id="design-title">'+title+'</h1>'+
   (page==='design'&&!r?'':btn('designResults','查看结果','down','link design-jump'))+'<div class="design-actions">'+recover+
   btn('openExamples','查看示例','stack')+action+'</div></div>'
}
function designDrafts(){
 const recent=['pm','ac'].filter(key=>proj[key])
 if(!recent.length)return ''
 return '<div class="design-drafts"><span>继续编辑</span>'+recent.map(key=>{
   const label=key==='pm'?(proj.pm.data.control==='six'?'BLDC':'PMSM'):proj.ac.mode==='cage'?'鼠笼式异步电机':'同步磁阻电机'
   return btn('resume:'+key,label,key,'link')
 }).join('')+'</div>'
}
function specialistPanel(){
 return '<section class="design-panel" role="dialog" aria-modal="false" aria-labelledby="design-title">'+
   designHeading()+'<div id="'+page+'-root"></div></section>'
}
function heading(sub,action=''){
 if(page==='design')return designHeading()+designDrafts()+'<div class="design-context"><p>'+e(sub)+'</p><div class="tools">'+action+'</div></div>'
 return '<div class="row page-title"><div><h1>'+pages[page]+'</h1><p>'+e(sub)+'</p></div><div class="tools">'+action+'</div></div>'
}
function releaseInfo(){
 const count=exp.design.length+exp.stats.length+exp.fits.length
 const info=demoOnly?demoNote:'已载入 '+dict.parameters.length+' 个参数、'+db.samples.length+' 条结构样本、'+count.toLocaleString('zh-CN')+' 条经验与统计记录，另含 '+db.droneSamples.length+' 种多旋翼电机绕组规格。'
 return '<section class="release-info"><strong>Motor Master '+releaseLabel+'</strong>'+
   '<p>新电机设计已开放 '+designKinds.filter(([k])=>launch.available(k)).length+' 类电机　·　'+P.calculators.length+' 个计算器　·　'+WS.rows.length+' 条线规</p>'+
   '<p>'+e(info)+'</p><div class="license-row"><span translate="no">GPL-3.0-only</span>'+
   btn('licenses','许可与第三方声明','info','link')+'</div></section>'
}
function showLicenses(openKey='license'){
 const legal=JSON.parse($('license-data').textContent)
 const sections=[['license','GNU GPL v3.0'],['notices','项目声明与源码'],['field','第三方曲线许可'],['modelica','Modelica · BSD-3-Clause'],['measurements','实验数据 / Measurements · CC BY 4.0'],['steelModel','电工钢估算模型'],['magnetModel','磁钢估算模型']]
 const content=sections.map(([key,title])=>
   '<details'+(key===openKey?' open':'')+'><summary>'+e(title)+'</summary>'+
   '<pre data-license="'+key+'" translate="no" tabindex="0">'+e(legal[key])+'</pre></details>').join('')
 dialog('许可与第三方声明','<div class="license-view"><b translate="no">Motor Master '+version+' · GPL-3.0-only</b>'+
   '<p>程序按 GNU GPL 第 3 版授权，仅限此版本。在适用法律允许的范围内不提供担保。</p>'+
   '<p>Windows 测试包的 Source 文件夹内附对应源码。WebView2 声明见 WebView2 文件夹。</p>'+
   content+'</div><div class="actions">'+btn('help','返回使用说明')+'</div>',true)
}
function chrome(){
 const active=isDesign(page)?'design':page
 const short={design:'设计',est:'预估',calc:'计算器',folder:'项目',book:'资料'}
 const nav=k=>'<button type="button" data-act="page:'+k+'" title="'+pages[k]+'" aria-label="'+pages[k]+'"'+
   (active===k?' class="selected" aria-current="page"':'')+'>'+I(k,18)+'<span>'+pages[k]+'</span><span class="short">'+short[k]+'</span></button>'
 $('rail').innerHTML='<div class="brand">'+motorImage+'<span>Motor Master</span></div>'+
   '<nav aria-label="主导航"><div class="label">工作台</div>'+['design','est','calc'].map(nav).join('')+
   '<div class="label">项目与资料</div>'+['folder','book'].map(nav).join('')+'</nav>'+
   '<div class="bottom"><button data-act="help" title="使用说明" aria-label="使用说明">'+I('help')+'<span>使用说明</span></button>'+
   '<div class="version"><b>'+edition+'</b>　v'+version+'</div></div>'
 const compact=document.documentElement.classList.contains('rail-compact')
 const tools=(id,name,text,ic)=>'<button data-act="'+id+'" aria-label="'+name+'" title="'+name+'" class="file-action">'+I(ic,16)+'<span>'+text+'</span></button>'
 $('top').innerHTML='<div class="row project">'+only('toggleRail',compact?'展开侧栏':'收起侧栏','panel')+
   '<button data-act="save" id="projectname" title="项目名称" '+(builtInName(proj.name)?'':'translate="no"')+'>'+e(proj.name)+'</button>'+
   '<span id="savehint" class="muted">'+(draftOK?'本机草稿':'请导出保存')+'</span></div>'+
   '<div class="tools"><div class="preferences">'+L.control()+'<button data-act="theme" class="theme-open" aria-label="外观与标志" title="更换配色与标志"><i></i><span>'+themeNames[document.documentElement.dataset.theme]+'</span></button></div>'+
   tools('new','新建项目','新建','plus')+tools('import','导入项目','导入','upload')+
   btn('report','计算书','file','minor')+btn('export','导出','download','minor')+btn('save','保存项目','save','primary')+'</div>'
 $('top').querySelector('[data-act="toggleRail"]').setAttribute('aria-expanded',String(!compact))
}
const getArea=a=>a==='c'?(proj.c[proj.cid]??={}):proj[a]
function cellMap(a){return a==='v'?proj.vCells:proj.dCells}
function isBattery(k,a){return B.supported(k)&&(a==='v'&&proj.kind==='bldc'||a==='d'&&proj.designKind==='bldc')}
function batteryReport(a){
 const lines=[],data=getArea(a),cells=cellMap(a),errors=B.errors(data,cells)
 for(const [k,cell] of Object.entries(cells))if(notEmpty(data[k])){
   lines.push(titleOf(k)+'换算　'+intervalText(B.series(data[k],cell))+' S × '+num(cell)+' V/节 = '+intervalText(data[k])+' V'+(errors[k]?'　串数无效，未参与推算。':''))
 }
 return lines
}
function cellControl(k,a){
 const cell=cellMap(a)[k],name=a+'_'+k
 return '<div class="cellcontrol"><button type="button" data-act="cell:'+name+'" title="点击调整每节电压" aria-label="'+e(titleOf(k))+'每节电压">'+e(num(cell))+' V/节 '+I('down',12)+'</button><output id="pack_'+name+'"></output></div>'
}
function editCell(name){
 const k=name.slice(2),a=name[0],cells=cellMap(a),data=getArea(a),previous=cells[k]
 if(!isBattery(k,a)||!previous)return
 dialog(titleOf(k)+' · 每节电压','<form id="cellForm"><p>S 表示串联电芯数量。请按电池规格或该工况的实际单节电压换算。修改后保留串数，只重算此项电压。</p><div class="inline cell-presets">'+
   btn('preset:3.7','标称 3.7 V')+btn('preset:4.2','满电 4.2 V')+'</div><label>单节电压（V）<input id="cellVolts" required type="number" step="any" value="'+e(previous)+'"></label><div class="actions">'+btn('close','取消')+'<button type="submit" class="primary">应用</button></div></form>')
 const input=$('cellVolts')
 input.oninput=()=>input.setCustomValidity('')
 $('cellForm').onsubmit=ev=>{
   ev.preventDefault()
   const next=input.valueAsNumber,n=B.series(data[k],previous),converted=B.voltage(n,next)
   if(!(next>0&&Number.isFinite(next))||[converted?.lo,converted?.hi,typeof converted==='number'?converted:null].some(x=>x!=null&&!Number.isFinite(x))){
     input.setCustomValidity('请填写有效的正数电压。');input.reportValidity();return
   }
   if(has(data,k))data[k]=converted
   cells[k]=next
   markEdited(a)
   close();refreshField(name)
 }
 input.select()
}
function refreshField(name){
 const a=name[0],k=name.slice(2)
 document.querySelector('[data-slot="'+name+'"]').outerHTML=field(k,a)
 rerun()
}
function spec(k,a){
 const field=a==='d'?designField(k):fields[k]||{},label=a==='d'?field.label:titleOf(k),u=a==='d'?field.unit:uOf(k),opts=scales(k,u,a)
 const us=isBattery(k,a)&&cellMap(a)[k]?'S':proj.units[a+k],sel=opts.find(t=>t[0]===us)||opts[0]
 const rating=a==='v'&&proj.kind==='bldc'&&ratedInfo[k]
 const named=rating?rating[0]:['POLEPITCH','SLOTPITCH'].includes(k)?label+(a==='v'&&proj.rotor==='outer'?'（定子外圆）':'（定子内圆）'):
  a==='v'&&proj.kind==='bldc'&&k==='N'?'带载转速':
  a==='v'&&k==='IKT'?(proj.kind==='linear'?'Kf 对应电流':'Kt 对应电流'):
  a==='v'&&k==='I0'&&['im3','pmsm','syn','axial'].includes(proj.kind)?'空载线电流':
  a==='v'&&k==='AC_U0'&&proj.kind!=='im1'?'空载线电压':
  a==='v'&&k==='I0'&&proj.kind==='dc'?'空载电枢电流':label
 return {label:named,u,opts,sel,hint:rating?rating[1]:sel[0]==='%'&&a!=='d'?'当前单位为百分数，例如 92% 填 92。':field.hint||dic[k]?.meaning||'',choices:field.choices}
}
const ratedInfo={
 INOM:['额定电流','厂家标注的额定电流。请另选类型，最大电流单独记录。'],
 ETAN:['额定系统效率','额定轴输出功率与同工况直流母线输入功率之比，计入驱动损耗。百分数单位下 80% 填 80。'],
 PIN_N:['额定输入功率','额定工况下的母线直流输入功率，区别于轴功率。']
}
function displayNumber(x,f){return Number.isFinite(x)?Number((x/f).toPrecision(13)):''}
function field(k,a='v'){
 const {label,opts,sel,hint,choices}=spec(k,a),x=getArea(a)[k],text=a==='v'&&textFields.includes(k)||a==='d'&&k==='WSEQ',name=a+'_'+k
 const can=!choices&&!text&&(a!=='d'||supportsRange(k)),rng=can&&isRange(x)
 const val=text||choices?x:displayNumber(x,sel[1])
 const unit=opts.length>1?'<select data-unit="'+name+'" aria-label="'+e(label)+'单位">'+options(opts.map(t=>t[0]),sel[0])+'</select>':sel[0]?'<span>'+e(sel[0])+'</span>':''
 const numeric=(p,t)=>'<input id="'+name+'_'+p+'" data-value="'+name+'" data-edge="'+p+'" type="number" step="any" aria-label="'+e(label+t)+'" placeholder="'+t+'" autocomplete="off" value="'+displayNumber(x[p],sel[1])+'">'
 const connection=text&&k==='CONN'
 let box=choices?'<select id="'+name+'" data-value="'+name+'">'+options([['',k==='SLOT_SERIES'?'全部线规（按尺寸去重）':k==='SLOT_SHAPE'?'矩形槽（默认）':k==='WIRE_FORM'?'圆铜线（默认）':MMLimits.ids.includes(k)?'未确认':'未指定'],...choices],x)+'</select>':rng?
 '<div class="input pair">'+numeric('lo','下限')+'<i>–</i>'+numeric('hi','上限')+unit+'</div>':
 '<div class="input"><input id="'+name+'" data-value="'+name+'" type="'+(text?'text" maxlength="'+(k==='WSEQ'?720:70):'number" step="any')+'" '+(connection?'list="windingConnections" placeholder="选择或填写"':'placeholder="留空"')+' autocomplete="off" value="'+e(val)+'">'+unit+'</div>'
 if(connection)box+='<datalist id="windingConnections">'+options([['Y','星形'],['Δ','三角形'],['YY','双星形'],['独立相','独立相']])+'</datalist>'
 const toggle=can?'<button type="button" class="toggle '+(rng?'ranged':'')+'" title="'+e(label)+' · 切换为'+(rng?'确定值':'范围')+'" aria-pressed="'+!!rng+'" data-act="range:'+name+'">'+(rng?'范围':'单值')+I('swap',11)+'</button>':''
 if(sel[0]==='S'){
   box+=cellControl(k,a)
   if(k==='UDC'||k==='U0')box+='<small>串数换算为估值，实测请用 V。</small>'
 }
 return '<div class="field" data-slot="'+name+'"><div class="fieldtop"><label for="'+name+(rng?'_lo':'')+'" title="'+e(hint)+'">'+e(label)+'</label>'+toggle+'</div>'+box+'<small class="fieldError" hidden></small>'+(a==='d'&&hint?'<small>'+e(hint)+'</small>':'')+'</div>'
}
function invalidView(area,errors){
 for(const box of document.querySelectorAll('[data-slot^="'+area+'_"]')){
    const k=box.dataset.slot.slice(2),small=box.querySelector('.fieldError')
    if(!small)continue
    const msg=errors?.[k]||''
    const pack=$('pack_'+area+'_'+k),x=getArea(area)[k]
    if(pack)pack.textContent=msg||!notEmpty(x)?'':intervalText(x,k,1,true)+' V'
    box.classList.toggle('invalid',!!msg);small.hidden=!msg;small.textContent=msg
 }
}
function inputMode(area){
 return '<div class="input-mode"><div role="group" aria-label="输入模式">'+
   [['assist','辅助输入'],['manual','手动输入']].map(([mode,t])=>'<button type="button" data-act="inputMode:'+mode+'" aria-pressed="'+((mode==='assist')===assisted)+'">'+t+'</button>').join('')+
   '</div>'+(area==='v'?btn('missing','参数不足怎么推算','help','link'):'')+'</div>'+
   '<p id="modeHint" class="mode-hint" '+(assisted?'':'hidden')+'>'+(area==='v'&&!demoOnly?'灰底为公式推算，橙色为参考范围。点开可查依据，实测值优先。':'灰底显示推算值，可直接填入实测值。清空后恢复推算。')+'</p>'
}
function reviewLine(c){
 const expected=val(c.id,c.expected).join(' ').trim()
 const actual=val(c.id,c.actual).join(' ').trim()
 if(c.bad&&expected===actual)return names(c.from)+'与'+titleOf(c.id)+'在显示精度内相同，但未取整的数值不一致。'
 return names(c.from)+'可推算'+titleOf(c.id)+'为 '+expected+(c.bad?'，已填 '+actual+'。':'，与输入相容。')
}
function reviewPanel(info,area){
 const check=info.groups[0]
 if(!check&&!info.conflict)return ''
 const bad=info.conflict,more=info.groups.slice(1)
 const line=c=>'<p>'+e(reviewLine(c))+'</p>'
 const action=check?btn('preview:'+area+':'+check.id,'查看推导','next','link'):
   area==='v'?btn('jointProof','查看约束','next','link'):''
 const paths=(area==='v'?out:cart).conflicts
 return '<section class="input-review '+(bad?'over':'agree')+'"><div class="row"><b>'+
 (bad?'过约束 · 请核对输入':'输入冗余 · 已交叉核对')+'</b>'+action+'</div>'+
 (check?line(check):'')+(more.length?'<details><summary>其余核对关系</summary>'+more.map(line).join('')+'</details>':'')+
 '<p>'+(bad?'请核对单位和工况。若有舍入误差，可按读数精度填写范围。':'可保留这些读数做校核，无需反复填写能算出的参数。')+'</p>'+
 (paths.length?'<div class="inline conflict-paths">冲突路径'+paths.map(r=>btn('proof:'+r.id+(area==='c'?':c':''),titleOf(r.id),'next','link')).join('')+'</div>':'')+'</section>'
}
function inputReview(area){
 if(area==='d'){
   const inferred=solution.issues.length||Object.keys(solution.invalid||{}).length?{}:solution.inferred||{}
   return {inferred,checks:{}}
 }
 return MMInputGuide.inspect(area==='v'?out:cart,area==='v'?joint:null,lastEntry.startsWith(area+'_')?lastEntry.slice(2):'')
}
function showInputs(area){
 const info=inputReview(area)
 for(const box of document.querySelectorAll('[data-slot^="'+area+'_"]')){
   const name=box.dataset.slot,id=name.slice(2),manual=notEmpty(getArea(area)[id])
   const inputs=box.querySelectorAll('input[type="number"]')
   if(!inputs.length)continue
   const check=manual&&info.checks[id],preview=assisted&&!manual?info.inferred[id]:null
   const s=spec(id,area),unit=s.sel[0],factor=s.sel[1]
   const display=n=>num(n/factor)
   const text=preview==null?'':isRange(preview)?display(preview.lo)+'–'+display(preview.hi):display(preview)
   // A nonintegral cell count cannot be used as a battery specification.
   const visible=!!text&&(unit!=='S'||[preview.lo??preview,preview.hi??preview].every(n=>Math.abs(n/factor-Math.round(n/factor))<1e-9))
   const value=visible?text+' '+unit:''
   const hint=visible?'推算值 '+value+'。填入实测值可校核。':check?reviewLine(check):''
   box.classList.toggle('inferred',visible)
   box.classList.toggle('over-input',!!check?.bad)
   box.classList.toggle('verified',!!check&&!check.bad)
   for(const el of inputs){
     const edge=el.dataset.edge
     el.placeholder=visible?edge&&isRange(preview)?display(preview[edge]):text:edge?edge==='lo'?'下限':'上限':'留空'
     el.title=hint
     if(hint)el.setAttribute('aria-description',hint)
     else el.removeAttribute('aria-description')
   }
   box.querySelector('.range-peek')?.remove()
   const estimate=area==='v'&&assisted&&!manual&&!visible&&out?.reference?.items.find(item=>item.id===id)
   if(estimate){
     const row=estimate.rows[0],label=estimate.rows.length>1?estimate.rows.length+' 组参考 · 展开对照':bandText(row)+' · '+row.grade
     box.querySelector('.input').insertAdjacentHTML('afterend',btn('reference:'+id,(row.assumedPoles?'假设 '+row.assumedPoles+' 极 · ':'参考 ')+label,null,'range-peek'))
   }
   let mark=box.querySelector('.inference-note')
   if(!check&&!visible){mark?.remove();continue}
   if(!mark){
     mark=document.createElement(area==='d'?'small':'button')
     mark.className='inference-note'
     if(area!=='d'){mark.type='button';mark.dataset.act='preview:'+area+':'+id}
     box.querySelector('.input').after(mark)
   }
   mark.title=hint
   mark.textContent=visible?(text.length>9?'推算 '+value:area==='d'?'推算值':'推算 · 查看依据'):
     check.bad?'冲突 · 反算 '+val(id,check.expected).join(' '):'交叉核对相容'
 }
 return info
}
function switchField(name,fill){
 const k=name.slice(2),a=name[0],v=getArea(a),x=v[k]
 markEdited(a)
 if(fill!==undefined)v[k]=fill
 else if(isRange(x)){
    if(x.lo!=null&&x.hi!=null&&x.lo!==x.hi){
      dialog('切换为确定值','<p>请选择要保留的读数。软件不会自动采用中点。</p><div class="actions">'+btn('endpoint:'+name+':lo','保留下限')+btn('endpoint:'+name+':hi','保留上限')+btn('endpoint:'+name+':blank','重新输入')+'</div>')
      return
    }
    if(x.lo==null&&x.hi==null)delete v[k];else v[k]=x.lo??x.hi
 }else v[k]={lo:x??null,hi:null}
 refreshField(name)
 const z=$(name)||$(name+(v[k]?.lo!=null?'_hi':'_lo'))
 z?.focus()
}
const grid=(keys,a)=>'<div class="grid">'+keys.map(k=>field(k,a)).join('')+'</div>'
function machinePicker(design=false){
 const kind=design?proj.designKind:proj.kind,topology=design?proj.designTopology:proj.topology
 const hintId=design?'design-availability':undefined
 const choice=(id,title,choices,value,available)=>'<div class="field"><label for="'+id+'">'+title+'</label>'+select(id,choices,value,title,available,hintId)+'</div>'
 let second='',stack=''
 const rotor=design?proj.designRotor:proj.rotor
 if(H.radial(manualProfile(kind))&&(!design||launch.available(kind))){
   const id=design?'designRotor':'rotor'
   second='<div class="field rotor-select '+rotor+'"><label for="'+id+'">转子位置</label>'+
     select(id,Object.entries(H.rotors),rotor,'转子位置',design?r=>launch.available(kind,r):undefined,hintId)+'</div>'
   if(!design&&kind==='im3'&&rotor==='inner')second+=choice('series','已确认系列',[['','未确认'],['Y2','Y2'],['Y2-E','Y2-E']],proj.series)
 }
 if(!design&&kind==='axial'){
   second=choice(design?'designTopology':'topology','定转子组合',Object.entries(H.topologies).map(([id,t])=>[id,t.label]),topology)
   const t=H.topologies[topology]
   stack='<div class="axial-stack"><div>'+Array.from(t.stack,c=>'<span class="'+c+'">'+(c==='S'?'定子':'转子')+'</span>').join('<i></i>')+'</div><b>'+t.faces+' 个工作气隙面</b></div>'
 }
 const hint=design&&launch.available(kind)&&!launch.available(kind,'outer')?
   '该机型目前仅支持内转子。灰色选项尚在开发中。':'灰色机型尚在开发中，暂不可选。'
 return '<div class="kind">'+choice(design?'designKind':'kind','电机类型',design?designKinds:Object.entries(kinds),kind,design?launch.available:undefined)+second+'</div>'+stack+
   (design?'<p id="design-availability" class="availability-hint">'+I('info',14)+'<span>'+hint+'</span></p>':'')
}
function gapGuide(rotor){
 const outer=rotor==='outer'
 return '<div class="gap-guide '+rotor+'"><i aria-hidden="true"></i><div><b>'+
 (outer?'转子在外，定子在内':'定子在外，转子在内')+'</b><p>单边气隙 = （'+
 (outer?'转子内径 − 定子外径':'定子内径 − 转子外径')+'）÷ 2</p></div></div>'
}
function inputTabs(){
 const labels={...sections,...({linear:{plate:'工况',run:'驱动'},axial:{plate:'盘面'},bldc:{plate:'驱动'}}[proj.kind]||{})}
 return tabs('sect',Object.entries(labels).map(([k,v])=>[k,v,ids(k).concat(k==='extra'?proj.extra:[]).filter(i=>notEmpty(proj.v[i])).length]),sect)
}
const hints={
 bldc:{plate:'可只填厂家上限。估算最大转矩时请确认电流或功率类型。电池串数选 S，持续时间用 s。',run:'轴转矩与电磁转矩分开填写。带载转速、合计效率和母线参数在“驱动”页。',extra:'表观常数与厂家 Kv 分开记录。相电阻和相电感在“绕组设置”页。'},
 axial:{plate:'填工作环带的半径，气隙按单侧填写。双面按两侧半径和平均切向应力相同估算。',shape:'铁心、轴和机壳尺寸与有效环带半径分开记录。',run:'Kt 须与电机电流定义一致。基波频率与母线电压分开录入。'},
 linear:{plate:'同一时刻填写推力与速度。已知质量、加速度和阻力也可推算推力，无阻力时填 0。',shape:'使用直线行程方向的单极极距，法向磁吸力与运动方向推力分开。',run:'直流母线用于核算输入。Kf 对应的电机电流请在“工况”页填写。'},
 step:{plate:'保持转矩用于静止通电状态。脉冲频率可在“运行”页填写。'},
 dc:{plate:'采用电枢电压口径的转速常数。电枢端与励磁端参数在“运行”页分开填写。'},
 im1:{plate:'单相交流端参数按同一额定点填写。起动和运行电容可在“更多”页记录。'}
}
function windingContext(){
 const keys=['Q','POLES'].filter(k=>activeFields().includes(k))
 if(!keys.length)return ''
 return '<div class="winding-context"><span>关联参数</span>'+keys.map(k=>{
   const x=proj.v[k],title=k==='Q'?'定子槽数':'总极数'
   return btn('locate:'+k,title+' '+(notEmpty(x)?intervalText(x,k,1,true):'填写'),'next','link')
 }).join('')+'</div>'
}
const initialGroup=p=>p.kind!=='bldc'?'':p.v?.INOM||p.v?.BIR_KIND||p.v?.PIN_N?'INOM':p.v?.SY_KELL||p.v?.EMF_N||p.v?.EMF_LL?'SY_KELL':''
let driveFocus=initialGroup(proj)
function estInputs(){
 let keys=ids(sect).concat(sect==='extra'?proj.extra:[])
 if(sect==='shape'&&proj.rotor)keys=unique([...H.gapFields(proj.rotor),...keys])
 const drive=proj.kind==='bldc'&&sect==='plate'
 const priorities=driveFocus==='INOM'?['INOM','SY_KELL']:driveFocus==='SY_KELL'?['SY_KELL','INOM']:[]
 const order=g=>{const n=priorities.findIndex(k=>g[1].split(' ').includes(k));return n<0?priorities.length:n}
 const winding=sect==='winding'
 const groups=winding?H.windingGroups(proj.kind):drive&&priorities.length?[...H.driveGroups].sort((a,b)=>order(a)-order(b)):H.driveGroups
 const inputs=drive||winding?groups.map(([title,list,hint])=>
   '<div class="drivegroup"><h3>'+e(title)+(list.includes('BIMAX')?' '+tag('无人机等'):'')+'</h3>'+
   (hint?'<p class="muted">'+e(hint)+'</p>':'')+grid(list.split(' '),'v')+'</div>').join(''):grid(keys,'v')
 const unused=Object.entries(proj.inactive)
 const legacy=unused.length?'<details class="legacy-inputs"><summary>旧项目有 '+unused.length+' 项输入未参与计算'+I('down',15)+'</summary><p>旧字段的端口或工况需要核对。确认后请在对应输入框重新填写。</p>'+
   unused.map(([k,x])=>'<div class="row"><span>'+e(titleOf(k))+'</span><b>'+printVal(k,x)+'</b></div>').join('')+'</details>':''
 let note={plate:'同一额定点。点“单值”改填上下限，未知项留空。',shape:['dc','step'].includes(proj.kind)?'取同一截面上的气隙侧工作面直径。':proj.rotor==='outer'?'取气隙侧工作面直径。槽距和极距沿定子外圆计算。':'取气隙侧工作面直径。槽距和极距沿定子内圆计算。',run:'同一稳定电动工况。直流母线和电机端分别记录。',extra:(demoOnly?'':'补充参数可参与样本匹配。')+'可用关系取决于机型和已知量。'}
 return '<section class="card inputs">'+h2('已知参数','filter','<span id="numKnown" class="tag"></span>')+
 machinePicker()+inputMode('v')+legacy+
 '<div id="inputTabs">'+inputTabs()+'</div>'+(sect==='shape'&&proj.rotor?gapGuide(proj.rotor):'')+
 (drive?'<div class="jump-fields"><span>优先显示</span>'+[['','厂家上限'],['INOM','额定工作点'],['SY_KELL','反电势 Ke']].map(([id,t])=>'<button data-act="driveFocus:'+id+'" aria-pressed="'+(driveFocus===id)+'">'+t+'</button>').join('')+'</div>':'')+
 (winding?windingContext():drive&&driveFocus?'':'<p class="muted formhelp">'+(hints[proj.kind]?.[sect]||note[sect])+'</p>')+inputs+(sect==='extra'?btn('addField','添加计算字段','plus','full'):'')+
 '<div class="inputfoot">'+(proj.kind==='linear'?'<button type="button" class="full" data-act="replace" disabled>直线电机设计 · 开发中</button>':
   btn('replace','以此设计替代机','design','full'))+'</div></section>'
}

// v0.13. Keep observations separate from trial measurements and conditional plans.
let scenarioPoles=4,requestRanges=false
let pane='advice',listOpen=false,joint,plans,advice,analysisKey='',scoresKey=''
const A=MMAdvisor,names=a=>a.map(titleOf).join('、'),percent=n=>Number(n.toFixed(1))+'%'
const labelType={repair:'修正输入',review:'复核',refine:'提高精度',measure:'补测',pair:'配套测量',direct:'查取原值',seed:'优先查阅',reference:'核对型号'}
const valueText=(k,x)=>x==null?'暂无区间':val(k,x).join(' ').trim()
function analyze(){
 const prefs=proj.advice
 const opts={topology:proj.topology,rotor:proj.rotor,allowed:allowedFor(proj.kind),tolerance:proj.tolerance,limit:7,series:proj.series,includeTransport:proj.transport,includeDesign:proj.designData,experience:proj.experience,samples:proj.samples}
 opts.inputErrors=B.errors(proj.v,proj.vCells)
 const sig=JSON.stringify([proj.v,proj.kind,opts,scenarioPoles,proj.vCells])
 if(analysisKey!==sig){
   out=E.solve(db,exp,estimationValues(),proj.kind,opts)
   match=out.match;est=out.evidence
   joint=MMJoint.solve(out.known,proj.kind,out,{rotor:proj.rotor})
   if(proj.kind==='bldc'){
     // Only actual observations and non-conflicting operating-point formulae
     // may be compared with a limit. Never feed the comparison back as data.
     const point={...out.known}
     if(!out.issues.length&&!out.conflicts.length&&joint.status!=='infeasible')
       for(const id of ['PDC','POUT','IDC','IKT','UDC']){
         const r=out.byId[id]
         if(r?.kind==='公式'&&r.value!=null)point[id]=r.value
       }
     out.limits=MMLimits.evaluate(point)
     if(out.limits.torque&&(out.conflicts.length||joint.status==='infeasible'||Object.keys(out.invalid).length))
       out.limits.torque={metrics:[],checks:[],notes:['请先核对输入错误或工况冲突，再估算最大转矩。'],cases:[]}
   }
   const invalid=!!Object.keys(out.invalid).length
   const disabled=invalid||out.conflicts.length||joint.status==='infeasible'
   plans=disabled?{candidates:[],distinguish:[],issues:['请先处理输入和约束冲突。'],tips:[],rejected:[],summary:[]}:MMCandidates.generate(db,out.known,proj.kind,{...opts,joint},out)
   out.reference=MMReferenceRanges.estimate(db,exp,out,proj.kind,{...opts,joint,scenarioPoles,cells:proj.vCells})
   analysisKey=sig
 }
 const next=sig+JSON.stringify(prefs)
 if(next!==scoresKey){advice=A.rank(out,proj.kind,joint,plans,prefs,opts);scoresKey=next}
}
function why(r,short=false){
 let lines=[]
 if(r.effects.length){
   const f=r.effects[0]
   lines.push(titleOf(f.id)+'区间试算收窄 '+percent(f.gain)+(r.effects.length>1?'，共影响 '+r.effects.length+' 项':'')+'。')
 }
 if(r.unlock.length)lines.push('补齐后可推算'+names(r.unlock.slice(0,3))+(r.unlock.length>3?'等 '+r.unlock.length+' 项':'')+'。')
 if(r.partners.length)lines.push('配合'+names(r.partners)+'可推算'+names(r.paired)+'。')
 if(r.reason)lines.push(r.reason)
 return (short?lines.slice(0,1):lines).join('')
}
function instrument(r){
 return '<span class="difficulty"><i>'+[1,2,3,4,5].map(n=>'<em class="'+(r.level>=n?'on':'')+'"></em>').join('')+'</i>'+e(A.levels[r.level])+'</span>'
}
function advicePanel(){
 const a=advice,p=a.prefs,top=a.items[0]
 const more=btn('listAdvice',listOpen?'收起':'全部建议与设置',listOpen?'down':'next','link')
 const controls='<div class="toolbar3"><label>推断目标'+select('goal',Object.entries(A.goalsFor(proj.kind,proj.rotor)),p.goal,'推断目标')+'</label><label>可用条件'+select('maxLevel',[[5,'不限获取难度'],[1,'仅铭牌和资料'],[2,'可做外部观察'],[3,'可做常规检测'],[4,'可做专项测试']],p.maxLevel,'可用条件')+'</label></div>'
 const header='<div class="row suggestTop">'+(listOpen?'<b>测量优先级</b>':select('goal',Object.entries(A.goalsFor(proj.kind,proj.rotor)),p.goal,'推断目标'))+more+'</div>'
 const controlsFull=controls+'<div class="toolbar3"><label>排序偏好'+select('mode',Object.entries(A.modes),p.mode,'排序偏好')+'</label><label>试算时保留原宽度'+select('remain',[[20,'20%'],[10,'10%'],[50,'50%'],[0,'确定值']],p.remain,'试算时保留原宽度')+'</label></div><div class="row small3">'+btn('tune','调整单项获取难度','filter','link')+btn('method','排序与试算方法','help','link')+'</div>'
 const row=(r,i)=>'<div class="measureRow" data-measure="'+r.id+'"><span class="num3">'+(i+1)+'</span><div class="measureText"><div class="inline"><strong>'+e(titleOf(r.id))+'</strong>'+instrument(r)+'</div><p>'+e(why(r,true))+'</p>'+(listOpen?'<p class="muted">'+e(r.how)+'</p>':'')+'</div><div class="mActions">'+btn('inspect:'+r.id,'依据','next','link')+btn('locate:'+r.id,r.type==='review'||r.type==='repair'?'去核对':'去填写',null,'smallBtn')+'</div></div>'
 return header+(listOpen?controlsFull:'')+
 (a.tips.length&&(!top||listOpen||p.goal==='B_TMAX'||['review','repair'].includes(top.type))?notice(a.tips,!top&&!out.limits?.active&&!out.byId[p.goal]||top?.type==='review'?'caution':'blue'):'')+
 (top?(listOpen?a.items:a.items.slice(0,2)).map(row).join(''):'')+
 (listOpen?'<p class="sub3">试算值仅用于比较测量优先级。依据中可查看假设读数、影响范围和每一项得分。</p>':'')
}
function tune(){
 const p=advice.prefs
 const levels=[[0,'按默认难度'],...A.levels.map((label,i)=>[i,label]).slice(1)]
 const order=unique([...advice.items,...advice.blocked].map(r=>r.id).concat(Object.keys(p.overrides),allowedFor(proj.kind))).filter(k=>allowedFor(proj.kind).includes(k)&&has(MMMeasureMap.items,k))
 dialog('调整获取难度','<p>可将已有记录调低，或将不能测量的项目设为“无法取得”。只影响本项目。默认分级可在每项名称下查看。</p><form id="tuneForm"><div class="tuneList">'+order.map(id=>'<label>'+e(titleOf(id))+' <small>'+e(id)+' · 默认'+e(A.levels[MMMeasureMap.items[id].level])+'</small>'+select('level_'+id,levels,p.overrides[id]||0,titleOf(id)+'获取难度')+'</label>').join('')+'</div><div class="actions">'+btn('resetCost','恢复默认')+'<button type="submit" class="primary">应用设置</button></div></form>')
 $('tuneForm').onsubmit=event=>{event.preventDefault()
  const next={}
  for(const id of order){const n=+$('level_'+id).value;if(n)next[id]=n}
  proj.advice.overrides=next;close();rerun()}
}
function scoringHelp(){
 dialog('排序与试算方法','<h3>1　先确认什么值得补测</h3><p>出现冲突时优先复核输入。否则从选定目标出发，对比公式能增加哪些结果、测量能缩小多少范围，或能排除几组结构假设。未知读数只能预判公式缺项，实际还须核实数值、端口和适用条件。</p><h3>2　模拟更精确的读数</h3><p>假设测后区间宽度保留为原来的 '+advice.prefs.remain+'%，分别在原区间低端、中央、高端重算。整数项试取低、中、高合法值。宽度缩减率 = 1 − 新宽度 / 原宽度。取有效试算的中位数，偶数个取较低者。试算采用快速约束传播，排除已检测到的冲突。这些情景不代表测量分布或保证精度。</p><h3>3　权衡收益与获取难度</h3><p>排序分 = 预设收益分 ÷ 难度系数。收窄收益取最大中位缩减率并给额外受影响的目标少量加分。新增公式、排除候选和精度收益取最高项，避免同源计分。获取难度可以单独调整，超出可用条件的测量不参与排名。</p><p>收窄分以 12 为起点，加上最大缩减百分数的 0.77 倍。每多一个受益参数加 3 分，最多加 12 分，合计封顶 92 分。新增公式从 44 分起，候选排除按可减少的比例计算。详情见使用说明。</p><p>所有评分是用于排序的工程启发式规则。评分与结果可信度、概率和实际费用相互独立。</p>')
}
function inspectMeasurement(id){
 const r=advice.items.find(t=>t.id===id)
 if(!r)return
 const p=advice.prefs
 const effects=r.effects.map(f=>'<section class="effect"><div class="row"><b>'+e(titleOf(f.id))+'</b>'+tag('收窄 '+percent(f.gain),'good')+'</div><p>当前范围　'+e(valueText(f.id,f.before))+'</p><div class="trial3"><b>假设读数</b><b>结果范围</b><b>缩减</b>'+f.tests.map(t=>'<span>'+e(valueText(id,t.x))+'</span><span>'+e(valueText(f.id,t.y))+'</span><span>'+percent(t.gain)+'</span>').join('')+'</div><p class="sub3">有效试算 '+f.tests.length+' / '+f.total+'，区间宽度缩减 '+percent(f.min)+' 至 '+percent(f.max)+'。</p></section>').join('')
 const lead='<div class="row">'+tag(labelType[r.type]||'补测','good')+instrument(r)+'</div><p>'+e(why(r))+'</p>'
 const trials=effects?'<h3>测后范围试算</h3><p>依据当前约束范围 '+e(valueText(id,r.band))+'，连续读数试留 '+p.remain+'% 的原宽度。以下均为情景假设，未写入项目。</p>'+effects:'<p class="sub3">缺少足够的数值依据，未估算收窄百分比。</p>'
 dialog(titleOf(id)+' · 排序依据',lead+'<h3>如何获取</h3><p>'+e(r.how)+'</p><p>'+e(r.note)+'</p>'+(r.level!==r.defaultLevel?'<p class="sub3">已调整难度，默认等级为'+e(A.levels[r.defaultLevel])+'。</p>':'')+
 (r.unlock.length?'<h3>可补齐的公式关系</h3><p>'+e(names(r.unlock))+'。实际能否求解取决于读数和工况。</p>':'')+
 (r.eliminate?'<p>若取得能区分分支的准确读数，现有 '+plans.candidates.length+' 个候选中至少可排除 '+r.eliminate+' 个。</p>':'')+
 trials+'<h3>优先级计算</h3><p>'+e(A.modes[p.mode])+'　收益 '+r.benefit+' ÷ 难度系数 '+r.factor+' ≈ '+r.score+' 分。该分仅用于排序。</p><div class="actions">'+btn('method','排序方法','help','link')+btn('locate:'+id,'定位输入','arrow','primary')+'</div>',true)
}
function locateMeasurement(id){
 if(!allowedFor(proj.kind).includes(id))return
 close()
 sect=Object.keys(sections).find(g=>ids(g).includes(id))||'extra'
 if(!activeFields().includes(id))proj.extra.push(id)
 $('estInputs').innerHTML=estInputs();invalidView('v',out.invalid);showInputs('v');persist()
 const k='v_'+id,el=$(k)||$(k+'_lo')
 if(!el)return
 const box=el.closest('.field')
 box.classList.add('target3')
 el.focus({preventScroll:true});el.scrollIntoView({block:'center',behavior:'smooth'})
 setTimeout(()=>box.classList.remove('target3'),2200)
}
const status3={converged:'传播已收敛',infeasible:'无可行解',limited:'达到计算上限',insufficient:'等待更多参数'}
function jointDisplay(b){
 const render=x=>intervalText(x,b.id,displayScale(b.id),true)
 if(b.segments?.length)return b.segments.map(render).join(' 或 ')
 if(b.discrete?.length&&b.discrete.length<=16)return b.discrete.join('、')
 return render(b)
}
const jointValue=b=>(jointDisplay(b)+' '+val(b.id,0)[1]).trim()
const jointChanges=()=>joint.changes.filter(x=>x.rules.some(t=>t!=='TYPE.M')).sort((a,b)=>Number(!!b.before)-Number(!!a.before)||prioritize(a)-prioritize(b))
function improved(r){
 if(!r||out.byId[r.id]!==r||joint.status==='infeasible'||r.conflict)return null
 const d=joint.ranges[r.id]
 return d?.changed&&d.before&&['公式','校核'].includes(r.kind)?d:null
}
function jointMark(r){
 const d=improved(r)
 return d?'<div class="row jointNote"><b>联合约束后　'+e(jointValue(d))+'</b>'+btn('jointProof','查看步骤','next','link')+'</div>':''
}
function jointProof(){
 dialog('联合求解 · 传播与分支','<p>以本次已知量和原始公式区间为起点。每一轮沿适用等式和边界双向传播，离散分支排除不相容的组合。下列步骤使用参数编号。</p>'+
 (joint.steps.map((s,i)=>'<div class="step"><span>'+(i+1)+'</span><div><b>'+e(titleOf(s.id))+' · '+e(s.id)+'</b><p>'+e(valueText(s.id,s.before))+' → '+e(valueText(s.id,s.after))+'</p><code>'+e(s.formula)+'</code><p class="sub">'+e(s.rule)+' · '+e(s.note)+'</p></div></div>').join('')||empty('未产生额外的传播步骤。'))+
 (joint.excluded?.length?'<h3>分支排除记录</h3>'+joint.excluded.map(z=>'<div class="record"><b>'+e(Object.entries(z.limits).map(([k,v])=>k+' '+valueText(k,v)).join(' · '))+'</b><p>'+e(z.note)+'</p></div>').join(''):'')+notice(joint.tips,'blue'),true)
}
function jointPanel(){
 const changes=jointChanges()
 return '<div class="row">'+tag(status3[joint.status],joint.status==='infeasible'?'bad':'good')+'<span class="small3">'+joint.iterations+' 轮传播'+(joint.boxes>1?' · 保留 '+joint.survivors+' / '+joint.boxes+' 组':'')+'</span>'+btn('jointProof','查看步骤','stack','link')+'</div>'+notice(joint.issues)+
 (joint.slotPairs?.length?notice(['保留配对　'+joint.slotPairs.map(p=>p.Q+' 槽 '+p.POLES+' 极').join('、')],'blue'):'')+
 (changes.length?'<div class="jtable"><b>参数</b><b>原始范围</b><b>联合约束后</b>'+changes.map(b=>'<span>'+e(titleOf(b.id))+'</span><span>'+e(valueText(b.id,b.before))+'</span><strong>'+e(jointValue(b))+'</strong>').join('')+'</div>':joint.status==='infeasible'?'':'<p class="sub3">现有关系没有进一步收窄结果。可补充与当前工况对应的输入。</p>')+notice(joint.tips,'mutednote')
}
function candidateView(index){
 const c=plans.candidates[index];if(!c)return
 const data=c.fields.map(t=>'<div class="record"><div class="row"><b>'+e(titleOf(t.id))+' <small>'+e(t.id)+'</small></b><strong>'+e(valueText(t.id,t))+'</strong></div><p>'+e(t.basis)+'</p></div>').join('')
 dialog(c.title,'<div class="row">'+tag(c.grade,'warm')+tag(c.source)+(c.sample?btn('sample:'+c.sample,'查看 '+c.sample,'book','link'):'')+'</div>'+notice(c.assumptions,'blue')+data+'<h3>校核与出处</h3>'+notice(c.checks,'blue')+'<h3>仍需确认</h3>'+notice(c.missing,'mutednote'),true)
}
function candidatePanel(){
 const rows=plans.candidates.map((c,i)=>{
   const keys=['AX_RO','AX_RI','AX_G','AX_N','LN_CONT','LN_PEAK','LN_GAP','LN_KF','LAYERS','COILS','Q','IM_Q2','POLES','PITCH','KW','DI','DR','GAP','LSTACK']
   const selected=keys.map(k=>c.fields.find(f=>f.id===k)).filter(Boolean).slice(0,6)
   return '<article class="candidate"><div class="row"><b>'+e(c.title)+'</b>'+btn('candidate:'+i,'详情','next','link')+'</div><div class="inline">'+tag(c.grade,'warm')+'<small>'+e(c.source)+' · '+e(c.id)+'</small></div><div class="candidateGrid">'+selected.map(f=>'<div><small>'+e(titleOf(f.id))+'</small><b>'+e(valueText(f.id,f))+'</b></div>').join('')+'</div></article>'
 }).join('')
 const differences=(plans.distinguish||[]).filter(t=>allowedFor(proj.kind).includes(t.id)).slice(0,4).map(t=>'<div class="row compare3"><span>'+e(t.reason)+'</span>'+btn('locate:'+t.id,'去填写','arrow','link')+'</div>').join('')
 return notice(plans.issues)+notice(plans.summary,'blue')+differences+
 (rows||empty(demoOnly?'当前没有整组候选。可输入总极数和定子槽数，或载入“槽极组合筛选”示例。':'当前没有满足条件的整组候选。可核对型号、极数、机座及样本开关。'))+
 (plans.rejected?.length?'<details class="reject3"><summary>排除原因 · '+plans.rejected.length+'</summary>'+plans.rejected.map(r=>'<p>'+e(r.id)+'　'+e(r.reason)+'</p>').join('')+'</details>':'')+notice(plans.tips,'mutednote')
}
function insightPanel(){
 const panes=[['advice','测量建议',advice.items.length],['joint','联合约束',jointChanges().length]]
 if(plans.candidates.length||!['linear','axial'].includes(proj.kind))panes.push(['candidates','结构候选',plans.candidates.length])
 else if(pane==='candidates')pane='advice'
 return '<section class="card insight" id="insight">'+tabs('pane',panes,pane)+
 (pane==='advice'&&listOpen?'<p class="sub3">先选推断目标，再查看还缺哪些数据。需要哪项就点“去填写”。已知范围可在“联合约束”中核对，槽极组合见“结构候选”。</p>':'')+
 (pane==='joint'?jointPanel():pane==='candidates'?candidatePanel():advicePanel())+'</section>'
}
const droneIndex=index(db.droneSamples||[]),modelIndex=index(db.models)
function bandText(r){
 const factor=displayScale(r.id),u=val(r.id,0)[1]
 const short=x=>num(Number((factor*x).toPrecision(4)))
 let text=r.values?r.values.map(short).join('、'):short(r.lo)+'–'+short(r.hi)
 if(short(r.lo)===short(r.hi))text=intervalText(r,r.id,factor,true)
 return text+(u?' '+u:'')
}
function bandSource(id,plain){
 const d=droneIndex[id],m=modelIndex[id],ref=m&&refs[m.source]
 if(d)return plain?d.title+' '+d.url:link(d.url,d.title)
 if(m)return plain?id+' '+m.source+' '+(ref?.url||''):link(ref?.url,id+' · '+m.source)
 const sample=samples[id],rule=expIndex[id]
 if(!sample&&!rule)return plain?id:e(id)
 if(plain)return [id,sample?.object||rule?.name,sample?refs[sample.source]?.url:er[rule.source]?.url].filter(Boolean).join(' ')
 return btn((sample?'sample:':'guide:')+id,id,'book','link')
}
const differenceNote='各组的适用条件或结果有差异，区间不相交。仅分组对照，可信度降为低。'
function orderedBands(){
 const goal=proj.advice.goal
 return [...out.reference.items].sort((a,b)=>Number(b.id===goal)-Number(a.id===goal))
}
function referenceReport(a,section){
 if(demoOnly)return
 section('样本与经验推测')
 if(!out.reference.items.length){a.push(out.reference.hint);return}
 a.push('仅供比较。各区间独立，不能组合成同一工作点或用作限值。可信度按证据分级，未校准为概率。')
 for(const item of orderedBands()){
   if(item.different)a.push(titleOf(item.id)+'　'+differenceNote)
   for(const row of item.rows)a.push(titleOf(item.id)+'　'+bandText(row)+'　可信度'+row.grade+'　'+row.method,
     '  '+row.reason,'  '+row.note,'  '+row.formula,'  依据　'+row.refs.map(id=>bandSource(id,true)).join('，'))
 }
}
function rangeGuide(){
 dialog('如何看可信度','<p>各项独立分级。等级反映资料匹配程度和验证证据，不能解释为命中概率。不同参数可能来自同一批样本，请分别核对工况。</p>'+
   '<h3>中等</h3><p>匹配条件较完整，回归经过留组验证，或多个来源有足够相近且差异较小的样本。</p>'+
   '<h3>较低</h3><p>适用条件尚未全部确认，或样本与验证范围受限。目录回归的相对误差 P90 超过 30% 时停用该拟合，可用时改列同档统计。</p>'+
   '<h3>低</h3><p>样本少、可比条件弱、离散较大、关键条件靠假设，或只有设计初选经验。分组不一致时各自列出，不取平均。</p>'+
   '<h3>区间如何得到</h3><p>同类近邻取可比设计族的观测范围。目录统计使用分位数或端点。回归使用整档功率或机座留出检验的倍率分位数。P10 和 P90 分别指第 10 和第 90 百分位，不能保证新电机落在其中。额定转速、额定转矩可能共享同一组转差率资料。</p>'+
   '<p>“经验”控制目录、回归和手册，“样本”控制近邻与多旋翼电机。只有一条样本、没有可比数据或输入冲突时，程序不会生造区间。</p>')
}
function bandDetails(item){
 const {id,rows,different}=item,first=rows[0],multi=rows.length>1
 const label=multi?rows.length+' 组依据 · 分开查看':first.method+(first.n?' · '+first.n+(first.method==='同类近邻'?' 个设计族':' 条'):'')+(first.assumedPoles?' · 假设 '+first.assumedPoles+' 极':'')
 const extra=id==='BIMAX'?' · 端口与时长未知':''
 return '<details class="band" id="ref_'+e(id)+'" data-result="ref_'+e(id)+'"><summary><span class="band-title">'+e(titleOf(id))+'<small>'+e(label+extra)+'</small></span>'+
   '<strong>'+e(multi?'分组对照':bandText(first))+'</strong>'+tag(different?'有分歧':multi?'多组':first.grade,first.grade==='中等'&&!multi?'':'warm')+I('down',15)+'</summary>'+
   (different?notice([differenceNote]):'')+
   rows.map(r=>'<div class="band-reason">'+(multi?'<b>'+e(r.method+'　'+bandText(r))+'</b>':'')+
     '<p><b>可信度'+e(r.grade)+'</b>　'+e(r.reason)+'</p><p>'+e(r.note)+'</p><code>'+e(r.formula)+'</code><div class="band-links">依据 '+r.refs.map(id=>bandSource(id,false)).join(' ')+'</div></div>').join('')+'</details>'
}
function referencePanel(){
 const {assumedPoles,hint}=out.reference,items=orderedBands()
 if(!requestRanges&&!items.length&&!assumedPoles)return ''
 const trial=assumedPoles?'<div class="range-trial"><label for="referencePole">假设极数</label>'+
   select('referencePole',[2,4,6,8].map(v=>[v,v+' 极']),assumedPoles,'试算极数')+'<span>只用于目录和手册，未写入铭牌。</span></div>':''
 return '<section class="card range-card" id="referenceRanges" tabindex="-1"><div class="row"><h2>'+I('stack',19)+'样本与经验推测'+(items.length?tag(items.length+' 项'):'')+'</h2>'+btn('grades','可信度说明','help','link')+'</div>'+
   trial+(items.length?'<p class="range-intro">仅供参考，不参与公式计算。点开可查样本、条件与误差。</p>'+
   items.slice(0,4).map(bandDetails).join('')+
   (items.length>4?'<details class="band-more" data-result="more_bands"><summary>其余 '+(items.length-4)+' 项推测 '+I('down',14)+'</summary>'+items.slice(4).map(bandDetails).join('')+'</details>':''):
   '<p class="range-intro">'+e(demoOnly?demoNote+'可通过实测数据缩小估算范围。':hint)+'</p>')+
   (requestRanges?btn('measure','查看补测建议','next','link'):'')+'</section>'
}
function focusReference(id){
 const el=id?$('ref_'+id):$('referenceRanges')
 if(!el)return
 if(id){
   el.open=true
   const more=el.closest('.band-more')
   if(more)more.open=true
 }
 const target=id?el.querySelector('summary'):el
 target.focus({preventScroll:true})
 el.scrollIntoView({block:'start',behavior:'smooth'})
}
function reportAnalysis(a,section){
 const p=advice.prefs
 section('补充测量优先级')
 a.push('目标　'+A.goalsFor(proj.kind,proj.rotor)[p.goal]+'　'+A.modes[p.mode]+'　允许至 '+A.levels[p.maxLevel]+'　试算保留原宽度 '+p.remain+'%')
 a.push('排序分 = 预设收益分 / 难度系数。模拟低、中、高位读数，按有效情景的区间宽度缩减率中位数比较。评分仅用于排序，试算不代表实测精度。',...advice.tips)
 if(Object.keys(p.overrides).length)a.push('自定义难度　'+Object.entries(p.overrides).map(([k,n])=>k+' '+A.levels[n]).join('，'))
 for(const [i,r] of advice.items.entries()){
   a.push('',''+(i+1)+'　'+titleOf(r.id)+' ['+r.id+']　'+A.levels[r.level]+'　'+r.benefit+' / '+r.factor+' ≈ '+r.score,'  '+why(r),'  '+r.how+'　'+r.note)
   for(const f of r.effects){
     a.push('  '+titleOf(f.id)+' '+valueText(f.id,f.before)+'　试算收窄 '+percent(f.gain))
     for(const t of f.tests)a.push('    假设 '+valueText(r.id,t.x)+'　→　'+valueText(f.id,t.y)+'　收窄 '+percent(t.gain))
   }
 }
 section('多变量联合约束')
 a.push(status3[joint.status]+'　传播 '+joint.iterations+' 轮　保留分支 '+joint.survivors+' / '+joint.boxes,...joint.issues,...joint.tips)
 if(joint.slotPairs?.length)a.push('保留配对　'+joint.slotPairs.map(p=>p.Q+' 槽 '+p.POLES+' 极').join('、'))
 for(const x of jointChanges())a.push(titleOf(x.id)+'　'+valueText(x.id,x.before)+'　→　'+jointValue(x))
 for(const t of joint.steps)a.push('  '+t.rule+'　'+t.formula+'　'+t.id+'　'+valueText(t.id,t.before)+' → '+valueText(t.id,t.after)+'　'+t.note)
 for(const z of joint.excluded||[])a.push('排除　'+Object.entries(z.limits).map(([k,v])=>k+' '+valueText(k,v)).join(' · ')+'　'+z.note)
 if(!plans.candidates.length&&['linear','axial'].includes(proj.kind))return
 section('内部结构候选')
 a.push(...plans.issues,...plans.summary,...plans.tips,...plans.distinguish.map(d=>d.reason))
 for(const c of plans.candidates){
   a.push('',c.id+'　'+c.title+'　'+c.grade+'　'+c.source,...c.assumptions)
   for(const t of c.fields)a.push('  '+titleOf(t.id)+' ['+t.id+']　'+valueText(t.id,t)+'　'+t.basis)
   a.push(...c.checks,...c.missing)
   if(refs[c.ref])a.push(refs[c.ref].title+'　'+(refs[c.ref].url||''))
 }
 for(const r of plans.rejected)a.push('排除 '+r.id+'　'+r.reason)
}

const classGrade=g=>({'冲突':'bad','较高':'good','中等':'med','有条件':'warm','参考':'violet','待核实':'warm'})[g]||''
const typeName=k=>({公式:'公式',校核:'校核',候选:'候选',界限:'界限',经验:'经验',样本:'样本'})[k]||k
function resultName(r){
 if(r.id==='N0'&&r.kind==='候选')return '理想空载转速'
 if(['SLOTPITCH','POLEPITCH'].includes(r.id)){
   const face=r.nodes.flatMap(n=>n.deps||[]).find(d=>d.id==='DI'||d.id==='DS')
   if(face)return titleOf(r.id)+(face.id==='DS'?'（定子外圆）':'（定子内圆）')
 }
 return titleOf(r.id)
}
function speedSources(r){
 return r?.id==='N0'?r.nodes.filter(n=>n.source==='候选'&&n.rule.startsWith('BLDC.KV')):[]
}
function speedComparison(o){
 const r=o.byId.N0,nodes=speedSources(r)
 if(!nodes.length||nodes.length===1&&r.kind==='候选')return ''
 const row=(label,value)=>'<div><span>'+e(label)+'</span><strong>'+e(value)+' <small>r/min</small></strong></div>'
 return '<section class="card speedcompare">'+h2('理想空载转速','pulse',btn('proof:N0','查看推导','stack','link'))+
   nodes.map(n=>row(titleOf(n.deps[1].id)+' · '+nodeVal(n.deps[1]),intervalText(n,'N0',1,true))).join('')+
   (r.known?row('录入的空载转速',intervalText(o.known.N0,'N0',1,true)):'')+
   '<p class="muted">按 Kv × 电压估算，忽略压降和损耗。带载转速另算。</p></section>'
}
const weights='TEM LN_FORCE LN_POWER LN_V IKT N0 ST_NCMD AX_SIG AX_AREA AX_RM TN POUT PDC T_MAX PN NN T NS_N IM_SN_RATED GAP POLES PP NS IM_S ETA DI DS DRI LSTACK DR Q'.split(' ')
function prioritize(r){const i=weights.indexOf(r.id);return r.conflict?-100:(i<0?100:i)}
function scenarioNote(t){
 return (t.path?t.source+'，'+t.path+'，轴功率上界':'最大轴功率')+'按 '+t.power+' W（'+t.time+'）计算'+(t.current?'，另受 '+t.current+' N·m 电磁上界限制':'')+'。固定上述条件比较转速，未验证转速可达性。'
}
function torquePanel(q,design=false){
 if(!q)return ''
 const combined=q.metrics.find(m=>m.key==='combined')
 const focus=combined||(q.metrics.length===1?q.metrics[0]:q.metrics.find(m=>m.key==='em'))
 const actions=design?tag('条件估算'):btn('aim:B_TMAX','查看所需参数','filter','link')
 const bounds=q.metrics.map(m=>'<div class="torque-bound '+(m===focus?'primary-bound':'')+'" data-torque="'+m.key+'">'+
   '<div class="torque-label">'+e(m.label)+' <small>'+e(m.time)+'</small></div>'+
   '<strong>'+e(m.value)+' <small>'+e(m.unit)+'</small></strong><p>'+e(m.note)+'</p></div>').join('')
 const checks=q.checks.map(c=>'<div class="check">'+badges(c.status)+'<span>'+e(c.text)+'</span></div>').join('')
 const table=q.cases.length?'<details data-result="torqueCases" class="torque-cases"><summary>不同转速下的轴转矩上界 · 试算'+I('down',15)+'</summary>'+
   '<div class="torque-row">'+q.cases.map(c=>'<div class="'+(c.selected?'active':'')+'"><span>'+e(c.rpm)+' r/min</span><b>'+e(c.value)+' N·m</b></div>').join('')+
   '</div><p>'+e(scenarioNote(q.scenario))+'</p></details>':''
 return '<section class="card torque">'+h2('最大转矩','pulse',actions)+bounds+checks+
   q.notes.map(note=>'<p class="muted">'+e(note)+'</p>').join('')+table+'</section>'
}
function limitPanel(s){
 if(!s?.active)return ''
 const declared=s.metrics.filter(m=>!m.label.endsWith('上界'))
 const calculated=s.metrics.filter(m=>m.label.endsWith('上界'))
 const failed=s.checks.some(c=>c.status==='违反')
 return '<section class="card limits">'+h2('厂家上限与工况核对','pulse',failed?tag('超出上限','bad'):tag('额定参数可留空'))+
   (declared.length?'<div class="limitvalues">'+declared.map(m=>'<div><span>'+e(m.label)+'</span><strong>'+e(m.value)+' <small>'+e(m.unit)+'</small></strong><small>'+e(m.note)+'</small></div>').join('')+'</div>':'')+
   (calculated.length?'<div class="measuregrid">'+metrics(calculated)+'</div>':'')+
   s.checks.map(c=>'<div class="check">'+badges(c.status)+'<span>'+e(c.text)+'</span></div>').join('')+
   s.notes.map(n=>'<p class="muted">'+e(n)+'</p>').join('')+'</section>'
}
function showHero(o){
 const goal=o.results.find(r=>r.id===proj.advice.goal&&r.kind==='公式'&&!r.conflict)
 const r=goal||[...o.results].filter(r=>!r.conflict).sort((a,b)=>prioritize(a)-prioritize(b))[0]
 const torque=o.limits?.torque
 const focus=torque?.metrics.find(m=>m.key==='combined')||(torque?.metrics.length===1?torque.metrics[0]:torque?.metrics.find(m=>m.key==='em'))
 if(focus&&!goal){
   const n=focus.key!=='em'&&torque.speed?' · '+torque.speed+' r/min':''
   const note=focus.time+n+(torque.checks.length?' · 请核对超限提示':' · 条件估算')
   return '<section class="hero"><div class="schematic">'+motorImage+'</div><div class="herocontent"><div class="herotop"><span class="live"></span>最大转矩 <span class="dot">/</span> '+e(machineName(proj.kind,proj.topology,proj.rotor))+'</div>'+
    '<div class="metric '+(focus.value.length>12?'smallvalue':focus.value.length>8?'intervalvalue':'')+'">'+e(focus.value)+' <span>N·m</span></div><p>'+e(focus.label)+'</p><div class="summaryline">'+e(note)+'</div></div></section>'
 }
 const item=orderedBands()[0]
 if(item&&(!r||['经验','样本'].includes(r.kind))&&!o.limits?.active){
   const row=item.rows[0]
   const label=item.rows.length===1?bandText(row):item.rows.length+' 组范围'
   return '<section class="hero"><div class="schematic">'+motorImage+'</div><div class="herocontent"><div class="herotop">参考范围 <span class="dot">/</span> '+e(titleOf(item.id))+'</div>'+
     '<div class="metric '+(label.length>15?'smallvalue':'intervalvalue')+'">'+e(label)+'</div><p>'+e(item.rows.length===1?row.method+'　·　可信度'+row.grade:'请分组查看适用条件')+'</p>'+
     '<div class="summaryline">'+(row.assumedPoles?'假设 '+row.assumedPoles+' 极 · ':'')+'仅供参考，未写入输入</div></div></section>'
 }
 const ref=r?.kind==='候选'&&speedSources(r)[0]
 const cap=!r&&o.limits?.active&&['BPMAX','BIMAX','BV_MAX'].find(id=>has(o.known,id))
 const t=r?resultName(r)+(ref?'（'+titleOf(ref.deps[1].id)+'）':''):cap?titleOf(cap)+'　·　厂家标注'+(cap==='BPMAX'||cap==='BIMAX'?'　·　'+(o.limits.metrics.find(m=>m.label===titleOf(cap))?.note||''):''):'等待补充已知量'
 const attention=o.conflicts.length>0||joint.status==="infeasible"
 const text=attention?'约束冲突':ref?intervalText(ref,'N0',1,true):r&&improved(r)?jointDisplay(improved(r)):r?resultText(r,false):cap?intervalText(o.known[cap],cap,1,true):'—'
 const unit=attention?'':r?val(r.id,0)[1]:cap?uOf(cap):''
 const mainTitle=attention?'请展开下方校核项查看分歧':r?t+'　·　'+(improved(r)?'联合约束':r.kind)+'　·　可信度'+r.grade:t
 const stats=cap?'<div class="summaryline">厂家上限 <b>'+['BV_MAX','BIMAX','BPMAX'].filter(k=>has(o.known,k)).length+'</b> 条件推算 <b>'+o.limits.metrics.filter(m=>m.label.endsWith('上界')).length+'</b></div>':null
 return '<section class="hero"><div class="schematic">'+motorImage+'</div><div class="herocontent"><div class="herotop"><span class="live"></span>'+(cap?'厂家规格':'实时推断')+' <span class="dot">/</span> '+e(machineName(proj.kind,proj.topology,proj.rotor))+'</div>'+
 '<div class="metric '+(text.length>16?'smallvalue':text.length>10?'intervalvalue':'')+'">'+e(text)+' <span>'+e(unit)+'</span></div><p>'+e(mainTitle)+'</p>'+(stats||'<div class="summaryline">结果 <b>'+o.results.length+'</b>多路径 <b>'+o.results.filter(r=>r.nodes.length>1).length+'</b>校核 <b>'+o.checks.length+'</b></div>')+'</div></section>'
}
function graph(r){
 const list=r.nodes
 if(list.length<2)return ''
 const min=Math.min(...list.map(n=>n.lo)),max=Math.max(...list.map(n=>n.hi))
 if(min===max||!Number.isFinite(max-min))return ''
 const pct=x=>Math.max(1,Math.min(99,1+98*(x-min)/(max-min)))
 return '<div class="bars">'+list.map((n,j)=>'<div class="bar"><span>'+e(n.source)+' '+(j+1)+'</span><div class="track"><i class="t'+e(n.source)+'" style="left:'+pct(n.lo)+'%;width:'+Math.max(.55,pct(n.hi)-pct(n.lo))+'%"></i></div><b>'+e(nodeVal(n))+'</b></div>').join('')+'</div>'
}
function fullProof(r){
 const sources=r.nodes.map((root,j)=>{
 const chain=steps(root)
 const rows=chain.map(({n,i,parent,meta,source})=>{
   const base=n.source==='输入'
   const data=(base?'':(n.formula?'<code>'+e(n.formula)+'</code>':'')+
    (parent?'<p class="sub">使用步骤 '+e(parent)+'</p>':''))+
    (n.note?'<p>'+e(n.note)+'</p>':'')+(meta?'<p class="sub">'+e(meta)+'</p>':'')+
    (source?'<div class="cite">'+link(source.url,source.caption)+'</div>':'')
   return '<div class="step"><span>'+i+'</span><div><div class="row"><b>'+e(nodeTitle(n))+' <small>'+e(n.id)+'</small></b><strong>'+e(nodeVal(n))+'</strong></div>'+data+'</div></div>'
 }).join('')
 return '<section class="branch"><div class="row"><h3>路径 '+(j+1)+'　'+e(root.source)+'</h3>'+tag(nodeVal(root),root.source==='公式'?'good':'')+'</div>'+rows+'</section>'
 }).join('')
 dialog(titleOf(r.id)+' · 完整推导','<div class="proof"><div class="row"><strong class="pvalue">'+e(resultText(r))+'</strong>'+tag('可信度 '+r.grade,classGrade(r.grade))+'</div><p>'+e(r.reason)+'</p>'+jointMark(r)+graph(r)+
 '<p class="sub">按依赖顺序显示每条路径。公式使用内部标准单位，效率和转差在公式中按小数代入。结果仅在所列前提成立时适用。</p>'+sources+'</div>',true)
}
function proofSummary(r,calcMode){
 return '<div class="inside">'+jointMark(r)+graph(r)+'<p>'+e(r.reason)+'</p>'+
 (!calcMode&&has(A.goalsFor(proj.kind,proj.rotor),r.id)&&!r.conflict&&r.lo!==r.hi?btn('aim:'+r.id,'查看怎样收窄该参数','filter','link'):'')+
 (r.nodes.length===1?'<code>'+e(r.nodes[0].formula)+'</code>':'')+
 '<div class="row"><div class="inline">'+unique(r.nodes.map(n=>n.source)).map(g=>tag(g)).join('')+'</div>'+btn('proof:'+r.id+(calcMode?':c':''),'完整推导','stack','link')+'</div></div>'
}
function resultRows(rows,cm=false){
 return '<div class="resultlist">'+[...rows].sort((a,b)=>prioritize(a)-prioritize(b)).map(r=>{
 const count=r.nodes.length
 return '<details data-result="'+r.id+'"><summary><span class="resname">'+e(resultName(r))+'<small>'+e(typeName(r.kind))+' · '+count+' 条路径'+(improved(r)?' · 已联合收紧':'')+(r.referenceDiff?' · 参考有差异':'')+'</small></span><strong>'+(r.kind==='候选'&&speedSources(r).length>1?speedSources(r).map(n=>'<span class="speedrow"><small>'+e(titleOf(n.deps[1].id))+'</small> '+e(intervalText(n,'N0',1,true))+'</span>').join(''):e(improved(r)?jointDisplay(improved(r)):resultText(r,false)))+' <small>'+e(r.conflict?'':val(r.id,0)[1])+'</small></strong>'+tag(r.grade,classGrade(r.grade))+I('down',14)+'</summary>'+proofSummary(r,cm)+'</details>'
 }).join('')+'</div>'
}
function banner(o){
 // The conflict panel already lists all affected variables and their proofs.
 return notice(o.issues.filter(t=>!o.conflicts.length||!t.includes('存在不相交的输入或公式区间')).slice(0,6))
}
const legend=()=>'<div class="row legend"><span>参数与路径</span><span>结果范围</span>'+btn('confidence','可信度','help','link')+'</div>'
function resultList(o,v,cm=false){
 let rows=cm?o.results:o.results.filter(r=>!['经验','样本'].includes(r.kind))
 if(!rows.length&&!o.checks.length&&o.limits?.active)return '<p class="muted checksummary">已按厂家上限单独核对。若有试验表，可填同一行的实测电压和电流计算输入功率。</p>'
 return (rows.length?legend()+resultRows(rows,cm):o.checks.length?'<p class="muted checksummary">已知量之间有可核对的关系。</p>':empty('当前条件未产生新的公式结果。请补充同一工况的已知量'+(demoOnly?'。':'，或查看结构与样本。')))+(cm&&o.checks.length?'<h3>输入校核</h3>'+resultRows(o.checks,true):'')
}
function dimensionView(){
 const hint={linear:'可补充完整型号、连续推力及气隙等参数。',axial:'请补充有效内外半径以试算盘面面积和等效作用半径。'}[proj.kind]||'可补充型号、额定功率和可观察尺寸。'
 return notice(est.issues)+(est.results.length?legend()+resultRows(est.results):empty('尚无适用的结构或参考数据。'+hint))+
 notice(est.summary,'blue')+notice(est.tips,'mutednote')
}
function confidence(){
 dialog('可信度怎样判断','<p>等级描述证据成立的条件，没有换算成概率。输入误差、仪表校准和样本代表性仍需核实。</p>'+
 [['较高','所用输入为确定值，公式前提成立且没有已发现的冲突。'],['中等','含范围输入。按端点传播得到保守边界，未假设区间内各值等概率。'],['有条件','来自候选极数等分支，或仅能确定物理上限。'],['参考','经验回归、经验公式、样本观测及依赖它们的推算。经验带无覆盖率保证。'],['待核实','依赖发生冲突的已知项，或有待解决的适用性提示。'],['冲突','输入与硬公式或多条硬路径没有交集。软件不会求平均或覆盖输入。']].map(([k,d])=>'<div class="check grade">'+tag(k,classGrade(k))+'<p>'+d+'</p></div>').join('')+
 '<p class="muted">共享输入、同族样本、同一本手册的回归不按独立证据计票。多个参考区间若不相连，将分别列出。极数等计数量只能使用其中合法的离散值。</p>')
}
function related(){
 return '<div class="row filters"><label>点值容差 '+select('tolerance',[0,2,5,10,20].map(n=>[n,n+'%']),proj.tolerance,'匹配容差')+'</label>'+
 ['transport','designData'].map((k,i)=>'<label><input type="checkbox" id="'+k+'" '+(proj[k]?'checked':'')+'> '+(i?'含论文设计':'含交通对照')+'</label>').join('')+'</div>'+
 notice(match.issues)+notice(match.summary,'blue')+match.matches.map(x=>{let s=samples[x.id]
 return '<div class="record"><div class="row"><b>'+e(s.object)+'</b>'+btn('sample:'+s.id,s.id,'eye','link')+'</div><div class="inline">'+tag(s.evidence)+'<span>'+e(s.type)+' · '+e(s.region)+'</span></div><p>'+e(x.matched.join(' · '))+'</p>'+(x.differences.length?'<p class="amber">'+e(x.differences.join(' · '))+'</p>':'')+'</div>'
 }).join('')+notice(match.tips,'mutednote')
}

function calculationData(){analyze()}
function designSolve(){
 const {known,invalid}=E.check(activeDesignValues(),'design',B.errors(proj.d,proj.dCells))
 if(Object.keys(invalid).length)return {metrics:[],issues:Object.entries(invalid).map(([id,t])=>designField(id).label+'　'+t),tips:['请修正标出的输入后再核算。'],plans:[],notes:[],invalid}
 return {invalid,...D.solve(manualProfile(proj.designKind),proj.sameWork?{...known,SAME_WORK:'yes'}:known,proj.designTopology,proj.designRotor)}
}
function updateEst(){
 const expanded=[...document.querySelectorAll('#answer details[open]')].map(x=>x.dataset.result)
 calculationData();invalidView('v',out.invalid)
 const guide=showInputs('v')
 $('numKnown').textContent=Object.keys(out.known).length+' 项输入'
 $('inputTabs').innerHTML=inputTabs()
 const rows=out.results.filter(r=>!['经验','样本'].includes(r.kind))
 let ups=out.tips?.length?out.tips:(proj.v.UN&&!proj.v.INOM&&['im3','im1'].includes(proj.kind)?['补充额定电流可求视在功率。若已有轴功率，还能约束效率和功率因数的乘积。']:demoOnly?[]:match.tips)
 const filters=demoOnly?'':'<div class="choices"><strong>推断依据</strong><span>公式</span>'+['experience','samples'].map((k,i)=>'<label><input type="checkbox" id="'+k+'" '+(proj[k]?'checked':'')+'>'+['经验','样本'][i]+'</label>').join('')+'</div>'
 const resultTabs=[['results','公式推算',rows.length],['dim',demoOnly?'结构推算':'结构与参考',est.results.length],['check','输入校核',out.checks.length]]
 if(!demoOnly)resultTabs.push(['samples','相似样本',match.matches.length])
 const torque=out.limits?.torque
 const panels=torque?.metrics.length?torquePanel(torque)+limitPanel(out.limits):limitPanel(out.limits)+torquePanel(torque)
 $('answer').innerHTML=showHero(out)+reviewPanel(guide,'v')+banner(out)+(joint.status==='infeasible'&&!out.conflicts.length?notice(joint.issues):'')+panels+speedComparison(out)+referencePanel()+insightPanel()+
 '<section class="card results">'+tabs('out',resultTabs,outTab)+
 filters+(outTab==='dim'?dimensionView():outTab==='samples'?related():outTab==='check'?(out.checks.length?legend()+resultRows(out.checks):empty('补充另一条能够推算已知量的路径，就可以对照校核。')):resultList(out,proj.v)+notice(ups?.slice(0,3),'blue'))+'</section>'
 for(const z of document.querySelectorAll('#answer details'))if(expanded.includes(z.dataset.result))z.open=true
}
function estimates(){
 $('page').innerHTML=heading(demoOnly?demoNote+'填入已知值或范围，查看公式结果和补测建议。':'选择机型并填入已知值。公式算不出的参数可查看同类样本与经验范围。',btn('examples','载入示例','stack')+btn('clearEst','清空','reload'))+
 '<div class="split"><div id="estInputs">'+estInputs()+'</div><div id="answer" aria-live="polite"></div></div>'
 updateEst()
}
function calculatorMenu(){
 let items=P.calculators.filter(c=>searchable([c.title,c.category,c.description,c.formula,...c.fields,...c.fields.map(titleOf)].join(' ')).includes(cquery.toLowerCase()))
 return unique(items.map(c=>c.category)).map(cat=>'<div class="category">'+e(cat)+'</div>'+items.filter(c=>c.category===cat).map(c=>'<button data-act="tool:'+e(c.id)+'" class="'+(c.id===proj.cid?'selected':'')+'">'+e(c.title)+I('next',15)+'</button>').join('')).join('')||empty('无匹配工具')
}
const searchBox=(id,h,v)=>'<div class="search">'+I('search')+'<input type="search" aria-label="'+e(h)+'" id="'+id+'" placeholder="'+e(h)+'" value="'+e(v)+'"></div>'
function calculators(){
 const c=calc[proj.cid]
 $('page').innerHTML=heading('可反算的关系会自动识别未知量。计算器与估算区分开保存输入。',tag(P.calculators.length+' 个计算器'))+
 '<div class="calc-layout"><section class="card menu">'+searchBox('csearch','搜索公式或参数',cquery)+'<div id="tools">'+calculatorMenu()+'</div></section>'+
 '<div><section class="card toolcard">'+h2(c.title,'calc',btn('calcDemo','填入示例','stack','link'))+'<p class="muted">'+e(c.description)+'</p><code>'+e(c.formula)+'</code>'+inputMode('c')+grid(c.fields,'c')+
 '<div class="tools inputfoot">'+btn('fromEst','从预估区选取','arrow')+btn('clearCalc','清空','reload')+'</div>'+(c.note?'<p class="muted">'+e(c.note.replace("效率与功率因数填小数","效率按所选单位输入，功率因数填小数"))+'</p>':'')+'</section><section class="card results" id="calcOut" aria-live="polite"></section></div></div>'
 updateCalc()
}
function updateCalc(){let v=getArea('c');cart=E.calculate(proj.cid,v);invalidView('c',cart.invalid)
 $('calcOut').innerHTML=h2('计算结果','pulse',btn('toEst','选取到预估区','arrow','link'))+reviewPanel(showInputs('c'),'c')+banner(cart)+resultList(cart,v,true)+notice(cart.tips,'blue')}
const badges=s=>tag(s,s==='违反'?'bad':s==='通过'?'good':s==='有条件'?'warm':'')
function metrics(a){return a.map(x=>'<div class="measure"><span>'+e(x.label)+'</span><strong>'+e(x.value)+' <small>'+e(x.unit)+'</small></strong>'+(x.note?'<p>'+e(x.note)+'</p>':'')+'</div>').join('')}
const W=MMWindingDesign,WS=MMWireSizes,SF=MMSlotFill
const slotView=MMSlotView.create({e,btn,h2,tag,grid,notice,num,wireName})
const presets={
 tooth:{label:'12 槽 14 极',v:{Q:12,POLES:14,M:3,LAYERS:2,PITCH:1,BRANCH:2,NC:10,CONN:'Y',WIRE_FORM:'round',NWIRE:2,DWIRE:.5,IL:10,RLL:.2}},
 short:{label:'12 槽 10 极',v:{Q:12,POLES:10,M:3,LAYERS:1,PITCH:1,BRANCH:1,NC:12,CONN:'Δ',NWIRE:2,WIRE_FORM:'round',DWIRE:.6}},
 distributed:{label:'36 槽 4 极',v:{Q:36,POLES:4,M:3,LAYERS:2,PITCH:9,BRANCH:2,NC:10,CONN:'Y',WIRE_FORM:'rect',NWIRE:1,WIRE_W:4,WIRE_H:1.6,WIRE_R:.5}}
}
const coilKeys=()=>[...W.entries(manualProfile(proj.designKind)).map(f=>f.id),...designFields().filter(f=>f.group==='绕组设置').map(f=>f.id)]
function windingPreset(id){
 const x=presets[id]
 if(!x||!W.ring(manualProfile(proj.designKind)))return
 const apply=()=>{
   for(const k of coilKeys())delete proj.d[k]
   Object.assign(proj.d,x.v)
   proj.dWire=''
   for(const k of coilKeys())delete proj.units['d'+k]
   markEdited('d');proj.designExample=true;wmode=true;render()
 }
 if(coilKeys().some(k=>notEmpty(proj.d[k])))ask('载入绕组示例','将替换当前机型的绕组参数和总极数。保留负载、驱动与结构尺寸。',apply)
 else apply()
}
function wireSelected(){
 const v=proj.d,r=WS.rows.find(row=>row.key===proj.dWire)
 if(!r)return null
 if(v.WIRE_FORM==='rect'?r.w===v.WIRE_W&&r.h===v.WIRE_H&&r.r===v.WIRE_R&&r.w:r.d===v.DWIRE&&r.d)return r
 return null
}
function wireName(r){
 return WS.series.find(s=>s.id===r.series).label+' · '+r.label
}
function designActive(id,inferred){
 return W.active(proj.d.WIRE_FORM,id)&&SF.active(inferred?{...inferred,...proj.d}:proj.d,id)
}
function syncWire(){
 const box=$('windingFields')
 if(!box)return
 for(const el of document.querySelectorAll('#windingFields [data-slot],#slotFields [data-slot]'))el.hidden=!designActive(el.dataset.slot.slice(2),solution.inferred)
 const r=wireSelected()
 for(const status of [$('wireStatus'),$('slotWireStatus')])if(status)status.textContent=r?wireName(r):'裸铜尺寸 · 不含漆膜'
}
function activeDesignValues(){
 return Object.fromEntries(Object.entries(proj.d).filter(([id])=>designActive(id)))
}
function picker(){
 const current=wireSelected(),series=current?.series||(proj.d.WIRE_FORM==='rect'?'gbFlat':'gb20')
 const v=proj.d,turned=v.WIRE_FORM==='rect'
 const area=turned?v.WIRE_W*v.WIRE_H-(4-Math.PI)*v.WIRE_R**2:Math.PI*v.DWIRE**2/4
 const target=(v.ACOND||solution.inferred?.ACOND)/(v.NWIRE||solution.inferred?.NWIRE)||area
 dialog('绕组铜线规格库','<div class="wire-filter"><label>线规系列'+select('wireSeries',WS.series.map(s=>[s.id,s.label]),series,'线规系列')+'</label>'+
   '<label>查找尺寸或线号<input id="wireSearch" type="search" placeholder="如 0.8、20 或 4×1.6"></label>'+
   '<label>按单股面积就近排序<input type="number" min="0" step="any" id="wireTarget" placeholder="mm²" value="'+(Number.isFinite(target)&&target>0?num(target):'')+'"></label></div>'+
   '<p id="wireNote"></p><div id="wireRows"></div><p class="muted wire-caveat">仅写入所选裸铜尺寸，已有股数保留。到“槽满率与选线”填写漆膜与槽绝缘厚度，核算排布。</p>',true)
 drawWires()
}
function drawWires(){
 const s=WS.series.find(s=>s.id===$('wireSeries').value)
 const norm=v=>String(v).toLowerCase().replace(/[\sφø]/g,'').replace(/[x*]/g,'×')
 const q=norm($('wireSearch').value),t=Number($('wireTarget').value),flat=s.form==='rect'
 const rows=WS.rows.filter(r=>r.series===s.id&&norm([r.label,r.d,flat?r.w+'×'+r.h:''].join(' ')).includes(q))
 if(t>0)rows.sort((a,b)=>Math.abs(a.area-t)-Math.abs(b.area-t))
 $('wireNote').innerHTML=tag(rows.length+' 项')+' '+e(s.note)+' '+link(s.url,'规格依据')
 $('wireRows').innerHTML=rows.length?'<div class="wire-row"><span>'+(flat?'宽 × 厚':'规格')+'</span><span>'+(flat?'圆角 mm':'直径 mm')+'</span><span>单股 mm²</span><span></span></div>'+
   rows.map(r=>'<button type="button" class="wire-row" data-act="wirePick:'+r.key+'"><b>'+e(r.label)+'</b><span>'+num(flat?r.r:r.d)+'</span><span>'+num(r.area)+'</span><strong>选用</strong></button>').join(''):empty('没有匹配的规格，可调整搜索或手动填写。')
 $('wireRows').scrollTop=0
}
function pickWire(key){
 const r=WS.rows.find(x=>x.key===key)
 if(!r)return
 const rect=r.w!=null
 Object.assign(proj.d,SF.sizeOverrides(r))
 for(const k of rect?['WIRE_W','WIRE_H','WIRE_R']:['DWIRE'])delete proj.units['d'+k]
 proj.dWire=r.key
 markEdited('d');close();render()
 if(wmode==='slot')$('solution').scrollIntoView({block:'start'})
 else $('wireStatus')?.scrollIntoView({block:'center'})
}
function windingFields(form){
 const k=proj.designKind,ring=W.ring(manualProfile(k)),ids=coilKeys().filter(id=>wmode!=='slot'||!slotView.shared.includes(id))
 const intro=ring?'<div class="w-presets"><b>绕组示例</b>'+Object.entries(presets).map(([id,x])=>btn('windingPreset:'+id,x.label)).join('')+'</div><p class="muted formhelp">输入槽数、总极数即可试排三相绕组。小写字母表示反绕。</p>':''
 const groups=unique(ids.map(id=>W.catalog[id]?.group||'绕组设置'))
 const html=groups.map(g=>{
   const wire=g==='导线与并绕',electrical=g==='线相换算与铜耗'
   let keys=ids.filter(id=>(W.catalog[id]?.group||'绕组设置')===g)
   if(!wmode)keys=keys.filter(id=>id!=='POLES'||form.find(f=>f.id===id)?.group===g)
   if(!keys.length)return ''
   const text=electrical?'按同一工况的有效值填写。不得用母线电流代替相电流。':g==='线圈与支路'?'按各线圈等匝、各支路均流估算。并绕股数在下方单独填写。':''
   return '<div class="w-group"><div class="row"><h3>'+e(g==='绕组设置'?'相电阻与电感':g)+'</h3>'+(wire?btn('wireLibrary','铜线规格库','book','link'):'')+'</div>'+
    (wire?'<p id="wireStatus"></p>':'')+(text?'<p>'+e(text)+'</p>':'')+grid(keys,'d')+'</div>'
 }).join('')
 return '<div id="windingFields" '+(wmode===true?'':'hidden')+'>'+intro+html+'</div>'
}
function trialText(w){
 return Object.entries(w.assumptions).map(([id,n])=>({M:n+' 相',LAYERS:n===1?'单层':'双层',PITCH:'跨 '+n+' 槽距'})[id]).join('、')
}
function windingResult(s){
 const w=s.winding
 if(!w||s.issues.length)return !s.issues.length&&wmode?'<section class="card w-new">'+h2('绕组计算','pulse')+'<p>'+(W.ring(manualProfile(proj.designKind))?'填写定子槽数与总极数，或选一组绕组示例查看排布。':'按机型填写已有绕组参数。')+'也可以先从铜线规格库选线，输入并绕股数计算总截面积。</p>'+btn('wireLibrary','打开铜线规格库','book')+'</section>':''
 const lines=Object.entries(w.inferred)
 const trial=trialText(w)
 const layout=w.layout?.ok?MMWindingView.html(w.layout,w.params):''
 const data=lines.map(([k,x])=>'<div><span>'+e(designField(k).label)+'</span><b>'+printVal(k,x)+'</b></div>').join('')
 const summary=data?'<section class="card w-math">'+h2('绕组参数换算','pulse',tag(lines.length+' 项'))+'<div class="w-stats">'+data+'</div>'+
 '<details data-winding-part="proof"><summary>查看计算关系'+I('down',14)+'</summary>'+unique(Object.values(w.proofs)).map(t=>'<p>'+e(t)+'</p>').join('')+'</details></section>':''
 const trialBox=trial?'<div class="card w-trial"><span>试排暂按'+e(trial)+'，未写入设计。</span>'+btn('adoptWinding','采用试排参数',null,'link')+'</div>':''
 const slot=s.slot,fill=slot?.current
 const status=fill?'裸铜 '+num(+fill.electrical.toFixed(2))+'% · 机械 '+num(+fill.mechanical.toFixed(2))+'% · '+(fill.ok?'试排通过':'待调整'):slot?.preview?'已有推荐规格':'请核对槽型及绝缘输入'
 const link=slot?'<section class="card">'+h2('槽满率','pulse',btn('designSlot','查看选线','next','link'))+'<p>'+e(status)+'</p></section>':''
 return notice(w.notes,'blue')+trialBox+layout+link+summary
}
function windingReport(s,a,section){
 const w=s.winding,r=wireSelected()
 if(r)a.push('导线规格　'+wireName(r)+'，标称裸铜尺寸')
 if(!w||s.issues.length)return
 section('绕组参数换算')
 for(const [k,x] of Object.entries(w.inferred))a.push(designField(k).label+'　'+valueText(k,x)+'　'+w.proofs[k])
 a.push(...w.notes)
 const l=w.layout
 if(!l?.ok)return
 section('绕组排布')
 const trial=trialText(w)
 if(trial)a.push('试排假设　'+trial)
 a.push(l.Q+' 槽 '+l.POLES+' 极　'+l.M+' 相　'+l.LAYERS+' 层　跨距 '+l.PITCH+' 槽距',
   '起始边序列　'+l.sequence+'　大写正绕，小写反绕，- 为单层回边槽。',
   '基波绕组系数 '+num(l.kw)+'　节距系数 '+num(l.kp)+'　分布系数 '+num(l.kd),
   '可选并联支路　'+l.parallel.join('、')+'　各次谐波系数　'+l.harmonics.map(h=>h.order+'次 '+num(h.kw)).join('，'))
 for(const [ph,groups] of Object.entries(l.branches))groups.forEach((g,i)=>a.push(ph+' 相'+(w.params.BRANCH?'第 '+(i+1)+' 支路':'（支路未指定）')+'　'+g.map(c=>c.sign===1?c.start+'→'+c.end:c.end+'→'+c.start).join('，')))
 a.push('按等匝、等槽距的对称三相绕组试算。须另核支路均流、端部空间、绝缘、温升及实际接线。')
}
function savedInputs(){
 return designFields().filter(f=>notEmpty(proj.d[f.id])).map(f=>{
   const v=proj.d[f.id],text=f.choices?.find(([key])=>key===v)?.[1]??intervalText(v,f.id)
   return [f.label,(text+' '+(f.unit||'')).trim()]
 })
}
function unavailableDesign(){
 // Never replace an old motor or run a different solver on its saved inputs.
 const rows=savedInputs()
 solution=null
 $('page').innerHTML=designHeading()+designDrafts()+'<div class="split design legacy-design">'+
   '<section class="card inputs">'+h2('设计需求','design')+machinePicker(true)+
   '<div id="design-unavailable" role="status"><b>'+e(machineName(proj.designKind,proj.designTopology,proj.designRotor))+'</b>'+
   '<p>'+unavailableMessage+'</p><p>'+(launch.available(proj.designKind)?'请选择内转子或其他已开放机型。':'请选择已开放的机型开始设计。')+'</p></div></section>'+
   '<section class="card">'+h2('原始设计参数','file',tag('只读'))+
   (rows.length?'<dl>'+rows.map(([label,value])=>'<div><dt>'+e(label)+'</dt><dd>'+e(value)+'</dd></div>').join('')+'</dl>':
   '<p class="muted">该项目没有已填写的设计参数。</p>')+'</section></div>'
}
function designPage(){
 if(!designAvailable())return unavailableDesign()
 const kind=proj.designKind,df=designFields(),keys=coilKeys()
 const slot=wmode==='slot'
 const work=df.filter(f=>f.group!=='槽满率与选线'&&(!keys.includes(f.id)||(!wmode&&f.id==='POLES'&&f.group!==W.catalog.POLES.group)))
 const groups=unique(work.map(x=>x.group))
 if(kind==='bldc')groups.sort((a,b)=>launch.priority(a)-launch.priority(b))
 const description={
   pmsm:'填写工作点和母线电压，核对直驱与减速需求。永磁方案按直驱工况生成。',
   bldc:'先填写轴端工作点和带载母线电压，再生成无刷直流电机方案。',
   im3:'填入轴功率、线电压、基频和总极数，生成鼠笼式异步电机方案。',
   synrm:'填入轴功率、线电压、基频和总极数，生成同步磁阻电机方案。'
 }[kind]
 $('page').innerHTML=heading(slot?'按含漆尺寸试排单槽导线，比较圆线和扁线。更换规格会同步更新绕组设置。':wmode?'按已知数据反算匝数、导线和电流。三相圆周绕组可查看分相、绕向与谐波。':description,slot?btn('wireLibrary','铜线规格库','book')+btn('resetSlot','清空槽型','reload'):wmode?btn('wireLibrary','铜线规格库','book')+btn('resetCoils','清空绕组','reload'):'')+
 '<div class="split design'+(wmode?' winding-mode':'')+'"><section class="card inputs">'+h2('设计需求','design',
   wmode?tag(kind==='pmsm'?'负载轴':'直驱初选'):
   '<div class="form-actions">'+btn('designDemo','填入示例','pen','link')+btn('clearDesign','重置','reload','link')+'</div>')+
 machinePicker(true)+'<div class="tabs design-tabs"><button data-act="designWork" class="'+(wmode?'':'active')+'">工作点与约束</button><button data-act="designWinding" class="'+(wmode===true?'active':'')+'">绕组设置</button><button data-act="designSlot" class="'+(slot?'active':'')+'">槽满率与选线</button></div>'+inputMode('d')+
 (['pmsm','bldc'].includes(kind)?'<div class="pm-open"><div id="pm-link"></div><label><input type="checkbox" id="sameWork" '+(proj.sameWork?'checked':'')+'>确认绕组铜耗与连续设计点属同一工况</label></div>':'')+
 '<div id="workFields" '+(wmode?'hidden':'')+'>'+'<p class="muted formhelp">'+(proj.pmReview?.input?'复核时可改工作点、绕组和槽型，带回永磁方案后重新计算。':proj.designExample?'示例参数仅供试算，可直接修改。':kind==='pmsm'?'传动和切向应力已填入演示假设，可修改或删除。':'各机型分别保存输入。未知项可留空。')+'</p>'+
 groups.map((g,i)=>{
   const keys=work.filter(f=>f.group===g).map(x=>x.id),gap=keys.includes('GAP')
   return '<details class="dg" '+(kind!=='pmsm'||[0,2].includes(i)||gap?'open':'')+'><summary>'+e(g)+I('down',15)+'</summary>'+(gap?gapGuide(proj.designRotor):'')+grid(keys,'d')+'</details>'
 }).join('')+'</div>'+windingFields(df)+slotView.inputs(df,slot)+'</section><div id="solution" aria-live="polite"></div></div>'
 updateDesign()
}
function updateDesign(){
 if($('pm-link'))updateReviewPanel()
 const open=!!document.querySelector('#solution .torque-cases[open]')
 const parts=[...document.querySelectorAll('#solution [data-winding-part][open]')].map(el=>el.dataset.windingPart)
 solution=designSolve();syncWire();invalidView('d',solution.invalid);showInputs('d')
 if(wmode==='slot'){
   const slot=solution.slot
   $('solution').innerHTML=solution.issues.length?notice(solution.issues)+notice(['请在相应页签修正冲突后再校核槽满率。'],'blue'):notice((slot?.checks||[]).filter(c=>c.status==='违反').map(c=>c.text))+slotView.html(slot,wireSelected())
   for(const el of document.querySelectorAll('#solution [data-winding-part]'))el.open=parts.includes(el.dataset.windingPart)
   return
 }
 const r=launch.route(proj.designKind,proj.designRotor)
 const defaults=D.defaults(manualProfile(proj.designKind))
 if(!wmode&&r&&!solution.issues.length&&!Object.entries(proj.d).some(([k,v])=>filled(v)&&v!==defaults[k])){
   $('solution').innerHTML=launch.preview(r.sample,btn)+
     '<section class="card design-guide">'+h2('设计步骤','design')+'<ol><li>选择电机类型和转子位置。</li><li>'+
     (r.page==='pm'?'填写连续转速、功率或转矩，补充带载母线电压。':'填写轴端功率、线电压、基频、总极数和电流限值。')+
     '</li><li>点击生成方案，核对参数后比较候选截面。</li></ol></section>'
   return
 }
 const review=solution.conflicts?.length?'<div class="input-review over"><b>过约束 · 请核对输入</b>'+solution.conflicts.map(t=>'<p>'+e(t)+'</p>').join('')+'</div>':
   solution.redundant?.length&&!solution.issues.length?'<div class="input-review agree"><b>输入冗余 · 已交叉核对</b>'+solution.redundant.map(t=>'<p>'+e(t)+'</p>').join('')+'</div>':''
 $('solution').innerHTML=review+notice(solution.issues.filter(t=>!solution.conflicts?.includes(t)))+(wmode?windingResult(solution):'')+torquePanel(solution.torque,true)+
 '<section class="card">'+h2('需求换算','pulse',proj.designRotor?tag(H.rotors[proj.designRotor]):'')+(solution.metrics.length?'<div class="measuregrid">'+metrics(solution.metrics)+'</div>':'')+notice(solution.tips,'blue')+'</section>'+
 (solution.plans.length?'<div class="plans">'+solution.plans.map((p,i)=>'<section class="card plan">'+h2(p.title,null,badges(p.status))+'<p class="muted">'+e(p.subtitle)+'</p>'+metrics(p.metrics)+
 (p.options.length?'<h3>'+(proj.designKind==='pmsm'?'槽极与绕组候选':'初选说明')+'</h3>'+p.options.map(t=>'<p class="option">'+e(t)+'</p>').join(''):'')+'<h3>约束核对</h3>'+p.checks.map(x=>'<div class="check">'+badges(x.status)+'<span>'+e(x.text)+'</span></div>').join('')+'</section>').join('')+'</div>':empty(proj.designKind==='bldc'?'填 Kv 和任一电压即可估算理想空载转速。也可单独填写空载试验或相绕组数据。':proj.designKind==='linear'?'填入推力和速度，或补充质量、加速度及阻力。':'补充连续转速与转矩、功率中的两项，或单独填写已知约束。'))+
 notice(solution.notes,'mutednote')+(wmode?'':windingResult(solution))
 for(const sub of document.querySelectorAll('#solution [data-winding-part]'))sub.open=parts.includes(sub.dataset.windingPart)
 if(open)document.querySelector('#solution .torque-cases')?.setAttribute('open','')
}


const guides=[...exp.design,...exp.stats,...exp.fits],expIndex=index(guides)
const libMap={params:dict.parameters,samples:db.samples,guides}
function library(){
 const libraryTabs=[['params','参数字典',dict.parameters.length],['materials','材料库',MMPMGradeDB.grades.length+MMPMMagnetDB.grades.length+MMModelica.records.length+MMExperiments.records.length]]
 if(lib==='materials'){
   $('page').innerHTML=heading('选择公开材料、查看实验数据、查询国产牌号或管理本机私有材料。')+
     '<section class="card lib">'+tabs('lib',libraryTabs,lib)+'<div id="material-book" translate="no"></div></section>'
   MMMaterialBook.mount($('material-book'),{saveFile,modelInfo:(which='steelModel')=>showLicenses(which),
     pmInput:proj.pm?.data?()=>copy(proj.pm.data):null,
     preview:proj.pm?.data?pair=>{go('pm');previewMaterial(pair)}:null})
   return
 }
 if(!demoOnly)libraryTabs.push(['samples','结构样本',db.samples.length],['guides','经验与统计',guides.length])
 $('page').innerHTML=heading(demoOnly?demoNote+'可查询内置参数的名称、代号、单位和含义。':'查询统一参数、设计经验和实物资料。来源、适用条件和公式可逐项展开。资料库原始记录和文献保留来源语言。')+
 '<section class="card lib">'+tabs('lib',libraryTabs,lib)+
 '<div class="tools">'+searchBox('bquery','搜索名称、代号、型号或关键词',bquery)+select('catFilter',[['','全部分类'],...unique(libMap[lib].map(groupFor))],catFilter,'分类')+'</div><div id="catalog"></div></section>'
 drawLib()
}
function groupFor(x){return lib==='params'?x.group:lib==='samples'?x.category:x.kind}
function drawLib(){
 let a=libMap[lib].filter(x=>!catFilter||groupFor(x)===catFilter).filter(x=>bquery.toLowerCase().trim().split(/\s+/).every(q=>searchable(JSON.stringify(x)).includes(q)))
 $('catalog').innerHTML='<p class="muted">找到 '+a.length+' 条记录</p>'+a.slice(0,limit).map(x=>{
 let [act,t,sub,cat]=lib==='params'?['ref',x.name,x.meaning,x.unit]:lib==='samples'?['sample',x.object,x.region+' · '+x.type+' · '+x.cooling,x.evidence]:['guide',x.name,x.machine+' · '+x.power+' · '+x.speed+' · '+x.cooling,x.kind]
 return '<button class="catalogRow" data-act="'+act+':'+e(x.id)+'"><b>'+e(x.id)+'</b><span>'+e(t)+'<small>'+e(sub)+'</small></span>'+tag(cat)+I('next')+'</button>'
 }).join('')+(a.length>limit?btn('more','继续显示','down','full'):'')
}
function showReference(k){
 let x=dic[k];if(!x)return
 let r=dict.rules.filter(z=>z.target===k),links=dict.references.filter(z=>z.group===x.group)
 dialog(x.name,'<div class="inline">'+tag(k)+tag(x.unit)+e(x.machine)+'</div><p>'+e(x.meaning)+'</p>'+
 (r.length?'<h3>字典中的推导路径</h3>'+r.map(z=>'<div class="record">'+tag(z.method)+'　<span translate="no">'+e(z.detail)+'</span><p>'+e(z.inputs.join(' · '))+'</p></div>').join(''):'')+
 links.map(z=>'<p>'+link(z.url,z.title)+'</p>').join('')+'<p class="muted">字典展示关系说明。可自动求解的项目见当前计算器与预估结果。</p>')
}
function showSample(k){
 let s=samples[k],r=refs[s.source]
 dialog(s.object,'<div class="inline">'+tag(s.evidence)+tag(s.group)+e(s.type)+'</div><p translate="no">'+e(s.condition)+'</p><p>冷却　<span translate="no">'+e(s.coolingDetail)+'</span></p><div translate="no">'+notice([s.note],'blue')+'</div>'+
 '<p>'+link(r.url,s.source+' · '+r.title)+'</p><p class="muted">'+e(r.region+' · '+r.year+' · '+s.locator)+'</p>'+
 '<div class="record">'+Object.entries(s.params).map(([key,x])=>'<div class="row line"><span>'+e(db.mapping[key].name)+'　<small>'+e(key)+'</small></span><b>'+printVal(key,x,db.mapping[key].unit)+'</b></div>').join('')+'</div>',true)
}
function showGuide(k){
 let x=expIndex[k],r=er[x.source]
 dialog(x.name,'<div class="inline">'+tag(x.kind)+tag(x.id)+e(x.machine)+'</div><p>'+e([x.power,x.speed,x.cooling].join(' · '))+'</p>'+
 (x.lo!=null||x.hi!=null?'<h3>'+e((x.lo??'—')+' – '+(x.hi??'—')+' '+x.unit)+'</h3>':'')+
 (x.p50!=null?'<p>'+e('P10 / P50 / P90　'+[x.p10,x.p50,x.p90].join(' / ')+' '+x.unit)+'</p>':'')+'<code translate="no">'+e(x.formula)+'</code><p translate="no">'+e(x.condition)+'</p><p translate="no">'+e(x.locator)+'</p>'+(r?link(r.url,r.title):e(x.source)))
}
function projectSummary(p){
 const target=projectPage(p)
 if(target==='pm'&&p.pm?.data){
   const d=p.pm.data
   return [designModes.pm,d.control==='six'?'BLDC':'PMSM',d.rotor==='outer'?'外转子':'内转子'].join(' · ')
 }
 if(target==='ac')return p.ac?.mode==='synrm'?'同步磁阻电机':'鼠笼式异步电机'
 if(target==='design')return designModes.design+' · '+machineName(p.designKind,p.designTopology,p.designRotor)
 if(target==='calc')return pages.calc+' · '+(calc[p.cid]?.title||'')
 return machineName(p.kind,p.topology,p.rotor)+' · '+Object.keys(p.v).length+' 项已知量'
}
function folder(){
 let a=projects()
 $('page').innerHTML=heading('项目保存在本机。切换版本或设备前，请先导出 JSON 备份。',btn('import','导入项目','upload')+btn('new','新建项目','plus','primary'))+'<div class="card">'+h2('已保存','folder',tag(a.length+' 个项目'))+
 (a.length?a.map(x=>'<div class="row record"><div><b translate="no">'+e(x.name)+'</b><p>'+e(projectSummary(x))+' · '+new Date(x.time).toLocaleString('zh-CN')+'</p></div><div class="tools">'+btn('load:'+x.id,'打开','folder')+only('del:'+x.id,'删除这个项目','trash')+'</div></div>').join(''):empty('还没有保存的项目。点击顶部“保存项目”即可建立第一个项目。'))+'</div>'
}
// Exchange explicit design snapshots, retaining one recovery point in each direction.
const pmReviews=new WeakMap()
function pmSource(){
 const input=proj.pmReview?.input
 if(!input)return null
 if(!pmReviews.has(input))pmReviews.set(input,MMPMReuse.resolve(input,proj.designKind))
 return pmReviews.get(input)
}
function pmTitle(a){
 const g=a.g,slot=MMPMDesign.choices.slotShape.find(t=>t[0]===g.slotShape)[1]
 return H.rotors[g.rotor]+' '+(a.control==='foc'?'PMSM':'BLDC')+' · '+g.Q+' 槽 '+g.poles+' 极 · '+slot+' · '+a.turns+' 匝'
}
function pmOriginText(){
 const ref=pmSource()
 if(!ref)return '未能复原带入的方案，请重新核对手动输入。'
 return '复核来源　'+pmTitle(ref.a)+'。'+(proj.pmReview.expired?'原工作点初算数据已失效，需带回永磁方案复算。':ref.notes.join(''))
}
function exchangeDialog(title,headline,notes,action,apply){
 pending=apply
 dialog(title,'<div class="pm-exchange"><b>'+e(headline)+'</b>'+notes.map(t=>'<p>'+e(t)+'</p>').join('')+'</div>'+
   '<div class="actions">'+btn('close','取消')+btn('confirm',action,'check','primary')+'</div>')
}
function sendToManual(x,a){
 const next=MMPMTransfer.toDesign(x,a),input=MMPMReuse.fixedInput(proj.pm.data,a)
 const old=proj.designKind===next.kind?proj:proj.designs[next.kind]
 const prior=old?.pmReview?.prior
 const notes=['将带入工作点、气隙、绕组、槽型与绝缘。槽身高度已从总槽深扣除 0.8 mm 槽口颈深。',...next.notes,
   prior?'将替换该机型当前复核稿。最初的手动稿仍可恢复。':'将替换该机型手动页的当前输入，可用“恢复手动原稿”找回。其他机型保持不变。']
 exchangeDialog('带入手动设计',pmTitle(a),notes,'带入手动复核',()=>{
   switchDesign(next.kind)
   const backup=prior||readDesign(next.kind,proj,false)
   Object.assign(proj,emptyDesign(next.kind),{
     designLocked:true,designRotor:next.rotor,d:next.d,pmReview:{input,prior:backup,expired:false}
   })
   wmode=false
   go('design')
   toast('已带入选中方案，可在三个页签中复核')
 })
}
function viewPmOrigin(){
 const ref=pmSource()
 if(!ref)return
 dialog('复核来源','<div class="pm-exchange"><b>'+e(pmTitle(ref.a))+'</b>'+
   '<p>下图保留送来复核时的尺寸。修改后的截面在带回永磁方案时重新生成。</p>'+
   '<div class="pm-zoom">'+MMSection.svg(ref.a.g)+'</div>'+ref.notes.map(t=>'<p>'+e(t)+'</p>').join('')+'</div>')
}
function updateReviewPanel(){
 const link=proj.pmReview,ref=pmSource()
 if(ref&&!link.expired){
   const removed=MMPMReuse.invalidated(ref,proj.designRotor,proj.d)
   if(removed.length){
     link.expired=true
     proj.sameWork=false
     $('sameWork').checked=false
     for(const id of removed){
       delete proj.d[id]
       const box=document.querySelector('[data-slot="d_'+id+'"]')
       if(box)box.outerHTML=field(id,'d')
     }
   }
 }
 const detail=ref?'<div class="pm-context">'+btn('pmOrigin','查看来源截面','eye','link')+
   '<p>'+e(pmTitle(ref.a))+'</p><p>'+(link.expired?'工况或绕组已改动。已移除沿用的初算值，请带回方案复算。':
   '标有“初算”的数值来自所选方案，修改工况或绕组会清除未改动的估值。')+'</p></div>':''
 $('pm-link').innerHTML=detail+(link?.prior?btn('pmRecover','恢复手动原稿',null,'link'):'')
 for(const id of MMPMReuse.estimates){
   const label=document.querySelector('[data-slot="d_'+id+'"] .fieldtop label')
   if(!label)continue
   label.querySelector('.pm-est')?.remove()
   if(ref&&!link.expired&&Number.isFinite(ref.d[id])&&proj.d[id]===ref.d[id])
     label.insertAdjacentHTML('beforeend','<small class="pm-est">初算</small>')
 }
}
function restoreManual(){
 const prior=proj.pmReview?.prior
 if(!prior)return
 ask('恢复手动原稿','将恢复本机型第一次带入前的手动参数，替换本次复核修改。永磁方案保持不变。',()=>{
   Object.assign(proj,prior,{pmReview:null,designLocked:true})
   wmode=false;render()
 })
}
function restorePmDraft(){
 if(!proj.pmBefore)return
 ask('恢复带入前草稿','恢复上一份永磁方案和对照，保留当前设计参数。',()=>{
   proj.pm=proj.pmBefore;delete proj.pmBefore;render()
 })
}
function openExamples(){
 dialog('查看示例',launch.gallery(),true)
}
function openExample(id){
 const sample=launch.example(id)
 if(!sample)return
 close()
 if(sample.pm){
   if(proj.pm)proj.pmBefore=proj.pm
   proj.pm=MMPMView.clean({data:sample.data})
   go('pm')
 }else{
   if(proj.ac)proj.acBefore=proj.ac
   proj.ac=MMACDesign.clean({...proj.ac,mode:id,[id]:sample.data})
   go('ac')
 }
}
function openSpecialist(){
 const r=launch.route(proj.designKind,proj.designRotor)
 if(!r)return
 const pm=r.page==='pm',ref=pm?pmSource():null,values=activeDesignValues()
 const draft=pm?MMPMReuse.toPM(proj.designKind,proj.designRotor,values,ref):
   MMACTransfer.toAC(proj.designKind,proj.designRotor,values)
 const errors=Object.keys(solution.invalid).length?solution.issues:draft.errors
 if(errors.length){
   dialog('请先核对手动参数','<div class="pm-exchange">'+errors.map(t=>'<p>'+e(t)+'</p>').join('')+'</div>')
   return
 }
 const notes=[...draft.notes]
 if(pm){
   const remaining=draft.retained.filter(k=>!ref||ref.d[k]!==proj.d[k]).map(k=>designField(k)?.label||k)
   if(remaining.length)notes.push('仅留在手动页的输入包括 '+remaining.join('、')+'。')
 }else notes.push('绕组温度暂取 90 °C，槽铜面积比暂取 0.42，可在方案中调整。')
 const title=draft.linked?'带修改回方案':r.label
 dialog(title,launch.form(pm,draft.data,notes,!!proj[r.page],e,btn))
 const form=$('launch-form')
 form.onsubmit=ev=>{ev.preventDefault();$('modal').querySelector('[data-act="confirm"]').click()}
 form.querySelector('input:not([readonly])')?.focus({preventScroll:true})
 pending=()=>{
   // Explicit blanks prevent a solver template from supplying example ratings.
   const data={...draft.data,...Object.fromEntries(new FormData(form))}
   const previous=proj[r.page]
   if(pm){
     if(previous)proj.pmBefore=previous
     const base=draft.linked?{data:ref.data,pick:ref.a.id}:null
     proj.pm=MMPMView.clean({data,base,validation:previous?.validation,loadCheck:previous?.loadCheck,mapCheck:previous?.mapCheck})
   }else{
     if(previous)proj.acBefore=previous
     const emptyRatings={watts:'',line:'',hz:'',poles:'',limit:''}
     proj.ac=MMACDesign.clean({cage:emptyRatings,synrm:emptyRatings,...previous,mode:draft.mode,[draft.mode]:data})
   }
   go(r.page)
 }
}
let previewMaterial
function pmPage(){
 $('page').innerHTML=specialistPanel()
 proj.pm??=MMPMView.clean()
 previewMaterial=MMPMView.mount($('pm-root'),proj.pm,{persist,saveFile,toast,dialog,review:sendToManual,restorePrevious:proj.pmBefore?restorePmDraft:null})
}
function acPage(){
 $('page').innerHTML=specialistPanel()
 proj.ac??=MMACDesign.clean()
 MMACView.mount($('ac-root'),proj.ac,{persist,saveFile})
}
function currentView(){return {est:estimates,calc:calculators,design:designPage,pm:pmPage,ac:acPage,book:library,folder}[page]()}
function render(){chrome();currentView();persist()}
function go(k){
 // Only load the introductory Y2 example when the user actually opens analysis.
 if(k==='est'&&firstEstimate){
   const sample=demo('multi')
   Object.assign(proj,readEst(sample.kind,sample))
   Object.assign(proj.units,sample.units)
   driveFocus=initialGroup(proj)
   firstEstimate=false
 }
 if(k==='ac')proj.acActive=true
 else if(isDesign(k)&&proj.ac)proj.acActive=false
 if(!proj.id&&builtInName(proj.name)){
   if(k==='pm')proj.name='永磁电机 · 设计草稿'
   if(k==='ac'||k==='design')proj.name='未命名项目'
   if(k==='est'&&examples[proj.demo])proj.name=examples[proj.demo].title+' · 示例'
 }
 const returning=(page==='pm'||page==='ac')&&k==='design'
 page=k
 render()
 if(page==='pm'||page==='ac'||returning){
   const title=$('design-title');title.tabIndex=-1;title.focus({preventScroll:true})
 }
 window.scrollTo(0,0)
}
function rerun(){if(page==='est')updateEst();if(page==='calc')updateCalc();if(page==='design')updateDesign();persist()}
let pending,applyTransfer
function ask(title,message,f){pending=f;dialog(title,'<p>'+e(message)+'</p><div class="actions">'+btn('close','取消')+btn('confirm','继续',null,'primary')+'</div>')}
function replace(next,target=projectPage(next)){
 proj=next;firstEstimate=false;wmode=next.manualTab==='slot'?'slot':next.manualTab==='winding';driveFocus=initialGroup(proj)
 lastEntry='';pane='advice';listOpen=false;sect='plate';outTab='results'
 go(target)
}
function examplesForm(){
 dialog('载入预估示例','<p class="muted">示例将替换对应机型的预估输入。已编辑的设计方案和计算器保持不变。</p>'+Object.entries(examples).map(([k,x])=>'<button class="selector" data-act="demo:'+k+'"><div><b>'+x.title+'</b><small>'+Object.entries(x.v).slice(0,4).map(([id,v])=>printVal(id,v)).join(' · ')+'</small></div>'+I('next')+'</button>').join(''))
}
function transfer(mode,destination){
 const fromCalc=mode==='toEst',toDesign=mode==='replace',source=fromCalc?getArea('c'):proj.v
 if(toDesign&&proj.kind==='linear')return
 const dk=destination||(proj.kind==='unknown'?'pmsm':proj.kind)
 const designDraft=dk===proj.designKind?proj:proj.designs[dk]
 const canTarget=k=>launch.available(k,proj.rotor||'inner')
 const targetChoice=toDesign?'<label>目标机型'+select('targetKind',designKinds,dk,'目标机型',canTarget)+'</label>':''
 if(toDesign&&!canTarget(dk)){
   applyTransfer=null
   return dialog('选择要沿用的原机参数',targetChoice+
     '<p class="muted">'+(proj.rotor==='outer'?'外转子设计目前仅支持永磁同步和无刷直流电机。':'原机型的设计功能尚在开发中。')+
     '请先选择已开放的目标机型。</p>')
 }
 const priorRotor=designDraft?.designRotor
 const targetRotor=H.rotorOf(manualProfile(dk),proj.rotor||(launch.available(dk,priorRotor)?priorRotor:'inner'))
 const target=toDesign?{...(designDraft?.d||D.defaults(manualProfile(dk),targetRotor))}:fromCalc?proj.v:getArea('c')
 if(toDesign&&targetRotor&&designDraft&&designDraft.designRotor!==targetRotor){
   for(const k of rotorDimensions)delete target[k]
   Object.assign(target,designDraft.otherDesignRotor?.values)
 }
 const calcRotor=({gap:'inner',gapOuter:'outer',slots:'inner'})[proj.cid]
 const mismatch=!toDesign&&calcRotor&&calcRotor!==proj.rotor
 const designKeys='PN NN TN UDC KV KT POLES FN RPH LPH TAUE'+
   (targetRotor&&proj.rotor?' '+H.gapFields(targetRotor).join(' '):'')+
   (dk===proj.kind?' BV_RATED BV_MAX BIMAX BPMAX U0 I0 N0 P0DC KV0 AC_U0 AC_S0 DC_U0 DC_P0 SY_KELL EMF_N EMF_LL'+(dk==='bldc'?' INOM PIN_N':''):'')
 const allowed=toDesign?unique([...designKeys.split(' '),...(proj.kind===dk?W.entries(manualProfile(dk)).map(f=>f.id):[])]).filter(id=>D.fields(manualProfile(dk),targetRotor).some(f=>f.id===id)):fromCalc?activeFields():calc[proj.cid].fields
 const sourceOut=fromCalc?cart:out,rows=[]
 const offer=(k,d,label)=>{
 if(mismatch&&rotorDimensions.includes(k))return
 let r=sourceOut.results.find(r=>r.id===k&&r.kind==='公式'),known=notEmpty(source[k])&&!sourceOut.invalid?.[k]
 if(!known&&(!r||r.value==null||r.conflict||r.grade==='待核实'||sourceOut.issues.length))return
 const value=known?source[k]:r.value
 if(toDesign&&designDraft?.d?.WIRE_FORM==='rect'&&d==='DWIRE')return
 if(toDesign&&d==='CONN'&&!W.catalog.CONN.choices.some(([id])=>id===value||id==='independent'&&value==='独立相'))return
 if(toDesign&&isRange(value)&&!D.ranges(manualProfile(dk),targetRotor).includes(d))return
 const context=toDesign?(k==='INOM'&&dk==='bldc'?['BIR_KIND']:MMLimits.pairs[k]):undefined
 if(context?.some(id=>sourceOut.invalid?.[id]))return
 const info=context?' · '+context.map(id=>filled(source[id])?val(id,source[id]).join(' ').trim():fields[id].choices?'类型未确认':'未注明时长').join(' · '):''
 rows.push({src:k,id:d,value,txt:(label||titleOf(k))+info,known,context})
 }
 for(let k of allowed)offer(k,k)
 if(toDesign&&dk==='bldc'&&proj.kind==='bldc'){
   if(filled(source.N)&&!rows.some(r=>r.id==='NN'))offer('N','NN','带载转速 → 设计目标转速')
   if(filled(source.ETASYS))offer('ETASYS','EDRIVE','直流至机械效率 → 电驱合计效率')
 }
 if(!toDesign){
 const assoc={PN:'POUT',NN:'N',TN:'T',ETAN:'ETA',FN:'F',PFN:'PF',IM_SN_RATED:'IM_S'}
 for(let [a,b] of Object.entries(assoc))if(!fromCalc&&allowed.includes(b)&&!rows.some(r=>r.id===b))offer(a,b,titleOf(a)+' → '+titleOf(b))
 }
 applyTransfer=()=>{
 let picks=[...$('modal').querySelectorAll('[data-pick]:checked')].map(el=>rows[Number(el.dataset.pick)])
 if(!picks.length)return toast('请先选择要带入的量')
 if(toDesign){
   if(!launch.available(dk,targetRotor))return
   switchDesign(dk)
   if(targetRotor)changeRotor(targetRotor,true)
   proj.designExample=false;proj.designLocked=true
 }
 for(let x of picks){
   const value=x.id==='EDRIVE'&&x.src==='ETASYS'?isRange(x.value)?{lo:x.value.lo*100,hi:x.value.hi*100}:x.value*100:x.value
   const destination=toDesign?proj.d:target
   destination[x.id]=toDesign&&x.id==='CONN'&&value==='独立相'?'independent':copy(value)
   // Replacing a limit also replaces its type and duration, including blanks.
   for(const id of x.context||[]){
     if(has(source,id))proj.d[id]=copy(source[id])
     else delete proj.d[id]
   }
   const area=toDesign?'d':fromCalc?'v':'c'
   if(isBattery(x.id,area)){
     const cells=cellMap(area)
     if(toDesign&&proj.vCells[x.src])cells[x.id]=proj.vCells[x.src]
     else delete cells[x.id]
   }
 }
 if(toDesign)wmode=false
 if(fromCalc){firstEstimate=false;proj.demo='';sect=Object.keys(sections).find(g=>ids(g).includes(picks[0].id))||'extra';outTab='results'}
 close();go(toDesign?'design':fromCalc?'est':'calc');toast('已带入 '+picks.length+' 项')
 }
 dialog(toDesign?'选择要沿用的原机参数':'选择要带入的参数',
 targetChoice+
 '<p class="muted">'+(toDesign?'请核对工作点和电流定义。'+(targetRotor&&proj.rotor?'设计将使用'+H.rotors[targetRotor]+'，只带入勾选的尺寸。':''):mismatch?'计算器与当前预估的结构不同，气隙和直径未列入。请选择匹配的电机结构。':'仅在测量位置、负载及工况一致时引用。')+'勾选项将覆盖目标数值，后续编辑互不影响。'+(rows.some(r=>r.context)?'电流和功率将一并带入相应的类型与时长，空项也会覆盖。':'')+'</p>'+
 (rows.length?rows.map((x,i)=>'<label class="checkpick"><input type="checkbox" data-pick="'+i+'"><span>'+e(x.txt)+'　'+tag(x.known?'输入':'公式')+'<small>'+(filled(target[x.id])?'替换 '+printVal(x.id,target[x.id]):'')+'</small></span><b>'+printVal(x.src,x.value)+'</b></label>').join('')+'<div class="actions">'+btn('close','取消')+btn('apply','带入选中项','check','primary')+'</div>':empty('当前没有可带入的同类字段。候选、界限与经验值不会作为确认值带入。')))
}
function extraPicker(){
 let candidates=allowedFor(proj.kind).filter(k=>!activeFields().includes(k))
 dialog('添加参数','<p class="muted">附加量仅在对应求解器支持时生效。部分字段供专项计算器使用。</p>'+searchBox('addsearch','按名称或代号查找','')+'<div id="picklist"></div>')
 const fill=()=>{$('picklist').innerHTML=candidates.filter(k=>searchable(k+titleOf(k)).includes($('addsearch').value.toLowerCase())).map(k=>btn('pick:'+k,titleOf(k)+' · '+k+'　'+uOf(k),'plus','selector')).join('')}
 fill();$('addsearch').oninput=fill
}
function help(){
 const start=[
   ['design','新电机设计','选择机型，填写工作点与绕组参数，再生成对应方案。'],
   ['examples','查看示例','从永磁、异步和同步磁阻示例开始，查看截面与计算结果。']
 ].map(([id,title,t])=>'<button class="selector" data-act="startDesign:'+id+'"><div><b>'+title+'</b><small>'+t+'</small></div>'+I('next')+'</button>').join('')
 const topics=[
   ['永磁方案','工业伺服和航模外转子可先填母线电压、轴端功率、转速和最大外径。点方案行可切换横截面，在“设为对照”后改动参数看差异。锁定整套后清空个别固定框即可局部搜索。释放固定值时保留电流、频率、叠长上限和工艺设置。示例会替换这页的条件，点撤销可恢复上一步。在“截面与安装”中可比较矩形、梯形和圆底三种槽型。一字形和 V 形内埋式支持正弦 FOC 自动选型和电磁估算。设计初筛尚未验证温升与机械强度。'],
   ['异步与磁阻','先选择鼠笼式异步电机或同步磁阻电机，填写轴功率、线电压、基频和极数。展开几何与绕组可指定尺寸，选择候选后可锁定方案并做二维有限元复核。'],
   ['材料与磁路','表贴式可录入磁钢参数，粘贴铁心 B、H 两列或导入材料组合。先锁定整套参数，再应用材料或调整磁钢温度，即可按相同截面和绕组比较气隙磁密、反电势与铜耗。磁钢和绕组温度分别假设。内置材料为合成示例，曲线外不外推。'],
   ['手动复核与改型','表贴式方案可点“带入手动复核”，在“新电机设计”核对工作点、绕组和槽满率。点“带修改回方案”重新计算并与原方案对照。用“返回设计参数”或 Esc 退出方案，点“继续编辑”可恢复。'],
   ['外观与文件','点右上角色块切换四套标志与配色，本机记忆。永磁页的计算书列出本轮全部候选，整机横截面与导出 SVG 只显示结构，尺寸见设计明细。项目文件同时保存各工作页的设计和对照。建议另存项目文件备份。'],
   ['现有电机预估','预估区只录入已知值。额定参数和现场运行点分别计算，输入负号、零值或缺少前提时请看提示。点字段右上方的“单值”切换为范围，填写下限和上限。可以粘贴 5.4~5.6 等区间。数值框右侧可切换单位。点击任意结果展开依据。'],
   ['绕组设置','在预估的“绕组设置”中记录相电阻、相电感、绕组接法、线圈和导线参数。机型不同，可用项也不同。点“关联参数”中的槽数或极数可跳转修改。端间电阻与相电阻分别填写。选择“新电机设计 → 绕组设置”，可由槽极数试排三相线圈。点示例可查看单双层、跨距、绕向、等电势支路和导线计算。大写表示正绕，小写反绕，单层的回边槽以 - 标记。按各相等匝对称、同温电阻和均流支路试算。线规库按裸铜尺寸计算截面。'],
   ['槽满率与选线','在“新电机设计”的同名页签填写槽身尺寸、层数、匝数、并绕股数以及单边的槽绝缘和漆膜厚度。无绝缘时请明确填 0。槽楔、层间绝缘留空按 0 计。可选填穿线所需的槽口净宽和电流密度上限。先核算理想排布，再按铜截面推荐。机械槽满率上限 80% 是可调整的试算值。点“选用”才会修改导线。投产前应按真实含漆尺寸和工艺复核。'],
   ['材料库','打开“参数与资料 → 材料库”可筛选电工钢和磁钢。也可在永磁方案的“材料与磁路”中比较曲线和温度特性。铁损需要单独同步，应用前请复核温区、频率和磁密。'],
   ['参数不足时如何推算','在“现有电机预估”中点“参数不足怎么推算”，选择想知道的量。当公式无法求解时，按补测建议填写数据，缩小范围。本版不使用外部样本或经验拟合。'],
   ['额定电流与反电势','无刷机只有在确认额定电流为直流母线电流时，才和额定母线电压相乘求额定输入功率。额定系统效率含驱动器。开路反电势按线间基波有效值和同次试验的机械转速核算。厂家若标注相电压、峰值或其他定义，请先核实口径。Ke 与厂家 Kv 分开记录。'],
   ['如何选择转子位置','径向电机可在预估和设计页选择内转子或外转子。橙色表示转子，藏蓝表示定子。内转子取定子内径与转子外径，外转子取转子内径与定子外径。取同截面的气隙侧工作面，直径之差的一半是单边气隙。只切换转子位置时，保留共用输入，并分别记忆两套气隙尺寸。旧项目沿用内转子假设，使用前请核实。'],
   ['如何推算最大转矩','无刷直流机可只填最大电流和 Kt，电流类型需选“与 Kt 配套的电流”。缺少 Kt 时可按定义匹配的 Kv 做理想估算。仅有最大功率时请选择功率类型，填写带载转速求轴端上界。母线电流不能直接乘 Kt。时限和工况应一致，峰值不能用作持续输出指标。'],
   ['只有厂家上限怎么办','在无刷直流机的“驱动”页直接填写最高电压、最大电流或最大功率。额定值可留空。按资料选择电流和功率类型，两项时长各自填写。单位 S 表示电池串数，小写 s 表示秒。未确认端口时只记录上限。要核对实际负荷，可另外录入同一试验行的母线电压和电流。'],
   ['无刷电机与电池','知道 Kv 和电压就能估算理想空载转速。无需填额定转速。选择 S 后填电池串数，或直接粘贴 6S。默认每节 3.7 V，最高电压默认每节 4.2 V。点击 V/节 可按电芯和工况修改。已填电压切换单位会保留原电压，遇到非整数串数请重新填写。空载试验优先用实测母线电压和电流。相电感、相电阻均取单相等效值。'],
   ['怎样选择下一项测量','在“测量建议”里选择目标，从“全部建议与设置”调整可用的仪器条件、排序偏好和单项难度。点击“依据”查看预期收益，再点“去填写”定位输入框。联合约束可核查各轮收缩与排除过程。结构候选保留样本来源与条件假设，建议的读数不会自动填入。'],
   ['怎样理解推断','公式按当前输入计算，候选和界限单独标注。同一工况的公式取交集。若无交集，请在“输入校核”中检查冲突。不同路径共用的输入会列在可信度说明中。可信度是依据和适用条件的分级，不表示统计概率。'],
   ['使用示例','“现有电机预估”中的 Y2 示例演示区间推算。选择“清空”后即可录入自己的电机。计算器也可以输入范围。不同机型分别保留草稿。'],
   ['项目与资料','切换入口保留输入。已选字段复制为独立快照。本机草稿会随编辑更新，保存项目生成独立记录。桌面版和网页版分别保存数据，切换时请先导出 .motor.json 文件，再到另一端导入。支持导入 v0.1 至 v0.13 和 v1.0.0 的项目文件。资料来源链接需要联网。']
 ]
 const guide=topics.map(([title,body])=>'<details><summary>'+title+I('down',14)+'</summary><p>'+body+'</p></details>').join('')
 const manual=L.lang==='en'?'For an illustrated guide in Chinese, open Motor Master 使用手册.html in the extracted folder.':'详细图文教程请打开解压目录中的「Motor Master 使用手册.html」。第 4、5 章演示两套永磁方案，第 12 章说明保存与恢复。'
 dialog('使用说明',releaseInfo()+'<p translate="no">'+manual+'</p><h3>新电机设计</h3>'+start+'<div class="help-topics">'+guide+'</div>'+
   '<p class="muted">Motor Master '+releaseLabel+'　·　字典 '+e(dict.version)+'　·　经验 '+e(exp.version)+'　·　样本 '+e(db.version)+'</p>')
}


function markEdited(a){
 if(a==='v')proj.demo=''
 if(a==='d'){proj.designExample=false;proj.designLocked=true}
}
function fillEvent(el){
 const [a,...parts]=el.dataset.value.split('_'),k=parts.join('_'),v=getArea(a),s=spec(k,a)
 lastEntry=el.dataset.value
 const convert=n=>s.sel[0]==='S'?B.voltage(n,s.sel[1]):n*s.sel[1]
 if(el.dataset.edge){
    const n=filled(el.value)?convert(Number(el.value)):null
    v[k]={...v[k],[el.dataset.edge]:Number.isFinite(n)?n:null}
 }else if(!filled(el.value)){delete v[k]}
 else if(s.choices||textFields.includes(k)||k==='WSEQ')v[k]=el.value.trim()
 else{let n=convert(Number(el.value));if(Number.isFinite(n))v[k]=n;else delete v[k]}
 markEdited(a)
 rerun()
}
document.addEventListener('input',ev=>{
 const el=ev.target
 if(el.dataset.value)fillEvent(el)
 if(['wireSearch','wireTarget'].includes(el.id))drawWires()
 if(el.id==='csearch'){cquery=el.value;$('tools').innerHTML=calculatorMenu()}
 if(el.id==='bquery'){bquery=el.value;limit=40;drawLib()}
})
document.addEventListener('change',ev=>{
 const el=ev.target,v=el.value
 if(el.id==='language'){L.choose(v);return}
 if(el.id==='sameWork'){proj.sameWork=el.checked;proj.designLocked=true;rerun();return}
 if(el.id==='wireSeries'){$('wireSearch').value='';drawWires()}
 else if(el.id==='referencePole'){
   scenarioPoles=+v;updateEst();$('referencePole')?.focus({preventScroll:true})
 }else if(['maxLevel','goal','mode','remain'].includes(el.id)){
   proj.advice[el.id]=['maxLevel','remain'].includes(el.id)?+v:v;rerun()
 }else if(el.dataset.unit){
 const name=el.dataset.unit,k=name.slice(2),a=name[0]
 if(isBattery(k,a)){
   if(v==='S')cellMap(a)[k]=B.defaults[k]
   else {delete cellMap(a)[k];proj.units[a+k]=v}
   refreshField(name)
   const first=$(name)||$(name+'_lo')
   first.focus({preventScroll:true});first.select()
   return
 }
 proj.units[a+k]=v;let s=spec(k,a),x=getArea(a)[k]
 if(isRange(x)){for(let edge of ['lo','hi'])$(name+'_'+edge).value=displayNumber(x[edge],s.sel[1])}
 else if(filled(x))$(name).value=displayNumber(x,s.sel[1])
 el.closest('.field').querySelector('label').title=s.hint;showInputs(a);persist()
 }else if(el.id==='kind'){
 changeKind(v);render()
 }else if(el.id==='designKind'){
 switchDesign(v);proj.designLocked=true;render()
 }else if(el.id==='rotor'){
 changeRotor(v);followEstimate()
 if(!proj.id&&proj.name===examples.outrunner.title+' · 示例'&&v==='inner')proj.name='无刷直流 · 气隙与槽距 · 示例'
 render()
 }else if(el.id==='designRotor'){
 changeRotor(v,true);proj.designLocked=true;render()
 }else if(el.id==='targetKind'){
 transfer('replace',v)
 }else if(el.id==='topology'){
 proj.topology=v;followEstimate();render()
 }else if(el.id==='designTopology'){
 proj.designTopology=v;proj.designLocked=true;render()
 }else if(el.id==='series'){
 proj.series=v;proj.demo='';render()
 }else if(el.id==='tolerance'){proj.tolerance=+v;rerun()}
 else if(['designData','transport','experience','samples'].includes(el.id)){proj[el.id]=el.checked;rerun()}
 else if(el.id==='catFilter'){catFilter=v;limit=40;drawLib()}
})
$('openFile').onchange=async ev=>{
 const f=ev.target.files[0];ev.target.value='';if(!f)return
 try{
 if(f.size>2e6)throw Error('项目文件超出 2 MB。')
 let x=JSON.parse((await f.text()).replace(/^\uFEFF/,''))
 if(!['MotorLab/1','MotorMaster/2','MotorMaster/3','MotorMaster/4','MotorMaster/5','MotorMaster/6','MotorMaster/7','MotorMaster/8','MotorMaster/9','MotorMaster/10','MotorMaster/11','MotorMaster/12','MotorMaster/13','MotorMaster/14','MotorMaster/15','MotorMaster/16','MotorMaster/17','MotorMaster/18','MotorMaster/19','MotorMaster/20'].includes(x.format))throw Error('请选择由 Motor Master 导出的 .motor.json 文件。')
 let p=clean(x.proj);p.id=''
 ask('导入项目','确认打开“'+p.name+'”并替换当前草稿？已保存的项目不会被修改。',()=>replace(p))
 }catch(err){toast('读取失败。'+err.message)}
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-act]');if(!b)return
 const [act,x,y]=b.dataset.act.split(':')
 switch(act){
 case 'inputMode':
   assisted=x==='assist'
   try{localStorage.setItem(storagePrefix+'inputMode',x)}catch{}
   for(const t of document.querySelectorAll('.input-mode [aria-pressed]'))t.setAttribute('aria-pressed',String(t===b))
   $('modeHint').hidden=!assisted
   showInputs(page==='est'?'v':page==='calc'?'c':'d')
   break
 case 'preview':{const r=(x==='c'?cart:out).byId[y];if(r)fullProof(r);break}
 case 'designSlot':wmode='slot';render();window.scrollTo(0,0);break
 case 'slotPreset':{
   const preset=slotView.presets[x]
   if(!preset)return
   const ids=unique([...coilKeys(),...designFields().filter(f=>f.group==='槽满率与选线').map(f=>f.id)])
   const apply=()=>{
     for(const id of ids){delete proj.d[id];delete proj.units['d'+id]}
     Object.assign(proj.d,preset.v);proj.dWire=''
     markEdited('d');proj.designExample=true;render()
   }
   if(ids.some(k=>notEmpty(proj.d[k])))ask('载入槽满率示例','将替换当前机型的绕组、总极数及槽型参数，保留其他工作点与约束。',apply)
   else apply()
   break
 }
 case 'slotPick':{
   const choices=solution.slot?.choices
   if(choices&&Object.values(choices).flat().some(v=>v.row.key===x))pickWire(x)
   break
 }
 case 'resetSlot':ask('清空槽型与选线条件','清除槽型尺寸、漆膜、槽绝缘及筛选条件，保留层数、匝数、股数和导线。',()=>{
   for(const id of SF.ids){delete proj.d[id];delete proj.units['d'+id]}
   markEdited('d');render()
 });break
 case 'saveSlot':{
   const svg=$('slotDiagram')
   if(svg)saveFile(new XMLSerializer().serializeToString(svg),' · 槽内排布.svg','image/svg+xml;charset=utf-8')
   break
 }
 case 'designWork':wmode=false;render();window.scrollTo(0,0);break
 case 'designWinding':{
   wmode=true;render();window.scrollTo(0,0)
   ;($('d_RPH')||$('d_RPH_lo')||$('d_DWIRE'))?.focus({preventScroll:true})
   break
 }
 case 'wireLibrary':picker();break
 case 'wirePick':pickWire(x);break
 case 'windingPreset':windingPreset(x);break
 case 'adoptWinding':Object.assign(proj.d,solution.winding.assumptions);markEdited('d');render();break
 case 'resetCoils':ask('清空绕组设置','清空当前机型的绕组参数和总极数，保留其余设计输入。',()=>{
   for(const id of coilKeys())delete proj.d[id]
   proj.dWire='';markEdited('d');render()
 });break
 case 'saveWinding':{
   const svg=$('windingDiagram')
   if(svg)saveFile(new XMLSerializer().serializeToString(svg),' · 绕组排布.svg','image/svg+xml;charset=utf-8')
   break
 }
 case 'driveFocus':driveFocus=x;$('estInputs').innerHTML=estInputs();updateEst();break
 case 'missing':
   pane='advice';listOpen=true;requestRanges=true;updateEst()
   focusReference();break
 case 'reference':focusReference(x);break
 case 'measure':pane='advice';listOpen=true;updateEst();$('goal')?.focus({preventScroll:true});$('insight').scrollIntoView({block:'start',behavior:'smooth'});break
 case 'grades':rangeGuide();break
 case 'cell':editCell(x);break
 case 'preset':$('cellVolts').value=x;$('cellVolts').setCustomValidity('');break
 case 'aim':if(has(A.goalsFor(proj.kind,proj.rotor),x)){proj.advice.goal=x;pane='advice';listOpen=true;rerun();$('insight').scrollIntoView({block:'start',behavior:'smooth'})}break
 case 'pane':pane=x;updateEst();break
 case 'method':scoringHelp();break
 case 'tune':tune();break
 case 'resetCost':proj.advice.overrides={};close();rerun();break
 case 'inspect':inspectMeasurement(x);break
 case 'locate':locateMeasurement(x);break
 case 'jointProof':jointProof();break
 case 'candidate':candidateView(+x);break
 case 'listAdvice':listOpen=!listOpen;updateEst();break
 case 'openSpecialist':openSpecialist();break
 case 'openExamples':openExamples();break
 case 'previewExample':{
   const sample=launch.example(x)
   if(!sample)break
   if(proj[sample.pm?'pm':'ac'])ask('打开此示例','当前方案会保留一份，可在方案中恢复。',()=>openExample(x))
   else openExample(x)
   break
 }
 case 'example':openExample(x);break
 case 'resume':if((x==='pm'||x==='ac')&&proj[x])go(x);break
 case 'closeSpecialist':go('design');break
 case 'acRecover':if(proj.acBefore)ask('恢复上一份方案','恢复上一份异步与磁阻方案，保留当前设计参数。',()=>{
   proj.ac=proj.acBefore;delete proj.acBefore;render()
 });break
 case 'pmRecover':restoreManual();break
 case 'pmOrigin':viewPmOrigin();break
 case 'theme':themePicker();break
 case 'palette':
   if(!has(themeNames,x))break
   setTheme(x);close()
   try{localStorage.setItem('motor-master.appearance',x)}catch{toast('外观已切换，本机未能记住偏好。')}
   chrome()
   for(const img of document.querySelectorAll('.schematic>img'))img.src=logos[x]
   break
 case 'toggleRail':{
   const small=document.documentElement.classList.toggle('rail-compact')
   try{localStorage.setItem('motor-master.rail',small?'compact':'expanded')}catch{}
   chrome()
   $('top').querySelector('[data-act="toggleRail"]').focus({preventScroll:true})
   break
 }
 case 'backTop':
   window.scrollTo(0,0)
   $('page').querySelector('#designKind,[data-act="closeSpecialist"]')?.focus({preventScroll:true})
   break
 case 'startDesign':
   close()
   go('design')
   if(x==='examples')openExamples()
   else $('designKind').focus({preventScroll:true})
   break
 case 'designResults':{
   const result=$({pm:'pm-result',ac:'ac-results',design:'solution'}[page])
   result.tabIndex=-1
   result.focus({preventScroll:true})
   result.scrollIntoView({block:'start'})
   break
 }
 case 'page':{
   const target=x
   const inRail=$('rail').contains(b)
   if(target!==page)go(target)
   else window.scrollTo(0,0)
   const host=inRail?$('rail'):$('page')
   host.querySelector('[data-act="page:'+x+'"]')?.focus({preventScroll:true})
   break
 }
 case 'range':switchField(x);break
 case 'endpoint':{
   const a=x[0],k=x.slice(2),v=getArea(a);close()
   if(y==='blank'){delete v[k];document.querySelector('[data-slot="'+x+'"]').outerHTML=field(k,a);rerun();$(x).focus()}else switchField(x,v[k][y])
   break
 }
 case 'confidence':confidence();break
 case 'proof':{const r=(y==='c'?cart:out).byId[x];if(r)fullProof(r);break}
 case 'new':ask('新建项目','当前草稿将被替换。需要保留时请先保存项目。',()=>replace(blank(),page==='est'||page==='calc'?page:'design'));break
 case 'save':saveAs();break
 case 'copySave':save(true);break
 case 'report':report();break
 case 'export':download();break
 case 'import':$('openFile').click();break
 case 'load':ask('打开项目','将替换当前草稿，已保存的版本不受影响。',()=>{let p=projects().find(t=>t.id===x);if(p)replace(clean(p))});break
 case 'del':ask('删除本地项目','将从本机移除这条保存记录，无法撤销。',()=>{localStorage.setItem(key,JSON.stringify(projects().filter(p=>p.id!==x)));if(proj.id===x)proj.id='';render()});break
 case 'help':help();break
 case 'licenses':showLicenses();break
 case 'confirm':if(!$('modal').querySelector('#launch-form')||$('launch-form').reportValidity()){close();pending()}break
 case 'close':close();break
 case 'examples':examplesForm();break
 case 'demo':{
 const p=demo(x);changeKind(p.kind)
 driveFocus=x==='assisted'?'INOM':''
 if(!proj.id&&(proj.name==='未命名项目'||proj.name.endsWith(' · 示例')))proj.name=p.name
 Object.assign(proj,{kind:p.kind,rotor:p.rotor,otherRotor:{},series:p.series,topology:p.topology,v:p.v,vCells:B.read(examples[x].cells),inactive:{},demo:x,advice:p.advice,extra:p.extra,tolerance:5,designData:false,transport:false,experience:p.experience,samples:p.samples})
 followEstimate()
 for(const id of Object.keys(proj.units))if(id[0]==='v')delete proj.units[id]
 proj.units.vPN=x==='assisted'?'W':'kW';pane=['joint','discrete'].includes(x)?'joint':'advice';listOpen=['guide','sparse'].includes(x);sect=x==='winding'?'winding':['discrete','outrunner'].includes(x)?'shape':['direct','bounds'].includes(x)?'run':'plate';outTab='results';close();render();break}
 case 'clearEst':{
 requestRanges=false;scenarioPoles=4
 let prev=copy(proj);pane='advice';listOpen=false;Object.assign(proj,emptyEst(proj.kind),{topology:proj.topology,rotor:proj.rotor});if(!proj.id&&proj.name.endsWith(' · 示例'))proj.name='未命名项目'
 sect='plate';outTab='results';render()
 undo=()=>{proj=prev;render()};toast('预估输入已清空');$('toast').insertAdjacentHTML('beforeend',btn('undo','撤销',null,'link'));break}
 case 'undo':undo?.();$('toast').hidden=true;break
 case 'sect':sect=x;$('estInputs').innerHTML=estInputs();updateEst();persist();break
 case 'out':outTab=x;updateEst();break
 case 'sample':showSample(x);break
 case 'guide':showGuide(x);break
 case 'ref':showReference(x);break
 case 'lib':lib=x;bquery='';catFilter='';limit=40;library();break
 case 'more':limit+=50;drawLib();break
 case 'addField':extraPicker();break
 case 'pick':proj.extra.push(x);close();render();$('v_'+x).focus();break
 case 'tool':{let y=$('tools').scrollTop;proj.cid=x;render();$('tools').scrollTop=y;break}
 case 'calcDemo':proj.c[proj.cid]=copy(calc[proj.cid].example);render();break
 case 'clearCalc':proj.c[proj.cid]={};render();break
 case 'designDemo':if(proj.pmReview)proj.pmReview.input=null;proj.sameWork=false;proj.dWire='';proj.otherDesignRotor={};proj.d=copy(D.example(manualProfile(proj.designKind),proj.designRotor));proj.dCells={};proj.designLocked=true;proj.designExample=true;render();break
 case 'clearDesign':if(proj.pmReview)proj.pmReview.input=null;proj.sameWork=false;proj.dWire='';proj.otherDesignRotor={};proj.d=copy(D.defaults(manualProfile(proj.designKind),proj.designRotor));proj.dCells={};proj.designLocked=true;proj.designExample=false;render();break
 case 'replace':case 'fromEst':case 'toEst':transfer(act);break
 case 'apply':applyTransfer?.();break
 }
})
let undo
$('back-to-top').innerHTML=I('down',18)
window.addEventListener('scroll',()=>{
 const hide=window.scrollY<Math.min(480,window.innerHeight*.55)
 if($('back-to-top').hidden!==hide)$('back-to-top').hidden=hide
},{passive:true})
document.addEventListener('keydown',ev=>{
 if(ev.key==='Escape'&&!$('modal').open&&(page==='pm'||page==='ac')){ev.preventDefault();go('design');return}
 if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='s'){ev.preventDefault();if(!$('modal').open)saveAs()}})
render()

document.addEventListener('paste',event=>{
 const el=event.target,n=el.dataset.value
 if(!n||el.type!=='number')return
 const [a,k]=[n[0],n.slice(2)]
 if(a==='d'&&!supportsRange(k))return
 const pack=isBattery(k,a)&&event.clipboardData.getData('text').trim().match(/^(\d+(?:\.\d+)?)\s*(?:s?\s*(?:~|～|到|至|–|—|\.\.|-)\s*(\d+(?:\.\d+)?)\s*)?s$/i)
 if(pack){
   event.preventDefault()
   const cell=cellMap(a)[k]??=B.defaults[k]
   const counts=pack[2]?{lo:+pack[1],hi:+pack[2]}:el.dataset.edge?{...B.series(getArea(a)[k],cell),[el.dataset.edge]:+pack[1]}:+pack[1]
   switchField(n,B.voltage(counts,cell))
   return
 }
 const pair=event.clipboardData.getData('text').trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(?:~|～|到|至|–|—|\.\.|-)\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/)
 if(!pair)return
 event.preventDefault()
 const f=spec(k,a).sel[1];switchField(n,{lo:+pair[1]*f,hi:+pair[2]*f})
})
})()
