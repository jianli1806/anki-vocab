import { describe, expect, it } from "vitest";
import { parseWordList } from "@/lib/parser";

describe("Smart Word List Parser", () => {
  it("strips diverse numbering styles and restores out-of-order numerical sequence", () => {
    const raw = `
3. meticulous /məˈtɪkjələs/ adj. 一丝不苟的
1、abandon v. 放弃，抛弃
(2) ambitious - adj. 雄心勃勃的
④ catalyst: 催化剂
`;
    const result = parseWordList(raw, true);

    expect(result.reorderedByNumber).toBe(true);
    expect(result.strippedNumbersCount).toBe(4);
    expect(result.items.map((i) => i.word)).toEqual([
      "abandon",
      "ambitious",
      "meticulous",
      "catalyst",
    ]);
    expect(result.items[2].phonetic).toBe("/məˈtɪkjələs/");
    expect(result.items[0].meaning).toContain("放弃");
  });

  it("fixes reversed Chinese-before-English entries", () => {
    const raw = `
1. 放弃，抛弃 abandon
2. 无处不在的 ubiquitous
3. 务实的 - pragmatic
`;
    const result = parseWordList(raw, true);

    expect(result.items.map((i) => i.word)).toEqual(["abandon", "ubiquitous", "pragmatic"]);
    expect(result.items[0].meaning).toBe("放弃，抛弃");
    expect(result.items[1].meaning).toBe("无处不在的");
    expect(result.items[2].meaning).toBe("务实的");
  });

  it("pairs multi-line alternating word and definition blocks", () => {
    const raw = `
1. procrastinate
v. 拖延，耽搁
2. resilient
/rɪˈzɪliənt/
adj. 有韧性的
`;
    const result = parseWordList(raw, true);

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      word: "procrastinate",
      meaning: "v. 拖延，耽搁",
    });
    expect(result.items[1]).toMatchObject({
      word: "resilient",
      phonetic: "/rɪˈzɪliənt/",
      meaning: "adj. 有韧性的",
    });
  });

  it("handles multi-word phrases, tab-separated tables, and inline numbered items", () => {
    const raw = `
1. take advantage of 利用 2. in terms of 就……而言
ephemeral\t短暂的；瞬息的
`;
    const result = parseWordList(raw, true);

    expect(result.items.map((i) => i.word)).toEqual([
      "take advantage of",
      "in terms of",
      "ephemeral",
    ]);
    expect(result.items[0].meaning).toBe("利用");
    expect(result.items[1].meaning).toBe("就……而言");
    expect(result.items[2].meaning).toBe("短暂的；瞬息的");
  });
});
