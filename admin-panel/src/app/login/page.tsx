import { Suspense } from "react";
import LoginForm from "./LoginForm";

export const metadata = { title: "Giriş · Admin paneli" };

export default function LoginPage() {
  // useSearchParams kullanan istemci bileşeni Suspense içinde olmalı.
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
