#!/usr/bin/env node

/*
 * 前端回归测试（AUDIT P3-2）：把第五~七轮修复过的缺陷逐条沉淀为断言，
 * 防止重构 / 拆分 app.js 时悄悄回退。
 *
 * 由 tests/run_ui_tests.js 编排执行（自动起隔离服务 + headless Chrome），
 * 也可手动跑：UI_URL=… CDP_PORT=… node tests/ui_regression.js
 * 夹具约定见 run_ui_tests.js 的 buildFixture()：
 *   needsRestock = i_c1(2≤5) + i_c2(0≤0) = 2 项（停产 / 闲置不参与）
 *   备份目录预置 data-20261028-120000-123.json（r9）与 daily-20261028.json（r8）
 */

const uiUrl = process.env.UI_URL || "http://127.0.0.1:8095";
const cdpPort = process.env.CDP_PORT || "9228";
const checks = [];
const errors = [];
let ws = null;   // 提到模块级：断言失败时也要能关闭，否则进程会挂到编排器超时

function assert(ok, label, detail = "") {
  if (!ok) throw new Error(`${label}${detail ? `: ${detail}` : ""}`);
  checks.push(label);
}

async function main() {
  const target = await fetch(`http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent(uiUrl)}`, { method: "PUT" }).then(r => r.json());
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
  });
  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
      return;
    }
    if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails?.text || "Runtime exception");
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(msg.params.args?.map(a => a.value || a.description).join(" ") || "console.error");
    if (msg.method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
  };

  const evalJs = async expression => {
    process.stderr.write(`[ui] ${String(expression).replace(/\s+/g, " ").slice(0, 80)}\n`);
    const out = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
    return out.result.value;
  };
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const waitFor = async (expression, label, timeout = 6000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (await evalJs(expression)) return;
      await pause(80);
    }
    throw new Error(`等待超时：${label}`);
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await waitFor("typeof state!=='undefined'&&state.inventory.length>0", "应用初始化");
  assert(await evalJs("state.inventory.length===6&&state.projects.length===1"), "夹具加载完整");

  /* ---- 静态资源协商缓存（第四轮）---- */
  {
    const res = await evalJs(`(async()=>{
      const r=await fetch('/static/app.js');
      const etag=r.headers.get('etag');
      const cc=r.headers.get('cache-control')||'';
      const r2=await fetch('/static/app.js',{headers:{'If-None-Match':etag}});
      return {noStore:cc.includes('no-store'), hasValidator:!!(etag||r.headers.get('last-modified')), notModified:r2.status===304};
    })()`);
    assert(!res.noStore && res.hasValidator && res.notModified, "静态资源走协商缓存（不再 no-store，命中 304）", JSON.stringify(res));
  }

  /* ---- 设置页 tab 栏 390px 不溢出（第五轮：CSS 级联修复）---- */
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evalJs("nav('settings')");
  await pause(200);
  assert(await evalJs(`(()=>{
    const bar=document.querySelector('.settings-tabs');
    return bar && [...bar.querySelectorAll('button')].every(b=>b.getBoundingClientRect().right<=window.innerWidth+2);
  })()`), "设置页 4 个 tab 在 390px 视口全部可见");
  await send("Emulation.clearDeviceMetricsOverride");
  await pause(200);

  /* ---- 表格内联编辑：Esc 取消、回车/失焦提交（第五轮）---- */
  await evalJs("nav('inventory');setInvView('table')");
  await pause(200);
  {
    const r = await evalJs(`(()=>{
      const cell=document.querySelector('span.editable[data-field="quantity"]');
      const id=cell.getAttribute('ondblclick').match(/["']([^"']+)["']/)[1];
      const item=state.inventory.find(i=>i.id===id);
      const q0=item.quantity, mov0=state.movements.length;
      editCell(cell,id,'quantity');
      cell.textContent=String(q0+7);
      cell.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      if(cell.dataset.editCancel==='1') saveCell(cell,id,'quantity');   // blur 未触发时手动走同一提交入口
      const escCancelled=item.quantity===q0 && cell.textContent.trim()===String(q0) && state.movements.length===mov0;
      delete cell.dataset.editCancel;
      // 注意：evalJs 的模板字面量会消化反斜杠，这里不用正则
      const attr=cell.getAttribute('onblur')||'';
      return {q0, escCancelled, onblurAttr:attr,
              onblurWired:attr.startsWith('saveCell(this,') && attr.endsWith("'quantity')")};
    })()`);
    assert(r.escCancelled, "内联编辑按 Esc 恢复原值且不落流水", JSON.stringify(r));
    assert(r.onblurWired, "失焦提交入口挂接未变", r.onblurAttr);  }
  {
    const r = await evalJs(`(()=>{
      const cell=document.querySelector('span.editable[data-field="quantity"]');
      const id=cell.getAttribute('ondblclick').match(/["']([^"']+)["']/)[1];
      const item=state.inventory.find(i=>i.id===id);
      const q0=item.quantity, mov0=state.movements.length;
      editCell(cell,id,'quantity');
      cell.textContent=String(q0+1);
      saveCell(cell,id,'quantity');   // 等价于失焦提交（wiring 已单独断言）
      return {committed:item.quantity===q0+1 && state.movements.length===mov0+1};
    })()`);
    assert(r.committed, "内联编辑提交数量并写入调整流水");
  }
  {
    const r = await evalJs(`(()=>{
      const cell=document.querySelector('span.editable[data-field="unitPrice"]');
      const id=cell.getAttribute('onblur').match(/["']([^"']+)["']/)[1];
      const item=state.inventory.find(i=>i.id===id);
      const p0=item.unitPrice;
      editCell(cell,id,'unitPrice');
      cell.textContent='abc';
      saveCell(cell,id,'unitPrice');
      return {p0, kept:item.unitPrice===p0, cellRestored:cell.textContent===p0.toFixed(2),
              toast:document.getElementById('toast').textContent};
    })()`);
    assert(r.kept && r.cellRestored && r.toast.includes("单价无法识别"), "单价非法输入提示并回退（不再静默归 0）", JSON.stringify(r));
  }

  /* ---- 低库存口径三方一致（第五轮）---- */
  {
    await evalJs("nav('inventory')");
    await pause(200);
    const r = await evalJs(`(()=>{
      const needs=state.inventory.filter(needsRestock).length;
      setInvFilter('status','低库存');
      const rows=document.querySelectorAll('#main tbody tr').length;
      return {needs, rows, badge:document.getElementById('restockNavCount')?.textContent};
    })()`);
    assert(r.needs===2 && r.rows===2 && r.badge===String(r.needs), "低库存筛选 / 统计卡 / 侧边栏角标同一口径", JSON.stringify(r));
  }
  {
    await evalJs("nav('overview')");
    await pause(200);
    const meta = await evalJs("document.querySelector('.stat-card .meta')?.closest('.stat-card')?.querySelector('.label')?.textContent==='需要关注' ? document.querySelectorAll('.stat-card .meta')[3].textContent : [...document.querySelectorAll('.stat-card')].find(c=>c.querySelector('.label')?.textContent==='需要关注')?.querySelector('.meta')?.textContent");
    assert(/1 项已用完 · 1 项接近补货线/.test(meta), "总览关注卡副标题与主数字同口径（不含 BOM 待购）", meta);
    const head = await evalJs("[...document.querySelectorAll('.panel-head .tag-count')].map(e=>e.textContent).join('|')");
    assert(head.includes("待购 1 项"), "BOM 待购数移到项目进度面板头", head);
  }

  /* ---- 快速领用不预选规格（第七轮）---- */
  {
    await evalJs("nav('consumption')");
    await pause(200);
    const open = await evalJs(`(()=>{
      openStockMovementModal('','consume');
      const sel=document.getElementById('m_item');
      const submit=document.getElementById('m_submit');
      return {value:sel.value, disabled:submit.disabled, preview:document.getElementById('movementPreview').textContent};
    })()`);
    assert(open.value==="" && open.disabled && open.preview.includes("请先选择元器件"),
      "领用弹窗不预选规格，未选时确认置灰", JSON.stringify(open));
    const picked = await evalJs(`(()=>{
      const sel=document.getElementById('m_item');
      const item=state.inventory.find(i=>i.id==='i_r1');
      sel.value='i_r1';
      sel.dispatchEvent(new Event('change',{bubbles:true}));
      const submit=document.getElementById('m_submit');
      const preview=document.getElementById('movementPreview').textContent;
      return {enabled:!submit.disabled, preview, qty:item.quantity};
    })()`);
    assert(picked.enabled && picked.preview.includes("25 → 24"), "选中规格后按钮可用且预览正确", JSON.stringify(picked));
    await evalJs("saveStockMovement()");
    await pause(200);
    assert(await evalJs("state.movements.some(m=>m.itemId==='i_r1'&&m.type==='consume'&&m.quantity===1)")
      && await evalJs("state.inventory.find(i=>i.id==='i_r1').quantity===24"), "确认领用落账并扣减库存");
  }

  /* ---- 冲突弹窗差异摘要（第五轮）---- */
  {
    const r = await evalJs(`(()=>{
      const mine=state.inventory;
      const serverInv=mine.slice(0,mine.length-1).map(i=>({...i}));
      serverInv[0]={...serverInv[0],quantity:(serverInv[0].quantity||0)+3};
      serverInv.push({id:'i_x1',name:'对方新增A',quantity:1,category:'电阻',tags:['在用']},
                     {id:'i_x2',name:'对方新增B',quantity:1,category:'电阻',tags:['在用']});
      lastConflict={revision:(state.revision||1)+1,server:{inventory:serverInv,projects:state.projects,movements:state.movements}};
      showConflictModal(lastConflict);
      const text=document.querySelector('#modal .modal-body').textContent;
      closeModal();
      return {text};
    })()`);
    assert(r.text.includes("新增 1 项") && r.text.includes("修改 1 项") && r.text.includes("对方新增 2 项"),
      "冲突弹窗列出双方差异摘要", r.text.slice(0, 120));
  }

  /* ---- 流水搜索：输入法组词期间不被重渲染打断（第五轮）---- */
  {
    await evalJs("nav('consumption')");
    await pause(250);
    const r = await evalJs(`(async()=>{
      const input=document.getElementById('movementSearch');
      const nodeBefore=input;
      input.dispatchEvent(new CompositionEvent('compositionstart'));
      input.value='夹具';
      input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
      await new Promise(r=>setTimeout(r,320));      // 大于 160ms 防抖
      const domIntact=document.getElementById('movementSearch')===nodeBefore;
      input.dispatchEvent(new CompositionEvent('compositionend'));
      input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:false}));
      await new Promise(r=>setTimeout(r,300));
      return {domIntact, applied:state.movementQuery==='夹具',
              rows:document.querySelectorAll('.movement-row').length};
    })()`);
    assert(r.domIntact, "输入法组词期间搜索框 DOM 不被销毁", JSON.stringify(r));
    assert(r.applied && r.rows>=1, "compositionend 后过滤结果生效", JSON.stringify(r));
  }

  /* ---- 趋势图稀疏数据可读（第五轮：底轨 + 加宽柱）---- */
  {
    const r = await evalJs(`(()=>{
      const col=document.querySelector('.trend-column');
      const track=getComputedStyle(col,'::before');
      const stacks=[...document.querySelectorAll('.trend-stack')];
      const maxBar=Math.max(...stacks.map(s=>parseFloat(s.style.height)||0));
      return {trackBg:track.backgroundColor, trackW:parseFloat(track.width),
              bars:stacks.length, maxBar, maxW:getComputedStyle(stacks[0]).maxWidth};
    })()`);
    assert(r.trackBg && r.trackBg!=='none' && r.trackW>=24, "趋势图每列有底轨（稀疏数据下坐标系可读）", JSON.stringify(r));
    assert(r.maxBar>=8 && r.maxW==='34px', "数据柱宽度上限 34px、有数据桶 ≥8px", JSON.stringify(r));
  }

  /* ---- 备份列表：created_at 来自文件名 + 类型标签（第七轮）---- */
  {
    await evalJs("nav('settings');setSettingsTab('data')");
    await pause(300);
    const api = await evalJs(`(async()=>{
      const list=await (await fetch('/api/backups')).json();
      return list.map(b=>({name:b.name,created_at:b.created_at,kind:b.kind,saved_at:b.saved_at}));
    })()`);
    const point = api.find(b=>b.name==="data-20261028-120000-123.json");   // 夹具预置；按名取，运行期自动备份不干扰
    const daily = api.find(b=>b.name==="daily-20261028.json");
    assert(point && point.created_at==="2026-10-28 12:00:00.123", "时间点备份 created_at 与文件名逐位一致", JSON.stringify(point));
    assert(daily && daily.created_at==="2026-10-28", "每日快照 created_at 只到日期", JSON.stringify(daily));
    const ui = await evalJs("document.getElementById('backupList').textContent");
    assert(ui.includes("时间点") && ui.includes("每日快照") && ui.includes("2026-10-28 12:00:00.123"),
      "备份列表展示类型标签与备份时刻", ui.slice(0, 160));
  }

  /* ---- 补货线留空 = 继承（第五轮）---- */
  {
    const r = await evalJs(`(()=>{
      const item=state.inventory.find(i=>i.id==='i_r1');
      openInventoryModal('i_r1');
      const minEl=document.getElementById('f_min_stock');
      const emptyOpen=minEl.value==='' && /^默认 /.test(minEl.placeholder);
      saveInventory('i_r1');                              // 不碰输入框直接保存
      const noExplicit=(!('minStock' in item))&&(!('targetStock' in item));
      openInventoryModal('i_r1');
      document.getElementById('f_min_stock').value='9';
      saveInventory('i_r1');
      const explicitSet=item.minStock===9 && reorderPoint(item)===9;
      openInventoryModal('i_r1');
      document.getElementById('f_min_stock').value='';
      saveInventory('i_r1');
      const cleared=!('minStock' in item) && reorderPoint(item)===0;
      closeModal();
      return {emptyOpen,noExplicit,explicitSet,cleared};
    })()`);
    assert(r.emptyOpen && r.noExplicit && r.explicitSet && r.cleared,
      "补货线留空继承类别默认，清空显式值回到继承链", JSON.stringify(r));
  }

  /* ---- 套装条目缺 origQty 时均价不出现 NaN（第五轮）---- */
  {
    const r = await evalJs(`(()=>{
      state.inventory.push({id:'i_px',name:'损坏套装件',model:'X',category:'电容',package:'0805',
        quantity:3,unit:'个',unitPrice:0,tags:['在用'],fromPack:'幽灵套装',packPrice:10,packSpecCount:5});
      openInventoryModal('i_px');
      const val=document.querySelector('#modal input[disabled]')?.value||'';
      state.inventory.pop();
      closeModal();
      return {val, bad:/NaN/.test(val)};
    })()`);
    assert(!r.bad && r.val!=="", "套装均价展示对缺失 origQty 有兜底（无 NaN）", JSON.stringify(r));
  }

  /* ---- 搜索关键词高亮（既有特性回归）---- */
  {
    await evalJs("searchFor('10k')");
    await pause(250);
    assert(await evalJs("document.querySelectorAll('mark.hl').length>0"), "搜索命中关键词高亮");
    await evalJs("searchFor('')");
  }

  /* ---- 千项搜索与精确勾选（仅内存夹具）---- */
  {
    const result = await evalJs(`(() => {
      const inv=state.inventory, projects=state.projects, save=saveData;
      const input=document.getElementById('globalSearch');
      try {
        saveData=()=>{};
        const project={...projects[0],name:'Q-board',bom:Array.from({length:53},(_,i)=>({
          ...projects[0].bom[0],id:'q'+i,refDes:'R7',name:'synth'+i,model:'fixture',
          package:'3216',status:'待购',quantity:1
        }))};
        state.projects=[project];
        state.inventory=Array.from({length:1001},(_,i)=>({...inv[0],id:'t'+i,name:'synth'+i}));
        const link=document.querySelector('#projectNav button');
        input.focus();
        searchFor('synth');
        const rows=()=>document.querySelectorAll('#main tbody tr').length;
        const size=rows(), stable=link===document.querySelector('#projectNav button')&&document.activeElement===input;
        document.querySelector('[data-search-next="inventory"]')?.click();
        const second=document.querySelector('#main tbody').textContent.includes('synth50');
        document.querySelector('[data-search-next="bom"]')?.click();
        const independent=rows()===53&&document.querySelector('#main tbody').textContent.includes('synth50');
        searchFor('Q-board 3216');
        const projectMatch=rows()===50;
        state.inventory=[];
        project.bom=project.bom.slice(0,2);
        nav('shopping');
        document.querySelectorAll('.shopping-check')[1].click();
        const exact=project.bom.map(b=>b.status).join('/')==='待购/已购';
        onGlobalSearch('stale');
        nav('inventory');
        return {size,stable,second,independent,projectMatch,exact};
      } finally {
        saveData=save; state.inventory=inv; state.projects=projects; render();
      }
    })()`);
    await pause(200);
    assert(result.size===100&&result.second&&result.independent,"库存、BOM 各 50 行独立翻页", JSON.stringify(result));
    assert(result.stable&&result.projectMatch,"搜索保留焦点、侧栏节点并支持项目和封装组合");
    assert(result.exact,"相同位号只更新被勾选的一行");
    assert(await evalJs("state.search===''&&state.view==='inventory'"),"导航取消先前的防抖搜索");
    await evalJs("nav('consumption')");
  }

  /* ---- ⌘K 命令面板（第十二轮）---- */
  {
    await evalJs("(function(){ document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',metaKey:true,bubbles:true})); })()");
    await pause(250);
    assert(await evalJs("document.getElementById('paletteOverlay').classList.contains('show')&&document.activeElement?.id==='paletteInput'"),
      "⌘K 唤起命令面板且输入框聚焦");
    await evalJs("(function(){ onPaletteInput('盘点'); })()");
    await pause(150);
    const filtered = await evalJs("({items:paletteItems.length, first:paletteItems[0]?.label})");
    assert(filtered.items>=1 && filtered.first==="批量盘点", "输入过滤出目标命令", JSON.stringify(filtered));
    await evalJs("(function(){ document.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); })()");
    await pause(450);
    assert(await evalJs("document.getElementById('modalOverlay').classList.contains('show')&&!!document.getElementById('stocktakeSearch')"),
      "回车执行选中命令（打开批量盘点）");
    await evalJs("(function(){ closeModal(); })()");

    await evalJs("(function(){ document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',metaKey:true,bubbles:true})); })()");
    await pause(200);
    await evalJs("(function(){ onPaletteInput('ESP32'); })()");
    await pause(150);
    const inv = await evalJs("({n:paletteItems.length, hint:paletteItems[0]?.hint||''})");
    assert(inv.n>=1 && inv.hint.length>0, "元器件命中进入面板（带数量/位置提示）", JSON.stringify(inv));
    await evalJs("(function(){ document.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); })()");
    await pause(450);
    assert(await evalJs("document.querySelector('#main h1')?.textContent==='搜索结果'"),
      "选中元器件跳转搜索结果页");
    await evalJs("(function(){ document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',metaKey:true,bubbles:true})); })()");
    await pause(200);
    await evalJs("(function(){ document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); })()");
    await pause(250);
    assert(await evalJs("!document.getElementById('paletteOverlay').classList.contains('show')"),
      "Esc 关闭命令面板");
    await evalJs("(function(){ searchFor(''); nav('consumption'); })()");
  }

  /* ---- 命令面板 / 模态框键盘可达性（第十三轮）---- */
  {
    // 关闭后焦点必须归还打开前的元素，而不是掉到 body
    const focusBack = await evalJs(`(()=>{
      const s=document.getElementById('globalSearch'); s.focus();
      togglePalette();
      const during=document.activeElement.id;
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return {during:during,after:document.activeElement.id,
              hidden:document.getElementById('paletteOverlay').hidden};
    })()`);
    assert(focusBack.during==='paletteInput'&&focusBack.after==='globalSearch'&&focusBack.hidden,
      "命令面板关闭后焦点归还打开前的元素", JSON.stringify(focusBack));

    // 背景 inert + Tab / Shift+Tab 焦点闭环
    const trap = await evalJs(`(()=>{
      togglePalette();
      const inert=document.querySelector('.app').inert;
      const results=[];
      [false,true].forEach(shiftKey=>{
        const e=new KeyboardEvent('keydown',{key:'Tab',shiftKey:shiftKey,bubbles:true,cancelable:true});
        document.dispatchEvent(e);
        results.push({shiftKey:shiftKey,prevented:e.defaultPrevented,active:document.activeElement.id});
      });
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return {inert:inert,inertAfter:document.querySelector('.app').inert,results:results};
    })()`);
    assert(trap.inert===true&&trap.inertAfter===false,
      "对话框打开时背景 inert、关闭后解除", JSON.stringify(trap));
    assert(trap.results.every(r=>r.prevented&&r.active==='paletteInput'),
      "命令面板 Tab / Shift+Tab 焦点闭环不越界", JSON.stringify(trap.results));

    // ↑↓ 与鼠标悬停都要同步 activedescendant / aria-selected（listbox 语义）
    const aria = await evalJs(`(()=>{
      togglePalette();
      const input=document.getElementById('paletteInput');
      const first=input.getAttribute('aria-activedescendant');
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
      const second=input.getAttribute('aria-activedescendant');
      // 在选中项被悬停改走之前读取，否则读到的是切换后的 false
      const selected=document.getElementById(second)?.getAttribute('aria-selected')||null;
      paletteHover(0);
      const third=input.getAttribute('aria-activedescendant');
      const afterHover=document.getElementById(third)?.getAttribute('aria-selected')||null;
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return {first:first,second:second,third:third,
              selected:selected,afterHover:afterHover,
              role:input.getAttribute('role')};
    })()`);
    assert(aria.role==='combobox'&&aria.first==='paletteOpt-0'&&aria.second==='paletteOpt-1'
      &&aria.third==='paletteOpt-0'&&aria.selected==='true'&&aria.afterHover==='true',
      "↑↓ / 悬停同步 aria-activedescendant 与 aria-selected", JSON.stringify(aria));

    // 无标题模态框不能残留指向已删除元素的 aria-labelledby
    const dlg = await evalJs(`(()=>{
      setModal('<div class="modal-body"><p>无标题内容</p></div>');
      const m=document.getElementById('modal');
      const r={labelledby:m.getAttribute('aria-labelledby'),label:m.getAttribute('aria-label'),
               inert:document.querySelector('.app').inert};
      closeModal();
      r.inertAfter=document.querySelector('.app').inert;
      return r;
    })()`);
    assert(dlg.labelledby===null&&dlg.label==='对话框'&&dlg.inert===true&&dlg.inertAfter===false,
      "无标题模态框不留悬空 aria-labelledby、背景 inert 正确", JSON.stringify(dlg));
    await pause(120);
    await evalJs("(function(){ document.getElementById('globalSearch').focus(); nav('consumption'); })()");
  }

  assert(errors.length === 0, "全程无脚本异常", errors.join(" | "));

  console.log(JSON.stringify({ ok: true, checks: checks.length, details: checks }, null, 2));
  ws.close();
}

main().catch(error => {
  console.error(JSON.stringify({ ok: false, checks: checks.length, passed: checks, error: error.stack, errors }, null, 2));
  try { ws?.close(); } catch (e) {}
  process.exit(1);   // 关闭 CDP socket 后立即退出，避免残留 handle 让编排器空等 180s
});
