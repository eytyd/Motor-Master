// SPDX-License-Identifier: GPL-3.0-only
// Resolve both the build and its offline tests to the same artifact.
// Never overwrite the last released EXE or HTML during development.
const path=require('node:path')
const version='1.1.0-beta.7'
function previewPath(demo=false){
  return path.resolve(__dirname,'../Motor Master v'+version,demo?'beta':'','Motor Master.html')
}
previewPath.version=version
module.exports=previewPath
