import { NextResponse } from "next/server";
import { searchAtlasLocalities } from "@/lib/geo/atlasLocalities.server";
import { isIsoCountryCode } from "@/lib/geo/countryOptions";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const country = (searchParams.get("countryCode") ?? "").toUpperCase();
  const query = (searchParams.get("q") ?? "").trim();
  const locale = searchParams.get("lang") === "en" ? "en" : "es";
  if (!isIsoCountryCode(country) || query.length < 2 || query.length > 150) {
    return NextResponse.json({ results: [] });
  }
  try {
    return NextResponse.json({ results: await searchAtlasLocalities(country, query, locale) });
  } catch (error) {
    console.error("[geo/atlas-localities]", error);
    return NextResponse.json({ results: [] }, { status: 503 });
  }
}
