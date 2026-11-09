#!/usr/bin/env node

/*
 * Browser smoke test for the daily maintenance workflows added to BOT_list.
 * Usage: UI_URL=http://127.0.0.1:8095 CDP_PORT=9228 node tests/ui_maintenance_smoke.js
 */

const uiUrl=process.env.UI_URL||"http://127.0.0.1:8095";
const cdpPort=process.env.CDP_PORT||"9228";
const checks=[];
const errors=[];
let ws=null;   // 断言失败时也要关闭 CDP socket，否则进程挂到编排器超时

function assert(ok,label,detail=""){
  if(!ok) throw new Error(`${label}${detail?`: ${detail}`:""}`);
  checks.push(label);
}

async function main(){
  const target=await fetch(`http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent(uiUrl)}`,{method:"PUT"}).then(r=>r.json());
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let nextId=0;
  const pending=new Map();
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++nextId;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));
  });
  ws.onmessage=event=>{
    const msg=JSON.parse(event.data);
    if(msg.id&&pending.has(msg.id)){
      const p=pending.get(msg.id);pending.delete(msg.id);
      if(msg.error)p.reject(new Error(msg.error.message));else p.resolve(msg.result);
      return;
    }
    if(msg.method==="Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails?.text||"Runtime exception");
    if(msg.method==="Runtime.consoleAPICalled"&&msg.params.type==="error") errors.push(msg.params.args?.map(a=>a.value||a.description).join(" ")||"console.error");
    if(msg.method==="Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog",{accept:true}).catch(()=>{});
  };

  const evalJs=async expression=>{
    const out=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true,userGesture:true});
    if(out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description||out.exceptionDetails.text);
    return out.result.value;
  };
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const waitFor=async(expression,label,timeout=6000)=>{
    const started=Date.now();
    while(Date.now()-started<timeout){
      if(await evalJs(expression)) return;
      await pause(80);
    }
    throw new Error(`等待超时：${label}`);
  };
  const clickText=(selector,text)=>evalJs(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.textContent.includes(${JSON.stringify(text)}));if(!el)return false;el.click();return true})()`);
  const setValue=(selector,value)=>evalJs(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return false;el.value=${JSON.stringify(value)};el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));return true})()`);

  await send("Runtime.enable");
  await send("Page.enable");
  await waitFor("typeof state!=='undefined'&&state.inventory.length>0","应用初始化");
  assert(await evalJs("document.querySelector('h1')?.textContent.length>0"),"应用可加载");

  // Add an intentionally low-stock item with a physical location.
  await evalJs("nav('inventory')");
  assert(await clickText("button","添加元器件"),"打开新增库存表单");
  await setValue("#f_name","UI回归定位件");
  await setValue("#f_model","LOC-TEST-01");
  await setValue("#f_pkg","TEST-PKG");
  await setValue("#f_location","A柜-2层");
  await setValue("#f_qty","2");
  await setValue("#f_min_stock","5");
  await setValue("#f_target_stock","12");
  assert(await clickText(".modal-foot button","保存"),"保存带位置的库存项");
  await waitFor("state.inventory.some(i=>i.name==='UI回归定位件'&&i.location==='A柜-2层')","库存项保存");
  assert(await evalJs("document.querySelector('#main').textContent.includes('A柜-2层')"),"卡片显示存放位置");

  // Table, location filtering, global search and stocktake search.
  assert(await clickText(".view-toggle button","表格"),"切换库存表格");
  assert(await evalJs("[...document.querySelectorAll('tr')].some(r=>r.textContent.includes('UI回归定位件')&&r.textContent.includes('A柜-2层'))"),"表格显示存放位置");
  assert(await setValue(".location-filter select","A柜-2层"),"按存放位置筛选");
  assert(await evalJs("state.invLocationFilter==='A柜-2层'&&document.querySelector('#main').textContent.includes('UI回归定位件')"),"位置筛选生效");
  await setValue("#globalSearch","A柜-2层");
  await waitFor("document.querySelector('h1')?.textContent==='搜索结果'","全局位置搜索");
  assert(await evalJs("document.querySelector('#main').textContent.includes('UI回归定位件')"),"位置关键词可搜索库存");
  assert(await evalJs("document.querySelectorAll('.row-actions.always .btn').length>=3"),"搜索结果可直接领用、入库和编辑");
  await setValue("#globalSearch","");
  await pause(250);
  await evalJs("nav('inventory');setInvFilter('location','all')");
  assert(await clickText("button","批量盘点"),"打开批量盘点");
  await setValue("#stocktakeSearch","A柜-2层");
  assert(await evalJs("[...document.querySelectorAll('.stocktake-row')].filter(r=>!r.hidden).length===1&&document.querySelector('.stocktake-row:not([hidden])')?.textContent.includes('UI回归定位件')"),"盘点可按位置定位物料");
  await evalJs("closeModal()");

  // Edit project metadata.
  const projectId=await evalJs("state.projects[0].id");
  await evalJs(`nav('project',${JSON.stringify(projectId)})`);
  assert(await clickText("button","编辑项目"),"打开编辑项目表单");
  await setValue("#p_name","维护回归项目");
  await setValue("#p_desc","验证项目资料可持续维护");
  await setValue("#p_spent","321.5");
  assert(await clickText(".modal-foot button","保存"),"保存项目资料");
  await waitFor("document.querySelector('h1')?.textContent==='维护回归项目'","项目资料刷新");
  assert(await evalJs("state.projects.find(p=>p.id==="+JSON.stringify(projectId)+")?.spent===321.5"),"项目预算字段已更新");

  // Add, edit, reject duplicate, and delete a BOM row.
  assert(await clickText("button","添加 BOM 项"),"打开新增 BOM 表单");
  await setValue("#b_ref","BTEST1");
  await setValue("#b_name","定位蜂鸣器");
  await setValue("#b_model","BUZZ-01");
  await setValue("#b_pkg","TH");
  await setValue("#b_qty","2");
  await setValue("#b_note","维护测试条目");
  assert(await clickText(".modal-foot button","添加"),"新增 BOM 条目");
  await waitFor("[...document.querySelectorAll('tr')].some(r=>r.textContent.includes('BTEST1'))","BOM 新增渲染");
  assert(await evalJs(`(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.textContent.includes('BTEST1'));row?.querySelector('button[title="编辑"]')?.click();return !!row})()`),"打开编辑 BOM 表单");
  await setValue("#b_name","定位蜂鸣器·已修改");
  await setValue("#b_qty","3");
  await setValue("#b_status","已有");
  await clickText(".modal-foot button","保存");
  assert(await evalJs("document.querySelector('#modalOverlay').classList.contains('show')&&document.querySelector('#toast').textContent.includes('状态下拉')"),"编辑表单不能绕过库存领用直接标记已有");
  await setValue("#b_status","待购");
  assert(await clickText(".modal-foot button","保存"),"保存 BOM 修改");
  assert(await evalJs("[...document.querySelectorAll('tr')].some(r=>r.textContent.includes('BTEST1')&&r.textContent.includes('定位蜂鸣器·已修改')&&r.textContent.includes('3'))"),"BOM 修改已渲染");
  await evalJs(`openBomModal(${JSON.stringify(projectId)})`);
  await setValue("#b_ref","BTEST1");
  await setValue("#b_name","重复位号");
  await clickText(".modal-foot button","添加");
  assert(await evalJs("document.querySelector('#modalOverlay').classList.contains('show')&&document.querySelector('#toast').textContent.includes('位号已经存在')"),"重复 BOM 位号被拦截");
  await evalJs("closeModal()");
  assert(await evalJs(`(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.textContent.includes('BTEST1'));row?.querySelector('button[title="删除"]')?.click();return !!row})()`),"删除 BOM 条目");
  await waitFor("![...document.querySelectorAll('tr')].some(r=>r.textContent.includes('BTEST1'))","BOM 删除渲染");

  // Copy the recommendation generated from min/target stock and location.
  await evalJs("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.__copiedRestock=t;return Promise.resolve();}}});nav('consumption')");
  assert(await clickText("button","复制清单"),"复制补货建议");
  await waitFor("typeof window.__copiedRestock==='string'","剪贴板写入");
  const copied=await evalJs("window.__copiedRestock");
  assert(copied.includes("UI回归定位件")&&copied.includes("×10")&&copied.includes("A柜-2层"),"补货清单包含建议数量与位置",copied);

  // Persisted API state and mobile layout.
  await pause(900);
  const serverData=await fetch(`${uiUrl}/api/data`).then(r=>r.json());
  assert(serverData.inventory.some(i=>i.name==="UI回归定位件"&&i.location==="A柜-2层"),"位置字段已持久化");
  const savedProject=serverData.projects.find(p=>p.id===projectId);
  assert(savedProject?.name==="维护回归项目"&&!savedProject.bom.some(b=>b.refDes==="BTEST1"),"项目修改及 BOM 删除已持久化");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evalJs("nav('inventory');setInvView('card')");
  assert(await evalJs("document.documentElement.scrollWidth<=window.innerWidth+1"),"手机宽度页面无横向溢出");
  assert(await evalJs("getComputedStyle(document.querySelector('#syncStatus')).display!=='none'"),"手机端保存状态保持可见");
  await evalJs("openInventoryModal(state.inventory.find(i=>i.name==='UI回归定位件').id)");
  assert(await evalJs("(()=>{const r=document.querySelector('#modal').getBoundingClientRect();return r.left>=-1&&r.right<=window.innerWidth+1&&!!document.querySelector('#f_location')})()"),"手机端库存编辑表单完整可见");
  await evalJs("closeModal()");
  assert(errors.length===0,"浏览器无脚本异常",errors.join(" | "));

  console.log(JSON.stringify({ok:true,checks:checks.length,details:checks},null,2));
  ws.close();
}

main().catch(error=>{
  console.error(JSON.stringify({ok:false,checks:checks.length,passed:checks,error:error.stack,errors},null,2));
  try{ws?.close();}catch(e){}
  process.exit(1);
});
