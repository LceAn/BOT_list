/* 09-view-search.js — 视图：全局搜索结果（加载顺序即文件名序号；全局命名空间，无构建） */
/* ----------- Search ----------- */
let _searchTimer=null;
const SEARCH_PAGE_SIZE=50;
const searchPages={inventory:0,bom:0};

function resetSearch(){
  clearTimeout(_searchTimer);
  searchPages.inventory=searchPages.bom=0;
}

function applySearch(value){
  resetSearch();
  state.search=String(value||"").trim();
  if(!state.search){ render(); return; }
  const main=document.getElementById("main");
  main.innerHTML=renderSearch(state.search);
  main.scrollTop=0;
}

function searchFor(query){
  const input=document.getElementById("globalSearch");if(input)input.value=query||"";
  applySearch(query);
}
function onGlobalSearch(v){
  clearTimeout(_searchTimer);
  _searchTimer=setTimeout(()=>applySearch(v),120);
}

function turnSearchPage(group,delta){
  if(!state.search) return;
  searchPages[group]+=delta;
  const main=document.getElementById("main");
  // Keep the other panel (and its scroll position) in place.
  const current=main.querySelector(`[data-search-panel="${group}"]`);
  const next=document.createElement("template");
  next.innerHTML=renderSearch(state.search);
  const replacement=next.content.querySelector(`[data-search-panel="${group}"]`);
  if(!current||!replacement){ main.innerHTML=next.innerHTML; return; }
  current.replaceWith(replacement);
  const control=replacement.querySelector(`[data-search-${delta>0?"next":"prev"}]:enabled`)
    ||replacement.querySelector(".search-pages button:enabled");
  control?.focus({preventScroll:true});
  replacement.scrollIntoView({block:"start"});
}

function searchWindow(hits,group){
  const pages=Math.ceil(hits.length/SEARCH_PAGE_SIZE);
  const page=searchPages[group]=Math.max(0,Math.min(searchPages[group],pages-1));
  const start=page*SEARCH_PAGE_SIZE;
  const title=group==="inventory"?"库存":"BOM";
  const pager=pages<=1?"":`<nav class="search-pages" aria-label="${title}分页">
    <button class="btn btn-sm" data-search-prev="${group}" onclick="turnSearchPage('${group}',-1)" ${page===0?"disabled":""}>上一页</button>
    <span role="status">${page+1} / ${pages}</span>
    <button class="btn btn-sm" data-search-next="${group}" onclick="turnSearchPage('${group}',1)" ${page>=pages-1?"disabled":""}>下一页</button>
  </nav>`;
  return {items:hits.slice(start,start+SEARCH_PAGE_SIZE),pager};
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
    const bStr=[b.refDes,b.name,b.model,b.note,b.category,b.package,p.name,b.status].join(" ").toLowerCase();
    if(tokens.every(t=>bStr.includes(t)))
      bomHits.push(Object.assign({},b,{projectName:p.name,projectId:p.id}));
  }));

  const inv=searchWindow(invHits,"inventory"), bom=searchWindow(bomHits,"bom");
  const invRows=inv.items.map(i=>{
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
  const bomRows=bom.items.map(b=>`<tr style="cursor:pointer" onclick="nav('project',${js(b.projectId)})">
    <td class="mono" style="font-weight:600">${highlight(b.refDes,tokens)}</td>
    <td>${highlight(b.name,tokens)}${b.model&&b.model!==b.name?`<span class="pkg mono">${highlight(b.model,tokens)}</span>`:""}${b.package&&b.package!=="-"?`<span class="pkg mono">${highlight(b.package,tokens)}</span>`:""}</td><td>${highlight(b.projectName,tokens)}</td>
    <td><span class="badge ${STATUS_BADGE[b.status]||"badge-gray"}">${highlight(b.status,tokens)}</span></td>
  </tr>`).join("");
  return `
    <div class="main-head"><div><div class="page-kicker">Global search</div><h1>搜索结果</h1><span class="sub">“${h(q)}” 找到 ${invHits.length} 个库存规格与 ${bomHits.length} 个 BOM 项 · 支持组合搜索，如 0603 10k</span></div></div>
    ${invHits.length?`<div class="panel" data-search-panel="inventory"><div class="panel-head"><h2>库存匹配</h2><span class="tag-count">${invHits.length} 项</span>${inv.pager}</div><div class="panel-body no-pad"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>规格/名称</th><th>类别</th><th class="num">剩余</th><th class="num">价值</th><th>状态</th><th></th></tr></thead>
      <tbody>${invRows}</tbody></table></div></div></div>`:""}
    ${bomHits.length?`<div class="panel" data-search-panel="bom"><div class="panel-head"><h2>BOM 匹配</h2><span class="tag-count">${bomHits.length} 项</span>${bom.pager}</div><div class="panel-body no-pad"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>位号</th><th>名称</th><th>项目</th><th>状态</th></tr></thead>
      <tbody>${bomRows}</tbody></table></div></div></div>`:""}
    ${!invHits.length&&!bomHits.length?`<div class="empty"><div class="ico">🔍</div><div class="ttl">没有匹配结果</div><div class="desc">试试组合关键词，如 "0603 10k" 或 "ESP32"</div><div class="empty-actions"><button class="btn" onclick="searchFor('')">清空搜索</button></div></div>`:""}
  `;
}

