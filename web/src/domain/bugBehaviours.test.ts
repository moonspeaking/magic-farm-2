import { describe, expect, it } from "vitest";
import rulesJson from "../../public/data/rules.json";
import { parseRules } from "../rules";
import { bugDefFromXml } from "../bugDefs";
import { pourOnDieRadius } from "./bugBehaviours";

const rules = parseRules(rulesJson);

describe("pour_on_die", () => {
  it("радиус берётся из bugs.xml (slug=100, slug_quest=70)", () => {
    const slug = bugDefFromXml("slug", rules.bugs.bugs.slug);
    const slugQuest = bugDefFromXml("slug_quest", rules.bugs.bugs.slug_quest);
    expect(pourOnDieRadius(slug)).toBe(100);
    expect(pourOnDieRadius(slugQuest)).toBe(70);
  });

  it("у жуков без поведения возвращает null", () => {
    const ant = bugDefFromXml("ant", rules.bugs.bugs.ant);
    const cockroach = bugDefFromXml("cockroach", rules.bugs.bugs.cockroach);
    expect(pourOnDieRadius(ant)).toBeNull();
    expect(pourOnDieRadius(cockroach)).toBeNull();
  });

  it("нулевой радиус не включает эффект", () => {
    expect(pourOnDieRadius({
      behaviours: ["pour_on_die"],
      behaviourNodes: { pour_on_die: { radius_pour: 0 } },
    })).toBe(0);
  });
});
