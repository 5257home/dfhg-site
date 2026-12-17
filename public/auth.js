// 鳳陽儀隊網站：Google 登入（每頁共用）
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
export const app = configured ? initializeApp(firebaseConfig) : null;
export const auth = configured ? getAuth(app) : null;
export const db = configured ? getFirestore(app) : null;

// LINE / Facebook / Instagram 等 App 內建瀏覽器會被 Google 擋下登入
export const inAppBrowser = /\bLine\/|FBAN|FBAV|FB_IAB|Instagram|MicroMessenger/i.test(navigator.userAgent);

const listeners = new Set();
let currentUser = null;
let ready = !configured;
// fn(user) 會在登入狀態確定後才被呼叫（user 為 null 代表未登入）
export function onUser(fn) { listeners.add(fn); if (ready) fn(currentUser); return () => listeners.delete(fn); }

export async function login() {
  if (inAppBrowser) { showInAppNotice(); return; }
  if (!configured) { alert("網站尚未完成 Firebase 設定（firebase-config.js）。"); return; }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code === "auth/popup-blocked") {
      alert("登入視窗被瀏覽器擋下了，請允許這個網站開啟彈出視窗後再按一次登入。");
    } else if (e.code === "auth/unauthorized-domain") {
      alert("這個網址還沒加入 Firebase 的授權網域（Authentication → 設定 → 授權網域）。");
    } else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
      alert("登入失敗：" + (e.code || e.message));
    }
  }
}
export function logout() { return auth && signOut(auth); }

function el(tag, attrs = {}, text) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}

function injectStyles() {
  if (document.getElementById("auth-style")) return;
  const s = el("style", { id: "auth-style" });
  s.textContent = `
  .auth-box{display:inline-flex;align-items:center;gap:8px;margin-left:16px;margin-right:12px;vertical-align:middle;font-family:"Microsoft JhengHei",sans-serif;font-size:15px}
  .install-btn{font:inherit;font-family:"Microsoft JhengHei",sans-serif;font-size:15px;cursor:pointer;border:0;background:#FF9900;color:#fff;border-radius:4px;padding:3px 10px;margin-left:16px;vertical-align:middle;line-height:1.4}
  .install-btn:hover{background:#e57c00}
  .auth-box img{width:26px;height:26px;border-radius:50%}
  .auth-box button{font:inherit;cursor:pointer;border:1px solid #F26C0D;background:#fff;color:#F26C0D;border-radius:4px;padding:3px 10px;line-height:1.4}
  .auth-box button:hover{background:#F26C0D;color:#fff}
  .auth-name{color:#555;max-width:10em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .inapp-notice{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:9999}
  .inapp-notice div{background:#fff;max-width:340px;margin:16px;padding:20px;border-radius:8px;font-family:"Microsoft JhengHei",sans-serif;line-height:1.6;text-align:left}
  .inapp-notice button{margin:12px 8px 0 0;padding:6px 14px;cursor:pointer;border:0;border-radius:4px;background:#FF9900;color:#fff;font:inherit}`;
  document.head.appendChild(s);
}

export function showInAppNotice() {
  injectStyles();
  const wrap = el("div", { class: "inapp-notice", role: "dialog" });
  const box = el("div");
  box.appendChild(el("strong", {}, "請改用 Chrome 或 Safari 開啟"));
  box.appendChild(el("p", {}, "LINE、Facebook、Instagram 內建的瀏覽器無法使用 Google 登入。請複製網址，貼到 Chrome 或 Safari 開啟後再登入。"));
  const copy = el("button", { type: "button" }, "複製網址");
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); copy.textContent = "已複製！"; }
    catch { prompt("請手動複製網址：", location.href); }
  };
  const close = el("button", { type: "button" }, "關閉");
  close.style.background = "#999";
  close.onclick = () => wrap.remove();
  box.append(copy, close);
  wrap.appendChild(box);
  document.body.appendChild(wrap);
}

function renderHeader(user) {
  const top = document.querySelector("div.top");
  if (!top) return;
  injectStyles();
  let box = top.querySelector(".auth-box");
  if (!box) { box = el("span", { class: "auth-box" }); top.appendChild(box); }
  box.replaceChildren();
  if (user) {
    if (user.photoURL) box.appendChild(el("img", { src: user.photoURL, alt: "", referrerpolicy: "no-referrer" }));
    box.appendChild(el("span", { class: "auth-name" }, user.displayName || user.email));
    const b = el("button", { type: "button" }, "登出");
    b.onclick = logout;
    box.appendChild(b);
  } else {
    const b = el("button", { type: "button" }, "用 Google 登入");
    b.onclick = login;
    box.appendChild(b);
  }
}

function addMenuItem() {
  const menu = document.querySelector("ul.menu");
  if (!menu || menu.querySelector('a[href="Admin.html"]')) return;
  const li = el("li");
  li.appendChild(el("a", { href: "Admin.html" }, "內部資料"));
  menu.appendChild(li);
}

// ---- 安裝成 App（PWA） ----
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(e => console.warn("sw:", e));
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let installEvent = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvent = e; renderInstall(); });
addEventListener("appinstalled", () => { installEvent = null; renderInstall(); });

function showIOSGuide() {
  injectStyles();
  const wrap = el("div", { class: "inapp-notice", role: "dialog" });
  const box = el("div");
  box.appendChild(el("strong", {}, "把鳳陽儀隊加到主畫面"));
  box.appendChild(el("p", {}, "1. 用 Safari 開啟這個網站"));
  box.appendChild(el("p", {}, "2. 點下方的「分享」按鈕（方框加向上箭頭）"));
  box.appendChild(el("p", {}, "3. 往下滑，選「加入主畫面」→ 右上角「新增」"));
  const close = el("button", { type: "button" }, "知道了");
  close.onclick = () => wrap.remove();
  box.appendChild(close); wrap.appendChild(box); document.body.appendChild(wrap);
}
function renderInstall() {
  const top = document.querySelector("div.top");
  if (!top) return;
  let b = top.querySelector(".install-btn");
  const show = !standalone && !inAppBrowser && (installEvent || isIOS);
  if (!show) { if (b) b.remove(); return; }
  if (!b) {
    b = el("button", { type: "button", class: "install-btn" }, "📲 安裝 App");
    b.onclick = async () => {
      if (installEvent) { installEvent.prompt(); await installEvent.userChoice; installEvent = null; renderInstall(); }
      else showIOSGuide();
    };
    const box = top.querySelector(".auth-box");
    box ? top.insertBefore(b, box) : top.appendChild(b);
  }
}

// ---- 手機版選單（漢堡選單） ----
function setupMobileMenu() {
  const nav = document.querySelector("nav"), menu = nav && nav.querySelector("ul.menu");
  if (!menu || nav.querySelector(".menu-toggle")) return;
  const t = el("button", { type: "button", class: "menu-toggle", "aria-expanded": "false" });
  t.append(el("span", { class: "bars" }, "☰"), el("span", {}, "選單"));
  t.onclick = () => { const open = nav.classList.toggle("open"); t.setAttribute("aria-expanded", String(open)); };
  nav.insertBefore(t, menu);
  const mobile = matchMedia("(max-width: 768px)");
  menu.querySelectorAll(".dropdown > a").forEach(a => a.addEventListener("click", e => {
    if (!mobile.matches) return;
    e.preventDefault();
    a.parentElement.classList.toggle("open");
  }));
}

function start() {
  addMenuItem();
  setupMobileMenu();
  renderHeader(null);
  renderInstall();
  if (!configured) return;
  onAuthStateChanged(auth, user => {
    currentUser = user;
    ready = true;
    renderHeader(user);
    listeners.forEach(fn => fn(user));
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
