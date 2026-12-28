// SPDX-License-Identifier: GPL-3.0-only
// Render the small Markdown subset used by docs/user-guide.md, without a network dependency.
'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../..')
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const inline=s=>escape(s).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')
const cells=line=>line.slice(1,-1).split('|').map(x=>inline(x.trim()))
module.exports=function guide(){
 const doc='docs/user-guide.md'
 const files=new Set([doc,'docs/open-material-sources.md','docs/models.md','docs/testing.md','docs/windows.md',
   'workbench/pm-grade-db.js','workbench/pm-magnet-db.js'])
 const lines=fs.readFileSync(path.join(root,doc),'utf8').trim().split(/\r?\n/)
 const title=escape(lines.shift().replace(/^# /,''))
 const body=[],links=[]
 let section=0
 for(let i=0;i<lines.length;i++){
   const s=lines[i].trim()
   if(!s)continue
   if(s.startsWith('## ')){
     const id='ch'+(++section), heading=inline(s.slice(3))
     links.push('<a href="#'+id+'">'+heading+'</a>')
     body.push((section===1?'</header>':'</section>')+'<section id="'+id+'"><h2>'+heading+'</h2>')
   }else if(s.startsWith('### ')){
     body.push('<h3>'+inline(s.slice(4))+'</h3>')
   }else if(s.startsWith('> ')){
     body.push('<aside>'+inline(s.slice(2))+'</aside>')
   }else if(s.startsWith('![')){
     const m=s.match(/^!\[([^\]]+)\]\((images\/[\w-]+\.png)\)$/)
     assert.ok(m,'Expected local illustration: '+s)
     const asset='docs/'+m[2],alt=escape(m[1])
     files.add(asset)
     const encoded=fs.readFileSync(path.join(root,asset)).toString('base64')
     body.push('<figure><button class="zoom" aria-label="放大图片　'+alt+'"><img src="data:image/png;base64,'+encoded+'" alt="'+alt+'"></button><figcaption>'+alt+'</figcaption></figure>')
   }else if(s.startsWith('|')){
     const h=cells(s)
     assert.ok(/^\|[ |:-]+\|$/.test(lines[++i]))
     const rows=[]
     while(lines[i+1]?.startsWith('|')){
       const row=cells(lines[++i])
       assert.equal(row.length,h.length)
       rows.push('<tr><td>'+row.join('</td><td>')+'</td></tr>')
     }
     body.push('<div class="table"><table><thead><tr><th scope="col">'+h.join('</th><th scope="col">')+'</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>')
   }else if(/^(?:-|\d+\.) /.test(s)){
     const ol=s.startsWith('-')?'ul':'ol', pattern=ol==='ol'?/^\d+\. /:/^- /
     const entries=[inline(s.replace(pattern,''))]
     while(pattern.test(lines[i+1]))entries.push(inline(lines[++i].replace(pattern,'')))
     body.push('<'+ol+'><li>'+entries.join('</li><li>')+'</li></'+ol+'>')
   }else body.push('<p>'+inline(s)+'</p>')
 }
 assert.ok(section>=13&&files.has('docs/images/servo.png')&&files.has('docs/images/bldc.png'))
 const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
*{box-sizing:border-box}html{scroll-padding-top:20px}body{margin:0;background:#f3f4f1;color:#252823;font:16px/1.8 "Segoe UI","Microsoft Yahei",sans-serif}
.shell{display:grid;grid-template-columns:290px minmax(0,1fr);max-width:1330px;margin:auto;align-items:start}
nav{position:sticky;top:0;max-height:100vh;overflow:auto;background:#1d211f;color:white;padding:25px 18px 24px;min-height:100vh}
.brand{font-size:22px;letter-spacing:.3px;font-weight:750;display:flex;gap:12px;align-items:center;padding-left:7px}
.brand b{width:26px;height:26px;border:5px double #ffda13;outline:2px dashed #ffda13;outline-offset:2px;border-radius:50%}
nav small{color:#e1c550;display:block;margin:10px 8px 15px;font-size:13px;letter-spacing:1.5px}
input,button{font:inherit;color:inherit;border:0;border-radius:6px}button{cursor:pointer}input{width:100%;min-width:0;background:#fafaf7;padding:7px 12px;color:#21241f;font-size:15px}
#matches{font-size:13px;color:#cbd0c5;padding:9px 6px;min-height:40px}
a{display:block;color:#f3f3f2;font-size:14px;text-decoration:none;padding:7px 9px;border-radius:5px}
a:hover,a[aria-current]{background:#ffda13;color:#181a17}a[hidden]{display:none}
.actions{border-top:1px solid #4a4e48;display:flex;gap:8px;margin-top:17px;padding-top:16px}.actions button{flex:1;background:#383f3b;font-size:14px;padding:6px 3px}
main{min-width:0;padding:32px clamp(16px,3vw,48px) 64px;overflow-wrap:anywhere}section,header{background:white;padding:clamp(18px,3.3vw,46px);border:1px solid #dbded6;border-radius:12px;margin:0 0 22px}
header{border-top:7px solid #ffda13}h1,h2,h3{line-height:1.4;margin-top:0;color:#161a16}h1{font-size:clamp(27px,3.2vw,42px);margin-bottom:.5em}
h2{font-size:clamp(22px,2vw,28px);margin-bottom:24px;border-left:6px solid #ffda13;padding-left:14px}h3{font-size:19px;margin:1.6em 0 .5em}
p{margin:12px 0}aside{background:#fff7cc;border-left:4px solid #f4c600;border-radius:4px;margin:20px 0 0;padding:13px 17px}
code{font: .9em/1.65 Consolas,monospace;color:#293e41;background:#ebf0ef;border-radius:3px;padding:1px 4px}
ol,ul{padding-left:1.6em}li{padding-left:5px;margin:10px 0}li::marker{color:#806200;font-weight:700}
.table{overflow:auto;border:1px solid #dfe2dc;border-radius:7px;margin:20px 0}table{border-collapse:collapse;width:100%;font-size:15px;line-height:1.6}
td,th{text-align:left;vertical-align:top;padding:11px 14px}th{background:#2b332e;color:white}td:first-child{font-weight:600;width:25%}tr:nth-child(even){background:#f4f6f2}
figure{margin:24px 0}img{display:block;max-width:100%}.zoom{padding:0;cursor:zoom-in;border:1px solid #dbded8;overflow:hidden;width:100%;background:none}
figcaption{color:#555f56;font-size:14px;text-align:center}dialog{background:#fafafa;max-width:98vw;max-height:98vh;border:none;border-radius:10px;padding:8px}
dialog::backdrop{background:#101411d9}dialog img{max-width:none;width:auto}dialog button{position:sticky;left:8px;top:4px;background:#ffda13;color:#161a16;padding:5px 16px}
#empty{background:#fff;padding:25px;border-radius:10px}button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #297fc5}
@media(max-width:960px){.shell{display:block}nav{position:relative;min-height:0;max-height:none;padding:18px}#toc{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(235px,100%),1fr))}.actions{margin-top:10px;padding-top:10px}main{padding:16px 10px}td,th{padding:8px;font-size:14px}body{font-size:15px}}
@media print{nav,dialog,#empty{display:none!important}.shell{display:block}body{background:white;color:black;font-size:10.5pt;line-height:1.55}main{padding:0}header,section{display:block!important;border:0;margin:0;padding:0}section{break-before:page}figure,tr,aside{break-inside:avoid}h2,h3{break-after:avoid}.table{overflow:visible}td,th{color:black;border:1px solid #bbb;padding:6px;font-size:10pt}img{max-height:130mm;object-fit:contain;margin:auto}h2{font-size:17pt}h3{font-size:13pt}}
</style></head><body id="top"><div class="shell">
<nav aria-label="手册目录"><div class="brand"><b></b>Motor Master</div><small>离线使用手册　/　${section} 章</small>
<input id="search" type="search" aria-label="搜索章节" placeholder="搜索章节，例如　槽满率"><div id="matches" role="status">选择章节，点击截图可放大</div>
<div id="toc">${links.join('\n')}</div>
<div class="actions"><button id="reset">全部章节</button><button id="print">打印全册</button></div></nav>
<main><div id="empty" hidden>没有匹配的章节。请改用较短的词或选择「全部章节」。</div><header><h1>${title}</h1>
${body.join('\n')}</section></main></div>
<dialog aria-label="放大截图"><button autofocus>关闭　Esc</button><img alt=""></dialog>
<script>
const find=s=>document.querySelector(s),items=[...document.querySelectorAll('section')],toc=[...document.querySelectorAll('#toc a')]
const search=find('#search'),modal=find('dialog')
function filter(){
 const term=search.value.trim().toLowerCase()
 let n=0
 items.forEach((s,i)=>{
   const on=!term||s.textContent.toLowerCase().includes(term)
   toc[i].hidden=s.hidden=!on
   if(on)n++
 })
 find('header').hidden=!!term
 find('#empty').hidden=!!n
 find('#matches').textContent=term?'找到 '+n+' 章　·　点击标题跳转':'选择章节，点击截图可放大'
}
search.oninput=filter
search.onkeydown=e=>{if(e.key==='Enter')toc.find(a=>!a.hidden)?.click()}
find('#reset').onclick=()=>{search.value='';filter();location.hash='top';window.scrollTo(0,0)}
find('#print').onclick=()=>window.print()
document.querySelectorAll('.zoom').forEach(b=>b.onclick=()=>{
 const img=modal.querySelector('img')
 img.src=b.firstElementChild.src;img.alt=b.firstElementChild.alt;modal.showModal();modal.scrollTo(0,0)
})
modal.querySelector('button').onclick=()=>modal.close()
function active(){
 let id=''
 for(const s of items)if(!s.hidden&&s.getBoundingClientRect().top<100)id=s.id
 for(const a of toc)if(a.hash==='#'+id)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')
}
window.addEventListener('scroll',active,{passive:true})
filter();active()
</script></body></html>
`
 return {filename:'Motor Master 使用手册.html',files:[...files],html}
}
