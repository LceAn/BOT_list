/* 入口 — 模态框辅助、全局键盘路由、初始化（必须最后加载）
   模块拆分见 static/js/01~12，仍为全局命名空间、无构建 */
/* ============================================================
 *  Modal helpers
 * ============================================================ */
let modalReturnFocus=null;
function setModal(html,size=""){
  const modal=document.getElementById("modal");
  modalReturnFocus=document.activeElement;
  modal.className=`modal${size?" modal-"+size:""}`;
  modal.innerHTML=html;
  // 先清掉上一轮引用再重设：innerHTML 替换后旧 modalTitle 已不存在，
  // 若本弹窗无标题而沿用旧引用，会留下悬空的 aria-labelledby。
  modal.removeAttribute("aria-labelledby");
  modal.removeAttribute("aria-label");
  const title=modal.querySelector("h3");
  if(title){ title.id="modalTitle"; modal.setAttribute("aria-labelledby","modalTitle"); }
  else modal.setAttribute("aria-label","对话框");
  document.getElementById("modalOverlay").classList.add("show");
  document.body.classList.add("modal-open");
  dialogBackgroundInert();
  requestAnimationFrame(()=>(modal.querySelector(".modal-body input:not([disabled]),.modal-body select:not([disabled]),.modal-body textarea:not([disabled])")||modal.querySelector("button"))?.focus());
}
function closeModal(){
  document.getElementById("modalOverlay").classList.remove("show");
  document.body.classList.remove("modal-open");
  dialogBackgroundInert();                 // 先解除 inert，焦点才能回到背景元素
  if(modalReturnFocus&&document.contains(modalReturnFocus)&&modalReturnFocus.offsetParent!==null) modalReturnFocus.focus();
  modalReturnFocus=null;
}
function val(id){ const el=document.getElementById(id); return el?el.value:""; }
document.addEventListener("keydown",e=>{
  // ⌘K / Ctrl+K：命令面板（任何输入场景都可唤起）
  if((e.metaKey||e.ctrlKey)&&(e.key==="k"||e.key==="K")){ e.preventDefault(); togglePalette(); return; }
  // 面板打开时的导航键
  if(document.getElementById("paletteOverlay").classList.contains("show")){
    if(e.key==="ArrowDown"){ e.preventDefault(); paletteMove(1); return; }
    if(e.key==="ArrowUp"){ e.preventDefault(); paletteMove(-1); return; }
    if(e.key==="Enter"){ e.preventDefault(); paletteRun(paletteSel); return; }
  }
  // 焦点陷阱：模态框与命令面板共用一套逻辑。面板里唯一可聚焦的是输入框
  // （结果项走 listbox + ↑↓ + aria-activedescendant），Tab 因此闭环在面板内。
  if(e.key==="Tab"){
    const paletteShown=!document.getElementById("paletteOverlay").hidden;
    const modalShown=document.getElementById("modalOverlay").classList.contains("show");
    const scope=paletteShown?"#paletteOverlay":modalShown?"#modal":null;
    if(scope){
      const focusable=[...document.querySelectorAll(
        `${scope} button:not([disabled]),${scope} input:not([disabled]),${scope} select:not([disabled]),${scope} textarea:not([disabled]),${scope} [tabindex]:not([tabindex='-1'])`
      )].filter(el=>!el.closest("[hidden]")&&el.offsetParent!==null);
      if(focusable.length){
        const first=focusable[0],last=focusable[focusable.length-1];
        if(!focusable.includes(document.activeElement)){ e.preventDefault(); (e.shiftKey?last:first).focus(); }
        else if(e.shiftKey&&document.activeElement===first){ e.preventDefault(); last.focus(); }
        else if(!e.shiftKey&&document.activeElement===last){ e.preventDefault(); first.focus(); }
      }else e.preventDefault();
    }
  }
  if(e.key==="Escape"){
    if(document.getElementById("paletteOverlay").classList.contains("show")){ paletteClose(); return; }
    if(document.getElementById("modalOverlay").classList.contains("show")){ closeModal(); return; }
    const s=document.getElementById("globalSearch");
    if(s && document.activeElement===s){ s.value=""; onGlobalSearch(""); s.blur(); }
    return;
  }
  // 按 "/" 快速聚焦搜索框（在输入框里输入时不触发）
  if(e.key==="/" && !e.ctrlKey && !e.metaKey && !e.altKey){
    const t=e.target, tag=(t.tagName||"").toLowerCase();
    if(tag==="input"||tag==="textarea"||tag==="select"||t.isContentEditable) return;
    e.preventDefault();
    const s=document.getElementById("globalSearch");
    s.focus(); s.select();
  }
});

/* ============================================================
 *  Init — 从服务器加载数据后渲染
 * ============================================================ */
(async function init(){
  document.getElementById("main").innerHTML =
    `<div class="boot">
      <div class="boot-brand"><span class="brand-mark"><svg class="icon"><use href="#i-cpu"></use></svg></span>
        <strong>${h(PRODUCT.name)}</strong><span>${h(PRODUCT.tagline)}</span></div>
      <div class="sk-grid">${'<div class="sk sk-card"></div>'.repeat(4)}</div>
      <div class="sk sk-line w30"></div>
      <div class="sk sk-panel"></div>
      <div class="sk sk-panel short"></div>
    </div>`;
  try{
    await fetchState();
    serverOk = true;
    setSyncStatus("saved");
  }catch(e){
    serverOk = false;
    serverStatus.reachable = false;
    setSyncStatus("offline");
    // 连不上服务器时回退到内置初始数据，保证页面仍可浏览（此时改动无法保存）
    applyDataState(JSON.parse(JSON.stringify(INITIAL_DATA)),{revision:false});
    toast("⚠️ 无法连接服务器，当前显示内置初始数据，改动不会保存");
  }
  if(!state.currentProjectId && state.projects[0]) state.currentProjectId = state.projects[0].id;
  // 顶栏品牌与 PRODUCT 常量对齐（标品改名只动一处）
  const brandEl=document.querySelector(".brand-copy strong");
  if(brandEl) brandEl.textContent=PRODUCT.name;
  const tagEl=document.querySelector(".brand-copy small");
  if(tagEl) tagEl.textContent=PRODUCT.tagline;
  applyTheme();
  render();
  updateFooter();
  renderGlobalNotice();
  // 定时探测：服务停止或数据降级都能在 1 分钟内被察觉
  pollHealth();
  setInterval(pollHealth, 60000);
})();
