/* 01-core.js — 产品身份、类别常量、通用工具、内置初始数据（加载顺序即文件名序号；全局命名空间，无构建） */
/* ============================================================
 *  Initial Data — 从 4 个 markdown 文件一次性提取
 * ============================================================ */
const CATEGORIES = ["芯片/模组","电阻","电容","电感","半导体","连接器","显示屏/模块","结构件","电源"];
/* 类别配色：统一映射到 style.css 的 --cat-* 变量。
   浅色 / 深色主题各自定义取值，深色下用降饱和变体避免过曝；
   切换主题无需重渲染（纯 CSS 变量解析）。 */
const CAT_VAR = {"芯片/模组":"--cat-ic","电阻":"--cat-resistor","电容":"--cat-cap","电感":"--cat-inductor","半导体":"--cat-semi","连接器":"--cat-conn","显示屏/模块":"--cat-display","结构件":"--cat-mech","电源":"--cat-power"};
function catColor(c){ return `var(${CAT_VAR[c]||"--cat-mech"})`; }

/* 数据中实际出现过的类别：内置顺序优先，非内置类别排在其后。
   渲染时按此遍历，避免外部导入 / 手工编辑产生的非内置类别条目在页面上“隐身”
   （总数统计得到、列表里却找不到）。 */
function categoriesInUse(items){
  const present=new Set();
  (items||[]).forEach(x=>{ if(x&&x.category) present.add(x.category); });
  const known=CATEGORIES.filter(c=>present.has(c));
  const extra=Array.from(present).filter(c=>!CATEGORIES.includes(c)).sort((a,b)=>String(a).localeCompare(String(b),"zh-CN"));
  return known.concat(extra);
}

/* 类别下拉选项。把当前值一并列出，避免编辑外部导入的非内置类别条目时
   下拉框回落到第一项、保存后静默改写类别。 */
function catOptions(cur){
  const list=CATEGORIES.includes(cur)?CATEGORIES:CATEGORIES.concat(cur?[cur]:[]);
  return list.map(c=>`<option ${cur===c?"selected":""}>${h(c)}</option>`).join("");
}
const STATUSES = ["已购","已有","待购","排除"];
const STATUS_BADGE = {"已购":"badge-green","已有":"badge-blue","待购":"badge-orange","排除":"badge-gray","停产":"badge-red","闲置":"badge-purple"};
const STATUS_SEL = {"已购":"s-done","已有":"s-have","待购":"s-pending","排除":"s-excluded"};   // 下拉框配色
const STATUS_ROW = {"已购":"row-done","已有":"row-have","待购":"row-pending","排除":"row-excluded"}; // 整行色条

/* 产品身份：标品 / 宣传场景只需改这里。
   home 填仓库或官网地址后，设置页「关于」会出现入口按钮；留空则不显示。 */
const PRODUCT={name:"BOT_list",tagline:"元器件工作台",version:"1.0.0",home:"https://github.com/LceAn/BOT_list"};

/* Lightweight icon helper. Icons live in the SVG sprite in index.html. */
function icon(name, cls=""){
  return `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function uid(p="id"){return p+"_"+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function h(value){
  return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}
function js(value){return h(JSON.stringify(String(value??"")));}
/* 在已转义的文本中高亮命中的关键词。
   先把关键词一并转义再做一次性匹配替换，避免二次替换误伤刚插入的 <mark> 标签，
   同时对正则元字符做转义（用户可能搜索 0Ω、10k* 之类）。 */
function highlight(text, tokens){
  const escaped=h(text);
  const list=(tokens||[]).filter(Boolean).map(t=>h(t)).filter(Boolean);
  if(!list.length) return escaped;
  const pattern=list.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|");
  try{
    return escaped.replace(new RegExp("("+pattern+")","gi"), '<mark class="hl">$1</mark>');
  }catch(e){ return escaped; }
}
function readUiPrefs(){
  try{return JSON.parse(localStorage.getItem("botlist_ui")||"{}");}catch(e){return {};}
}
function persistUiPrefs(){
  try{localStorage.setItem("botlist_ui",JSON.stringify({
    invView:state.invView,
    activityDays:state.activityDays,
    openPacks:Array.from(state.openPacks||[]),
    alertsEnabled:state.settings.alertsEnabled,
    categoryDefaults:state.settings.categoryDefaults,
  }));}catch(e){}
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
