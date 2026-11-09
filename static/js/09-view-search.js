/* 09-view-search.js — 视图：全局搜索结果（加载顺序即文件名序号；全局命名空间，无构建） */
/* ----------- Search ----------- */
let _searchTimer = null;
function searchFor(query){
  state.search=String(query||"");
  const input=document.getElementById("globalSearch");if(input)input.value=state.search;
  render();
}
function onGlobalSearch(v){
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(()=>{ state.search = v.trim(); render(); }, 120);
}
function renderSearch(q){
  const tokens=q.toLowerCase().split(/\s+/).filter(t=>t.length>0);
  // 库存匹配（扁平结构，直接匹配每个规格条目）
  const invHits=state.inventory.filter(i=>{
    const s=[i.name,i.model,i.category,i.note,i.package,i.location,i.fromPack||""].join(" ").toLowerCase();
    return tokens.every(t=>s.includes(t));
  });
  // BOM 匹配
  const bomHits=[];
  state.projects.forEach(p=>p.bom.forEach(b=>{
    const bStr=[b.refDes,b.name,b.model,b.note,b.category].join(" ").toLowerCase();
    if(tokens.every(t=>bStr.includes(t)))
      bomHits.push(Object.assign({},b,{projectName:p.name,projectId:p.id}));
  }));

  const invRows=invHits.map(i=>{
    const tag=i.tags.map(t=>`<span class="badge ${STATUS_BADGE[t]||"badge-gray"}">${h(t)}</span>`).join("");
    const origin = i.fromPack?`<span class="pkg mono tag-source-text">← ${highlight(i.fromPack,tokens)}</span>`:"";
    // 副信息行：型号 / 封装 / 位置，命中备注时一并显示，便于确认“为什么匹配”
    const meta=[i.model&&i.model!==i.name?highlight(i.model,tokens):"",
                i.package&&i.package!=="-"?highlight(i.package,tokens):"",
                i.location?highlight(i.location,tokens):""].filter(Boolean).join(" · ");
    const noteHit=(i.note&&tokens.some(t=>String(i.note).toLowerCase().includes(t)))
      ? `<span class="pkg">${highlight(i.note,tokens)}</span>` : "";
    return `<tr>
      <td class="model-cell">${highlight(i.name,tokens)}<span class="pkg mono">${meta}</span>${noteHit}${origin}</td>
      <td>${highlight(i.category,tokens)}</td>
      <td class="num">${i.quantity} ${h(i.unit)}${i.consumed?` <span style="color:var(--text-3);font-size:11px">(用${i.consumed})</span>`:""}</td>
      <td>${money(itemValue(i))}</td>
      <td>${tag}</td>
      <td><div class="row-actions always"><button class="btn btn-ghost btn-sm" ${isEmpty(i)?"disabled":""} onclick="openStockMovementModal(${js(i.id)},'consume')">领用</button><button class="btn btn-ghost btn-sm" onclick="openStockMovementModal(${js(i.id)},'restock')">入库</button><button class="btn btn-ghost btn-sm" onclick="openInventoryModal(${js(i.id)})">编辑</button></div></td>
    </tr>`;
  }).join("");
  const bomRows=bomHits.map(b=>`<tr style="cursor:pointer" onclick="nav('project',${js(b.projectId)})">
    <td class="mono" style="font-weight:600">${highlight(b.refDes,tokens)}</td>
    <td>${highlight(b.name,tokens)}${b.model&&b.model!==b.name?`<span class="pkg mono">${highlight(b.model,tokens)}</span>`:""}</td><td>${h(b.projectName)}</td>
    <td><span class="badge ${STATUS_BADGE[b.status]||"badge-gray"}">${h(b.status)}</span></td>
  </tr>`).join("");
  return `
    <div class="main-head"><div><div class="page-kicker">Global search</div><h1>搜索结果</h1><span class="sub">“${h(q)}” 找到 ${invHits.length} 个库存规格与 ${bomHits.length} 个 BOM 项 · 支持组合搜索，如 0603 10k</span></div></div>
    ${invHits.length?`<div class="panel"><div class="panel-head"><h2>库存匹配</h2><span class="tag-count">${invHits.length} 项</span></div><div class="panel-body no-pad"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>规格/名称</th><th>类别</th><th class="num">剩余</th><th class="num">价值</th><th>状态</th><th></th></tr></thead>
      <tbody>${invRows}</tbody></table></div></div></div>`:""}
    ${bomHits.length?`<div class="panel"><div class="panel-head"><h2>BOM 匹配</h2><span class="tag-count">${bomHits.length} 项</span></div><div class="panel-body no-pad"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>位号</th><th>名称</th><th>项目</th><th>状态</th></tr></thead>
      <tbody>${bomRows}</tbody></table></div></div></div>`:""}
    ${!invHits.length&&!bomHits.length?`<div class="empty"><div class="ico">🔍</div><div class="ttl">没有匹配结果</div><div class="desc">试试组合关键词，如 "0603 10k" 或 "ESP32"</div><div class="empty-actions"><button class="btn" onclick="searchFor('')">清空搜索</button></div></div>`:""}
  `;
}

