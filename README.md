# Swing Signal Lab PWA

Installable Android-first mobile web app with Flask backend.

## Local test
Python 3.10+: `pip install -r requirements.txt` then `python app.py`; open http://127.0.0.1:5000.

## Deploy
Deploy this folder to a Python host with HTTPS and persistent disk. Start command: `gunicorn app:app`. Keep `data/predictions.db` on persistent storage. Then open the HTTPS URL in Android Chrome > menu > Install app / Add to Home screen.

This is a prototype. It scans only the entered watchlist, uses Yahoo Finance via yfinance, stores paper predictions in SQLite and evaluates them with simplified daily OHLC logic. It does not place orders. The score is a heuristic, not a probability. It cannot guarantee accuracy. Validate with backtesting and paper trading before risking capital.
