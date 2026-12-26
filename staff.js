import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, initializeAuth, inMemoryPersistence, createUserWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const auth = getAuth(getApp()), db = getFirestore(getApp());
// A second connection, so creating a login doesn't sign the owner out
const maker = initializeAuth(initializeApp(firebaseConfig, "staffMaker"), { persistence: inMemoryPersistence });

const panel = document.createElement("details");
panel.className = "panel";
panel.hidden = true;
panel.innerHTML = `<summary>Add staff</summary>
  <form>
    <label>Name <input name="who" required></label>
    <label>Email <input name="email" type="email" required></label>
    <label>Temporary password <input name="password" type="password" minlength="8" required></label>
    <button class="main">Create staff login</button>
  </form>`;
document.getElementById("app").append(panel);

onAuthStateChanged(auth, async user => {
  panel.hidden = true;
  if (!user) return;
  const me = await getDoc(doc(db, "staff", user.uid)).catch(() => null);
  panel.hidden = !(auth.currentUser === user && me?.data()?.role === "owner");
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
  } catch (err) {
    if (cred) await cred.user.delete().catch(() => {});
    alert(err.code === "auth/email-already-in-use" ? "That email already has a login." : "Could not add staff. Check the rules are published.");
  }
  await signOut(maker);
};
