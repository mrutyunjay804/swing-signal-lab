let chosen = null;
let stocks = [];

const $ = id => document.getElementById(id);

const money = n =>
"₹" + Number(n).toLocaleString("en-IN", {
maximumFractionDigits: 2
});

function toast(message) {
$("toast").textContent = message;
$("toast").style.display = "block";

setTimeout(() => {
    $("toast").style.display = "none";
}, 3000);

}

async function api(url, options = {}) {
const response = await fetch(url, options);

if (!response.ok) {
    throw new Error(`Server error: ${response.status}`);
}

return response.json();

}

// Navigation
document.querySelectorAll("nav button").forEach(button => {
button.addEventListener("click", () => {
document.querySelectorAll("nav button, .panel")
.forEach(element => element.classList.remove("active"));

    button.classList.add("active");

    const panel = $(button.dataset.tab);

    if (panel) {
        panel.classList.add("active");
    }

    if (button.dataset.tab === "history") {
        loadHistory();
    }
});

});

// Scan stocks
$("scanBtn").addEventListener("click", async () => {
const button = $("scanBtn");

button.disabled = true;
$("status").textContent = "Scanning stocks...";
$("results").innerHTML = "";

try {
    const symbols = $("symbols").value.trim();

    if (!symbols) {
        throw new Error("Please enter NSE stock symbols.");
    }

    const data = await api(
        "/api/scan?symbols=" + encodeURIComponent(symbols)
    );

    stocks = Array.isArray(data.results) ? data.results : [];

    $("status").textContent =
        `${stocks.length} symbols ranked. ${(data.errors || []).length} data errors.`;

    if (stocks.length === 0) {
        $("results").innerHTML =
            "<p>No stocks found. Please try again.</p>";
        return;
    }

    $("results").innerHTML = stocks.map((stock, index) => `
        <article class="stock">

            <div class="stockhead">
                <span>${index + 1}. ${stock.ticker}</span>
                <span class="score">${stock.score}/100</span>
            </div>

            <div class="metrics">

                <div>
                    <span>Price</span>
                    <strong>${money(stock.price)}</strong>
                </div>

                <div>
                    <span>Upside scenario</span>
                    <strong>${money(stock.lo)}–${money(stock.hi)}</strong>
                </div>

                <div>
                    <span>Stop</span>
                    <strong>${money(stock.stop)}</strong>
                </div>

            </div>

            <p>RSI ${stock.rsi} · Volume ${stock.vol}×</p>

            <button class="choose" data-i="${index}">
                Build trade plan
            </button>

        </article>
    `).join("");

} catch (error) {
    $("status").textContent = error.message;
    console.error("Scan error:", error);
} finally {
    button.disabled = false;
}

});

// Event delegation for Build trade plan buttons
$("results").addEventListener("click", event => {
const button = event.target.closest(".choose");

if (!button) return;

const index = Number(button.dataset.i);

if (!Number.isInteger(index) || !stocks[index]) {
    toast("Unable to select this stock. Please scan again.");
    return;
}

selectStock(index);

});

// Build trade plan
function selectStock(index) {
chosen = stocks[index];

const price = Number(chosen.price);
const stop = Number(chosen.stop);

const capital = Number($("capital").value);
const risk = Number($("risk").value);
const allocation = Number($("alloc").value);

if (
    !Number.isFinite(price) ||
    !Number.isFinite(stop) ||
    price <= 0 ||
    stop <= 0 ||
    stop >= price
) {
    toast("Invalid stock price or stop. Please scan again.");
    return;
}

if (
    !Number.isFinite(capital) ||
    !Number.isFinite(risk) ||
    !Number.isFinite(allocation) ||
    capital <= 0 ||
    risk <= 0 ||
    allocation <= 0
) {
    toast("Please enter valid capital, risk and allocation values.");
    return;
}

const riskPerShare = price - stop;

const riskBudget = capital * risk / 100;
const allocationBudget = capital * allocation / 100;

const quantity = Math.max(
    0,
    Math.min(
        Math.floor(riskBudget / riskPerShare),
        Math.floor(allocationBudget / price)
    )
);

const investment = quantity * price;
const plannedRisk = quantity * riskPerShare;

$("plan").innerHTML = `
    <h3>${chosen.ticker}</h3>

    <p>
        Entry price: <b>${money(price)}</b><br>
        Stop reference: <b>${money(stop)}</b><br>
        Quantity: <b>${quantity} shares</b><br>
        Approx investment: <b>${money(investment)}</b><br>
        Planned stop risk: <b>${money(plannedRisk)}</b>
    </p>

    <button id="save">Save paper prediction</button>
`;

$("save").addEventListener("click", savePrediction);

$("plan").scrollIntoView({
    behavior: "smooth",
    block: "nearest"
});

}

// Save paper prediction
async function savePrediction() {
if (!chosen) {
toast("Please select a stock first.");
return;
}

const button = $("save");
button.disabled = true;

try {
    const capital = Number($("capital").value);
    const risk = Number($("risk").value);
    const allocation = Number($("alloc").value);

    const data = await api("/api/save", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            a: chosen,
            capital: capital,
            risk: risk,
            alloc: allocation,
            horizon: $("horizon").value
        })
    });

    toast(
        `Saved · ${data.qty} shares · ${money(data.investment)}`
    );

    loadHistory();

} catch (error) {
    toast("Unable to save prediction: " + error.message);
    console.error("Save error:", error);
} finally {
    button.disabled = false;
}

}

// Load prediction history
async function loadHistory() {
try {
const data = await api("/api/history");

    const rows = data.rows || [];

    $("count").textContent = rows.length;

    $("rate").textContent =
        data.rate === null || data.rate === undefined
            ? "—"
            : Number(data.rate).toFixed(1) + "%";

    $("historyList").innerHTML = rows.map(prediction => `
        <article class="stock">

            <b>${prediction.ticker}</b>
            · ${prediction.status === "OPEN"
                ? "OPEN"
                : prediction.outcome}

            <p>
                Entry ${money(prediction.entry)}
                · Target ${money(prediction.target)}–${money(prediction.target2)}
                · Stop ${money(prediction.stop)}
            </p>

            <small>${prediction.created}</small>

        </article>
    `).join("") || "<p>No predictions saved yet.</p>";

} catch (error) {
    console.error("History error:", error);
}

}

// Evaluate predictions
$("evalBtn").addEventListener("click", async () => {
const button = $("evalBtn");
button.disabled = true;

try {
    const data = await api("/api/evaluate", {
        method: "POST"
    });

    toast(`Evaluated ${data.evaluated} predictions`);

    await loadHistory();

} catch (error) {
    toast("Evaluation failed: " + error.message);
    console.error("Evaluation error:", error);
} finally {
    button.disabled = false;
}

});

// Service worker
if ("serviceWorker" in navigator) {
window.addEventListener("load", () => {
navigator.serviceWorker.register("/static/sw.js")
.catch(error => console.error("Service worker error:", error));
});
}

// Initial load
loadHistory();
