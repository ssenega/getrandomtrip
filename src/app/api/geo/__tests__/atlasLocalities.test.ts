import { describe, expect, it } from "vitest";
import { GET } from "../atlas-localities/route";

const request = (query: string, country = "BR", lang = "en") =>
  new Request(`http://localhost/api/geo/atlas-localities?${new URLSearchParams({ q: query, countryCode: country, lang })}`);

describe("Atlas locality search with the bundled open catalog", () => {
  it.each(["en", "es"])("distinguishes Salvador and Salvador do Sul (%s)", async (lang) => {
    const response = await GET(request("Salvador", "BR", lang));
    expect(response.status).toBe(200);
    const { results } = await response.json();
    const bahia = results.find((item: { placeName: string }) => item.placeName.includes("Salvador, Bahia"));
    const sul = results.find((item: { name: string }) => item.name === "Salvador do Sul");
    expect(bahia).toMatchObject({ countryCode: "BR", coordinates: { lat: expect.closeTo(-12.97, 1), lng: expect.closeTo(-38.5, 1) }, placeId: expect.stringMatching(/^geonames:\d+$/) });
    expect(sul).toMatchObject({ countryCode: "BR", coordinates: { lat: expect.closeTo(-29.44, 1), lng: expect.closeTo(-51.5, 1) }, placeId: expect.stringMatching(/^geonames:\d+$/) });
    expect(bahia.placeId).not.toBe(sul.placeId);
  });

  it("keeps searches country-scoped, with empty results for short/invalid input", async () => {
    expect(await (await GET(request("S", "BR"))).json()).toEqual({ results: [] });
    expect(await (await GET(request("Salvador", "ZZ"))).json()).toEqual({ results: [] });
    const { results } = await (await GET(request("Valparaiso", "CL"))).json();
    expect(results[0]).toMatchObject({ name: "Valparaíso", countryCode: "CL" });
  });
});
