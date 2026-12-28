// SPDX-License-Identifier: GPL-3.0-only
(function(root){
 'use strict'
 const S=root.MMShelf
 const T=(zh,en)=>root.MMI18n.lang==='en'?en:zh
 const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
 const norm=s=>String(s).normalize('NFKC').toLowerCase().replace(/[\s_-]/g,'')
 const num=x=>Number.isFinite(x)?String(+x.toPrecision(5)):'—'
 const kind=k=>({sample:T('实测钢片','Test sheet'),loss:T('受压铁损','Compression'),ribbon:T('软磁带材','Ribbon'),steel:T('软磁','Soft magnetic'),magnet:T('永磁','Magnet'),hysteresis:T('磁滞回线','Hysteresis'),other:T('其他','Other')})[k]||'–'
 const pill=(id,title,cls='')=>'<button type="button" class="'+cls+'" data-ms="'+id+'">'+title+'</button>'
 const metric=(label,v)=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(v)+'</dd></div>'
 const attrs=()=>[
   ['br','Br','T'],['hc','Hc','A/m'],['hcJ','HcJ','A/m'],['alphaBr','αBr','%/°C'],['tempC',T('参考温度','Reference'),'°C'],
   ['muR','μr',''],['density',T('密度','Density'),'kg/m³'],['thickness',T('厚度','Thickness'),'mm'],
   ['conductivity',T('电导率','Conductivity'),'S/m'],['resistivity',T('电阻率','Resistivity'),'Ω·m'],
   ['thermalConductivity',T('导热系数','Conductivity (heat)'),'W/(m·K)'],['specificHeat',T('比热','Heat capacity'),'J/(kg·K)']]
 // Use one SVG coordinate system for steel, loops and demagnetisation curves. Preserve point order.
 function graph(points){
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
   let lo=Math.min(...xs,0),hi=Math.max(...xs,0),min=Math.min(...ys,0),max=Math.max(...ys,0)
   // Keep the origin centred for bipolar hysteresis loops without modifying samples.
   if(lo<0&&hi>0&&min<0&&max>0){hi=Math.max(hi,-lo);lo=-hi;max=Math.max(max,-min);min=-max}
   if(!(hi>lo&&max>min))return ''
   const x=h=>+(67+400*(h-lo)/(hi-lo)).toFixed(2),y=b=>+(160-130*(b-min)/(max-min)).toFixed(2)
   let grid=''
   for(let i=0;i<=4;i++){
     const b=min+(max-min)*i/4,h=lo+(hi-lo)*i/4
     grid+='<path d="M67 '+y(b)+'H467M'+x(h)+' 30V160"/><text x="59" y="'+(y(b)+4)+'" text-anchor="end">'+(+b.toPrecision(3))+'</text><text x="'+x(h)+'" y="178" text-anchor="middle">'+(+h.toPrecision(3))+'</text>'
   }
   return '<svg class="ms-curve" role="img" aria-label="B–H" viewBox="0 0 508 208">'+grid+
     '<text x="15" y="15">B (T)</text><text x="239" y="201">H (A/m)</text><path class="axes" d="M67 '+y(0)+'H467M'+x(0)+' 30V160"/>'+
     '<polyline points="'+points.map(([h,b])=>x(h)+','+y(b)).join(' ')+'"/></svg>'
 }
 function mount(host,{pmInput,preview,modelInfo,saveFile},estimates){
   const builtin=S.openEntries(),sections=root.MMMaterialLibrary.sections()
   const publicById=new Map(builtin.map(m=>[m.id,m]))
   const models=sections.open.modelica.map(id=>publicById.get(id))
   const research=sections.research.map(id=>publicById.get(id))
   const domestic=sections.domestic
   const q=s=>host.querySelector(s),all=s=>Array.from(host.querySelectorAll(s)),el=id=>q('[data-ms="'+id+'"]')
   const on=(id,fn)=>{const elem=el(id);if(elem)elem.onclick=fn}
   let ticket=0,mode='open',subset='estimate',rows=[],active=0,pending=null,sequence=0,busy=false
   const local=()=>mode==='local'
   const titles=()=>({open:T('开源标准库','Open standards'),research:T('实验研究库','Research data'),
     domestic:T('国产商业牌号库','Chinese grades'),local:T('用户私有库','Private • local')})
   function switchTo(id,part=subset,query=''){
     if(busy)return
     mode=id;subset=part;pending=null;active=0
     draw('',false,query)
   }
   function msg(text,bad=false){
     const node=q('.ms-message')
     if(!node)return
     node.textContent=text;node.hidden=!text;node.classList.toggle('ms-fail',bad)
   }
   function layout(){
     const nav=document.createElement('div')
     nav.className='ms-nav';nav.setAttribute('role','group')
     nav.setAttribute('aria-label',T('材料库分区','Material collections'))
     const counts={open:sections.open.estimates.length+models.length,research:research.length,domestic:domestic.length}
     for(const [id,title] of Object.entries(titles())){
       const btn=document.createElement('button');btn.type='button';btn.dataset.shelf=id
       btn.textContent=title+(id==='local'?'':' · '+counts[id]+(id==='domestic'?T(' 个索引',' refs'):''))
       btn.setAttribute('aria-pressed',String(id===mode))
       btn.onclick=()=>{if(mode!==id)switchTo(id)}
       nav.append(btn)
     }
     if(mode==='open'){
       const sub=document.createElement('div')
       sub.className='ms-subnav'
       for(const [part,label] of [['estimate',T('工程估算','Estimates')+' · '+sections.open.estimates.length],['modelica','Modelica · '+models.length]]){
         const b=document.createElement('button')
         b.type='button';b.dataset.standard=part;b.textContent=label
         b.setAttribute('aria-pressed',String(subset===part))
         b.onclick=()=>{if(subset!==part)switchTo('open',part)}
         sub.append(b)
       }
       host.prepend(sub)
     }
     host.prepend(nav)
   }
   async function draw(message='',bad=false,query=''){
     const serial=++sequence
     rows=[]
     if(mode==='open'&&subset==='estimate'){estimates();layout();return}
     const [heading,note]={
       open:[T('Modelica 标准库 · 4.0.0','Modelica Standard Library · 4.0.0'),
         T('可配对单值磁化曲线与永磁参数。双支磁滞回线仅用于查看。','Pair single-valued magnetisation curves with magnets. Static loops are for inspection only.')],
       research:[T('实测数据 · 按试样与工况区分','Measured data by sample and condition'),
         T('不同试样不合并。仅通过校验的多频铁损表可用于方案计算。','Samples remain separate. Only validated loss maps can be used in designs.')],
       domestic:[T('原厂资料索引 · 仅查阅','Manufacturer references · view only'),
         T('可用厂名、原厂牌号或 35W300 等通用代号检索。相近代号仅供查找，不能视作等效。厂商索引不计入材料总数。','Find suppliers, grades or search labels such as 35W300. Matches do not imply equivalence. References are excluded from material totals.')],
       local:[T('私有记录仅保存在本机','Stored in this app or browser profile'),
         T('仅导入获准跨软件使用的文本库。私有记录不随项目或材料包导出。清除站点数据会移除私有库，请保留原文件。','Import only text data authorised for this use. Records stay out of projects and exports. Clearing site data removes them. Keep the originals.')]
     }[mode]
     host.innerHTML='<div class="mb-note"><div><b>'+heading+'</b><p>'+note+'</p></div>'+
       (local()?'<input data-ms="file" type="file" accept=".mdb,.amat" hidden>'+pill('pick',T('导入 .mdb / .amat','Import .mdb / .amat'),'primary'):
          mode==='domestic'?'':pill('license',T('来源与许可','Sources & license')))+'</div>'+
       '<div class="ms-message" role="status" hidden></div><div class="ms-preview"></div><div class="ms-content"></div>'
     layout()
     on('license',()=>modelInfo(mode==='open'?'modelica':'measurements'))
     if(local()){
       el('pick').disabled=true
       try{
         const stored=await S.list()
         if(serial!==sequence||!host.isConnected)return
         rows=stored
       }catch{
         if(serial===sequence)msg(T('无法打开私有库。请允许本机站点存储或使用桌面版，未写入其他位置。','Cannot open the private library. Allow site storage or use the desktop app. No fallback copy was made.'),true)
         return
       }
       el('pick').disabled=false
       on('pick',()=>el('file').click())
       el('file').onchange=async event=>{
         const file=event.target.files[0];event.target.value=''
         if(!file||busy)return
         const latest=++ticket
         pending=null;previewImport();msg('')
         try{
           if(file.size>root.MMImport.maxBytes)throw Error(T('文件过大，上限 16 MiB。','File exceeds 16 MiB.'))
           const bytes=await file.arrayBuffer()
           if(latest!==ticket)return
           if(serial!==sequence||!host.isConnected)return
           const result=root.MMImport.parse(file.name,root.MMImport.decode(bytes))
           pending={...result,file:file.name}
           previewImport()
         }catch(err){if(latest===ticket&&serial===sequence)msg(T('未导入。','Import stopped. ')+err.message,true)}
       }
       previewImport()
     }else rows=mode==='open'?models:mode==='research'?research:domestic
     msg(message,bad)
     renderList(query)
   }
   async function write(fn,success){
     if(busy)return
     busy=true
     try{await fn();pending=null;active=0;await draw(success)}
     catch(error){msg(error.name==='AbortError'?T('记录已变更。请重新打开私有库。','Records changed. Reopen the private library.'):error.name==='ConstraintError'?T('存在同名记录，未覆盖。请更名或刷新后重试。','Name already in use. No changes were made.'):T('未保存。请检查本机剩余空间、存储权限和材料名称后重试。','Changes were not saved. Check free space, permission and record names.'),true)}
     finally{busy=false}
   }
   function previewImport(){
     const box=q('.ms-preview')
     if(!pending){box.replaceChildren();return}
     const {file,records,warnings}=pending,seen=new Set(rows.map(S.keyOf))
     const checked=records.map(m=>{
       const key=S.keyOf(m),ok=S.validName(m.name)&&!seen.has(key)
       seen.add(key)
       return ok
     })
     const count=checked.filter(Boolean).length
     box.innerHTML='<section class="ms-stage"><div class="mb-head"><h3>'+esc(file)+'</h3>'+pill('cancel',T('取消','Cancel'))+'</div><p>'+
       T('解析 '+records.length+' 条，可新增 '+count+' 条。同来源同名或名称无效的记录自动跳过。请先核对名称、单位和使用权限。','Read '+records.length+' entries, '+count+' eligible. Duplicate names within a source and invalid names are skipped. Check units and permissions.')+'</p>'+
       (warnings.length?'<details open><summary>'+T('解析提示','Parser warnings')+' · '+warnings.length+'</summary><div class="ms-warnings">'+warnings.slice(0,50).map(w=>'<p>'+esc(w)+'</p>').join('')+'</div></details>':'')+
       (count?'<div class="ms-checks">'+records.map((m,i)=>'<label><input type="checkbox" data-pick="'+i+'" '+(checked[i]?'checked':'disabled')+'><span>'+esc(m.name)+'</span><small>'+
          kind(m.kind)+' · '+(checked[i]?m.bh?'B–H × '+m.bh.length:m.br!=null?'Br '+num(m.br)+' T':m.demag?.length?T('退磁','Demag')+' × '+m.demag.length:m.source:T('跳过','Skip'))+'</small></label>').join('')+'</div>'+
          '<div class="mb-actions">'+pill('all',T('全选','Select all'))+pill('none',T('全不选','Select none'))+pill('import','','primary')+'</div>':'')+'</section>'
     on('cancel',()=>{pending=null;previewImport()})
     if(!count)return
     const picks=all('[data-pick]:enabled')
     const selected=()=>picks.filter(p=>p.checked).map(p=>records[Number(p.dataset.pick)])
     const total=()=>{const n=selected().length;el('import').disabled=!n;el('import').textContent=T('保存到本机 · ','Save locally · ')+n}
     for(const p of picks)p.onchange=total
     for(const btn of ['all','none'])on(btn,()=>{for(const p of picks)p.checked=btn==='all';total()})
     on('import',()=>{const data=selected();return write(()=>S.add(data),T('已保存到本机。','Saved locally. ')+data.length+T(' 条新记录。',' new entries.'))})
     total()
   }
   function renderList(query){
     const box=q('.ms-content')
     if(!rows.length){
       box.innerHTML='<div class="ms-empty"><h3>'+T('私有库还没有材料','Your private library is empty')+'</h3><p>'+
         T('选择 Motor-CAD 普通 INI 材料文件（.mdb）或 Maxwell 文本库（.amat），预览后勾选需要的记录。','Choose a Motor-CAD INI file (.mdb) or a Maxwell text library (.amat), then select records in the preview.')+
         '</p><small>'+T('每个文件不超过 16 MiB。暂不支持 Granta、加密文件或 Access 数据库。','Limit 16 MiB per file. Granta, encrypted files and Access databases are unsupported.')+'</small></div>'
       return
     }
     const group=Array.from(new Set(rows.map(m=>m.kind)))
     const cn=mode==='domestic'
     const vendorSelect=cn?'<select data-ms="vendor" aria-label="'+T('厂商','Manufacturer')+'"><option value="">'+T('所有厂商','All manufacturers')+'</option>'+
       [...new Map(rows.map(r=>[r.vendor,r])).values()].map(r=>'<option value="'+r.vendor+'">'+esc(T(r.zh,r.en))+'</option>').join('')+'</select>':''
     box.innerHTML='<div class="ms-layout"><div class="ms-side">'+(mode==='research'?root.MMExperimentView.families():vendorSelect)+'<div class="ms-search"><input type="search" autocomplete="off" data-ms="search" placeholder="'+T('按名称或来源搜索','Search name or source')+'" aria-label="'+T('搜索材料','Find materials')+'">'+
       '<select data-ms="kind" aria-label="'+T('材料类型','Material type')+'"><option value="">'+T('所有类型','All types')+'</option>'+group.map(k=>'<option value="'+k+'">'+kind(k)+'</option>').join('')+'</select></div>'+
       '<div class="ms-list"></div><div class="mb-head"><small data-ms="count"></small>'+
       (local()?pill('clear',T('清空私有库','Clear private library')):'')+'</div></div><section class="ms-detail"></section></div>'
     function matches(m,needle){
       if(norm(m.name+' '+m.source).includes(needle))return true
       if(!cn)return false
       // Generic search labels only. Never use them as project material IDs.
       if(m.vendor==='ep')return norm('N'+m.name).includes(needle)
       if(m.kind!=='steel')return false
       const grade=/^(?:B(35|50)A|(35|50)SW)(\d+)$/.exec(m.name)
       return !!grade&&norm((grade[1]||grade[2])+'W'+grade[3]).includes(needle)
     }
     function filter(){
       const needle=norm(el('search').value),k=el('kind').value
       const family=el('family')?.value
       const vendor=el('vendor')?.value
       const result=rows.map((m,i)=>({m,i})).filter(({m})=>(!family||m.family===family)&&(!vendor||m.vendor===vendor)&&(!k||m.kind===k)&&
         matches(m,needle))
       if(!result.some(r=>r.i===active))active=result[0]?.i??-1
       el('count').textContent=result.length+' / '+rows.length+T(' 条记录',' entries')
       const list=q('.ms-list')
       list.innerHTML=result.map(({m,i})=>'<button type="button" data-row="'+i+'" aria-pressed="'+(active===i)+'"><b>'+esc(m.name)+'</b><small>'+kind(m.kind)+(local()?' · '+esc(m.source):cn?' · '+esc(T(m.zh,m.en)):'')+'</small></button>').join('')||
         '<p>'+T('无匹配记录','No matches')+'</p>'
       list.onclick=ev=>{
         const b=ev.target.closest('[data-row]');if(!b)return
         active=Number(b.dataset.row)
         for(const btn of list.children)btn.setAttribute('aria-pressed',String(btn===b))
         detail()
       }
       detail()
     }
     el('search').value=query
     el('search').oninput=filter;el('kind').onchange=filter
     if(el('vendor'))el('vendor').onchange=()=>{el('search').value='';el('kind').value='';active=-1;filter();q('.ms-list').scrollTop=0}
     if(el('family'))el('family').onchange=()=>{el('search').value='';el('kind').value='';active=-1;filter();q('.ms-list').scrollTop=0}
     on('clear',()=>{if(root.confirm(T('删除本机私有库中的全部 '+rows.length+' 条记录？此操作无法撤销。','Delete all '+rows.length+' local entries? This cannot be undone.')))
       return write(()=>S.clear(rows),T('私有库已清空。','Private library cleared.'))})
     filter()
   }
   function gradeReference(box,m){
     // Only the fixed reference index can populate this draft. Never read private records.
     const supplier=T(m.zh,m.en)
     const needs=m.kind==='steel'
       ?T('请提供片厚、密度、方向、热处理与测试条件，初始 B–H 点列以及按频率和峰值磁密记录的比铁损（W/kg）。',
          'Please include gauge, density, orientation, heat treatment, test conditions, initial B–H points and specific loss (W/kg) by frequency and peak flux density.')
       :T('请提供试样尺寸、内场修正方法、不同温度的第二象限 B–H 与 J–H 点列、Br、HcB、HcJ 和回复磁导率。',
          'Please include specimen dimensions, internal field correction, second-quadrant B–H and J–H data at multiple temperatures, Br, HcB, HcJ and recoil permeability.')
     const scope=T('请分别确认能否在其他电机软件中使用和拟合、公开原始数据、公开拟合参数和重生成曲线，以及允许下游用户修改和商用。请注明许可、署名、适用版本和第三方限制。',
       'Please confirm separately permission for use and fitting in other motor software, redistribution of original data, coefficients and regenerated curves, and downstream modifications and commercial use. Please specify attribution, licence, applicable versions and third-party restrictions.')
     const draft=[supplier+' · '+m.name,T('您好，我们正在开发开源电机设计软件 Motor Master（GPL-3.0-only）。希望获得该牌号的原始测试数据及书面许可，以便随源代码和离线程序分发。数据将独立注明来源和许可。','We develop Motor Master, an open-source motor design tool (GPL-3.0-only). We would like to request original test data and written permission for distribution with source and offline binaries. Data will carry separate attribution and licensing.'),needs,scope,T('如原始表不能公开，烦请说明是否可仅发布经贵方审核的模型。谢谢！','If the original tables cannot be published, would you permit distribution of a model after your review? Thank you.'),m.url].join('\n\n')
     const url=(title,value)=>'<label>'+title+'<input readonly value="'+esc(value)+'"></label>'
     box.innerHTML='<div class="mb-head"><h3>'+esc(supplier+' · '+m.name)+'</h3><b class="ms-pending">'+
       T('待授权 · 不参与计算','Permission pending · view only')+'</b></div><div class="ms-references">'+
       url(T('原厂资料地址','Product reference'),m.url)+url(T('授权咨询渠道','Contact information'),m.contact)+'</div>'+
       '<small>'+T('点击地址全选后复制，在浏览器中查阅。系统不会访问外部网站。','Select and copy an address to open it in your browser. There are no automatic requests.')+'</small>'+
       '<div class="ms-request"><b>'+T('建议索取的数据','Data to request')+'</b><p>'+needs+'</p><details><summary>'+
       T('预览授权申请','Preview permission request')+'</summary><div></div></details></div><div class="mb-actions">'+
       pill('request',T('保存申请草稿','Save request draft'),'primary')+pill('findLocal',T('在私有库查找此牌号','Find grade in private library'))+'</div>'+
       '<small>'+T('仅保存本地文本，不发送申请。私有记录不会进入草稿。','Saves text locally. Nothing is sent. No private data are included.')+'</small>'
     box.querySelector('details div').textContent=draft
     for(const input of box.querySelectorAll('input'))input.onclick=()=>input.select()
     on('request',()=>saveFile(draft,' · '+m.vendor+'-'+m.name+'-permission.txt','text/plain'))
     on('findLocal',()=>switchTo('local',subset,m.name))
   }
   function detail(){
     const box=q('.ms-detail'),m=rows[active]
     if(!m){box.replaceChildren();return}
     if(mode==='domestic'){gradeReference(box,m);return}
     if(mode==='research'){
       root.MMExperimentView.render(box,m,{graph,saveFile,table,modelInfo,metric})
       return
     }
     const curves=[...(m.bh?[{points:m.bh}]:[]),...(m.loop?[{points:m.loop}]:[]),...(m.curves||[]),...(m.demag||[])]
     const stats=attrs().filter(([key])=>Number.isFinite(m[key])).map(([key,title,unit])=>metric(title,num(m[key])+' '+unit)).join('')+
       (m.bh?metric(T('磁化曲线','Magnetisation'),m.bh.length+T(' 点',' pts'))+metric('B max',num(m.bh.at(-1)[1])+' T'):'')+
       (m.loop?metric(T('回线','Loop'),m.loop.length+T(' 点',' pts')):'')+
       (m.lossTable?metric(T('铁损表','Loss data'),m.lossTable.length+T(' 行',' rows')):'')
     const desc=local()?(S.available(m)?T('可用本机数据试算，计算结果不会写入项目。','Eligible for a local trial. Results stay outside projects.'):
       T('仅供查阅。试算要求单值递增 B–H 曲线，或完整的 20 °C 剩磁、温度系数与回复相对磁导率。','View only. Trials require a monotone B–H curve or Br at 20 °C, its temperature coefficient and recoil permeability.')):
       (m.kind==='hysteresis'?T('静态磁滞回线，保留升、降两支，不作为单值 B–H 输入。','Static loop. Both branches are retained, not used as a single-valued B–H curve.'):
       m.kind==='steel'?T('50 Hz 磁化拟合，不包含多频铁损表。','50 Hz fit. No multi-frequency loss data.'):
       T('线性退磁示例。Hc 为 HcB，不提供 HcJ 或高温退磁拐点。','Linear example. Hc is HcB. No HcJ or high-temperature knee.'))
     box.innerHTML='<div class="mb-head"><h3>'+esc(m.name)+'</h3>'+(local()?'<div class="ms-manage">'+pill('rename',T('重命名','Rename'))+pill('delete',T('删除','Delete'))+'</div>':'<small>BSD-3-Clause</small>')+'</div>'+
       '<small>'+esc(m.source)+(local()?' · '+new Date(m.added).toLocaleDateString():'')+'</small><div class="ms-rename"></div>'+
       (stats?'<dl>'+stats+'</dl>':'')+'<p>'+(!local()&&root.MMI18n.lang!=='en'&&m.notes?esc(m.notes):desc)+'</p>'+
       (m.notes&&local()?'<small>'+esc(m.notes)+'</small>':'')+
       (curves.length?'<div class="ms-graphs">'+(curves.length>1?'<select data-ms="curve" aria-label="'+T('曲线','Curve')+'">'+curves.map((c,i)=>'<option value="'+i+'">#'+(i+1)+(c.tempC!=null?' · '+num(c.tempC)+' °C':'')+'</option>').join('')+'</select>':'')+'<div class="ms-graph"></div></div>':'')+
       (m.lossCoefficients?'<details><summary>'+T('原文件损耗系数','Source loss coefficients')+'</summary>'+Object.entries(m.lossCoefficients).map(([k,v])=>esc(k)+' = '+esc(v)).join('<br>')+'</details>':'')+
       (m.lossTable?table(m.lossTable,'Hz · T · W/kg'):'')+
       '<div class="ms-pair"></div>'
     function chart(){
       const c=curves[Number(el('curve')?.value||0)],points=c.points
       q('.ms-graph').innerHTML=graph(points).replace('B (T)',c.intrinsic?'J (T)':'B (T)')+
         table(points,c.intrinsic?'H (A/m) · J (T)':'H (A/m) · B (T)')
     }
     if(curves.length){chart();if(el('curve'))el('curve').onchange=chart}
     if(local()){
       on('rename',()=>{
         q('.ms-rename').innerHTML='<input type="text" data-ms="newName" maxlength="160" aria-label="'+T('新名称','New name')+'">'+pill('saveName',T('保存名称','Save name'))+pill('cancelName',T('取消','Cancel'))
         const input=el('newName');input.value=m.name;input.select()
         on('cancelName',detail)
         on('saveName',()=>{if(!S.validName(input.value))return msg(T('名称不能为空。','Name required.'),true)
           return write(()=>S.change(m,input.value),T('已重命名。','Renamed.'))})
       })
       on('delete',()=>{if(root.confirm(T('删除本机记录','Delete local entry')+' “'+m.name+'” ?'))
         return write(()=>S.change(m),T('已删除。','Deleted.'))})
     }
     if(S.available(m))pairEditor(m)
     else if(m.loop)q('.ms-pair').innerHTML='<small>'+T('完整双支 CSV 见公开材料包 modelica/loops。','Both branches are in modelica/loops in the public ZIP.')+'</small>'
   }
   function table(data,label){
     return '<details class="ms-data"><summary>'+esc(label)+' · '+data.length+'</summary><div><table><tbody>'+data.map(row=>'<tr>'+row.map(n=>'<td>'+esc(n)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details>'
   }
   function pairEditor(m){
     const hasSteel=m.kind==='steel',type=hasSteel?'magnet':'steel'
     const choices=[...builtin,...(local()?rows:[])].filter(r=>r.kind===type&&S.available(r))
     const title=hasSteel?T('配对磁钢','Select magnet'):T('配对电工钢','Select steel')
     const box=q('.ms-pair')
     box.innerHTML='<label>'+title+'<select data-ms="mate">'+choices.map((r,i)=>'<option value="'+i+'" '+(r.name===(hasSteel?'N42SH':'M350-50A')&&!r.local?'selected':'')+'>'+
       esc(r.name)+' · '+(r.local?T('本机','Private')+' / '+esc(r.source):r.estimate?T('估算','Estimate'):'Modelica')+'</option>').join('')+'</select></label>'+
       (local()?'<div class="ms-loss"></div><div class="mb-actions">'+pill('trial',pmInput?T('用当前永磁方案试算','Try current PM inputs'):T('用伺服示例试算','Try servo example'),'primary')+'</div><small>'+
         T('单独重算候选，默认不带入铁损表。不会更改或导出项目。','Recomputes candidates separately without a loss table by default. No project changes or exports.')+'</small><div data-ms="result" aria-live="polite"></div>':
       '<div class="mb-actions">'+(preview?pill('preview',T('在永磁方案中预览','Preview in PM design'),'primary'):'')+pill('export',T('导出公开组合 JSON','Export public pair'))+'</div><small>'+
       T('仅替换磁钢参数和 B–H。已有铁损表将保留，请核对牌号。分发请附 Modelica 声明。','Existing loss settings remain. Check the steel grade. Include Modelica notices when redistributing.')+'</small>')
     const pair=()=>hasSteel?[m,choices[+el('mate').value]]:[choices[+el('mate').value],m]
     const materials=()=>S.publicPair(...pair().map(x=>x.id))
     if(!local()){
       on('preview',()=>preview(materials()))
       on('export',()=>saveFile(root.MMPMMaterials.serialize(materials()),' · '+pair().map(x=>x.name).join('_')+'.mm-material.json','application/json'))
       return
     }
     function loss(){
       const [steel]=pair()
       q('.ms-loss').innerHTML=steel.density&&steel.lossTable?.length?'<label><input type="checkbox" data-ms="withLoss">'+
         T('使用配对钢材铁损表，齿部峰值法，摩擦与风阻取零','Use steel loss table, tooth peak method, zero mechanical losses')+'</label>':''
       el('result').replaceChildren()
       if(el('withLoss'))el('withLoss').onchange=()=>el('result').replaceChildren()
     }
     el('mate').onchange=loss;loss()
     on('trial',()=>{
       const node=el('result')
       try{
         const out=S.trial(pmInput?pmInput():root.MMPMDesign.presets.servo,...pair(),!!el('withLoss')?.checked)
         if(!out.ok){node.textContent=T('没有可用候选。请核对材料范围和输入。','No candidate. Check material range and inputs. ')+out.reason;return}
         node.innerHTML='<b>'+T('本机试算 · 首个候选','Local trial · first candidate')+' · '+out.slots+T(' 槽 / ',' slots / ')+out.poles+T(' 极',' poles')+'</b><dl>'+
           metric(T('磁体温度','Magnet temperature'),num(out.temperature)+' °C')+metric(T('相电流','Phase current'),num(out.current)+' A')+
           metric(T('反电动势','Back EMF'),num(out.emf)+' V')+metric(T('气隙磁密','Air gap'),num(out.flux)+' T')+
           metric(T('沿用附加损耗','Retained extra loss'),num(out.otherLoss)+' W')+
           (Number.isFinite(out.iron)?metric(T('铁损','Iron loss'),num(out.iron)+' W'):'')+'</dl>'+
           (out.iron!=null&&out.otherLoss>0?'<p class="ms-fail">'+T('请核对附加损耗是否已含铁损，避免重复计入。','Check for double counting of iron loss in the extra loss.')+'</p>':'')+
           (out.violations?'<p class="ms-fail">'+T('候选存在约束超限，请重新核对。','Candidate exceeds design constraints.')+'</p>':'')
       }catch{node.textContent=T('试算失败。请核对 B–H 范围、铁损表或磁钢参数。','Trial failed. Check the B–H range, loss table or magnet inputs.')}
     })
   }
   host.addEventListener('languagechange',()=>draw())
   draw()
 }
 root.MMShelfView={mount}
})(globalThis)
