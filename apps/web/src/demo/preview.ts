import {
  describeCard,
  type Entity,
  type RelationshipConfig,
  type Relationship,
  type Point,
} from "@unravel/engine";
import { createBankingFixture } from "./banking";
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
  const data = createBankingFixture();
  const records = new Map<string, Entity>();
  function add(
    type: keyof typeof cards,
    record: Record<string, unknown> & { id: string },
  ) {
    records.set(record.id, { key: { type, id: record.id }, record });
  }
  const links: Relationship[] = [];
  function connect(
    type: keyof typeof configuration.relationships,
    from: string,
    to: string,
  ) {
    links.push({
      key: { type, id: from + "-" + to },
      from: records.get(from)!.key,
      to: records.get(to)!.key,
      record: {},
    });
  }
  for (const row of data.addresses) add("address", row);
  for (const row of data.devices)
    add("device", {
      ...row,
      users: data.customers.filter((c) => c.deviceId === row.id).length,
    });
  for (const row of data.customers) {
    add("customer", row);
    connect("Uses", row.id, row.deviceId);
    connect("LivesAt", row.id, row.addressId);
  }
  for (const row of data.companies) {
    add("company", row);
    connect("LocatedAt", row.id, row.addressId);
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
    add("account", {
      ...row,
      ownership: {
        names: row.ownerIds
          .map((id) => records.get(id)!.record.name)
          .join(" & "),
        ids: row.ownerIds.join(", "),
        joint: row.ownerIds.length > 1,
      },
      payments: activity.get(row.id)!,
    });
    for (const id of row.ownerIds) connect("Owns", id, row.id);
  }
  for (const row of data.payments) {
    add("payment", row);
    for (const id of owners.get(row.senderAccountId)!)
      connect("Sent", id, row.id);
    for (const id of owners.get(row.receiverAccountId)!)
      connect("PaidTo", row.id, id);
  }
  // Project the same payment records directly between customers for this view.
  // The return path is an aggregate of two payments, never a new transaction.
  const alice = records.get("U122")!,
    liva = records.get("U199")!;
  const transfers: Relationship[] = [];
  for (const row of data.payments) {
    const from = owners.get(row.senderAccountId)![0]!,
      to = owners.get(row.receiverAccountId)![0]!;
    if (!(
      (from === alice.key.id && to === liva.key.id) ||
      (from === liva.key.id && to === alice.key.id)
    ))
      continue;
    transfers.push({
      key: { type: "Transfer", id: row.id },
      from: records.get(from)!.key,
      to: records.get(to)!.key,
      record: row,
    });
  }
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
  const results = Array.from(records.values(), (entity) => {
    const card = describeCard(
      entity,
      cards[entity.key.type as keyof typeof cards],
    );
    return {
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
  return { views, results };
}
