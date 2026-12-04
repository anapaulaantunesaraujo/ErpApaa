import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import MainHeader from "@/components/MainHeader";
import ChamadosClient from "./ChamadosClient";

export default async function ChamadosPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <MainHeader user={user} />
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <ChamadosClient user={user} />
      </main>
    </div>
  );
}
