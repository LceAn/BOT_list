/* 11-modals.js — 出入库提交、盘点、BOM 领用与增删改弹窗（加载顺序即文件名序号；全局命名空间，无构建） */
/* ============================================================
 *  Stock movements — every real quantity change leaves a ledger entry
 * ============================================================ */
function commitStockChange(item,newQty,type,note="",meta={}){
  const previousQty=Number(item.quantity)||0;
  newQty=Math.max(0,Math.round(Number(newQty)||0));
  if(newQty===previousQty) return null;
  const movement={
    id:uid("m"),itemId:item.id,itemName:item.name,unit:item.unit||"个",
    type:type||"adjust",quantity:Math.abs(newQty-previousQty),
    previousQty,newQty,note:String(note||"").trim(),createdAt:new Date().toISOString()
  };
  ["sourceProjectId","sourceProjectName","sourceBomId","sourceBomRef","sourceStatusBefore","allocationId","reversalOf"].forEach(key=>{
    if(meta&&meta[key]!=null&&meta[key]!=="") movement[key]=String(meta[key]);
  });
  item.quantity=newQty;
  if(item.fromPack&&item.origQty!=null) item.consumed=Math.max(0,item.origQty-newQty);
  state.movements.push(movement);
  return movement;
}

function openStockMovementModal(id="",type="consume",initialQty=1){
  const items=[...state.inventory]
    .filter(i=>type!=="consume"||i.quantity>0)
    .sort((a,b)=>a.category.localeCompare(b.category,"zh-CN")||a.name.localeCompare(b.name,"zh-CN"));
  const selected=id?state.inventory.find(i=>i.id===id):null;
  if(!items.length){ toast(type==="consume"?"没有可领用的库存":"请先添加元器件"); return; }
  setModal(`
    <div class="modal-head"><h3>${type==="consume"?"领用 / 出库":"补货 / 入库"}</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="movement-type-banner ${type}">
        <strong>${type==="consume"?"从库存扣减":"增加库存数量"}</strong>
        <span>这次操作会写入出入库流水，并自动保存到 data.json</span>
      </div>
      <div class="field"><label>查找元器件</label><div class="movement-item-search"><input id="m_item_search" placeholder="输入名称、型号、封装或位置" oninput="filterMovementItems(this.value)"><span id="m_item_count">${items.length} 项</span></div></div>
      <div class="field"><label>元器件规格</label><select id="m_item" onchange="updateMovementPreview()">${selected?"":`<option value="">请选择元器件（共 ${items.length} 项）</option>`}${items.map(i=>`<option value="${h(i.id)}" ${selected&&i.id===selected.id?"selected":""}>${h(i.category)} · ${h(i.name)}${i.package?" · "+h(i.package):""}${i.location?" · "+h(i.location):""} · 当前 ${i.quantity}${h(i.unit)}</option>`).join("")}</select><small class="field-help">不预选规格：避免打开弹窗直接确认时扣错料</small></div>
      <input type="hidden" id="m_type" value="${type}">
      <div class="field-row">
        <div class="field"><label>${type==="consume"?"领用数量":"入库数量"}</label><input id="m_qty" type="number" min="1" step="1" value="${Math.max(1,Math.round(Number(initialQty)||1))}" oninput="updateMovementPreview()"></div>
        <div class="field"><label>操作后库存</label><div class="movement-preview" id="movementPreview"></div></div>
      </div>
      <div class="field"><label>关联项目（可选）</label><select id="m_project"><option value="">不关联项目</option>${state.projects.map(p=>`<option value="${h(p.id)}">${h(p.name)}</option>`).join("")}</select><small class="field-help">关联后可以在流水中按项目搜索消耗去向</small></div>
      <div class="field"><label>用途 / 备注</label><input id="m_note" placeholder="如：焊接测试板、盘点补录、淘宝补货"></div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" id="m_submit" onclick="saveStockMovement()" ${selected?"":"disabled"}>确认${type==="consume"?"领用":"入库"}</button></div>
  `);
  updateMovementPreview();
}

function filterMovementItems(query){
  const select=document.getElementById("m_item"),count=document.getElementById("m_item_count");
  if(!select) return;
  const current=select.value,type=val("m_type"),q=normalizePart(query);
  const items=state.inventory.filter(i=>(type!=="consume"||i.quantity>0)&&(!q||normalizePart(`${i.name} ${i.model} ${i.category} ${i.package} ${i.location}`).includes(q)))
    .sort((a,b)=>a.category.localeCompare(b.category,"zh-CN")||a.name.localeCompare(b.name,"zh-CN"));
  select.innerHTML=`<option value="">请选择元器件（共 ${items.length} 项）</option>`
    + (items.length?items.map(i=>`<option value="${h(i.id)}">${h(i.category)} · ${h(i.name)}${i.package?" · "+h(i.package):""}${i.location?" · "+h(i.location):""} · 当前 ${i.quantity}${h(i.unit)}</option>`).join(""):"");
  if(items.some(i=>i.id===current)) select.value=current;
  if(count) count.textContent=`${items.length} 项`;
  updateMovementPreview();
}

function updateMovementPreview(){
  const item=state.inventory.find(i=>i.id===val("m_item"));
  const el=document.getElementById("movementPreview");
  if(!el) return;
  const submit=document.getElementById("m_submit");
  if(submit) submit.disabled=!item;   // 未选规格时不允许提交
  if(!item){ el.classList.remove("invalid"); el.innerHTML='<strong>—</strong><span>请先选择元器件</span>'; return; }
  const qty=Math.max(0,Math.round(Number(val("m_qty"))||0));
  const consume=val("m_type")==="consume";
  const after=consume?item.quantity-qty:item.quantity+qty;
  el.classList.toggle("invalid",after<0);
  el.innerHTML=`<strong>${item.quantity} → ${Math.max(0,after)}</strong><span>${item.unit}${after<0?" · 超出当前库存":""}</span>`;
}

function saveStockMovement(){
  const item=state.inventory.find(i=>i.id===val("m_item"));
  if(!item){toast("请选择元器件");return;}
  const type=val("m_type");
  const qty=Math.max(0,Math.round(Number(val("m_qty"))||0));
  if(!qty){toast("数量必须大于 0");return;}
  if(type==="consume"&&qty>item.quantity){toast(`库存不足，当前只有 ${item.quantity} ${item.unit}`);return;}
  const newQty=type==="consume"?item.quantity-qty:item.quantity+qty;
  const project=state.projects.find(p=>p.id===val("m_project"));
  commitStockChange(item,newQty,type,val("m_note"),project?{sourceProjectId:project.id,sourceProjectName:project.name}:{});
  saveData();closeModal();render();
  toast(`${type==="consume"?"已领用":"已入库"} ${item.name} × ${qty}`);
}

function undoMovement(id){
  const index=state.movements.findIndex(m=>m.id===id);
  if(index<0) return;
  const movement=state.movements[index];
  if(movement.type==="reversal"){toast("冲销记录不能再次撤销");return;}
  if(isMovementReversed(movement)){toast("这笔流水已经撤销");return;}
  if(movement.allocationId&&movement.sourceBomId){
    undoBomAllocationByMovement(movement);
    return;
  }
  const item=state.inventory.find(i=>i.id===movement.itemId);
  if(!item){toast("原库存项已删除，无法撤销");return;}
  const itemMovements=state.movements.filter(m=>m.itemId===movement.itemId);
  if(itemMovements[itemMovements.length-1]?.id!==movement.id){
    toast("这不是该规格的最新流水，请用库存调整修正");return;
  }
  if(Number(item.quantity)!==Number(movement.newQty)){
    toast("该规格后来又有变动，请在库存中手动调整");return;
  }
  commitStockChange(item,movement.previousQty,"reversal",`撤销：${movement.note||movement.itemName}`,{reversalOf:movement.id});
  saveData();render();toast(`已撤销：${movement.itemName}`);
}

function findProjectBom(projectId,bomId){
  const project=state.projects.find(p=>p.id===projectId);
  const bom=project?.bom.find(b=>b.id===bomId);
  return project&&bom?{project,bom}:null;
}
function coverageForBom(projectId,bomId){
  return getBomCoverage().results.find(x=>x.project.id===projectId&&x.bom.id===bomId)||null;
}
function useInventoryForBom(projectId,bomId){
  openBomAllocationModal(projectId,bomId);
}
function openBomAllocationModal(projectId,bomId){
  const pair=findProjectBom(projectId,bomId);if(!pair) return;
  const {project,bom}=pair;
  if(bom.status!=="待购"){toast("只有待购 BOM 项可以从库存领用");return;}
  const coverage=coverageForBom(projectId,bomId);
  if(!coverage||coverage.missingQty>0){
    render();
    toast(coverage?.coveredQty?`库存只有 ${coverage.coveredQty}，仍缺 ${coverage.missingQty}`:"现有库存不足，不能标记为已有");
    return;
  }
  const lines=coverage.allocations.map(x=>`<div class="allocation-line"><span><strong>${h(x.item.name)}</strong><small>${h(x.item.package||x.item.category)}${x.item.location?" · "+h(x.item.location):""}</small></span><b>−${x.quantity} ${h(x.item.unit)}</b></div>`).join("");
  setModal(`
    <div class="modal-head"><div><h3>确认从库存领用</h3><small>${h(project.name)} · ${h(bom.refDes)}</small></div><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="allocation-summary"><strong>${h(bom.name)} × ${coverage.required}</strong><span>将从 ${coverage.allocations.length} 个库存批次扣减，并写入可撤销流水</span></div>
      <div class="allocation-lines">${lines}</div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="confirmBomAllocation(${js(projectId)},${js(bomId)})">确认领用并标记已有</button></div>
  `);
}
function confirmBomAllocation(projectId,bomId){
  const pair=findProjectBom(projectId,bomId);const coverage=coverageForBom(projectId,bomId);
  if(!pair||!coverage||coverage.missingQty>0){closeModal();render();toast("库存已变化，请重新核对");return;}
  const {project,bom}=pair;
  if(bom.status!=="待购"){closeModal();render();return;}
  if(coverage.allocations.some(x=>x.item.quantity<x.quantity)){closeModal();render();toast("库存已变化，请重新核对");return;}
  const allocationId=uid("a"),statusBefore=bom.status;
  const lines=[];
  coverage.allocations.forEach(x=>{
    const movement=commitStockChange(x.item,x.item.quantity-x.quantity,"consume",`BOM ${bom.refDes}`,{
      sourceProjectId:project.id,sourceProjectName:project.name,sourceBomId:bom.id,sourceBomRef:bom.refDes,
      sourceStatusBefore:statusBefore,allocationId
    });
    if(movement) lines.push({itemId:x.item.id,itemName:x.item.name,quantity:x.quantity,movementId:movement.id});
  });
  bom.allocation={id:allocationId,lines,createdAt:new Date().toISOString(),statusBefore};
  bom.status="已有";
  saveData();closeModal();render();toast(`已领用 ${bom.name} × ${coverage.required}，BOM 已标记为已有`);
}
function openReleaseBomAllocationModal(projectId,bomId,nextStatus){
  const pair=findProjectBom(projectId,bomId);if(!pair||!pair.bom.allocation) return;
  const {project,bom}=pair;
  const total=(bom.allocation.lines||[]).reduce((n,line)=>n+(Number(line.quantity)||0),0);
  setModal(`
    <div class="modal-head"><h3>退回已领用库存？</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body"><div class="allocation-summary warn"><strong>${h(bom.refDes)} · ${h(bom.name)}</strong><span>改为“${h(nextStatus)}”会把已领用的 ${total} 件退回库存，并追加冲销流水。</span></div></div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="releaseBomAllocation(${js(projectId)},${js(bomId)},${js(nextStatus)})">退回库存并更新状态</button></div>
  `);
}
function releaseBomAllocation(projectId,bomId,nextStatus="待购",fromUndo=false){
  const pair=findProjectBom(projectId,bomId);if(!pair) return;
  const {project,bom}=pair,allocation=bom.allocation;
  if(!allocation){bom.status=nextStatus;saveData();closeModal();render();return;}
  const lines=Array.isArray(allocation.lines)?allocation.lines:[];
  const resolved=lines.map(line=>({line,item:state.inventory.find(i=>i.id===line.itemId)}));
  if(resolved.some(x=>!x.item)){toast("有关联库存项已被删除，无法自动退回");return;}
  resolved.forEach(({line,item})=>commitStockChange(item,item.quantity+(Number(line.quantity)||0),"reversal",`退回 BOM ${bom.refDes}`,{
    sourceProjectId:project.id,sourceProjectName:project.name,sourceBomId:bom.id,sourceBomRef:bom.refDes,
    allocationId:allocation.id,reversalOf:line.movementId
  }));
  delete bom.allocation;
  bom.status=nextStatus;
  saveData();closeModal();render();toast(fromUndo?"项目领用已撤销，BOM 已恢复":"已退回库存并更新 BOM 状态");
}
function undoBomAllocationByMovement(movement){
  const pair=findProjectBom(movement.sourceProjectId,movement.sourceBomId);
  if(!pair||pair.bom.allocation?.id!==movement.allocationId){toast("关联 BOM 已变化，无法自动撤销");return;}
  releaseBomAllocation(pair.project.id,pair.bom.id,pair.bom.allocation.statusBefore||movement.sourceStatusBefore||"待购",true);
}

function openStocktakeModal(){
  const items=[...state.inventory].sort((a,b)=>a.category.localeCompare(b.category,"zh-CN")||a.name.localeCompare(b.name,"zh-CN"));
  const rows=items.map(i=>`<tr class="stocktake-row" data-search="${h(normalizePart(`${i.category} ${i.name} ${i.model} ${i.package} ${i.location}`))}">
    <td><span class="stocktake-cat" style="--cat:${catColor(i.category)}">${h(i.category)}</span></td>
    <td class="model-cell">${h(i.name)}<span class="pkg mono">${h(i.package||i.model||"-")}${i.location?" · "+h(i.location):""}</span></td>
    <td class="num stocktake-old">${i.quantity} ${h(i.unit)}</td>
    <td><input class="stocktake-qty" data-id="${h(i.id)}" data-original="${i.quantity}" type="number" min="0" step="1" value="${i.quantity}" oninput="updateStocktakeCount(this)"></td>
  </tr>`).join("");
  setModal(`
    <div class="modal-head"><div><h3>批量盘点</h3><small>只保存数量发生变化的规格，并逐项写入调整流水</small></div><button class="btn btn-ghost btn-sm" onclick="closeModal()" aria-label="关闭">✕</button></div>
    <div class="stocktake-toolbar"><label class="mini-search"><span>${icon("search")}</span><input id="stocktakeSearch" placeholder="搜索名称、型号、封装或位置" oninput="filterStocktake(this.value)"></label><span id="stocktakeVisible">${items.length} 个规格</span></div>
    <div class="modal-body stocktake-body"><div class="tbl-wrap"><table class="tbl stocktake-table"><thead><tr><th>类别</th><th>规格</th><th class="num">账面数量</th><th>实际数量</th></tr></thead><tbody>${rows}</tbody></table></div></div>
    <div class="modal-foot"><span class="stocktake-changed" id="stocktakeChanged">尚未修改</span><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="saveStocktake()">保存盘点结果</button></div>
  `,"wide");
}
function filterStocktake(query){
  const q=normalizePart(query);let visible=0;
  document.querySelectorAll(".stocktake-row").forEach(row=>{const show=!q||row.dataset.search.includes(q);row.hidden=!show;if(show)visible++;});
  const label=document.getElementById("stocktakeVisible");if(label)label.textContent=`${visible} 个规格`;
}
function updateStocktakeCount(input){
  input.classList.toggle("changed",Math.max(0,Math.round(Number(input.value)||0))!==Number(input.dataset.original));
  const changed=document.querySelectorAll(".stocktake-qty.changed").length;
  const label=document.getElementById("stocktakeChanged");if(label)label.textContent=changed?`已修改 ${changed} 项`:"尚未修改";
}
function saveStocktake(){
  let changed=0;
  document.querySelectorAll(".stocktake-qty").forEach(input=>{
    const item=state.inventory.find(i=>i.id===input.dataset.id);
    const qty=Math.max(0,Math.round(Number(input.value)||0));
    if(item&&qty!==Number(input.dataset.original)){commitStockChange(item,qty,"adjust","批量盘点");changed++;}
  });
  if(!changed){toast("没有数量变化");return;}
  saveData();closeModal();render();toast(`盘点完成，已更新 ${changed} 个规格`);
}

/* ============================================================
 *  Modals — Inventory CRUD
 * ============================================================ */
function openInventoryModal(id){
  const item = id ? state.inventory.find(i=>i.id===id) : {name:"",model:"",category:"芯片/模组",package:"",location:"",quantity:1,unit:"个",unitPrice:0,minStock:0,note:"",tags:["在用"]};
  if(!item) return;
  const tagOptions=["在用","闲置","停产","低库存"];
  const tagCheckboxes=tagOptions.map(t=>`<label style="margin-right:12px;font-size:13px;cursor:pointer"><input type="checkbox" value="${t}" ${(item.tags||[]).includes(t)?"checked":""}> ${t}</label>`).join("");
  const fromPackNote = item.fromPack ? `<div style="background:var(--orange-bg);color:var(--orange);padding:8px 12px;border-radius:7px;font-size:12px;margin-bottom:14px">📦 来自套装「${h(item.fromPack)}」— 修改数量会同步库存，价格按套装均价自动计算</div>` : "";
  setModal(`
    <div class="modal-head"><h3>${id?"编辑元器件":"添加元器件"}</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      ${fromPackNote}
      <div class="field"><label>名称 / 规格 *</label><input id="f_name" value="${h(item.name)}" placeholder="如 10kΩ / 100nF / ESP32-S3"></div>
      <div class="field"><label>型号</label><input id="f_model" value="${h(item.model)}" placeholder="完整型号（可选）"></div>
      <div class="field-row">
        <div class="field"><label>类别</label><select id="f_cat">${catOptions(item.category)}</select></div>
        <div class="field"><label>封装</label><input id="f_pkg" value="${h(item.package||"")}" placeholder="如 0805 / SOT-23"></div>
      </div>
      <div class="field"><label>存放位置</label><input id="f_location" value="${h(item.location||"")}" placeholder="如 A 柜 - 2 层 / 工作台抽屉"><small class="field-help">搜索、筛选和盘点时都会显示这个位置</small></div>
      <div class="field-row">
        <div class="field"><label>数量（剩余）</label><input id="f_qty" type="number" min="0" value="${item.quantity}"></div>
        <div class="field"><label>单位</label><input id="f_unit" value="${h(item.unit)}" placeholder="个/颗/对"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>${item.fromPack?"价格（套装分摊，不可改）":"单价 (¥)"}</label>${item.fromPack?`<input value="${(item.packPrice&&item.packSpecCount?item.packPrice/(item.packSpecCount*(item.origQty||item.quantity||1)):0).toFixed(4)}" disabled style="opacity:.6">`:`<input id="f_price" type="number" min="0" step="0.01" value="${item.unitPrice}">`}</div>
        <div class="field"><label>补货线</label><input id="f_min_stock" type="number" min="0" step="1" value="${item.minStock??""}" placeholder="默认 ${reorderPoint(item)}"><small class="field-help">库存 ≤ 此数量时提醒补货；留空用类别默认 / 兜底</small></div>
      </div>
      <div class="field"><label>补货目标</label><input id="f_target_stock" type="number" min="0" step="1" value="${item.targetStock??""}" placeholder="默认 ${restockTarget(item)}"><small class="field-help">触发提醒时建议补到的数量；留空用类别默认 / 兜底</small></div>
      <div class="field"><label>状态标签</label><div style="padding-top:6px">${tagCheckboxes}</div></div>
      <div class="field"><label>备注</label><textarea id="f_note" placeholder="注意事项、规格说明等">${h(item.note||"")}</textarea></div>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveInventory(${js(id||"")})">保存</button>
    </div>
  `);
}
function saveInventory(id){
  const name=val("f_name").trim(); if(!name){toast("请填写名称");return;}
  const tags=Array.from(document.querySelectorAll('.modal-body input[type=checkbox]:checked')).filter(c=>["在用","闲置","停产","低库存"].includes(c.value)).map(c=>c.value);
  if(!tags.length) tags.push("在用");
  const existing = id ? state.inventory.find(i=>i.id===id) : null;
  // 补货线 / 目标留空 = 不写显式值，走「类别默认 → 兜底」继承链；
  // 填了才落显式值（此前空值会被固化成 0/1，静默切断继承链）
  const data={
    name, model:val("f_model").trim()||name, category:val("f_cat"),
    package:val("f_pkg").trim(), location:val("f_location").trim(), quantity:parseInt(val("f_qty"))||0,
    unit:val("f_unit").trim()||"个", note:val("f_note").trim(), tags
  };
  const minRaw=val("f_min_stock").trim(), tgtRaw=val("f_target_stock").trim();
  if(minRaw!=="") data.minStock=Math.max(0,parseInt(minRaw)||0);
  if(tgtRaw!=="") data.targetStock=Math.max(1,parseInt(tgtRaw)||1);
  // 套装拆出来的条目：保留来源信息，只更新数量/状态
  if(!(existing&&existing.fromPack)){
    data.unitPrice = parseFloat(val("f_price"))||0;
  }
  const newQty=data.quantity; delete data.quantity;
  if(id){
    Object.assign(existing,data);
    if(minRaw==="") delete existing.minStock;      // 清空 = 回到继承链
    if(tgtRaw==="") delete existing.targetStock;
    commitStockChange(existing,newQty,"adjust","编辑库存数量");
  }else{
    const item=Object.assign({id:uid("i"),quantity:0},data);
    state.inventory.push(item);
    commitStockChange(item,newQty,"restock","新建库存项");
  }
  saveData(); closeModal(); render(); toast(id?"已更新":"已添加");
}
function deleteInventory(id){
  const item=state.inventory.find(i=>i.id===id); if(!item) return;
  const allocated=state.projects.some(p=>p.bom.some(b=>(b.allocation?.lines||[]).some(line=>line.itemId===id)));
  if(allocated){toast("该库存正在被项目 BOM 领用，请先在项目中退回库存");return;}
  if(!confirm(`删除「${item.name}」？`)) return;
  state.inventory=state.inventory.filter(i=>i.id!==id);
  // 关联流水不删除、改为标记归档：保留审计痕迹，同时不再干扰统计与列表（P0-4）
  let orphaned=0;
  state.movements.forEach(m=>{
    if(m.itemId===id && !m.orphaned){ m.orphaned=true; m.orphanedAt=new Date().toISOString(); orphaned++; }
  });
  saveData(); render(); toast(orphaned?`已删除（${orphaned} 笔历史流水已归档，可在流水面板查看）`:"已删除");
}

/* ----------- Project / BOM Modal ----------- */
function openProjectModal(id=""){
  const existing=id?state.projects.find(x=>x.id===id):null;
  if(id&&!existing) return;
  const project=existing||{name:"",description:"",spent:0,estimated:""};
  setModal(`
    <div class="modal-head"><h3>${existing?"编辑项目":"新建项目"}</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="field"><label>项目名称 *</label><input id="p_name" value="${h(project.name)}" placeholder="如 DELL 取电盒"></div>
      <div class="field"><label>描述</label><input id="p_desc" value="${h(project.description||"")}" placeholder="项目简介"></div>
      <div class="field-row">
        <div class="field"><label>已花费 (¥)</label><input id="p_spent" type="number" min="0" step="0.01" value="${Math.max(0,Number(project.spent)||0)}"></div>
        <div class="field"><label>预估总计</label><input id="p_est" value="${h(project.estimated||"")}" placeholder="如 150~200"></div>
      </div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="saveProject(${js(id)})">${existing?"保存":"创建"}</button></div>
  `);
}
function saveProject(id=""){
  const name=val("p_name").trim(); if(!name){toast("请填写项目名称");return;}
  let project=id?state.projects.find(x=>x.id===id):null;
  if(id&&!project) return;
  const data={name,description:val("p_desc").trim(),spent:Math.max(0,parseFloat(val("p_spent"))||0),estimated:val("p_est").trim()};
  if(project){Object.assign(project,data);}
  else{project={id:uid("p"),...data,bom:[]};state.projects.push(project);}
  saveData();closeModal();nav("project",project.id);toast(id?"项目资料已更新":"项目已创建");
}
function deleteProject(id){
  const p=state.projects.find(x=>x.id===id); if(!p) return;
  if(p.bom.some(b=>b.allocation)){toast("项目仍有从库存领用的 BOM，请先退回库存");return;}
  if(!confirm(`删除项目「${p.name}」？此操作不可撤销。`)) return;
  state.projects=state.projects.filter(x=>x.id!==id);
  state.currentProjectId=null; saveData(); nav("overview"); toast("项目已删除");
}
function openBomModal(pid,index=-1){
  const project=state.projects.find(x=>x.id===pid);if(!project) return;
  const existing=index>=0?project.bom[index]:null;
  if(index>=0&&!existing) return;
  if(existing?.allocation){toast("该 BOM 已从库存领用，请先退回库存再编辑");return;}
  const item=existing||{refDes:"",category:"芯片/模组",name:"",model:"",package:"",quantity:1,status:"待购",note:""};
  setModal(`
    <div class="modal-head"><h3>${existing?"编辑 BOM 项":"添加 BOM 项"}</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="field-row">
        <div class="field"><label>位号 *</label><input id="b_ref" value="${h(item.refDes)}" placeholder="如 R1 / U2"></div>
        <div class="field"><label>类别</label><select id="b_cat">${catOptions(item.category)}</select></div>
      </div>
      <div class="field"><label>名称 / 规格 *</label><input id="b_name" value="${h(item.name)}" placeholder="如 10kΩ"></div>
      <div class="field-row">
        <div class="field"><label>型号</label><input id="b_model" value="${h(item.model||"")}" placeholder="完整型号"></div>
        <div class="field"><label>封装</label><input id="b_pkg" value="${h(item.package||"")}" placeholder="如 0603"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>数量</label><input id="b_qty" type="number" min="0" value="${Math.max(0,Math.round(Number(item.quantity)||0))}"></div>
        <div class="field"><label>状态</label><select id="b_status">${STATUSES.map(s=>`<option ${item.status===s?"selected":""}>${s}</option>`).join("")}</select></div>
      </div>
      <div class="field"><label>备注</label><textarea id="b_note" placeholder="注意事项">${h(item.note||"")}</textarea></div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="saveBom(${js(pid)},${index})">${existing?"保存":"添加"}</button></div>
  `);
}
function saveBom(pid,index=-1){
  const ref=val("b_ref").trim(); const name=val("b_name").trim();
  if(!ref||!name){toast("请填写位号和名称");return;}
  const p=state.projects.find(x=>x.id===pid); if(!p) return;
  if(p.bom.some((b,i)=>i!==index&&String(b.refDes||"").trim().toLowerCase()===ref.toLowerCase())){toast("该位号已经存在，请换一个位号");return;}
  const data={refDes:ref,category:val("b_cat"),name,model:val("b_model").trim()||name,package:val("b_pkg").trim(),quantity:Math.max(0,parseInt(val("b_qty"))||0),status:val("b_status"),note:val("b_note").trim()};
  const current=index>=0?p.bom[index]:null;
  if(data.status==="已有"&&current?.status!=="已有"){
    toast("请先保存为待购，再从状态下拉选择“已有”完成库存领用");return;
  }
  if(index>=0){if(!p.bom[index]) return;Object.assign(p.bom[index],data);}
  else p.bom.push({id:uid("b"),...data});
  saveData();closeModal();render();toast(index>=0?"BOM 项已更新":"已添加到 BOM");
}
function deleteBom(pid,index){
  const p=state.projects.find(x=>x.id===pid);const item=p?.bom[index];if(!p||!item) return;
  if(item.allocation){toast("该 BOM 已从库存领用，请先退回库存再删除");return;}
  if(!confirm(`删除 BOM 项「${item.refDes} · ${item.name}」？`)) return;
  p.bom.splice(index,1);saveData();render();toast("BOM 项已删除");
}

