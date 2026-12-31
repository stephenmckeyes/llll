// /login: ?from=<code> = came in through a link someone sent, and goes back to it (0135).

import { isShareCode } from "@/lib/domain/share";

import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const { from } = await searchParams;
  return <LoginForm from={isShareCode(from) ? from : null} />;
}
