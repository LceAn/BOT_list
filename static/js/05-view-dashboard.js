/* 05-view-dashboard.js — 视图：库存动态 + 总览（加载顺序即文件名序号；全局命名空间，无构建） */
/* ----------- Overview ----------- */
function renderOverview(){
  const totalItems=state.inventory.length;
  const granules=totalGranules(state.inventory);
  const totalVal=totalValue(state.inventory);
  const consumedTotal=recentMovements(0,"consume").reduce((s,m)=>s+(Number(m.quantity)||0),0);
  const totalProjects=state.projects.length;
  let bomTotal=0, bomDone=0;
  state.projects.forEach(p=>{
    p.bom.forEach(b=>{
      if(b.status!=="排除"){ bomTotal++;
        if(b.status==="已购"||b.status==="已有"){bomDone++;}
      }
    });
  });
  const pendingCount=getBomCoverage().missing.length;
  const activeItems=state.inventory.filter(i=>{const t=i.tags||[];return !t.includes("停产")&&!t.includes("闲置");});
  const lowCount=activeItems.filter(needsRestock).length;
  const emptyCount=activeItems.filter(isEmpty).length;
  const catStats={};
  CATEGORIES.forEach(c=>catStats[c]={count:0,value:0,gran:0});
  state.inventory.forEach(i=>{
    if(!catStats[i.category]) catStats[i.category]={count:0,value:0,gran:0};
    catStats[i.category].count++;
    catStats[i.category].gran+=i.quantity;
    catStats[i.category].value+=itemValue(i);
  });
  const maxCat=Math.max(1,...Object.values(catStats).map(c=>c.value));
  const distRows=Object.keys(catStats)
    .filter(c=>catStats[c]&&catStats[c].count)
    .sort((a,b)=>catStats[b].value-catStats[a].value)
    .map(c=>{
    const s=catStats[c];
    const pct=(s.value/maxCat*100).toFixed(0);
    return `<button class="dist-row overview-dist" onclick="nav('inventory');setInvFilter('cat','${c}')" title="筛选 ${c}">
      <span class="lbl">${c} <small>${s.count} 项</small></span>
      <span class="dist-bar"><span class="dist-fill" style="width:${pct}%;background:${catColor(c)}"></span></span>
      <span class="dist-val">${money(s.value)}</span>
    </button>`;
  }).filter(Boolean).join("");

  const projCards=state.projects.map(p=>{
    const total=p.bom.filter(b=>b.status!=="排除").length;
    const done=p.bom.filter(b=>b.status==="已购"||b.status==="已有").length;
    const pct=total?Math.round(done/total*100):0;
    return `<button class="proj-card" onclick="nav('project',${js(p.id)})">
      <span class="project-pct" style="--pct:${pct}">${pct}%</span>
      <span class="title">${h(p.name)}</span>
      <span class="desc">${h(p.description||"")}</span>
      <span class="spent">${money(p.spent).replace("¥","¥")}</span>
      <span class="est">已花费 · 预估 ¥${h(p.estimated||"-")}</span>
      <span class="progress-wrap"><span class="progress"><span class="progress-fill" style="width:${pct}%"></span></span><span class="progress-text">${done}/${total}</span></span>
    </button>`;
  }).join("");

  let attentionMode="alert";
  let attentionItems=activeItems
    .filter(i=>isLow(i)||isEmpty(i))
    .sort((a,b)=>a.quantity-b.quantity);
  if(!attentionItems.length){
    /* 无低库存时展示“距补货线最近”的规格，保持面板信息量 */
    attentionMode="watch";
    attentionItems=activeItems
      .filter(i=>!isEmpty(i)&&reorderPoint(i)>0)
      .sort((a,b)=>(a.quantity-reorderPoint(a))/(reorderPoint(a)||1)-(b.quantity-reorderPoint(b))/(reorderPoint(b)||1))
      .slice(0,5);
  }
  const attentionRows=attentionItems.map(i=>`
    <button class="attention-item" onclick="searchFor(${js(i.name)})">
      <span class="attention-dot ${isEmpty(i)?"danger":attentionMode==="alert"?"warn":"watch"}"></span>
      <span class="attention-copy"><strong>${h(i.name)}</strong><small>${h(i.package||i.category)}${i.location?" · "+h(i.location):""}${i.fromPack?" · "+h(i.fromPack):""}</small></span>
      <span class="attention-qty ${isEmpty(i)?"danger":attentionMode==="watch"?"watch":""}">${i.quantity} ${h(i.unit)}</span>
    </button>`).join("");

  return `
    <div class="main-head">
      <div><div class="page-kicker">Inventory dashboard</div><h1>库存工作台</h1><span class="sub">库存健康、采购任务与项目进度一览</span></div>
      <div class="head-actions">
        <button class="btn" onclick="nav('shopping')">${icon("cart")}待购清单</button>
        <button class="btn btn-primary" onclick="openInventoryModal()">${icon("plus")}添加元器件</button>
      </div>
    </div>
    <div class="stat-grid">
      <div class="stat-card" onclick="nav('inventory')"><div class="stat-icon si-blue">${icon("boxes")}</div><div class="label">独立规格</div><div class="value">${totalItems}</div><div class="meta">覆盖 ${Object.values(catStats).filter(c=>c.count).length} 个元器件类别</div></div>
      <div class="stat-card"><div class="stat-icon si-purple">${icon("package")}</div><div class="label">剩余颗粒</div><div class="value">${granules.toLocaleString()}</div><div class="meta">流水累计领用 ${consumedTotal.toLocaleString()} 颗</div></div>
      <div class="stat-card"><div class="stat-icon si-green">${icon("coins")}</div><div class="label">库存资产</div><div class="value">${money(totalVal)}</div><div class="meta">按套装分摊与剩余数量动态估算</div></div>
      <div class="stat-card" onclick="nav('inventory');setInvFilter('status','低库存')"><div class="stat-icon ${lowCount?'si-orange':'si-gray'}">${icon("alert")}</div><div class="label">需要关注</div><div class="value ${lowCount?'orange':''}">${lowCount}</div><div class="meta">${emptyCount} 项已用完 · ${Math.max(0,lowCount-emptyCount)} 项接近补货线</div></div>
    </div>
    <div class="dashboard-grid">
      <div class="panel">
        <div class="panel-head"><h2>类别资产分布</h2><span class="tag-count">点击类别进入筛选</span></div>
        <div class="panel-body">${distRows||'<div class="empty"><div class="ttl">暂无库存</div></div>'}</div>
      </div>
      <div class="panel attention-panel">
        <div class="panel-head"><h2>${attentionMode==="watch"?"距补货线最近":"库存关注项"}</h2><button class="btn btn-ghost btn-sm" onclick="nav('inventory');setInvFilter('status','低库存')">查看全部</button></div>
        <div class="attention-list">${attentionRows||'<div class="attention-clear">暂无在用规格</div>'}</div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>项目进度</h2><span class="tag-count">${totalProjects} 个项目 · BOM 完成 ${bomDone}/${bomTotal}${pendingCount?` · 待购 ${pendingCount} 项`:""}</span></div>
      <div class="panel-body">
        <div class="proj-grid">${projCards||'<div class="empty"><div class="ttl">还没有项目</div><div class="desc">从侧边栏创建第一个项目</div></div>'}</div>
      </div>
    </div>
  `;
}

/* ----------- Consumption / stock movement dashboard ----------- */
function renderConsumption(){
  const restockItems=state.inventory.filter(needsRestock).sort((a,b)=>{
    if(isEmpty(a)!==isEmpty(b)) return isEmpty(a)?-1:1;
    return recommendedRestock(b)-recommendedRestock(a)||a.quantity-b.quantity;
  });
  const activeItems=state.inventory.filter(i=>!(i.tags||[]).includes("停产")&&!(i.tags||[]).includes("闲置"));
  const healthyCount=activeItems.filter(i=>!needsRestock(i)).length;
  const activeTotal=activeItems.length;
  const rangeLabel=activityRangeLabel();
  const periodMovements=recentMovements(state.activityDays);
  const consumedPeriod=recentMovements(state.activityDays,"consume");
  const restockedPeriod=recentMovements(state.activityDays,"restock");
  const consumedQty=consumedPeriod.reduce((n,m)=>n+(Number(m.quantity)||0),0);
  const restockedQty=restockedPeriod.reduce((n,m)=>n+(Number(m.quantity)||0),0);
  const coverage=getBomCoverage();

  const restockRows=restockItems.slice(0,10).map(i=>{
    const point=reorderPoint(i);
    const empty=isEmpty(i);
    const target=restockTarget(i),suggested=recommendedRestock(i);
    return `<tr>
      <td class="model-cell">${h(i.name)}<span class="pkg mono">${h(i.package||i.category)}${i.fromPack?" · "+h(i.fromPack):""}${i.location?" · "+h(i.location):""}</span></td>
      <td><span class="stock-level ${empty?"empty":"low"}">${i.quantity} ${h(i.unit)}</span></td>
      <td><span class="restock-rule">≤ ${point}<small>目标 ${target}</small></span></td>
      <td><span class="restock-suggest">+${suggested} ${h(i.unit)}</span></td>
      <td><div class="row-actions always">
        <button class="btn btn-sm" onclick="openStockMovementModal(${js(i.id)},'restock',${suggested})">按建议入库</button>
        <button class="btn btn-ghost btn-sm" onclick="openInventoryModal(${js(i.id)})">设置</button>
      </div></td>
    </tr>`;
  }).join("");

  const consumedByItem={};
  consumedPeriod.forEach(m=>{
    const key=m.itemId||m.itemName;
    if(!consumedByItem[key]) consumedByItem[key]={name:m.itemName||"已删除规格",qty:0,unit:m.unit||"个"};
    consumedByItem[key].qty+=Number(m.quantity)||0;
  });
  const topConsumed=Object.values(consumedByItem).sort((a,b)=>b.qty-a.qty).slice(0,6);
  const maxConsumed=Math.max(1,...topConsumed.map(x=>x.qty));
  const consumedBars=topConsumed.map(x=>`<div class="usage-row">
    <div class="usage-head"><strong>${h(x.name)}</strong><span>${x.qty} ${h(x.unit)}</span></div>
    <div class="usage-bar"><span style="width:${Math.max(4,x.qty/maxConsumed*100)}%"></span></div>
  </div>`).join("");

  const trend=movementTrend();
  const trendBars=periodMovements.length?trend.buckets.map((bucket,index)=>{
    const total=bucket.out+bucket.in;
    const date=new Date(bucket.start);
    const label=index===0||index===trend.buckets.length-1?`${date.getMonth()+1}/${date.getDate()}`:"";
    return `<div class="trend-column" title="${date.toLocaleDateString("zh-CN")} · 领用 ${bucket.out} · 入库 ${bucket.in}">
      <div class="trend-stack" style="height:${Math.max(total?8:3,total/trend.max*76)}px"><span class="trend-in" style="flex:${bucket.in}"></span><span class="trend-out" style="flex:${bucket.out}"></span></div><small>${label}</small>
    </div>`;
  }).join(""):"";

  const shownCovered=coverage.covered.slice(0,8),shownMissing=coverage.missing.slice(0,5);
  const coverageRows=shownCovered.map(x=>`<div class="coverage-row">
    <span class="coverage-state ok">${icon("check")}</span>
    <span class="coverage-main"><strong>${h(x.bom.name)}</strong><small>${h(x.project.name)} · ${h(x.bom.refDes)} · 需要 ${x.required}</small></span>
    <span class="coverage-stock"><strong>可覆盖 ${x.coveredQty}</strong><small>${x.allocations.length} 个库存批次</small></span>
    <button class="btn btn-sm" onclick="useInventoryForBom(${js(x.project.id)},${js(x.bom.id)})">从库存领用</button>
  </div>`).join("");
  const missingRows=shownMissing.map(x=>`<div class="coverage-row muted ${x.coveredQty?"partial":""}">
    <span class="coverage-state missing">!</span>
    <span class="coverage-main"><strong>${h(x.bom.name)}</strong><small>${h(x.project.name)} · ${h(x.bom.refDes)} · 需要 ${x.required}</small></span>
    <span class="coverage-stock"><strong>${x.coveredQty?`已有 ${x.coveredQty} · 缺 ${x.missingQty}`:"缺 "+x.missingQty}</strong><small>${h(x.bom.package||"-")}</small></span>
  </div>`).join("");

  const movementQuery=normalizePart(state.movementQuery);
  const orphanedCount=state.movements.filter(m=>m.orphaned).length;
  const filteredMovements=[...state.movements].filter(m=>{
    if(m.orphaned&&!state.movementShowOrphans) return false;   // 归档流水默认折叠
    const direction=movementDirection(m);
    if(state.movementFilter==="adjust"&&m.type!=="adjust") return false;
    if(!["all","adjust"].includes(state.movementFilter)&&state.movementFilter!==direction) return false;
    return !movementQuery||normalizePart(`${m.itemName} ${m.note} ${m.unit} ${m.sourceProjectName||""} ${m.sourceBomRef||""}`).includes(movementQuery);
  }).sort((a,b)=>movementTime(b)-movementTime(a));
  const recent=filteredMovements.slice(0,state.movementLimit);
  const movementRows=recent.map(m=>{
    const direction=movementDirection(m),consume=direction==="out",reversal=m.type==="reversal",adjust=m.type==="adjust"||reversal,reversed=isMovementReversed(m);
    return `<div class="movement-row" ${m.orphaned?'style="opacity:.55"':""}>
      <span class="movement-mark ${consume?"out":adjust?"adjust":"in"}">${reversal?"↶":adjust?"±":consume?"−":"+"}</span>
      <span class="movement-main"><strong>${h(m.itemName)}${reversed?'<span class="movement-reversed">已撤销</span>':""}${m.orphaned?'<span class="movement-reversed">已归档</span>':""}</strong><small>${formatMovementTime(m.createdAt)}${m.sourceProjectName?" · "+h(m.sourceProjectName):""}${m.note?" · "+h(m.note):""}</small></span>
      <span class="movement-delta ${consume?"out":"in"}">${consume?"−":"+"}${m.quantity} ${h(m.unit||"")}<small>${m.previousQty} → ${m.newQty}</small></span>
      ${reversal?'<span class="movement-ledger-state">冲销记录</span>':`<button class="btn btn-ghost btn-sm movement-undo" ${reversed||m.orphaned?"disabled":""} onclick="undoMovement(${js(m.id)})">${reversed?"已撤销":"撤销"}</button>`}
    </div>`;
  }).join("");
  const rangeButtons=[7,30,90,0].map(days=>`<button class="seg-btn ${state.activityDays===days?"active":""}" onclick="setActivityDays(${days})">${days?days+" 天":"全部"}</button>`).join("");
  const movementFilters=[["all","全部"],["out","领用"],["in","入库"],["adjust","调整"]].map(([key,label])=>`<button class="seg-btn ${state.movementFilter===key?"active":""}" onclick="setMovementFilter('${key}')">${label}</button>`).join("")
    +(orphanedCount?`<button class="seg-btn ${state.movementShowOrphans?"active":""}" title="引用已删除元器件的历史流水" onclick="toggleOrphanMovements()">归档 ${orphanedCount}</button>`:"");

  return `
    <div class="main-head">
      <div><div class="page-kicker">Stock movements</div><h1>库存动态</h1><span class="sub">记录实际领用与入库，及时发现缺货，并核对项目是否真的需要采购</span></div>
      <div class="head-actions">
        <button class="btn" onclick="openStockMovementModal('','restock')">+ 快速入库</button>
        <button class="btn btn-primary" onclick="openStockMovementModal('','consume')">− 快速领用</button>
      </div>
    </div>
    <div class="stat-grid stock-stat-grid">
      <div class="stat-card compact" onclick="nav('inventory');setInvFilter('status','低库存')"><div class="stat-icon ${restockItems.length?"si-orange":"si-gray"}">${icon("alert")}</div><div class="label">需要补货</div><div class="value ${restockItems.length?"orange":""}">${restockItems.length}</div><div class="meta">按每项自己的补货线判断</div></div>
      <div class="stat-card compact"><div class="stat-icon si-green">${icon("check")}</div><div class="label">在用规格健康</div><div class="value">${healthyCount}<span class="value-sub">/ ${activeTotal}</span></div><div class="meta">在用且高于补货线的规格</div></div>
      <div class="stat-card compact"><div class="stat-icon si-purple">${icon("activity")}</div><div class="label">${rangeLabel}领用</div><div class="value">${consumedQty.toLocaleString()}</div><div class="meta">${consumedPeriod.length} 笔出库流水</div></div>
      <div class="stat-card compact"><div class="stat-icon si-blue">${icon("cart")}</div><div class="label">库存可覆盖待购</div><div class="value">${coverage.covered.length}</div><div class="meta">另有 ${coverage.missing.length} 项仍有采购缺口</div></div>
    </div>

    <div class="activity-strip panel">
      <div class="activity-summary"><span>统计范围</span><strong>${rangeLabel}</strong><small>领用 ${consumedQty.toLocaleString()} · 入库 ${restockedQty.toLocaleString()}</small></div>
      <div class="trend-chart">${trendBars||'<span class="trend-empty">有出入库记录后显示趋势</span>'}</div>
      <div class="segmented range-segmented">${rangeButtons}</div>
    </div>

    <div class="dashboard-grid stock-dashboard-grid">
      <div class="panel">
        <div class="panel-head"><h2>补货建议</h2><div class="panel-head-actions"><span class="tag-count">${restockItems.length>10?`显示 10 / ${restockItems.length}`:`${restockItems.length} 个在用规格触及补货线`}</span><button class="btn btn-ghost btn-sm" onclick="openAlertSettings()">补货线设置</button>${restockItems.length?`<button class="btn btn-ghost btn-sm" onclick="copyRestockList()">复制清单</button>${restockItems.length>10?`<button class="btn btn-ghost btn-sm" onclick="nav('inventory');setInvFilter('status','低库存')">查看全部</button>`:""}`:""}</div></div>
        ${restockRows?`<div class="panel-body no-pad"><div class="tbl-wrap"><table class="tbl restock-table"><thead><tr><th>规格</th><th>当前库存</th><th>规则</th><th>建议补货</th><th></th></tr></thead><tbody>${restockRows}</tbody></table></div></div>`:`<div class="empty-hint">${icon("check")}
          <div class="empty-hint-copy"><strong>库存都在补货线以上</strong><span>为常用易耗件设置更高的补货线，触线后这里会直接给出建议补货量</span></div>
          <button class="btn btn-ghost btn-sm" onclick="nav('inventory')">去总库存</button>
        </div>`}
      </div>
      <div class="panel">
        <div class="panel-head"><h2>${rangeLabel}消耗排行</h2><span class="tag-count">${consumedPeriod.length} 笔领用</span></div>
        <div class="panel-body usage-list">${consumedBars||`<div class="empty-hint compact">
          ${icon("activity")}
          <div class="empty-hint-copy"><strong>还没有领用记录</strong><span>用“领用”记录一次出库，这里会开始统计消耗最多的规格</span></div>
          <button class="btn btn-ghost btn-sm" onclick="openStockMovementModal('','consume')">快速领用</button>
        </div>`}</div>
      </div>
    </div>

    <div class="panel coverage-panel">
      <div class="panel-head"><h2>待购 BOM 与现有库存核对</h2><div class="panel-head-actions"><span class="tag-count"><b class="text-green">${coverage.covered.length} 项库存可覆盖</b> · ${coverage.missing.length} 项仍有缺口</span>${coverage.covered.length>shownCovered.length||coverage.missing.length>shownMissing.length?`<button class="btn btn-ghost btn-sm" onclick="nav('shopping')">查看全部</button>`:""}</div></div>
      <div class="coverage-columns">
        <div><div class="coverage-title">库存可覆盖</div>${coverageRows||'<div class="mini-empty">当前待购项中没有可直接由库存覆盖的项目</div>'}</div>
        <div><div class="coverage-title">需要采购</div>${missingRows||'<div class="mini-empty">没有缺货的待购项</div>'}</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head movement-panel-head"><div><h2>出入库流水</h2><span class="tag-count">${filteredMovements.length} / ${state.movements.length} 笔</span></div><div class="movement-tools"><div class="segmented">${movementFilters}</div><label class="mini-search"><span>${icon("search")}</span><input id="movementSearch" value="${h(state.movementQuery)}" placeholder="搜索规格或备注" oninput="onMovementSearch(this,event)" oncompositionend="onMovementSearch(this)"></label></div></div>
      <div class="movement-list">${movementRows||'<div class="mini-empty roomy">没有符合条件的流水。以后使用“领用/入库”修改数量，系统会自动留下记录。</div>'}</div>
      ${filteredMovements.length>recent.length?`<div class="movement-more"><button class="btn" onclick="showMoreMovements()">再显示 ${Math.min(20,filteredMovements.length-recent.length)} 笔</button></div>`:""}
    </div>
  `;
}

function setActivityDays(days){state.activityDays=Number(days)||0;persistUiPrefs();render();}
function setMovementFilter(filter){state.movementFilter=filter;state.movementLimit=10;render();}
function toggleOrphanMovements(){state.movementShowOrphans=!state.movementShowOrphans;state.movementLimit=10;render();}
let _movementSearchTimer=null;
function onMovementSearch(input,e){
  state.movementQuery=input.value;
  /* 中文输入法组词期间（拼音候选框还开着）不能触发重渲染：
     render() 会销毁并重建这个输入框，焦点与候选会话会被打断，
     用户没法连续输入中文。等 compositionend 或非组词输入再刷新。 */
  if(e&&e.isComposing) return;
  clearTimeout(_movementSearchTimer);
  _movementSearchTimer=setTimeout(()=>{
    state.movementLimit=10;render();
    requestAnimationFrame(()=>{const el=document.getElementById("movementSearch");if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length);}});
  },160);
}
function showMoreMovements(){state.movementLimit+=20;render();}

