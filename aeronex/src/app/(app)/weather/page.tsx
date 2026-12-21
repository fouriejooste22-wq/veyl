import { PageHeader } from "@/components/shell/AppShell";
import { WeatherCentre } from "@/components/wx/WeatherCentre";
export const metadata = { title: "Weather Centre" };
export default function Weather() {
  return (<><PageHeader title="Weather Centre" subtitle="Live METAR/TAF, winds and temperatures aloft, SIGMETs and PIREPs — every product shows its source and time." /><WeatherCentre /></>);
}
