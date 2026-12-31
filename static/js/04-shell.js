/* 04-shell.js — 渲染分发、导航、侧栏、页脚计数、健康轮询（加载顺序即文件名序号；全局命名空间，无构建） */

/* ============================================================
 *  Rendering — top-level dispatch
 * ============================================================ */

function nav(view, projectId){
  resetSearch();
  state.view=view;
  if(projectId!==undefined) state.currentProjectId=projectId;
  state.search="";
  document.getElementById("globalSearch").value="";
  render();
  document.getElementById("main")?.scrollTo({top:0,behavior:"smooth"});
  closeSidebar();
}

function toggleSidebar(){
  const sidebar=document.querySelector(".sidebar");
  const open=sidebar.classList.toggle("show");
  document.body.classList.toggle("sidebar-open",open);
  document.querySelector(".menu-toggle")?.setAttribute("aria-expanded",String(open));
}
function closeSidebar(){
  document.querySelector(".sidebar")?.classList.remove("show");
  document.body.classList.remove("sidebar-open");
  document.querySelector(".menu-toggle")?.setAttribute("aria-expanded","false");
}

function render(){
  // active nav
  document.querySelectorAll(".nav-item[data-nav]").forEach(b=>{
    const active=b.dataset.nav===state.view;
    b.classList.toggle("active",active);
    if(active) b.setAttribute("aria-current","page"); else b.removeAttribute("aria-current");
  });
  renderProjectNav();
  const main=document.getElementById("main");
  if(state.search){
    main.innerHTML=renderSearch(state.search); return;
  }
  if(state.view==="consumption") main.innerHTML=renderConsumption();
  else if(state.view==="overview") main.innerHTML=renderOverview();
  else if(state.view==="inventory") main.innerHTML=renderInventory();
  else if(state.view==="shopping") main.innerHTML=renderShopping();
  else if(state.view==="project") main.innerHTML=renderProjectDetail();
  else if(state.view==="settings"){
    main.innerHTML=renderSettings();
    // 只在「数据与存储」分区请求服务器状态与备份列表，避免切换分区时反复请求
    if((state.settingsTab||"appearance")==="data"){ refreshServerInfo(); refreshBackupList(); }
  }
  updateFooter();
}

function renderProjectNav(){
  const wrap=document.getElementById("projectNav");
  wrap.innerHTML = state.projects.map(p=>`
    <button class="nav-item sub ${state.view==="project"&&state.currentProjectId===p.id?"active":""}" onclick="nav('project',${js(p.id)})" title="${h(p.name)}">${h(p.name)}</button>
  `).join("");
}

/* 侧边栏计数：0 时隐藏，且仅在需要提醒时才用警示配色。
   数值为 0 表示“没有待办”，属于健康状态，不该显示成告警（橙）。 */
function setNavCount(el, value, alert){
  if(!el) return;
  el.textContent=value;
  el.hidden=!value;
  el.style.display="";
  el.classList.toggle("is-alert", !!alert && value>0);
}
function updateFooter(){
  const c=state.inventory.length;
  const v=totalValue(state.inventory);
  document.getElementById("footCount").textContent=c;
  document.getElementById("footValue").textContent=v.toFixed(2);
  const pending=getBomCoverage().missing.length;
  const restock=state.inventory.filter(needsRestock).length;
  const alertsOn=state.settings.alertsEnabled!==false;
  setNavCount(document.getElementById("inventoryNavCount"), c);
  setNavCount(document.getElementById("shoppingNavCount"), pending, true);
  setNavCount(document.getElementById("restockNavCount"), alertsOn?restock:0, true);
  setNavCount(document.getElementById("projectCount"), state.projects.length);
}

/* 服务器状态：数据来源与可达性。
   非 main 说明服务器正在用回退数据（主文件损坏），必须让用户看见，
   否则他会在旧数据上继续编辑并把它写回去，覆盖掉真正的新数据。 */
let serverStatus = { source:"main", degraded:false, corrupt:[], reachable:true };

/* 全局提示条：数据降级 / 服务器不可达时持续显示（不同于一闪而过的 toast） */
function renderGlobalNotice(){
  const el=document.getElementById("globalNotice");
  if(!el) return;
  const parts=[];
  if(serverStatus.degraded){
    const src = serverStatus.source==="bak" ? "上一版备份（data.json.bak）"
              : serverStatus.source==="empty" ? "内置空数据"
              : `备份文件 ${serverStatus.source}`;
    parts.push({level:"danger",
      text:`当前显示的是${src}，主数据文件读取失败。继续编辑并保存会覆盖主文件，建议先到「设置 → 数据与存储」恢复一份备份。`});
  }
  if(!serverStatus.reachable){
    parts.push({level:"warn", text:"无法连接服务器，改动不会被保存。请确认服务仍在运行。"});
  }
  if(!parts.length){ el.hidden=true; el.innerHTML=""; return; }
  el.hidden=false;
  el.innerHTML=parts.map(p=>
    `<div class="notice notice-${p.level}">${icon("alert")}<span>${h(p.text)}</span></div>`).join("");
}

/* 定时探测服务器状态（长期运行时能及时发现服务已停止或数据已降级） */
async function pollHealth(){
  try{
    const res=await fetch("/api/health",{cache:"no-store"});
    if(!res.ok) throw new Error("HTTP "+res.status);
    const s=await res.json();
    serverStatus.reachable=true;
    serverStatus.source=s.data_source||"main";
    serverStatus.degraded=!!s.degraded;
    serverStatus.corrupt=(s.corrupt_files||[]).map(c=>c.name);
  }catch(e){
    serverStatus.reachable=false;
  }
  renderGlobalNotice();
}

