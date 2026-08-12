import BuildTwinConsole from "./buildtwin-console";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../lib/auth";
import { ensureDemoWorkspace } from "../lib/seed-demo";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await ensureDemoWorkspace(user.id);
  return <BuildTwinConsole userEmail={user.email ?? "Signed-in user"} />;
}
