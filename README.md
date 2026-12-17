# Swing Signal Lab

Flask PWA for educational NSE swing-trading research.

## Features in this update
- Manual NSE symbol scan plus full Nifty 500 scan from the official NSE constituent CSV (cached in memory for 24 hours).
- Nifty 500 scan runs as a background job; it reports progress and displays the top 20 by the existing heuristic score, with the top 5 highlighted.
- Prediction history CSV export and import. Import skips duplicates so the latest combined backup can safely be imported repeatedly.
- Existing trade decision card and indicative charge/tax display retained.

## Deploy
Replace the project files with the contents of this ZIP, preserving folder paths, then commit to GitHub. Render deploys from the repository.

## Daily backup workflow
1. Open Predictions and tap Export CSV after evaluating eligible predictions.
2. Keep the newest combined CSV on your phone.
3. Next day, import that latest CSV before saving new predictions.
4. Evaluate, then export again.
5. Importing the same file twice is safe; duplicate records are skipped.

## Important limitations
- This is a manual backup workaround, not permanent server-side database storage. Render's ephemeral filesystem can still lose its local SQLite database. Export backups must be kept by the user.
- The Nifty 500 constituents are fetched from NSE's official archive. NSE may block or change the endpoint; in that case the scan reports an error rather than silently using an incomplete list.
- A full 500-stock scan can take several minutes and Yahoo Finance may rate-limit or fail for some symbols. Results show up to 20 successful stocks, sorted by the existing heuristic score. A missing stock is not necessarily a negative signal.
- The score is a rule-based ranking, not a probability of profit and not adaptive machine learning.
- Yahoo Finance data may be delayed, incomplete or adjusted. Verify prices independently.
- Estimated Zerodha charges and the illustrative tax assumption in the frontend are not guaranteed or personal tax advice; verify current tariffs and tax law.
- Paper research only. No broker integration or order placement.
