const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { crc32 } = require('node:zlib');
const root = path.resolve(__dirname,'..');
const source = fs.readFileSync(path.join(root,'chat-export.js'),'utf8');
const indexSource = fs.readFileSync(path.join(root,'index.js'),'utf8');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64');

function unzipStored(buffer) {
  const end = buffer.length - 22;
  assert.equal(buffer.readUInt32LE(end),0x06054b50);
  const count = buffer.readUInt16LE(end+10);
  const start = buffer.readUInt32LE(end+16);
  const size = buffer.readUInt32LE(end+12);
  const files = new Map();
  let cursor = start;
  for(let i=0;i<count;i++) {
    assert.equal(buffer.readUInt32LE(cursor),0x02014b50);
    assert.equal(buffer.readUInt16LE(cursor+8),0x800,'Archive filenames use UTF-8');
    assert.equal(buffer.readUInt16LE(cursor+10),0,'Original images are stored without recompression');
    const nameLength=buffer.readUInt16LE(cursor+28);
    const name=buffer.subarray(cursor+46,cursor+46+nameLength).toString('utf8');
    assert(!name.includes('..') && !name.startsWith('/'));
    const offset=buffer.readUInt32LE(cursor+42);
    assert.equal(buffer.readUInt32LE(offset),0x04034b50);
    const length=buffer.readUInt32LE(cursor+24);
    assert.equal(buffer.readUInt32LE(offset+22),length);
    const data=buffer.subarray(offset+30+buffer.readUInt16LE(offset+26),offset+30+buffer.readUInt16LE(offset+26)+length);
    if(crc32)assert.equal(crc32(data),buffer.readUInt32LE(cursor+16),'Independent zlib CRC check');
    files.set(name,data);
    cursor+=46+nameLength;
  }
  assert.equal(cursor,start+size);
  assert.equal(cursor,end);
  return files;
}

(async()=>{
  const module = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const {parseImageSelection,buildChatArchive}=module;
  assert.equal(parseImageSelection(''),null);
  assert.equal(parseImageSelection('  '),null);
  assert.deepEqual(parseImageSelection('3,1，3、2  5'),[1,2,3,5]);
  for(const value of ['0','-1','1.5','1,abc','1-3','9007199254740992'])assert.throws(()=>parseImageSelection(value),/图片序号/);
  const images=Array.from({length:8},(_,i)=>({url:'/gallery-a-'+(i+1)+'.png',prompt:'提示词 '+(i+1)+' 🌈',config:{width:900,height:1600,aspectRatio:'9:16',loraControls:{character:'role-'+i}}}));
  const messages=[
    {is_user:true,mes:'用户原文',send_date:'original-date'},
    {is_user:false,mes:'第一条 AI 原文',extra:{sceneDrawImages:images,sceneDrawImageIndex:7,sceneDrawImage:images[7].url,sceneDrawConfig:{prompt:'latest draft',aspectRatio:'1:1'},otherExtension:{keep:true}},swipe_info:[{extra:{sceneDrawImage:'/not-exported.png'}}]},
    {is_system:true,mes:'系统原文'},
    {is_user:false,mes:'第二条 AI 原文',extra:{sceneDrawImages:[{url:'/b-1.png',prompt:'b1'},{url:'/b-2.png',prompt:'b2'}],sceneDrawImageIndex:1,sceneDrawImage:'/b-2.png'}},
    {is_user:false,mes:'空图集',extra:{sceneDrawImages:[],sceneDrawImage:'/deleted.png'}},
    {is_user:false,mes:'旧版单张图',extra:{sceneDrawImage:'/legacy.png',sceneDrawPrompt:'legacy scene'}}
  ];
  const unchanged=JSON.stringify(messages);
  const chatInfo={chatId:'测试聊天',userName:'用户',characterName:'角色',metadata:{custom:'保留'}};
  const requests=[]; const progress=[];
  const loadImage=async url=>{requests.push(url);return new Blob([png],{type:'image/png'});};
  const result=await buildChatArchive({messages,chatInfo,selection:[1],loadImage,onProgress:value=>progress.push(value)});
  const bytes=Buffer.from(await result.blob.arrayBuffer());
  const files=unzipStored(bytes);
  const lines=files.get('chat.jsonl').toString('utf8').trimEnd().split('\n').map(JSON.parse);
  assert.equal(lines.length,messages.length+1,'Every user, AI and system message is retained');
  assert.deepEqual(lines.slice(1).map(m=>m.mes),messages.map(m=>m.mes));
  assert.deepEqual(requests,['/gallery-a-1.png','/b-1.png','/legacy.png'],'Read only image #1 from each gallery');
  assert.equal(result.imageCount,3); assert.equal(result.referenceCount,3);
  assert.equal(result.fallbackDimensions,2);
  assert.equal(lines[0].scene_draw_export.message_count,6);
  assert.deepEqual(lines[0].scene_draw_export.image_selection,[1]);
  assert.deepEqual(lines[0].chat_metadata,{custom:'保留'});
  assert(files.has('images/'));
  assert.equal(files.size,5);
  const first=lines[2].extra.sceneDrawImages[0];
  assert.equal(first.prompt,images[0].prompt);
  assert.equal(first.sourceImageIndex,1);
  assert.equal(first.config.width,900,'Use per-image generation size, not the message latest draft or actual file size');
  assert.equal(first.config.height,1600);
  assert.equal(first.configSource,'image_generation');
  assert.deepEqual(first.imageSize,{width:1,height:1});
  assert.deepEqual(files.get(first.url),png,'Keep original image bytes');
  assert.equal(lines[2].extra.sceneDrawImage,first.url);
  assert.equal(lines[2].extra.sceneDrawImageIndex,0);
  assert.deepEqual(lines[2].extra.otherExtension,{keep:true});
  assert.equal(lines[2].extra.sceneDrawConfig.prompt,'latest draft','Original saved message configuration is retained separately');
  assert.equal(lines[2].swipe_info[0].extra.sceneDrawImage,undefined,'Do not leave dangling plugin image links in swipe metadata');
  assert.equal(lines[4].extra.sceneDrawImages[0].configSource,'image_dimensions');
  assert.deepEqual(lines[4].extra.sceneDrawImages[0].config,{width:1,height:1});
  assert.equal(lines[5].extra.sceneDrawImages,undefined,'An empty canonical gallery cannot resurrect a deleted legacy pointer');
  assert.equal(JSON.stringify(messages),unchanged,'Export never changes the live chat or its gallery');
  assert.equal(progress.at(-1).completed,3);
  const subset=await buildChatArchive({messages,chatInfo,selection:[1,3],loadImage});
  const subsetLines=unzipStored(Buffer.from(await subset.blob.arrayBuffer())).get('chat.jsonl').toString().trim().split('\n').map(JSON.parse);
  assert.deepEqual(subsetLines[2].extra.sceneDrawImages.map(image=>image.sourceImageIndex),[1,3]);
  assert.equal(subsetLines[4].extra.sceneDrawImages.length,1,'A missing requested index is skipped, not renumbered');
  const all=await buildChatArchive({messages,chatInfo,loadImage});
  assert.equal(all.imageCount,11,'Blank selection exports all active gallery images');
  const none=await buildChatArchive({messages,chatInfo,selection:[99],loadImage:()=>{throw new Error('must not fetch');}});
  assert.equal(none.imageCount,0);
  assert.equal(unzipStored(Buffer.from(await none.blob.arrayBuffer())).size,2,'An empty selection still has JSONL and the image directory');
  const duplicate=[{mes:'one',extra:{sceneDrawImages:[images[0],images[0]]}},{mes:'two',extra:{sceneDrawImages:[images[0]]}}];
  const duplicateRequests=[];
  const dedup=await buildChatArchive({messages:duplicate,chatInfo,loadImage:async url=>{duplicateRequests.push(url);return new Blob([png]);}});
  assert.equal(dedup.imageCount,1);assert.equal(dedup.referenceCount,3);assert.equal(duplicateRequests.length,1);
  const controller=new AbortController();controller.abort();
  await assert.rejects(buildChatArchive({messages,chatInfo,signal:controller.signal,loadImage:()=>{throw new Error('must not fetch');}}),error=>error.name==='AbortError');
  const midway=new AbortController();
  await assert.rejects(buildChatArchive({messages,chatInfo,selection:[1],signal:midway.signal,loadImage:async()=>{midway.abort();return new Blob([png]);}}),error=>error.name==='AbortError');
  await assert.rejects(buildChatArchive({messages,chatInfo,selection:[1],loadImage:async()=>{throw new Error('HTTP 404');}}),/消息 1.*第 1 张.*404/);
  await assert.rejects(buildChatArchive({messages,chatInfo,selection:[1],loadImage:async()=>new Blob(['<html>login</html>'])}),/不是可识别/);
  if(process.argv[2]==='--write-zip')fs.writeFileSync(process.argv[3],bytes);

  // Settings UI: cancellation remains available while the export module is still loading.
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.value='';}
    append(...children){this.children.push(...children);}
    addEventListener(name,handler){this.events[name]=handler;}
  }
  const content=new Element('div'),downloads=[],notices=[];
  let releaseImport;
  const context=vm.createContext({
    document:{createElement:tag=>new Element(tag)},chat:messages,AbortController,DOMException,
    addHeading:text=>({text}),statusLine:()=>new Element('status'),settingField:(label,input)=>({label,input}),
    setStatus:(element,ok,text)=>{element.textContent=text;},notify:(...args)=>notices.push(args),
    getContext:()=>({chatId:'original-chat',name1:'user',name2:'AI',chatMetadata:{keep:true}}),
    loadExportModule:()=>new Promise(resolve=>{releaseImport=resolve;})
  });
  vm.runInContext(indexSource.slice(indexSource.indexOf('function addChatExportSettings('),indexSource.indexOf('function addSettings(')).replace("await import('./chat-export.js')",'await loadExportModule()'),context);
  context.addChatExportSettings(content);
  const input=content.children[1].input,button=content.children[2],status=content.children[3];
  const uiModule={parseImageSelection,buildChatArchive:async options=>{
    assert.equal(options.chatInfo.chatId,'original-chat');
    assert.deepEqual(Array.from(options.selection),[1]);
    assert.equal(options.messages[1].mes,'第一条 AI 原文');
    options.onProgress({completed:3,total:3});return result;
  },downloadArchive:(...args)=>downloads.push(args)};
  input.value='1';
  const cancelled=button.events.click();
  assert(input.disabled);assert.equal(button.textContent,'取消导出');
  await button.events.click();releaseImport(uiModule);await cancelled;
  assert.equal(downloads.length,0,'A second click cancels even during dynamic import');
  assert.equal(status.textContent,'导出已取消。');assert(!input.disabled);
  const exporting=button.events.click();
  context.chat=[{mes:'different chat'}];
  context.getContext=()=>({chatId:'changed-chat'});
  releaseImport(uiModule);await exporting;
  assert.equal(downloads.length,1,'Export uses the clicked chat snapshot after a chat switch');
  assert.equal(downloads[0][1],'original-chat-图片1');
  assert.equal(button.textContent,'导出当前聊天 ZIP');assert(!input.disabled);
  console.log('Chat ZIP export: original indices, all messages, image prompts/sizes/relative paths, ZIP CRC, deduplication, cancellation, failures and chat snapshots passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
