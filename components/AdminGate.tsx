"use client";

import { FormEvent, useEffect, useState } from "react";
import ChessApp from "@/components/ChessApp";
import styles from "../app/page.module.css";

const SESSION_KEY = "chesster-admin";
const ADMIN_USER = "admin";
/** SHA-256 of the default admin password. Override at build with NEXT_PUBLIC_ADMIN_PASSWORD_SHA256. */
const DEFAULT_PASSWORD_SHA256 =
  "daf6cbaa0fdd4cbaf1cde4191f674e8b515d0f9c68991f47637f40b56402b091";

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export default function AdminGate() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setSignedIn(sessionStorage.getItem(SESSION_KEY) === "1");
    setReady(true);
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const expected =
      process.env.NEXT_PUBLIC_ADMIN_PASSWORD_SHA256 || DEFAULT_PASSWORD_SHA256;
    const hash = await sha256Hex(password);
    if (user.trim() === ADMIN_USER && hash === expected) {
      sessionStorage.setItem(SESSION_KEY, "1");
      setSignedIn(true);
      setPassword("");
      return;
    }
    setError("Wrong username or password.");
  };

  if (!ready) {
    return (
      <main className={styles.shell}>
        <p className={styles.meta}>Checking admin session…</p>
      </main>
    );
  }

  if (!signedIn) {
    return (
      <main className={styles.shell}>
        <form className={styles.loginCard} onSubmit={(e) => void onSubmit(e)}>
          <h1 className={styles.brand}>Chesster</h1>
          <p className={styles.lede}>Admin sign-in. The public board is the play page.</p>
          <label className={styles.label} htmlFor="admin-user">
            Username
          </label>
          <input
            id="admin-user"
            className={styles.loginInput}
            value={user}
            onChange={(e) => setUser(e.target.value)}
            autoComplete="username"
          />
          <label className={styles.label} htmlFor="admin-pass">
            Password
          </label>
          <input
            id="admin-pass"
            className={styles.loginInput}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          {error ? <p className={styles.loginError}>{error}</p> : null}
          <button type="submit" className={styles.btnPrimary}>
            Sign in
          </button>
          <p className={styles.meta}>
            <a
              className={styles.adminLink}
              href={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/`}
            >
              Back to play
            </a>
          </p>
        </form>
      </main>
    );
  }

  return (
    <ChessApp
      mode="admin"
      onSignOut={() => {
        sessionStorage.removeItem(SESSION_KEY);
        setSignedIn(false);
      }}
    />
  );
}
