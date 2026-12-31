/* 07-view-shopping.js — 视图：待购清单与采购清单复制（加载顺序即文件名序号；全局命名空间，无构建） */
/* ----------- Shopping：跨项目待购清单 ----------- */
function renderShopping(){
  const coverage=getBomCoverage();
  const coverageByBom=new Map(coverage.results.map(x=>[x.bom,x]));
  const byProject=Object.create(null);
  let totalPending=0;
  state.projects.forEach(p=>p.bom.forEach(b=>{
    if(b.status!=="待购") return;
    totalPending++;
    (byProject[p.id]=byProject[p.id]||[]).push(b);
  }));
  const sections=state.projects.map(p=>{
    const items=byProject[p.id]; if(!items||!items.length) return "";
    const rows=items.map(b=>{
      const hit=coverageByBom.get(b);
      const fullyCovered=hit?.missingQty===0;
      const partiallyCovered=hit?.coveredQty>0&&hit?.missingQty>0;
      const stockSummary=hit?.allocations.map(x=>`${x.item.name} ×${x.quantity}`).join(" + ")||"";
      return `
      <tr>
        <td style="width:36px">${fullyCovered?`<span class="coverage-state ok shopping-cover-icon">${icon("check")}</span>`:partiallyCovered?'<span class="coverage-state partial shopping-cover-icon">½</span>':`<input type="checkbox" class="shopping-check" title="全部数量已直接购齐，标记为已购" onchange="completeShopping(${js(p.id)},${js(b.id)})">`}</td>
        <td class="mono" style="font-weight:600">${h(b.refDes)}</td>
        <td class="model-cell">${h(b.name)}${b.model&&b.model!==b.name?`<span class="pkg mono">${h(b.model)}</span>`:""}${b.package&&b.package!=="-"?`<span class="pkg mono">${h(b.package)}</span>`:""}</td>
        <td class="num">${hit?.required||b.quantity||"-"}${hit?.missingQty>0&&hit.missingQty!==hit.required?`<small class="qty-shortage">需采购 ${hit.missingQty}</small>`:""}</td>
        <td>${fullyCovered?`<span class="buy-decision have">库存可覆盖<small>${h(stockSummary)}</small></span>`:partiallyCovered?`<span class="buy-decision partial">已有 ${hit.coveredQty} · 需采购 ${hit.missingQty}<small>${h(stockSummary)}</small></span>`:`<span class="buy-decision buy">需要采购 ${hit?.missingQty||b.quantity||1}</span>`}</td>
        <td>${fullyCovered?`<button class="btn btn-sm" onclick="useInventoryForBom(${js(p.id)},${js(b.id)})">从库存领用</button>`:partiallyCovered?`<button class="btn btn-sm" onclick="openStockMovementModal(${js(hit.item.id)},'restock',${hit.missingQty})">先补货 ${hit.missingQty}</button>`:`<span class="note-cell">${h(b.note||"")}</span>`}</td>
      </tr>`;
    }).join("");
    return `<div class="cat-section" style="border-top:1px solid var(--border)">
      <div class="cat-head open"><span class="name">🔌 ${h(p.name)}</span><span class="count">${items.length} 项待购</span></div>
      <div class="cat-body open"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th></th><th>位号</th><th>名称 / 型号</th><th class="num">数量</th><th>采购判断</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div></div>
    </div>`;
  }).join("");
  return `
    <div class="main-head">
      <div><div class="page-kicker">Procurement</div><h1>待购清单</h1><span class="sub">先核对现有库存，再生成真正需要购买的清单</span></div>
      <div class="head-actions">
        <button class="btn" onclick="exportShoppingCsv()">${icon("copy")}导出 CSV</button>
        <button class="btn btn-primary" onclick="copyShoppingList()">${icon("copy")}复制采购清单</button>
      </div>
    </div>
    ${totalPending?`<div class="shopping-summary"><div><span>待购 BOM</span><strong>${totalPending}</strong></div><div class="safe"><span>库存可覆盖</span><strong>${coverage.covered.length}</strong></div><div class="warn"><span>实际需采购</span><strong>${coverage.missing.length}</strong></div></div><div class="panel"><div class="panel-head"><h2>${coverage.missing.length} 项确实需要采购</h2><span class="tag-count">${coverage.partial.length?coverage.partial.length+" 项已有部分库存 · ":""}已拦截 ${coverage.covered.length} 项重复购买</span></div><div class="panel-body no-pad">${sections}</div></div>`
      :`<div class="empty"><div class="ico">✓</div><div class="ttl">采购清单已清空</div><div class="desc">所有项目的 BOM 项都已购齐、已有或排除</div></div>`}
  `;
}
function completeShopping(pid, bomId){
  const p=state.projects.find(x=>x.id===pid); if(!p) return;
  const hits=p.bom.filter(x=>x.id===bomId);
  if(hits.length!==1||hits[0].status!=="待购"){
    render(); toast("清单已变更或存在重复编号，请重新核对"); return;
  }
  const b=hits[0];
  b.status="已购"; saveData(); render();
  toast(`✅ 已购：${b.name}（${p.name}）`);
}
function collectShoppingText(){
  const missingByBom=new Map(getBomCoverage().missing.map(x=>[x.bom,x]));
  const lines=[];
  state.projects.forEach(p=>{
    const items=p.bom.filter(b=>b.status==="待购"&&missingByBom.has(b));
    if(!items.length) return;
    lines.push("【"+p.name+"】");
    items.forEach(b=>{
      const shortage=missingByBom.get(b);
      lines.push(`  ${b.refDes}  ${b.name}${b.model&&b.model!==b.name?" ("+b.model+")":""}${b.package&&b.package!=="-"?" ["+b.package+"]":""} ×${shortage.missingQty}${shortage.coveredQty?`  — 库存可覆盖 ${shortage.coveredQty}`:b.note?"  — "+b.note:""}`);
    });
  });
  return lines.join("\n");
}
function copyShoppingList(){
  const text=collectShoppingText();
  if(!text){ toast("没有待购项"); return; }
  const fallback=()=>{
    const ta=document.createElement("textarea");
    ta.value=text; ta.style.position="fixed"; ta.style.opacity="0";
    document.body.appendChild(ta); ta.select();
    try{ document.execCommand("copy"); toast("📋 采购清单已复制到剪贴板"); }
    catch(e){ toast("复制失败，请手动选择文本"); }
    ta.remove();
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(()=>toast("📋 采购清单已复制到剪贴板"), fallback);
  }else fallback();
}

function collectRestockText(){
  const items=state.inventory.filter(needsRestock).sort((a,b)=>{
    if(isEmpty(a)!==isEmpty(b)) return isEmpty(a)?-1:1;
    return recommendedRestock(b)-recommendedRestock(a)||a.name.localeCompare(b.name,"zh-CN");
  });
  if(!items.length) return "";
  return ["【补货建议】",...items.map(i=>`  ${i.name}${i.package&&i.package!=="-"?" ["+i.package+"]":""} ×${recommendedRestock(i)} ${i.unit}${i.location?"  · "+i.location:""}`)].join("\n");
}
function copyRestockList(){
  const text=collectRestockText();
  if(!text){toast("当前没有需要补货的规格");return;}
  const fallback=()=>{
    const ta=document.createElement("textarea");
    ta.value=text;ta.style.position="fixed";ta.style.opacity="0";
    document.body.appendChild(ta);ta.select();
    try{document.execCommand("copy");toast("📋 补货清单已复制到剪贴板");}
    catch(e){toast("复制失败，请手动选择文本");}
    ta.remove();
  };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(()=>toast("📋 补货清单已复制到剪贴板"),fallback);
  }else fallback();
}

