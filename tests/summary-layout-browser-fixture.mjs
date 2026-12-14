// Manual layout regression fixture: node tests/summary-layout-browser-fixture.mjs
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const preview = execFileSync(process.execPath, [fileURLToPath(new URL('./summary-modal.cjs',import.meta.url)), '--preview'], {encoding:'utf8'});
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1:27870');
  const font=Math.max(12,Math.min(24,Number(url.searchParams.get('font'))||16));
  res.setHeader('Content-Type','text/html;charset=utf-8');
  res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Summary slider layout fixture</title>
    <style>body{margin:0;font:${font}px/1.5 sans-serif;background:#181818;--SmartThemeBlurTintColor:#181818;--SmartThemeBodyColor:#ddd;--SmartThemeBorderColor:#777}button,input,textarea{font:inherit}button{background:#252525;color:#ddd;border:1px solid #555}h3{font-size:1.17em}</style>
    <body><script>
    const previewResult=${preview.trim().replace(/;\s*$/,'')};
    window.fixture={previewResult,compare(){
      const panel=document.querySelector('.scene-draw-summary-modal-panel');
      const group=document.querySelector('.scene-draw-lora-sliders');
      const field=group.lastElementChild;
      const baselineStyle=document.createElement('style');
      baselineStyle.textContent='.scene-draw-lora-sliders{gap:10px}.scene-draw-lora-slider{gap:4px;line-height:inherit}.scene-draw-lora-slider input[type="range"]{height:24px}';
      const measure=()=>({panel:panel.getBoundingClientRect().height,content:panel.scrollHeight,sliders:group.getBoundingClientRect().height,rangeWidths:[...group.querySelectorAll('input')].filter(i=>i.getBoundingClientRect().width>0).map(i=>i.getBoundingClientRect().width)});
      field.style.display='none';document.head.append(baselineStyle);
      const before=measure();
      baselineStyle.remove();field.style.display='';
      const after=measure();
      if(after.panel>before.panel+.5||after.content>before.content+.5)throw new Error('Four-slider popup grew: '+JSON.stringify({before,after}));
      return {viewport:[innerWidth,innerHeight],font:${font},before,after};
    }};
    </script>`);
}).listen(27870,'127.0.0.1',()=>console.log('Summary layout fixture: http://127.0.0.1:27870/'));
