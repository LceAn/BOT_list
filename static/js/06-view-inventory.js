/* 06-view-inventory.js — 视图：总库存（器件 / 规格 / 表格）（加载顺序即文件名序号；全局命名空间，无构建） */
/* ----------- Inventory ----------- */
function renderInventory(){
  const filtered = state.inventory.filter(i=>{
    if(state.invCatFilter!=="all" && i.category!==state.invCatFilter) return false;
    if(state.invStatusFilter!=="all"){
    if(state.invStatusFilter==="闲置" && !i.tags.includes("闲置")) return false;
    if(state.invStatusFilter==="停产" && !i.tags.includes("停产")) return false;
    if(state.invStatusFilter==="在用" && !i.tags.includes("在用")) return false;
    /* 低库存筛选与补货建议 / 侧边栏角标同一口径（needsRestock：排除停产、闲置），
       否则「查看全部」点进来的条数和面板数字对不上 */
    if(state.invStatusFilter==="低库存" && !needsRestock(i)) return false;
    }
    // 快捷标签：封装过滤
    if(state.invPkgFilter && state.invPkgFilter!=="all"){
      if(i.package!==state.invPkgFilter) return false;
    }
    if(state.invLocationFilter && state.invLocationFilter!=="all" && i.location!==state.invLocationFilter) return false;
    return true;
  });

  // ===== 顶部统计看板 =====
  const total=filtered.length;
  const granules=totalGranules(filtered);
  const totalVal=totalValue(filtered);
  const consumed=filtered.reduce((s,i)=>s+(i.consumed||0),0);
  const lowCount=filtered.filter(needsRestock).length;
  const countActive=filtered.filter(i=>i.tags.includes("在用")).length;
  const countIdle=filtered.filter(i=>i.tags.includes("闲置")).length;
  const countDead=filtered.filter(i=>i.tags.includes("停产")).length;
  const statCards=`
    <div class="inv-stats">
      <div class="inv-stat"><div class="ico-box" style="background:var(--primary-light);color:var(--primary)">${icon("boxes")}</div><div><div class="num-big">${total}</div><div class="lbl-sm">独立规格</div></div></div>
      <div class="inv-stat"><div class="ico-box" style="background:var(--purple-bg);color:var(--purple)">${icon("package")}</div><div><div class="num-big">${granules.toLocaleString()}</div><div class="lbl-sm">剩余颗粒</div></div></div>
      <div class="inv-stat"><div class="ico-box" style="background:var(--green-bg);color:var(--green)">${icon("coins")}</div><div><div class="num-big">${money(totalVal)}</div><div class="lbl-sm">动态价值</div></div></div>
      <div class="inv-stat"><div class="ico-box" style="background:var(--orange-bg);color:var(--orange)">${icon("alert")}</div><div><div class="num-big" style="color:var(--orange)">${lowCount}</div><div class="lbl-sm">低库存</div></div></div>
      <div class="inv-stat"><div class="ico-box" style="background:var(--red-bg);color:var(--red)">${icon("alert")}</div><div><div class="num-big" style="color:var(--red)">${countDead}</div><div class="lbl-sm">停产规格</div></div></div>
    </div>`;

  // ===== 类别分布（可点击筛选） =====
  const catStats={};
  CATEGORIES.forEach(c=>catStats[c]={count:0,value:0,gran:0});
  state.inventory.forEach(i=>{ // 始终基于全量库存算分布，不受当前筛选影响
    if(!catStats[i.category]) catStats[i.category]={count:0,value:0,gran:0};
    catStats[i.category].count++;
    catStats[i.category].gran+=i.quantity;
    catStats[i.category].value+=itemValue(i);
  });
  const maxVal=Math.max(1,...Object.values(catStats).map(c=>c.value));
  const distMini=Object.keys(catStats).map(c=>{
    const s=catStats[c]; if(!s.count) return "";
    const pct=Math.max(3,Math.round(s.value/maxVal*100));
    const active=state.invCatFilter===c;
    return `<button class="dist-mini-row ${active?"active":""}" onclick="setInvFilter('cat','${active?"all":c}')">
      <span class="top">
        <span class="cat-name"><span class="cat-dot" style="background:${catColor(c)}"></span>${c} <span class="cat-val">${s.count}种/${s.gran}颗</span></span>
        <span class="cat-val">¥${s.value.toFixed(0)}</span>
      </span>
      <span class="bar"><span class="bar-fill" style="width:${pct}%;background:${catColor(c)}"></span></span>
    </button>`;
  }).filter(Boolean).join("");

  // ===== 快捷封装标签 =====
  // 封装值常常很碎（一个电阻包就能带出好几种规格名）。按使用频次分层：
  // 常用封装做成标签，只出现一两次的收进下拉，避免十几个标签占满一整行。
  const pkgCount={};
  state.inventory.forEach(i=>{ const p=i.package; if(p&&p!=="-") pkgCount[p]=(pkgCount[p]||0)+1; });
  const pkgAll=Object.keys(pkgCount).sort((a,b)=>pkgCount[b]-pkgCount[a]||a.localeCompare(b,"zh-CN"));
  const pkgHot=pkgAll.filter(p=>pkgCount[p]>=2);
  const pkgRest=pkgAll.filter(p=>pkgCount[p]<2);
  const pkgTags = pkgAll.length ? `<div class="quick-tags"><span class="lbl">封装</span>
    <button class="qtag ${(!state.invPkgFilter||state.invPkgFilter==="all")?"active":""}" onclick="setInvFilter('pkg','all')">全部</button>
    ${pkgHot.map(p=>`<button class="qtag ${state.invPkgFilter===p?"active":""}" onclick="setInvFilter('pkg',${js(p)})">${h(p)}</button>`).join("")}
    ${pkgRest.length?`<label class="qtag-more"><select onchange="setInvFilter('pkg',this.value)" title="低频封装">
      <option value="all" ${pkgRest.includes(state.invPkgFilter)?"":"selected"}>其他 ${pkgRest.length} 种封装…</option>
      ${pkgRest.map(p=>`<option value="${h(p)}" ${state.invPkgFilter===p?"selected":""}>${h(p)}（${pkgCount[p]} 条）</option>`).join("")}
    </select></label>`:""}
  </div>` : "";

  const locationList=[...new Set(state.inventory.map(i=>i.location).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN"));
  if(state.invLocationFilter!=="all"&&!locationList.includes(state.invLocationFilter)) state.invLocationFilter="all";
  const locationFilter=locationList.length?`<label class="location-filter"><span>位置</span><select onchange="setInvFilter('location',this.value)">
    <option value="all">全部位置</option>${locationList.map(location=>`<option value="${h(location)}" ${state.invLocationFilter===location?"selected":""}>${h(location)}</option>`).join("")}
  </select></label>`:"";

  // ===== 状态筛选条 =====
  const statusChips=['<span class="lbl">状态</span>',
    `<button class="chip ${state.invStatusFilter==="all"?"active":""}" onclick="setInvFilter('status','all')">全部</button>`,
    `<button class="chip ${state.invStatusFilter==="在用"?"active":""}" onclick="setInvFilter('status','在用')">在用</button>`,
    `<button class="chip ${state.invStatusFilter==="闲置"?"active":""}" onclick="setInvFilter('status','闲置')">闲置</button>`,
    `<button class="chip ${state.invStatusFilter==="停产"?"active":""}" onclick="setInvFilter('status','停产')">停产</button>`,
    `<button class="chip ${state.invStatusFilter==="低库存"?"active":""}" onclick="setInvFilter('status','低库存')">低库存 / 用完</button>`,
  ].join("");

  // ===== 视图切换：器件 / 规格 / 表格 =====
  const viewToggle=`<div class="view-toggle">
    <button class="${state.invView==="device"?"active":""}" onclick="setInvView('device')" title="按器件查看，套装折叠">${icon("boxes")}器件</button>
    <button class="${state.invView==="card"?"active":""}" onclick="setInvView('card')" title="展开全部规格">${icon("cards")}规格</button>
    <button class="${state.invView==="table"?"active":""}" onclick="setInvView('table')" title="紧凑表格">${icon("list")}表格</button>
  </div>`;

  const viewHint = state.invView==="table" ? "双击数量或单价就地编辑 · 回车保存 · Esc 取消"
    : state.invView==="card" ? "全部规格平铺，每项独立可编辑"
    : "套装已折叠为一张卡，点击可展开其规格";

  let body;
  if(state.invView==="table") body=renderInvTable(filtered);
  else if(state.invView==="card") body=renderInvCards(filtered);
  else body=renderInvDevices(filtered);

  return `
    <div class="main-head">
      <div><div class="page-kicker">Inventory</div><h1>总库存</h1><span class="sub">${viewHint} · 当前 ${total} 种 / ${granules.toLocaleString()} 颗</span></div>
      <div class="head-actions">
        ${viewToggle}
        <button class="btn" onclick="exportInventoryCsv()">${icon("copy")}导出 CSV</button>
        <button class="btn" onclick="openStocktakeModal()">${icon("list")}批量盘点</button>
        <button class="btn btn-primary" onclick="openInventoryModal()">${icon("plus")}添加元器件</button>
      </div>
    </div>
    ${statCards}
    <div class="dist-mini">${distMini}</div>
    <div class="inventory-toolbar">
      ${locationFilter}
      ${pkgTags}
      <div class="filters">${statusChips}${state.invCatFilter!=="all"?`<button class="chip active" onclick="setInvFilter('cat','all')">${state.invCatFilter} ×</button>`:""}${state.invPkgFilter&&state.invPkgFilter!=="all"?`<button class="chip active" onclick="setInvFilter('pkg','all')">${state.invPkgFilter} ×</button>`:""}${state.invLocationFilter!=="all"?`<button class="chip active" onclick="setInvFilter('location','all')">${h(state.invLocationFilter)} ×</button>`:""}</div>
    </div>
    ${body}
  `;
}

/* 单个库存卡片：器件视图与规格视图共用同一模板 */
function invCardHtml(i){
    const primaryTag=i.tags.find(t=>["停产","闲置","低库存","在用"].includes(t))||"在用";
    const lowCls = isEmpty(i)?"t-停产":(isLow(i)?"t-低库存":"t-"+primaryTag);
    const val=itemValue(i);
    const originTag = i.fromPack ? `<span class="tag tag-source">← ${h(i.fromPack)}</span>` : "";
    const consumedInfo = i.consumed>0 ? `<span style="font-size:10.5px;color:var(--text-3)">用${i.consumed}/${i.origQty}</span>` : "";
    const lowBadge = isEmpty(i) ? `<span class="badge badge-red">已用完</span>` : (isLow(i)?`<span class="badge badge-orange">低库存</span>`:"");
    const statusBadge = primaryTag!=="在用" ? `<span class="badge ${STATUS_BADGE[primaryTag]||"badge-gray"}">${h(primaryTag)}</span>` : "";
    const locationHtml=i.location?`<div class="ic-location"><span>位置</span>${h(i.location)}</div>`:"";
    const noteHtml = i.note ? `<div class="ic-note">${h(i.note)}</div>` : "";
    const qtyStyle = isEmpty(i)?"color:var(--red);text-decoration:line-through":(isLow(i)?"color:var(--orange);font-weight:700":"");
    return `<div class="inv-card ${lowCls}">
      <div class="ic-actions">
        <button title="编辑" aria-label="编辑 ${h(i.name)}" onclick="openInventoryModal(${js(i.id)})">${icon("edit")}</button>
        <button class="del" title="删除" aria-label="删除 ${h(i.name)}" onclick="deleteInventory(${js(i.id)})">${icon("trash")}</button>
      </div>
      <div class="ic-head">
        <div>
          <div class="ic-name">${h(i.name)}</div>
          <div class="ic-pkg mono">${i.package&&i.package!=="-"?h(i.package):""}${i.model&&i.model!==i.name?(i.package&&i.package!=="-"?" · ":"")+h(i.model):""}</div>
        </div>
        <div class="ic-badge">${statusBadge}${lowBadge}</div>
      </div>
      <div class="ic-qty-row">
        <div class="ic-qty"><span style="${qtyStyle}">${i.quantity}</span><span class="unit">${h(i.unit)} ${consumedInfo}</span></div>
        <div class="ic-price"><div class="v">${val>0?money(val):"-"}</div><div class="sub">${originTag}</div></div>
      </div>
      ${locationHtml}
      ${noteHtml}
      <div class="stock-actions">
        <button ${isEmpty(i)?"disabled":""} onclick="openStockMovementModal(${js(i.id)},'consume')">− 领用</button>
        <button onclick="openStockMovementModal(${js(i.id)},'restock')">+ 入库</button>
        <span>补货 ≤${reorderPoint(i)} · 目标 ${restockTarget(i)}</span>
      </div>
    </div>`;
}

// 库存卡片视图（扁平结构：每个规格都是独立卡片，按类别分组）
function renderInvCards(filtered){
  if(!filtered.length) return '<div class="empty"><div class="ico">🗃</div><div class="ttl">没有匹配的元器件</div><div class="desc">调整筛选或添加新元器件</div><div class="empty-actions"><button class="btn" onclick="setInvFilter(\'cat\',\'all\');setInvFilter(\'status\',\'all\');setInvFilter(\'pkg\',\'all\');setInvFilter(\'location\',\'all\')">清除筛选</button><button class="btn btn-primary" onclick="openInventoryModal()">+ 添加元器件</button></div></div>';
  const sortBySpec=(a,b)=>{
    const pa=a.fromPack||"", pb=b.fromPack||"";
    if(pa!==pb) return pa.localeCompare(pb);
    return 0;
  };
  const grouped={};
  filtered.forEach(i=>{ (grouped[i.category]||(grouped[i.category]=[])).push(i); });

  const sections=categoriesInUse(filtered).map(cat=>{
    const items=grouped[cat]; if(!items.length) return "";
    items.sort(sortBySpec);
    const cards=items.map(invCardHtml).join("");
    const catGranules=items.reduce((s,i)=>s+i.quantity,0);
    const catVal=items.reduce((s,i)=>s+itemValue(i),0);
    return `<section class="inventory-category">
      <div class="inventory-category-head">
        <span class="dot" style="background:${catColor(cat)}"></span>
        <strong style="color:${catColor(cat)}">${cat}</strong>
        <span>${items.length} 种 · ${catGranules.toLocaleString()} 颗 · ${money(catVal)}</span>
      </div>
      <div class="inv-grid">${cards}</div>
    </section>`;
  }).filter(Boolean).join("");
  return sections;
}

/* ============================================================
 *  器件视图（默认）
 *  207 条里 193 条是套装拆件（电阻包的 60 种阻值、电容包的 61 种容值…），
 *  全部平铺会产生上万像素的长页面，真正关心的独立器件被淹没。
 *  这里按来源归组：散件逐张展示，套装聚合成一张可展开的卡片。
 * ============================================================ */
function packCardHtml(name, items){
  const open=state.openPacks.has(name);
  const totQty=items.reduce((s,i)=>s+(Number(i.quantity)||0),0);
  const totOrig=items.reduce((s,i)=>s+(Number(i.origQty)||Number(i.quantity)||0),0);
  const used=Math.max(0,totOrig-totQty);
  const val=items.reduce((s,i)=>s+itemValue(i),0);
  const first=items[0]||{};
  const locs=Array.from(new Set(items.map(i=>i.location).filter(Boolean)));
  const lowCount=items.filter(i=>isLow(i)||isEmpty(i)).length;
  const pct=totOrig?Math.round(totQty/totOrig*100):0;
  const meta=[`${items.length} 种规格`];
  if(first.category) meta.push(first.category);
  if(first.package&&first.package!=="-") meta.push(first.package);
  return `<div class="pack-card ${open?"open":""}">
    <button class="pack-head" onclick="togglePack(${js(name)})" aria-expanded="${open}">
      <span class="pack-chev">${icon("chevron")}</span>
      <span class="pack-title">
        <strong>${h(name)}</strong>
        <small>${h(meta.join(" · "))}</small>
      </span>
      <span class="pack-nums">
        <span class="pack-num"><b>${totQty.toLocaleString()}</b><small>剩余</small></span>
        <span class="pack-num"><b>${used.toLocaleString()}</b><small>已用</small></span>
        <span class="pack-num"><b>${money(val)}</b><small>价值</small></span>
      </span>
    </button>
    <div class="pack-progress"><span style="width:${pct}%"></span></div>
    <div class="pack-meta">
      <span>剩余占比 ${pct}%</span>
      ${locs.length?`<span>存放 ${locs.map(h).join(" / ")}</span>`:""}
      ${lowCount?`<span class="pack-alert">${lowCount} 个规格需补货</span>`:""}
      <span class="pack-hint">${open?"点击收起":`点击展开 ${items.length} 种规格`}</span>
    </div>
    ${open?`<div class="pack-body"><div class="inv-grid">${items.map(invCardHtml).join("")}</div></div>`:""}
  </div>`;
}

function renderInvDevices(filtered){
  if(!filtered.length) return '<div class="empty"><div class="ico">🗃</div><div class="ttl">没有匹配的元器件</div><div class="desc">调整筛选或添加新元器件</div><div class="empty-actions"><button class="btn" onclick="setInvFilter(\'cat\',\'all\');setInvFilter(\'status\',\'all\');setInvFilter(\'pkg\',\'all\');setInvFilter(\'location\',\'all\')">清除筛选</button><button class="btn btn-primary" onclick="openInventoryModal()">+ 添加元器件</button></div></div>';

  const loose=filtered.filter(i=>!i.fromPack);
  const packItems=filtered.filter(i=>i.fromPack);
  const packMap=groupByPack(packItems);
  const packNames=Object.keys(packMap).filter(Boolean).sort((a,b)=>String(a).localeCompare(String(b),"zh-CN"));

  const grouped={};
  loose.forEach(i=>{ (grouped[i.category]||(grouped[i.category]=[])).push(i); });
  const looseSections=categoriesInUse(loose).map(cat=>{
    const items=grouped[cat]; if(!items.length) return "";
    const gran=items.reduce((s,i)=>s+i.quantity,0);
    const val=items.reduce((s,i)=>s+itemValue(i),0);
    return `<section class="inventory-category">
      <div class="inventory-category-head">
        <span class="dot" style="background:${catColor(cat)}"></span>
        <strong style="color:${catColor(cat)}">${cat}</strong>
        <span>${items.length} 种 · ${gran.toLocaleString()} 颗 · ${money(val)}</span>
      </div>
      <div class="inv-grid">${items.map(invCardHtml).join("")}</div>
    </section>`;
  }).filter(Boolean).join("");

  return `
    ${loose.length?`<div class="group-head">
      <strong>独立器件</strong><span>${loose.length} 项 · 未归入套装</span>
    </div>${looseSections}`:""}
    ${packNames.length?`<div class="group-head">
      <strong>套装 / 分包</strong><span>${packNames.length} 个套装 · 共 ${packItems.length} 种规格</span>
    </div>
    <div class="pack-grid">${packNames.map(n=>packCardHtml(n,packMap[n])).join("")}</div>`:""}
  `;
}

function togglePack(name){
  if(state.openPacks.has(name)) state.openPacks.delete(name);
  else state.openPacks.add(name);
  persistUiPrefs(); render();
}

// 库存表格（强化状态）
function renderInvTable(filtered){
  if(!filtered.length) return '<div class="empty"><div class="ico">🗃</div><div class="ttl">没有匹配的元器件</div><div class="desc">调整筛选或添加新元器件</div><div class="empty-actions"><button class="btn" onclick="setInvFilter(\'cat\',\'all\');setInvFilter(\'status\',\'all\');setInvFilter(\'pkg\',\'all\');setInvFilter(\'location\',\'all\')">清除筛选</button><button class="btn btn-primary" onclick="openInventoryModal()">+ 添加元器件</button></div></div>';
  // 按类别分组
  const grouped={};
  filtered.forEach(i=>{ (grouped[i.category]||(grouped[i.category]=[])).push(i); });

  const sections=categoriesInUse(filtered).map(cat=>{
    const items=grouped[cat]; if(!items.length) return "";
    const rows=items.map(i=>{
      const primaryTag=i.tags.find(t=>["停产","闲置","低库存","在用"].includes(t))||"在用";
      const tagBadge = i.tags.map(t=>`<span class="badge ${STATUS_BADGE[t]||"badge-gray"}">${h(t)}</span>`).join("");
      const subtotal=itemValue(i);
      const originTag = i.fromPack ? `<span class="pkg mono tag-source-text">← ${h(i.fromPack)}</span>` : "";
      const consumedInfo = i.consumed>0 ? ` <span style="color:var(--text-3);font-size:11px">用${i.consumed}</span>` : "";
      const lowBadge = isEmpty(i) ? `<span class="badge badge-red">用完</span>` : (isLow(i)?`<span class="badge badge-orange">低</span>`:"");
      const qtyStyle = isEmpty(i)?"color:var(--red);text-decoration:line-through":(isLow(i)?"color:var(--orange);font-weight:700":"");
      return `<tr data-id="${h(i.id)}" class="inv-row t-${h(primaryTag)}">
        <td class="model-cell">${h(i.name)}${i.package&&i.package!=="-"?`<span class="pkg mono">${h(i.package)}</span>`:""}${originTag}</td>
        <td><span contenteditable="false" class="editable num" data-field="quantity" ondblclick="editCell(this,${js(i.id)},'quantity')" onblur="saveCell(this,${js(i.id)},'quantity')" onkeydown="onCellKey(event)" style="${qtyStyle}">${i.quantity}</span> <span style="color:var(--text-3);font-size:11px">${h(i.unit)}</span>${consumedInfo}</td>
        <td class="num">${i.fromPack?'<span style="color:var(--text-3)">套装</span>':`<span contenteditable="false" class="editable" data-field="unitPrice" ondblclick="editCell(this,${js(i.id)},'unitPrice')" onblur="saveCell(this,${js(i.id)},'unitPrice')" onkeydown="onCellKey(event)">${i.unitPrice.toFixed(2)}</span>`}</td>
        <td class="num" style="font-weight:600">${subtotal>0?money(subtotal):"-"}</td>
        <td class="location-cell">${i.location?h(i.location):'<span class="text-muted">未设置</span>'}</td>
        <td>${lowBadge||tagBadge}</td>
        <td class="note-cell">${h(i.note||"")}</td>
        <td><div class="row-actions">
          <button class="btn btn-ghost btn-sm" ${isEmpty(i)?"disabled":""} title="领用" onclick="openStockMovementModal(${js(i.id)},'consume')">−</button>
          <button class="btn btn-ghost btn-sm" title="入库" onclick="openStockMovementModal(${js(i.id)},'restock')">+</button>
          <button class="btn btn-ghost btn-sm" title="编辑" aria-label="编辑 ${h(i.name)}" onclick="openInventoryModal(${js(i.id)})">${icon("edit")}</button>
          <button class="btn btn-danger btn-sm" title="删除" aria-label="删除 ${h(i.name)}" onclick="deleteInventory(${js(i.id)})">${icon("trash")}</button>
        </div></td>
      </tr>`;
    }).join("");
    const isOpen=openCats.has(cat);
    const catVal=items.reduce((s,i)=>s+itemValue(i),0);
    const catGran=items.reduce((s,i)=>s+i.quantity,0);
    return `<div class="cat-section">
      <button type="button" class="cat-head ${isOpen?"open":""}" aria-expanded="${isOpen}" onclick="toggleCat('${cat}')">
        <span class="chev">▶</span><span class="name" style="color:${catColor(cat)}">${cat}</span>
        <span class="count">${items.length}种/${catGran}颗</span>
        <span class="val">${money(catVal)}</span>
      </button>
      <div class="cat-body ${isOpen?"open":""}">
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>规格 / 名称</th><th class="num">剩余</th><th class="num">单价</th><th class="num">价值</th><th>位置</th><th>状态</th><th>备注</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </div>
    </div>`;
  }).filter(Boolean).join("");
  return sections;
}
function setInvView(v){ state.invView=v; persistUiPrefs(); render(); }
function setInvFilter(type,val){ if(type==="cat") state.invCatFilter=val; else if(type==="status") state.invStatusFilter=val; else if(type==="pkg") state.invPkgFilter=val; else if(type==="location") state.invLocationFilter=val; render(); }
function toggleCat(cat){
  if(openCats.has(cat)) openCats.delete(cat); else openCats.add(cat);
  render();
}

/* inline editable cell */
function editCell(el,id,field){
  el.dataset.editBackup=el.textContent;   // Esc 取消时恢复
  el.contentEditable="true"; el.focus();
  // select all
  const r=document.createRange(); r.selectNodeContents(el);
  const sel=window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
function onCellKey(e){
  if(e.key==="Enter"){ e.preventDefault(); e.target.blur(); }
  if(e.key==="Escape"){
    // 取消编辑：恢复进入编辑前的值并跳过保存（不走 blur 默认的提交路径）
    const el=e.target;
    el.dataset.editCancel="1";
    if(el.dataset.editBackup!=null) el.textContent=el.dataset.editBackup;
    el.blur();
  }
}
function saveCell(el,id,field){
  el.contentEditable="false";
  if(el.dataset.editCancel){ delete el.dataset.editCancel; delete el.dataset.editBackup; return; }
  const item=state.inventory.find(i=>i.id===id); if(!item) return;
  let v=el.textContent.trim().replace(/[¥,]/g,"");
  let num=parseFloat(v);
  if(field==="quantity"){
    num=Math.max(0,Math.round(num||0));
    commitStockChange(item,num,"adjust","表格快速调整");
    el.textContent=num;
  }
  else if(field==="unitPrice"){
    if(v!==""&&!Number.isFinite(num)){
      // 非法输入（如字母）不应静默变成 0，那会让库存资产悄悄失真
      toast("单价无法识别："+v);
      el.textContent=item.unitPrice.toFixed(2);
      delete el.dataset.editBackup;
      return;
    }
    num=Math.max(0,isNaN(num)?0:num); item.unitPrice=num; el.textContent=num.toFixed(2);
  }
  delete el.dataset.editBackup;
  saveData(); render();
}

