// 把 Firebase 主控台「專案設定 → 一般 → 你的應用程式 → SDK 設定與配置」裡的 firebaseConfig 貼到下面。
// 這組設定本來就是公開的（每個訪客的瀏覽器都看得到），資料安全靠 firestore.rules，不靠隱藏它。
export const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};
