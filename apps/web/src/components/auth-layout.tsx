"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Eye, EyeOff } from "lucide-react";
import { Brand } from "./brand";
import { Input, type InputProps } from "./ui/input";

export function PasswordInput(props: InputProps) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <Input
      {...props}
      type={visible ? "text" : "password"}
      trailingElement={
        <button
          type="button"
          className="grid size-10 -mr-2 cursor-pointer place-items-center rounded-lg text-slate-500 hover:text-indigo-700"
          aria-label={`${visible ? "Hide" : "Show"} ${props.autoComplete === "new-password" && props.id?.includes("confirm") ? "confirmation " : ""}password`}
          onClick={() => setVisible(!visible)}
        >
          <Icon size={19} />
        </button>
      }
    />
  );
}

export function AuthLayout({ register = false, children }: {
  register?: boolean;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <main className="auth-page">
      <aside className="auth-art">
        <Brand />
        <motion.p
          initial={reduced ? false : { y: 12 }}
          animate={{ y: 0 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        >
          Learn at<br /><em>your own pace.</em>
        </motion.p>
      </aside>
      <section className="auth-panel">
        <div className={register ? "auth-content signup" : "auth-content"}>
          <h1>{register ? "Create your account" : "Welcome back"}</h1>
          <p>{register ? "Set up your study space in EduMind AI." : "Sign in to continue your learning journey."}</p>
          {children}
          <p className="auth-switch">
            {register ? "Already have an account?" : "New to EduMind AI?"}{" "}
            <Link href={register ? "/login" : "/register"}>
              {register ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
