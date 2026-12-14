import { waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import "../bibliography/Bibliography.element";
import "../cite/Cite.element";
import "../tab/Tab.element";
import "../tabs/Tabs.element";
import "./Reference.element";
import {
  getCitationElements,
  getReferenceNumber,
} from "../../shared/scholarRegistry";

vi.mock("../../shared/scrollOffset", () => ({
  scrollIntoViewBelowChrome: vi.fn(),
}));

afterEach(async () => {
  await act(async () => {
    document.body.replaceChildren();
  });
});

const reference = (id: string) =>
  `<met-reference id="${id}" authors="Roe, A." year="2020" publication-title="T ${id}"></met-reference>`;

async function page() {
  const tabs = document.createElement("met-tabs") as HTMLElement & {
    active?: string;
  };
  tabs.innerHTML = `
    <met-tab id="a" label="A">
      <p>See <met-cite ref="b1"></met-cite> and <met-cite ref="a1"></met-cite>.</p>
      <met-bibliography id="bib-a">${reference("a1")}${reference("a2")}</met-bibliography>
    </met-tab>
    <met-tab id="b" label="B">
      <p>Again <met-cite ref="b1"></met-cite>.</p>
      <met-bibliography id="bib-b1">${reference("b1")}</met-bibliography>
      <met-bibliography id="bib-b2">${reference("b2")}${reference("b3")}</met-bibliography>
    </met-tab>`;
  await act(async () => {
    document.body.append(tabs);
  });
  await waitFor(() => expect(tabs.active).toBe("a"));
  return tabs;
}

const byId = (id: string) => document.getElementById(id) as HTMLElement;

it("numbers each bibliography on its own, several to a tab", async () => {
  await page();
  expect(getReferenceNumber(byId("a2"))).toBe(2);
  expect(getReferenceNumber(byId("b1"))).toBe(1);
  expect(getReferenceNumber(byId("b2"))).toBe(1);
  expect(getReferenceNumber(byId("b3"))).toBe(2);
});

it("counts citations from every tab against the one reference", async () => {
  await page();
  await waitFor(() => expect(getCitationElements("b1")).toHaveLength(2));
  expect(getCitationElements("a1")).toHaveLength(1);
  expect(getCitationElements("b2")).toHaveLength(0);
});

it("a citation in one tab opens the tab holding its reference, and the backlink comes back", async () => {
  const tabs = await page();
  const cite = document.querySelector('met-tab#a met-cite[ref="b1"]');
  const link = await waitFor(() => {
    const a = cite?.shadowRoot?.querySelector("a");
    expect(a).toBeTruthy();
    return a as HTMLAnchorElement;
  });
  await act(async () => {
    link.click();
  });
  await waitFor(() => expect(tabs.active).toBe("b"));
  await waitFor(() =>
    expect(byId("b1").hasAttribute("data-met-target-highlight")).toBe(true),
  );

  const backlink = await waitFor(() => {
    const a = byId("b1").shadowRoot?.querySelector<HTMLAnchorElement>(
      ".met-reference__action--backlink",
    );
    expect(a).toBeTruthy();
    return a as HTMLAnchorElement;
  });
  await act(async () => {
    backlink.click();
  });
  await waitFor(() => expect(tabs.active).toBe("a"));
});
