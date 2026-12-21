import { PageHeader } from "@/components/shell/AppShell";
import { PlannerView } from "@/components/plan/PlannerView";
export const metadata = { title: "Flight Planner" };
export default function Planner() {
  return (
    <>
      <PageHeader title="Flight Planner" subtitle="Route, procedures, winds aloft, profile, fuel and masses — one operational flight plan." />
      <PlannerView />
    </>
  );
}
