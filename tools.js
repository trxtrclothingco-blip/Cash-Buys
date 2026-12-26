import { getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, onSnapshot, updateDoc, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Change these to the shop's real details
const SHOP = { name: "Cash Buys", address: "SHOP ADDRESS", phone: "SHOP PHONE" };

const auth = getAuth(getApp()), db = getFirestore(getApp());
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = p => "£" + (p / 100).toFixed(2);
const nice = d => d.split("-").reverse().join("/");
const today = () => new Date().toLocaleDateString("en-CA");
const digits = s => String(s).replace(/\D/g, "");
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
let rows = [], stop, owner = false;

const el = (tag, html, cls = "") => { const e = document.createElement(tag); e.innerHTML = html; e.className = cls; return e; };
const banner = el("div", "");
const day = el("details", "<summary>Today's totals</summary><div></div>", "panel");
const data = el("details", `<summary>Excel export and import</summary>
  <p><button id="export">Download backup</button> <button id="template">Blank import sheet</button></p>
  <label>Import a CSV file <input id="import" type="file" accept=".csv"></label>`, "panel");
data.hidden = true;
$("totals").after(banner, day);
$("app").append(data);
const sheet = el("div", ""); sheet.id = "print"; document.body.append(sheet);
document.head.insertAdjacentHTML("beforeend", `<style>#print{display:none}@page{size:A4;margin:15mm}
@media print{body>*{display:none!important}body{background:#fff;color:#000}#print{display:block!important;font-size:13px}}</style>`);

// Alerts and end of day
function summary() {
  const open = rows.filter(r => r.status === "open");
  const left = r => (Date.parse(r.due) - Date.parse(today())) / 864e5;
  const late = open.filter(r => left(r) < 0).length, soon = open.filter(r => left(r) >= 0 && left(r) <= 7).length;
  banner.innerHTML = (late ? `<button data-go="Overdue" style="color:var(--late)">${late} overdue</button> ` : "") +
    (soon ? `<button data-go="Due soon" style="color:var(--soon)">${soon} due this week</button>` : "");
  const pays = rows.flatMap(r => r.payments).filter(p => p.date === today());
  const total = t => sum(pays.filter(p => p.type === t), p => p.amount);
  const lent = sum(rows.filter(r => !r.manual && r.start === today()), r => r.loan);
  const taken = total("extend") + total("redeem") + total("sell");
  day.querySelector("div").innerHTML = `<p>Lent out: <b>${money(lent)}</b><br>Extension fees: ${money(total("extend"))}<br>
    Redeemed: ${money(total("redeem"))}<br>Sales: ${money(total("sell"))}<br>Taken in: <b>${money(taken)}</b><br>Net: ${money(taken - lent)}</p>`;
}
banner.onclick = e => {
  if (!e.target.dataset.go) return;
  $("buybacks") && ($("buybacks").open = true);
  document.querySelector(`[data-tab="${e.target.dataset.go}"]`)?.click();
};

// Printing
const print = html => { sheet.innerHTML = `<h2>${esc(SHOP.name)}</h2><p>${esc(SHOP.address)}, ${esc(SHOP.phone)}</p>` + html; window.print(); };
const sign = t => `<p style="margin-top:28px">${t}: ______________________________</p>`;
const actions = {
  form: r => print(`<h3>Sale and buy-back agreement, ticket ${r.id.slice(0, 6)}</h3>
    <p>Seller: ${esc(r.name)}<br>Address: ${esc(r.address)}<br>Phone: ${esc(r.phone)}</p>
    <p>Item: ${esc(r.item)}</p>
    <p>Price paid to seller: <b>${money(r.loan)}</b> on ${nice(r.start)}<br>Buy-back price: <b>${money(r.loan + r.interest)}</b> by <b>${nice(r.due)}</b></p>
    <p>The date can be moved by 30 days by paying ${money(r.interest)} on or before it. This fee does not reduce the buy-back price. If the item is not bought back or extended in time, ${esc(SHOP.name)} may sell it.</p>
    <p>I confirm I am 18 or over, I own this item, it is not stolen and no finance is owed on it.</p>
    ${sign("Seller signature")}${sign("Date")}${sign("Staff signature")}${sign("ID seen")}`),
  receipt: r => {
    const p = r.payments.at(-1);
    if (!p) return alert("No payments on this ticket yet.");
    const what = { extend: "Extension fee", redeem: "Item bought back", sell: "Item sold", stock: "Moved to stock" }[p.type];
    print(`<h3>Receipt, ticket ${r.id.slice(0, 6)}</h3><p>${esc(r.item)}</p><p>${what}: <b>${money(p.amount)}</b> on ${nice(p.date)}</p>`);
  },
  label: r => print(`<h1>${esc(r.item)}</h1><h1>${r.price ? money(r.price) : "£______"}</h1><p>Ref ${r.id.slice(0, 6)}</p>`),
  price: async r => {
    const v = Math.round(Number(prompt("Asking price £", r.price ? r.price / 100 : "")) * 100);
    if (v > 0) await updateDoc(doc(db, "buybacks", r.id), { price: v });
  },
  whatsapp: r => {
    const n = digits(r.phone).replace(/^0/, "").replace(/^(?=7\d{9}$)/, "44");
    location.href = `https://wa.me/${n}?text=` + encodeURIComponent(
      `Hi ${r.name}, your ${r.item} is due on ${nice(r.due)}. Buy back for ${money(r.loan + r.interest)} or extend for ${money(r.interest)}. ${SHOP.name}`);
  }
};

// Extra buttons and customer summary on the list
function decorate() {
  for (const li of $("list").children) {
    const head = li.querySelector("[data-new]");
    if (head && !li.querySelector(".sum")) {
      const mine = rows.filter(r => !r.manual && digits(r.phone) === head.dataset.new);
      li.append(el("p", `Total borrowed ${money(sum(mine, r => r.loan))}, extended ${mine.flatMap(r => r.payments).filter(p => p.type === "extend").length} time(s), ${mine.filter(r => r.status === "stock" || r.status === "sold").length} not redeemed`, "sum"));
    }
    const t = [...li.textContent.matchAll(/\(ticket (\w{6})\)/g)].pop();
    const r = t && rows.find(v => v.id.startsWith(t[1]));
    if (!r || li.querySelector("[data-x]")) continue;
    const b = (x, label) => `<button data-x="${x}" data-t="${t[1]}">${label}</button>`;
    li.insertAdjacentHTML("beforeend", "<div>" +
      (r.manual ? "" : b("form", "Print form") + b("receipt", "Receipt")) +
      (r.status === "open" ? b("whatsapp", "WhatsApp") : "") +
      (r.status === "stock" ? b("label", "Label") + (owner ? b("price", r.price ? "Price " + money(r.price) : "Set price") : "") : "") + "</div>");
  }
}
new MutationObserver(decorate).observe($("list"), { childList: true });
$("list").addEventListener("click", async e => {
  const { x, t } = e.target.dataset;
  const r = x && rows.find(v => v.id.startsWith(t));
  if (r) try { await actions[x](r); } catch { alert("That did not work."); }
});

// Serial / IMEI warning
const warn = el("p", ""); warn.style.color = "var(--late)";
$("add").item.closest("label").after(warn);
$("add").item.addEventListener("input", e => {
  const codes = s => (s.toUpperCase().match(/[A-Z0-9]{6,}/g) || []).filter(w => /\d{4}/.test(w));
  const typed = codes(e.target.value);
  const hit = rows.find(r => codes(r.item).some(c => typed.includes(c)));
  warn.textContent = hit ? `Seen before: ${hit.item}, ${hit.name}, ${nice(hit.start)} (${hit.status})` : "";
});

// Excel export and import
const HEAD = ["Name", "Phone", "Email", "Address", "Item", "Loan", "Interest", "Taken", "Due", "Status"];
const save = (name, table) => {
  const cell = v => { v = String(v ?? ""); if (/^[=+\-@0]/.test(v)) v = "\t" + v; return `"${v.replace(/"/g, '""')}"`; };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + table.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  a.download = name;
  a.click();
};
$("export").onclick = () => save(`cash-buys-${today()}.csv`, [HEAD, ...rows.map(r =>
  [r.name, r.phone, r.email, r.address, r.item, r.loan / 100, r.interest / 100, r.start, r.due, r.status])]);
$("template").onclick = () => save("import.csv", [HEAD.slice(0, 9)]);

const parse = text => {
  const out = [[""]]; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], row = out.at(-1);
    if (c === '"') { if (quoted && text[i + 1] === '"') { row[row.length - 1] += c; i++; } else quoted = !quoted; }
    else if (c === "," && !quoted) row.push("");
    else if (c === "\n" && !quoted) out.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  return out.filter(r => r.join("").trim());
};
const date = s => {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const d = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : s;
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)) ? d : null;
};
const pence = s => s === "" ? NaN : Math.round(Number(s.replace(/[£,]/g, "")) * 100);
$("import").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  const lines = parse((await file.text()).replace(/^\ufeff/, "")).slice(1);
  e.target.value = "";
  const add = [], bad = [];
  lines.forEach((l, i) => {
    const [name, phone, email, address, item, loan, interest, start, due] = Array.from({ length: 9 }, (_, j) => (l[j] || "").trim());
    const x = { name, phone, email, address, item, loan: pence(loan), interest: pence(interest), start: date(start), due: date(due) };
    if (!name || !digits(phone) || !item || !(x.loan > 0) || !(x.interest >= 0) || !x.start || !x.due) bad.push(i + 2);
    else if (!rows.some(r => digits(r.phone) === digits(phone) && r.item === item && r.start === x.start)) add.push(x);
  });
  if (bad.length) return alert(`Nothing imported. Fix row(s): ${bad.slice(0, 10).join(", ")}`);
  if (add.length > 500) return alert("Import 500 rows or fewer at a time.");
  if (!add.length || !confirm(`Import ${add.length} open buybacks?`)) return;
  const batch = writeBatch(db);
  add.forEach(x => batch.set(doc(collection(db, "buybacks")), { ...x, status: "open", payments: [], created: serverTimestamp() }));
  try { await batch.commit(); alert("Imported."); } catch { alert("Import failed. Nothing was saved."); }
};

onAuthStateChanged(auth, async user => {
  stop?.();
  rows = []; owner = false; data.hidden = true; sheet.innerHTML = "";
  summary();
  if (!user) return;
  const me = await getDoc(doc(db, "staff", user.uid)).catch(() => null);
  if (auth.currentUser !== user) return;
  owner = me?.data()?.role === "owner";
  data.hidden = !owner;
  stop = onSnapshot(collection(db, "buybacks"), s => { rows = s.docs.map(d => ({ id: d.id, ...d.data() })); summary(); decorate(); });
});
