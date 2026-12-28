// SPDX-License-Identifier: GPL-3.0-only
// Offline display localization. Stored inputs and calculation identifiers stay canonical.
(function(root){
 'use strict'
 const zh=/[\u3400-\u9fff]/
 function compile(entries){
   const exact=new Map(entries),groups=new Map(),cache=new Map()
   for(const [s,t] of exact){
     if(!s||!t||!zh.test(s))continue
     if(!groups.has(s[0]))groups.set(s[0],[])
     groups.get(s[0]).push([s,t])
   }
   for(const a of groups.values())a.sort((a,b)=>b[0].length-a[0].length)
   const punctuation={'，':', ','。':'. ','：':': ','；':'. ','！':'! ','？':'? ','、':', ','（':' (','）':') ','【':'[','】':']','“':'“','”':'”','～':'–'}
   function english(text){
     if(!text||!zh.test(text))return text
     if(cache.has(text))return cache.get(text)
     const source=text.trim()
     if(exact.has(source))return text.replace(source,()=>exact.get(source))
     let out='',left=0,translated=0,unknown=0
     while(left<source.length){
       const ch=source[left]
       const matched=groups.get(ch)?.find(([k])=>source.startsWith(k,left))
       if(matched){
         const [k,v]=matched
         if(/[\w)%\]°]$/.test(out)&&/^[\w(]/.test(v))out+=' '
         out+=v;left+=k.length;translated++
         if(/[\w)%]$/.test(v)&&/^[A-Za-z0-9]/.test(source[left]||''))out+=' '
       }else{
         if(zh.test(ch))unknown++
         out+=punctuation[ch]??ch;left++
       }
     }
     // Source quotations and user-authored passages may be outside the UI dictionaries.
     if(unknown&&!translated||unknown>0&&unknown>=source.length*.18)return text
     out=out.replace(/ {2,}/g,' ').replace(/ +([,.!?)])/g,'$1').replace(/\( +/g,'(').replace(/\. \./g,'.').trim()
     out=out.replace(/\b1 (slots|turns|strands|paths|poles|points)\b/g,(_,u)=>'1 '+u.slice(0,-1))
       .replace(/([a-z])\.([A-Z])/g,'$1. $2')
     const result=text.replace(source,()=>out)
     if(cache.size>8000)cache.clear()
     if(text.length<1024)cache.set(text,result)
     return result
   }
   return english
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={compile}
 if(!root.document)return
 const doc=root.document,key='motor-master.language'
 const en=compile(JSON.parse(doc.getElementById('locale-en').textContent))
 let lang='en'
 try{if(root.localStorage.getItem(key)==='zh')lang='zh'}catch{}
 const attrs=['placeholder','aria-label','title','alt']
 const source=new WeakMap()
 function update(node,attr){
   const value=attr?node.getAttribute(attr):node.data
   if(!value)return
   const stored=source.get(node),pair=stored?.[attr]
   const original=pair?.shown===value?pair.original:value
   if(!zh.test(original))return
   const shown=lang==='en'?en(original):original
   if(value===shown)return
   if(!stored)source.set(node,{})
   source.get(node)[attr]={original,shown}
   if(attr)node.setAttribute(attr,shown)
   else{
     const p=node.parentElement
     if(p?.tagName==='OPTION'&&!p.hasAttribute('value'))p.value=p.textContent
     node.data=shown
   }
 }
 const exclude='script,style,noscript,a[href^="http"],[translate="no"]'
 function visit(node){
   if(!node.isConnected)return
   if(node.nodeType===3){if(node.parentElement?.tagName!=='TEXTAREA')update(node,'');return}
   if(node.nodeType!==1||node.matches(exclude))return
   for(const a of attrs)if(node.hasAttribute(a))update(node,a)
   for(const child of node.childNodes)visit(child)
 }
 function refresh(records){
   for(const r of records){
     const target=r.target.nodeType===3?r.target.parentElement:r.target
     if(!target?.isConnected||target.closest(exclude))continue
     if(r.type==='childList'){for(const n of r.addedNodes)visit(n)}
     else if(r.type==='attributes')update(target,r.attributeName)
     else if(target.tagName!=='TEXTAREA')update(r.target,'')
   }
 }
 const observer=new MutationObserver(refresh)
 observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs})
 function choose(next,persist=true){
   lang=next==='zh'?'zh':'en'
   doc.documentElement.lang=lang==='zh'?'zh-CN':'en'
   if(persist)try{root.localStorage.setItem(key,lang)}catch{}
   try{root.chrome?.webview?.postMessage('motor-lang:'+lang)}catch{}
   const el=doc.getElementById('language')
   if(el)el.value=lang
   doc.getElementById('ac-root')?.dispatchEvent(new Event('languagechange'))
   doc.getElementById('material-book')?.dispatchEvent(new Event('languagechange'))
   doc.getElementById('pm-root')?.dispatchEvent(new Event('languagechange'))
   visit(doc.body)
 }
 function control(){
   return '<select id="language" translate="no" aria-label="Language / 语言" title="Language / 语言"><option lang="en" value="en"'+(lang==='en'?' selected':'')+'>English</option><option lang="zh-CN" value="zh"'+(lang==='zh'?' selected':'')+'>中文</option></select>'
 }
 function display(s){return lang==='en'?en(s):s}
 function report(s,protectedText=[]){
   if(lang==='zh')return s
   const keep=protectedText.filter(t=>t&&zh.test(t)).sort((a,b)=>b.length-a.length)
   for(const [i,t] of keep.entries())s=s.replaceAll(t,()=>'\uE000'+i+'\uE001')
   s=s.split(/([\r\n\t\u3000]+)/).map(en).join('')
   for(const [i,t] of keep.entries())s=s.replaceAll('\uE000'+i+'\uE001',()=>t)
   return s
 }
 function svg(s){
   if(lang==='zh')return s
   return s.replace(/((?:aria-label|title)=")([^"]*)(")|(>)([^<>]*)(<)/g,(s,a,b,c,d,e,f)=>
     (a||d)+en(b??e).replace(/&(?!(?:amp|lt|gt|quot|#39);)/g,'&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')+(c||f))
 }
 root.MMI18n={get lang(){return lang},control,choose,display,report,svg,english:en}
 choose(lang,false)
})(globalThis)
