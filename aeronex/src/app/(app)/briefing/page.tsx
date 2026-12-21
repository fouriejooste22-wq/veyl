import { PageHeader } from "@/components/shell/AppShell";
import { BriefingPage } from "@/components/briefing/BriefingPage";
export const metadata = { title: "Flight Briefing" };
export default function Briefing() { return (<><div className="no-print"><PageHeader title="Flight Briefing" subtitle="Dispatch briefing for the active flight — print, PDF, text OFP, JSON and simulator exports." /></div><BriefingPage /></>); }
