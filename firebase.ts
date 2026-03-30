import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBLPjld2QcaxzzqM3o-zB9x8AAgY_eVw9c",
  authDomain: "shadils-ai.firebaseapp.com",
  projectId: "shadils-ai",
  storageBucket: "shadils-ai.firebasestorage.app",
  messagingSenderId: "141733438118",
  appId: "1:141733438118:web:263614eeaf9a67ef1eca67",
  measurementId: "G-QE5LWGVNJ9"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
