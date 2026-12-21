import Link from "next/link";
import { AirportDetail } from "@/components/airport/AirportDetail";
export async function generateMetadata({ params }: { params: Promise<{ icao: string }> }) { return { title: (await params).icao.toUpperCase() }; }
export default async function Airport({ params }: { params: Promise<{ icao: string }> }) {
  const icao = (await params).icao.toUpperCase();
  return (<><div className="mb-3 text-[12px] text-ink-3"><Link href="/airports" className="hover:text-cyan">Airports</Link> / <span className="mono text-ink-2">{icao}</span></div><AirportDetail icao={icao} /></>);
}
