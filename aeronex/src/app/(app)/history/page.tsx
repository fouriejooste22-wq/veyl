import { PageHeader } from "@/components/shell/AppShell";
import { HistoryPage } from "@/components/history/HistoryPage";
export const metadata = { title: "Flight History" };
export default function History() { return (<><PageHeader title="Flight History" subtitle="Simulator logbook — statistics, monthly totals and exports." /><HistoryPage /></>); }
