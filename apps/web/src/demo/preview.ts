import {
  describeCard,
  normalizeResults,
  type ResultMapping,
  type Entity,
  type RelationshipConfig,
  type Relationship,
  type Point,
} from "@unravel/engine";
import { createBankingFixture } from "./banking";
import { bankingRoutes, bankingConnector } from "./mock";
import configuration from "./preview.json";
export { configuration };
export const cards = configuration.entities;
// JSON imports widen literal styles to strings. Banking validates them before mount.
export const relationships = configuration.relationships as Record<
  string,
  RelationshipConfig
>;

// Only the initial selection and layout guides are curated. Edges come from records.
const layouts: Record<string, [string, number, number][]> = {
  "Shared device": [
    ["D001", 0, 0],
    ["U101", -350, 0],
    ["U103", 350, 0],
    ["A001", -250, -210],
    ["A003", 250, -210],
    ["L001", -250, 210],
    ["L003", 250, 210],
  ],
  "Payment cycle": [
    ["U101", 0, -210],
    ["P401", 335, -115],
    ["U102", 335, 115],
    ["P402", 0, 210],
    ["U103", -335, 115],
    ["P403", -335, -115],
  ],
  "Common recipient": [
    ["U104", -350, -210],
    ["U105", -350, 0],
    ["U106", -350, 210],
    ["P404", 0, -210],
    ["P405", 0, 0],
    ["P406", 0, 210],
    ["C003", 350, 0],
  ],
  "Joint account": [
    ["U107", -485, -135],
    ["U108", -485, 135],
    ["P407", -200, -135],
    ["P408", -200, 135],
    ["C001", 95, -135],
    ["C002", 95, 135],
    ["A180", 445, 0],
  ],
};

export function bankingPreview() {
  const { routes, rows } = bankingRoutes();
  const data = createBankingFixture();
  const records = new Map<string, Entity>();
  function add(
    type: keyof typeof cards,
    record: Record<string, unknown> & { id: string },
  ) {
    records.set(record.id, { key: { type, id: record.id }, record });
  }
  const links: Relationship[] = [];
  // The fixture uses globally distinct IDs. Only the engine resolves typed aliases.
  function project(
    source: Entity,
    action: { endpoint: string; map: ResultMapping },
    row: unknown,
  ) {
    rows(source.key.id, action).push(row);
    const { map } = action;
    const mapped = normalizeResults(configuration, map, [row], source.key);
    for (const entity of mapped.entities) records.set(entity.key.id, entity);
    links.push(...mapped.relationships);
  }
  function partyActions(entity: Entity) {
    return entity.key.type === "customer"
      ? cards.customer.actions
      : cards.company.actions;
  }
  for (const row of data.addresses) add("address", row);
  for (const row of data.devices)
    add("device", {
      ...row,
      users: data.customers.filter((c) => c.deviceId === row.id).length,
    });
  for (const row of data.customers) {
    add("customer", row);
    project(records.get(row.id)!, cards.customer.actions.connections, {
      device: records.get(row.deviceId)!.record,
      address: records.get(row.addressId)!.record,
    });
  }
  for (const row of data.companies) {
    add("company", row);
    project(
      records.get(row.id)!,
      cards.company.actions.address,
      records.get(row.addressId)!.record,
    );
  }
  const owners = new Map(data.accounts.map((a) => [a.id, a.ownerIds]));
  const activity = new Map(
    data.accounts.map((a) => [a.id, { sent: 0, received: 0 }]),
  );
  for (const row of data.payments) {
    activity.get(row.senderAccountId)!.sent++;
    activity.get(row.receiverAccountId)!.received++;
  }
  for (const row of data.accounts) {
    const account = {
      ...row,
      ownership: {
        names: row.ownerIds
          .map((id) => records.get(id)!.record.name)
          .join(" & "),
        ids: row.ownerIds.join(", "),
        joint: row.ownerIds.length > 1,
      },
      payments: activity.get(row.id)!,
    };
    for (const id of row.ownerIds) {
      const owner = records.get(id)!;
      project(owner, partyActions(owner).accounts, account);
    }
  }
  const alice = records.get("U122")!,
    liva = records.get("U199")!;
  const transfers: Relationship[] = [];
  function party(accountId: string) {
    // Payment accounts in the synthetic data each have exactly one owner.
    return records.get(owners.get(accountId)![0]!)!;
  }
  for (const payment of data.payments) {
    const sender = party(payment.senderAccountId);
    const receiver = party(payment.receiverAccountId);
    const incoming =
      receiver.key.type === "customer"
        ? cards.payment.actions.customer
        : cards.payment.actions.company;
    const row = {
      payment: { ...payment, receiverName: receiver.record.name },
      receiver: receiver.record,
    };
    if (sender.key.type === "customer" && receiver.key.type === "customer")
      rows(sender.key.id, cards.customer.actions.transfers).push(row);
    project(sender, partyActions(sender).payments, row);
    project(records.get(payment.id)!, incoming, row);

    // Reuse the same result as a direct payment, without adding a payment card.
    if (
      (sender.key.id === alice.key.id && receiver.key.id === liva.key.id) ||
      (sender.key.id === liva.key.id && receiver.key.id === alice.key.id)
    ) {
      const direct = normalizeResults(
        configuration,
        cards.customer.actions.transfers.map,
        [row],
        sender.key,
      );
      transfers.push(...direct.relationships);
    }
  }
  // The return path is an aggregate of two payments, never a new transaction.
  const outgoing = transfers.find((t) => t.from.id === alice.key.id)!;
  const incoming = transfers.find((t) => t.to.id === alice.key.id)!;
  const roundTrip: Relationship = {
    key: { type: "ReturnPath", id: outgoing.key.id + " + " + incoming.key.id },
    from: alice.key,
    to: alice.key,
    record: { via: liva.record.name },
  };
  const views = Object.entries(layouts).map(([name, layout]) => {
    const positions = new Map<string, Point>(
      layout.map(([id, x, y]) => [id, { x, y }]),
    );
    return {
      name,
      positions,
      entities: layout.map(([id]) => records.get(id)!),
      links: links.filter(
        (l) => positions.has(l.from.id) && positions.has(l.to.id),
      ),
    };
  });
  views.push({
    name: "Parallel transfers",
    entities: [alice, liva],
    positions: new Map([
      [alice.key.id, { x: -305, y: 0 }],
      [liva.key.id, { x: 305, y: 0 }],
    ]),
    links: [...transfers, roundTrip],
  });
  // Deliberately crowd the guides so measured card heights determine the rows.
  const hub = new Map<string, Point>([["U101", { x: 0, y: 0 }]]);
  const payments = links
    .filter((link) => link.key.type === "Sent" && link.from.id === "U101")
    .slice(0, 4)
    .map((link) => link.to.id);
  for (const [column, ids] of [
    ["A001", "A121", "D001", "L001"],
    payments,
  ].entries()) {
    ids.forEach((id, row) =>
      hub.set(id, { x: column ? 350 : -350, y: (row - 1.5) * 138 }),
    );
  }
  views.push({
    name: "Customer hub",
    positions: hub,
    entities: [...hub.keys()].map((id) => records.get(id)!),
    links: links.filter((l) => hub.has(l.from.id) && hub.has(l.to.id)),
  });
  for (const { key } of records.values()) {
    const config = cards[key.type as keyof typeof cards];
    if ("actions" in config)
      for (const action of Object.values(config.actions)) rows(key.id, action);
  }
  const results = Array.from(records.values(), (entity) => {
    const card = describeCard(
      entity,
      cards[entity.key.type as keyof typeof cards],
    );
    return {
      id: entity.key.id,
      card,
      text: [
        card.label,
        card.title,
        card.subtitle,
        ...card.fields.map((f) => f.value),
      ]
        .join(" ")
        .toLowerCase(),
    };
  });
  return {
    views,
    results,
    connector: (simulate?: Parameters<typeof bankingConnector>[3]) =>
      bankingConnector(records, results, routes, simulate),
  };
}
