import { redirect } from "next/navigation";
import { currentUser, signupAllowed } from "@/lib/server/auth";
import { AuthForm } from "@/components/shell/AuthForm";
export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };
export default async function Login() {
  if (await currentUser()) redirect("/");
  return <AuthForm mode="login" signupAllowed={signupAllowed()} />;
}
