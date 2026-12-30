import { act, useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDomHarness, type DomHarness } from "@/components/ui/__tests__/test-dom-utils";
import es from "@/dictionaries/es.json";
import en from "@/dictionaries/en.json";
import { parseProfileContent } from "@/lib/tripper-profile/validation";
import type { TripperProfileEditorDict } from "@/lib/types/dictionary";
import { buildEmptyProfileContent } from "@/lib/tripper-profile/content";
import type { TripperProfileStepId, TripperProfileStoryOption } from "@/types/tripper";
import type { TripperProfileContent } from "@/types/tripperProfile";
import { TripperProfileEditorStep } from "../../TripperProfileEditorStep";

const copy = es.tripperProfileEditor as TripperProfileEditorDict;
let dom: DomHarness;
let content: TripperProfileContent;
let onContent: (content: TripperProfileContent) => void;
let stepLocale: "en" | "es" = "es";
const onFile = vi.fn();

function Step({ step, stories }: { step: TripperProfileStepId; stories: TripperProfileStoryOption[] }) {
  const [value, setValue] = useState(content);
  useEffect(() => onContent(value), [value]);
  return (
    <TripperProfileEditorStep
      content={value}
      copy={stepLocale === "en" ? en.tripperProfileEditor : copy}
      locale={stepLocale}
      onChange={setValue}
      onFile={onFile}
      onPreview={vi.fn()}
      onSlugSave={vi.fn()}
      slug="ana"
      step={step}
      stories={stories}
      textLocale={stepLocale}
    />
  );
}
const show = (step: TripperProfileStepId, stories: TripperProfileStoryOption[] = []) =>
  dom.render(<Step step={step} stories={stories} />);

/** Ids of the visible fields, in the order they appear. */
const fields = () =>
  [...dom.container.querySelectorAll('input:not([type="file"]), select, textarea')].map((field) => field.id || field.getAttribute("name"));
/** Answers the place searches the Journey pickers make. */
const places = vi.fn(async (input: string) => {
  const url = new URL(input, "http://localhost");
  const results = url.pathname.endsWith("atlas-localities")
    ? url.searchParams.get("q")?.toLowerCase().startsWith("salvador")
      ? [
        { coordinates: { lat: -29.44, lng: -51.51 }, countryCode: "BR", name: "Salvador do Sul", placeId: "geonames:1", placeName: "Salvador do Sul, Rio Grande do Sul, Brazil" },
        { coordinates: { lat: -12.97, lng: -38.51 }, countryCode: "BR", name: "Salvador", placeId: "geonames:2", placeName: "Salvador, Bahia, Brazil" },
      ]
      : [{ coordinates: { lat: -33.05, lng: -71.62 }, countryCode: url.searchParams.get("countryCode"), name: "Valparaíso", placeId: "geonames:3", placeName: "Valparaíso, Valparaíso, Chile" }]
    : url.pathname.endsWith("countries")
    ? [{ code: "CL", name: "Chile" }]
    : [{ countryCode: url.searchParams.get("countryCode"), name: "Valparaíso", placeName: "Valparaíso, Chile" }];
  return { json: async () => ({ results }), ok: true };
});
async function pick(id: string, query: string, option: string) {
  act(() => document.getElementById(id)!.focus());
  type(id, query);
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(dom.container.querySelector('[role="option"]')).not.toBeNull();
  });
  dom.click([...dom.container.querySelectorAll<HTMLElement>('[role="option"]')].find((item) => item.textContent!.startsWith(option) || item.textContent!.includes(option))!);
}
const cards = () => [...dom.container.querySelectorAll('[data-component="PanelCard"]')];
const button = (label: string) =>
  [...dom.container.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label,
  )!;
function type(id: string, value: string) {
  const input = document.getElementById(id) as HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  dom = createDomHarness();
  onFile.mockReset();
  places.mockClear();
  vi.stubGlobal("fetch", places);
  content = buildEmptyProfileContent("es");
  stepLocale = "es";
  onContent = (next) => {
    content = next;
  };
});
afterEach(() => {
  dom.unmount();
  vi.unstubAllGlobals();
});

describe("the fields of each step, as in the prototype", () => {
  it("identity: the link goes between the city and the intro line, in the same card", () => {
    show("identity");
    expect(fields()).toEqual(["profile-name", "profile-country", "profile-city", "profile-slug", "profile-headline"]);
    expect(cards()).toHaveLength(2);
    expect(cards()[0].querySelector("#profile-slug")).not.toBeNull();
  });

  it("identity: country and city are searched as in the Journey", async () => {
    content = { ...content, city: "Mendoza", countryCode: "AR" };
    show("identity");
    const country = document.getElementById("profile-country") as HTMLInputElement;
    expect(country.value).toBe("Argentina");

    await pick("profile-country", "chi", "Chile");
    expect(content).toMatchObject({ city: "", countryCode: "CL" });

    await pick("profile-city", "valp", "Valparaíso");
    expect(content.city).toBe("Valparaíso");
    expect(places.mock.calls.at(-1)![0]).toContain("countryCode=CL");
  });

  it("identity: retyping the same country keeps the city, and an unknown one is not stored", () => {
    content = { ...content, city: "Mendoza", countryCode: "AR" };
    show("identity");
    type("profile-country", "Argen");
    expect(content).toMatchObject({ city: "Mendoza", countryCode: "" });
    expect(dom.container.textContent).toContain(copy.common.pickCountry);
    type("profile-country", "argentina");
    expect(content).toMatchObject({ city: "Mendoza", countryCode: "AR" });
  });

  it("travel types: one row per type, with the photo beside its fields", () => {
    show("travelerTypes");
    const rows = [...dom.container.querySelectorAll('[data-component="TravelerTypeCard"]')];
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(
      ["solo", "couple", "group", "family", "honeymoon", "paws"].map(
        (key) => copy.travelerTypes.types[key as keyof typeof copy.travelerTypes.types].label,
      ),
    );
    for (const row of rows) {
      expect(row.querySelector("img")).not.toBeNull();
      expect(row.textContent).toContain(copy.travelerTypes.image.change);
      expect(row.textContent).toContain(copy.travelerTypes.image.hint);
    }
  });

  it("about you", () => {
    show("perspective");
    expect(fields()).toEqual([
      "profile-bio-title",
      "profile-bio-lead",
      "profile-bio-body",
      "profile-bio-more",
      "profile-affinity-custom",
    ]);
  });

  it("media: only videos and posts", () => {
    show("media");
    expect(fields()).toEqual(["media-provider"]);
    expect(dom.container.querySelectorAll("[data-component=MediaStep] section, [data-component=MediaStep] > *")).toHaveLength(1);
  });

  it("stories: the chosen ones are ordered in the same card, above the list", () => {
    content = { ...content, featuredStoryIds: ["b"] };
    show("stories", [
      { category: "Rutas", href: "#", id: "a", imageUrl: "/a.jpg", title: "Una ruta" },
      { category: "Mesas", href: "#", id: "b", imageUrl: "/b.jpg", title: "Una mesa" },
    ]);
    expect(cards()).toHaveLength(1);
    const text = cards()[0].textContent!;
    const order = [copy.stories.searchLabel, copy.stories.orderTitle, "Una ruta", copy.stories.growNoteTitle].map((part) =>
      text.indexOf(part),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order).not.toContain(-1);
  });

  it("stories: without posts, only the last look is left", () => {
    show("stories");
    expect(fields()).toEqual([]);
    expect(dom.container.textContent).not.toContain(copy.stories.growNoteTitle);
    expect(dom.container.textContent).toContain(copy.stories.finalTitle);
  });
});

describe("the places step", () => {
  it("asks only for the country and the city", () => {
    show("atlas");
    expect(fields()).toEqual(["atlas-country", "atlas-city"]);
  });

  it("adds a picked country and city", async () => {
    show("atlas");
    await pick("atlas-country", "chi", "Chile");
    await pick("atlas-city", "valp", "Valparaíso");
    dom.click(button(copy.atlas.addCta));
    expect(content.places).toMatchObject([{ city: "Valparaíso", coordinates: { lat: -33.05, lng: -71.62 }, countryCode: "CL", placeId: "geonames:3" }]);
  });

  it("does not add a typed city and still supports a country alone", () => {
    show("atlas");
    dom.click(button(copy.atlas.addCta));
    expect(dom.container.textContent).toContain(copy.atlas.pickCountry);

    type("atlas-country", "argentina");
    type("atlas-city", "Mendoza");
    act(() => document.getElementById("atlas-city")!.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })));
    expect(content.places).toEqual([]);
    expect(dom.container.textContent).toContain(copy.atlas.pickCity);
    dom.click(button(copy.atlas.addCta));
    expect(content.places).toEqual([]);
    expect(dom.container.textContent).toContain(copy.atlas.pickCity);

    type("atlas-city", "");
    dom.click(button(copy.atlas.addCta));
    expect(content.places).toMatchObject([{ city: "", countryCode: "AR", coordinates: null }]);
    dom.click(button(`${copy.common.remove}: Argentina`));
    expect(content.places).toEqual([]);
  });

  it("requires an explicit result, persists the exact selected location, and supports edit/remove without losing other data", async () => {
    content = { ...content, name: "Synthetic Tripper", places: [{ city: "Legacy city", coordinates: null, countryCode: "MX", id: "legacy", isLocalExpert: true }] };
    show("atlas");
    type("atlas-country", "Brasil");
    await pick("atlas-city", "Salvador", "Salvador, Bahia");
    dom.click(button(copy.atlas.addCta));
    expect(content.places).toMatchObject([
      { id: "legacy", isLocalExpert: true },
      { city: "Salvador", coordinates: { lat: -12.97, lng: -38.51 }, countryCode: "BR", placeId: "geonames:2", placeLabel: "Salvador, Bahia, Brazil" },
    ]);
    const saved = parseProfileContent(JSON.parse(JSON.stringify(content)), "owner");
    expect(saved).toEqual({ ok: true, content });
    const id = content.places[1].id;

    dom.click(button(`${copy.atlas.edit}: Salvador, Bahia, Brazil`));
    type("atlas-city", "Salvador do");
    dom.click(button(copy.atlas.updateCta));
    expect(content.places[1].placeId).toBe("geonames:2");

    await pick("atlas-city", "Salvador", "Salvador do Sul");
    dom.click(button(copy.atlas.updateCta));
    expect(content.places[1]).toMatchObject({
      id, city: "Salvador do Sul", coordinates: { lat: -29.44, lng: -51.51 }, placeId: "geonames:1",
    });
    expect(content.name).toBe("Synthetic Tripper");
    expect(content.places[0].id).toBe("legacy");
    dom.click(button(`${copy.common.remove}: Salvador do Sul, Rio Grande do Sul, Brazil`));
    expect(content.places[0].id).toBe("legacy");
    expect(content.places[1]).toMatchObject({ city: "", countryCode: "BR", coordinates: null });
  });

  it("renders the English selection instruction and blocks adding an unselected query", () => {
    stepLocale = "en";
    show("atlas");
    type("atlas-country", "Brazil");
    type("atlas-city", "Salvador");
    dom.click(button(en.tripperProfileEditor.atlas.addCta));
    expect(content.places).toEqual([]);
    expect(dom.container.textContent).toContain(en.tripperProfileEditor.atlas.pickCity);
  });
});
