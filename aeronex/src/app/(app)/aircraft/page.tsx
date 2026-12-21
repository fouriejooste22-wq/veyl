import { PageHeader } from "@/components/shell/AppShell";
import { AircraftPage } from "@/components/aircraft/AircraftPage";
export const metadata = { title: "Aircraft" };
export default function Aircraft() { return (<><PageHeader title="Aircraft" subtitle="Fleet profiles, limits, simulator performance models and loading configuration." /><AircraftPage /></>); }
