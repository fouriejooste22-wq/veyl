import { PageHeader } from "@/components/shell/AppShell";
import { TrackingPage } from "@/components/tracking/TrackingPage";
export const metadata = { title: "Flight Tracking" };
export default function Tracking() { return (<><PageHeader title="Flight Tracking" subtitle="Progress against the plan — live simulator telemetry (PC) or manual position reports." /><TrackingPage /></>); }
