// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Track an explicit source allowlist so an extracted ZIP works offline, outside Git.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..'),manifest='tools/source-files.txt'
const file=path.join(root,manifest)
const refresh=process.argv[2]==='--refresh'
const hasGit=fs.existsSync(path.join(root,'.git'))
function check(names){
 assert.ok(names.length&&new Set(names).size===names.length,'Duplicate or empty source list')
 for(const required of ['LICENSE','NOTICE.md','package.json','README.md',manifest,'tools/package-windows.ps1',
   'docs/user-guide.md','tools/package-web.ps1','workbench/release/guide.cjs',
   'workbench/app.js','workbench/windows/Program.cs','workbench/build.cjs','tools/package-materials.ps1','docs/material-library.md',
   'workbench/pm-magnet-db.js','workbench/pm-grade-db.js','workbench/material-pack.cjs','third-party/field-data-notices.txt',
   'workbench/material-import.js','workbench/material-shelf.js','workbench/open-modelica.js','workbench/material-shelf-view.js',
   'workbench/material-shelf.css','third-party/modelica-notices.txt','docs/private-materials.md','docs/open-material-sources.md',
   'tools/ufsc-source.py','tools/hefmag-source.cjs','tools/rebuild-experiments.py','workbench/experimental-materials.js',
   'workbench/experiment-view.js','workbench/experiment-pack.cjs','workbench/ufsc-data.js','workbench/hefmag-data.js',
   'workbench/open-stress.js','workbench/open-ribbon.js','third-party/ufsc-notices.txt','third-party/hefmag-notices.txt',
   'third-party/stress-notices.txt','third-party/ribbon-notices.txt','docs/experiments.md','docs/hefmag.md','docs/other-experiments.md']){
   assert.ok(names.includes(required),'Missing source file: '+required)
 }
 for(const name of names){
   assert.ok(!/[\x00-\x1f:\\]|(^|\/)(?:\.{0,2}|\.git|\.env[^/]*|node_modules|private|outputs|obj|dist|test-results)(?:\/|$)|\.(?:exe|dll|zip|nupkg|pem|key|pfx|log|mdb|amat|gdb|h-b|db0|mm-material\.json|mm-loss\.csv|motor\.json)$/i.test(name),'Not a source path: '+name)
   if(name===manifest&&refresh)continue
   const f=path.join(root,name)
   assert.ok(fs.lstatSync(f).isFile()&&!path.relative(fs.realpathSync(root),fs.realpathSync(f)).startsWith('..'),'Invalid source: '+name)
 }
}
let tracked
if(hasGit){
 const result=require('node:child_process').execFileSync('git',['ls-files','--cached','-z'],{cwd:root,encoding:'utf8',windowsHide:true})
 tracked=[...new Set([...result.split('\0').filter(Boolean),manifest])].sort()
}
if(refresh){
 assert.ok(hasGit,'Run --refresh in a Git checkout after staging the intended files')
 check(tracked)
 fs.writeFileSync(file,tracked.join('\n')+'\n')
}
const list=fs.readFileSync(file,'utf8').trimEnd().split(/\r?\n/)
check(list)
if(hasGit)assert.deepEqual(list,tracked,'Source list changed. Review git ls-files and run node tools/source-files.cjs --refresh')
console.log('Source list verified:',list.length,'files')
