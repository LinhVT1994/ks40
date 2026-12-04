import { auth } from "@/auth";
import { redirect } from "next/navigation";
import SuccessScreen from "@/features/onboarding/components/SuccessScreen";

export default async function OnboardingSuccessPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return <SuccessScreen userName={session.user.name ?? undefined} />;
}
