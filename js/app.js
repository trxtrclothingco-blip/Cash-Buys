import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, addDoc, onSnapshot, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const fb = initializeApp(firebaseConfig), auth = getAuth(fb), db = getFirestore(fb);
const $ = id => document.getElementById(id);
const TERM = 30, SOON = 7;
const money = p => "£" + (p / 100).toFixed(2);
const today = () => new Date().toLocaleDateString("en-CA");
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const daysLeft = d => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
const nice = d => d.split("-").reverse().join("/");
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let rows = [], tab = "Open", stop;

$("login").onsubmit = e => {
  e.preventDefault();
  const f = e.target;
  signInWithEmailAndPassword(auth, f.email.value, f.password.value)
    .catch(() => alert("Sign-in failed. Check the email and password."));
};
$("out").onclick = () => signOut(auth);

onAuthStateChanged(auth, user => {
  $("login").hidden = !!user;
  $("app").hidden = $("out").hidden = !user;
  stop?.();
  rows = [];
  render();
  if (user) stop = onSnapshot(collection(db, "buybacks"),
    s => { rows = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); },
    () => alert("No access. Check this user is in the staff collection."));
});

const add = $("add");
add.start.value = today();
const pence = () => {
  const loan = Math.round(add.loan.value * 100);
  return { loan, interest: Math.round(loan * add.rate.value / 100) };
};
add.oninput = () => {
  const { loan, interest } = pence();
  $("preview").textContent = `Interest ${money(interest)}. Repayable ${money(loan + interest)} by ${add.start.value ? nice(addDays(add.start.value, TERM)) : "…"}.`;
};
add.onsubmit = async e => {
  e.preventDefault();
  const { loan, interest } = pence();
  try {
    await addDoc(collection(db, "buybacks"), {
      name: add.name.value.trim(), phone: add.phone.value.trim(), item: add.item.value.trim(),
      loan, interest, start: add.start.value, due: addDays(add.start.value, TERM),
      status: "open", payments: [], created: serverTimestamp()
    });
    add.reset(); add.start.value = today(); $("preview").textContent = "";
    add.closest("details").open = false;
  } catch { alert("Could not save. Try again."); }
};

async function act(id, type) {
  const r = rows.find(x => x.id === id);
  const amount = type === "extend" ? r.interest : type === "redeem" ? r.loan + r.interest : 0;
  let msg = type === "extend" ? `Take ${money(amount)} interest and extend ${TERM} days?`
    : type === "redeem" ? `Take ${money(amount)} and return the item?` : "Mark this item as sold?";
  if (!confirm(msg)) return;
  let sale = 0;
  if (type === "sell") {
    sale = Math.round(Number(prompt("Sale price £")) * 100);
    if (!(sale > 0)) return;
  }
  const ref = doc(db, "buybacks", id);
  try {
    await runTransaction(db, async t => {
      const d = (await t.get(ref)).data();
      if (d.status !== "open" || d.due !== r.due) throw new Error("changed");
      const change = { payments: [...d.payments, { type, amount: type === "sell" ? sale : amount, date: today() }] };
      if (type === "extend") change.due = addDays(d.due, TERM);
      else change.status = type === "redeem" ? "redeemed" : "sold";
      t.update(ref, change);
    });
  } catch { alert("Not saved. Check the record and your connection."); }
}

const TABS = {
  Open: r => r.status === "open",
  "Due soon": r => r.status === "open" && daysLeft(r.due) >= 0 && daysLeft(r.due) <= SOON,
  Overdue: r => r.status === "open" && daysLeft(r.due) < 0,
  Closed: r => r.status !== "open"
};

function render() {
  const open = rows.filter(TABS.Open);
  $("totals").textContent = `${open.length} open, ${money(open.reduce((s, r) => s + r.loan, 0))} out on loan`;
  $("tabs").innerHTML = Object.keys(TABS).map(k =>
    `<button class="${k === tab ? "on" : ""}" data-tab="${k}">${k} (${rows.filter(TABS[k]).length})</button>`).join("");
  const q = $("search").value.toLowerCase();
  const shown = rows.filter(TABS[tab])
    .filter(r => `${r.name} ${r.phone} ${r.item} ${r.id.slice(0, 6)}`.toLowerCase().includes(q))
    .sort((a, b) => a.due.localeCompare(b.due));
  $("list").innerHTML = shown.map(r => {
    const n = daysLeft(r.due), isOpen = r.status === "open";
    const cls = !isOpen ? "" : n < 0 ? "late" : n <= SOON ? "soon" : "";
    const status = !isOpen ? r.status : n < 0 ? `${-n} days overdue` : n === 0 ? "Due today" : `${n} days left`;
    const paid = r.payments.filter(p => p.type === "extend");
    return `<li class="${cls}">
      <p><b>${esc(r.name)}</b>, <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></p>
      <p>${esc(r.item)} (ticket ${r.id.slice(0, 6)})</p>
      <p>Loan ${money(r.loan)}, interest ${money(r.interest)}, repayable <b>${money(r.loan + r.interest)}</b></p>
      <p>Taken ${nice(r.start)}, due ${nice(r.due)}. <span class="status">${status}</span></p>
      ${paid.length ? `<p>Extended ${paid.length} time(s), ${money(paid.reduce((s, p) => s + p.amount, 0))} interest paid</p>` : ""}
      ${isOpen ? `<button data-act="extend" data-id="${r.id}">Extend</button>
      <button data-act="redeem" data-id="${r.id}">Redeem</button>
      ${n < 0 ? `<button data-act="sell" data-id="${r.id}">Mark sold</button>` : ""}` : ""}
    </li>`;
  }).join("") || "<li>Nothing here.</li>";
}

$("search").oninput = render;
$("tabs").onclick = e => { if (e.target.dataset.tab) { tab = e.target.dataset.tab; render(); } };
$("list").onclick = e => { const { act: a, id } = e.target.dataset; if (a) act(id, a); };
