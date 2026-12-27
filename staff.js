import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, initializeAuth, inMemoryPersistence, createUserWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, getDocs, collection, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const auth = getAuth(getApp()), db = getFirestore(getApp());
// A second connection, so creating a login doesn't sign the owner out
const maker = initializeAuth(initializeApp(firebaseConfig, "staffMaker"), { persistence: inMemoryPersistence });

const panel = document.createElement("details");
panel.className = "panel";
panel.hidden = true;
panel.innerHTML = `<summary>Staff</summary>
  <h3>Current staff</h3><div class="people"></div>
  <h3>Add staff</h3>
  <form>
    <label>Name <input name="who" required></label>
    <label>Email <input name="email" type="email" required></label>
    <label>Temporary password <input name="password" type="password" minlength="8" required></label>
    <button class="main">Create staff login</button>
  </form>`;
document.getElementById("app").append(panel);

// Current staff list with edit and remove
const people = panel.querySelector(".people");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let staff = [];
async function load() {
  try {
    staff = (await getDocs(collection(db, "staff"))).docs.map(d => ({ id: d.id, ...d.data() }));
    people.innerHTML = staff.map(s => `<p style="border:1px solid var(--line);border-radius:10px;padding:.6rem">
      <b>${esc(s.name || "No name")}</b> (${esc(s.role || "staff")})<br>${esc(s.email || "")}<br>
      ${s.id === auth.currentUser.uid ? "This is you" : `<button data-change="${s.id}">Edit</button> <button data-remove="${s.id}">Remove</button>`}</p>`).join("");
  } catch { people.textContent = "Could not load staff. Publish the latest rules."; }
}
people.onclick = async e => {
  const { change, remove } = e.target.dataset;
  const s = staff.find(x => x.id === (change || remove));
  if (!s) return;
  try {
    if (remove) {
      if (!confirm(`Remove ${s.name || "this person"}? They lose access straight away.`)) return;
      await deleteDoc(doc(db, "staff", s.id));
    } else {
      const name = prompt("Name", s.name || "")?.trim();
      if (!name) return;
      const role = prompt("Role: type staff or owner", s.role || "staff")?.trim().toLowerCase();
      if (role !== "staff" && role !== "owner") return alert("Role must be staff or owner.");
      await updateDoc(doc(db, "staff", s.id), { name, role });
    }
    load();
  } catch { alert("Not saved. Check the rules are published."); }
};

onAuthStateChanged(auth, async user => {
  panel.hidden = true;
  if (!user) return;
  const me = await getDoc(doc(db, "staff", user.uid)).catch(() => null);
  panel.hidden = !(auth.currentUser === user && me?.data()?.role === "owner");
  if (panel.hidden) people.innerHTML = ""; else load();
});

panel.querySelector("form").onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(maker, f.email.value, f.password.value);
    await setDoc(doc(db, "staff", cred.user.uid), { name: f.who.value.trim(), email: cred.user.email, role: "staff" });
    alert("Staff login created.");
    f.reset();
    load();
  } catch (err) {
    if (cred) await cred.user.delete().catch(() => {});
    alert(err.code === "auth/email-already-in-use" ? "That email already has a login." : "Could not add staff. Check the rules are published.");
  }
  await signOut(maker);
};
