/* 12-palette.js — ⌘K 命令面板（加载顺序即文件名序号；全局命名空间，无构建） */
/* ============================================================
 *  ⌘K 命令面板 — 视图 / 项目 / 操作 / 元器件 一处直达
 *  纯前端导航层：只调用既有函数，不触碰数据与保存流程
 * ============================================================ */
let paletteItems=[];   // 当前渲染的扁平命令 {icon,label,hint,run}
let paletteSel=0;

function paletteBaseCommands(){
  const views=[
    {icon:"activity",label:"库存动态",hint:"视图",run:()=>nav("consumption")},
    {icon:"grid",label:"总览",hint:"视图",run:()=>nav("overview")},
    {icon:"boxes",label:"总库存",hint:"视图",run:()=>nav("inventory")},
    {icon:"cart",label:"待购清单",hint:"视图",run:()=>nav("shopping")},
    {icon:"settings",label:"设置",hint:"视图",run:()=>nav("settings")},
  ];
  const actions=[
    {icon:"plus",label:"添加元器件",hint:"操作",run:()=>{nav("inventory");openInventoryModal();}},
    {icon:"list",label:"批量盘点",hint:"操作",run:()=>{nav("inventory");openStocktakeModal();}},
    {icon:"folder",label:"新建项目",hint:"操作",run:()=>openProjectModal()},
    {icon:"copy",label:"复制补货清单",hint:"操作",run:()=>{nav("consumption");copyRestockList();}},
    {icon:"copy",label:"导出库存 CSV",hint:"操作",run:exportInventoryCsv},
    {icon:"copy",label:"导出待购 CSV",hint:"操作",run:exportShoppingCsv},
    {icon:"moon",label:"切换主题",hint:"操作",run:cycleTheme},
    {icon:"check",label:"立即保存",hint:"操作",run:()=>flushSave()},
  ];
  const projects=state.projects.map(p=>({icon:"folder",label:p.name,hint:"项目",run:()=>nav("project",p.id)}));
  return {views,actions,projects};
}
/* 元器件命中：按归一化子串定位，选中后跳到搜索结果页（保留上下文与快捷操作） */
function paletteInventoryHits(q){
  const nq=normalizePart(q);
  if(!nq) return [];
  return state.inventory
    .map(i=>({i,idx:normalizePart(`${i.name} ${i.model} ${i.package} ${i.location} ${i.category}`).indexOf(nq)}))
    .filter(x=>x.idx>=0)
    .sort((a,b)=>a.idx-b.idx||(Number(b.i.quantity)||0)-(Number(a.i.quantity)||0))
    .slice(0,8)
    .map(x=>({icon:"package",label:x.i.name,
      hint:`${x.i.quantity} ${x.i.unit||"个"}${x.i.location?" · "+x.i.location:""}`,
      run:()=>searchFor(x.i.name)}));
}
/* 选中项同步给屏幕阅读器：option 不可聚焦，靠 combobox 的
   aria-activedescendant 关联，↑↓ 或鼠标悬停时才能被播报。 */
function syncPaletteActive(scroll=true){
  const list=document.getElementById("paletteList");
  const input=document.getElementById("paletteInput");
  let active=null;
  list.querySelectorAll(".palette-item").forEach(el=>{
    const sel=Number(el.dataset.idx)===paletteSel;
    el.classList.toggle("selected",sel);
    el.setAttribute("aria-selected",String(sel));
    if(sel) active=el;
  });
  if(active){
    input?.setAttribute("aria-activedescendant",active.id);
    if(scroll) active.scrollIntoView({block:"nearest"});
  }else{
    input?.removeAttribute("aria-activedescendant");
  }
}
function buildPaletteResults(q){
  const list=document.getElementById("paletteList");
  const nq=q.trim();
  const {views,actions,projects}=paletteBaseCommands();
  const match=arr=>!nq?arr:arr.filter(c=>normalizePart(c.label).includes(normalizePart(nq)));
  const groups=[];
  if(nq){
    const inv=paletteInventoryHits(nq);
    if(inv.length) groups.push(["元器件",inv]);
  }
  const v=match(views),p=match(projects),a=match(actions);
  if(v.length) groups.push(["视图",v]);
  if(p.length) groups.push(["项目",p]);
  if(a.length) groups.push(["操作",a]);
  paletteItems=groups.flatMap(g=>g[1]);
  if(paletteSel>=paletteItems.length) paletteSel=Math.max(0,paletteItems.length-1);
  if(!paletteItems.length){
    list.innerHTML='<div class="palette-empty">没有匹配的命令或元器件</div>';
    document.getElementById("paletteInput")?.removeAttribute("aria-activedescendant");
    return;
  }
  let idx=0;
  list.innerHTML=groups.map(([title,items])=>
    `<div class="palette-section">${title}</div>`+
    items.map(c=>{
      const me=idx++;
      return `<div class="palette-item" id="paletteOpt-${me}" data-idx="${me}" role="option" aria-selected="false" onclick="paletteRun(${me})" onmousemove="paletteHover(${me})">${icon(c.icon)}<span class="palette-label">${h(c.label)}</span><span class="hint">${h(c.hint)}</span></div>`;
    }).join("")
  ).join("");
  syncPaletteActive();
}

/* 对话框打开时让背景进入 inert：焦点陷阱之外，再给屏幕阅读器一层语义
   保证（aria-modal 才名副其实）。遮罩与对话框在 .app 之外，不受影响。 */
function dialogBackgroundInert(){
  const anyDialog = document.getElementById("modalOverlay").classList.contains("show")
                 || !document.getElementById("paletteOverlay").hidden;
  document.querySelectorAll(".app,.skip-link").forEach(el=>{ el.inert=anyDialog; });
}

let paletteReturnFocus=null;   // 打开面板前的焦点，关闭时归还
function paletteOpen(){
  if(document.getElementById("modalOverlay").classList.contains("show")) return;  // 弹窗打开时不叠加
  const ov=document.getElementById("paletteOverlay");
  if(!ov.hidden) return;                       // 已打开，避免重复记录焦点
  paletteReturnFocus=document.activeElement;
  ov.hidden=false;
  ov.classList.add("show");                    // 同步加 class，避免 rAF 竞态导致 Esc 关不掉
  dialogBackgroundInert();
  paletteSel=0;
  buildPaletteResults("");
  document.getElementById("paletteInput")?.focus();
}
function paletteClose(){
  const ov=document.getElementById("paletteOverlay");
  if(ov.hidden) return;
  ov.classList.remove("show");
  ov.hidden=true;                              // 无退场动画，无需延迟清理
  dialogBackgroundInert();
  const back=paletteReturnFocus; paletteReturnFocus=null;
  if(back&&document.contains(back)&&back.offsetParent!==null) back.focus();
}
function togglePalette(){
  document.getElementById("paletteOverlay").hidden?paletteOpen():paletteClose();
}
function onPaletteInput(v){ paletteSel=0; buildPaletteResults(v); }
function paletteMove(dir){
  if(!paletteItems.length) return;
  paletteSel=(paletteSel+dir+paletteItems.length)%paletteItems.length;
  buildPaletteResults(document.getElementById("paletteInput").value);
}
function paletteHover(i){
  if(paletteSel===i) return;
  paletteSel=i;
  syncPaletteActive(false);                    // 鼠标悬停不滚动列表，避免跳动
}
function paletteRun(i){
  const c=paletteItems[i];
  if(!c) return;
  paletteClose();
  setTimeout(()=>c.run(),60);
}

