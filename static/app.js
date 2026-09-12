/* ============================================================
 *  Initial Data — 从 4 个 markdown 文件一次性提取
 * ============================================================ */
const CATEGORIES = ["芯片/模组","电阻","电容","电感","半导体","连接器","显示屏/模块","结构件","电源"];
const CAT_COLORS = {"芯片/模组":"#2563eb","电阻":"#ea580c","电容":"#0891b2","电感":"#9333ea","半导体":"#16a34a","连接器":"#d97706","显示屏/模块":"#db2777","结构件":"#64748b","电源":"#dc2626"};
const STATUSES = ["已购","已有","待购","排除"];
const STATUS_BADGE = {"已购":"badge-green","已有":"badge-blue","待购":"badge-orange","排除":"badge-gray","停产":"badge-red","闲置":"badge-purple"};
const STATUS_SEL = {"已购":"s-done","已有":"s-have","待购":"s-pending","排除":"s-excluded"};   // 下拉框配色
const STATUS_ROW = {"已购":"row-done","已有":"row-have","待购":"row-pending","排除":"row-excluded"}; // 整行色条

/* Lightweight icon helper. Icons live in the SVG sprite in index.html. */
function icon(name, cls=""){
  return `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function uid(p="id"){return p+"_"+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function h(value){
  return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}
function js(value){return h(JSON.stringify(String(value??"")));}
function readUiPrefs(){
  try{return JSON.parse(localStorage.getItem("botlist_ui")||"{}");}catch(e){return {};}
}
function persistUiPrefs(){
  try{localStorage.setItem("botlist_ui",JSON.stringify({invView:state.invView,activityDays:state.activityDays}));}catch(e){}
}

/* 标准阻容规格清单（用于拆分电阻包/电容包为独立规格条目） */
const RESISTOR_SPECS_60 = ["0Ω","1Ω","1.5Ω","2Ω","2.2Ω","3Ω","3.3Ω","4.7Ω","5.1Ω","6.8Ω","10Ω","15Ω","22Ω","33Ω","47Ω","51Ω","68Ω","100Ω","150Ω","200Ω","220Ω","270Ω","330Ω","390Ω","470Ω","510Ω","680Ω","750Ω","1kΩ","1.5kΩ","2kΩ","2.2kΩ","2.7kΩ","3kΩ","3.3kΩ","3.9kΩ","4.7kΩ","5.1kΩ","6.8kΩ","7.5kΩ","10kΩ","15kΩ","22kΩ","27kΩ","33kΩ","39kΩ","47kΩ","51kΩ","68kΩ","100kΩ","150kΩ","200kΩ","220kΩ","330kΩ","470kΩ","680kΩ","1MΩ","2.2MΩ","4.7MΩ","10MΩ"];
const CAPACITOR_SPECS = ["3.9pF","4.7pF","5.1pF","6.8pF","7.5pF","10pF","12pF","15pF","18pF","22pF","27pF","33pF","39pF","47pF","56pF","68pF","82pF","100pF","120pF","150pF","180pF","220pF","270pF","330pF","390pF","470pF","560pF","680pF","820pF","1nF","1.2nF","1.5nF","1.8nF","2.2nF","2.7nF","3.3nF","3.9nF","4.7nF","5.6nF","6.8nF","8.2nF","10nF","12nF","15nF","18nF","22nF","33nF","47nF","68nF","82nF","100nF","150nF","220nF","330nF","470nF","680nF","1uF","2.2uF","4.7uF","10uF","22uF"];

/* 生成扁平的独立规格条目（替代旧的嵌套 sub_items）。
   每个规格成为 inventory 里和散件平级的独立条目。
   consumed: {spec:数量} 已消耗映射（从 BOM 推算）。
   packName/packPrice 用于追溯来源和按比例分摊价格。*/
function genPackItems(packName, specs, eachQty, opts){
  const consumed = opts.consumed||{};
  return specs.map(spec=>{
    const used = consumed[spec]||0;
    return {
      id: uid("i"),
      name: spec,                              // 规格名，如 "10kΩ" / "100nF"
      model: spec,
      category: opts.category,
      package: opts.package,
      quantity: eachQty - used,                // 剩余数（已扣除消耗）
      origQty: eachQty,                        // 原始数（用于计算消耗）
      consumed: used,                          // 已消耗
      unit: opts.unit || "颗",
      unitPrice: 0,                            // 单颗价格按 parent 聚合算，这里留 0
      note: opts.note || "",
      tags: ["在用"],
      fromPack: packName,                      // 来源套装
      packPrice: opts.packPrice,               // 套装总价（用于按比例分摊）
      packSpecCount: specs.length              // 套装规格总数（用于均价）
    };
  });
}

const INITIAL_DATA = {
  movements: [],
  inventory: [
    // 芯片/模组
    {id:uid("i"),name:"ESP32-S3-WROOM-1U-N16R8",model:"ESP32-S3-WROOM-1U-N16R8",category:"芯片/模组",package:"WROOM-1",quantity:1,unit:"个",unitPrice:16.00,note:"8MB PSRAM IPEX天线座",tags:["在用"]},
    {id:uid("i"),name:"ESP32-S3-WROOM-1-N16",model:"ESP32-S3-WROOM-1-N16",category:"芯片/模组",package:"WROOM-1",quantity:1,unit:"个",unitPrice:18.80,note:"被 N16R8 替代，闲置",tags:["闲置"]},
    {id:uid("i"),name:"MT1470",model:"MT1470",category:"芯片/模组",package:"SOT-23-6",quantity:10,unit:"个",unitPrice:0.30,note:"⚠️ 停产旧库存，需 MT2492 替代",tags:["停产"]},
    {id:uid("i"),name:"DTC143ZCA",model:"DTC143ZCA",category:"芯片/模组",package:"SOT-23-3",quantity:2,unit:"个",unitPrice:0,note:"贴片三极管，手里已有",tags:["在用"]},
    {id:uid("i"),name:"10114587-001LF",model:"10114587-001LF",category:"芯片/模组",package:"10114587-001LF",quantity:1,unit:"个",unitPrice:0,note:"DELL 取电接口（Amphenol），最难找",tags:["在用"]},

    // 电阻（0603 电阻包 60种×25 — 拆为独立规格条目，消耗从 DELL BOM 推算）
    ...genPackItems("0603 电阻包",RESISTOR_SPECS_60,25,{package:"0603",category:"电阻",packPrice:8.38,consumed:{"0Ω":1,"100kΩ":3,"8.2kΩ":1,"3kΩ":1,"220Ω":1,"10kΩ":1},note:"0R~10M 1%"}),
    // 电阻（0805 电阻包 60种×25）
    ...genPackItems("0805 电阻包",RESISTOR_SPECS_60,25,{package:"0805",category:"电阻",packPrice:12.27,consumed:{"0Ω":1,"100kΩ":3,"8.2kΩ":1,"3kΩ":1,"220Ω":1,"10kΩ":1},note:"0R~10M 1%"}),

    // 电容（0603 电容包 3.9pF~22uF — 拆为独立规格条目）
    ...genPackItems("0603 电容包",CAPACITOR_SPECS,25,{package:"0603",category:"电容",packPrice:13.49,consumed:{"100pF":3,"100nF":2,"1uF":1},note:"全套"}),
    {id:uid("i"),name:"0805 47uF",model:"CL21A476MQYNNNE",category:"电容",package:"0805",quantity:10,unit:"个",unitPrice:0.36,note:"476M=47uF，M=±20%",tags:["在用"]},
    {id:uid("i"),name:"0805 10uF",model:"CL21A106KAYNNNE",category:"电容",package:"0805",quantity:5,unit:"个",unitPrice:0.33,note:"",tags:["在用"]},

    // 电感
    {id:uid("i"),name:"4.7uH SWPA3015S4R7MT",model:"SWPA3015S4R7MT",category:"电感",package:"3×3×1.5mm",quantity:5,unit:"个",unitPrice:1.03,note:"绕线功率电感",tags:["在用"]},

    // 半导体（贴片轻触开关包 15种 — 拆为独立规格条目）
    {id:uid("i"),name:"SMAJ12CA 双向 XE",model:"SMAJ12CA",category:"半导体",package:"SMA",quantity:10,unit:"个",unitPrice:0.15,note:"TVS 二极管 12V，CA=双向",tags:["在用"]},
    ...genPackItems("贴片轻触开关包",["3×4×2.5","3×4×0.8","4×4×1.5","4.5×4.5","5×5","6×6","轻触7×7","侧按4.5","侧按6","薄膜4×4"],10,{package:"SMD",category:"半导体",packPrice:16.80,consumed:{"3×4×2.5":2},note:"15种150个",unit:"个"}),

    // 连接器
    {id:uid("i"),name:"XT60 公母",model:"XT60",category:"连接器",package:"CONN-TH_XT60",quantity:20,unit:"对",unitPrice:0.82,note:"AMASS 电池连接器",tags:["在用"]},
    {id:uid("i"),name:"DC-091-A250",model:"DC-091-A250",category:"连接器",package:"DC-IN-TH",quantity:5,unit:"个",unitPrice:1.16,note:"⚠️ 2.0mm 小 DC 孔，不是 5.5×2.1mm",tags:["在用"]},
    {id:uid("i"),name:"IPEX 2.4G 天线",model:"IPEX 天线",category:"连接器",package:"IPEX",quantity:1,unit:"个",unitPrice:0,note:"ESP32 模组只有 IPEX 座，天线另配",tags:["在用"]},

    // 显示屏/模块
    {id:uid("i"),name:"0.96寸 OLED 屏 I2C 4针",model:"0.96 OLED I2C",category:"显示屏/模块",package:"12864",quantity:1,unit:"个",unitPrice:8.37,note:"需配合外壳尺寸",tags:["在用"]},

    // 结构件（M3 螺丝包 / 铜螺母包）
    ...genPackItems("M3 螺丝包",["M3×8 沉头"],500,{package:"M3",category:"结构件",packPrice:9.63,consumed:{"M3×8 沉头":20},note:"500颗装",unit:"颗"}),
    ...genPackItems("M3 铜螺母包",["M3×8×4.2"],100,{package:"M3",category:"结构件",packPrice:8.00,consumed:{"M3×8×4.2":20},note:"通孔滚花",unit:"个"}),

    // 电源
    {id:uid("i"),name:"戴尔 E495E-S1 电源",model:"E495E-S1",category:"电源",package:"-",quantity:1,unit:"个",unitPrice:55.00,note:"DELL 服务器电源",tags:["在用"]},
  ],
  projects: [
    {
      id:uid("p"),name:"DELL 服务器电源智能取电盒",description:"复刻开源项目 · ESP32-S3 + DELL 电源取电",
      spent:135.83,estimated:"155~185",
      bom:[
        // 核心 IC/模组
        {refDes:"U2",category:"芯片/模组",name:"ESP32-S3-WROOM-1-N16",model:"ESP32-S3-WROOM-1-N16",package:"WROOM-1",quantity:1,status:"已购",note:"带 IPEX 座不带天线，需另配"},
        {refDes:"U3",category:"芯片/模组",name:"MT1470 → MT2492",model:"MT2492",package:"SOT-23-6",quantity:1,status:"待购",note:"MT1470 停产，MT2492 替代，不可直接焊需改电路"},
        {refDes:"U1",category:"芯片/模组",name:"10114587-001LF",model:"10114587-001LF",package:"10114587-001LF",quantity:1,status:"待购",note:"DELL 取电接口，最难找，咸鱼搜拆机件"},
        // 连接器
        {refDes:"U4,U5,U6",category:"连接器",name:"XT60",model:"XT60",package:"CONN-TH_XT60",quantity:3,status:"已购",note:"AMASS"},
        {refDes:"DC1~DC4",category:"连接器",name:"DC-091-A250",model:"DC-091-A250",package:"DC-IN-TH",quantity:4,status:"已购",note:"⚠️ 2.0mm 小孔"},
        // 半导体
        {refDes:"S1,S2",category:"半导体",name:"TS-1088-AR02016",model:"TS-1088-AR02016",package:"3.9×3.0mm",quantity:2,status:"已购",note:"轻触开关 3×4mm"},
        {refDes:"Q1,Q2",category:"芯片/模组",name:"DTC143ZCA",model:"DTC143ZCA",package:"SOT-23-3",quantity:2,status:"已有",note:"贴片三极管"},
        {refDes:"D1",category:"半导体",name:"SMAJ12CA",model:"SMAJ12CA",package:"SMA",quantity:1,status:"已购",note:"TVS 双向 12V"},
        // 电阻
        {refDes:"R7",category:"电阻",name:"0Ω 跳线",model:"0603WAF0000T5E",package:"0603",quantity:1,status:"已有",note:"被 0603 电阻包覆盖"},
        {refDes:"R6",category:"电阻",name:"100kΩ",model:"RC0603FR-07100KL",package:"0603",quantity:1,status:"已有",note:"被 0603 电阻包覆盖"},
        {refDes:"R8,R9",category:"电阻",name:"100kΩ",model:"RC0603FR-07100KL",package:"0603",quantity:2,status:"已有",note:"被 0603 电阻包覆盖"},
        {refDes:"R1",category:"电阻",name:"8.2kΩ",model:"RC0603FR-078K2L",package:"0603",quantity:1,status:"已有",note:"被 0603 电阻包覆盖"},
        {refDes:"R4",category:"电阻",name:"3kΩ",model:"RC0603FR-073KL",package:"0603",quantity:1,status:"已有",note:"被 0603 电阻包覆盖"},
        {refDes:"R11",category:"电阻",name:"220Ω",model:"0603WAF2200T5E",package:"0603",quantity:1,status:"已有",note:"被 0603 电阻包覆盖"},
        {refDes:"R12",category:"电阻",name:"10kΩ",model:"0603WAF1002T5E",package:"0603",quantity:1,status:"已有",note:"被 0603 电阻包覆盖"},
        {refDes:"U7",category:"电阻",name:"VC060303A100DP",model:"VC060303A100DP",package:"0603",quantity:1,status:"待购",note:"60V 0.1Ω 合金检流电阻，太贵可不焊"},
        // 电容
        {refDes:"C1,C2,C7",category:"电容",name:"100pF",model:"CC0603JRNPO9BN101",package:"0603",quantity:3,status:"已有",note:"被 0603 电容包覆盖"},
        {refDes:"C3,C6",category:"电容",name:"100nF",model:"0603B104K500NT",package:"0603",quantity:2,status:"已有",note:"被 0603 电容包覆盖"},
        {refDes:"C8",category:"电容",name:"1uF",model:"CC0603KRX5R8BB105",package:"0603",quantity:1,status:"已有",note:"被 0603 电容包覆盖"},
        {refDes:"C5",category:"电容",name:"10uF",model:"CL21A106KAYNNNE",package:"0805",quantity:1,status:"已购",note:"0805 封装"},
        {refDes:"C4",category:"电容",name:"47uF",model:"CL21A476MQYNNNE",package:"0805",quantity:1,status:"已购",note:"476M，选 10V/16V"},
        // 电感
        {refDes:"L1",category:"电感",name:"4.7uH",model:"SWPA3015S4R7MT",package:"3×3mm",quantity:1,status:"已购",note:"贴片功率电感"},
        // 作者补充件
        {refDes:"OLED",category:"显示屏/模块",name:"0.96寸 OLED 屏 I2C",model:"0.96 OLED I2C",package:"12864",quantity:1,status:"待购",note:"4针，需配合外壳尺寸"},
        {refDes:"螺丝",category:"结构件",name:"M3×8 沉头螺丝",model:"M3×8",package:"M3",quantity:20,status:"已购",note:"已买 500 颗"},
        {refDes:"螺母",category:"结构件",name:"M3 铜螺母",model:"M3 铜螺母",package:"M3",quantity:20,status:"已购",note:"已买 100 个"},
        // 排除项
        {refDes:"UART",category:"连接器",name:"PZ200V-11-06P",model:"PZ200V-11-06P",package:"-",quantity:0,status:"排除",note:"作者说明不需要"},
        {refDes:"OLED座",category:"连接器",name:"2.54-1×4P 母",model:"HDR-TH_4P",package:"-",quantity:0,status:"排除",note:"作者说明不需要"},
        {refDes:"SCREW1~4",category:"结构件",name:"M3 螺丝（外壳）",model:"-",package:"-",quantity:0,status:"排除",note:"已排除"},
      ]
    }
  ]
};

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
let state = {inventory:[],projects:[],movements:[],revision:1,view:"consumption",currentProjectId:null,search:"",invCatFilter:"all",invStatusFilter:"all",invPkgFilter:"all",invLocationFilter:"all",invView:uiPrefs.invView==="table"?"table":"card",activityDays:[7,30,90,0].includes(uiPrefs.activityDays)?uiPrefs.activityDays:30,movementFilter:"all",movementQuery:"",movementLimit:10};
let openCats = new Set(CATEGORIES);

function applyDataState(data,{revision=true}={}){
  state.inventory=(Array.isArray(data.inventory)?data.inventory:[]).filter(i=>i&&typeof i==="object").map(i=>({
    ...i,id:String(i.id||uid("i")),name:String(i.name||i.model||"未命名规格"),model:String(i.model||i.name||""),
    category:CATEGORIES.includes(i.category)?i.category:"芯片/模组",package:String(i.package||""),location:String(i.location||""),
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
  const res = await fetch("/api/data");
  if(!res.ok) throw new Error("HTTP "+res.status);
  const data = await res.json();
  applyDataState(data);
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
  if(!res.ok) throw new Error("HTTP "+res.status);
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
    catch(e){serverOk=false;setSyncStatus("error");return false;}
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
function showConflictModal(c){
  setModal(`
    <div class="modal-head"><h3>⚠️ 数据冲突</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body" style="font-size:13px;line-height:1.9;color:var(--text-2)">
      服务器上的数据在您编辑期间<b>被其他设备/窗口修改了</b>（服务器已到 r${c.revision}，本页基于 r${state.revision||1}）。<br>
      本页未保存的改动：库存 <b>${state.inventory.length}</b> 项 · 项目 <b>${state.projects.length}</b> 个。<br>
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
    navigator.sendBeacon("/api/data", new Blob([statePayload()], {type:"application/json"}));
  }
});

/* ---- 顶部同步状态指示 ---- */
function setSyncStatus(s, savedAt){
  const el = document.getElementById("syncStatus");
  if(!el) return;
  if(s === "saving") el.innerHTML = '<span class="sync-pill saving">保存中</span>';
  else if(s === "error") el.innerHTML = '<button class="sync-pill error" title="保存失败，点击重试" onclick="flushSave()">保存失败 · 重试</button>';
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
  if(themeMeta) themeMeta.content=dark?"#151923":"#ffffff";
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

/* ===== 库存计算辅助（基于扁平数据结构） ===== */
// 单项价值：散件=数量×单价；套装拆出来的条目=按比例分摊的套装价×剩余比例
function itemValue(i){
  if(i.fromPack){
    // 来自套装：单颗均价 = 套装价 / (规格数 × 每规格颗数)
    const perUnit = i.packPrice && i.packSpecCount && i.origQty ? i.packPrice/(i.packSpecCount*i.origQty) : 0;
    return perUnit * i.quantity;
  }
  return i.quantity * i.unitPrice;
}
// 全库总价值（剩余颗粒动态计算）
function totalValue(list){ return list.reduce((s,i)=>s+itemValue(i),0); }
// 全库颗粒数（剩余）
function totalGranules(list){ return list.reduce((s,i)=>s+i.quantity,0); }
// 补货线：每个规格可单独设置；普通旧条目默认仅在用完时提醒，成套耗材默认保留 5 件安全库存。
const LOW_THRESHOLD = 5;
function reorderPoint(i){
  const n=Number(i.minStock);
  if(Number.isFinite(n)&&n>=0) return n;
  const tags=Array.isArray(i.tags)?i.tags:[];
  return i.fromPack||tags.includes("低库存")?LOW_THRESHOLD:0;
}
function restockTarget(i){
  const explicit=Number(i.targetStock);
  if(Number.isFinite(explicit)&&explicit>reorderPoint(i)) return Math.round(explicit);
  if(i.fromPack&&Number(i.origQty)>0) return Math.max(reorderPoint(i)+1,Math.round(Number(i.origQty)));
  const point=reorderPoint(i);
  return point>0?Math.max(point+1,point*2):1;
}
function recommendedRestock(i){return Math.max(0,restockTarget(i)-(Number(i.quantity)||0));}
function isLow(i){ return i.quantity>0 && i.quantity<=reorderPoint(i); }
function isEmpty(i){ return i.quantity===0; }
function needsRestock(i){
  const tags=Array.isArray(i.tags)?i.tags:[];
  return !tags.includes("停产")&&!tags.includes("闲置")&&i.quantity<=reorderPoint(i);
}
function movementTime(m){
  const t=Date.parse(m.createdAt||"");
  return Number.isFinite(t)?t:0;
}
function formatMovementTime(iso){
  const d=new Date(iso);
  if(Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
}
function isMovementReversed(movement){
  return state.movements.some(m=>m.reversalOf===movement.id);
}
function recentMovements(days=30,type=null){
  const cutoff=days>0?Date.now()-days*86400000:0;
  const reversedIds=new Set(state.movements.map(m=>m.reversalOf).filter(Boolean));
  return state.movements.filter(m=>movementTime(m)>=cutoff&&m.type!=="reversal"&&!reversedIds.has(m.id)&&(!type||m.type===type));
}
function movementDirection(m){
  if(m.type==="consume"||Number(m.newQty)<Number(m.previousQty)) return "out";
  if(m.type==="restock"||Number(m.newQty)>Number(m.previousQty)) return "in";
  return "adjust";
}
function activityRangeLabel(days=state.activityDays){return days?`近 ${days} 天`:"全部时间";}
function movementTrend(days=state.activityDays){
  const now=Date.now(), dayMs=86400000;
  const oldest=state.movements.reduce((n,m)=>Math.min(n,movementTime(m)||now),now);
  const windowDays=days||Math.max(30,Math.ceil((now-oldest)/dayMs)+1);
  const bucketDays=Math.max(1,Math.ceil(windowDays/14));
  const bucketCount=Math.max(1,Math.ceil(windowDays/bucketDays));
  const start=now-bucketCount*bucketDays*dayMs;
  const buckets=Array.from({length:bucketCount},(_,index)=>({index,out:0,in:0,start:start+index*bucketDays*dayMs}));
  recentMovements(days).forEach(m=>{
    const index=Math.floor((movementTime(m)-start)/(bucketDays*dayMs));
    if(index<0||index>=buckets.length) return;
    const direction=movementDirection(m);
    if(direction==="out"||direction==="in") buckets[index][direction]+=Number(m.quantity)||0;
  });
  return {buckets,bucketDays,max:Math.max(1,...buckets.map(b=>b.out+b.in))};
}

function normalizePart(v){
  return String(v||"").toLowerCase().replace(/μ/g,"u").replace(/[\s_\-→\/]/g,"");
}
function partMatchScore(item,bom){
  const im=normalizePart(item.model), bm=normalizePart(bom.model);
  const iname=normalizePart(item.name), bname=normalizePart(bom.name);
  const ipkg=normalizePart(item.package), bpkg=normalizePart(bom.package);
  let score=0;
  if(im&&bm&&im===bm&&im!=="-") score+=8;
  if(iname&&bname&&iname===bname) score+=7;
  else if(iname.length>=3&&bname.length>=3&&(iname.includes(bname)||bname.includes(iname))) score+=3;
  if(ipkg&&bpkg&&ipkg===bpkg&&ipkg!=="-") score+=2;
  return score;
}
/* 待购 BOM 与库存做数量分配，避免同一库存被多行重复计算。 */
function bomPackageCompatible(item,bom){
  const itemPackage=normalizePart(item.package),bomPackage=normalizePart(bom.package);
  if(!itemPackage||itemPackage==="-"||!bomPackage||bomPackage==="-") return true;
  return itemPackage===bomPackage;
}
function getBomCoverage(){
  const available=new Map(state.inventory.map(i=>[i.id,Number(i.quantity)||0]));
  const covered=[],missing=[],results=[];
  state.projects.forEach(project=>project.bom.filter(b=>b.status==="待购").forEach(bom=>{
    const required=Math.max(1,Number(bom.quantity)||1);
    const candidates=state.inventory
      .map(item=>({item,score:partMatchScore(item,bom),available:available.get(item.id)||0}))
      .filter(x=>x.score>=7&&x.available>0&&bomPackageCompatible(x.item,bom))
      .sort((a,b)=>b.score-a.score||b.available-a.available);
    let remaining=required;
    const allocations=[];
    candidates.forEach(candidate=>{
      if(remaining<=0) return;
      const quantity=Math.min(remaining,available.get(candidate.item.id)||0);
      if(quantity<=0) return;
      allocations.push({item:candidate.item,quantity});
      available.set(candidate.item.id,(available.get(candidate.item.id)||0)-quantity);
      remaining-=quantity;
    });
    const result={project,bom,required,allocations,coveredQty:required-remaining,missingQty:remaining,item:allocations[0]?.item||null};
    results.push(result);
    if(remaining===0) covered.push(result); else missing.push(result);
  }));
  return {covered,missing,results,partial:missing.filter(x=>x.coveredQty>0)};
}
// 来自套装的条目（用于 UI 分组/标识）
function isFromPack(i){ return !!i.fromPack; }
// 按来源套装聚合（用于显示"0603 电阻包"这种来源信息）
function groupByPack(list){
  const map={};
  list.forEach(i=>{
    const key=i.fromPack || null;
    (map[key]=map[key]||[]).push(i);
  });
  return map;
}

/* ============================================================
 *  Rendering — top-level dispatch
 * ============================================================ */

function nav(view, projectId){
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
  else if(state.view==="settings"){ main.innerHTML=renderSettings(); refreshServerInfo(); refreshBackupList(); }
  updateFooter();
}

function renderProjectNav(){
  const wrap=document.getElementById("projectNav");
  wrap.innerHTML = state.projects.map(p=>`
    <button class="nav-item sub ${state.view==="project"&&state.currentProjectId===p.id?"active":""}" onclick="nav('project',${js(p.id)})" title="${h(p.name)}">${h(p.name)}</button>
  `).join("");
}

function updateFooter(){
  const c=state.inventory.length;
  const v=totalValue(state.inventory);
  document.getElementById("footCount").textContent=c;
  document.getElementById("footValue").textContent=v.toFixed(2);
  const pending=getBomCoverage().missing.length;
  const invCount=document.getElementById("inventoryNavCount");
  const shopCount=document.getElementById("shoppingNavCount");
  const restockCount=document.getElementById("restockNavCount");
  const projectCount=document.getElementById("projectCount");
  if(invCount) invCount.textContent=c;
  if(shopCount){ shopCount.textContent=pending; shopCount.style.display=pending?"inline-grid":"none"; }
  const restock=state.inventory.filter(needsRestock).length;
  if(restockCount){ restockCount.textContent=restock; restockCount.style.display=restock?"inline-grid":"none"; }
  if(projectCount) projectCount.textContent=state.projects.length;
}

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
  const lowCount=state.inventory.filter(i=>isLow(i)||isEmpty(i)).length;
  const emptyCount=state.inventory.filter(isEmpty).length;
  const catStats={};
  CATEGORIES.forEach(c=>catStats[c]={count:0,value:0,gran:0});
  state.inventory.forEach(i=>{
    if(!catStats[i.category]) catStats[i.category]={count:0,value:0,gran:0};
    catStats[i.category].count++;
    catStats[i.category].gran+=i.quantity;
    catStats[i.category].value+=itemValue(i);
  });
  const maxCat=Math.max(1,...Object.values(catStats).map(c=>c.value));
  const distRows=CATEGORIES
    .filter(c=>catStats[c]&&catStats[c].count)
    .sort((a,b)=>catStats[b].value-catStats[a].value)
    .map(c=>{
    const s=catStats[c];
    const pct=(s.value/maxCat*100).toFixed(0);
    return `<button class="dist-row overview-dist" onclick="nav('inventory');setInvFilter('cat','${c}')" title="筛选 ${c}">
      <span class="lbl">${c} <small>${s.count} 项</small></span>
      <span class="dist-bar"><span class="dist-fill" style="width:${pct}%;background:${CAT_COLORS[c]}"></span></span>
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
  let attentionItems=state.inventory
    .filter(i=>isLow(i)||isEmpty(i))
    .sort((a,b)=>a.quantity-b.quantity);
  if(!attentionItems.length){
    /* 无低库存时展示“距补货线最近”的规格，保持面板信息量 */
    attentionMode="watch";
    attentionItems=state.inventory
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
      <div class="stat-card" onclick="nav('inventory');setInvFilter('status','低库存')"><div class="stat-icon si-orange">${icon("alert")}</div><div class="label">需要关注</div><div class="value ${lowCount?'orange':''}">${lowCount}</div><div class="meta">${emptyCount} 项已用完 · ${pendingCount} 项待采购</div></div>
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
      <div class="panel-head"><h2>项目进度</h2><span class="tag-count">${totalProjects} 个项目 · BOM 完成 ${bomDone}/${bomTotal}</span></div>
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
      <div class="trend-stack" style="height:${Math.max(total?8:2,total/trend.max*76)}px"><span class="trend-in" style="flex:${bucket.in}"></span><span class="trend-out" style="flex:${bucket.out}"></span></div><small>${label}</small>
    </div>`;
  }).join(""):"";

  const shownCovered=coverage.covered.slice(0,8),shownMissing=coverage.missing.slice(0,5);
  const coverageRows=shownCovered.map(x=>`<div class="coverage-row">
    <span class="coverage-state ok">${icon("check")}</span>
    <span class="coverage-main"><strong>${h(x.bom.name)}</strong><small>${h(x.project.name)} · ${h(x.bom.refDes)} · 需要 ${x.required}</small></span>
    <span class="coverage-stock"><strong>可领 ${x.coveredQty}</strong><small>${x.allocations.length} 个库存批次</small></span>
    <button class="btn btn-sm" onclick="useInventoryForBom(${js(x.project.id)},${js(x.bom.id)})">从库存领用</button>
  </div>`).join("");
  const missingRows=shownMissing.map(x=>`<div class="coverage-row muted ${x.coveredQty?"partial":""}">
    <span class="coverage-state missing">!</span>
    <span class="coverage-main"><strong>${h(x.bom.name)}</strong><small>${h(x.project.name)} · ${h(x.bom.refDes)} · 需要 ${x.required}</small></span>
    <span class="coverage-stock"><strong>${x.coveredQty?`已有 ${x.coveredQty} · 缺 ${x.missingQty}`:"缺 "+x.missingQty}</strong><small>${h(x.bom.package||"-")}</small></span>
  </div>`).join("");

  const movementQuery=normalizePart(state.movementQuery);
  const filteredMovements=[...state.movements].filter(m=>{
    const direction=movementDirection(m);
    if(state.movementFilter==="adjust"&&m.type!=="adjust") return false;
    if(!["all","adjust"].includes(state.movementFilter)&&state.movementFilter!==direction) return false;
    return !movementQuery||normalizePart(`${m.itemName} ${m.note} ${m.unit} ${m.sourceProjectName||""} ${m.sourceBomRef||""}`).includes(movementQuery);
  }).sort((a,b)=>movementTime(b)-movementTime(a));
  const recent=filteredMovements.slice(0,state.movementLimit);
  const movementRows=recent.map(m=>{
    const direction=movementDirection(m),consume=direction==="out",reversal=m.type==="reversal",adjust=m.type==="adjust"||reversal,reversed=isMovementReversed(m);
    return `<div class="movement-row">
      <span class="movement-mark ${consume?"out":adjust?"adjust":"in"}">${reversal?"↶":adjust?"±":consume?"−":"+"}</span>
      <span class="movement-main"><strong>${h(m.itemName)}${reversed?'<span class="movement-reversed">已撤销</span>':""}</strong><small>${formatMovementTime(m.createdAt)}${m.sourceProjectName?" · "+h(m.sourceProjectName):""}${m.note?" · "+h(m.note):""}</small></span>
      <span class="movement-delta ${consume?"out":"in"}">${consume?"−":"+"}${m.quantity} ${h(m.unit||"")}<small>${m.previousQty} → ${m.newQty}</small></span>
      ${reversal?'<span class="movement-ledger-state">冲销记录</span>':`<button class="btn btn-ghost btn-sm movement-undo" ${reversed?"disabled":""} onclick="undoMovement(${js(m.id)})">${reversed?"已撤销":"撤销"}</button>`}
    </div>`;
  }).join("");
  const rangeButtons=[7,30,90,0].map(days=>`<button class="seg-btn ${state.activityDays===days?"active":""}" onclick="setActivityDays(${days})">${days?days+" 天":"全部"}</button>`).join("");
  const movementFilters=[["all","全部"],["out","领用"],["in","入库"],["adjust","调整"]].map(([key,label])=>`<button class="seg-btn ${state.movementFilter===key?"active":""}" onclick="setMovementFilter('${key}')">${label}</button>`).join("");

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
        <div class="panel-head"><h2>补货建议</h2><div class="panel-head-actions"><span class="tag-count">${restockItems.length>10?`显示 10 / ${restockItems.length}`:`${restockItems.length} 个在用规格触及补货线`}</span>${restockItems.length?`<button class="btn btn-ghost btn-sm" onclick="copyRestockList()">复制清单</button>${restockItems.length>10?`<button class="btn btn-ghost btn-sm" onclick="nav('inventory');setInvFilter('status','低库存')">查看全部</button>`:""}`:""}</div></div>
        ${restockRows?`<div class="panel-body no-pad"><div class="tbl-wrap"><table class="tbl restock-table"><thead><tr><th>规格</th><th>当前库存</th><th>规则</th><th>建议补货</th><th></th></tr></thead><tbody>${restockRows}</tbody></table></div></div>`:`<div class="stock-empty-good">${icon("check")} 当前所有在用规格都高于补货线</div>`}
      </div>
      <div class="panel">
        <div class="panel-head"><h2>${rangeLabel}消耗排行</h2><span class="tag-count">${consumedPeriod.length} 笔领用</span></div>
        <div class="panel-body usage-list">${consumedBars||'<div class="mini-empty">开始使用“领用”后，这里会显示消耗最多的规格</div>'}</div>
      </div>
    </div>

    <div class="panel coverage-panel">
      <div class="panel-head"><h2>待购 BOM 与现有库存核对</h2><div class="panel-head-actions"><span class="tag-count"><b class="text-green">${coverage.covered.length} 项可直接领用</b> · ${coverage.missing.length} 项仍有缺口</span>${coverage.covered.length>shownCovered.length||coverage.missing.length>shownMissing.length?`<button class="btn btn-ghost btn-sm" onclick="nav('shopping')">查看全部</button>`:""}</div></div>
      <div class="coverage-columns">
        <div><div class="coverage-title">库存可以覆盖</div>${coverageRows||'<div class="mini-empty">当前待购项中没有可直接由库存覆盖的项目</div>'}</div>
        <div><div class="coverage-title">仍需采购</div>${missingRows||'<div class="mini-empty">没有缺货的待购项</div>'}</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head movement-panel-head"><div><h2>出入库流水</h2><span class="tag-count">${filteredMovements.length} / ${state.movements.length} 笔</span></div><div class="movement-tools"><div class="segmented">${movementFilters}</div><label class="mini-search"><span>${icon("search")}</span><input id="movementSearch" value="${h(state.movementQuery)}" placeholder="搜索规格或备注" oninput="onMovementSearch(this)"></label></div></div>
      <div class="movement-list">${movementRows||'<div class="mini-empty roomy">没有符合条件的流水。以后使用“领用/入库”修改数量，系统会自动留下记录。</div>'}</div>
      ${filteredMovements.length>recent.length?`<div class="movement-more"><button class="btn" onclick="showMoreMovements()">再显示 ${Math.min(20,filteredMovements.length-recent.length)} 笔</button></div>`:""}
    </div>
  `;
}

function setActivityDays(days){state.activityDays=days;persistUiPrefs();render();}
function setMovementFilter(filter){state.movementFilter=filter;state.movementLimit=10;render();}
let _movementSearchTimer=null;
function onMovementSearch(input){
  state.movementQuery=input.value;
  clearTimeout(_movementSearchTimer);
  _movementSearchTimer=setTimeout(()=>{
    state.movementLimit=10;render();
    requestAnimationFrame(()=>{const el=document.getElementById("movementSearch");if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length);}});
  },160);
}
function showMoreMovements(){state.movementLimit+=20;render();}

/* ----------- Inventory ----------- */
function renderInventory(){
  const filtered = state.inventory.filter(i=>{
    if(state.invCatFilter!=="all" && i.category!==state.invCatFilter) return false;
    if(state.invStatusFilter!=="all"){
    if(state.invStatusFilter==="闲置" && !i.tags.includes("闲置")) return false;
    if(state.invStatusFilter==="停产" && !i.tags.includes("停产")) return false;
    if(state.invStatusFilter==="在用" && !i.tags.includes("在用")) return false;
    if(state.invStatusFilter==="低库存" && !isLow(i) && !isEmpty(i)) return false;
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
  const lowCount=filtered.filter(i=>isLow(i)||isEmpty(i)).length;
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
  const distMini=CATEGORIES.map(c=>{
    const s=catStats[c]; if(!s.count) return "";
    const pct=Math.max(3,Math.round(s.value/maxVal*100));
    const active=state.invCatFilter===c;
    return `<button class="dist-mini-row ${active?"active":""}" onclick="setInvFilter('cat','${active?"all":c}')">
      <span class="top">
        <span class="cat-name"><span class="cat-dot" style="background:${CAT_COLORS[c]}"></span>${c} <span class="cat-val">${s.count}种/${s.gran}颗</span></span>
        <span class="cat-val">¥${s.value.toFixed(0)}</span>
      </span>
      <span class="bar"><span class="bar-fill" style="width:${pct}%;background:${CAT_COLORS[c]}"></span></span>
    </button>`;
  }).filter(Boolean).join("");

  // ===== 快捷封装标签 =====
  const pkgList=[...new Set(state.inventory.map(i=>i.package).filter(p=>p&&p!=="-"))].sort();
  const pkgTags = pkgList.length ? `<div class="quick-tags"><span class="lbl">封装</span>
    <button class="qtag ${(!state.invPkgFilter||state.invPkgFilter==="all")?"active":""}" onclick="setInvFilter('pkg','all')">全部</button>
    ${pkgList.map(p=>`<button class="qtag ${state.invPkgFilter===p?"active":""}" onclick="setInvFilter('pkg',${js(p)})">${h(p)}</button>`).join("")}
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

  // ===== 视图切换：卡片 / 表格 =====
  const viewToggle=`<div class="view-toggle">
    <button class="${state.invView==="table"?"active":""}" onclick="setInvView('table')" title="紧凑表格">${icon("list")}表格</button>
    <button class="${state.invView!=="table"?"active":""}" onclick="setInvView('card')" title="卡片视图">${icon("cards")}卡片</button>
  </div>`;

  let body;
  if(state.invView==="table"){
    body=renderInvTable(filtered);
  }else{
    body=renderInvCards(filtered);
  }

  return `
    <div class="main-head">
      <div><div class="page-kicker">Inventory</div><h1>总库存</h1><span class="sub">${state.invView==="table"?"双击数量或单价可快速编辑":"每个子规格均为独立库存项"} · 当前 ${total} 种 / ${granules.toLocaleString()} 颗</span></div>
      <div class="head-actions">
        ${viewToggle}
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

// 库存卡片视图（扁平结构：每个规格都是独立卡片，按类别分组）
function renderInvCards(filtered){
  if(!filtered.length) return '<div class="empty"><div class="ico">🗃</div><div class="ttl">没有匹配的元器件</div><div class="desc">调整筛选或添加新元器件</div></div>';
  const sortBySpec=(a,b)=>{
    const pa=a.fromPack||"", pb=b.fromPack||"";
    if(pa!==pb) return pa.localeCompare(pb);
    return 0;
  };
  const grouped={}; CATEGORIES.forEach(c=>grouped[c]=[]);
  filtered.forEach(i=>{ (grouped[i.category]||(grouped[i.category]=[])).push(i); });

  const sections=CATEGORIES.map(cat=>{
    const items=grouped[cat]; if(!items.length) return "";
    items.sort(sortBySpec);
    const cards=items.map(i=>{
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
    }).join("");
    const catGranules=items.reduce((s,i)=>s+i.quantity,0);
    const catVal=items.reduce((s,i)=>s+itemValue(i),0);
    return `<section class="inventory-category">
      <div class="inventory-category-head">
        <span class="dot" style="background:${CAT_COLORS[cat]}"></span>
        <strong style="color:${CAT_COLORS[cat]}">${cat}</strong>
        <span>${items.length} 种 · ${catGranules.toLocaleString()} 颗 · ${money(catVal)}</span>
      </div>
      <div class="inv-grid">${cards}</div>
    </section>`;
  }).filter(Boolean).join("");
  return sections;
}

// 库存表格（强化状态）
function renderInvTable(filtered){
  if(!filtered.length) return '<div class="empty"><div class="ico">🗃</div><div class="ttl">没有匹配的元器件</div><div class="desc">调整筛选或添加新元器件</div></div>';
  // 按类别分组
  const grouped={}; CATEGORIES.forEach(c=>grouped[c]=[]);
  filtered.forEach(i=>{ (grouped[i.category]||(grouped[i.category]=[])).push(i); });

  const sections=CATEGORIES.map(cat=>{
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
        <span class="chev">▶</span><span class="name" style="color:${CAT_COLORS[cat]}">${cat}</span>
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
function editCell(el,id,field){ el.contentEditable="true"; el.focus();
  // select all
  const r=document.createRange(); r.selectNodeContents(el);
  const sel=window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
function onCellKey(e){
  if(e.key==="Enter"){ e.preventDefault(); e.target.blur(); }
  if(e.key==="Escape"){ e.target.blur(); }
}
function saveCell(el,id,field){
  el.contentEditable="false";
  const item=state.inventory.find(i=>i.id===id); if(!item) return;
  let v=el.textContent.trim().replace(/[¥,]/g,"");
  let num=parseFloat(v);
  if(field==="quantity"){
    num=Math.max(0,Math.round(num||0));
    commitStockChange(item,num,"adjust","表格快速调整");
    el.textContent=num;
  }
  else if(field==="unitPrice"){ num=Math.max(0,isNaN(num)?0:num); item.unitPrice=num; el.textContent=num.toFixed(2); }
  saveData(); render();
}

/* ----------- Shopping：跨项目待购清单 ----------- */
function renderShopping(){
  const coverage=getBomCoverage();
  const coverageByBom=new Map(coverage.results.map(x=>[x.bom,x]));
  const byProject={};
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
        <td style="width:36px">${fullyCovered?`<span class="coverage-state ok shopping-cover-icon">${icon("check")}</span>`:partiallyCovered?'<span class="coverage-state partial shopping-cover-icon">½</span>':`<input type="checkbox" class="shopping-check" title="全部数量已直接购齐，标记为已购" onchange="completeShopping(${js(p.id)},${js(b.refDes)})">`}</td>
        <td class="mono" style="font-weight:600">${h(b.refDes)}</td>
        <td class="model-cell">${h(b.name)}${b.model&&b.model!==b.name?`<span class="pkg mono">${h(b.model)}</span>`:""}${b.package&&b.package!=="-"?`<span class="pkg mono">${h(b.package)}</span>`:""}</td>
        <td class="num">${hit?.required||b.quantity||"-"}${hit?.missingQty>0&&hit.missingQty!==hit.required?`<small class="qty-shortage">需买 ${hit.missingQty}</small>`:""}</td>
        <td>${fullyCovered?`<span class="buy-decision have">库存可覆盖<small>${h(stockSummary)}</small></span>`:partiallyCovered?`<span class="buy-decision partial">已有 ${hit.coveredQty} · 需买 ${hit.missingQty}<small>${h(stockSummary)}</small></span>`:`<span class="buy-decision buy">需要采购 ${hit?.missingQty||b.quantity||1}</span>`}</td>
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
      <div class="head-actions"><button class="btn btn-primary" onclick="copyShoppingList()">${icon("copy")}复制采购清单</button></div>
    </div>
    ${totalPending?`<div class="shopping-summary"><div><span>待购 BOM</span><strong>${totalPending}</strong></div><div class="safe"><span>库存可覆盖</span><strong>${coverage.covered.length}</strong></div><div class="warn"><span>实际需采购</span><strong>${coverage.missing.length}</strong></div></div><div class="panel"><div class="panel-head"><h2>${coverage.missing.length} 项确实需要采购</h2><span class="tag-count">${coverage.partial.length?coverage.partial.length+" 项已有部分库存 · ":""}已拦截 ${coverage.covered.length} 项重复购买</span></div><div class="panel-body no-pad">${sections}</div></div>`
      :`<div class="empty"><div class="ico">✓</div><div class="ttl">采购清单已清空</div><div class="desc">所有项目的 BOM 项都已购齐、已有或排除</div></div>`}
  `;
}
function completeShopping(pid, refDes){
  const p=state.projects.find(x=>x.id===pid); if(!p) return;
  const b=p.bom.find(x=>x.refDes===refDes); if(!b) return;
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
      lines.push(`  ${b.refDes}  ${b.name}${b.model&&b.model!==b.name?" ("+b.model+")":""}${b.package&&b.package!=="-"?" ["+b.package+"]":""} ×${shortage.missingQty}${shortage.coveredQty?`  — 库存已有 ${shortage.coveredQty}`:b.note?"  — "+b.note:""}`);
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

/* ----------- Project Detail ----------- */
function renderProjectDetail(){
  const p=state.projects.find(x=>x.id===state.currentProjectId);
  if(!p) return '<div class="empty"><div class="ico">📋</div><div class="desc">项目不存在</div></div>';
  const total=p.bom.filter(b=>b.status!=="排除").length;
  const done=p.bom.filter(b=>b.status==="已购"||b.status==="已有").length;
  const pending=p.bom.filter(b=>b.status==="待购");
  const coverage=getBomCoverage();
  const coveredByBom=new Map(coverage.covered.filter(x=>x.project.id===p.id).map(x=>[x.bom,x]));
  const coverageByBom=new Map(coverage.results.filter(x=>x.project.id===p.id).map(x=>[x.bom,x]));
  const actualBuy=coverage.missing.filter(x=>x.project.id===p.id).length;
  const pct=total?Math.round(done/total*100):0;

  // group bom by category
  const grouped={}; CATEGORIES.forEach(c=>grouped[c]=[]);
  p.bom.forEach(b=>{ (grouped[b.category]||(grouped[b.category]=[])).push(b); });

  const sections=CATEGORIES.map(cat=>{
    const items=grouped[cat]; if(!items.length) return "";
    const rows=items.map(b=>{
      const bomIndex=p.bom.indexOf(b);
      const selClass = STATUS_SEL[b.status]||"s-pending";
      const rowClass = STATUS_ROW[b.status]||"";
      return `<tr class="${rowClass}">
        <td class="mono" style="font-weight:600">${h(b.refDes)}</td>
        <td class="model-cell">${h(b.name)}${b.package&&b.package!=="-"?`<span class="pkg mono">${h(b.package)}</span>`:""}</td>
        <td class="num">${b.quantity||"-"}</td>
        <td><select class="status-sel ${selClass}" onchange="updateBomStatus(${js(p.id)},${js(b.id)},this.value)">
          ${STATUSES.map(s=>`<option ${b.status===s?"selected":""}>${s}</option>`).join("")}
        </select></td>
        <td class="note-cell">${h(b.note||"")}</td>
        <td><div class="row-actions">
          <button class="btn btn-ghost btn-sm" title="编辑" aria-label="编辑 ${h(b.refDes)}" onclick="openBomModal(${js(p.id)},${bomIndex})">${icon("edit")}</button>
          <button class="btn btn-danger btn-sm" title="删除" aria-label="删除 ${h(b.refDes)}" onclick="deleteBom(${js(p.id)},${bomIndex})">${icon("trash")}</button>
        </div></td>
      </tr>`;
    }).join("");
    return `<div class="cat-section" style="border-top:1px solid var(--border)">
      <div class="cat-head open"><span class="name">${cat}</span><span class="count">${items.length}</span></div>
      <div class="cat-body open"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>位号</th><th>名称 / 型号</th><th class="num">数量</th><th>状态</th><th>备注</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div></div>
    </div>`;
  }).filter(Boolean).join("");

  const pendingList=pending.map(b=>{
    const hit=coveredByBom.get(b);
    const result=coverageByBom.get(b);
    return `<div class="pending-item ${hit?"covered":result?.coveredQty?"partial":""}">
      <span class="ref mono">${h(b.refDes)}</span>
      <span class="name">${h(b.name)}</span>
      ${hit?`<span class="pending-decision">库存可领 ${hit.required}</span><button class="btn btn-sm" onclick="useInventoryForBom(${js(p.id)},${js(b.id)})">领用</button>`:result?.coveredQty?`<span class="pending-decision partial">已有 ${result.coveredQty} · 需买 ${result.missingQty}</span><button class="btn btn-sm" onclick="openStockMovementModal(${js(result.item.id)},'restock',${result.missingQty})">补货</button>`:`<span class="pending-decision buy">需买 ${result?.missingQty||b.quantity||1}</span>`}
    </div>`;
  }).join("");

  return `
    <div class="crumb"><a onclick="nav('overview')">概览</a><span class="sep">/</span><a onclick="nav('overview')">项目</a><span class="sep">/</span>${h(p.name)}</div>
    <div class="main-head">
      <div><div class="page-kicker">Project BOM</div><h1>${h(p.name)}</h1><span class="sub">${h(p.description||"暂无项目描述")}</span></div>
      <div class="head-actions">
        <button class="btn" onclick="openProjectModal(${js(p.id)})">${icon("edit")}编辑项目</button>
        <button class="btn" onclick="openBomModal(${js(p.id)})">${icon("plus")}添加 BOM 项</button>
        <button class="btn btn-danger" onclick="deleteProject(${js(p.id)})">${icon("trash")}删除项目</button>
      </div>
    </div>
    <div class="stat-grid">
      <div class="stat-card compact"><div class="label">已花费</div><div class="value">${money(p.spent)}</div><div class="meta">当前采购支出</div></div>
      <div class="stat-card compact"><div class="label">采购进度</div><div class="value">${done}<span class="value-sub">/ ${total}</span></div><div class="meta">${pct}% 已就绪</div></div>
      <div class="stat-card compact"><div class="label">实际需采购</div><div class="value ${actualBuy?"orange":""}">${actualBuy}</div><div class="meta">另有 ${coveredByBom.size} 项可从库存领用</div></div>
      <div class="stat-card compact"><div class="label">预估总计</div><div class="value">¥${h(p.estimated||"-")}</div><div class="meta">项目整体预算</div></div>
    </div>
    <div class="progress-wrap" style="margin-bottom:18px"><div class="progress"><div class="progress-fill" style="width:${pct}%"></div></div><span class="progress-text">${pct}%</span></div>
    ${pending.length?`<div class="panel" style="border-left:3px solid var(--orange)">
      <div class="panel-head"><h2>待购物品</h2><span class="tag-count">${actualBuy} 项需买 · ${coveredByBom.size} 项可领</span></div>
      <div class="panel-body"><div class="pending-list">${pendingList}</div></div>
    </div>`:""}
    <div class="panel">
      <div class="panel-head"><h2>BOM 清单</h2><span class="tag-count">${p.bom.length} 个位号</span></div>
      <div class="panel-body no-pad">${sections}</div>
    </div>
  `;
}
function updateBomStatus(pid,bomId,val){
  const p=state.projects.find(x=>x.id===pid); if(!p) return;
  const b=p.bom.find(x=>x.id===bomId); if(!b) return;
  if(val==="已有"&&b.status!=="已有"){
    render();
    openBomAllocationModal(pid,bomId);
    return;
  }
  if(b.status==="已有"&&b.allocation&&val!=="已有"){
    render();
    openReleaseBomAllocationModal(pid,bomId,val);
    return;
  }
  b.status=val; saveData(); render(); toast("状态已更新："+val);
}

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
    const origin = i.fromPack?`<span class="pkg mono tag-source-text">← ${h(i.fromPack)}</span>`:"";
    return `<tr>
      <td class="model-cell">${h(i.name)}<span class="pkg mono">${h(i.package||"")}${i.location?" · "+h(i.location):""}</span>${origin}</td>
      <td>${h(i.category)}</td>
      <td class="num">${i.quantity} ${h(i.unit)}${i.consumed?` <span style="color:var(--text-3);font-size:11px">(用${i.consumed})</span>`:""}</td>
      <td>${money(itemValue(i))}</td>
      <td>${tag}</td>
      <td><div class="row-actions always"><button class="btn btn-ghost btn-sm" ${isEmpty(i)?"disabled":""} onclick="openStockMovementModal(${js(i.id)},'consume')">领用</button><button class="btn btn-ghost btn-sm" onclick="openStockMovementModal(${js(i.id)},'restock')">入库</button><button class="btn btn-ghost btn-sm" onclick="openInventoryModal(${js(i.id)})">编辑</button></div></td>
    </tr>`;
  }).join("");
  const bomRows=bomHits.map(b=>`<tr style="cursor:pointer" onclick="nav('project',${js(b.projectId)})">
    <td class="mono" style="font-weight:600">${h(b.refDes)}</td>
    <td>${h(b.name)}</td><td>${h(b.projectName)}</td>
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
    ${!invHits.length&&!bomHits.length?`<div class="empty"><div class="ico">🔍</div><div class="ttl">没有匹配结果</div><div class="desc">试试组合关键词，如 "0603 10k" 或 "ESP32"</div></div>`:""}
  `;
}

/* ----------- Settings ----------- */
function renderSettings(){
  const dataStr=JSON.stringify({inventory:state.inventory,projects:state.projects,movements:state.movements},null,2);
  const html = `
    <div class="main-head"><div><div class="page-kicker">System</div><h1>设置</h1><span class="sub">服务器存储、历史备份与数据迁移</span></div></div>

    <div class="panel">
      <div class="panel-head"><h2>🖥 服务器存储（Flask）</h2></div>
      <div class="panel-body">
        <div id="serverInfo" style="font-size:13px;line-height:1.9">⏳ 正在获取服务器状态…</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
          <button class="btn" onclick="refreshServerInfo()">🔄 刷新状态</button>
          <button class="btn btn-primary" onclick="flushSave().then(refreshServerInfo)">💾 立即保存</button>
        </div>
        <details style="margin-top:14px;font-size:12px;color:var(--text-3)">
          <summary style="cursor:pointer">📌 存储说明</summary>
          <div style="padding:10px 0 0 16px;line-height:1.8">
            1. 所有数据保存在服务器端的 <code>data.json</code>，改动后约 0.4 秒自动落盘<br>
            2. 每次保存前，上一版本会自动备份为 <code>data.json.bak</code>；每隔一分钟还会在 <code>backups/</code> 留一份时间点备份（滚动保留 10 份，可在下方「历史备份」恢复）<br>
            3. 多设备同时编辑有乐观锁保护（revision），保存冲突时会让您选择覆盖或加载对方版本<br>
            4. 手机 / 平板 / 其他电脑连同一网络，用 <code>python3 app.py --host 0.0.0.0</code> 启动后即可访问<br>
            5. data.json 就在 git 仓库里，提交即有完整历史版本
          </div>
        </details>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>🕘 历史备份</h2><span class="tag-count">服务器保留最近 10 份</span></div>
      <div class="panel-body">
        <div id="backupList" style="font-size:13px">⏳ 正在加载备份列表…</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>📦 备份 / 迁移</h2></div>
      <div class="panel-body">
        <p style="margin-bottom:14px;color:var(--text-2);font-size:13px">导出当前数据为 JSON 文件，或导入之前导出的备份（导入后会立即保存到服务器）。</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary" onclick="exportData()">⬇ 导出当前数据</button>
          <button class="btn" onclick="location.href='/api/export'">⬇ 下载服务器 data.json</button>
          <button class="btn" onclick="document.getElementById('importFile').click()">⬆ 导入 JSON</button>
          <input type="file" id="importFile" accept=".json" style="display:none" onchange="importData(event)">
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>⚠️ 危险操作</h2></div>
      <div class="panel-body">
        <p style="margin-bottom:14px;color:var(--text-2);font-size:13px">重置会清空服务器上的当前数据，恢复成程序内置的初始数据（重置前的版本仍在 data.json.bak 里）。</p>
        <button class="btn btn-danger" onclick="resetData()">↻ 重置为初始数据</button>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>📄 当前数据预览</h2><span class="tag-count">${state.inventory.length} 项</span></div>
      <div class="panel-body">
        <textarea readonly style="width:100%;min-height:200px;font-family:'SF Mono',monospace;font-size:11px;border:1px solid var(--border);border-radius:8px;padding:12px;background:var(--surface-2)">${dataStr.replace(/</g,"&lt;")}</textarea>
      </div>
    </div>
  `;
  return html;
}
async function refreshServerInfo(){
  const el=document.getElementById("serverInfo");
  if(!el) return;
  try{
    const h=await (await fetch("/api/health")).json();
    el.innerHTML=`<div style="color:var(--green);font-weight:600">✅ 服务器已连接</div>
      <div style="color:var(--text-2)">数据文件：<span class="mono">${h.data_file}</span></div>
      <div style="color:var(--text-2)">库存 ${h.inventory} 项 · 流水 ${h.movements||0} 笔 · 项目 ${h.projects} 个 · 备份 ${h.backup_exists?"data.json.bak ✓":"暂无"}</div>
      <div style="color:var(--text-3);font-size:12px">最后写入：${h.last_modified||"-"} · 服务器时间：${h.server_time}</div>`;
  }catch(e){
    el.innerHTML='<div style="color:var(--red);font-weight:600">⚠️ 无法连接服务器 — 请确认 python3 app.py 正在运行</div>';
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
      <div style="display:flex;align-items:center;gap:10px;padding:8px 12px;background:var(--surface-2);border-radius:8px;flex-wrap:wrap">
        <span class="mono" style="font-size:12px">🕒 ${b.saved_at}</span>
        <span style="color:var(--text-3);font-size:12px">r${b.revision} · ${b.inventory} 项库存 · ${b.movements||0} 笔流水 · ${b.projects} 个项目</span>
        <span style="margin-left:auto;display:flex;gap:6px">
          <button class="btn btn-sm" onclick="downloadBackup('${b.name}')">⬇ 下载</button>
          <button class="btn btn-sm" style="color:var(--orange)" onclick="restoreBackup('${b.name}')">↩ 恢复</button>
        </span>
      </div>`).join("")+'</div>'
      +'<div style="margin-top:10px;font-size:12px;color:var(--text-3)">恢复会用备份内容覆盖当前数据（当前版本仍会先存进 data.json.bak）。</div>';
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
function exportData(){
  const data=JSON.stringify({inventory:state.inventory,projects:state.projects,movements:state.movements},null,2);
  const blob=new Blob([data],{type:"application/json"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url; a.download=`data.json`;
  a.click(); URL.revokeObjectURL(url); toast("data.json 已下载");
}
function importData(e){
  const file=e.target.files[0]; if(!file) return;
  const reader=new FileReader();
  reader.onload=ev=>{
    try{
      const d=JSON.parse(ev.target.result);
      if(!d.inventory||!d.projects) throw new Error("格式不对");
      applyDataState(d,{revision:false});
      if(!state.currentProjectId && state.projects[0]) state.currentProjectId=state.projects[0].id;
      nav("inventory"); flushSave(true); toast("导入成功");
    }catch(err){ toast("导入失败："+err.message); }
  };
  reader.readAsText(file);
}
function resetData(){
  if(!confirm("确定重置为初始数据？当前所有改动将丢失。")) return;
  const init=JSON.parse(JSON.stringify(INITIAL_DATA));
  applyDataState(init,{revision:false});
      state.currentProjectId=init.projects[0]?.id||null;
      nav("consumption"); flushSave(true); toast("已重置");
}

/* ============================================================
 *  Stock movements — every real quantity change leaves a ledger entry
 * ============================================================ */
function commitStockChange(item,newQty,type,note="",meta={}){
  const previousQty=Number(item.quantity)||0;
  newQty=Math.max(0,Math.round(Number(newQty)||0));
  if(newQty===previousQty) return null;
  const movement={
    id:uid("m"),itemId:item.id,itemName:item.name,unit:item.unit||"个",
    type:type||"adjust",quantity:Math.abs(newQty-previousQty),
    previousQty,newQty,note:String(note||"").trim(),createdAt:new Date().toISOString()
  };
  ["sourceProjectId","sourceProjectName","sourceBomId","sourceBomRef","sourceStatusBefore","allocationId","reversalOf"].forEach(key=>{
    if(meta&&meta[key]!=null&&meta[key]!=="") movement[key]=String(meta[key]);
  });
  item.quantity=newQty;
  if(item.fromPack&&item.origQty!=null) item.consumed=Math.max(0,item.origQty-newQty);
  state.movements.push(movement);
  return movement;
}

function openStockMovementModal(id="",type="consume",initialQty=1){
  const items=[...state.inventory]
    .filter(i=>type!=="consume"||i.quantity>0)
    .sort((a,b)=>a.category.localeCompare(b.category,"zh-CN")||a.name.localeCompare(b.name,"zh-CN"));
  const selected=state.inventory.find(i=>i.id===id)||items[0];
  if(!selected){ toast(type==="consume"?"没有可领用的库存":"请先添加元器件"); return; }
  setModal(`
    <div class="modal-head"><h3>${type==="consume"?"领用 / 出库":"补货 / 入库"}</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="movement-type-banner ${type}">
        <strong>${type==="consume"?"从库存扣减":"增加库存数量"}</strong>
        <span>这次操作会写入出入库流水，并自动保存到 data.json</span>
      </div>
      <div class="field"><label>查找元器件</label><div class="movement-item-search"><input id="m_item_search" placeholder="输入名称、型号、封装或位置" oninput="filterMovementItems(this.value)"><span id="m_item_count">${items.length} 项</span></div></div>
      <div class="field"><label>元器件规格</label><select id="m_item" onchange="updateMovementPreview()">${items.map(i=>`<option value="${h(i.id)}" ${i.id===selected.id?"selected":""}>${h(i.category)} · ${h(i.name)}${i.package?" · "+h(i.package):""}${i.location?" · "+h(i.location):""} · 当前 ${i.quantity}${h(i.unit)}</option>`).join("")}</select></div>
      <input type="hidden" id="m_type" value="${type}">
      <div class="field-row">
        <div class="field"><label>${type==="consume"?"领用数量":"入库数量"}</label><input id="m_qty" type="number" min="1" step="1" value="${Math.max(1,Math.round(Number(initialQty)||1))}" oninput="updateMovementPreview()"></div>
        <div class="field"><label>操作后库存</label><div class="movement-preview" id="movementPreview"></div></div>
      </div>
      <div class="field"><label>关联项目（可选）</label><select id="m_project"><option value="">不关联项目</option>${state.projects.map(p=>`<option value="${h(p.id)}">${h(p.name)}</option>`).join("")}</select><small class="field-help">关联后可以在流水中按项目搜索消耗去向</small></div>
      <div class="field"><label>用途 / 备注</label><input id="m_note" placeholder="如：焊接测试板、盘点补录、淘宝补货"></div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="saveStockMovement()">确认${type==="consume"?"领用":"入库"}</button></div>
  `);
  updateMovementPreview();
}

function filterMovementItems(query){
  const select=document.getElementById("m_item"),count=document.getElementById("m_item_count");
  if(!select) return;
  const current=select.value,type=val("m_type"),q=normalizePart(query);
  const items=state.inventory.filter(i=>(type!=="consume"||i.quantity>0)&&(!q||normalizePart(`${i.name} ${i.model} ${i.category} ${i.package} ${i.location}`).includes(q)))
    .sort((a,b)=>a.category.localeCompare(b.category,"zh-CN")||a.name.localeCompare(b.name,"zh-CN"));
  select.innerHTML=items.length?items.map(i=>`<option value="${h(i.id)}">${h(i.category)} · ${h(i.name)}${i.package?" · "+h(i.package):""}${i.location?" · "+h(i.location):""} · 当前 ${i.quantity}${h(i.unit)}</option>`).join(""):'<option value="">没有匹配的库存项</option>';
  if(items.some(i=>i.id===current)) select.value=current;
  if(count) count.textContent=`${items.length} 项`;
  updateMovementPreview();
}

function updateMovementPreview(){
  const item=state.inventory.find(i=>i.id===val("m_item"));
  const el=document.getElementById("movementPreview");
  if(!item||!el) return;
  const qty=Math.max(0,Math.round(Number(val("m_qty"))||0));
  const consume=val("m_type")==="consume";
  const after=consume?item.quantity-qty:item.quantity+qty;
  el.classList.toggle("invalid",after<0);
  el.innerHTML=`<strong>${item.quantity} → ${Math.max(0,after)}</strong><span>${item.unit}${after<0?" · 超出当前库存":""}</span>`;
}

function saveStockMovement(){
  const item=state.inventory.find(i=>i.id===val("m_item"));
  if(!item){toast("请选择元器件");return;}
  const type=val("m_type");
  const qty=Math.max(0,Math.round(Number(val("m_qty"))||0));
  if(!qty){toast("数量必须大于 0");return;}
  if(type==="consume"&&qty>item.quantity){toast(`库存不足，当前只有 ${item.quantity} ${item.unit}`);return;}
  const newQty=type==="consume"?item.quantity-qty:item.quantity+qty;
  const project=state.projects.find(p=>p.id===val("m_project"));
  commitStockChange(item,newQty,type,val("m_note"),project?{sourceProjectId:project.id,sourceProjectName:project.name}:{});
  saveData();closeModal();render();
  toast(`${type==="consume"?"已领用":"已入库"} ${item.name} × ${qty}`);
}

function undoMovement(id){
  const index=state.movements.findIndex(m=>m.id===id);
  if(index<0) return;
  const movement=state.movements[index];
  if(movement.type==="reversal"){toast("冲销记录不能再次撤销");return;}
  if(isMovementReversed(movement)){toast("这笔流水已经撤销");return;}
  if(movement.allocationId&&movement.sourceBomId){
    undoBomAllocationByMovement(movement);
    return;
  }
  const item=state.inventory.find(i=>i.id===movement.itemId);
  if(!item){toast("原库存项已删除，无法撤销");return;}
  const itemMovements=state.movements.filter(m=>m.itemId===movement.itemId);
  if(itemMovements[itemMovements.length-1]?.id!==movement.id){
    toast("这不是该规格的最新流水，请用库存调整修正");return;
  }
  if(Number(item.quantity)!==Number(movement.newQty)){
    toast("该规格后来又有变动，请在库存中手动调整");return;
  }
  commitStockChange(item,movement.previousQty,"reversal",`撤销：${movement.note||movement.itemName}`,{reversalOf:movement.id});
  saveData();render();toast(`已撤销：${movement.itemName}`);
}

function findProjectBom(projectId,bomId){
  const project=state.projects.find(p=>p.id===projectId);
  const bom=project?.bom.find(b=>b.id===bomId);
  return project&&bom?{project,bom}:null;
}
function coverageForBom(projectId,bomId){
  return getBomCoverage().results.find(x=>x.project.id===projectId&&x.bom.id===bomId)||null;
}
function useInventoryForBom(projectId,bomId){
  openBomAllocationModal(projectId,bomId);
}
function openBomAllocationModal(projectId,bomId){
  const pair=findProjectBom(projectId,bomId);if(!pair) return;
  const {project,bom}=pair;
  if(bom.status!=="待购"){toast("只有待购 BOM 项可以从库存领用");return;}
  const coverage=coverageForBom(projectId,bomId);
  if(!coverage||coverage.missingQty>0){
    render();
    toast(coverage?.coveredQty?`库存只有 ${coverage.coveredQty}，仍缺 ${coverage.missingQty}`:"现有库存不足，不能标记为已有");
    return;
  }
  const lines=coverage.allocations.map(x=>`<div class="allocation-line"><span><strong>${h(x.item.name)}</strong><small>${h(x.item.package||x.item.category)}${x.item.location?" · "+h(x.item.location):""}</small></span><b>−${x.quantity} ${h(x.item.unit)}</b></div>`).join("");
  setModal(`
    <div class="modal-head"><div><h3>确认从库存领用</h3><small>${h(project.name)} · ${h(bom.refDes)}</small></div><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="allocation-summary"><strong>${h(bom.name)} × ${coverage.required}</strong><span>将从 ${coverage.allocations.length} 个库存批次扣减，并写入可撤销流水</span></div>
      <div class="allocation-lines">${lines}</div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="confirmBomAllocation(${js(projectId)},${js(bomId)})">确认领用并标记已有</button></div>
  `);
}
function confirmBomAllocation(projectId,bomId){
  const pair=findProjectBom(projectId,bomId);const coverage=coverageForBom(projectId,bomId);
  if(!pair||!coverage||coverage.missingQty>0){closeModal();render();toast("库存已变化，请重新核对");return;}
  const {project,bom}=pair;
  if(bom.status!=="待购"){closeModal();render();return;}
  if(coverage.allocations.some(x=>x.item.quantity<x.quantity)){closeModal();render();toast("库存已变化，请重新核对");return;}
  const allocationId=uid("a"),statusBefore=bom.status;
  const lines=[];
  coverage.allocations.forEach(x=>{
    const movement=commitStockChange(x.item,x.item.quantity-x.quantity,"consume",`BOM ${bom.refDes}`,{
      sourceProjectId:project.id,sourceProjectName:project.name,sourceBomId:bom.id,sourceBomRef:bom.refDes,
      sourceStatusBefore:statusBefore,allocationId
    });
    if(movement) lines.push({itemId:x.item.id,itemName:x.item.name,quantity:x.quantity,movementId:movement.id});
  });
  bom.allocation={id:allocationId,lines,createdAt:new Date().toISOString(),statusBefore};
  bom.status="已有";
  saveData();closeModal();render();toast(`已领用 ${bom.name} × ${coverage.required}，BOM 已标记为已有`);
}
function openReleaseBomAllocationModal(projectId,bomId,nextStatus){
  const pair=findProjectBom(projectId,bomId);if(!pair||!pair.bom.allocation) return;
  const {project,bom}=pair;
  const total=(bom.allocation.lines||[]).reduce((n,line)=>n+(Number(line.quantity)||0),0);
  setModal(`
    <div class="modal-head"><h3>退回已领用库存？</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body"><div class="allocation-summary warn"><strong>${h(bom.refDes)} · ${h(bom.name)}</strong><span>改为“${h(nextStatus)}”会把已领用的 ${total} 件退回库存，并追加冲销流水。</span></div></div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="releaseBomAllocation(${js(projectId)},${js(bomId)},${js(nextStatus)})">退回库存并更新状态</button></div>
  `);
}
function releaseBomAllocation(projectId,bomId,nextStatus="待购",fromUndo=false){
  const pair=findProjectBom(projectId,bomId);if(!pair) return;
  const {project,bom}=pair,allocation=bom.allocation;
  if(!allocation){bom.status=nextStatus;saveData();closeModal();render();return;}
  const lines=Array.isArray(allocation.lines)?allocation.lines:[];
  const resolved=lines.map(line=>({line,item:state.inventory.find(i=>i.id===line.itemId)}));
  if(resolved.some(x=>!x.item)){toast("有关联库存项已被删除，无法自动退回");return;}
  resolved.forEach(({line,item})=>commitStockChange(item,item.quantity+(Number(line.quantity)||0),"reversal",`退回 BOM ${bom.refDes}`,{
    sourceProjectId:project.id,sourceProjectName:project.name,sourceBomId:bom.id,sourceBomRef:bom.refDes,
    allocationId:allocation.id,reversalOf:line.movementId
  }));
  delete bom.allocation;
  bom.status=nextStatus;
  saveData();closeModal();render();toast(fromUndo?"项目领用已撤销，BOM 已恢复":"已退回库存并更新 BOM 状态");
}
function undoBomAllocationByMovement(movement){
  const pair=findProjectBom(movement.sourceProjectId,movement.sourceBomId);
  if(!pair||pair.bom.allocation?.id!==movement.allocationId){toast("关联 BOM 已变化，无法自动撤销");return;}
  releaseBomAllocation(pair.project.id,pair.bom.id,pair.bom.allocation.statusBefore||movement.sourceStatusBefore||"待购",true);
}

function openStocktakeModal(){
  const items=[...state.inventory].sort((a,b)=>a.category.localeCompare(b.category,"zh-CN")||a.name.localeCompare(b.name,"zh-CN"));
  const rows=items.map(i=>`<tr class="stocktake-row" data-search="${h(normalizePart(`${i.category} ${i.name} ${i.model} ${i.package} ${i.location}`))}">
    <td><span class="stocktake-cat" style="--cat:${CAT_COLORS[i.category]||"var(--gray)"}">${h(i.category)}</span></td>
    <td class="model-cell">${h(i.name)}<span class="pkg mono">${h(i.package||i.model||"-")}${i.location?" · "+h(i.location):""}</span></td>
    <td class="num stocktake-old">${i.quantity} ${h(i.unit)}</td>
    <td><input class="stocktake-qty" data-id="${h(i.id)}" data-original="${i.quantity}" type="number" min="0" step="1" value="${i.quantity}" oninput="updateStocktakeCount(this)"></td>
  </tr>`).join("");
  setModal(`
    <div class="modal-head"><div><h3>批量盘点</h3><small>只保存数量发生变化的规格，并逐项写入调整流水</small></div><button class="btn btn-ghost btn-sm" onclick="closeModal()" aria-label="关闭">✕</button></div>
    <div class="stocktake-toolbar"><label class="mini-search"><span>${icon("search")}</span><input id="stocktakeSearch" placeholder="搜索名称、型号、封装或位置" oninput="filterStocktake(this.value)"></label><span id="stocktakeVisible">${items.length} 个规格</span></div>
    <div class="modal-body stocktake-body"><div class="tbl-wrap"><table class="tbl stocktake-table"><thead><tr><th>类别</th><th>规格</th><th class="num">账面数量</th><th>实际数量</th></tr></thead><tbody>${rows}</tbody></table></div></div>
    <div class="modal-foot"><span class="stocktake-changed" id="stocktakeChanged">尚未修改</span><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="saveStocktake()">保存盘点结果</button></div>
  `,"wide");
}
function filterStocktake(query){
  const q=normalizePart(query);let visible=0;
  document.querySelectorAll(".stocktake-row").forEach(row=>{const show=!q||row.dataset.search.includes(q);row.hidden=!show;if(show)visible++;});
  const label=document.getElementById("stocktakeVisible");if(label)label.textContent=`${visible} 个规格`;
}
function updateStocktakeCount(input){
  input.classList.toggle("changed",Math.max(0,Math.round(Number(input.value)||0))!==Number(input.dataset.original));
  const changed=document.querySelectorAll(".stocktake-qty.changed").length;
  const label=document.getElementById("stocktakeChanged");if(label)label.textContent=changed?`已修改 ${changed} 项`:"尚未修改";
}
function saveStocktake(){
  let changed=0;
  document.querySelectorAll(".stocktake-qty").forEach(input=>{
    const item=state.inventory.find(i=>i.id===input.dataset.id);
    const qty=Math.max(0,Math.round(Number(input.value)||0));
    if(item&&qty!==Number(input.dataset.original)){commitStockChange(item,qty,"adjust","批量盘点");changed++;}
  });
  if(!changed){toast("没有数量变化");return;}
  saveData();closeModal();render();toast(`盘点完成，已更新 ${changed} 个规格`);
}

/* ============================================================
 *  Modals — Inventory CRUD
 * ============================================================ */
function openInventoryModal(id){
  const item = id ? state.inventory.find(i=>i.id===id) : {name:"",model:"",category:"芯片/模组",package:"",location:"",quantity:1,unit:"个",unitPrice:0,minStock:0,note:"",tags:["在用"]};
  if(!item) return;
  const tagOptions=["在用","闲置","停产","低库存"];
  const tagCheckboxes=tagOptions.map(t=>`<label style="margin-right:12px;font-size:13px;cursor:pointer"><input type="checkbox" value="${t}" ${(item.tags||[]).includes(t)?"checked":""}> ${t}</label>`).join("");
  const fromPackNote = item.fromPack ? `<div style="background:var(--orange-bg);color:var(--orange);padding:8px 12px;border-radius:7px;font-size:12px;margin-bottom:14px">📦 来自套装「${h(item.fromPack)}」— 修改数量会同步库存，价格按套装均价自动计算</div>` : "";
  setModal(`
    <div class="modal-head"><h3>${id?"编辑元器件":"添加元器件"}</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      ${fromPackNote}
      <div class="field"><label>名称 / 规格 *</label><input id="f_name" value="${h(item.name)}" placeholder="如 10kΩ / 100nF / ESP32-S3"></div>
      <div class="field"><label>型号</label><input id="f_model" value="${h(item.model)}" placeholder="完整型号（可选）"></div>
      <div class="field-row">
        <div class="field"><label>类别</label><select id="f_cat">${CATEGORIES.map(c=>`<option ${item.category===c?"selected":""}>${c}</option>`).join("")}</select></div>
        <div class="field"><label>封装</label><input id="f_pkg" value="${h(item.package||"")}" placeholder="如 0805 / SOT-23"></div>
      </div>
      <div class="field"><label>存放位置</label><input id="f_location" value="${h(item.location||"")}" placeholder="如 A 柜 - 2 层 / 工作台抽屉"><small class="field-help">搜索、筛选和盘点时都会显示这个位置</small></div>
      <div class="field-row">
        <div class="field"><label>数量（剩余）</label><input id="f_qty" type="number" min="0" value="${item.quantity}"></div>
        <div class="field"><label>单位</label><input id="f_unit" value="${h(item.unit)}" placeholder="个/颗/对"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>${item.fromPack?"价格（套装分摊，不可改）":"单价 (¥)"}</label>${item.fromPack?`<input value="${(item.packPrice/(item.packSpecCount*item.origQty)).toFixed(4)}" disabled style="opacity:.6">`:`<input id="f_price" type="number" min="0" step="0.01" value="${item.unitPrice}">`}</div>
        <div class="field"><label>补货线</label><input id="f_min_stock" type="number" min="0" step="1" value="${reorderPoint(item)}"><small class="field-help">库存 ≤ 此数量时提醒补货</small></div>
      </div>
      <div class="field"><label>补货目标</label><input id="f_target_stock" type="number" min="1" step="1" value="${restockTarget(item)}"><small class="field-help">触发提醒时，系统会建议补到这个数量</small></div>
      <div class="field"><label>状态标签</label><div style="padding-top:6px">${tagCheckboxes}</div></div>
      <div class="field"><label>备注</label><textarea id="f_note" placeholder="注意事项、规格说明等">${h(item.note||"")}</textarea></div>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveInventory(${js(id||"")})">保存</button>
    </div>
  `);
}
function saveInventory(id){
  const name=val("f_name").trim(); if(!name){toast("请填写名称");return;}
  const tags=Array.from(document.querySelectorAll('.modal-body input[type=checkbox]:checked')).filter(c=>["在用","闲置","停产","低库存"].includes(c.value)).map(c=>c.value);
  if(!tags.length) tags.push("在用");
  const existing = id ? state.inventory.find(i=>i.id===id) : null;
  const minStock=Math.max(0,parseInt(val("f_min_stock"))||0);
  const targetStock=Math.max(minStock+1,parseInt(val("f_target_stock"))||minStock+1);
  const data={
    name, model:val("f_model").trim()||name, category:val("f_cat"),
    package:val("f_pkg").trim(), location:val("f_location").trim(), quantity:parseInt(val("f_qty"))||0,
    unit:val("f_unit").trim()||"个", minStock, targetStock, note:val("f_note").trim(), tags
  };
  // 套装拆出来的条目：保留来源信息，只更新数量/状态
  if(!(existing&&existing.fromPack)){
    data.unitPrice = parseFloat(val("f_price"))||0;
  }
  const newQty=data.quantity; delete data.quantity;
  if(id){
    Object.assign(existing,data);
    commitStockChange(existing,newQty,"adjust","编辑库存数量");
  }else{
    const item=Object.assign({id:uid("i"),quantity:0},data);
    state.inventory.push(item);
    commitStockChange(item,newQty,"restock","新建库存项");
  }
  saveData(); closeModal(); render(); toast(id?"已更新":"已添加");
}
function deleteInventory(id){
  const item=state.inventory.find(i=>i.id===id); if(!item) return;
  const allocated=state.projects.some(p=>p.bom.some(b=>(b.allocation?.lines||[]).some(line=>line.itemId===id)));
  if(allocated){toast("该库存正在被项目 BOM 领用，请先在项目中退回库存");return;}
  if(!confirm(`删除「${item.name}」？`)) return;
  state.inventory=state.inventory.filter(i=>i.id!==id);
  saveData(); render(); toast("已删除");
}

/* ----------- Project / BOM Modal ----------- */
function openProjectModal(id=""){
  const existing=id?state.projects.find(x=>x.id===id):null;
  if(id&&!existing) return;
  const project=existing||{name:"",description:"",spent:0,estimated:""};
  setModal(`
    <div class="modal-head"><h3>${existing?"编辑项目":"新建项目"}</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="field"><label>项目名称 *</label><input id="p_name" value="${h(project.name)}" placeholder="如 DELL 取电盒"></div>
      <div class="field"><label>描述</label><input id="p_desc" value="${h(project.description||"")}" placeholder="项目简介"></div>
      <div class="field-row">
        <div class="field"><label>已花费 (¥)</label><input id="p_spent" type="number" min="0" step="0.01" value="${Math.max(0,Number(project.spent)||0)}"></div>
        <div class="field"><label>预估总计</label><input id="p_est" value="${h(project.estimated||"")}" placeholder="如 150~200"></div>
      </div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="saveProject(${js(id)})">${existing?"保存":"创建"}</button></div>
  `);
}
function saveProject(id=""){
  const name=val("p_name").trim(); if(!name){toast("请填写项目名称");return;}
  let project=id?state.projects.find(x=>x.id===id):null;
  if(id&&!project) return;
  const data={name,description:val("p_desc").trim(),spent:Math.max(0,parseFloat(val("p_spent"))||0),estimated:val("p_est").trim()};
  if(project){Object.assign(project,data);}
  else{project={id:uid("p"),...data,bom:[]};state.projects.push(project);}
  saveData();closeModal();nav("project",project.id);toast(id?"项目资料已更新":"项目已创建");
}
function deleteProject(id){
  const p=state.projects.find(x=>x.id===id); if(!p) return;
  if(p.bom.some(b=>b.allocation)){toast("项目仍有从库存领用的 BOM，请先退回库存");return;}
  if(!confirm(`删除项目「${p.name}」？此操作不可撤销。`)) return;
  state.projects=state.projects.filter(x=>x.id!==id);
  state.currentProjectId=null; saveData(); nav("overview"); toast("项目已删除");
}
function openBomModal(pid,index=-1){
  const project=state.projects.find(x=>x.id===pid);if(!project) return;
  const existing=index>=0?project.bom[index]:null;
  if(index>=0&&!existing) return;
  if(existing?.allocation){toast("该 BOM 已从库存领用，请先退回库存再编辑");return;}
  const item=existing||{refDes:"",category:"芯片/模组",name:"",model:"",package:"",quantity:1,status:"待购",note:""};
  setModal(`
    <div class="modal-head"><h3>${existing?"编辑 BOM 项":"添加 BOM 项"}</h3><button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="field-row">
        <div class="field"><label>位号 *</label><input id="b_ref" value="${h(item.refDes)}" placeholder="如 R1 / U2"></div>
        <div class="field"><label>类别</label><select id="b_cat">${CATEGORIES.map(c=>`<option ${item.category===c?"selected":""}>${c}</option>`).join("")}</select></div>
      </div>
      <div class="field"><label>名称 / 规格 *</label><input id="b_name" value="${h(item.name)}" placeholder="如 10kΩ"></div>
      <div class="field-row">
        <div class="field"><label>型号</label><input id="b_model" value="${h(item.model||"")}" placeholder="完整型号"></div>
        <div class="field"><label>封装</label><input id="b_pkg" value="${h(item.package||"")}" placeholder="如 0603"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>数量</label><input id="b_qty" type="number" min="0" value="${Math.max(0,Math.round(Number(item.quantity)||0))}"></div>
        <div class="field"><label>状态</label><select id="b_status">${STATUSES.map(s=>`<option ${item.status===s?"selected":""}>${s}</option>`).join("")}</select></div>
      </div>
      <div class="field"><label>备注</label><textarea id="b_note" placeholder="注意事项">${h(item.note||"")}</textarea></div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">取消</button><button class="btn btn-primary" onclick="saveBom(${js(pid)},${index})">${existing?"保存":"添加"}</button></div>
  `);
}
function saveBom(pid,index=-1){
  const ref=val("b_ref").trim(); const name=val("b_name").trim();
  if(!ref||!name){toast("请填写位号和名称");return;}
  const p=state.projects.find(x=>x.id===pid); if(!p) return;
  if(p.bom.some((b,i)=>i!==index&&String(b.refDes||"").trim().toLowerCase()===ref.toLowerCase())){toast("该位号已经存在，请换一个位号");return;}
  const data={refDes:ref,category:val("b_cat"),name,model:val("b_model").trim()||name,package:val("b_pkg").trim(),quantity:Math.max(0,parseInt(val("b_qty"))||0),status:val("b_status"),note:val("b_note").trim()};
  const current=index>=0?p.bom[index]:null;
  if(data.status==="已有"&&current?.status!=="已有"){
    toast("请先保存为待购，再从状态下拉选择“已有”完成库存领用");return;
  }
  if(index>=0){if(!p.bom[index]) return;Object.assign(p.bom[index],data);}
  else p.bom.push({id:uid("b"),...data});
  saveData();closeModal();render();toast(index>=0?"BOM 项已更新":"已添加到 BOM");
}
function deleteBom(pid,index){
  const p=state.projects.find(x=>x.id===pid);const item=p?.bom[index];if(!p||!item) return;
  if(item.allocation){toast("该 BOM 已从库存领用，请先退回库存再删除");return;}
  if(!confirm(`删除 BOM 项「${item.refDes} · ${item.name}」？`)) return;
  p.bom.splice(index,1);saveData();render();toast("BOM 项已删除");
}

/* ============================================================
 *  Modal helpers
 * ============================================================ */
let modalReturnFocus=null;
function setModal(html,size=""){
  const modal=document.getElementById("modal");
  modalReturnFocus=document.activeElement;
  modal.className=`modal${size?" modal-"+size:""}`;
  modal.innerHTML=html;
  const title=modal.querySelector("h3");
  if(title){title.id="modalTitle";modal.setAttribute("aria-labelledby","modalTitle");}
  document.getElementById("modalOverlay").classList.add("show");
  document.body.classList.add("modal-open");
  requestAnimationFrame(()=>(modal.querySelector(".modal-body input:not([disabled]),.modal-body select:not([disabled]),.modal-body textarea:not([disabled])")||modal.querySelector("button"))?.focus());
}
function closeModal(){
  document.getElementById("modalOverlay").classList.remove("show");
  document.body.classList.remove("modal-open");
  if(modalReturnFocus&&document.contains(modalReturnFocus)) modalReturnFocus.focus();
  modalReturnFocus=null;
}
function val(id){ const el=document.getElementById(id); return el?el.value:""; }
document.addEventListener("keydown",e=>{
  if(e.key==="Tab"&&document.getElementById("modalOverlay").classList.contains("show")){
    const focusable=[...document.querySelectorAll("#modal button:not([disabled]),#modal input:not([disabled]),#modal select:not([disabled]),#modal textarea:not([disabled]),#modal [tabindex]:not([tabindex='-1'])")].filter(el=>!el.closest("[hidden]"));
    if(focusable.length){const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
  }
  if(e.key==="Escape"){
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
    '<div class="empty"><div class="ico">⏳</div><div class="ttl">正在从服务器加载数据…</div></div>';
  try{
    await fetchState();
    serverOk = true;
    setSyncStatus("saved");
  }catch(e){
    serverOk = false;
    setSyncStatus("offline");
    // 连不上服务器时回退到内置初始数据，保证页面仍可浏览（此时改动无法保存）
    applyDataState(JSON.parse(JSON.stringify(INITIAL_DATA)),{revision:false});
    toast("⚠️ 无法连接服务器，当前显示内置初始数据，改动不会保存");
  }
  if(!state.currentProjectId && state.projects[0]) state.currentProjectId = state.projects[0].id;
  applyTheme();
  render();
  updateFooter();
})();
