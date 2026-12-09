import { redirect } from "next/navigation";

/** The old sign-in path. It stays so existing links keep working. */
export default function SignInRedirect() {
  redirect("/login");
}
