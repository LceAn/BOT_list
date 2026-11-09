/* 02-store.js — 状态与服务器同步：读写、防抖保存、冲突、令牌、主题、全局公告（加载顺序即文件名序号；全局命名空间，无构建） */

/* ============================================================
 *  State + Persistence — Flask 服务器端存储（动态版）
 *  数据统一保存在服务器 data.json，前端通过 /api/data 读写：
 *  改动防抖 400ms 自动 POST 落盘，所有设备访问同一份数据。
 * ============================================================ */
let saveTimer = null;      // 防抖定时器
let dirty = false;         // 是否有未落盘的改动
let serverOk = true;       // 服务器连接状态
let saveInFlight = null;   // 串行化写入，避免连续操作的响应互相覆盖 revision
let saveQueued = false;
let mutationVersion = 0;

const uiPrefs=readUiPrefs();
let state = {inventory:[],projects:[],movements:[],revision:1,view:"consumption",currentProjectId:null,search:"",invCatFilter:"all",invStatusFilter:"all",invPkgFilter:"all",invLocationFilter:"all",invView:["table","card"].includes(uiPrefs.invView)?uiPrefs.invView:"device",openPacks:new Set(Array.isArray(uiPrefs.openPacks)?uiPrefs.openPacks:[]),activityDays:[7,30,90,0].includes(uiPrefs.activityDays)?uiPrefs.activityDays:30,movementFilter:"all",movementQuery:"",movementLimit:10,movementShowOrphans:false,
  /* 设置中心：全局偏好与预警规则集中存放 */
  settingsTab:"appearance",
  settings:{
    alertsEnabled:uiPrefs.alertsEnabled!==false,
    categoryDefaults:(uiPrefs.categoryDefaults&&typeof uiPrefs.categoryDefaults==="object")?uiPrefs.categoryDefaults:{},
  }};
let openCats = new Set(CATEGORIES);

function applyDataState(data,{revision=true}={}){
  state.inventory=(Array.isArray(data.inventory)?data.inventory:[]).filter(i=>i&&typeof i==="object").map(i=>({
    ...i,id:String(i.id||uid("i")),name:String(i.name||i.model||"未命名规格"),model:String(i.model||i.name||""),
    category:String(i.category||"芯片/模组"),package:String(i.package||""),location:String(i.location||""),
    quantity:Math.max(0,Math.round(Number(i.quantity)||0)),unit:String(i.unit||"个"),unitPrice:Math.max(0,Number(i.unitPrice)||0),
    tags:Array.isArray(i.tags)?i.tags.map(String):["在用"]
  }));
  state.projects=(Array.isArray(data.projects)?data.projects:[]).filter(p=>p&&typeof p==="object").map(p=>({
    ...p,id:String(p.id||uid("p")),name:String(p.name||"未命名项目"),
    bom:(Array.isArray(p.bom)?p.bom:[]).filter(b=>b&&typeof b==="object").map(b=>({
      ...b,id:String(b.id||uid("b")),refDes:String(b.refDes||""),name:String(b.name||b.model||"未命名物料"),
      status:STATUSES.includes(b.status)?b.status:"待购",quantity:Math.max(0,Math.round(Number(b.quantity)||0))
    }))
  }));
  state.movements=(Array.isArray(data.movements)?data.movements:[]).filter(m=>m&&typeof m==="object");
  if(revision) state.revision=Number(data.revision)||1;
}

/* ---- 从服务器加载最新数据 ---- */
async function fetchState(){
  const res = await fetch("/api/data",{cache:"no-store"});
  if(!res.ok) throw new Error("HTTP "+res.status);
  const data = await res.json();
  applyDataState(data);
  // 记录数据来源：非 main 表示服务器在用回退数据，需持续提示
  serverStatus.source=data.source||"main";
  serverStatus.degraded=!!data.degraded;
  serverStatus.corrupt=data.corrupt||[];
  serverStatus.reachable=true;
  renderGlobalNotice();
}
function statePayload(){
  return JSON.stringify({inventory:state.inventory, projects:state.projects, movements:state.movements, base_revision:state.revision||1});
}

/* ---- 保存：防抖 400ms 后 POST 到服务器落盘 ---- */
function saveData(){
  dirty = true;
  mutationVersion++;
  updateFooter();
  setSyncStatus("saving");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(()=>flushSave(), 400);
}

/* 把当前 state 推送到服务器；force=true 忽略乐观锁（重置/导入/解决冲突时用）。
   返回 true=已保存；409 冲突时弹窗让用户选择，返回 false。 */
async function pushState(force, version=mutationVersion){
  const body = {inventory:state.inventory, projects:state.projects, movements:state.movements, base_revision:state.revision||1};
  if(force) body.force = true;
  const res = await fetch("/api/data", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body: JSON.stringify(body)
  });
  if(res.status === 409){                     // 服务器数据比本地新（别的设备保存过）
    lastConflict = await res.json();
    serverOk = true;
    setSyncStatus("conflict");
    showConflictModal(lastConflict);
    return false;
  }
  if(!res.ok){
    // 把服务端返回的具体原因带出来：磁盘满 / 权限 / 条数超限要能区分，
    // 否则用户只看到「保存失败」，不知道该怎么办，也不知道数据到底存没存进去。
    let detail="";
    try{ detail=(await res.json()).error||""; }catch(e){}
    const msg = res.status===413 ? "数据量超出服务器上限（请求体过大）"
              : res.status===400 ? (detail||"数据格式被服务器拒绝")
              : res.status===500 ? (detail||"服务器写入失败（磁盘或权限问题）")
              : (detail||("HTTP "+res.status));
    throw new Error(msg);
  }
  const out = await res.json();
  state.revision = out.revision || (state.revision||1)+1;
  dirty = version!==mutationVersion; lastConflict = null; serverOk = true;
  setSyncStatus(dirty?"saving":"saved", out.saved_at);
  return true;
}
async function flushSave(force){
  clearTimeout(saveTimer); saveTimer = null;
  if(saveInFlight){ saveQueued=true; return saveInFlight; }
  const version=mutationVersion;
  saveInFlight=(async()=>{
    try{return await pushState(!!force,version);}
    catch(e){
      serverOk=false;
      setSyncStatus("error", null, e.message);
      toast("保存失败："+e.message);
      return false;
    }
  })();
  const ok=await saveInFlight;
  saveInFlight=null;
  if(ok&&(saveQueued||mutationVersion!==version)){
    saveQueued=false;
    return flushSave(false);
  }
  saveQueued=false;
  return ok;
}

/* ---- 多设备冲突处理：用户选择覆盖服务器 or 加载服务器版 ---- */
let lastConflict = null;
/* 冲突摘要：不做自动合并（误合并比明确冲突更危险），但把双方差异摆出来，
   让「覆盖 / 加载」的选择有依据，而不是只能盲选。 */
function conflictDiff(server){
  const theirs=Array.isArray(server.inventory)?server.inventory:[];
  const mine=state.inventory;
  const byId=list=>new Map(list.map(i=>[i.id,i]));
  const t=byId(theirs), m=byId(mine);
  let mineAdded=0, mineChanged=0, theirsOnly=0;
  mine.forEach(i=>{
    if(!t.has(i.id)){ mineAdded++; return; }
    const o=t.get(i.id);
    if(Number(o.quantity)!==Number(i.quantity)
       ||Number(o.unitPrice)!==Number(i.unitPrice)
       ||String(o.name||"")!==String(i.name||"")) mineChanged++;
  });
  theirs.forEach(i=>{ if(!m.has(i.id)) theirsOnly++; });
  return {mineAdded,mineChanged,theirsOnly,
          mineCount:mine.length,theirsCount:theirs.length};
}
function showConflictModal(c){
  const d=conflictDiff(c.server||{});
  const mineParts=[];
  if(d.mineAdded) mineParts.push(`新增 ${d.mineAdded} 项`);
  if(d.mineChanged) mineParts.push(`修改 ${d.mineChanged} 项`);
  if(d.theirsOnly) mineParts.push(`对方新增 ${d.theirsOnly} 项`);
  setModal(`
    <div class="modal-head"><h3>⚠️ 数据冲突</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body" style="font-size:13px;line-height:1.9;color:var(--text-2)">
      服务器上的数据在您编辑期间<b>被其他设备/窗口修改了</b>（服务器已到 r${c.revision}，本页基于 r${state.revision||1}）。<br>
      本页：库存 <b>${d.mineCount}</b> 项 · 项目 <b>${state.projects.length}</b> 个；服务器：库存 <b>${d.theirsCount}</b> 项。<br>
      差异：<b style="color:var(--orange)">${mineParts.length?mineParts.join(" · "):"仅元数据（数量与价格无差异）"}</b><br>
      <span style="color:var(--text-3);font-size:12px">「用我的覆盖」丢弃服务器的最新改动；「加载服务器版」丢弃本页未保存的改动。</span>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="resolveConflict('server')">🔄 加载服务器版</button>
      <button class="btn btn-primary" onclick="resolveConflict('mine')">💾 用我的覆盖</button>
    </div>
  `);
}
async function resolveConflict(how){
  if(!lastConflict) return;
  if(how === "mine"){
    closeModal();
    const ok = await flushSave(true);
    if(ok) toast("已用本页数据覆盖服务器");
  }else{
    applyDataState({...lastConflict.server,revision:lastConflict.revision});
    lastConflict = null; dirty = false;
    closeModal(); render(); updateFooter(); setSyncStatus("saved");
    toast("已加载服务器最新数据");
  }
}

/* ---- 页面关闭/刷新前，把还没落盘的改动补发一次 ---- */
window.addEventListener("pagehide", ()=>{
  if(dirty && navigator.sendBeacon){
    navigator.sendBeacon(tokenQuery("/api/data"), new Blob([statePayload()], {type:"application/json"}));
  }
});

/* ---- 访问令牌（可选）：服务器启用 --token 时自动附带；401 时提示输入 ---- */
function getToken(){ try{ return localStorage.getItem("botlist_token")||""; }catch(e){ return ""; } }
function tokenQuery(url){
  const t=getToken();
  if(!t || typeof url!=="string" || !url.startsWith("/")) return url;
  return url + (url.includes("?")?"&":"?") + "token=" + encodeURIComponent(t);
}
(function wrapFetchForToken(){
  const _fetch = window.fetch.bind(window);
  window.fetch = function(input, init){
    const t = getToken();
    if(t){
      init = Object.assign({}, init||{});
      init.headers = Object.assign({}, init.headers||{}, {"X-BOTList-Token": t});
    }
    return _fetch(input, init).then(res=>{
      if(res.status===401) showTokenModal();
      return res;
    });
  };
})();
function showTokenModal(){
  if(document.getElementById("f_token")) return;  // 已在显示
  setModal(`
    <div class="modal-head"><h3>🔑 需要访问令牌</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="token-hero">
        <span class="brand-mark"><svg class="icon"><use href="#i-cpu"></use></svg></span>
        <div><strong>${h(PRODUCT.name)}</strong><small>${h(PRODUCT.tagline)} · 受令牌保护</small></div>
      </div>
      <div class="field"><label>访问令牌</label><input id="f_token" type="password" placeholder="服务器启动时设置的 --token" autocomplete="off"></div>
      <p style="font-size:11.5px;color:var(--text-3)">这台服务器启用了令牌鉴权。令牌只保存在本机浏览器，输入后自动重新加载。</p>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="clearToken()">清除本机令牌</button>
      <button class="btn btn-primary" onclick="saveTokenAndReload()">解锁</button>
    </div>
  `);
  setTimeout(()=>{
    const el=document.getElementById("f_token");
    if(el){ el.focus(); el.addEventListener("keydown",e=>{ if(e.key==="Enter") saveTokenAndReload(); }); }
  },50);
}
function saveTokenAndReload(){
  const v=(document.getElementById("f_token")?.value||"").trim();
  if(!v){ toast("请输入令牌"); return; }
  try{ localStorage.setItem("botlist_token",v); }catch(e){}
  location.reload();
}
function clearToken(){
  try{ localStorage.removeItem("botlist_token"); }catch(e){}
  location.reload();
}

/* ---- 顶部同步状态指示 ---- */
function setSyncStatus(s, savedAt, detail){
  const el = document.getElementById("syncStatus");
  if(!el) return;
  if(s === "saving") el.innerHTML = '<span class="sync-pill saving">保存中</span>';
  else if(s === "error") el.innerHTML = `<button class="sync-pill error" title="${h(detail||"保存失败，点击重试")}" onclick="flushSave()">保存失败 · 重试</button>`;
  else if(s === "conflict") el.innerHTML = '<button class="sync-pill conflict" title="数据冲突，点击处理" onclick="lastConflict&&showConflictModal(lastConflict)">数据冲突 · 处理</button>';
  else if(s === "offline") el.innerHTML = '<button class="sync-pill error" title="服务器离线，点击重连" onclick="location.reload()">服务器离线 · 重连</button>';
  else el.innerHTML = `<span class="sync-pill">${savedAt?"已保存 "+String(savedAt).slice(11):"自动保存"}</span>`;
}

/* ---- 主题切换：自动(跟随系统) → 浅色 → 深色 ---- */
function applyTheme(){
  let pref = "auto";
  try{ pref = localStorage.getItem("botlist_theme") || "auto"; }catch(e){}
  const dark = pref === "dark" || (pref === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("theme-dark", dark);
  const themeMeta=document.querySelector('meta[name="theme-color"]');
  if(themeMeta) themeMeta.content=dark?"#0a0e19":"#f1f3f8";
  const btn = document.getElementById("themeBtn");
  if(btn){
    btn.innerHTML = icon("moon");
    btn.title = `当前主题：${pref === "auto" ? "跟随系统" : (dark ? "深色" : "浅色")} · 点击切换`;
  }
}
function cycleTheme(){
  let cur = "auto";
  try{ cur = localStorage.getItem("botlist_theme") || "auto"; }catch(e){}
  const next = cur === "auto" ? "light" : cur === "light" ? "dark" : "auto";
  try{ localStorage.setItem("botlist_theme", next); }catch(e){}
  applyTheme();
  toast("主题：" + ({auto:"跟随系统 🌗", light:"浅色 ☀️", dark:"深色 🌙"})[next]);
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
function money(n){ return "¥"+Number(n||0).toFixed(2); }
function toast(msg){
  const t=document.getElementById("toast");
  t.textContent=msg; t.classList.add("show");
  clearTimeout(t._t); t._t=setTimeout(()=>t.classList.remove("show"),2200);
}

