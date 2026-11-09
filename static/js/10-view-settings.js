/* 10-view-settings.js — 视图：设置中心四分区 + 数据体检 + 导入导出（加载顺序即文件名序号；全局命名空间，无构建） */
/* ----------- Settings ----------- */
/* 数据体检：找出会影响统计准确性或显示的问题。
   只做提示、不自动修改，避免误伤用户有意为之的数据（例如同规格分多处存放）。 */
function diagnoseData(){
  const issues=[], inv=state.inventory||[];

  // 散件中出现同名同封装 —— 多为重复录入；套装拆件同名属正常，故排除 fromPack
  const seen=new Map();
  inv.filter(i=>!i.fromPack).forEach(i=>{
    const key=`${i.name}||${i.package||"-"}`;
    if(!seen.has(key)) seen.set(key,[]);
    seen.get(key).push(i);
  });
  const dups=Array.from(seen.entries()).filter(([,list])=>list.length>1);
  if(dups.length) issues.push({level:"warn", title:`${dups.length} 组同名同封装的散件`,
    desc:"可能是重复录入；若确为不同批次，建议在备注或存放位置中区分",
    items:dups.slice(0,5).map(([,l])=>`${l[0].name} (${l[0].package||"-"}) ×${l.length}`)});

  // 有数量但单价为 0 —— 会让「库存资产」偏低
  const noPrice=inv.filter(i=>!i.fromPack && Number(i.unitPrice)===0 && Number(i.quantity)>0);
  if(noPrice.length) issues.push({level:"info", title:`${noPrice.length} 项未填单价`,
    desc:"这些条目按 ¥0 计入，库存资产与套装分摊会偏低",
    items:noPrice.slice(0,5).map(i=>i.name)});

  // 标记「在用」但数量为 0 —— 会长期占着补货建议
  const zeroInUse=inv.filter(i=>(i.tags||[]).includes("在用") && Number(i.quantity)===0);
  if(zeroInUse.length) issues.push({level:"warn", title:`${zeroInUse.length} 项标记「在用」但数量为 0`,
    desc:"建议补货或改为其他标记，否则会持续出现在补货建议中",
    items:zeroInUse.slice(0,5).map(i=>i.name)});

  // 缺名称 —— 无法正常渲染
  const noName=inv.filter(i=>!i.name||!String(i.name).trim());
  if(noName.length) issues.push({level:"error", title:`${noName.length} 项缺少名称`,
    desc:"缺少名称的条目无法正常显示，建议补齐", items:[]});

  // 孤儿流水：指向已删除条目的记录（删除库存项不会清理历史流水，长期会累积）
  const invIds=new Set(inv.map(i=>String(i.id)));
  const orphans=(state.movements||[]).filter(m=>m.itemId&&!invIds.has(String(m.itemId))&&!m.orphaned);
  if(orphans.length) issues.push({level:"info", title:`${orphans.length} 笔流水指向已删除的条目`,
    desc:"删除库存项不会清除历史流水，长期会持续累积；这些记录不影响当前库存统计",
    items:orphans.slice(0,5).map(m=>m.itemName||m.itemId)});

  // 项目没有 BOM
  const noBom=(state.projects||[]).filter(p=>!(p.bom||[]).length);
  if(noBom.length) issues.push({level:"info", title:`${noBom.length} 个项目还没有 BOM 条目`,
    desc:"进入项目页添加位号后会参与待购与库存覆盖计算",
    items:noBom.slice(0,3).map(p=>p.name)});

  return issues;
}

/* ============================================================
 *  设置中心
 *  把原先散落各处的全局偏好与预警规则集中到一处：
 *  外观与显示 / 补货与预警 / 数据与存储 / 快捷键与关于
 * ============================================================ */
function renderSettings(){
  const tab=state.settingsTab||"appearance";
  const tabs=[["appearance","外观与显示"],["alerts","补货与预警"],["data","数据与存储"],["about","快捷键与关于"]];
  const bar=`<div class="settings-tabs">${tabs.map(([k,l])=>
    `<button class="${tab===k?"active":""}" onclick="setSettingsTab(${js(k)})">${l}</button>`).join("")}</div>`;
  let body;
  if(tab==="alerts") body=settingsAlertsPanel();
  else if(tab==="data") body=settingsDataPanel();
  else if(tab==="about") body=settingsAboutPanel();
  else body=settingsAppearancePanel();
  return `
    <div class="main-head"><div><div class="page-kicker">Settings</div><h1>设置</h1><span class="sub">外观、补货预警规则、数据与存储都集中在这里</span></div></div>
    ${bar}
    ${body}
  `;
}
function setSettingsTab(t){ state.settingsTab=t; render(); }
/* 从「补货建议」直接跳到补货线配置（提醒内容与提醒规则分开，但一键可达） */
function openAlertSettings(){ state.settingsTab="alerts"; nav("settings"); }

/* 设置项统一使用的分段选择控件 */
function segControl(items,cur,fn){
  return `<div class="segmented">${items.map(([v,l])=>
    `<button class="seg-btn ${String(cur)===String(v)?"active":""}" onclick="${fn}('${v}')">${l}</button>`).join("")}</div>`;
}

/* ---------- 分区一：外观与显示 ---------- */
function settingsAppearancePanel(){
  let theme="auto";
  try{ theme=localStorage.getItem("botlist_theme")||"auto"; }catch(e){}
  return `
    <div class="panel">
      <div class="panel-head"><h2>外观</h2><span class="tag-count">顶栏也提供快捷切换</span></div>
      <div class="settings-list">
        <div class="setting-row">
          <div class="setting-info"><strong>主题</strong><span>「跟随系统」会随操作系统的深浅色设置自动切换</span></div>
          <div class="setting-control">${segControl([["auto","跟随系统"],["light","浅色"],["dark","深色"]],theme,"setThemePref")}</div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>显示默认值</h2><span class="tag-count">打开看板时的初始状态</span></div>
      <div class="settings-list">
        <div class="setting-row">
          <div class="setting-info"><strong>总库存默认视图</strong><span>器件视图会把同一套装的多个规格折叠成一张卡</span></div>
          <div class="setting-control">${segControl([["device","器件"],["card","规格"],["table","表格"]],state.invView,"setInvView")}</div>
        </div>
        <div class="setting-row">
          <div class="setting-info"><strong>库存动态时间范围</strong><span>消耗趋势与排行榜的统计窗口</span></div>
          <div class="setting-control">${segControl([["7","7 天"],["30","30 天"],["90","90 天"],["0","全部"]],state.activityDays,"setActivityDays")}</div>
        </div>
      </div>
    </div>`;
}

/* ---------- 分区二：补货与预警（原来的「通知设置」散落各处） ---------- */
function settingsAlertsPanel(){
  const on=state.settings.alertsEnabled!==false;
  const counts={};
  state.inventory.forEach(i=>{ counts[i.category]=(counts[i.category]||0)+1; });
  const cats=categoriesInUse(state.inventory);
  const restock=state.inventory.filter(needsRestock).length;
  const rows=cats.map(c=>{
    const d=categoryDefault(c)||{};
    const n=counts[c]||0;
    const lowN=state.inventory.filter(i=>i.category===c&&needsRestock(i)).length;
    return `<tr>
      <td><span class="cat-dot" style="background:${catColor(c)}"></span>${h(c)}</td>
      <td class="num">${n}</td>
      <td><input type="number" min="0" step="1" class="setting-num" value="${Number.isFinite(d.min)?d.min:""}" placeholder="默认" onchange="setCategoryDefault(${js(c)},'min',this.value)" aria-label="${h(c)} 补货线"></td>
      <td><input type="number" min="1" step="1" class="setting-num" value="${Number.isFinite(d.target)?d.target:""}" placeholder="默认" onchange="setCategoryDefault(${js(c)},'target',this.value)" aria-label="${h(c)} 补货目标"></td>
      <td class="num">${lowN?`<span class="text-orange">${lowN}</span>`:"—"}</td>
    </tr>`;
  }).join("");
  return `
    <div class="panel">
      <div class="panel-head"><h2>补货提醒</h2></div>
      <div class="settings-list">
        <div class="setting-row">
          <div class="setting-info"><strong>侧边栏预警角标</strong><span>关闭后不再在「库存动态」旁显示待补货数量；「补货建议」面板不受影响</span></div>
          <div class="setting-control">
            <label class="switch"><input type="checkbox" ${on?"checked":""} onchange="toggleAlerts(this.checked)"><span class="switch-track"></span></label>
          </div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>按类别的默认补货线</h2><span class="tag-count">当前 ${restock} 项触发补货</span></div>
      <div class="panel-body">
        <p class="settings-note">补货线决定<b>何时提醒</b>，补货目标是建议一次补到的数量。此处设置对整个类别生效；某个条目若在「编辑元器件」里单独设过，以条目自身的值为准。<br>
        留空则用内置兜底：成套耗材为 5，普通散件为 0（即仅在用完时提醒）。</p>
        <div class="tbl-wrap"><table class="tbl settings-tbl">
          <thead><tr><th>类别</th><th class="num">条目</th><th>补货线</th><th>补货目标</th><th class="num">当前触发</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        <div class="settings-actions">
          <button class="btn btn-ghost btn-sm" onclick="clearCategoryDefaults()">清空全部默认值</button>
          <button class="btn" onclick="nav('consumption')">查看补货建议</button>
        </div>
      </div>
    </div>`;
}

/* ---------- 分区三：数据与存储 ---------- */
function settingsDataPanel(){
  const dataStr=JSON.stringify({inventory:state.inventory,projects:state.projects,movements:state.movements},null,2);
  const issues=diagnoseData();
  return `
    <div class="panel">
      <div class="panel-head"><h2>服务器存储</h2></div>
      <div class="panel-body">
        <div id="serverInfo" class="server-info">正在获取服务器状态…</div>
        <div class="settings-actions">
          <button class="btn" onclick="refreshServerInfo()">刷新状态</button>
          <button class="btn" onclick="flushSave().then(refreshServerInfo)">立即保存</button>
          <button class="btn" id="gitCommitBtn" onclick="commitToGit(this)">提交到 git</button>
        </div>
        <div id="gitCommitState" class="git-commit-state" hidden></div>
        <details class="settings-details">
          <summary>存储与备份说明</summary>
          <div class="settings-details-body">
            1. 数据保存在服务器端的 <code>data.json</code>，改动后约 0.4 秒自动落盘<br>
            2. 每次保存前，上一版本自动备份为 <code>data.json.bak</code>；每隔一分钟在 <code>backups/</code> 留一份时间点备份（滚动保留 10 份）<br>
            3. 多设备同时编辑有乐观锁保护（revision），冲突时可选择覆盖或加载对方版本<br>
            4. 手机 / 平板 / 其他电脑连同一网络，用 <code>python3 app.py --host 0.0.0.0</code> 启动后即可访问<br>
            5. 「提交到 git」把 <code>data.json</code> 提交进仓库——备份都在同一台机器上，git 历史（推送后即异地）是机器级故障时唯一的恢复手段；按钮只提交数据文件，不会带走仓库里其他改动
          </div>
        </details>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>数据体检</h2><span class="tag-count">${issues.length?`${issues.length} 项待确认`:"未发现明显问题"}</span></div>
      <div class="panel-body">
        ${issues.length?`<div class="health-list">${issues.map(it=>`
          <div class="health-item ${it.level}">
            <div class="health-copy">
              <strong>${h(it.title)}</strong>
              <span>${h(it.desc)}</span>
              ${it.items&&it.items.length?`<small>${h(it.items.join(" · "))}</small>`:""}
            </div>
          </div>`).join("")}</div>`
        :`<div class="empty-hint compact">${icon("check")}
            <div class="empty-hint-copy"><strong>数据看起来是健康的</strong><span>没有发现重复条目、缺失单价或异常数量</span></div>
          </div>`}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>历史备份</h2><span class="tag-count">服务器保留最近 10 份</span></div>
      <div class="panel-body"><div id="backupList">正在加载备份列表…</div></div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>导出与迁移</h2></div>
      <div class="panel-body">
        <p class="settings-note">导出当前数据为文件，或导入之前导出的备份（导入后会立即保存到服务器）。</p>
        <div class="settings-actions">
          <button class="btn btn-primary" onclick="exportData()">导出 JSON</button>
          <button class="btn" onclick="exportInventoryCsv()">导出库存 CSV</button>
          <button class="btn" onclick="exportShoppingCsv()">导出待购 CSV</button>
          <button class="btn" onclick="location.href=tokenQuery('/api/export')">下载服务器 data.json</button>
          <button class="btn" onclick="document.getElementById('importFile').click()">导入 JSON</button>
          <input type="file" id="importFile" accept=".json" style="display:none" onchange="importData(event)">
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>危险操作</h2></div>
      <div class="panel-body">
        <p class="settings-note">重置会清空服务器上的当前数据，恢复成程序内置的初始数据（重置前的版本仍在 <code>data.json.bak</code> 里）。</p>
        <button class="btn btn-danger" onclick="resetData()">重置为初始数据</button>
      </div>
    </div>

    <details class="panel settings-raw">
      <summary class="panel-head"><h2>当前数据预览</h2><span class="tag-count">${state.inventory.length} 项</span></summary>
      <div class="panel-body">
        <textarea readonly class="settings-json">${dataStr.replace(/</g,"&lt;")}</textarea>
      </div>
    </details>`;
}

/* ---------- 分区四：快捷键与关于 ---------- */
function settingsAboutPanel(){
  const rows=[
    ["⌘K / Ctrl+K","命令面板：视图、项目、操作与元器件直达"],
    ["/","聚焦全局搜索框"],
    ["Esc","关闭弹窗；搜索框聚焦时清空搜索"],
    ["Tab","弹窗内循环切换焦点"],
    ["双击数量 / 单价","表格视图中就地编辑，回车保存、Esc 取消"],
    ["点击套装卡","展开或收起该套装下的全部规格"],
  ];
  return `
    <div class="panel">
      <div class="panel-body">
        <div class="about-brand">
          <span class="brand-mark"><svg class="icon"><use href="#i-cpu"></use></svg></span>
          <div class="about-brand-copy">
            <strong>${h(PRODUCT.name)} <span class="ver">v${h(PRODUCT.version)}</span></strong>
            <span>自托管的元器件库存与项目 BOM 看板 · 数据完全归自己所有</span>
          </div>
          ${PRODUCT.home?`<a class="btn" href="${h(PRODUCT.home)}" target="_blank" rel="noopener">${icon("copy")}项目主页 ↗</a>`:""}
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>键盘与操作</h2></div>
      <div class="panel-body">
        <div class="kbd-list">${rows.map(([k,d])=>
          `<div class="kbd-row"><kbd>${h(k)}</kbd><span>${h(d)}</span></div>`).join("")}</div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>关于</h2></div>
      <div class="panel-body">
        <div class="about-lines">
          <div><span>应用</span><strong>${h(PRODUCT.name)} · 元器件库存看板</strong></div>
          <div><span>存储</span><strong>Flask 服务端 data.json · 乐观锁 + 两级备份</strong></div>
          <div><span>当前数据量</span><strong>${state.inventory.length} 个规格 · ${state.projects.length} 个项目 · ${state.movements.length} 笔流水</strong></div>
        </div>
      </div>
    </div>`;
}

/* ---------- 设置项操作 ---------- */
function setThemePref(pref){
  try{ localStorage.setItem("botlist_theme",pref); }catch(e){}
  applyTheme(); render();
  toast("主题："+({auto:"跟随系统",light:"浅色",dark:"深色"})[pref]);
}
function toggleAlerts(on){
  state.settings.alertsEnabled=!!on;
  persistUiPrefs(); updateFooter(); render();
  toast(on?"已开启补货提醒":"已关闭补货提醒角标");
}
/* 设置某类别的默认补货线 / 目标；留空表示清除该项 */
function setCategoryDefault(cat,field,value){
  const raw=String(value==null?"":value).trim();
  const cur=Object.assign({},categoryDefault(cat)||{});
  if(raw===""){ delete cur[field]; }
  else{
    const n=Number(raw);
    if(!Number.isFinite(n)||n<0){ toast("请输入 0 或正整数"); render(); return; }
    cur[field]=field==="min"?Math.round(n):Math.max(1,Math.round(n));
  }
  if(cur.min===undefined&&cur.target===undefined) delete state.settings.categoryDefaults[cat];
  else state.settings.categoryDefaults[cat]=cur;
  persistUiPrefs(); updateFooter(); render();
  toast(cat+"：补货线 "+(cur.min===undefined?"默认":cur.min)+" · 目标 "+(cur.target===undefined?"默认":cur.target));
}
function clearCategoryDefaults(){
  if(!Object.keys(state.settings.categoryDefaults||{}).length){ toast("还没有设置类别默认值"); return; }
  if(!confirm("清空所有类别的默认补货线与目标？")) return;
  state.settings.categoryDefaults={};
  persistUiPrefs(); updateFooter(); render();
  toast("已清空类别默认值");
}
async function refreshServerInfo(){
  const el=document.getElementById("serverInfo");
  if(!el) return;
  try{
    const h=await (await fetch("/api/health")).json();
    el.innerHTML=`<div style="color:var(--green);font-weight:600">✅ 服务器已连接</div>
      <div style="color:var(--text-2)">数据文件：<span class="mono">${h.data_file}</span></div>
      <div style="color:var(--text-2)">库存 ${h.inventory} 项 · 流水 ${h.movements||0} 笔 · 项目 ${h.projects} 个 · 备份 ${h.backup_exists?"data.json.bak ✓":"暂无"}</div>
      <div style="color:var(--text-3);font-size:12px">最后写入：${h.last_modified||"-"} · 服务器时间：${h.server_time}</div>
      <div style="color:var(--text-3);font-size:12px">git 容灾：${h.git_repo?`可用（<span class="mono">${h.git_root}</span>，可在上方一键提交）`:"未检测到 git 仓库（当前仅本机备份）"}</div>`;
    const gitBtn=document.getElementById("gitCommitBtn");
    if(gitBtn) gitBtn.hidden=!h.git_repo;
  }catch(e){
    el.innerHTML='<div style="color:var(--red);font-weight:600">⚠️ 无法连接服务器 — 请确认 python3 app.py 正在运行</div>';
  }
}
/* 一键提交 data.json 到 git（异地容灾）。无变更时幂等返回，不算失败。 */
async function commitToGit(btn){
  const stateEl=document.getElementById("gitCommitState");
  if(btn) btn.disabled=true;
  if(stateEl){ stateEl.hidden=false; stateEl.textContent="正在提交到 git…"; }
  try{
    const res=await fetch("/api/git/commit",{method:"POST"});
    let out=null; try{ out=await res.json(); }catch(e){}
    if(!res.ok||!out||!out.ok) throw new Error((out&&out.error)||("HTTP "+res.status));
    if(out.committed){
      toast("已提交到 git："+out.commit);
      if(stateEl) stateEl.textContent=`✅ ${out.commit} · r${out.revision} 已入库`;
    }else{
      toast("数据没有变更，无需提交");
      if(stateEl) stateEl.textContent="数据没有变更，无需提交";
    }
  }catch(e){
    toast("提交失败："+e.message);
    if(stateEl) stateEl.textContent="提交失败："+e.message;
  }finally{
    if(btn) btn.disabled=false;
  }
}
async function refreshBackupList(){
  const el=document.getElementById("backupList");
  if(!el) return;
  try{
    const list=await (await fetch("/api/backups")).json();
    if(!list.length){
      el.innerHTML='<span style="color:var(--text-3)">暂无时间点备份 — 编辑保存后每隔一分钟会自动留一份（此外每次保存都会刷新 data.json.bak）</span>';
      return;
    }
    el.innerHTML='<div style="display:flex;flex-direction:column;gap:8px">'+list.map(b=>`
      <div style="display:flex;align-items:center;gap:10px;padding:8px 12px;background:var(--surface-2);border-radius:8px;flex-wrap:wrap" title="${h(b.name)}">
        <span class="mono" style="font-size:12px">🕒 ${h(b.created_at||b.saved_at)}</span>
        <span style="font-size:11px;padding:1px 6px;border-radius:4px;background:var(--surface);border:1px solid var(--border);color:var(--text-3)">${b.kind==="daily"?"每日快照":"时间点"}</span>
        <span style="color:var(--text-3);font-size:12px">r${b.revision} · ${b.inventory} 项库存 · ${b.movements||0} 笔流水 · ${b.projects} 个项目</span>
        <span style="margin-left:auto;display:flex;gap:6px">
          <button class="btn btn-sm" onclick="downloadBackup('${b.name}')">⬇ 下载</button>
          <button class="btn btn-sm" style="color:var(--orange)" onclick="restoreBackup('${b.name}')">↩ 恢复</button>
        </span>
      </div>`).join("")+'</div>'
      +'<div style="margin-top:10px;font-size:12px;color:var(--text-3)">时间显示的是备份发生的时刻；鼠标悬停可看文件名。恢复会用备份内容覆盖当前数据（当前版本仍会先存进 data.json.bak）。</div>';
  }catch(e){
    el.innerHTML='<span style="color:var(--red)">备份列表加载失败</span>';
  }
}
async function downloadBackup(name){
  try{
    const data=await (await fetch("/api/backups/"+encodeURIComponent(name))).json();
    if(data.error) throw new Error(data.error);
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);
    toast("备份已下载："+name);
  }catch(e){toast("下载失败："+e.message);}
}
async function restoreBackup(name){
  if(!confirm(`恢复备份 ${name}？\n当前数据将被该备份覆盖（覆盖前会先存一份到 data.json.bak）。`)) return;
  try{
    const data=await (await fetch("/api/backups/"+encodeURIComponent(name))).json();
    applyDataState(data,{revision:false});
    if(!state.currentProjectId && state.projects[0]) state.currentProjectId=state.projects[0].id;
    const ok=await pushState(true);
    if(ok){ render(); updateFooter(); toast("↩ 已恢复备份 "+name); }
  }catch(e){ toast("恢复失败："+e.message); }
}
/* ---------- CSV 导出（采购 / 对账用） ---------- */
/* Excel 需要 BOM 才能正确识别 UTF-8 中文；字段按 RFC 4180 转义 */
function toCsv(rows){
  const esc=v=>{ const s=String(v==null?"":v); return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; };
  return "\ufeff"+rows.map(r=>r.map(esc).join(",")).join("\r\n")+"\r\n";
}
function downloadBlob(filename, content, mime){
  const blob=new Blob([content],{type:mime});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url; a.download=filename; a.click();
  URL.revokeObjectURL(url);
}
function fileStamp(){
  const d=new Date(), p=n=>String(n).padStart(2,"0");
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
/* 导出全部库存为 CSV（含合计行），可直接进 Excel 对账 */
function exportInventoryCsv(){
  const cats=categoriesInUse(state.inventory);
  const items=state.inventory.slice().sort((a,b)=>{
    const d=cats.indexOf(a.category)-cats.indexOf(b.category);
    return d||String(a.name).localeCompare(String(b.name),"zh-CN");
  });
  const rows=[["类别","名称/规格","型号","封装","数量","单位","单价","小计","状态","存放位置","来源套装","备注"]];
  items.forEach(i=>rows.push([
    i.category, i.name, i.model||"", i.package||"-",
    i.quantity, i.unit||"", (Number(i.unitPrice)||0).toFixed(2),
    itemValue(i).toFixed(2), (i.tags||[]).join("/"),
    i.location||"", i.fromPack||"", i.note||"",
  ]));
  if(!items.length){ toast("没有库存数据可导出"); return; }
  rows.push([]);
  rows.push(["合计","","","",totalGranules(state.inventory),"","",totalValue(state.inventory).toFixed(2),"","","",""]);
  downloadBlob(`BOT_list-库存清单-${fileStamp()}.csv`, toCsv(rows), "text/csv;charset=utf-8");
  toast(`已导出 ${items.length} 条库存到 CSV`);
}
/* 导出待购清单：区分「库存可覆盖 / 部分覆盖 / 需要采购」，只买该买的 */
function exportShoppingCsv(){
  const coverage=getBomCoverage();
  const byBom=new Map(coverage.results.map(x=>[x.bom,x]));
  const rows=[["项目","位号","名称","型号","封装","需求量","库存可覆盖","实际需采购","采购判断","备注"]];
  let n=0, buy=0;
  state.projects.forEach(p=>{
    p.bom.filter(b=>b.status==="待购").forEach(b=>{
      const hit=byBom.get(b);
      const required=hit?hit.required:(Number(b.quantity)||1);
      const covered=hit?hit.coveredQty:0;
      const missing=hit?hit.missingQty:required;
      const judge=missing===0?"库存可覆盖":(covered>0?"部分覆盖":"需要采购");
      if(missing>0) buy++;
      rows.push([p.name,b.refDes,b.name,b.model||"",b.package||"-",required,covered,missing,judge,b.note||""]);
      n++;
    });
  });
  if(!n){ toast("没有待购项可导出"); return; }
  downloadBlob(`BOT_list-待购清单-${fileStamp()}.csv`, toCsv(rows), "text/csv;charset=utf-8");
  toast(`已导出 ${n} 项待购 · 其中 ${buy} 项需实际采购`);
}

function exportData(){
  const data=JSON.stringify({inventory:state.inventory,projects:state.projects,movements:state.movements},null,2);
  const blob=new Blob([data],{type:"application/json"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url; a.download=`data.json`;
  a.click(); URL.revokeObjectURL(url); toast("data.json 已下载");
}
/* 导入校验 + 归一化（导入是覆盖性操作，先验后写）。
   结构非法直接拒绝并说明原因；字段做安全归一化——把 "12" 这类字符串数量转成数字、
   补齐缺失默认值、丢弃无法识别为对象的条目，避免脏数据进入渲染层
   导致 toFixed / 数量计算异常。 */
function normalizeImportedState(raw){
  const fail=m=>({ok:false,message:m});
  if(!raw||typeof raw!=="object"||Array.isArray(raw)) return fail("不是有效的 JSON 对象");
  if(!Array.isArray(raw.inventory)) return fail("缺少 inventory 数组");
  if(!Array.isArray(raw.projects)) return fail("缺少 projects 数组");
  if(raw.movements!=null&&!Array.isArray(raw.movements)) return fail("movements 必须是数组");

  const toNum=(v,def=0)=>{ const n=typeof v==="number"?v:parseFloat(v); return Number.isFinite(n)?n:def; };
  let dropped=0, coerced=0;

  const inventory=[];
  raw.inventory.forEach(it=>{
    if(!it||typeof it!=="object"||Array.isArray(it)){ dropped++; return; }
    const name=String(it.name??it.model??"").trim();
    if(!name){ dropped++; return; }
    if(typeof it.quantity!=="number"||typeof it.unitPrice!=="number") coerced++;
    inventory.push(Object.assign({},it,{
      id: it.id||uid("i"),
      name,
      model: String(it.model||name),
      category: String(it.category||"其他"),
      package: String(it.package||"-"),
      quantity: Math.max(0,Math.round(toNum(it.quantity))),
      unit: String(it.unit||"个"),
      unitPrice: Math.max(0,toNum(it.unitPrice)),
      note: String(it.note||""),
      tags: Array.isArray(it.tags)?it.tags.filter(t=>typeof t==="string"):[],
    }));
  });

  const projects=[];
  raw.projects.forEach(p=>{
    if(!p||typeof p!=="object"||Array.isArray(p)){ dropped++; return; }
    const bom=Array.isArray(p.bom)?p.bom.filter(b=>b&&typeof b==="object"&&!Array.isArray(b)).map(b=>Object.assign({},b,{
      id: b.id||uid("b"),
      refDes: String(b.refDes||"-"),
      name: String(b.name||""),
      category: String(b.category||"其他"),
      quantity: Math.max(0,Math.round(toNum(b.quantity,1))),
      status: String(b.status||"待购"),
    })):[];
    projects.push(Object.assign({},p,{
      id: p.id||uid("p"),
      name: String(p.name||"未命名项目"),
      description: String(p.description||""),
      spent: Math.max(0,toNum(p.spent)),
      estimated: p.estimated==null?"":String(p.estimated),
      bom,
    }));
  });

  const movements=Array.isArray(raw.movements)
    ? raw.movements.filter(m=>m&&typeof m==="object"&&!Array.isArray(m)) : [];

  return {ok:true,
    data:{inventory,projects,movements},
    stats:{dropped,coerced,
      invIn:raw.inventory.length, invOut:inventory.length,
      projIn:raw.projects.length, projOut:projects.length}};
}

function importData(e){
  const file=e.target.files[0]; if(!file) return;
  const input=e.target;
  const reader=new FileReader();
  reader.onload=ev=>{
    let raw;
    try{ raw=JSON.parse(ev.target.result); }
    catch(err){ toast("导入失败：JSON 解析错误，请确认文件完整"); input.value=""; return; }

    const res=normalizeImportedState(raw);
    if(!res.ok){ toast("导入失败："+res.message); input.value=""; return; }
    if(!res.data.inventory.length&&!res.data.projects.length){
      toast("导入失败：没有可用的库存或项目数据"); input.value=""; return;
    }

    const s=res.stats, notes=[];
    if(s.dropped) notes.push(`跳过 ${s.dropped} 条无效记录`);
    if(s.coerced) notes.push(`修正 ${s.coerced} 条数值字段`);
    const detail=notes.length?`（${notes.join("，")}）`:"";
    if(!confirm(`即将导入：库存 ${s.invOut} 项、项目 ${s.projOut} 个${detail}。\n\n当前数据会被覆盖，确定继续？`)){
      input.value=""; return;
    }

    applyDataState(res.data,{revision:false});
    if(!state.currentProjectId && state.projects[0]) state.currentProjectId=state.projects[0].id;
    nav("inventory"); flushSave(true);
    toast(`导入成功：库存 ${s.invOut} 项 · 项目 ${s.projOut} 个${detail}`);
    input.value="";
  };
  reader.onerror=()=>{ toast("导入失败：文件读取失败"); input.value=""; };
  reader.readAsText(file);
}
function resetData(){
  if(!confirm("确定重置为初始数据？当前所有改动将丢失。")) return;
  const init=JSON.parse(JSON.stringify(INITIAL_DATA));
  applyDataState(init,{revision:false});
      state.currentProjectId=init.projects[0]?.id||null;
      nav("consumption"); flushSave(true); toast("已重置");
}

