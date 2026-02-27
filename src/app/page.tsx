import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Player from "@/components/Player";
import LoginScreen from "@/components/LoginScreen";

export default async function Home() {
  const session = await getServerSession(authOptions);
  const isAuthenticated = !!session;

  return isAuthenticated ? <Player /> : <LoginScreen />;
}
