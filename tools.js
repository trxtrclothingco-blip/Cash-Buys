import { getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, onSnapshot, setDoc, writeBatch, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Shop details. Add the returns policy between the quotes when agreed
const SHOP = { name: "Cash Buys", address: "36 King Street, Bridlington YO15 2DQ", phone: "07380 721938", returns: "All electrical items come with a 90 day fault warranty. Any items deemed to have a fault will need to be subjected to a 24 hour test to verify the fault. Any item that is found to have a fault will be repaired or replaced first. If no such action can be taken then a credit note will be offered, or a refund to the value of the item at the time of purchase. This is subject to the findings and discretion of the management.", vatNumber: "" };
const ref = r => r.no ? "CB#" + r.no : r.id.slice(0, 6);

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
document.head.insertAdjacentHTML("beforeend", `<style>#print{display:none}#print.show{display:block;position:fixed;inset:0;overflow:auto;background:#fff;color:#000;padding:16px;z-index:99}@page{size:A4;margin:15mm}
@media print{body>*{display:none!important}body{background:#fff;color:#000}#print{display:block!important;position:static!important;font-size:13px}#print nav{display:none}}</style>`);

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
const print = (html, bare) => {
  sheet.innerHTML = `<nav><button data-print>Print</button><button data-shut>Close</button></nav>` + (bare ? "" : `${LOGO}<h2>${esc(SHOP.name)}</h2><p>${esc(SHOP.address)}, ${esc(SHOP.phone)}</p>`) + html;
  sheet.classList.add("show");
  sheet.scrollTop = 0;
};
// Print from a new page holding only the document
window.printSheet = () => {
  const w = window.open("", "_blank");
  if (!w) return window.print();
  const copy = sheet.cloneNode(true);
  copy.querySelector("nav")?.remove();
  w.document.write(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base href="${document.baseURI}"><title>Cash Buys</title>
    <style>@page{size:A4;margin:15mm}body{font:13px sans-serif;background:#fff;color:#000;padding:16px}button{font-size:18px;padding:12px 24px}@media print{nav{display:none}body{padding:0}}</style>
    <nav><button onclick="print()">Print</button> <button onclick="close()">Close</button></nav>${copy.innerHTML}`);
  w.document.close();
  Promise.all([...w.document.images].map(i => i.decode().catch(() => {}))).then(() => { w.focus(); w.print(); });
};
sheet.onclick = e => {
  if (e.target.dataset.print !== undefined) window.printSheet();
  if (e.target.dataset.shut !== undefined) sheet.classList.remove("show");
};
const sign = t => `<p style="margin-top:28px">${t}: ______________________________</p>`;
const LOGO = `<img src="logo.jpeg" alt="Cash Buys" style="width:30mm">`;
const OWNS = "By signing this contract you confirm that you are the legal owner of the product/s and you have the legal right to sell this item/s. You also confirm that the item/s are to the best of your knowledge in good working order and have no debt standing upon the product/s.";
window.buyBack = `${OWNS} Upon sale of the listed item/s, Cash Buys grants you the option to come back within 28 days to repurchase the item/s for the arranged buy back fee we have agreed upon.`;
const terms = (r, copy) => `<h3>${copy}: contract ${esc(r.ref)}</h3>
  <p>Name and address: ${esc(r.name)}, ${esc(r.address)}<br>Phone: ${esc(r.phone)}</p>
  <p>Date: ${nice(r.start)}<br>Sale amount: <b>${money(r.loan)}</b><br>Product: ${esc(r.item)}</p>
  <p>Buy back fee: <b>${money(r.loan + r.interest)}</b> by <b>${nice(r.due)}</b></p>
  <p>${window.buyBack}</p>
  ${sign("Representing Cash Buys")}${sign("Customer signature")}${sign("ID seen")}`;

// Outright purchase (no buy back)
const buy = el("details", `<summary>Sales contract (outright purchase)</summary><form>
  <label>Name and address <input name="who" required></label>
  <label>Sale amount £ <input name="amount" type="number" min="0.01" step="0.01" required></label>
  <label>Product (include serial or IMEI) <input name="item" required></label>
  <button class="main">Print contract</button></form>`, "panel");
$("app").append(buy);
buy.querySelector("form").onsubmit = e => {
  e.preventDefault();
  const f = e.target.elements;
  print(`<p>Name and address: ${esc(f.who.value)}</p><p>Date: ${nice(today())}<br>Sale amount: <b>${money(Math.round(f.amount.value * 100))}</b><br>Product: ${esc(f.item.value)}</p>
    <p>${OWNS} You understand that this is for the full sale of the item/s and the item/s will legally be owned by Cash Buys from the date shown.</p>
    ${sign("Representing Cash Buys")}${sign("Customer signature")}`);
  window.printSheet();
};

// Fill signatures, date and ID onto the agreement on screen
async function fill(id, phone) {
  const read = async (c, k) => (await getDoc(doc(db, c, k)).catch(() => null))?.data?.();
  const signed = await read("signatures", id), checked = await read("customerids", digits(phone));
  apply(signed, checked);
}
function apply(signed, checked) {
  const picture = src => `<img src="${esc(src)}" alt="Signature" style="width:60mm;vertical-align:bottom;border-bottom:1px solid #000">`;
  const lines = {};
  if (signed?.image) {
    lines["Customer signature"] = picture(signed.image);
    lines["Representing Cash Buys"] = (signed.staffImage ? picture(signed.staffImage) + " " : "") + esc(signed.staffName || signed.by);
  }
  if (checked) lines["ID seen"] = `&#10004; Verified: ${esc(checked.type)} ending ${esc(checked.last4)}`;
  for (const p of sheet.querySelectorAll("p")) {
    const label = Object.keys(lines).find(k => p.textContent.startsWith(k + ":"));
    if (label) p.innerHTML = `${label}: ${lines[label]}`;
  }
}
window.applyAgreement = apply;
const agreement = async r => {
  print(terms(r, "Shop copy") + `<div style="break-before:page">${LOGO}<h2>${esc(SHOP.name)}</h2><p>${esc(SHOP.address)}, ${esc(SHOP.phone)}</p>${terms(r, "Customer copy")}</div>`);
  if (r.id) await fill(r.id, r.phone); // a brand new buyback is filled after signing
};

// Loan agreements list
const papers = el("details", `<summary>Loan agreements</summary><input type="search" placeholder="Search name, ticket, item or phone"><div></div>`, "panel");
$("app").append(papers);
let agreements = [], stopPapers;
function listPapers() {
  const q = papers.querySelector("input").value.toLowerCase();
  papers.querySelector("div").innerHTML = agreements
    .filter(a => `${a.name} ${a.ref} ${a.item} ${a.phone}`.toLowerCase().includes(q))
    .sort((a, b) => b.no - a.no)
    .map(a => `<p><b>${esc(a.ref)}</b> ${esc(a.name)}, ${esc(a.item)}, ${nice(a.start)} <button data-paper="${a.id}">View / print</button></p>`).join("") || "<p>None found.</p>";
}
papers.addEventListener("input", listPapers);
papers.addEventListener("click", e => {
  const a = agreements.find(x => x.id === e.target.dataset.paper);
  if (a) agreement(a);
});
document.addEventListener("buyback-created", async e => {
  const r = e.detail;
  const copy = { no: r.no, ref: ref(r), name: r.name, address: r.address, phone: r.phone, item: r.item, loan: r.loan, interest: r.interest, start: r.start, due: r.due };
  agreement(copy);
  try { await setDoc(doc(db, "agreements", r.id), { ...copy, by: auth.currentUser.email, at: serverTimestamp() }); }
  catch { alert("Buyback saved, but the digital agreement was not. Check the rules."); }
});

// Receipt for a stock item
const till = el("dialog", "");
till.style.cssText = "width:94%;max-width:28rem;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:12px";
document.body.append(till);
function receiptForm(r) {
  const sale = r.status === "stock" || r.status === "sold";
  const pay = sale ? r.payments.findLast(p => p.type === "sell") : r.payments.at(-1);
  if (!sale && !pay) return alert("No payments on this ticket yet.");
  const amount = pay?.amount ?? r.price;
  till.innerHTML = `<form><h3>Receipt ${esc(ref(r))}</h3>
    <label>Amount £ <input name="amount" type="number" min="0" step="0.01" required value="${amount ? amount / 100 : ""}"></label>
    <label>Date <input name="date" type="date" required value="${pay?.date || today()}"></label>
    <label>Details <input name="details" required value="${esc(r.item)}"></label>
    <label><input type="radio" name="method" value="Cash" required style="width:auto;min-height:0"> Paid by cash</label>
    <label><input type="radio" name="method" value="Card" style="width:auto;min-height:0"> Paid by card</label>
    ${sale ? `<label><input type="checkbox" name="vat"> Add 20% VAT on top</label>` : ""}
    <button class="main">Show receipt</button> <button type="button">Cancel</button></form>`;
  till.querySelector('[type="button"]').onclick = () => till.close();
  till.querySelector("form").onsubmit = e => {
    e.preventDefault();
    const f = e.target.elements;
    const net = Math.round(f.amount.value * 100), vat = f.vat?.checked ? Math.round(net * 0.2) : 0;
    const box = m => (f.method.value === m ? "&#9746; " : "&#9744; ") + m;
    till.close();
    print(`<h3>Receipt ${esc(ref(r))}</h3><p>${esc(f.details.value)}</p><p>Date: ${nice(f.date.value)}</p>` +
      (vat ? `<p>Net: ${money(net)}<br>VAT (20%): ${money(vat)}${SHOP.vatNumber ? "<br>VAT number: " + esc(SHOP.vatNumber) : ""}</p>` : "") +
      `<p>Total paid: <b>${money(net + vat)}</b></p><p>${box("Cash")} &nbsp; ${box("Card")}</p>` +
      (sale ? `<h3>Returns policy</h3><p>${esc(SHOP.returns)}</p>` : ""));
    window.printSheet();
  };
  till.showModal();
}

// Names longer than 24 characters get a landscape label
const labelHtml = (r, title, price) => {
  const wide = title.trim().length > 24;
  return `<div style="width:${wide ? 100 : 60}mm;max-width:100%;margin:4mm auto;padding:4mm;border:1.2mm solid #000;background:#fff;color:#000;text-align:center;font-family:Arial,sans-serif;display:flex;flex-direction:${wide ? "row" : "column"};align-items:center;gap:3mm;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact">
    <img src="logo.jpeg" alt="Cash Buys" style="width:${wide ? "40%" : "100%"};display:block">
    <div style="flex:1;min-width:0;width:100%">
      <div style="font-size:${wide ? 18 : 22}px;text-transform:uppercase;overflow-wrap:anywhere">${esc(title.trim())}</div>
      <div style="font-size:${wide ? 52 : 64}px;line-height:1.1;color:#e8332a">£${price % 100 ? (price / 100).toFixed(2) : price / 100}</div>
      <div style="font-size:9px;margin-top:2mm">${esc(SHOP.address)}<br>Ref ${esc(ref(r))}</div>
    </div></div>`;
};

function labelForm(r) {
  till.innerHTML = `<form><h3>Label ${esc(ref(r))}</h3>
    <label>Item name <input name="title" required maxlength="80" value="${esc(r.item)}"></label>
    <label>Price £ <input name="price" type="number" min="0.01" step="0.01" required value="${r.price ? r.price / 100 : ""}"></label>
    <div class="preview" style="margin:.6rem 0"></div>
    <button class="main">Print label</button> <button type="button">Cancel</button></form>`;
  till.querySelector('[type="button"]').onclick = () => till.close();
  const form = till.querySelector("form");
  const preview = () => form.querySelector(".preview").innerHTML =
    labelHtml(r, form.elements.title.value, Math.round(form.elements.price.value * 100));
  form.oninput = preview;
  preview();
  form.onsubmit = e => {
    e.preventDefault();
    const price = Math.round(e.target.elements.price.value * 100);
    const title = e.target.elements.title.value.trim();
    till.close();
    print(labelHtml(r, title, price), true);
    // Only owners may save the price to the record
    if (owner && price !== r.price) setPrice(r, price).catch(() => alert("Label shown, but the price was not saved."));
  };
  till.showModal();
}

// Save an asking price and record who changed it
async function setPrice(r, price) {
  const same = rows.filter(x => x.status === "stock" && x.item.trim().toLowerCase() === r.item.trim().toLowerCase());
  for (const x of same) await savePrice(x, price);
}
async function savePrice(r, price) {
  const item = doc(db, "buybacks", r.id), log = doc(collection(item, "history"));
  const me = await getDoc(doc(db, "staff", auth.currentUser.uid));
  const { id, ...before } = r;
  const batch = writeBatch(db);
  batch.update(item, { price, lastEdit: log.id });
  batch.set(log, { before, after: { ...before, price, lastEdit: log.id }, by: auth.currentUser.uid,
    byName: me.data()?.name || auth.currentUser.email, reason: "Asking price set", at: serverTimestamp() });
  await batch.commit();
}

// ID record for a customer, saved against their phone number
async function idForm(phone) {
  const item = doc(db, "customerids", phone);
  const old = (await getDoc(item)).data?.();
  const locked = old && !owner;
  till.innerHTML = `<form><h3>ID record</h3>
    ${old ? `<p>On file: ${esc(old.type)} ending ${esc(old.last4)}, checked by ${esc(old.by)}</p>` : "<p>No ID on file.</p>"}
    ${locked ? "<p>Only an owner can change this.</p>" : `
    <label>ID type <select name="type">${["Driving licence", "Passport", "Other photo ID"].map(v => `<option ${v === old?.type ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <label>LAST 4 characters only <input name="last4" required minlength="4" maxlength="4" autocomplete="off" value="${esc(old?.last4)}"></label>
    <label><input type="checkbox" name="seen" required style="width:auto;min-height:0"> I have checked the original ID</label>
    <button class="main">Save ID</button>`} <button type="button">Close</button></form>`;
  till.querySelector('[type="button"]').onclick = () => till.close();
  till.querySelector("form").onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    try {
      await setDoc(item, { type: f.type.value, last4: f.last4.value, by: auth.currentUser.email, at: serverTimestamp() });
      till.close();
      alert("ID saved.");
    } catch { alert("Not saved. Check the rules are published."); }
  };
  till.showModal();
}

const actions = {
  form: r => agreement({ ...r, ref: ref(r) }),
  receipt: r => receiptForm(r),
  label: r => labelForm(r),
  price: async r => {
    const v = Math.round(Number(prompt("Asking price £", r.price ? r.price / 100 : "")) * 100);
    if (v > 0 && v !== r.price) await setPrice(r, v);
  },
  whatsapp: r => { location.href = window.waLink(r); }

};

window.waLink = r => `https://wa.me/${digits(r.phone).replace(/^0/, "").replace(/^(?=7\d{9}$)/, "44")}?text=` + encodeURIComponent(
  `Hi ${r.name}, your ${r.item} is due on ${nice(r.due)}. Buy back for ${money(r.loan + r.interest)} or extend for ${money(r.interest)}. ${SHOP.name}`);

// Extra buttons and customer summary on the list
function decorate() {
  for (const li of $("list").children) {
    const head = li.querySelector("[data-new]");
    if (head) {
      li.querySelector(".idok")?.remove();
      const id = ids[head.dataset.new];
      if (id) li.querySelector("p").insertAdjacentHTML("afterend", `<p class="idok" style="color:var(--brand)"><b>&#10004; ID verified</b> (${esc(id.type)} ending ${esc(id.last4)})</p>`);
    }
    if (head && !li.querySelector("[data-idcheck]"))
      head.insertAdjacentHTML("beforebegin", `<button data-idcheck="${esc(head.dataset.new)}">ID check</button>`);
    if (head && !li.querySelector(".sum")) {
      const mine = rows.filter(r => !r.manual && digits(r.phone) === head.dataset.new);
      li.append(el("p", `Total borrowed ${money(sum(mine, r => r.loan))}, extended ${mine.flatMap(r => r.payments).filter(p => p.type === "extend").length} time(s), ${mine.filter(r => r.status === "stock" || r.status === "sold").length} not redeemed`, "sum"));
    }
    const r = rows.find(v => v.id === li.dataset.id);
    if (!r) continue;
    li.querySelector(".extra")?.remove(); // redraw so a new price shows straight away
    const b = (x, label) => `<button data-x="${x}" data-t="${r.id}">${label}</button>`;
    li.insertAdjacentHTML("beforeend", `<div class="extra">` +
      (r.price && (r.status === "stock" || r.status === "sold") ? `<p>Asking price <b>${money(r.price)}</b></p>` : "") +
      (r.manual ? "" : b("form", "Print form")) + (!r.manual || r.status !== "open" ? b("receipt", "Receipt") : "") +
      (r.status === "open" ? b("whatsapp", "WhatsApp") : "") +
      (r.status === "stock" ? b("label", "Label") + (owner ? b("price", r.price ? "Change price" : "Set price") : "") : "") + "</div>");
  }
}
new MutationObserver(decorate).observe($("list"), { childList: true });
$("list").addEventListener("click", async e => {
  const { x, t, idcheck } = e.target.dataset;
  if (idcheck !== undefined) return idForm(idcheck).catch(() => alert("Could not open the ID record."));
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

// ID box on the Add buyback form
const idBox = el("div", `<p class="ok" hidden></p>
  <div class="ask"><label><input type="checkbox" name="idok" style="width:auto;min-height:0"> ID checked</label>
  <div class="more" hidden><label>ID type <select name="idtype"><option>Driving licence</option><option>Passport</option><option>Other photo ID</option></select></label>
  <label>LAST 4 characters only <input name="idlast4" minlength="4" maxlength="4" autocomplete="off"></label></div></div>`);
$("add").phone.closest("label").after(idBox);
let ids = {}, stopIds;
function showId() {
  const found = ids[digits($("add").phone.value)], ticked = $("add").idok.checked && !found;
  const ok = idBox.querySelector(".ok");
  ok.hidden = !found;
  ok.innerHTML = found ? `<b style="color:var(--brand)">&#10004; ID verified</b> (${esc(found.type)} ending ${esc(found.last4)})` : "";
  idBox.querySelector(".ask").hidden = !!found;
  idBox.querySelector(".more").hidden = !ticked;
  $("add").idlast4.required = ticked;
}
["input", "change", "reset"].forEach(n => $("add").addEventListener(n, () => setTimeout(showId)));
document.addEventListener("click", () => setTimeout(showId)); // after picking an existing customer
document.addEventListener("buyback-created", e => {
  const f = $("add"), phone = digits(e.detail.phone);
  if (!f.idok.checked || ids[phone] || !phone) return;
  setDoc(doc(db, "customerids", phone), { type: f.idtype.value, last4: f.idlast4.value, by: auth.currentUser.email, at: serverTimestamp() })
    .catch(() => alert("Buyback saved, but the ID record was not."));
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
  if (add.length > 400) return alert("Import 400 rows or fewer at a time.");
  if (!add.length || !confirm(`Import ${add.length} open buybacks?`)) return;
  try {
    await runTransaction(db, async tx => {
      const counter = doc(db, "counters", "tickets");
      let no = (await tx.get(counter)).data()?.last || 0;
      add.forEach(x => tx.set(doc(collection(db, "buybacks")), { ...x, no: ++no, status: "open", payments: [], created: serverTimestamp() }));
      tx.set(counter, { last: no });
    });
    alert("Imported.");
  } catch { alert("Import failed. Nothing was saved."); }
};

onAuthStateChanged(auth, async user => {
  stop?.();
  stopPapers?.();
  stopIds?.();
  ids = {};
  agreements = []; listPapers(); till.close();
  rows = []; owner = false; data.hidden = true; sheet.innerHTML = ""; sheet.classList.remove("show");
  summary();
  if (!user) return;
  const me = await getDoc(doc(db, "staff", user.uid)).catch(() => null);
  if (auth.currentUser !== user) return;
  owner = me?.data()?.role === "owner";
  data.hidden = !owner;
  stopIds = onSnapshot(collection(db, "customerids"), s => { ids = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); showId(); decorate(); });
  stopPapers = onSnapshot(collection(db, "agreements"), s => { agreements = s.docs.map(d => ({ id: d.id, ...d.data() })); listPapers(); });
  stop = onSnapshot(collection(db, "buybacks"), s => { rows = s.docs.map(d => ({ id: d.id, ...d.data() })); summary(); decorate(); });
});
