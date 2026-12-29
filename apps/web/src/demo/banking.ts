/** Synthetic records for the offline banking connector. No generation at import time. */
export const DEFAULT_BANKING_SEED = 42;

const givenNames = [
  "Henrik",
  "Alice",
  "Peter",
  "Sofia",
  "Emma",
  "Jonas",
  "Ida",
  "Oscar",
  "Liva",
  "Anton",
];
const surnames = [
  "Larsen",
  "Holm",
  "Madsen",
  "Lind",
  "Dahl",
  "Berg",
  "Lund",
  "Skov",
  "Søndergaard",
  "Kjær",
];
const cities = [
  "Aarhus",
  "Copenhagen",
  "Odense",
  "Aalborg",
  "Vejle",
  "Roskilde",
];

// Keep scenario transfers at the front of the first page, independent of seed.
// Accounts 1–100 belong to customers, 101–120 to companies.
const transfers = [
  [1, 2, 1250],
  [2, 3, 975],
  [3, 1, 2200],
  [4, 103, 8500],
  [5, 103, 3200],
  [6, 103, 4500],
  [7, 101, 650],
  [8, 102, 525],
] as const;

function rows<T>(count: number, make: (ordinal: number) => T) {
  return Array.from({ length: count }, (_, index) => make(index + 1));
}

function id(prefix: string, ordinal: number) {
  return prefix + String(ordinal).padStart(3, "0");
}

export function createBankingFixture(seed = DEFAULT_BANKING_SEED) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError("Banking seed must be an unsigned 32-bit integer");
  }
  // Local state prevents one test or workspace from advancing another's stream.
  let state = seed;
  function sample(limit: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  }

  const addresses = rows(60, (n) => ({
    id: id("L", n),
    street: "Demo Street " + n,
    city: cities[(n - 1) % cities.length]!,
  }));
  const devices = rows(80, (n) => ({
    id: id("D", n),
    name: n === 1 ? "MacBook Pro" : "Demo device " + n,
  }));
  const customers = rows(100, (n) => {
    const index = n - 1;
    const address = addresses[index % addresses.length]!;
    const first = index % givenNames.length;
    const last =
      (first + Math.floor(index / givenNames.length)) % surnames.length;
    return {
      id: id("U", 100 + n),
      name: givenNames[first] + " " + surnames[last],
      city: address.city,
      addressId: address.id,
      deviceId:
        n === 1 || n === 3
          ? "D001"
          : devices[1 + (index % (devices.length - 1))]!.id,
    };
  });
  const companies = rows(20, (n) => ({
    id: id("C", n),
    name:
      ["Nordhavn Studio", "Fjord Supply", "Strand Design"][n - 1] ??
      "Demo Company " + n,
    addressId: addresses[39 + n]!.id,
  }));
  const parties = [...customers, ...companies];
  const accounts = rows(180, (n) => ({
    id: id("A", n),
    currency: "DKK",
    ownerIds:
      n === 180 ? ["C001", "C002"] : [parties[(n - 1) % parties.length]!.id],
  }));

  // Keep the indirect path unambiguous. The joint account is for ownership
  // traversal only, and the two customers have no other transfers.
  const pool = accounts.filter(
    (a) =>
      a.ownerIds.length === 1 &&
      !a.ownerIds.some((owner) => owner === "U107" || owner === "U108"),
  );
  const payments = rows(1500, (n) => {
    const fixed = transfers[n - 1];
    const sender = fixed
      ? accounts[fixed[0] - 1]!
      : pool[(n - 1) % pool.length]!;
    let receiver = fixed ? accounts[fixed[1] - 1]! : pool[sample(pool.length)]!;
    while (sender.ownerIds[0] === receiver.ownerIds[0]) {
      receiver = pool[sample(pool.length)]!;
    }
    return {
      id: id("P", 400 + n),
      senderAccountId: sender.id,
      receiverAccountId: receiver.id,
      amount: fixed?.[2] ?? 50 + sample(9951),
      currency: "DKK",
      date: new Date(Date.UTC(2026, 0, 1) + n * 3600000).toISOString(),
    };
  });
  return { seed, customers, companies, accounts, payments, devices, addresses };
}
