import { getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const auth = getAuth(getApp()), db = getFirestore(getApp());
const money = p => "£" + (p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 });
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
let stop, stopIds, rows = [], ids = [], year = "";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uk = d => d.split("-").reverse().join("/");

const panel = document.createElement("details");
panel.className = "panel";
panel.hidden = true;
panel.innerHTML = `<summary>Analytics</summary><div></div>`;
document.getElementById("search").before(panel);

function draw() {
  const now = new Date().toLocaleDateString("en-CA");
  const month = now.slice(0, 7);
  const open = rows.filter(r => r.status === "open");
  const due = open.filter(r => r.due.startsWith(month));
  const late = open.filter(r => r.due < now);
  const pays = rows.flatMap(r => r.payments.map(p => ({ ...p, loan: r.loan })));
  const [y, m] = month.split("-").map(Number);
  const months = year
    ? Array.from({ length: 12 }, (_, i) => `${year}-${String(12 - i).padStart(2, "0")}`).filter(k => k <= month)
    : Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
  const years = [...new Set([month, ...rows.map(r => r.start), ...pays.map(p => p.date)].map(d => d.slice(0, 4)))].sort().reverse();

  const data = months.map(k => {
    const made = rows.filter(r => !r.manual && r.start.startsWith(k));
    const p = pays.filter(x => x.date.startsWith(k));
    const redeemed = p.filter(x => x.type === "redeem"), sold = p.filter(x => x.type === "sell");
    return {
      k, loans: made.length, lent: sum(made, r => r.loan),
      interest: sum(p.filter(x => x.type === "extend"), x => x.amount) + sum(redeemed, x => x.amount - x.loan),
      extended: p.filter(x => x.type === "extend").length, redeemed: redeemed.length, sold: sold.length,
      sales: sum(sold, x => x.amount), profit: sum(sold, x => x.amount - x.loan)
    };
  });
  const top = Math.max(1, ...data.map(d => d.interest + d.profit));
  const name = k => new Date(k + "-01").toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const repay = a => money(sum(a, r => r.loan + r.interest));
  const fees = sum(pays.filter(x => x.type === "extend"), x => x.amount);
  const byMonth = [...new Set(open.map(r => r.due.slice(0, 7)))].sort()
    .map(k => `${name(k)}: <b>${repay(open.filter(r => r.due.startsWith(k)))}</b>`).join("<br>");

  const what = { extend: "Extended", redeem: "Redeemed", sell: "Sold", stock: "Sent to stock" };
  const activity = rows.flatMap(r => r.payments.map(p => ({ ...p, r })))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 100)
    .map(a => `<p><b>${what[a.type]}</b> by ${esc(a.by || "not recorded")}, ${uk(a.date)}<br>
      ${esc(a.r.name)}, ${esc(a.r.item)} (${a.r.id.slice(0, 6)}), ${money(a.amount)}</p>`).join("");
  const idList = ids.map(i => {
    const r = rows.find(x => x.phone.replace(/\D/g, "") === i.id);
    return `<p><b>${esc(r?.name || "Unknown")}</b>, ${esc(r?.phone || i.id)}<br>
      ${esc(i.type)} ending ${esc(i.last4)}, checked by ${esc(i.by)} ${i.at ? i.at.toDate().toLocaleDateString("en-GB") : ""}</p>`;
  }).join("");

  panel.querySelector("div").innerHTML = `
    <h3>Total amount due</h3>
    <p>${open.length} open loans, <b>${repay(open)}</b><br>
      ${money(sum(open, r => r.loan))} lent + ${money(sum(open, r => r.interest))} interest</p>
    <p>Extension fees collected: <b>${money(fees)}</b></p>
    <h3>Due by month</h3>
    <p>${byMonth || "Nothing due."}</p>
    <h3>Due this month</h3>
    <p>${due.length} loans, <b>${money(sum(due, r => r.loan + r.interest))}</b> repayable<br>
      ${money(sum(due, r => r.loan))} loan money, ${money(sum(due, r => r.interest))} interest</p>
    <h3>Overdue now</h3>
    <p>${late.length} loans, ${money(sum(late, r => r.loan + r.interest))}</p>
    <h3>Monthly figures</h3>
    <label>Show <select id="year"><option value="">Last 12 months</option>
      ${years.map(v => `<option ${v === year ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <p>Total earned: <b>${money(sum(data, d => d.interest + d.profit))}</b>, lent: <b>${money(sum(data, d => d.lent))}</b></p>
    ${data.map((d, i) => `<details ${i ? "" : "open"}><summary>${name(d.k)}: ${money(d.interest + d.profit)} earned</summary>
      <div style="height:8px;background:var(--brand);width:${Math.max(0, (d.interest + d.profit) / top * 100)}%"></div>
      <p>New loans: ${d.loans} (${money(d.lent)} lent)<br>
      Interest received: ${money(d.interest)}<br>
      Extended: ${d.extended}, redeemed: ${d.redeemed}, sold: ${d.sold}<br>
      Sales: ${money(d.sales)} (${money(d.profit)} over loan amount)</p></details>`).join("")}
    <details><summary>Who extended, redeemed and sold (latest 100)</summary>${activity || "<p>Nothing yet.</p>"}</details>
    <details><summary>Customer ID records (${ids.length})</summary>${idList || "<p>None yet.</p>"}</details>`;
}

panel.addEventListener("change", e => {
  if (e.target.id === "year") { year = e.target.value; draw(); }
});

onAuthStateChanged(auth, async user => {
  stop?.();
  stopIds?.();
  rows = [];
  ids = [];
  panel.hidden = true;
  panel.querySelector("div").innerHTML = "";
  if (!user) return;
  const me = await getDoc(doc(db, "staff", user.uid)).catch(() => null);
  if (auth.currentUser !== user || me?.data()?.role !== "owner") return;
  panel.hidden = false;
  if ([...document.querySelectorAll("#app > button")].some(b => b.textContent.startsWith("Download backup")) && Date.now() - Number(localStorage.getItem("lastBackup") || 0) > 864e5) {
    const due = document.createElement("button");
    due.className = "main";
    due.textContent = "Daily backup due: tap to download";
    due.onclick = () => {
      [...document.querySelectorAll("#app > button")].find(b => b.textContent.startsWith("Download backup"))?.click();
      localStorage.setItem("lastBackup", Date.now());
      due.remove();
    };
    document.getElementById("totals").after(due);
  }
  stop = onSnapshot(collection(db, "buybacks"), s => { rows = s.docs.map(d => ({ id: d.id, ...d.data() })); draw(); });
  stopIds = onSnapshot(collection(db, "customerids"), s => { ids = s.docs.map(d => ({ id: d.id, ...d.data() })); draw(); });
});
