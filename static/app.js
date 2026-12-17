let chosen=null,stocks=[];
const $=id=>document.getElementById(id);
const money=n=>"₹"+Number(n||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
function toast(m){$("toast").textContent=m;$("toast").style.display="block";setTimeout(()=>$("toast").style.display="none",3000)}
async function api(url,options={}){const r=await fetch(url,options);if(!r.ok)throw Error(`Server error: ${r.status}`);return r.json()}

// Approximate Zerodha resident-individual NSE equity delivery/CNC charges.
// Check current tariff and contract-note rounding with Zerodha before relying on estimates.
function charges(buy,sell){
 const turnover=buy+sell, brokerage=0, stt=turnover*.001;
 const txn=turnover*.0000307, sebi=turnover*10/10000000, stamp=buy*.00015;
 const gst=(brokerage+txn+sebi)*.18, dp=sell>0?15.34:0;
 const ipft=turnover*.01/10000000;
 return stt+txn+sebi+stamp+gst+dp+ipft*1.18;
}
function outcome(target,qty,entry){
 const cost=charges(entry*qty,target*qty),gross=(target-entry)*qty,after=gross-cost;
 // Illustrative STCG only: 20% plus 4% cess; excludes surcharge/personal tax factors.
 const tax=Math.max(0,after)*.208;
 return {gross,cost,tax,net:after-tax};
}
function card(s,v){
 const a=outcome(v.t1,v.qty,v.price),b=outcome(v.t2,v.qty,v.price),z=outcome(v.stop,v.qty,v.price);
 const rr1=(v.t1-v.price)/(v.price-v.stop),rr2=(v.t2-v.price)/(v.price-v.stop);
 const rating=s.score>=70?"Stronger":s.score>=50?"Moderate":"Weak";
 const decision=s.score>=60&&v.qty>0?"RESEARCH SETUP — REVIEW BEFORE DECIDING":"WAIT / NO TRADE — score or position size is insufficient";
 return `<article class="card" style="margin-top:14px"><small>TRADE DECISION CARD · PAPER RESEARCH ONLY</small><h3>${s.ticker}</h3><p><b>${decision}</b></p>
 <p>Technical score: <b>${s.score}/100 (${rating})</b><br>Entry reference: <b>${money(v.price)}</b><br>Holding horizon: <b>${v.days} trading days</b></p><hr>
 <h3>Trade levels</h3><p>Entry: <b>${money(v.price)}</b><br>Target 1: <b>${money(v.t1)}</b><br>Target 2: <b>${money(v.t2)}</b><br>Stop-loss reference: <b>${money(v.stop)}</b></p>
 <h3>Position and risk</h3><p>Quantity: <b>${v.qty} shares</b><br>Approx. investment: <b>${money(v.qty*v.price)}</b><br>Planned gross loss at stop: <b>${money(v.risk)}</b><br>Risk/reward Target 1: <b>${rr1.toFixed(2)} : 1</b><br>Risk/reward Target 2: <b>${rr2.toFixed(2)} : 1</b></p>
 <p>${v.qty===0?"Calculated quantity is zero. Do not force a trade by exceeding your risk or allocation limits.":`If the stop executes at the planned level, gross planned loss is ${money(v.risk)} before exit charges. Gaps can cause a larger loss.`}</p><hr>
 <h3>Potential outcome at Target 1</h3><p>Gross profit: <b>${money(a.gross)}</b><br>Estimated charges (Zerodha considered): <b>${money(a.cost)}</b><br>Estimated tax: <b>${money(a.tax)}</b><br><b>Estimated net profit: ${money(a.net)}</b></p>
 <h3>Potential outcome at Target 2</h3><p>Gross profit: <b>${money(b.gross)}</b><br>Estimated charges (Zerodha considered): <b>${money(b.cost)}</b><br>Estimated tax: <b>${money(b.tax)}</b><br><b>Estimated net profit: ${money(b.net)}</b></p>
 <h3>If stop is executed</h3><p>Gross loss: <b>${money(-v.risk)}</b><br>Estimated charges (Zerodha considered): <b>${money(z.cost)}</b><br>Estimated net loss: <b>${money(-v.risk-z.cost)}</b></p>
 <small>Charges calculated using Zerodha's published NSE Equity Delivery (CNC) tariff. Estimate assumes one buy and one sell order for one scrip; DP charge is included on sale. Actual charges and rounding can differ.</small>
 <p><b>Tax assumption:</b> illustrative 20.8% (20% plus 4% cess) on positive post-charge short-term equity gain. Surcharge, exemptions, total income and personal tax circumstances are not modelled. Long-term tax is not estimated. Verify current tax rules.</p><hr>
 <h3>Plain-language exit plan</h3><p>1. Do not enter automatically; review current price, market conditions and company news.<br>2. Decide independently whether the setup suits you.<br>3. Decide whether to exit fully at Target 1 or retain shares for Target 2.<br>4. If stop is reached, follow your risk plan; execution price is not guaranteed.<br>5. If conditions weaken or loss is uncomfortable, wait or avoid.</p>
 <p>${v.qty===1?"With one share, you cannot split the exit between Target 1 and Target 2.":"If scaling out, decide in advance how many shares to sell at Target 1 and retain for Target 2."}</p><button id="save">Save paper prediction</button></article>`;
}
document.querySelectorAll("nav button").forEach(b=>b.addEventListener("click",()=>{
 document.querySelectorAll("nav button,.panel").forEach(x=>x.classList.remove("active"));b.classList.add("active");
 $(b.dataset.tab)?.classList.add("active");if(b.dataset.tab==="history")loadHistory();
}));
$("scanBtn").addEventListener("click",async()=>{
 const b=$("scanBtn");b.disabled=true;$("status").textContent="Scanning stocks...";$("results").innerHTML="";
 try{const symbols=$("symbols").value.trim();if(!symbols)throw Error("Please enter NSE stock symbols.");
 const d=await api("/api/scan?symbols="+encodeURIComponent(symbols));stocks=Array.isArray(d.results)?d.results:[];
 $("status").textContent=`${stocks.length} symbols ranked. ${(d.errors||[]).length} data errors.`;
 if(!stocks.length){$("results").innerHTML="<p>No stocks found. Please try again.</p>";return}
 $("results").innerHTML=stocks.map((s,i)=>`<article class="stock"><div class="stockhead"><span>${i+1}. ${s.ticker}</span><span class="score">${s.score}/100</span></div>
 <div class="metrics"><div><span>Price</span><strong>${money(s.price)}</strong></div><div><span>Upside scenario</span><strong>${money(s.lo)}–${money(s.hi)}</strong></div><div><span>Stop</span><strong>${money(s.stop)}</strong></div></div>
 <p>RSI ${s.rsi} · Volume ${s.vol}×</p><button class="choose" data-i="${i}">Build trade plan</button></article>`).join("");
 }catch(e){$("status").textContent=e.message;console.error(e)}finally{b.disabled=false}
});
$("results").addEventListener("click",e=>{const b=e.target.closest(".choose");if(!b)return;const i=Number(b.dataset.i);if(!Number.isInteger(i)||!stocks[i])return toast("Please scan again.");selectStock(i)});
function selectStock(i){
 chosen=stocks[i];const p=Number(chosen.price),sl=Number(chosen.stop),t1=Number(chosen.lo),t2=Number(chosen.hi);
 const cap=Number($("capital").value),risk=Number($("risk").value),alloc=Number($("alloc").value),days=Number($("horizon").value);
 if(![p,sl,t1,t2].every(Number.isFinite)||p<=0||sl<=0||sl>=p||t1<=p||t2<=t1)return toast("Invalid price, target or stop. Scan again.");
 if(![cap,risk,alloc,days].every(Number.isFinite)||cap<=0||risk<=0||risk>100||alloc<=0||alloc>100)return toast("Enter valid capital, risk and allocation (maximum 100%).");
 const per=p-sl,budget=cap*risk/100,qty=Math.max(0,Math.min(Math.floor(budget/per),Math.floor(cap*alloc/100/p)));
 $("plan").innerHTML=card(chosen,{price:p,stop:sl,t1,t2,qty,days,risk:qty*per});
 $("save").addEventListener("click",savePrediction);$("plan").scrollIntoView({behavior:"smooth",block:"nearest"});
}
async function savePrediction(){
 if(!chosen)return toast("Please select a stock first.");const b=$("save");b.disabled=true;
 try{const d=await api("/api/save",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
 a:chosen,capital:Number($("capital").value),risk:Number($("risk").value),alloc:Number($("alloc").value),horizon:$("horizon").value})});
 toast(`Saved · ${d.qty} shares · ${money(d.investment)}`);loadHistory();
 }catch(e){toast("Unable to save prediction: "+e.message);console.error(e)}finally{b.disabled=false}
}
async function loadHistory(){try{const d=await api("/api/history"),rows=d.rows||[];$("count").textContent=rows.length;
 $("rate").textContent=d.rate==null?"—":Number(d.rate).toFixed(1)+"%";
 $("historyList").innerHTML=rows.map(p=>`<article class="stock"><b>${p.ticker}</b> · ${p.status==="OPEN"?"OPEN":p.outcome}
 <p>Entry ${money(p.entry)} · Target ${money(p.target)}–${money(p.target2)} · Stop ${money(p.stop)}</p><small>${p.created}</small></article>`).join("")||"<p>No predictions saved yet.</p>";
 }catch(e){console.error(e)}}
$("evalBtn").addEventListener("click",async()=>{const b=$("evalBtn");b.disabled=true;try{const d=await api("/api/evaluate",{method:"POST"});toast(`Evaluated ${d.evaluated} predictions`);await loadHistory()}catch(e){toast("Evaluation failed: "+e.message);console.error(e)}finally{b.disabled=false}});
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("/static/sw.js").catch(console.error));
loadHistory();

// Full Nifty 500 scan uses a background job so the browser can display progress.
$('niftyBtn').addEventListener('click',async()=>{
 const b=$('niftyBtn'); b.disabled=true; $('niftyStatus').textContent='Loading official Nifty 500 constituents…'; $('results').innerHTML='';
 try{
  const started=await api('/api/scan/nifty500/start',{method:'POST'}); const id=started.job_id;
  let done=false;
  while(!done){ await new Promise(r=>setTimeout(r,2500)); const st=await api('/api/scan/nifty500/status/'+encodeURIComponent(id));
   $('niftyStatus').textContent=st.message||`Scanned ${st.done||0}/${st.total||500}`;
   if(st.status==='complete'){
    done=true; stocks=st.results||[];
    $('status').textContent=`Nifty 500 scan: ${st.total_scanned} stocks analysed; ${(st.errors||[]).length} data errors. Showing top 20.`;
    $('results').innerHTML=stocks.map((x,i)=>`<article class="stock"><div class="stockhead"><span>${i+1}. ${x.ticker}${i<5?' · TOP 5':''}</span><span class="score">${x.score}/100</span></div><div class="metrics"><div><span>Price</span><strong>${money(x.price)}</strong></div><div><span>Upside scenario</span><strong>${money(x.lo)}–${money(x.hi)}</strong></div><div><span>Stop</span><strong>${money(x.stop)}</strong></div></div><p>RSI ${x.rsi} · Volume ${x.vol}×</p><button class="choose" data-i="${i}">Build trade plan</button></article>`).join('')||'<p>No valid stocks returned. Check data errors.</p>';
    if(st.errors&&st.errors.length) $('niftyStatus').textContent += ` First errors: ${st.errors.slice(0,3).join(' · ')}`;
   } else if(st.status==='failed'){throw Error(st.message||'Nifty 500 scan failed')}
  }
 }catch(e){$('niftyStatus').textContent='Nifty 500 scan failed: '+e.message;toast(e.message)}finally{b.disabled=false}
});

$('exportBtn').addEventListener('click',()=>{window.location.href='/api/export';$('backupStatus').textContent='CSV export requested. Save the newest combined file on your phone.'});
$('importFile').addEventListener('change',async e=>{
 const file=e.target.files&&e.target.files[0]; if(!file)return;
 const fd=new FormData();fd.append('file',file);$('backupStatus').textContent='Importing prediction backup…';
 try{const d=await api('/api/import',{method:'POST',body:fd});$('backupStatus').textContent=d.message;toast(d.message);await loadHistory()}
 catch(err){$('backupStatus').textContent='Import failed: '+err.message;toast('Import failed: '+err.message)}finally{e.target.value=''}
});
