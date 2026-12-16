from flask import Flask, render_template, request, jsonify
import yfinance as yf, pandas as pd, numpy as np, sqlite3, json
from pathlib import Path
from datetime import datetime
app=Flask(__name__)
DB=Path("data/predictions.db"); DB.parent.mkdir(exist_ok=True)
def db():
 c=sqlite3.connect(DB); c.row_factory=sqlite3.Row
 c.execute("""CREATE TABLE IF NOT EXISTS predictions(id INTEGER PRIMARY KEY, ticker TEXT, created TEXT, entry REAL, target REAL, target2 REAL, stop REAL, horizon INT, score INT, status TEXT DEFAULT 'OPEN', outcome TEXT, exit REAL)""")
 return c
def analyze(t):
 d=yf.download(t,period="1y",interval="1d",auto_adjust=True,progress=False)
 if d.empty: raise ValueError("No data")
 if isinstance(d.columns,pd.MultiIndex): d.columns=d.columns.get_level_values(0)
 d=d.dropna(subset=["Close"]).copy(); c=d.Close
 sma20=c.rolling(20).mean(); sma50=c.rolling(50).mean(); ema=c.ewm(span=20).mean()
 delta=c.diff(); gain=delta.clip(lower=0).rolling(14).mean(); loss=(-delta.clip(upper=0)).rolling(14).mean()
 rsi=100-100/(1+gain/loss.replace(0,np.nan))
 vr=d.Volume/d.Volume.rolling(20).mean()
 tr=pd.concat([d.High-d.Low,(d.High-c.shift()).abs(),(d.Low-c.shift()).abs()],axis=1).max(axis=1)
 atr=tr.rolling(14).mean()
 p=float(c.iloc[-1]); a=float(atr.iloc[-1]); r=float(rsi.iloc[-1]); v=float(vr.iloc[-1])
 score=(25 if p>sma20.iloc[-1] else 0)+(20 if sma20.iloc[-1]>sma50.iloc[-1] else 0)+(15 if 50<=r<=68 else 5 if 45<=r<50 else 0)+(15 if v>=1.2 else 7 if v>=1 else 0)+(15 if c.pct_change(20).iloc[-1]>0 else 0)+(10 if p>ema.iloc[-1] else 0)
 return dict(ticker=t,price=p,score=int(score),rsi=round(r,1),vol=round(v,2),lo=round(p+1.5*a,2),hi=round(p+3*a,2),stop=round(p-1.5*a,2))
@app.route("/")
def home(): return render_template("index.html")
@app.get("/api/scan")
def scan():
 syms=request.args.get("symbols","RELIANCE.NS,TCS.NS,HDFCBANK.NS,ICICIBANK.NS,INFY.NS,SBIN.NS,LT.NS")
 out=[]; errors=[]
 for t in dict.fromkeys(x.strip().upper() for x in syms.split(",") if x.strip()) :
  try: out.append(analyze(t))
  except Exception as e: errors.append(t+": "+str(e))
 return jsonify(results=sorted(out,key=lambda x:x["score"],reverse=True),errors=errors)
@app.post("/api/save")
def save():
 b=request.get_json(); a=b["a"]; cap=float(b["capital"]); risk=float(b["risk"]); alloc=float(b["alloc"]); h=int(b["horizon"])
 per=max(.01,a["price"]-a["stop"]); qty=max(0,min(int(cap*risk/100/per),int(cap*alloc/100/a["price"])))
 with db() as c: c.execute("INSERT INTO predictions(ticker,created,entry,target,target2,stop,horizon,score) VALUES(?,?,?,?,?,?,?,?)",(a["ticker"],datetime.now().isoformat(),a["price"],a["lo"],a["hi"],a["stop"],h,a["score"]))
 return jsonify(qty=qty,investment=round(qty*a["price"],2),risk=round(qty*per,2))
@app.get("/api/history")
def history():
 with db() as c: rows=[dict(x) for x in c.execute("SELECT * FROM predictions ORDER BY id DESC LIMIT 250")]
 closed=[x for x in rows if x["status"]=="CLOSED"]
 rate=100*sum(x["outcome"]=="TARGET_TOUCHED" for x in closed)/len(closed) if closed else None
 return jsonify(rows=rows,rate=rate)
@app.post("/api/evaluate")
def evaluate():
 n=0
 with db() as c:
  for r in c.execute("SELECT * FROM predictions WHERE status='OPEN'").fetchall():
   try:
    d=yf.download(r["ticker"],start=r["created"][:10],period="2mo",auto_adjust=True,progress=False)
    if isinstance(d.columns,pd.MultiIndex): d.columns=d.columns.get_level_values(0)
    d=d.dropna(subset=["Close"]); f=d.iloc[1:int(r["horizon"])+1]
    if len(f)<int(r["horizon"]): continue
    outcome="STOP_HIT" if float(f.Low.min())<=r["stop"] else "TARGET_TOUCHED" if float(f.High.max())>=r["target"] else "NO_TARGET"
    c.execute("UPDATE predictions SET status='CLOSED',outcome=?,exit=? WHERE id=?",(outcome,float(f.Close.iloc[-1]),r["id"])); n+=1
   except Exception: pass
 return jsonify(evaluated=n)
if __name__=="__main__": db().close(); app.run(host="0.0.0.0",port=5000)
