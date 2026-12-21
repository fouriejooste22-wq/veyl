import { PageHeader } from "@/components/shell/AppShell";
import { OpsDashboard } from "@/components/ops/OpsDashboard";
export default function Ops() { return (<><PageHeader title="Flight Operations" subtitle="Active flight, current weather, recent activity and system status." /><OpsDashboard /></>); }
