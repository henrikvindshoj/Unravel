import { expect, it } from "vitest";
import { createBankingFixture } from "./banking";

const fixture = createBankingFixture();
const { customers, companies, accounts, payments, devices, addresses } =
  fixture;
const records = [
  ...customers,
  ...companies,
  ...accounts,
  ...payments,
  ...devices,
  ...addresses,
];
const byAccount = new Map(accounts.map((a) => [a.id, a]));
function party(accountId: string) {
  const owners = byAccount.get(accountId)?.ownerIds;
  if (owners?.length !== 1)
    throw new Error("Missing or ambiguous payment account " + accountId);
  return owners[0]!;
}

it("reproduces all 1,940 unique records with stable IDs and fresh objects", () => {
  expect(
    [customers, companies, accounts, payments, devices, addresses].map(
      (rows) => rows.length,
    ),
  ).toEqual([100, 20, 180, 1500, 80, 60]);
  expect(new Set(records.map((r) => r.id)).size).toBe(1940);
  expect(fixture.seed).toBe(42);
  const replay = createBankingFixture(42);
  expect(replay).toEqual(fixture);
  expect(replay.accounts[0]?.ownerIds).not.toBe(accounts[0]?.ownerIds);
  const other = createBankingFixture(43);
  expect(other.payments.map((p) => p.id)).toEqual(payments.map((p) => p.id));
  expect(other.payments.slice(0, 8)).toEqual(payments.slice(0, 8));
  expect(other.payments.slice(8)).not.toEqual(payments.slice(8));
});

it.each([-1, 1.5, 2 ** 32, NaN])("rejects invalid seed %s", (seed) => {
  expect(() => createBankingFixture(seed)).toThrow(RangeError);
});

it("resolves every reference and keeps transfers between distinct owners", () => {
  const parties = [...customers, ...companies];
  const locations = new Set(addresses.map((a) => a.id));
  const hardware = new Set(devices.map((d) => d.id));
  expect(new Set(parties.map((p) => p.addressId))).toEqual(locations);
  expect(new Set(customers.map((c) => c.deviceId))).toEqual(hardware);
  expect(new Set(accounts.flatMap((a) => a.ownerIds))).toEqual(
    new Set(parties.map((p) => p.id)),
  );
  expect(accounts.every((a) => a.ownerIds.length > 0)).toBe(true);
  for (const p of payments) {
    expect(party(p.senderAccountId), p.id).not.toBe(party(p.receiverAccountId));
    expect(p.amount).toBeGreaterThan(0);
  }
});

const paths = payments.map((p) => [
  p.id,
  party(p.senderAccountId),
  party(p.receiverAccountId),
]);
it("links Henrik and Peter through one shared device", () => {
  expect(
    customers.filter((c) => c.deviceId === "D001").map((c) => c.id),
  ).toEqual(["U101", "U103"]);
});
it("contains a directed customer payment cycle", () => {
  expect(paths).toEqual(
    expect.arrayContaining([
      ["P401", "U101", "U102"],
      ["P402", "U102", "U103"],
      ["P403", "U103", "U101"],
    ]),
  );
});
it("links three distinct senders to the same company", () => {
  expect(paths).toEqual(
    expect.arrayContaining([
      ["P404", "U104", "C003"],
      ["P405", "U105", "C003"],
      ["P406", "U106", "C003"],
    ]),
  );
});
it("connects two customers indirectly through separate companies sharing an account", () => {
  expect(
    paths.filter(([, a, b]) =>
      [a, b].some((id) => id === "U107" || id === "U108"),
    ),
  ).toEqual([
    ["P407", "U107", "C001"],
    ["P408", "U108", "C002"],
  ]);
  expect(byAccount.get("A180")?.ownerIds).toEqual(["C001", "C002"]);
});
