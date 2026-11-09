/* 08-view-project.js — 视图：项目 BOM 详情（加载顺序即文件名序号；全局命名空间，无构建） */
/* ----------- Project Detail ----------- */
function renderProjectDetail(){
  const p=state.projects.find(x=>x.id===state.currentProjectId);
  if(!p) return '<div class="empty"><div class="ico">📋</div><div class="desc">项目不存在</div></div>';
  const total=p.bom.filter(b=>b.status!=="排除").length;
  const done=p.bom.filter(b=>b.status==="已购"||b.status==="已有").length;
  const pending=p.bom.filter(b=>b.status==="待购");
  const coverage=getBomCoverage();
  const coveredByBom=new Map(coverage.covered.filter(x=>x.project.id===p.id).map(x=>[x.bom,x]));
  const coverageByBom=new Map(coverage.results.filter(x=>x.project.id===p.id).map(x=>[x.bom,x]));
  const actualBuy=coverage.missing.filter(x=>x.project.id===p.id).length;
  const pct=total?Math.round(done/total*100):0;

  // group bom by category
  const grouped={};
  p.bom.forEach(b=>{ (grouped[b.category]||(grouped[b.category]=[])).push(b); });

  const sections=categoriesInUse(p.bom).map(cat=>{
    const items=grouped[cat]; if(!items.length) return "";
    const rows=items.map(b=>{
      const bomIndex=p.bom.indexOf(b);
      const selClass = STATUS_SEL[b.status]||"s-pending";
      const rowClass = STATUS_ROW[b.status]||"";
      return `<tr class="${rowClass}">
        <td class="mono" style="font-weight:600">${h(b.refDes)}</td>
        <td class="model-cell">${h(b.name)}${b.package&&b.package!=="-"?`<span class="pkg mono">${h(b.package)}</span>`:""}</td>
        <td class="num">${b.quantity||"-"}</td>
        <td><select class="status-sel ${selClass}" onchange="updateBomStatus(${js(p.id)},${js(b.id)},this.value)">
          ${STATUSES.map(s=>`<option ${b.status===s?"selected":""}>${s}</option>`).join("")}
        </select></td>
        <td class="note-cell">${h(b.note||"")}</td>
        <td><div class="row-actions">
          <button class="btn btn-ghost btn-sm" title="编辑" aria-label="编辑 ${h(b.refDes)}" onclick="openBomModal(${js(p.id)},${bomIndex})">${icon("edit")}</button>
          <button class="btn btn-danger btn-sm" title="删除" aria-label="删除 ${h(b.refDes)}" onclick="deleteBom(${js(p.id)},${bomIndex})">${icon("trash")}</button>
        </div></td>
      </tr>`;
    }).join("");
    return `<div class="cat-section" style="border-top:1px solid var(--border)">
      <div class="cat-head open"><span class="name">${cat}</span><span class="count">${items.length}</span></div>
      <div class="cat-body open"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>位号</th><th>名称 / 型号</th><th class="num">数量</th><th>状态</th><th>备注</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div></div>
    </div>`;
  }).filter(Boolean).join("");

  const pendingList=pending.map(b=>{
    const hit=coveredByBom.get(b);
    const result=coverageByBom.get(b);
    return `<div class="pending-item ${hit?"covered":result?.coveredQty?"partial":""}">
      <span class="ref mono">${h(b.refDes)}</span>
      <span class="name">${h(b.name)}</span>
      ${hit?`<span class="pending-decision">库存可覆盖 ${hit.required}</span><button class="btn btn-sm" onclick="useInventoryForBom(${js(p.id)},${js(b.id)})">领用</button>`:result?.coveredQty?`<span class="pending-decision partial">已有 ${result.coveredQty} · 需采购 ${result.missingQty}</span><button class="btn btn-sm" onclick="openStockMovementModal(${js(result.item.id)},'restock',${result.missingQty})">补货</button>`:`<span class="pending-decision buy">需采购 ${result?.missingQty||b.quantity||1}</span>`}
    </div>`;
  }).join("");

  return `
    <div class="crumb"><a onclick="nav('overview')">概览</a><span class="sep">/</span><a onclick="nav('overview')">项目</a><span class="sep">/</span>${h(p.name)}</div>
    <div class="main-head">
      <div><div class="page-kicker">Project BOM</div><h1>${h(p.name)}</h1><span class="sub">${h(p.description||"暂无项目描述")}</span></div>
      <div class="head-actions">
        <button class="btn" onclick="openProjectModal(${js(p.id)})">${icon("edit")}编辑项目</button>
        <button class="btn" onclick="openBomModal(${js(p.id)})">${icon("plus")}添加 BOM 项</button>
        <button class="btn btn-danger" onclick="deleteProject(${js(p.id)})">${icon("trash")}删除项目</button>
      </div>
    </div>
    <div class="stat-grid">
      <div class="stat-card compact"><div class="label">已花费</div><div class="value">${money(p.spent)}</div><div class="meta">当前采购支出</div></div>
      <div class="stat-card compact"><div class="label">采购进度</div><div class="value">${done}<span class="value-sub">/ ${total}</span></div><div class="meta">${pct}% 已就绪</div></div>
      <div class="stat-card compact"><div class="label">实际需采购</div><div class="value ${actualBuy?"orange":""}">${actualBuy}</div><div class="meta">另有 ${coveredByBom.size} 项可从库存领用</div></div>
      <div class="stat-card compact"><div class="label">预估总计</div><div class="value">¥${h(p.estimated||"-")}</div><div class="meta">项目整体预算</div></div>
    </div>
    <div class="progress-wrap" style="margin-bottom:18px"><div class="progress"><div class="progress-fill" style="width:${pct}%"></div></div><span class="progress-text">${pct}%</span></div>
    ${pending.length?`<div class="panel" style="border-left:3px solid var(--orange)">
      <div class="panel-head"><h2>待购物品</h2><span class="tag-count">${actualBuy} 项需采购 · ${coveredByBom.size} 项可覆盖</span></div>
      <div class="panel-body"><div class="pending-list">${pendingList}</div></div>
    </div>`:""}
    <div class="panel">
      <div class="panel-head"><h2>BOM 清单</h2><span class="tag-count">${p.bom.length} 个位号</span></div>
      <div class="panel-body no-pad">${sections}</div>
    </div>
  `;
}
function updateBomStatus(pid,bomId,val){
  const p=state.projects.find(x=>x.id===pid); if(!p) return;
  const b=p.bom.find(x=>x.id===bomId); if(!b) return;
  if(val==="已有"&&b.status!=="已有"){
    render();
    openBomAllocationModal(pid,bomId);
    return;
  }
  if(b.status==="已有"&&b.allocation&&val!=="已有"){
    render();
    openReleaseBomAllocationModal(pid,bomId,val);
    return;
  }
  b.status=val; saveData(); render(); toast("状态已更新："+val);
}

