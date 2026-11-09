/* 03-calc.js — 库存与 BOM 计算：价值、补货线、覆盖分配、趋势（加载顺序即文件名序号；全局命名空间，无构建） */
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
// 补货线：优先级 = 条目单独设置 > 所属类别的默认值（设置页配置）> 内置兜底
// 内置兜底：成套耗材默认保留 5 件安全库存；普通散件默认仅在用完时提醒。
const LOW_THRESHOLD = 5;
/* 读取某个类别的默认补货线设置（设置中心 → 补货与预警） */
function categoryDefault(cat){
  const d=(state.settings&&state.settings.categoryDefaults)||{};
  const v=d[cat];
  return v&&typeof v==="object"?v:null;
}
function reorderPoint(i){
  const raw=i.minStock;
  if(raw!==undefined&&raw!==null&&raw!==""){
    const n=Number(raw);
    if(Number.isFinite(n)&&n>=0) return n;
  }
  const def=categoryDefault(i.category);
  if(def&&Number.isFinite(def.min)) return Math.max(0,Math.round(def.min));
  const tags=Array.isArray(i.tags)?i.tags:[];
  return i.fromPack||tags.includes("低库存")?LOW_THRESHOLD:0;
}
function restockTarget(i){
  const raw=i.targetStock;
  if(raw!==undefined&&raw!==null&&raw!==""){
    const explicit=Number(raw);
    if(Number.isFinite(explicit)&&explicit>reorderPoint(i)) return Math.round(explicit);
  }
  const def=categoryDefault(i.category);
  if(def&&Number.isFinite(def.target)&&def.target>reorderPoint(i)) return Math.round(def.target);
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
  // 归档（孤儿）流水不参与消耗统计：其指向的规格已不存在，计入只会污染口径
  return state.movements.filter(m=>movementTime(m)>=cutoff&&m.type!=="reversal"&&!m.orphaned&&!reversedIds.has(m.id)&&(!type||m.type===type));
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
