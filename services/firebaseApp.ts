// Tầng khởi động: chỉ App + Auth. Đây là thứ duy nhất cần có ngay khi mở app để
// khôi phục phiên đăng nhập. Firestore và Storage nặng hơn nhiều nên nằm ở
// ./dataLayer và chỉ được nạp sau khi đăng nhập xong.
import { initializeApp } from "@firebase/app";
import { getAuth } from "@firebase/auth";

// IMPORTANT: Replace this with your app's Firebase project configuration.
const firebaseConfig = {
  apiKey: "AIzaSyCfVFpXPkCW3FD7RVXCYMkY168sgheZ4-s",
  authDomain: "ph-quanao.web.app",
  projectId: "ph-quanao",
  storageBucket: "ph-quanao.firebasestorage.app",
  messagingSenderId: "976304649575",
  appId: "1:976304649575:web:cd0ea86fb2097d0cdeabc2",
  measurementId: "G-L4Y6NXLJYX"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
