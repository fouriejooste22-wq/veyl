import { PageHeader } from "@/components/shell/AppShell";
import { PerformancePage } from "@/components/perf/PerformancePage";
export const metadata = { title: "Performance" };
export default function Performance() { return (<><PageHeader title="Performance" subtitle="Fuel planning, weight & balance, airport conditions and flight computers." /><PerformancePage /></>); }
