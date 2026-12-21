import { PageHeader } from "@/components/shell/AppShell";
import { AirportSearch } from "@/components/airport/AirportSearch";
export const metadata = { title: "Airports" };
export default function Airports() { return (<><PageHeader title="Airports" subtitle="Worldwide airport database — runways, frequencies, navaids, procedures, weather." /><AirportSearch /></>); }
