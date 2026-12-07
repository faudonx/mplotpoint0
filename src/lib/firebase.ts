import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type User } from "firebase/auth";
import { getFirestore, doc, getDoc, setDoc, collection, query, where, getDocs } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBMEKL1PpbtIKVyaQlKh9NN8_b-dQCPLec",
  authDomain: "realusers-d9a24.firebaseapp.com",
  projectId: "realusers-d9a24",
  storageBucket: "realusers-d9a24.firebasestorage.app",
  messagingSenderId: "645039391908",
  appId: "1:645039391908:web:2490334d6655d827e2d231"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export async function ensureGoogleUserProfile(user: User) {
  if (!user) return;
  try {
    const userDocRef = doc(db, "users", user.uid);
    const userDoc = await getDoc(userDocRef);

    if (!userDoc.exists()) {
      const displayName = user.displayName || user.email?.split("@")[0] || "User";
      const firstName = displayName.split(" ")[0] || "";
      const cleanBase =
        firstName.toLowerCase().replace(/[^a-z0-9]/g, "") ||
        user.email?.split("@")[0]?.toLowerCase().replace(/[^a-z0-9]/g, "") ||
        "user";

      let nickname = cleanBase;
      let counter = 1;
      while (counter <= 10) {
        try {
          const q = query(collection(db, "users"), where("nickname", "==", nickname));
          const snap = await getDocs(q);
          if (snap.empty) break;
          nickname = `${cleanBase}${counter}`;
          counter++;
        } catch {
          nickname = `${cleanBase}_${user.uid.slice(0, 4).toLowerCase()}`;
          break;
        }
      }

      await setDoc(userDocRef, {
        fullName: displayName,
        nickname,
        email: user.email,
        photoURL: user.photoURL || null,
        provider: "google",
        createdAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn("Could not verify/create Google user profile:", err);
  }
}
