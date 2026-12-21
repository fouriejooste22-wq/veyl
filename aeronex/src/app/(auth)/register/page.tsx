import { redirect } from "next/navigation";
import { currentUser, signupAllowed } from "@/lib/server/auth";
import { AuthForm } from "@/components/shell/AuthForm";
export const dynamic = "force-dynamic";
export const metadata = { title: "Create account" };
export default async function Register() {
  if (await currentUser()) redirect("/");
  if (!signupAllowed()) redirect("/login");
  return <AuthForm mode="register" />;
}
