import { expect, it } from "vitest";
import type { Configuration } from "@unravel/engine";
import { commonActions } from "./EntityMenu";
import demo from "./demo/preview.json";

const config = demo as Configuration;
const first = { type: "customer", id: "001" };
const second = { type: "customer", id: "002" };

it("offers the same ordered configured actions for one customer and a homogeneous group", () => {
  const actions = commonActions(config, [first]);
  expect(actions.map((action) => action.label)).toEqual([
    "Outgoing payments",
    "Direct transfers",
    "Device and address",
    "Show account",
  ]);
  expect(commonActions(config, [first, second])).toEqual(actions);
});
it("withholds configured actions from mixed, empty and actionless selections", () => {
  const device = { type: "device", id: first.id };
  expect(commonActions(config, [])).toEqual([]);
  expect(commonActions(config, [device])).toEqual([]);
  expect(commonActions(config, [first, second, device])).toEqual([]);
});
it("uses the configured action name if its display label is omitted", () => {
  const copy = structuredClone(config);
  delete copy.entities.customer!.actions!.payments!.label;
  expect(commonActions(copy, [first])[0]?.label).toBe("payments");
});
