import { Suspense } from "react";
import { PageHeader } from "@/components/shell/AppShell";
import { NotamCentre } from "@/components/notam/NotamCentre";
export const metadata = { title: "NOTAM Centre" };
export default function Notams() { return (<><PageHeader title="NOTAM Centre" subtitle="Airport and route NOTAMs with categorisation, validity and closure flags." /><Suspense><NotamCentre /></Suspense></>); }
