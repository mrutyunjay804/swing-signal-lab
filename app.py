from flask import Flask, render_template, request, jsonify, Response
import yfinance as yf, pandas as pd, numpy as np, sqlite3, csv, io, json, requests, threading, uuid, time
from pathlib import Path
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed

app=Flask(__name__)
DB=Path('data/predictions.db'); DB.parent.mkdir(exist_ok=True)
NSE_LIST_URL='https://archives.nseindia.com/content/indices/ind_nifty500list.csv'
NSE_HEADERS={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36','Accept':'text/csv,*/*'}
_jobs={}; _jobs_lock=threading.Lock(); _universe_cache={'symbols':None,'fetched':0}

def db():
 c=sqlite3.connect(DB,timeout=30); c.row_factory=sqlite3.Row
 c.execute('''CREATE TABLE IF NOT EXISTS predictions(id INTEGER PRIMARY KEY AUTOINCREMENT,ticker TEXT,created TEXT,entry REAL,target REAL,target2 REAL,stop REAL,horizon INT,score INT,status TEXT DEFAULT 'OPEN',outcome TEXT,exit REAL)''')
 c.execute('''CREATE TABLE IF NOT EXISTS imported_keys (signature TEXT PRIMARY KEY)''')
 return c

def signature(r):
 return '|'.join(str(r.get(k,'') if isinstance(r,dict) else r[k]) for k in ('ticker','created','entry','target','target2','stop','horizon'))

def get_nifty500():
 now=time.time()
 if _universe_cache['symbols'] and now-_universe_cache['fetched']<86400: return _universe_cache['symbols']
 resp=requests.get(NSE_LIST_URL,headers=NSE_HEADERS,timeout=20); resp.raise_for_status()
 df=pd.read_csv(io.StringIO(resp.text)); col={str(x).strip().lower():x for x in df.columns}
 if 'symbol' not in col: raise ValueError('NSE constituent CSV did not contain a Symbol column')
 syms=[]
 for s in df[col['symbol']].dropna().astype(str).str.strip().str.upper():
  if s and s not in ('DUMMYHEG','NAN') and s not in syms: syms.append(s+'.NS')
 if len(syms)<450: raise ValueError(f'NSE returned only {len(syms)} constituents; refusing to scan an incomplete universe.')
 _universe_cache.update(symbols=syms,fetched=now)
 return syms

def analyze(t):
 d=yf.download(t,period='1y',interval='1d',auto_adjust=True,progress=False,threads=False,timeout=15)
 if d.empty: raise ValueError('No data')
 if isinstance(d.columns,pd.MultiIndex): d.columns=d.columns.get_level_values(0)
 d=d.dropna(subset=['Close']).copy(); c=d['Close']
 if len(c)<60: raise ValueError('Insufficient history')
 sma20=c.rolling(20).mean(); sma50=c.rolling(50).mean(); ema=c.ewm(span=20).mean()
 delta=c.diff(); gain=delta.clip(lower=0).rolling(14).mean(); loss=(-delta.clip(upper=0)).rolling(14).mean()
 rs=gain.iloc[-1]/loss.iloc[-1] if pd.notna(loss.iloc[-1]) and loss.iloc[-1]!=0 else np.nan
 r=100-100/(1+rs) if pd.notna(rs) else (100.0 if loss.iloc[-1]==0 else np.nan)
 vr=d['Volume']/d['Volume'].rolling(20).mean()
 tr=pd.concat([d['High']-d['Low'],(d['High']-c.shift()).abs(),(d['Low']-c.shift()).abs()],axis=1).max(axis=1)
 atr=tr.rolling(14).mean(); p=float(c.iloc[-1]); a=float(atr.iloc[-1]); v=float(vr.iloc[-1])
 if not all(np.isfinite(x) for x in [p,a,r,v]) or a<=0: raise ValueError('Indicators unavailable')
 score=(25 if p>sma20.iloc[-1] else 0)+(20 if sma20.iloc[-1]>sma50.iloc[-1] else 0)+(15 if 50<=r<=68 else 5 if 45<=r<50 else 0)+(15 if v>=1.2 else 7 if v>=1 else 0)+(15 if c.pct_change(20).iloc[-1]>0 else 0)+(10 if p>ema.iloc[-1] else 0)
 return dict(ticker=t,price=round(p,2),score=int(score),rsi=round(float(r),1),vol=round(v,2),lo=round(p+1.5*a,2),hi=round(p+3*a,2),stop=round(p-1.5*a,2))

@app.route('/')
def home(): return render_template('index.html')

@app.get('/api/scan')
def scan():
 syms=request.args.get('symbols','RELIANCE.NS,TCS.NS,HDFCBANK.NS,ICICIBANK.NS,INFY.NS,SBIN.NS,LT.NS')
 out=[]; errors=[]
 for t in dict.fromkeys(x.strip().upper() for x in syms.split(',') if x.strip()):
  try: out.append(analyze(t))
  except Exception as e: errors.append(t+': '+str(e))
 out=sorted(out,key=lambda x:x['score'],reverse=True)
 return jsonify(results=out,errors=errors,total=len(out),top5=[x['ticker'] for x in out[:5]])

def nifty_worker(job_id, symbols):
 with _jobs_lock: _jobs[job_id].update(status='running',total=len(symbols),done=0,message='Scanning official Nifty 500 constituents…')
 out=[]; errors=[]
 with ThreadPoolExecutor(max_workers=8) as pool:
  futures={pool.submit(analyze,t):t for t in symbols}
  for f in as_completed(futures):
   t=futures[f]
   try: out.append(f.result())
   except Exception as e: errors.append(t+': '+str(e)[:120])
   with _jobs_lock:
    j=_jobs[job_id]; j['done']+=1; j['message']=f"Scanned {j['done']} of {j['total']} constituents…"
 out.sort(key=lambda x:x['score'],reverse=True)
 with _jobs_lock:
  _jobs[job_id].update(status='complete',results=out[:20],errors=errors,total_scanned=len(out),message=f"Completed: {len(out)} stocks analysed; {len(errors)} data errors. Showing top 20.",top5=[x['ticker'] for x in out[:5]])

@app.post('/api/scan/nifty500/start')
def start_nifty():
 try: symbols=get_nifty500()
 except Exception as e: return jsonify(error='Could not load the official Nifty 500 list: '+str(e)),502
 jid=str(uuid.uuid4())
 with _jobs_lock: _jobs[jid]={'status':'queued','done':0,'total':len(symbols),'message':'Preparing scan…','results':[],'errors':[]}
 threading.Thread(target=nifty_worker,args=(jid,symbols),daemon=True).start()
 return jsonify(job_id=jid,total=len(symbols))

@app.get('/api/scan/nifty500/status/<job_id>')
def nifty_status(job_id):
 with _jobs_lock: j=_jobs.get(job_id)
 if not j: return jsonify(error='Scan job not found. Start a new scan.'),404
 return jsonify(j)

@app.post('/api/save')
def save():
 b=request.get_json(force=True); a=b['a']; cap=float(b['capital']); risk=float(b['risk']); alloc=float(b['alloc']); h=int(b['horizon'])
 per=max(.01,float(a['price'])-float(a['stop'])); qty=max(0,min(int(cap*risk/100/per),int(cap*alloc/100/float(a['price']))))
 if qty<=0: return jsonify(error='Position quantity is zero. Prediction was not saved.'),400
 created=datetime.now().isoformat(timespec='seconds')
 with db() as c:
  c.execute('INSERT INTO predictions(ticker,created,entry,target,target2,stop,horizon,score) VALUES(?,?,?,?,?,?,?,?)',(a['ticker'],created,a['price'],a['lo'],a['hi'],a['stop'],h,a['score']))
 return jsonify(qty=qty,investment=round(qty*a['price'],2),risk=round(qty*per,2),created=created)

@app.get('/api/history')
def history():
 with db() as c: rows=[dict(x) for x in c.execute('SELECT * FROM predictions ORDER BY created DESC,id DESC')]
 closed=[x for x in rows if x['status']=='CLOSED']; rate=100*sum(x['outcome']=='TARGET_TOUCHED' for x in closed)/len(closed) if closed else None
 return jsonify(rows=rows,rate=rate)

@app.post('/api/evaluate')
def evaluate():
 n=0; errors=[]
 with db() as c:
  rows=c.execute("SELECT * FROM predictions WHERE status='OPEN'").fetchall()
  for r in rows:
   try:
    d=yf.download(r['ticker'],start=r['created'][:10],period='3mo',auto_adjust=True,progress=False,threads=False,timeout=15)
    if isinstance(d.columns,pd.MultiIndex): d.columns=d.columns.get_level_values(0)
    d=d.dropna(subset=['Close']); f=d.iloc[1:int(r['horizon'])+1]
    if len(f)<int(r['horizon']): continue
    stop_hit=float(f['Low'].min())<=r['stop']; target_hit=float(f['High'].max())>=r['target']
    outcome='STOP_HIT' if stop_hit else 'TARGET_TOUCHED' if target_hit else 'NO_TARGET'
    c.execute('UPDATE predictions SET status=?,outcome=?,exit=? WHERE id=?',('CLOSED',outcome,float(f['Close'].iloc[-1]),r['id'])); n+=1
   except Exception as e: errors.append(r['ticker']+': '+str(e)[:100])
 return jsonify(evaluated=n,errors=errors)

EXPORT_FIELDS=['ticker','created','entry','target','target2','stop','horizon','score','status','outcome','exit']
@app.get('/api/export')
def export_predictions():
 with db() as c: rows=c.execute('SELECT ticker,created,entry,target,target2,stop,horizon,score,status,outcome,exit FROM predictions ORDER BY created,id').fetchall()
 buf=io.StringIO(); w=csv.DictWriter(buf,fieldnames=['format_version']+EXPORT_FIELDS); w.writeheader()
 for row in rows: w.writerow({'format_version':'1',**dict(row)})
 stamp=datetime.now().strftime('%Y%m%d_%H%M%S')
 return Response(buf.getvalue(),mimetype='text/csv',headers={'Content-Disposition':f'attachment; filename=swing_signal_predictions_{stamp}.csv'})

@app.post('/api/import')
def import_predictions():
 f=request.files.get('file')
 if not f: return jsonify(error='Choose a CSV backup file first.'),400
 try:
  text_data=f.stream.read().decode('utf-8-sig'); reader=csv.DictReader(io.StringIO(text_data))
  if not reader.fieldnames or not set(EXPORT_FIELDS).issubset(set(reader.fieldnames)): raise ValueError('This is not a Swing Signal Lab prediction backup CSV.')
  added=0; skipped=0
  with db() as c:
   for row in reader:
    ticker=(row.get('ticker') or '').strip().upper(); created=(row.get('created') or '').strip()
    if not ticker or not created: skipped+=1; continue
    try:
     vals=[ticker,created,float(row['entry']),float(row['target']),float(row['target2']),float(row['stop']),int(float(row['horizon'])),int(float(row['score'])),(row.get('status') or 'OPEN').strip().upper(),(row.get('outcome') or '').strip() or None,float(row['exit']) if row.get('exit','').strip() else None]
    except Exception: skipped+=1; continue
    sig='|'.join(str(x) for x in vals[:8])
    exists=c.execute('SELECT 1 FROM predictions WHERE ticker=? AND created=? AND entry=? AND target=? AND target2=? AND stop=? AND horizon=? LIMIT 1',vals[:7]).fetchone()
    if exists: skipped+=1; continue
    c.execute('INSERT INTO predictions(ticker,created,entry,target,target2,stop,horizon,score,status,outcome,exit) VALUES(?,?,?,?,?,?,?,?,?,?,?)',vals); added+=1
  return jsonify(imported=added,skipped=skipped,message=f'Imported {added} predictions; skipped {skipped} duplicates or invalid rows.')
 except Exception as e: return jsonify(error=str(e)),400

if __name__=='__main__': db().close(); app.run(host='0.0.0.0',port=5000)
