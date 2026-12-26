// Manual download regression: node tests/chat-export-browser-fixture.mjs
import fs from 'node:fs';
import http from 'node:http';
const source=fs.readFileSync(new URL('../index.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../style.css',import.meta.url),'utf8');
const exporter=fs.readFileSync(new URL('../chat-export.js',import.meta.url),'utf8');
const field=source.slice(source.indexOf('function settingField('),source.indexOf('function inputFor('));
const status=source.slice(source.indexOf('function statusLine('),source.indexOf('function modelSelect('));
const ui=source.slice(source.indexOf('function addHeading('),source.indexOf('function addSettings('));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64');
const requests=[];
http.createServer((req,res)=>{
  if(req.url==='/chat-export.js'){res.setHeader('Content-Type','text/javascript;charset=utf-8');res.end(exporter);return;}
  if(req.url==='/requests'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(requests));return;}
  if(req.url.startsWith('/image/')){requests.push(req.url);res.setHeader('Content-Type','image/png');res.end(png);return;}
  res.setHeader('Content-Type','text/html;charset=utf-8');
  res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chat ZIP export fixture</title><style>${css}body{margin:16px;background:#191919;color:#ddd;font:16px sans-serif}button{font:inherit;color:inherit;background:#282828;border:1px solid #666;border-radius:6px}</style><body>
    <details id="scene-draw-settings" open><summary>本轮生图设置</summary><div class="scene-draw-settings-content"></div></details>
    <script>
    const gallery=message=>Array.from({length:8},(_,i)=>({url:'/image/'+message+'-'+(i+1)+'.png',prompt:'场景 '+message+' 图片 '+(i+1),config:{width:900,height:1600,aspectRatio:'9:16'}}));
    const chat=[{is_user:true,mes:'用户消息'},{mes:'AI 第一条',extra:{sceneDrawImages:gallery(1),sceneDrawImageIndex:7}},{mes:'AI 第二条',extra:{sceneDrawImages:gallery(2),sceneDrawImageIndex:0}}];
    const getContext=()=>({chatId:'导出测试',name1:'用户',name2:'角色',chatMetadata:{fixture:true}});
    const notify=()=>{};
    ${field}
    ${status}
    ${ui}
    addChatExportSettings(document.querySelector('.scene-draw-settings-content'));
    </script>`);
}).listen(27871,'127.0.0.1',()=>console.log('Chat export fixture: http://127.0.0.1:27871/'));
