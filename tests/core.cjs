const fs=require('fs'),assert=require('node:assert/strict')
eval(fs.readFileSync('web/core.js','utf8')+'\n'+fs.readFileSync('tests/logic.txt','utf8'))
